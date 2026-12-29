-- Up Migration
CREATE TABLE reports (
  id           uuid PRIMARY KEY,
  owner_id     uuid NOT NULL REFERENCES users (id) ON DELETE CASCADE,
  format       text NOT NULL CHECK (format IN ('json', 'csv')),
  requested_at timestamptz NOT NULL
);

-- Down Migration
DROP TABLE reports;
