import React, { createContext, useContext, useState, useEffect, useCallback } from 'react';
import api from '../services/api.js';
import { useAuth } from './AuthContext.js';

export type WebsiteTheme = 'orange' | 'green';

interface ThemeContextValue {
  theme: WebsiteTheme;
  defaultTheme: WebsiteTheme;
  authBannerImageUrl: string;
  authBannerHidden: boolean;
  referralBannerImageUrl: string;
  companyInfoEnabled: boolean;
  companyInfoButtonText: string;
  authBottomBannerImageUrl: string;
  authBottomBannerLink: string;
  authBottomBannerOnSignup: boolean;
  packagesBannerTitle: string;
  packagesBannerSubtitle: string;
  halalSectionTitle: string;
  halalSectionBody: string;
  rewardCycleText: string;
  hideVideoCardRewards: boolean;
  hideUnlockedVideoRewards: boolean;
  hideLockedVideoRewards: boolean;
  setMemberTheme: (next: WebsiteTheme) => Promise<void>;
  refreshThemeConfig: () => Promise<void>;
}

const STORAGE_KEY = 'uads_member_theme';

const DEFAULT_HALAL_BODY =
  'You earn money by watching ads. Advertisers pay U-Ads to show their ads to our members. 95% of the money advertisers pay is shared with the members who watch those ads — that is where your earnings come from, and that is what makes them halal. The bigger your package, the bigger your share of every ad you watch. Your package is a lifetime subscription: watch ads, and keep earning.';

const ThemeContext = createContext<ThemeContextValue>({
  theme: 'orange',
  defaultTheme: 'orange',
  authBannerImageUrl: '',
  authBannerHidden: false,
  referralBannerImageUrl: '',
  companyInfoEnabled: true,
  companyInfoButtonText: 'Verified Company Details',
  authBottomBannerImageUrl: '',
  authBottomBannerLink: '',
  authBottomBannerOnSignup: true,
  packagesBannerTitle: 'Lifetime Packages (USD)',
  packagesBannerSubtitle:
    'Pay once and stay a member for life. Upgrading charges only the price difference between your current plan and the new tier.',
  halalSectionTitle: 'How Your Earnings Work (Halal 95% Ad-Revenue Share)',
  halalSectionBody: DEFAULT_HALAL_BODY,
  rewardCycleText: 'Rewards run on an 8 PM to 8 PM cycle',
  hideVideoCardRewards: false,
  hideUnlockedVideoRewards: false,
  hideLockedVideoRewards: false,
  setMemberTheme: async () => {},
  refreshThemeConfig: async () => {},
});

function applyThemeToDocument(theme: WebsiteTheme) {
  if (typeof document !== 'undefined') {
    document.documentElement.setAttribute('data-theme', theme);
  }
}

export const ThemeProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const { user, refreshUser } = useAuth();
  const [defaultTheme, setDefaultTheme] = useState<WebsiteTheme>('orange');
  const [authBannerImageUrl, setAuthBannerImageUrl] = useState<string>('');
  const [authBannerHidden, setAuthBannerHidden] = useState<boolean>(false);
  const [referralBannerImageUrl, setReferralBannerImageUrl] = useState<string>('');
  const [companyInfoEnabled, setCompanyInfoEnabled] = useState<boolean>(true);
  const [companyInfoButtonText, setCompanyInfoButtonText] = useState<string>('Verified Company Details');
  const [authBottomBannerImageUrl, setAuthBottomBannerImageUrl] = useState<string>('');
  const [authBottomBannerLink, setAuthBottomBannerLink] = useState<string>('');
  const [authBottomBannerOnSignup, setAuthBottomBannerOnSignup] = useState<boolean>(true);
  const [packagesBannerTitle, setPackagesBannerTitle] = useState<string>('Lifetime Packages (USD)');
  const [packagesBannerSubtitle, setPackagesBannerSubtitle] = useState<string>(
    'Pay once and stay a member for life. Upgrading charges only the price difference between your current plan and the new tier.'
  );
  const [halalSectionTitle, setHalalSectionTitle] = useState<string>(
    'How Your Earnings Work (Halal 95% Ad-Revenue Share)'
  );
  const [halalSectionBody, setHalalSectionBody] = useState<string>(DEFAULT_HALAL_BODY);
  const [rewardCycleText, setRewardCycleText] = useState<string>('Rewards run on an 8 PM to 8 PM cycle');
  const [hideVideoCardRewards, setHideVideoCardRewards] = useState<boolean>(false);
  const [hideUnlockedVideoRewards, setHideUnlockedVideoRewards] = useState<boolean>(false);
  const [hideLockedVideoRewards, setHideLockedVideoRewards] = useState<boolean>(false);
  const [localChoice, setLocalChoice] = useState<WebsiteTheme | null>(() => {
    try {
      const saved = localStorage.getItem(STORAGE_KEY);
      return saved === 'green' || saved === 'orange' ? saved : null;
    } catch {
      return null;
    }
  });

  const refreshThemeConfig = useCallback(async () => {
    try {
      const res = await api.getThemeConfig();
      if (res.success && res.data) {
        const dt: WebsiteTheme = res.data.defaultTheme === 'green' ? 'green' : 'orange';
        setDefaultTheme(dt);
        setAuthBannerImageUrl(res.data.authBannerImageUrl || '');
        setAuthBannerHidden(Boolean(res.data.authBannerHidden));
        setReferralBannerImageUrl(res.data.referralBannerImageUrl || '');
        setCompanyInfoEnabled(res.data.companyInfoEnabled !== false);
        setCompanyInfoButtonText(res.data.companyInfoButtonText || 'Verified Company Details');
        setAuthBottomBannerImageUrl(res.data.authBottomBannerImageUrl || '');
        setAuthBottomBannerLink(res.data.authBottomBannerLink || '');
        setAuthBottomBannerOnSignup(res.data.authBottomBannerOnSignup !== false);
        if (res.data.packagesBannerTitle) setPackagesBannerTitle(res.data.packagesBannerTitle);
        if (res.data.packagesBannerSubtitle) setPackagesBannerSubtitle(res.data.packagesBannerSubtitle);
        if (res.data.halalSectionTitle) setHalalSectionTitle(res.data.halalSectionTitle);
        if (res.data.halalSectionBody) setHalalSectionBody(res.data.halalSectionBody);
        if (res.data.rewardCycleText) setRewardCycleText(res.data.rewardCycleText);
        const legacyHide = Boolean(res.data.hideVideoCardRewards);
        setHideVideoCardRewards(legacyHide);
        setHideUnlockedVideoRewards(
          res.data.hideUnlockedVideoRewards !== undefined ? Boolean(res.data.hideUnlockedVideoRewards) : legacyHide
        );
        setHideLockedVideoRewards(
          res.data.hideLockedVideoRewards !== undefined ? Boolean(res.data.hideLockedVideoRewards) : legacyHide
        );
      }
    } catch {
      // silent fallback
    }
  }, []);

  useEffect(() => {
    refreshThemeConfig();
  }, [refreshThemeConfig]);

  // Item #44: Logged-out pages ALWAYS follow Super Admin's defaultTheme (never leak previous member's theme!)
  // Logged-in members follow their saved DB preferredTheme > local choice > defaultTheme
  const resolvedTheme: WebsiteTheme = user
    ? user.preferredTheme === 'green' || user.preferredTheme === 'orange'
      ? user.preferredTheme
      : localChoice || defaultTheme
    : defaultTheme;

  // Clear localChoice when user logs out
  useEffect(() => {
    if (!user) {
      setLocalChoice(null);
    } else if (user.preferredTheme === 'green' || user.preferredTheme === 'orange') {
      setLocalChoice(user.preferredTheme);
      try {
        localStorage.setItem(STORAGE_KEY, user.preferredTheme);
      } catch {}
    }
  }, [user]);

  useEffect(() => {
    applyThemeToDocument(resolvedTheme);
  }, [resolvedTheme]);

  const setMemberTheme = async (next: WebsiteTheme) => {
    const normalized: WebsiteTheme = next === 'green' ? 'green' : 'orange';
    setLocalChoice(normalized);
    applyThemeToDocument(normalized);
    try {
      localStorage.setItem(STORAGE_KEY, normalized);
    } catch {}

    if (user) {
      await api.updateMyTheme(normalized).catch(() => {});
      await refreshUser().catch(() => {});
    }
  };

  return (
    <ThemeContext.Provider
      value={{
        theme: resolvedTheme,
        defaultTheme,
        authBannerImageUrl,
        authBannerHidden,
        referralBannerImageUrl,
        companyInfoEnabled,
        companyInfoButtonText,
        authBottomBannerImageUrl,
        authBottomBannerLink,
        authBottomBannerOnSignup,
        packagesBannerTitle,
        packagesBannerSubtitle,
        halalSectionTitle,
        halalSectionBody,
        rewardCycleText,
        hideVideoCardRewards,
        hideUnlockedVideoRewards,
        hideLockedVideoRewards,
        setMemberTheme,
        refreshThemeConfig,
      }}
    >
      {children}
    </ThemeContext.Provider>
  );
};

export const useTheme = () => useContext(ThemeContext);
