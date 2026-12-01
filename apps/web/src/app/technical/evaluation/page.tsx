import type { Metadata } from "next";

import { BarList } from "@/components/charts/BarList";
import { ChartFigure, DataTable } from "@/components/charts/ChartFigure";
import { ColumnChart } from "@/components/charts/ColumnChart";
import { LineChart } from "@/components/charts/LineChart";
import { ServingStatus } from "@/components/technical/ServingStatus";
import scenarioModel from "@/lib/delivery-scenarios.json";
import {
  MODEL_COLORS,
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
  { key: "mae", name: "MAE", unit: " min", format: "minutes", better: "lower", body: "Mean absolute error: on average, how many minutes the prediction is off." },
  { key: "rmse", name: "RMSE", unit: " min", format: "minutes", better: "lower", body: "Root mean squared error: like MAE, but big misses count for more." },
  { key: "r2", name: "R²", unit: "", format: "fixed3", better: "higher", body: "How much squared error the model saves compared with guessing the average delivery time. Zero matches that guess and 1 means perfect predictions." },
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
          The {models.length} checkout models were refitted on training and validation orders, then scored on the same{" "}
          {formatCount(evaluation.test_orders)} newest orders. The app defaults to {selectedModel.name}, which had the
          lowest validation MAE.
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
          The baseline&apos;s R² is slightly below zero ({formatFixed(baselineModel?.test.r2 ?? 0, 3)}), drawn as zero above,
          because the median of older orders isn&apos;t quite the average of the test orders. Mean signed error is the
          average of predicted minus actual: {selectedModel.name}&apos;s{" "}
          {formatSigned(selectedModel.test.mean_signed_error_minutes)} min means it&apos;s almost unbiased overall.
        </p>
      </section>

      {experiments && experiments.length > 0 && (
        <section className="tech-section" aria-labelledby="experiments-title">
          <h2 id="experiments-title">Additional model experiments</h2>
          <p>These experiments used the same inputs and chronological split as the served models.</p>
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
            The dataset&apos;s Bengaluru city code identifies {formatCount(bengaluru.orders)} of the test orders.
            The same models were trained on orders across the dataset.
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

      <section className="tech-section" aria-labelledby="scenario-title">
        <h2 id="scenario-title">Delivery scenario model</h2>
        <p>
          The demo scenario uses a separate Bengaluru model. It adds the driver profile, rider rating, weather,
          traffic and additional deliveries to the four checkout inputs. It averaged{" "}
          <strong>{formatFixed(scenarioModel.evaluation.testMae)} minutes off</strong> on{" "}
          {formatCount(scenarioModel.evaluation.testOrders)} held-out Bengaluru orders when given their recorded
          ratings and conditions. The checkout scores above use the full test set with only checkout inputs.
        </p>
      </section>

      {etaRange && (
        <section className="tech-section" aria-labelledby="eta-range-title">
          <h2 id="eta-range-title">How often an ETA range covers the delivery</h2>
          <p>
            We used signed errors from {formatCount(etaRange.calibration_orders)} validation orders to set the two bounds.
            The bounds target {formatFixed(etaRange.nominal_coverage * 100, 0)}% coverage. We then applied them to{" "}
            {selectedModel.name}&apos;s predictions on the newer test orders and rounded outward to whole minutes.
            The demo still displays a point estimate.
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
        description="For each actual delivery time, the average prediction of each model. The shaded band covers the middle 80% of the selected model's predictions. Points on the dashed line would be perfect."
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
          Predicted minus actual minutes for every test order, in 2-minute bins. Left of zero is too early, right of zero is
          too late. The charts share one scale.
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
        description="Average error, predicted minus actual, for test orders grouped by how long they really took. A negative error means the prediction was too early."
        takeaway={`The ${formatCount(longest.orders)} orders that took ${longest.label} are where the models struggle most: ${selectedModel.name} is about ${formatFixed(Math.abs(longestBias.bias), 0)} minutes too early on average.`}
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
            The checkout models use four inputs available when the customer orders. Recorded weather, traffic and
            rider details are available as choices in the demo scenario.
          </li>
          <li>
            <strong>Long deliveries are underestimated.</strong> Check the coverage for orders taking 40 minutes or more
            before using the range in the demo.
          </li>
          <li>
            <strong>The data is from 2022 and covers {formatCount(modelReport.split.rows_in_source)} orders in Indian cities.</strong>{" "}
            The demo&apos;s restaurants and map are in Bengaluru, which has orders in the dataset, but the model learned from
            every city together.
          </li>
          <li>
            <strong>Road distances are from today&apos;s map.</strong> OSRM routes use current OpenStreetMap roads, not the
            roads of 2022.
          </li>
        </ul>
      </section>

      <section className="tech-section" aria-labelledby="serving-title">
        <h2 id="serving-title">Where predictions are reliable</h2>
        <p>
          The training orders cover road distances from {formatFixed(limits.training_road_distance_km.min)} to{" "}
          {formatFixed(limits.training_road_distance_km.max)} km, ordered from 8 AM to midnight ({hours.length} distinct
          hours). The app warns outside those ranges, declines deliveries under{" "}
          {limits.blocked_road_distance_km.min} km or over {limits.blocked_road_distance_km.max} km by road, and treats a pin
          more than {limits.max_point_to_road_m} m from a road as having no route.
        </p>
        <h3 className="figure-title">What the running API serves now</h3>
        <ServingStatus />
      </section>
    </>
  );
}
