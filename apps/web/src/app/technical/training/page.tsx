import { ArrowRight } from "lucide-react";
import type { Metadata } from "next";

import { ChartFigure, DataTable } from "@/components/charts/ChartFigure";
import { NotebookFigure } from "@/components/charts/NotebookFigure";
import {
  eda,
  formatFixed,
  formatParameters,
  formatParameterValue,
  formatSigned,
  modelReport,
  parameterLabel,
  selectedModel,
} from "@/lib/report";
import type { ModelReportEntry, ParameterValue } from "@/types/report";

export const metadata: Metadata = { title: "Features and training" };

const GRIDS: Record<string, string> = {
  linear_regression: "Positive coefficients on or off: 2 settings.",
  neural_network: "Hidden layers of 25 + 15 or 50 + 25 neurons × learning rate 0.001 or 0.01: 4 combinations.",
  xgboost: "Depth 3 or 5 × learning rate 0.03 or 0.1 × 150 or 300 trees: 8 combinations.",
};

// What each model brings to the comparison. After the baseline, each comes from a different family.
const MODEL_ROLES: Record<string, string> = {
  median: "The reference point. Always answers the training median, so it shows whether the inputs help at all.",
  linear_regression:
    "The simplest model that uses the inputs. The EDA suggested it would fall short, because delivery time stops rising beyond about 17 km.",
  neural_network:
    "Two small layers of neurons that learn curves and combinations, like a long route in a jam. Shows what a weighted sum misses.",
  xgboost: "Trees that correct each other's errors. The standard strong choice for tables of data.",
};

// Models from the course that were considered and not trained, and why they don't fit this task.
const NOT_USED: { name: string; why: string }[] = [
  {
    name: "Logistic regression",
    why: "A classification model. It picks one of a fixed set of classes, but delivery time is a number of minutes. Linear regression is the same idea for numbers and is already one of the four.",
  },
  {
    name: "Support vector machine",
    why: "Slow on tens of thousands of orders, especially with curved kernels. It also needs scaled inputs and careful kernel tuning, and is hard to explain.",
  },
  {
    name: "K-Means",
    why: "Unsupervised. It groups similar orders without using the delivery time, so it cannot predict it.",
  },
];

// What each tuning setting controls.
const SETTINGS: { name: string; meaning: string }[] = [
  { name: "Depth", meaning: "The most questions a tree may ask in a row. Deeper trees describe more detail but can learn noise." },
  { name: "Trees", meaning: "How many correcting trees XGBoost adds." },
  {
    name: "Learning rate",
    meaning:
      "The step size. For XGBoost, the share of each tree's correction it keeps. For the neural network, how far each update moves the weights.",
  },
  { name: "Hidden layers", meaning: "How many neurons the first and second hidden layers of the neural network have." },
  { name: "Positive coefficients", meaning: "Forces every linear regression weight to be zero or above." },
];

// Why the selected setting of each model beats the others, read from its trials table.
const WHY_BEST: Record<string, string> = {
  linear_regression:
    "Some inputs shorten a delivery, such as a higher rider rating. A weight that must be positive cannot express that, so unrestricted weights win.",
  neural_network:
    "The larger learning rate wins with both sizes. Wider layers score almost the same, so the smaller network is enough.",
  xgboost:
    "Depth 5 beats depth 3 at every learning rate. At 0.03 the model needs more trees to finish learning. At 0.1, 150 and 300 trees score almost the same.",
};

/** For every setting that was varied, the best validation MAE reached with each of its values. */
function bestByValue(trials: ModelReportEntry["trials"]) {
  const keys = Object.keys(trials[0]?.parameters ?? {});
  return keys
    .map((key) => {
      // Keyed by the shown text, because two equal lists of layer sizes are different objects.
      const best = new Map<string, { value: ParameterValue; mae: number }>();
      for (const trial of trials) {
        const value = trial.parameters[key];
        const shown = formatParameterValue(value);
        best.set(shown, { value, mae: Math.min(best.get(shown)?.mae ?? Infinity, trial.mae) });
      }
      const values = [...best.values()].sort(({ value: a }, { value: b }) =>
        typeof a === "number" && typeof b === "number" ? a - b : String(a).localeCompare(String(b)),
      );
      return { key, values };
    })
    .filter(({ values }) => values.length > 1);
}

// Every dataset column that isn't an input, and why. `measured` links to a validation check.
const LEFT_OUT: { name: string; why: string; measured?: string }[] = [
  {
    name: "Rider age",
    why: "A personal trait the rider can't change. An estimate that adds minutes for older riders could shape how riders are assigned or judged, so it stays out even though it would help.",
    measured: "Delivery_person_Age",
  },
  {
    name: "Rider ID",
    why: "One-hot encoding it would memorize the riders in the data. It fails for every new rider, and the ID also encodes the city.",
  },
  { name: "Vehicle type", why: "Adds nothing once vehicle condition is known.", measured: "Type_of_vehicle" },
  { name: "Order type", why: "Snacks, meals, drinks and buffets all take about the same time.", measured: "Type_of_order" },
  { name: "Day of week", why: "No effect once the order hour is known.", measured: "order_day_of_week" },
  { name: "OSRM drive time", why: "Says the same as road distance.", measured: "route_duration_minutes" },
  { name: "Straight-line distance", why: "Replaced by road distance, which is what riders actually drive." },
  { name: "Pickup time", why: "Happens after the rider is assigned, so the estimate can't know it." },
  {
    name: "Coordinates",
    why: "Used to measure the road distance. As inputs they would memorize places, and the dataset's delivery points look shifted.",
  },
];

export default function TrainingPage() {
  const tuned = modelReport.models.filter((model) => model.trials.length > 0);
  const baseline = modelReport.models.find((model) => model.id === "median");
  const checks = modelReport.feature_checks;
  const checkFor = (column?: string) => checks.additions.find((row) => row.column === column);
  const age = checkFor("Delivery_person_Age");

  const road = eda.correlation.find((row) => row.column === "road_distance_km");
  const straight = eda.correlation.find((row) => row.column === "distance_km");

  const categorical = modelReport.features.filter((feature) => feature.type === "category");
  const numeric = modelReport.features.filter((feature) => feature.type === "number");

  return (
    <>
      <header>
        <p className="tech-eyebrow">5. Features and training</p>
        <h1 className="page-heading">Delivery estimate inputs and training</h1>
        <p className="tech-lede">
          One estimate per order, made once a rider accepts it. By then the order, the rider and the conditions on the
          road are all known.
        </p>
      </header>

      <section className="tech-section" aria-labelledby="features-title">
        <h2 id="features-title">ETA inputs ({modelReport.features.length})</h2>
        <p>
          All {modelReport.models.length} models behind <strong>Predict delivery time</strong> use these inputs, and
          none of them predicts without the rider&apos;s details. Importance: minutes of validation error added when the
          input is shuffled.
        </p>
        <DataTable
          table={{
            columns: [
              { label: "Input" },
              { label: "Type" },
              { label: "Where the app gets it" },
              { label: `Importance (${selectedModel.name})`, numeric: true },
            ],
            rows: modelReport.features.map((feature) => [
              feature.label,
              feature.type === "category" ? "Category" : "Number",
              feature.source,
              `+${formatFixed(Math.max(0, feature.importance[selectedModel.id] ?? 0))} min`,
            ]),
          }}
        />
        <p>
          Weather and traffic are the conditions when the rider accepts; the dataset recorded them during the delivery,
          which is minutes later.
        </p>
      </section>

      <section className="tech-section" aria-labelledby="left-out-title">
        <h2 id="left-out-title">Inputs left out and why</h2>
        <p>
          The dataset has more columns than the models use. Each one below was left out on purpose. Where a number is
          shown, it is the change in {checks.model_name}&apos;s validation MAE when that column is added to the inputs (
          {formatFixed(checks.base_validation_mae)} min without it). Negative means it would help.
        </p>
        <DataTable
          table={{
            columns: [{ label: "Column" }, { label: "Why it isn't an input" }, { label: "If added", numeric: true }],
            rows: LEFT_OUT.map(({ name, why, measured }) => {
              const check = checkFor(measured);
              return [name, why, check ? `${formatSigned(check.change, 2)} min` : "Not tested"];
            }),
          }}
        />
        {age && age.change < 0 && (
          <p>
            Rider age is the only left-out column that would help: about {formatFixed(Math.abs(age.change))} min less
            error. That is the price of keeping it out.
          </p>
        )}
      </section>
      <section className="tech-section" aria-labelledby="road-title">
        <h2 id="road-title">Why road distance instead of a straight line</h2>
        <p>
          The dataset only has coordinates. Riders follow roads and the app measures the OSRM road route, so training
          uses that same route, added by <code>ml.scripts.enrich_routes</code>.
        </p>
        {road && straight && (
          <p>
            Both correlate about equally with delivery time ({formatFixed(straight.pearson)} straight,{" "}
            {formatFixed(road.pearson)} road). The switch is for consistency with the app, not accuracy.
          </p>
        )}
      </section>

      <section className="tech-section" aria-labelledby="pipeline-title">
        <h2 id="pipeline-title">The preprocessing pipeline</h2>
        <p>
          Shared by all models, in <code>ml/pipeline.py</code>. Saved whole with the model, so the API applies
          the exact same transforms. The neural network also standardizes its inputs and the delivery time, because it
          learns better when all values are of a similar size.
        </p>
        <div
          className="pipeline"
          role="img"
          aria-label="Pipeline diagram: numbers are filled with the median, categories are filled with unknown and one-hot encoded, then both go to the regressor."
        >
          <div className="pipeline-branches">
            <div className="flow-step">
              <strong>Numbers</strong>
              <span>{numeric.map((feature) => feature.label).join(", ")}</span>
              <span>
                Fill gaps with the training <code>median</code>
              </span>
            </div>
            <div className="flow-step">
              <strong>Categories</strong>
              <span>{categorical.map((feature) => feature.label).join(", ")}</span>
              <span>
                Fill gaps with <code>&quot;unknown&quot;</code>, one-hot encode, ignore new labels
              </span>
            </div>
          </div>
          <ArrowRight className="pipeline-arrow" size={20} aria-hidden />
          <div className="flow-step">
            <strong>ColumnTransformer</strong>
            <span>Joins both into one table of numbers</span>
          </div>
          <ArrowRight className="pipeline-arrow" size={20} aria-hidden />
          <div className="flow-step flow-step-accent">
            <strong>Regressor</strong>
            <span>{modelReport.models.map((model) => model.name).join(", ")}</span>
          </div>
        </div>
      </section>

      <section className="tech-section" aria-labelledby="choice-title">
        <h2 id="choice-title">Why these four models</h2>
        <p>
          A baseline and three models from different families: a weighted sum, a neural network and boosted trees.
          Comparing them shows which way of learning suits this data.
        </p>
        <DataTable
          table={{
            columns: [{ label: "Model" }, { label: "What it adds" }, { label: "Test MAE", numeric: true }],
            rows: modelReport.models.map((model) => [
              model.name,
              MODEL_ROLES[model.id] ?? "",
              `${formatFixed(model.test.mae)} min`,
            ]),
          }}
        />
        <p>
          {selectedModel.name} is selected because it has the lowest validation MAE. The test orders played no part in
          the choice. The demo shows its estimate, and the test orders page compares all {modelReport.models.length} models.
        </p>
      </section>

      <section className="tech-section" aria-labelledby="not-used-title">
        <h2 id="not-used-title">Course models not used</h2>
        <p>
          The course also covered these models. They were considered and not trained, for the reasons below, which
          come from what each method is designed for. They were not measured on this data.
        </p>
        <DataTable
          table={{
            columns: [{ label: "Model" }, { label: "Why it doesn't fit" }],
            rows: NOT_USED.map(({ name, why }) => [name, why]),
          }}
        />
      </section>

      <section className="tech-section" aria-labelledby="tuning-title">
        <h2 id="tuning-title">Hyperparameter tuning</h2>
        <p>
          Every grid combination is scored on validation. The best is refitted on training and validation before the
          test.
          {baseline && (
            <>
              {" "}
              Baseline validation MAE: <strong>{formatFixed(baseline.validation.mae)} min</strong>.
            </>
          )}
        </p>
        <DataTable
          table={{
            columns: [{ label: "Setting" }, { label: "What it controls" }],
            rows: SETTINGS.map(({ name, meaning }) => [name, meaning]),
          }}
        />
        <div className="figure-grid">
          {tuned.map((model) => {
            const best = model.trials[0];
            const worst = model.trials[model.trials.length - 1];
            const validationMaeGap = worst.mae - best.mae;
            const effects = bestByValue(model.trials).map(
              ({ key, values }) =>
                `${parameterLabel(key)}: ${values
                  .map(({ value, mae }) => `${formatParameterValue(value)} → ${formatFixed(mae, 3)}`)
                  .join(", ")}`,
            );
            let tag: { label: string } | undefined;

            if (model.selected) {
              tag = { label: "Selected" };
            }

            return (
              <ChartFigure
                key={model.id}
                title={model.name}
                tag={tag}
                description={GRIDS[model.id]}
                takeaway={
                  <>
                    Best: {formatParameters(best.parameters)}, validation MAE {formatFixed(best.mae)} min. Worst is{" "}
                    {formatFixed(validationMaeGap)} min behind.
                    <br />
                    Best validation MAE for each value:
                    {effects.map((line) => (
                      <span key={line}>
                        <br />
                        {line}
                      </span>
                    ))}
                    {WHY_BEST[model.id] && (
                      <>
                        <br />
                        {WHY_BEST[model.id]}
                      </>
                    )}
                  </>
                }
                table={{
                  columns: [
                    { label: "Settings" },
                    { label: "MAE", numeric: true },
                    { label: "RMSE", numeric: true },
                    { label: "R²", numeric: true },
                  ],
                  rows: model.trials.map((trial) => [
                    formatParameters(trial.parameters),
                    formatFixed(trial.mae, 3),
                    formatFixed(trial.rmse, 3),
                    formatFixed(trial.r2, 3),
                  ]),
                }}
              >
                <NotebookFigure
                  name={`training-tuning-${model.id}`}
                  alt={`Validation MAE of each setting tried for ${model.name}`}
                />
              </ChartFigure>
            );
          })}
        </div>
      </section>

      <ChartFigure
        title="Feature importance"
        description="Validation MAE increase when an input is shuffled, mean of five shuffles. Bigger means more relied on."
        takeaway={`${modelReport.features[0].label} matters most for ${selectedModel.name}.`}
        table={{
          columns: [
            { label: "Input" },
            ...tuned.map((model) => ({ label: model.name, numeric: true })),
          ],
          rows: modelReport.features.map((feature) => [
            feature.label,
            ...tuned.map((model) => `${formatFixed(feature.importance[model.id] ?? 0, 3)} min`),
          ]),
        }}
      >
        <NotebookFigure
          name="training-importance"
          alt="Increase in validation MAE when each input is shuffled, per model"
        />
      </ChartFigure>
    </>
  );
}
