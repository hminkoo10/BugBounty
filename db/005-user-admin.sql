ALTER TABLE users
  ADD COLUMN suspended_at timestamptz,
  ADD COLUMN suspended_reason text
    CHECK (suspended_reason IS NULL OR length(suspended_reason) <= 500),
  ADD COLUMN deleted_at timestamptz,
  ADD CHECK (suspended_at IS NOT NULL OR suspended_reason IS NULL);

CREATE INDEX users_created ON users (created_at DESC, id);
