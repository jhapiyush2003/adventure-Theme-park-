import { useEffect, useState } from 'react';
import { Link, NavLink, Outlet, useLocation, useNavigate } from 'react-router-dom';
import { useAuth } from '../auth.jsx';
import { Icon } from './ui.jsx';
import { CONTACT } from '../content.js';

export function DesktopLayout() {
  const { user, signOut } = useAuth(); const { pathname } = useLocation(); const nav = useNavigate();
  const [scrolled, setScrolled] = useState(false);
  const home = pathname === '/';
  useEffect(() => { const h = () => setScrolled(window.scrollY > 40); h(); window.addEventListener('scroll', h, { passive: true }); return () => window.removeEventListener('scroll', h); }, []);
  const [open, setOpen] = useState(false);
  useEffect(() => setOpen(false), [pathname]);
  return (<>
    <a className="skip" href="#main">Skip to content</a>
    <header className={`site-header ${home ? 'transparent' : ''} ${scrolled ? 'scrolled' : ''}`}>
      <div className="container nav">
        <Link to="/" className="brand">ADVENTURE <span>WORLD</span></Link>
        <nav className="nav-links" aria-label="Main">
          <NavLink to="/attractions">Attractions</NavLink><NavLink to="/visit">Plan your visit</NavLink><NavLink to="/dining">Dining</NavLink><NavLink to="/book">Tickets</NavLink>
          {user && <NavLink to="/dashboard">Dashboard</NavLink>}{user && <NavLink to="/account/bookings">My bookings</NavLink>}
          {['staff', 'maintenance'].includes(user?.role) && <NavLink to={user.role === 'staff' ? '/staff' : '/maintenance'}>Operations</NavLink>}{user?.role === 'admin' && <NavLink to="/admin">Admin</NavLink>}
        </nav>
        <div className="nav-actions">
          {user ? (<><Link className="btn btn-light btn-sm" to="/account">{user.name.split(' ')[0]}</Link><button className="btn btn-light btn-sm" onClick={() => { signOut(); nav('/'); }}>Sign out</button></>)
            : (<><Link className="btn btn-light btn-sm" to="/login">Sign in</Link><Link className="btn btn-primary btn-sm" to="/book">Book tickets</Link></>)}
        </div>
      </div>
    </header>
    <main id="main" key={pathname} className="page-in"><Outlet /></main>
    <footer className="site-footer" id="contact">
      <div className="container">
        <div className="footer-grid">
          <div><div className="brand">ADVENTURE <span>WORLD</span></div><p style={{ marginTop: 12 }}>A demonstration theme park booking platform. Payments in this project are simulated.</p></div>
          <div><h4>Explore</h4><Link to="/attractions">All attractions</Link><Link to="/attractions?category=water-world">Water World</Link><Link to="/attractions?category=extreme-adventure">Extreme Adventure</Link></div>
          <div><h4>Visit</h4><Link to="/book">Tickets</Link><Link to="/visit">Visitor information</Link><Link to="/dining">Food and dining</Link><Link to="/account/bookings">My bookings</Link></div>
          <div><h4>Contact</h4><a href={`mailto:${CONTACT.email}`}>{CONTACT.email}</a><a href={`tel:${CONTACT.phone.replace(/\s/g, '')}`}>{CONTACT.phone}</a><span style={{ fontSize: '.92rem' }}>{CONTACT.address}</span></div>
        </div>
        <div className="footer-base"><span>© {new Date().getFullYear()} Adventure World. Demonstration project.</span><span>DEMO MODE: no real money is charged.</span></div>
      </div>
    </footer>
  </>);
}

const TABS = [
  ['/', 'Home', 'home', true], ['/explore', 'Explore', 'compass'], ['/book', 'Tickets', 'ticket'],
  ['/dining', 'Dining', 'food'], ['/account', 'Account', 'user', true],
];
export function MobileLayout() {
  const { pathname } = useLocation();
  const activeFor = (to, exact) => (exact ? pathname === to : pathname === to || pathname.startsWith(`${to}/`));
  // /account/bookings belongs to the bookings tab, not Profile.
  const isActive = (to, exact) => (to === '/account' ? pathname === '/account' || pathname.startsWith('/account/') || pathname === '/dashboard' || pathname.startsWith('/booking/') : activeFor(to, exact));
  useEffect(() => { window.scrollTo(0, 0); }, [pathname]);
  return (
    <div className="m-shell mobile">
      <main id="main" key={pathname} className="m-screen"><Outlet /></main>
      <nav className="m-tabbar" aria-label="Main">
        {TABS.map(([to, label, icon, exact]) => (
          <Link key={to} to={to} className={`m-tab ${isActive(to, exact) ? 'active' : ''}`} aria-current={isActive(to, exact) ? 'page' : undefined}>
            <Icon n={icon} /><span>{label}</span>
          </Link>
        ))}
      </nav>
    </div>
  );
}

export function MobileHeader({ title, back }) {
  const nav = useNavigate();
  return (
    <header className="m-header">
      {back && <button className="back" onClick={() => (back === true ? nav(-1) : nav(back))} aria-label="Go back"><Icon n="back" /></button>}
      <h1>{title}</h1>
    </header>
  );
}
