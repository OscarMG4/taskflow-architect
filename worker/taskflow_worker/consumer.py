import logging
import time
from collections.abc import Callable
from typing import cast

import pika
from pika.adapters.blocking_connection import BlockingChannel
from pika.exceptions import AMQPError
from pika.spec import Basic, BasicProperties

from .errors import InvalidMessageError, StoreUnavailableError

logger = logging.getLogger(__name__)

EXCHANGE = "taskflow.events"
QUEUE = "worker.events"
DEAD_LETTER_QUEUE = "worker.events.dead"
BINDINGS = ("task.*", "report.requested")
MAX_DELIVERIES = 5
RETRY_SECONDS = 3


class Consumer:
    def __init__(
        self, parameters: pika.ConnectionParameters, handle: Callable[[bytes], None]
    ) -> None:
        self._parameters = parameters
        self._handle = handle

    def run_forever(self) -> None:
        while True:
            try:
                self._consume()
            except (AMQPError, OSError) as error:
                logger.warning("RabbitMQ unavailable, retrying: %r", error)
                time.sleep(RETRY_SECONDS)

    def _consume(self) -> None:
        with pika.BlockingConnection(self._parameters) as connection:
            channel = connection.channel()
            declare_topology(channel)
            channel.basic_qos(prefetch_count=1)
            channel.basic_consume(QUEUE, self._on_message)
            logger.info("Waiting for events")
            channel.start_consuming()

    def _on_message(
        self,
        channel: BlockingChannel,
        method: Basic.Deliver,
        _properties: BasicProperties,
        body: bytes,
    ) -> None:
        tag = cast(int, method.delivery_tag)
        try:
            self._handle_when_store_is_available(channel, body)
        except InvalidMessageError as error:
            logger.error("Message sent to %s: %s", DEAD_LETTER_QUEUE, error)
            channel.basic_reject(tag, requeue=False)
        except AMQPError:
            raise
        except Exception:
            logger.exception("Message failed, it will be delivered again")
            channel.basic_nack(tag, requeue=True)
        else:
            channel.basic_ack(tag)

    def _handle_when_store_is_available(self, channel: BlockingChannel, body: bytes) -> None:
        while True:
            try:
                return self._handle(body)
            except StoreUnavailableError as error:
                # holds the message, because requeuing would use up its deliveries
                logger.warning("Database unavailable, retrying: %s", error)
                channel.connection.sleep(RETRY_SECONDS)


def declare_topology(channel: BlockingChannel) -> None:
    channel.exchange_declare(EXCHANGE, exchange_type="topic", durable=True)
    channel.queue_declare(DEAD_LETTER_QUEUE, durable=True, arguments={"x-queue-type": "quorum"})
    channel.queue_declare(
        QUEUE,
        durable=True,
        arguments={
            "x-queue-type": "quorum",
            "x-delivery-limit": MAX_DELIVERIES,
            "x-dead-letter-exchange": "",
            "x-dead-letter-routing-key": DEAD_LETTER_QUEUE,
        },
    )
    for binding in BINDINGS:
        channel.queue_bind(QUEUE, EXCHANGE, routing_key=binding)
