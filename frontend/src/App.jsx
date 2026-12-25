import { lazy, Suspense, useEffect, useState } from 'react';
import { Link, Route, Routes } from 'react-router-dom';
import { useAuth } from './auth.jsx';
import { DesktopLayout, MobileLayout } from './components/Layout.jsx';
import { PageLoad, useDocTitle, useIsMobile } from './components/ui.jsx';
import Home from './pages/Home.jsx';
import { MobileHome, Explore, Visit } from './pages/MobileHome.jsx';
import Attractions, { AttractionDetail } from './pages/Attractions.jsx';
import { Account, AuthPage, RequireAuth } from './pages/Account.jsx';
import PanelLayout from './components/Panel.jsx';
import VisitorDashboard from './pages/Visitor.jsx';

// Heavier, less-visited routes are split into their own chunks.
const Book = lazy(() => import('./pages/Book.jsx'));
const Payment = lazy(() => import('./pages/Payment.jsx'));
const BookingViews = lazy(() => import('./pages/BookingView.jsx').then((m) => ({ default: m.BookingDetail })));
const MyBookings = lazy(() => import('./pages/BookingView.jsx').then((m) => ({ default: m.MyBookings })));
const A = (n) => lazy(() => import('./pages/Admin.jsx').then((m) => ({ default: m[n] })));
const StaffDashboard = lazy(() => import('./pages/Staff.jsx'));
const MaintenanceBoard = lazy(() => import('./pages/Maintenance.jsx'));
const AdminTeam = lazy(() => import('./pages/Team.jsx'));
const Dashboard = A('Dashboard'), AdminBookings = A('AdminBookings'), AdminAttractions = A('AdminAttractions'), AdminTickets = A('AdminTickets'), AdminCustomers = A('AdminCustomers');

function Shell() { return useIsMobile() ? <MobileLayout /> : <DesktopLayout />; }
function HomeSwitch() { return useIsMobile() ? <MobileHome /> : <Home />; }
function NotFound() {
  useDocTitle('Page not found');
  return <div className="container page-body center"><h1>Page not found</h1><p className="muted">That page does not exist.</p><Link className="btn btn-primary" to="/">Back to home</Link></div>;
}

const isStandalone = () => window.matchMedia('(display-mode: standalone)').matches || window.navigator.standalone === true;
const isIOS = () => /iphone|ipad|ipod/i.test(navigator.userAgent) && !window.MSStream;
const dismissed = () => { try { return localStorage.getItem('aw_install_dismissed') === '1'; } catch { return false; } };

function InstallBanner() {
  const mobile = useIsMobile(); const [evt, setEvt] = useState(null); const [hide, setHide] = useState(dismissed());
  useEffect(() => { const h = (e) => { e.preventDefault(); setEvt(e); }; window.addEventListener('beforeinstallprompt', h); return () => window.removeEventListener('beforeinstallprompt', h); }, []);
  if (!mobile || hide || isStandalone()) return null;
  const close = () => { setHide(true); try { localStorage.setItem('aw_install_dismissed', '1'); } catch { /* ignore */ } };
  if (evt) return <div className="install-banner" role="region" aria-label="Install app"><span>Install Adventure World on your device.</span><span style={{ display: 'flex', gap: 8 }}><button className="btn btn-primary btn-sm" onClick={async () => { evt.prompt(); await evt.userChoice; setEvt(null); close(); }}>Install</button><button className="btn btn-light btn-sm" onClick={close}>Not now</button></span></div>;
  if (isIOS()) return <div className="install-banner" role="region" aria-label="Install app"><span>Install: tap the Share button, then “Add to Home Screen”.</span><button className="btn btn-light btn-sm" onClick={close}>Got it</button></div>;
  return null;
}

export default function App() {
  const { ready } = useAuth();
  const [minSplash, setMinSplash] = useState(() => isStandalone());
  useEffect(() => { if (minSplash) { const t = setTimeout(() => setMinSplash(false), 900); return () => clearTimeout(t); } }, [minSplash]);
  if (!ready || minSplash) return <div className="splash" role="status" aria-label="Loading"><div><span className="brand">ADVENTURE <span>WORLD</span></span><div className="spinner" style={{ margin: '0 auto' }} /></div></div>;
  return (<>
    <InstallBanner />
    <Suspense fallback={<PageLoad />}>
      <Routes>
        <Route element={<Shell />}>
          <Route index element={<HomeSwitch />} />
          <Route path="explore" element={<Explore />} />
          <Route path="visit" element={<Visit />} />
          <Route path="attractions" element={<Attractions />} />
          <Route path="attractions/:slug" element={<AttractionDetail />} />
          <Route path="book" element={<Book />} />
          <Route path="login" element={<AuthPage mode="login" />} />
          <Route path="register" element={<AuthPage mode="register" />} />
          <Route path="dashboard" element={<RequireAuth><VisitorDashboard /></RequireAuth>} />
          <Route path="account" element={<Account />} />
          <Route path="account/bookings" element={<RequireAuth><MyBookings /></RequireAuth>} />
          <Route path="booking/:reference" element={<RequireAuth><BookingViews /></RequireAuth>} />
          <Route path="booking/:reference/pay" element={<RequireAuth><Payment /></RequireAuth>} />
          <Route path="*" element={<NotFound />} />
        </Route>
        <Route path="admin" element={<RequireAuth roles={['admin']}><PanelLayout /></RequireAuth>}>
          <Route index element={<Dashboard />} /><Route path="bookings" element={<AdminBookings />} /><Route path="attractions" element={<AdminAttractions />} />
          <Route path="tickets" element={<AdminTickets />} /><Route path="customers" element={<AdminCustomers />} /><Route path="team" element={<AdminTeam />} />
        </Route>
        <Route path="staff" element={<RequireAuth roles={['admin', 'staff']}><PanelLayout /></RequireAuth>}><Route index element={<StaffDashboard />} /></Route>
        <Route path="maintenance" element={<RequireAuth roles={['admin', 'staff', 'maintenance']}><PanelLayout /></RequireAuth>}><Route index element={<MaintenanceBoard />} /></Route>
      </Routes>
    </Suspense>
  </>);
}
