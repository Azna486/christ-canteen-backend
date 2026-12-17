-- =====================================================================
-- Migration 006: Version 1 runs at South Canteen only.
-- The other canteens stay in the database but are switched off, so the
-- student app shows South Canteen's menu directly.
-- To add a canteen later: UPDATE canteens SET is_active = TRUE WHERE code = 'NOR';
-- =====================================================================
UPDATE canteens SET is_active = (code = 'SOU');
