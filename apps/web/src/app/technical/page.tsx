import type { Metadata } from "next";
import Link from "next/link";

import {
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
          The checkout models predict the delivery duration recorded in the dataset, which the app uses to estimate
          arrival. The four checkout inputs are road distance, order hour, city type and festival status.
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
          <dt>Checkout inputs</dt>
          <dd>{modelReport.features.length}</dd>
          <dd className="stat-note">All known at order time</dd>
        </div>
        <div className="stat">
          <dt>{selectedModel.name} test error</dt>
          <dd>{formatFixed(selectedModel.test.mae)} min</dd>
          <dd className="stat-note">{testErrorNote}</dd>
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
          The {modelReport.models.length} checkout models are trained on the same orders and compared on the same newer orders. The{" "}
          <strong>median baseline</strong> predicts the same time for every order, so any useful
          model has to beat it. <strong>{selectedModel.name}</strong> had the lowest validation
          error, so the app uses it by default. The demo shows the predictions side by side.
        </p>
        <p>
          The demo also lets you vary the driver, rider rating, weather, traffic and additional deliveries for the
          same route. Those choices feed a <Link href="/technical/evaluation#scenario-title">Bengaluru scenario model</Link>.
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
