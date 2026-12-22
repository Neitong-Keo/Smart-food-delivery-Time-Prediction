"""Check that the deployed ETA API and technical report describe the same release."""

import argparse
import json
import math
from pathlib import Path
from urllib.request import urlopen


# The report rounds to four decimals and refits differ slightly between platforms. A neural network
# differs more, because small rounding differences build up over its many gradient descent steps.
SCORE_TOLERANCE = 0.002
SCORE_TOLERANCES = {"neural_network": 0.1}


def check_model_release(report: dict, info: dict, catalog: dict) -> None:
    if info["model_status"] != "live" or sorted(info["feature_columns"]) != sorted(
        feature["column"] for feature in report["features"]
    ):
        raise ValueError("The selected model is unavailable or uses different inputs from the technical report.")

    expected_models = {model["id"]: model for model in report["models"]}
    served_models = {model["id"]: model for model in catalog["models"]}
    if catalog["selected_model_id"] != report["selected_model_id"] or served_models.keys() != expected_models.keys():
        raise ValueError("The served model catalog does not match the technical report.")
    for model_id, expected in expected_models.items():
        served = served_models[model_id]
        if served["status"] != "live" or served["selected"] != expected["selected"]:
            raise ValueError(f"The model {model_id} has the wrong serving status.")
        tolerance = SCORE_TOLERANCES.get(model_id, SCORE_TOLERANCE)
        for partition in ("validation", "test"):
            scores = served.get(partition) or {}
            for metric in ("mae", "rmse", "r2"):
                if metric not in scores or not math.isclose(scores[metric], expected[partition][metric], abs_tol=tolerance):
                    raise ValueError(f"The model {model_id} has different {partition} {metric} from the report.")


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("base_url")
    parser.add_argument("report", type=Path)
    args = parser.parse_args()

    def get_json(path: str) -> dict:
        with urlopen(f"{args.base_url.rstrip('/')}/{path}", timeout=15) as response:
            return json.load(response)

    try:
        report = json.loads(args.report.read_text(encoding="utf-8"))
        if get_json("report/model.json") != report:
            raise ValueError("The deployed technical report does not match the release revision.")
        check_model_release(report, get_json("api/model"), get_json("api/models"))
    except (OSError, ValueError, KeyError) as error:
        parser.exit(1, f"{error}\n")
