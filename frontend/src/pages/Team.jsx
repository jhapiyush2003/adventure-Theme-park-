import { useState } from 'react';
import { api } from '../api.js';
import { ErrorBox, PageLoad, useDocTitle, useFetch } from '../components/ui.jsx';

const EMPTY = { name: '', email: '', password: '', role: 'staff' };

export default function AdminTeam() {
  useDocTitle('Team');
  const [tick, setTick] = useState(0); const [f, setF] = useState(EMPTY); const [err, setErr] = useState(null);
  const { data, error, loading } = useFetch(() => api('/admin/team'), [tick]);
  const up = (k) => (e) => setF({ ...f, [k]: e.target.value });
  async function add(e) { e.preventDefault(); setErr(null); try { await api('/admin/team', { method: 'POST', body: f }); setF(EMPTY); setTick((t) => t + 1); } catch (x) { setErr(x); } }
  async function change(m, body) { setErr(null); try { await api(`/admin/team/${m.id}`, { method: 'PATCH', body }); setTick((t) => t + 1); } catch (x) { setErr(x); } }
  return (<><h1>Team</h1><ErrorBox error={error || err} />
    <form className="card" onSubmit={add} style={{ marginBottom: 24 }}><h3>Add a team member</h3>
      <div className="form-row">
        <div className="field"><label htmlFor="tn">Name</label><input id="tn" value={f.name} onChange={up('name')} required minLength={2} /></div>
        <div className="field"><label htmlFor="te">Email</label><input id="te" type="email" value={f.email} onChange={up('email')} required /></div>
        <div className="field"><label htmlFor="tp">Temporary password (12+)</label><input id="tp" type="password" autoComplete="new-password" value={f.password} onChange={up('password')} required minLength={12} maxLength={72} /></div>
        <div className="field"><label htmlFor="tr">Role</label><select id="tr" value={f.role} onChange={up('role')}><option value="staff">Staff</option><option value="maintenance">Maintenance</option></select></div>
      </div>
      {err?.details && <p className="err" role="alert">{Object.values(err.details).join(' ')}</p>}
      <button className="btn btn-primary">Create account</button></form>
    {loading && !data ? <PageLoad /> : <div className="table-wrap"><table><thead><tr><th>Name</th><th>Email</th><th>Role</th><th>Account</th><th /></tr></thead><tbody>
      {data?.members.map((m) => <tr key={m.id}><td><b>{m.name}</b></td><td>{m.email}</td>
        <td>{m.role === 'admin' ? 'Admin' : <select aria-label={`Role of ${m.name}`} value={m.role} onChange={(e) => change(m, { role: e.target.value })}><option value="staff">Staff</option><option value="maintenance">Maintenance</option></select>}</td>
        <td>{m.is_active ? <span className="badge badge-ok">Active</span> : <span className="badge badge-bad">Disabled</span>}</td>
        <td>{m.role !== 'admin' && <button className="btn btn-ghost btn-sm" onClick={() => change(m, { is_active: !m.is_active })}>{m.is_active ? 'Disable' : 'Enable'}</button>}</td></tr>)}
    </tbody></table></div>}</>);
}
