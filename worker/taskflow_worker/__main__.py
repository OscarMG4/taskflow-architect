import logging
import os
import signal
import ssl
import sys
from pathlib import Path

import boto3
import pika

from .consumer import Consumer
from .exporters import EXPORTERS
from .handler import MessageHandler, ReportStorage
from .messages import MessageParser
from .postgres import PostgresMetricsStore
from .storage import FileReportStorage, S3ReportStorage


def read_secret(name: str) -> str:
    file = os.environ.get(f"{name}_FILE")
    return Path(file).read_text().strip() if file else os.environ[name]


def create_storage() -> ReportStorage:
    if bucket := os.environ.get("REPORTS_BUCKET"):
        return S3ReportStorage(boto3.client("s3"), bucket)
    return FileReportStorage(Path(os.environ["REPORTS_DIR"]))


def database_parameters() -> dict[str, str | int]:
    parameters: dict[str, str | int] = {
        "host": os.environ["DB_HOST"],
        "port": int(os.environ.get("DB_PORT", "5432")),
        "dbname": os.environ["DB_NAME"],
        "user": os.environ["DB_USER"],
        "password": read_secret("DB_PASSWORD"),
    }
    if ca_file := os.environ.get("DB_CA_FILE"):
        parameters |= {"sslmode": "verify-full", "sslrootcert": ca_file}
    return parameters


def rabbitmq_parameters() -> pika.ConnectionParameters:
    host = os.environ["RABBITMQ_HOST"]
    use_tls = os.environ.get("RABBITMQ_TLS") == "true"
    return pika.ConnectionParameters(
        host=host,
        port=int(os.environ.get("RABBITMQ_PORT", "5672")),
        credentials=pika.PlainCredentials(
            os.environ["RABBITMQ_USER"], read_secret("RABBITMQ_PASSWORD")
        ),
        ssl_options=pika.SSLOptions(ssl.create_default_context(), host) if use_tls else None,
        heartbeat=30,
    )


def main() -> None:
    logging.basicConfig(level=logging.INFO, format="%(asctime)s %(levelname)s %(message)s")
    logging.getLogger("pika").setLevel(logging.CRITICAL)
    # an unfinished message is not acknowledged, so RabbitMQ delivers it again
    signal.signal(signal.SIGTERM, lambda *_: sys.exit(0))

    handler = MessageHandler(
        MessageParser(Path(os.environ["CONTRACTS_DIR"])),
        PostgresMetricsStore(database_parameters()),
        create_storage(),
        EXPORTERS,
    )
    Consumer(rabbitmq_parameters(), handler.handle).run_forever()


if __name__ == "__main__":
    main()
