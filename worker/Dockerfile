FROM python:3.14-slim AS base
ENV PYTHONDONTWRITEBYTECODE=1 PYTHONUNBUFFERED=1 CONTRACTS_DIR=/app/contracts
WORKDIR /app
COPY requirements.txt ./
RUN pip install --no-cache-dir --disable-pip-version-check --root-user-action=ignore -r requirements.txt
COPY --from=contracts . ./contracts
COPY taskflow_worker ./taskflow_worker

FROM base AS test
COPY requirements-dev.txt pyproject.toml ./
RUN pip install --no-cache-dir --disable-pip-version-check --root-user-action=ignore -r requirements-dev.txt
COPY tests ./tests
CMD ["pytest"]

FROM base
RUN useradd --uid 1000 --no-create-home worker && install -d -o worker -g worker /data/reports
USER worker
CMD ["python", "-m", "taskflow_worker"]
