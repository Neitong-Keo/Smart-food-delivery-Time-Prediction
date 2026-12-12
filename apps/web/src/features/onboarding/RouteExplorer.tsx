"use client";

import { useState } from "react";

import { Select } from "@/components/ui/Select";

import {
  DEFAULT_ROUTE_SCENARIO,
  SAMPLE_ROUTE_SCENARIOS,
  type TrafficLevel,
  type WeatherCondition,
  estimateIllustrativeEta,
} from "@/features/onboarding/roadKit";

export function RouteExplorer() {
  const [selectedScenarioId, setSelectedScenarioId] = useState(DEFAULT_ROUTE_SCENARIO.id);
  const [distanceKm, setDistanceKm] = useState<number>(DEFAULT_ROUTE_SCENARIO.distanceKm);
  const [traffic, setTraffic] = useState<TrafficLevel>(DEFAULT_ROUTE_SCENARIO.traffic);
  const [weather, setWeather] = useState<WeatherCondition>(DEFAULT_ROUTE_SCENARIO.weather);

  const selectedScenario =
    SAMPLE_ROUTE_SCENARIOS.find((scenario) => scenario.id === selectedScenarioId) ??
    DEFAULT_ROUTE_SCENARIO;

  const estimate = estimateIllustrativeEta(distanceKm, traffic, weather);
  const distanceScale = distanceKm / selectedScenario.distanceKm;

  const applyScenario = (scenarioId: string) => {
    const match = SAMPLE_ROUTE_SCENARIOS.find((item) => item.id === scenarioId);
    if (!match) return;

    setSelectedScenarioId(match.id);
    setDistanceKm(match.distanceKm);
    setTraffic(match.traffic);
    setWeather(match.weather);
  };

  return (
    <section id="route-preview-card" className="card" aria-labelledby="route-preview-title">
      <h2 id="route-preview-title" className="card-title">Sample route explorer</h2>
      <p className="muted-text">Change the route conditions to see how the estimate responds.</p>

      <div className="scenario-tabs" role="group" aria-label="Sample route presets">
        {SAMPLE_ROUTE_SCENARIOS.map((scenario) => (
          <button
            key={scenario.id}
            type="button"
            className={`scenario-tab ${scenario.id === selectedScenario.id ? "scenario-tab-active" : ""}`}
            aria-pressed={scenario.id === selectedScenario.id}
            onClick={() => applyScenario(scenario.id)}
          >
            {scenario.name}
          </button>
        ))}
      </div>

      <div className="route-grid">
        <div className="controls-column">
          <div className="field-group">
            <label htmlFor="distance-slider" className="field-label">
              Route distance <strong aria-hidden="true">{distanceKm.toFixed(1)} km</strong>
            </label>
            <input
              id="distance-slider"
              type="range"
              min={1}
              max={18}
              step={0.1}
              value={distanceKm}
              aria-valuetext={`${distanceKm.toFixed(1)} kilometers`}
              onChange={(event) => setDistanceKm(Number(event.target.value))}
            />
          </div>

          <div className="field-group">
            <label htmlFor="traffic-select" className="field-label">Traffic level</label>
            <Select<TrafficLevel>
              id="traffic-select"
              value={traffic}
              options={[
                { value: "light", label: "Light traffic" },
                { value: "moderate", label: "Moderate congestion" },
                { value: "heavy", label: "Heavy rush-hour traffic" },
              ]}
              onChange={setTraffic}
            />
          </div>

          <div className="field-group">
            <label htmlFor="weather-select" className="field-label">Weather condition</label>
            <Select<WeatherCondition>
              id="weather-select"
              value={weather}
              options={[
                { value: "clear", label: "Clear skies" },
                { value: "rain", label: "Rain" },
                { value: "storm", label: "Heavy storm" },
              ]}
              onChange={setWeather}
            />
          </div>
        </div>

        <div className="eta-panel">
          <p className="eyebrow">Illustrative estimate</p>
          <p className="eta-value" aria-live="polite">{estimate.totalMinutes} minutes</p>
          <p className="muted-text">Includes sample kitchen prep and travel time.</p>

          <dl className="breakdown-list">
            <div className="breakdown-row">
              <dt>Kitchen prep (sample)</dt>
              <dd>{estimate.prepMinutes} min</dd>
            </div>
            <div className="breakdown-row">
              <dt>Base distance travel</dt>
              <dd>{estimate.baseTravelMinutes} min</dd>
            </div>
            <div className="breakdown-row">
              <dt>Traffic impact ({traffic})</dt>
              <dd>+{estimate.trafficPenaltyMinutes} min</dd>
            </div>
            <div className="breakdown-row">
              <dt>Weather impact ({weather})</dt>
              <dd>+{estimate.weatherPenaltyMinutes} min</dd>
            </div>
          </dl>
        </div>

        <ol className="waypoint-list" aria-label="Sample route waypoints">
          {selectedScenario.waypoints.map((waypoint) => (
            <li key={waypoint.id} className="waypoint-item">
              <span className="waypoint-role">{waypoint.role}</span>
              <span>{waypoint.label}</span>
              <span className="waypoint-km">
                {(waypoint.distanceFromStartKm * distanceScale).toFixed(1)} km
              </span>
            </li>
          ))}
        </ol>
      </div>
    </section>
  );
}
