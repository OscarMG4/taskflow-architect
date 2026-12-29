import json
import os
from pathlib import Path
from typing import Any
from uuid import uuid4

CONTRACTS_DIR = Path(os.environ["CONTRACTS_DIR"])


def task_event(type: str = "task.created", **task: Any) -> dict[str, Any]:
    return {
        "id": str(uuid4()),
        "type": type,
        "occurredAt": "2026-01-01T09:00:00.000Z",
        "task": {
            "id": str(uuid4()),
            "ownerId": str(uuid4()),
            "status": "pending",
            "version": 1,
            "createdAt": "2026-01-01T09:00:00.000Z",
            "completedAt": None,
            **task,
        },
    }


def report_request(**report: Any) -> dict[str, Any]:
    return {
        "id": str(uuid4()),
        "type": "report.requested",
        "occurredAt": "2026-01-01T09:00:00.000Z",
        "report": {"id": str(uuid4()), "ownerId": str(uuid4()), "format": "json", **report},
    }


def encode(message: Any) -> bytes:
    return json.dumps(message).encode()
