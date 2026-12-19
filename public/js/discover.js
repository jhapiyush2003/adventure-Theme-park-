/* Home, Explore, Attractions discovery and detail, Profile, Install, Photo credits */
(function () {
  'use strict';
  const { $, $$, esc, money, option, photo, head } = AW;
  const CATEGORIES = ['Roller Coasters', 'Water Rides', 'Family Rides', 'Extreme Adventure', 'Indoor Attractions', 'Horror Experiences', "Children's Attractions"];
  const CAT_ICON = { 'Roller Coasters': 'fa-bolt', 'Water Rides': 'fa-water', 'Family Rides': 'fa-people-group', 'Extreme Adventure': 'fa-person-falling', 'Indoor Attractions': 'fa-warehouse', 'Horror Experiences': 'fa-ghost', "Children's Attractions": 'fa-child-reaching' };
  const CAT_ZONE = { 'Roller Coasters': 'amusement', 'Water Rides': 'water', 'Family Rides': 'amusement', 'Extreme Adventure': 'adventure', 'Indoor Attractions': 'amusement', 'Horror Experiences': 'horror', "Children's Attractions": 'water' };
  AW.CATEGORIES = CATEGORIES;
  const catAttr = c => AW.cat.attractions.filter(a => a.category === c);
  const catPhoto = (c, w) => { const a = catAttr(c).find(x => x.photo_id) || {}; return a.slug ? AW.attrPhoto(a, w) : AW.zonePhoto(CAT_ZONE[c], w); };

  /* ---------- home ---------- */
  AW.route('home', () => {
    const c = AW.cat, from = Math.min(...c.products.filter(p => !p.people).map(p => p.adult));
    const featured = ['roller-coaster', 'wave-pool', 'zipline', 'haunted-house'].map(s => c.attractions.find(a => a.slug === s)).filter(Boolean);
    const zoneTiles = [
      ...c.zones.slice(0, 4).map(z => ({ href: '#/' + z.key, name: z.name, line: AW.ZONE_LOOK[z.key] ? AW.ZONE_LOOK[z.key].line : z.description, ph: AW.zonePhoto(z.key, 900), z: z.key })),
      { href: '#/attractions?cat=' + encodeURIComponent('Family Rides'), name: 'Family Entertainment', line: 'Rides and shows for every age.', ph: catPhoto('Family Rides', 900), z: 'amusement' },
      { href: '#/dining', name: 'Food & Dining', line: 'Veg and non-veg counters across the park.', ph: [AW.unsplash(AW.FOOD_PHOTOS['Indian Meals'], 900)], z: 'adventure' }];
    AW.after = () => {
      const slides = $('#slides'); if (!slides) return;
      slides.innerHTML = AW.HERO.map((id, i) => `<div class="slide"><img ${i ? 'loading="lazy"' : 'fetchpriority="high"'} src="${AW.unsplash(id, 1800)}" srcset="${[800, 1200, 1800, 2400].map(w => AW.unsplash(id, w) + ' ' + w + 'w').join(', ')}" sizes="100vw" alt="" onerror="this.remove()"></div>`).join('');
      let n = 0; const show = i => { n = i; $$('.slide').forEach((el, k) => el.classList.toggle('on', k === i)); $$('#dots button').forEach((el, k) => el.classList.toggle('on', k === i)); };
      $('#dots').innerHTML = AW.HERO.map((_, i) => `<button data-act="slide" data-v="${i}" aria-label="Photo ${i + 1}"></button>`).join('');
      AW.acts.slide = v => show(+v); show(0);
      clearInterval(AW.heroTimer);
      if (!matchMedia('(prefers-reduced-motion: reduce)').matches) AW.heroTimer = setInterval(() => { if (!$('#slides')) return clearInterval(AW.heroTimer); show((n + 1) % AW.HERO.length); }, 7000);
      $('#quickGo').addEventListener('click', () => { AW.store.set('quick', { date: $('#quickDate').value, product: $('#quickTicket').value }); AW.go('/book'); });
      $('#quickDate').min = c.today;
    };
    const tickets = c.products;
    return `<section class="hero"><div id="slides"></div><div class="wrap"><p class="eyebrow">Delhi NCR · Four zones · One ticket</p><h1><span>One destination.</span><span class="gold">Endless adventures.</span></h1>
      <p>Coasters, waves, zip lines and haunted corridors. Choose your zone, or take them all in a single day.</p>
      <div class="actions"><a class="btn" href="#/attractions">Explore attractions</a><a class="btn ghost" href="#/book">Plan your visit</a></div><div class="dots" id="dots"></div>
      <div class="quick"><label class="field">Visit date<input type="date" id="quickDate" min="${c.today}"></label><label class="field">Ticket<select id="quickTicket">${tickets.map(p => option(p.key, p.name, 'allzone')).join('')}</select></label><button class="btn" id="quickGo">Check prices</button></div></div></section>
    <div class="strip"><div class="wrap"><div><b>4</b>Themed zones</div><div><b>${c.attractions.length}</b>Attractions</div><div><b>${money(from)}</b>Tickets from</div><div><b>Pay</b>at the park</div></div></div>
    <section class="sec discover"><div class="wrap split"><div class="stack">${photo(AW.zonePhoto('amusement', 1200), 'Rides lit up at night', 'class="tall"')}${photo(AW.zonePhoto('water', 900), 'Water park', 'class="inset"')}</div>
      <div><p class="eyebrow">Discover Adventure World</p><h2>Four worlds.<br>One long day.</h2><p class="lead">Adventure World brings rides, water, altitude and the unknown together in a single destination. Start with a coaster, cool off in the wave pool, climb above the park on a zip line, and finish in the dark.</p>
        <ul class="points"><li><b>${c.attractions.length} attractions</b> across amusement, water, outdoor adventure and horror.</li><li><b>One ticket, any pace.</b> All-zone passes include every zone's standard attractions.</li><li><b>Book online, pay at the gate.</b> Your QR ticket is ready the moment you book.</li></ul>
        <a class="btn dark" href="#/about">About the park</a></div></div></section>
    <section class="sec night"><div class="wrap"><div class="head"><div><p class="eyebrow">Park zones</p><h2>Choose your world</h2></div><a class="btn ghost" href="#/explore">Explore everything</a></div>
      <div class="ztiles">${zoneTiles.map(t => `<a class="ztile" style="--c:var(--${t.z})" href="${t.href}">${photo(t.ph, t.name, '', '', '(max-width:820px) 100vw, 33vw')}<div><h3>${esc(t.name)}</h3><span>${esc(t.line)}</span></div></a>`).join('')}</div></div></section>
    <section class="sec"><div class="wrap"><div class="head"><div><p class="eyebrow">Featured attractions</p><h2>Don't miss</h2></div><a class="btn ghost dk" href="#/attractions">All attractions</a></div>
      <div class="features">${featured.map(a => `<a class="feature" style="--c:var(--${a.zone})" href="#/attraction/${esc(a.slug)}">${photo(AW.attrPhoto(a, 1200), a.name, '', '', '(max-width:820px) 100vw, 50vw')}<div><p class="eyebrow">${esc(a.category)}</p><h3>${esc(a.name)}</h3><span class="small">${esc(a.description)}</span><span class="meta">${AW.thrill(a)}<em>${AW.THRILL_NAME[a.thrill]}</em></span></div></a>`).join('')}</div></div></section>
    <section class="sec paper"><div class="wrap"><div class="head"><div><p class="eyebrow">Experiences</p><h2>More than rides</h2></div></div>
      <div class="exps"><a href="#/dining"><b>01</b><h3>Dining</h3><p>A food court with veg and non-veg counters, snacks and desserts.</p></a><a href="#/offers"><b>02</b><h3>Seasonal offers</h3><p>Coupons and seasonal packages for families, couples and groups.</p></a><a href="#/horror"><b>03</b><h3>Entertainment</h3><p>Rain Dance with a live DJ and the Horror Theatre's live scare show.</p></a><a href="#/packages"><b>04</b><h3>Family days</h3><p>Fixed-price family, birthday and corporate packages.</p></a><a href="#/facilities"><b>05</b><h3>Facilities</h3><p>Lockers, changing rooms, first aid, parking and accessible routes.</p></a></div></div></section>
    <section class="sec"><div class="wrap"><div class="head"><div><p class="eyebrow">Tickets</p><h2>Simple pricing</h2><p class="lead">Weekday prices shown. The server calculates the exact price for your date at booking.</p></div><a class="btn dark" href="#/pricing">All prices</a></div>
      <div class="plans">${c.products.filter(p => ['allzone', 'combo', 'family'].includes(p.key)).map(AW.priceCard).join('')}</div></div></section>
    <section class="cta">${photo(AW.zonePhoto('adventure', 1600), '')}<div class="wrap"><p class="eyebrow">Ready?</p><h2>Plan your day</h2><p>Pick a date, choose your tickets and get a QR ticket in minutes. Pay when you arrive.</p><a class="btn" href="#/book">Book tickets</a></div></section>`;
  }, '');

  /* ---------- explore (the discovery hub; the second tab on phones) ---------- */
  AW.route('explore', () => {
    const c = AW.cat;
    AW.after = () => $('#exSearch').addEventListener('submit', e => { e.preventDefault(); AW.go('/attractions?q=' + encodeURIComponent($('#exQ').value.trim())); });
    return `${head('Discover', 'Explore the park', 'Browse by zone or by kind of experience.')}<section class="wrap pgsec">
      <form id="exSearch" class="searchbar" role="search"><i class="fa-solid fa-magnifying-glass" aria-hidden="true"></i><input id="exQ" type="search" placeholder="Search rides, slides, experiences" aria-label="Search attractions"><button class="btn sm">Search</button></form>
      <h3 class="sub">Park zones</h3><div class="ztiles small">${c.zones.map(z => `<a class="ztile" style="--c:var(--${z.key})" href="#/${z.key}">${photo(AW.zonePhoto(z.key, 700), z.name, '', '', '(max-width:820px) 50vw, 25vw')}<div><h3>${esc(z.name)}</h3></div></a>`).join('')}</div>
      <h3 class="sub">By experience</h3><div class="chips big">${CATEGORIES.map(k => `<a class="chip" href="#/attractions?cat=${encodeURIComponent(k)}"><i class="fa-solid ${CAT_ICON[k]}" aria-hidden="true"></i>${esc(k)}<small>${catAttr(k).length}</small></a>`).join('')}</div>
      <h3 class="sub">Plan your visit</h3><div class="quicklinks"><a href="#/pricing"><i class="fa-solid fa-ticket" aria-hidden="true"></i>Ticket pricing</a><a href="#/packages"><i class="fa-solid fa-box-open" aria-hidden="true"></i>Packages</a><a href="#/offers"><i class="fa-solid fa-tag" aria-hidden="true"></i>Offers</a><a href="#/dining"><i class="fa-solid fa-utensils" aria-hidden="true"></i>Dining</a><a href="#/timings"><i class="fa-solid fa-clock" aria-hidden="true"></i>Timings</a><a href="#/facilities"><i class="fa-solid fa-restroom" aria-hidden="true"></i>Facilities</a><a href="#/location"><i class="fa-solid fa-location-dot" aria-hidden="true"></i>Directions</a><a href="#/faq"><i class="fa-solid fa-circle-question" aria-hidden="true"></i>FAQ</a></div></section>`;
  }, 'Explore');

  /* ---------- attractions: search, filter, sort ---------- */
  const qs = () => { const q = (location.hash.split('?')[1] || ''); return new URLSearchParams(q); };
  AW.route('attractions', () => {
    const c = AW.cat, p0 = qs();
    AW.after = () => {
      const st = { q: p0.get('q') || '', cat: p0.get('cat') || '', zone: p0.get('zone') || '', thrill: p0.get('thrill') || '', open: false, sort: 'featured' };
      const draw = () => {
        let list = c.attractions.filter(a => (!st.cat || a.category === st.cat) && (!st.zone || a.zone === st.zone) && (!st.thrill || a.thrill >= +st.thrill) && (!st.open || a.status === 'Open')
          && (!st.q || (a.name + ' ' + a.description + ' ' + a.category).toLowerCase().includes(st.q.toLowerCase())));
        const by = { name: (a, b) => a.name.localeCompare(b.name), thrill: (a, b) => b.thrill - a.thrill || a.name.localeCompare(b.name), 'price-asc': (a, b) => a.price - b.price, 'price-desc': (a, b) => b.price - a.price, featured: () => 0 };
        list = [...list].sort(by[st.sort]);
        $('#attrGrid').innerHTML = list.map(AW.actCard).join('') || '<div class="card empty" style="grid-column:1/-1"><p>No attractions match these filters.</p><div class="actions"><button class="btn" data-act="clearFilters">Clear filters</button></div></div>';
        $('#attrCount').textContent = `${list.length} of ${c.attractions.length} attractions`;
        $$('#catChips .chip').forEach(b => { const on = b.dataset.v === st.cat; b.classList.toggle('on', on); b.setAttribute('aria-pressed', on); });
      };
      $('#fq').value = st.q; $('#fz').value = st.zone; $('#ft').value = st.thrill;
      $('#fq').addEventListener('input', e => { st.q = e.target.value.trim(); draw(); });
      $('#fz').addEventListener('change', e => { st.zone = e.target.value; draw(); });
      $('#ft').addEventListener('change', e => { st.thrill = e.target.value; draw(); });
      $('#fo').addEventListener('change', e => { st.open = e.target.checked; draw(); });
      $('#fsort').addEventListener('change', e => { st.sort = e.target.value; draw(); });
      AW.acts.catChip = v => { st.cat = st.cat === v ? '' : v; draw(); };
      AW.acts.clearFilters = () => { Object.assign(st, { q: '', cat: '', zone: '', thrill: '', open: false }); $('#fq').value = ''; $('#fz').value = ''; $('#ft').value = ''; $('#fo').checked = false; draw(); };
      draw();
    };
    return `${head('Explore', 'Attractions', 'Every ride, slide and experience, with limits and guidance.')}<section class="wrap pgsec">
      <div class="chips" id="catChips" role="group" aria-label="Categories">${CATEGORIES.map(k => `<button class="chip" data-act="catChip" data-v="${esc(k)}" aria-pressed="false"><i class="fa-solid ${CAT_ICON[k]}" aria-hidden="true"></i>${esc(k)}</button>`).join('')}</div>
      <div class="tools"><label class="field grow">Search<input id="fq" class="ctl" type="search" placeholder="Zipline, slide, maze…"></label><label class="field">Zone<select id="fz" class="ctl"><option value="">All zones</option>${c.zones.map(z => option(z.key, z.name)).join('')}</select></label>
        <label class="field">Thrill level<select id="ft" class="ctl"><option value="">Any</option><option value="2">Easy and up</option><option value="3">Moderate and up</option><option value="4">Intense and up</option><option value="5">Extreme only</option></select></label>
        <label class="field">Sort by<select id="fsort" class="ctl"><option value="featured">Featured</option><option value="name">Name A–Z</option><option value="thrill">Thrill, highest first</option><option value="price-asc">Price, low to high</option><option value="price-desc">Price, high to low</option></select></label>
        <label class="check"><input type="checkbox" id="fo"> Open now</label></div>
      <p class="small muted" id="attrCount" role="status" style="margin-bottom:14px"></p><div class="grid g3 acts" id="attrGrid"></div></section>`;
  }, 'Attractions');

  /* ---------- attraction detail ---------- */
  AW.route('attraction', slug => {
    const c = AW.cat, a = c.attractions.find(x => x.slug === slug);
    if (!a) return AW.routes.notfound.fn();
    const z = c.zones.find(x => x.key === a.zone);
    const related = [...c.attractions.filter(x => x.slug !== a.slug && x.category === a.category), ...c.attractions.filter(x => x.slug !== a.slug && x.category !== a.category && x.zone === a.zone)].slice(0, 3);
    const gallery = [AW.attrPhoto(a, 1600), AW.zonePhoto(a.zone, 1200), AW.zonePhoto(a.zone === 'horror' ? 'adventure' : 'horror', 1200)];
    AW.after = () => { AW.acts.gal = v => { const i = +v; $$('#gallery .g').forEach((el, k) => el.classList.toggle('on', k === i)); $$('#gthumbs button').forEach((el, k) => el.setAttribute('aria-pressed', k === i)); }; };
    const spec = [['Category', a.category], ['Thrill level', `${AW.thrill(a)} ${AW.THRILL_NAME[a.thrill]}`], ['Duration', a.duration], ['Height', a.height], ['Age', a.age], ['Location', a.location + ' · ' + z.name], ['Weight / health', a.safety]];
    return `<section class="detail-hero" style="--c:var(--${a.zone})">${photo(AW.attrPhoto(a, 1800), a.name, '', '', '100vw', true)}<div class="wrap"><a class="crumb" href="#/attractions">← All attractions</a><p class="eyebrow">${esc(a.category)}</p><h1>${esc(a.name)}</h1><p class="lead">${esc(a.description)}</p></div></section>
      <section class="wrap pgsec detail" style="--c:var(--${a.zone})"><div class="dgrid"><div>
        <div class="gallery" id="gallery">${gallery.map((g, i) => `<div class="g ${i ? '' : 'on'}">${photo(g, i ? (i === 1 ? z.name + ' zone' : 'Park atmosphere') : a.name, '', '', '(max-width:820px) 100vw, 60vw')}</div>`).join('')}</div>
        <div class="gthumbs" id="gthumbs">${gallery.map((g, i) => `<button data-act="gal" data-v="${i}" aria-pressed="${i === 0}" aria-label="Photo ${i + 1}">${photo([g[0]], '', '', '', '120px')}</button>`).join('')}</div>
        ${a.credit ? `<p class="small muted" style="margin-top:10px">${esc(a.credit)}</p>` : ''}
        <h3 class="sub">Accessibility</h3><p>${esc(a.accessibility)}</p><h3 class="sub">Visitor guidelines</h3><p>${esc(a.guidelines)}</p></div>
        <aside class="card spec"><div class="hbk"><h2>Specifications</h2>${AW.pill(a.status)}</div><dl class="kv">${spec.map(([k, v]) => `<dt>${k}</dt><dd>${v}</dd>`).join('')}</dl>
          <p class="price" style="margin:16px 0 4px">${money(a.price)} <span class="small muted" style="font-family:var(--sans);font-size:.85rem">per person${a.group_price ? ` · ${money(a.group_price)} per group of ${a.group_size}` : ''}</span></p><p class="small muted">${a.included ? 'Free with the ' + esc(z.name) + ' ticket.' : 'Optional add-on at booking.'}</p>
          ${a.status === 'Open' ? `<a class="btn" style="width:100%;margin-top:14px" href="#/book/${a.zone}">Book ${esc(z.name)}</a>` : `<p class="note">Currently <b>${esc(a.status)}</b>. It cannot be added to a booking.</p>`}</aside></div>
        ${related.length ? `<h3 class="sub">Related attractions</h3><div class="grid g3 acts">${related.map(AW.actCard).join('')}</div>` : ''}</section>`;
  }, 'Attraction');

  /* ---------- profile ---------- */
  AW.route('profile', async () => {
    const u = AW.user;
    AW.after = () => {
      const nf = $('#nameForm'); if (nf) nf.addEventListener('submit', async e => { e.preventDefault(); const out = $('#nameMsg'); try { await AW.api('/auth/me', { method: 'PATCH', body: { name: e.target.name.value } }); await AW.refreshUser(); out.className = 'small'; out.textContent = 'Saved.'; } catch (er) { out.className = 'err'; out.textContent = er.message; } });
      const pf = $('#pwForm'); if (pf) pf.addEventListener('submit', async e => { e.preventDefault(); const out = $('#pwMsg'), f = e.target; try { await AW.api('/auth/password', { method: 'POST', body: { current: f.current.value, new: f.new.value } }); f.reset(); out.className = 'small'; out.textContent = 'Password changed.'; } catch (er) { out.className = 'err'; out.textContent = er.message; } });
    };
    if (!u) return `${head('Profile', 'Your account', 'Log in to see your bookings in one place.')}<section class="wrap pgsec"><div class="grid g2"><div class="card"><h3>Have an account?</h3><p class="muted" style="margin:8px 0 16px">Log in to see your bookings, tickets and cancellation requests.</p><a class="btn" href="#/account">Log in</a></div><div class="card"><h3>New here?</h3><p class="muted" style="margin:8px 0 16px">Create an account to keep every booking in one place. You can also book as a guest.</p><a class="btn dark" href="#/register">Create account</a></div></div>
      <div class="menu-list" style="margin-top:22px"><a href="#/status">Check a booking<i class="fa-solid fa-chevron-right" aria-hidden="true"></i></a><a href="#/install">Install the app<i class="fa-solid fa-chevron-right" aria-hidden="true"></i></a><a href="#/faq">Help and FAQ<i class="fa-solid fa-chevron-right" aria-hidden="true"></i></a></div></section>`;
    const list = await AW.api('/me/bookings');
    return `${head('Profile', u.name, u.email)}<section class="wrap pgsec"><div class="grid g2" style="align-items:start"><div class="card"><h3>Account details</h3><dl class="kv"><dt>Name</dt><dd>${esc(u.name)}</dd><dt>Email</dt><dd>${esc(u.email)}</dd><dt>Mobile</dt><dd>${esc(u.phone)}</dd></dl>
      <form id="nameForm" class="grid" style="gap:12px;margin-top:10px"><label class="field">Change name<input name="name" value="${esc(u.name)}" minlength="2" maxlength="60" required></label><p id="nameMsg" role="status" class="small"></p><button class="btn sm">Save name</button></form>
      <form id="pwForm" class="grid" style="gap:12px;margin-top:22px"><h3>Change password</h3><label class="field">Current password<input name="current" type="password" autocomplete="current-password" required></label><label class="field">New password<input name="new" type="password" autocomplete="new-password" required></label><p id="pwMsg" role="status" class="small"></p><button class="btn sm dark">Change password</button></form></div>
      <div><div class="card"><h3>Booking history</h3><p class="muted" style="margin:6px 0 14px">${list.length} booking${list.length === 1 ? '' : 's'}</p>${list.slice(0, 5).length ? `<div class="blist">${list.slice(0, 5).map(AW.bookingCard).join('')}</div>` : '<p class="muted">No bookings yet.</p>'}<div class="actions" style="margin-top:14px"><a class="btn sm" href="#/history">All bookings</a><a class="btn sm ghost" href="#/book">New booking</a></div></div>
      <div class="menu-list" style="margin-top:18px"><a href="#/install">Install the app<i class="fa-solid fa-chevron-right" aria-hidden="true"></i></a><a href="#/faq">Help and FAQ<i class="fa-solid fa-chevron-right" aria-hidden="true"></i></a><a href="#/privacy">Privacy<i class="fa-solid fa-chevron-right" aria-hidden="true"></i></a><button data-act="logout">Log out<i class="fa-solid fa-right-from-bracket" aria-hidden="true"></i></button></div></div></div></section>`;
  }, 'Profile');

  /* ---------- install guide ---------- */
  AW.route('install', () => {
    const P = AW.platform || {};
    AW.after = () => { if (AW.hasInstallPrompt && AW.hasInstallPrompt()) $('#installBtn').classList.remove('hidden'); };
    return `${head('App', 'Install Adventure World', 'Add it to your home screen. It opens full-screen like an app.')}<section class="wrap pgsec">${P.standalone && P.standalone() ? '<p class="note">You are already using the installed app.</p>' : ''}
      <div class="actions" style="margin-bottom:22px"><button class="btn hidden" id="installBtn" data-act="install">Install now</button></div>
      <div class="grid g2"><div class="card ${P.ios ? 'hl' : ''}"><h3><i class="fa-brands fa-apple" aria-hidden="true"></i> iPhone and iPad (Safari)</h3><ol class="steps"><li>Open this site in <b>Safari</b>. Other iOS browsers may not offer installation.</li><li>Tap the <b>Share</b> button (square with an up arrow).</li><li>Scroll and tap <b>Add to Home Screen</b>.</li><li>Tap <b>Add</b>. Open Adventure World from your home screen.</li></ol><p class="small muted">iOS has no install button on the page and no install pop-up; it is always done from the Share menu.</p></div>
      <div class="card ${P.android ? 'hl' : ''}"><h3><i class="fa-brands fa-android" aria-hidden="true"></i> Android (Chrome)</h3><ol class="steps"><li>Open this site in <b>Chrome</b>.</li><li>Tap <b>Install now</b> above, or the <b>⋮ menu</b> then <b>Install app</b> / <b>Add to Home screen</b>.</li><li>Confirm. The app appears in your app drawer and home screen.</li></ol><p class="small muted">Android can show an install prompt by itself and installs the app with its own icon.</p></div></div>
      <h3 class="sub">What works offline</h3><p>The app shell and pages you have already opened load without a connection. Prices, bookings and your account always need a connection, and they are never stored on your device by the app.</p></section>`;
  }, 'Install the app');

  /* ---------- photo credits ---------- */
  AW.route('credits', () => {
    const ids = new Map();
    AW.cat.attractions.forEach(a => a.photo_id && ids.set(a.photo_id, a.name));
    return `${head('Legal', 'Photo credits', 'Where the photographs come from.')}<section class="wrap pgsec prose"><h3>Reference photographs</h3><p>The photographs on this site are reference images from <a href="https://unsplash.com" rel="noopener" style="text-decoration:underline">Unsplash</a>, used under the <a href="https://unsplash.com/license" rel="noopener" style="text-decoration:underline">Unsplash License</a>. They show similar rides and places elsewhere and <b>are not photographs of Adventure World's own facilities</b>, because the park is fictional. Each image is loaded directly from Unsplash's image service.</p>
      <h3>Image sources</h3>${AW.table(['Used for', 'Source image'], [...ids].map(([id, name]) => [esc(name), `<a href="https://images.unsplash.com/photo-${esc(id)}" rel="noopener" style="text-decoration:underline">unsplash photo ${esc(id)}</a>`]))}
      <p class="note" style="margin-top:16px">Own licensed photos placed in <code>public/assets/photos/</code> are used first and the Unsplash images are only a fallback.</p></section>`;
  }, 'Photo credits');
})();
