import React, { createContext, useContext, useState, useEffect } from 'react';
import api from '../services/api.js';
import { User, WalletSummary } from '../types/index.js';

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
  const [user, setUser] = useState<User | null>(null);
  const [wallet, setWallet] = useState<WalletSummary | null>(null);
  const [walletLoaded, setWalletLoaded] = useState(false);
  const [loading, setLoading] = useState(true);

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
    try {
      // Support both legacy 'vistarax_token' and new 'uads_token' storage keys
      const token = localStorage.getItem('uads_token') || localStorage.getItem('vistarax_token');
      if (!token) {
        setUser(null);
        setWallet(null);
        setLoading(false);
        return;
      }
      // Migrate legacy token key
      if (!localStorage.getItem('uads_token') && localStorage.getItem('vistarax_token')) {
        localStorage.setItem('uads_token', localStorage.getItem('vistarax_token')!);
        localStorage.removeItem('vistarax_token');
      }

      const res = await api.getCurrentUser();
      if (res.success && res.data?.user) {
        setUser(res.data.user);
        await refreshWallet();
      } else {
        api.setToken(null);
        setUser(null);
        setWallet(null);
      }
    } catch {
      api.setToken(null);
      setUser(null);
      setWallet(null);
    } finally {
      setLoading(false);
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
    clearSessionState();
    const res = await api.login(credentials);
    if (res.success && res.data) {
      api.setToken(res.data.token);
      setUser(res.data.user);
      await refreshWallet();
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
    clearSessionState();
    const res = await api.register(data);
    if (res.success && res.data) {
      api.setToken(res.data.token);
      setUser(res.data.user);
      await refreshWallet();
      return { success: true, referralNotice: (res.data as any).referralNotice || null };
    }
    throw new Error(res.error?.message || 'Registration failed.');
  };

  const logout = () => {
    api.setToken(null);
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
