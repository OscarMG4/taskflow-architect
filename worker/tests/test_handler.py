import json
from pathlib import Path

from taskflow_worker.exporters import EXPORTERS
from taskflow_worker.handler import MessageHandler
from taskflow_worker.messages import MessageParser
from taskflow_worker.models import Metrics, ReportRequest, TaskFact
from taskflow_worker.storage import FileReportStorage

from .builders import CONTRACTS_DIR, encode, report_request, task_event


class FakeStore:
    def __init__(self) -> None:
        self.facts: list[TaskFact] = []

    def apply(self, fact: TaskFact) -> bool:
        self.facts.append(fact)
        return True

    def metrics(self, owner_id: str) -> Metrics:
        return Metrics(pending=2, in_progress=0, completed=1, average_resolution_seconds=None)


def make_handler(store: FakeStore, directory: Path) -> MessageHandler:
    return MessageHandler(
        MessageParser(CONTRACTS_DIR), store, FileReportStorage(directory), EXPORTERS
    )


def test_applies_task_events(tmp_path: Path) -> None:
    store = FakeStore()
    make_handler(store, tmp_path).handle(encode(task_event("task.deleted", version=3)))
    assert [(fact.version, fact.deleted) for fact in store.facts] == [(3, True)]


def test_writes_each_report_where_the_api_looks_for_it(tmp_path: Path) -> None:
    handler = make_handler(FakeStore(), tmp_path)
    as_json, as_csv = report_request(format="json"), report_request(format="csv")
    handler.handle(encode(as_json))
    handler.handle(encode(as_csv))

    def content(message: dict) -> str:
        report = message["report"]
        return (tmp_path / report["ownerId"] / f"{report['id']}.{report['format']}").read_text()

    assert json.loads(content(as_json)) == {
        "pending": 2,
        "in_progress": 0,
        "completed": 1,
        "average_resolution_seconds": None,
    }
    assert content(as_csv) == (
        "metric,value\npending,2\nin_progress,0\ncompleted,1\naverage_resolution_seconds,\n"
    )
    assert not list(tmp_path.rglob("*.partial"))


def test_a_repeated_request_does_not_change_a_delivered_report(tmp_path: Path) -> None:
    request = ReportRequest("report", "owner", "csv")
    storage = FileReportStorage(tmp_path)
    storage.save(request, "first")
    storage.save(request, "second")
    assert (tmp_path / "owner" / "report.csv").read_text() == "first"
