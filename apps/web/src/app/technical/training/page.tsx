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
  linear_regression: "Positive coefficients enforced or unrestricted. Two settings.",
  decision_tree: "Depth 3, 5 or 8 × at least 20 or 80 orders per leaf: 6 combinations.",
  random_forest: "Depth 8 or 16, at least 5 or 20 orders per leaf, and 100 or 200 trees. Eight combinations.",
  xgboost: "Depth 3 or 5 × learning rate 0.03 or 0.1 × 150 or 300 trees: 8 combinations.",
};

const SCENARIO_INPUTS = [
  { name: "Driver", description: "Choose a historical Bengaluru rider profile." },
  { name: "Rider rating", description: "Use the driver’s median historical rating or choose another rating." },
  { name: "Weather", description: "Choose a condition such as sunny or fog." },
  { name: "Traffic", description: "Choose a level such as low traffic or a traffic jam." },
  { name: "Additional deliveries", description: "Choose how many other orders are grouped on the same trip." },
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
          The checkout ETA answers “How long will this order take?” The demo scenario ETA answers
          “What if I change the rider or delivery conditions?”
        </p>
      </header>

      <section className="tech-section" aria-labelledby="features-title">
        <h2 id="features-title">Checkout ETA inputs ({checkoutInputCount})</h2>
        <p>
          Tap <strong>Predict delivery time</strong> to compare {modelReport.models.length} models for your order.
          They all use the {checkoutInputCount} details available at checkout. Importance shows how many minutes of
          validation error an input adds when shuffled between orders.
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
          Open <strong>Compare drivers and delivery conditions</strong> to try a what-if estimate for the same order.
          A separate model uses the {checkoutInputCount} checkout inputs above plus the {SCENARIO_INPUTS.length} choices
          below. For example, switch traffic from Low to Jam to see the scenario ETA change for the same route.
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
          The dataset only has coordinates. The first version of the model used the straight-line
          distance between them. But a rider follows roads, and the app measures the actual route on
          the map, so a model trained on straight lines would receive a different kind of number in
          the app than it learned from. Training now uses the same OSRM road route the app shows,
          added to every order by <code>ml.scripts.enrich_routes</code>.
        </p>
        {road && straight && (
          <p>
            In this dataset both distances relate to delivery time about equally (correlation{" "}
            {formatFixed(straight.pearson)} for the straight line and {formatFixed(road.pearson)}{" "}
            for the road), so the switch isn&apos;t about squeezing out accuracy. It makes training
            and the app measure the same thing.
          </p>
        )}
      </section>

      <section className="tech-section" aria-labelledby="pipeline-title">
        <h2 id="pipeline-title">The preprocessing pipeline</h2>
        <p>
          The checkout models share the preprocessing in <code>ml/pipeline.py</code>. During tuning, it learns from
          the training orders. The refitted pipeline is saved whole so the API applies the same transformations.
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
                Fill gaps with <code>&quot;unknown&quot;</code>, then one-hot encode. New labels are
                ignored.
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
          Each model is fitted once per combination in its grid and scored on the validation orders.
          The best combination is then refitted on training and validation orders together before
          the final test.
          {baseline && (
            <>
              {" "}
              For reference, the median baseline has a validation error of{" "}
              <strong>{formatFixed(baseline.validation.mae)} min</strong>.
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
                takeaway={`Best: ${formatParameters(best.parameters)}, validation MAE ${formatFixed(best.mae)} min. The worst setting is ${formatFixed(validationMaeGap)} min worse.`}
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
        description="How much validation MAE grows when each input is shuffled, averaged over five shuffles. Larger means the model relies on it more."
        takeaway={`${modelReport.features[0].label} had the largest effect on validation error for ${selectedModel.name}.`}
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
