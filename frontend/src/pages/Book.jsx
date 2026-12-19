import { useEffect, useMemo, useState } from 'react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import { api, fmtDate, inr } from '../api.js';
import { useAuth } from '../auth.jsx';
import { ErrorBox, PageLoad, useDocTitle, useFetch, useIsMobile } from '../components/ui.jsx';
import { MobileHeader } from '../components/Layout.jsx';

const STEPS = ['Date', 'Tickets', 'Your details', 'Review'];
const KEY = 'aw_booking_draft';
const load = () => { try { return JSON.parse(sessionStorage.getItem(KEY)) || {}; } catch { return {}; } };
const isoWeekend = (d) => { const x = new Date(`${d}T00:00:00Z`).getUTCDay(); return x === 0 || x === 6; };

export default function Book() {
  useDocTitle('Book tickets');
  const mobile = useIsMobile(); const nav = useNavigate(); const loc = useLocation(); const { user } = useAuth();
  const draft = useMemo(load, []);
  const [step, setStep] = useState(draft.step || 0);
  const [date, setDate] = useState(draft.date || '');
  const [qty, setQty] = useState(draft.qty || {});
  const [cust, setCust] = useState(draft.cust || { name: '', email: '', phone: '' });
  const [errors, setErrors] = useState({}); const [error, setError] = useState(null); const [busy, setBusy] = useState(false);

  useEffect(() => { try { sessionStorage.setItem(KEY, JSON.stringify({ step, date, qty, cust })); } catch { /* ignore */ } }, [step, date, qty, cust]);
  useEffect(() => { if (user) setCust((c) => ({ name: c.name || user.name, email: c.email || user.email, phone: c.phone || user.phone || '' })); }, [user]);

  const { data, loading, error: loadErr } = useFetch(() => api(`/ticket-types${date ? `?date=${date}` : ''}`, { auth: false }), [date]);
  const types = data?.ticket_types || []; const today = data?.today;
  const max = useMemo(() => { if (!today) return ''; const d = new Date(`${today}T00:00:00Z`); d.setUTCDate(d.getUTCDate() + 180); return d.toISOString().slice(0, 10); }, [today]);

  // Drop selections that are not valid for a newly chosen date.
  useEffect(() => { if (!date || !types.length) return; setQty((q) => Object.fromEntries(Object.entries(q).filter(([id]) => types.find((t) => t.id === +id)?.bookable_on_date))); }, [date, data]); // eslint-disable-line

  const lines = types.filter((t) => qty[t.id] > 0).map((t) => ({ t, q: qty[t.id] }));
  const total = lines.reduce((s, { t, q }) => s + t.price_inr * q, 0);
  const count = lines.reduce((s, { q }) => s + q, 0);
  const guests = lines.reduce((s, { t, q }) => s + t.admits * q, 0);
  const hasChild = lines.some(({ t }) => t.kind === 'child'); const hasOther = lines.some(({ t }) => t.kind !== 'child');

  const setQ = (t, n) => setQty((q) => ({ ...q, [t.id]: Math.max(0, Math.min(n, t.remaining ?? 50, 50)) }));

  function validate() {
    const e = {};
    if (step === 0) { if (!date) e.date = 'Choose your visit date.'; else if (today && date < today) e.date = 'Choose today or a later date.'; else if (max && date > max) e.date = 'Bookings open up to 180 days ahead.'; }
    if (step === 1) {
      if (!count) e.tickets = 'Choose at least one ticket.';
      else if (hasChild && !hasOther) e.tickets = 'Child tickets must be booked with an adult, family or group ticket.';
      else for (const { t, q } of lines) if (q < t.min_quantity) e.tickets = `${t.name} requires at least ${t.min_quantity} tickets.`;
    }
    if (step === 2) {
      if (cust.name.trim().length < 2) e.name = 'Enter your full name.';
      if (!/^\S+@\S+\.\S+$/.test(cust.email)) e.email = 'Enter a valid email address.';
      if (!/^\+?[0-9 ()-]{7,18}$/.test(cust.phone.trim())) e.phone = 'Enter a valid phone number.';
    }
    setErrors(e); return !Object.keys(e).length;
  }
  const next = () => { if (validate()) { setError(null); setStep((s) => s + 1); window.scrollTo(0, 0); } };
  const back = () => { setErrors({}); setStep((s) => Math.max(0, s - 1)); };

  async function submit() {
    setBusy(true); setError(null);
    try {
      const r = await api('/bookings', { method: 'POST', body: { visit_date: date, items: lines.map(({ t, q }) => ({ ticket_type_id: t.id, quantity: q })), customer: { name: cust.name.trim(), email: cust.email.trim(), phone: cust.phone.trim() } } });
      try { sessionStorage.removeItem(KEY); } catch { /* ignore */ }
      nav(`/booking/${r.booking.reference}/pay`, { replace: true });
    } catch (e) { setError(e); if (e.details) setErrors(e.details); } finally { setBusy(false); }
  }

  const needLogin = step >= 2 && !user;
  const summary = (
    <aside className="card summary" aria-label="Booking summary"><h3>Your visit</h3>
      <dl><div className="sum-row"><dt className="muted">Date</dt><dd style={{ margin: 0 }}>{date ? fmtDate(date) : 'Not chosen'}</dd></div>
        {lines.map(({ t, q }) => <div className="sum-row" key={t.id}><dt>{q} × {t.name}</dt><dd style={{ margin: 0 }}>{inr(t.price_inr * q)}</dd></div>)}
        {lines.length > 0 && <div className="sum-row muted"><dt>Guests admitted</dt><dd style={{ margin: 0 }}>{guests}</dd></div>}
        <div className="sum-row sum-total"><dt>Total</dt><dd style={{ margin: 0 }}>{inr(total)}</dd></div></dl>
      <p className="hint" style={{ marginTop: 10 }}>Prices in Indian rupees. The final price is confirmed by the server.</p>
    </aside>
  );

  const actions = (
    <div className={mobile ? 'm-cta' : ''} style={mobile ? undefined : { display: 'flex', gap: 12, marginTop: 24 }}>
      {mobile && <span className="tot">{inr(total)}</span>}
      {step > 0 && <button className="btn btn-ghost" onClick={back} disabled={busy}>Back</button>}
      {step < 3 ? <button className="btn btn-primary" onClick={next} disabled={needLogin}>Continue</button>
        : <button className="btn btn-primary" onClick={submit} disabled={busy || !user}>{busy ? 'Reserving…' : 'Continue to payment'}</button>}
    </div>
  );

  const form = (<>
    <ol className="steps" aria-label="Progress" style={{ listStyle: 'none', padding: 0 }}>{STEPS.map((s, i) => <li key={s} className={`step ${i === step ? 'on' : i < step ? 'done' : ''}`} aria-current={i === step ? 'step' : undefined}>{i + 1}. {s}</li>)}</ol>
    <ErrorBox error={error || loadErr} />
    {step === 0 && <div className="card"><h2>When are you visiting?</h2>
      <div className="field"><label htmlFor="d">Visit date</label><input id="d" type="date" value={date} min={today} max={max} onChange={(e) => setDate(e.target.value)} aria-invalid={!!errors.date} aria-describedby="de" />
        <span id="de" className="err" role="alert">{errors.date}</span></div>
      {date && <p className="hint">{isoWeekend(date) ? 'Weekend: weekend tickets apply.' : 'Weekday: weekday tickets apply.'}</p>}</div>}
    {step === 1 && <div className="card"><h2>Choose tickets for {fmtDate(date)}</h2>
      {loading && !data ? <PageLoad /> : types.map((t) => {
        const off = !t.bookable_on_date || t.remaining === 0;
        return (<div key={t.id} className={`ticket-row ${off ? 'off' : ''}`}>
          <div><b>{t.name}</b> <span className="muted">· {inr(t.price_inr)}{t.kind === 'group' ? ' per person' : ''}</span><div className="hint">{t.description}{t.min_quantity > 1 ? ` Minimum ${t.min_quantity}.` : ''}{t.remaining != null && t.remaining > 0 && t.remaining < 20 ? ` Only ${t.remaining} left.` : ''}{!t.bookable_on_date ? ` Not valid on this date.` : ''}{t.remaining === 0 ? ' Sold out.' : ''}</div></div>
          <div className="qty" role="group" aria-label={`${t.name} quantity`}><button type="button" aria-label={`Fewer ${t.name}`} disabled={off || !qty[t.id]} onClick={() => setQ(t, (qty[t.id] || 0) - 1)}>−</button><output aria-live="polite">{qty[t.id] || 0}</output><button type="button" aria-label={`More ${t.name}`} disabled={off} onClick={() => setQ(t, (qty[t.id] || 0) + 1)}>+</button></div>
        </div>);
      })}
      <p className="err" role="alert" style={{ marginTop: 12 }}>{errors.tickets}</p></div>}
    {step === 2 && <div className="card"><h2>Your details</h2>
      {needLogin ? <div className="alert alert-demo">Please <Link to="/login" state={{ next: '/book' }}><u>sign in</u></Link> or <Link to="/register" state={{ next: '/book' }}><u>create an account</u></Link> to continue. Your selection is saved.</div> : null}
      {[['name', 'Full name', 'text', 'name'], ['email', 'Email', 'email', 'email'], ['phone', 'Phone', 'tel', 'tel']].map(([k, l, ty, ac]) => (
        <div className="field" key={k}><label htmlFor={k}>{l}</label><input id={k} type={ty} autoComplete={ac} value={cust[k]} onChange={(e) => setCust({ ...cust, [k]: e.target.value })} aria-invalid={!!errors[k] || !!errors[`customer.${k}`]} /><span className="err" role="alert">{errors[k] || errors[`customer.${k}`]}</span></div>))}</div>}
    {step === 3 && <div className="card"><h2>Review your booking</h2>
      {!user && <div className="alert alert-demo">Please <Link to="/login" state={{ next: '/book' }}><u>sign in</u></Link> to complete your booking.</div>}
      <p><b>{fmtDate(date)}</b></p>
      {lines.map(({ t, q }) => <div className="sum-row" key={t.id}><span>{q} × {t.name}</span><b>{inr(t.price_inr * q)}</b></div>)}
      <div className="sum-row sum-total"><span>Total</span><span>{inr(total)}</span></div>
      <p style={{ marginTop: 16 }}>{cust.name}<br />{cust.email}<br />{cust.phone}</p>
      <p className="hint">Next you will choose how to pay. Online payment modes are demonstrations only. No real money is charged.</p></div>}
    {actions}
  </>);

  return mobile ? (<><MobileHeader title="Book tickets" back={step > 0 ? undefined : '/'} /><div className="m-pad" style={{ paddingBottom: 150 }}>{form}{step > 0 && <div style={{ marginTop: 16 }}>{summary}</div>}</div></>)
    : (<><div className="page-hero"><div className="container"><div className="eyebrow">Tickets</div><h1>Book your visit</h1></div></div>
      <div className="container page-body"><div className="book-layout"><div>{form}</div>{summary}</div></div></>);
}
