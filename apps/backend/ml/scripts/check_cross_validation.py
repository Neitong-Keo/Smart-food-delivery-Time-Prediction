"""Compare time-series cross-validation with the single validation split used in training.

Run after `python -m ml.scripts.train_models`, which writes the manifest it compares against:

    python -m ml.scripts.check_cross_validation

Writes ml/experiments/time-series-cv/results.json. Nothing used by the app changes.
"""

import argparse
import json
import sys

import pandas as pd

from ml import DEFAULT_DATASET_CONFIG_PATH, ML_BASE_DIR
from ml.cross_validation import N_SPLITS, compare_with_training, cross_validate_tuning
from ml.manifest import load_dataset_config, resolve_dataset_paths

OUTPUT_PATH = ML_BASE_DIR / "experiments" / "time-series-cv" / "results.json"


def main(argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser(description=__doc__.splitlines()[0])
    parser.add_argument("--folds", type=int, default=N_SPLITS, help=f"Number of folds (default: {N_SPLITS})")
    args = parser.parse_args(argv)

    config = load_dataset_config(DEFAULT_DATASET_CONFIG_PATH)
    paths = resolve_dataset_paths(DEFAULT_DATASET_CONFIG_PATH)
    if not paths.routed_parquet.is_file() or not paths.model_manifest.is_file():
        print(
            "[ml.scripts.check_cross_validation] Run 'python -m ml.scripts.train_models' first.",
            file=sys.stderr,
        )
        return 1

    serving = config["serving"]
    cv = cross_validate_tuning(
        pd.read_parquet(paths.routed_parquet),
        serving["model_features"],
        config["schema"]["target_column"],
        serving["blocked_road_distance_km"],
        n_splits=args.folds,
    )
    manifest = json.loads(paths.model_manifest.read_text(encoding="utf-8"))
    rows = compare_with_training(cv, manifest)

    print(f"{cv['n_splits']} folds on {cv['development_orders']} orders, test on {cv['test_orders']}")
    for row in rows:
        verdict = "same setting" if row["same_parameters"] else f"CV picks {row['cv_parameters']}"
        print(
            f"{row['name']}: test MAE {row['single_split_test_mae']:.3f} min with the single split, "
            f"{row['cv_test_mae']:.3f} min with CV ({verdict})"
        )
    print(
        f"Selected model: {manifest['model_name']} with the single split, "
        f"{cv['models'][cv['selected_model_id']]['name']} with CV"
    )

    OUTPUT_PATH.parent.mkdir(parents=True, exist_ok=True)
    OUTPUT_PATH.write_text(json.dumps({**cv, "comparison": rows}, indent=2, default=str), encoding="utf-8")
    print(f"Saved {OUTPUT_PATH.relative_to(ML_BASE_DIR.parent)}")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
