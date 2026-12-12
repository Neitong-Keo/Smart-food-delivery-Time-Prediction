import type { Metadata } from "next";
import Link from "next/link";

import { ChartFigure } from "@/components/charts/ChartFigure";
import { NotebookFigure } from "@/components/charts/NotebookFigure";
import { eda, formatCount, formatFixed } from "@/lib/report";

export const metadata: Metadata = { title: "Exploratory analysis" };

const MODEL_INPUT = { label: "Model input" } as const;
const NOT_USED = { label: "Not used", tone: "muted" } as const;
const CATEGORY_NOTES: Record<string, string> = {
  Type_of_order: "All four types take about the same time. Dropping it barely changed validation error.",
  Festival: "About 45 min against 26. Rare, but a big effect.",
  City: "Semi-urban is far slower. Metropolitan is a few minutes slower than urban.",
  Weather_conditions: "Sunny is faster.",
  Road_traffic_density: "A jam adds about 10 min over low traffic.",
  multiple_deliveries: "2 or 3 extra deliveries take far longer.",
  Vehicle_condition: "Condition 0 is about 6 min slower.",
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

function inputLabel(row: { column: string; model_input: boolean }): string | undefined {
  if (row.column === "Restaurant_latitude") return "Used for routing";
  if (row.model_input) return MODEL_INPUT.label;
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
  const bins = eda.distance.bins.filter((bin) => bin.to <= 40);

  return (
    <>
      <header>
        <p className="tech-eyebrow">2. Exploratory analysis</p>
        <h1 className="page-heading">What drives delivery time</h1>
        <p className="tech-lede">
          Two questions per column: does it change delivery time, and is it known when the estimate is made?
        </p>
      </header>

      <div className="callout">
        <p className="callout-title">The estimate is made once a rider accepts the order</p>
        <p>
          So the models can use the rider, the weather, the traffic and other orders on the trip. Columns tagged{" "}
          <strong>Model input</strong> are used. The rest are <strong>Not used</strong>:{" "}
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
        <NotebookFigure name="eda-delivery-time" alt="Histogram of delivery time in minutes" />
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
          <NotebookFigure name="eda-by-hour" alt="Average delivery time by hour of the order" />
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
          <NotebookFigure name="eda-by-day" alt="Average delivery time by day of the week" />
        </ChartFigure>
      </div>

      <section className="tech-section" aria-labelledby="categories-title">
        <h2 id="categories-title">Delivery time by category</h2>
        <p>Box: middle half. Line: median. Whiskers: 1.5× box width. Teal columns are model inputs.</p>
        <div className="figure-grid">
          {categories.map((category) => {
            const tag = category.model_input ? MODEL_INPUT : NOT_USED;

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
                <NotebookFigure
                  name={`eda-category-${category.column}`}
                  alt={`Box plots of delivery time by ${category.label.toLowerCase()}`}
                />
              </ChartFigure>
            );
          })}
        </div>
      </section>

      <ChartFigure
        title="Road distance and delivery time"
        tag={MODEL_INPUT}
        description={`${formatCount(eda.distance.orders)} routed orders. Darker hexagons hold more orders. Line: mean per 2 km band. Shading: middle half.`}
        takeaway={`About 21 min under 4 km, 30 min at 16 km, then flat. Correlation ${formatFixed(eda.distance.pearson)}: distance explains only part of it.`}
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
        <NotebookFigure
          name="eda-distance"
          alt="Density of orders by road distance and delivery time, with the mean and middle half per 2 km band"
        />
      </ChartFigure>

      <div className="figure-grid">
        <ChartFigure
          title="Missing values"
          description="Empty values per column, raw CSV against after cleaning. Road distance is added during routing."
          takeaway="Rows without a road distance are left out of training. Missing city and festival become “unknown”."
          table={{
            columns: [
              { label: "Column" },
              { label: "In the CSV", numeric: true },
              { label: "After cleaning", numeric: true },
              { label: "Use" },
            ],
            rows: missing.map((row) => [
              row.label,
              row.raw_missing ?? "—",
              row.missing_after_cleaning ?? "—",
              inputLabel(row) ?? "—",
            ]),
          }}
        >
          <NotebookFigure name="eda-missing" alt="Empty values per column in the CSV and after cleaning" />
        </ChartFigure>

        <ChartFigure
          title="Correlation with delivery time"
          description="Pearson correlation with delivery time. Teal rises with it, red falls. * marks a model input."
          takeaway="Multiple deliveries and rider rating correlate most. Road distance comes next."
          table={{
            columns: [
              { label: "Column" },
              { label: "Pearson", numeric: true },
              { label: "Spearman", numeric: true },
              { label: "Orders", numeric: true },
              { label: "Use" },
            ],
            rows: eda.correlation.map((row) => [
              row.label,
              formatFixed(row.pearson, 3),
              formatFixed(row.spearman, 3),
              row.orders,
              inputLabel(row) ?? "—",
            ]),
          }}
        >
          <NotebookFigure name="eda-correlation" alt="Pearson correlation of each numeric column with delivery time" />
        </ChartFigure>
      </div>
    </>
  );
}
