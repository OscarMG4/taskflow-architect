import csv
import io
import json
from collections.abc import Callable, Mapping
from dataclasses import asdict

from .models import Metrics

type Exporter = Callable[[Metrics], str]


def to_json(metrics: Metrics) -> str:
    return json.dumps(asdict(metrics), indent=2) + "\n"


def to_csv(metrics: Metrics) -> str:
    output = io.StringIO()
    writer = csv.writer(output, lineterminator="\n")
    writer.writerow(["metric", "value"])
    writer.writerows(asdict(metrics).items())
    return output.getvalue()


EXPORTERS: Mapping[str, Exporter] = {"json": to_json, "csv": to_csv}
