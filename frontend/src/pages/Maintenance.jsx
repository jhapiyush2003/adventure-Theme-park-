import { useState } from 'react';
import { api } from '../api.js';
import { useAuth } from '../auth.jsx';
import { ErrorBox, PageLoad, useDocTitle, useFetch } from '../components/ui.jsx';

const COLUMNS = [['OPEN', 'To do'], ['IN_PROGRESS', 'In progress'], ['RESOLVED', 'Done (last 14 days)']];
const PRIORITIES = { CRITICAL: 'badge-bad', HIGH: 'badge-warn', MEDIUM: 'badge-info', LOW: '' };
const EMPTY = { attraction_id: '', title: '', details: '', priority: 'MEDIUM', closes_ride: false };

export default function MaintenanceBoard() {
  useDocTitle('Maintenance board');
  const { user } = useAuth(); const engineer = user.role !== 'staff';
  const [tick, setTick] = useState(0); const [form, setForm] = useState(EMPTY); const [err, setErr] = useState(null); const [busy, setBusy] = useState(false);
  const board = useFetch(() => api('/ops/tickets'), [tick]);
  const rides = useFetch(() => api('/ops/rides'), [tick]);
  const reload = () => setTick((t) => t + 1);
  const up = (k) => (e) => setForm({ ...form, [k]: e.target.type === 'checkbox' ? e.target.checked : e.target.value });

  async function report(e) {
    e.preventDefault(); setErr(null); setBusy(true);
    try { await api('/ops/tickets', { method: 'POST', body: { ...form, attraction_id: form.attraction_id ? +form.attraction_id : null } }); setForm(EMPTY); reload(); }
    catch (x) { setErr(x); } finally { setBusy(false); }
  }
  async function change(id, body) { setErr(null); try { await api(`/ops/tickets/${id}`, { method: 'PATCH', body }); } catch (x) { setErr(x); } reload(); }
  function resolve(t) {
    const note = window.prompt('What was done to fix it?');
    if (note !== null) change(t.id, { status: 'RESOLVED', resolution: note.trim() });
  }

  return (<><h1>Maintenance board</h1>
    <ErrorBox error={err || board.error || rides.error} />
    <form className="card" onSubmit={report} style={{ marginBottom: 24 }}><h3>Report a problem</h3>
      <div className="form-row">
        <div className="field"><label htmlFor="mr">Ride</label><select id="mr" value={form.attraction_id} onChange={up('attraction_id')}><option value="">General park area</option>{rides.data?.rides.map((r) => <option key={r.id} value={r.id}>{r.name}</option>)}</select></div>
        <div className="field"><label htmlFor="mt">Problem</label><input id="mt" value={form.title} onChange={up('title')} required minLength={3} maxLength={120} /></div>
        <div className="field"><label htmlFor="mp">Priority</label><select id="mp" value={form.priority} onChange={up('priority')}>{Object.keys(PRIORITIES).reverse().map((p) => <option key={p}>{p}</option>)}</select></div>
      </div>
      <div className="field"><label htmlFor="md">Details</label><textarea id="md" rows={2} value={form.details} onChange={up('details')} maxLength={2000} /></div>
      <label style={{ display: 'block', marginBottom: 12 }}><input type="checkbox" style={{ width: 'auto', minHeight: 0 }} checked={form.closes_ride} onChange={up('closes_ride')} disabled={!form.attraction_id} /> Close this ride until the job is done</label>
      <button className="btn btn-primary" disabled={busy}>Add to board</button>
    </form>
    {board.loading && !board.data ? <PageLoad /> : <div className="board">{COLUMNS.map(([status, label]) => {
      const list = board.data?.tickets.filter((t) => t.status === status) || [];
      return (<section className="column" key={status} aria-label={label}><h3>{label} ({list.length})</h3>
        {list.map((t) => <article className="card job" key={t.id}>
          <div><span className={`badge ${PRIORITIES[t.priority]}`}>{t.priority}</span> {t.closes_ride && status !== 'RESOLVED' && <span className="badge badge-bad">Ride closed</span>}</div>
          <b>{t.title}</b><div className="hint">{t.attraction_name || 'General park area'} · reported by {t.reported_by_name}</div>
          {t.details && <p>{t.details}</p>}{t.resolution && <p><i>Fix: {t.resolution}</i></p>}
          {engineer ? <>
            <select aria-label={`Assign ${t.title}`} value={t.assigned_to || ''} onChange={(e) => change(t.id, { assigned_to: e.target.value ? +e.target.value : null })}>
              <option value="">Unassigned</option>{board.data.assignees.map((a) => <option key={a.id} value={a.id}>{a.name}</option>)}</select>
            <div className="job-actions">
              {status === 'OPEN' && <button className="btn btn-dark btn-sm" onClick={() => change(t.id, { status: 'IN_PROGRESS' })}>Start</button>}
              {status !== 'RESOLVED' && <button className="btn btn-primary btn-sm" onClick={() => resolve(t)}>Resolve</button>}
              {status !== 'OPEN' && <button className="btn btn-ghost btn-sm" onClick={() => change(t.id, { status: 'OPEN' })}>Move to to-do</button>}
            </div></> : <div className="hint">{t.assigned_to_name ? `Assigned to ${t.assigned_to_name}` : 'Unassigned'}</div>}
        </article>)}
        {list.length === 0 && <p className="muted">Nothing here.</p>}</section>);
    })}</div>}
  </>);
}
