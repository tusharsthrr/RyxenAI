CREATE TABLE accounts (
  username text PRIMARY KEY,
  email text NOT NULL UNIQUE,
  display_name text NOT NULL,
  salt text NOT NULL,
  password_hash text NOT NULL
);
CREATE TABLE sessions (
  digest text PRIMARY KEY,
  username text NOT NULL REFERENCES accounts(username) ON DELETE CASCADE,
  expires_at timestamptz NOT NULL
);
CREATE INDEX sessions_expiry ON sessions(expires_at);
CREATE TABLE allowance (
  bucket text PRIMARY KEY,
  window_id bigint NOT NULL,
  used integer NOT NULL
);
CREATE TABLE engine_status (
  id boolean PRIMARY KEY DEFAULT true CHECK(id),
  ready boolean NOT NULL DEFAULT false,
  next_probe timestamptz NOT NULL DEFAULT now()
);
INSERT INTO engine_status DEFAULT VALUES;
