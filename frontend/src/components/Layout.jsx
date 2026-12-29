import { createContext, useContext, useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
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


const MenuCtx = createContext(() => {});
const useMenu = () => useContext(MenuCtx);
const HERO_PAGES = ['/', '/explore', '/visit', '/dining'];

function MenuDrawer({ open, onClose }) {
  const { user, signOut } = useAuth(); const { pathname, hash } = useLocation(); const nav = useNavigate(); const closeRef = useRef(null);
  useEffect(() => {
    if (!open) return undefined;
    const k = (e) => e.key === 'Escape' && onClose();
    window.addEventListener('keydown', k); document.body.style.overflow = 'hidden'; closeRef.current?.focus();
    return () => { window.removeEventListener('keydown', k); document.body.style.overflow = ''; };
  }, [open, onClose]);
  useEffect(() => { onClose(); }, [pathname]); // eslint-disable-line react-hooks/exhaustive-deps
  const on = (to) => (to === '/' ? pathname === '/' : pathname === to.split('#')[0] || pathname.startsWith(`${to}/`));
  const links = [['/', 'Home'], ['/attractions', 'Attractions'], ['/visit', 'Plan your visit'], ['/dining', 'Food and dining'], ['/visit#events', 'Events'], ['/book', 'Tickets'],
    ...(user ? [['/dashboard', 'Dashboard'], ['/account/bookings', 'My bookings'], ['/account/food', 'My food orders']] : [])];
  const ops = user && (user.role === 'admin' ? ['/admin', 'Admin panel'] : user.role === 'staff' ? ['/staff', 'Staff desk'] : user.role === 'maintenance' ? ['/maintenance', 'Maintenance'] : null);
  return createPortal(
    <div className={`m-drawer-wrap ${open ? 'open' : ''}`} aria-hidden={!open}>
      <div className="m-drawer-back" onClick={onClose} />
      <aside className="m-drawer" role="dialog" aria-modal="true" aria-label="Menu" inert={!open ? '' : undefined}>
        <div className="m-drawer-top"><span className="brand">ADVENTURE <span>WORLD</span></span>
          <button ref={closeRef} className="m-icon-btn" onClick={onClose} aria-label="Close menu"><Icon n="close" /></button></div>
        <nav aria-label="Menu">{links.map(([to, label], i) => (
          <Link key={to} to={to} style={{ '--i': i }} className={on(to) && !(to === '/visit' && hash === '#events') && !(to === '/visit#events' && hash !== '#events') ? 'active' : ''}
            aria-current={on(to) ? 'page' : undefined}>{label}</Link>))}
          {ops && <Link to={ops[0]} style={{ '--i': links.length }}>{ops[1]}</Link>}</nav>
        <div className="m-drawer-foot">{user ? <><span>{user.name}</span><button className="btn btn-light btn-sm" onClick={() => { signOut(); onClose(); nav('/'); }}>Sign out</button></>
          : <><Link className="btn btn-light" to="/login">Sign in</Link><Link className="btn btn-primary" to="/register">Create account</Link></>}</div>
      </aside>
    </div>, document.body);
}

function MobileTopBar() {
  const { user } = useAuth(); const openMenu = useMenu();
  const [solid, setSolid] = useState(false);
  useEffect(() => { const h = () => setSolid(window.scrollY > 24); h(); window.addEventListener('scroll', h, { passive: true }); return () => window.removeEventListener('scroll', h); }, []);
  return (<header className={`m-topbar ${solid ? 'solid' : ''}`}>
    <Link to="/" className="brand" aria-label="Adventure World home">ADVENTURE <span>WORLD</span></Link>
    <div className="m-topbar-actions">
      <Link to={user ? '/account' : '/login'} className="m-icon-btn" aria-label={user ? 'Your account' : 'Sign in'}><Icon n="user" /></Link>
      <button className="m-icon-btn" onClick={openMenu} aria-label="Open menu"><Icon n="menu" /></button>
    </div>
  </header>);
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
  const [menu, setMenu] = useState(false);
  const closeMenu = () => setMenu(false);
  const heroPage = HERO_PAGES.includes(pathname);
  return (
    <MenuCtx.Provider value={() => setMenu(true)}>
    <div className="m-shell mobile">
      <a className="skip" href="#main">Skip to content</a>
      {heroPage && <MobileTopBar />}
      <MenuDrawer open={menu} onClose={closeMenu} />
      <main id="main" key={pathname} className="m-screen"><Outlet /></main>
      <nav className="m-tabbar" aria-label="Main">
        {TABS.map(([to, label, icon, exact]) => (
          <Link key={to} to={to} className={`m-tab ${isActive(to, exact) ? 'active' : ''}`} aria-current={isActive(to, exact) ? 'page' : undefined}>
            <Icon n={icon} /><span>{label}</span>
          </Link>
        ))}
      </nav>
    </div>
    </MenuCtx.Provider>
  );
}

export function MobileHeader({ title, back }) {
  const nav = useNavigate(); const openMenu = useMenu();
  return (
    <header className="m-header">
      {back && <button className="back" onClick={() => (back === true ? nav(-1) : nav(back))} aria-label="Go back"><Icon n="back" /></button>}
      <h1>{title}</h1>
      <button className="m-icon-btn" onClick={openMenu} aria-label="Open menu"><Icon n="menu" /></button>
    </header>
  );
}
