import { createContext, useContext, useEffect, useMemo, useState } from 'react';
import { api } from '../lib/api.js';

const AuthContext = createContext(null);

export function AuthProvider({ children }) {
  const [user, setUser] = useState(null);
  const [ready, setReady] = useState(false);

  useEffect(() => {
    let live = true;
    api('/api/me')
      .then((data) => {
        if (live) setUser(data.user);
      })
      .catch(() => {
        if (live) setUser(null);
      })
      .finally(() => {
        if (live) setReady(true);
      });
    return () => {
      live = false;
    };
  }, []);

  const value = useMemo(
    () => ({
      user,
      ready,
      async login(username, password) {
        const data = await api('/api/login', {
          method: 'POST',
          body: JSON.stringify({ username, password }),
        });
        setUser(data.user);
        return data.user;
      },
      async updateProfile(body) {
        const data = await api('/api/auth/profile', {
          method: 'PATCH',
          body: JSON.stringify(body),
        });
        setUser(data.user);
        return data.user;
      },
      async register(body) {
        const data = await api('/api/auth/register', {
          method: 'POST',
          body: JSON.stringify(body),
        });
        setUser(data.user);
        return data.user;
      },
      async logout() {
        await fetch('/logout', {
          method: 'POST',
          credentials: 'same-origin',
          redirect: 'manual',
        });
        setUser(null);
      },
    }),
    [user, ready],
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth() {
  const value = useContext(AuthContext);
  if (!value) throw new Error('useAuth 需要放在 AuthProvider 里');
  return value;
}
