// Travel Pal front end: sends form data to the Express API and shows the results.

const $ = (sel) => document.querySelector(sel);
const resultsEl = $('#results');
const messageEl = $('#message');

// ---------- UI helpers ----------
function showMessage(text, type = 'success') {
  messageEl.textContent = text;
  messageEl.className = type;
}
function clearMessage() { messageEl.className = 'hidden'; }

function escapeHtml(v) {
  return String(v ?? '').replace(/[&<>"']/g, (c) =>
    ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
}

function renderTable(rows, title) {
  if (!rows.length) return `<h3>${title}</h3><p class="count">No results.</p>`;
  const cols = Object.keys(rows[0]);
  const head = cols.map((c) => `<th>${escapeHtml(c.replace(/_/g, ' '))}</th>`).join('');
  const body = rows.map((r) => `<tr>${cols.map((c) => `<td>${escapeHtml(r[c])}</td>`).join('')}</tr>`).join('');
  return `<h3>${title}</h3><p class="count">${rows.length} row(s)</p><table><thead><tr>${head}</tr></thead><tbody>${body}</tbody></table>`;
}

async function api(url, options = {}) {
  const res = await fetch(url, {
    headers: { 'Content-Type': 'application/json' },
    ...options,
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data.error || `Request failed (${res.status})`);
  return data;
}

const formData = (form) => Object.fromEntries(new FormData(form).entries());

// Disable the submit button while a request runs, and show any error
function handle(form, fn) {
  form.addEventListener('submit', async (e) => {
    e.preventDefault();
    clearMessage();
    const btn = form.querySelector('button[type="submit"]');
    btn.disabled = true;
    try { await fn(formData(form)); }
    catch (err) { showMessage(err.message, 'error'); }
    finally { btn.disabled = false; }
  });
}

// ---------- tabs ----------
document.querySelectorAll('#tabs button').forEach((btn) => {
  btn.addEventListener('click', () => {
    document.querySelectorAll('#tabs button').forEach((b) => b.classList.remove('active'));
    document.querySelectorAll('.panel').forEach((p) => p.classList.remove('active'));
    btn.classList.add('active');
    $('#' + btn.dataset.tab).classList.add('active');
    resultsEl.innerHTML = '';
    clearMessage();
  });
});

// ---------- dropdowns ----------
async function loadDropdowns() {
  try {
    const dests = await api('/api/destinations');
    const options = '<option value="">Choose…</option>' +
      dests.map((d) => `<option value="${d.destination_id}">${escapeHtml(d.city)}, ${escapeHtml(d.country)}</option>`).join('');
    document.querySelectorAll('.destSelect').forEach((s) => (s.innerHTML = options));

    const countries = await api('/api/countries');
    $('#countrySelect').innerHTML += countries.map((c) => `<option>${escapeHtml(c)}</option>`).join('');
  } catch (err) { showMessage('Could not load destinations: ' + err.message, 'error'); }
}
loadDropdowns();

// ---------- helper: show a user's trips / one itinerary ----------
async function showUserTrips(userId) {
  const trips = await api(`/api/users/${userId}/trips`);
  resultsEl.innerHTML = renderTable(trips, `Trips for user #${userId}`);
}
async function showItinerary(tripId) {
  const t = await api(`/api/trips/${tripId}`);
  resultsEl.innerHTML =
    `<h3>Trip #${t.trip_id}: ${escapeHtml(t.trip_name)}</h3>
     <p class="count">${escapeHtml(t.traveller)} (user #${t.user_id}) · ${t.start_date} to ${t.end_date}</p>` +
    renderTable(t.destinations, 'Destinations') +
    renderTable(t.attractions, 'Booked attractions');
}

// ---------- 1. Create trip ----------
$('#createForm [name="user_id"]').addEventListener('change', async (e) => {
  const el = $('#userName');
  if (!e.target.value) { el.textContent = ''; return; }
  try { const u = await api(`/api/users/${e.target.value}`); el.textContent = `User: ${u.name}`; }
  catch (err) { el.textContent = err.message; }
});

handle($('#createForm'), async (data) => {
  if (data.end_date < data.start_date) throw new Error('End date cannot be before start date.');
  const r = await api('/api/trips', { method: 'POST', body: JSON.stringify(data) });
  showMessage(r.message);
  await showItinerary(r.trip_id);   // proof: the new row appears
  $('#createForm').reset(); $('#userName').textContent = '';
});

// ---------- 2. Book attraction ----------
$('#loadAttractions').addEventListener('click', async () => {
  clearMessage();
  const tripId = $('#bookForm [name="trip_id"]').value;
  if (!tripId) return showMessage('Enter a trip ID first.', 'error');
  try {
    const list = await api(`/api/trips/${tripId}/available-attractions`);
    $('#attractionSelect').innerHTML = list.length
      ? '<option value="">Choose…</option>' + list.map((a) =>
          `<option value="${a.attraction_id}">${escapeHtml(a.name)} (${escapeHtml(a.city)})</option>`).join('')
      : '<option value="">No unbooked attractions for this trip</option>';
    await showItinerary(tripId);
  } catch (err) { showMessage(err.message, 'error'); }
});

handle($('#bookForm'), async (data) => {
  if (data.end <= data.start) throw new Error('End time must be after start time.');
  const r = await api(`/api/trips/${data.trip_id}/attractions`, { method: 'POST', body: JSON.stringify(data) });
  showMessage(r.message);
  await showItinerary(data.trip_id);
  $('#loadAttractions').click();
});

// ---------- 3. Update trip ----------
$('#loadTrip').addEventListener('click', async () => {
  clearMessage();
  const tripId = $('#updateForm [name="trip_id"]').value;
  if (!tripId) return showMessage('Enter a trip ID first.', 'error');
  try {
    const t = await api(`/api/trips/${tripId}`);
    const f = $('#updateForm');
    f.trip_name.value = t.trip_name; f.start_date.value = t.start_date; f.end_date.value = t.end_date;
    resultsEl.innerHTML = renderTable([{ trip_id: t.trip_id, trip_name: t.trip_name, start_date: t.start_date, end_date: t.end_date }], 'Before');
  } catch (err) { showMessage(err.message, 'error'); }
});

handle($('#updateForm'), async (data) => {
  if (data.end_date < data.start_date) throw new Error('End date cannot be before start date.');
  const r = await api(`/api/trips/${data.trip_id}`, { method: 'PUT', body: JSON.stringify(data) });
  showMessage(r.message);
  const t = await api(`/api/trips/${data.trip_id}`);
  resultsEl.innerHTML += renderTable([{ trip_id: t.trip_id, trip_name: t.trip_name, start_date: t.start_date, end_date: t.end_date }], 'After');
});

// ---------- 4. Delete trip ----------
handle($('#deleteForm'), async (data) => {
  if (!confirm(`Delete trip #${data.trip_id} and all its bookings? This cannot be undone.`)) return;
  const r = await api(`/api/trips/${data.trip_id}`, { method: 'DELETE' });
  showMessage(r.message);
  // proof: looking the trip up again now fails
  try { await api(`/api/trips/${data.trip_id}`); }
  catch (err) { resultsEl.innerHTML = `<p class="count">Check: looking up trip #${data.trip_id} now returns "${escapeHtml(err.message)}"</p>`; }
});

// ---------- 5. Search ----------
handle($('#searchForm'), async (data) => {
  const qs = new URLSearchParams(Object.entries(data).filter(([, v]) => v !== ''));
  const rows = await api('/api/attractions/search?' + qs);
  resultsEl.innerHTML = renderTable(rows, 'Matching attractions');
});

// ---------- 6. Report ----------
handle($('#reportForm'), async (data) => {
  const qs = new URLSearchParams(Object.entries(data).filter(([, v]) => v !== ''));
  const rows = await api('/api/reports/destinations?' + qs);
  resultsEl.innerHTML = renderTable(rows, 'Destination popularity');
});

// ---------- helper forms ----------
handle($('#userTripsForm'), async (d) => showUserTrips(d.user_id));
handle($('#itineraryForm'), async (d) => showItinerary(d.trip_id));
