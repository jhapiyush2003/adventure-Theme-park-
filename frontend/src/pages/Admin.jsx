import { useState } from 'react';
import { NavLink, Outlet, Link } from 'react-router-dom';
import { api, fmtDate, inr } from '../api.js';
import { ErrorBox, PageLoad, PayBadge, StatusBadge, useDocTitle, useFetch } from '../components/ui.jsx';

export function AdminLayout() {
  useDocTitle('Admin');
  const L = [['/admin', 'Dashboard', true], ['/admin/bookings', 'Bookings'], ['/admin/attractions', 'Attractions'], ['/admin/tickets', 'Tickets'], ['/admin/customers', 'Customers'], ['/admin/users', 'Staff & roles'], ['/admin/food-orders', 'Food orders'], ['/admin/food', 'Food menu'], ['/admin/overview', 'Business overview'], ['/admin/revenue', 'Revenue'], ['/admin/expenses', 'Expenses'], ['/admin/maintenance', 'Ride maintenance costs'], ['/admin/profit-loss', 'Profit & loss'], ['/admin/incidents', 'Loss & incidents'], ['/admin/reports', 'Financial reports'], ['/admin/audit-log', 'Finance audit log'], ['/staff', 'Staff desk'], ['/maintenance', 'Maintenance']];
  return (<div className="admin"><nav className="admin-side" aria-label="Admin"><div className="brand" style={{ padding: '4px 14px 18px', display: 'block' }}>ADVENTURE <span>WORLD</span></div>
    {L.map(([to, l, end]) => <NavLink key={to} to={to} end={end}>{l}</NavLink>)}<Link to="/" style={{ marginTop: 20 }}>← Back to site</Link></nav>
    <main className="admin-main" id="main"><Outlet /></main></div>);
}

export function Dashboard() {
  const { data: s, error, loading } = useFetch(() => api('/admin/stats'), []);
  if (loading) return <PageLoad />; if (error) return <ErrorBox error={error} />;
  const B = s.bookings, P = s.payments;
  const T = ({ v, l, demo }) => <div className={`stat ${demo ? 'demo' : ''}`}><b>{v}</b><span>{l}</span></div>;
  return (<><h1>Dashboard</h1><p><Link className="btn btn-primary" to="/admin/finance">Open business intelligence &amp; financial dashboard →</Link></p>
    <div className="stat-grid"><T v={B.total} l="Total bookings" /><T v={B.confirmed} l="Confirmed" /><T v={B.pending} l="Pending" /><T v={B.cancelled} l="Cancelled" /><T v={B.cancellation_requests} l="Cancellation requests" /><T v={B.upcoming_visits} l="Upcoming visits" /><T v={s.customers} l="Customers" /><T v={s.attractions} l="Active attractions" /></div>
    <h2 style={{ fontSize: '1.7rem' }}>Recorded payments</h2>
    <div className="stat-grid"><T v={inr(P.real_online_payments_collected_inr)} l="Real online payments collected (this demo has no payment gateway)" />
      <T v={`${P.recorded_pay_at_park.bookings} · ${inr(P.recorded_pay_at_park.amount_inr)}`} l="Pay at park: reserved, due at the gate (not collected online)" /><T v={`${P.pending.bookings} · ${inr(P.pending.amount_inr)}`} l="Awaiting payment choice" /></div>
    <h2 style={{ fontSize: '1.7rem' }}>Simulated payments</h2><div className="alert alert-demo">{P.simulated.label}</div>
    <div className="stat-grid"><T demo v={`${P.simulated.success.bookings} · ${inr(P.simulated.success.amount_inr)}`} l="Simulated success (not revenue)" /><T demo v={`${P.simulated.failed.bookings} · ${inr(P.simulated.failed.amount_inr)}`} l="Simulated failed" /></div></>);
}

export function AdminBookings() {
  const [f, setF] = useState({ search: '', status: '', payment_status: '', payment_mode: '' }); const [page, setPage] = useState(1); const [tick, setTick] = useState(0);
  const qs = new URLSearchParams({ ...Object.fromEntries(Object.entries(f).filter(([, v]) => v)), page }).toString();
  const { data, error, loading } = useFetch(() => api(`/admin/bookings?${qs}`), [qs, tick]); const [err, setErr] = useState(null);
  const set = (k) => (e) => { setF({ ...f, [k]: e.target.value }); setPage(1); };
  async function setStatus(ref, status) { setErr(null); try { await api(`/admin/bookings/${ref}/status`, { method: 'PATCH', body: { status } }); setTick((t) => t + 1); } catch (e) { setErr(e); } }
  const NEXT = { PENDING: ['CONFIRMED', 'CANCELLED'], CONFIRMED: ['CANCELLED'], CANCELLATION_REQUESTED: ['CANCELLED', 'CONFIRMED'], CANCELLED: [] };
  const label = (cur, to) => (cur === 'CANCELLATION_REQUESTED' ? (to === 'CANCELLED' ? 'Approve cancel' : 'Reject request') : to === 'CONFIRMED' ? 'Confirm' : 'Cancel');
  return (<><h1>Bookings</h1><ErrorBox error={error || err} />
    <div className="toolbar"><input aria-label="Search" type="search" placeholder="Search reference, name, email" value={f.search} onChange={set('search')} />
      <select aria-label="Status" value={f.status} onChange={set('status')}><option value="">All statuses</option>{['PENDING', 'CONFIRMED', 'CANCELLATION_REQUESTED', 'CANCELLED'].map((s) => <option key={s}>{s}</option>)}</select>
      <select aria-label="Payment status" value={f.payment_status} onChange={set('payment_status')}><option value="">All payment states</option>{['PENDING', 'SIMULATED_SUCCESS', 'SIMULATED_FAILED', 'PAY_AT_PARK'].map((s) => <option key={s}>{s}</option>)}</select>
      <select aria-label="Payment mode" value={f.payment_mode} onChange={set('payment_mode')}><option value="">All modes</option>{['UPI', 'CREDIT_CARD', 'DEBIT_CARD', 'PAY_AT_PARK'].map((s) => <option key={s}>{s}</option>)}</select></div>
    {loading && !data ? <PageLoad /> : <div className="table-wrap"><table><thead><tr><th>Reference</th><th>Customer</th><th>Visit</th><th>Total</th><th>Status</th><th>Payment mode</th><th>Payment status</th><th>Actions</th></tr></thead><tbody>
      {data.bookings.map((b) => <tr key={b.reference}><td><b>{b.reference}</b></td><td>{b.customer.name}<div className="hint">{b.customer.email}</div></td><td>{fmtDate(b.visit_date)}</td><td>{inr(b.total_inr)}</td><td><StatusBadge status={b.status} /></td><td>{b.payment_mode_label || '—'}</td><td><PayBadge status={b.payment_status} /></td>
        <td style={{ display: 'flex', gap: 6 }}>{NEXT[b.status].map((to) => <button key={to} className={`btn btn-sm ${to === 'CANCELLED' ? 'btn-ghost' : 'btn-dark'}`} onClick={() => setStatus(b.reference, to)}>{label(b.status, to)}</button>)}</td></tr>)}
      {data.bookings.length === 0 && <tr><td colSpan="8" className="muted">No bookings match.</td></tr>}</tbody></table></div>}
    {data && <div style={{ display: 'flex', gap: 10, alignItems: 'center', marginTop: 14 }}><button className="btn btn-ghost btn-sm" disabled={page <= 1} onClick={() => setPage(page - 1)}>Previous</button><span className="muted">Page {data.page} · {data.total} total</span><button className="btn btn-ghost btn-sm" disabled={page * data.page_size >= data.total} onClick={() => setPage(page + 1)}>Next</button></div>}</>);
}

function Modal({ title, onClose, children }) { return <div className="modal-back" onClick={onClose}><div className="modal" role="dialog" aria-modal="true" aria-label={title} onClick={(e) => e.stopPropagation()}><h3>{title}</h3>{children}</div></div>; }
const Fld = ({ label, children }) => <div className="field"><label>{label}{children}</label></div>;

const EMPTY_A = { name: '', category_id: '', short_description: '', description: '', thrill_level: 3, duration_minutes: 5, min_height_cm: '', age_recommendation: '', accessibility: '', guidelines: '', image: 'hero', featured: false, is_active: true };
export function AdminAttractions() {
  const [tick, setTick] = useState(0); const [edit, setEdit] = useState(null); const [err, setErr] = useState(null);
  const { data, error, loading } = useFetch(() => api('/admin/attractions'), [tick]); const cats = useFetch(() => api('/categories', { auth: false }), [tick]);
  const [cname, setCname] = useState('');
  async function save(e) {
    e.preventDefault(); setErr(null); const a = edit; const body = { ...a, category_id: +a.category_id, thrill_level: +a.thrill_level, duration_minutes: +a.duration_minutes, min_height_cm: a.min_height_cm === '' || a.min_height_cm == null ? null : +a.min_height_cm };
    ['id', 'slug', 'created_at', 'category_name', 'category_slug'].forEach((k) => delete body[k]);
    try { await api(a.id ? `/admin/attractions/${a.id}` : '/admin/attractions', { method: a.id ? 'PUT' : 'POST', body }); setEdit(null); setTick((t) => t + 1); } catch (x) { setErr(x); }
  }
  async function del(a) { if (!window.confirm(`Delete ${a.name}? This cannot be undone.`)) return; try { await api(`/admin/attractions/${a.id}`, { method: 'DELETE' }); setTick((t) => t + 1); } catch (x) { setErr(x); } }
  async function addCat(e) { e.preventDefault(); try { await api('/admin/categories', { method: 'POST', body: { name: cname } }); setCname(''); setTick((t) => t + 1); } catch (x) { setErr(x); } }
  async function delCat(c) { if (!window.confirm(`Delete category ${c.name}?`)) return; try { await api(`/admin/categories/${c.id}`, { method: 'DELETE' }); setTick((t) => t + 1); } catch (x) { setErr(x); } }
  const up = (k) => (e) => setEdit({ ...edit, [k]: e.target.type === 'checkbox' ? e.target.checked : e.target.value });
  if (loading && !data) return <PageLoad />;
  return (<><h1>Attractions</h1><ErrorBox error={error || (!edit && err)} />
    <button className="btn btn-primary" style={{ marginBottom: 16 }} onClick={() => { setErr(null); setEdit({ ...EMPTY_A, category_id: cats.data?.categories?.[0]?.id || '' }); }}>Add attraction</button>
    <div className="table-wrap"><table><thead><tr><th>Name</th><th>Category</th><th>Thrill</th><th>Min height</th><th>Status</th><th /></tr></thead><tbody>
      {data?.attractions.map((a) => <tr key={a.id}><td><b>{a.name}</b></td><td>{a.category_name}</td><td>{a.thrill_level}/5</td><td>{a.min_height_cm ? `${a.min_height_cm} cm` : '—'}</td><td>{a.is_active ? <span className="badge badge-ok">Live</span> : <span className="badge">Hidden</span>}</td>
        <td style={{ display: 'flex', gap: 6 }}><button className="btn btn-ghost btn-sm" onClick={() => { setErr(null); setEdit({ ...a, min_height_cm: a.min_height_cm ?? '' }); }}>Edit</button><button className="btn btn-ghost btn-sm" onClick={() => del(a)}>Delete</button></td></tr>)}</tbody></table></div>
    <h2 style={{ fontSize: '1.6rem', marginTop: 36 }}>Categories</h2>
    <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', marginBottom: 12 }}>{cats.data?.categories.map((c) => <span key={c.id} className="chip">{c.name} ({c.attraction_count}) <button aria-label={`Delete ${c.name}`} onClick={() => delCat(c)} style={{ border: 0, background: 'none', cursor: 'pointer' }}>×</button></span>)}</div>
    <form onSubmit={addCat} style={{ display: 'flex', gap: 8, maxWidth: 420 }}><input aria-label="New category name" value={cname} onChange={(e) => setCname(e.target.value)} placeholder="New category" required minLength={2} /><button className="btn btn-dark">Add</button></form>
    {edit && <Modal title={edit.id ? 'Edit attraction' : 'Add attraction'} onClose={() => setEdit(null)}><form onSubmit={save}><ErrorBox error={err} />
      <Fld label="Name"><input value={edit.name} onChange={up('name')} required /></Fld>
      <Fld label="Category"><select value={edit.category_id} onChange={up('category_id')} required>{cats.data?.categories.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}</select></Fld>
      <Fld label="Short description"><input value={edit.short_description} onChange={up('short_description')} required /></Fld>
      <Fld label="Description"><textarea rows={4} value={edit.description} onChange={up('description')} required /></Fld>
      <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr 1fr', gap: 10 }}><Fld label="Thrill (1-5)"><input type="number" min="1" max="5" value={edit.thrill_level} onChange={up('thrill_level')} /></Fld><Fld label="Minutes"><input type="number" min="1" value={edit.duration_minutes} onChange={up('duration_minutes')} /></Fld><Fld label="Min height cm"><input type="number" min="50" max="220" value={edit.min_height_cm} onChange={up('min_height_cm')} placeholder="None" /></Fld></div>
      <Fld label="Age recommendation"><input value={edit.age_recommendation} onChange={up('age_recommendation')} required /></Fld><Fld label="Accessibility"><textarea rows={2} value={edit.accessibility} onChange={up('accessibility')} required /></Fld><Fld label="Visitor guidelines"><textarea rows={2} value={edit.guidelines} onChange={up('guidelines')} required /></Fld>
      <Fld label="Image key (file in /images)"><input value={edit.image} onChange={up('image')} pattern="[a-z0-9\-]+" /></Fld>
      <label style={{ display: 'block', padding: '6px 0' }}><input type="checkbox" style={{ width: 'auto', minHeight: 0 }} checked={edit.featured} onChange={up('featured')} /> Featured</label><label style={{ display: 'block', padding: '6px 0 16px' }}><input type="checkbox" style={{ width: 'auto', minHeight: 0 }} checked={edit.is_active} onChange={up('is_active')} /> Visible to visitors</label>
      <div style={{ display: 'flex', gap: 10 }}><button className="btn btn-primary">Save</button><button type="button" className="btn btn-ghost" onClick={() => setEdit(null)}>Cancel</button></div></form></Modal>}</>);
}

const EMPTY_T = { code: '', name: '', description: '', kind: 'special', price_inr: 0, applies_to: 'any', admits: 1, min_quantity: 1, daily_limit: '', is_active: true, sort_order: 0 };
export function AdminTickets() {
  const [tick, setTick] = useState(0); const [edit, setEdit] = useState(null); const [err, setErr] = useState(null);
  const { data, error, loading } = useFetch(() => api('/admin/ticket-types'), [tick]);
  async function save(e) {
    e.preventDefault(); setErr(null); const t = edit; const body = { ...t, price_inr: +t.price_inr, admits: +t.admits, min_quantity: +t.min_quantity, sort_order: +t.sort_order, daily_limit: t.daily_limit === '' || t.daily_limit == null ? null : +t.daily_limit }; delete body.id;
    try { await api(t.id ? `/admin/ticket-types/${t.id}` : '/admin/ticket-types', { method: t.id ? 'PUT' : 'POST', body }); setEdit(null); setTick((x) => x + 1); } catch (x) { setErr(x); }
  }
  async function del(t) { if (!window.confirm(`Delete ${t.name}?`)) return; try { await api(`/admin/ticket-types/${t.id}`, { method: 'DELETE' }); setTick((x) => x + 1); } catch (x) { setErr(x); } }
  const up = (k) => (e) => setEdit({ ...edit, [k]: e.target.type === 'checkbox' ? e.target.checked : e.target.value });
  if (loading && !data) return <PageLoad />;
  return (<><h1>Tickets and packages</h1><ErrorBox error={error || (!edit && err)} />
    <button className="btn btn-primary" style={{ marginBottom: 16 }} onClick={() => { setErr(null); setEdit({ ...EMPTY_T }); }}>Add ticket type</button>
    <div className="table-wrap"><table><thead><tr><th>Name</th><th>Kind</th><th>Price</th><th>Valid</th><th>Min qty</th><th>Daily limit</th><th>Status</th><th /></tr></thead><tbody>
      {data?.ticket_types.map((t) => <tr key={t.id}><td><b>{t.name}</b><div className="hint">{t.code}</div></td><td>{t.kind}</td><td>{inr(t.price_inr)}</td><td>{t.applies_to}</td><td>{t.min_quantity}</td><td>{t.daily_limit ?? 'Unlimited'}</td><td>{t.is_active ? <span className="badge badge-ok">On sale</span> : <span className="badge">Off</span>}</td>
        <td style={{ display: 'flex', gap: 6 }}><button className="btn btn-ghost btn-sm" onClick={() => { setErr(null); setEdit({ ...t, daily_limit: t.daily_limit ?? '' }); }}>Edit</button><button className="btn btn-ghost btn-sm" onClick={() => del(t)}>Delete</button></td></tr>)}</tbody></table></div>
    {edit && <Modal title={edit.id ? 'Edit ticket type' : 'Add ticket type'} onClose={() => setEdit(null)}><form onSubmit={save}><ErrorBox error={err} />
      <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 10 }}><Fld label="Code"><input value={edit.code} onChange={up('code')} required pattern="[A-Za-z0-9_]{2,40}" /></Fld><Fld label="Name"><input value={edit.name} onChange={up('name')} required /></Fld></div>
      <Fld label="Description"><input value={edit.description} onChange={up('description')} /></Fld>
      <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr 1fr', gap: 10 }}><Fld label="Kind"><select value={edit.kind} onChange={up('kind')}>{['adult', 'child', 'family', 'group', 'weekend', 'weekday', 'special'].map((k) => <option key={k}>{k}</option>)}</select></Fld><Fld label="Price (₹)"><input type="number" min="0" value={edit.price_inr} onChange={up('price_inr')} /></Fld><Fld label="Valid on"><select value={edit.applies_to} onChange={up('applies_to')}><option value="any">Any day</option><option value="weekday">Weekdays</option><option value="weekend">Weekends</option></select></Fld></div>
      <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr 1fr 1fr', gap: 10 }}><Fld label="Admits"><input type="number" min="1" value={edit.admits} onChange={up('admits')} /></Fld><Fld label="Min qty"><input type="number" min="1" value={edit.min_quantity} onChange={up('min_quantity')} /></Fld><Fld label="Daily limit"><input type="number" min="0" value={edit.daily_limit} onChange={up('daily_limit')} placeholder="None" /></Fld><Fld label="Order"><input type="number" min="0" value={edit.sort_order} onChange={up('sort_order')} /></Fld></div>
      <label style={{ display: 'block', padding: '6px 0 16px' }}><input type="checkbox" style={{ width: 'auto', minHeight: 0 }} checked={edit.is_active} onChange={up('is_active')} /> On sale</label>
      <div style={{ display: 'flex', gap: 10 }}><button className="btn btn-primary">Save</button><button type="button" className="btn btn-ghost" onClick={() => setEdit(null)}>Cancel</button></div></form></Modal>}</>);
}

export function AdminCustomers() {
  const [search, setSearch] = useState(''); const [tick, setTick] = useState(0); const [sel, setSel] = useState(null); const [err, setErr] = useState(null);
  const { data, error, loading } = useFetch(() => api(`/admin/customers${search ? `?search=${encodeURIComponent(search)}` : ''}`), [search, tick]);
  const detail = useFetch(() => (sel ? api(`/admin/customers/${sel}`) : Promise.resolve(null)), [sel, tick]);
  async function toggle(c) { setErr(null); try { await api(`/admin/customers/${c.id}`, { method: 'PATCH', body: { is_active: !c.is_active } }); setTick((t) => t + 1); } catch (x) { setErr(x); } }
  return (<><h1>Customers</h1><ErrorBox error={error || err} /><div className="toolbar"><input type="search" aria-label="Search customers" placeholder="Search name or email" value={search} onChange={(e) => setSearch(e.target.value)} /></div>
    {loading && !data ? <PageLoad /> : <div className="table-wrap"><table><thead><tr><th>Name</th><th>Email</th><th>Phone</th><th>Bookings</th><th>Joined</th><th>Account</th><th /></tr></thead><tbody>
      {data.customers.map((c) => <tr key={c.id}><td><b>{c.name}</b></td><td>{c.email}</td><td>{c.phone || '—'}</td><td>{c.booking_count}</td><td>{new Date(c.created_at).toLocaleDateString('en-IN')}</td><td>{c.is_active ? <span className="badge badge-ok">Active</span> : <span className="badge badge-bad">Disabled</span>}</td>
        <td style={{ display: 'flex', gap: 6 }}><button className="btn btn-ghost btn-sm" onClick={() => setSel(c.id)}>Bookings</button><button className="btn btn-ghost btn-sm" onClick={() => toggle(c)}>{c.is_active ? 'Disable' : 'Enable'}</button></td></tr>)}
      {data.customers.length === 0 && <tr><td colSpan="7" className="muted">No customers yet.</td></tr>}</tbody></table></div>}
    {sel && <Modal title={detail.data ? `${detail.data.customer.name}: booking history` : 'Loading…'} onClose={() => setSel(null)}>
      {detail.data?.bookings.length === 0 && <p className="muted">No bookings.</p>}{detail.data?.bookings.map((b) => <div className="sum-row" key={b.reference}><span><b>{b.reference}</b> · {fmtDate(b.visit_date)}</span><span><StatusBadge status={b.status} /> {inr(b.total_inr)}</span></div>)}
      <button className="btn btn-ghost" style={{ marginTop: 16 }} onClick={() => setSel(null)}>Close</button></Modal>}</>);
}
