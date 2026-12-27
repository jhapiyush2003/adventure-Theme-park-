import { useState } from 'react';
import { Link, NavLink, Outlet } from 'react-router-dom';
import { api, inr } from '../api.js';
import { useAuth } from '../auth.jsx';
import { ErrorBox, PageLoad, RideBadge, useDocTitle, useFetch } from '../components/ui.jsx';

function Modal({ title, onClose, children }) {
  return <div className="modal-back" onClick={onClose}><div className="modal" role="dialog" aria-modal="true" aria-label={title} onClick={(e) => e.stopPropagation()}><h3>{title}</h3>{children}</div></div>;
}
const timeOf = (s) => (s ? new Date(s).toLocaleTimeString('en-IN', { hour: '2-digit', minute: '2-digit' }) : '');
const dateTimeOf = (s) => new Date(s).toLocaleString('en-IN', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' });

/* ------------------------------- layout ------------------------------- */

export function OpsLayout() {
  useDocTitle('Park operations');
  const { user } = useAuth();
  const isStaff = user.role === 'staff' || user.role === 'admin';
  const links = [
    isStaff && ['/staff', 'Staff desk', true], isStaff && ['/staff/food', 'Food orders'], ['/staff/rides', 'Ride status'], ['/maintenance', 'Maintenance board'],
  ].filter(Boolean);
  return (<div className="admin ops"><nav className="admin-side" aria-label="Operations">
    <div className="brand" style={{ padding: '4px 14px 18px', display: 'block' }}>ADVENTURE <span>WORLD</span></div>
    {links.map(([to, l, end]) => <NavLink key={to} to={to} end={end}>{l}</NavLink>)}
    {user.role === 'admin' && <Link to="/admin" style={{ marginTop: 16 }}>Admin panel</Link>}
    <Link to="/">← Back to site</Link></nav>
    <main className="admin-main" id="main"><Outlet /></main></div>);
}

/* ------------------------------ staff desk ------------------------------ */

export function StaffDesk() {
  const [tick, setTick] = useState(0); const [search, setSearch] = useState(''); const [ref, setRef] = useState('');
  const [msg, setMsg] = useState(null); const [busy, setBusy] = useState(false);
  const ov = useFetch(() => api('/staff/overview'), [tick]);
  const ar = useFetch(() => api(`/staff/arrivals${search ? `?search=${encodeURIComponent(search)}` : ''}`), [search, tick]);

  async function checkIn(reference) {
    setMsg(null); setBusy(true);
    try { const r = await api(`/staff/bookings/${encodeURIComponent(reference.trim())}/check-in`, { method: 'POST' }); setMsg({ ok: `Checked in ${r.booking.customer_name}: ${r.booking.guests} guest${r.booking.guests === 1 ? '' : 's'}.` }); setRef(''); setTick((t) => t + 1); }
    catch (x) { setMsg({ err: x }); } finally { setBusy(false); }
  }
  const o = ov.data;
  const T = ({ v, l, warn }) => <div className={`stat ${warn ? 'demo' : ''}`}><b>{v}</b><span>{l}</span></div>;
  return (<><h1>Staff desk</h1>
    <ErrorBox error={ov.error} />
    {o && <div className="stat-grid">
      <T v={o.today.expected_guests} l="Guests expected today" />
      <T v={`${o.today.checked_in_guests}`} l="Guests checked in" />
      <T v={`${o.today.checked_in_bookings}/${o.today.bookings}`} l="Bookings arrived" />
      <T v={`${o.rides.OPEN}/${o.rides.OPEN + o.rides.DELAYED + o.rides.CLOSED + o.rides.MAINTENANCE}`} l="Rides open" />
      <T v={o.maintenance.open} l="Open maintenance jobs" warn={o.maintenance.urgent > 0} />
    </div>}

    <form className="card ops-scan" onSubmit={(e) => { e.preventDefault(); if (ref.trim()) checkIn(ref); }}>
      <h3 style={{ marginTop: 0 }}>Gate check-in</h3>
      {msg?.ok && <div className="alert alert-ok" role="status">{msg.ok}</div>}<ErrorBox error={msg?.err} />
      <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap' }}>
        <input aria-label="Booking reference" placeholder="Booking reference, e.g. AW-K7M2Q9XA" autoCapitalize="characters" autoComplete="off" value={ref} onChange={(e) => setRef(e.target.value)} style={{ flex: '1 1 240px', width: 'auto' }} />
        <button className="btn btn-primary" disabled={busy || !ref.trim()}>Check in</button>
      </div>
    </form>

    <h3>Today&apos;s arrivals {ar.data && <small className="muted">({ar.data.arrivals.length})</small>}</h3>
    <div className="toolbar"><input type="search" aria-label="Search arrivals" placeholder="Search name, phone or reference" value={search} onChange={(e) => setSearch(e.target.value)} /></div>
    <ErrorBox error={ar.error} />
    {ar.loading && !ar.data ? <PageLoad /> : <div className="table-wrap"><table><thead><tr><th>Reference</th><th>Guest</th><th>Phone</th><th>Guests</th><th>Payment</th><th>Status</th><th /></tr></thead><tbody>
      {ar.data?.arrivals.map((b) => <tr key={b.reference}><td><b>{b.reference}</b></td><td>{b.customer_name}</td><td>{b.customer_phone}</td><td>{b.guests}</td>
        <td>{b.payment_status === 'PAY_AT_PARK' ? `Pay at park ${inr(b.total_inr)}` : b.payment_status.replace('SIMULATED_', 'Demo ').toLowerCase()}</td>
        <td>{b.checked_in_at ? <span className="badge badge-ok">In at {timeOf(b.checked_in_at)}</span> : b.status === 'CONFIRMED' ? <span className="badge badge-info">Expected</span> : <span className="badge badge-warn">{b.status.toLowerCase()}</span>}</td>
        <td>{!b.checked_in_at && b.status === 'CONFIRMED' && <button className="btn btn-dark btn-sm" disabled={busy} onClick={() => checkIn(b.reference)}>Check in</button>}</td></tr>)}
      {ar.data?.arrivals.length === 0 && <tr><td colSpan="7" className="muted">No arrivals for today.</td></tr>}</tbody></table></div>}
  </>);
}

/* ----------------------------- ride control ----------------------------- */

export function RideControl() {
  const [tick, setTick] = useState(0); const [err, setErr] = useState(null); const [sel, setSel] = useState(null); const [note, setNote] = useState('');
  const { data, error, loading } = useFetch(() => api('/staff/rides'), [tick]);
  async function set(r, status, n) {
    setErr(null);
    try { await api(`/staff/rides/${r.id}/status`, { method: 'PATCH', body: { status, note: n || null } }); setSel(null); setNote(''); setTick((t) => t + 1); } catch (x) { setErr(x); }
  }
  return (<><h1>Ride status</h1><p className="muted">Changes show up for visitors immediately.</p>
    <ErrorBox error={error || err} />
    {loading && !data ? <PageLoad /> : <div className="ride-board wide">
      {data?.rides.map((r) => (<div key={r.id} className="ride-tile col">
        <div style={{ display: 'flex', justifyContent: 'space-between', gap: 8 }}><span><b>{r.name}</b><br /><small className="muted">{r.category_name}</small></span><RideBadge status={r.operating_status} /></div>
        {r.status_note && <small className="muted">{r.status_note}</small>}
        {r.open_tickets > 0 && <Link to="/maintenance" className="badge badge-warn" style={{ width: 'fit-content', textDecoration: 'none' }}>{r.open_tickets} open job{r.open_tickets > 1 ? 's' : ''}</Link>}
        <div className="seg" role="group" aria-label={`Set status for ${r.name}`}>
          {['OPEN', 'DELAYED', 'CLOSED'].map((s) => <button key={s} className={`chip ${r.operating_status === s ? 'on' : ''}`} aria-pressed={r.operating_status === s}
            onClick={() => (s === 'OPEN' ? set(r, s) : setSel({ r, s }))}>{s[0] + s.slice(1).toLowerCase()}</button>)}
        </div></div>))}
    </div>}
    {sel && <Modal title={`${sel.r.name}: mark ${sel.s.toLowerCase()}`} onClose={() => setSel(null)}>
      <div className="field"><label>Note for visitors (optional)<input value={note} maxLength={200} placeholder="e.g. Weather hold, back in 30 minutes" onChange={(e) => setNote(e.target.value)} /></label></div>
      <div style={{ display: 'flex', gap: 10 }}><button className="btn btn-primary" onClick={() => set(sel.r, sel.s, note)}>Confirm</button><button className="btn btn-ghost" onClick={() => setSel(null)}>Cancel</button></div></Modal>}
  </>);
}

/* --------------------------- maintenance board --------------------------- */

const COLS = [['OPEN', 'To do'], ['IN_PROGRESS', 'In progress'], ['BLOCKED', 'Blocked'], ['DONE', 'Done']];
const PRI = { LOW: 'badge-info', MEDIUM: '', HIGH: 'badge-warn', CRITICAL: 'badge-bad' };
const cap = (s) => s[0] + s.slice(1).toLowerCase();

function TicketForm({ rides, onSaved, onClose }) {
  const [f, setF] = useState({ title: '', description: '', priority: 'MEDIUM', target: '', area: '', closes_ride: false }); const [err, setErr] = useState(null);
  async function submit(e) {
    e.preventDefault(); setErr(null);
    const body = { title: f.title, description: f.description, priority: f.priority, closes_ride: !!(f.target && f.closes_ride) };
    if (f.target) body.attraction_id = Number(f.target); else body.area = f.area;
    try { await api('/maintenance/tickets', { method: 'POST', body }); onSaved(); } catch (x) { setErr(x); }
  }
  const d = err?.details || {};
  return (<Modal title="Report an issue" onClose={onClose}><form onSubmit={submit}><ErrorBox error={err} />
    <div className="field"><label>Title<input value={f.title} onChange={(e) => setF({ ...f, title: e.target.value })} maxLength={120} required />{d.title && <small className="err">{d.title}</small>}</label></div>
    <div className="field"><label>Ride<select value={f.target} onChange={(e) => setF({ ...f, target: e.target.value })}><option value="">Not a ride (enter an area)</option>{rides.map((r) => <option key={r.id} value={r.id}>{r.name}</option>)}</select></label></div>
    {!f.target && <div className="field"><label>Area<input value={f.area} placeholder="e.g. Food court, Main gate" onChange={(e) => setF({ ...f, area: e.target.value })} maxLength={80} />{d.area && <small className="err">{d.area}</small>}</label></div>}
    <div className="field"><label>Priority<select value={f.priority} onChange={(e) => setF({ ...f, priority: e.target.value })}>{['LOW', 'MEDIUM', 'HIGH', 'CRITICAL'].map((p) => <option key={p} value={p}>{cap(p)}</option>)}</select></label></div>
    <div className="field"><label>Details<textarea rows="3" value={f.description} onChange={(e) => setF({ ...f, description: e.target.value })} maxLength={2000} /></label></div>
    {f.target && <label className="check"><input type="checkbox" checked={f.closes_ride} onChange={(e) => setF({ ...f, closes_ride: e.target.checked })} /> Close this ride until the job is done</label>}
    <div style={{ display: 'flex', gap: 10, marginTop: 16 }}><button className="btn btn-primary">Create ticket</button><button type="button" className="btn btn-ghost" onClick={onClose}>Cancel</button></div></form></Modal>);
}

function TicketDetail({ id, team, onChanged, onClose }) {
  const [tick, setTick] = useState(0); const [note, setNote] = useState(''); const [err, setErr] = useState(null);
  const { data, loading } = useFetch(() => api(`/maintenance/tickets/${id}`), [id, tick]);
  const t = data?.ticket;
  async function patch(body) { setErr(null); try { await api(`/maintenance/tickets/${id}`, { method: 'PATCH', body }); setTick((x) => x + 1); onChanged(); } catch (x) { setErr(x); } }
  async function addNote(e) { e.preventDefault(); if (!note.trim()) return; setErr(null); try { await api(`/maintenance/tickets/${id}/notes`, { method: 'POST', body: { body: note } }); setNote(''); setTick((x) => x + 1); } catch (x) { setErr(x); } }
  return (<Modal title={t ? t.title : 'Loading…'} onClose={onClose}>
    {loading && !t ? <PageLoad /> : t && (<>
      <ErrorBox error={err} />
      <p style={{ marginTop: 0 }}><span className={`badge ${PRI[t.priority]}`}>{cap(t.priority)}</span> {t.attraction_name || t.area}{t.closes_ride && t.status !== 'DONE' && <> · <span className="badge badge-bad">Ride closed</span></>}</p>
      {t.description && <p>{t.description}</p>}
      <p className="muted"><small>Reported by {t.reported_by_name || 'unknown'} · {dateTimeOf(t.created_at)}</small></p>
      <div className="field"><label>Status<select value={t.status} onChange={(e) => patch({ status: e.target.value })}>{COLS.map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select></label></div>
      <div className="field"><label>Assigned to<select value={t.assigned_to || ''} onChange={(e) => patch({ assigned_to: e.target.value ? Number(e.target.value) : null })}><option value="">Unassigned</option>{team.map((u) => <option key={u.id} value={u.id}>{u.name} ({u.role})</option>)}</select></label></div>
      <div className="field"><label>Priority<select value={t.priority} onChange={(e) => patch({ priority: e.target.value })}>{['LOW', 'MEDIUM', 'HIGH', 'CRITICAL'].map((p) => <option key={p} value={p}>{cap(p)}</option>)}</select></label></div>
      <h4>Notes</h4>
      {data.notes.length === 0 && <p className="muted">No notes yet.</p>}
      {data.notes.map((n) => <div className="note" key={n.id}><small className="muted">{n.author || 'Someone'} · {dateTimeOf(n.created_at)}</small><div>{n.body}</div></div>)}
      <form onSubmit={addNote} style={{ display: 'flex', gap: 8, marginTop: 10 }}><input aria-label="Add a note" placeholder="Add a note" value={note} onChange={(e) => setNote(e.target.value)} maxLength={1000} style={{ flex: 1, width: 'auto' }} /><button className="btn btn-dark btn-sm">Add</button></form>
      <button className="btn btn-ghost" style={{ marginTop: 16 }} onClick={onClose}>Close</button></>)}
  </Modal>);
}

export function MaintenanceBoard() {
  const { user } = useAuth();
  const [tick, setTick] = useState(0); const [pri, setPri] = useState(''); const [mine, setMine] = useState(false);
  const [open, setOpen] = useState(null); const [creating, setCreating] = useState(false); const [err, setErr] = useState(null);
  const qs = new URLSearchParams({ ...(pri && { priority: pri }), ...(mine && { mine: 'true' }) }).toString();
  const { data, error, loading } = useFetch(() => api(`/maintenance/tickets${qs ? `?${qs}` : ''}`), [qs, tick]);
  const rides = useFetch(() => api('/staff/rides'), []); const team = useFetch(() => api('/maintenance/team'), []);
  const reload = () => setTick((t) => t + 1);
  async function move(t, status) { setErr(null); try { await api(`/maintenance/tickets/${t.id}`, { method: 'PATCH', body: { status } }); reload(); } catch (x) { setErr(x); } }
  const next = { OPEN: ['IN_PROGRESS', 'Start'], IN_PROGRESS: ['DONE', 'Done'], BLOCKED: ['IN_PROGRESS', 'Resume'] };

  return (<><div className="dash-head"><h1 style={{ margin: 0 }}>Maintenance board</h1><button className="btn btn-primary btn-sm" onClick={() => setCreating(true)}>+ Report issue</button></div>
    <ErrorBox error={error || err} />
    <div className="toolbar" style={{ marginTop: 16 }}>
      <select aria-label="Filter by priority" value={pri} onChange={(e) => setPri(e.target.value)}><option value="">All priorities</option>{['CRITICAL', 'HIGH', 'MEDIUM', 'LOW'].map((p) => <option key={p} value={p}>{cap(p)}</option>)}</select>
      <button className={`chip ${mine ? 'on' : ''}`} aria-pressed={mine} onClick={() => setMine(!mine)} style={{ flex: '0 0 auto' }}>Assigned to me</button>
    </div>
    {loading && !data ? <PageLoad /> : <div className="kanban">
      {COLS.map(([k, label]) => { const items = data?.tickets.filter((t) => t.status === k) || []; return (
        <section key={k} className="kcol" aria-label={label}><h3>{label} <span className="badge">{items.length}</span></h3>
          {items.map((t) => (<article key={t.id} className={`kcard p-${t.priority}`}>
            <button className="klink" onClick={() => setOpen(t.id)}><b>{t.title}</b></button>
            <div className="kmeta"><span className={`badge ${PRI[t.priority]}`}>{cap(t.priority)}</span> <small className="muted">{t.attraction_name || t.area}</small></div>
            {t.closes_ride && t.status !== 'DONE' && <small className="badge badge-bad">Ride closed</small>}
            <small className="muted">{t.assigned_to_name ? `👤 ${t.assigned_to_name}` : 'Unassigned'}</small>
            <div className="kact">
              {next[t.status] && <button className="btn btn-dark btn-sm" onClick={() => move(t, next[t.status][0])}>{next[t.status][1]}</button>}
              {(t.status === 'OPEN' || t.status === 'IN_PROGRESS') && <button className="btn btn-ghost btn-sm" onClick={() => move(t, 'BLOCKED')}>Blocked</button>}
              {t.status === 'DONE' && <button className="btn btn-ghost btn-sm" onClick={() => move(t, 'OPEN')}>Reopen</button>}
            </div></article>))}
          {items.length === 0 && <p className="muted kempty">Nothing here</p>}</section>); })}
    </div>}
    {creating && <TicketForm rides={rides.data?.rides || []} onClose={() => setCreating(false)} onSaved={() => { setCreating(false); reload(); }} />}
    {open && <TicketDetail id={open} team={team.data?.team || []} onChanged={reload} onClose={() => setOpen(null)} />}
    <p className="muted" style={{ marginTop: 20 }}><small>Signed in as {user.name} ({user.role}).</small></p></>);
}

/* ------------------------- admin: staff and roles ------------------------- */

export function AdminUsers() {
  const { user: me } = useAuth();
  const [search, setSearch] = useState(''); const [role, setRole] = useState(''); const [tick, setTick] = useState(0); const [err, setErr] = useState(null);
  const qs = new URLSearchParams({ ...(search && { search }), ...(role && { role }) }).toString();
  const { data, error, loading } = useFetch(() => api(`/admin/users${qs ? `?${qs}` : ''}`), [qs, tick]);
  async function patch(u, body) { setErr(null); try { await api(`/admin/users/${u.id}`, { method: 'PATCH', body }); setTick((t) => t + 1); } catch (x) { setErr(x); } }
  return (<><h1>Staff &amp; roles</h1><p className="muted">Customers register themselves. Search for a person here to make them staff or maintenance, or to switch an account off. Role changes sign that person out.</p>
    <ErrorBox error={error || err} />
    <div className="toolbar"><input type="search" aria-label="Search users" placeholder="Search name or email" value={search} onChange={(e) => setSearch(e.target.value)} />
      <select aria-label="Filter by role" value={role} onChange={(e) => setRole(e.target.value)}><option value="">All roles</option>{['admin', 'staff', 'maintenance', 'customer'].map((r) => <option key={r} value={r}>{cap(r)}</option>)}</select></div>
    {loading && !data ? <PageLoad /> : <div className="table-wrap"><table><thead><tr><th>Name</th><th>Email</th><th>Role</th><th>Account</th><th /></tr></thead><tbody>
      {data?.users.map((u) => { const self = u.id === me.id; return (<tr key={u.id}><td><b>{u.name}</b>{self && ' (you)'}</td><td>{u.email}</td>
        <td><select aria-label={`Role for ${u.name}`} value={u.role} disabled={self} onChange={(e) => patch(u, { role: e.target.value })}>{['customer', 'staff', 'maintenance', 'admin'].map((r) => <option key={r} value={r}>{cap(r)}</option>)}</select></td>
        <td>{u.is_active ? <span className="badge badge-ok">Active</span> : <span className="badge badge-bad">Disabled</span>}</td>
        <td>{!self && <button className="btn btn-ghost btn-sm" onClick={() => patch(u, { is_active: !u.is_active })}>{u.is_active ? 'Disable' : 'Enable'}</button>}</td></tr>); })}
      {data?.users.length === 0 && <tr><td colSpan="5" className="muted">No users found.</td></tr>}</tbody></table></div>}
  </>);
}
