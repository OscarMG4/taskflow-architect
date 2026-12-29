from pathlib import Path
from typing import Any

from botocore.exceptions import ClientError

from .models import ReportRequest


class FileReportStorage:
    def __init__(self, directory: Path) -> None:
        self._directory = directory

    def save(self, request: ReportRequest, content: str) -> None:
        target = self._directory / request.owner_id / f"{request.report_id}.{request.format}"
        if target.exists():
            return
        target.parent.mkdir(parents=True, exist_ok=True)
        partial = target.with_name(f"{target.name}.partial")
        partial.write_text(content)
        partial.replace(target)


class S3ReportStorage:
    def __init__(self, client: Any, bucket: str) -> None:
        self._client = client
        self._bucket = bucket

    def save(self, request: ReportRequest, content: str) -> None:
        try:
            self._client.put_object(
                Bucket=self._bucket,
                Key=f"{request.owner_id}/{request.report_id}.{request.format}",
                Body=content.encode(),
                IfNoneMatch="*",
            )
        except ClientError as error:
            if error.response["Error"]["Code"] != "PreconditionFailed":
                raise
