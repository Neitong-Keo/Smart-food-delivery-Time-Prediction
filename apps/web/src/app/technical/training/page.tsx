import { ArrowRight } from "lucide-react";
import type { Metadata } from "next";

import { BarList } from "@/components/charts/BarList";
import { ChartFigure, DataTable } from "@/components/charts/ChartFigure";
import {
  MODEL_COLORS,
  eda,
  formatFixed,
  formatParameters,
  modelReport,
  selectedModel,
} from "@/lib/report";

export const metadata: Metadata = { title: "Features and training" };

const GRIDS: Record<string, string> = {
  linear_regression: "Positive coefficients on or off: 2 settings.",
  decision_tree: "Depth 3, 5 or 8 × min 20 or 80 orders per leaf: 6 combinations.",
  random_forest: "Depth 8 or 16 × min 5 or 20 orders per leaf × 100 or 200 trees: 8 combinations.",
  xgboost: "Depth 3 or 5 × learning rate 0.03 or 0.1 × 150 or 300 trees: 8 combinations.",
};

const SCENARIO_INPUTS = [
  { name: "Driver", description: "A historical Bengaluru rider profile." },
  { name: "Rider rating", description: "The driver’s median rating, or pick another." },
  { name: "Weather", description: "For example sunny or fog." },
  { name: "Traffic", description: "For example low or jam." },
  { name: "Additional deliveries", description: "Other orders on the same trip." },
];

export default function TrainingPage() {
  const tuned = modelReport.models.filter((model) => model.trials.length > 0);
  const baseline = modelReport.models.find((model) => model.id === "median");
  const checkoutInputCount = modelReport.features.length;
  const scenarioInputCount = checkoutInputCount + SCENARIO_INPUTS.length;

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
          Checkout ETA: how long will this order take? Scenario ETA: what if the rider or conditions change?
        </p>
      </header>

      <section className="tech-section" aria-labelledby="features-title">
        <h2 id="features-title">Checkout ETA inputs ({checkoutInputCount})</h2>
        <p>
          All {modelReport.models.length} models behind <strong>Predict delivery time</strong> use these inputs.
          Importance: minutes of validation error added when the input is shuffled.
        </p>
        <DataTable
          table={{
            columns: [
              { label: "Input" },
              { label: "Type" },
              { label: "Where the app gets it" },
              { label: `Importance (${selectedModel.name})`, numeric: true },
            ],
            rows: modelReport.features.map((feature) => {
              const importance = Math.max(0, feature.importance[selectedModel.id] ?? 0);
              let featureType = "Number";

              if (feature.type === "category") {
                featureType = "Category";
              }

              return [
                feature.label,
                featureType,
                feature.source,
                `+${formatFixed(importance)} min`,
              ];
            }),
          }}
        />
      </section>

      <section className="tech-section" aria-labelledby="scenario-inputs-title">
        <h2 id="scenario-inputs-title">Demo scenario ETA inputs ({scenarioInputCount})</h2>
        <p>
          A separate model adds {SCENARIO_INPUTS.length} choices to the {checkoutInputCount} checkout inputs. Try it
          under <strong>Compare drivers and delivery conditions</strong>, for example by switching traffic from Low to
          Jam.
        </p>
        <ul className="bullets">
          {SCENARIO_INPUTS.map(({ name, description }) => (
            <li key={name}><strong>{name}.</strong> {description}</li>
          ))}
        </ul>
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
          Shared by all checkout models, in <code>ml/pipeline.py</code>. Saved whole with the model, so the API applies
          the exact same transforms.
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
        <div className="figure-grid">
          {tuned.map((model) => {
            const best = model.trials[0];
            const worst = model.trials[model.trials.length - 1];
            const validationMaeGap = worst.mae - best.mae;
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
                takeaway={`Best: ${formatParameters(best.parameters)}, validation MAE ${formatFixed(best.mae)} min. Worst is ${formatFixed(validationMaeGap)} min behind.`}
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
                <BarList
                  format="minutes"
                  labelWidth="10.5rem"
                  max={Math.max(...tuned.flatMap((item) => item.trials.map((trial) => trial.mae)))}
                  series={[{ id: "mae", name: "Validation MAE", color: MODEL_COLORS[model.id] }]}
                  rows={model.trials.map((trial, index) => {
                    const isBest = index === 0;
                    let tag: string | undefined;

                    if (isBest) {
                      tag = "Best";
                    }

                    return {
                      label: formatParameters(trial.parameters),
                      emphasis: isBest,
                      tag,
                      values: { mae: trial.mae },
                    };
                  })}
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
        legend={tuned.map((model) => ({ name: model.name, color: MODEL_COLORS[model.id] }))}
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
        <BarList
          format="minutes"
          labelWidth="9rem"
          series={tuned.map((model) => ({
            id: model.id,
            name: model.name,
            color: MODEL_COLORS[model.id],
          }))}
          rows={modelReport.features.map((feature) => ({
            label: feature.label,
            // Shuffling an unused input can lower the error by chance. Draw those as zero; the table keeps the sign.
            values: Object.fromEntries(
              tuned.map((model) => [model.id, Math.max(0, feature.importance[model.id] ?? 0)]),
            ),
          }))}
        />
      </ChartFigure>
    </>
  );
}
