import { useState } from 'react';
import { Link, Navigate, useLocation, useNavigate } from 'react-router-dom';
import { api } from '../api.js';
import { useAuth } from '../auth.jsx';
import { ErrorBox, useDocTitle, useIsMobile } from '../components/ui.jsx';
import { MobileHeader } from '../components/Layout.jsx';

export function RequireAuth({ children, admin, roles }) {
  const { user, ready } = useAuth(); const loc = useLocation();
  if (!ready) return <div className="page-load"><div className="spinner" /></div>;
  if (!user) return <Navigate to="/login" replace state={{ next: loc.pathname }} />;
  if (admin && user.role !== 'admin') return <Navigate to="/" replace />;
  if (roles && user.role !== 'admin' && !roles.includes(user.role)) return <Navigate to="/" replace />;
  return children;
}

function Field({ id, label, type = 'text', value, onChange, error, auto, ...rest }) {
  return (<div className="field"><label htmlFor={id}>{label}</label><input id={id} type={type} value={value} autoComplete={auto} onChange={(e) => onChange(e.target.value)} aria-invalid={!!error} {...rest} /><span className="err" role="alert">{error}</span></div>);
}

export function AuthPage({ mode }) {
  const isReg = mode === 'register'; useDocTitle(isReg ? 'Create account' : 'Sign in');
  const { signIn, register, user } = useAuth(); const nav = useNavigate(); const { state } = useLocation(); const mobile = useIsMobile();
  const [f, setF] = useState({ name: '', email: '', phone: '', password: '' }); const [err, setErr] = useState(null); const [busy, setBusy] = useState(false);
  const next = state?.next || '/account';
  if (user) return <Navigate to={next} replace />;
  const set = (k) => (v) => setF((p) => ({ ...p, [k]: v }));
  async function submit(e) {
    e.preventDefault(); setBusy(true); setErr(null);
    try { if (isReg) await register({ name: f.name.trim(), email: f.email.trim(), password: f.password, ...(f.phone.trim() ? { phone: f.phone.trim() } : {}) }); else await signIn(f.email.trim(), f.password); nav(next, { replace: true }); }
    catch (e2) { setErr(e2); } finally { setBusy(false); }
  }
  const fe = err?.details || {};
  const form = (
    <form className="card auth-card" onSubmit={submit} noValidate><h2>{isReg ? 'Create your account' : 'Welcome back'}</h2><ErrorBox error={err} />
      {isReg && <Field id="n" label="Full name" value={f.name} onChange={set('name')} error={fe.name} auto="name" />}
      <Field id="e" label="Email" type="email" value={f.email} onChange={set('email')} error={fe.email} auto="email" />
      {isReg && <Field id="p" label="Phone (optional)" type="tel" value={f.phone} onChange={set('phone')} error={fe.phone} auto="tel" />}
      <Field id="pw" label="Password" type="password" value={f.password} onChange={set('password')} error={fe.password} auto={isReg ? 'new-password' : 'current-password'} />
      {isReg && <p className="hint" style={{ marginTop: -8 }}>At least 8 characters.</p>}
      <button className="btn btn-primary btn-block" disabled={busy}>{busy ? 'Please wait…' : isReg ? 'Create account' : 'Sign in'}</button>
      <p className="center muted" style={{ marginTop: 16, marginBottom: 0 }}>{isReg ? 'Already registered?' : 'New here?'} <Link to={isReg ? '/login' : '/register'} state={state}><b>{isReg ? 'Sign in' : 'Create an account'}</b></Link></p>
    </form>);
  return mobile ? (<><MobileHeader title={isReg ? 'Create account' : 'Sign in'} /><div className="m-pad">{form}</div></>)
    : (<><div className="page-hero"><div className="container"><div className="eyebrow">Account</div><h1>{isReg ? 'Register' : 'Sign in'}</h1></div></div><div className="container page-body">{form}</div></>);
}

export function Account() {
  useDocTitle('Profile'); const { user, setUser, signOut, adoptSession } = useAuth(); const mobile = useIsMobile(); const nav = useNavigate();
  const [p, setP] = useState({ name: user?.name || '', phone: user?.phone || '' }); const [pm, setPm] = useState(null);
  const [pw, setPw] = useState({ current_password: '', new_password: '' }); const [pwm, setPwm] = useState(null);
  if (!user) return (<>{mobile && <MobileHeader title="Profile" />}<div className={mobile ? 'm-pad' : 'container page-body'}>
    <div className="card center"><h2>Welcome to Adventure World</h2><p className="muted">Sign in to see your bookings and manage your profile.</p>
      <Link className="btn btn-primary btn-block" to="/login" state={{ next: '/account' }}>Sign in</Link><p style={{ margin: '14px 0 0' }}><Link to="/register" state={{ next: '/account' }}><b>Create an account</b></Link></p></div></div></>);
  async function saveProfile(e) { e.preventDefault(); setPm(null); try { const r = await api('/auth/me', { method: 'PATCH', body: { name: p.name.trim(), phone: p.phone.trim() } }); setUser(r.user); setPm({ ok: 'Profile saved.' }); } catch (x) { setPm({ err: x }); } }
  async function savePw(e) { e.preventDefault(); setPwm(null); try { const r = await api('/auth/change-password', { method: 'POST', body: pw }); adoptSession(r); setPw({ current_password: '', new_password: '' }); setPwm({ ok: 'Password changed. Other devices have been signed out.' }); } catch (x) { setPwm({ err: x }); } }
  const body = (<div style={{ display: 'grid', gap: 20, maxWidth: 640 }}>
    <div className="card"><h3>{user.name}</h3><p className="muted" style={{ margin: 0 }}>{user.email}</p><div style={{ display: 'flex', gap: 10, marginTop: 16, flexWrap: 'wrap' }}>
      <Link className="btn btn-dark btn-sm" to="/dashboard">My dashboard</Link><Link className="btn btn-ghost btn-sm" to="/account/bookings">My bookings</Link><Link className="btn btn-ghost btn-sm" to="/account/food">My food orders</Link>{['staff', 'admin'].includes(user.role) && <Link className="btn btn-ghost btn-sm" to="/staff">Staff desk</Link>}{['staff', 'maintenance', 'admin'].includes(user.role) && <Link className="btn btn-ghost btn-sm" to="/maintenance">Maintenance</Link>}{user.role === 'admin' && <Link className="btn btn-ghost btn-sm" to="/admin">Admin dashboard</Link>}
      <button className="btn btn-ghost btn-sm" onClick={() => { signOut(); nav('/'); }}>Sign out</button></div></div>
    <form className="card" onSubmit={saveProfile}><h3>Profile</h3>{pm?.ok && <div className="alert alert-ok">{pm.ok}</div>}<ErrorBox error={pm?.err} />
      <Field id="an" label="Full name" value={p.name} onChange={(v) => setP({ ...p, name: v })} error={pm?.err?.details?.name} auto="name" /><Field id="ap" label="Phone" type="tel" value={p.phone} onChange={(v) => setP({ ...p, phone: v })} error={pm?.err?.details?.phone} auto="tel" />
      <button className="btn btn-primary">Save changes</button></form>
    <form className="card" onSubmit={savePw}><h3>Change password</h3>{pwm?.ok && <div className="alert alert-ok">{pwm.ok}</div>}<ErrorBox error={pwm?.err} />
      <Field id="cp" label="Current password" type="password" value={pw.current_password} onChange={(v) => setPw({ ...pw, current_password: v })} auto="current-password" />
      <Field id="np" label="New password (8+ characters)" type="password" value={pw.new_password} onChange={(v) => setPw({ ...pw, new_password: v })} error={pwm?.err?.details?.new_password} auto="new-password" />
      <button className="btn btn-primary">Update password</button></form></div>);
  return mobile ? (<><MobileHeader title="Profile" /><div className="m-pad">{body}</div></>)
    : (<><div className="page-hero"><div className="container"><div className="eyebrow">Account</div><h1>Your account</h1></div></div><div className="container page-body">{body}</div></>);
}
