import { Link } from 'react-router-dom';
import { api, fmtDate, inr } from '../api.js';
import { useAuth } from '../auth.jsx';
import { ErrorBox, PageLoad, PayBadge, StatusBadge, useDocTitle, useFetch, useIsMobile } from '../components/ui.jsx';
import { MobileHeader } from '../components/Layout.jsx';
import { RIDE, parkToday } from '../roles.js';

export default function VisitorDashboard() {
  useDocTitle('My dashboard');
  const { user } = useAuth(); const mobile = useIsMobile();
  const bookings = useFetch(() => api('/bookings'), []);
  const rides = useFetch(() => api('/attractions', { auth: false }), []);
  const all = bookings.data?.bookings || [];
  const upcoming = all.filter((b) => b.status !== 'CANCELLED' && b.visit_date >= parkToday() && !b.checked_in_at)
    .sort((a, b) => a.visit_date.localeCompare(b.visit_date));
  const next = upcoming[0];
  const list = rides.data?.attractions || [];

  const body = (<>
    <ErrorBox error={bookings.error || rides.error} />
    {bookings.loading ? <PageLoad /> : <>
      <div className="stat-grid">
        <div className="stat"><b>{upcoming.length}</b><span>Upcoming bookings</span></div>
        <div className="stat"><b>{all.filter((b) => b.checked_in_at).length}</b><span>Visits completed</span></div>
        <div className="stat"><b>{list.filter((r) => r.ride_status === 'OPEN').length}/{list.length}</b><span>Rides open now</span></div>
      </div>
      <div className="card" style={{ marginBottom: 24 }}><h3>Your next visit</h3>
        {next ? <><p><b>{fmtDate(next.visit_date)}</b> · {next.reference} · {inr(next.total_inr)}</p>
          <p><StatusBadge status={next.status} /> <PayBadge status={next.payment_status} /></p>
          <Link className="btn btn-primary" to={`/booking/${next.reference}`}>View booking</Link></>
          : <><p className="muted">Nothing booked yet.</p><Link className="btn btn-primary" to="/book">Book tickets</Link></>}
      </div>
    </>}
    <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap', marginBottom: 24 }}>
      <Link className="btn btn-dark" to="/book">Book tickets</Link><Link className="btn btn-ghost" to="/account/bookings">My bookings</Link>
      <Link className="btn btn-ghost" to="/account">Profile</Link><Link className="btn btn-ghost" to="/visit">Plan your visit</Link></div>
    <h2>Rides today</h2>
    <div className="ride-grid">{list.map((r) => <Link className="card ride" key={r.id} to={`/attractions/${r.slug}`}><div><b>{r.name}</b><div className="hint">{r.category_name}</div></div>
      <span className={`badge ${RIDE[r.ride_status][1]}`}>{RIDE[r.ride_status][0]}</span></Link>)}</div>
  </>);
  const title = `Hello, ${user.name.split(' ')[0]}`;
  return mobile ? (<><MobileHeader title={title} /><div className="m-pad">{body}</div></>)
    : (<><div className="page-hero"><div className="container"><div className="eyebrow">My dashboard</div><h1>{title}</h1></div></div><div className="container page-body">{body}</div></>);
}
