import json
from datetime import UTC, datetime

import pytest

from taskflow_worker.errors import InvalidMessageError
from taskflow_worker.exporters import EXPORTERS
from taskflow_worker.messages import MessageParser
from taskflow_worker.models import ReportRequest, TaskFact

from .builders import CONTRACTS_DIR, encode, report_request, task_event

parser = MessageParser(CONTRACTS_DIR)


def test_reads_a_completed_task() -> None:
    event = task_event(
        "task.status_changed",
        status="completed",
        version=2,
        completedAt="2026-01-01T10:00:00.000Z",
    )

    fact = parser.parse(encode(event))

    assert isinstance(fact, TaskFact)
    assert (fact.status, fact.version, fact.deleted) == ("completed", 2, False)
    assert fact.completed_at == datetime(2026, 1, 1, 10, tzinfo=UTC)


def test_reads_a_report_request() -> None:
    request = parser.parse(encode(report_request(format="csv")))
    assert isinstance(request, ReportRequest)
    assert request.format == "csv"


def test_ignores_fields_it_does_not_know() -> None:
    assert parser.parse(encode({**task_event(), "added_later": True}))


@pytest.mark.parametrize(
    "body",
    [
        b"not json",
        b"[]",
        encode(task_event("task.archived")),
        encode(task_event(status="completed")),
        encode(task_event(id="1")),
        encode(task_event(createdAt="yesterday")),
        encode(report_request(format="pdf")),
        encode(report_request(id="../../etc/passwd")),
    ],
)
def test_rejects_messages_that_break_the_contract(body: bytes) -> None:
    with pytest.raises(InvalidMessageError):
        parser.parse(body)


def test_there_is_an_exporter_for_every_format_in_the_contract() -> None:
    schema = json.loads((CONTRACTS_DIR / "report-requested.schema.json").read_text())
    formats = schema["properties"]["report"]["properties"]["format"]["enum"]
    assert set(EXPORTERS) == set(formats)
