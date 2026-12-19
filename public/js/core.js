/* Adventure World front end: shared helpers, API client, router. No framework, no build step. */
(function () {
  'use strict';
  const AW = window.AW = { cat: null, user: null, routes: {}, mem: {} };
  const $ = (s, r = document) => r.querySelector(s), $$ = (s, r = document) => [...r.querySelectorAll(s)];
  const esc = v => String(v ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const money = n => (n < 0 ? '−₹' : '₹') + Math.abs(Math.round(n)).toLocaleString('en-IN');
  const niceDate = s => s ? new Date(s + 'T12:00').toLocaleDateString('en-IN', { weekday: 'short', day: 'numeric', month: 'short', year: 'numeric' }) : '—';
  const niceTime = s => s ? new Date(s).toLocaleString('en-IN', { dateStyle: 'medium', timeStyle: 'short' }) : '—';
  const icon = n => `<i class="fa-solid ${n}" aria-hidden="true"></i>`;
  const option = (v, l, sel) => `<option value="${esc(v)}" ${String(v) === String(sel) ? 'selected' : ''}>${esc(l)}</option>`;
  const line = (l, v) => `<div class="row"><span>${l}</span><b>${v}</b></div>`;
  const table = (heads, rows) => `<div class="tw"><table><thead><tr>${heads.map(h => `<th scope="col">${h}</th>`).join('')}</tr></thead><tbody>${rows.length ? rows.map(r => `<tr>${r.map(c => `<td>${c}</td>`).join('')}</tr>`).join('') : `<tr><td colspan="${heads.length}">No records found.</td></tr>`}</tbody></table></div>`;
  const pad = n => String(n).padStart(2, '0');
  const iso = d => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
  const uid = () => (crypto.getRandomValues ? [...crypto.getRandomValues(new Uint8Array(12))].map(b => b.toString(16).padStart(2, '0')).join('') : Math.random().toString(36).slice(2) + Date.now());
  Object.assign(AW, { $, $$, esc, money, niceDate, niceTime, icon, option, line, table, iso, uid, pad });

  /* storage that never throws */
  AW.store = {
    get(k) { try { const v = sessionStorage.getItem('aw.' + k); return v === null ? AW.mem[k] ?? null : JSON.parse(v); } catch (e) { return AW.mem[k] ?? null; } },
    set(k, v) { AW.mem[k] = v; try { sessionStorage.setItem('aw.' + k, JSON.stringify(v)); } catch (e) { /* in memory only */ } }
  };
  AW.phones = { get: ref => (AW.store.get('phones') || {})[ref] || '', set(ref, p) { const m = AW.store.get('phones') || {}; m[ref] = p; AW.store.set('phones', m); } };

  /* API client: the server is the only source of prices and payment results */
  AW.api = async function (path, opts = {}) {
    const init = { method: opts.method || 'GET', credentials: 'same-origin', headers: {} };
    if (opts.body !== undefined) { init.body = JSON.stringify(opts.body); init.headers['Content-Type'] = 'application/json'; }
    let res;
    try { res = await fetch('/api' + path, init); }
    catch (e) { const err = new Error('Cannot reach the server. Check your connection and try again.'); err.network = true; throw err; }
    let data = null;
    try { data = await res.json(); } catch (e) { /* not JSON */ }
    if (!res.ok) {
      const d = data && data.detail;
      const err = new Error(typeof d === 'string' ? d : d && d.message ? d.message : res.status === 429 ? 'Too many attempts. Please wait and try again.' : 'Something went wrong (' + res.status + ').');
      err.status = res.status; err.detail = d; throw err;
    }
    return data;
  };

  let toastTimer;
  AW.toast = msg => { const t = $('#toast'); t.textContent = msg; t.classList.remove('hidden'); clearTimeout(toastTimer); toastTimer = setTimeout(() => t.classList.add('hidden'), 4500); };

  /* photos: own file first (public/assets/photos/<slug>.jpg), then a licensed Unsplash photo, then line art on the zone colour */
  const unsplash = (id, w = 900) => `https://images.unsplash.com/photo-${id}?auto=format&fit=crop&q=75&w=${w}`;
  AW.unsplash = unsplash;
  /* responsive candidates for Unsplash URLs; auto=format makes their CDN send WebP/AVIF where the browser supports it */
  const srcset = u => /images\.unsplash\.com/.test(u) ? [480, 800, 1200, 1600].map(w => `${u.replace(/([?&])w=\d+/, '$1w=' + w)} ${w}w`).join(', ') : '';
  AW.photo = function (sources, alt = '', extra = '', inner = '', sizes = '(max-width:820px) 100vw, 50vw', eager = false) {
    const list = sources.filter(Boolean), none = !list.length, ss = none ? '' : srcset(list[0]);
    return `<div class="shot${none ? ' noart' : ''}" ${none && alt ? `role="img" aria-label="${esc(alt)}"` : ''} ${extra}>${none ? '' : `<img ${eager ? 'fetchpriority="high"' : 'loading="lazy"'} decoding="async" src="${esc(list[0])}" ${ss ? `srcset="${esc(ss)}" sizes="${esc(sizes)}"` : ''} data-next="${esc(list.slice(1).join(' '))}" alt="${esc(alt)}" onerror="AW.nextPhoto(this)">`}${inner}</div>`;
  };
  AW.nextPhoto = img => {
    const rest = (img.dataset.next || '').split(' ').filter(Boolean);
    img.removeAttribute('srcset');
    if (rest.length) { img.dataset.next = rest.slice(1).join(' '); img.src = rest[0]; return; }
    const box = img.parentNode; if (!box) return;
    box.classList.add('noart'); if (img.alt) { box.setAttribute('role', 'img'); box.setAttribute('aria-label', img.alt); } img.remove();
  };
  AW.attrPhoto = (a, w = 900) => [a.image, `assets/photos/${a.slug}.jpg`, a.photo_id ? unsplash(a.photo_id, w) : ''];
  AW.ZONE_LOOK = {
    amusement: { photo: '1627035983655-0ceec61bb733', line: 'Big rides. Bright nights.' },
    water: { photo: '1504512692576-b902854572c8', line: 'Cool off in full colour.' },
    adventure: { photo: '1637511077877-3c6a00eb32ba', line: 'Go higher. Go further.' },
    horror: { photo: '1637150784649-23b893a31dd7', line: 'Some doors should stay shut.' }
  };
  AW.zonePhoto = (z, w = 1200) => [`assets/photos/zone-${z}.jpg`, unsplash(AW.ZONE_LOOK[z].photo, w)];
  AW.HERO = ['1502137914655-3ab2fb4dc4cc', '1504512692576-b902854572c8', '1648853070657-6d58398bee93', '1769766407914-88f1cae8fea1'];
  AW.FOOD_PHOTOS = { 'Fast Food': '1565299624946-b28f40a0ae38', 'Snacks': '1761934051063-1b3ea9516ed7', 'Indian Meals': '1742281257687-092746ad6021', 'Drinks & Desserts': '1565958011703-44f9829ba187' };
  AW.OFFER_PHOTOS = ['1544441452-326ff5a947fd', '1790699593079-91eebca4299c', '1721598322171-5fa4982fadd6', '1763683944575-0cf4358bbb50'];

  AW.zoneName = k => (AW.cat.zones.find(z => z.key === k) || {}).name || k;
  AW.product = k => AW.cat.products.find(p => p.key === k);
  AW.rate = (price, type) => Math.round(price * (1 + (type === 'holiday' ? AW.cat.settings.holiday_pct : type === 'weekend' ? AW.cat.settings.weekend_pct : 0) / 100));
  AW.pill = s => `<span class="pill ${esc(s)}">${esc(String(s).replace(/_/g, ' ').toLowerCase().replace(/^./, c => c.toUpperCase()))}</span>`;
  AW.err = (el, e) => { if (el) el.textContent = e.message || String(e); };

  /* ---------- router ---------- */
  AW.route = (name, fn, title) => { AW.routes[name] = { fn, title }; };
  AW.go = hash => { if (location.hash === '#' + hash) AW.render(); else location.hash = hash; };
  AW.render = async function () {
    const parts = (location.hash.replace(/^#\/?/, '').split('?')[0] || '').split('/').map(decodeURIComponent);
    const name = parts[0] || 'home', r = AW.routes[name] || AW.routes.notfound, main = $('#main');
    main.innerHTML = '<div class="wrap" style="padding:160px 0 80px" role="status">Loading…</div>';
    try {
      if (!AW.cat) await AW.loadCatalog();
      const html = await r.fn(...parts.slice(1));
      if (typeof html === 'string') main.innerHTML = html;
      document.title = (r.title ? r.title + ' — ' : '') + 'Adventure World';
      if (AW.after) { const f = AW.after; AW.after = null; f(); }
    } catch (e) {
      console.error(e);
      main.innerHTML = `<section class="wrap pgsec" style="padding-top:150px"><div class="card empty" role="alert"><h2>We couldn't load this page</h2><p class="muted">${esc(e.message)}</p><div class="actions"><button class="btn" data-act="reload">Try again</button><a class="btn ghost" href="#/">Home</a></div></div></section>`;
    }
    if (AW.onRoute) AW.onRoute(name, r);
    window.scrollTo(0, 0);
    if (!AW.keepFocus) main.focus({ preventScroll: true });
    AW.keepFocus = false;
    $('header').classList.toggle('solid', name !== 'home' || scrollY > 40);
    $('#menu').classList.remove('open'); $('#burger').setAttribute('aria-expanded', 'false');
    $$('.drop').forEach(d => d.classList.remove('open'));
  };
  AW.loadCatalog = async () => { AW.cat = await AW.api('/catalog'); };
  AW.refreshUser = async () => {
    try { AW.user = (await AW.api('/auth/me')).user; } catch (e) { AW.user = null; }
    const a = $('#accountLink'); a.textContent = AW.user ? 'My bookings' : 'Log in'; a.href = AW.user ? '#/history' : '#/account'; if (AW.onUser) AW.onUser();
  };

  /* clicks: data-act delegation */
  AW.acts = {
    reload: () => { AW.cat = null; AW.render(); },
    go: v => AW.go(v),
    print: () => window.print(),
    logout: async () => { await AW.api('/auth/logout', { method: 'POST' }); AW.user = null; await AW.refreshUser(); AW.toast('You are logged out.'); AW.go('/'); }
  };
  document.addEventListener('click', e => {
    const el = e.target.closest('[data-act]'); if (!el) return;
    const f = AW.acts[el.dataset.act]; if (f) { e.preventDefault(); f(el.dataset.v, el, e); }
  });
  window.addEventListener('hashchange', () => AW.render());
  window.addEventListener('scroll', () => { const h = location.hash.replace(/^#\/?/, ''); $('header').classList.toggle('solid', !!h && h !== '/' || scrollY > 40); }, { passive: true });

  AW.start = async function () {
    $('#burger').addEventListener('click', () => { const o = $('#menu').classList.toggle('open'); $('#burger').setAttribute('aria-expanded', o); });
    $('#visitBtn').addEventListener('click', e => { e.stopPropagation(); const d = $('#visitDrop'), o = d.classList.toggle('open'); $('#visitBtn').setAttribute('aria-expanded', o); });
    document.addEventListener('click', e => { if (!e.target.closest('#visitDrop')) { $('#visitDrop').classList.remove('open'); $('#visitBtn').setAttribute('aria-expanded', 'false'); } });
    document.addEventListener('keydown', e => { if (e.key === 'Escape') { $('#visitDrop').classList.remove('open'); $('#menu').classList.remove('open'); } });
    AW.refreshUser();
    AW.render();
  };
  AW.err2 = e => e && e.message || String(e);
})();
