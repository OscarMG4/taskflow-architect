from dataclasses import dataclass
from datetime import datetime


@dataclass(frozen=True)
class TaskFact:
    task_id: str
    owner_id: str
    status: str
    version: int
    created_at: datetime
    completed_at: datetime | None
    deleted: bool


@dataclass(frozen=True)
class ReportRequest:
    report_id: str
    owner_id: str
    format: str


@dataclass(frozen=True)
class Metrics:
    pending: int
    in_progress: int
    completed: int
    average_resolution_seconds: float | None
