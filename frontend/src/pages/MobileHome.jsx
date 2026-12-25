import { Link } from 'react-router-dom';
import { api } from '../api.js';
import Img from '../components/Img.jsx';
import { Icon, Thrill, useDocTitle, useFetch } from '../components/ui.jsx';
import { MobileHeader } from '../components/Layout.jsx';
import { DINING, EVENTS, VISIT, ZONES, CONTACT } from '../content.js';

export function MobileHome() {
  useDocTitle('');
  const { data } = useFetch(() => api('/attractions?featured=true', { auth: false }), []);
  return (<>
    <section className="m-hero" style={{ paddingTop: 'calc(24px + var(--sat))' }}>
      <Img name="hero" eager /><div><div className="eyebrow" style={{ color: 'var(--brass-2)' }}>Open daily 10:00 to 18:00</div>
        <h1>Your adventure starts here.</h1><Link className="btn btn-primary btn-block" to="/book">Book tickets</Link></div>
    </section>
    <div className="m-pad">
      <div className="m-quick"><Link to="/book"><Icon n="ticket" />Tickets</Link><Link to="/attractions"><Icon n="ride" />Attractions</Link><Link to="/explore"><Icon n="compass" />Park zones</Link><Link to="/account/bookings"><Icon n="user" />My bookings</Link></div>
      <h2 className="m-h">Featured</h2>
      <div className="m-scroll">{(data?.attractions || []).map((a) => (
        <Link key={a.id} to={`/attractions/${a.slug}`} className="attr-card"><Img name={a.image} alt={a.name} /><div className="body"><h3>{a.name}</h3><Thrill level={a.thrill_level} /></div></Link>))}</div>
      <h2 className="m-h">Contact and support</h2><p className="muted">{CONTACT.email}<br />{CONTACT.phone}</p>
    </div>
  </>);
}

export function Explore() {
  useDocTitle('Explore');
  return (<><MobileHeader title="Explore" /><div className="m-pad">
    <h2 className="m-h" style={{ marginTop: 0 }}>Park zones</h2>
    <div className="m-list">{ZONES.map((z) => <Link key={z.slug} className="m-row" to={`/attractions?category=${z.slug}`}><Img name={z.img} /><div><h3>{z.name}</h3><div className="muted" style={{ fontSize: '.85rem' }}>{z.blurb}</div></div></Link>)}</div>
    <h2 className="m-h">Food and dining</h2>{DINING.map((d) => <p key={d.name}><b>{d.name}.</b> <span className="muted">{d.text}</span></p>)}
    <h2 className="m-h">Events and experiences</h2>{EVENTS.map((d) => <p key={d.name}><b>{d.name}.</b> <span className="muted">{d.text}</span></p>)}
    <h2 className="m-h">Visitor information</h2>{VISIT.map((v) => <p key={v.h}><b>{v.h}.</b> <span className="muted">{v.t}</span></p>)}
  </div></>);
}

export function Visit() {
  useDocTitle('Plan your visit');
  return (<><div className="page-hero"><div className="container"><div className="eyebrow">Visitor information</div><h1>Plan your visit</h1></div></div>
    <div className="container page-body"><div className="grid grid-2">{VISIT.map((v) => <div className="card" key={v.h}><h3>{v.h}</h3><p className="muted" style={{ margin: 0 }}>{v.t}</p></div>)}</div>
      <h2 style={{ marginTop: 56 }}>Dining</h2><div className="grid grid-3">{DINING.map((d) => <div className="card" key={d.name}><h3>{d.name}</h3><p className="muted" style={{ margin: 0 }}>{d.text}</p></div>)}</div>
      <h2 style={{ marginTop: 56 }}>Events</h2><div className="grid grid-3">{EVENTS.map((d) => <div className="card" key={d.name}><h3>{d.name}</h3><p className="muted" style={{ margin: 0 }}>{d.text}</p></div>)}</div></div></>);
}
