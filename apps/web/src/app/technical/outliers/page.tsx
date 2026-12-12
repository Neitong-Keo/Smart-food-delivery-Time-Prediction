import type { Metadata } from "next";

import { BarList } from "@/components/charts/BarList";
import { BoxPlotChart } from "@/components/charts/BoxPlotChart";
import { ChartFigure, DataTable } from "@/components/charts/ChartFigure";
import { formatCount, formatFixed, outliers } from "@/lib/report";

export const metadata: Metadata = { title: "Outliers and cleaning" };

const BOX_NOTES: Record<string, string> = {
  delivery_time_minutes: `Long but believable: ${Math.round(
    100 * outliers.long_delivery_festival_or_multi_share,
  )}% were during a festival or on a multi-order trip. Kept, so the model learns long deliveries happen.`,
  road_distance_km: `Forced detours: the road is about ${formatFixed(outliers.road_detour_ratio.outliers, 1)}× the straight line, against ${formatFixed(outliers.road_detour_ratio.all, 1)}× normally. Over 40 km by road is left out of training, the app's own limit.`,
  distance_km: "No outliers once impossible distances are cleared. Every order is within about 21 km.",
};

export default function OutliersPage() {
  const cleaning = outliers.rules.filter((rule) => rule.stage === "cleaning");
  const modelRules = outliers.rules.filter((rule) => rule.stage === "model");
  const start = outliers.funnel[0].rows;

  return (
    <>
      <header>
        <p className="tech-eyebrow">3. Outliers and cleaning</p>
        <h1 className="page-heading">Outliers and cleaning</h1>
        <p className="tech-lede">
          Cleaning drops no orders. Training uses orders with a timestamp and a road route within the app&apos;s
          limits. Long but plausible deliveries stay.
        </p>
      </header>

      <ChartFigure
        title="From the CSV to the training orders"
        description="How many orders remain after each step."
        takeaway={`${formatCount(outliers.funnel[outliers.funnel.length - 1].rows)} of ${formatCount(start)} orders (${formatFixed((100 * outliers.funnel[outliers.funnel.length - 1].rows) / start, 1)}%) reach the model. Cleaning itself removes none.`}
        table={{
          columns: [{ label: "Step" }, { label: "Orders", numeric: true }, { label: "Share", numeric: true }],
          rows: outliers.funnel.map((step) => [step.label, step.rows, `${formatFixed((100 * step.rows) / start, 1)}%`]),
        }}
      >
        <BarList
          format="count"
          max={start}
          labelWidth="12rem"
          series={[{ id: "rows", name: "Orders", color: "var(--series-1)" }]}
          rows={outliers.funnel.map((step) => ({ label: step.label, values: { rows: step.rows } }))}
        />
      </ChartFigure>

      <section className="tech-section" aria-labelledby="rules-title">
        <h2 id="rules-title">Cleaning rules</h2>
        <p>
          Run on every row in <code>ml/preprocessing.py</code>. Rules with zero matches stay to catch a future dataset.
        </p>
        <DataTable
          table={{
            columns: [{ label: "Rule" }, { label: "Check" }, { label: "Rows", numeric: true }, { label: "What happens" }],
            rows: cleaning.map((rule) => [rule.title, rule.rule, rule.rows, rule.action]),
          }}
        />
      </section>

      <section className="tech-section" aria-labelledby="model-rules-title">
        <h2 id="model-rules-title">Rows left out of training</h2>
        <p>
          <code>ml/model_training.py</code> needs a road distance within the app&apos;s limits and an order time. Rows
          missing either stay in the dataset but are not trained or tested on.
        </p>
        <DataTable
          table={{
            columns: [{ label: "Reason" }, { label: "Check" }, { label: "Rows", numeric: true }, { label: "What happens" }],
            rows: modelRules.map((rule) => [rule.title, rule.rule, rule.rows, rule.action]),
          }}
        />
      </section>

      <section className="tech-section" aria-labelledby="boxes-title">
        <h2 id="boxes-title">Outliers in the numbers</h2>
        <p>
          Outlier: more than 1.5× the box width past the box. Up to 300 shown as dots. Straight-line distances over 100
          km ({formatCount(outliers.max_straight_line_excluded_km.min)}–
          {formatCount(outliers.max_straight_line_excluded_km.max)} km) were cleared and aren&apos;t shown.
        </p>
        {outliers.boxes.map((box) => (
          <ChartFigure
            key={box.column}
            title={box.label}
            description={`${formatCount(box.count)} orders. ${
              box.outliers
                ? `${formatCount(box.outliers)} outliers, ${box.outliers_above === box.outliers ? "all" : formatCount(box.outliers_above)} of them above the box.`
                : "No outliers."
            }`}
            takeaway={BOX_NOTES[box.column]}
            table={{
              columns: [
                { label: "Statistic" },
                { label: "Value", numeric: true },
              ],
              rows: [
                ["Minimum", box.min],
                ["Lower quartile", box.q1],
                ["Median", box.median],
                ["Upper quartile", box.q3],
                ["Maximum", box.max],
                ["Upper fence (1.5 × IQR)", box.high_fence],
                ["Outliers", box.outliers],
              ],
            }}
          >
            <BoxPlotChart
              ariaLabel={`Box plot of ${box.label.toLowerCase()}`}
              groups={[{ ...box, label: "All orders", outlierValues: box.outlier_values }]}
              xLabel={box.label}
              labelWidth={84}
            />
          </ChartFigure>
        ))}
      </section>
    </>
  );
}
