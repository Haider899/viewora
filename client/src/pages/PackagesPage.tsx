import React, { useState, useEffect } from 'react';
import api from '../services/api.js';
import { useAuth } from '../context/AuthContext.js';
import { useTheme } from '../context/ThemeContext.js';
import { Package, PackagePurchase } from '../types/index.js';
import { useToast } from '../components/ToastProvider.js';
import { formatUSD } from '../utils/formatters.js';
import {
  Check,
  ArrowRight,
  AlertCircle,
  CheckCircle2,
  Lock,
  X,
  ShieldCheck,
  Sparkles,
} from 'lucide-react';

interface PackagesProps {
  navigate?: (route: string, state?: any) => void;
  autoSelectTier?: string | null;
  onAutoSelectHandled?: () => void;
}

export const PackagesPage: React.FC<PackagesProps> = ({
  navigate,
  autoSelectTier,
  onAutoSelectHandled,
}) => {
  const { user, wallet, walletLoaded, refreshWallet, refreshUser } = useAuth();
  const { packagesBannerTitle, packagesBannerSubtitle, halalSectionTitle, halalSectionBody } = useTheme();
  const { showToast } = useToast();

  const [packages, setPackages] = useState<Package[]>([]);
  const [activePurchase, setActivePurchase] = useState<PackagePurchase | null>(null);
  const [loading, setLoading] = useState(true);
  const [selectedPackage, setSelectedPackage] = useState<Package | null>(null);
  const [purchasing, setPurchasing] = useState(false);
  const [modalOpen, setModalOpen] = useState(false);
  const [paymentSource, setPaymentSource] = useState<'COMBINED' | 'EARNINGS' | 'SUBSCRIPTION_CREDIT'>('COMBINED');
  const [successInfo, setSuccessInfo] = useState<{
    msg: string;
    remainingCents: number;
    breakdownText?: string;
  } | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  // S6: Never re-trigger loading skeletons on background user polling (prevents page scrolling back to top!)
  const fetchPackagesData = async (silent = false) => {
    if (!silent) setLoading(true);
    try {
      const [pkgRes, activeRes] = await Promise.all([
        api.getPackages(),
        user ? api.getMyActivePackage() : Promise.resolve({ success: false, data: null }),
      ]);
      if (pkgRes.success && pkgRes.data) setPackages(pkgRes.data);
      if (activeRes.success && activeRes.data) setActivePurchase(activeRes.data);
    } catch (err) {
      console.error('Failed to load packages:', err);
    } finally {
      if (!silent) setLoading(false);
    }
  };

  useEffect(() => {
    fetchPackagesData(packages.length > 0);
    // Item #3: Auto-refresh packages & active plan every 10s + on window focus (no skeleton flash!)
    const timer = setInterval(() => {
      fetchPackagesData(true);
      refreshWallet();
    }, 10000);
    const onFocus = () => {
      fetchPackagesData(true);
      refreshWallet();
    };
    window.addEventListener('focus', onFocus);
    return () => {
      clearInterval(timer);
      window.removeEventListener('focus', onFocus);
    };
  }, [user?.id]);

  // Rule 9: When arriving directly from clicking a locked ad, open THAT exact package's checkout modal immediately!
  useEffect(() => {
    if (!autoSelectTier || loading || packages.length === 0) return;
    const needle = autoSelectTier.toLowerCase().trim();
    const matched = packages.find(
      (p) =>
        p.name.toLowerCase() === needle ||
        (p.levelKey && p.levelKey.toLowerCase() === needle)
    );
    if (matched && !matched.isCurrentPlan && !matched.isOwnedOrLower) {
      handleOpenPurchase(matched);
    }
    onAutoSelectHandled?.();
  }, [autoSelectTier, loading, packages]);

  const handleOpenPurchase = (pkg: Package) => {
    if (!user) {
      navigate?.('login');
      return;
    }
    setSelectedPackage(pkg);
    setPaymentSource('COMBINED');
    setErrorMsg(null);
    setSuccessInfo(null);
    setModalOpen(true);
  };

  const handleConfirmPurchase = async () => {
    if (!selectedPackage || purchasing) return;
    const costCents = selectedPackage.isUpgrade
      ? (selectedPackage.upgradeDiffCents ?? selectedPackage.priceCents)
      : selectedPackage.priceCents;
    const availBefore = wallet?.USD?.availableCents ?? 0;
    const earningsBefore =
      wallet?.USD?.earningsTotalCents ??
      (wallet?.USD?.videoRewardsCents ?? 0) +
        (wallet?.USD?.referralCents ?? 0) +
        (wallet?.USD?.otherRewardsCents ?? 0);
    const expectedRemaining = Math.max(0, availBefore + earningsBefore - costCents);

    setPurchasing(true);
    setErrorMsg(null);
    try {
      const res = await api.purchasePackage(selectedPackage.id, 'USD', paymentSource);
      if (res.success && res.data) {
        const b = res.data.paymentBreakdown;
        const parts: string[] = [];
        if (b?.subscriptionCreditCents > 0) {
          parts.push(`${formatUSD(b.subscriptionCreditCents)} from Credit Balance`);
        }
        if (b?.videoRewardsCents > 0) {
          parts.push(`${formatUSD(b.videoRewardsCents)} from Video Ad Rewards`);
        }
        if (b?.referralCents > 0) {
          parts.push(`${formatUSD(b.referralCents)} from Referral Earnings`);
        }
        if (b?.bonusesCents > 0) {
          parts.push(`${formatUSD(b.bonusesCents)} from Bonus Rewards`);
        }
        setSuccessInfo({
          msg: selectedPackage.isUpgrade
            ? `Upgraded to ${selectedPackage.name} Lifetime Plan! Higher-level ads are now unlocked.`
            : `${selectedPackage.name} Lifetime Plan is now active on your account.`,
          remainingCents: expectedRemaining,
          breakdownText: parts.length > 0 ? `Paid: ${parts.join(' + ')}` : undefined,
        });
        showToast(
          selectedPackage.isUpgrade
            ? `Upgraded to ${selectedPackage.name} plan!`
            : `${selectedPackage.name} plan activated!`,
          'success'
        );
        await Promise.all([refreshWallet(), refreshUser(), fetchPackagesData(true)]);
      } else {
        setErrorMsg(res.error?.message || 'Unable to activate plan.');
      }
    } catch {
      setErrorMsg('Network error activating plan.');
    } finally {
      setPurchasing(false);
    }
  };

  return (
    <div className="space-y-6">
      {/* Header Banner (S7: Admin CMS Editable!) */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div className="space-y-1">
          <h2 className="text-xl font-extrabold text-slate-900">{packagesBannerTitle}</h2>
          <p className="text-xs text-slate-500">
            {packagesBannerSubtitle}
          </p>
        </div>
        {activePurchase && (
          <div className="inline-flex items-center gap-2 px-3.5 py-2 rounded-xl bg-orange-50 border border-orange-200 text-orange-800 text-xs font-bold shrink-0">
            <CheckCircle2 className="w-4 h-4 text-orange-600" />
            <span>
              Active Lifetime Plan: {activePurchase.packageName}
            </span>
          </div>
        )}
      </div>

      {/* Credit Balance Card (Part 1: visible on Packages & Deposit pages) */}
      {user && (
        <div className="card-white p-4 sm:p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-orange-200/80 bg-gradient-to-r from-[#FFF7ED]/70 to-white">
          <div className="space-y-0.5">
            <div className="text-[11px] font-extrabold uppercase tracking-wider text-orange-600">
              Credit Balance
            </div>
            <div className="text-2xl font-black text-slate-900 tabular-nums">
              {walletLoaded ? (
                formatUSD(wallet?.USD?.creditBalanceCents ?? wallet?.USD?.availableCents ?? 0)
              ) : (
                <span className="inline-block w-24 h-7 rounded-lg skeleton-shimmer align-middle" />
              )}
            </div>
            <p className="text-xs text-slate-500">
              Usable for packages and upgrades · Not withdrawable
            </p>
          </div>
          {navigate && (
            <button
              type="button"
              onClick={() => navigate('deposit')}
              className="btn-secondary !h-9 shrink-0"
            >
              Add Credit Balance
            </button>
          )}
        </div>
      )}

      {/* Halal 95% Advertiser Revenue Share Banner (S7: Admin CMS Editable!) */}
      <div className="p-4 sm:p-5 rounded-2xl bg-gradient-to-br from-[#FFF3E6] to-amber-50/40 border border-orange-200/80 space-y-2">
        <div className="flex items-center gap-2 text-xs font-extrabold uppercase tracking-wider text-orange-700">
          <ShieldCheck className="w-4 h-4 text-orange-600" />
          <span>{halalSectionTitle}</span>
        </div>
        <p className="text-xs text-slate-700 leading-relaxed font-medium">
          {halalSectionBody}
        </p>
      </div>

      {/* Package Cards — 100% Dynamic Figures from Admin Package Settings (Part 5 #6 & #7) */}
      {loading ? (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-5">
          {[1, 2, 3, 4].map((n) => (
            <div key={n} className="h-96 rounded-2xl skeleton-shimmer border border-slate-200" />
          ))}
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-5">
          {packages.map((pkg) => {
            const isCurrent = Boolean(pkg.isCurrentPlan || activePurchase?.packageId === pkg.id);
            const isOwnedOrLower = Boolean(pkg.isOwnedOrLower);
            const isUpgrade = Boolean(pkg.isUpgrade);
            const upgradeDiffCents = pkg.upgradeDiffCents ?? pkg.priceCents;
            const cc = pkg.cardConfig;
            const badgeText = (pkg.badge || (pkg.name === 'Premium' ? 'Recommended' : '')).trim();
            const showBadge =
              (cc ? cc.showBadge : Boolean(pkg.badge || pkg.name === 'Premium')) &&
              !isCurrent &&
              badgeText.length > 0;
            const isRecommended = showBadge || pkg.name === 'Premium';
            const adsCount = pkg.unlockedAdsCount ?? pkg.videoLimit;
            const validityText = (pkg.validityLabel || '').trim();
            const levelText = (pkg.levelLabel || (pkg.levelKey || 'LEVEL_1').replace('_', ' ')).trim();
            const showName = cc ? cc.showName !== false : true;
            const showLevelLine = cc ? cc.showLevelLine !== false : true;
            const showPrice = cc ? cc.showPrice !== false : true;
            const priceSuffix = cc ? cc.priceSuffix : 'one-time';
            const showValidity = (cc ? cc.showValidity !== false : true) && validityText.length > 0;
            const showDailyAds = cc ? cc.showDailyAds !== false : true;
            const dailyAdsValue = cc?.dailyAdsCustomText?.trim() || `${adsCount} ads`;

            // Reward per Ad: STRICTLY hidden when OFF or empty — NEVER auto-falls back!
            const rawRewardVal = cc ? (cc.rewardPerAdValue || '').trim() : '';
            const showRewardPerAd = cc
              ? cc.showRewardPerAd && rawRewardVal.length > 0
              : !pkg.hideRewardPerAd && pkg.perVideoRewardCents != null && pkg.perVideoRewardCents > 0;
            const rewardPerAdDisplay = (() => {
              if (!showRewardPerAd) return '';
              if (cc && rawRewardVal) {
                if (/^\d+(\.\d+)?$/.test(rawRewardVal)) {
                  return `$${Number(rawRewardVal).toFixed(2)} / ad`;
                }
                return rawRewardVal;
              }
              return `${formatUSD(pkg.perVideoRewardCents || 0)} / ad`;
            })();

            const referralVal = (pkg.referralRateLabel || pkg.referralRateRange || '').trim();
            const showReferral = (cc ? cc.showReferralCommission !== false : true) && referralVal.length > 0;
            const showDailyBonus =
              (cc ? cc.showDailyBonus : Number(pkg.dailyBonusPercent || 0) > 0) &&
              Number(pkg.dailyBonusPercent || 0) > 0;
            const showDescription = Boolean(cc?.showDescription && pkg.description && pkg.description.trim());

            const benefitRows: Array<{ label: string; value: string; valueCls: string }> = [];
            if (showValidity) {
              benefitRows.push({
                label: cc?.validityTitle || 'Validity',
                value: validityText,
                valueCls: 'font-extrabold text-emerald-700',
              });
            }
            if (showDailyAds) {
              benefitRows.push({
                label: cc?.dailyAdsTitle || 'Daily Ads Access',
                value: dailyAdsValue,
                valueCls: 'font-extrabold text-slate-900 tabular-nums',
              });
            }
            if (showRewardPerAd && rewardPerAdDisplay) {
              benefitRows.push({
                label: cc?.rewardPerAdTitle || 'Reward per Ad',
                value: rewardPerAdDisplay,
                valueCls: 'font-extrabold text-orange-600 tabular-nums',
              });
            }
            if (showReferral) {
              benefitRows.push({
                label: cc?.referralCommissionTitle || 'Referral Commission',
                value: referralVal,
                valueCls: 'font-extrabold text-slate-900',
              });
            }
            if (showDailyBonus) {
              benefitRows.push({
                label: cc?.dailyBonusTitle || 'Daily Bonus',
                value: `${Number(pkg.dailyBonusPercent).toFixed(2)}% / day`,
                valueCls: 'font-extrabold status-money-in tabular-nums',
              });
            }

            // Features: Once Super Admin configures card, empty or OFF means ZERO bullets (no auto-fallback!)
            const showFeatures = cc ? cc.showFeatures !== false : true;
            const featureBullets: string[] = !showFeatures
              ? []
              : cc?.featuresCustomized
              ? Array.isArray(pkg.featuresList)
                ? pkg.featuresList
                : []
              : Array.isArray(pkg.featuresList) && pkg.featuresList.length > 0
              ? pkg.featuresList
              : [
                  `Unlocks ${adsCount} ads (${levelText} & below)`,
                  ...(showRewardPerAd && rewardPerAdDisplay
                    ? [`Earn ${rewardPerAdDisplay} per verified ad watch`]
                    : []),
                  ...(validityText ? [`${validityText} membership — watch ads and keep earning`] : []),
                  `95% halal advertiser revenue share`,
                ];

            const subtitleParts = [
              showLevelLine && levelText ? levelText : null,
              showLevelLine && showValidity && validityText ? validityText : null,
            ].filter(Boolean);
            const hasHeaderSection = showName || subtitleParts.length > 0 || isCurrent;
            const hasPriceSection = showPrice || isUpgrade;

            return (
              <div
                key={pkg.id}
                className={`rounded-2xl p-5 flex flex-col justify-between transition-all duration-200 relative bg-white ${
                  isCurrent
                    ? 'border-2 border-orange-500 shadow-md ring-4 ring-orange-500/10'
                    : isRecommended
                    ? 'border-2 border-orange-400 shadow-md'
                    : 'border border-slate-200 shadow-2xs card-hover'
                }`}
              >
                {showBadge && (
                  <div className="absolute -top-3 left-1/2 -translate-x-1/2 px-3 py-0.5 rounded-full bg-orange-600 text-white text-[10px] font-bold uppercase tracking-wider shadow-xs whitespace-nowrap">
                    {badgeText}
                  </div>
                )}

                {/* Auto-reflowing body: hidden sections vanish completely with zero empty gaps! */}
                <div className="space-y-3.5">
                  {hasHeaderSection && (
                    <div className="flex items-start justify-between gap-2">
                      <div>
                        {showName && (
                          <h3 className="text-lg font-extrabold text-slate-900">{pkg.name}</h3>
                        )}
                        {subtitleParts.length > 0 && (
                          <span className="text-[10px] font-bold uppercase tracking-wider text-orange-600">
                            {subtitleParts.join(' · ')}
                          </span>
                        )}
                      </div>
                      {isCurrent && (
                        <span className="px-2 py-0.5 rounded-full bg-orange-50 border border-orange-200 text-orange-700 text-[10px] font-bold shrink-0">
                          Active
                        </span>
                      )}
                    </div>
                  )}

                  {hasPriceSection && (
                    <div className="flex flex-col justify-start">
                      {showPrice && (
                        <div className="flex items-baseline gap-1.5">
                          <span className="text-3xl font-black text-slate-900 tabular-nums">
                            {formatUSD(pkg.priceCents)}
                          </span>
                          {priceSuffix.trim() !== '' && (
                            <span className="text-xs font-semibold text-slate-400">{priceSuffix}</span>
                          )}
                        </div>
                      )}
                      {isUpgrade && (
                        <div className="mt-1.5 inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-emerald-50 border border-emerald-200 text-emerald-700 text-[10.5px] font-bold tabular-nums whitespace-nowrap w-fit">
                          <Sparkles className="w-3 h-3 shrink-0" />
                          <span>Upgrade: {formatUSD(upgradeDiffCents)} (diff only)</span>
                        </div>
                      )}
                    </div>
                  )}

                  {showDescription && (
                    <p className="text-xs text-slate-600 leading-relaxed">{pkg.description}</p>
                  )}

                  {benefitRows.length > 0 && (
                    <div className="p-3 rounded-xl bg-slate-50 border border-slate-200 space-y-2 text-xs">
                      {benefitRows.map((row, idx) => (
                        <div key={idx} className="flex items-center justify-between gap-2">
                          <span className="text-slate-500">{row.label}</span>
                          <span className={row.valueCls}>{row.value}</span>
                        </div>
                      ))}
                    </div>
                  )}

                  {featureBullets.length > 0 && (
                    <ul className="space-y-1.5 pt-0.5">
                      {featureBullets.map((feat, i) => (
                        <li key={i} className="flex items-start gap-2 text-[11px] text-slate-600 leading-snug">
                          <Check className="w-3.5 h-3.5 text-orange-500 shrink-0 mt-0.5" />
                          <span>{feat}</span>
                        </li>
                      ))}
                    </ul>
                  )}
                </div>

                <div className="pt-5">
                  {isCurrent ? (
                    <button
                      type="button"
                      disabled
                      className="btn-secondary w-full border-orange-200 text-orange-700"
                    >
                      Current Lifetime Plan
                    </button>
                  ) : isOwnedOrLower ? (
                    <button type="button" disabled className="btn-secondary w-full">
                      Included in Your Tier
                    </button>
                  ) : (
                    <button
                      type="button"
                      onClick={() => handleOpenPurchase(pkg)}
                      className="btn-primary w-full"
                    >
                      <span>
                        {isUpgrade
                          ? `Upgrade for ${formatUSD(upgradeDiffCents)}`
                          : `Subscribe (${formatUSD(pkg.priceCents)})`}
                      </span>
                      <ArrowRight className="w-3.5 h-3.5" />
                    </button>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* Subscribe / Upgrade Checkout Dialog (Charges Difference Only on Upgrade!) */}
      {modalOpen && selectedPackage && (
        <div
          onClick={() => !purchasing && setModalOpen(false)}
          className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/50 backdrop-blur-xs"
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-md rounded-2xl bg-white border border-slate-200 p-6 space-y-5 shadow-2xl relative animate-modal-in"
          >
            <button
              type="button"
              onClick={() => setModalOpen(false)}
              disabled={purchasing}
              className="absolute top-4 right-4 w-8 h-8 rounded-lg hover:bg-slate-100 text-slate-400 hover:text-slate-700 flex items-center justify-center transition-colors cursor-pointer"
              aria-label="Close dialog"
            >
              <X className="w-4 h-4" />
            </button>

            <div className="space-y-1 pr-8">
              <div className="text-[11px] font-bold text-orange-600 uppercase tracking-wider">
                {selectedPackage.isUpgrade ? 'Package Upgrade (Pay Difference Only)' : 'Lifetime Plan Activation'}
              </div>
              <h3 className="text-xl font-extrabold text-slate-900">{selectedPackage.name} Plan</h3>
              <p className="text-xs text-slate-500">
                Lifetime subscription · Unlocks {selectedPackage.unlockedAdsCount ?? selectedPackage.videoLimit} ads ({formatUSD(selectedPackage.perVideoRewardCents ?? 50)}/ad).
              </p>
            </div>

            {(() => {
              if (successInfo) {
                return (
                  <div className="space-y-4">
                    <div className="p-4 rounded-xl bg-emerald-50 border border-emerald-200 text-emerald-900 text-xs space-y-1.5">
                      <div className="flex items-center gap-2 font-bold">
                        <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
                        <span>{successInfo.msg}</span>
                      </div>
                      {successInfo.breakdownText && (
                        <div className="text-[11px] font-semibold text-emerald-800 pl-6">
                          {successInfo.breakdownText}
                        </div>
                      )}
                    </div>
                    <div className="flex gap-2.5">
                      <button
                        type="button"
                        onClick={() => {
                          setModalOpen(false);
                          navigate?.('videos');
                        }}
                        className="btn-primary flex-1"
                      >
                        Watch Ads Now
                      </button>
                    </div>
                  </div>
                );
              }

              if (purchasing) {
                return (
                  <div className="py-8 text-center space-y-3">
                    <div className="w-9 h-9 border-3 border-orange-500 border-t-transparent rounded-full animate-spin mx-auto" />
                    <div className="text-xs font-bold text-slate-800">
                      {selectedPackage.isUpgrade ? 'Upgrading' : 'Activating'} your {selectedPackage.name} plan…
                    </div>
                  </div>
                );
              }

              const isUpgrade = Boolean(selectedPackage.isUpgrade);
              const reqCents = isUpgrade
                ? (selectedPackage.upgradeDiffCents ?? selectedPackage.priceCents)
                : selectedPackage.priceCents;
              const creditCents = selectedPackage.currentPlanPriceCents ?? 0;
              const subCreditCents = wallet?.USD?.creditBalanceCents ?? wallet?.USD?.availableCents ?? 0;
              const videoCents = wallet?.USD?.videoRewardsCents ?? 0;
              const refCents = wallet?.USD?.referralCents ?? 0;
              const bonusCents = wallet?.USD?.otherRewardsCents ?? 0;
              const earnedCents =
                wallet?.USD?.earningsTotalCents ?? videoCents + refCents + bonusCents;

              const availableForSource =
                paymentSource === 'SUBSCRIPTION_CREDIT'
                  ? subCreditCents
                  : paymentSource === 'EARNINGS'
                  ? earnedCents
                  : subCreditCents + earnedCents;

              const hasEnough = availableForSource >= reqCents;
              const shortfallCents = Math.max(0, reqCents - availableForSource);

              // Part 10: Exact wallet-by-wallet deduction preview before confirming
              let rem = reqCents;
              const willUseSubCents =
                paymentSource === 'EARNINGS' ? 0 : Math.min(subCreditCents, rem);
              rem -= willUseSubCents;

              const willUseVideoCents =
                paymentSource === 'SUBSCRIPTION_CREDIT' ? 0 : Math.min(videoCents, rem);
              rem -= willUseVideoCents;

              const willUseRefCents =
                paymentSource === 'SUBSCRIPTION_CREDIT' ? 0 : Math.min(refCents, rem);
              rem -= willUseRefCents;

              const willUseBonusCents =
                paymentSource === 'SUBSCRIPTION_CREDIT' ? 0 : Math.min(bonusCents, rem);
              rem -= willUseBonusCents;

              return (
                <div className="space-y-4">
                  {/* Payment Source Selector: Earnings, Credit Balance, or Both Combined */}
                  <div className="space-y-1.5">
                    <div className="text-[11px] font-bold uppercase tracking-wider text-slate-500">
                      Choose Payment Source
                    </div>
                    <div className="grid grid-cols-3 gap-2">
                      {[
                        {
                          id: 'EARNINGS' as const,
                          label: 'Earnings',
                          bal: earnedCents,
                        },
                        {
                          id: 'SUBSCRIPTION_CREDIT' as const,
                          label: 'Credit Balance',
                          bal: subCreditCents,
                        },
                        {
                          id: 'COMBINED' as const,
                          label: 'Both Combined',
                          bal: subCreditCents + earnedCents,
                        },
                      ].map((opt) => (
                        <button
                          key={opt.id}
                          type="button"
                          onClick={() => {
                            setPaymentSource(opt.id);
                            setErrorMsg(null);
                          }}
                          className={`p-2.5 rounded-xl border text-left transition-all cursor-pointer ${
                            paymentSource === opt.id
                              ? 'bg-orange-50 border-orange-500 ring-2 ring-orange-500/15'
                              : 'bg-white border-slate-200 hover:bg-slate-50'
                          }`}
                        >
                          <div className="text-[10px] font-extrabold text-slate-900 leading-tight">
                            {opt.label}
                          </div>
                          <div className="text-[11px] font-black text-orange-600 tabular-nums mt-0.5">
                            {formatUSD(opt.bal)}
                          </div>
                        </button>
                      ))}
                    </div>
                  </div>

                  <div className="p-4 rounded-xl bg-slate-50 border border-slate-200 space-y-2 text-xs">
                    <div className="flex justify-between items-center text-slate-600">
                      <span>{selectedPackage.name} full price</span>
                      <span className="font-bold text-slate-900 tabular-nums">
                        {formatUSD(selectedPackage.priceCents)}
                      </span>
                    </div>
                    {isUpgrade && creditCents > 0 && (
                      <div className="flex justify-between items-center text-emerald-700 font-semibold">
                        <span>Credit for {selectedPackage.currentPlanName || 'current plan'}</span>
                        <span className="tabular-nums">-{formatUSD(creditCents)}</span>
                      </div>
                    )}
                    <div className="flex justify-between items-center font-extrabold text-slate-900 pt-1 border-t border-slate-200">
                      <span>{isUpgrade ? 'Upgrade difference due' : 'Subscription payment due'}</span>
                      <span className="text-orange-600 tabular-nums">{formatUSD(reqCents)}</span>
                    </div>
                    {hasEnough && (
                      <div className="pt-1.5 border-t border-slate-200 space-y-1 text-[11px] text-slate-600">
                        {willUseSubCents > 0 && (
                          <div className="flex justify-between">
                            <span>Paid from Credit Balance</span>
                            <span className="font-bold text-slate-900 tabular-nums">
                              {formatUSD(willUseSubCents)}
                            </span>
                          </div>
                        )}
                        {willUseVideoCents > 0 && (
                          <div className="flex justify-between">
                            <span>Paid from Video Ad Rewards</span>
                            <span className="font-bold text-orange-700 tabular-nums">
                              {formatUSD(willUseVideoCents)}
                            </span>
                          </div>
                        )}
                        {willUseRefCents > 0 && (
                          <div className="flex justify-between">
                            <span>Paid from Referral Earnings</span>
                            <span className="font-bold text-orange-700 tabular-nums">
                              {formatUSD(willUseRefCents)}
                            </span>
                          </div>
                        )}
                        {willUseBonusCents > 0 && (
                          <div className="flex justify-between">
                            <span>Paid from Bonus Rewards</span>
                            <span className="font-bold text-orange-700 tabular-nums">
                              {formatUSD(willUseBonusCents)}
                            </span>
                          </div>
                        )}
                      </div>
                    )}
                  </div>

                  {!hasEnough ? (
                    <div className="space-y-3">
                      <div className="p-3.5 rounded-xl bg-amber-50 border border-amber-200 text-amber-900 text-xs flex items-start gap-2">
                        <AlertCircle className="w-4 h-4 shrink-0 text-amber-600 mt-0.5" />
                        <span>
                          Deposit <strong className="tabular-nums">{formatUSD(shortfallCents)}</strong> to complete your {isUpgrade ? 'upgrade' : 'subscription'}. Note: package payments are one-time lifetime subscriptions and are non-withdrawable.
                        </span>
                      </div>
                      <div className="flex items-center gap-2.5">
                        <button
                          type="button"
                          onClick={() => setModalOpen(false)}
                          className="btn-secondary flex-1"
                        >
                          Cancel
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            setModalOpen(false);
                            // Item #14: One-flow package deposit — prefill exact package/upgrade amount & auto-activate on approval!
                            navigate?.('deposit', {
                              prefillAmountUSD: (reqCents / 100).toFixed(2),
                              packageId: selectedPackage.id,
                              packageName: selectedPackage.name,
                              isUpgrade,
                            });
                          }}
                          className="btn-primary flex-1"
                        >
                          Deposit {formatUSD(reqCents)} &amp; Activate
                        </button>
                      </div>
                    </div>
                  ) : (
                    <div className="space-y-4">
                      {errorMsg && (
                        <div className="p-3 rounded-xl bg-rose-50 border border-rose-200 text-rose-700 text-xs flex items-center gap-2">
                          <AlertCircle className="w-4 h-4 shrink-0" />
                          <span>{errorMsg}</span>
                        </div>
                      )}
                      <div className="flex items-center gap-2.5">
                        <button
                          type="button"
                          onClick={() => setModalOpen(false)}
                          disabled={purchasing}
                          className="btn-secondary flex-1"
                        >
                          Cancel
                        </button>
                        <button
                          type="button"
                          onClick={handleConfirmPurchase}
                          disabled={purchasing}
                          className="btn-primary flex-1"
                        >
                          <Lock className="w-3.5 h-3.5" />
                          <span>{isUpgrade ? `Upgrade (${formatUSD(reqCents)})` : 'Confirm & Activate'}</span>
                        </button>
                      </div>
                    </div>
                  )}
                </div>
              );
            })()}
          </div>
        </div>
      )}
    </div>
  );
};
