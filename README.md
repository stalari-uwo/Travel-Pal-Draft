# Travel Pal: Web Interface (AISE 3309 Assignment 4, Group 1)

**Problem:** Travel Pal is a trip-planning database. Travellers create trips, visit destinations, and book hotels, restaurants and activities. This web app lets a user manage trips and explore destinations without writing SQL.

**Stack:** Node.js + Express backend, plain HTML/CSS/JavaScript frontend, MySQL (`travel_pal` schema from Assignment 3).

## Setup

1. Make sure MySQL is running and the `travel_pal` database is loaded (import `Data_export.sql` if needed).
2. In this folder, run:
   ```
   npm install
   ```
3. Copy `.env.example` to `.env` and fill in your MySQL password.
4. Start the server:
   ```
   node server.js
   ```
   You should see `Connected to MySQL database: travel_pal` and `Server running on http://localhost:3000`.
5. Open **http://localhost:3000**.

## Features

| # | Feature | SQL | Interesting? | How it's validated in the app |
|---|---|---|---|---|
| 1 | Create a trip | `INSERT` into `trip` + `trip_destination` (transaction) | | The new trip's itinerary is shown right after creation |
| 2 | Book an attraction on a trip | `INSERT` into `trip_attraction` (checks the attraction is in one of the trip's destinations, blocks duplicates) | | The itinerary refreshes and shows the booking |
| 3 | Edit a trip | `UPDATE trip` (name, dates) | | Before/after rows are shown |
| 4 | Delete a trip | `DELETE` from `trip_attraction`, `trip_destination`, `trip` (transaction) | | Looking the trip up again returns "No trip with that ID" |
| 5 | Search attractions | `SELECT` joining `destination_attraction`, `attraction`, `destination`, `LEFT JOIN hotel/restaurant/activity`, plus a correlated subquery for times booked | Yes (5-table JOIN + subquery) | Results table |
| 6 | Destination popularity report | `SELECT` with `LEFT JOIN`, `GROUP BY`, `HAVING`, `COUNT(DISTINCT)`, `AVG(DATEDIFF)` | Yes (GROUP BY + HAVING) | Results table |
| helper | My Trips / Itinerary | `SELECT` with JOINs | (validation only, not counted) | |

Six features are included, so there is one spare beyond the five required.

## Input validation and error handling

- Required fields are enforced in the browser and checked again on the server.
- End date before start date is rejected, and so is end time before start time.
- Unknown user or trip IDs return clear messages.
- Booking the same attraction twice on one trip is caught (duplicate key) and explained.
- Booking an attraction that isn't in the trip's destinations is rejected.
- Multi-table changes (create, delete) use transactions and roll back on error.
- All queries use `?` placeholders, which prevents SQL injection.

## Suggested demo script (lab, week of Dec 7)

1. **Create Trip:** user 7, "Demo Vancouver Trip", Vancouver, any dates. The new trip appears. Note the trip ID.
2. **Book Attraction:** enter that trip ID, click *Load attractions*, pick one, and book it. The itinerary shows the booking.
3. **Edit Trip:** load the same trip and change the name and end date. Before and after are shown.
4. **Search Attractions:** Toronto, Hotel, min rating 4, max price $250.
5. **Destination Report:** Canada, min trips 1. Then try all countries with min trips 100.
6. **Delete Trip:** delete the demo trip. The lookup now fails.
7. Export a new dump from MySQL Workbench for the submission (Server > Data Export).

## Files

- `server.js`: Express server, API routes and SQL
- `public/index.html`: page layout and forms
- `public/style.css`: styling
- `public/app.js`: front-end logic (fetch calls, rendering tables)
- `.env.example`: template for database credentials (the real `.env` is not submitted)
