"use client";

export interface ModelOption {
  id: string;
  name: string;
  /** Chosen in training for the lowest validation error. */
  selected: boolean;
  unavailable?: boolean;
}

interface ModelPickerProps {
  models: ModelOption[];
  value: string;
  onChange: (modelId: string) => void;
}

/** Choose which model's ETA is highlighted. */
export function ModelPicker({ models, value, onChange }: ModelPickerProps) {
  if (models.length < 2) return null;

  return (
    <label className="field">
      <span className="field-label">Model</span>
      <select className="select-input" value={value} onChange={(event) => onChange(event.target.value)}>
        {models.map((model) => (
          <option key={model.id} value={model.id} disabled={model.unavailable}>
            {model.name}{model.unavailable ? " (unavailable)" : model.selected ? " (default)" : ""}
          </option>
        ))}
      </select>
    </label>
  );
}
