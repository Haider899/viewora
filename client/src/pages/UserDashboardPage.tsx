import React, { useState, useEffect, useRef } from 'react';
import api from '../services/api.js';
import { useAuth } from '../context/AuthContext.js';
import { useTheme } from '../context/ThemeContext.js';
import { useLanguage, SUPPORTED_LANGUAGES } from '../context/LanguageContext.js';
import { NotificationItem } from '../types/index.js';
import { WalletPage } from './WalletPage.js';
import { VideoCatalogPage } from './VideoCatalogPage.js';
import { VideoPlayerPage } from './VideoPlayerPage.js';
import { PackagesPage } from './PackagesPage.js';
import { DepositPage } from './DepositPage.js';
import { WithdrawalPage } from './WithdrawalPage.js';
import { ReferralsPage } from './ReferralsPage.js';
import { TransactionsPage } from './TransactionsPage.js';
import {
  NotificationsPage,
  getNotificationDestination,
  getNotificationIcon,
} from './NotificationsPage.js';
import { ProfilePage } from './ProfilePage.js';
import { SettingsPage } from './SettingsPage.js';
import { SupportPage } from './SupportPage.js';
import { SupportChatWidget } from '../components/SupportChatWidget.js';
import { LiveActivityPopups } from '../components/LiveActivityPopups.js';
import { PromoPopupsBanner } from '../components/PromoPopupsBanner.js';
import { CompanyInfoModal } from '../components/CompanyInfoModal.js';
import { useToast } from '../components/ToastProvider.js';
import { usePwaInstall } from '../hooks/usePwaInstall.js';
import { AdminDirectMessageItem } from '../types/index.js';
import {
  formatUSD,
  formatAccountLevelLabel,
  formatRelativeTime,
  getAccountLevelProgress,
  getInitials,
} from '../utils/formatters.js';
import {
  LayoutDashboard,
  PlaySquare,
  Layers,
  ArrowDownLeft,
  ArrowUpRight,
  Receipt,
  Users,
  Headphones,
  User as UserIcon,
  Settings,
  LogOut,
  Bell,
  ChevronDown,
  Copy,
  Check,
  CheckCheck,
  Award,
  X,
  Globe,
  Download,
  Smartphone,
} from 'lucide-react';

export { formatAccountLevelLabel } from '../utils/formatters.js';

type UserTab =
  | 'overview'
  | 'videos'
  | 'player'
  | 'packages'
  | 'deposit'
  | 'withdrawal'
  | 'transactions'
  | 'referrals'
  | 'support'
  | 'profile'
  | 'settings'
  | 'notifications';

const PAGE_TITLES: Record<UserTab, { title: string; subtitle: string }> = {
  overview: { title: 'Dashboard', subtitle: 'Your earnings, packages, and daily ads' },
  videos: { title: 'Ads', subtitle: 'Watch verified ads to earn your 95% ad-revenue share' },
  player: { title: 'Ad Player', subtitle: 'Full-duration verified playback' },
  packages: { title: 'Packages', subtitle: 'Lifetime subscriptions — bigger packages earn more per ad' },
  deposit: { title: 'Deposit', subtitle: 'Choose an account to deposit or activate your package' },
  withdrawal: { title: 'Withdraw', subtitle: 'Withdraw your earned rewards to your available payout channels' },
  transactions: { title: 'Transactions', subtitle: 'Complete USD activity and double-entry records' },
  referrals: { title: 'Referrals', subtitle: 'Commissions, ranks, and invitation network' },
  support: { title: 'Support', subtitle: '24/7 account help and live specialists' },
  profile: { title: 'Profile', subtitle: 'Personal details, referral link, and account standing' },
  settings: { title: 'Settings', subtitle: 'Password, notifications, and active session' },
  notifications: { title: 'Notifications', subtitle: 'Alerts and direct messages from U-Ads Administration' },
};

export const UserDashboardPage: React.FC = () => {
  const { user, wallet, walletLoaded, logout, refreshUser, refreshWallet } = useAuth();
  const { theme, setMemberTheme } = useTheme();
  const { lang, setLang, t } = useLanguage();
  const { showToast } = useToast();

  const [activeTab, setActiveTab] = useState<UserTab>('overview');
  const [activePlayerVideoId, setActivePlayerVideoId] = useState<string | null>(null);
  const [packagesAutoSelectTier, setPackagesAutoSelectTier] = useState<string | null>(null);
  const [depositPrefill, setDepositPrefill] = useState<{
    amountUSD?: string;
    packageId?: string;
    packageName?: string;
    isUpgrade?: boolean;
  } | null>(null);

  // Live Referral Rank summary (for sidebar card, avatar menu, and dashboard)
  const [referralRank, setReferralRank] = useState<string>('New');
  const [qualifiedReferrals, setQualifiedReferrals] = useState<number>(0);

  // Notifications + Admin Direct Messages (Part 6 #2)
  const [notifications, setNotifications] = useState<NotificationItem[]>([]);
  const [directMessages, setDirectMessages] = useState<AdminDirectMessageItem[]>([]);
  const [viewingDirectMsg, setViewingDirectMsg] = useState<AdminDirectMessageItem | null>(null);
  const [dmReplyText, setDmReplyText] = useState('');
  const [sendingDmReply, setSendingDmReply] = useState(false);
  const [unreadCount, setUnreadCount] = useState(0);

  // Top bar dropdowns (only one open at a time)
  const [openMenu, setOpenMenu] = useState<'none' | 'balance' | 'notif' | 'avatar' | 'lang'>('none');
  const [copiedField, setCopiedField] = useState<'link' | 'ref' | null>(null);
  const [signOutConfirmOpen, setSignOutConfirmOpen] = useState(false);
  const [companyInfoOpen, setCompanyInfoOpen] = useState(false);

  const topBarRef = useRef<HTMLDivElement>(null);
  const seenUnreadDmIdsRef = useRef<Set<string>>(new Set());
  const dismissedDmIdsRef = useRef<Set<string>>(new Set());
  const pushOpenedDmIdsRef = useRef<Set<string>>(new Set());
  const activeRingNodesRef = useRef<OscillatorNode[]>([]);
  const audioCtxRef = useRef<AudioContext | null>(null);
  const pendingRingOnGestureRef = useRef<boolean>(false);
  const [adminRingingEnabled, setAdminRingingEnabled] = useState<boolean>(true);
  const adminRingingEnabledRef = useRef<boolean>(true);
  const pwa = usePwaInstall();

  // Load persisted dismissed DM IDs so clicking × NEVER lets a message pop up again (even after reload)
  useEffect(() => {
    if (!user?.id) return;
    try {
      const saved = localStorage.getItem(`uads_dismissed_dm_ids_${user.id}`);
      if (saved) {
        const arr = JSON.parse(saved);
        if (Array.isArray(arr)) {
          arr.forEach((id) => dismissedDmIdsRef.current.add(String(id)));
        }
      }
    } catch {}
  }, [user?.id]);

  // Item #10: If user opened the app from an outside-app Push Notification, do NOT auto-open the DM modal
  useEffect(() => {
    try {
      const params = new URLSearchParams(window.location.search);
      if (params.get('fromPush') === '1') {
        const dmId = params.get('dmId');
        if (dmId) pushOpenedDmIdsRef.current.add(dmId);
        // Clean query param so future visits behave normally
        params.delete('fromPush');
        params.delete('dmId');
        const nextQuery = params.toString();
        window.history.replaceState({}, '', `${window.location.pathname}${nextQuery ? `?${nextQuery}` : ''}`);
      }
    } catch {}

    const onSwMessage = (event: MessageEvent) => {
      if (event.data?.type === 'UADS_PUSH_CLICKED' && event.data?.dmId) {
        pushOpenedDmIdsRef.current.add(String(event.data.dmId));
      }
    };
    navigator.serviceWorker?.addEventListener?.('message', onSwMessage);
    return () => {
      navigator.serviceWorker?.removeEventListener?.('message', onSwMessage);
    };
  }, []);

  const stopDirectMessageRing = () => {
    pendingRingOnGestureRef.current = false;
    activeRingNodesRef.current.forEach((osc) => {
      try {
        osc.stop();
        osc.disconnect();
      } catch {}
    });
    activeRingNodesRef.current = [];
  };

  // Unlock shared Web Audio context on first user gesture so Admin DM ringing NEVER gets blocked silently!
  useEffect(() => {
    const unlockAudio = () => {
      try {
        const AudioCtx = window.AudioContext || (window as any).webkitAudioContext;
        if (!AudioCtx) return;
        if (!audioCtxRef.current || audioCtxRef.current.state === 'closed') {
          audioCtxRef.current = new AudioCtx();
        }
        if (audioCtxRef.current.state === 'suspended') {
          audioCtxRef.current.resume().then(() => {
            if (pendingRingOnGestureRef.current && adminRingingEnabledRef.current) {
              pendingRingOnGestureRef.current = false;
              playDirectMessageRing();
            }
          }).catch(() => {});
        } else if (pendingRingOnGestureRef.current && adminRingingEnabledRef.current) {
          pendingRingOnGestureRef.current = false;
          playDirectMessageRing();
        }
      } catch {}
    };
    window.addEventListener('pointerdown', unlockAudio, { passive: true });
    window.addEventListener('touchstart', unlockAudio, { passive: true });
    window.addEventListener('keydown', unlockAudio, { passive: true });
    return () => {
      window.removeEventListener('pointerdown', unlockAudio);
      window.removeEventListener('touchstart', unlockAudio);
      window.removeEventListener('keydown', unlockAudio);
    };
  }, []);

  useEffect(() => {
    if (pwa.justInstalledMessage) {
      showToast(pwa.justInstalledMessage, 'success');
      pwa.clearInstalledMessage();
    }
  }, [pwa.justInstalledMessage]);

  const persistDismissedDmId = (dmId: string) => {
    dismissedDmIdsRef.current.add(dmId);
    if (!user?.id) return;
    try {
      const arr = Array.from(dismissedDmIdsRef.current).slice(-100);
      localStorage.setItem(`uads_dismissed_dm_ids_${user.id}`, JSON.stringify(arr));
    } catch {}
  };

  const closeDirectMsgModal = async (markRead = true) => {
    stopDirectMessageRing();
    if (viewingDirectMsg) {
      const targetId = viewingDirectMsg.id;
      persistDismissedDmId(targetId);
      // Optimistically mark read in local state immediately so banner/modal NEVER re-appears on poll
      setDirectMessages((prev) =>
        prev.map((m) => (m.id === targetId ? { ...m, isRead: true } : m))
      );
      setViewingDirectMsg(null);
      if (markRead && !viewingDirectMsg.isRead) {
        await api.markDirectMessageRead(targetId).catch(() => {});
        await loadNotifications();
      }
      return;
    }
    setViewingDirectMsg(null);
  };

  // Item #1 & #13: Clear 3-second ringing sound when Admin/Super Admin Direct Message arrives (respects Super Admin ON/OFF toggle)
  const playDirectMessageRing = () => {
    if (!adminRingingEnabledRef.current) return;
    try {
      const AudioCtx = window.AudioContext || (window as any).webkitAudioContext;
      if (!AudioCtx) return;
      if (!audioCtxRef.current || audioCtxRef.current.state === 'closed') {
        audioCtxRef.current = new AudioCtx();
      }
      const ctx = audioCtxRef.current;
      if (ctx.state === 'suspended') {
        pendingRingOnGestureRef.current = true;
        ctx.resume().then(() => {
          if (ctx.state === 'running' && adminRingingEnabledRef.current) {
            pendingRingOnGestureRef.current = false;
            playDirectMessageRing();
          }
        }).catch(() => {});
        return;
      }
      stopDirectMessageRing();
      // Crisp 3.0-second telephone/bell ringtone (3 bursts of 0.85s separated by 0.15s = 3.0s total)
      const now = ctx.currentTime;
      const bursts = [0, 1.0, 2.0];
      const createdOscs: OscillatorNode[] = [];

      bursts.forEach((offset) => {
        // Dual harmonic bell tones (880Hz + 1174.66Hz alternating rapidly for classic ring clarity)
        for (let step = 0; step < 6; step++) {
          const stepStart = now + offset + step * 0.13;
          const freq = step % 2 === 0 ? 987.77 : 1318.51;
          const osc = ctx.createOscillator();
          const gain = ctx.createGain();
          osc.type = 'triangle';
          osc.frequency.value = freq;
          gain.gain.setValueAtTime(0.001, stepStart);
          gain.gain.exponentialRampToValueAtTime(0.32, stepStart + 0.02);
          gain.gain.exponentialRampToValueAtTime(0.001, stepStart + 0.12);
          osc.connect(gain);
          gain.connect(ctx.destination);
          osc.start(stepStart);
          osc.stop(stepStart + 0.13);
          createdOscs.push(osc);
        }
      });

      activeRingNodesRef.current = createdOscs;
    } catch {
      // Fallback: visual modal & banner always show
    }
  };

  // Close dropdowns on outside click or Escape
  useEffect(() => {
    const onClickOutside = (e: MouseEvent) => {
      if (topBarRef.current && !topBarRef.current.contains(e.target as Node)) {
        setOpenMenu('none');
      }
    };
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setOpenMenu('none');
        setSignOutConfirmOpen(false);
      }
    };
    document.addEventListener('mousedown', onClickOutside);
    document.addEventListener('keydown', onKeyDown);
    return () => {
      document.removeEventListener('mousedown', onClickOutside);
      document.removeEventListener('keydown', onKeyDown);
    };
  }, []);

  const loadNotifications = async () => {
    try {
      const [res, dmRes, ringRes] = await Promise.all([
        api.getNotifications(1, 50),
        api.getMyDirectMessages().catch(() => ({ success: false, data: [] })),
        api.getDirectMessageRingingConfig().catch(() => ({ success: false, data: { enabled: true } })),
      ]);
      if (ringRes?.success && typeof ringRes.data?.enabled === 'boolean') {
        adminRingingEnabledRef.current = ringRes.data.enabled;
        setAdminRingingEnabled(ringRes.data.enabled);
      }
      let notifUnread = 0;
      if (res.success && res.data) {
        const list = res.data.notifications || res.data.items || (Array.isArray(res.data) ? res.data : []);
        setNotifications(list);
        notifUnread =
          typeof res.data.unreadCount === 'number'
            ? res.data.unreadCount
            : list.filter((n: NotificationItem) => !n.isRead).length;
      }
      let dmUnread = 0;
      if (dmRes.success && Array.isArray(dmRes.data)) {
        // Respect any locally dismissed DMs so clicking × NEVER lets the notification reappear
        const normalizedDms = dmRes.data.map((m: AdminDirectMessageItem) =>
          dismissedDmIdsRef.current.has(m.id) ? { ...m, isRead: true } : m
        );
        setDirectMessages(normalizedDms);
        const unreadDms = normalizedDms.filter((m: AdminDirectMessageItem) => !m.isRead);
        dmUnread = unreadDms.length;
        // Auto-open inbox modal & play 3-second ring (if Super Admin ringing is ON) unless opened from outside Push Notification
        const nextUnreadToPopup = unreadDms.find(
          (m: AdminDirectMessageItem) =>
            !dismissedDmIdsRef.current.has(m.id) && !pushOpenedDmIdsRef.current.has(m.id)
        );
        const hasBrandNewUnread = unreadDms.some(
          (m: AdminDirectMessageItem) =>
            !seenUnreadDmIdsRef.current.has(m.id) &&
            !dismissedDmIdsRef.current.has(m.id) &&
            !pushOpenedDmIdsRef.current.has(m.id)
        );
        if (hasBrandNewUnread) {
          unreadDms.forEach((m: AdminDirectMessageItem) => seenUnreadDmIdsRef.current.add(m.id));
          if (adminRingingEnabledRef.current) {
            playDirectMessageRing();
          }
        }
        if (nextUnreadToPopup && !viewingDirectMsg) {
          setViewingDirectMsg(nextUnreadToPopup);
        }
      }
      setUnreadCount(notifUnread + dmUnread);
    } catch {
      // silent
    }
  };

  const loadRankSummary = async () => {
    try {
      const res = await api.getReferralRankProgress();
      if (res.success && res.data) {
        setReferralRank(res.data.currentRank || 'New');
        setQualifiedReferrals(res.data.qualifiedReferrals || 0);
      }
    } catch {
      // silent
    }
  };

  useEffect(() => {
    refreshUser();
    refreshWallet();
    loadNotifications();
    loadRankSummary();
    // Retest Item #9: Auto-refresh wallet balance every 10s + on window focus so admin credits appear without page reload!
    const interval = setInterval(() => {
      refreshWallet();
      loadNotifications();
      refreshUser();
    }, 10000);
    const onFocus = () => {
      refreshWallet();
      loadNotifications();
    };
    window.addEventListener('focus', onFocus);
    return () => {
      clearInterval(interval);
      window.removeEventListener('focus', onFocus);
    };
  }, []);

  // Also refresh wallet immediately when switching tabs (e.g., landing on Packages / Deposit / Withdraw)
  useEffect(() => {
    refreshWallet();
  }, [activeTab]);

  const handleMarkRead = async (id: string) => {
    await api.markNotificationRead(id).catch(() => {});
    await loadNotifications();
  };

  const handleMarkAllRead = async () => {
    await Promise.all([
      api.markAllNotificationsRead().catch(() => {}),
      ...directMessages
        .filter((m) => !m.isRead)
        .map((m) => api.markDirectMessageRead(m.id).catch(() => {})),
    ]);
    await loadNotifications();
    showToast('All notifications and messages marked as read.', 'success');
  };

  const navigateInternal = (target: string, state?: any) => {
    setOpenMenu('none');
    if (target === 'player' && state?.videoId) {
      setActivePlayerVideoId(state.videoId);
      setActiveTab('player');
    } else if (target === 'packages') {
      setPackagesAutoSelectTier(state?.autoSelectTier || null);
      setActiveTab('packages');
    } else if (target === 'deposit') {
      setPackagesAutoSelectTier(null);
      if (state?.prefillAmountUSD) {
        setDepositPrefill({
          amountUSD: String(state.prefillAmountUSD),
          packageId: state.packageId || undefined,
          packageName: state.packageName || undefined,
          isUpgrade: Boolean(state.isUpgrade),
        });
      } else {
        setDepositPrefill(null);
      }
      setActiveTab('deposit');
    } else if (
      [
        'overview',
        'videos',
        'withdrawal',
        'transactions',
        'referrals',
        'support',
        'profile',
        'settings',
        'notifications',
      ].includes(target)
    ) {
      setPackagesAutoSelectTier(null);
      setDepositPrefill(null);
      setActiveTab(target as UserTab);
      if (target === 'overview') refreshUser();
    } else if (target === 'wallet') {
      setPackagesAutoSelectTier(null);
      setActiveTab('overview');
      refreshUser();
    }
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const handleNotificationClick = async (n: NotificationItem) => {
    setOpenMenu('none');
    if (!n.isRead) {
      await handleMarkRead(n.id);
    }
    const dest = getNotificationDestination(n);
    navigateInternal(dest);
  };

  const handleCopyCode = (val: string | undefined, field: 'link' | 'ref', label: string) => {
    if (!val) return;
    navigator.clipboard.writeText(val);
    setCopiedField(field);
    showToast(`${label} copied.`, 'success');
    setTimeout(() => setCopiedField(null), 1800);
  };

  // Part 1 Rule 3: ONLY show earned balances (Video Ad Rewards + Referral + Bonuses) — NEVER paid-in deposit money!
  const videoCents = wallet?.USD?.videoRewardsCents ?? 0;
  const referralCents = wallet?.USD?.referralCents ?? 0;
  const otherCents = wallet?.USD?.otherRewardsCents ?? 0;
  const totalEarningsCents = videoCents + referralCents + otherCents;
  const hasActivePackageLevel = Boolean(user?.accountLevel && user.accountLevel !== 'NEW_USER');

  const navGroups: Array<{
    label: string;
    items: Array<{ id: UserTab; label: string; icon: React.ReactNode }>;
  }> = [
    {
      label: 'Overview',
      items: [{ id: 'overview', label: t('home', 'Dashboard'), icon: <LayoutDashboard className="w-4 h-4" /> }],
    },
    {
      label: 'Earn',
      items: [
        { id: 'videos', label: t('ads', 'Ads'), icon: <PlaySquare className="w-4 h-4" /> },
        { id: 'packages', label: t('packages', 'Packages'), icon: <Layers className="w-4 h-4" /> },
      ],
    },
    {
      label: 'Money',
      items: [
        { id: 'deposit', label: t('deposit', 'Deposit'), icon: <ArrowDownLeft className="w-4 h-4" /> },
        { id: 'withdrawal', label: t('withdraw', 'Withdraw'), icon: <ArrowUpRight className="w-4 h-4" /> },
        { id: 'transactions', label: t('transactions', 'Transactions'), icon: <Receipt className="w-4 h-4" /> },
      ],
    },
    {
      label: 'Grow',
      items: [{ id: 'referrals', label: t('referrals', 'Referrals'), icon: <Users className="w-4 h-4" /> }],
    },
    {
      label: 'Help',
      items: [{ id: 'support', label: t('support', 'Support'), icon: <Headphones className="w-4 h-4" /> }],
    },
    {
      label: 'Account',
      items: [
        { id: 'profile', label: t('profile', 'Profile'), icon: <UserIcon className="w-4 h-4" /> },
        { id: 'settings', label: t('settings', 'Settings'), icon: <Settings className="w-4 h-4" /> },
      ],
    },
  ];

  const pageMeta = PAGE_TITLES[activeTab] || PAGE_TITLES.overview;
  // Issue #17a: Single unread count source (always matches bell badge & dropdown header)
  const unreadLabel = unreadCount > 99 ? '99+' : String(unreadCount);

  return (
    <div className="min-h-screen bg-slate-50 flex font-sans text-slate-900">
      {/* DESKTOP LEFT SIDEBAR (240px on xl+, collapses to 72px icon rail on md–lg) */}
      <aside className="hidden md:flex flex-col w-[72px] xl:w-[240px] shrink-0 bg-white border-r border-slate-200/90 sticky top-0 h-screen transition-all duration-200 z-30">
        {/* Clean Brand Logo (no "MEMBER PORTAL" pill) */}
        <button
          type="button"
          onClick={() => navigateInternal('overview')}
          className="h-[60px] px-4 xl:px-5 border-b border-slate-100 flex items-center justify-center xl:justify-start gap-2.5 cursor-pointer group shrink-0"
        >
          <div className="w-9 h-9 rounded-xl bg-gradient-to-br from-orange-500 to-amber-500 flex items-center justify-center shadow-xs group-hover:from-orange-600 group-hover:to-amber-600 transition-colors shrink-0">
            <PlaySquare className="w-5 h-5 text-white stroke-[2.3]" />
          </div>
          <span className="hidden xl:inline text-lg font-extrabold tracking-tight text-slate-900">
            U-<span className="text-orange-600">ADS</span>
          </span>
        </button>

        {/* Grouped Navigation */}
        <nav className="flex-1 overflow-y-auto py-4 px-2 xl:px-3 space-y-5">
          {navGroups.map((group) => (
            <div key={group.label} className="space-y-1">
              <div className="hidden xl:block px-3 pb-1 text-[10px] font-bold uppercase tracking-wider text-slate-400">
                {group.label}
              </div>
              {group.items.map((item) => {
                const isActive =
                  activeTab === item.id || (item.id === 'videos' && activeTab === 'player');
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => navigateInternal(item.id)}
                    title={item.label}
                    className={`w-full relative flex items-center justify-center xl:justify-start gap-3 px-2.5 xl:px-3 h-10 rounded-[10px] text-xs font-bold transition-all duration-150 cursor-pointer ${
                      isActive
                        ? 'bg-orange-50 text-orange-700'
                        : 'text-slate-600 hover:bg-slate-100 hover:text-slate-900'
                    }`}
                  >
                    {isActive && (
                      <span className="absolute left-0 top-2 bottom-2 w-[3px] rounded-r-full bg-orange-500" />
                    )}
                    <span className={isActive ? 'text-orange-600' : 'text-slate-400'}>
                      {item.icon}
                    </span>
                    <span className="hidden xl:inline truncate">{item.label}</span>
                  </button>
                );
              })}
            </div>
          ))}
        </nav>

        {/* Pinned Bottom Account Standing Card (Part 7: Package-driven level, no old progress bar!) */}
        <div className="p-3 border-t border-slate-100 shrink-0">
          <button
            type="button"
            onClick={() => navigateInternal(hasActivePackageLevel ? 'profile' : 'packages')}
            title={
              hasActivePackageLevel
                ? `${formatAccountLevelLabel(user?.accountLevel)} · ${referralRank} Rank`
                : `${referralRank} Rank`
            }
            className="w-full p-2.5 xl:p-3.5 rounded-xl bg-orange-50/50 hover:bg-orange-50 border border-orange-200/70 text-left transition-all cursor-pointer space-y-1.5"
          >
            <div className="flex items-center justify-center xl:justify-between gap-2">
              <div className="flex items-center gap-1.5 min-w-0">
                <Award className="w-4 h-4 text-orange-600 shrink-0" />
                <span className="hidden xl:inline text-xs font-extrabold text-slate-900 truncate">
                  {hasActivePackageLevel ? formatAccountLevelLabel(user?.accountLevel) : `${referralRank} Rank`}
                </span>
              </div>
              {hasActivePackageLevel && (
                <span className="hidden xl:inline text-[10px] font-bold text-orange-700 bg-white px-1.5 py-0.5 rounded border border-orange-200 shrink-0">
                  {referralRank}
                </span>
              )}
            </div>
            <div className="hidden xl:block text-[10px] text-slate-500 font-medium">
              {hasActivePackageLevel
                ? 'Active Lifetime Package'
                : 'Activate a package to unlock ads'}
            </div>
          </button>
        </div>
      </aside>

      {/* RIGHT WORKSPACE COLUMN */}
      <div className="flex-1 flex flex-col min-w-0">
        {/* SLIM SINGLE-ROW TOP BAR (60px) — Company Logo on Left (Mobile + Desktop), Compact Controls on Right */}
        <header
          ref={topBarRef}
          className="sticky top-0 z-30 h-[60px] bg-white/95 backdrop-blur-md border-b border-slate-200/90 px-2.5 sm:px-6 flex items-center justify-between gap-1.5 sm:gap-3"
        >
          {/* Left: Company Logo on Top Bar (always visible on BOTH mobile and desktop!) */}
          <div className="flex items-center gap-1.5 sm:gap-2.5 min-w-0 shrink-0">
            <button
              type="button"
              onClick={() => navigateInternal('overview')}
              className="flex items-center gap-1.5 sm:gap-2 cursor-pointer group shrink-0"
              aria-label="U-Ads Home"
            >
              <div className="w-7 h-7 sm:w-8 sm:h-8 rounded-lg sm:rounded-xl bg-gradient-to-br from-orange-500 to-amber-500 text-white font-black text-xs sm:text-sm flex items-center justify-center shadow-xs group-hover:scale-105 transition-transform shrink-0">
                U
              </div>
              <span className="text-sm sm:text-lg font-black tracking-tight text-slate-900 whitespace-nowrap">
                U-<span className="text-orange-600">ADS</span>
              </span>
            </button>
          </div>

          {/* Right: Theme Switcher · Language · Earnings Balance · Bell · Account Menu */}
          <div className="flex items-center gap-1 sm:gap-2 shrink-0">
            {/* Part 2 #2: Member Theme Switcher (Orange / Green — persisted to member account) */}
            <div
              className="inline-flex items-center p-0.5 rounded-[10px] bg-slate-100 border border-slate-200"
              role="group"
              aria-label="Website theme"
            >
              <button
                type="button"
                onClick={() => {
                  setMemberTheme('orange');
                  showToast('Orange theme applied & saved to your account.', 'success');
                }}
                title="Orange Theme (White Background)"
                className={`px-1.5 sm:px-2 py-1 rounded-[8px] text-[10px] font-extrabold flex items-center gap-1 transition-all cursor-pointer ${
                  theme === 'orange'
                    ? 'bg-white text-slate-900 shadow-xs'
                    : 'text-slate-500 hover:text-slate-800'
                }`}
              >
                <span className="w-2.5 h-2.5 rounded-full bg-[#f97316] shrink-0" />
                <span className="hidden sm:inline">Orange</span>
              </button>
              <button
                type="button"
                onClick={() => {
                  setMemberTheme('green');
                  showToast('Green theme applied & saved to your account.', 'success');
                }}
                title="Green Theme"
                className={`px-1.5 sm:px-2 py-1 rounded-[8px] text-[10px] font-extrabold flex items-center gap-1 transition-all cursor-pointer ${
                  theme === 'green'
                    ? 'bg-white text-slate-900 shadow-xs'
                    : 'text-slate-500 hover:text-slate-800'
                }`}
              >
                <span className="w-2.5 h-2.5 rounded-full bg-[#059669] shrink-0" />
                <span className="hidden sm:inline">Green</span>
              </button>
            </div>

            {/* Language Selector (data-notranslate keeps native language names crisp!) */}
            <div className="relative" data-notranslate="true">
              <button
                type="button"
                onClick={() => setOpenMenu(openMenu === 'lang' ? 'none' : 'lang')}
                className="h-8 sm:h-9 px-1.5 sm:px-2.5 rounded-[10px] border border-slate-200 bg-slate-50 hover:bg-slate-100 text-slate-700 text-[11px] font-bold flex items-center gap-1 cursor-pointer"
                aria-label="Language"
                title="Change language"
              >
                <Globe className="w-3.5 h-3.5 text-orange-500 shrink-0" />
                <span>{lang}</span>
              </button>
              {openMenu === 'lang' && (
                <div className="absolute right-0 mt-2 w-36 bg-white rounded-xl border border-slate-200 shadow-xl z-50 py-1 animate-dropdown-in">
                  {SUPPORTED_LANGUAGES.map((item) => (
                    <button
                      key={item.code}
                      type="button"
                      onClick={() => {
                        setLang(item.code);
                        setOpenMenu('none');
                      }}
                      className={`w-full px-3 py-1.5 text-left text-xs flex items-center justify-between hover:bg-orange-50 cursor-pointer ${
                        lang === item.code ? 'font-extrabold text-orange-600 bg-orange-50/50' : 'text-slate-700 font-medium'
                      }`}
                    >
                      <span>{item.native}</span>
                      <span className="text-[10px] text-slate-400">{item.code}</span>
                    </button>
                  ))}
                </div>
              )}
            </div>

            {/* 1. Earnings-Only Balance Dropdown (Rule 3: NEVER includes paid-in deposit money!) */}
            <div className="relative">
              <button
                type="button"
                onClick={() => setOpenMenu(openMenu === 'balance' ? 'none' : 'balance')}
                className={`h-8 sm:h-9 px-2 sm:px-3 rounded-[10px] border text-[11px] sm:text-xs font-bold flex items-center gap-1 sm:gap-1.5 transition-all cursor-pointer ${
                  openMenu === 'balance'
                    ? 'bg-orange-50 border-orange-300 text-orange-800'
                    : 'bg-slate-50 hover:bg-slate-100 border-slate-200 text-slate-900'
                }`}
              >
                <span className="tabular-nums font-extrabold">
                  {walletLoaded ? formatUSD(totalEarningsCents) : '…'}
                </span>
                <ChevronDown
                  className={`w-3.5 h-3.5 text-slate-400 transition-transform duration-150 ${
                    openMenu === 'balance' ? 'rotate-180' : ''
                  }`}
                />
              </button>

              {openMenu === 'balance' && (
                <div className="absolute right-0 mt-2 w-72 bg-white rounded-2xl border border-slate-200 shadow-xl z-50 overflow-hidden animate-dropdown-in">
                  <div className="px-4 py-3 bg-orange-50/60 border-b border-orange-100">
                    <div className="text-[11px] font-semibold text-orange-800">Total Withdrawable Earnings</div>
                    <div className="text-lg font-extrabold text-slate-900 tabular-nums">
                      {formatUSD(totalEarningsCents)}
                    </div>
                  </div>
                  <div className="p-3 space-y-2 text-xs">
                    <div className="flex items-center justify-between py-1 px-2 rounded-lg hover:bg-slate-50">
                      <span className="text-slate-600 font-medium">Video Ad Rewards</span>
                      <span className="font-bold text-emerald-700 tabular-nums">{formatUSD(videoCents)}</span>
                    </div>
                    <div className="flex items-center justify-between py-1 px-2 rounded-lg hover:bg-slate-50">
                      <span className="text-slate-600 font-medium">Referral Earnings</span>
                      <span className="font-bold text-emerald-700 tabular-nums">{formatUSD(referralCents)}</span>
                    </div>
                    <div className="flex items-center justify-between py-1 px-2 rounded-lg hover:bg-slate-50">
                      <span className="text-slate-600 font-medium">Bonuses</span>
                      <span className="font-bold text-emerald-700 tabular-nums">{formatUSD(otherCents)}</span>
                    </div>
                  </div>
                  <div className="p-3 pt-0 grid grid-cols-2 gap-2">
                    <button
                      type="button"
                      onClick={() => navigateInternal('deposit')}
                      className="btn-primary !h-9 w-full"
                    >
                      Deposit
                    </button>
                    <button
                      type="button"
                      onClick={() => navigateInternal('withdrawal')}
                      className="btn-secondary !h-9 w-full"
                    >
                      Withdraw
                    </button>
                  </div>
                </div>
              )}
            </div>

            {/* 2. Notification Bell (True unread count, single source, 99+ cap) */}
            <div className="relative">
              <button
                type="button"
                onClick={() => {
                  const next = openMenu === 'notif' ? 'none' : 'notif';
                  setOpenMenu(next);
                  if (next === 'notif') loadNotifications();
                }}
                className={`relative w-8 h-8 sm:w-9 sm:h-9 rounded-[10px] border flex items-center justify-center transition-colors cursor-pointer ${
                  openMenu === 'notif'
                    ? 'bg-emerald-50 border-emerald-300 text-emerald-700'
                    : 'bg-slate-50 hover:bg-slate-100 border-slate-200 text-slate-600 hover:text-slate-900'
                }`}
                aria-label="Notifications"
                title="Notifications"
              >
                <Bell className="w-4 h-4" />
                {unreadCount > 0 && (
                  <span className="absolute -top-1.5 -right-1.5 min-w-[18px] h-[18px] px-1 rounded-full bg-rose-600 text-white text-[10px] font-extrabold flex items-center justify-center tabular-nums">
                    {unreadLabel}
                  </span>
                )}
              </button>

              {openMenu === 'notif' && (
                <div className="absolute right-0 mt-2 w-80 sm:w-96 bg-white rounded-2xl border border-slate-200 shadow-xl z-50 overflow-hidden animate-dropdown-in">
                  <div className="px-4 py-3 bg-slate-50 border-b border-slate-100 flex items-center justify-between">
                    <span className="text-xs font-bold text-slate-900">
                      Notifications ({unreadCount} unread)
                    </span>
                    {unreadCount > 0 && (
                      <button
                        type="button"
                        onClick={handleMarkAllRead}
                        className="text-[11px] font-bold text-emerald-700 hover:underline flex items-center gap-1 cursor-pointer"
                      >
                        <CheckCheck className="w-3.5 h-3.5" />
                        Mark all read
                      </button>
                    )}
                  </div>

                  <div className="max-h-80 overflow-y-auto divide-y divide-slate-100">
                    {/* Admin Direct Messages (Part 6 #2) */}
                    {directMessages.length > 0 && (
                      <div className="bg-orange-50/40">
                        <div className="px-4 py-1.5 text-[10px] font-extrabold uppercase tracking-wider text-orange-700 border-b border-orange-100">
                          Messages from U-Ads Administration
                        </div>
                        {directMessages.slice(0, 4).map((dm) => (
                          <button
                            key={dm.id}
                            type="button"
                            onClick={async () => {
                              setOpenMenu('none');
                              setViewingDirectMsg(dm);
                              if (!dm.isRead) {
                                await api.markDirectMessageRead(dm.id).catch(() => {});
                                loadNotifications();
                              }
                            }}
                            className={`w-full text-left px-4 py-3 flex items-start gap-3 transition-colors cursor-pointer ${
                              dm.isRead ? 'bg-white hover:bg-slate-50' : 'bg-orange-50/70 hover:bg-orange-100/60'
                            }`}
                          >
                            <div className="flex-1 min-w-0 space-y-0.5">
                              <div className="flex items-center justify-between gap-2">
                                <span className="text-xs font-extrabold text-slate-900 truncate">
                                  📩 {dm.subject}
                                </span>
                                {!dm.isRead && <span className="w-2 h-2 rounded-full bg-orange-500 shrink-0" />}
                              </div>
                              <p className="text-[11px] text-slate-600 whitespace-pre-wrap break-words leading-snug">
                                {dm.message}
                              </p>
                              <div className="text-[10px] text-slate-400">
                                {dm.attachmentUrl ? '📎 Screenshot attached · ' : ''}
                                {formatRelativeTime(dm.createdAt)}
                              </div>
                            </div>
                          </button>
                        ))}
                      </div>
                    )}
                    {notifications.length === 0 && directMessages.length === 0 ? (
                      <div className="p-8 text-center text-xs text-slate-400">
                        No notifications yet.
                      </div>
                    ) : (
                      notifications.slice(0, 8).map((n) => (
                        <button
                          key={n.id}
                          type="button"
                          onClick={() => handleNotificationClick(n)}
                          className={`w-full text-left px-4 py-3 flex items-start gap-3 transition-colors cursor-pointer ${
                            n.isRead ? 'bg-white hover:bg-slate-50' : 'bg-emerald-50/40 hover:bg-emerald-50/80'
                          }`}
                        >
                          <div className="w-8 h-8 rounded-lg bg-white border border-slate-200 flex items-center justify-center shrink-0 mt-0.5">
                            {getNotificationIcon(n)}
                          </div>
                          <div className="flex-1 min-w-0 space-y-0.5">
                            <div className="flex items-center justify-between gap-2">
                              <span className="text-xs font-bold text-slate-900 truncate">{n.title}</span>
                              {!n.isRead && <span className="w-2 h-2 rounded-full bg-emerald-600 shrink-0" />}
                            </div>
                            <p className="text-[11px] text-slate-600 whitespace-pre-wrap break-words leading-snug">
                              {n.message || n.body || 'Account activity update'}
                            </p>
                            <div className="text-[10px] text-slate-400">
                              {formatRelativeTime(n.createdAt)}
                            </div>
                          </div>
                        </button>
                      ))
                    )}
                  </div>

                  <div className="p-2.5 bg-slate-50 border-t border-slate-100">
                    <button
                      type="button"
                      onClick={() => navigateInternal('notifications')}
                      className="w-full py-2 rounded-lg text-xs font-bold text-emerald-700 hover:bg-emerald-50 transition-colors cursor-pointer"
                    >
                      View all notifications
                    </button>
                  </div>
                </div>
              )}
            </div>

            {/* 2.5 One-Click "Download u-ads.com" (PWA Home Screen Shortcut) */}
            {pwa.canInstall && (
              <button
                type="button"
                onClick={pwa.triggerInstall}
                title="Download u-ads.com shortcut to your home screen"
                className="h-8 sm:h-9 px-2.5 sm:px-3 rounded-[10px] bg-orange-600 hover:bg-orange-700 text-white text-[11px] font-bold flex items-center gap-1.5 shadow-xs transition-colors cursor-pointer shrink-0"
              >
                <Download className="w-3.5 h-3.5 shrink-0" />
                <span className="hidden md:inline">Download u-ads.com</span>
                <span className="md:hidden">App</span>
              </button>
            )}

            {/* 3. Top-Right Account Menu (Desktop Only — hidden on mobile since bottom bar has Profile button, Item #14) */}
            <div className="relative hidden md:block">
              <button
                type="button"
                onClick={() => setOpenMenu(openMenu === 'avatar' ? 'none' : 'avatar')}
                aria-label="Account Menu"
                title="Account, Referral Link & Settings"
                className={`h-8 sm:h-9 px-2 sm:px-2.5 rounded-[10px] border flex items-center gap-1.5 transition-colors cursor-pointer ${
                  openMenu === 'avatar'
                    ? 'bg-orange-50 border-orange-300 text-orange-700'
                    : 'bg-slate-50 hover:bg-slate-100 border-slate-200 text-slate-700'
                }`}
              >
                <UserIcon className="w-4 h-4 shrink-0" />
                <ChevronDown
                  className={`hidden sm:block w-3.5 h-3.5 text-slate-400 transition-transform duration-150 ${
                    openMenu === 'avatar' ? 'rotate-180' : ''
                  }`}
                />
              </button>

              {openMenu === 'avatar' && (
                <div className="absolute right-0 mt-2 w-72 max-w-[calc(100vw-1.5rem)] bg-white rounded-2xl border border-slate-200 shadow-xl z-50 overflow-hidden animate-dropdown-in">
                  {/* Account Info + Shareable Referral Link + Referral Code (No Member ID) */}
                  <div className="p-4 bg-slate-50 border-b border-slate-100 space-y-2.5">
                    <div>
                      <div className="text-sm font-bold text-slate-900 truncate">{user?.fullName}</div>
                      <div className="text-[11px] text-slate-500 truncate">{user?.email}</div>
                    </div>

                    {user?.referralCode && (
                      <>
                        {/* 1. Shareable Referral Link */}
                        <div className="flex items-center justify-between gap-2 px-2.5 py-2 rounded-lg bg-white border border-orange-200 text-[11px]">
                          <div className="min-w-0 flex-1">
                            <span className="text-[9px] uppercase font-bold text-orange-600 block leading-none mb-0.5">
                              Referral Link
                            </span>
                            <span className="font-mono font-bold text-slate-800 block truncate text-[10px]">
                              {`${window.location.origin}/?ref=${user.referralCode}`}
                            </span>
                          </div>
                          <button
                            type="button"
                            onClick={() =>
                              handleCopyCode(
                                `${window.location.origin}/?ref=${user.referralCode}`,
                                'link',
                                'Referral link'
                              )
                            }
                            className="text-orange-600 hover:underline font-bold flex items-center gap-1 cursor-pointer shrink-0"
                          >
                            {copiedField === 'link' ? <Check className="w-3 h-3" /> : <Copy className="w-3 h-3" />}
                            {copiedField === 'link' ? 'Copied' : 'Copy'}
                          </button>
                        </div>

                        {/* 2. Referral Code */}
                        <div className="flex items-center justify-between gap-2 px-2.5 py-1.5 rounded-lg bg-white border border-emerald-200 text-[11px]">
                          <div className="min-w-0">
                            <span className="text-[9px] uppercase font-bold text-slate-400 block leading-none mb-0.5">
                              Referral Code
                            </span>
                            <span className="font-mono font-extrabold text-emerald-700">{user.referralCode}</span>
                          </div>
                          <button
                            type="button"
                            onClick={() => handleCopyCode(user.referralCode, 'ref', 'Referral code')}
                            className="text-emerald-700 hover:underline font-bold flex items-center gap-1 cursor-pointer shrink-0"
                          >
                            {copiedField === 'ref' ? <Check className="w-3 h-3" /> : <Copy className="w-3 h-3" />}
                            {copiedField === 'ref' ? 'Copied' : 'Copy'}
                          </button>
                        </div>
                      </>
                    )}

                    <div className="flex items-center gap-1.5 pt-0.5">
                      {hasActivePackageLevel && (
                        <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-emerald-50 text-emerald-700 border border-emerald-200">
                          {formatAccountLevelLabel(user?.accountLevel)}
                        </span>
                      )}
                      <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-slate-200/70 text-slate-700">
                        {referralRank} Rank
                      </span>
                    </div>
                  </div>

                  {/* Menu Actions (Profile, Settings, Support, Sign Out) */}
                  <div className="p-2 space-y-0.5 text-xs">
                    <button
                      type="button"
                      onClick={() => navigateInternal('profile')}
                      className="w-full px-3 py-2 rounded-lg text-left font-semibold text-slate-700 hover:bg-slate-100 hover:text-slate-900 flex items-center gap-2.5 cursor-pointer"
                    >
                      <UserIcon className="w-4 h-4 text-slate-400" />
                      <span>Profile</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => navigateInternal('settings')}
                      className="w-full px-3 py-2 rounded-lg text-left font-semibold text-slate-700 hover:bg-slate-100 hover:text-slate-900 flex items-center gap-2.5 cursor-pointer"
                    >
                      <Settings className="w-4 h-4 text-slate-400" />
                      <span>Settings</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => navigateInternal('support')}
                      className="w-full px-3 py-2 rounded-lg text-left font-semibold text-slate-700 hover:bg-slate-100 hover:text-slate-900 flex items-center gap-2.5 cursor-pointer"
                    >
                      <Headphones className="w-4 h-4 text-slate-400" />
                      <span>Support</span>
                    </button>
                  </div>

                  <div className="p-2 border-t border-slate-100">
                    <button
                      type="button"
                      onMouseDown={(e) => {
                        e.preventDefault();
                        e.stopPropagation();
                        setOpenMenu('none');
                        logout();
                      }}
                      onClick={(e) => {
                        e.stopPropagation();
                        setOpenMenu('none');
                        logout();
                      }}
                      className="w-full px-3 py-2 rounded-lg text-left text-xs font-bold text-rose-600 hover:bg-rose-50 flex items-center gap-2.5 cursor-pointer"
                    >
                      <LogOut className="w-4 h-4" />
                      <span>Sign Out</span>
                    </button>
                  </div>
                </div>
              )}
            </div>
          </div>
        </header>

        {/* Item #48: Persistent Unread Admin Direct Message Alert Banner (NEVER auto-dismisses until member opens it!) */}
        {directMessages.some((m) => !m.isRead) && (
          <div className="w-full max-w-[1200px] mx-auto px-4 sm:px-6 lg:px-8 pt-4 space-y-2">
            {directMessages
              .filter((m) => !m.isRead)
              .map((dm) => (
                <div
                  key={dm.id}
                  className="p-4 rounded-2xl bg-orange-50 border-2 border-orange-400 shadow-sm flex flex-col sm:flex-row sm:items-center justify-between gap-3"
                >
                  <div className="min-w-0 space-y-0.5">
                    <div className="flex items-center gap-2 text-xs font-extrabold text-orange-800 uppercase tracking-wider">
                      <span className="w-2.5 h-2.5 rounded-full bg-orange-600 animate-pulse shrink-0" />
                      <span>New Direct Message from U-Ads Administration</span>
                    </div>
                    <div className="text-sm font-black text-slate-900 truncate">{dm.subject}</div>
                    <p className="text-xs text-slate-700 line-clamp-2">{dm.message}</p>
                  </div>
                  <button
                    type="button"
                    onClick={async () => {
                      setViewingDirectMsg(dm);
                      await api.markDirectMessageRead(dm.id).catch(() => {});
                      loadNotifications();
                    }}
                    className="btn-primary !h-9 !px-4 shrink-0"
                  >
                    Open &amp; Read Message
                  </button>
                </div>
              ))}
          </div>
        )}

        {/* MAIN PAGE CONTENT (key={activeTab} ensures smooth 200ms fade/slide on every page transition #16) */}
        <main
          key={activeTab}
          className="flex-1 w-full max-w-[1200px] mx-auto px-4 sm:px-6 lg:px-8 py-5 pb-24 md:pb-10 animate-page-in"
        >
          {/* Item #10: Time-of-day Greeting ONLY on Home page, right below top line */}
          {activeTab === 'overview' && (
            <div className="mb-4">
              <h1 className="text-lg sm:text-xl font-extrabold text-slate-900 tracking-tight">
                {(() => {
                  const hr = new Date().getHours();
                  const greet = hr < 12 ? 'Good Morning' : hr < 17 ? 'Good Afternoon' : 'Good Evening';
                  const displayName =
                    (user?.fullName && user.fullName.trim()) ||
                    (user?.email ? user.email.split('@')[0] : 'Member');
                  return `${greet}, ${displayName}`;
                })()}
              </h1>
            </div>
          )}

          {activeTab === 'overview' && (
            <WalletPage
              navigate={navigateInternal}
              referralRank={referralRank}
              onTriggerPwaInstall={pwa.triggerInstall}
            />
          )}
          {activeTab === 'videos' && (
            <div className="animate-page-in">
              <VideoCatalogPage navigate={navigateInternal} />
            </div>
          )}
          {activeTab === 'player' && activePlayerVideoId && (
            <div className="animate-page-in">
              <VideoPlayerPage videoId={activePlayerVideoId} navigate={navigateInternal} />
            </div>
          )}
          {activeTab === 'packages' && (
            <div className="animate-page-in">
              <PackagesPage
                navigate={navigateInternal}
                autoSelectTier={packagesAutoSelectTier}
                onAutoSelectHandled={() => setPackagesAutoSelectTier(null)}
              />
            </div>
          )}
          {activeTab === 'deposit' && (
            <div className="animate-page-in">
              <DepositPage
                navigate={navigateInternal}
                prefillAmountUSD={depositPrefill?.amountUSD || null}
                prefillPackageId={depositPrefill?.packageId || null}
                prefillPackageName={depositPrefill?.packageName || null}
                prefillIsUpgrade={Boolean(depositPrefill?.isUpgrade)}
                onClearPackageFlow={() => setDepositPrefill(null)}
              />
            </div>
          )}
          {activeTab === 'withdrawal' && (
            <div className="animate-page-in">
              <WithdrawalPage navigate={navigateInternal} />
            </div>
          )}
          {activeTab === 'transactions' && (
            <TransactionsPage navigate={navigateInternal} />
          )}
          {activeTab === 'referrals' && (
            <div className="animate-page-in">
              <ReferralsPage navigate={navigateInternal} />
            </div>
          )}
          {activeTab === 'support' && <SupportPage />}
          {activeTab === 'profile' && (
            <ProfilePage
              navigate={navigateInternal}
              referralRank={referralRank}
              qualifiedReferrals={qualifiedReferrals}
            />
          )}
          {activeTab === 'settings' && (
            <SettingsPage onRequestSignOut={() => logout()} />
          )}
          {activeTab === 'notifications' && (
            <NotificationsPage
              notifications={notifications}
              directMessages={directMessages}
              unreadCount={unreadCount}
              onMarkRead={handleMarkRead}
              onMarkAllRead={handleMarkAllRead}
              onSelectNotification={handleNotificationClick}
              onSelectDirectMessage={(dm) => {
                setViewingDirectMsg(dm);
                if (!dm.isRead) {
                  api.markDirectMessageRead(dm.id).then(() => loadNotifications()).catch(() => {});
                }
              }}
            />
          )}
        </main>

        {/* Minimal Legal-Only Footer on Desktop (Issue #17c: clear spacing around year & brand) */}
        <footer className="hidden md:flex items-center justify-between px-8 py-4 border-t border-slate-200/80 bg-white text-[11px] text-slate-400">
          <span>&copy; {new Date().getFullYear()} U-Ads Platform · USD-only audited ledger</span>
          <div className="flex items-center gap-4">
            <button
              type="button"
              onClick={() => setCompanyInfoOpen(true)}
              className="hover:text-orange-600 font-semibold transition-colors cursor-pointer"
            >
              Company Info &amp; Licenses
            </button>
            <button
              type="button"
              onClick={() => navigateInternal('support')}
              className="hover:text-orange-600 font-semibold transition-colors cursor-pointer"
            >
              Need help? Contact Support
            </button>
          </div>
        </footer>
        <CompanyInfoModal open={companyInfoOpen} onClose={() => setCompanyInfoOpen(false)} />
      </div>

      {/* MOBILE FIXED BOTTOM NAVIGATION BAR (Transparent glass bar, Item #11) */}
      <nav className="md:hidden fixed bottom-0 left-0 right-0 z-40 bg-transparent backdrop-blur-md border-t border-slate-200/50 px-2 h-16 pb-[env(safe-area-inset-bottom)] grid grid-cols-5 items-center">
        {[
          { id: 'overview' as UserTab, label: 'Home', icon: <LayoutDashboard className="w-5 h-5" /> },
          { id: 'videos' as UserTab, label: 'Ads', icon: <PlaySquare className="w-5 h-5" /> },
          { id: 'deposit' as UserTab, label: 'Deposit', icon: <ArrowDownLeft className="w-5 h-5" />, center: true },
          { id: 'referrals' as UserTab, label: 'Referrals', icon: <Users className="w-5 h-5" /> },
          { id: 'profile' as UserTab, label: 'Profile', icon: <UserIcon className="w-5 h-5" /> },
        ].map((item) => {
          const isActive =
            activeTab === item.id || (item.id === 'videos' && activeTab === 'player');
          if (item.center) {
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => navigateInternal(item.id)}
                className="flex flex-col items-center justify-center -mt-4 cursor-pointer"
              >
                <span className="w-12 h-12 rounded-2xl bg-gradient-to-br from-orange-500 to-orange-600 hover:from-orange-600 hover:to-amber-600 text-white shadow-md shadow-orange-500/30 flex items-center justify-center transition-transform active:scale-95">
                  {item.icon}
                </span>
                <span className="text-[10px] font-bold text-orange-600 mt-0.5">{item.label}</span>
              </button>
            );
          }
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => navigateInternal(item.id)}
              className={`min-h-[44px] flex flex-col items-center justify-center gap-0.5 text-[10px] font-bold transition-colors cursor-pointer ${
                isActive ? 'text-orange-600' : 'text-slate-500'
              }`}
            >
              {item.icon}
              <span>{item.label}</span>
            </button>
          );
        })}
      </nav>

      {/* Item #9: Promotional Popups (Up to 3, shown once per login/signup session on top side) */}
      <PromoPopupsBanner navigate={navigateInternal} />

      {/* Live Activity Popups — Smooth bottom-to-middle rising & fading continuous loop on Home & member pages */}
      {activeTab !== 'player' && <LiveActivityPopups hasBottomNav />}

      {/* Admin Direct Message Viewer Modal with Screenshot Lightbox — Auto-Opens & Rings Until Read/Closed */}
      {viewingDirectMsg && (
        <div
          onClick={() => closeDirectMsgModal(true)}
          className="fixed inset-0 z-50 bg-slate-950/60 backdrop-blur-xs flex items-center justify-center p-4"
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="bg-white rounded-2xl max-w-md w-full border-2 border-orange-400 p-6 space-y-4 shadow-2xl animate-modal-in"
          >
            <div className="flex items-start justify-between gap-2">
              <div>
                <div className="text-[10px] font-extrabold uppercase tracking-wider text-orange-600 flex items-center gap-1.5">
                  <span className="w-2 h-2 rounded-full bg-orange-500 animate-ping" />
                  Direct Message from U-Ads Admin
                </div>
                <h3 className="text-base font-extrabold text-slate-900 mt-0.5">
                  {viewingDirectMsg.subject}
                </h3>
                <div className="text-[11px] text-slate-500">
                  {viewingDirectMsg.sender?.fullName || 'Administration'} ·{' '}
                  {formatRelativeTime(viewingDirectMsg.createdAt)}
                </div>
              </div>
              <button
                type="button"
                onClick={() => closeDirectMsgModal(true)}
                className="p-1.5 rounded-lg hover:bg-slate-100 text-slate-400 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="p-4 rounded-xl bg-slate-50 border border-slate-200 text-xs text-slate-800 whitespace-pre-line leading-relaxed">
              {viewingDirectMsg.message}
            </div>
            {viewingDirectMsg.attachmentUrl && (
              <div className="space-y-1.5">
                <div className="text-[11px] font-bold text-slate-600">Attached Screenshot:</div>
                <img
                  src={viewingDirectMsg.attachmentUrl}
                  alt={viewingDirectMsg.attachmentName || 'Admin Attachment'}
                  className="w-full max-h-64 object-contain rounded-xl border border-slate-200 bg-slate-50"
                />
              </div>
            )}

            {/* 2-Way Direct Reply to Admin / Super Admin */}
            <form
              onSubmit={async (e) => {
                e.preventDefault();
                if (!dmReplyText.trim() || sendingDmReply) return;
                setSendingDmReply(true);
                try {
                  const res = await api.replyToDirectMessage(viewingDirectMsg.id, dmReplyText.trim());
                  if (res.success) {
                    showToast('Your reply has been sent to Administration!', 'success');
                    setDmReplyText('');
                    await closeDirectMsgModal(true);
                  } else {
                    showToast(res.error?.message || 'Failed to send reply.', 'error');
                  }
                } catch {
                  showToast('Error sending reply.', 'error');
                } finally {
                  setSendingDmReply(false);
                }
              }}
              className="space-y-2 pt-1 border-t border-slate-100"
            >
              <label className="block text-[11px] font-bold text-slate-700">Reply to Administration</label>
              <div className="flex items-center gap-2">
                <input
                  type="text"
                  value={dmReplyText}
                  onChange={(e) => setDmReplyText(e.target.value)}
                  placeholder="Type your reply..."
                  className="flex-1 px-3 py-2 rounded-xl bg-slate-50 border border-slate-200 text-xs text-slate-900 focus:border-orange-500"
                />
                <button
                  type="submit"
                  disabled={sendingDmReply || !dmReplyText.trim()}
                  className="px-3.5 py-2 rounded-xl bg-orange-600 hover:bg-orange-700 disabled:opacity-50 text-white text-xs font-bold cursor-pointer shrink-0"
                >
                  {sendingDmReply ? 'Sending…' : 'Reply'}
                </button>
              </div>
            </form>

            <button
              type="button"
              onClick={() => closeDirectMsgModal(true)}
              className="btn-secondary w-full"
            >
              Mark as Read &amp; Close
            </button>
          </div>
        </div>
      )}

      {/* PWA Add to Home Screen Guide (iPhone Safari / Chrome iOS / In-App Browser / Android fallback — Items #2 & #12) */}
      {pwa.showIosGuide && (
        <div
          onClick={() => pwa.setShowIosGuide(false)}
          className="fixed inset-0 z-50 bg-slate-950/60 backdrop-blur-xs flex items-center justify-center p-4"
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="bg-white rounded-2xl max-w-sm w-full border border-orange-200 p-6 space-y-4 shadow-2xl"
          >
            <div className="flex items-start justify-between gap-2">
              <div className="flex items-center gap-2.5">
                <div className="w-10 h-10 rounded-xl bg-orange-600 text-white flex items-center justify-center shrink-0">
                  <Smartphone className="w-5 h-5" />
                </div>
                <div>
                  <h3 className="text-sm font-extrabold text-slate-900">Add U-Ads to Home Screen</h3>
                  <p className="text-[11px] text-slate-500">
                    {pwa.isIos ? 'iPhone / iPad Home Screen Shortcut' : '1-Tap Web App Shortcut'}
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => pwa.setShowIosGuide(false)}
                className="p-1.5 rounded-lg hover:bg-slate-100 text-slate-400 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="space-y-2.5 text-xs text-slate-700 leading-relaxed bg-slate-50 border border-slate-200 rounded-xl p-3.5">
              {pwa.isInAppBrowser ? (
                <>
                  <p className="text-amber-800 font-bold">
                    You opened this link inside an in-app browser (WhatsApp / Telegram / Instagram), which blocks Home Screen shortcuts.
                  </p>
                  <p><strong>Step 1:</strong> Tap <strong>Copy Link</strong> below and open it in <strong>{pwa.isIos ? 'Safari' : 'Chrome'}</strong>.</p>
                  <p><strong>Step 2:</strong> {pwa.isIos ? 'In Safari, tap Share (□↑) → Add to Home Screen → Add.' : 'In Chrome, tap Download u-ads.com → Install.'}</p>
                  <button
                    type="button"
                    onClick={() => {
                      navigator.clipboard.writeText(window.location.origin);
                      showToast('Link copied! Paste it into Safari / Chrome to install.', 'success');
                    }}
                    className="w-full mt-1 py-2 px-3 rounded-xl bg-slate-900 text-white font-bold text-xs flex items-center justify-center gap-1.5 cursor-pointer"
                  >
                    <Copy className="w-3.5 h-3.5" />
                    Copy {window.location.host} Link
                  </button>
                </>
              ) : pwa.isIosChrome ? (
                <>
                  <p><strong>Step 1:</strong> Tap the <strong>Share (□↑)</strong> icon at the <strong>top-right</strong> of Chrome&apos;s address bar.</p>
                  <p><strong>Step 2:</strong> Scroll down and tap <strong>&ldquo;Add to Home Screen&rdquo;</strong>, then tap <strong>Add</strong>.</p>
                  <p className="text-[11px] text-slate-500">
                    Tip: For full push notification support on iPhone, you can also open <strong>{window.location.host}</strong> in Safari and tap Share → Add to Home Screen.
                  </p>
                </>
              ) : pwa.isIos ? (
                <>
                  <p><strong>Step 1:</strong> Tap the <strong>Share (□↑)</strong> button at the <strong>bottom center</strong> of Safari.</p>
                  <p><strong>Step 2:</strong> Scroll down and tap <strong>&ldquo;Add to Home Screen&rdquo;</strong>, then tap <strong>Add</strong> at the top-right.</p>
                  <p className="text-[11px] text-emerald-700 font-semibold pt-1">
                    The U-Ads icon will appear on your iPhone home screen immediately!
                  </p>
                </>
              ) : (
                <>
                  <p><strong>Step 1:</strong> Tap your browser menu (<strong>⋮</strong>) at the top-right corner.</p>
                  <p><strong>Step 2:</strong> Tap <strong>&ldquo;Add to Home screen&rdquo;</strong> or <strong>&ldquo;Install app&rdquo;</strong>.</p>
                  <p className="text-[11px] text-emerald-700 font-semibold pt-1">
                    U-Ads will appear directly on your phone home screen like a native app — no APK download required!
                  </p>
                </>
              )}
            </div>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => pwa.setShowIosGuide(false)}
                className="btn-secondary flex-1"
              >
                Close
              </button>
              <button
                type="button"
                onClick={pwa.markManualInstallDone}
                className="btn-primary flex-1"
              >
                I Added It ✓
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Confirmed Sign Out Modal (onMouseDown stopPropagation ensures first-click always fires cleanly #17f) */}
      {signOutConfirmOpen && (
        <div
          onClick={() => setSignOutConfirmOpen(false)}
          className="fixed inset-0 z-50 bg-slate-900/50 backdrop-blur-xs flex items-center justify-center p-4"
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="bg-white rounded-2xl max-w-sm w-full border border-slate-200 p-6 space-y-5 shadow-2xl relative animate-modal-in"
          >
            <button
              type="button"
              onClick={() => setSignOutConfirmOpen(false)}
              className="absolute top-4 right-4 w-8 h-8 rounded-lg hover:bg-slate-100 text-slate-400 hover:text-slate-700 flex items-center justify-center cursor-pointer"
              aria-label="Close"
            >
              <X className="w-4 h-4" />
            </button>
            <div className="space-y-1.5 pr-6">
              <h3 className="text-base font-bold text-slate-900">Sign out of U-Ads?</h3>
              <p className="text-xs text-slate-500 leading-relaxed">
                You can sign back in anytime with your email and password.
              </p>
            </div>
            <div className="flex items-center gap-2.5">
              <button
                type="button"
                onClick={() => setSignOutConfirmOpen(false)}
                className="btn-secondary flex-1"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={() => {
                  setSignOutConfirmOpen(false);
                  logout();
                }}
                className="btn-destructive flex-1"
              >
                Sign Out
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Floating Support Shortcut (hidden when already viewing dedicated Support page) */}
      <SupportChatWidget navigate={navigateInternal} hidden={activeTab === 'support'} />
    </div>
  );
};

export default UserDashboardPage;
