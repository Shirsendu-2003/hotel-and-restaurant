-- ============================================================================
-- Aurelia Grand Hotel & Bistro — PostgreSQL Seed Data (data.sql)
-- Seeds: 4 Staff Accounts (Admin, Kitchen, Waiter, Cashier), 10 Tables,
--        5 Hotel Rooms, 5 Menu Categories, and 20 Signature Menu Items.
-- NOTE: Replace <BCRYPT_HASH> with BCrypt hashes generated via Spring Security
--       BCryptPasswordEncoder before deploying to production.
-- ============================================================================

INSERT INTO staff_users (name, email, password_hash, role, is_active) VALUES
  ('Elena Vance',       'admin@aurelia.hotel',   '$2a$12$REPLACE_WITH_BCRYPT_HASH_ADMIN',   'ADMIN',   TRUE),
  ('Chef Arjun Mehta',  'chef@aurelia.hotel',    '$2a$12$REPLACE_WITH_BCRYPT_HASH_KITCHEN', 'KITCHEN', TRUE),
  ('Maya Lin',          'waiter@aurelia.hotel',  '$2a$12$REPLACE_WITH_BCRYPT_HASH_WAITER',  'WAITER',  TRUE),
  ('David Ross',        'cashier@aurelia.hotel', '$2a$12$REPLACE_WITH_BCRYPT_HASH_CASHIER', 'CASHIER', TRUE)
ON CONFLICT (email) DO NOTHING;

-- 10 Dining Tables + 5 Hotel Rooms
INSERT INTO tables_rooms (code, type, label, capacity, qr_token, status) VALUES
  ('T-01',  'TABLE', 'Window Booth 01',            4, 'qr_t01_a8f4c291', 'AVAILABLE'),
  ('T-02',  'TABLE', 'Window Booth 02',            4, 'qr_t02_b9e5d382', 'AVAILABLE'),
  ('T-03',  'TABLE', 'Main Dining 03',             6, 'qr_t03_c1d6e473', 'AVAILABLE'),
  ('T-04',  'TABLE', 'Main Dining 04',             4, 'qr_t04_d2c7f564', 'AVAILABLE'),
  ('T-05',  'TABLE', 'Chef Counter 05',            2, 'qr_t05_e3b8a655', 'AVAILABLE'),
  ('T-06',  'TABLE', 'Courtyard Patio 06',         4, 'qr_t06_f4a9b746', 'AVAILABLE'),
  ('T-07',  'TABLE', 'Courtyard Patio 07',         4, 'qr_t07_a5f1c837', 'AVAILABLE'),
  ('T-08',  'TABLE', 'Lounge Alcove 08',           6, 'qr_t08_b6e2d928', 'AVAILABLE'),
  ('T-09',  'TABLE', 'Private Salon 09',           8, 'qr_t09_c7d3e119', 'AVAILABLE'),
  ('T-10',  'TABLE', 'Terrace Table 10',           2, 'qr_t10_d8c4f20a', 'AVAILABLE'),
  ('R-101', 'ROOM',  'Deluxe King 101',            2, 'qr_r101_e9b5a31b', 'AVAILABLE'),
  ('R-102', 'ROOM',  'Garden Terrace 102',         2, 'qr_r102_f1a6b42c', 'AVAILABLE'),
  ('R-103', 'ROOM',  'Executive Suite 103',        3, 'qr_r103_a2f7c53d', 'AVAILABLE'),
  ('R-104', 'ROOM',  'Skyline Junior 104',         2, 'qr_r104_b3e8d64e', 'AVAILABLE'),
  ('R-105', 'ROOM',  'Presidential Penthouse 105', 4, 'qr_r105_c4d9e75f', 'AVAILABLE')
ON CONFLICT (code) DO NOTHING;

-- 5 Menu Categories
INSERT INTO menu_categories (name, display_order) VALUES
  ('Signature Mains', 1),
  ('Tandoor & Grills', 2),
  ('Artisan Starters', 3),
  ('Breads & Accompaniments', 4),
  ('Desserts & Beverages', 5)
ON CONFLICT (name) DO NOTHING;

-- 20 Menu Items
INSERT INTO menu_items (category_id, name, description, price, prep_time_minutes, dietary_type, is_available, is_featured)
SELECT c.id, v.name, v.description, v.price, v.prep_time_minutes, v.dietary_type, v.is_available, v.is_featured
FROM (VALUES
  ('Signature Mains', 'Royal Hyderabadi Chicken Biryani', 'Aged basmati slow-cooked under dum with saffron, caramelized shallots, spiced chicken, and mint raita.', 24.00, 20, 'NON_VEG', TRUE, TRUE),
  ('Signature Mains', 'Old Delhi Butter Chicken', 'Tandoor-roasted chicken tikka simmered in velvety heirloom tomato, fenugreek, and cultured butter makhani.', 22.50, 18, 'NON_VEG', TRUE, TRUE),
  ('Signature Mains', 'Wild Mushroom & Black Truffle Risotto', 'Acquerello carnaroli rice finished with porcini jus, shaved black truffle, and 24-month Parmigiano.', 26.00, 18, 'VEG', TRUE, TRUE),
  ('Signature Mains', 'Pan-Seared Atlantic Salmon', 'Crispy-skin Atlantic salmon fillet over charred green asparagus with Meyer lemon herb beurre blanc.', 29.50, 16, 'NON_VEG', TRUE, TRUE),
  ('Signature Mains', 'Paneer Lababdar Royal', 'House-pressed cottage cheese folded into spiced cashew-tomato reduction with roasted bell peppers.', 19.50, 15, 'VEG', TRUE, FALSE),
  ('Signature Mains', 'Slow-Braised Lamb Rogan Josh', 'Kashmiri chili and fennel-braised lamb shoulder served with saffron-scented steamed basmati.', 27.00, 24, 'NON_VEG', TRUE, FALSE),
  ('Tandoor & Grills', 'Charcoal Malai Paneer Tikka', 'Cardamom and cream-marinated paneer skewers blistered in the clay oven with pickled shallots.', 16.50, 14, 'VEG', TRUE, FALSE),
  ('Tandoor & Grills', 'Smoked Tandoori King Prawns', 'Jumbo tiger prawns marinated in ajwain, smoked paprika, and citrus yogurt over live charcoal.', 25.00, 15, 'NON_VEG', TRUE, FALSE),
  ('Tandoor & Grills', 'Herb-Crusted Lamb Chops', 'Double-cut Australian lamb rack glazed with rosemary jus and charred broccolini.', 32.00, 20, 'NON_VEG', TRUE, FALSE),
  ('Artisan Starters', 'Burrata & Heirloom Tomato Tartine', 'Pugliese burrata over grilled sourdough with basil oil, aged balsamic, and flaky sea salt.', 15.00, 8, 'VEG', TRUE, FALSE),
  ('Artisan Starters', 'Crispy Lotus Stem & Chili Honey', 'Thinly sliced lotus root wok-tossed with toasted sesame, scallions, and smoked chili blossom honey.', 13.50, 10, 'VEGAN', TRUE, FALSE),
  ('Artisan Starters', 'Truffle Parmesan Pommes Frites', 'Hand-cut crispy fries tossed with white truffle oil, rosemary, and roasted garlic aioli.', 11.00, 9, 'VEG', TRUE, FALSE),
  ('Artisan Starters', 'Spiced Sweet Corn & Crab Bisque', 'Velvety roasted corn veloute finished with lump blue crab and chive oil.', 14.50, 12, 'NON_VEG', TRUE, FALSE),
  ('Breads & Accompaniments', 'Blistered Garlic Butter Naan', 'Clay-oven sourdough flatbread brushed with roasted garlic confit, cultured butter, and cilantro.', 5.50, 6, 'VEG', TRUE, FALSE),
  ('Breads & Accompaniments', 'Flaky Malabar Parotta', 'Layered golden griddle flatbread cooked with clarified butter.', 6.00, 7, 'VEG', TRUE, FALSE),
  ('Breads & Accompaniments', 'Saffron Jeera Basmati Pulao', 'Fragrant aged basmati rice tempered with toasted cumin seeds and saffron threads.', 8.50, 10, 'VEGAN', TRUE, FALSE),
  ('Desserts & Beverages', 'Classic Mascarpone Tiramisu', 'Savoiardi soaked in single-origin espresso layered with whipped mascarpone and dark cocoa.', 12.50, 6, 'VEG', TRUE, TRUE),
  ('Desserts & Beverages', 'Warm Saffron Gulab Jamun', 'Cardamom-scented milk dumplings served warm in rosewater syrup with crushed pistachios.', 10.50, 8, 'VEG', TRUE, FALSE),
  ('Desserts & Beverages', 'Yuzu & Mint Sparkler', 'Cold-pressed Japanese yuzu juice topped with garden mint, ginger reduction, and sparkling water.', 7.50, 4, 'VEGAN', TRUE, FALSE),
  ('Desserts & Beverages', 'Single-Origin Cold Brew Tonic', '18-hour Ethiopian cold brew layered over botanical tonic and expressed orange peel.', 6.50, 4, 'VEGAN', TRUE, FALSE)
) AS v(cat_name, name, description, price, prep_time_minutes, dietary_type, is_available, is_featured)
JOIN menu_categories c ON c.name = v.cat_name
WHERE NOT EXISTS (SELECT 1 FROM menu_items m WHERE m.name = v.name);
