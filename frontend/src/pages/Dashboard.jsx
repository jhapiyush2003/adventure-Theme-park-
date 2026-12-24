import { useState } from 'react';
import { Link } from 'react-router-dom';
import { api, fmtDate, inr } from '../api.js';
import { useAuth } from '../auth.jsx';
import { MobileHeader } from '../components/Layout.jsx';
import { ErrorBox, PageLoad, RideBadge, StatusBadge, useDocTitle, useFetch, useIsMobile } from '../components/ui.jsx';

function Countdown({ n }) {
  if (n === 0) return <b>Today</b>;
  if (n === 1) return <b>Tomorrow</b>;
  return <b>{n} days to go</b>;
}

/** Visitor dashboard: next visit, upcoming bookings and the live ride board. */
export default function VisitorDashboard() {
  useDocTitle('My dashboard');
  const { user } = useAuth(); const mobile = useIsMobile();
  const { data: d, error, loading } = useFetch(() => api('/me/dashboard'), []);
  const [filter, setFilter] = useState('all');

  const body = loading ? <PageLoad /> : error ? <ErrorBox error={error} /> : (() => {
    const rides = d.rides.filter((r) => filter === 'all' || (filter === 'open' ? r.operating_status === 'OPEN' : r.operating_status !== 'OPEN'));
    const nv = d.next_visit;
    return (<div className="dash">
      <section className={`card dash-next ${nv ? '' : 'empty'}`} aria-label="Next visit">
        {nv ? (<>
          <div className="eyebrow">Your next visit</div>
          <h2>{fmtDate(nv.visit_date)}</h2>
          <p className="muted" style={{ margin: '0 0 12px' }}><Countdown n={nv.days_until} /> · {nv.guests} {nv.guests === 1 ? 'guest' : 'guests'} · Ref <b>{nv.reference}</b></p>
          <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap', alignItems: 'center' }}>
            <StatusBadge status={nv.status} />
            {nv.status === 'PENDING' ? <Link className="btn btn-primary btn-sm" to={`/booking/${nv.reference}/pay`}>Complete payment</Link>
              : <Link className="btn btn-dark btn-sm" to={`/booking/${nv.reference}`}>View ticket</Link>}
          </div>
        </>) : (<>
          <div className="eyebrow">No visit planned</div>
          <h2>Ready for your next adventure?</h2>
          <p className="muted">Pick a date and book your tickets. Payments here are demo only.</p>
          <Link className="btn btn-primary btn-sm" to="/book">Book tickets</Link>
        </>)}
      </section>

      <div className="stat-grid dash-stats">
        <div className="stat"><b>{d.stats.total_bookings}</b><span>Total bookings</span></div>
        <div className="stat"><b>{d.upcoming.length}</b><span>Upcoming visits</span></div>
        <div className="stat"><b>{d.stats.completed_visits}</b><span>Visits completed</span></div>
        <div className="stat"><b>{d.ride_summary.open}/{d.ride_summary.total}</b><span>Rides open now</span></div>
      </div>

      {d.needs_payment > 0 && <div className="alert alert-warn" role="status">You have {d.needs_payment} booking{d.needs_payment > 1 ? 's' : ''} waiting for payment. <Link to="/account/bookings"><b>Review</b></Link></div>}

      <section aria-label="Upcoming bookings">
        <h3>Upcoming bookings</h3>
        {d.upcoming.length === 0 ? <p className="muted">Nothing booked yet.</p> : d.upcoming.map((b) => (
          <Link key={b.reference} to={`/booking/${b.reference}`} className="sum-row dash-row">
            <span><b>{fmtDate(b.visit_date)}</b><br /><small className="muted">{b.reference} · {b.guests} guests</small></span>
            <span><StatusBadge status={b.status} /> <b>{inr(b.total_inr)}</b></span>
          </Link>))}
        <Link className="btn btn-ghost btn-sm" style={{ marginTop: 12 }} to="/account/bookings">All bookings</Link>
      </section>

      <section aria-label="Live ride status">
        <div className="dash-head"><h3>Live ride status</h3>
          <div className="chips" role="group" aria-label="Filter rides">
            {[['all', 'All'], ['open', 'Open'], ['other', 'Not open']].map(([k, l]) => <button key={k} className={`chip ${filter === k ? 'on' : ''}`} aria-pressed={filter === k} onClick={() => setFilter(k)}>{l}</button>)}
          </div></div>
        <div className="ride-board">
          {rides.map((r) => (
            <Link key={r.slug} to={`/attractions/${r.slug}`} className="ride-tile">
              <span><b>{r.name}</b><br /><small className="muted">{r.category_name}</small></span>
              <span style={{ textAlign: 'right' }}><RideBadge status={r.operating_status} />{r.status_note && <small className="muted" style={{ display: 'block', marginTop: 4 }}>{r.status_note}</small>}</span>
            </Link>))}
          {rides.length === 0 && <p className="muted">No rides match.</p>}
        </div>
      </section>
    </div>);
  })();

  return mobile ? (<><MobileHeader title="Dashboard" /><div className="m-pad">{body}</div></>)
    : (<><div className="page-hero"><div className="container"><div className="eyebrow">Dashboard</div><h1>Welcome back, {user.name.split(' ')[0]}</h1></div></div><div className="container page-body">{body}</div></>);
}
