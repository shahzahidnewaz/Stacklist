import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from 'react';
import { apiRequest, refreshSession, setAccessToken } from '../api/client';
import type { User } from '../api/types';

interface AuthContextValue {
  user: User | null;
  isReady: boolean;
  isLoading: boolean;
  login: (email: string, password: string) => Promise<User>;
  register: (fullName: string, email: string, password: string) => Promise<User>;
  logout: () => Promise<void>;
  clearMustResetPw: () => void;
}

const AuthContext = createContext<AuthContextValue | null>(null);

interface LoginResponse {
  accessToken: string;
  expiresIn: number;
  user: User;
  mustResetPw: boolean;
}

export function AuthProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<User | null>(null);
  const [isReady, setIsReady] = useState(false);
  const [isLoading, setIsLoading] = useState(false);

  useEffect(() => {
    let cancelled = false;

    async function restore() {
      try {
        const ok = await refreshSession();
        if (cancelled) return;

        if (!ok) {
          setAccessToken(null);
          setUser(null);
          return;
        }

        const profile = await apiRequest<User>('/auth/me');
        if (cancelled) return;
        setUser(profile);
      } catch {
        if (!cancelled) {
          setAccessToken(null);
          setUser(null);
        }
      } finally {
        if (!cancelled) setIsReady(true);
      }
    }

    void restore();
    return () => {
      cancelled = true;
    };
  }, []);

  const login = useCallback(async (email: string, password: string) => {
    setIsLoading(true);
    try {
      const result = await apiRequest<LoginResponse>('/auth/login', {
        method: 'POST',
        body: JSON.stringify({ email, password }),
      });
      setAccessToken(result.accessToken);
      setUser(result.user);
      return result.user;
    } finally {
      setIsLoading(false);
    }
  }, []);

  const register = useCallback(async (fullName: string, email: string, password: string) => {
    setIsLoading(true);
    try {
      const result = await apiRequest<LoginResponse>('/auth/register', {
        method: 'POST',
        body: JSON.stringify({ fullName, email, password }),
      });
      setAccessToken(result.accessToken);
      setUser(result.user);
      return result.user;
    } finally {
      setIsLoading(false);
    }
  }, []);

  const logout = useCallback(async () => {
    try {
      await apiRequest<void>('/auth/logout', { method: 'POST' });
    } finally {
      setAccessToken(null);
      setUser(null);
    }
  }, []);

  const clearMustResetPw = useCallback(() => {
    setUser((current) => (current ? { ...current, mustResetPw: false } : current));
  }, []);

  const value = useMemo(
    () => ({ user, isReady, isLoading, login, register, logout, clearMustResetPw }),
    [user, isReady, isLoading, login, register, logout, clearMustResetPw],
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth(): AuthContextValue {
  const context = useContext(AuthContext);
  if (!context) throw new Error('useAuth must be used inside AuthProvider');
  return context;
}
