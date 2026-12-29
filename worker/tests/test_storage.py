from pathlib import Path
from unittest.mock import MagicMock

import pytest
from botocore.exceptions import ClientError

from taskflow_worker.models import ReportRequest
from taskflow_worker.storage import FileReportStorage, S3ReportStorage

REQUEST = ReportRequest("report", "owner", "csv")


def s3_failing_with(code: str) -> S3ReportStorage:
    error = ClientError({"Error": {"Code": code}}, "PutObject")
    return S3ReportStorage(MagicMock(put_object=MagicMock(side_effect=error)), "reports")


def test_a_repeated_request_does_not_change_a_delivered_file(tmp_path: Path) -> None:
    storage = FileReportStorage(tmp_path)
    storage.save(REQUEST, "first")
    storage.save(REQUEST, "second")
    assert (tmp_path / "owner" / "report.csv").read_text() == "first"


def test_s3_accepts_a_report_that_was_already_delivered() -> None:
    s3_failing_with("PreconditionFailed").save(REQUEST, "second")


def test_s3_does_not_hide_other_errors() -> None:
    with pytest.raises(ClientError):
        s3_failing_with("AccessDenied").save(REQUEST, "content")
