-- =====================================================================
-- Migration 004: Login sessions
-- A session token is given to the browser at login. Only a SHA-256 hash
-- of the token is stored, so a database leak does not expose live tokens.
-- =====================================================================

CREATE TABLE sessions (
    id           BIGSERIAL PRIMARY KEY,
    user_id      UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    token_hash   TEXT NOT NULL UNIQUE,
    expires_at   TIMESTAMPTZ NOT NULL,
    revoked_at   TIMESTAMPTZ,
    created_at   TIMESTAMPTZ NOT NULL DEFAULT now(),
    user_agent   TEXT,
    ip_address   INET
);
CREATE INDEX sessions_user_idx ON sessions (user_id);
