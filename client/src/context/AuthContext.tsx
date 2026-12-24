import React, { createContext, useContext, useState, useEffect, useRef } from 'react';
import api from '../services/api.js';
import { User, WalletSummary } from '../types/index.js';

const USER_CACHE_KEY = 'uads_user_cache';

function loadCachedUser(): User | null {
  try {
    const token = localStorage.getItem('uads_token') || localStorage.getItem('vistarax_token');
    if (!token) return null;
    const raw = localStorage.getItem(USER_CACHE_KEY);
    return raw ? (JSON.parse(raw) as User) : null;
  } catch {
    return null;
  }
}

function saveCachedUser(u: User | null) {
  try {
    if (u) localStorage.setItem(USER_CACHE_KEY, JSON.stringify(u));
    else localStorage.removeItem(USER_CACHE_KEY);
  } catch {}
}

interface AuthContextType {
  user: User | null;
  wallet: WalletSummary | null;
  walletLoaded: boolean;
  loading: boolean;
  login: (credentials: { email: string; password: string }) => Promise<User>;
  register: (data: { email: string; password: string; fullName: string; phone?: string; referralCode?: string }) => Promise<{ success: boolean; referralNotice?: string | null }>;
  logout: () => void;
  refreshUser: () => Promise<void>;
  refreshWallet: () => Promise<void>;
}

const AuthContext = createContext<AuthContextType | undefined>(undefined);

export const AuthProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [user, setUser] = useState<User | null>(() => loadCachedUser());
  const [wallet, setWallet] = useState<WalletSummary | null>(null);
  const [walletLoaded, setWalletLoaded] = useState(false);
  const [loading, setLoading] = useState<boolean>(() => !loadCachedUser());
  const sessionEpochRef = useRef<number>(0);

  const refreshWallet = async () => {
    try {
      const res = await api.getWalletSummary();
      if (res.success && res.data) {
        setWallet(res.data);
      }
    } catch (err) {
      console.error('Failed to fetch wallet summary:', err);
    } finally {
      setWalletLoaded(true);
    }
  };

  const refreshUser = async () => {
    const myEpoch = sessionEpochRef.current;
    try {
      // Support both legacy 'vistarax_token' and new 'uads_token' storage keys
      const token = localStorage.getItem('uads_token') || localStorage.getItem('vistarax_token');
      if (!token) {
        if (sessionEpochRef.current === myEpoch) {
          setUser(null);
          saveCachedUser(null);
          setWallet(null);
          setLoading(false);
        }
        return;
      }
      // Migrate legacy token key
      if (!localStorage.getItem('uads_token') && localStorage.getItem('vistarax_token')) {
        localStorage.setItem('uads_token', localStorage.getItem('vistarax_token')!);
        localStorage.removeItem('vistarax_token');
      }

      const res: any = await api.getCurrentUser();
      // Ignore stale in-flight response if login/logout happened meanwhile
      if (sessionEpochRef.current !== myEpoch) return;

      if (res.success && res.data?.user) {
        setUser(res.data.user);
        saveCachedUser(res.data.user);
        await refreshWallet();
      } else {
        // Item #1 LOGIN BUG FIX: ONLY clear token & log out on explicit 401 (expired/invalid token) or 403 (suspended)!
        // NEVER wipe a valid login session on transient NETWORK_ERROR, 502, 503, or SW hiccups!
        const status = res?.httpStatus || res?.error?.httpStatus;
        const code = String(res?.error?.code || '');
        const isAuthRejected =
          status === 401 ||
          code === 'UNAUTHORIZED' ||
          code === 'INVALID_TOKEN' ||
          code === 'ACCOUNT_SUSPENDED';
        if (isAuthRejected) {
          api.setToken(null);
          saveCachedUser(null);
          setUser(null);
          setWallet(null);
        }
      }
    } catch {
      // Transient network error — keep current logged-in session intact!
    } finally {
      if (sessionEpochRef.current === myEpoch) {
        setLoading(false);
      }
    }
  };

  useEffect(() => {
    refreshUser();
  }, []);

  // Item #24: Silently renew session token every 30 minutes while active so Admin/Member pages NEVER expire empty!
  useEffect(() => {
    if (!user) return;
    const renew = async () => {
      try {
        const res = await api.refreshToken();
        if (res.success && res.data?.token) {
          api.setToken(res.data.token);
        }
      } catch {
        // silent
      }
    };
    const timer = setInterval(renew, 30 * 60 * 1000);
    return () => clearInterval(timer);
  }, [user?.id]);

  const clearSessionState = () => {
    try {
      localStorage.removeItem('uads_member_theme');
      sessionStorage.removeItem('uads_popups_hidden_session');
      // Clear any previous user's promo popup session flags so new login/signup shows promo popups cleanly
      Object.keys(sessionStorage).forEach((k) => {
        if (k.startsWith('uads_promo_shown_')) sessionStorage.removeItem(k);
      });
    } catch {}
    setWallet(null);
    setWalletLoaded(false);
  };

  const login = async (credentials: { email: string; password: string }): Promise<User> => {
    sessionEpochRef.current += 1;
    clearSessionState();
    const res = await api.login(credentials);
    if (res.success && res.data) {
      api.setToken(res.data.token);
      setUser(res.data.user);
      saveCachedUser(res.data.user);
      setLoading(false);
      refreshWallet().catch(() => {});
      return res.data.user;
    }
    throw new Error(res.error?.message || 'Login failed.');
  };

  const register = async (data: {
    email: string;
    password: string;
    fullName: string;
    phone?: string;
    referralCode?: string;
  }): Promise<{ success: boolean; referralNotice?: string | null }> => {
    sessionEpochRef.current += 1;
    clearSessionState();
    const res = await api.register(data);
    if (res.success && res.data) {
      api.setToken(res.data.token);
      setUser(res.data.user);
      saveCachedUser(res.data.user);
      setLoading(false);
      refreshWallet().catch(() => {});
      return { success: true, referralNotice: (res.data as any).referralNotice || null };
    }
    throw new Error(res.error?.message || 'Registration failed.');
  };

  const logout = () => {
    sessionEpochRef.current += 1;
    api.setToken(null);
    saveCachedUser(null);
    clearSessionState();
    setUser(null);
  };

  return (
    <AuthContext.Provider
      value={{
        user,
        wallet,
        walletLoaded,
        loading,
        login,
        register,
        logout,
        refreshUser,
        refreshWallet,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
};

export const useAuth = () => {
  const context = useContext(AuthContext);
  if (!context) {
    throw new Error('useAuth must be used within an AuthProvider');
  }
  return context;
};
