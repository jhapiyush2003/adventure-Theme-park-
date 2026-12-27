import { lazy, Suspense, useEffect, useState } from 'react';
import { Link, Navigate, Route, Routes } from 'react-router-dom';
import { useAuth } from './auth.jsx';
import { DesktopLayout, MobileLayout } from './components/Layout.jsx';
import { PageLoad, useDocTitle, useIsMobile } from './components/ui.jsx';
import Home from './pages/Home.jsx';
import { MobileHome, Explore, Visit } from './pages/MobileHome.jsx';
import Attractions, { AttractionDetail } from './pages/Attractions.jsx';
import { Account, AuthPage, RequireAuth } from './pages/Account.jsx';

// Heavier, less-visited routes are split into their own chunks.
const Book = lazy(() => import('./pages/Book.jsx'));
const Payment = lazy(() => import('./pages/Payment.jsx'));
const BookingViews = lazy(() => import('./pages/BookingView.jsx').then((m) => ({ default: m.BookingDetail })));
const MyBookings = lazy(() => import('./pages/BookingView.jsx').then((m) => ({ default: m.MyBookings })));
const VisitorDashboard = lazy(() => import('./pages/Dashboard.jsx'));
const Dining = lazy(() => import('./pages/Dining.jsx'));
const MyFoodOrders = lazy(() => import('./pages/FoodOrders.jsx').then((m) => ({ default: m.MyFoodOrders })));
const FoodDesk = lazy(() => import('./pages/FoodOrders.jsx').then((m) => ({ default: m.FoodDesk })));
const AdminFood = lazy(() => import('./pages/FoodOrders.jsx').then((m) => ({ default: m.AdminFood })));
const O = (n) => lazy(() => import('./pages/Ops.jsx').then((m) => ({ default: m[n] })));
const OpsLayout = O('OpsLayout'), StaffDesk = O('StaffDesk'), RideControl = O('RideControl'), MaintenanceBoard = O('MaintenanceBoard'), AdminUsers = O('AdminUsers');
const A = (n) => lazy(() => import('./pages/Admin.jsx').then((m) => ({ default: m[n] })));
const AdminLayout = A('AdminLayout'), Dashboard = A('Dashboard'), AdminBookings = A('AdminBookings'), AdminAttractions = A('AdminAttractions'), AdminTickets = A('AdminTickets'), AdminCustomers = A('AdminCustomers');
const F = (n) => lazy(() => import('./pages/AdminFinance.jsx').then((m) => ({ default: m[n] })));
const FinanceOverview = F('FinanceOverview'), FinanceRevenue = F('FinanceRevenue'), FinanceExpenses = F('FinanceExpenses'), FinanceProfitLoss = F('FinanceProfitLoss'), FinanceMaintenance = F('FinanceMaintenance'), FinanceIncidents = F('FinanceIncidents'), FinanceReports = F('FinanceReports'), FinanceAuditLog = F('FinanceAuditLog');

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


// Gives every table cell its column name so tables can turn into stacked cards on phones (CSS reads data-label).
function useTableLabels() {
  useEffect(() => {
    const label = () => document.querySelectorAll('.table-wrap table').forEach((t) => {
      const heads = [...t.querySelectorAll('thead th')].map((h) => h.textContent.trim());
      t.querySelectorAll('tbody tr').forEach((r) => [...r.children].forEach((c, i) => { const v = heads[i] || ''; if (c.dataset.label !== v) c.dataset.label = v; }));
    });
    label();
    const mo = new MutationObserver(label);
    mo.observe(document.getElementById('root') || document.body, { childList: true, subtree: true });
    return () => mo.disconnect();
  }, []);
}

export default function App() {
  const { ready } = useAuth();
  useTableLabels();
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
          <Route path="dining" element={<Dining />} />
          <Route path="account/food" element={<RequireAuth><MyFoodOrders /></RequireAuth>} />
          <Route path="login" element={<AuthPage mode="login" />} />
          <Route path="register" element={<AuthPage mode="register" />} />
          <Route path="account" element={<Account />} />
          <Route path="dashboard" element={<RequireAuth><VisitorDashboard /></RequireAuth>} />
          <Route path="account/bookings" element={<RequireAuth><MyBookings /></RequireAuth>} />
          <Route path="booking/:reference" element={<RequireAuth><BookingViews /></RequireAuth>} />
          <Route path="booking/:reference/pay" element={<RequireAuth><Payment /></RequireAuth>} />
          <Route path="*" element={<NotFound />} />
        </Route>
        <Route element={<RequireAuth roles={['staff', 'maintenance']}><OpsLayout /></RequireAuth>}>
          <Route path="staff" element={<RequireAuth roles={['staff']}><StaffDesk /></RequireAuth>} />
          <Route path="staff/rides" element={<RideControl />} />
          <Route path="staff/food" element={<RequireAuth roles={['staff']}><FoodDesk /></RequireAuth>} />
          <Route path="maintenance" element={<MaintenanceBoard />} />
        </Route>
        <Route path="admin" element={<RequireAuth admin><AdminLayout /></RequireAuth>}>
          <Route index element={<Dashboard />} /><Route path="bookings" element={<AdminBookings />} /><Route path="attractions" element={<AdminAttractions />} />
          <Route path="tickets" element={<AdminTickets />} /><Route path="customers" element={<AdminCustomers />} /><Route path="users" element={<AdminUsers />} /><Route path="food" element={<AdminFood />} /><Route path="food-orders" element={<FoodDesk />} />
          {/* Finance area: backend also enforces the admin role on every /api/admin/finance call */}
          <Route path="overview" element={<FinanceOverview />} /><Route path="finance" element={<FinanceOverview />} /><Route path="revenue" element={<FinanceRevenue />} />
          <Route path="expenses" element={<FinanceExpenses />} /><Route path="maintenance" element={<FinanceMaintenance />} /><Route path="profit-loss" element={<FinanceProfitLoss />} />
          <Route path="reports" element={<FinanceReports />} /><Route path="incidents" element={<FinanceIncidents />} /><Route path="audit-log" element={<FinanceAuditLog />} />
          {['revenue', 'expenses', 'maintenance', 'profit-loss', 'reports', 'incidents', 'audit-log'].map((x) => <Route key={x} path={`finance/${x}`} element={<Navigate to={`/admin/${x}`} replace />} />)}
        </Route>
      </Routes>
    </Suspense>
  </>);
}
