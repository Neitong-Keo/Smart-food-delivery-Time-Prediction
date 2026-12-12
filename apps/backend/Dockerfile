FROM python:3.12-slim AS runtime

ENV PYTHONDONTWRITEBYTECODE=1 \
    PYTHONUNBUFFERED=1

WORKDIR /app

COPY requirements.txt model-constraints.txt ./
RUN pip install --no-cache-dir -r requirements.txt -c model-constraints.txt

COPY app ./app
COPY ml ./ml
COPY pyproject.toml ./

EXPOSE 8600

CMD ["python", "-m", "uvicorn", "app.main:app", "--host", "0.0.0.0", "--port", "8600"]

FROM runtime AS training
COPY requirements-training.txt ./
RUN pip install --no-cache-dir -r requirements-training.txt -c model-constraints.txt
RUN OPENBLAS_NUM_THREADS=1 OMP_NUM_THREADS=2 python -m ml.scripts.train_models

FROM runtime AS release
# test_predictions.csv lets the API rank models on test orders like each new one.
COPY --from=training /app/ml/artifacts/v1/model.joblib /app/ml/artifacts/v1/manifest.json /app/ml/artifacts/v1/metrics.json /app/ml/artifacts/v1/test_predictions.csv /app/ml/artifacts/v1/
COPY --from=training /app/ml/artifacts/v1/models/ /app/ml/artifacts/v1/models/
COPY --from=training /app/ml/artifacts/v1/assigned/model.joblib /app/ml/artifacts/v1/assigned/manifest.json /app/ml/artifacts/v1/assigned/metrics.json /app/ml/artifacts/v1/assigned/test_predictions.csv /app/ml/artifacts/v1/assigned/
COPY --from=training /app/ml/artifacts/v1/assigned/models/ /app/ml/artifacts/v1/assigned/models/

FROM runtime AS local

