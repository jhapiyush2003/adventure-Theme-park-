/* Public pages */
(function () {
  'use strict';
  const { $, $$, esc, money, niceDate, icon, option, line, table, photo } = AW;
  const DAYS = ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday'];
  const head = (eyebrow, title, lead, zone) => `<section class="pagehead" style="--c:${zone ? `var(--${zone})` : '#1d2c46'}">${photo(zone ? AW.zonePhoto(zone, 1600) : [`assets/photos/hero.jpg`, AW.unsplash(AW.HERO[0], 1600)], '')}<div class="wrap"><p class="eyebrow">${esc(eyebrow)}</p><h1 style="font-size:clamp(2.6rem,6vw,4.6rem);text-transform:uppercase">${esc(title)}</h1>${lead ? `<p style="max-width:56ch;margin-top:12px;color:#dfe2e7">${esc(lead)}</p>` : ''}</div></section>`;
  AW.head = head;
  const zoneProduct = z => AW.product(z);

  const thrill = a => `<span class="thrill" role="img" aria-label="Thrill level ${a.thrill} of 5">${[1, 2, 3, 4, 5].map(i => `<i class="${i <= a.thrill ? 'on' : ''}"></i>`).join('')}</span>`;
  const THRILL_NAME = ['', 'Gentle', 'Easy', 'Moderate', 'Intense', 'Extreme'];
  AW.thrill = thrill; AW.THRILL_NAME = THRILL_NAME;
  function actCard(a) {
    const open = a.status === 'Open';
    return `<article class="act" style="--c:var(--${a.zone})"><a class="media" href="#/attraction/${esc(a.slug)}" aria-label="${esc(a.name)}">${photo(AW.attrPhoto(a), a.name, '', `<span class="tag">${esc(a.category || AW.zoneName(a.zone))}</span>`)}</a><div class="body">
      <div class="hbk"><h3><a href="#/attraction/${esc(a.slug)}">${esc(a.name)}</a></h3>${open ? '' : AW.pill(a.status)}</div>
      <div class="meta">${thrill(a)}<span class="small">${THRILL_NAME[a.thrill]}</span><span class="small muted">· ${esc(a.duration)}</span></div><p class="small muted clamp">${esc(a.description)}</p>
      <div class="buy"><div><span class="price">${money(a.price)}</span> <span class="small muted">${a.group_size ? 'per person' : a.included ? 'free with zone ticket' : 'per person'}</span></div><a class="btn sm ghost" href="#/attraction/${esc(a.slug)}">Details</a></div></div></article>`;
  }
  AW.actCard = actCard;

  function priceCard(t) {
    const sep = t.people ? t.separate_adult * t.people + t.separate_child * t.kids : t.separate_adult;
    const off = sep > t.adult ? Math.round((1 - t.adult / sep) * 100) : 0, best = t.key === 'allzone', single = t.zones.length === 1 && !t.people;
    return `<div class="plan ${best ? 'best' : ''}" style="${single ? '--c:var(--' + t.zones[0] + ')' : ''}">${best ? '<span class="flag">Best value</span>' : ''}<h3>${esc(t.name)}</h3><p class="small muted">${esc(t.text)}</p>
      <div>${off ? `<span class="was">${money(sep)}</span> <span class="off">${off}% OFF</span><br>` : ''}<span class="price">${money(t.adult)}</span> <span class="small muted">${t.people ? 'per package' : 'per adult'}</span>${t.people ? '' : `<br><span class="small">Child ${money(t.child)}</span>`}</div>
      <a class="btn ${best ? '' : 'dark'}" href="#/book/${esc(t.key)}">Book now</a></div>`;
  }

  AW.priceCard = priceCard; AW.zoneProduct = zoneProduct;

  /* ---------- zone pages ---------- */
  ['amusement', 'water', 'adventure', 'horror'].forEach(z => AW.route(z, () => {
    const c = AW.cat, zone = c.zones.find(x => x.key === z), look = AW.ZONE_LOOK[z], t = zoneProduct(z);
    const list = c.attractions.filter(a => a.zone === z);
    const water = z === 'water' ? (() => { const p = n => { const s = c.extras.find(x => x.name.startsWith(n)); return s ? money(s.price) : 'at counter'; }; return `<p class="note" style="margin-bottom:22px"><b>Facilities:</b> costume rental ${p('Swimming')} · locker ${p('Locker')} · towel ${p('Towel')} · free changing rooms and showers · lifeguards on duty.</p>`; })() : '';
    return `${head('Zone', zone.name, look.line, z)}<section class="sec t-${z}" id="attractions" style="padding-top:20px"><div class="wrap">
      <div class="banner" style="--c:var(--${z})">${photo(AW.zonePhoto(z, 1600), zone.name)}<div><p class="eyebrow">${esc(zone.name)}</p><h3>${esc(look.line)}</h3><p>${esc(zone.description)}</p></div></div>${water}
      <div class="head"><div><h2 style="font-size:2.4rem">${list.length} attractions</h2><p class="lead">Zone ticket ${money(t.adult)} adult · ${money(t.child)} child (weekday).</p></div><a class="btn" href="#/book/${z}">Book ${esc(zone.name)}</a></div>
      <div class="grid g3">${list.map(actCard).join('')}</div></div></section>`;
  }, 'Zone'));

  /* ---------- pricing, packages, offers ---------- */
  AW.route('pricing', () => {
    const c = AW.cat, s = c.settings, per = c.products.filter(p => !p.people);
    return `${head('Tickets', 'Ticket pricing', 'Per-person tickets. Weekday base prices; weekends and holidays cost more.')}<section class="wrap pgsec"><h3 class="sub" style="margin-top:0">Single zones</h3><div class="plans">${per.filter(p => p.zones.length === 1).map(priceCard).join('')}</div>
      <h3 class="sub">Combos and passes</h3><div class="plans">${per.filter(p => p.zones.length > 1).map(priceCard).join('')}</div>
      <h3 class="sub">By day type</h3>${table(['Ticket (adult / child)', 'Weekday', `Weekend (+${s.weekend_pct}%)`, `Public holiday (+${s.holiday_pct}%)`], per.map(p => [esc(p.name), ...['weekday', 'weekend', 'holiday'].map(d => `${money(AW.rate(p.adult, d))} / ${money(AW.rate(p.child, d))}`)]))}
      <p class="note" style="margin-top:18px"><b>Discounts:</b> groups get ${s.group1_pct}% off for ${s.group1_size}+ visitors and ${s.group2_pct}% off for ${s.group2_size}+. Students get ${s.student_pct}% off with ID. Group and student discounts do not stack. Packages are fixed price. GST ${s.tax_rate}% is added at checkout. Holidays: ${s.holidays.map(niceDate).join(', ') || 'none listed'}.</p>
      <div class="actions" style="margin-top:22px"><a class="btn" href="#/book">Book tickets</a></div></section>`;
  }, 'Ticket pricing');

  AW.route('packages', () => {
    const c = AW.cat, pk = c.products.filter(p => p.people), combos = c.products.filter(p => !p.people && p.zones.length > 1);
    const cover = p => `${p.people} adult${p.people > 1 ? 's' : ''}${p.kids ? ` + ${p.kids} children` : ''}`;
    return `${head('Save more', 'Packages & combos', 'Fixed-price bundles and multi-zone passes.')}<section class="wrap pgsec"><h3 class="sub" style="margin-top:0">Fixed-price packages</h3>
      <div class="plans">${pk.map(p => priceCard(p).replace('<p class="small muted">', `<p class="small"><b>${cover(p)}</b></p><p class="small muted">`)).join('')}</div>
      <h3 class="sub">Multi-zone passes</h3><div class="plans">${combos.map(priceCard).join('')}</div>
      <h3 class="sub">Compare</h3>${table(['Compare', ...[...combos, ...pk].map(p => esc(p.name))], [...c.zones.map(z => [z.name, ...[...combos, ...pk].map(p => p.zones.includes(z.key) ? '<span class="yes">✓</span>' : '<span class="no">—</span>')]), ['Covers', ...[...combos, ...pk].map(p => p.people ? cover(p) : '1 visitor')], ['Weekday price', ...[...combos, ...pk].map(p => `<b>${money(p.adult)}</b>`)]])}</section>`;
  }, 'Packages & combos');

  AW.route('offers', () => {
    const c = AW.cat, today = new Date(c.today + 'T12:00');
    return `${head('Save', 'Offers', 'Enter a code on the booking page. One coupon per booking.')}<section class="wrap pgsec"><div class="grid g3">${c.offers.map((o, i) => {
      const days = Math.round((new Date(o.expiry + 'T12:00') - today) / 864e5);
      return `<article class="offer">${photo([AW.unsplash(AW.OFFER_PHOTOS[i % 4])])}<div><span class="save">${o.type === 'percent' ? o.value + '%' : money(o.value)} OFF</span><h3>${esc(o.title)}</h3><span class="small">Ends ${niceDate(o.expiry)} · ${days > 0 ? days + ' days left' : 'last day'}${o.min_amount ? ' · minimum ' + money(o.min_amount) : ''}</span><span class="code">${esc(o.code)}</span><a class="btn sm" href="#/book/_/${esc(o.code)}">Book with this offer</a></div></article>`;
    }).join('') || '<p class="muted">No offers are running right now.</p>'}</div></section>`;
  }, 'Offers');

  /* ---------- dining ---------- */
  AW.route('dining', () => {
    const food = AW.cat.extras.filter(e => e.kind === 'food'), cats = [...new Set(food.map(f => f.category))];
    AW.after = () => {
      const draw = cat => {
        $$('#foodTabs .tab').forEach(b => { b.classList.toggle('on', b.dataset.v === cat); b.setAttribute('aria-pressed', b.dataset.v === cat); });
        $('#foodPhoto').innerHTML = photo([AW.unsplash(AW.FOOD_PHOTOS[cat] || '1763683944575-0cf4358bbb50', 1000)], cat, 'style="position:absolute;inset:0"');
        $('#foodList').innerHTML = food.filter(f => f.category === cat).map(f => `<div class="pick"><span><i class="diet ${f.veg ? '' : 'nv'}" title="${f.veg ? 'Vegetarian' : 'Non-vegetarian'}"></i>${esc(f.name)}</span><b>${money(f.price)}</b></div>`).join('');
      };
      AW.acts.foodTab = v => draw(v); draw(cats[0]);
    };
    return `${head('Dining', 'Food court', 'Veg and non-veg counters. Pre-order food when you book.')}<section class="wrap pgsec"><div class="tabs" id="foodTabs" role="group" aria-label="Menu sections">${cats.map(c => `<button class="tab" data-act="foodTab" data-v="${esc(c)}">${esc(c)}</button>`).join('')}</div>
      <div class="dining"><div class="shot" id="foodPhoto" style="position:relative"></div><div><div id="foodList"></div><p class="small muted" style="margin-top:14px">Green mark = vegetarian, red = non-vegetarian.</p></div></div>
      <h3 class="sub">Parking, rentals and extras</h3><div class="grid g2" style="gap:0 28px">${AW.cat.extras.filter(e => e.kind !== 'food').map(x => `<div class="pick"><span>${esc(x.name)}<br><span class="small muted">${esc(x.note)}</span></span><b>${money(x.price)}</b></div>`).join('')}</div></section>`;
  }, 'Dining');

  /* ---------- timings, contact, faq, static ---------- */
  AW.route('timings', () => {
    const c = AW.cat;
    return `${head('Plan your visit', 'Park timings', 'Last entry is one hour before closing.')}<section class="wrap pgsec prose" style="max-width:700px">${table(['Day', 'Timings'], c.hours.map(h => [DAYS[h.weekday], h.closed ? '<b>Closed</b>' : `${h.open} – ${h.close}`]))}
      <p class="note" style="margin-top:16px">Public holidays: ${c.settings.holidays.map(niceDate).join(', ') || 'none listed'}. Timings can change for weather or private events.</p></section>`;
  }, 'Park timings');

  AW.route('contact', () => {
    AW.after = () => $('#contactForm').addEventListener('submit', async e => {
      e.preventDefault(); const f = e.target, out = $('#contactMsg'), btn = f.querySelector('button'); out.textContent = ''; btn.disabled = true;
      try { const r = await AW.api('/contact', { method: 'POST', body: { name: f.name.value, email: f.email.value, subject: f.subject.value, message: f.message.value } }); f.reset(); out.className = 'small'; out.textContent = r.message; }
      catch (er) { out.className = 'err'; out.textContent = er.message; } btn.disabled = false;
    });
    return `${head('Get in touch', 'Contact', 'Send a message to the park team.')}<section class="wrap pgsec"><div class="grid g2"><form class="card grid" id="contactForm" style="gap:14px"><label class="field">Name<input name="name" required minlength="2" maxlength="80" autocomplete="name"></label>
      <label class="field">Email<input name="email" type="email" required maxlength="120" autocomplete="email"></label><label class="field">Subject<input name="subject" maxlength="120"></label><label class="field">Message<textarea name="message" required minlength="5" maxlength="2000" rows="5"></textarea></label>
      <p id="contactMsg" role="status" class="small"></p><button class="btn">Send message</button></form>
      <div class="card"><h3>Reach us</h3><p class="muted" style="margin-top:10px">Send us a message with the form and we will read it. For booking questions, include your booking ID. For an emergency anywhere, call 112.</p></div></div></section>`;
  }, 'Contact');

  AW.route('faq', () => `${head('Help', 'Frequently asked questions', '')}<section class="wrap pgsec prose">${AW.CONTENT.faq.map(([q, a]) => `<details><summary>${esc(q)}</summary><p>${esc(a)}</p></details>`).join('')}</section>`, 'FAQ');

  ['about', 'facilities', 'guidelines', 'safety', 'location', 'privacy', 'terms', 'cancellation'].forEach(k => {
    const p = AW.CONTENT[k];
    AW.route(k, () => `${head(p.legal ? 'Legal' : 'Plan your visit', p.title, p.lead)}<section class="wrap pgsec prose ${p.legal ? 'legal' : ''}">${p.body.map(([h, t]) => `<h3>${esc(h)}</h3><p>${esc(t)}</p>`).join('')}${k === 'about' ? '<div class="actions" style="margin-top:24px"><a class="btn" href="#/attractions">Explore attractions</a><a class="btn ghost" style="color:var(--ink)" href="#/book">Book tickets</a></div>' : ''}</section>`, p.title);
  });

  function notFound() { return `${head('404', 'Page not found', '')}<section class="wrap pgsec"><div class="card empty"><p>That page does not exist.</p><div class="actions"><a class="btn" href="#/">Home</a></div></div></section>`; }
  AW.route('notfound', notFound, 'Not found');

  /* ---------- account ---------- */
  function authForm(mode) {
    const reg = mode === 'register';
    AW.after = () => $('#authForm').addEventListener('submit', async e => {
      e.preventDefault(); const f = e.target, out = $('#authErr'), btn = f.querySelector('button'); out.textContent = ''; btn.disabled = true;
      try {
        await AW.api(reg ? '/auth/register' : '/auth/login', { method: 'POST', body: reg ? { name: f.name.value, email: f.email.value, phone: f.phone.value, password: f.password.value } : { email: f.email.value, password: f.password.value } });
        await AW.refreshUser(); AW.toast(reg ? 'Account created.' : 'Welcome back.'); AW.go('/history');
      } catch (er) { out.textContent = er.message; btn.disabled = false; }
    });
    return `${head('Account', reg ? 'Create account' : 'Log in', 'An account keeps all your bookings in one place. You can also book as a guest.')}<section class="wrap pgsec"><form class="card grid" id="authForm" style="max-width:440px;margin:auto;gap:14px">
      ${reg ? '<label class="field">Full name<input name="name" required minlength="2" maxlength="60" autocomplete="name"></label>' : ''}<label class="field">Email<input name="email" type="email" required maxlength="120" autocomplete="email"></label>
      ${reg ? '<label class="field">Mobile number<input name="phone" inputmode="numeric" required maxlength="16" autocomplete="tel-national"></label>' : ''}
      <label class="field">Password<input name="password" type="password" required maxlength="100" autocomplete="${reg ? 'new-password' : 'current-password'}">${reg ? '<span class="small muted" style="text-transform:none;letter-spacing:0;font-weight:500">8+ characters with a letter and a number.</span>' : ''}</label>
      <p class="err" id="authErr" role="alert"></p><button class="btn">${reg ? 'Create account' : 'Log in'}</button><a class="small" href="#/${reg ? 'account' : 'register'}">${reg ? 'Already have an account? Log in' : 'New here? Create an account'}</a></form></section>`;
  }
  AW.route('account', () => AW.user ? (AW.go('/history'), '') : authForm('login'), 'Log in');
  AW.route('register', () => authForm('register'), 'Create account');
})();
