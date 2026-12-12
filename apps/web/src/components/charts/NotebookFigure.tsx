/**
 * A chart drawn by `ml/notebooks/04_report_figures.ipynb`, which saves every
 * figure to `public/report/figures/<name>.png`. The same images are used in the
 * written report. Rerun the notebook after retraining and exporting the report.
 */
export function NotebookFigure({ name, alt }: { name: string; alt: string }) {
  return <img className="notebook-figure" src={`/report/figures/${name}.png`} alt={alt} loading="lazy" decoding="async" />;
}
