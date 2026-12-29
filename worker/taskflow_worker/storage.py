from pathlib import Path

from .models import ReportRequest


class FileReportStorage:
    def __init__(self, directory: Path) -> None:
        self._directory = directory

    def save(self, request: ReportRequest, content: str) -> None:
        target = self._directory / request.owner_id / f"{request.report_id}.{request.format}"
        if target.exists():
            return
        target.parent.mkdir(parents=True, exist_ok=True)
        # write and rename, so the API never reads a half-written report
        partial = target.with_name(f"{target.name}.partial")
        partial.write_text(content)
        partial.replace(target)
