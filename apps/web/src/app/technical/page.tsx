import type { Metadata } from "next";
import Link from "next/link";

import {
  assignedReport,
  assignedSelected,
  baselineModel,
  eda,
  formatCount,
  formatFixed,
  modelReport,
  selectedModel,
} from "@/lib/report";
import { TECHNICAL_SECTIONS } from "@/lib/technical-sections";

export const metadata: Metadata = { title: "Technical report" };

const FLOW = [
  { title: "Raw CSV", body: `${formatCount(eda.rows)} Zomato orders, ${eda.columns} columns` },
  { title: "Clean", body: "Fix labels, parse times, clear impossible values" },
  { title: "Add road distance", body: "OSRM route for each restaurant and customer" },
  { title: "Split by time", body: "Older orders train, newer orders test" },
  { title: "Train and tune", body: `${modelReport.models.length} models on the same split` },
  { title: "Serve", body: "FastAPI loads the models for the demo" },
];

export default function TechnicalOverviewPage() {
  const used = modelReport.split.partitions.reduce((sum, partition) => sum + partition.rows, 0);
  let testErrorNote = "Mean absolute error";

  if (baselineModel) {
    const improvement = baselineModel.test.mae - selectedModel.test.mae;
    testErrorNote = `${formatFixed(improvement)} min better than the baseline`;
  }

  return (
    <>
      <header>
        <p className="tech-eyebrow">Technical report</p>
        <h1 className="page-heading">How the delivery time model works</h1>
        <p className="tech-lede">
          Predicts how many minutes an order takes, twice. At checkout from {modelReport.features.length} inputs: road
          distance, order hour, city type and festival. Once a rider accepts the order, from{" "}
          {assignedReport.features.length}: those plus rider rating, vehicle condition, other orders on the trip, weather
          and traffic.
        </p>
      </header>

      <dl className="stat-grid">
        <div className="stat">
          <dt>Orders in the dataset</dt>
          <dd>{formatCount(eda.rows)}</dd>
          <dd className="stat-note">
            {eda.first_order} to {eda.last_order}
          </dd>
        </div>
        <div className="stat">
          <dt>Orders used for the model</dt>
          <dd>{formatCount(used)}</dd>
          <dd className="stat-note">With a road distance and an order time</dd>
        </div>
        <div className="stat">
          <dt>Inputs</dt>
          <dd>
            {modelReport.features.length} → {assignedReport.features.length}
          </dd>
          <dd className="stat-note">At checkout, then with a rider</dd>
        </div>
        <div className="stat">
          <dt>{selectedModel.name} test error</dt>
          <dd>
            {formatFixed(selectedModel.test.mae)} → {formatFixed(assignedSelected.test.mae)} min
          </dd>
          <dd className="stat-note">Checkout: {testErrorNote.toLowerCase()}</dd>
        </div>
      </dl>

      <section className="tech-section" aria-labelledby="approach-title">
        <h2 id="approach-title">The approach</h2>
        <ol className="flow">
          {FLOW.map((step, index) => {
            let className = "flow-step";

            if (index === 4) {
              className += " flow-step-accent";
            }

            return (
              <li key={step.title} className={className}>
                <strong>
                  {index + 1}. {step.title}
                </strong>
                <span>{step.body}</span>
              </li>
            );
          })}
        </ol>
        <p>
          {modelReport.models.length} models, same train and test orders. The <strong>median baseline</strong> predicts
          one time for every order; a useful model must beat it. <strong>{selectedModel.name}</strong> had the lowest
          validation error, so it is the default.
        </p>
        <p>
          The same {assignedReport.models.length} model types are trained a second time for the{" "}
          <Link href="/technical/evaluation#assigned-title">rider-assigned estimate</Link>. Rider age, rider ID and
          a few other columns are left out on purpose:{" "}
          <Link href="/technical/training#left-out-title">see why</Link>.
        </p>
      </section>

      <section className="tech-section" aria-labelledby="sections-title">
        <h2 id="sections-title">Sections</h2>
        <ol className="toc">
          {TECHNICAL_SECTIONS.slice(1).map((section, index) => (
            <li key={section.href}>
              <Link href={section.href}>
                <span className="toc-number">{index + 1}</span>
                <span className="toc-title">{section.title}</span>
                <span className="toc-summary">{section.summary}</span>
              </Link>
            </li>
          ))}
        </ol>
      </section>
    </>
  );
}
