import { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';
import { api, setUnauthorizedHandler, tokenStore } from './api.js';

const Ctx = createContext(null);
export const useAuth = () => useContext(Ctx);

export function AuthProvider({ children }) {
  const [user, setUser] = useState(null);
  const [ready, setReady] = useState(!tokenStore.get());

  const signOut = useCallback(() => { tokenStore.clear(); setUser(null);
    try { sessionStorage.removeItem('aw_booking_draft'); } catch { /* ignore */ }
  }, []);
  useEffect(() => { setUnauthorizedHandler(signOut); }, [signOut]);

  useEffect(() => {
    if (!tokenStore.get()) return;
    api('/auth/me').then((r) => setUser(r.user)).catch((e) => { if (e.status === 401) tokenStore.clear(); }).finally(() => setReady(true));
  }, []);

  const value = useMemo(() => ({
    user, ready, signOut, setUser,
    async signIn(email, password) {
      const r = await api('/auth/login', { method: 'POST', body: { email, password }, auth: false });
      tokenStore.set(r.token); setUser(r.user); return r.user;
    },
    async register(form) {
      const r = await api('/auth/register', { method: 'POST', body: form, auth: false });
      tokenStore.set(r.token); setUser(r.user); return r.user;
    },
    adoptSession(r) { tokenStore.set(r.token); setUser(r.user); },
  }), [user, ready, signOut]);

  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}
