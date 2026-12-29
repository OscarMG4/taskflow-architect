class InvalidMessageError(Exception):
    """The message will never be valid, so retrying is pointless."""


class StoreUnavailableError(Exception):
    """The database cannot be reached right now, so the message must wait."""
