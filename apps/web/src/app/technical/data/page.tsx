import type { Metadata } from "next";

import { DatasetTable } from "@/components/technical/DatasetTable";
import { eda, formatCount } from "@/lib/report";

export const metadata: Metadata = { title: "Dataset" };

export default function DatasetPage() {
  return (
    <>
      <header>
        <p className="tech-eyebrow">1. Dataset</p>
        <h1 className="page-heading">The delivery orders</h1>
        <p className="tech-lede">
          {formatCount(eda.rows)} delivered orders from {eda.cities} Indian cities, {eda.first_order} to{" "}
          {eda.last_order}. Source:{" "}
          <a className="text-link" href="https://www.kaggle.com/datasets/saurabhbadole/zomato-delivery-operations-analytics-dataset">
            Zomato delivery dataset on Kaggle
          </a>
          .
        </p>
      </header>

      <section className="tech-section" aria-labelledby="versions-title">
        <h2 id="versions-title">Two versions of the same rows</h2>
        <ul className="bullets">
          <li>
            <strong>Raw CSV:</strong> as downloaded. All text, <code>NaN</code> for missing, city typo{" "}
            <code>Metropolitian</code>.
          </li>
          <li>
            <strong>Cleaned:</strong> typed values, one order timestamp, impossible values cleared, straight-line and
            road distances added. Orange underline marks a checkout model field.
          </li>
        </ul>
        <p>Click a header to sort. Search covers every text column. Download exports the filtered rows.</p>
      </section>

      <DatasetTable />
    </>
  );
}
