import json
from datetime import datetime
from pathlib import Path
from typing import Any

from jsonschema import Draft202012Validator
from jsonschema.exceptions import best_match

from .errors import InvalidMessageError
from .models import ReportRequest, TaskFact


class MessageParser:
    def __init__(self, contracts_dir: Path) -> None:
        self._task_event = _load_validator(contracts_dir / "task-event.schema.json")
        self._report_requested = _load_validator(contracts_dir / "report-requested.schema.json")

    def parse(self, body: bytes) -> TaskFact | ReportRequest:
        try:
            message = json.loads(body)
        except ValueError as error:
            raise InvalidMessageError("the body is not JSON") from error

        if isinstance(message, dict) and message.get("type") == "report.requested":
            _check(self._report_requested, message)
            report = message["report"]
            return ReportRequest(report["id"], report["ownerId"], report["format"])

        _check(self._task_event, message)
        task = message["task"]
        completed_at = task["completedAt"]
        return TaskFact(
            task_id=task["id"],
            owner_id=task["ownerId"],
            status=task["status"],
            version=task["version"],
            created_at=datetime.fromisoformat(task["createdAt"]),
            completed_at=datetime.fromisoformat(completed_at) if completed_at else None,
            deleted=message["type"] == "task.deleted",
        )


def _load_validator(path: Path) -> Draft202012Validator:
    return Draft202012Validator(
        json.loads(path.read_text()), format_checker=Draft202012Validator.FORMAT_CHECKER
    )


def _check(validator: Draft202012Validator, message: Any) -> None:
    error = best_match(validator.iter_errors(message))
    if error:
        raise InvalidMessageError(f"{error.json_path}: {error.message}")
