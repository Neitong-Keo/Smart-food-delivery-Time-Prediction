"""Fit the Bengaluru delivery scenario model and export its coefficients for the web demo."""

import json
from pathlib import Path

import numpy as np
import pandas as pd
from scipy.sparse import hstack
from sklearn.impute import SimpleImputer
from sklearn.linear_model import Ridge
from sklearn.metrics import mean_absolute_error
from sklearn.pipeline import Pipeline, make_pipeline
from sklearn.preprocessing import OneHotEncoder, StandardScaler

from ml.manifest import load_dataset_config, resolve_dataset_paths
from ml.train import split_routed_orders

OUTPUT = Path(__file__).resolve().parents[3] / "web" / "src" / "lib" / "delivery-scenarios.json"
LOCAL_DRIVER_PREFIX = "BANGRES"
DISTANCE = "road_distance_km"
RATING = "Delivery_person_Ratings"
CATEGORIES = {
    "driver": "Delivery_person_ID",
    "weather": "Weather_conditions",
    "traffic": "Road_traffic_density",
    "deliveries": "multiple_deliveries",
    "hour": "order_hour",
    "area": "City",
    "festival": "Festival",
}


def bengaluru_orders(frame: pd.DataFrame) -> pd.DataFrame:
    local = frame["Delivery_person_ID"].str.startswith(LOCAL_DRIVER_PREFIX, na=False)
    return frame.loc[local].dropna(subset=list(CATEGORIES.values()))


def fit_scenarios(train: pd.DataFrame, target: str, alpha: float) -> tuple[OneHotEncoder, Pipeline, Ridge]:
    encoder = OneHotEncoder(handle_unknown="ignore").fit(train[list(CATEGORIES.values())].astype(str))
    rating_transform = make_pipeline(SimpleImputer(strategy="median"), StandardScaler()).fit(train[[RATING]])
    model = Ridge(alpha=alpha, solver="lsqr", tol=1e-8).fit(design(train, encoder, rating_transform), train[target])
    return encoder, rating_transform, model


def design(frame: pd.DataFrame, encoder: OneHotEncoder, rating_transform: Pipeline):
    categories = encoder.transform(frame[list(CATEGORIES.values())].astype(str))
    rating = rating_transform.transform(frame[[RATING]])
    return hstack([frame[[DISTANCE]].to_numpy(dtype=float), rating, categories], format="csr")


def export_scenarios() -> None:
    config = load_dataset_config()
    target = config["schema"]["target_column"]
    limits = config["serving"]["blocked_road_distance_km"]
    records = pd.read_parquet(resolve_dataset_paths().routed_parquet)
    split = split_routed_orders(records, target, limits).split
    train, validation, test = map(bengaluru_orders, (split.train, split.validation, split.test))

    validation_scores = {}
    for alpha in (1, 5, 20, 50):
        encoder, rating_transform, model = fit_scenarios(train, target, alpha)
        predicted = model.predict(design(validation, encoder, rating_transform))
        validation_scores[alpha] = mean_absolute_error(validation[target], predicted)
    alpha = min(validation_scores, key=validation_scores.__getitem__)
    fitted = pd.concat([train, validation])
    encoder, rating_transform, model = fit_scenarios(fitted, target, alpha)

    effects = {}
    start = 2
    for key, categories in zip(CATEGORIES, encoder.categories_, strict=True):
        stop = start + len(categories)
        effects[key] = dict(zip(categories, model.coef_[start:stop], strict=True))
        start = stop

    counts = fitted["Delivery_person_ID"].value_counts()
    driver_ratings = fitted.groupby("Delivery_person_ID")[RATING].median()
    typical_rating = float(rating_transform.named_steps["simpleimputer"].statistics_[0])
    scaler = rating_transform.named_steps["standardscaler"]
    rating_center = float(scaler.mean_[0])
    rating_per_point = float(model.coef_[1] / scaler.scale_[0])

    check = test[DISTANCE].to_numpy(dtype=float) * model.coef_[0] + model.intercept_
    ratings = test[RATING].fillna(typical_rating).to_numpy(dtype=float)
    check += (ratings - rating_center) * rating_per_point
    for key, column in CATEGORIES.items():
        check += test[column].astype(str).map(effects[key]).fillna(0).to_numpy(dtype=float)
    predictions = model.predict(design(test, encoder, rating_transform))
    np.testing.assert_allclose(check, predictions, atol=1e-10)

    data = {
        "intercept": model.intercept_,
        "distancePerKm": model.coef_[0],
        "distanceRange": [float(fitted[DISTANCE].min()), float(fitted[DISTANCE].max())],
        "typicalDriver": float(np.average([effects["driver"][key] for key in counts.index], weights=counts)),
        "rating": {
            "typical": typical_rating,
            "center": rating_center,
            "minutesPerPoint": rating_per_point,
            "options": sorted(float(value) for value in fitted[RATING].dropna().unique()),
        },
        "drivers": {
            key: {
                "effect": effect,
                "orders": int(counts[key]),
                "rating": float(driver_ratings[key]) if pd.notna(driver_ratings[key]) else None,
            }
            for key, effect in effects.pop("driver").items()
        },
        "effects": effects,
        "evaluation": {
            "alpha": alpha,
            "testOrders": len(test),
            "testMae": float(mean_absolute_error(test[target], predictions)),
        },
    }
    OUTPUT.write_text(json.dumps(data, indent=2, allow_nan=False) + "\n", encoding="utf-8", newline="\n")
    print(f"Exported {len(counts)} drivers. Test MAE: {data['evaluation']['testMae']:.2f} minutes on {len(test)} orders.")


if __name__ == "__main__":
    export_scenarios()
