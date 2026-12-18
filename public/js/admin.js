/* Staff portal. Every number comes from the protected /api/admin endpoints; nothing here is trusted by the server. */
(function () {
  'use strict';
  const $ = (s, r = document) => r.querySelector(s), $$ = (s, r = document) => [...r.querySelectorAll(s)];
  const esc = v => String(v ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const money = n => (n < 0 ? '−₹' : '₹') + Math.abs(Math.round(n)).toLocaleString('en-IN');
  const niceTime = s => s ? new Date(s).toLocaleString('en-IN', { dateStyle: 'medium', timeStyle: 'short' }) : '—';
  const pill = s => `<span class="pill ${esc(s)}">${esc(String(s).replace(/_/g, ' '))}</span>`;
  const table = (heads, rows) => `<div class="tw"><table><thead><tr>${heads.map(h => `<th scope="col">${h}</th>`).join('')}</tr></thead><tbody>${rows.length ? rows.map(r => `<tr>${r.map(c => `<td>${c}</td>`).join('')}</tr>`).join('') : `<tr><td colspan="${heads.length}">No records found.</td></tr>`}</tbody></table></div>`;
  const LABEL = 'SIMULATED TRANSACTION VALUE — NOT ACTUAL REVENUE';
  const DAYS = ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday'];
  const RANK = { staff: 1, manager: 2, superadmin: 3 };
  const SECTIONS = [['dashboard', 'fa-chart-pie', 'Dashboard', 'staff'], ['checkin', 'fa-qrcode', 'QR check-in', 'staff'], ['bookings', 'fa-ticket', 'Bookings', 'staff'], ['tickets', 'fa-id-card', 'Tickets', 'staff'], ['customers', 'fa-users', 'Customers', 'staff'],
    ['transactions', 'fa-money-bill-transfer', 'Demo transactions', 'staff'], ['attractions', 'fa-person-hiking', 'Attractions', 'manager'], ['pricing', 'fa-tags', 'Pricing & packages', 'manager'], ['coupons', 'fa-percent', 'Coupons', 'manager'],
    ['capacity', 'fa-clock', 'Capacity & hours', 'manager'], ['reports', 'fa-file-csv', 'Reports', 'manager'], ['messages', 'fa-envelope', 'Messages', 'staff'], ['accounts', 'fa-user-shield', 'Admin accounts', 'superadmin'], ['logs', 'fa-clipboard-list', 'Activity log', 'superadmin'], ['settings', 'fa-sliders', 'Settings', 'superadmin']];
  let me = null, section = 'dashboard', charts = [], toastTimer, lastFocus;

  const toast = m => { const t = $('#toast'); t.textContent = m; t.classList.remove('hidden'); clearTimeout(toastTimer); toastTimer = setTimeout(() => t.classList.add('hidden'), 4500); };
  async function api(path, opts = {}) {
    const init = { method: opts.method || 'GET', credentials: 'same-origin', headers: {} };
    if (opts.body !== undefined) { init.body = JSON.stringify(opts.body); init.headers['Content-Type'] = 'application/json'; }
    let res; try { res = await fetch('/api/admin' + path, init); } catch (e) { throw new Error('Cannot reach the server.'); }
    let data = null; try { data = await res.json(); } catch (e) { /* csv or empty */ }
    if (res.status === 401 && me) { me = null; renderLogin('Your session ended. Please log in again.'); throw new Error('Session ended.'); }
    if (!res.ok) { const d = data && data.detail; const err = new Error(typeof d === 'string' ? d : d && d.message ? d.message : 'Request failed (' + res.status + ').'); err.detail = d; err.status = res.status; throw err; }
    return data;
  }
  const act = async (fn, okMsg) => { try { const r = await fn(); if (okMsg) toast(okMsg); return r; } catch (e) { toast(e.message); return null; } };

  /* ---------- login ---------- */
  function renderLogin(msg = '') {
    $('#app').innerHTML = `<div class="login"><div class="shot noart" style="--c:#1d2c46"><div><p class="eyebrow">Adventure World</p><h2>Park operations</h2></div></div>
      <form class="grid" id="loginForm" style="gap:15px"><h2>Staff sign in</h2><label class="field">Username<input name="user" autocomplete="username" required maxlength="40"></label>
      <label class="field">Password<input name="pass" type="password" autocomplete="current-password" required maxlength="100"></label><p class="err" id="loginErr" role="alert">${esc(msg)}</p><button class="btn dark">Log in</button>
      <p class="note">Staff accounts are created by the project owner (see the README). This portal shows <b>demo data only</b>.</p><a class="btn ghost" href="index.html" style="color:var(--ink)">← Back to website</a></form></div>`;
    $('#loginForm').addEventListener('submit', async e => {
      e.preventDefault(); const f = e.target; $('#loginErr').textContent = '';
      try {
        const r = await fetch('/api/admin/login', { method: 'POST', credentials: 'same-origin', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ username: f.user.value, password: f.pass.value }) });
        const d = await r.json().catch(() => ({}));
        if (!r.ok) throw new Error(typeof d.detail === 'string' ? d.detail : 'Login failed.');
        me = d; shell();
      }
      catch (er) { $('#loginErr').textContent = er.message; }
    });
    $('#loginForm input').focus();
  }

  /* ---------- shell ---------- */
  function shell() {
    const nav = SECTIONS.filter(s => RANK[me.role] >= RANK[s[3]]);
    if (!nav.find(s => s[0] === section)) section = 'dashboard';
    $('#app').innerHTML = `<div class="admin"><aside class="side"><div class="logo">Adventure World</div><nav aria-label="Admin sections">${nav.map(s => `<button data-s="${s[0]}" class="${s[0] === section ? 'on' : ''}" ${s[0] === section ? 'aria-current="page"' : ''}><i class="fa-solid ${s[1]}" aria-hidden="true"></i>${s[2]}</button>`).join('')}</nav></aside>
      <div class="main"><div class="atop"><h2 id="atitle"></h2><div class="who"><span class="pill demo">DEMO DATA</span><em>${esc(me.username.slice(0, 2).toUpperCase())}</em>${esc(me.username)} · ${esc(me.role)}<button class="btn sm ghost" id="logout" style="color:var(--ink)">Log out</button></div></div><div id="adminBody" tabindex="-1"></div></div></div>`;
    $$('.side button').forEach(b => b.addEventListener('click', () => { section = b.dataset.s; shell(); }));
    $('#logout').addEventListener('click', async () => { await fetch('/api/admin/logout', { method: 'POST', credentials: 'same-origin' }); me = null; renderLogin(); });
    $('#atitle').textContent = (nav.find(s => s[0] === section) || [])[2] || '';
    charts.forEach(c => c.destroy()); charts = [];
    (R[section] || (() => {}))().catch(e => { if (e.message !== 'Session ended.') $('#adminBody').innerHTML = `<div class="card" role="alert"><p class="err">${esc(e.message)}</p></div>`; });
  }
  const body = html => { $('#adminBody').innerHTML = html; };
  const chart = (id, cfg) => { const el = $('#' + id); if (el && window.Chart) charts.push(new Chart(el, { ...cfg, options: { responsive: true, maintainAspectRatio: false, ...(cfg.options || {}) } })); else if (el) el.outerHTML = '<p class="muted">Chart library not loaded.</p>'; };
  const download = async (path, name) => { try { const r = await fetch('/api/admin' + path, { credentials: 'same-origin' }); if (!r.ok) throw new Error((await r.json()).detail || 'Download failed'); const b = await r.blob(); const a = document.createElement('a'); a.href = URL.createObjectURL(b); a.download = name; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 2000); } catch (e) { toast(e.message || 'Download failed'); } };

  function modal(title, html) {
    lastFocus = document.activeElement; const m = $('#modal');
    m.innerHTML = `<div class="card"><div class="hbk"><h3 id="modalTitle">${esc(title)}</h3><button class="btn sm ghost" id="mclose" style="color:var(--ink)">Close</button></div><div style="margin-top:14px">${html}</div></div>`;
    m.classList.remove('hidden'); document.body.classList.add('modal-open'); $('#mclose').addEventListener('click', closeModal); $('#mclose').focus();
  }
  function closeModal() { $('#modal').classList.add('hidden'); document.body.classList.remove('modal-open'); if (lastFocus) lastFocus.focus(); }
  document.addEventListener('keydown', e => { const m = $('#modal'); if (m.classList.contains('hidden')) return; if (e.key === 'Escape') closeModal(); if (e.key === 'Tab') { const f = $$('button,input,select,a[href]', m).filter(x => !x.disabled); if (!f.length) return; const a = f[0], z = f[f.length - 1]; if (e.shiftKey && document.activeElement === a) { e.preventDefault(); z.focus(); } else if (!e.shiftKey && document.activeElement === z) { e.preventDefault(); a.focus(); } } });
  $('#modal').addEventListener('click', e => { if (e.target.id === 'modal') closeModal(); });

  const kpi = (label, value, sub = '') => `<div class="card kpi"><span class="muted">${label}</span><span class="big">${value}</span>${sub ? `<span class="small muted">${sub}</span>` : ''}</div>`;
  const demoNote = `<p class="note" style="margin-bottom:18px"><b>${LABEL}.</b> Every amount here comes from demo payments. No real money was received.</p>`;

  const R = {};
  /* ---------- dashboard ---------- */
  R.dashboard = async () => {
    const d = await api('/dashboard?days=30'), t = d.totals;
    body(`${demoNote}<div class="kpis">${kpi('Total bookings', t.bookings, `${t.pending} awaiting payment · ${t.cancelled} cancelled`)}${kpi('Demo-paid bookings', t.demo_paid)}${kpi('Simulated transaction value', money(t.simulated_value), LABEL)}${kpi('Simulated demo refunds', money(t.simulated_refunds))}${kpi('Visitors expected today', t.visitors_today, `${t.checked_in_today} check-ins today`)}${kpi('Customers', t.customers)}${kpi('Demo transactions', t.txn_total, `${t.txn_success} success · ${t.txn_failed} failed · ${t.txn_cancelled} cancelled`)}</div>
      <div class="grid g2"><div class="card"><h3>Visitors by day (last 30 days and next 14)</h3><div class="chart"><canvas id="c1" role="img" aria-label="Visitors by day"></canvas></div></div><div class="card"><h3>Simulated value by day</h3><p class="small muted">${LABEL}</p><div class="chart"><canvas id="c2" role="img" aria-label="Simulated value by day"></canvas></div></div>
      <div class="card"><h3>Simulated value by zone / stream</h3><div class="chart"><canvas id="c3" role="img" aria-label="Value by zone"></canvas></div></div><div class="card"><h3>Demo payment methods (successful)</h3><div class="chart"><canvas id="c4" role="img" aria-label="Methods"></canvas></div></div></div>
      <h3 class="gap">Top tickets by simulated value</h3>${table(['Ticket', 'Simulated value'], Object.entries(d.by_product).map(([k, v]) => [esc(k), money(v)]))}`);
    const s = d.series, lab = s.map(x => x.date.slice(5)), colors = ['#a8283c', '#0b5f8f', '#55682f', '#8d1c22', '#d2a04c', '#626875', '#2f6b4f'];
    chart('c1', { type: 'bar', data: { labels: lab, datasets: [{ label: 'Visitors', data: s.map(x => x.visitors), backgroundColor: '#0b5f8f' }] }, options: { plugins: { legend: { display: false } } } });
    chart('c2', { type: 'line', data: { labels: lab, datasets: [{ label: 'Simulated value (₹)', data: s.map(x => x.value), borderColor: '#825e14', backgroundColor: 'rgba(210,160,76,.2)', fill: true, tension: .25 }] } });
    chart('c3', { type: 'doughnut', data: { labels: Object.keys(d.by_zone), datasets: [{ data: Object.values(d.by_zone), backgroundColor: colors }] } });
    chart('c4', { type: 'bar', data: { labels: Object.keys(d.by_method), datasets: [{ label: 'Simulated value (₹)', data: Object.values(d.by_method), backgroundColor: '#55682f' }] }, options: { plugins: { legend: { display: false } } } });
  };

  /* ---------- QR check-in ---------- */
  R.checkin = async () => {
    body(`<div class="card" style="max-width:640px"><h3>Check in a ticket</h3><p class="muted small" style="margin:6px 0 14px">Scan the visitor's QR with a barcode scanner (it types the ticket ID), paste the ticket ID, or use the camera if your browser supports it. All checks happen on the server. Every ticket here is a <b>DEMO</b> ticket.</p>
      <form id="ciForm" class="tools"><label class="field" style="flex:3">Ticket ID<input id="ciCode" class="ctl" placeholder="AWT-XXXXXXXXXXXX" autocomplete="off" required maxlength="40"></label><button class="btn">Check in</button></form>
      <div class="actions"><button class="btn dark sm" id="camBtn" type="button">Scan with camera</button></div><video id="cam" class="hidden" playsinline muted style="width:100%;max-width:420px;margin-top:12px;border-radius:6px"></video><div id="ciOut" role="status" aria-live="polite" style="margin-top:16px"></div></div>`);
    const out = $('#ciOut');
    const submit = async code => {
      out.innerHTML = '';
      try { const r = await api('/checkin', { method: 'POST', body: { code } }); out.innerHTML = `<div class="note" style="border-color:#2f6b4f"><b>✓ ${esc(r.message)}</b><br>${esc(r.name)} · ${esc(r.product)} · ${esc(r.booking_ref)}<br><b>${esc(r.banner)}</b></div>`; $('#ciCode').value = ''; }
      catch (e) { const d = e.detail && typeof e.detail === 'object' ? e.detail : null; out.innerHTML = `<div class="note" style="border-color:#a3121c;background:#fbeaea"><b class="err">✗ ${esc(e.message)}</b>${d && d.name ? `<br>${esc(d.name)} · ${esc(d.product)} · ${esc(d.booking_ref)} · ${esc(d.visit_date)}<br>${esc(d.banner)}` : ''}</div>`; }
    };
    $('#ciForm').addEventListener('submit', e => { e.preventDefault(); submit($('#ciCode').value.trim()); });
    $('#camBtn').addEventListener('click', async () => {
      if (!('BarcodeDetector' in window) || !navigator.mediaDevices) return toast('Camera scanning is not supported in this browser. Use a scanner or paste the ticket ID.');
      try { const stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: 'environment' } }), v = $('#cam'); v.srcObject = stream; v.classList.remove('hidden'); await v.play(); const det = new BarcodeDetector({ formats: ['qr_code'] }); let busy = false;
        const loop = async () => { if (!$('#cam')) return stream.getTracks().forEach(t => t.stop()); if (!busy) { busy = true; try { const r = await det.detect(v); if (r[0]) { stream.getTracks().forEach(t => t.stop()); v.classList.add('hidden'); await submit(r[0].rawValue.trim()); return; } } catch (e) { /* keep scanning */ } busy = false; } requestAnimationFrame(loop); }; loop();
      } catch (e) { toast('Could not open the camera.'); }
    });
  };

  /* ---------- bookings ---------- */
  let bf = { q: '', status: '', from: '', to: '', page: 0 };
  R.bookings = async () => {
    const qs = `q=${encodeURIComponent(bf.q)}&status=${bf.status}&date_from=${bf.from}&date_to=${bf.to}&page=${bf.page}&limit=25`, d = await api('/bookings?' + qs);
    body(`<form class="tools" id="bf"><label class="field">Search<input class="ctl" name="q" value="${esc(bf.q)}" placeholder="ID, name, phone, email"></label><label class="field">Status<select class="ctl" name="status"><option value="">Any</option>${['PENDING_PAYMENT', 'CONFIRMED', 'CHECKED_IN', 'CANCELLED'].map(s => `<option ${bf.status === s ? 'selected' : ''}>${s}</option>`).join('')}</select></label>
      <label class="field">From<input class="ctl" type="date" name="from" value="${bf.from}"></label><label class="field">To<input class="ctl" type="date" name="to" value="${bf.to}"></label><button class="btn">Filter</button></form>
      <p class="small muted" style="margin-bottom:10px">${d.total} bookings · all demo</p>${table(['Booking', 'Visit', 'Name', 'Ticket', 'Guests', 'Total (demo)', 'Status', 'Payment', ''], d.rows.map(b => [esc(b.ref), b.visit_date, esc(b.contact.name), esc(b.product_name), b.guests, money(b.total), pill(b.status), pill(b.payment_status), `<button class="btn sm dark" data-ref="${esc(b.ref)}">Open</button>`]))}
      <div class="actions" style="margin-top:14px"><button class="btn sm ghost" style="color:var(--ink)" id="prev" ${bf.page ? '' : 'disabled'}>← Previous</button><button class="btn sm ghost" style="color:var(--ink)" id="next" ${(bf.page + 1) * 25 >= d.total ? 'disabled' : ''}>Next →</button></div>`);
    $('#bf').addEventListener('submit', e => { e.preventDefault(); const f = e.target; bf = { q: f.q.value, status: f.status.value, from: f.from.value, to: f.to.value, page: 0 }; R.bookings(); });
    $('#prev').onclick = () => { bf.page--; R.bookings(); }; $('#next').onclick = () => { bf.page++; R.bookings(); };
    $$('[data-ref]').forEach(b => b.addEventListener('click', () => openBooking(b.dataset.ref)));
  };
  async function openBooking(ref) {
    const b = await act(() => api('/bookings/' + encodeURIComponent(ref))); if (!b) return;
    modal('Booking ' + b.ref, `<p>${pill(b.status)} ${pill(b.payment_status)} <span class="pill demo">DEMO</span></p><dl style="display:grid;grid-template-columns:auto 1fr;gap:6px 16px;margin:12px 0;font-size:.9rem"><dt class="muted">Name</dt><dd>${esc(b.contact.name)}</dd><dt class="muted">Phone</dt><dd>${esc(b.contact.phone)}</dd><dt class="muted">Email</dt><dd>${esc(b.contact.email)}</dd><dt class="muted">Visit</dt><dd>${b.visit_date}</dd><dt class="muted">Ticket</dt><dd>${esc(b.product_name)} · ${b.guests} visitors</dd><dt class="muted">Total</dt><dd>${money(b.total)} (simulated)</dd><dt class="muted">Ticket ID</dt><dd>${b.ticket ? esc(b.ticket.code) + ' ' + pill(b.ticket.status) : '—'}</dd></dl>
      ${table(['Item', 'Qty', 'Amount'], b.items.map(i => [esc(i.name), i.qty, money(i.amount)]))}<h4 style="margin:14px 0 6px">Demo transactions</h4>${table(['ID', 'Status', 'Method', 'Amount'], (b.transactions || []).map(t => [esc(t.txn_id), pill(t.status), esc(t.method), money(t.amount)]))}
      ${RANK[me.role] >= 2 && !['CANCELLED', 'CHECKED_IN'].includes(b.status) ? `<div class="actions" style="margin-top:14px"><button class="btn sm" id="admCancel">Cancel booking${b.payment_status === 'DEMO_PAID' ? ' (records demo refund)' : ''}</button></div>` : ''}`);
    const c = $('#admCancel'); if (c) c.addEventListener('click', async () => { if (!confirm('Cancel booking ' + ref + '?')) return; const r = await act(() => api(`/bookings/${encodeURIComponent(ref)}/cancel`, { method: 'POST', body: { reason: 'Cancelled by admin' } }), 'Booking cancelled.'); if (r) { closeModal(); R.bookings(); } });
  }

  R.tickets = async () => {
    const q = (R._tq || ''), list = await api('/tickets?q=' + encodeURIComponent(q));
    body(`<form class="tools" id="tf"><label class="field">Search<input class="ctl" name="q" value="${esc(q)}" placeholder="Ticket ID, booking ID, name"></label><button class="btn">Search</button></form>${table(['Ticket ID', 'Booking', 'Name', 'Visit', 'Guests', 'Status'], list.map(t => [esc(t.code), esc(t.booking_ref), esc(t.name), t.visit_date, t.guests, pill(t.status) + ' <span class="pill demo">DEMO</span>']))}`);
    $('#tf').addEventListener('submit', e => { e.preventDefault(); R._tq = e.target.q.value; R.tickets(); });
  };
  R.customers = async () => {
    const q = R._cq || '', list = await api('/customers?q=' + encodeURIComponent(q));
    body(`<form class="tools" id="cf"><label class="field">Search<input class="ctl" name="q" value="${esc(q)}" placeholder="Name, phone, email"></label><button class="btn">Search</button></form>${table(['Name', 'Phone', 'Email', 'Account', 'Bookings', 'Simulated value'], list.map(c => [esc(c.name), esc(c.phone), esc(c.email), c.has_account ? 'Yes' : 'Guest', c.bookings, money(c.simulated_value)]))}`);
    $('#cf').addEventListener('submit', e => { e.preventDefault(); R._cq = e.target.q.value; R.customers(); });
  };

  /* ---------- transactions ---------- */
  let tf = { q: '', status: '', method: '' };
  R.transactions = async () => {
    const qs = `q=${encodeURIComponent(tf.q)}&status=${tf.status}&method=${encodeURIComponent(tf.method)}`, list = await api('/transactions?' + qs);
    body(`${demoNote}<form class="tools" id="xf"><label class="field">Search<input class="ctl" name="q" value="${esc(tf.q)}" placeholder="DEMO-TXN…, booking, name"></label><label class="field">Status<select class="ctl" name="status"><option value="">Any</option>${['DEMO_SUCCESS', 'DEMO_FAILED', 'DEMO_CANCELLED', 'DEMO_REFUNDED'].map(s => `<option ${tf.status === s ? 'selected' : ''}>${s}</option>`).join('')}</select></label>
      <label class="field">Method<select class="ctl" name="method"><option value="">Any</option>${['UPI Demo', 'Debit Card Demo', 'Credit Card Demo', 'Net Banking Demo', 'Wallet Demo'].map(s => `<option ${tf.method === s ? 'selected' : ''}>${s}</option>`).join('')}</select></label><button class="btn">Filter</button>${RANK[me.role] >= 2 ? '<button type="button" class="btn dark" id="xexp">Export CSV</button>' : ''}</form>
      ${table(['Transaction ID', 'Booking', 'Amount', 'Method', 'Status', 'Mode', 'Time', ''], list.map(t => [esc(t.txn_id), esc(t.booking_ref), money(t.amount), esc(t.method), pill(t.status), '<b>DEMO</b>', niceTime(t.created_at), `<button class="btn sm dark" data-t="${esc(t.txn_id)}">Details</button>`]))}`);
    $('#xf').addEventListener('submit', e => { e.preventDefault(); const f = e.target; tf = { q: f.q.value, status: f.status.value, method: f.method.value }; R.transactions(); });
    const ex = $('#xexp'); if (ex) ex.addEventListener('click', () => download(`/export/transactions.csv?${qs}`, 'demo-transactions.csv'));
    $$('[data-t]').forEach(b => b.addEventListener('click', async () => { const t = await act(() => api('/transactions/' + encodeURIComponent(b.dataset.t))); if (t) modal(t.txn_id, `<p>${pill(t.status)} <span class="pill demo">DEMO</span></p><dl style="display:grid;grid-template-columns:auto 1fr;gap:6px 16px;margin:12px 0"><dt class="muted">Booking</dt><dd>${esc(t.booking_ref)}</dd><dt class="muted">Customer</dt><dd>${esc(t.customer)}</dd><dt class="muted">Amount</dt><dd>${money(t.amount)} (simulated)</dd><dt class="muted">Method</dt><dd>${esc(t.method)}</dd><dt class="muted">Time</dt><dd>${niceTime(t.created_at)}</dd></dl><p class="note">${LABEL}</p>`); }));
  };

  /* ---------- catalogue management ---------- */
  const numIn = (id, v, extra = '') => `<input class="ctl" style="min-height:36px;width:110px" type="number" min="0" id="${id}" value="${v}" ${extra}>`;
  R.attractions = async () => {
    const c = await api('/catalog');
    body(`<p class="note" style="margin-bottom:14px">Closed or Maintenance attractions disappear from the booking page's add-on list immediately.</p>${table(['Attraction', 'Zone', 'Price', 'Group price', 'Status', ''], c.attractions.map(a => [esc(a.name), esc(a.zone), numIn('p_' + a.slug, a.price, 'aria-label="Price for ' + esc(a.name) + '"'), a.group_price ? numIn('g_' + a.slug, a.group_price) : '—',
      `<select class="ctl" style="min-height:36px" id="s_${a.slug}" aria-label="Status for ${esc(a.name)}">${['Open', 'Maintenance', 'Closed'].map(s => `<option ${a.status === s ? 'selected' : ''}>${s}</option>`).join('')}</select>`, `<button class="btn sm" data-save="${a.slug}">Save</button>`]))}`);
    $$('[data-save]').forEach(b => b.addEventListener('click', () => { const s = b.dataset.save, body = { price: +$('#p_' + s).value, status: $('#s_' + s).value }; if ($('#g_' + s)) body.group_price = +$('#g_' + s).value; act(() => api('/attractions/' + s, { method: 'PATCH', body }), 'Saved.'); }));
  };
  R.pricing = async () => {
    const c = await api('/catalog');
    body(`<h3>Per-person tickets</h3>${table(['Ticket', 'Adult ₹', 'Child ₹', 'On sale', ''], c.tickets.map(t => [esc(t.name), numIn('a_' + t.key, t.adult), numIn('c_' + t.key, t.child), `<input type="checkbox" id="o_${t.key}" ${t.active ? 'checked' : ''} aria-label="On sale: ${esc(t.name)}">`, `<button class="btn sm" data-tk="${t.key}">Save</button>`]))}
      <h3 class="gap">Packages</h3>${table(['Package', 'Covers', 'Price ₹', 'On sale', ''], c.packages.map(p => [esc(p.name), `${p.people} adults${p.kids ? ' + ' + p.kids + ' children' : ''}`, numIn('k_' + p.key, p.price), `<input type="checkbox" id="ko_${p.key}" ${p.active ? 'checked' : ''} aria-label="On sale: ${esc(p.name)}">`, `<button class="btn sm" data-pk="${p.key}">Save</button>`]))}
      <h3 class="gap">Food, rentals and extras</h3>${table(['Item', 'Type', 'Price ₹', 'Available', ''], c.extras.map(e => [esc(e.name), esc(e.kind), numIn('e_' + e.slug, e.price), `<input type="checkbox" id="eo_${e.slug}" ${e.active ? 'checked' : ''} aria-label="Available: ${esc(e.name)}">`, `<button class="btn sm" data-ex="${e.slug}">Save</button>`]))}`);
    $$('[data-tk]').forEach(b => b.addEventListener('click', () => { const k = b.dataset.tk; act(() => api('/tickets/pricing/' + k, { method: 'PATCH', body: { adult_price: +$('#a_' + k).value, child_price: +$('#c_' + k).value, active: $('#o_' + k).checked } }), 'Saved.'); }));
    $$('[data-pk]').forEach(b => b.addEventListener('click', () => { const k = b.dataset.pk; act(() => api('/packages/' + k, { method: 'PATCH', body: { price: +$('#k_' + k).value, active: $('#ko_' + k).checked } }), 'Saved.'); }));
    $$('[data-ex]').forEach(b => b.addEventListener('click', () => { const k = b.dataset.ex; act(() => api('/extras/' + k, { method: 'PATCH', body: { price: +$('#e_' + k).value, active: $('#eo_' + k).checked } }), 'Saved.'); }));
  };
  R.coupons = async () => {
    const c = await api('/catalog');
    body(`${table(['Code', 'Title', 'Type', 'Value', 'Minimum', 'Expiry', 'Used', 'Active', ''], c.coupons.map(x => [esc(x.code), esc(x.title), x.type, x.value, money(x.min_amount), x.expiry, x.used, x.active ? 'Yes' : 'No', `<button class="btn sm dark" data-d="${esc(x.code)}">Switch off</button>`]))}
      <h3 class="gap">Add or update a coupon</h3><form class="tools" id="cpf"><label class="field">Code<input class="ctl" name="code" required maxlength="20" pattern="[A-Za-z0-9]+"></label><label class="field">Title<input class="ctl" name="title" maxlength="120"></label><label class="field">Type<select class="ctl" name="type"><option>percent</option><option>flat</option></select></label>
      <label class="field">Value<input class="ctl" name="value" type="number" min="1" required></label><label class="field">Minimum ₹<input class="ctl" name="min" type="number" min="0" value="0"></label><label class="field">Expiry<input class="ctl" name="expiry" type="date" required></label><button class="btn">Save coupon</button></form>`);
    $('#cpf').addEventListener('submit', async e => { e.preventDefault(); const f = e.target; if (await act(() => api('/coupons', { method: 'PUT', body: { code: f.code.value, title: f.title.value, type: f.type.value, value: +f.value.value, min_amount: +f.min.value, expiry: f.expiry.value, active: true } }), 'Coupon saved.')) R.coupons(); });
    $$('[data-d]').forEach(b => b.addEventListener('click', async () => { if (await act(() => api('/coupons/' + b.dataset.d, { method: 'DELETE' }), 'Coupon switched off.')) R.coupons(); }));
  };
  R.capacity = async () => {
    const c = await api('/catalog');
    body(`<div class="card" style="margin-bottom:18px"><h3>Default daily capacity: ${c.settings.capacity} visitors</h3><p class="small muted">Change the default under Settings (super admin). Override a single date below.</p>
      <form class="tools" id="capf" style="margin-top:12px"><label class="field">Date<input class="ctl" type="date" name="date" required></label><label class="field">Capacity<input class="ctl" type="number" min="0" name="capacity" required></label><label class="field">Note<input class="ctl" name="note" maxlength="120"></label><button class="btn">Set capacity</button></form>
      ${table(['Date', 'Capacity', 'Note'], c.capacity_overrides.map(x => [x.date, x.capacity, esc(x.note)]))}</div>
      <h3>Operating hours</h3>${table(['Day', 'Opens', 'Closes', 'Closed', ''], c.hours.map(h => [DAYS[h.weekday], `<input class="ctl" style="min-height:36px;width:120px" type="time" id="ho_${h.weekday}" value="${h.open}">`, `<input class="ctl" style="min-height:36px;width:120px" type="time" id="hc_${h.weekday}" value="${h.close}">`, `<input type="checkbox" id="hx_${h.weekday}" ${h.closed ? 'checked' : ''} aria-label="${DAYS[h.weekday]} closed">`, `<button class="btn sm" data-h="${h.weekday}">Save</button>`]))}`);
    $('#capf').addEventListener('submit', async e => { e.preventDefault(); const f = e.target; if (await act(() => api('/capacity', { method: 'PUT', body: { date: f.date.value, capacity: +f.capacity.value, note: f.note.value } }), 'Capacity saved.')) R.capacity(); });
    $$('[data-h]').forEach(b => b.addEventListener('click', () => { const w = b.dataset.h; act(() => api('/hours', { method: 'PUT', body: { weekday: +w, open: $('#ho_' + w).value, close: $('#hc_' + w).value, closed: $('#hx_' + w).checked } }), 'Hours saved.'); }));
  };

  /* ---------- reports ---------- */
  R.reports = async () => {
    const to = new Date().toISOString().slice(0, 10), from = new Date(Date.now() - 29 * 864e5).toISOString().slice(0, 10);
    body(`${demoNote}<div class="card" style="max-width:640px"><h3>CSV reports</h3><form class="tools" id="rf"><label class="field">From<input class="ctl" type="date" name="from" value="${from}"></label><label class="field">To<input class="ctl" type="date" name="to" value="${to}"></label></form>
      <div class="actions"><button class="btn dark" data-r="bookings">Bookings</button><button class="btn dark" data-r="visitors">Visitors</button><button class="btn dark" data-r="simulated-value">Simulated value</button><button class="btn dark" data-r="tx">Demo transactions</button></div></div>`);
    $$('[data-r]').forEach(b => b.addEventListener('click', () => { const f = $('#rf'), r = b.dataset.r; download(r === 'tx' ? '/export/transactions.csv' : `/reports/${r}.csv?date_from=${f.from.value}&date_to=${f.to.value}`, (r === 'tx' ? 'demo-transactions' : r) + '.csv'); }));
  };
  R.messages = async () => { const l = await api('/messages'); body(table(['Time', 'Name', 'Email', 'Subject', 'Message'], l.map(m => [niceTime(m.at), esc(m.name), esc(m.email), esc(m.subject), `<span style="white-space:normal;display:block;min-width:260px">${esc(m.message)}</span>`]))); };

  /* ---------- super admin ---------- */
  R.accounts = async () => {
    const l = await api('/accounts');
    body(`${table(['Username', 'Role', 'Active', 'Last login', 'Actions'], l.map(a => [esc(a.username), esc(a.role), a.active ? 'Yes' : 'No', niceTime(a.last_login), `<button class="btn sm dark" data-tg="${a.id}" data-on="${a.active}">${a.active ? 'Deactivate' : 'Activate'}</button><button class="btn sm ghost" style="color:var(--ink)" data-pw="${a.id}">Reset password</button>`]))}
      <h3 class="gap">New admin</h3><form class="tools" id="naf"><label class="field">Username<input class="ctl" name="u" required minlength="3" maxlength="40" autocomplete="off"></label><label class="field">Password<input class="ctl" type="password" name="p" required minlength="8" autocomplete="new-password"></label><label class="field">Role<select class="ctl" name="r"><option>staff</option><option>manager</option><option>superadmin</option></select></label><button class="btn">Create</button></form>
      <p class="small muted">Roles: staff can view and check in; manager can also edit the catalogue, cancel bookings and export; super admin can manage accounts, settings and logs.</p>`);
    $('#naf').addEventListener('submit', async e => { e.preventDefault(); const f = e.target; if (await act(() => api('/accounts', { method: 'POST', body: { username: f.u.value, password: f.p.value, role: f.r.value } }), 'Admin created.')) R.accounts(); });
    $$('[data-tg]').forEach(b => b.addEventListener('click', async () => { if (await act(() => api('/accounts/' + b.dataset.tg, { method: 'PATCH', body: { active: b.dataset.on !== 'true' } }), 'Updated.')) R.accounts(); }));
    $$('[data-pw]').forEach(b => b.addEventListener('click', async () => { const p = prompt('New password (8+ characters, with a letter and a number):'); if (p) act(() => api('/accounts/' + b.dataset.pw, { method: 'PATCH', body: { password: p } }), 'Password changed.'); }));
  };
  R.logs = async () => { const l = await api('/logs'); body(table(['Time', 'Admin', 'Action', 'Detail'], l.map(x => [niceTime(x.at), esc(x.admin), esc(x.action), esc(x.detail)]))); };
  R.settings = async () => {
    const c = await api('/catalog'), s = c.settings, f = (k, l, extra = '') => `<label class="field">${l}<input class="ctl" type="number" min="0" name="${k}" value="${s[k]}" ${extra}></label>`;
    body(`<form class="card tools" id="sf" style="max-width:900px">${f('tax_rate', 'GST %')}${f('capacity', 'Default daily capacity')}${f('weekend_pct', 'Weekend uplift %')}${f('holiday_pct', 'Holiday uplift %')}${f('student_pct', 'Student discount %')}${f('group1_size', 'Group 1 size')}${f('group1_pct', 'Group 1 discount %')}${f('group2_size', 'Group 2 size')}${f('group2_pct', 'Group 2 discount %')}${f('hold_hours', 'Unpaid hold (hours)')}${f('cancel_before_days', 'Cancel at least N days before')}
      <label class="field" style="flex-basis:100%">Public holidays (comma-separated YYYY-MM-DD)<input class="ctl" name="holidays" value="${esc(s.holidays.join(', '))}"></label><button class="btn">Save settings</button></form>`);
    $('#sf').addEventListener('submit', e => { e.preventDefault(); const f = e.target, b = {}; ['tax_rate', 'capacity', 'weekend_pct', 'holiday_pct', 'student_pct', 'group1_size', 'group1_pct', 'group2_size', 'group2_pct', 'hold_hours', 'cancel_before_days'].forEach(k => b[k] = +f[k].value); b.holidays = f.holidays.value.split(',').map(x => x.trim()).filter(Boolean); act(() => api('/settings', { method: 'PUT', body: b }), 'Settings saved.'); });
  };

  (async () => { try { me = await api('/me'); shell(); } catch (e) { renderLogin(); } })();
})();
