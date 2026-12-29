import logging
import os
import signal
import sys
from pathlib import Path

import pika

from .consumer import Consumer
from .exporters import EXPORTERS
from .handler import MessageHandler
from .messages import MessageParser
from .postgres import PostgresMetricsStore
from .storage import FileReportStorage


def read_secret(name: str) -> str:
    file = os.environ.get(f"{name}_FILE")
    return Path(file).read_text().strip() if file else os.environ[name]


def main() -> None:
    logging.basicConfig(level=logging.INFO, format="%(asctime)s %(levelname)s %(message)s")
    logging.getLogger("pika").setLevel(logging.CRITICAL)
    # an unfinished message is not acknowledged, so RabbitMQ delivers it again
    signal.signal(signal.SIGTERM, lambda *_: sys.exit(0))

    store = PostgresMetricsStore(
        {
            "host": os.environ["DB_HOST"],
            "port": int(os.environ.get("DB_PORT", "5432")),
            "dbname": os.environ["DB_NAME"],
            "user": os.environ["DB_USER"],
            "password": read_secret("DB_PASSWORD"),
        }
    )
    handler = MessageHandler(
        MessageParser(Path(os.environ["CONTRACTS_DIR"])),
        store,
        FileReportStorage(Path(os.environ["REPORTS_DIR"])),
        EXPORTERS,
    )
    parameters = pika.ConnectionParameters(
        host=os.environ["RABBITMQ_HOST"],
        port=int(os.environ.get("RABBITMQ_PORT", "5672")),
        credentials=pika.PlainCredentials(
            os.environ["RABBITMQ_USER"], read_secret("RABBITMQ_PASSWORD")
        ),
        heartbeat=30,
    )
    Consumer(parameters, handler.handle).run_forever()


if __name__ == "__main__":
    main()
