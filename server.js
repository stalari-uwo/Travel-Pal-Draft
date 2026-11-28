// Travel Pal - AISE 3309 Assignment 4
// Express backend that connects the web UI to the TRAVEL_PAL MySQL database.

require('dotenv').config();
const express = require('express');
const path = require('path');
const mysql = require('mysql2/promise');

const app = express();
app.use(express.json());
app.use(express.static(path.join(__dirname, 'public')));

// Credentials come from .env (never hard-coded)
const pool = mysql.createPool({
  host: process.env.DB_HOST,
  user: process.env.DB_USER,
  password: process.env.DB_PASSWORD,
  database: process.env.DB_NAME,
  dateStrings: true,          // return DATE/DATETIME as plain strings
  connectionLimit: 10,
});

// ---------- small helpers ----------
const isPosInt = (v) => Number.isInteger(Number(v)) && Number(v) > 0;
const isDate = (v) => /^\d{4}-\d{2}-\d{2}$/.test(v || '');
const bad = (res, msg) => res.status(400).json({ error: msg });
const fail = (res, err) => {
  console.error(err);
  res.status(500).json({ error: 'Database error: ' + err.message });
};

// =====================================================================
// LOOKUP / VALIDATION ROUTES (support the main features; not counted)
// =====================================================================

// Destinations for dropdowns
app.get('/api/destinations', async (req, res) => {
  try {
    const [rows] = await pool.query(
      'SELECT destination_id, city, country FROM destination ORDER BY country, city'
    );
    res.json(rows);
  } catch (err) { fail(res, err); }
});

// Look up one user (to confirm the user ID before creating a trip)
app.get('/api/users/:id', async (req, res) => {
  if (!isPosInt(req.params.id)) return bad(res, 'User ID must be a positive whole number.');
  try {
    const [rows] = await pool.query(
      'SELECT user_id, name, email FROM app_user WHERE user_id = ?', [req.params.id]
    );
    if (!rows.length) return res.status(404).json({ error: 'No user with that ID.' });
    res.json(rows[0]);
  } catch (err) { fail(res, err); }
});

// A user's trips (validates Create / Update / Delete)
app.get('/api/users/:id/trips', async (req, res) => {
  if (!isPosInt(req.params.id)) return bad(res, 'User ID must be a positive whole number.');
  try {
    const [rows] = await pool.query(
      `SELECT trip_id, trip_name, start_date, end_date
         FROM trip WHERE user_id = ? ORDER BY start_date DESC`, [req.params.id]
    );
    res.json(rows);
  } catch (err) { fail(res, err); }
});

// One trip's itinerary: destinations + booked attractions (validates Book Attraction)
app.get('/api/trips/:id', async (req, res) => {
  if (!isPosInt(req.params.id)) return bad(res, 'Trip ID must be a positive whole number.');
  try {
    const [trip] = await pool.query(
      `SELECT t.trip_id, t.trip_name, t.start_date, t.end_date, u.user_id, u.name AS traveller
         FROM trip t LEFT JOIN app_user u ON u.user_id = t.user_id
        WHERE t.trip_id = ?`, [req.params.id]
    );
    if (!trip.length) return res.status(404).json({ error: 'No trip with that ID.' });

    const [destinations] = await pool.query(
      `SELECT d.destination_id, d.city, d.country, td.arrival_date, td.departure_date
         FROM trip_destination td JOIN destination d ON d.destination_id = td.destination_id
        WHERE td.trip_id = ? ORDER BY td.arrival_date`, [req.params.id]
    );
    const [attractions] = await pool.query(
      `SELECT a.attraction_id, a.name, ta.start, ta.end, ta.no_people,
              CASE WHEN h.attraction_id IS NOT NULL THEN 'Hotel'
                   WHEN r.attraction_id IS NOT NULL THEN 'Restaurant'
                   WHEN ac.attraction_id IS NOT NULL THEN 'Activity'
                   ELSE 'Other' END AS type
         FROM trip_attraction ta
         JOIN attraction a ON a.attraction_id = ta.attraction_id
         LEFT JOIN hotel h ON h.attraction_id = a.attraction_id
         LEFT JOIN restaurant r ON r.attraction_id = a.attraction_id
         LEFT JOIN activity ac ON ac.attraction_id = a.attraction_id
        WHERE ta.trip_id = ? ORDER BY ta.start`, [req.params.id]
    );
    res.json({ ...trip[0], destinations, attractions });
  } catch (err) { fail(res, err); }
});

// Attractions located in a trip's destinations (fills the Book dropdown)
app.get('/api/trips/:id/available-attractions', async (req, res) => {
  if (!isPosInt(req.params.id)) return bad(res, 'Trip ID must be a positive whole number.');
  try {
    const [rows] = await pool.query(
      `SELECT a.attraction_id, a.name, d.city
         FROM trip_destination td
         JOIN destination_attraction da ON da.destination_id = td.destination_id
         JOIN attraction a ON a.attraction_id = da.attraction_id
         JOIN destination d ON d.destination_id = td.destination_id
        WHERE td.trip_id = ?
          AND a.attraction_id NOT IN (SELECT attraction_id FROM trip_attraction WHERE trip_id = ?)
        ORDER BY d.city, a.name`, [req.params.id, req.params.id]
    );
    res.json(rows);
  } catch (err) { fail(res, err); }
});

// =====================================================================
// FEATURE 1 - CREATE A TRIP  (INSERT into trip + trip_destination, in a transaction)
// =====================================================================
app.post('/api/trips', async (req, res) => {
  const { user_id, trip_name, start_date, end_date, destination_id } = req.body;
  if (!isPosInt(user_id)) return bad(res, 'Enter a valid user ID.');
  if (!trip_name || !trip_name.trim()) return bad(res, 'Trip name is required.');
  if (trip_name.length > 100) return bad(res, 'Trip name must be 100 characters or fewer.');
  if (!isDate(start_date) || !isDate(end_date)) return bad(res, 'Start and end dates are required.');
  if (end_date < start_date) return bad(res, 'End date cannot be before start date.');
  if (!isPosInt(destination_id)) return bad(res, 'Choose a destination.');

  const conn = await pool.getConnection();
  try {
    await conn.beginTransaction();
    const [u] = await conn.query('SELECT user_id FROM app_user WHERE user_id = ?', [user_id]);
    if (!u.length) { await conn.rollback(); return bad(res, 'That user ID does not exist.'); }

    // trip_id is not AUTO_INCREMENT in our schema, so take the next number
    const [[{ next_id }]] = await conn.query(
      'SELECT COALESCE(MAX(trip_id), 0) + 1 AS next_id FROM trip FOR UPDATE'
    );
    await conn.query(
      'INSERT INTO trip (trip_id, trip_name, start_date, end_date, user_id) VALUES (?, ?, ?, ?, ?)',
      [next_id, trip_name.trim(), start_date, end_date, user_id]
    );
    await conn.query(
      `INSERT INTO trip_destination (arrival_date, departure_date, trip_id, destination_id)
       VALUES (?, ?, ?, ?)`,
      [start_date + ' 12:00:00', end_date + ' 12:00:00', next_id, destination_id]
    );
    await conn.commit();
    res.json({ message: `Trip #${next_id} "${trip_name.trim()}" created.`, trip_id: next_id });
  } catch (err) {
    await conn.rollback();
    fail(res, err);
  } finally { conn.release(); }
});

// =====================================================================
// FEATURE 2 - BOOK AN ATTRACTION ON A TRIP  (INSERT into trip_attraction)
// =====================================================================
app.post('/api/trips/:id/attractions', async (req, res) => {
  const trip_id = req.params.id;
  const { attraction_id, start, end, no_people } = req.body;
  if (!isPosInt(trip_id)) return bad(res, 'Enter a valid trip ID.');
  if (!isPosInt(attraction_id)) return bad(res, 'Choose an attraction.');
  if (!start || !end) return bad(res, 'Start and end times are required.');
  if (end <= start) return bad(res, 'End time must be after start time.');
  if (!isPosInt(no_people) || Number(no_people) > 50) return bad(res, 'Party size must be between 1 and 50.');

  try {
    const [rows] = await pool.query(
      `SELECT 1 FROM trip_destination td
         JOIN destination_attraction da ON da.destination_id = td.destination_id
        WHERE td.trip_id = ? AND da.attraction_id = ?`, [trip_id, attraction_id]
    );
    if (!rows.length) return bad(res, 'That attraction is not in any of this trip\'s destinations.');

    await pool.query(
      `INSERT INTO trip_attraction (start, end, no_people, attraction_id, trip_id)
       VALUES (?, ?, ?, ?, ?)`,
      [start.replace('T', ' '), end.replace('T', ' '), no_people, attraction_id, trip_id]
    );
    res.json({ message: `Attraction #${attraction_id} booked on trip #${trip_id}.` });
  } catch (err) {
    if (err.code === 'ER_DUP_ENTRY') return bad(res, 'That attraction is already booked on this trip.');
    fail(res, err);
  }
});

// =====================================================================
// FEATURE 3 - UPDATE A TRIP  (UPDATE trip name and dates)
// =====================================================================
app.put('/api/trips/:id', async (req, res) => {
  const { trip_name, start_date, end_date } = req.body;
  if (!isPosInt(req.params.id)) return bad(res, 'Enter a valid trip ID.');
  if (!trip_name || !trip_name.trim()) return bad(res, 'Trip name is required.');
  if (!isDate(start_date) || !isDate(end_date)) return bad(res, 'Start and end dates are required.');
  if (end_date < start_date) return bad(res, 'End date cannot be before start date.');
  try {
    const [result] = await pool.query(
      'UPDATE trip SET trip_name = ?, start_date = ?, end_date = ? WHERE trip_id = ?',
      [trip_name.trim(), start_date, end_date, req.params.id]
    );
    if (result.affectedRows === 0) return res.status(404).json({ error: 'No trip with that ID.' });
    res.json({ message: `Trip #${req.params.id} updated.` });
  } catch (err) { fail(res, err); }
});

// =====================================================================
// FEATURE 4 - DELETE A TRIP  (DELETE from 3 tables, in a transaction)
// =====================================================================
app.delete('/api/trips/:id', async (req, res) => {
  if (!isPosInt(req.params.id)) return bad(res, 'Enter a valid trip ID.');
  const conn = await pool.getConnection();
  try {
    await conn.beginTransaction();
    // Child rows first, because of the foreign keys
    const [a] = await conn.query('DELETE FROM trip_attraction WHERE trip_id = ?', [req.params.id]);
    const [d] = await conn.query('DELETE FROM trip_destination WHERE trip_id = ?', [req.params.id]);
    const [t] = await conn.query('DELETE FROM trip WHERE trip_id = ?', [req.params.id]);
    if (t.affectedRows === 0) {
      await conn.rollback();
      return res.status(404).json({ error: 'No trip with that ID.' });
    }
    await conn.commit();
    res.json({
      message: `Trip #${req.params.id} deleted, along with ${d.affectedRows} destination stop(s) and ${a.affectedRows} attraction booking(s).`,
    });
  } catch (err) {
    await conn.rollback();
    fail(res, err);
  } finally { conn.release(); }
});

// =====================================================================
// FEATURE 5 - SEARCH ATTRACTIONS  (interesting: multi-table JOIN + filters)
// =====================================================================
app.get('/api/attractions/search', async (req, res) => {
  const { destination_id, type, min_rating, max_price } = req.query;
  if (!isPosInt(destination_id)) return bad(res, 'Choose a destination.');
  if (max_price && (isNaN(max_price) || Number(max_price) < 0)) return bad(res, 'Max price must be a positive number.');

  const where = ['da.destination_id = ?'];
  const params = [destination_id];
  if (min_rating) { where.push('a.rating >= ?'); params.push(min_rating); }
  if (type === 'Hotel') where.push('h.attraction_id IS NOT NULL');
  if (type === 'Restaurant') where.push('r.attraction_id IS NOT NULL');
  if (type === 'Activity') where.push('ac.attraction_id IS NOT NULL');
  if (max_price) { where.push('COALESCE(h.price, ac.price) <= ?'); params.push(max_price); }

  try {
    const [rows] = await pool.query(
      `SELECT a.attraction_id, a.name, a.rating, d.city,
              CASE WHEN h.attraction_id IS NOT NULL THEN 'Hotel'
                   WHEN r.attraction_id IS NOT NULL THEN 'Restaurant'
                   WHEN ac.attraction_id IS NOT NULL THEN 'Activity'
                   ELSE 'Other' END AS type,
              COALESCE(h.room_type, r.cuisine, CONCAT(ac.duration, ' h')) AS detail,
              COALESCE(h.price, ac.price) AS price,
              (SELECT COUNT(*) FROM trip_attraction ta WHERE ta.attraction_id = a.attraction_id) AS times_booked
         FROM destination_attraction da
         JOIN attraction a  ON a.attraction_id = da.attraction_id
         JOIN destination d ON d.destination_id = da.destination_id
         LEFT JOIN hotel h      ON h.attraction_id = a.attraction_id
         LEFT JOIN restaurant r ON r.attraction_id = a.attraction_id
         LEFT JOIN activity ac  ON ac.attraction_id = a.attraction_id
        WHERE ${where.join(' AND ')}
        ORDER BY a.rating DESC, times_booked DESC, a.name
        LIMIT 100`, params
    );
    res.json(rows);
  } catch (err) { fail(res, err); }
});

// =====================================================================
// FEATURE 6 - DESTINATION POPULARITY REPORT  (interesting: JOIN + GROUP BY + HAVING)
// =====================================================================
app.get('/api/reports/destinations', async (req, res) => {
  const { country, min_trips } = req.query;
  const minTrips = min_trips === undefined || min_trips === '' ? 1 : Number(min_trips);
  if (!Number.isInteger(minTrips) || minTrips < 0) return bad(res, 'Minimum trips must be a whole number of 0 or more.');

  const params = [];
  let countryFilter = '';
  if (country && country.trim()) { countryFilter = 'WHERE d.country = ?'; params.push(country.trim()); }
  params.push(minTrips);

  try {
    const [rows] = await pool.query(
      `SELECT d.destination_id, d.city, d.country,
              COUNT(DISTINCT td.trip_id)           AS num_trips,
              COUNT(DISTINCT t.user_id)            AS num_travellers,
              ROUND(AVG(DATEDIFF(t.end_date, t.start_date)), 1) AS avg_trip_days
         FROM destination d
         LEFT JOIN trip_destination td ON td.destination_id = d.destination_id
         LEFT JOIN trip t              ON t.trip_id = td.trip_id
         ${countryFilter}
        GROUP BY d.destination_id, d.city, d.country
       HAVING COUNT(DISTINCT td.trip_id) >= ?
        ORDER BY num_trips DESC, d.city`, params
    );
    res.json(rows);
  } catch (err) { fail(res, err); }
});

// Countries for the report filter
app.get('/api/countries', async (req, res) => {
  try {
    const [rows] = await pool.query('SELECT DISTINCT country FROM destination ORDER BY country');
    res.json(rows.map((r) => r.country));
  } catch (err) { fail(res, err); }
});

// ---------- start ----------
const PORT = process.env.PORT || 3000;
pool.query('SELECT 1')
  .then(() => {
    console.log('Connected to MySQL database:', process.env.DB_NAME);
    app.listen(PORT, () => console.log(`Server running on http://localhost:${PORT}`));
  })
  .catch((err) => {
    console.error('Could not connect to MySQL. Check your .env file.\n', err.message);
    process.exit(1);
  });
