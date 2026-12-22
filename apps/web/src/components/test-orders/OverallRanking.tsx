"use client";

import { Trophy, X } from "lucide-react";
import { useRef } from "react";

import { useModelList } from "@/hooks/use-model-list";

/** A button that opens every model's ranking over the whole test set. */
export function OverallRanking({ orders }: { orders: number | null }) {
  const dialog = useRef<HTMLDialogElement | null>(null);
  const { list, error, retry } = useModelList();
  const ranked = (list?.models ?? [])
    .flatMap((model) => (model.test ? [{ ...model, test: model.test }] : []))
    .sort((a, b) => a.test.mae - b.test.mae);

  return (
    <>
      <button type="button" className="button button-primary" onClick={() => dialog.current?.showModal()}>
        <Trophy size={16} aria-hidden /> Overall ranking
      </button>

      <dialog
        ref={dialog}
        className="ranking-dialog"
        aria-labelledby="overall-ranking-title"
        // A click on the dialog element itself is a click on the backdrop.
        onClick={(event) => {
          if (event.target === event.currentTarget) event.currentTarget.close();
        }}
      >
        <div className="ranking-dialog-body">
          <div className="ranking-dialog-head">
            <h2 id="overall-ranking-title">
              Overall ranking{orders ? ` on ${orders.toLocaleString("en-US")} test orders` : ""}
            </h2>
            <button
              type="button"
              className="button button-ghost icon-button"
              aria-label="Close"
              onClick={() => dialog.current?.close()}
            >
              <X size={18} aria-hidden />
            </button>
          </div>

          {ranked.length > 0 ? (
            <table className="result-table check-table">
              <thead>
                <tr>
                  <th scope="col" className="result-rank">
                    #
                  </th>
                  <th scope="col">Model</th>
                  <th scope="col" className="is-numeric">
                    Avg error (MAE)
                  </th>
                  <th scope="col" className="is-numeric">
                    RMSE
                  </th>
                  <th scope="col" className="is-numeric">
                    R²
                  </th>
                </tr>
              </thead>
              <tbody>
                {ranked.map((model, index) => (
                  <tr key={model.id} aria-current={index === 0 ? "true" : undefined}>
                    <td className="result-rank">{index + 1}</td>
                    <th scope="row">
                      {model.name}
                      {model.selected && <span className="result-table-tag">Demo</span>}
                    </th>
                    <td className="is-numeric">{model.test.mae.toFixed(2)} min</td>
                    <td className="is-numeric">{model.test.rmse.toFixed(2)} min</td>
                    <td className="is-numeric">{model.test.r2.toFixed(3)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          ) : error ? (
            <p>
              {error}{" "}
              <button type="button" className="button button-secondary" onClick={retry}>
                Try again
              </button>
            </p>
          ) : (
            <p>{list ? "No test scores are available. Run the API with the trained models." : "Loading the ranking"}</p>
          )}
        </div>
      </dialog>
    </>
  );
}
