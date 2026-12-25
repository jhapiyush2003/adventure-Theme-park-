import { useState } from 'react';
import { Link, useLocation, useParams } from 'react-router-dom';
import { api, fmtDate, inr } from '../api.js';
import { ErrorBox, PageLoad, PayBadge, Sheet, StatusBadge, useDocTitle, useFetch, useIsMobile } from '../components/ui.jsx';
import { MobileHeader } from '../components/Layout.jsx';
import { parkToday } from '../roles.js';
import { DEMO_BANNER } from './Payment.jsx';

export function BookingDetail() {
  const { reference } = useParams(); const { state } = useLocation(); const mobile = useIsMobile();
  const [tick, setTick] = useState(0);
  const { data, error: loadErr, loading } = useFetch(() => api(`/bookings/${reference}`), [reference, tick]);
  const [sheet, setSheet] = useState(false); const [reason, setReason] = useState(''); const [error, setError] = useState(null); const [busy, setBusy] = useState(false);
  useDocTitle(`Booking ${reference}`);
  if (loading && !data) return <PageLoad />;
  if (loadErr) return <div className="container page-body"><ErrorBox error={loadErr} /><Link className="btn btn-ghost" to="/account/bookings">My bookings</Link></div>;
  const b = data.booking; const p = b.payment;
  const cancellable = ['PENDING', 'CONFIRMED'].includes(b.status) && !b.checked_in_at;
  async function cancel() {
    setBusy(true); setError(null);
    try { await api(`/bookings/${reference}/cancel-request`, { method: 'POST', body: reason.trim() ? { reason: reason.trim() } : {} }); setSheet(false); setTick((t) => t + 1); }
    catch (e) { setError(e); } finally { setBusy(false); }
  }
  const cancelForm = (<><ErrorBox error={error} /><div className="field"><label htmlFor="rs">Reason (optional)</label><textarea id="rs" rows={3} maxLength={500} value={reason} onChange={(e) => setReason(e.target.value)} /></div>
      <div style={{ display: 'flex', gap: 10 }}><button className="btn btn-danger" onClick={cancel} disabled={busy}>{busy ? 'Sending…' : b.status === 'PENDING' ? 'Cancel booking' : 'Send request'}</button><button className="btn btn-ghost" onClick={() => setSheet(false)}>Keep booking</button></div></>);
  const body = (<>
    {state?.fresh && b.status === 'CONFIRMED' && <div className="confirm-hero"><div className="eyebrow">Booking confirmed</div><h2>Thank you, {b.customer.name.split(' ')[0]}.</h2></div>}
    <div className="center" style={{ marginBottom: 12 }}><div className="muted">Booking reference</div><div className="ref">{b.reference}</div><div><StatusBadge status={b.status} /> <PayBadge status={b.payment_status} /></div></div>
    {p.demo && <div className="alert alert-demo">{DEMO_BANNER} This is a booking confirmation only. It is not proof that any money was collected.</div>}
    <div className="card" style={{ marginBottom: 16 }}><h3>{p.headline}</h3><p style={{ margin: 0 }}>{p.detail}</p>
      {b.status === 'PENDING' && <div style={{ marginTop: 16 }}><Link className="btn btn-primary" to={`/booking/${b.reference}/pay`}>{b.payment_status === 'SIMULATED_FAILED' ? 'Try payment again' : 'Choose payment mode'}</Link></div>}</div>
    <div className="card" style={{ marginBottom: 16 }}><h3>Visit</h3><p style={{ margin: '0 0 12px' }}><b>{fmtDate(b.visit_date)}</b><br />{b.customer.name} · {b.customer.email} · {b.customer.phone}</p>
      {b.items.map((i) => <div className="sum-row" key={i.name}><span>{i.quantity} × {i.name}</span><span>{inr(i.line_total_inr)}</span></div>)}
      <div className="sum-row sum-total"><span>Total</span><span>{inr(b.total_inr)}</span></div>
      {b.payment_mode_label && <p className="hint" style={{ marginTop: 10 }}>Payment mode: {b.payment_mode_label}</p>}</div>
    {p.receipt && <div className="receipt" style={{ marginBottom: 16 }}><b>{p.receipt.label}</b><p style={{ margin: '8px 0 0', fontSize: '.9rem' }}>Reference {p.receipt.booking_reference} · {inr(p.receipt.amount_inr)} · {p.receipt.mode.replace('_', ' ')} · {p.receipt.outcome === 'SIMULATED_SUCCESS' ? 'Simulated success' : 'Simulated failure'}<br />Simulation only. No transaction took place.</p></div>}
    {b.status === 'CANCELLATION_REQUESTED' && <div className="alert alert-ok">Your cancellation request has been sent. We will confirm it shortly.</div>}
    <div style={{ display: 'flex', gap: 12, flexWrap: 'wrap' }}><button className="btn btn-ghost" onClick={() => window.print()}>Print</button>
      {cancellable && b.visit_date >= parkToday() && <button className="btn btn-ghost" onClick={() => setSheet(true)}>{b.status === 'PENDING' ? 'Cancel booking' : 'Request cancellation'}</button>}
      <Link className="btn btn-dark" to="/account/bookings">All bookings</Link></div>
    {mobile ? <Sheet open={sheet} onClose={() => setSheet(false)} title="Cancel this booking?">{cancelForm}</Sheet>
      : sheet && <div className="modal-back" onClick={() => setSheet(false)}><div className="modal" role="dialog" aria-modal="true" aria-label="Cancel booking" onClick={(e) => e.stopPropagation()}><h3>Cancel this booking?</h3>{cancelForm}</div></div>}
  </>);
  return mobile ? (<><MobileHeader title="Booking" back="/account/bookings" /><div className="m-pad">{body}</div></>)
    : (<><div className="page-hero"><div className="container"><div className="eyebrow">Booking</div><h1>{b.status === 'CONFIRMED' ? 'Your booking' : 'Booking details'}</h1></div></div><div className="container page-body" style={{ maxWidth: 760 }}>{body}</div></>);
}

export function MyBookings() {
  useDocTitle('My bookings'); const mobile = useIsMobile();
  const { data, error, loading } = useFetch(() => api('/bookings'), []);
  const list = data?.bookings || [];
  const rows = list.map((b) => (
    <Link key={b.reference} to={`/booking/${b.reference}`} className="card" style={{ display: 'block', textDecoration: 'none', marginBottom: 12, padding: 18 }}>
      <div style={{ display: 'flex', justifyContent: 'space-between', gap: 8, flexWrap: 'wrap' }}><b>{b.reference}</b><span><StatusBadge status={b.status} /> <PayBadge status={b.payment_status} /></span></div>
      <div className="muted" style={{ marginTop: 6 }}>{fmtDate(b.visit_date)} · {b.items.reduce((s, i) => s + i.quantity, 0)} tickets · <b style={{ color: 'var(--ink)' }}>{inr(b.total_inr)}</b></div></Link>));
  const content = (<><ErrorBox error={error} />{loading && !data ? <PageLoad /> : list.length === 0 && !error ? <div className="card center"><p>You have no bookings yet.</p><Link className="btn btn-primary" to="/book">Book tickets</Link></div> : rows}</>);
  return mobile ? (<><MobileHeader title="My Bookings" /><div className="m-pad">{content}</div></>)
    : (<><div className="page-hero"><div className="container"><div className="eyebrow">Account</div><h1>My bookings</h1></div></div><div className="container page-body" style={{ maxWidth: 860 }}>{content}</div></>);
}
