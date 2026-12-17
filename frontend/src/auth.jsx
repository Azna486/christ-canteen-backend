import { createContext, useCallback, useContext, useEffect, useState } from 'react';
import { api, clearToken, getToken, setToken } from './api.js';

const AuthContext = createContext(null);

export function AuthProvider({ children }) {
  const [user, setUser] = useState(null);
  const [loading, setLoading] = useState(!!getToken());

  // On page load, if we have a saved token, ask the backend who we are.
  useEffect(() => {
    if (!getToken()) return;
    api('/auth/me')
      .then((d) => setUser(d.user))
      .catch(() => { clearToken(); setUser(null); })
      .finally(() => setLoading(false));
  }, []);

  const login = useCallback(async (email) => {
    const d = await api('/auth/login', { method: 'POST', body: { email } });
    setToken(d.token);
    setUser(d.user);
    return d.user;
  }, []);

  // Email + OTP: step 1 sends the code, step 2 logs in.
  const requestCode = useCallback((email) => api('/auth/otp/request', { method: 'POST', body: { email } }), []);
  const verifyCode = useCallback(async (email, code) => {
    const d = await api('/auth/otp/verify', { method: 'POST', body: { email, code } });
    setToken(d.token);
    setUser(d.user);
    return d.user;
  }, []);

  const logout = useCallback(async () => {
    try { await api('/auth/logout', { method: 'POST' }); } catch { /* already logged out */ }
    clearToken();
    setUser(null);
  }, []);

  const hasRole = useCallback((...codes) => !!user && user.roles.some((r) => codes.includes(r.role)), [user]);

  return (
    <AuthContext.Provider value={{ user, loading, login, requestCode, verifyCode, logout, hasRole }}>
      {children}
    </AuthContext.Provider>
  );
}

export const useAuth = () => useContext(AuthContext);
