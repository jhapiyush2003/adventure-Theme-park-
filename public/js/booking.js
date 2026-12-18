/* Booking, checkout, simulated payment gateway, result, confirmation, history, status */
(function () {
  'use strict';
  const { $, $$, esc, money, niceDate, niceTime, icon, option, line, table, photo, head } = AW;
  const METHODS = [['UPI_DEMO', 'UPI Demo', 'fa-mobile-screen'], ['DEBIT_CARD_DEMO', 'Debit Card Demo', 'fa-credit-card'], ['CREDIT_CARD_DEMO', 'Credit Card Demo', 'fa-credit-card'], ['NET_BANKING_DEMO', 'Net Banking Demo', 'fa-building-columns'], ['WALLET_DEMO', 'Wallet Demo', 'fa-wallet']];
  const OUTCOMES = [['SUCCESS', 'DEMO SUCCESS', 'Payment succeeds'], ['FAILED', 'DEMO FAILED', 'Payment fails, booking stays unpaid'], ['CANCELLED', 'DEMO CANCELLED', 'You cancel at the gateway']];
  const DEMO_LINE = 'DEMO MODE — NO REAL MONEY WILL BE CHARGED.';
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
      <p class="note" style="margin-top:16px">${AW.user ? 'This booking will be saved to your account.' : 'Booking as a guest. Keep your booking ID and mobile number to find the booking later, or <a href="#/register" style="text-decoration:underline">create an account</a>.'} Payment happens in the next steps, using a simulated gateway.</p></fieldset></div>
      <aside class="card summary" id="summary" aria-live="polite"></aside></form><div class="mobilebar" id="mobileBar"><div><span class="small">Total (server calculated)</span><b id="barTotal">—</b></div><button type="button" class="btn" data-act="toSummary">Review</button></div>`;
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
      ${q ? q.lines.map(l => line(`${esc(l.name)} × ${l.qty}`, money(l.amount))).join('') : ''}${q ? `<hr style="border:0;border-top:1px dashed var(--line);margin:8px 0">${line('Original price', money(q.gross))}${q.discounts.map(x => line(esc(x.label), money(-x.amount))).join('')}${line(`GST (${AW.cat.settings.tax_rate}%)`, money(q.tax))}<div class="row total"><span>Final payable</span><span id="total">${money(q.total)}</span></div>` : ''}
      ${problem ? `<p class="${/^Choose a visit date/.test(problem) ? 'small muted' : 'err'}" role="alert" style="margin:8px 0">${esc(problem)}</p>` : ''}
      <div class="actions" style="flex-wrap:nowrap;align-items:end;margin:12px 0 6px"><label class="field" style="flex:1">Coupon code<input id="coupon" value="${esc(draft.coupon)}" maxlength="20" placeholder="WELCOME10"></label><button type="button" class="btn dark" data-act="applyCoupon">Apply</button></div>
      <p class="${q && q.coupon_error ? 'err' : 'small'}">${esc(draft.coupon ? (q ? q.coupon_error || 'Coupon applied.' : '') : '')}</p><p class="err" id="bookError" role="alert"></p>
      <button class="btn" style="width:100%" id="reserveBtn" ${submitting ? 'disabled' : ''}>Continue to checkout</button><p class="small muted" style="margin-top:10px">Prices are always recalculated by the server when you continue.</p></div>`;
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
    return `${head('Book', 'Book your day', 'Choose a date and tickets. Totals come from the server. Payment is simulated.')}<section class="wrap" style="padding-bottom:80px"><div class="demo-banner big" role="note">${DEMO_LINE}</div><div id="bookRoot"></div></section>`;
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
      submitting = false; AW.go('/checkout/' + r.booking.ref);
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

  const bookingSummary = b => `<div class="card"><h3>Booking ${esc(b.ref)} ${AW.pill(b.status)} <span class="pill demo">DEMO</span></h3>
    <dl style="display:grid;grid-template-columns:auto 1fr;gap:6px 18px;margin:14px 0;font-size:.9rem"><dt class="muted">Name</dt><dd><b>${esc(b.contact.name)}</b></dd><dt class="muted">Email</dt><dd>${esc(b.contact.email)}</dd><dt class="muted">Mobile</dt><dd>${esc(b.contact.phone)}</dd><dt class="muted">Visit date</dt><dd><b>${niceDate(b.visit_date)}</b></dd><dt class="muted">Ticket</dt><dd>${esc(b.product_name)}</dd><dt class="muted">Visitors</dt><dd>${b.guests}</dd></dl>
    ${b.items.map(l => line(`${esc(l.name)} × ${l.qty}`, money(l.amount))).join('')}<hr style="border:0;border-top:1px dashed var(--line);margin:8px 0">${line('Subtotal', money(b.gross))}${b.discount ? line('Discounts' + (b.coupon_code ? ' (' + esc(b.coupon_code) + ')' : ''), money(-b.discount)) : ''}${line('GST', money(b.tax))}<div class="row total"><span>Final amount</span><span>${money(b.total)}</span></div></div>`;
  const stateNote = b => b.status === 'CANCELLED' ? '<p class="note">This booking was cancelled.</p>' : b.status === 'EXPIRED' ? '<p class="note">This reservation expired. Please make a new booking.</p>' : '';

  /* ---------- checkout ---------- */
  AW.route('checkout', async ref => {
    const b = await loadBooking(ref, 'checkout'); if (isPrompt(b)) { return b.html; }
    if (b.payment_status === 'DEMO_PAID') { AW.go('/confirmation/' + ref); return ''; }
    const open = b.status === 'PENDING_PAYMENT', cur = AW.store.get('method:' + ref) || 'UPI_DEMO';
    AW.after = () => {
      $$('input[name=method]').forEach(i => i.addEventListener('change', () => AW.store.set('method:' + ref, i.value)));
    };
    return `${head('Checkout', 'Review and pay', 'Check your booking, choose a demo payment method, then continue to the demo gateway.')}<section class="wrap pgsec"><div class="demo-banner big" role="note">${DEMO_LINE}</div>
      <div class="bk"><div>${bookingSummary(b)}</div><div class="card summary"><div class="top"><h3>Payment method</h3><span class="small">Demo methods only</span></div><div class="inner">${stateNote(b)}
        ${open ? `<fieldset class="methods" style="margin-bottom:16px"><legend class="sr">Demo payment method</legend>${METHODS.map(m => `<label class="method"><input type="radio" name="method" value="${m[0]}" ${m[0] === cur ? 'checked' : ''}>${icon(m[2])} ${m[1]}</label>`).join('')}</fieldset>
        <div class="row total"><span>Final amount</span><span>${money(b.total)}</span></div><p class="small muted" style="margin:8px 0 14px">Places held until ${niceTime(b.hold_until)}.</p>
        <button class="btn" style="width:100%" data-act="toPay" data-v="${esc(ref)}">Continue to demo payment</button>
        ${b.can_cancel ? `<button class="btn ghost" style="width:100%;margin-top:10px" data-act="cancelBooking" data-v="${esc(ref)}">Cancel this booking</button>` : ''}` : `<a class="btn" href="#/status/${esc(ref)}">View booking</a>`}</div></div></div></section>`;
  }, 'Checkout');
  AW.acts.toPay = ref => AW.go('/payment/' + ref);
  AW.acts.cancelBooking = async ref => {
    if (!window.confirm('Cancel this booking? A demo-paid booking gets a demo refund record.')) return;
    try { await AW.api(`/bookings/${ref}/cancel`, { method: 'POST', body: { phone: AW.phones.get(ref) || null, reason: 'Cancelled by customer' } }); AW.toast('Booking cancelled.'); AW.render(); }
    catch (e) { AW.toast(e.message); }
  };

  /* ---------- the simulated payment gateway ---------- */
  AW.route('payment', async ref => {
    const b = await loadBooking(ref, 'payment'); if (isPrompt(b)) return b.html;
    if (b.payment_status === 'DEMO_PAID') { AW.go('/confirmation/' + ref); return ''; }
    if (b.status !== 'PENDING_PAYMENT') return `${head('Payment', 'Payment unavailable', '')}<section class="wrap pgsec"><div class="card empty">${stateNote(b) || '<p>This booking cannot be paid.</p>'}<div class="actions"><a class="btn" href="#/book">New booking</a></div></div></section>`;
    let method = AW.store.get('method:' + ref) || 'UPI_DEMO', scenario = 'SUCCESS';
    const panel = () => ({
      UPI_DEMO: `<label class="field">Demo UPI ID (fictional)<input id="upiId" value="demo.user@awdemo" maxlength="40" autocomplete="off" spellcheck="false"></label><p class="small muted">Only the fictional ID ending @awdemo is accepted. Never enter a real UPI ID.</p>`,
      DEBIT_CARD_DEMO: cardPanel(), CREDIT_CARD_DEMO: cardPanel(),
      NET_BANKING_DEMO: `<label class="field">Demo bank<select disabled><option>Adventure Demo Bank (fictional)</option></select></label><p class="small muted">No bank login is requested or exists.</p>`,
      WALLET_DEMO: `<label class="field">Demo wallet<select disabled><option>AW Demo Wallet (fictional)</option></select></label><p class="small muted">No wallet account is connected.</p>`
    })[method];
    const cardPanel = () => `<div class="demofields"><label class="field">Demo card number<input disabled value="4242 4242 4242 4242" aria-describedby="cardnote"></label><label class="field">Expiry<input disabled value="12/30"></label><label class="field">CVV<input disabled value="•••"></label></div><p class="small muted" id="cardnote">Sample values for display only. This page has no real card fields and sends no card data anywhere.</p>`;
    AW.after = () => {
      const draw = () => { $('#methodPanel').innerHTML = panel(); };
      $$('input[name=method]').forEach(i => i.addEventListener('change', () => { method = i.value; AW.store.set('method:' + ref, method); draw(); }));
      $$('input[name=scenario]').forEach(i => i.addEventListener('change', () => { scenario = i.value; }));
      draw();
      $('#payNow').addEventListener('click', () => pay(ref, () => method, () => scenario, b));
    };
    return `${head('Demo gateway', 'Demo payment', '')}<section class="wrap pgsec"><div class="gateway"><div class="demo-banner big" role="note"><i class="fa-solid fa-triangle-exclamation" aria-hidden="true"></i> ${DEMO_LINE}</div>
      <div class="card"><div class="hbk"><div><p class="eyebrow">Adventure World Demo Pay</p><h2 style="font-size:2.2rem">${money(b.total)}</h2><p class="small muted">Booking ${esc(b.ref)} · ${esc(b.contact.name)} · visit ${niceDate(b.visit_date)}</p></div><span class="pill demo">DEMO</span></div>
      <h3 class="gap" style="font-size:1.3rem">1. Demo payment method</h3><fieldset class="methods"><legend class="sr">Demo payment method</legend>${METHODS.map(m => `<label class="method"><input type="radio" name="method" value="${m[0]}" ${m[0] === method ? 'checked' : ''}>${icon(m[2])} ${m[1]}</label>`).join('')}</fieldset><div id="methodPanel" style="margin-top:14px"></div>
      <h3 class="gap" style="font-size:1.3rem">2. Choose the demo outcome to simulate</h3><fieldset class="methods"><legend class="sr">Demo outcome</legend>${OUTCOMES.map(o => `<label class="method"><input type="radio" name="scenario" value="${o[0]}" ${o[0] === 'SUCCESS' ? 'checked' : ''}><span>${o[1]}<br><span class="small muted" style="font-weight:500">${o[2]}</span></span></label>`).join('')}</fieldset>
      <p class="err" id="payErr" role="alert" style="margin-top:12px"></p>
      <button class="btn" id="payNow" style="width:100%;margin-top:18px;min-height:56px;font-size:.9rem">PAY NOW — DEMO PAYMENT</button>
      <p class="small muted" style="margin-top:12px;text-align:center">The result is decided and recorded by the server. This page cannot change a booking's payment status.</p></div>
      <p style="text-align:center;margin-top:14px"><a class="link" href="#/checkout/${esc(ref)}">← Back to checkout</a></p></div></section>`;
  }, 'Demo payment');

  let paying = false;
  async function pay(ref, getMethod, getScenario, b) {
    if (paying) return; paying = true; $('#payNow').disabled = true; $('#payErr').textContent = '';
    const ov = document.createElement('div'); ov.className = 'processing'; ov.setAttribute('role', 'alert');
    ov.innerHTML = `<div><div class="spinner"></div><h2 style="font-size:2rem">Processing demo payment…</h2><p id="procStep">Contacting the demo gateway</p><p class="small" style="margin-top:12px;color:var(--gold)">${DEMO_LINE}</p></div>`;
    document.body.appendChild(ov);
    const steps = ['Contacting the demo gateway', 'Verifying the demo method', 'Recording the demo result'];
    let i = 0; const t = setInterval(() => { i = Math.min(i + 1, 2); const el = $('#procStep'); if (el) el.textContent = steps[i]; }, 800);
    const wait = new Promise(r => setTimeout(r, 2400));
    const m = getMethod(), body = { phone: AW.phones.get(ref) || null, method: m, scenario: getScenario() };
    if (m === 'UPI_DEMO') body.demo_upi_id = ($('#upiId') || {}).value || 'demo.user@awdemo';
    let res, error;
    try { [res] = await Promise.all([AW.api(`/bookings/${ref}/pay`, { method: 'POST', body }), wait]); } catch (e) { error = e; await wait; }
    clearInterval(t); ov.remove(); paying = false;
    if (error) {
      if (error.status === 409 || error.status === 410) { AW.toast(error.message); return AW.go('/status/' + ref); }
      const b2 = $('#payNow'); if (b2) b2.disabled = false; const pe = $('#payErr'); if (pe) pe.textContent = error.message; return;
    }
    AW.go('/result/' + ref);
  }

  /* ---------- payment result ---------- */
  AW.route('result', async ref => {
    const b = await loadBooking(ref, 'result'); if (isPrompt(b)) return b.html;
    const t = (b.transactions || [])[0]; if (!t) { AW.go('/checkout/' + ref); return ''; }
    const ok = t.status === 'DEMO_SUCCESS', cancelled = t.status === 'DEMO_CANCELLED', refund = t.status === 'DEMO_REFUNDED';
    const cls = ok ? 'ok' : cancelled ? 'warn' : 'bad', ic = ok ? 'fa-check' : cancelled ? 'fa-rotate-left' : 'fa-xmark';
    return `${head('Demo payment', 'Payment result', '')}<section class="wrap pgsec"><div class="result card"><div class="demo-banner big">${DEMO_LINE}</div><div class="icon ${cls}">${icon(ic)}</div><h2 style="font-size:2.4rem">${esc(t.label)}</h2>
      <p class="muted" style="margin:8px 0 18px">${ok ? 'Your demo booking is confirmed. No real money was charged.' : cancelled ? 'You cancelled at the demo gateway. Your booking is still unpaid.' : refund ? 'A demo refund was recorded.' : 'The demo payment failed. Your booking is still unpaid. You can retry.'}</p>
      <div class="card" style="text-align:left;margin-bottom:18px;box-shadow:none">${line('Transaction ID', `<span class="txn">${esc(t.txn_id)}</span>`)}${line('Status', AW.pill(t.status))}${line('Method', esc(t.method))}${line('Amount', money(t.amount))}${line('Booking', esc(b.ref))}${line('Mode', '<b>DEMO</b>')}${line('Time', niceTime(t.created_at))}</div>
      <div class="actions" style="justify-content:center">${ok ? `<a class="btn" href="#/confirmation/${esc(ref)}">View ticket</a>` : cancelled ? `<a class="btn" href="#/checkout/${esc(ref)}">Back to checkout</a><a class="btn ghost" style="color:var(--ink)" href="#/payment/${esc(ref)}">Try again</a>` : `<a class="btn" href="#/payment/${esc(ref)}">Retry payment</a><a class="btn ghost" style="color:var(--ink)" href="#/checkout/${esc(ref)}">Back to checkout</a>`}</div></div></section>`;
  }, 'Payment result');

  /* ---------- confirmation / ticket ---------- */
  AW.route('confirmation', async ref => {
    const b = await loadBooking(ref, 'confirmation'); if (isPrompt(b)) return b.html;
    if (b.payment_status === 'UNPAID') { AW.go('/checkout/' + ref); return ''; }
    const t = b.ticket, valid = t && t.status === 'VALID' && b.status === 'CONFIRMED';
    AW.after = () => {
      AW.cur = b;
      try { if (!window.QRCode) throw 0; new QRCode($('#qr'), { text: t.code, width: 360, height: 360, correctLevel: QRCode.CorrectLevel.M }); $$('#qr img').forEach(i => i.alt = ''); $('#qr').setAttribute('role', 'img'); $('#qr').setAttribute('aria-label', 'QR code for ticket ' + t.code); }
      catch (e) { $('#qr').textContent = `QR unavailable. Show ticket code ${t.code} at the gate.`; }
    };
    const rows = [['Booking ID', b.ref], ['Ticket ID', t ? t.code : '—'], ['Name', b.contact.name], ['Visit date', niceDate(b.visit_date)], ['Ticket', b.product_name], ['Visitors', `${b.guests}${b.adults || b.children ? ` (${b.adults} adult, ${b.children} child)` : ''}`], ['Booking status', b.status.replace(/_/g, ' ')], ['Payment', `${b.payment_status.replace(/_/g, ' ')} · ${b.payment_method}`]];
    const txn = (b.transactions || []).find(x => x.status === 'DEMO_SUCCESS');
    return `<section class="pagehead" style="padding:130px 0 10px;margin:0"><div class="wrap"></div></section><section class="wrap pgsec" style="padding-top:20px"><h2 class="noprint" style="text-align:center;margin-bottom:6px">${b.status === 'CANCELLED' ? 'Booking cancelled' : b.status === 'CHECKED_IN' ? 'Checked in' : 'Booking confirmed!'}</h2><p class="noprint muted" style="text-align:center;margin-bottom:18px">${DEMO_LINE} This is a demo ticket.</p>
      <div class="card ticket"><span class="demo-tag">DEMO BOOKING — NOT A REAL TICKET · SIMULATED PAYMENT</span><div class="band"><h3>ADVENTURE WORLD <span class="pill demo">DEMO</span></h3><span>${valid ? 'One Destination. Endless Adventures.' : 'NOT VALID FOR ENTRY'}</span></div>
      <div class="inner"><dl>${rows.map(([k, v]) => `<dt>${k}</dt><dd>${esc(v)}</dd>`).join('')}</dl><div id="qr"></div></div>
      <div style="padding:0 26px 22px">${b.items.map(l => line(`${esc(l.name)} × ${l.qty}`, money(l.amount))).join('')}<hr style="margin:8px 0;border:0;border-top:1px dashed var(--line)">${line('Subtotal', money(b.gross))}${b.discount ? line('Discounts', money(-b.discount)) : ''}${line('GST', money(b.tax))}<div class="row total"><span>Total (demo)</span><span>${money(b.total)}</span></div>${txn ? `<p class="small muted" style="margin-top:8px">Receipt · ${esc(txn.txn_id)} · ${esc(txn.method)} · ${niceTime(txn.created_at)} · DEMO_SUCCESS</p>` : ''}</div></div>
      <div class="actions noprint" style="justify-content:center;margin-top:18px"><button class="btn" data-act="print">${icon('fa-print')} Print ticket</button><button class="btn dark" data-act="pdf">${icon('fa-file-pdf')} Download PDF</button>${b.can_cancel ? `<button class="btn ghost" style="color:var(--ink)" data-act="cancelBooking" data-v="${esc(ref)}">Cancel booking</button>` : ''}<a class="btn ghost" style="color:var(--ink)" href="#/">Home</a></div></section>`;
  }, 'Booking confirmation');

  AW.acts.pdf = () => {
    const b = AW.cur; if (!b) return;
    const fallback = why => { AW.toast(`${why} Opening Print: choose "Save as PDF".`); setTimeout(() => window.print(), 700); };
    if (!(window.jspdf && window.jspdf.jsPDF)) return fallback('The PDF tool did not load.');
    try {
      const rows = [['Booking ID', b.ref], ['Ticket ID', b.ticket ? b.ticket.code : ''], ['Name', b.contact.name], ['Visit date', niceDate(b.visit_date)], ['Ticket', b.product_name], ['Visitors', String(b.guests)], ['Status', b.status], ['Payment', b.payment_status + ' (' + b.payment_method + ')']]
        .concat(b.items.map(l => [`${l.name} × ${l.qty}`, money(l.amount)]), [['Subtotal', money(b.gross)], ['Discounts', money(-b.discount)], ['GST', money(b.tax)], ['Total (demo)', money(b.total)]]);
      const cv = document.createElement('canvas'); cv.width = 1240; cv.height = Math.max(1754, 820 + rows.length * 44); const x = cv.getContext('2d');
      x.fillStyle = '#fff'; x.fillRect(0, 0, 1240, cv.height); x.fillStyle = '#0a1019'; x.fillRect(0, 0, 1240, 190);
      x.fillStyle = '#fff'; x.font = '800 56px sans-serif'; x.fillText('ADVENTURE WORLD', 70, 95); x.font = '26px sans-serif'; x.fillText('DEMO TICKET AND RECEIPT — NOT A REAL TRANSACTION', 70, 150);
      x.fillStyle = '#0a1019'; let y = 260; rows.forEach(([k, v]) => { x.font = '26px sans-serif'; x.fillText(k, 70, y, 560); x.font = '700 26px sans-serif'; x.fillText(String(v), 650, y, 520); y += 44; });
      const qr = $('#qr canvas'); if (qr && qr.width) x.drawImage(qr, 440, y + 20, 360, 360); else { x.font = '700 28px sans-serif'; x.fillText('Ticket code: ' + (b.ticket ? b.ticket.code : b.ref), 70, y + 60); }
      x.font = '700 24px sans-serif'; x.fillStyle = '#7a560c'; x.fillText('DEMO MODE — NO REAL MONEY WAS CHARGED.', 70, y + 430);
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
    return `${head('Booking', 'Booking status', '')}<section class="wrap pgsec"><div class="grid g2" style="align-items:start">${bookingSummary(b)}<div class="card"><h3>Status</h3>${line('Booking', AW.pill(b.status))}${line('Payment', AW.pill(b.payment_status))}${b.ticket ? line('Ticket', AW.pill(b.ticket.status)) : ''}
      <h3 class="gap" style="font-size:1.2rem">Demo transactions</h3>${table(['ID', 'Status', 'Amount'], (b.transactions || []).map(t => [esc(t.txn_id), AW.pill(t.status), money(t.amount)]))}
      <div class="actions" style="margin-top:16px">${b.payment_status === 'DEMO_PAID' ? `<a class="btn" href="#/confirmation/${esc(ref)}">View ticket</a>` : b.status === 'PENDING_PAYMENT' ? `<a class="btn" href="#/checkout/${esc(ref)}">Complete payment</a>` : ''}${b.can_cancel ? `<button class="btn ghost" style="color:var(--ink)" data-act="cancelBooking" data-v="${esc(ref)}">Cancel booking</button>` : ''}</div></div></div></section>`;
  }, 'Booking status');

  AW.route('history', async () => {
    if (!AW.user) { AW.go('/account'); return ''; }
    const list = await AW.api('/me/bookings');
    return `${head('Account', 'My bookings', AW.user.name + ' · ' + AW.user.email)}<section class="wrap pgsec"><div class="actions" style="margin-bottom:18px"><a class="btn" href="#/book">New booking</a><button class="btn ghost" style="color:var(--ink)" data-act="logout">Log out</button></div>
      ${list.length ? table(['Booking', 'Visit', 'Ticket', 'Total (demo)', 'Booking', 'Payment', ''], list.map(b => [esc(b.ref), niceDate(b.visit_date), esc(b.product_name), money(b.total), AW.pill(b.status), AW.pill(b.payment_status), `<a class="btn sm" href="#/${b.payment_status === 'DEMO_PAID' ? 'confirmation' : b.status === 'PENDING_PAYMENT' ? 'checkout' : 'status'}/${esc(b.ref)}">${b.payment_status === 'DEMO_PAID' ? 'Ticket' : b.status === 'PENDING_PAYMENT' ? 'Pay' : 'View'}</a>`])) : '<div class="card empty"><p>You have no bookings yet.</p><div class="actions"><a class="btn" href="#/book">Book tickets</a></div></div>'}</section>`;
  }, 'My bookings');
})();
