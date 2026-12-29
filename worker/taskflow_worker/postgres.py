from collections.abc import Mapping
from typing import Any

import psycopg
from psycopg.rows import DictRow, dict_row

from .errors import StoreUnavailableError
from .models import Metrics, TaskFact

SCHEMA = """
CREATE TABLE IF NOT EXISTS task_facts (
  task_id      uuid PRIMARY KEY,
  owner_id     uuid NOT NULL,
  status       text NOT NULL,
  version      integer NOT NULL,
  created_at   timestamptz NOT NULL,
  completed_at timestamptz,
  deleted      boolean NOT NULL
);
CREATE INDEX IF NOT EXISTS task_facts_owner_idx ON task_facts (owner_id) WHERE NOT deleted;
"""

APPLY = """
INSERT INTO task_facts (task_id, owner_id, status, version, created_at, completed_at, deleted)
VALUES (%(task_id)s, %(owner_id)s, %(status)s, %(version)s,
        %(created_at)s, %(completed_at)s, %(deleted)s)
ON CONFLICT (task_id) DO UPDATE SET
  status = excluded.status,
  version = excluded.version,
  completed_at = excluded.completed_at,
  deleted = excluded.deleted
WHERE task_facts.version < excluded.version
"""

METRICS = """
SELECT count(*) FILTER (WHERE status = 'pending') AS pending,
       count(*) FILTER (WHERE status = 'in_progress') AS in_progress,
       count(*) FILTER (WHERE status = 'completed') AS completed,
       round(avg(extract(epoch FROM completed_at - created_at)), 3)::float8
         AS average_resolution_seconds
FROM task_facts
WHERE owner_id = %(owner_id)s AND NOT deleted
"""


class PostgresMetricsStore:
    def __init__(self, connection_params: Mapping[str, Any]) -> None:
        self._connection_params = connection_params
        self._connection: psycopg.Connection[DictRow] | None = None

    def apply(self, fact: TaskFact) -> bool:
        return self._execute(APPLY, vars(fact)).rowcount == 1

    def metrics(self, owner_id: str) -> Metrics:
        return Metrics(**self._execute(METRICS, {"owner_id": owner_id}).fetchall()[0])

    def _execute(self, query: str, params: Mapping[str, Any]) -> psycopg.Cursor[DictRow]:
        try:
            if self._connection is None:
                self._connection = self._connect()
            return self._connection.execute(query.encode(), params)
        except psycopg.OperationalError as error:
            if self._connection is not None:
                self._connection.close()
                self._connection = None
            raise StoreUnavailableError(str(error)) from error

    def _connect(self) -> psycopg.Connection[DictRow]:
        connection = psycopg.connect(
            **self._connection_params, autocommit=True, connect_timeout=5, row_factory=dict_row
        )
        connection.execute(SCHEMA)
        return connection
