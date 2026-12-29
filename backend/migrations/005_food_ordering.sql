-- Food & Dining: outlets, menu, pickup orders. Additive and repeatable (IF NOT EXISTS / ON CONFLICT DO NOTHING).
-- Menu items and prices below are SAMPLE content; edit them in Admin > Food or in this table.
-- Payment is at the counter when collecting: no online payment is simulated for food.

CREATE TABLE IF NOT EXISTS food_outlets (
  id          SERIAL PRIMARY KEY,
  slug        TEXT NOT NULL UNIQUE,
  name        TEXT NOT NULL,
  description TEXT NOT NULL DEFAULT '',
  image       TEXT,
  sort_order  INTEGER NOT NULL DEFAULT 0,
  is_active   BOOLEAN NOT NULL DEFAULT TRUE
);

CREATE TABLE IF NOT EXISTS food_categories (
  id         SERIAL PRIMARY KEY,
  slug       TEXT NOT NULL UNIQUE,
  name       TEXT NOT NULL,
  sort_order INTEGER NOT NULL DEFAULT 0
);

CREATE TABLE IF NOT EXISTS menu_items (
  id           SERIAL PRIMARY KEY,
  outlet_id    INTEGER NOT NULL REFERENCES food_outlets(id),
  category_id  INTEGER NOT NULL REFERENCES food_categories(id),
  slug         TEXT NOT NULL UNIQUE,
  name         TEXT NOT NULL,
  description  TEXT NOT NULL DEFAULT '',
  price_inr    INTEGER NOT NULL CHECK (price_inr >= 0),
  is_veg       BOOLEAN NOT NULL DEFAULT TRUE,
  is_available BOOLEAN NOT NULL DEFAULT TRUE,
  image        TEXT,
  sort_order   INTEGER NOT NULL DEFAULT 0
);
CREATE INDEX IF NOT EXISTS menu_items_outlet_idx ON menu_items (outlet_id, category_id);

CREATE TABLE IF NOT EXISTS food_orders (
  id          SERIAL PRIMARY KEY,
  reference   TEXT NOT NULL UNIQUE,
  user_id     INTEGER NOT NULL REFERENCES users(id),
  outlet_id   INTEGER NOT NULL REFERENCES food_outlets(id),
  status      TEXT NOT NULL DEFAULT 'PLACED' CHECK (status IN ('PLACED','PREPARING','READY','COLLECTED','CANCELLED')),
  pickup_name TEXT NOT NULL,
  note        TEXT NOT NULL DEFAULT '',
  total_inr   INTEGER NOT NULL CHECK (total_inr >= 0),
  client_key  TEXT,
  created_at  TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at  TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS food_orders_user_idx ON food_orders (user_id, created_at DESC);
CREATE INDEX IF NOT EXISTS food_orders_status_idx ON food_orders (status, created_at DESC);
CREATE UNIQUE INDEX IF NOT EXISTS food_orders_client_key_idx ON food_orders (user_id, client_key) WHERE client_key IS NOT NULL;

CREATE TABLE IF NOT EXISTS food_order_items (
  id             SERIAL PRIMARY KEY,
  order_id       INTEGER NOT NULL REFERENCES food_orders(id) ON DELETE CASCADE,
  menu_item_id   INTEGER NOT NULL REFERENCES menu_items(id),
  name           TEXT NOT NULL,
  unit_price_inr INTEGER NOT NULL CHECK (unit_price_inr >= 0),
  quantity       INTEGER NOT NULL CHECK (quantity BETWEEN 1 AND 20)
);
CREATE INDEX IF NOT EXISTS food_order_items_order_idx ON food_order_items (order_id);

INSERT INTO food_outlets (slug, name, description, image, sort_order) VALUES
  ('harbour-grill',   'The Harbour Grill',  'Wood-fired grills and seafood beside Water World.', 'water-world-1', 1),
  ('canopy-kitchen',  'Canopy Kitchen',     'Regional thalis and fresh juices under the trees.', 'dining-2', 2),
  ('sugar-rush',      'Sugar Rush Parlour', 'Ice cream, waffles and shakes for the whole family.', 'family-1', 3)
ON CONFLICT (slug) DO NOTHING;

INSERT INTO food_categories (slug, name, sort_order) VALUES
  ('indian','Indian',1),('italian','Italian',2),('chinese','Chinese',3),('mexican','Mexican',4),
  ('american','American',5),('japanese','Japanese',6),('desserts','Desserts',7),('beverages','Beverages',8)
ON CONFLICT (slug) DO NOTHING;

INSERT INTO menu_items (outlet_id, category_id, slug, name, description, price_inr, is_veg, sort_order)
SELECT o.id, c.id, v.slug, v.name, v.descr, v.price, v.veg, v.ord
FROM (VALUES
  ('harbour-grill','american','smoked-bbq-burger','Smoked BBQ burger','Grilled patty, cheddar, pickles and smoky sauce.',349,false,1),
  ('harbour-grill','american','loaded-fries','Loaded fries','Crisp fries with cheese sauce and jalapeños.',229,true,2),
  ('harbour-grill','italian','margherita-pizza','Margherita pizza','Wood-fired, tomato, mozzarella and basil.',329,true,3),
  ('harbour-grill','italian','penne-arrabbiata','Penne arrabbiata','Spicy tomato sauce, garlic and herbs.',299,true,4),
  ('harbour-grill','japanese','veg-sushi-platter','Veg sushi platter','Eight pieces with soy and pickled ginger.',379,true,5),
  ('harbour-grill','mexican','bean-burrito-bowl','Bean burrito bowl','Rice, beans, salsa, corn and guacamole.',289,true,6),
  ('harbour-grill','beverages','fresh-lime-soda','Fresh lime soda','Sweet, salted or mixed.',99,true,7),
  ('canopy-kitchen','indian','park-thali','Park thali','Dal, two sabzis, rice, roti, raita and sweet.',299,true,1),
  ('canopy-kitchen','indian','butter-chicken-meal','Butter chicken meal','Served with rice and two rotis.',369,false,2),
  ('canopy-kitchen','indian','paneer-tikka','Paneer tikka','Charred paneer with mint chutney.',259,true,3),
  ('canopy-kitchen','chinese','veg-hakka-noodles','Veg hakka noodles','Wok-tossed noodles with crisp vegetables.',199,true,4),
  ('canopy-kitchen','chinese','chilli-chicken','Chilli chicken','Spicy, with peppers and spring onion.',279,false,5),
  ('canopy-kitchen','beverages','sugarcane-juice','Sugarcane juice','Freshly pressed with ginger and lime.',79,true,6),
  ('canopy-kitchen','beverages','masala-chai','Masala chai','Hot, with ginger and cardamom.',49,true,7),
  ('sugar-rush','desserts','belgian-waffle','Belgian waffle','Chocolate sauce and vanilla ice cream.',199,true,1),
  ('sugar-rush','desserts','ice-cream-sundae','Ice cream sundae','Three scoops, nuts and caramel.',179,true,2),
  ('sugar-rush','desserts','churros','Churros','Cinnamon sugar with chocolate dip.',149,true,3),
  ('sugar-rush','beverages','thick-chocolate-shake','Thick chocolate shake','Made with real ice cream.',169,true,4),
  ('sugar-rush','beverages','mango-lassi','Mango lassi','Chilled and creamy.',119,true,5)
) AS v(outlet, cat, slug, name, descr, price, veg, ord)
JOIN food_outlets o ON o.slug = v.outlet JOIN food_categories c ON c.slug = v.cat
ON CONFLICT (slug) DO NOTHING;
