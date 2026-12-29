from unittest.mock import MagicMock

import pytest

from taskflow_worker.consumer import Consumer
from taskflow_worker.errors import InvalidMessageError, StoreUnavailableError


def deliver(handle: MagicMock) -> MagicMock:
    channel = MagicMock()
    consumer = Consumer(MagicMock(), handle)
    consumer._on_message(channel, MagicMock(delivery_tag=7), MagicMock(), b"{}")
    return channel


def test_acknowledges_a_processed_message() -> None:
    channel = deliver(MagicMock())
    channel.basic_ack.assert_called_once_with(7)


def test_discards_an_invalid_message_without_retrying() -> None:
    channel = deliver(MagicMock(side_effect=InvalidMessageError("bad")))
    channel.basic_reject.assert_called_once_with(7, requeue=False)
    channel.basic_ack.assert_not_called()


def test_returns_the_message_to_the_queue_after_an_unexpected_error() -> None:
    channel = deliver(MagicMock(side_effect=RuntimeError("bug")))
    channel.basic_nack.assert_called_once_with(7, requeue=True)
    channel.basic_ack.assert_not_called()


def test_holds_the_message_while_the_database_is_down() -> None:
    handle = MagicMock(side_effect=[StoreUnavailableError("down"), StoreUnavailableError(), None])
    channel = deliver(handle)
    assert channel.connection.sleep.call_count == 2
    channel.basic_nack.assert_not_called()
    channel.basic_ack.assert_called_once_with(7)


def test_does_not_answer_when_a_shutdown_interrupts_it() -> None:
    channel = MagicMock()
    consumer = Consumer(MagicMock(), MagicMock(side_effect=SystemExit))
    with pytest.raises(SystemExit):
        consumer._on_message(channel, MagicMock(), MagicMock(), b"{}")
    channel.basic_ack.assert_not_called()
    channel.basic_nack.assert_not_called()
