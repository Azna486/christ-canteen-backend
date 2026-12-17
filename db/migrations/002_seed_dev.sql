-- =====================================================================
-- Migration 002: Development / test seed data. DO NOT run in production.
-- =====================================================================

INSERT INTO roles (code, is_canteen_scoped) VALUES
  ('STUDENT',       FALSE),
  ('SUPER_ADMIN',   FALSE),
  ('CANTEEN_ADMIN', TRUE),
  ('CANTEEN_STAFF', TRUE);

-- Operating hours below are placeholders until Research confirms them.
INSERT INTO canteens (code, name, opens_at, closes_at, uncollected_policy) VALUES
  ('SOU', 'South Canteen', '08:00', '18:00', 'TBC by Research'),
  ('NOR', 'North Canteen', '08:00', '18:00', 'TBC by Research'),
  ('KNS', 'KNS Canteen',   '08:00', '18:00', 'TBC by Research'),
  ('MBA', 'MBA Canteen',   '08:00', '18:00', 'TBC by Research');

-- Test accounts (fixed UUIDs so Frontend/Testing can reference them)
INSERT INTO users (id, email, full_name, register_number) VALUES
  ('00000000-0000-0000-0000-000000000001', 'student1@test.christuniversity.in', 'Test Student One', '2400001'),
  ('00000000-0000-0000-0000-000000000002', 'student2@test.christuniversity.in', 'Test Student Two', '2400002'),
  ('00000000-0000-0000-0000-000000000010', 'superadmin@test.christuniversity.in', 'Test Super Admin', NULL),
  ('00000000-0000-0000-0000-000000000011', 'admin.south@test.christuniversity.in', 'South Canteen Admin', NULL),
  ('00000000-0000-0000-0000-000000000012', 'admin.north@test.christuniversity.in', 'North Canteen Admin', NULL),
  ('00000000-0000-0000-0000-000000000013', 'admin.kns@test.christuniversity.in',   'KNS Canteen Admin',   NULL),
  ('00000000-0000-0000-0000-000000000014', 'admin.mba@test.christuniversity.in',   'MBA Canteen Admin',   NULL),
  ('00000000-0000-0000-0000-000000000021', 'staff.south@test.christuniversity.in', 'South Canteen Staff', NULL);

INSERT INTO canteen_user_roles (user_id, role_id, canteen_id)
SELECT u.id, r.id, c.id
FROM (VALUES
  ('00000000-0000-0000-0000-000000000001'::uuid, 'STUDENT',       NULL),
  ('00000000-0000-0000-0000-000000000002'::uuid, 'STUDENT',       NULL),
  ('00000000-0000-0000-0000-000000000010'::uuid, 'SUPER_ADMIN',   NULL),
  ('00000000-0000-0000-0000-000000000011'::uuid, 'CANTEEN_ADMIN', 'SOU'),
  ('00000000-0000-0000-0000-000000000012'::uuid, 'CANTEEN_ADMIN', 'NOR'),
  ('00000000-0000-0000-0000-000000000013'::uuid, 'CANTEEN_ADMIN', 'KNS'),
  ('00000000-0000-0000-0000-000000000014'::uuid, 'CANTEEN_ADMIN', 'MBA'),
  ('00000000-0000-0000-0000-000000000021'::uuid, 'CANTEEN_STAFF', 'SOU')
) AS v(uid, role_code, canteen_code)
JOIN users u ON u.id = v.uid
JOIN roles r ON r.code = v.role_code
LEFT JOIN canteens c ON c.code = v.canteen_code;

-- Same categories for every canteen
INSERT INTO menu_categories (canteen_id, name, sort_order)
SELECT c.id, cat.name, cat.ord
FROM canteens c
CROSS JOIN (VALUES ('Breakfast',1),('Meals',2),('Snacks',3),('Beverages',4)) AS cat(name, ord);

-- Sample items (prices in paise)
INSERT INTO menu_items (canteen_id, category_id, name, description, price_paise, is_veg, status, stock_mode)
SELECT c.id, mc.id, i.name, i.descr, i.price, i.veg, 'PUBLISHED', i.mode::stock_mode
FROM canteens c
JOIN (VALUES
  ('Breakfast', 'Masala Dosa',     'Crispy dosa with potato filling', 6000, TRUE,  'QUANTITY'),
  ('Breakfast', 'Idli Vada',       '2 idli + 1 vada with chutney',    4500, TRUE,  'QUANTITY'),
  ('Meals',     'Veg Thali',       'Rice, 2 curries, roti, curd',     9000, TRUE,  'QUANTITY'),
  ('Meals',     'Chicken Biryani', 'With raita',                      13000, FALSE, 'QUANTITY'),
  ('Snacks',    'Samosa',          '2 pieces',                        2500, TRUE,  'AVAILABILITY'),
  ('Beverages', 'Filter Coffee',   NULL,                              2000, TRUE,  'AVAILABILITY'),
  ('Beverages', 'Lime Soda',       NULL,                              3000, TRUE,  'AVAILABILITY')
) AS i(cat, name, descr, price, veg, mode) ON TRUE
JOIN menu_categories mc ON mc.canteen_id = c.id AND mc.name = i.cat;

INSERT INTO inventory (menu_item_id, canteen_id, is_available, qty_on_hand, low_stock_threshold)
SELECT id, canteen_id, TRUE,
       CASE WHEN stock_mode = 'QUANTITY' THEN 30 ELSE 0 END,
       5
FROM menu_items;

-- One item nearly sold out, one unavailable: lets Frontend show Low Stock / Sold Out
UPDATE inventory SET qty_on_hand = 3
WHERE menu_item_id = (SELECT id FROM menu_items WHERE name = 'Chicken Biryani' AND canteen_id = (SELECT id FROM canteens WHERE code='SOU'));
UPDATE inventory SET is_available = FALSE
WHERE menu_item_id = (SELECT id FROM menu_items WHERE name = 'Lime Soda' AND canteen_id = (SELECT id FROM canteens WHERE code='SOU'));`