import type { Metadata } from "next";
import Link from "next/link";

import { BarList } from "@/components/charts/BarList";
import { BoxPlotChart } from "@/components/charts/BoxPlotChart";
import { ChartFigure } from "@/components/charts/ChartFigure";
import { ColumnChart } from "@/components/charts/ColumnChart";
import { LineChart } from "@/components/charts/LineChart";
import { eda, formatCount, formatFixed } from "@/lib/report";

export const metadata: Metadata = { title: "Exploratory analysis" };

const MODEL_INPUT = { label: "Checkout input" } as const;
const ASSIGNED_INPUT = { label: "Rider-assigned input" } as const;
const NOT_USED = { label: "Not used", tone: "muted" } as const;
const CATEGORY_NOTES: Record<string, string> = {
  Type_of_order: "All four types take about the same time. Dropping it barely changed validation error.",
  Festival: "About 45 min against 26. Rare, but a big effect.",
  City: "Semi-urban is far slower. Metropolitan is a few minutes slower than urban.",
  Weather_conditions: "Sunny is faster. Known once a rider is assigned, not at checkout.",
  Road_traffic_density: "A jam adds about 10 min over low traffic. Known once a rider is assigned.",
  multiple_deliveries: "2 or 3 extra deliveries take far longer. Known once a rider is assigned.",
  Vehicle_condition: "Condition 0 is about 6 min slower. Known once a rider is assigned.",
  Type_of_vehicle: "Motorcycles are about 3 min slower. Not used: no gain once vehicle condition is known.",
};

function hourLabel(hour: number): string {
  const displayHour = hour % 12 || 12;
  let period = "PM";

  if (hour < 12) {
    period = "AM";
  }

  return `${displayHour} ${period}`;
}

function inputLabel(row: { column: string; model_input: boolean; assigned_input: boolean }): string | undefined {
  if (row.column === "Restaurant_latitude") return "Used for routing";
  if (row.model_input) return MODEL_INPUT.label;
  if (row.assigned_input) return ASSIGNED_INPUT.label;
  return undefined;
}

export default function EdaPage() {
  const { target } = eda;

  // Midnight orders are the day's last hour in this dataset, so show them after 11 PM.
  const hours = [...eda.by_hour].sort((a, b) => ((a.hour + 16) % 24) - ((b.hour + 16) % 24));
  const categories = eda.by_category.filter((category) => category.column in CATEGORY_NOTES);
  const missing = eda.missing.filter(
    (row) => (row.raw_missing ?? 0) > 0 || (row.missing_after_cleaning ?? 0) > 0,
  );
  const points = eda.distance.points.filter(([x]) => x <= 40);
  const bins = eda.distance.bins.filter((bin) => bin.to <= 40);

  return (
    <>
      <header>
        <p className="tech-eyebrow">2. Exploratory analysis</p>
        <h1 className="page-heading">What drives delivery time</h1>
        <p className="tech-lede">
          Two questions per column: does it change delivery time, and is it known when the customer orders?
        </p>
      </header>

      <div className="callout">
        <p className="callout-title">Each input must be known when its estimate is made</p>
        <p>
          Weather, traffic, rider details and extra deliveries matter, but nobody knows them until a rider accepts the
          order. The checkout models skip them; the rider-assigned models use them, tagged{" "}
          <strong>Rider-assigned input</strong>. The rest are <strong>Not used</strong>:{" "}
          <Link href="/technical/training#left-out-title">see why</Link>.
        </p>
      </div>

      <ChartFigure
        title="Delivery time"
        tag={{ label: "Target" }}
        description={`Minutes per order, ${formatCount(target.count)} orders.`}
        takeaway={`Middle half: ${target.q1}–${target.q3} min. Median ${target.median}, mean ${formatFixed(target.mean, 1)}. Range ${target.min}–${target.max} min, long right tail.`}
        table={{
          columns: [
            { label: "Minutes", numeric: true },
            { label: "Orders", numeric: true },
          ],
          rows: eda.target_histogram.map((row) => [row.minutes, row.orders]),
        }}
      >
        <ColumnChart
          ariaLabel="Histogram of delivery time in minutes"
          data={eda.target_histogram.map((row) => ({
            label: String(row.minutes),
            values: { orders: row.orders },
          }))}
          series={[{ id: "orders", name: "Orders", color: "var(--series-1)" }]}
          xLabel="Delivery time (min)"
          yLabel="Orders"
          unit="orders"
          labelEvery={5}
        />
      </ChartFigure>

      <div className="figure-grid">
        <ChartFigure
          title="By hour of the order"
          tag={MODEL_INPUT}
          description="Mean delivery time per order hour. No orders from 1 AM to 8 AM."
          takeaway="The strongest input: about 20 min at 8–10 AM, 31 min at 7–9 PM, 23 min late at night."
          table={{
            columns: [
              { label: "Hour" },
              { label: "Orders", numeric: true },
              { label: "Mean (min)", numeric: true },
            ],
            rows: hours.map((row) => [hourLabel(row.hour), row.orders, formatFixed(row.mean, 1)]),
          }}
        >
          <ColumnChart
            ariaLabel="Average delivery time by hour"
            data={hours.map((row) => ({
              label: hourLabel(row.hour).replace(" ", ""),
              values: { mean: row.mean },
            }))}
            series={[{ id: "mean", name: "Average delivery time", color: "var(--series-1)" }]}
            yLabel="Average minutes"
            unit="min"
            digits={1}
            labelEvery={3}
          />
        </ChartFigure>

        <ChartFigure
          title="By day of the week"
          tag={NOT_USED}
          description="Mean delivery time per day."
          takeaway="Every day averages 25–28 min. Day matters far less than hour."
          table={{
            columns: [
              { label: "Day" },
              { label: "Orders", numeric: true },
              { label: "Mean (min)", numeric: true },
            ],
            rows: eda.by_day.map((row) => [row.label, row.orders, formatFixed(row.mean, 1)]),
          }}
        >
          <ColumnChart
            ariaLabel="Average delivery time by day of the week"
            data={eda.by_day.map((row) => ({
              label: row.label.slice(0, 3),
              values: { mean: row.mean },
            }))}
            series={[{ id: "mean", name: "Average delivery time", color: "var(--series-1)" }]}
            yLabel="Average minutes"
            unit="min"
            digits={1}
          />
        </ChartFigure>
      </div>

      <section className="tech-section" aria-labelledby="categories-title">
        <h2 id="categories-title">Delivery time by category</h2>
        <p>Box: middle half. Line: median. Whiskers: 1.5× box width. Hover for numbers.</p>
        <div className="figure-grid">
          {categories.map((category) => {
            let tag: typeof MODEL_INPUT | typeof ASSIGNED_INPUT | typeof NOT_USED = NOT_USED;
            let color = "var(--color-text-subtle)";

            if (category.model_input) {
              tag = MODEL_INPUT;
              color = "var(--series-1)";
            } else if (category.assigned_input) {
              tag = ASSIGNED_INPUT;
              color = "var(--series-4)";
            }

            return (
              <ChartFigure
                key={category.column}
                title={category.label}
                tag={tag}
                takeaway={CATEGORY_NOTES[category.column]}
                table={{
                  columns: [
                    { label: "Value" },
                    { label: "Orders", numeric: true },
                    { label: "Median", numeric: true },
                    { label: "Mean", numeric: true },
                  ],
                  rows: category.groups.map((group) => [
                    group.value,
                    group.count,
                    group.median,
                    formatFixed(group.mean, 1),
                  ]),
                }}
              >
                <BoxPlotChart
                  ariaLabel={`Delivery time by ${category.label.toLowerCase()}`}
                  groups={category.groups.map((group) => ({ ...group, label: group.value }))}
                  color={color}
                  domain={[0, 60]}
                  xLabel="Delivery time (min)"
                  unit="min"
                  labelWidth={96}
                />
              </ChartFigure>
            );
          })}
        </div>
      </section>

      <ChartFigure
        title="Road distance and delivery time"
        tag={MODEL_INPUT}
        description={`${formatCount(points.length)} of ${formatCount(eda.distance.orders)} routed orders. Line: mean per 2 km band. Shading: middle half.`}
        takeaway={`About 21 min under 4 km, 30 min at 16 km, then flat. Correlation ${formatFixed(eda.distance.pearson)}: distance explains only part of it.`}
        legend={[
          { name: "Average", color: "var(--series-2)", shape: "line" },
          { name: "Orders (sample)", color: "var(--series-1)", shape: "dot" },
        ]}
        table={{
          columns: [
            { label: "Road distance" },
            { label: "Orders", numeric: true },
            { label: "Mean (min)", numeric: true },
          ],
          rows: bins.map((bin) => [
            `${bin.from}–${bin.to} km`,
            bin.orders,
            formatFixed(bin.mean, 1),
          ]),
        }}
      >
        <LineChart
          ariaLabel="Scatter of road distance against delivery time, with the average per distance band"
          series={[
            {
              id: "mean",
              name: "Average",
              color: "var(--series-2)",
              points: bins.map((bin) => [(bin.from + bin.to) / 2, bin.mean]),
              band: bins.map((bin) => [(bin.from + bin.to) / 2, bin.q1, bin.q3]),
            },
          ]}
          clouds={[{ id: "orders", name: "Orders", color: "var(--series-1)", points }]}
          xDomain={[0, 40]}
          yDomain={[0, 60]}
          xLabel="Road distance (km)"
          yLabel="Delivery time (min)"
          unit="min"
          height={320}
        />
      </ChartFigure>

      <div className="figure-grid">
        <ChartFigure
          title="Missing values"
          description="Empty values per column, raw CSV against after cleaning. Road distance is added during routing."
          takeaway="Rows without a road distance are left out of training. Missing city and festival become “unknown”."
          legend={[
            { name: "In the CSV", color: "var(--ordinal-1)" },
            { name: "After cleaning", color: "var(--ordinal-3)" },
          ]}
          table={{
            columns: [
              { label: "Column" },
              { label: "In the CSV", numeric: true },
              { label: "After cleaning", numeric: true },
            ],
            rows: missing.map((row) => [
              row.label,
              row.raw_missing ?? "—",
              row.missing_after_cleaning ?? "—",
            ]),
          }}
        >
          <BarList
            format="count"
            labelWidth="9.5rem"
            series={[
              { id: "raw", name: "In the CSV", color: "var(--ordinal-1)" },
              { id: "cleaned", name: "After cleaning", color: "var(--ordinal-3)" },
            ]}
            rows={missing.map((row) => ({
              label: row.label,
              tag: inputLabel(row),
              values: { raw: row.raw_missing, cleaned: row.missing_after_cleaning },
            }))}
          />
        </ChartFigure>

        <ChartFigure
          title="Correlation with delivery time"
          description="Pearson correlation with delivery time. Blue rises with it, red falls."
          takeaway="Multiple deliveries and rider rating correlate most (both rider-assigned inputs). Among checkout inputs, road distance leads."
          table={{
            columns: [
              { label: "Column" },
              { label: "Pearson", numeric: true },
              { label: "Spearman", numeric: true },
              { label: "Orders", numeric: true },
            ],
            rows: eda.correlation.map((row) => [
              row.label,
              formatFixed(row.pearson, 3),
              formatFixed(row.spearman, 3),
              row.orders,
            ]),
          }}
        >
          <BarList
            format="signed2"
            signed
            max={0.5}
            labelWidth="9.5rem"
            series={[{ id: "pearson", name: "Pearson", color: "var(--series-1)" }]}
            rows={eda.correlation.map((row) => ({
              label: row.label,
              tag: inputLabel(row),
              values: { pearson: row.pearson },
            }))}
          />
        </ChartFigure>
      </div>
    </>
  );
}
