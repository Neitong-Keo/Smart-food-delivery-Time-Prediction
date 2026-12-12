"""Train and export the road-distance ETA models used by the app.

Two sets of five models: `checkout` (what the customer sees when ordering) and
`assigned` (the update once a rider accepts the order). Both by default:

    python -m ml.scripts.train_models [--stage checkout|assigned|all]
"""

import argparse
import sys

from ml.model_training import STAGES, run_model_training


def main(argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser(description=__doc__.splitlines()[0])
    parser.add_argument("--stage", choices=[*STAGES, "all"], default="all")
    stages = STAGES if (stage := parser.parse_args(argv).stage) == "all" else (stage,)

    for stage in stages:
        try:
            report = run_model_training(stage=stage)
        except (OSError, ValueError) as exc:
            print(f"[ml.scripts.train_models] {stage}: {exc}", file=sys.stderr)
            return 1

        print(f"== {stage} models: {', '.join(report['features'])}")
        for name, scores in report["validation"].items():
            print(
                f"{name}: validation MAE {scores['mae']:.3f} min, "
                f"RMSE {scores['rmse']:.3f} min, R² {scores['r2']:.3f}"
            )
        for model in report["models"].values():
            test = model["test"]
            marker = " (selected)" if model["selected"] else ""
            print(
                f"{model['name']}{marker}: test MAE {test['mae']:.3f} min, "
                f"RMSE {test['rmse']:.3f} min, R² {test['r2']:.3f}"
            )
    print(
        "Saved each stage's selected model, every refitted candidate under models/, metrics, "
        "evaluation plot, and test predictions under ml/artifacts/v1/ (assigned/ for rider-assigned)."
    )
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
