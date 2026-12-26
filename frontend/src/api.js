// Production always uses same-origin /api (Vercel proxies it to Render), so a stale VITE_API_URL can never break the site.
const BASE = import.meta.env.PROD ? '' : (import.meta.env.VITE_API_URL || '').replace(/\/$/, '');
const KEY = 'aw_token';

export const tokenStore = {
  get: () => { try { return localStorage.getItem(KEY); } catch { return null; } },
  set: (t) => { try { localStorage.setItem(KEY, t); } catch { /* private mode */ } },
  clear: () => { try { localStorage.removeItem(KEY); } catch { /* ignore */ } },
};

export class ApiError extends Error {
  constructor(status, code, message, details) { super(message); this.status = status; this.code = code; this.details = details; }
}

let onUnauthorized = () => {};
export const setUnauthorizedHandler = (fn) => { onUnauthorized = fn; };

export async function api(path, { method = 'GET', body, auth = true } = {}) {
  const headers = {};
  if (body !== undefined) headers['Content-Type'] = 'application/json';
  const token = tokenStore.get();
  if (auth && token) headers.Authorization = `Bearer ${token}`;
  let res;
  const init = { method, headers, body: body !== undefined ? JSON.stringify(body) : undefined };
  try {
    res = await fetch(`${BASE}/api${path}`, init);
  } catch {
    // The free hosting plan sleeps when idle; one retry after a short pause covers a cold start.
    // Only safe requests are retried so a booking or payment is never sent twice.
    if (method !== 'GET') throw new ApiError(0, 'NETWORK', 'Cannot reach the server. Check your connection and try again.');
    await new Promise((r) => setTimeout(r, 2500));
    try { res = await fetch(`${BASE}/api${path}`, init); } catch {
      throw new ApiError(0, 'NETWORK', 'The server is not responding. It may be waking up, so please try again in a minute.');
    }
  }
  if (res.status === 204) return null;
  let data = null;
  try { data = await res.json(); } catch { /* non-JSON */ }
  if (!res.ok) {
    const e = data?.error || {};
    if (res.status === 401 && auth && token) onUnauthorized();
    throw new ApiError(res.status, e.code || 'ERROR', e.message || 'Something went wrong.', e.details);
  }
  return data;
}

export const inr = (n) => `₹${Number(n).toLocaleString('en-IN')}`;
export const fmtDate = (s) => new Date(`${s}T00:00:00`).toLocaleDateString('en-IN', { weekday: 'short', day: 'numeric', month: 'short', year: 'numeric' });
