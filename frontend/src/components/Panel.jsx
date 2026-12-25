import { Link, NavLink, Outlet, useNavigate } from 'react-router-dom';
import { useAuth } from '../auth.jsx';
import { useDocTitle } from './ui.jsx';

const LINKS = [
  ['/admin', 'Overview', ['admin'], true], ['/admin/bookings', 'Bookings', ['admin']], ['/admin/attractions', 'Attractions', ['admin']],
  ['/admin/tickets', 'Tickets', ['admin']], ['/admin/customers', 'Customers', ['admin']], ['/admin/team', 'Team', ['admin']],
  ['/staff', 'Staff desk', ['admin', 'staff']], ['/maintenance', 'Maintenance', ['admin', 'staff', 'maintenance']],
];

export default function PanelLayout() {
  const { user, signOut } = useAuth(); const nav = useNavigate();
  useDocTitle('Park operations');
  return (<div className="admin"><nav className="admin-side" aria-label="Panel">
    <div className="brand" style={{ padding: '4px 14px 18px', display: 'block' }}>ADVENTURE <span>WORLD</span></div>
    {LINKS.filter(([, , roles]) => roles.includes(user.role)).map(([to, label, , end]) => <NavLink key={to} to={to} end={end}>{label}</NavLink>)}
    <Link to="/" style={{ marginTop: 20 }}>← Back to site</Link>
    <a href="/" onClick={(e) => { e.preventDefault(); signOut(); nav('/login'); }}>Sign out</a>
  </nav><main className="admin-main" id="main"><Outlet /></main></div>);
}
