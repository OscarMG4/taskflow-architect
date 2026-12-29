import os
from dataclasses import replace
from datetime import UTC, datetime, timedelta
from uuid import uuid4

import pytest

from taskflow_worker.errors import StoreUnavailableError
from taskflow_worker.models import Metrics, TaskFact
from taskflow_worker.postgres import PostgresMetricsStore

if "TEST_DB_HOST" not in os.environ:
    pytest.skip("needs a PostgreSQL in TEST_DB_HOST", allow_module_level=True)

NOW = datetime(2026, 1, 1, 9, tzinfo=UTC)
PARAMS = {
    "host": os.environ["TEST_DB_HOST"],
    "dbname": "postgres",
    "user": "postgres",
    "password": "test",
}
store = PostgresMetricsStore(PARAMS)


def new_fact(owner_id: str) -> TaskFact:
    return TaskFact(str(uuid4()), owner_id, "pending", 1, NOW, None, False)


def completed(fact: TaskFact, hours: int) -> TaskFact:
    return replace(fact, status="completed", version=2, completed_at=NOW + timedelta(hours=hours))


def test_calculates_metrics_for_one_owner_only() -> None:
    owner = str(uuid4())
    store.apply(new_fact(owner))
    store.apply(completed(new_fact(owner), hours=1))
    store.apply(completed(new_fact(owner), hours=3))
    store.apply(new_fact(str(uuid4())))

    assert store.metrics(owner) == Metrics(1, 0, 2, 7200.0)


def test_an_owner_without_tasks_has_no_average() -> None:
    assert store.metrics(str(uuid4())) == Metrics(0, 0, 0, None)


def test_a_repeated_event_changes_nothing() -> None:
    fact = new_fact(str(uuid4()))
    assert store.apply(fact) is True
    assert store.apply(fact) is False
    assert store.metrics(fact.owner_id).pending == 1


def test_a_late_event_does_not_overwrite_a_newer_one() -> None:
    fact = new_fact(str(uuid4()))
    store.apply(completed(fact, hours=1))
    assert store.apply(fact) is False
    assert store.metrics(fact.owner_id).completed == 1


def test_a_late_event_does_not_revive_a_deleted_task() -> None:
    fact = new_fact(str(uuid4()))
    store.apply(replace(fact, version=2, deleted=True))
    store.apply(fact)
    assert store.metrics(fact.owner_id) == Metrics(0, 0, 0, None)


def test_reports_an_unreachable_database_as_temporary() -> None:
    with pytest.raises(StoreUnavailableError):
        PostgresMetricsStore({**PARAMS, "port": 1}).metrics(str(uuid4()))
