import type { Metadata } from "next";

import { BarList } from "@/components/charts/BarList";
import { ChartFigure, DataTable } from "@/components/charts/ChartFigure";
import { ColumnChart } from "@/components/charts/ColumnChart";
import { LineChart } from "@/components/charts/LineChart";
import { ServingStatus } from "@/components/technical/ServingStatus";
import {
  MODEL_COLORS,
  assignedReport,
  assignedSelected,
  baselineModel,
  formatCount,
  formatFixed,
  formatSigned,
  modelReport,
  selectedModel,
} from "@/lib/report";
import type { ModelReportEntry } from "@/types/report";

export const metadata: Metadata = { title: "Evaluation" };

const METRICS = [
  { key: "mae", name: "MAE", unit: " min", format: "minutes", better: "lower", body: "average minutes off." },
  { key: "rmse", name: "RMSE", unit: " min", format: "minutes", better: "lower", body: "like MAE, but big misses weigh more." },
  { key: "r2", name: "R²", unit: "", format: "fixed3", better: "higher", body: "share of variation explained. 0 is no better than guessing the average, 1 is perfect." },
] as const;

type Bucket = { mae: number; bias: number };

const ETA_RANGE_SLICES = [
  { id: "all", label: "All test orders" },
  { id: "bengaluru", label: "Bengaluru" },
  { id: "long_deliveries", label: "Orders taking 40 minutes or more" },
] as const;

export default function EvaluationPage() {
  const { models, evaluation, limits } = modelReport;
  const colorOf = (model: ModelReportEntry) => MODEL_COLORS[model.id] ?? "var(--series-1)";
  const histogramMax = Math.max(...evaluation.error_histogram.flatMap((row) => models.map((model) => row[model.id] ?? 0)));
  const zeroIndex = evaluation.error_histogram.findIndex((row) => row.from === 0);
  const minutes = evaluation.by_minute;
  const longest = evaluation.by_actual[evaluation.by_actual.length - 1];
  const longestBias = longest[selectedModel.id] as Bucket;
  const shortest = evaluation.by_actual[0];
  const shortestBias = shortest[selectedModel.id] as Bucket;
  const hours = limits.supported_order_hours;
  const { bengaluru, experimental_models: experiments, eta_range: etaRange } = evaluation;

  return (
    <>
      <header>
        <p className="tech-eyebrow">6. Evaluation</p>
        <h1 className="page-heading">How the models compare</h1>
        <p className="tech-lede">
          {models.length} checkout models, refitted on training and validation, scored on the{" "}
          {formatCount(evaluation.test_orders)} newest orders. Default: {selectedModel.name}, lowest validation MAE. The
          rider-assigned models follow.
        </p>
      </header>

      <section className="tech-section" aria-labelledby="metrics-title">
        <h2 id="metrics-title">The scores</h2>
        <ul className="bullets">
          {METRICS.map((metric) => (
            <li key={metric.key}>
              <strong>{metric.name}</strong>: {metric.body}
            </li>
          ))}
        </ul>
        <DataTable
          table={{
            columns: [
              { label: "Model" },
              { label: "Validation MAE", numeric: true },
              { label: "Validation RMSE", numeric: true },
              { label: "Validation R²", numeric: true },
              { label: "Test MAE", numeric: true },
              { label: "Test RMSE", numeric: true },
              { label: "Test R²", numeric: true },
              { label: "Mean signed error", numeric: true },
            ],
            rows: models.map((model) => [
              model.selected ? `${model.name} (selected)` : model.name,
              formatFixed(model.validation.mae),
              formatFixed(model.validation.rmse),
              formatFixed(model.validation.r2, 3),
              formatFixed(model.test.mae),
              formatFixed(model.test.rmse),
              formatFixed(model.test.r2, 3),
              `${formatSigned(model.test.mean_signed_error_minutes)} min`,
            ]),
          }}
        />
        <div className="figure-grid-3">
          {METRICS.map((metric) => (
            <ChartFigure key={metric.key} title={`Test ${metric.name}`} description={`${metric.better === "lower" ? "Lower" : "Higher"} is better.`}>
              <BarList
                format={metric.format}
                stacked
                max={metric.key === "r2" ? 1 : undefined}
                series={[{ id: "value", name: metric.name, color: "var(--series-1)" }]}
                rows={models.map((model) => ({
                  label: model.name,
                  color: colorOf(model),
                  emphasis: model.selected,
                  values: { value: metric.key === "r2" ? Math.max(0, model.test.r2) : model.test[metric.key] },
                }))}
              />
            </ChartFigure>
          ))}
        </div>
        <p>
          Baseline R² is slightly negative ({formatFixed(baselineModel?.test.r2 ?? 0, 3)}, drawn as zero): the median of
          older orders isn&apos;t quite the test average. Mean signed error is predicted minus actual;{" "}
          {selectedModel.name}&apos;s {formatSigned(selectedModel.test.mean_signed_error_minutes)} min means it&apos;s
          nearly unbiased.
        </p>
      </section>

      {experiments && experiments.length > 0 && (
        <section className="tech-section" aria-labelledby="experiments-title">
          <h2 id="experiments-title">Additional model experiments</h2>
          <p>Same inputs and split as the served models.</p>
          <DataTable
            table={{
              columns: [
                { label: "Model" },
                { label: "Validation MAE", numeric: true },
                { label: "Test MAE", numeric: true },
              ],
              rows: experiments.map((model) => [
                model.name,
                `${formatFixed(model.validation_mae)} min`,
                `${formatFixed(model.test_mae)} min`,
              ]),
            }}
          />
        </section>
      )}

      {bengaluru && (
        <section className="tech-section" aria-labelledby="bengaluru-title">
          <h2 id="bengaluru-title">Accuracy in Bengaluru</h2>
          <p>
            {formatCount(bengaluru.orders)} test orders are in Bengaluru. The models trained on every city.
          </p>
          <DataTable
            table={{
              columns: [
                { label: "Model" },
                { label: "Bengaluru MAE", numeric: true },
                { label: "Overall MAE", numeric: true },
              ],
              rows: models.map((model) => [
                model.name,
                `${formatFixed(bengaluru.models[model.id])} min`,
                `${formatFixed(model.test.mae)} min`,
              ]),
            }}
          />
        </section>
      )}

      <section className="tech-section" aria-labelledby="assigned-title">
        <h2 id="assigned-title">Once a rider is assigned</h2>
        <p>
          The rider-assigned models add rider rating, vehicle condition, other orders on the trip, weather and traffic
          to the checkout inputs. Same split, same {formatCount(evaluation.test_orders)} test orders, so the scores
          compare directly. {assignedSelected.name} is again the default. All scores are on the test orders.
        </p>
        <DataTable
          table={{
            columns: [
              { label: "Model" },
              { label: "Checkout MAE", numeric: true },
              { label: "With rider MAE", numeric: true },
              { label: "With rider R²", numeric: true },
              { label: "Mean signed error", numeric: true },
            ],
            rows: assignedReport.models.map((model) => [
              model.selected ? `${model.name} (selected)` : model.name,
              model.checkout_test_mae === null ? "—" : `${formatFixed(model.checkout_test_mae)} min`,
              `${formatFixed(model.test.mae)} min`,
              formatFixed(model.test.r2, 3),
              `${formatSigned(model.test.mean_signed_error_minutes)} min`,
            ]),
          }}
        />
        <p>
          Knowing the rider and conditions cuts {assignedSelected.name}&apos;s average error from{" "}
          {formatFixed(selectedModel.test.mae)} to {formatFixed(assignedSelected.test.mae)} min and raises R² from{" "}
          {formatFixed(selectedModel.test.r2, 2)} to {formatFixed(assignedSelected.test.r2, 2)}. The median baseline
          ignores every input, so it doesn&apos;t change.
        </p>
      </section>

      {etaRange && (
        <section className="tech-section" aria-labelledby="eta-range-title">
          <h2 id="eta-range-title">How often an ETA range covers the delivery</h2>
          <p>
            Bounds set from signed errors on {formatCount(etaRange.calibration_orders)} validation orders, targeting{" "}
            {formatFixed(etaRange.nominal_coverage * 100, 0)}% coverage, rounded outward to whole minutes, then applied to{" "}
            {selectedModel.name}&apos;s test predictions. The demo still shows a single estimate.
          </p>
          <DataTable
            table={{
              columns: [
                { label: "Test group" },
                { label: "Orders", numeric: true },
                { label: "Within range", numeric: true },
                { label: "Before range", numeric: true },
                { label: "After range", numeric: true },
                { label: "Mean width", numeric: true },
              ],
              rows: ETA_RANGE_SLICES.flatMap(({ id, label }) => {
                const result = etaRange.coverage[id];
                if (!result) return [];
                return [[
                  label,
                  formatCount(result.orders),
                  `${formatFixed(result.covered * 100 / result.orders, 1)}%`,
                  `${formatFixed(result.early * 100 / result.orders, 1)}%`,
                  `${formatFixed(result.late * 100 / result.orders, 1)}%`,
                  `${formatFixed(result.mean_width_minutes, 1)} min`,
                ]];
              }),
            }}
          />
        </section>
      )}

      <ChartFigure
        title="Predicted against actual delivery time"
        description="Mean prediction per actual delivery time. Shading: middle 80% of the selected model's predictions. Dashed line: perfect."
        takeaway={`${selectedModel.name} overestimates short deliveries by about ${formatFixed(shortestBias.bias, 1)} min and underestimates the longest ones by about ${formatFixed(Math.abs(longestBias.bias), 1)} min.`}
        legend={models.map((model) => ({ name: model.name, color: colorOf(model), shape: "line" }))}
        table={{
          columns: [
            { label: "Actual (min)", numeric: true },
            { label: "Orders", numeric: true },
            ...models.map((model) => ({ label: `${model.name} mean`, numeric: true })),
          ],
          rows: minutes.map((row) => [
            row.actual,
            row.orders,
            ...models.map((model) => formatFixed((row[model.id] as { mean: number }).mean, 1)),
          ]),
        }}
      >
        <LineChart
          ariaLabel="Average predicted delivery time for each actual delivery time, per model"
          series={models.map((model) => ({
            id: model.id,
            name: model.name,
            color: colorOf(model),
            points: minutes.map((row) => [row.actual, (row[model.id] as { mean: number }).mean] as [number, number]),
            band: model.selected
              ? minutes.map((row) => {
                  const value = row[model.id] as { p10: number; p90: number };
                  return [row.actual, value.p10, value.p90] as [number, number, number];
                })
              : undefined,
          }))}
          reference={{ from: [10, 10], to: [55, 55], label: "Perfect prediction" }}
          xDomain={[10, 55]}
          yDomain={[10, 55]}
          xLabel="Actual minutes"
          yLabel="Predicted minutes"
          unit="min"
          height={340}
        />
      </ChartFigure>

      <section className="tech-section" aria-labelledby="errors-title">
        <h2 id="errors-title">Prediction errors</h2>
        <p>
          Predicted minus actual, every test order, 2-minute bins. Left of zero is too early, right is too late. Shared
          scale.
        </p>
        <div className="figure-grid-3">
          {models.map((model) => (
            <ChartFigure
              key={model.id}
              title={model.name}
              tag={model.selected ? { label: "Selected" } : undefined}
              table={{
                columns: [{ label: "Error (min)" }, { label: "Orders", numeric: true }],
                rows: evaluation.error_histogram.map((row) => [`${row.from} to ${row.to}`, row[model.id] ?? 0]),
              }}
            >
              <ColumnChart
                ariaLabel={`Histogram of ${model.name} prediction errors`}
                data={evaluation.error_histogram.map((row) => ({
                  label: String(row.from),
                  values: { orders: row[model.id] ?? 0 },
                }))}
                series={[{ id: "orders", name: "Orders", color: colorOf(model) }]}
                yMax={histogramMax}
                labelEvery={5}
                unit="orders"
                xLabel="Error (min)"
                divider={zeroIndex >= 0 ? { index: zeroIndex, label: "0" } : undefined}
                height={220}
              />
            </ChartFigure>
          ))}
        </div>
      </section>

      <ChartFigure
        title="Error by actual delivery time"
        description="Mean error (predicted minus actual), grouped by how long orders really took. Negative is too early."
        takeaway={`Hardest: the ${formatCount(longest.orders)} orders that took ${longest.label}. ${selectedModel.name} is about ${formatFixed(Math.abs(longestBias.bias), 0)} min too early on them.`}
        table={{
          columns: [
            { label: "Actual time" },
            { label: "Orders", numeric: true },
            ...models.map((model) => ({ label: `${model.name} MAE`, numeric: true })),
          ],
          rows: evaluation.by_actual.map((row) => [
            row.label,
            row.orders,
            ...models.map((model) => `${formatFixed((row[model.id] as Bucket).mae, 1)} min`),
          ]),
        }}
      >
        <DataTable
          table={{
            columns: [
              { label: "Actual time" },
              { label: "Orders", numeric: true },
              ...models.map((model) => ({ label: model.name, numeric: true })),
            ],
            rows: evaluation.by_actual.map((row) => [
              row.label,
              row.orders,
              ...models.map((model) => `${formatSigned((row[model.id] as Bucket).bias, 1)} min`),
            ]),
          }}
        />
      </ChartFigure>

      <section className="tech-section" aria-labelledby="limits-title">
        <h2 id="limits-title">Honest limits</h2>
        <ul className="bullets">
          <li>
            <strong>
              An R² of {formatFixed(selectedModel.test.r2, 2)} leaves most of the variation unexplained.
            </strong>{" "}
            At checkout the app knows only the order. Once a rider is assigned, R² rises to{" "}
            {formatFixed(assignedSelected.test.r2, 2)}.
          </li>
          <li>
            <strong>Long deliveries are underestimated.</strong> See the 40+ minute coverage row before trusting the
            range.
          </li>
          <li>
            <strong>2022 data, {formatCount(modelReport.split.rows_in_source)} orders, Indian cities.</strong> The demo is in
            Bengaluru, but the model learned from every city.
          </li>
          <li>
            <strong>Road distances are from today&apos;s map.</strong> OSRM uses current OpenStreetMap roads, not 2022&apos;s.
          </li>
        </ul>
      </section>

      <section className="tech-section" aria-labelledby="serving-title">
        <h2 id="serving-title">Where predictions are reliable</h2>
        <p>
          Training covers {formatFixed(limits.training_road_distance_km.min)}–
          {formatFixed(limits.training_road_distance_km.max)} km by road, 8 AM to midnight ({hours.length} hours). Outside
          that, the app warns. It declines routes under {limits.blocked_road_distance_km.min} km or over{" "}
          {limits.blocked_road_distance_km.max} km, and treats a pin more than {limits.max_point_to_road_m} m from a road
          as unroutable.
        </p>
        <h3 className="figure-title">What the running API serves now</h3>
        <ServingStatus />
      </section>
    </>
  );
}
