/*
 * client/src/providers/auth.jsx
 * Who is signed in. The browser never sees a password hash or token: the
 * server keeps the session and we only ask "/auth/me" who we are.
 */
import { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { api, setUnauthorizedHandler } from '../lib/api.js';

const AuthContext = createContext(null);

export function AuthProvider({ children }) {
  const queryClient = useQueryClient();
  const [state, setState] = useState({ status: 'loading', user: null, notice: null });

  useEffect(() => {
    let alive = true;
    api.get('/auth/me')
      .then(({ user }) => alive && setState({ status: user ? 'authed' : 'anon', user, notice: null }))
      .catch(() => alive && setState({ status: 'anon', user: null, notice: null }));
    return () => {
      alive = false;
    };
  }, []);

  useEffect(() => {
    // Any 401 from the API (expired session, deleted account) signs us out.
    setUnauthorizedHandler(() => {
      queryClient.clear();
      setState((s) => (s.status === 'authed' ? { status: 'anon', user: null, notice: 'sessionEnded' } : s));
    });
    return () => setUnauthorizedHandler(null);
  }, [queryClient]);

  const login = useCallback(async (username, password, mode) => {
    const { user } = await api.post('/auth/login', { username, password, mode });
    queryClient.clear();
    setState({ status: 'authed', user, notice: null });
    return user;
  }, [queryClient]);

  const logout = useCallback(async (notice = 'signedOut') => {
    try {
      await api.post('/auth/logout');
    } catch {
      /* the session may already be gone */
    }
    queryClient.clear();
    setState({ status: 'anon', user: null, notice });
  }, [queryClient]);

  const updateUser = useCallback((patch) => {
    setState((s) => (s.user ? { ...s, user: { ...s.user, ...(typeof patch === 'function' ? patch(s.user) : patch) } } : s));
  }, []);

  const clearNotice = useCallback(() => setState((s) => ({ ...s, notice: null })), []);

  const value = useMemo(() => ({
    ...state,
    isAdmin: state.user ? state.user.role === 'admin' : false,
    login,
    logout,
    updateUser,
    clearNotice,
  }), [state, login, logout, updateUser, clearNotice]);

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth() {
  return useContext(AuthContext);
}
