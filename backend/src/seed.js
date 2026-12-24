import bcrypt from 'bcryptjs';
import { fileURLToPath } from 'node:url';
import { config } from './config.js';
import { pool } from './db.js';

/**
 * Seeds the CATALOGUE only (categories, attractions, ticket types) plus an optional
 * admin account. It never creates bookings, customers or payments: every dashboard
 * number must come from real use. Safe to re-run (upserts by slug / code).
 */

const categories = [
  ['water-world', 'Water World', 'Wave pools, slides and lazy rivers for every age.', 1],
  ['adventure-park', 'Adventure Park', 'Ropes, zip lines and trails through the park canopy.', 2],
  ['extreme-adventure', 'Extreme Adventure', 'High-speed, high-drop rides for confirmed thrill seekers.', 3],
  ['family-entertainment', 'Family Entertainment', 'Gentle rides and shows the whole family can share.', 4],
  ['mystery-horror', 'Mystery and Horror', 'Dark rides and walk-throughs. Not for the faint-hearted.', 5],
];

// [slug, name, category, short, long, thrill, minutes, minHeight, age, access, guidelines, image, featured]
const attractions = [
  ['tidal-surge', 'Tidal Surge', 'water-world', 'A one-metre wave pool with a sandy beach shoreline.',
    'Tidal Surge sends rolling waves across a vast pool every ten minutes. Loungers line the shore for those who prefer to watch, and shallow zones keep small children safe.',
    2, 45, null, 'All ages. Children under 8 must be with an adult.', 'Step-free beach entry. Wheelchair-friendly pool access ramp on request.',
    'Swimwear required. Lifejackets are provided free of charge. No diving.', 'water-world-1', true],
  ['cobra-drop', 'Cobra Drop', 'water-world', 'A near-vertical body slide ending in a splash pool.',
    'A 22-metre enclosed drop that reaches speed in seconds, followed by a long banked curve into the splash pool.',
    4, 5, 120, 'Ages 10 and over.', 'Not suitable for riders with limited mobility. Seating available for companions at the exit.',
    'Cross arms across chest. Remove glasses and jewellery. Not for visitors with back or heart conditions.', 'water-world-2', false],
  ['lazy-lagoon', 'Lazy Lagoon', 'water-world', 'A winding river with gentle current and shaded stretches.',
    'Float a full circuit of the park on an inflatable ring. A good place to rest between the bigger attractions.',
    1, 25, null, 'All ages.', 'Accessible entry point and wide tubes with back support.',
    'Children under 8 must wear a lifejacket. Keep hands inside the tube.', 'water-world-3', false],
  ['canopy-trail', 'Canopy Trail', 'adventure-park', 'A guided ropes course 8 metres above the forest floor.',
    'Cross swinging bridges and balance beams in a fully clipped harness. Three routes of increasing difficulty.',
    3, 60, 130, 'Ages 12 and over; ages 8-11 on the beginner route with an adult.', 'Not suitable for wheelchair users. Ground-level viewing platform available.',
    'Closed-toe shoes required. Harness fitting by trained staff. Closed in high wind.', 'adventure-1', true],
  ['ridgeline-zipline', 'Ridgeline Zipline', 'adventure-park', 'Four ziplines crossing the valley, the longest at 400 metres.',
    'Fly across the valley on a series of ziplines with views over the entire park.',
    4, 40, 120, 'Ages 10 and over. Maximum weight 110 kg.', 'Requires climbing steps to the launch platform.',
    'Secure loose items. Closed-toe shoes required. Weight check at the platform.', 'adventure-2', false],
  ['orbit-x', 'Orbit X', 'extreme-adventure', 'A launched coaster with three inversions.',
    'Orbit X launches from 0 to 100 km/h in under three seconds and takes riders through three inversions and a 50-metre first drop.',
    5, 3, 140, 'Ages 13 and over.', 'Riders must be able to transfer unaided and hold the restraint. Test seat at the entrance.',
    'Lockers are free for the duration of the ride. Not suitable for expectant mothers or riders with heart, neck or back conditions.', 'extreme-1', true],
  ['skyfall-tower', 'Skyfall Tower', 'extreme-adventure', 'A 70-metre drop tower with a panoramic pause at the top.',
    'Rise slowly, hang for a moment above the whole park, then fall.',
    5, 4, 130, 'Ages 12 and over.', 'Transfer seat available. Companions may wait in the seating area.',
    'Remove loose items. Not for riders with heart or blood-pressure conditions.', 'extreme-2', false],
  ['carousel-of-lights', 'Carousel of Lights', 'family-entertainment', 'A restored two-storey carousel with hand-painted horses.',
    'A classic carousel for all ages, with a bench seat carriage for those who prefer not to ride a horse.',
    1, 5, null, 'All ages. Under 6 with an adult.', 'Fully accessible. A wheelchair platform is available on the ride.',
    'Remain seated until the ride stops.', 'family-1', false],
  ['explorers-railway', "Explorer's Railway", 'family-entertainment', 'A narrow-gauge train around the park perimeter.',
    'A 20-minute loop through the gardens, with a stop at three stations so you can hop on and off.',
    1, 20, null, 'All ages.', 'Wheelchair-accessible carriage on every train.',
    'Keep hands and feet inside the carriage.', 'family-2', true],
  ['house-of-echoes', 'House of Echoes', 'mystery-horror', 'A walk-through haunted house with live performers.',
    'Eight rooms, one story, and performers who know exactly when to appear. Lights are low and sudden sounds are loud.',
    3, 20, null, 'Ages 12 and over. Not recommended for nervous visitors.', 'Step-free route available on request. Strobe lighting is used.',
    'Contact with performers is never required or permitted. Staff can lead you out at any time.', 'horror-1', false],
  ['the-undertow', 'The Undertow', 'mystery-horror', 'A dark boat ride through a flooded, abandoned mine.',
    'A slow boat ride through a flooded mine. Not fast, but very dark.',
    3, 12, 100, 'Ages 10 and over.', 'Boat transfer assistance available.',
    'Remain seated. Flash photography is not permitted.', 'horror-2', false],
];

// [code, name, desc, kind, price, applies_to, admits, min_quantity, daily_limit, sort]
const ticketTypes = [
  ['ADULT', 'Adult Ticket', 'Single day entry for ages 12 and over.', 'adult', 1499, 'any', 1, 1, null, 1],
  ['CHILD', 'Child Ticket', 'Single day entry for ages 3 to 11. Must be booked with an adult.', 'child', 999, 'any', 1, 1, null, 2],
  ['FAMILY', 'Family Package', 'Entry for 2 adults and 2 children, with a free meal voucher.', 'family', 4499, 'any', 4, 1, 300, 3],
  ['GROUP', 'Group Package', 'Per-person entry for groups of 10 or more.', 'group', 1199, 'any', 1, 10, 500, 4],
  ['WEEKDAY', 'Weekday Ticket', 'Discounted adult entry, Monday to Friday.', 'weekday', 1199, 'weekday', 1, 1, null, 5],
  ['WEEKEND', 'Weekend Ticket', 'Adult entry with a priority queue pass, Saturday and Sunday.', 'weekend', 1799, 'weekend', 1, 1, 1000, 6],
  ['SPECIAL_NIGHT', 'Twilight Special', 'Adult entry with a dinner voucher and late-evening access.', 'special', 1999, 'any', 1, 1, 200, 7],
];

export async function seed({ log = console.log } = {}) {
  const catId = {};
  for (const [slug, name, description, sort] of categories) {
    const r = await pool.query(
      `INSERT INTO categories (slug,name,description,sort_order) VALUES ($1,$2,$3,$4)
       ON CONFLICT (slug) DO UPDATE SET name=EXCLUDED.name, description=EXCLUDED.description, sort_order=EXCLUDED.sort_order
       RETURNING id`, [slug, name, description, sort]);
    catId[slug] = r.rows[0].id;
  }
  for (const [slug, name, cat, short, long, thrill, mins, height, age, access, rules, image, featured] of attractions) {
    // DO NOTHING on conflict: re-seeding must not overwrite edits made in the admin panel.
    await pool.query(
      `INSERT INTO attractions (slug,name,category_id,short_description,description,thrill_level,duration_minutes,
         min_height_cm,age_recommendation,accessibility,guidelines,image,featured)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13) ON CONFLICT (slug) DO NOTHING`,
      [slug, name, catId[cat], short, long, thrill, mins, height, age, access, rules, image, featured]);
  }
  for (const [code, name, desc, kind, price, applies, admits, minq, limit, sort] of ticketTypes) {
    await pool.query(
      `INSERT INTO ticket_types (code,name,description,kind,price_inr,applies_to,admits,min_quantity,daily_limit,sort_order)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10) ON CONFLICT (code) DO NOTHING`,
      [code, name, desc, kind, price, applies, admits, minq, limit, sort]);
  }
  log(`seeded ${categories.length} categories, ${attractions.length} attractions, ${ticketTypes.length} ticket types`);

  if (config.adminEmail && config.adminPassword) {
    if (config.adminPassword.length < 12) throw new Error('ADMIN_PASSWORD must be at least 12 characters.');
    const hash = await bcrypt.hash(config.adminPassword, config.bcryptCost);
    const r = await pool.query(
      `INSERT INTO users (email,name,password_hash,role) VALUES ($1,'Administrator',$2,'admin')
       ON CONFLICT (email) DO NOTHING RETURNING id`, [config.adminEmail.toLowerCase(), hash]);
    log(r.rows[0] ? `created admin ${config.adminEmail}` : 'admin account already exists (left unchanged)');
  } else {
    log('ADMIN_EMAIL / ADMIN_PASSWORD not set: no admin account created');
  }
  // A few sample jobs so the maintenance board is not empty on a fresh install (only when there are none).
  const { rows: [{ n }] } = await pool.query('SELECT COUNT(*)::int AS n FROM maintenance_tickets');
  if (n === 0) {
    const ride = async (slug) => (await pool.query('SELECT id FROM attractions WHERE slug = $1', [slug])).rows[0]?.id ?? null;
    const samples = [
      ['Inspect restraint latches', 'Routine weekly check of all lap-bar latches.', 'MEDIUM', 'OPEN', await ride('tidal-surge'), null],
      ['Replace flickering queue lights', 'Three bulbs out along the main queue.', 'LOW', 'IN_PROGRESS', await ride('tidal-surge'), null],
      ['Soap dispensers empty', 'Refill toilets near the food court.', 'LOW', 'OPEN', null, 'Food court'],
      ['Gate turnstile 2 jams', 'Intermittent jam, staff using turnstile 1 and 3.', 'HIGH', 'BLOCKED', null, 'Main gate'],
    ];
    for (const [title, description, priority, status, attraction_id, area] of samples) {
      await pool.query(
        `INSERT INTO maintenance_tickets (title, description, priority, status, attraction_id, area) VALUES ($1,$2,$3,$4,$5,$6)`,
        [title, description, priority, status, attraction_id, area]);
    }
    log(`seeded ${samples.length} sample maintenance tickets`);
  }
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  seed().then(() => pool.end()).catch((e) => { console.error(e.message); process.exit(1); });
}
