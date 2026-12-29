import logging
from collections.abc import Mapping
from typing import Protocol

from .exporters import Exporter
from .messages import MessageParser
from .models import Metrics, ReportRequest, TaskFact

logger = logging.getLogger(__name__)


class MetricsStore(Protocol):
    def apply(self, fact: TaskFact) -> bool: ...

    def metrics(self, owner_id: str) -> Metrics: ...


class ReportStorage(Protocol):
    def save(self, request: ReportRequest, content: str) -> None: ...


class MessageHandler:
    def __init__(
        self,
        parser: MessageParser,
        store: MetricsStore,
        storage: ReportStorage,
        exporters: Mapping[str, Exporter],
    ) -> None:
        self._parser = parser
        self._store = store
        self._storage = storage
        self._exporters = exporters

    def handle(self, body: bytes) -> None:
        message = self._parser.parse(body)
        if isinstance(message, TaskFact):
            applied = self._store.apply(message)
            logger.info(
                "Task %s v%d %s",
                message.task_id,
                message.version,
                "applied" if applied else "ignored, already up to date",
            )
        else:
            self._generate(message)

    def _generate(self, request: ReportRequest) -> None:
        export = self._exporters[request.format]
        self._storage.save(request, export(self._store.metrics(request.owner_id)))
        logger.info("Report %s generated as %s", request.report_id, request.format)
