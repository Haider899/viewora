import React, { useEffect, useState, useMemo } from 'react';
import api from '../services/api.js';
import { useAuth } from '../context/AuthContext.js';
import { useTheme } from '../context/ThemeContext.js';
import { useToast } from '../components/ToastProvider.js';
import { VideoAutomationBanners } from '../components/VideoAutomationBanners.js';
import { usePwaInstall } from '../hooks/usePwaInstall.js';
import { LedgerEntryItem, Package, PackagePurchase, Video } from '../types/index.js';
import {
  formatDateTime,
  formatDurationMMSS,
  formatUSD,
  groupLedgerEntries,
  getTonePillClass,
} from '../utils/formatters.js';
import {
  ArrowDownLeft,
  ArrowUpRight,
  Play,
  Lock,
  Clock,
  CheckCircle2,
  Users,
  Gift,
  Sparkles,
  Layers,
  ChevronRight,
  Receipt,
  ShieldCheck,
  ExternalLink,
  MessageCircle,
  Send,
  Globe,
  Megaphone,
  Copy,
  Check,
  Link2,
  Download,
  Smartphone,
} from 'lucide-react';

interface WalletPageProps {
  navigate: (route: string, state?: any) => void;
  referralRank?: string;
  onTriggerPwaInstall?: () => void;
}

interface CommunityButtonItem {
  id: string;
  name: string;
  url: string;
  icon: string;
  enabled: boolean;
}

export const WalletPage: React.FC<WalletPageProps> = ({ navigate, referralRank = 'New Member', onTriggerPwaInstall }) => {
  const { user, wallet, walletLoaded, refreshWallet } = useAuth();
  const { rewardCycleText, hideVideoCardRewards, hideUnlockedVideoRewards, hideLockedVideoRewards } = useTheme();
  const hideUnlocked = hideVideoCardRewards || hideUnlockedVideoRewards;
  const hideLocked = hideVideoCardRewards || hideLockedVideoRewards;
  const { showToast } = useToast();
  const pwa = usePwaInstall();
  const [copiedHomeRef, setCopiedHomeRef] = useState(false);

  useEffect(() => {
    if (pwa.justInstalledMessage) {
      showToast(pwa.justInstalledMessage, 'success');
      pwa.clearInstalledMessage();
    }
  }, [pwa.justInstalledMessage]);

  const [videos, setVideos] = useState<Video[]>([]);
  const [packages, setPackages] = useState<Package[]>([]);
  const [activePurchase, setActivePurchase] = useState<PackagePurchase | null>(null);
  const [entries, setEntries] = useState<LedgerEntryItem[]>([]);
  const [refSummary, setRefSummary] = useState<any>(null);
  const [communityButtons, setCommunityButtons] = useState<CommunityButtonItem[]>([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    let mounted = true;
    // Item #10(b): Clear stale state immediately when switching accounts so a new user NEVER sees old user's figures!
    setVideos([]);
    setActivePurchase(null);
    setEntries([]);
    setRefSummary(null);
    setLoading(true);
    const loadAll = async (silent = false) => {
      if (!silent) setLoading(true);
      try {
        const [vidRes, pkgRes, actRes, txRes, refRes, commRes] = await Promise.all([
          api.getVideos(),
          api.getPackages(),
          api.getMyActivePackage(),
          api.getTransactions(1, 20),
          api.getReferralSummary().catch(() => ({ success: false, data: null })),
          api.getCommunityButtons().catch(() => ({ success: false, data: [] })),
        ]);
        if (!mounted) return;
        if (vidRes.success && Array.isArray(vidRes.data)) setVideos(vidRes.data);
        if (pkgRes.success && Array.isArray(pkgRes.data)) setPackages(pkgRes.data);
        if (actRes.success && actRes.data) setActivePurchase(actRes.data);
        if (txRes.success && txRes.data) setEntries(txRes.data.entries || []);
        if (refRes.success && refRes.data) setRefSummary(refRes.data);
        if (commRes.success && Array.isArray(commRes.data)) {
          setCommunityButtons(
            commRes.data.filter((b: any) => b && b.enabled && typeof b.url === 'string' && b.url.trim().length > 0)
          );
        }
      } catch {
        // silent
      } finally {
        if (mounted && !silent) setLoading(false);
      }
    };
    refreshWallet();
    loadAll(false);
    // Item #4: Keep balances, quota, and commissions live without reload or page change
    const poll = setInterval(() => {
      refreshWallet();
      loadAll(true);
    }, 10000);
    const onFocus = () => {
      refreshWallet();
      loadAll(true);
    };
    window.addEventListener('focus', onFocus);
    return () => {
      mounted = false;
      clearInterval(poll);
      window.removeEventListener('focus', onFocus);
    };
  }, [user?.id]);

  // Part 1 Rule 3 + Round 7 Part 2: Keep Withdrawable Earnings separate from Credit Balance
  const creditBalanceCents = wallet?.USD?.creditBalanceCents ?? wallet?.USD?.availableCents ?? 0;
  const videoCents = wallet?.USD?.videoRewardsCents ?? 0;
  const referralCents = wallet?.USD?.referralCents ?? 0;
  const otherCents = wallet?.USD?.otherRewardsCents ?? 0;
  const todayAdsEarningsCents = wallet?.USD?.todayAdsEarningsCents ?? 0;
  const totalEarningsCents = videoCents + referralCents + otherCents;

  const recentFive = useMemo(() => groupLedgerEntries(entries).slice(0, 5), [entries]);
  const unlockedCount = videos.filter((v) => v.hasAccess).length;
  const claimedInCatalog = videos.filter((v) => v.hasAccess && v.hasClaimedReward).length;
  // Item #4: Match VideoCatalogPage's exact daily quota source so figures are identical across every page!
  const apiDailyUsed = videos[0]?.dailyClaimsUsed;
  const apiDailyLimit = videos[0]?.dailyClaimsLimit;
  const claimedTodayCount =
    typeof apiDailyUsed === 'number'
      ? apiDailyUsed
      : Math.max(claimedInCatalog, wallet?.USD?.todayAdsCompletedCount ?? 0);
  const effectiveUnlockedTotal =
    typeof apiDailyLimit === 'number' && apiDailyLimit > 0
      ? apiDailyLimit
      : Math.max(unlockedCount, claimedTodayCount);

  return (
    <div className="space-y-6">
      {/* 1. FIRST SCREEN: Earnings Balances + Deposit / Withdraw Buttons (Nothing above them!) */}
      <section className="rounded-3xl bg-gradient-to-br from-[#FFF3E6] via-white to-[#FFF8F1] border border-orange-200/80 shadow-sm p-5 sm:p-6 space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div className="space-y-1">
            <div className="text-[11px] font-extrabold uppercase tracking-wider text-orange-700">
              My Earnings — Withdrawable Balance (USD)
            </div>
            <div className="text-3xl sm:text-4xl font-black text-slate-900 tabular-nums tracking-tight">
              {walletLoaded ? (
                formatUSD(totalEarningsCents)
              ) : (
                <span className="inline-block w-36 h-9 rounded-xl skeleton-shimmer align-middle" />
              )}
            </div>
            <p className="text-[11px] text-slate-500">
              All earned money (Video Ads, Referrals &amp; Bonuses) combined in one withdrawable balance · 95% halal ad-revenue share.
            </p>
          </div>

          <div className="flex items-center gap-2.5 shrink-0">
            <button
              type="button"
              onClick={() => navigate('deposit')}
              className="btn-primary !h-11 !px-5 !rounded-xl flex-1 sm:flex-initial"
            >
              <ArrowDownLeft className="w-4 h-4" />
              <span>Deposit</span>
            </button>
            <button
              type="button"
              onClick={() => navigate('withdrawal')}
              className="btn-secondary !h-11 !px-5 !rounded-xl border-orange-300 text-slate-900 hover:bg-orange-50 flex-1 sm:flex-initial"
            >
              <ArrowUpRight className="w-4 h-4 text-orange-600" />
              <span>Withdraw</span>
            </button>
          </div>
        </div>

        {/* 4 Compact Earnings Sub-Cards (Video Ad Rewards, Today Ads Earning, Referral Earnings, Bonuses) */}
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5 sm:gap-3 pt-1">
          <div className="p-3 rounded-2xl bg-white border border-orange-100 shadow-2xs">
            <div className="text-[10px] sm:text-[11px] font-bold text-slate-500 truncate">
              Video Ad Rewards
            </div>
            <div
              className={`text-base sm:text-xl font-black tabular-nums mt-0.5 ${
                videoCents > 0 ? 'text-emerald-600' : 'text-slate-400'
              }`}
            >
              {walletLoaded ? formatUSD(videoCents) : <span className="inline-block w-16 h-5 rounded skeleton-shimmer" />}
            </div>
          </div>
          <div className="p-3 rounded-2xl bg-white border border-orange-100 shadow-2xs">
            <div className="text-[10px] sm:text-[11px] font-bold text-slate-500 truncate">
              Today Ads Earning
            </div>
            <div
              className={`text-base sm:text-xl font-black tabular-nums mt-0.5 ${
                todayAdsEarningsCents > 0 ? 'text-orange-600' : 'text-slate-400'
              }`}
            >
              {walletLoaded ? formatUSD(todayAdsEarningsCents) : <span className="inline-block w-16 h-5 rounded skeleton-shimmer" />}
            </div>
          </div>
          <div className="p-3 rounded-2xl bg-white border border-orange-100 shadow-2xs">
            <div className="text-[10px] sm:text-[11px] font-bold text-slate-500 truncate">
              Referral Earnings
            </div>
            <div
              className={`text-base sm:text-xl font-black tabular-nums mt-0.5 ${
                referralCents > 0 ? 'text-emerald-600' : 'text-slate-400'
              }`}
            >
              {walletLoaded ? formatUSD(referralCents) : <span className="inline-block w-16 h-5 rounded skeleton-shimmer" />}
            </div>
          </div>
          <div className="p-3 rounded-2xl bg-white border border-orange-100 shadow-2xs">
            <div className="text-[10px] sm:text-[11px] font-bold text-slate-500 truncate">
              Bonuses
            </div>
            <div
              className={`text-base sm:text-xl font-black tabular-nums mt-0.5 ${
                otherCents > 0 ? 'text-emerald-600' : 'text-slate-400'
              }`}
            >
              {walletLoaded ? formatUSD(otherCents) : <span className="inline-block w-16 h-5 rounded skeleton-shimmer" />}
            </div>
          </div>
        </div>

        {/* Round 7 Part 2: Separate Credit Balance Strip on Dashboard (Subscription credit — NOT withdrawable) */}
        <div className="pt-2 border-t border-orange-200/60 flex flex-wrap items-center justify-between gap-2 text-xs">
          <div className="flex items-center gap-2.5">
            <span className="text-[11px] font-extrabold uppercase tracking-wider text-slate-600">
              Credit Balance:
            </span>
            <span className="text-base font-black text-slate-900 tabular-nums">
              {walletLoaded ? formatUSD(creditBalanceCents) : <span className="inline-block w-16 h-4 rounded skeleton-shimmer align-middle" />}
            </span>
            <span className="text-[11px] text-slate-500 hidden sm:inline">
              (Ready for lifetime packages &amp; upgrades)
            </span>
          </div>
          <button
            type="button"
            onClick={() => navigate('packages')}
            className="text-[11px] font-bold text-orange-600 hover:underline cursor-pointer"
          >
            Use for Packages →
          </button>
        </div>
      </section>

      {/* 2. ONE SMALL COMBINED STRIP: Referrals & Earnings Summaries + 3 Quick Buttons (Totals Only, No Tables!) */}
      <section className="grid grid-cols-1 sm:grid-cols-3 gap-3">
        <div className="card-white p-3.5 flex items-center justify-between gap-3">
          <div className="min-w-0">
            <div className="text-[11px] font-bold text-slate-500 flex items-center gap-1.5">
              <Users className="w-3.5 h-3.5 text-orange-500" />
              <span>Referrals ({loading ? '…' : referralRank})</span>
            </div>
            <div className="text-lg font-black text-slate-900 tabular-nums">
              {loading ? (
                <span className="inline-block w-28 h-6 rounded-lg skeleton-shimmer align-middle" />
              ) : (
                <>
                  {refSummary?.qualifiedReferrals ?? 0} Qualified{' '}
                  <span className="text-xs font-semibold text-slate-400">
                    / {refSummary?.totalReferrals ?? 0} Total
                  </span>
                </>
              )}
            </div>
          </div>
          <button
            type="button"
            onClick={() => navigate('referrals')}
            className="px-3 py-1.5 rounded-lg bg-orange-50 hover:bg-orange-100 text-orange-700 border border-orange-200 text-[11px] font-bold shrink-0 cursor-pointer"
          >
            View My Referrals
          </button>
        </div>

        <div className="card-white p-3.5 flex items-center justify-between gap-3">
          <div className="min-w-0">
            <div className="text-[11px] font-bold text-slate-500 flex items-center gap-1.5">
              <Sparkles className="w-3.5 h-3.5 text-orange-500" />
              <span>Total Commissions</span>
            </div>
            <div className="text-lg font-black text-emerald-700 tabular-nums">
              {loading && !refSummary ? (
                <span className="inline-block w-20 h-6 rounded-lg skeleton-shimmer align-middle" />
              ) : (
                formatUSD(refSummary?.totalCommissionCents ?? referralCents)
              )}
            </div>
            {(refSummary?.todayPendingCommissionCents ?? 0) > 0 && (
              <div className="text-[10px] font-bold text-emerald-700 tabular-nums">
                Today Commission: +{formatUSD(refSummary.todayPendingCommissionCents)} · Credited instantly
              </div>
            )}
          </div>
          <button
            type="button"
            onClick={() => navigate('referrals')}
            className="px-3 py-1.5 rounded-lg bg-orange-50 hover:bg-orange-100 text-orange-700 border border-orange-200 text-[11px] font-bold shrink-0 cursor-pointer"
          >
            View My Commissions
          </button>
        </div>

        <div className="card-white p-3.5 flex items-center justify-between gap-3">
          <div className="min-w-0">
            <div className="text-[11px] font-bold text-slate-500 flex items-center gap-1.5">
              <Gift className="w-3.5 h-3.5 text-orange-500" />
              <span>Bonuses Earned</span>
            </div>
            <div className="text-lg font-black text-slate-900 tabular-nums">
              {walletLoaded ? (
                formatUSD(otherCents)
              ) : (
                <span className="inline-block w-20 h-6 rounded-lg skeleton-shimmer align-middle" />
              )}
            </div>
          </div>
          <button
            type="button"
            onClick={() => navigate('transactions')}
            className="px-3 py-1.5 rounded-lg bg-orange-50 hover:bg-orange-100 text-orange-700 border border-orange-200 text-[11px] font-bold shrink-0 cursor-pointer"
          >
            View Bonuses
          </button>
        </div>
      </section>

      {/* Item #2: Prominent "Download u-ads.com" One-Click App Shortcut Button right above Packages Section */}
      {pwa.canInstall && (
        <div className="rounded-2xl border border-orange-200 bg-gradient-to-r from-orange-50 via-white to-amber-50/70 px-4 py-3 flex flex-wrap items-center justify-between gap-3 shadow-2xs">
          <div className="flex items-center gap-3 min-w-0">
            <div className="w-10 h-10 rounded-xl bg-gradient-to-br from-orange-500 to-orange-600 text-white flex items-center justify-center shrink-0 shadow-sm">
              <Smartphone className="w-5 h-5" />
            </div>
            <div className="min-w-0">
              <div className="text-xs sm:text-sm font-extrabold text-slate-900">
                Download u-ads.com App Shortcut
              </div>
              <p className="text-[11px] text-slate-600">
                Add u-ads.com directly to your home screen for 1-tap app access — no APK required.
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={() => (onTriggerPwaInstall ? onTriggerPwaInstall() : pwa.triggerInstall())}
            className="shrink-0 px-4 py-2 rounded-xl bg-gradient-to-r from-orange-500 to-orange-600 hover:from-orange-600 hover:to-amber-600 text-white text-xs font-extrabold inline-flex items-center gap-1.5 shadow-sm cursor-pointer"
          >
            <Download className="w-4 h-4" />
            <span>Download u-ads.com</span>
          </button>
        </div>
      )}

      {/* 3. "INVEST HERE" COMPACT PACKAGES SECTION */}
      <section className="card-white p-4 sm:p-5 space-y-3.5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 className="text-sm sm:text-base font-extrabold text-slate-900 flex items-center gap-2">
              <Layers className="w-4 h-4 text-orange-600" />
              <span>Invest Here — Lifetime Packages</span>
            </h2>
            <p className="text-[11px] text-slate-500">
              {activePurchase
                ? `Active Plan: ${activePurchase.packageName} (Lifetime) · Upgrade anytime by paying only the difference.`
                : 'Buy a lifetime package once to unlock daily ads and start earning — bigger packages pay more per ad.'}
            </p>
          </div>
          <button
            type="button"
            onClick={() => navigate('packages')}
            className="text-xs font-bold text-orange-600 hover:underline flex items-center gap-0.5 cursor-pointer"
          >
            <span>All Packages</span>
            <ChevronRight className="w-3.5 h-3.5" />
          </button>
        </div>

        <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
          {packages.map((pkg) => {
            const isCurrent = Boolean(pkg.isCurrentPlan || activePurchase?.packageId === pkg.id);
            const isOwnedOrLower = Boolean(pkg.isOwnedOrLower);
            const isUpgrade = Boolean(pkg.isUpgrade);
            const costCents = isUpgrade ? (pkg.upgradeDiffCents ?? pkg.priceCents) : pkg.priceCents;
            const cc = pkg.cardConfig;
            const showName = cc ? cc.showName !== false : true;
            const showPrice = cc ? cc.showPrice !== false : true;
            const validityVal = (pkg.validityLabel || 'Lifetime').trim();
            const showValidity = (cc ? cc.showValidity !== false : true) && validityVal.length > 0;
            const showDailyAds = cc ? cc.showDailyAds !== false : true;
            const rawRewardVal = cc ? (cc.rewardPerAdValue || '').trim() : '';
            const showReward = cc
              ? cc.showRewardPerAd && rawRewardVal.length > 0
              : !pkg.hideRewardPerAd && pkg.perVideoRewardCents != null && pkg.perVideoRewardCents > 0;
            const rewardText = showReward
              ? cc && rawRewardVal
                ? /^\d+(\.\d+)?$/.test(rawRewardVal)
                  ? `$${Number(rawRewardVal).toFixed(2)}/ad`
                  : rawRewardVal
                : `${formatUSD(pkg.perVideoRewardCents || 0)}/ad`
              : '';

            return (
              <div
                key={pkg.id}
                className={`p-3.5 rounded-2xl border-2 flex flex-col justify-between gap-2.5 transition-all ${
                  isCurrent
                    ? 'bg-orange-50/70 border-orange-500 ring-2 ring-orange-500/15'
                    : 'bg-slate-50/70 border-slate-200 hover:border-orange-300'
                }`}
              >
                <div className="space-y-1">
                  {(showName || isCurrent || showValidity) && (
                    <div className="flex items-center justify-between gap-1">
                      {showName && <span className="text-xs font-extrabold text-slate-900">{pkg.name}</span>}
                      {isCurrent ? (
                        <span className="text-[9px] font-extrabold uppercase px-1.5 py-0.5 rounded-full bg-orange-600 text-white">
                          Active
                        </span>
                      ) : showValidity ? (
                        <span className="text-[9px] font-bold px-1.5 py-0.5 rounded-full bg-white border border-slate-200 text-slate-600">
                          {validityVal}
                        </span>
                      ) : null}
                    </div>
                  )}
                  {showPrice && (
                    <div className="text-lg font-black text-slate-900 tabular-nums">
                      {formatUSD(pkg.priceCents)}
                    </div>
                  )}
                  {(showDailyAds || showReward) && (
                    <div className="text-[10px] text-slate-600 space-y-0.5">
                      <div>
                        {showDailyAds && (
                          <>
                            <strong className="text-slate-800">
                              {cc?.dailyAdsCustomText?.trim() || `${pkg.unlockedAdsCount ?? pkg.videoLimit} Ads`}
                            </strong>
                          </>
                        )}
                        {showDailyAds && showReward && ' · '}
                        {showReward && <strong className="text-emerald-700">{rewardText}</strong>}
                      </div>
                    </div>
                  )}
                </div>

                {isCurrent ? (
                  <button
                    type="button"
                    disabled
                    className="w-full py-1.5 rounded-xl bg-white border border-orange-200 text-orange-700 text-[11px] font-bold cursor-default"
                  >
                    Current Plan
                  </button>
                ) : isOwnedOrLower ? (
                  <button
                    type="button"
                    disabled
                    className="w-full py-1.5 rounded-xl bg-slate-200/70 text-slate-500 text-[11px] font-bold cursor-default"
                  >
                    Included
                  </button>
                ) : (
                  <button
                    type="button"
                    onClick={() => navigate('packages', { autoSelectTier: pkg.name })}
                    className="w-full py-1.5 rounded-xl bg-gradient-to-r from-orange-500 to-orange-600 hover:from-orange-600 hover:to-amber-600 text-white text-[11px] font-bold cursor-pointer shadow-xs"
                  >
                    {isUpgrade ? `Upgrade (${formatUSD(costCents)})` : `Buy ${pkg.name}`}
                  </button>
                )}
              </div>
            );
          })}
        </div>
      </section>

      {/* Item #8: Compact Referral Link Strip below Packages and above Videos (small link + copy icon!) */}
      {(user?.referralCode || refSummary?.referralCode) && (() => {
        const refCode = user?.referralCode || refSummary?.referralCode;
        const shareUrl = `${typeof window !== 'undefined' ? window.location.origin : 'https://u-ads.com'}/?ref=${refCode}`;
        return (
          <div className="px-3.5 py-2.5 rounded-xl bg-slate-50 border border-slate-200 flex items-center justify-between gap-2 text-xs">
            <div className="flex items-center gap-2 min-w-0">
              <Link2 className="w-3.5 h-3.5 text-orange-600 shrink-0" />
              <span className="text-[11px] font-bold text-slate-500 shrink-0">Referral Link:</span>
              <span className="font-mono text-[11px] font-semibold text-slate-800 truncate">
                {shareUrl}
              </span>
            </div>
            <button
              type="button"
              onClick={() => {
                navigator.clipboard.writeText(shareUrl);
                setCopiedHomeRef(true);
                showToast('Referral link copied.', 'success');
                setTimeout(() => setCopiedHomeRef(false), 1800);
              }}
              className="p-1.5 rounded-lg hover:bg-orange-100 text-orange-600 transition-colors shrink-0 cursor-pointer"
              title="Copy referral link"
              aria-label="Copy referral link"
            >
              {copiedHomeRef ? <Check className="w-3.5 h-3.5 text-emerald-600" /> : <Copy className="w-3.5 h-3.5" />}
            </button>
          </div>
        );
      })()}

      {/* Auto $$ Collector & Reward Reduction / Referral Task Banner (above videos) */}
      <VideoAutomationBanners
        onCollected={() => {
          api.getVideos().then((r) => {
            if (r.success && Array.isArray(r.data)) setVideos(r.data);
          }).catch(() => {});
          refreshWallet();
        }}
        navigate={navigate}
      />

      {/* 4. TODAY'S ADS (ALL PUBLISHED ADS — LOCKED ONES DARK GREY, EDITABLE CYCLE TEXT, OPTIONAL HIDE REWARD AMOUNTS) */}
      <section className="space-y-3.5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 className="text-base font-extrabold text-slate-900">
              Today&apos;s Ads ({videos.length})
            </h2>
            <p className="text-[11px] text-slate-500">
              <strong>{rewardCycleText}</strong> ·{' '}
              <strong className="text-orange-700 tabular-nums">
                {loading ? '…' : `${claimedTodayCount}/${effectiveUnlockedTotal}`}
              </strong>{' '}
              unlocked ads claimed
            </p>
          </div>
          <button
            type="button"
            onClick={() => navigate('videos')}
            className="text-xs font-bold text-orange-600 hover:underline flex items-center gap-0.5 cursor-pointer"
          >
            <span>Open Ads Page</span>
            <ChevronRight className="w-3.5 h-3.5" />
          </button>
        </div>

        {loading ? (
          <div className="grid grid-cols-2 lg:grid-cols-3 gap-3.5">
            {[1, 2, 3, 4, 5, 6].map((n) => (
              <div key={n} className="h-56 rounded-2xl skeleton-shimmer border border-slate-200" />
            ))}
          </div>
        ) : (
          <div className="grid grid-cols-2 lg:grid-cols-3 gap-3.5 sm:gap-4">
            {videos.map((video, idx) => {
              const isUnlocked = Boolean(video.hasAccess);
              const isClaimedThisCycle = Boolean(video.hasClaimedReward);
              const limitReached = Boolean(video.dailyLimitReached) && !isClaimedThisCycle;
              const orderBadge = `#${idx + 1}`;

              if (!isUnlocked) {
                // Rule 6 & Rule 9: Locked video card is DARK GREY & DIMMED, names unlocking package, clicks DIRECTLY to buy that package!
                return (
                  <div
                    key={video.id}
                    onClick={() => navigate('packages', { autoSelectTier: video.minPackageTier })}
                    className="rounded-2xl bg-slate-800 border border-slate-700 overflow-hidden flex flex-col justify-between opacity-85 hover:opacity-100 transition-all cursor-pointer group"
                  >
                    <div className="relative aspect-video bg-slate-900 overflow-hidden">
                      <img
                        src={video.thumbnailUrl}
                        alt={video.title}
                        className="w-full h-full object-cover grayscale opacity-35"
                        loading="lazy"
                      />
                      <div className="absolute inset-0 bg-slate-950/60 flex flex-col items-center justify-center p-2.5 text-center gap-1.5">
                        <div className="w-9 h-9 rounded-full bg-slate-700/90 border border-slate-500 text-slate-200 flex items-center justify-center">
                          <Lock className="w-4 h-4" />
                        </div>
                        <span className="text-[11px] font-extrabold text-white leading-tight">
                          Locked · {video.minPackageTier} Plan
                        </span>
                      </div>
                      <span className="absolute top-2 left-2 text-[10px] font-extrabold px-2 py-0.5 rounded bg-white/95 text-slate-900 shadow-xs">
                        {orderBadge} · {video.minPackageTier}
                      </span>
                      <span className="absolute top-2 right-2 text-[10px] font-bold px-2 py-0.5 rounded bg-slate-950/85 text-slate-300 tabular-nums">
                        {formatDurationMMSS(video.durationSeconds)}
                      </span>
                    </div>

                    <div className="p-3 space-y-2.5 bg-slate-900 text-slate-100 flex-1 flex flex-col justify-between">
                      <div>
                        <h3 className="text-xs font-bold text-white leading-snug line-clamp-2">{video.title}</h3>
                        {!hideLocked && (
                          <p className="text-[11px] text-slate-300 mt-1 tabular-nums">
                            Reward: <strong className="text-white">{formatUSD(video.rewardAmountCents)}</strong> / ad
                          </p>
                        )}
                      </div>
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          navigate('packages', { autoSelectTier: video.minPackageTier });
                        }}
                        className="btn-primary w-full !h-9 !text-[11px]"
                      >
                        <Lock className="w-3 h-3" />
                        <span>Unlock {video.minPackageTier}</span>
                      </button>
                    </div>
                  </div>
                );
              }

              return (
                <div
                  key={video.id}
                  className="card-white card-hover overflow-hidden flex flex-col justify-between"
                >
                  <div className="relative aspect-video bg-slate-900 overflow-hidden">
                    <img
                      src={video.thumbnailUrl}
                      alt={video.title}
                      className={`w-full h-full object-cover ${isClaimedThisCycle || limitReached ? 'opacity-65 grayscale-[40%]' : ''}`}
                      loading="lazy"
                    />
                    <div className="absolute inset-0 bg-gradient-to-t from-slate-950/75 via-transparent to-transparent" />

                    <span className="absolute top-2 left-2 text-[10px] font-extrabold px-2 py-0.5 rounded bg-white/95 text-slate-900 shadow-xs">
                      {orderBadge} · {video.minPackageTier}
                    </span>
                    <span className="absolute top-2 right-2 text-[10px] font-bold px-2 py-0.5 rounded bg-slate-950/80 text-white flex items-center gap-1 tabular-nums">
                      <Clock className="w-2.5 h-2.5" />
                      {formatDurationMMSS(video.durationSeconds)}
                    </span>

                    {isClaimedThisCycle && (
                      <div className="absolute bottom-2 left-2 text-[10px] font-bold px-2 py-0.5 rounded flex items-center gap-1 status-success-solid">
                        <CheckCircle2 className="w-3 h-3" />
                        Claimed
                      </div>
                    )}

                    {!hideUnlocked && (
                      <div className="absolute bottom-2 right-2 text-[11px] font-extrabold text-white bg-orange-600 px-2 py-0.5 rounded tabular-nums shadow-xs">
                        +{formatUSD(video.rewardAmountCents)}
                      </div>
                    )}
                  </div>

                  <div className="p-3 flex-1 flex flex-col justify-between gap-2.5">
                    <div>
                      <h3 className="text-xs font-extrabold text-slate-900 line-clamp-2">
                        {video.title}
                      </h3>
                    </div>

                    {isClaimedThisCycle ? (
                      // Rule 8: Once claimed in this 8 PM–7:59:59 PM cycle, button turns GREY and disabled (NO "Watch Again")!
                      <button
                        type="button"
                        disabled
                        className="w-full h-9 rounded-xl bg-slate-200 text-slate-500 text-[11px] font-bold flex items-center justify-center gap-1.5 cursor-not-allowed"
                      >
                        <CheckCircle2 className="w-3.5 h-3.5" />
                        <span>Claimed (Next 8 PM)</span>
                      </button>
                    ) : limitReached ? (
                      <button
                        type="button"
                        disabled
                        className="w-full h-9 rounded-xl bg-slate-200 text-slate-600 text-[11px] font-bold flex items-center justify-center gap-1.5 cursor-not-allowed"
                      >
                        <Lock className="w-3.5 h-3.5" />
                        <span>Daily Limit Reached</span>
                      </button>
                    ) : (
                      // Rule 7: Every watch button reads "Watch Ads"
                      <button
                        type="button"
                        onClick={() => navigate('player', { videoId: video.id })}
                        className="btn-primary w-full !h-9 !text-[11px]"
                      >
                        <Play className="w-3.5 h-3.5 fill-current" />
                        <span>Watch Ads</span>
                      </button>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </section>

      {/* Item #32: Community Buttons (2–5 Admin-managed links) right after Video Ads section! */}
      {communityButtons.length > 0 && (
        <section className="card-white p-4 sm:p-5 space-y-3">
          <div className="flex items-center justify-between gap-2">
            <div>
              <h3 className="text-sm font-extrabold text-slate-900">Join Our Official Community</h3>
              <p className="text-[11px] text-slate-500">
                Stay updated with announcements, payout proof, and member support channels.
              </p>
            </div>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2.5">
            {communityButtons.slice(0, 5).map((btn) => {
              const iconKey = String(btn.icon || '').toLowerCase();
              const IconEl =
                iconKey.includes('whatsapp') || iconKey.includes('chat')
                  ? MessageCircle
                  : iconKey.includes('telegram') || iconKey.includes('send')
                  ? Send
                  : iconKey.includes('channel') || iconKey.includes('mega')
                  ? Megaphone
                  : Globe;
              return (
                <a
                  key={btn.id}
                  href={btn.url}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="p-3 rounded-xl bg-orange-50/70 hover:bg-orange-100/70 border border-orange-200 flex items-center justify-between gap-2.5 transition-colors"
                >
                  <div className="flex items-center gap-2.5 min-w-0">
                    <span className="w-8 h-8 rounded-lg bg-orange-600 text-white flex items-center justify-center shrink-0">
                      <IconEl className="w-4 h-4" />
                    </span>
                    <span className="text-xs font-extrabold text-slate-900 truncate">{btn.name}</span>
                  </div>
                  <ExternalLink className="w-3.5 h-3.5 text-orange-600 shrink-0" />
                </a>
              );
            })}
          </div>
        </section>
      )}

      {/* 5. RECENT ACTIVITY: Last 5 Entries + "View All" Button (Part 2 #5) */}
      <section className="card-white overflow-hidden">
        <div className="px-5 py-3.5 border-b border-slate-100 flex items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <Receipt className="w-4 h-4 text-orange-600" />
            <h3 className="text-sm font-extrabold text-slate-900">Recent Activity</h3>
          </div>
          <button
            type="button"
            onClick={() => navigate('transactions')}
            className="px-3 py-1.5 rounded-lg bg-slate-100 hover:bg-orange-50 hover:text-orange-700 text-slate-700 text-xs font-bold transition-colors cursor-pointer"
          >
            View All
          </button>
        </div>

        {recentFive.length === 0 ? (
          <div className="p-8 text-center text-xs text-slate-500">
            No activity yet. Subscribe to a lifetime package and watch ads to start earning!
          </div>
        ) : (
          <div className="divide-y divide-slate-100">
            {recentFive.map((row) => (
              <div
                key={row.id}
                className="px-5 py-3 flex items-center justify-between gap-3 text-xs hover:bg-slate-50/70"
              >
                <div className="min-w-0 space-y-0.5">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="font-bold text-slate-900">{row.label}</span>
                    <span
                      className={`text-[10px] font-bold px-2 py-0.5 rounded-full border ${getTonePillClass(
                        row.tone
                      )}`}
                    >
                      {row.walletLabel}
                    </span>
                  </div>
                  <div className="text-[11px] text-slate-500 truncate">{row.description}</div>
                  <div className="text-[10px] text-slate-400">{formatDateTime(row.createdAt)}</div>
                </div>
                <div className="text-right shrink-0">
                  <div
                    className={`font-extrabold tabular-nums ${
                      row.transactionType === 'WITHDRAWAL_RELEASE'
                        ? 'text-slate-700'
                        : row.transactionType === 'WITHDRAWAL_HOLD'
                        ? 'text-amber-700'
                        : row.signedCents > 0
                        ? 'text-emerald-600'
                        : 'text-rose-600'
                    }`}
                  >
                    {formatUSD(row.signedCents, true)}
                  </div>
                  {row.transactionType === 'WITHDRAWAL_RELEASE' && (
                    <div className="text-[10px] font-semibold text-slate-500">Returned to wallet</div>
                  )}
                  {row.transactionType === 'WITHDRAWAL_HOLD' && (
                    <div className="text-[10px] font-semibold text-amber-600">Held pending review</div>
                  )}
                </div>
              </div>
            ))}
          </div>
        )}
      </section>

      {/* Round 7 Part 8 #4: Clean flowing Halal Revenue Transparency Footer Strip */}
      <div className="p-4 rounded-2xl bg-[#FFF6EE] border border-orange-100 flex items-start gap-3 text-xs text-slate-700">
        <ShieldCheck className="w-5 h-5 text-orange-500 shrink-0 mt-0.5" />
        <div className="space-y-0.5">
          <div className="font-extrabold text-slate-900">100% Transparent Halal Ad-Revenue Share</div>
          <p className="leading-relaxed text-slate-600">
            Advertisers pay U-Ads to run their ads, and 95% of that revenue is shared with members who watch them. Higher lifetime packages unlock more daily ads and a larger reward per ad.
          </p>
        </div>
      </div>
    </div>
  );
};
