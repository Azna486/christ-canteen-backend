-- =====================================================================
-- Migration 005: UPI QR payments with canteen staff verification
--   Students pay the canteen's UPI ID directly (no gateway fee), then enter
--   the 12-digit UPI transaction ID (UTR). Canteen staff check it in their
--   UPI app and verify. Only then is the order confirmed and a token issued.
-- =====================================================================

-- Each canteen receives money on its own UPI ID.
ALTER TABLE canteens
    ADD COLUMN upi_id TEXT CHECK (upi_id ~ '^[A-Za-z0-9._-]{2,64}@[A-Za-z0-9]{2,32}$'),
    ADD COLUMN upi_payee_name TEXT;

-- A student has submitted a transaction ID that staff still need to check.
ALTER TYPE payment_status ADD VALUE IF NOT EXISTS 'SUBMITTED';

ALTER TABLE payments
    ADD COLUMN utr TEXT CHECK (utr ~ '^[0-9]{12}$'),
    ADD COLUMN submitted_at TIMESTAMPTZ,
    ADD COLUMN verified_by UUID REFERENCES users(id);

-- The same UPI transaction can never be used for two orders.
CREATE UNIQUE INDEX payments_utr_uq ON payments (utr) WHERE utr IS NOT NULL;

-- Development placeholders: replace with each canteen's real UPI ID.
UPDATE canteens SET upi_id = lower(code) || '.canteen.test@upi', upi_payee_name = name;
