/* Booking (pay at park), confirmation and ticket, cancellation requests, status, history. There is no online payment. */
(function () {
  'use strict';
  const { $, $$, esc, money, niceDate, niceTime, icon, option, line, table, photo, head } = AW;
  const PHONE_RE = /^[6-9]\d{9}$/;
  const cleanPhone = v => { let p = String(v || '').replace(/[\s\-().]/g, '').replace(/^\+91/, ''); if (/^91[6-9]\d{9}$/.test(p)) p = p.slice(2); else if (/^0[6-9]\d{9}$/.test(p)) p = p.slice(1); return p; };

  /* ---------- booking form ---------- */
  let draft, quoteTimer, quoteSeq = 0, submitting = false;
  const fresh = (product, coupon) => {
    const q = AW.store.get('quick') || {}, u = AW.user || {};
    return { product: product && AW.product(product) ? product : AW.product(q.product) ? q.product : 'allzone', date: q.date || '', adults: 2, children: 0, qty: 1, student: false, addons: {}, food: {}, services: {}, coupon: coupon || '', name: u.name || '', email: u.email || '', phone: u.phone || '', key: AW.uid() };
  };
  const extrasFor = p => {
    const out = [];
    AW.cat.attractions.forEach(a => {
      if (a.status !== 'Open') return;
      const covered = a.included && p.zones.includes(a.zone);
      if (!covered && a.price > 0) out.push({ key: a.slug, name: a.name, price: a.price, label: a.group_size ? 'per person' : '' });
      if (a.group_price > 0) out.push({ key: a.slug + ':group', name: `${a.name} (group of up to ${a.group_size})`, price: a.group_price, label: 'per group' });
    });
    return out;
  };
  const stepper = (attrs, v, min, max, label) => `<div class="stepper"><button type="button" data-act="step" data-v="-1" aria-label="Fewer ${esc(label)}">−</button><input type="number" min="${min}" max="${max}" ${attrs} value="${v}" aria-label="${esc(label)}"><button type="button" data-act="step" data-v="1" aria-label="More ${esc(label)}">+</button></div>`;
  const qtyRow = (group, key, label, price, note = '') => `<div class="pick"><span>${esc(label)}<br><span class="small muted">${money(price)} ${esc(note)}</span></span>${stepper(`data-group="${group}" data-key="${esc(key)}"`, draft[group][key] || 0, 0, 50, label)}</div>`;
  const countField = (k, label, min, max) => `<div class="field"><span>${label}</span>${stepper(`data-field="${k}"`, draft[k], min, max, label)}</div>`;
  const textField = (k, label, type, extra) => `<label class="field">${label}<input type="${type}" data-field="${k}" value="${esc(draft[k])}" ${extra}></label>`;
  const stepTitle = (n, t) => `<span class="step"><em>${n}</em>${t}</span>`;

  function renderForm() {
    const c = AW.cat, p = AW.product(draft.product), food = c.extras.filter(e => e.kind === 'food');
    $('#bookRoot').innerHTML = `<form id="bookForm" class="bk" novalidate><div class="grid">
      <fieldset class="card"><legend>${stepTitle('01', 'Date and ticket')}</legend><div class="grid g2">
        <label class="field">Visit date<input type="date" data-field="date" min="${c.today}" max="${new Date(new Date(c.today + 'T12:00').getTime() + c.max_advance_days * 864e5).toISOString().slice(0, 10)}" value="${esc(draft.date)}"></label>
        <label class="field">Ticket / package<select data-field="product">${c.products.map(x => option(x.key, `${x.name} (${x.category})`, draft.product)).join('')}</select></label>
        ${p.people ? `${countField('qty', 'Number of packages', 1, 20)}<p class="note">${esc(p.text)}</p>` : `${countField('adults', 'Adults', 0, 100)}${countField('children', 'Children (3–12 yrs)', 0, 100)}<label class="check"><input type="checkbox" data-field="student" ${draft.student ? 'checked' : ''}> All visitors are students with valid ID (${c.settings.student_pct}% off)</label>`}
      </div><p class="small" id="avail" role="status" style="margin-top:12px"></p></fieldset>
      <details class="card" ${Object.values(draft.addons).some(Number) || Object.values(draft.services).some(Number) ? 'open' : ''}><summary>${stepTitle('02', 'Optional activities')}</summary><div class="grid g2" style="gap:0 28px">${extrasFor(p).map(x => qtyRow('addons', x.key, x.name, x.price, x.label)).join('')}${c.extras.filter(e => e.kind === 'activities').map(x => qtyRow('services', x.slug, x.name, x.price)).join('')}</div></details>
      <details class="card" ${Object.values(draft.food).some(Number) ? 'open' : ''}><summary>${stepTitle('03', 'Food court pre-order')}</summary><div class="grid g2" style="gap:0 28px">${food.map(x => qtyRow('food', x.slug, x.name, x.price)).join('')}</div></details>
      <details class="card"><summary>${stepTitle('04', 'Parking and rentals')}</summary><div class="grid g2" style="gap:0 28px">${c.extras.filter(e => e.kind === 'rentals').map(x => qtyRow('services', x.slug, x.name, x.price)).join('')}</div></details>
      <fieldset class="card"><legend>${stepTitle('05', 'Your details')}</legend><div class="grid g2">${textField('name', 'Full name', 'text', 'autocomplete="name" maxlength="60"')}${textField('email', 'Email', 'email', 'autocomplete="email" maxlength="120"')}${textField('phone', 'Mobile number', 'tel', 'inputmode="numeric" maxlength="16" autocomplete="tel-national"')}</div>
      <p class="note" style="margin-top:16px">${AW.user ? 'This booking will be saved to your account.' : 'Booking as a guest. Keep your booking ID and mobile number to find the booking later, or <a href="#/register" style="text-decoration:underline">create an account</a>.'} <b>No payment is taken online:</b> you pay at the park on the day of your visit.</p></fieldset></div>
      <aside class="card summary" id="summary" aria-live="polite"></aside></form><div class="mobilebar" id="mobileBar"><div><span class="small">Total due at park</span><b id="barTotal">—</b></div><button type="button" class="btn" data-act="toSummary">Review</button></div>`;
    scheduleQuote(0); checkAvail();
  }
  function payload() {
    const p = AW.product(draft.product), clean = o => Object.fromEntries(Object.entries(o).filter(([, n]) => Number(n) > 0).map(([k, n]) => [k, Number(n)]));
    return { product: draft.product, date: draft.date, adults: p.people ? 0 : Math.trunc(Number(draft.adults) || 0), children: p.people ? 0 : Math.trunc(Number(draft.children) || 0), qty: p.people ? Math.trunc(Number(draft.qty) || 0) : 1, student: !!draft.student && !p.people, addons: clean(draft.addons), food: clean(draft.food), services: clean(draft.services), coupon: draft.coupon.trim() };
  }
  function scheduleQuote(delay = 250) { clearTimeout(quoteTimer); quoteTimer = setTimeout(refreshQuote, delay); }
  async function refreshQuote() {
    const seq = ++quoteSeq, box = $('#summary'); if (!box) return;
    if (!draft.date) { drawSummary(null, 'Choose a visit date to see that day’s rate.'); return; }
    try { const q = await AW.api('/quote', { method: 'POST', body: payload() }); if (seq === quoteSeq) drawSummary(q, ''); }
    catch (e) { if (seq === quoteSeq) drawSummary(null, e.message); }
  }
  function drawSummary(q, problem) {
    const box = $('#summary'); if (!box) return;
    $('#barTotal') && ($('#barTotal').textContent = q ? money(q.total) : '—');
    box.innerHTML = `<div class="top"><h3>Your booking</h3><span class="small">${draft.date ? niceDate(draft.date) + (q ? ' · ' + q.day_type + ' rate' : '') : 'No date yet'}</span></div><div class="inner">
      ${q ? q.lines.map(l => line(`${esc(l.name)} × ${l.qty}`, money(l.amount))).join('') : ''}${q ? `<hr style="border:0;border-top:1px dashed var(--line);margin:8px 0">${line('Original price', money(q.gross))}${q.discounts.map(x => line(esc(x.label), money(-x.amount))).join('')}${line(`GST (${AW.cat.settings.tax_rate}%)`, money(q.tax))}<div class="row total"><span>Total due at park</span><span id="total">${money(q.total)}</span></div>` : ''}
      ${problem ? `<p class="${/^Choose a visit date/.test(problem) ? 'small muted' : 'err'}" role="alert" style="margin:8px 0">${esc(problem)}</p>` : ''}
      <div class="actions" style="flex-wrap:nowrap;align-items:end;margin:12px 0 6px"><label class="field" style="flex:1">Coupon code<input id="coupon" value="${esc(draft.coupon)}" maxlength="20" placeholder="WELCOME10"></label><button type="button" class="btn dark" data-act="applyCoupon">Apply</button></div>
      <p class="${q && q.coupon_error ? 'err' : 'small'}">${esc(draft.coupon ? (q ? q.coupon_error || 'Coupon applied.' : '') : '')}</p><p class="err" id="bookError" role="alert"></p>
      <button class="btn" style="width:100%" id="reserveBtn" ${submitting ? 'disabled' : ''}>Confirm booking</button><p class="small muted" style="margin-top:10px">Pay at the park on your visit day. Prices are recalculated by the server when you confirm.</p></div>`;
  }
  async function checkAvail() {
    const el = $('#avail'); if (!el) return;
    if (!draft.date) { el.textContent = ''; return; }
    try { const a = await AW.api('/availability?date=' + encodeURIComponent(draft.date)); el.className = a.closed ? 'err small' : 'small'; el.textContent = a.closed ? 'The park is closed on that day.' : `${a.left} places left · open ${a.open}–${a.close} · ${a.day_type} rate`; } catch (e) { el.textContent = ''; }
  }
  AW.route('book', (product, coupon) => {
    draft = fresh(product === '_' ? '' : product, coupon);
    AW.after = () => {
      renderForm();
      const root = $('#bookRoot');
      root.addEventListener('input', onEdit); root.addEventListener('change', onEdit);
      root.addEventListener('submit', onSubmit);
    };
    return `${head('Book', 'Book your day', 'Choose a date and tickets. Totals are calculated by our server. You pay at the park.')}<section class="wrap" style="padding-bottom:80px"><div id="bookRoot"></div></section>`;
  }, 'Book tickets');
  function onEdit(e) {
    const el = e.target;
    if (el.dataset.group) { draft[el.dataset.group][el.dataset.key] = Math.max(0, Math.trunc(Number(el.value) || 0)); draft.key = AW.uid(); scheduleQuote(); return; }
    if (el.id === 'coupon') { draft.coupon = el.value.trim().toUpperCase(); return; }
    const f = el.dataset.field; if (!f) return;
    draft[f] = el.type === 'checkbox' ? el.checked : el.type === 'number' ? Math.trunc(Number(el.value) || 0) : el.value;
    draft.key = AW.uid();
    if (f === 'product' && e.type === 'change') { draft.addons = {}; renderForm(); $('#bookForm [data-field=product]').focus(); return; }
    if (['date', 'product', 'adults', 'children', 'qty', 'student'].includes(f)) { scheduleQuote(); if (f === 'date') checkAvail(); }
  }
  AW.acts.step = (v, el) => { const i = el.parentNode.querySelector('input'); i.value = Math.min(+i.max || 1e9, Math.max(+i.min || 0, (+i.value || 0) + (+v))); i.dispatchEvent(new Event('input', { bubbles: true })); };
  AW.acts.applyCoupon = () => { draft.coupon = ($('#coupon').value || '').trim().toUpperCase(); draft.key = AW.uid(); refreshQuote(); };
  AW.acts.toSummary = () => { const s = $('#summary'); if (s) { s.scrollIntoView({ behavior: 'smooth' }); } };
  document.addEventListener('keydown', e => { if (e.key === 'Enter' && e.target.id === 'coupon') { e.preventDefault(); AW.acts.applyCoupon(); } });

  async function onSubmit(e) {
    e.preventDefault(); if (submitting) return;
    const err = $('#bookError'); err.textContent = '';
    const phone = cleanPhone(draft.phone);
    if (!draft.date) return err.textContent = 'Select a visit date.';
    if (draft.name.trim().length < 2) return err.textContent = 'Enter your full name.';
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(draft.email.trim())) return err.textContent = 'Enter a valid email address.';
    if (!PHONE_RE.test(phone)) return err.textContent = 'Enter a valid 10-digit Indian mobile number (starting 6, 7, 8 or 9).';
    submitting = true; $('#reserveBtn').disabled = true;
    try {
      const r = await AW.api('/bookings', { method: 'POST', body: { ...payload(), name: draft.name.trim(), email: draft.email.trim(), phone, idempotency_key: draft.key } });
      AW.phones.set(r.booking.ref, phone);
      if (r.duplicate) AW.toast('You already have this booking. Opening it instead of creating a second one.');
      submitting = false; AW.go('/confirmation/' + r.booking.ref);
    } catch (ex) { submitting = false; $('#reserveBtn') && ($('#reserveBtn').disabled = false); err.textContent = ex.message; }
  }

  /* ---------- load a booking (ref + stored phone, or logged-in owner) ---------- */
  async function loadBooking(ref, next) {
    try { return await AW.api(`/bookings/lookup?ref=${encodeURIComponent(ref)}&phone=${encodeURIComponent(AW.phones.get(ref))}`); }
    catch (e) { if (e.status === 404 || e.status === 401) return askPhone(ref, next, e.message); throw e; }
  }
  function askPhone(ref, next, msg) {
    AW.after = () => $('#phoneForm').addEventListener('submit', e => { e.preventDefault(); const p = cleanPhone(e.target.phone.value); if (!PHONE_RE.test(p)) return $('#phoneErr').textContent = 'Enter the 10-digit mobile number used for the booking.'; AW.phones.set(ref, p); AW.render(); });
    return { html: `${head('Booking', 'Find your booking', '')}<section class="wrap pgsec"><form class="card grid" id="phoneForm" style="max-width:440px;margin:auto;gap:14px"><p>Booking <b>${esc(ref)}</b>. Enter the mobile number used for it.</p><label class="field">Mobile number<input name="phone" inputmode="numeric" maxlength="16" autocomplete="tel" required></label><p class="err" id="phoneErr" role="alert">${AW.phones.get(ref) ? esc(msg || '') : ''}</p><button class="btn">Continue</button></form></section>` };
  }
  const isPrompt = b => b && b.html;

  const STATUS_TEXT = { CONFIRMED: 'Confirmed', PENDING: 'Awaiting confirmation', CANCEL_REQUESTED: 'Cancellation requested', CANCELLED: 'Cancelled', CHECKED_IN: 'Visited' };
  const statusPill = b => `<span class="pill ${esc(b.status)}">${esc(b.status_label || STATUS_TEXT[b.status] || b.status)}</span>`;
  const bookingSummary = b => `<div class="card"><h3>Booking ${esc(b.ref)} ${statusPill(b)}</h3>
    <dl class="kv"><dt>Name</dt><dd><b>${esc(b.contact.name)}</b></dd><dt>Email</dt><dd>${esc(b.contact.email)}</dd><dt>Mobile</dt><dd>${esc(b.contact.phone)}</dd><dt>Visit date</dt><dd><b>${niceDate(b.visit_date)}</b></dd><dt>Ticket</dt><dd>${esc(b.product_name)}</dd><dt>Visitors</dt><dd>${b.guests}</dd><dt>Booked on</dt><dd>${niceTime(b.created_at)}</dd></dl>
    ${b.items.map(l => line(`${esc(l.name)} × ${l.qty}`, money(l.amount))).join('')}<hr class="dash">${line('Subtotal', money(b.gross))}${b.discount ? line('Discounts' + (b.coupon_code ? ' (' + esc(b.coupon_code) + ')' : ''), money(-b.discount)) : ''}${line('GST', money(b.tax))}<div class="row total"><span>Total due at park</span><span>${money(b.total)}</span></div>
    <p class="small muted" style="margin-top:10px">${esc(b.payment_note)}</p></div>`;
  const cancelNote = b => b.cancellation ? `<p class="note">${b.cancellation.status === 'PENDING' ? `<b>Cancellation requested.</b> The park team will review it.` : b.cancellation.status === 'REJECTED' ? `<b>Cancellation request declined.</b> ${esc(b.cancellation.note || '')}` : `<b>Cancellation approved.</b> ${esc(b.cancellation.note || '')}`}${b.cancellation.reason ? `<br><span class="small">Reason given: ${esc(b.cancellation.reason)}</span>` : ''}</p>` : '';

  /* old links from the previous version still work */
  ['checkout', 'payment', 'result'].forEach(r => AW.route(r, ref => { AW.go('/confirmation/' + ref); return ''; }));

  AW.acts.cancelBooking = ref => AW.sheet({
    title: 'Request cancellation', text: 'The park team reviews every cancellation request. Your booking stays valid until it is approved.',
    field: { label: 'Reason (optional)', max: 200 }, confirm: 'Send request', cancel: 'Keep booking',
    onConfirm: async reason => { const b = await AW.api(`/bookings/${ref}/cancel`, { method: 'POST', body: { phone: AW.phones.get(ref) || null, reason } }); AW.toast(b.status === 'CANCELLED' ? 'Booking cancelled.' : 'Cancellation request sent.'); AW.render(); }
  });

  /* ---------- confirmation / ticket ---------- */
  AW.route('confirmation', async ref => {
    const b = await loadBooking(ref, 'confirmation'); if (isPrompt(b)) return b.html;
    const t = b.ticket, valid = t && t.status === 'VALID' && (b.status === 'CONFIRMED' || b.status === 'CANCEL_REQUESTED');
    AW.after = () => {
      AW.cur = b;
      if (!t || !$('#qr')) return;
      try { if (!window.QRCode) throw 0; new QRCode($('#qr'), { text: t.code, width: 360, height: 360, correctLevel: QRCode.CorrectLevel.M }); $$('#qr img').forEach(i => i.alt = ''); $('#qr').setAttribute('role', 'img'); $('#qr').setAttribute('aria-label', 'QR code for ticket ' + t.code); }
      catch (e) { $('#qr').textContent = `QR unavailable. Show ticket code ${t.code} at the gate.`; }
    };
    const title = { CONFIRMED: 'Booking confirmed', PENDING: 'Booking received', CANCEL_REQUESTED: 'Cancellation requested', CANCELLED: 'Booking cancelled', CHECKED_IN: 'Visit recorded' }[b.status] || 'Your booking';
    const rows = [['Booking ID', b.ref], ['Ticket ID', t ? t.code : 'Issued once confirmed'], ['Name', b.contact.name], ['Visit date', niceDate(b.visit_date)], ['Ticket', b.product_name], ['Visitors', `${b.guests}${b.adults || b.children ? ` (${b.adults} adult, ${b.children} child)` : ''}`], ['Status', b.status_label], ['Amount due at park', money(b.total)]];
    return `<section class="pagehead slim"><div class="wrap"><p class="eyebrow">Your booking</p><h1>${title}</h1></div></section><section class="wrap pgsec" style="padding-top:20px">
      <p class="noprint muted" style="text-align:center;margin-bottom:18px;max-width:60ch;margin-inline:auto">${esc(b.payment_note)} Show the QR code at the gate.</p>${cancelNote(b) ? `<div style="max-width:720px;margin:0 auto 16px">${cancelNote(b)}</div>` : ''}
      <div class="card ticket"><div class="band"><h3>ADVENTURE WORLD</h3><span>${valid ? 'ADMIT ' + b.guests + (b.guests > 1 ? ' VISITORS' : ' VISITOR') : t ? 'NOT VALID FOR ENTRY' : 'TICKET ISSUED ONCE CONFIRMED'}</span></div>
      <div class="inner"><dl>${rows.map(([k, v]) => `<dt>${k}</dt><dd>${esc(v)}</dd>`).join('')}</dl>${t ? '<div id="qr"></div>' : ''}</div>
      <div style="padding:0 26px 22px">${b.items.map(l => line(`${esc(l.name)} × ${l.qty}`, money(l.amount))).join('')}<hr class="dash">${line('Subtotal', money(b.gross))}${b.discount ? line('Discounts', money(-b.discount)) : ''}${line('GST', money(b.tax))}<div class="row total"><span>Total due at park</span><span>${money(b.total)}</span></div><p class="small muted" style="margin-top:8px">Payable at the park on the day of your visit. This ticket is not a receipt.</p></div></div>
      <div class="actions noprint" style="justify-content:center;margin-top:18px">${t ? `<button class="btn" data-act="print">${icon('fa-print')} Print ticket</button><button class="btn dark" data-act="pdf">${icon('fa-file-pdf')} Download PDF</button>` : ''}${b.can_cancel ? `<button class="btn ghost" data-act="cancelBooking" data-v="${esc(ref)}">Request cancellation</button>` : ''}<a class="btn ghost" href="#/history">My bookings</a></div></section>`;
  }, 'Booking confirmation');

  AW.acts.pdf = () => {
    const b = AW.cur; if (!b) return;
    const fallback = why => { AW.toast(`${why} Opening Print: choose "Save as PDF".`); setTimeout(() => window.print(), 700); };
    if (!(window.jspdf && window.jspdf.jsPDF)) return fallback('The PDF tool did not load.');
    try {
      const rows = [['Booking ID', b.ref], ['Ticket ID', b.ticket ? b.ticket.code : ''], ['Name', b.contact.name], ['Visit date', niceDate(b.visit_date)], ['Ticket', b.product_name], ['Visitors', String(b.guests)], ['Status', b.status_label], ['Payment', 'Pay at park']]
        .concat(b.items.map(l => [`${l.name} × ${l.qty}`, money(l.amount)]), [['Subtotal', money(b.gross)], ['Discounts', money(-b.discount)], ['GST', money(b.tax)], ['Total due at park', money(b.total)]]);
      const cv = document.createElement('canvas'); cv.width = 1240; cv.height = Math.max(1754, 820 + rows.length * 44); const x = cv.getContext('2d');
      x.fillStyle = '#fff'; x.fillRect(0, 0, 1240, cv.height); x.fillStyle = '#0a1019'; x.fillRect(0, 0, 1240, 190);
      x.fillStyle = '#fff'; x.font = '800 56px sans-serif'; x.fillText('ADVENTURE WORLD', 70, 95); x.font = '26px sans-serif'; x.fillText('ENTRY TICKET · PAYABLE AT THE PARK', 70, 150);
      x.fillStyle = '#0a1019'; let y = 260; rows.forEach(([k, v]) => { x.font = '26px sans-serif'; x.fillText(k, 70, y, 560); x.font = '700 26px sans-serif'; x.fillText(String(v), 650, y, 520); y += 44; });
      const qr = $('#qr canvas'); if (qr && qr.width) x.drawImage(qr, 440, y + 20, 360, 360); else { x.font = '700 28px sans-serif'; x.fillText('Ticket code: ' + (b.ticket ? b.ticket.code : b.ref), 70, y + 60); }
      x.font = '700 24px sans-serif'; x.fillStyle = '#7a560c'; x.fillText('No payment has been taken online. Pay at the park.', 70, y + 430);
      const { jsPDF } = window.jspdf, h = cv.height * 210 / 1240, pdf = new jsPDF({ unit: 'mm', format: [210, h] });
      pdf.addImage(cv.toDataURL('image/jpeg', .92), 'JPEG', 0, 0, 210, h); pdf.save(`AdventureWorld-${b.ref}.pdf`); AW.toast('PDF downloaded.');
    } catch (e) { console.error(e); fallback('The PDF could not be created.'); }
  };

  /* ---------- status check, history ---------- */
  AW.route('status', async ref => {
    if (!ref) {
      AW.after = () => $('#findForm').addEventListener('submit', async e => {
        e.preventDefault(); const f = e.target, ref = f.ref.value.trim().toUpperCase(), p = cleanPhone(f.phone.value), er = $('#findErr'); er.textContent = '';
        if (!ref) return er.textContent = 'Enter your booking ID.'; if (!PHONE_RE.test(p)) return er.textContent = 'Enter a valid 10-digit mobile number.';
        try { await AW.api(`/bookings/lookup?ref=${encodeURIComponent(ref)}&phone=${p}`); AW.phones.set(ref, p); AW.go('/status/' + ref); } catch (ex) { er.textContent = ex.message; }
      });
      return `${head('Booking', 'Check booking status', 'Enter your booking ID and mobile number.')}<section class="wrap pgsec"><form class="card grid" id="findForm" style="max-width:440px;margin:auto;gap:14px"><label class="field">Booking ID<input name="ref" required maxlength="20" placeholder="AW261217-XXXXX"></label><label class="field">Mobile number<input name="phone" inputmode="numeric" required maxlength="16" autocomplete="tel"></label><p class="err" id="findErr" role="alert"></p><button class="btn">Check status</button></form></section>`;
    }
    const b = await loadBooking(ref, 'status'); if (isPrompt(b)) return b.html;
    return `${head('Booking', 'Booking status', '')}<section class="wrap pgsec"><div class="grid g2" style="align-items:start">${bookingSummary(b)}<div class="card"><h3>Status</h3>${line('Booking', statusPill(b))}${line('Payment', '<b>Due at park</b>')}${b.ticket ? line('Ticket', AW.pill(b.ticket.status)) : ''}${cancelNote(b)}
      <div class="actions" style="margin-top:16px">${b.ticket ? `<a class="btn" href="#/confirmation/${esc(ref)}">View ticket</a>` : ''}${b.can_cancel ? `<button class="btn ghost" data-act="cancelBooking" data-v="${esc(ref)}">Request cancellation</button>` : ''}</div></div></div></section>`;
  }, 'Booking status');

  const bookingCard = b => `<a class="bcard" href="#/${b.ticket ? 'confirmation' : 'status'}/${esc(b.ref)}"><div><b>${esc(b.product_name)}</b><span class="small muted">${niceDate(b.visit_date)} · ${b.guests} visitor${b.guests > 1 ? 's' : ''}</span><span class="small muted">${esc(b.ref)}</span></div><div class="end">${statusPill(b)}<b>${money(b.total)}</b><span class="small muted">due at park</span></div></a>`;
  AW.bookingCard = bookingCard;
  AW.route('history', async () => {
    if (!AW.user) { AW.go('/account'); return ''; }
    const list = await AW.api('/me/bookings');
    return `${head('Account', 'My bookings', AW.user.name + ' · ' + AW.user.email)}<section class="wrap pgsec"><div class="actions" style="margin-bottom:18px"><a class="btn" href="#/book">New booking</a><a class="btn ghost" href="#/profile">Profile</a></div>
      ${list.length ? `<div class="blist">${list.map(bookingCard).join('')}</div>` : '<div class="card empty"><p>You have no bookings yet.</p><div class="actions"><a class="btn" href="#/book">Book tickets</a></div></div>'}</section>`;
  }, 'My bookings');
})();
