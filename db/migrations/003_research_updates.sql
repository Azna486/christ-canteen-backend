-- =====================================================================
-- Migration 003: Changes from Research preliminary requirements (14 Dec 2026)
--   * Max quantity per item: default 5, configurable per item by canteen admin
--   * Food holding duration configurable per food category
--   * Email + OTP login support (fallback if university SSO is not available)
--   * Refund disputes escalated to Super Admin
-- =====================================================================

-- 1. Per-item order limit (Research #8). Admin can set 1-20; default 5.
ALTER TABLE menu_items
    ADD COLUMN max_per_order SMALLINT NOT NULL DEFAULT 5
        CHECK (max_per_order BETWEEN 1 AND 20);

-- 2. How long prepared food can be held, per category (Research #7).
--    NULL = hold until canteen closing time.
ALTER TABLE menu_categories
    ADD COLUMN max_hold_minutes INTEGER CHECK (max_hold_minutes > 0);

-- 3. One-time passwords for email login (Research #1 fallback).
--    Only a hash of the code is stored, never the code itself.
CREATE TABLE email_otps (
    id            BIGSERIAL PRIMARY KEY,
    email         TEXT NOT NULL,
    code_hash     TEXT NOT NULL,
    expires_at    TIMESTAMPTZ NOT NULL,
    attempts      SMALLINT NOT NULL DEFAULT 0 CHECK (attempts <= 5),
    consumed_at   TIMESTAMPTZ,
    requested_ip  INET,
    created_at    TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX email_otps_email_idx ON email_otps (lower(email), created_at DESC);

-- 4. Refund disputes go to the Super Admin (Research #6).
ALTER TYPE refund_status ADD VALUE IF NOT EXISTS 'DISPUTED';
