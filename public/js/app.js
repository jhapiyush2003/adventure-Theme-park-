/* App shell: platform detection, bottom tabs, back button, bottom sheets, PWA install and service worker. */
(function () {
  'use strict';
  const { $, $$, esc } = AW;
  const ua = navigator.userAgent || '';
  const ios = /iPhone|iPad|iPod/.test(ua) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
  const android = /Android/i.test(ua);
  const standalone = () => matchMedia('(display-mode: standalone)').matches || navigator.standalone === true;
  const root = document.documentElement;
  root.classList.toggle('ios', ios); root.classList.toggle('android', android);
  root.classList.toggle('standalone', standalone());
  AW.platform = { ios, android, standalone };

  /* which tab owns which page */
  const TAB = { home: 'home', explore: 'explore', amusement: 'explore', water: 'explore', adventure: 'explore', horror: 'explore', dining: 'explore', pricing: 'explore', packages: 'explore', offers: 'explore',
    attractions: 'attractions', attraction: 'attractions', history: 'bookings', status: 'bookings', confirmation: 'bookings', book: 'bookings', account: 'profile', register: 'profile', profile: 'profile', install: 'profile' };
  const TOP = ['home', 'explore', 'attractions', 'history', 'profile'];
  const TITLES = { home: 'Adventure World', explore: 'Explore', attractions: 'Attractions', attraction: 'Attraction', history: 'My bookings', status: 'Booking status', confirmation: 'Your ticket', book: 'Book tickets', profile: 'Profile', account: 'Log in', register: 'Create account', install: 'Install the app', pricing: 'Tickets', packages: 'Packages', offers: 'Offers', dining: 'Dining', timings: 'Park timings', faq: 'FAQ', contact: 'Contact', credits: 'Photo credits' };

  AW.onRoute = (name, r) => {
    document.body.dataset.route = name;
    const tab = TAB[name] || '';
    $$('#tabbar a').forEach(a => { const on = a.dataset.tab === tab; a.classList.toggle('on', on); on ? a.setAttribute('aria-current', 'page') : a.removeAttribute('aria-current'); });
    $('#appTitle').textContent = TITLES[name] || (r && r.title) || 'Adventure World';
    $('#appbar').classList.toggle('home', name === 'home');
    $('#appBack').classList.toggle('hidden', TOP.includes(name));
    const b = $('#boot'); if (b) { b.classList.add('done'); setTimeout(() => b.remove(), 600); }
  };
  AW.onUser = () => { const t = $('#tabbar [data-tab=bookings]'); if (t) t.setAttribute('href', AW.user ? '#/history' : '#/status'); };
  $('#appBack').addEventListener('click', () => { if (history.length > 1) history.back(); else AW.go('/'); });

  /* keep the tab bar from jumping above the iOS / Android keyboard */
  document.addEventListener('focusin', e => { if (e.target.matches('input,textarea,select')) document.body.classList.add('kbd'); });
  document.addEventListener('focusout', () => setTimeout(() => { if (!document.activeElement || !document.activeElement.matches('input,textarea,select')) document.body.classList.remove('kbd'); }, 80));

  /* ---------- bottom sheet / confirmation dialog ---------- */
  AW.sheet = function ({ title, text, field, confirm = 'Confirm', cancel = 'Cancel', onConfirm }) {
    const prev = document.activeElement, el = document.createElement('div');
    el.className = 'sheet-wrap';
    el.innerHTML = `<div class="sheet-bg" data-close></div><div class="sheet" role="dialog" aria-modal="true" aria-labelledby="shT"><span class="grab" aria-hidden="true"></span><h3 id="shT">${esc(title)}</h3><p class="muted">${esc(text || '')}</p>
      ${field ? `<label class="field" style="margin-top:14px">${esc(field.label)}<textarea id="shF" rows="3" maxlength="${field.max || 200}"></textarea></label>` : ''}<p class="err" id="shE" role="alert"></p>
      <div class="actions" style="margin-top:18px"><button class="btn" id="shOk">${esc(confirm)}</button><button class="btn ghost" data-close>${esc(cancel)}</button></div></div>`;
    document.body.appendChild(el); document.body.classList.add('sheet-open');
    requestAnimationFrame(() => el.classList.add('open'));
    const close = () => { el.classList.remove('open'); document.body.classList.remove('sheet-open'); setTimeout(() => el.remove(), 250); document.removeEventListener('keydown', key); prev && prev.focus && prev.focus(); };
    const key = e => { if (e.key === 'Escape') close(); if (e.key === 'Tab') { const f = $$('button,textarea', el); const i = f.indexOf(document.activeElement); if (e.shiftKey && i <= 0) { f[f.length - 1].focus(); e.preventDefault(); } else if (!e.shiftKey && i === f.length - 1) { f[0].focus(); e.preventDefault(); } } };
    document.addEventListener('keydown', key);
    el.addEventListener('click', e => { if (e.target.closest('[data-close]')) close(); });
    $('#shOk', el).addEventListener('click', async () => {
      const ok = $('#shOk', el); ok.disabled = true;
      try { await onConfirm(field ? $('#shF', el).value.trim() : undefined); close(); } catch (e) { $('#shE', el).textContent = AW.err2(e); ok.disabled = false; }
    });
    setTimeout(() => ($('#shF', el) || $('#shOk', el)).focus(), 60);
  };

  /* ---------- PWA ---------- */
  let deferred = null;
  window.addEventListener('beforeinstallprompt', e => { e.preventDefault(); deferred = e; const b = $('#installBtn'); if (b) b.classList.remove('hidden'); });
  window.addEventListener('appinstalled', () => { deferred = null; AW.toast('Adventure World was added to your device.'); });
  AW.acts.install = async () => { if (!deferred) return AW.toast('Use your browser menu: Add to Home screen.'); deferred.prompt(); await deferred.userChoice.catch(() => 0); deferred = null; };
  AW.hasInstallPrompt = () => !!deferred;
  if ('serviceWorker' in navigator && location.protocol !== 'file:') window.addEventListener('load', () => navigator.serviceWorker.register('sw.js').catch(() => 0));

  AW.start();
})();
