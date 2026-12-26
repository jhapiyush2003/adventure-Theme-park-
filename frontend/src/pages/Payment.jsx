import { useEffect, useRef, useState } from 'react';
import { Link, Navigate, useNavigate, useParams } from 'react-router-dom';
import { api, fmtDate, inr } from '../api.js';
import { ErrorBox, Icon, PageLoad, useDocTitle, useFetch, useIsMobile } from '../components/ui.jsx';
import { MobileHeader } from '../components/Layout.jsx';

export const DEMO_BANNER = 'DEMO MODE — NO REAL MONEY WILL BE CHARGED.';
const MODES = [
  ['UPI', 'UPI', 'Demo UPI payment', 'upi'], ['CREDIT_CARD', 'Credit Card', 'Demo card payment', 'card'],
  ['DEBIT_CARD', 'Debit Card', 'Demo card payment', 'card'], ['PAY_AT_PARK', 'Pay at Park', 'Reserve now, pay at the gate', 'park'],
];
const luhn = (n) => { let s = 0, alt = false; for (let i = n.length - 1; i >= 0; i--) { let d = +n[i]; if (alt) { d *= 2; if (d > 9) d -= 9; } s += d; alt = !alt; } return s % 10 === 0; };
const group4 = (v) => v.replace(/\D/g, '').slice(0, 19).replace(/(.{4})/g, '$1 ').trim();

function validateCard(c) {
  const e = {}; const num = c.number.replace(/\s/g, '');
  if (c.name.trim().length < 2) e.name = 'Enter the name on the card.';
  if (!/^\d{13,19}$/.test(num) || !luhn(num)) e.number = 'Enter a valid card number. Demo: 4111 1111 1111 1111';
  const m = /^(\d{2})\s*\/\s*(\d{2})$/.exec(c.expiry);
  if (!m || +m[1] < 1 || +m[1] > 12) e.expiry = 'Use MM/YY.';
  else { const now = new Date(); const y = 2000 + +m[2]; if (y < now.getFullYear() || (y === now.getFullYear() && +m[1] < now.getMonth() + 1)) e.expiry = 'This card has expired.'; }
  if (!/^\d{3,4}$/.test(c.cvv)) e.cvv = 'Enter the 3 or 4 digit security code.';
  return e;
}
const validateUpi = (v) => (/^[\w.-]{2,}@[a-zA-Z]{2,}$/.test(v.trim()) ? {} : { upi: 'Enter a demo UPI ID such as name@bank.' });

export default function Payment() {
  const { reference } = useParams(); const nav = useNavigate(); const mobile = useIsMobile(); useDocTitle('Payment');
  const { data, error: loadErr, loading } = useFetch(() => api(`/bookings/${reference}`), [reference]);
  const [mode, setMode] = useState(''); const [outcome, setOutcome] = useState('SUCCESS');
  const [card, setCard] = useState({ name: '', number: '', expiry: '', cvv: '' }); const [upi, setUpi] = useState('');
  const [errors, setErrors] = useState({}); const [error, setError] = useState(null); const [processing, setProcessing] = useState(false);
  const timer = useRef(); useEffect(() => () => clearTimeout(timer.current), []);

  if (loading) return <PageLoad />;
  if (loadErr) return <div className="container page-body"><ErrorBox error={loadErr} /><Link className="btn btn-ghost" to="/account/bookings">My bookings</Link></div>;
  const b = data.booking;
  if (b.status !== 'PENDING') return <Navigate to={`/booking/${b.reference}`} replace />;
  const simulated = mode && mode !== 'PAY_AT_PARK';

  function pay() {
    setError(null);
    let e = {};
    if (!mode) e = { mode: 'Choose a payment mode.' };
    else if (mode === 'UPI') e = validateUpi(upi);
    else if (mode !== 'PAY_AT_PARK') e = validateCard(card);
    setErrors(e); if (Object.keys(e).length) return;
    setProcessing(true);
    // Card and UPI details live only in this component's state; they are NEVER sent anywhere.
    const body = mode === 'PAY_AT_PARK' ? { mode } : { mode, demo_outcome: outcome };
    setCard({ name: '', number: '', expiry: '', cvv: '' }); setUpi('');
    timer.current = setTimeout(async () => {
      try { await api(`/bookings/${reference}/payment`, { method: 'POST', body }); nav(`/booking/${reference}`, { replace: true, state: { fresh: true } }); }
      catch (err) { setProcessing(false); setError(err); }
    }, mode === 'PAY_AT_PARK' ? 600 : 2400);
  }

  const inner = processing ? (
    <div className="card processing" role="status" aria-live="polite"><div className="ring" /><h2>{mode === 'PAY_AT_PARK' ? 'Reserving your tickets…' : 'Processing demo payment…'}</h2>
      {simulated && <p className="alert alert-demo" style={{ display: 'inline-block' }}>{DEMO_BANNER}</p>}<p className="muted">Please do not close this page.</p></div>
  ) : (<>
    <div className="card" style={{ marginBottom: 20 }}><b>Booking {b.reference}</b> · {fmtDate(b.visit_date)} · <b>{inr(b.total_inr)}</b></div>
    <ErrorBox error={error} />
    <div className="card"><h2>Choose payment mode</h2>
      <div className="pay-grid" role="radiogroup" aria-label="Payment mode">
        {MODES.map(([k, label, desc, icon]) => <button key={k} type="button" role="radio" aria-checked={mode === k} className="pay-opt" onClick={() => { setMode(k); setErrors({}); }}>
          <span className="pi"><Icon n={icon} size={20} /></span><b>{label}</b><span className="d">{desc}</span></button>)}
      </div><p className="err" role="alert">{errors.mode}</p>

      {simulated && <div className="demo-box"><p className="alert alert-demo">{DEMO_BANNER}</p>
        {mode === 'UPI' && <><div className="field"><label htmlFor="upi">Demo UPI ID</label><input id="upi" autoComplete="off" inputMode="email" placeholder="name@bank" value={upi} onChange={(e) => setUpi(e.target.value)} aria-invalid={!!errors.upi} /><span className="err" role="alert">{errors.upi}</span><span className="hint">Any demo ID works. It is not verified and not sent to the server.</span></div></>}
        {mode !== 'UPI' && <>
          <div className="credit-card" aria-hidden="true"><div className="row"><span>{mode === 'CREDIT_CARD' ? 'Credit' : 'Debit'} card</span><span>Demo</span></div><div className="num">{card.number || '•••• •••• •••• ••••'}</div><div className="row"><span>{card.name || 'Cardholder name'}</span><span>{card.expiry || 'MM/YY'}</span></div></div>
          <div className="field"><label htmlFor="cn">Cardholder name</label><input id="cn" autoComplete="off" value={card.name} onChange={(e) => setCard({ ...card, name: e.target.value })} aria-invalid={!!errors.name} /><span className="err" role="alert">{errors.name}</span></div>
          <div className="field"><label htmlFor="cc">Card number</label><input id="cc" autoComplete="off" inputMode="numeric" placeholder="4111 1111 1111 1111" value={card.number} onChange={(e) => setCard({ ...card, number: group4(e.target.value) })} aria-invalid={!!errors.number} /><span className="err" role="alert">{errors.number}</span></div>
          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 12 }}>
            <div className="field"><label htmlFor="ce">Expiry</label><input id="ce" autoComplete="off" inputMode="numeric" placeholder="MM/YY" maxLength={5} value={card.expiry} onChange={(e) => { let v = e.target.value.replace(/[^\d]/g, '').slice(0, 4); if (v.length > 2) v = `${v.slice(0, 2)}/${v.slice(2)}`; setCard({ ...card, expiry: v }); }} aria-invalid={!!errors.expiry} /><span className="err" role="alert">{errors.expiry}</span></div>
            <div className="field"><label htmlFor="cv">CVV</label><input id="cv" type="password" autoComplete="off" inputMode="numeric" maxLength={4} value={card.cvv} onChange={(e) => setCard({ ...card, cvv: e.target.value.replace(/\D/g, '') })} aria-invalid={!!errors.cvv} /><span className="err" role="alert">{errors.cvv}</span></div>
          </div><p className="hint">Card details are checked in your browser only and are never stored or sent.</p></>}
        <fieldset style={{ border: 0, padding: 0, margin: '16px 0 0' }}><legend className="label">Demo result to simulate</legend>
          <label style={{ display: 'block', padding: '6px 0' }}><input type="radio" style={{ width: 'auto', minHeight: 0 }} name="out" checked={outcome === 'SUCCESS'} onChange={() => setOutcome('SUCCESS')} /> Simulate a successful payment</label>
          <label style={{ display: 'block', padding: '6px 0' }}><input type="radio" style={{ width: 'auto', minHeight: 0 }} name="out" checked={outcome === 'FAILURE'} onChange={() => setOutcome('FAILURE')} /> Simulate a failed payment</label></fieldset>
      </div>}
      {mode === 'PAY_AT_PARK' && <div className="alert alert-ok">Reserve now with no online payment. <b>Payment of {inr(b.total_inr)} is due at the park</b> on your visit date.</div>}
      <button className="btn btn-primary btn-block" onClick={pay} disabled={!mode}>{mode === 'PAY_AT_PARK' ? 'Reserve and pay at park' : simulated ? 'Run demo payment' : 'Continue'}</button>
    </div></>);

  return mobile ? (<><MobileHeader title="Payment" back={false} /><div className="m-pad">{inner}</div></>)
    : (<><div className="page-hero"><div className="container"><div className="eyebrow">Step 5 of 5</div><h1>Payment</h1></div></div><div className="container page-body" style={{ maxWidth: 760 }}>{inner}</div></>);
}
