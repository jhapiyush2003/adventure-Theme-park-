import { useState } from 'react';
import { api, fmtDate, inr } from '../api.js';
import { ErrorBox, PageLoad, PayBadge, StatusBadge, useDocTitle, useFetch } from '../components/ui.jsx';
import { RIDE, parkToday } from '../roles.js';

export default function StaffDashboard() {
  useDocTitle('Staff dashboard');
  const [date, setDate] = useState(parkToday()); const [search, setSearch] = useState('');
  const [tick, setTick] = useState(0); const [err, setErr] = useState(null); const [busy, setBusy] = useState('');
  const qs = new URLSearchParams(search.trim() ? { search: search.trim() } : date ? { date } : {}).toString();
  const arrivals = useFetch(() => api(`/ops/arrivals?${qs}`), [qs, tick]);
  const rides = useFetch(() => api('/ops/rides'), [tick]);
  const act = async (key, fn) => { setErr(null); setBusy(key); try { await fn(); } catch (e) { setErr(e); } finally { setBusy(''); setTick((t) => t + 1); } };

  function checkIn(b) {
    const due = b.payment_status === 'PAY_AT_PARK';
    if (due && !window.confirm(`Have you collected ${inr(b.total_inr)} from ${b.customer.name}?`)) return;
    act(b.reference, () => api(`/ops/bookings/${b.reference}/check-in`, { method: 'POST', body: due ? { payment_collected: true } : {} }));
  }
  const setRide = (r, status) => act(`r${r.id}`, () => api(`/ops/rides/${r.id}`, { method: 'PATCH', body: { status } }));
  const d = arrivals.data;

  return (<><h1>Staff dashboard</h1>
    <ErrorBox error={err || arrivals.error || rides.error} />
    {d && <div className="stat-grid">
      <div className="stat"><b>{d.summary.expected}</b><span>Bookings on {fmtDate(d.date)}</span></div>
      <div className="stat"><b>{d.summary.checked_in}</b><span>Checked in</span></div>
      <div className="stat"><b>{d.summary.expected - d.summary.checked_in}</b><span>Still to arrive</span></div>
      <div className="stat"><b>{inr(d.summary.collected_at_gate_inr)}</b><span>Recorded as collected at the gate</span></div>
    </div>}
    <h2>Gate check-in</h2>
    <div className="toolbar">
      <input type="search" aria-label="Find booking" placeholder="Find by reference, name or phone" value={search} onChange={(e) => setSearch(e.target.value)} />
      <input type="date" aria-label="Visit date" value={date} onChange={(e) => setDate(e.target.value)} />
    </div>
    {arrivals.loading && !d ? <PageLoad /> : <div className="table-wrap"><table><thead><tr><th>Reference</th><th>Guest</th><th>Visit</th><th>Tickets</th><th>Amount</th><th>Status</th><th>Gate</th></tr></thead><tbody>
      {d?.bookings.map((b) => <tr key={b.reference}><td><b>{b.reference}</b></td><td>{b.customer.name}<div className="hint">{b.customer.phone}</div></td><td>{fmtDate(b.visit_date)}</td>
        <td>{b.items.map((i) => <div key={i.name}>{i.quantity} × {i.name}</div>)}</td>
        <td>{inr(b.total_inr)}<div><PayBadge status={b.payment_status} /></div></td><td><StatusBadge status={b.status} /></td>
        <td>{b.checked_in_at ? <span className="badge badge-ok">Checked in</span>
          : b.status === 'CONFIRMED' && b.visit_date === d.today ? <button className="btn btn-primary btn-sm" disabled={busy === b.reference} onClick={() => checkIn(b)}>{b.payment_status === 'PAY_AT_PARK' ? 'Collect and check in' : 'Check in'}</button>
            : <span className="muted">{b.status === 'CONFIRMED' ? 'Not today' : 'Not allowed'}</span>}</td></tr>)}
      {d?.bookings.length === 0 && <tr><td colSpan="7" className="muted">No bookings found.</td></tr>}</tbody></table></div>}

    <h2 style={{ marginTop: 36 }}>Ride status</h2>
    <p className="muted">A ride under maintenance reopens when its job is resolved on the maintenance board.</p>
    {rides.loading && !rides.data ? <PageLoad /> : <div className="ride-grid">{rides.data?.rides.map((r) => (
      <div className="card ride" key={r.id}><div><b>{r.name}</b><div className="hint">{r.category_name}</div></div>
        <span className={`badge ${RIDE[r.ride_status][1]}`}>{RIDE[r.ride_status][0]}</span>
        {r.ride_status !== 'MAINTENANCE' && <button className="btn btn-ghost btn-sm" disabled={busy === `r${r.id}`} onClick={() => setRide(r, r.ride_status === 'OPEN' ? 'CLOSED' : 'OPEN')}>{r.ride_status === 'OPEN' ? 'Close ride' : 'Reopen'}</button>}
      </div>))}</div>}
  </>);
}
