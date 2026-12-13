/** Chart colors and number formats shared by the technical pages. No report data here,
 * so client components can import it without bundling the JSON. */

/** Each model keeps one color on every chart. */
export const MODEL_COLORS: Record<string, string> = {
  median: "var(--series-3)",
  linear_regression: "var(--series-4)",
  decision_tree: "var(--series-1)",
  random_forest: "var(--series-5)",
  xgboost: "var(--series-2)",
};

/** The partition colours of the notebook's split chart (04_report_figures.ipynb). */
export const PARTITION_COLORS = {
  training: "#147d82",
  validation: "#b94d25",
  test: "#344963",
} as const;

const integer = new Intl.NumberFormat("en-US");
export const formatCount = (value: number) => integer.format(value);
export const formatFixed = (value: number, digits = 2) =>
  value.toLocaleString("en-US", { minimumFractionDigits: digits, maximumFractionDigits: digits });
export const formatSigned = (value: number, digits = 2) =>
  `${value > 0 ? "+" : value < 0 ? "−" : ""}${formatFixed(Math.abs(value), digits)}`;
export const formatPercent = (part: number, whole: number, digits = 1) =>
  `${((100 * part) / whole).toFixed(digits)}%`;

const PARAMETER_NAMES: Record<string, string> = {
  max_depth: "depth",
  min_samples_leaf: "min leaf",
  learning_rate: "learning rate",
  n_estimators: "trees",
  strategy: "strategy",
  positive: "positive coefficients",
};

/** The short name of a tuning setting, e.g. "depth" for max_depth. */
export const parameterLabel = (key: string) => PARAMETER_NAMES[key] ?? key;

/** A setting's value as shown on the pages: booleans become yes or no. */
export const formatParameterValue = (value: string | number | boolean) =>
  typeof value === "boolean" ? (value ? "yes" : "no") : String(value);

/** "max_depth 5, learning_rate 0.03" for a tuning trial. */
export function formatParameters(parameters: Record<string, string | number | boolean>): string {
  return Object.entries(parameters)
    .map(([key, value]) => `${parameterLabel(key)} ${formatParameterValue(value)}`)
    .join(", ");
}
