import React, { createContext, useCallback, useContext, useEffect, useRef, useState } from 'react';
import { authApi, registerUnauthorizedHandler } from '@/services/api';
import { AuthUser } from '@/types/auth';

interface AuthContextValue {
  user: AuthUser | null;
  idleTimeoutSeconds: number;
  secondsRemaining: number;
  logoutReason: string | null;
  loginWithPin: (username: string, pin: string) => Promise<void>;
  logout: (reason?: string) => Promise<void>;
  hasPermission: (perm: string) => boolean;
  updateIdleTimeoutSeconds: (seconds: number) => void;
}

const AuthContext = createContext<AuthContextValue | null>(null);

export const AuthProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [user, setUser] = useState<AuthUser | null>(() => {
    const raw = sessionStorage.getItem('att_user');
    return raw ? (JSON.parse(raw) as AuthUser) : null;
  });
  const [idleTimeoutSeconds, setIdleTimeoutSeconds] = useState<number>(() => {
    const raw = sessionStorage.getItem('att_idle_timeout');
    return raw ? Number(raw) : 60;
  });
  const [secondsRemaining, setSecondsRemaining] = useState<number>(idleTimeoutSeconds);
  const [logoutReason, setLogoutReason] = useState<string | null>(null);

  const lastActivityRef = useRef<number>(Date.now());
  const lastHeartbeatRef = useRef<number>(Date.now());

  const clearClientSession = useCallback((reason?: string) => {
    sessionStorage.removeItem('att_access_token');
    sessionStorage.removeItem('att_user');
    sessionStorage.removeItem('att_idle_timeout');
    setUser(null);
    if (reason) setLogoutReason(reason);
  }, []);

  const logout = useCallback(
    async (reason?: string) => {
      try {
        if (sessionStorage.getItem('att_access_token')) {
          await authApi.logout();
        }
      } catch {
        // Ignore network errors on logout
      } finally {
        clearClientSession(reason);
      }
    },
    [clearClientSession],
  );

  useEffect(() => {
    registerUnauthorizedHandler((code) => {
      const msg =
        code === 'SESSION_IDLE_EXPIRED'
          ? 'Session automatically locked due to inactivity.'
          : 'Your session expired. Please sign in with your 6-digit PIN.';
      clearClientSession(msg);
    });
  }, [clearClientSession]);

  // Configurable Inactivity Watcher (default 60s = 1 min)
  useEffect(() => {
    if (!user) return;

    const resetActivity = () => {
      lastActivityRef.current = Date.now();
    };

    const events = ['mousemove', 'mousedown', 'keydown', 'scroll', 'touchstart'];
    events.forEach((ev) => window.addEventListener(ev, resetActivity, { passive: true }));

    const interval = window.setInterval(async () => {
      const elapsedSec = Math.floor((Date.now() - lastActivityRef.current) / 1000);
      if (idleTimeoutSeconds > 0) {
        const remaining = Math.max(0, idleTimeoutSeconds - elapsedSec);
        setSecondsRemaining(remaining);

        if (remaining <= 0) {
          await logout(`Logged out after ${idleTimeoutSeconds}s of inactivity.`);
          return;
        }
      } else {
        setSecondsRemaining(0);
      }

      // Send sliding heartbeat every ~20s while user is actively interacting
      const sinceHeartbeatSec = Math.floor((Date.now() - lastHeartbeatRef.current) / 1000);
      if (elapsedSec < 20 && sinceHeartbeatSec >= 20) {
        lastHeartbeatRef.current = Date.now();
        try {
          const hb = await authApi.heartbeat();
          if (hb.idleTimeoutSeconds !== idleTimeoutSeconds) {
            setIdleTimeoutSeconds(hb.idleTimeoutSeconds);
            sessionStorage.setItem('att_idle_timeout', String(hb.idleTimeoutSeconds));
          }
        } catch {
          // Handled by unauthorizedHandler if expired
        }
      }
    }, 1000);

    return () => {
      events.forEach((ev) => window.removeEventListener(ev, resetActivity));
      window.clearInterval(interval);
    };
  }, [user, idleTimeoutSeconds, logout]);

  const loginWithPin = useCallback(async (username: string, pin: string) => {
    const res = await authApi.pinLogin(username, pin);
    sessionStorage.setItem('att_access_token', res.accessToken);
    sessionStorage.setItem('att_user', JSON.stringify(res.user));
    sessionStorage.setItem('att_idle_timeout', String(res.idleTimeoutSeconds));
    lastActivityRef.current = Date.now();
    lastHeartbeatRef.current = Date.now();
    setIdleTimeoutSeconds(res.idleTimeoutSeconds);
    setSecondsRemaining(res.idleTimeoutSeconds);
    setLogoutReason(null);
    setUser(res.user);
  }, []);

  const hasPermission = useCallback(
    (perm: string) => Boolean(user?.permissions.includes(perm)),
    [user],
  );

  const updateIdleTimeoutSeconds = useCallback((seconds: number) => {
    setIdleTimeoutSeconds(seconds);
    setSecondsRemaining(seconds);
    sessionStorage.setItem('att_idle_timeout', String(seconds));
  }, []);

  return (
    <AuthContext.Provider
      value={{
        user,
        idleTimeoutSeconds,
        secondsRemaining,
        logoutReason,
        loginWithPin,
        logout,
        hasPermission,
        updateIdleTimeoutSeconds,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
};

export function useAuth(): AuthContextValue {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth must be used inside AuthProvider');
  return ctx;
}
