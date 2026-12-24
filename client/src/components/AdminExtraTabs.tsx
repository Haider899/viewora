import React, { useState, useEffect } from 'react';
import api from '../services/api.js';
import { useAuth } from '../context/AuthContext.js';
import { useTheme } from '../context/ThemeContext.js';
import { AdminAutomationControls } from './AdminAutomationControls.js';
import {
  Plus,
  Trash2,
  Edit2,
  Save,
  RefreshCw,
  Download,
  Printer,
  Search,
  Wallet,
  Gift,
  Users,
  Layers,
  FileBarChart,
  Bell,
  Globe,
  Headphones,
  X,
  ShieldCheck,
  Power,
  CheckCircle2,
  Bot,
  MessageSquare,
  KeyRound,
  Lock,
} from 'lucide-react';

interface ExtraTabProps {
  onSuccess: (msg: string) => void;
  onError: (msg: string) => void;
}

/* =========================================================================
   1. PACKAGES & ACCESS MANAGEMENT TAB (FULL SUPER ADMIN CARD CONTROL)
   ========================================================================= */
interface CardFeatureLine {
  text: string;
  enabled: boolean;
}

interface CardDisplayState {
  showName: boolean;
  showBadge: boolean;
  showLevelLine: boolean;
  showPrice: boolean;
  priceSuffix: string;
  showValidity: boolean;
  validityTitle: string;
  showDailyAds: boolean;
  dailyAdsTitle: string;
  dailyAdsCustomText: string;
  showRewardPerAd: boolean;
  rewardPerAdTitle: string;
  rewardPerAdValue: string;
  showReferralCommission: boolean;
  referralCommissionTitle: string;
  showDailyBonus: boolean;
  dailyBonusTitle: string;
  showDescription: boolean;
  showFeatures: boolean;
  featureItems: CardFeatureLine[];
}

const DEFAULT_CARD_DISPLAY: CardDisplayState = {
  showName: true,
  showBadge: false,
  showLevelLine: true,
  showPrice: true,
  priceSuffix: 'one-time',
  showValidity: true,
  validityTitle: 'Validity',
  showDailyAds: true,
  dailyAdsTitle: 'Daily Ads Access',
  dailyAdsCustomText: '',
  showRewardPerAd: true,
  rewardPerAdTitle: 'Reward per Ad',
  rewardPerAdValue: '0.50',
  showReferralCommission: true,
  referralCommissionTitle: 'Referral Commission',
  showDailyBonus: false,
  dailyBonusTitle: 'Daily Bonus',
  showDescription: false,
  showFeatures: true,
  featureItems: [
    { text: 'Curated USD video campaigns', enabled: true },
    { text: 'Automatic Video Rewards Wallet credit', enabled: true },
    { text: 'Lifetime membership — watch ads and keep earning', enabled: true },
    { text: '95% halal advertiser revenue share', enabled: true },
  ],
};

const CardTogglePill: React.FC<{ on: boolean; onToggle: () => void; label?: string }> = ({
  on,
  onToggle,
  label,
}) => (
  <button
    type="button"
    onClick={onToggle}
    className={`px-2.5 py-0.5 rounded-full text-[10px] font-extrabold border transition-colors cursor-pointer shrink-0 ${
      on
        ? 'bg-emerald-600 text-white border-emerald-600'
        : 'bg-slate-100 text-slate-500 border-slate-300 hover:bg-slate-200'
    }`}
    title={on ? 'Shown on member card — click to hide' : 'Hidden on member card — click to show'}
  >
    {label ? `${label}: ` : ''}
    {on ? 'ON' : 'OFF'}
  </button>
);

export const AdminPackagesTab: React.FC<ExtraTabProps> = ({ onSuccess, onError }) => {
  const [packages, setPackages] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [modalOpen, setModalOpen] = useState(false);
  const [editing, setEditing] = useState<any | null>(null);
  const [name, setName] = useState('');
  const [priceUSD, setPriceUSD] = useState('20');
  const [videoLimit, setVideoLimit] = useState('2');
  const [badge, setBadge] = useState('');
  const [levelLabel, setLevelLabel] = useState('');
  const [validityLabel, setValidityLabel] = useState('Lifetime');
  const [dailyBonusPercent, setDailyBonusPercent] = useState('0');
  const [referralRateLabel, setReferralRateLabel] = useState('5%–15%');
  const [description, setDescription] = useState('');
  const [cardCfg, setCardCfg] = useState<CardDisplayState>(DEFAULT_CARD_DISPLAY);
  const [newFeatureInput, setNewFeatureInput] = useState('');
  const [isActive, setIsActive] = useState(true);
  const [saving, setSaving] = useState(false);

  const load = async () => {
    setLoading(true);
    try {
      const res = await api.adminGetPackages();
      if (res.success && Array.isArray(res.data)) setPackages(res.data);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    load();
  }, []);

  const openCreate = () => {
    setEditing(null);
    setName('');
    setPriceUSD('25');
    setVideoLimit('5');
    setBadge('');
    setLevelLabel('');
    setValidityLabel('Lifetime');
    setDailyBonusPercent('0');
    setReferralRateLabel('5%–15%');
    setDescription('');
    setCardCfg({ ...DEFAULT_CARD_DISPLAY, featureItems: DEFAULT_CARD_DISPLAY.featureItems.map((f) => ({ ...f })) });
    setNewFeatureInput('');
    setIsActive(true);
    setModalOpen(true);
  };

  const openEdit = (pkg: any) => {
    setEditing(pkg);
    setName(pkg.name || '');
    setPriceUSD(((pkg.priceCents || 0) / 100).toString());
    setVideoLimit((pkg.videoLimit || 1).toString());
    setBadge(pkg.badge || '');
    setLevelLabel(pkg.levelLabel || '');
    setValidityLabel(pkg.validityLabel || 'Lifetime');
    setDailyBonusPercent(String(pkg.dailyBonusPercent ?? 0));
    setReferralRateLabel(pkg.referralRateLabel || pkg.referralRateRange || '5%–15%');
    setDescription(pkg.description || '');

    const cc = pkg.cardConfig || {};
    let loadedFeatures: CardFeatureLine[] = [];
    if (Array.isArray(cc.featureItems)) {
      loadedFeatures = cc.featureItems.map((f: any) => ({
        text: String(f.text || ''),
        enabled: f.enabled !== false,
      }));
    } else {
      try {
        const arr = Array.isArray(pkg.featuresList) ? pkg.featuresList : JSON.parse(pkg.features || '[]');
        if (Array.isArray(arr)) {
          loadedFeatures = arr.filter(Boolean).map((t: string) => ({ text: String(t), enabled: true }));
        }
      } catch {}
    }

    const fallbackRewardStr =
      pkg.hideRewardPerAd || pkg.customRewardCents === -1
        ? ''
        : typeof pkg.perVideoRewardCents === 'number' && pkg.perVideoRewardCents > 0
        ? (pkg.perVideoRewardCents / 100).toFixed(2)
        : '';

    setCardCfg({
      showName: cc.showName !== false,
      showBadge: typeof cc.showBadge === 'boolean' ? cc.showBadge : Boolean(pkg.badge || pkg.name === 'Premium'),
      showLevelLine: cc.showLevelLine !== false,
      showPrice: cc.showPrice !== false,
      priceSuffix: typeof cc.priceSuffix === 'string' ? cc.priceSuffix : 'one-time',
      showValidity: cc.showValidity !== false,
      validityTitle: cc.validityTitle || 'Validity',
      showDailyAds: cc.showDailyAds !== false,
      dailyAdsTitle: cc.dailyAdsTitle || 'Daily Ads Access',
      dailyAdsCustomText: cc.dailyAdsCustomText || '',
      showRewardPerAd: typeof cc.showRewardPerAd === 'boolean' ? cc.showRewardPerAd : !pkg.hideRewardPerAd && Boolean(fallbackRewardStr),
      rewardPerAdTitle: cc.rewardPerAdTitle || 'Reward per Ad',
      rewardPerAdValue: typeof cc.rewardPerAdValue === 'string' ? cc.rewardPerAdValue : fallbackRewardStr,
      showReferralCommission: cc.showReferralCommission !== false,
      referralCommissionTitle: cc.referralCommissionTitle || 'Referral Commission',
      showDailyBonus: typeof cc.showDailyBonus === 'boolean' ? cc.showDailyBonus : Number(pkg.dailyBonusPercent || 0) > 0,
      dailyBonusTitle: cc.dailyBonusTitle || 'Daily Bonus',
      showDescription: typeof cc.showDescription === 'boolean' ? cc.showDescription : Boolean(pkg.description?.trim()),
      showFeatures: cc.showFeatures !== false,
      featureItems: loadedFeatures,
    });
    setNewFeatureInput('');
    setIsActive(Boolean(pkg.isActive));
    setModalOpen(true);
  };

  const handleAddFeatureLine = () => {
    const text = newFeatureInput.trim();
    if (!text) return;
    setCardCfg((prev) => ({
      ...prev,
      showFeatures: true,
      featureItems: [...prev.featureItems, { text, enabled: true }],
    }));
    setNewFeatureInput('');
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    try {
      const cleanedRewardVal = cardCfg.rewardPerAdValue.trim();
      const effectiveShowReward = cardCfg.showRewardPerAd && cleanedRewardVal.length > 0;
      const numericReward = Number(cleanedRewardVal.replace(/[^0-9.]/g, ''));
      // When OFF or cleared/empty -> store -1 sentinel so it NEVER auto-falls back to $0.50/$0.63!
      const parsedCustomReward = !effectiveShowReward
        ? -1
        : Number.isFinite(numericReward) && numericReward > 0
        ? Math.round(numericReward * 100)
        : -1;

      const parsedDailyBonus = Math.max(0, parseFloat(dailyBonusPercent) || 0);
      const cleanedFeatureItems = cardCfg.featureItems
        .map((f) => ({ text: f.text.trim(), enabled: f.enabled }))
        .filter((f) => f.text.length > 0);

      const payload = {
        name: name.trim(),
        priceCents: Math.round(parseFloat(priceUSD) * 100),
        currency: 'USD',
        videoLimit: parseInt(videoLimit, 10) || 1,
        badge: badge.trim() || undefined,
        levelLabel: levelLabel.trim() || null,
        validityLabel: validityLabel.trim() || '',
        customRewardCents: parsedCustomReward,
        dailyBonusPercent: parsedDailyBonus,
        referralRateLabel: referralRateLabel.trim() || null,
        description: description.trim(),
        features: cleanedFeatureItems.filter((f) => f.enabled).map((f) => f.text),
        cardConfig: {
          ...cardCfg,
          showRewardPerAd: effectiveShowReward,
          rewardPerAdValue: effectiveShowReward ? cleanedRewardVal : '',
          featureItems: cleanedFeatureItems,
          featuresCustomized: true,
        },
        isActive,
      };
      const res = editing
        ? await api.adminUpdatePackage(editing.id, payload)
        : await api.adminCreatePackage(payload);
      if (res.success) {
        onSuccess(editing ? `Package "${name}" updated.` : `Package "${name}" created.`);
        setModalOpen(false);
        load();
      } else {
        onError(res.error?.message || 'Failed to save package.');
      }
    } finally {
      setSaving(false);
    }
  };

  const handleDelete = async (pkg: any) => {
    const res = await api.adminDeletePackage(pkg.id);
    if (res.success) {
      onSuccess(`Package "${pkg.name}" removed/deactivated.`);
      load();
    } else {
      onError(res.error?.message || 'Failed to delete package.');
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h2 className="text-xl font-extrabold text-slate-900 flex items-center gap-2">
            <Layers className="w-5 h-5 text-orange-600" />
            Packages &amp; Card Designer (USD Only)
          </h2>
          <p className="text-xs text-slate-500">
            Full Super Admin control over every package card element — edit, remove, add, or toggle any section ON/OFF independently.
          </p>
        </div>
        <button
          onClick={openCreate}
          className="px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-bold flex items-center gap-1.5 shadow-sm cursor-pointer"
        >
          <Plus className="w-4 h-4" />
          Add USD Package
        </button>
      </div>

      {loading ? (
        <div className="p-10 text-center text-xs text-slate-400">Loading packages...</div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-5">
          {packages.map((pkg) => {
            const cc = pkg.cardConfig || {};
            const rewardVisible = cc.showRewardPerAd !== false && Boolean(cc.rewardPerAdValue || pkg.perVideoRewardCents);
            return (
              <div
                key={pkg.id}
                className="p-5 rounded-2xl bg-white border border-slate-200 shadow-xs flex flex-col justify-between space-y-4"
              >
                <div className="space-y-2">
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-extrabold text-slate-900 text-base">{pkg.name}</span>
                    <span
                      className={`text-[10px] font-bold px-2 py-0.5 rounded-full border ${
                        pkg.isActive
                          ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
                          : 'bg-slate-100 text-slate-500 border-slate-200'
                      }`}
                    >
                      {pkg.isActive ? 'ACTIVE' : 'INACTIVE'}
                    </span>
                  </div>
                  <div className="text-2xl font-black text-emerald-700">
                    ${((pkg.priceCents || 0) / 100).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}{' '}
                    <span className="text-xs font-semibold text-slate-400">USD</span>
                  </div>
                  <div className="text-[11px] font-semibold text-slate-600 space-y-0.5">
                    <div>
                      {pkg.levelLabel || 'Auto Level'} • Validity: <strong>{cc.showValidity === false ? 'OFF' : (pkg.validityLabel || 'Lifetime')}</strong>
                    </div>
                    <div>
                      Daily Ads: <strong>{cc.showDailyAds === false ? 'OFF' : `${pkg.videoLimit} ads`}</strong> • Reward/Ad:{' '}
                      <strong className={rewardVisible ? 'text-orange-600' : 'text-slate-400'}>
                        {rewardVisible ? `$${cc.rewardPerAdValue || ((pkg.perVideoRewardCents || 0) / 100).toFixed(2)}` : 'OFF'}
                      </strong>
                    </div>
                    <div>
                      Referral: <strong>{cc.showReferralCommission === false ? 'OFF' : (pkg.referralRateRange || pkg.referralRateLabel || '5%–15%')}</strong>
                      {Number(pkg.dailyBonusPercent || 0) > 0 && (
                        <> • Daily Bonus: <strong className="status-money-in">{cc.showDailyBonus === false ? 'OFF' : `${Number(pkg.dailyBonusPercent).toFixed(2)}%/day`}</strong></>
                      )}
                    </div>
                    <div className="text-[10px] text-slate-400">
                      Features: {cc.showFeatures === false ? 'OFF' : `${(pkg.featuresList || []).length} active line(s)`}
                    </div>
                  </div>
                </div>
                <div className="flex gap-2 pt-2 border-t border-slate-100">
                  <button
                    onClick={() => openEdit(pkg)}
                    className="flex-1 py-1.5 rounded-xl bg-slate-900 hover:bg-slate-800 text-white text-xs font-bold flex items-center justify-center gap-1 cursor-pointer"
                  >
                    <Edit2 className="w-3.5 h-3.5" /> Edit Card
                  </button>
                  <button
                    onClick={() => handleDelete(pkg)}
                    className="p-1.5 rounded-xl bg-rose-50 hover:bg-rose-100 text-rose-700 cursor-pointer"
                    title="Deactivate / Delete"
                  >
                    <Trash2 className="w-4 h-4" />
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      )}

      {modalOpen && (
        <div className="fixed inset-0 z-50 bg-slate-900/50 backdrop-blur-xs flex items-center justify-center p-3 sm:p-4 overflow-y-auto">
          <form
            onSubmit={handleSave}
            className="bg-white rounded-3xl max-w-2xl w-full max-h-[92vh] flex flex-col shadow-2xl border border-slate-200 overflow-hidden my-auto"
          >
            {/* Header */}
            <div className="px-6 py-4 border-b border-slate-100 flex items-center justify-between shrink-0 bg-slate-50/70">
              <div>
                <h3 className="text-base font-extrabold text-slate-900">
                  {editing ? `Edit Package Card: ${editing.name}` : 'Create USD Package Card'}
                </h3>
                <p className="text-[11px] text-slate-500">
                  Toggle any card section <strong>ON/OFF</strong>, edit text, or remove items. Hidden sections auto-collapse with zero empty space.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setModalOpen(false)}
                className="p-1.5 rounded-lg text-slate-400 hover:text-slate-700 hover:bg-slate-200/60 cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            {/* Scrollable Body */}
            <div className="p-5 sm:p-6 space-y-4 overflow-y-auto flex-1 text-xs">
              <div className="p-3 rounded-xl bg-orange-50/70 border border-orange-200 text-[11px] text-orange-900">
                <strong>Note:</strong> Card display is completely independent from backend video payouts. Actual video rewards are controlled in{' '}
                <strong>Bonuses → Per-Plan, Per-Video Reward Matrix</strong>.
              </div>

              {/* 1. Package Name & Badge */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div className={`p-3.5 rounded-2xl border space-y-2 ${cardCfg.showName ? 'bg-white border-slate-200' : 'bg-slate-50 border-dashed border-slate-300 opacity-75'}`}>
                  <div className="flex items-center justify-between gap-2">
                    <label className="font-bold text-slate-800">Package Name</label>
                    <CardTogglePill
                      on={cardCfg.showName}
                      onToggle={() => setCardCfg((c) => ({ ...c, showName: !c.showName }))}
                    />
                  </div>
                  <input
                    value={name}
                    onChange={(e) => setName(e.target.value)}
                    required
                    placeholder="e.g. Starter"
                    className="w-full px-3 py-2 rounded-xl bg-slate-50 border border-slate-200 text-xs font-semibold"
                  />
                </div>

                <div className={`p-3.5 rounded-2xl border space-y-2 ${cardCfg.showBadge ? 'bg-white border-slate-200' : 'bg-slate-50 border-dashed border-slate-300 opacity-75'}`}>
                  <div className="flex items-center justify-between gap-2">
                    <label className="font-bold text-slate-800">Top Badge / Tag</label>
                    <div className="flex items-center gap-1.5">
                      {badge && (
                        <button
                          type="button"
                          onClick={() => {
                            setBadge('');
                            setCardCfg((c) => ({ ...c, showBadge: false }));
                          }}
                          className="text-[10px] font-bold text-rose-600 hover:underline cursor-pointer"
                        >
                          Remove
                        </button>
                      )}
                      <CardTogglePill
                        on={cardCfg.showBadge}
                        onToggle={() => setCardCfg((c) => ({ ...c, showBadge: !c.showBadge }))}
                      />
                    </div>
                  </div>
                  <input
                    value={badge}
                    onChange={(e) => setBadge(e.target.value)}
                    placeholder="e.g. Recommended / Most Popular"
                    className="w-full px-3 py-2 rounded-xl bg-slate-50 border border-slate-200 text-xs"
                  />
                </div>
              </div>

              {/* 2. Price & Level Subtitle Line */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div className={`p-3.5 rounded-2xl border space-y-2 ${cardCfg.showPrice ? 'bg-white border-slate-200' : 'bg-slate-50 border-dashed border-slate-300 opacity-75'}`}>
                  <div className="flex items-center justify-between gap-2">
                    <label className="font-bold text-slate-800">Price (USD) &amp; Suffix</label>
                    <CardTogglePill
                      on={cardCfg.showPrice}
                      onToggle={() => setCardCfg((c) => ({ ...c, showPrice: !c.showPrice }))}
                    />
                  </div>
                  <div className="grid grid-cols-2 gap-2">
                    <input
                      type="number"
                      step="0.01"
                      value={priceUSD}
                      onChange={(e) => setPriceUSD(e.target.value)}
                      required
                      placeholder="Price USD"
                      className="w-full px-3 py-2 rounded-xl bg-slate-50 border border-slate-200 text-xs font-mono font-bold"
                    />
                    <input
                      value={cardCfg.priceSuffix}
                      onChange={(e) => setCardCfg((c) => ({ ...c, priceSuffix: e.target.value }))}
                      placeholder="Suffix (e.g. one-time)"
                      className="w-full px-3 py-2 rounded-xl bg-slate-50 border border-slate-200 text-xs"
                    />
                  </div>
                </div>

                <div className={`p-3.5 rounded-2xl border space-y-2 ${cardCfg.showLevelLine ? 'bg-white border-slate-200' : 'bg-slate-50 border-dashed border-slate-300 opacity-75'}`}>
                  <div className="flex items-center justify-between gap-2">
                    <label className="font-bold text-slate-800">Level Subtitle Line</label>
                    <CardTogglePill
                      on={cardCfg.showLevelLine}
                      onToggle={() => setCardCfg((c) => ({ ...c, showLevelLine: !c.showLevelLine }))}
                    />
                  </div>
                  <input
                    value={levelLabel}
                    onChange={(e) => setLevelLabel(e.target.value)}
                    placeholder="e.g. LEVEL 1 (blank = auto)"
                    className="w-full px-3 py-2 rounded-xl bg-slate-50 border border-slate-200 text-xs"
                  />
                </div>
              </div>

              {/* 3. Card Benefits Box Rows — Each Row Has Own ON/OFF Switch + Editable Label + Editable Value! */}
              <div className="p-4 rounded-2xl bg-slate-50/70 border border-slate-200 space-y-3">
                <div className="text-[11px] font-extrabold uppercase tracking-wider text-slate-500">
                  Card Details Rows (Turn any row OFF to hide it completely)
                </div>

                {/* Row A: Validity */}
                <div className={`p-3 rounded-xl border space-y-2 ${cardCfg.showValidity ? 'bg-white border-slate-200' : 'bg-slate-100/70 border-dashed border-slate-300 opacity-70'}`}>
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-bold text-slate-800">Validity Line</span>
                    <div className="flex items-center gap-2">
                      {validityLabel && (
                        <button
                          type="button"
                          onClick={() => {
                            setValidityLabel('');
                            setCardCfg((c) => ({ ...c, showValidity: false }));
                          }}
                          className="text-[10px] font-bold text-rose-600 hover:underline cursor-pointer"
                        >
                          Remove
                        </button>
                      )}
                      <CardTogglePill
                        on={cardCfg.showValidity}
                        onToggle={() => setCardCfg((c) => ({ ...c, showValidity: !c.showValidity }))}
                      />
                    </div>
                  </div>
                  <div className="grid grid-cols-2 gap-2">
                    <input
                      value={cardCfg.validityTitle}
                      onChange={(e) => setCardCfg((c) => ({ ...c, validityTitle: e.target.value }))}
                      placeholder="Label (e.g. Validity)"
                      className="px-2.5 py-1.5 rounded-lg bg-slate-50 border border-slate-200 text-xs"
                    />
                    <input
                      value={validityLabel}
                      onChange={(e) => setValidityLabel(e.target.value)}
                      placeholder="Value (e.g. Lifetime)"
                      className="px-2.5 py-1.5 rounded-lg bg-slate-50 border border-slate-200 text-xs font-semibold"
                    />
                  </div>
                </div>

                {/* Row B: Daily Ads Access (videoLimit always controls actual limit; display toggle controls card line) */}
                <div className={`p-3 rounded-xl border space-y-2 ${cardCfg.showDailyAds ? 'bg-white border-slate-200' : 'bg-slate-100/70 border-dashed border-slate-300 opacity-70'}`}>
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-bold text-slate-800">Daily Ads Access Line &amp; Video Limit</span>
                    <CardTogglePill
                      on={cardCfg.showDailyAds}
                      onToggle={() => setCardCfg((c) => ({ ...c, showDailyAds: !c.showDailyAds }))}
                    />
                  </div>
                  <div className="grid grid-cols-3 gap-2">
                    <input
                      value={cardCfg.dailyAdsTitle}
                      onChange={(e) => setCardCfg((c) => ({ ...c, dailyAdsTitle: e.target.value }))}
                      placeholder="Label (Daily Ads Access)"
                      className="px-2.5 py-1.5 rounded-lg bg-slate-50 border border-slate-200 text-xs"
                    />
                    <input
                      type="number"
                      min="1"
                      value={videoLimit}
                      onChange={(e) => setVideoLimit(e.target.value)}
                      required
                      placeholder="Video Limit"
                      title="Actual daily video limit granted by this package"
                      className="px-2.5 py-1.5 rounded-lg bg-slate-50 border border-slate-200 text-xs font-mono font-bold"
                    />
                    <input
                      value={cardCfg.dailyAdsCustomText}
                      onChange={(e) => setCardCfg((c) => ({ ...c, dailyAdsCustomText: e.target.value }))}
                      placeholder="Display text (blank = X ads)"
                      className="px-2.5 py-1.5 rounded-lg bg-slate-50 border border-slate-200 text-xs"
                    />
                  </div>
                </div>

                {/* Row C: Reward per Ad (Dollars — Clear/Remove or OFF NEVER auto-fills!) */}
                <div className={`p-3 rounded-xl border space-y-2 ${cardCfg.showRewardPerAd ? 'bg-white border-orange-200' : 'bg-slate-100/70 border-dashed border-slate-300 opacity-70'}`}>
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-bold text-slate-800">Reward per Ad Line ($ USD)</span>
                    <div className="flex items-center gap-2">
                      {cardCfg.rewardPerAdValue && (
                        <button
                          type="button"
                          onClick={() =>
                            setCardCfg((c) => ({ ...c, rewardPerAdValue: '', showRewardPerAd: false }))
                          }
                          className="text-[10px] font-bold text-rose-600 hover:underline cursor-pointer"
                        >
                          Remove
                        </button>
                      )}
                      <CardTogglePill
                        on={cardCfg.showRewardPerAd}
                        onToggle={() =>
                          setCardCfg((c) => ({ ...c, showRewardPerAd: !c.showRewardPerAd }))
                        }
                      />
                    </div>
                  </div>
                  <div className="grid grid-cols-2 gap-2">
                    <input
                      value={cardCfg.rewardPerAdTitle}
                      onChange={(e) => setCardCfg((c) => ({ ...c, rewardPerAdTitle: e.target.value }))}
                      placeholder="Label (e.g. Reward per Ad)"
                      className="px-2.5 py-1.5 rounded-lg bg-slate-50 border border-slate-200 text-xs"
                    />
                    <input
                      type="text"
                      value={cardCfg.rewardPerAdValue}
                      onChange={(e) => {
                        const val = e.target.value;
                        setCardCfg((c) => ({
                          ...c,
                          rewardPerAdValue: val,
                          showRewardPerAd: val.trim().length > 0 ? true : false,
                        }));
                      }}
                      placeholder="e.g. 0.50 (blank = hidden, never auto-filled!)"
                      className="px-2.5 py-1.5 rounded-lg bg-slate-50 border border-slate-200 text-xs font-mono font-bold"
                    />
                  </div>
                  <p className="text-[10px] text-slate-500">
                    Leave blank or switch <strong>OFF</strong> to completely hide Reward per Ad from member cards — system will never auto-insert a fallback amount.
                  </p>
                </div>

                {/* Row D: Referral Commission */}
                <div className={`p-3 rounded-xl border space-y-2 ${cardCfg.showReferralCommission ? 'bg-white border-slate-200' : 'bg-slate-100/70 border-dashed border-slate-300 opacity-70'}`}>
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-bold text-slate-800">Referral Commission Line</span>
                    <div className="flex items-center gap-2">
                      {referralRateLabel && (
                        <button
                          type="button"
                          onClick={() => {
                            setReferralRateLabel('');
                            setCardCfg((c) => ({ ...c, showReferralCommission: false }));
                          }}
                          className="text-[10px] font-bold text-rose-600 hover:underline cursor-pointer"
                        >
                          Remove
                        </button>
                      )}
                      <CardTogglePill
                        on={cardCfg.showReferralCommission}
                        onToggle={() =>
                          setCardCfg((c) => ({ ...c, showReferralCommission: !c.showReferralCommission }))
                        }
                      />
                    </div>
                  </div>
                  <div className="grid grid-cols-2 gap-2">
                    <input
                      value={cardCfg.referralCommissionTitle}
                      onChange={(e) => setCardCfg((c) => ({ ...c, referralCommissionTitle: e.target.value }))}
                      placeholder="Label (e.g. Referral Commission)"
                      className="px-2.5 py-1.5 rounded-lg bg-slate-50 border border-slate-200 text-xs"
                    />
                    <input
                      value={referralRateLabel}
                      onChange={(e) => setReferralRateLabel(e.target.value)}
                      placeholder="e.g. 5%–15%"
                      className="px-2.5 py-1.5 rounded-lg bg-slate-50 border border-slate-200 text-xs font-semibold"
                    />
                  </div>
                </div>

                {/* Row E: Daily Bonus */}
                <div className={`p-3 rounded-xl border space-y-2 ${cardCfg.showDailyBonus ? 'bg-white border-slate-200' : 'bg-slate-100/70 border-dashed border-slate-300 opacity-70'}`}>
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-bold text-slate-800">Package Daily Bonus (% per day)</span>
                    <CardTogglePill
                      on={cardCfg.showDailyBonus}
                      onToggle={() => setCardCfg((c) => ({ ...c, showDailyBonus: !c.showDailyBonus }))}
                    />
                  </div>
                  <div className="grid grid-cols-2 gap-2">
                    <input
                      value={cardCfg.dailyBonusTitle}
                      onChange={(e) => setCardCfg((c) => ({ ...c, dailyBonusTitle: e.target.value }))}
                      placeholder="Label (e.g. Daily Bonus)"
                      className="px-2.5 py-1.5 rounded-lg bg-slate-50 border border-slate-200 text-xs"
                    />
                    <input
                      type="number"
                      step="0.05"
                      min="0"
                      max="100"
                      value={dailyBonusPercent}
                      onChange={(e) => setDailyBonusPercent(e.target.value)}
                      placeholder="0 = disabled (e.g. 0.5)"
                      className="px-2.5 py-1.5 rounded-lg bg-slate-50 border border-slate-200 text-xs font-mono font-bold"
                    />
                  </div>
                </div>
              </div>

              {/* 4. Description Line */}
              <div className={`p-3.5 rounded-2xl border space-y-2 ${cardCfg.showDescription ? 'bg-white border-slate-200' : 'bg-slate-50 border-dashed border-slate-300 opacity-75'}`}>
                <div className="flex items-center justify-between gap-2">
                  <label className="font-bold text-slate-800">Card Description Text</label>
                  <div className="flex items-center gap-2">
                    {description && (
                      <button
                        type="button"
                        onClick={() => {
                          setDescription('');
                          setCardCfg((c) => ({ ...c, showDescription: false }));
                        }}
                        className="text-[10px] font-bold text-rose-600 hover:underline cursor-pointer"
                      >
                        Remove
                      </button>
                    )}
                    <CardTogglePill
                      on={cardCfg.showDescription}
                      onToggle={() => setCardCfg((c) => ({ ...c, showDescription: !c.showDescription }))}
                    />
                  </div>
                </div>
                <input
                  value={description}
                  onChange={(e) => setDescription(e.target.value)}
                  placeholder="Optional short description shown on card"
                  className="w-full px-3 py-2 rounded-xl bg-slate-50 border border-slate-200 text-xs"
                />
              </div>

              {/* 5. Features List Builder — Master ON/OFF + Per-Line Edit, ON/OFF, Remove, and Add! */}
              <div className={`p-4 rounded-2xl border space-y-3 ${cardCfg.showFeatures ? 'bg-white border-slate-200' : 'bg-slate-50 border-dashed border-slate-300 opacity-75'}`}>
                <div className="flex items-center justify-between gap-2">
                  <div>
                    <div className="font-bold text-slate-800">Card Features List (Bullet Lines)</div>
                    <div className="text-[10px] text-slate-500">
                      Add, edit, remove, or toggle individual lines ON/OFF. Turn section OFF to hide all bullets.
                    </div>
                  </div>
                  <CardTogglePill
                    label="Section"
                    on={cardCfg.showFeatures}
                    onToggle={() => setCardCfg((c) => ({ ...c, showFeatures: !c.showFeatures }))}
                  />
                </div>

                {cardCfg.featureItems.length === 0 ? (
                  <div className="p-3 rounded-xl bg-slate-50 border border-dashed border-slate-200 text-center text-[11px] text-slate-400">
                    No feature lines — card will display cleanly with zero bullets.
                  </div>
                ) : (
                  <div className="space-y-2">
                    {cardCfg.featureItems.map((item, idx) => (
                      <div key={idx} className="flex items-center gap-2">
                        <CardTogglePill
                          on={item.enabled}
                          onToggle={() =>
                            setCardCfg((prev) => ({
                              ...prev,
                              featureItems: prev.featureItems.map((it, i) =>
                                i === idx ? { ...it, enabled: !it.enabled } : it
                              ),
                            }))
                          }
                        />
                        <input
                          value={item.text}
                          onChange={(e) =>
                            setCardCfg((prev) => ({
                              ...prev,
                              featureItems: prev.featureItems.map((it, i) =>
                                i === idx ? { ...it, text: e.target.value } : it
                              ),
                            }))
                          }
                          className={`flex-1 px-2.5 py-1.5 rounded-lg border text-xs ${
                            item.enabled
                              ? 'bg-slate-50 border-slate-200 text-slate-800'
                              : 'bg-slate-100 border-slate-200 text-slate-400 line-through'
                          }`}
                        />
                        <button
                          type="button"
                          onClick={() =>
                            setCardCfg((prev) => ({
                              ...prev,
                              featureItems: prev.featureItems.filter((_, i) => i !== idx),
                            }))
                          }
                          className="p-1.5 rounded-lg bg-rose-50 hover:bg-rose-100 text-rose-600 cursor-pointer shrink-0"
                          title="Remove feature line"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    ))}
                  </div>
                )}

                <div className="flex items-center gap-2 pt-1">
                  <input
                    value={newFeatureInput}
                    onChange={(e) => setNewFeatureInput(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter') {
                        e.preventDefault();
                        handleAddFeatureLine();
                      }
                    }}
                    placeholder="Add new feature line..."
                    className="flex-1 px-3 py-2 rounded-xl bg-slate-50 border border-slate-200 text-xs"
                  />
                  <button
                    type="button"
                    onClick={handleAddFeatureLine}
                    className="px-3 py-2 rounded-xl bg-slate-900 hover:bg-slate-800 text-white text-xs font-bold flex items-center gap-1 cursor-pointer shrink-0"
                  >
                    <Plus className="w-3.5 h-3.5" /> Add
                  </button>
                </div>
              </div>

              <label className="flex items-center gap-2 text-xs font-semibold text-slate-700 pt-1 cursor-pointer">
                <input type="checkbox" checked={isActive} onChange={(e) => setIsActive(e.target.checked)} />
                Package Active &amp; Visible to Members
              </label>
            </div>

            {/* Footer */}
            <div className="px-6 py-4 border-t border-slate-100 bg-slate-50/70 flex justify-end gap-2 shrink-0">
              <button
                type="button"
                onClick={() => setModalOpen(false)}
                className="px-4 py-2 rounded-xl bg-white border border-slate-200 hover:bg-slate-100 text-slate-700 text-xs font-bold cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={saving}
                className="px-5 py-2 rounded-xl bg-emerald-600 text-white text-xs font-bold flex items-center gap-1.5"
              >
                <Save className="w-3.5 h-3.5" />
                {saving ? 'Saving...' : 'Save Package'}
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
};

/* =========================================================================
   2. REFERRALS & RANKS CONFIG TAB (Unified with Documented §7-§8 Schema — F3)
   ========================================================================= */
const DEFAULT_DOC_REFERRAL_CFG = {
  minQualifyingUSD: 20,
  firstTransactionEnabled: true,
  dailyCommissionEnabled: true,
  maxCommissionReferrals: 0,
  depthCommissionEnabled: false,
  depthLevels: 3,
  depthRates: [20, 5, 2],
  dailyDirectRatePercent: null as number | null,
  purchaseTierCommissions: {
    first: { enabled: true, ratePercent: 10 },
    second: { enabled: false, ratePercent: 5 },
    third: { enabled: false, ratePercent: 3 },
  },
  commissionRates: {
    pos1: 5,
    pos2: 7,
    pos3: 10,
    pos4: 12,
    pos5: 15,
    range6to10: 15,
    range11to100: 15,
    range101to500: 15,
    range501Plus: 15,
  },
  ranks: [
    { key: 'NEW', name: 'New Member', minQualified: 0, maxQualified: 0, milestoneAt: 0, milestoneRewardUSD: 0 },
    { key: 'GOLD', name: 'Gold', minQualified: 1, maxQualified: 5, milestoneAt: 5, milestoneRewardUSD: 20 },
    { key: 'PLATINUM', name: 'Platinum', minQualified: 6, maxQualified: 10, milestoneAt: 10, milestoneRewardUSD: 100 },
    { key: 'DIAMOND', name: 'Diamond', minQualified: 11, maxQualified: 100, milestoneAt: 100, milestoneRewardUSD: 500 },
    { key: 'RANK_4', name: 'Rank 4', minQualified: 101, maxQualified: 500, milestoneAt: 500, milestoneRewardUSD: 1000 },
    { key: 'RANK_5', name: 'Rank 5', minQualified: 501, maxQualified: 10000, milestoneAt: 1000, milestoneRewardUSD: 2500 },
  ],
};

export const AdminReferralsConfigTab: React.FC<ExtraTabProps> = ({ onSuccess, onError }) => {
  const [config, setConfig] = useState<any>(DEFAULT_DOC_REFERRAL_CFG);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);

  const loadReferralConfig = async () => {
    const res = await api.getReferralConfig();
    if (res.success && res.data) {
      const firstRaw = res.data.purchaseTierCommissions?.first || {};
      const secondRaw = res.data.purchaseTierCommissions?.second || {};
      const thirdRaw = res.data.purchaseTierCommissions?.third || {};
      setConfig({
        ...DEFAULT_DOC_REFERRAL_CFG,
        ...res.data,
        commissionRates: {
          ...DEFAULT_DOC_REFERRAL_CFG.commissionRates,
          ...(res.data.commissionRates || {}),
        },
        purchaseTierCommissions: {
          first: {
            enabled: firstRaw.enabled !== undefined ? Boolean(firstRaw.enabled) : res.data.firstTransactionEnabled !== false,
            ratePercent:
              firstRaw.ratePercent !== null && firstRaw.ratePercent !== undefined && !Number.isNaN(Number(firstRaw.ratePercent))
                ? Number(firstRaw.ratePercent)
                : DEFAULT_DOC_REFERRAL_CFG.purchaseTierCommissions.first.ratePercent,
          },
          second: {
            enabled: secondRaw.enabled !== undefined ? Boolean(secondRaw.enabled) : false,
            ratePercent:
              secondRaw.ratePercent !== null && secondRaw.ratePercent !== undefined && !Number.isNaN(Number(secondRaw.ratePercent))
                ? Number(secondRaw.ratePercent)
                : DEFAULT_DOC_REFERRAL_CFG.purchaseTierCommissions.second.ratePercent,
          },
          third: {
            enabled: thirdRaw.enabled !== undefined ? Boolean(thirdRaw.enabled) : false,
            ratePercent:
              thirdRaw.ratePercent !== null && thirdRaw.ratePercent !== undefined && !Number.isNaN(Number(thirdRaw.ratePercent))
                ? Number(thirdRaw.ratePercent)
                : DEFAULT_DOC_REFERRAL_CFG.purchaseTierCommissions.third.ratePercent,
          },
        },
        ranks:
          Array.isArray(res.data.ranks) && res.data.ranks.length > 0
            ? res.data.ranks
            : DEFAULT_DOC_REFERRAL_CFG.ranks,
      });
    }
    setLoading(false);
  };

  useEffect(() => {
    loadReferralConfig();
  }, []);

  const handleSave = async () => {
    setSaving(true);
    try {
      const res = await api.updateReferralConfig(config);
      if (res.success) {
        await loadReferralConfig();
        onSuccess('Referral commission rates & documented rank milestones saved!');
      } else {
        onError(res.error?.message || 'Failed to save referral config.');
      }
    } finally {
      setSaving(false);
    }
  };

  if (loading) return <div className="p-10 text-center text-xs text-slate-400">Loading referral configuration...</div>;

  const rates = config.commissionRates || DEFAULT_DOC_REFERRAL_CFG.commissionRates;
  const ranks: any[] = Array.isArray(config.ranks) ? config.ranks : DEFAULT_DOC_REFERRAL_CFG.ranks;

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h2 className="text-xl font-extrabold text-slate-900 flex items-center gap-2">
            <Users className="w-5 h-5 text-orange-600" />
            Referrals, Position Rates &amp; Rank Milestones
          </h2>
          <p className="text-xs text-slate-500">
            Independently control 1st / 2nd / 3rd Package Purchase Commissions and Daily 24h Ad-Earnings Commissions. Note: Packages bought with Admin Credit / Admin Bonus earn $0 commission.
          </p>
        </div>
        <button
          onClick={handleSave}
          disabled={saving}
          className="px-5 py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-bold flex items-center gap-1.5 shadow-sm cursor-pointer"
        >
          <Save className="w-4 h-4" />
          {saving ? 'Saving...' : 'Save Referral Rules'}
        </button>
      </div>

      {/* Two Independent Commission Switches Side-by-Side */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
        <div
          className={`p-5 rounded-2xl border transition-all space-y-3 ${
            config.firstTransactionEnabled !== false
              ? 'bg-emerald-50/40 border-emerald-300'
              : 'bg-slate-50 border-slate-200'
          }`}
        >
          <div className="flex items-center justify-between gap-3">
            <div>
              <h3 className="text-sm font-extrabold text-slate-900">
                1. One-Time First-Transaction Commission
              </h3>
              <p className="text-[11px] text-slate-600 mt-0.5">
                Credits the referrer once when an invited member activates their first qualifying package. Supports classic position rates OR multi-level depth rates.
              </p>
            </div>
            <button
              type="button"
              onClick={() => {
                const nextEnabled = !(config.firstTransactionEnabled !== false);
                setConfig({
                  ...config,
                  firstTransactionEnabled: nextEnabled,
                  purchaseTierCommissions: {
                    ...(config.purchaseTierCommissions || DEFAULT_DOC_REFERRAL_CFG.purchaseTierCommissions),
                    first: {
                      ...(config.purchaseTierCommissions?.first || DEFAULT_DOC_REFERRAL_CFG.purchaseTierCommissions.first),
                      enabled: nextEnabled,
                    },
                  },
                });
              }}
              className={`px-3.5 py-1.5 rounded-full text-xs font-extrabold border shrink-0 cursor-pointer transition-colors ${
                config.firstTransactionEnabled !== false
                  ? 'bg-emerald-600 text-white border-emerald-600'
                  : 'bg-white text-slate-500 border-slate-300'
              }`}
            >
              {config.firstTransactionEnabled !== false ? 'ON' : 'OFF'}
            </button>
          </div>
          {/* Multi-Level Depth Mode Controls (Round 7 Part 1 #2) */}
          <div className="pt-2.5 border-t border-slate-200/80 space-y-2.5">
            <label className="flex items-center justify-between gap-2 text-xs font-bold text-slate-800 cursor-pointer">
              <span>Use Multi-Level Depth Commission (L1 / L2 / L3…)</span>
              <input
                type="checkbox"
                checked={Boolean(config.depthCommissionEnabled)}
                onChange={(e) =>
                  setConfig({
                    ...config,
                    depthCommissionEnabled: e.target.checked,
                  })
                }
              />
            </label>
            {config.depthCommissionEnabled && (
              <div className="space-y-2.5 bg-white p-3 rounded-xl border border-slate-200">
                <div className="flex items-center justify-between gap-2 text-[11px]">
                  <span className="font-bold text-slate-700">Active Depth Levels (1–5)</span>
                  <input
                    type="number"
                    min="1"
                    max="5"
                    value={config.depthLevels ?? 3}
                    onChange={(e) => {
                      const count = Math.min(5, Math.max(1, parseInt(e.target.value, 10) || 1));
                      const currentRates: number[] = Array.isArray(config.depthRates)
                        ? [...config.depthRates]
                        : [20, 5, 2];
                      while (currentRates.length < count) currentRates.push(0);
                      setConfig({
                        ...config,
                        depthLevels: count,
                        depthRates: currentRates.slice(0, count),
                      });
                    }}
                    className="w-16 px-2 py-1 rounded-lg bg-slate-50 border border-slate-200 font-mono font-bold text-center text-xs"
                  />
                </div>
                <div className="grid grid-cols-3 sm:grid-cols-5 gap-2">
                  {Array.from({ length: Math.min(5, Math.max(1, Number(config.depthLevels ?? 3))) }).map(
                    (_, idx) => (
                      <div key={idx} className="space-y-1">
                        <label className="block text-[10px] font-bold text-slate-500">
                          {idx === 0 ? 'L1 Direct %' : `L${idx + 1} Upline %`}
                        </label>
                        <input
                          type="number"
                          min="0"
                          max="50"
                          step="0.5"
                          value={(Array.isArray(config.depthRates) ? config.depthRates[idx] : [20, 5, 2][idx]) ?? 0}
                          onChange={(e) => {
                            const nextRates = Array.from({
                              length: Math.min(5, Math.max(1, Number(config.depthLevels ?? 3))),
                            }).map((__, i) =>
                              i === idx
                                ? Math.max(0, parseFloat(e.target.value) || 0)
                                : Number((config.depthRates || [20, 5, 2])[i] ?? 0)
                            );
                            setConfig({ ...config, depthRates: nextRates });
                          }}
                          className="w-full px-2 py-1 rounded-lg bg-slate-50 border border-slate-200 font-mono font-bold text-xs text-center"
                        />
                      </div>
                    )
                  )}
                </div>
                <p className="text-[10px] text-slate-500">
                  Set any level to <strong>0%</strong> to disable it. Example: L1 20%, L2 5%, L3 2% pays 3 levels on first package purchase.
                </p>
              </div>
            )}
          </div>
        </div>

        <div
          className={`p-5 rounded-2xl border transition-all space-y-3 ${
            config.dailyCommissionEnabled !== false
              ? 'bg-emerald-50/40 border-emerald-300'
              : 'bg-slate-50 border-slate-200'
          }`}
        >
          <div className="flex items-center justify-between gap-3">
            <div>
              <h3 className="text-sm font-extrabold text-slate-900">
                2. Instant Video-Reward Commission
              </h3>
              <p className="text-[11px] text-slate-600 mt-0.5">
                Credits the <strong>direct sponsor immediately</strong> whenever a referred member earns a video reward. Turning OFF stops all video-reward referral commissions immediately.
              </p>
            </div>
            <button
              type="button"
              onClick={() =>
                setConfig({
                  ...config,
                  dailyCommissionEnabled: !(config.dailyCommissionEnabled !== false),
                })
              }
              className={`px-3.5 py-1.5 rounded-full text-xs font-extrabold border shrink-0 cursor-pointer transition-colors ${
                config.dailyCommissionEnabled !== false
                  ? 'bg-emerald-600 text-white border-emerald-600'
                  : 'bg-white text-slate-500 border-slate-300'
              }`}
            >
              {config.dailyCommissionEnabled !== false ? 'ON' : 'OFF'}
            </button>
          </div>
          <div className="pt-2.5 border-t border-slate-200/80 space-y-1.5">
            <label className="block text-[11px] font-bold text-slate-700">
              Direct Sponsor Daily Ad-Earnings Override % (Optional)
            </label>
            <div className="flex items-center gap-2">
              <input
                type="number"
                min="0"
                max="50"
                step="0.5"
                value={config.dailyDirectRatePercent === null || config.dailyDirectRatePercent === undefined ? '' : config.dailyDirectRatePercent}
                onChange={(e) => {
                  const raw = e.target.value.trim();
                  setConfig({
                    ...config,
                    dailyDirectRatePercent: raw === '' ? null : Math.max(0, parseFloat(raw) || 0),
                  });
                }}
                placeholder="Blank = Position Table (e.g. 2 for flat 2%)"
                className="flex-1 px-3 py-1.5 rounded-xl bg-white border border-slate-200 text-xs font-mono font-bold"
              />
              <span className="text-xs font-bold text-slate-500">%</span>
            </div>
            <p className="text-[10px] text-slate-500">
              Leave blank to use the Position Rate Table below, or enter a flat % (e.g. 2%) paid to direct sponsors only. Never cascades to uplines.
            </p>
          </div>
        </div>
      </div>

      {/* Item #45: 1st / 2nd / 3rd Package Purchase Commission Switches (2nd & 3rd Direct Sponsor Only!) */}
      <div className="p-5 rounded-2xl bg-white border border-slate-200 space-y-3">
        <div>
          <h3 className="text-sm font-extrabold text-slate-900">
            3. Repeat Package Purchase Commissions (1st, 2nd &amp; 3rd Purchase)
          </h3>
          <p className="text-[11px] text-slate-500 mt-0.5">
            Each purchase tier has its own ON/OFF switch and percentage. 2nd &amp; 3rd purchase commissions are paid strictly to the <strong>direct sponsor only</strong> (never uplines). Admin-credited purchases always pay $0.
          </p>
        </div>
        <div className="grid grid-cols-1 md:grid-cols-3 gap-3 text-xs">
          {(
            [
              ['first', '1st Package Purchase', 'Own % on paid amount — credited instantly'],
              ['second', '2nd Package Purchase', 'Direct sponsor only (never uplines)'],
              ['third', '3rd Package Purchase', 'Direct sponsor only (never uplines)'],
            ] as const
          ).map(([tierKey, title, hint]) => {
            const tier = config.purchaseTierCommissions?.[tierKey] || { enabled: tierKey === 'first', ratePercent: 5 };
            return (
              <div
                key={tierKey}
                className={`p-4 rounded-xl border space-y-2.5 ${
                  tier.enabled ? 'bg-orange-50/40 border-orange-300' : 'bg-slate-50 border-slate-200'
                }`}
              >
                <div className="flex items-center justify-between gap-2">
                  <div>
                    <div className="font-extrabold text-slate-900">{title}</div>
                    <div className="text-[10px] text-slate-500">{hint}</div>
                  </div>
                  <button
                    type="button"
                    onClick={() => {
                      const nextEnabled = !tier.enabled;
                      setConfig({
                        ...config,
                        ...(tierKey === 'first' ? { firstTransactionEnabled: nextEnabled } : {}),
                        purchaseTierCommissions: {
                          ...(config.purchaseTierCommissions || DEFAULT_DOC_REFERRAL_CFG.purchaseTierCommissions),
                          [tierKey]: { ...tier, enabled: nextEnabled },
                        },
                      });
                    }}
                    className={`px-3 py-1 rounded-full text-[11px] font-extrabold border cursor-pointer shrink-0 ${
                      tier.enabled ? 'status-success-solid border-emerald-600' : 'bg-white text-slate-500 border-slate-300'
                    }`}
                  >
                    {tier.enabled ? 'ON' : 'OFF'}
                  </button>
                </div>
                <div className="flex items-center gap-2">
                  <span className="text-[11px] font-bold text-slate-600">Commission %:</span>
                  <input
                    type="number"
                    min="0"
                    max="50"
                    step="0.5"
                    value={tier.ratePercent === null || tier.ratePercent === undefined ? '' : tier.ratePercent}
                    onChange={(e) => {
                      const parsed = parseFloat(e.target.value);
                      const cleanRate = Number.isNaN(parsed) ? 0 : Math.max(0, Math.min(50, parsed));
                      setConfig({
                        ...config,
                        purchaseTierCommissions: {
                          ...(config.purchaseTierCommissions || DEFAULT_DOC_REFERRAL_CFG.purchaseTierCommissions),
                          [tierKey]: { ...tier, ratePercent: cleanRate },
                        },
                      });
                    }}
                    className="w-20 px-2.5 py-1 rounded-lg bg-white border border-slate-200 font-mono font-bold text-center text-xs"
                  />
                  <span className="text-slate-500 font-bold">%</span>
                </div>
              </div>
            );
          })}
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
        {/* Shared Position Rates & Total Referral Limit */}
        <div className="lg:col-span-5 p-5 rounded-2xl bg-white border border-slate-200 space-y-4">
          <h3 className="text-sm font-bold text-slate-900">Shared Position Commission Rates &amp; Limit</h3>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-[11px] font-bold text-slate-600 mb-1">
                Minimum Qualifying Transaction (USD)
              </label>
              <input
                type="number"
                min="1"
                value={config.minQualifyingUSD ?? 20}
                onChange={(e) => setConfig({ ...config, minQualifyingUSD: parseFloat(e.target.value) || 20 })}
                className="w-full px-3 py-2 rounded-xl bg-slate-50 border border-slate-200 text-xs font-mono font-bold"
              />
            </div>
            <div>
              <label className="block text-[11px] font-bold text-slate-600 mb-1">
                Total Referral Limit (0 = Unlimited)
              </label>
              <input
                type="number"
                min="0"
                value={config.maxCommissionReferrals ?? 0}
                onChange={(e) =>
                  setConfig({ ...config, maxCommissionReferrals: Math.max(0, parseInt(e.target.value, 10) || 0) })
                }
                placeholder="e.g. 2 or 3 (0 = unlimited)"
                className="w-full px-3 py-2 rounded-xl bg-slate-50 border border-slate-200 text-xs font-mono font-bold text-slate-900"
              />
            </div>
          </div>
          <p className="text-[10px] text-slate-500">
            Set Total Referral Limit to cap how many referrals earn commission per member (e.g., 2 or 3). Leave 0 for unlimited.
          </p>

          <div className="grid grid-cols-2 sm:grid-cols-3 gap-3">
            {[
              ['pos1', '1st Referral (%)'],
              ['pos2', '2nd Referral (%)'],
              ['pos3', '3rd Referral (%)'],
              ['pos4', '4th Referral (%)'],
              ['pos5', '5th Referral (%)'],
              ['range6to10', '6–10 Referrals (%)'],
              ['range11to100', '11–100 Referrals (%)'],
              ['range101to500', '101–500 (%)'],
              ['range501Plus', '501+ Referrals (%)'],
            ].map(([key, label]) => (
              <div key={key} className="space-y-1">
                <label className="block text-[10px] font-bold text-slate-500">{label}</label>
                <input
                  type="number"
                  step="0.5"
                  min="0"
                  max="50"
                  value={rates[key] ?? 15}
                  onChange={(e) =>
                    setConfig({
                      ...config,
                      commissionRates: { ...rates, [key]: parseFloat(e.target.value) || 0 },
                    })
                  }
                  className="w-full px-2.5 py-1.5 rounded-lg bg-slate-50 border border-slate-200 text-xs font-mono font-bold"
                />
              </div>
            ))}
          </div>
        </div>

        {/* Documented Rank Ranges & Milestones */}
        <div className="lg:col-span-7 p-6 rounded-2xl bg-white border border-slate-200 space-y-4">
          <h3 className="text-sm font-bold text-slate-900">
            Documented Referral Ranks &amp; One-Time Milestone Rewards
          </h3>
          <div className="grid grid-cols-12 gap-2 text-[10px] font-bold uppercase text-slate-400 px-1">
            <span className="col-span-3">Rank Name</span>
            <span className="col-span-2">Min Qual.</span>
            <span className="col-span-2">Max Qual.</span>
            <span className="col-span-2">Milestone @</span>
            <span className="col-span-3">Bonus ($ USD)</span>
          </div>
          <div className="space-y-3">
            {ranks.map((rk, idx) => {
              const pkgReqs: Array<{ minPriceUSD: number; count: number }> = Array.isArray(rk.packageRequirements)
                ? rk.packageRequirements
                : [];
              return (
                <div key={rk.key || idx} className="p-3 rounded-xl bg-slate-50/70 border border-slate-200 space-y-2.5">
                  <div className="grid grid-cols-12 gap-2 items-center">
                    <input
                      value={rk.name}
                      onChange={(e) => {
                        const next = [...ranks];
                        next[idx] = { ...next[idx], name: e.target.value };
                        setConfig({ ...config, ranks: next });
                      }}
                      className="col-span-3 px-2.5 py-1.5 rounded-lg bg-white border border-slate-200 text-xs font-bold"
                    />
                    <input
                      type="number"
                      min="0"
                      value={rk.minQualified}
                      onChange={(e) => {
                        const next = [...ranks];
                        next[idx] = { ...next[idx], minQualified: parseInt(e.target.value, 10) || 0 };
                        setConfig({ ...config, ranks: next });
                      }}
                      className="col-span-2 px-2 py-1.5 rounded-lg bg-white border border-slate-200 text-xs font-mono"
                    />
                    <input
                      type="number"
                      min="0"
                      value={rk.maxQualified}
                      onChange={(e) => {
                        const next = [...ranks];
                        next[idx] = { ...next[idx], maxQualified: parseInt(e.target.value, 10) || 0 };
                        setConfig({ ...config, ranks: next });
                      }}
                      className="col-span-2 px-2 py-1.5 rounded-lg bg-white border border-slate-200 text-xs font-mono"
                    />
                    <input
                      type="number"
                      min="0"
                      value={rk.milestoneAt}
                      onChange={(e) => {
                        const next = [...ranks];
                        next[idx] = { ...next[idx], milestoneAt: parseInt(e.target.value, 10) || 0 };
                        setConfig({ ...config, ranks: next });
                      }}
                      className="col-span-2 px-2 py-1.5 rounded-lg bg-white border border-slate-200 text-xs font-mono"
                    />
                    <input
                      type="number"
                      min="0"
                      value={rk.milestoneRewardUSD}
                      onChange={(e) => {
                        const next = [...ranks];
                        next[idx] = { ...next[idx], milestoneRewardUSD: parseFloat(e.target.value) || 0 };
                        setConfig({ ...config, ranks: next });
                      }}
                      className="col-span-3 px-2.5 py-1.5 rounded-lg bg-emerald-50 border border-emerald-200 text-xs font-mono font-bold text-emerald-800"
                    />
                  </div>

                  {/* Package-Tier Target Breakdown Editor (e.g., 6 x $50+, 3 x $500+, 2 x $1000+) */}
                  {Number(rk.milestoneAt || 0) > 0 && (
                    <div className="pt-2 border-t border-slate-200/80 space-y-1.5">
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-[10px] font-bold uppercase tracking-wider text-slate-500">
                          Package-Price Tier Requirements (Optional — e.g. 6 × $50, 3 × $500, 2 × $1000)
                        </span>
                        <button
                          type="button"
                          onClick={() => {
                            const next = [...ranks];
                            const curr = Array.isArray(next[idx].packageRequirements)
                              ? [...next[idx].packageRequirements]
                              : [];
                            curr.push({ minPriceUSD: 50, count: 1 });
                            next[idx] = { ...next[idx], packageRequirements: curr };
                            setConfig({ ...config, ranks: next });
                          }}
                          className="text-[10px] font-extrabold text-orange-600 hover:text-orange-700 inline-flex items-center gap-1 cursor-pointer"
                        >
                          <Plus className="w-3 h-3" /> Add Package Tier
                        </button>
                      </div>
                      {pkgReqs.length > 0 && (
                        <div className="flex flex-wrap gap-2">
                          {pkgReqs.map((slot, sIdx) => (
                            <div
                              key={sIdx}
                              className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-white border border-orange-200 text-[11px]"
                            >
                              <input
                                type="number"
                                min="1"
                                value={slot.count}
                                onChange={(e) => {
                                  const next = [...ranks];
                                  const curr = [...(next[idx].packageRequirements || [])];
                                  curr[sIdx] = { ...curr[sIdx], count: Math.max(1, parseInt(e.target.value, 10) || 1) };
                                  next[idx] = { ...next[idx], packageRequirements: curr };
                                  setConfig({ ...config, ranks: next });
                                }}
                                className="w-12 px-1.5 py-0.5 rounded bg-slate-50 border border-slate-200 font-mono font-bold text-center text-xs"
                                title="Number of valid referrals required"
                              />
                              <span className="text-slate-400 font-bold">× $</span>
                              <input
                                type="number"
                                min="1"
                                value={slot.minPriceUSD}
                                onChange={(e) => {
                                  const next = [...ranks];
                                  const curr = [...(next[idx].packageRequirements || [])];
                                  curr[sIdx] = { ...curr[sIdx], minPriceUSD: Math.max(1, parseFloat(e.target.value) || 1) };
                                  next[idx] = { ...next[idx], packageRequirements: curr };
                                  setConfig({ ...config, ranks: next });
                                }}
                                className="w-16 px-1.5 py-0.5 rounded bg-slate-50 border border-slate-200 font-mono font-bold text-center text-xs"
                                title="Minimum package price in USD"
                              />
                              <span className="text-[10px] text-slate-500">plan</span>
                              <button
                                type="button"
                                onClick={() => {
                                  const next = [...ranks];
                                  const curr = (next[idx].packageRequirements || []).filter((_: any, i: number) => i !== sIdx);
                                  next[idx] = { ...next[idx], packageRequirements: curr };
                                  setConfig({ ...config, ranks: next });
                                }}
                                className="text-rose-500 hover:text-rose-700 ml-0.5 cursor-pointer"
                                title="Remove tier requirement"
                              >
                                <X className="w-3 h-3" />
                              </button>
                            </div>
                          ))}
                        </div>
                      )}
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        </div>
      </div>
    </div>
  );
};

/* =========================================================================
   3. REWARDS & BONUSES CONFIG TAB (Item #6 & #7: Super Admin Per-Plan Per-Video % Matrix + Package Daily Bonus)
   ========================================================================= */
export const AdminBonusesConfigTab: React.FC<ExtraTabProps> = ({ onSuccess, onError }) => {
  const { user } = useAuth();
  const { refreshThemeConfig } = useTheme();
  const isSuperAdmin = user?.role === 'SUPER_ADMIN';

  const [packages, setPackages] = useState<any[]>([]);
  const [videos, setVideos] = useState<any[]>([]);
  const [matrix, setMatrix] = useState<Record<string, Record<string, number>>>({});
  const [dailyBonusMap, setDailyBonusMap] = useState<Record<string, number>>({});
  const [cardDisplayCms, setCardDisplayCms] = useState<any>({});
  const [hideUnlockedCards, setHideUnlockedCards] = useState<boolean>(false);
  const [hideLockedCards, setHideLockedCards] = useState<boolean>(false);
  const [savingCardDisplay, setSavingCardDisplay] = useState<boolean>(false);
  const [settings, setSettings] = useState<any>({
    videoBonus: { enabled: true, defaultRewardCents: 50, globalPercent: 100 },
    referralBonus: { enabled: true, rewardPoolUSD: 50000, eligibility: 'First qualifying USD package purchase only' },
  });
  const [loading, setLoading] = useState(true);
  const [savingMatrix, setSavingMatrix] = useState(false);
  const [settlingDaily, setSettlingDaily] = useState(false);
  const [saving, setSaving] = useState(false);

  const loadAll = async () => {
    setLoading(true);
    try {
      const [sRes, pRes, vRes, cmsRes] = await Promise.all([
        api.getBonusSettings(),
        api.adminGetPackages(),
        api.adminGetVideos(),
        api.getLandingContent().catch(() => ({ success: false, data: null })),
      ]);
      if (cmsRes.success && cmsRes.data) {
        setCardDisplayCms(cmsRes.data);
        const legacyHide = Boolean(cmsRes.data.hideVideoCardRewards);
        setHideUnlockedCards(
          cmsRes.data.hideUnlockedVideoRewards !== undefined ? Boolean(cmsRes.data.hideUnlockedVideoRewards) : legacyHide
        );
        setHideLockedCards(
          cmsRes.data.hideLockedVideoRewards !== undefined ? Boolean(cmsRes.data.hideLockedVideoRewards) : legacyHide
        );
      }
      if (sRes.success && sRes.data) {
        setSettings((prev: any) => ({
          ...prev,
          videoBonus: { ...prev.videoBonus, ...(sRes.data.videoBonus || {}) },
          referralBonus: { ...prev.referralBonus, ...(sRes.data.referralBonus || {}) },
        }));
      }
      const pkgList: any[] = pRes.success && Array.isArray(pRes.data) ? pRes.data : [];
      const vidList: any[] = vRes.success && Array.isArray(vRes.data) ? vRes.data : [];
      setPackages(pkgList);
      setVideos(vidList);

      const initialMatrix: Record<string, Record<string, number>> = {};
      const initialDaily: Record<string, number> = {};
      for (const pkg of pkgList) {
        initialDaily[pkg.id] = Number(pkg.dailyBonusPercent || 0);
        let parsed: Record<string, number> = {};
        if (pkg.videoRewardPercentsMap && typeof pkg.videoRewardPercentsMap === 'object') {
          parsed = { ...pkg.videoRewardPercentsMap };
        } else if (typeof pkg.videoRewardPercents === 'string' && pkg.videoRewardPercents) {
          try {
            parsed = JSON.parse(pkg.videoRewardPercents);
          } catch {}
        }
        initialMatrix[pkg.id] = parsed;
      }
      setMatrix(initialMatrix);
      setDailyBonusMap(initialDaily);
    } finally {
      setLoading(false);
    }
  };

  const handleToggleCardRewardVisibility = async (nextHideUnlocked: boolean, nextHideLocked: boolean) => {
    if (!isSuperAdmin) return;
    setSavingCardDisplay(true);
    try {
      const nextCms = {
        ...cardDisplayCms,
        hideUnlockedVideoRewards: nextHideUnlocked,
        hideLockedVideoRewards: nextHideLocked,
        hideVideoCardRewards: nextHideUnlocked && nextHideLocked,
      };
      const res = await api.adminUpdateLandingContent(nextCms);
      if (res.success) {
        setCardDisplayCms(nextCms);
        setHideUnlockedCards(nextHideUnlocked);
        setHideLockedCards(nextHideLocked);
        await refreshThemeConfig();
        onSuccess('Video card dollar display settings updated live!');
      } else {
        onError(res.error?.message || 'Failed to update video card display setting.');
      }
    } finally {
      setSavingCardDisplay(false);
    }
  };

  useEffect(() => {
    loadAll();
  }, []);

  const handleSaveMatrix = async () => {
    if (!isSuperAdmin) {
      onError('Only Super Admin can change per-plan video reward percentages.');
      return;
    }
    setSavingMatrix(true);
    try {
      const res = await api.adminUpdatePackageRewardMatrix(matrix);
      // Also persist any inline Daily Bonus % changes edited right in the matrix table!
      const dailyUpdates = packages
        .filter((pkg) => Number(dailyBonusMap[pkg.id] ?? 0) !== Number(pkg.dailyBonusPercent ?? 0))
        .map((pkg) =>
          api.adminUpdatePackage(pkg.id, {
            dailyBonusPercent: Math.max(0, Math.min(100, Number(dailyBonusMap[pkg.id] ?? 0))),
          })
        );
      if (dailyUpdates.length > 0) {
        await Promise.all(dailyUpdates);
      }
      if (res.success) {
        onSuccess('Per-plan video reward matrix & daily bonus percentages saved!');
        loadAll();
      } else {
        onError(res.error?.message || 'Failed to save reward matrix.');
      }
    } finally {
      setSavingMatrix(false);
    }
  };

  const handleSettlePackageDailyBonuses = async () => {
    setSettlingDaily(true);
    try {
      const res = await api.adminSettlePackageDailyBonuses();
      if (res.success) {
        const d = res.data || {};
        const creditedCents = d.totalCreditedCents ?? d.totalDistributedCents ?? 0;
        onSuccess(
          `Package daily bonuses settled: ${d.settledCount ?? 0} members credited ($${(creditedCents / 100).toFixed(2)} USD).`
        );
      } else {
        onError(res.error?.message || 'Failed to settle package daily bonuses.');
      }
    } finally {
      setSettlingDaily(false);
    }
  };

  const handleSave = async () => {
    setSaving(true);
    try {
      const res = await api.updateBonusSettings({
        ...settings,
        accountLevelBonus: { enabled: false },
      });
      if (res.success) onSuccess('Bonus settings saved!');
      else onError(res.error?.message || 'Failed to save bonus settings.');
    } finally {
      setSaving(false);
    }
  };

  if (loading) return <div className="p-10 text-center text-xs text-slate-400">Loading reward matrix &amp; bonus settings...</div>;

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h2 className="text-xl font-extrabold text-slate-900 flex items-center gap-2">
            <Gift className="w-5 h-5 text-orange-600" />
            Per-Plan Video Rewards &amp; Package Daily Bonuses
          </h2>
          <p className="text-xs text-slate-500">
            One clean matrix: set exact % of package price paid per video for each plan (Super Admin only), plus per-package daily bonus settlement.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={handleSettlePackageDailyBonuses}
            disabled={settlingDaily}
            className="btn-secondary !h-10"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${settlingDaily ? 'animate-spin' : ''}`} />
            <span>{settlingDaily ? 'Settling…' : "Settle Today's Package Daily Bonuses"}</span>
          </button>
          {isSuperAdmin && (
            <button
              type="button"
              onClick={handleSaveMatrix}
              disabled={savingMatrix}
              className="btn-primary !h-10"
            >
              <Save className="w-4 h-4" />
              <span>{savingMatrix ? 'Saving Matrix…' : 'Save Reward Matrix'}</span>
            </button>
          )}
        </div>
      </div>

      {/* Super Admin Auto $$ Collector Master Switch + Post-N-Days Reward Reduction & Referral Tasks */}
      <AdminAutomationControls
        isSuperAdmin={isSuperAdmin}
        videos={videos}
        onSuccess={onSuccess}
        onError={onError}
      />

      {/* Instant One-Click Video Card Dollar Display Controls (Super Admin) */}
      {isSuperAdmin && (
        <div className="p-4 sm:p-5 rounded-2xl bg-white border border-slate-200 space-y-3">
          <div>
            <h3 className="text-sm font-extrabold text-slate-900">
              Show / Hide Dollar Amounts on Member Video Cards
            </h3>
            <p className="text-[11px] text-slate-500 mt-0.5">
              Only controls whether dollar badges are visible on member video cards — members still earn the exact configured reward when they watch ads.
            </p>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
            <div className="p-3.5 rounded-xl bg-slate-50 border border-slate-200 flex items-center justify-between gap-3">
              <div>
                <div className="font-bold text-slate-900">Unlocked Video Cards (+$X)</div>
                <div className="text-[11px] text-slate-500">
                  Show or hide the orange dollar badge on unlocked ads.
                </div>
              </div>
              <button
                type="button"
                disabled={savingCardDisplay}
                onClick={() => handleToggleCardRewardVisibility(!hideUnlockedCards, hideLockedCards)}
                className={`px-3.5 py-1.5 rounded-full text-[11px] font-extrabold border shrink-0 cursor-pointer transition-colors ${
                  !hideUnlockedCards
                    ? 'bg-emerald-600 text-white border-emerald-600'
                    : 'bg-white text-slate-600 border-slate-300'
                }`}
              >
                {!hideUnlockedCards ? 'SHOWN' : 'HIDDEN'}
              </button>
            </div>
            <div className="p-3.5 rounded-xl bg-slate-50 border border-slate-200 flex items-center justify-between gap-3">
              <div>
                <div className="font-bold text-slate-900">Locked Video Cards (Reward: $X / ad)</div>
                <div className="text-[11px] text-slate-500">
                  Show or hide per-ad dollar amounts on locked upgrade cards.
                </div>
              </div>
              <button
                type="button"
                disabled={savingCardDisplay}
                onClick={() => handleToggleCardRewardVisibility(hideUnlockedCards, !hideLockedCards)}
                className={`px-3.5 py-1.5 rounded-full text-[11px] font-extrabold border shrink-0 cursor-pointer transition-colors ${
                  !hideLockedCards
                    ? 'bg-emerald-600 text-white border-emerald-600'
                    : 'bg-white text-slate-600 border-slate-300'
                }`}
              >
                {!hideLockedCards ? 'SHOWN' : 'HIDDEN'}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Item #6: ONE Simple Per-Plan, Per-Video % of Package Price Matrix (Super Admin Only!) */}
      <div className="p-5 rounded-2xl bg-white border border-slate-200 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h3 className="text-sm font-extrabold text-slate-900">
              1. Per-Plan, Per-Video Reward Matrix (% of Package Price)
            </h3>
            <p className="text-[11px] text-slate-500">
              Example: On a <strong>$50 Starter</strong> plan, entering <strong>5%</strong> for Video #1 pays <strong>$2.50</strong> when a Starter member finishes Video #1. Leave 0/blank to use package default.
            </p>
          </div>
          {!isSuperAdmin && (
            <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-[11px] font-bold status-pending-pill border">
              <Lock className="w-3.5 h-3.5" /> Read-only · Super Admin Only
            </span>
          )}
        </div>

        {packages.length === 0 || videos.length === 0 ? (
          <div className="p-6 rounded-xl bg-slate-50 border border-slate-200 text-center text-xs text-slate-500">
            Add packages and videos first to configure the per-plan reward matrix.
          </div>
        ) : (
          <div className="overflow-x-auto border border-slate-200 rounded-xl">
            <table className="w-full text-left text-xs">
              <thead className="bg-slate-50 text-[10px] uppercase text-slate-500 border-b border-slate-200">
                <tr>
                  <th className="py-3 px-3 sticky left-0 bg-slate-50 z-10 min-w-[160px]">Package Plan</th>
                  <th className="py-3 px-3 whitespace-nowrap">Daily Bonus</th>
                  {videos.map((v, idx) => (
                    <th key={v.id} className="py-3 px-2.5 text-center min-w-[105px]">
                      <div className="font-extrabold text-slate-800">Ad #{v.orderIndex || idx + 1}</div>
                      <div className="text-[9px] font-normal text-slate-400 truncate max-w-[95px]" title={v.title}>
                        {v.title}
                      </div>
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {packages.map((pkg) => {
                  const pkgPriceUSD = (pkg.priceCents || 0) / 100;
                  const rowMap = matrix[pkg.id] || {};
                  return (
                    <tr key={pkg.id} className="hover:bg-slate-50/70">
                      <td className="py-3 px-3 sticky left-0 bg-white z-10 border-r border-slate-100">
                        <div className="font-extrabold text-slate-900">{pkg.name}</div>
                        <div className="text-[10px] text-slate-500 tabular-nums">
                          ${pkgPriceUSD.toLocaleString('en-US', { minimumFractionDigits: 2 })} · {pkg.videoLimit} ads/day
                        </div>
                      </td>
                      <td className="py-2.5 px-3 whitespace-nowrap">
                        <div className="flex flex-col items-start gap-0.5">
                          <div className="flex items-center gap-1">
                            <input
                              type="number"
                              min="0"
                              max="100"
                              step="0.05"
                              disabled={!isSuperAdmin}
                              value={dailyBonusMap[pkg.id] ?? 0}
                              onChange={(e) => {
                                const v = Math.max(0, Math.min(100, parseFloat(e.target.value) || 0));
                                setDailyBonusMap((prev) => ({ ...prev, [pkg.id]: v }));
                              }}
                              className="w-16 px-1.5 py-1 rounded-lg bg-slate-50 border border-slate-200 text-center font-mono font-bold text-xs disabled:opacity-60"
                            />
                            <span className="text-[10px] font-bold text-slate-400">%/day</span>
                          </div>
                          <span className="text-[10px] font-mono font-bold text-emerald-700 tabular-nums">
                            {Number(dailyBonusMap[pkg.id] ?? 0) > 0
                              ? `$${((pkgPriceUSD * Number(dailyBonusMap[pkg.id] ?? 0)) / 100).toFixed(2)}/day`
                              : 'off'}
                          </span>
                        </div>
                      </td>
                      {videos.map((v) => {
                        const pctVal = rowMap[v.id] ?? '';
                        const numericPct = Number(pctVal || 0);
                        const previewUSD = (pkgPriceUSD * numericPct) / 100;
                        return (
                          <td key={v.id} className="py-2.5 px-2 text-center">
                            <div className="flex flex-col items-center gap-0.5">
                              <div className="flex items-center gap-0.5">
                                <input
                                  type="number"
                                  min="0"
                                  max="100"
                                  step="0.1"
                                  disabled={!isSuperAdmin}
                                  value={pctVal}
                                  placeholder="0"
                                  onChange={(e) => {
                                    const val = e.target.value;
                                    setMatrix((prev) => {
                                      const nextRow = { ...(prev[pkg.id] || {}) };
                                      if (val === '' || Number(val) <= 0) {
                                        delete nextRow[v.id];
                                      } else {
                                        nextRow[v.id] = Math.min(100, Math.max(0, parseFloat(val) || 0));
                                      }
                                      return { ...prev, [pkg.id]: nextRow };
                                    });
                                  }}
                                  className="w-16 px-1.5 py-1 rounded-lg bg-slate-50 border border-slate-200 text-center font-mono font-bold text-xs disabled:opacity-60"
                                />
                                <span className="text-[10px] font-bold text-slate-400">%</span>
                              </div>
                              <span className="text-[10px] font-mono font-bold status-money-in tabular-nums">
                                {numericPct > 0 ? `$${previewUSD.toFixed(2)}` : 'auto'}
                              </span>
                            </div>
                          </td>
                        );
                      })}
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* Card 2: Global Toggle & Referral Bonus Pool */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
        <div className="p-5 rounded-2xl bg-white border border-slate-200 space-y-3 text-xs">
          <div className="flex items-center justify-between">
            <h3 className="text-sm font-bold text-slate-900">2. Video Ad Rewards Master Switch</h3>
            <span className="text-[10px] font-extrabold px-2.5 py-0.5 rounded-full border status-success-pill">
              {settings.videoBonus?.enabled !== false ? 'ACTIVE' : 'PAUSED'}
            </span>
          </div>
          <label className="flex items-center gap-2 font-semibold text-slate-700 cursor-pointer">
            <input
              type="checkbox"
              checked={settings.videoBonus?.enabled !== false}
              onChange={(e) =>
                setSettings({
                  ...settings,
                  videoBonus: { ...settings.videoBonus, enabled: e.target.checked },
                })
              }
            />
            Auto-Credit Verified Ad Rewards on 100% Playback (8:00 PM Cycle)
          </label>
          <p className="text-[11px] text-slate-500">
            Package Daily Bonus % is configured per package in the <strong>Packages</strong> tab and settled automatically every day (or on demand via the Settle button above).
          </p>
        </div>

        <div className="p-5 rounded-2xl bg-white border border-slate-200 space-y-3 text-xs">
          <div className="flex items-center justify-between">
            <h3 className="text-sm font-bold text-slate-900">3. Referral Bonus Pool</h3>
            <button
              type="button"
              onClick={handleSave}
              disabled={saving}
              className="btn-secondary !h-8 !px-3"
            >
              <Save className="w-3.5 h-3.5" />
              <span>{saving ? 'Saving…' : 'Save Switches'}</span>
            </button>
          </div>
          <label className="flex items-center gap-2 font-semibold text-slate-700 cursor-pointer">
            <input
              type="checkbox"
              checked={settings.referralBonus?.enabled !== false}
              onChange={(e) =>
                setSettings({
                  ...settings,
                  referralBonus: { ...settings.referralBonus, enabled: e.target.checked },
                })
              }
            />
            Enable Referral Commissions &amp; Rank Milestone Bonuses
          </label>
          <div>
            <label className="block font-bold text-slate-600 mb-1">Referral Bonus Pool ($ USD)</label>
            <input
              type="number"
              step="0.01"
              min="0"
              value={settings.referralBonus?.rewardPoolUSD ?? 50000}
              onChange={(e) =>
                setSettings({
                  ...settings,
                  referralBonus: { ...settings.referralBonus, rewardPoolUSD: parseFloat(e.target.value) || 0 },
                })
              }
              className="w-full px-3 py-2 rounded-xl bg-slate-50 border border-slate-200 font-mono font-bold text-slate-900"
            />
          </div>
        </div>
      </div>
    </div>
  );
};

/* =========================================================================
   4. WALLET MANAGEMENT TAB (ADMIN CREDIT / DEBIT 4 CATEGORIES)
   ========================================================================= */
export const AdminWalletAdjustTab: React.FC<ExtraTabProps> = ({ onSuccess, onError }) => {
  const [users, setUsers] = useState<any[]>([]);
  const [search, setSearch] = useState('');
  const [userId, setUserId] = useState('');
  const [walletCategory, setWalletCategory] = useState<
    'USER_AVAILABLE' | 'USER_REFERRAL' | 'USER_VIDEO_REWARDS' | 'USER_OTHER_REWARDS'
  >('USER_AVAILABLE');
  const [direction, setDirection] = useState<'CREDIT' | 'DEBIT'>('CREDIT');
  const [amountUSD, setAmountUSD] = useState('');
  const [reason, setReason] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [confirming, setConfirming] = useState(false);
  const [selectedDossier, setSelectedDossier] = useState<any>(null);
  const [loadingBal, setLoadingBal] = useState(false);

  const loadUsers = async () => {
    const res = await api.getAdminUsers({ search });
    if (res.success && res.data?.users) setUsers(res.data.users);
  };

  useEffect(() => {
    loadUsers();
  }, []);

  useEffect(() => {
    if (!userId) {
      setSelectedDossier(null);
      return;
    }
    setLoadingBal(true);
    api
      .getUserFinancialDossier(userId)
      .then((res) => {
        if (res.success && res.data) setSelectedDossier(res.data);
      })
      .finally(() => setLoadingBal(false));
  }, [userId]);

  const selectedUserObj = users.find((u) => u.id === userId);
  const categoryLabels: Record<string, string> = {
    USER_AVAILABLE: 'Main Account',
    USER_VIDEO_REWARDS: 'Video Rewards',
    USER_REFERRAL: 'Referral Wallet',
    USER_OTHER_REWARDS: 'Bonus Rewards',
  };

  const handleRequestConfirm = (e: React.FormEvent) => {
    e.preventDefault();
    if (!userId) return onError('Please select a member.');
    const amt = Math.round(parseFloat(amountUSD) * 100);
    if (!amt || amt <= 0) return onError('Enter a valid USD amount.');
    if (!reason.trim()) return onError('An audit reason is required.');
    setConfirming(true);
  };

  const handleConfirmExecute = async () => {
    const amt = Math.round(parseFloat(amountUSD) * 100);
    setSubmitting(true);
    try {
      const res = await api.adminAdjustWallet({
        userId,
        walletCategory,
        direction,
        amountCents: amt,
        reason: reason.trim(),
      });
      if (res.success) {
        onSuccess(`Wallet ${direction.toLowerCase()} of $${(amt / 100).toFixed(2)} USD posted & audited.`);
        setAmountUSD('');
        setReason('');
        setConfirming(false);
        loadUsers();
        api.getUserFinancialDossier(userId).then((d) => {
          if (d.success && d.data) setSelectedDossier(d.data);
        });
      } else {
        onError(res.error?.message || 'Wallet adjustment failed.');
      }
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="space-y-6">
      <div>
        <h2 className="text-xl font-extrabold text-slate-900 flex items-center gap-2">
          <Wallet className="w-5 h-5 text-emerald-600" />
          Wallet Adjustments
        </h2>
        <p className="text-xs text-slate-500">
          Inspect a member&apos;s live USD balances and post a confirmed, audited credit or debit.
        </p>
      </div>

      <form
        onSubmit={handleRequestConfirm}
        className="p-6 rounded-2xl bg-white border border-slate-200 max-w-2xl space-y-4 shadow-xs"
      >
        <div className="flex gap-2">
          <input
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Filter members by name, email, or Member ID..."
            className="flex-1 h-10 px-3.5 rounded-[10px] bg-slate-50 border border-slate-200 text-xs"
          />
          <button
            type="button"
            onClick={loadUsers}
            className="btn-secondary"
          >
            Find
          </button>
        </div>

        <div>
          <label className="block text-xs font-bold text-slate-700 mb-1">Select Member</label>
          <select
            value={userId}
            onChange={(e) => {
              setUserId(e.target.value);
              setConfirming(false);
            }}
            required
            className="w-full h-10 px-3 rounded-[10px] bg-slate-50 border border-slate-200 text-xs font-semibold"
          >
            <option value="">— Choose Member —</option>
            {users.map((u) => (
              <option key={u.id} value={u.id}>
                {u.fullName} ({u.email}) {u.memberCode ? `[${u.memberCode}]` : ''}
              </option>
            ))}
          </select>
        </div>

        {/* Live Current Balances Preview for Selected Member */}
        {userId && (
          <div className="p-4 rounded-xl bg-slate-50 border border-slate-200 space-y-2">
            <div className="text-[11px] font-bold uppercase tracking-wider text-slate-500">
              Current Balances {selectedUserObj ? `· ${selectedUserObj.fullName}` : ''}
            </div>
            {loadingBal ? (
              <div className="h-10 rounded-lg skeleton-shimmer" />
            ) : selectedDossier?.balances ? (
              <div className="grid grid-cols-2 sm:grid-cols-5 gap-2.5 text-xs">
                <div className="p-2.5 rounded-lg bg-white border border-slate-200">
                  <div className="text-[10px] text-slate-500">Credit Balance</div>
                  <div className="font-extrabold text-slate-900 tabular-nums">
                    ${Number(selectedDossier.balances.availableUSD ?? 0).toFixed(2)}
                  </div>
                </div>
                <div className="p-2.5 rounded-lg bg-white border border-slate-200">
                  <div className="text-[10px] text-slate-500">Video Rewards</div>
                  <div className="font-extrabold status-money-in tabular-nums">
                    ${Number(selectedDossier.balances.videoRewardsUSD ?? 0).toFixed(2)}
                  </div>
                </div>
                <div className="p-2.5 rounded-lg bg-white border border-slate-200">
                  <div className="text-[10px] text-slate-500">Referral Wallet</div>
                  <div className="font-extrabold status-money-in tabular-nums">
                    ${Number(selectedDossier.balances.referralUSD ?? 0).toFixed(2)}
                  </div>
                </div>
                <div className="p-2.5 rounded-lg bg-white border border-slate-200">
                  <div className="text-[10px] text-slate-500">Bonus Rewards</div>
                  <div className="font-extrabold status-money-in tabular-nums">
                    ${Number(selectedDossier.balances.otherRewardsUSD ?? 0).toFixed(2)}
                  </div>
                </div>
                <div className="p-2.5 rounded-lg bg-white border border-slate-200">
                  <div className="text-[10px] text-slate-500">Pending Hold</div>
                  <div className="font-extrabold text-amber-700 tabular-nums">
                    ${Number(selectedDossier.balances.reservedUSD ?? 0).toFixed(2)}
                  </div>
                </div>
              </div>
            ) : null}
          </div>
        )}

        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
          <div>
            <label className="block text-xs font-bold text-slate-700 mb-1">Wallet</label>
            <select
              value={walletCategory}
              onChange={(e) => {
                setWalletCategory(e.target.value as any);
                setConfirming(false);
              }}
              className="w-full h-10 px-3 rounded-[10px] bg-slate-50 border border-slate-200 text-xs font-semibold"
            >
              <option value="USER_AVAILABLE">Main Account</option>
              <option value="USER_VIDEO_REWARDS">Video Rewards</option>
              <option value="USER_REFERRAL">Referral Wallet</option>
              <option value="USER_OTHER_REWARDS">Bonus Rewards</option>
            </select>
          </div>
          <div>
            <label className="block text-xs font-bold text-slate-700 mb-1">Action</label>
            <select
              value={direction}
              onChange={(e) => {
                setDirection(e.target.value as any);
                setConfirming(false);
              }}
              className="w-full h-10 px-3 rounded-[10px] bg-slate-50 border border-slate-200 text-xs font-bold"
            >
              <option value="CREDIT">Credit (+ Add USD)</option>
              <option value="DEBIT">Debit (- Deduct USD)</option>
            </select>
          </div>
          <div>
            <label className="block text-xs font-bold text-slate-700 mb-1">Amount (USD)</label>
            <input
              type="number"
              step="0.01"
              min="0.01"
              value={amountUSD}
              onChange={(e) => {
                setAmountUSD(e.target.value);
                setConfirming(false);
              }}
              required
              placeholder="0.00"
              className="w-full h-10 px-3 rounded-[10px] bg-slate-50 border border-slate-200 text-xs font-mono font-bold tabular-nums"
            />
          </div>
        </div>

        <div>
          <label className="block text-xs font-bold text-slate-700 mb-1">Mandatory Audit Reason</label>
          <input
            value={reason}
            onChange={(e) => {
              setReason(e.target.value);
              setConfirming(false);
            }}
            required
            placeholder="e.g. Promotional adjustment or manual correction ticket #104"
            className="w-full h-10 px-3.5 rounded-[10px] bg-slate-50 border border-slate-200 text-xs"
          />
        </div>

        {confirming ? (
          <div className="p-4 rounded-xl bg-amber-50 border border-amber-300 space-y-3 text-xs text-amber-950 animate-dropdown-in">
            <div className="font-bold">
              Confirm {direction === 'CREDIT' ? 'crediting' : 'debiting'}{' '}
              <span className="tabular-nums">${Number(amountUSD || 0).toFixed(2)} USD</span>{' '}
              {direction === 'CREDIT' ? 'to' : 'from'}{' '}
              <strong>{selectedUserObj?.fullName || 'selected member'}</strong>&apos;s{' '}
              <strong>{categoryLabels[walletCategory]}</strong>?
            </div>
            <div className="text-[11px] text-amber-800">Reason: &ldquo;{reason}&rdquo;</div>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => setConfirming(false)}
                disabled={submitting}
                className="btn-secondary flex-1"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={handleConfirmExecute}
                disabled={submitting}
                className={direction === 'DEBIT' ? 'btn-destructive flex-1' : 'btn-primary flex-1'}
              >
                {submitting ? 'Posting Ledger Entry…' : `Confirm ${direction === 'CREDIT' ? 'Credit' : 'Debit'}`}
              </button>
            </div>
          </div>
        ) : (
          <button type="submit" className="btn-primary w-full">
            Review &amp; Confirm {direction === 'CREDIT' ? 'Credit' : 'Debit'}
          </button>
        )}
      </form>
    </div>
  );
};

/* =========================================================================
   5. REPORTS, RECONCILIATION, BONUS HISTORY & AUDIT LOGS TAB (F10)
   ========================================================================= */
export const AdminReportsAuditTab: React.FC<ExtraTabProps> = () => {
  const [fromDate, setFromDate] = useState('');
  const [toDate, setToDate] = useState('');
  const [report, setReport] = useState<any>(null);
  const [logs, setLogs] = useState<any[]>([]);
  const [logSearch, setLogSearch] = useState('');
  const [loading, setLoading] = useState(true);

  const loadAll = async () => {
    setLoading(true);
    try {
      const [repRes, logRes] = await Promise.all([
        api.getAdminReports(fromDate || undefined, toDate || undefined),
        api.getAuditLogs({ page: 1, pageSize: 60, search: logSearch || undefined }),
      ]);
      if (repRes.success && repRes.data) setReport(repRes.data);
      if (logRes.success && logRes.data) setLogs(logRes.data.logs || []);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadAll();
  }, []);

  const exportCsv = () => {
    const header = ['Timestamp', 'Actor', 'Action', 'Resource', 'Details'];
    const rows = logs.map((l) => [
      new Date(l.createdAt).toISOString(),
      l.user?.email || 'SYSTEM',
      l.action,
      l.resourceType,
      (l.details || '').replace(/"/g, '""'),
    ]);
    const csv = [header, ...rows].map((r) => r.map((c) => `"${c}"`).join(',')).join('\n');
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `u-ads-audit-logs-${new Date().toISOString().slice(0, 10)}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const totals = report?.totals || {};
  const recon = report?.reconciliation || null;
  const bonusHistory: any[] = report?.bonusHistory || [];

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h2 className="text-xl font-extrabold text-slate-900 flex items-center gap-2">
            <FileBarChart className="w-5 h-5 text-emerald-600" />
            Financial Reports, Payment Reconciliation &amp; Audit Logs
          </h2>
          <p className="text-xs text-slate-500">Live USD totals, payment reconciliation, per-user bonus ledger, and immutable audit logs.</p>
        </div>
        <div className="flex items-center gap-2">
          <button
            onClick={exportCsv}
            className="px-3.5 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-bold flex items-center gap-1.5 cursor-pointer"
          >
            <Download className="w-3.5 h-3.5" /> Export CSV
          </button>
          <button
            onClick={() => window.print()}
            className="px-3.5 py-2 rounded-xl bg-slate-900 hover:bg-slate-800 text-white text-xs font-bold flex items-center gap-1.5 cursor-pointer"
          >
            <Printer className="w-3.5 h-3.5" /> Print
          </button>
        </div>
      </div>

      {/* Filters */}
      <div className="p-4 rounded-2xl bg-white border border-slate-200 flex flex-wrap items-end gap-3">
        <div>
          <label className="block text-[10px] font-bold text-slate-500 uppercase mb-1">From Date</label>
          <input
            type="date"
            value={fromDate}
            onChange={(e) => setFromDate(e.target.value)}
            className="px-3 py-1.5 rounded-xl bg-slate-50 border border-slate-200 text-xs"
          />
        </div>
        <div>
          <label className="block text-[10px] font-bold text-slate-500 uppercase mb-1">To Date</label>
          <input
            type="date"
            value={toDate}
            onChange={(e) => setToDate(e.target.value)}
            className="px-3 py-1.5 rounded-xl bg-slate-50 border border-slate-200 text-xs"
          />
        </div>
        <div className="flex-1 min-w-[200px]">
          <label className="block text-[10px] font-bold text-slate-500 uppercase mb-1">Search Audit Logs</label>
          <input
            value={logSearch}
            onChange={(e) => setLogSearch(e.target.value)}
            placeholder="Action, email, resource..."
            className="w-full px-3 py-1.5 rounded-xl bg-slate-50 border border-slate-200 text-xs"
          />
        </div>
        <button
          onClick={loadAll}
          className="px-4 py-2 rounded-xl bg-emerald-600 text-white text-xs font-bold flex items-center gap-1.5 cursor-pointer"
        >
          <Search className="w-3.5 h-3.5" /> Apply
        </button>
      </div>

      {/* Summary Cards (Fixed: reads report.totals.* accurately even without date filter!) */}
      {report && (
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
          <div className="p-5 rounded-2xl bg-white border border-slate-200">
            <div className="text-[11px] font-bold text-slate-400 uppercase">Approved Deposits</div>
            <div className="text-2xl font-black text-emerald-700 mt-1">
              ${Number(totals.approvedDepositsUSD ?? 0).toFixed(2)}
            </div>
            <div className="text-[10px] text-slate-500">{totals.approvedDepositsCount ?? 0} verified deposits</div>
          </div>
          <div className="p-5 rounded-2xl bg-white border border-slate-200">
            <div className="text-[11px] font-bold text-slate-400 uppercase">Settled Withdrawals</div>
            <div className="text-2xl font-black text-rose-700 mt-1">
              ${Number(totals.completedWithdrawalsUSD ?? 0).toFixed(2)}
            </div>
            <div className="text-[10px] text-slate-500">{totals.completedWithdrawalsCount ?? 0} settled payouts</div>
          </div>
          <div className="p-5 rounded-2xl bg-white border border-slate-200">
            <div className="text-[11px] font-bold text-slate-400 uppercase">Video Rewards Paid</div>
            <div className="text-2xl font-black status-money-in mt-1">
              ${Number(totals.videoRewardsPaidUSD ?? 0).toFixed(2)}
            </div>
            <div className="text-[10px] text-slate-500">{totals.videoRewardsCount ?? 0} verified claims</div>
          </div>
          <div className="p-5 rounded-2xl bg-white border border-slate-200">
            <div className="text-[11px] font-bold text-slate-400 uppercase">Referral Commissions</div>
            <div className="text-2xl font-black text-orange-600 mt-1">
              ${Number(totals.referralCommissionsUSD ?? 0).toFixed(2)}
            </div>
            <div className="text-[10px] text-slate-500">
              {totals.referralCommissionsCount ?? 0} events • Package Rev: ${Number(totals.packageRevenueUSD ?? 0).toFixed(2)}
            </div>
          </div>
        </div>
      )}

      {/* Payment & Ledger Reconciliation Report */}
      {recon && (
        <div className="p-6 rounded-2xl bg-white border border-slate-200 shadow-xs space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <ShieldCheck className="w-5 h-5 text-emerald-600" />
              <h3 className="text-sm font-bold text-slate-900">Payment &amp; Wallet Liability Reconciliation</h3>
            </div>
            <span
              className={`text-[10px] font-extrabold px-2.5 py-1 rounded-full border ${
                recon.ledgerBalanced
                  ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
                  : 'bg-rose-50 text-rose-700 border-rose-200'
              }`}
            >
              {recon.ledgerBalanced ? '✓ DOUBLE-ENTRY 100% BALANCED' : `⚠ ${recon.anomaliesCount} ANOMALIES`}
            </span>
          </div>
          <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-3 text-xs">
            <div className="p-3 rounded-xl bg-slate-50 border border-slate-200">
              <div className="text-[10px] text-slate-400 font-bold">Net Cash Flow</div>
              <div className="font-mono font-black text-slate-900 mt-0.5">${Number(recon.netCashFlowUSD).toFixed(2)}</div>
            </div>
            <div className="p-3 rounded-xl bg-slate-50 border border-slate-200">
              <div className="text-[10px] text-slate-400 font-bold">Total User Liability</div>
              <div className="font-mono font-black text-indigo-700 mt-0.5">${Number(recon.totalUserLiabilityUSD).toFixed(2)}</div>
            </div>
            <div className="p-3 rounded-xl bg-slate-50 border border-slate-200">
              <div className="text-[10px] text-slate-400 font-bold">Main Wallets</div>
              <div className="font-mono font-bold text-slate-800 mt-0.5">${Number(recon.mainWalletsUSD).toFixed(2)}</div>
            </div>
            <div className="p-3 rounded-xl bg-slate-50 border border-slate-200">
              <div className="text-[10px] text-slate-400 font-bold">Video Wallets</div>
              <div className="font-mono font-bold text-teal-700 mt-0.5">${Number(recon.videoRewardsWalletsUSD).toFixed(2)}</div>
            </div>
            <div className="p-3 rounded-xl bg-slate-50 border border-slate-200">
              <div className="text-[10px] text-slate-400 font-bold">Referral Wallets</div>
              <div className="font-mono font-bold text-indigo-700 mt-0.5">${Number(recon.referralWalletsUSD).toFixed(2)}</div>
            </div>
            <div className="p-3 rounded-xl bg-slate-50 border border-slate-200">
              <div className="text-[10px] text-slate-400 font-bold">Reserved Holds</div>
              <div className="font-mono font-bold text-amber-700 mt-0.5">${Number(recon.reservedHoldsUSD).toFixed(2)}</div>
            </div>
          </div>
        </div>
      )}

      {/* Per-User Bonus History Table */}
      <div className="rounded-2xl bg-white border border-slate-200 overflow-hidden shadow-xs">
        <div className="p-4 border-b border-slate-100">
          <span className="text-xs font-bold text-slate-900">
            Per-User Bonus &amp; Reward History ({bonusHistory.length} recent records)
          </span>
        </div>
        {bonusHistory.length === 0 ? (
          <div className="p-6 text-center text-xs text-slate-400">No bonus records in selected range.</div>
        ) : (
          <div className="overflow-x-auto max-h-72 overflow-y-auto">
            <table className="w-full text-left text-xs">
              <thead className="bg-slate-50 text-[10px] uppercase text-slate-500 border-b border-slate-200 sticky top-0">
                <tr>
                  <th className="py-2.5 px-4">Member</th>
                  <th className="py-2.5 px-4">Category</th>
                  <th className="py-2.5 px-4">Description</th>
                  <th className="py-2.5 px-4 text-right">Amount</th>
                  <th className="py-2.5 px-4 text-right">Timestamp</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {bonusHistory.slice(0, 40).map((b: any, i: number) => (
                  <tr key={b.id || i} className="hover:bg-slate-50">
                    <td className="py-2 px-4 font-bold text-slate-900">
                      {b.userName} <span className="text-[10px] font-normal text-slate-400">({b.userEmail})</span>
                    </td>
                    <td className="py-2 px-4">
                      <span className="px-2 py-0.5 rounded bg-indigo-50 text-indigo-700 border border-indigo-200 text-[10px] font-bold">
                        {b.category}
                      </span>
                    </td>
                    <td className="py-2 px-4 text-slate-600">{b.description}</td>
                    <td className="py-2 px-4 text-right font-mono font-bold text-emerald-700">
                      +${Number(b.amountUSD).toFixed(2)} USD
                    </td>
                    <td className="py-2 px-4 text-right text-[10px] text-slate-400 whitespace-nowrap">
                      {new Date(b.createdAt).toLocaleString()}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* Audit Logs Table */}
      <div className="rounded-2xl bg-white border border-slate-200 overflow-hidden shadow-xs">
        <div className="p-4 border-b border-slate-100 flex items-center justify-between">
          <span className="text-xs font-bold text-slate-900">Recent Immutable Audit Logs ({logs.length})</span>
          <button onClick={loadAll} className="text-xs text-slate-500 hover:text-slate-800 flex items-center gap-1 cursor-pointer">
            <RefreshCw className="w-3.5 h-3.5" /> Refresh
          </button>
        </div>
        {loading ? (
          <div className="p-8 text-center text-xs text-slate-400">Loading audit logs...</div>
        ) : logs.length === 0 ? (
          <div className="p-8 text-center text-xs text-slate-400">No audit entries found.</div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="bg-slate-50 text-[10px] uppercase text-slate-500 border-b border-slate-200">
                <tr>
                  <th className="py-2.5 px-4">Timestamp</th>
                  <th className="py-2.5 px-4">Actor</th>
                  <th className="py-2.5 px-4">Action</th>
                  <th className="py-2.5 px-4">Resource</th>
                  <th className="py-2.5 px-4">Details</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {logs.map((l) => {
                  const humanAction = (l.action || 'EVENT')
                    .toLowerCase()
                    .replace(/_/g, ' ')
                    .replace(/^\w/, (c: string) => c.toUpperCase());
                  const actorName = l.user ? `${l.user.fullName} (${l.user.role.replace(/_/g, ' ')})` : 'System';
                  const sentence = `${actorName} performed "${humanAction}" on ${(l.resourceType || 'record').toLowerCase()}.`;
                  return (
                    <tr key={l.id} className="hover:bg-slate-50 align-top">
                      <td className="py-3 px-4 text-[11px] text-slate-500 whitespace-nowrap">
                        {new Date(l.createdAt).toLocaleString('en-GB', {
                          day: 'numeric',
                          month: 'short',
                          year: 'numeric',
                          hour: 'numeric',
                          minute: '2-digit',
                          hour12: true,
                        })}
                      </td>
                      <td className="py-3 px-4 font-semibold text-slate-800 whitespace-nowrap">
                        {actorName}
                      </td>
                      <td className="py-3 px-4">
                        <span className="px-2 py-0.5 rounded-full bg-slate-100 border border-slate-200 text-[10px] font-bold text-slate-700 whitespace-nowrap">
                          {humanAction}
                        </span>
                      </td>
                      <td className="py-3 px-4 text-slate-600 capitalize">{(l.resourceType || '').toLowerCase()}</td>
                      <td className="py-3 px-4 text-xs text-slate-700 max-w-md space-y-1">
                        <div>{sentence}</div>
                        {l.details && (
                          <details className="text-[11px] text-slate-500">
                            <summary className="cursor-pointer font-semibold text-emerald-700 hover:underline">
                              Inspect payload
                            </summary>
                            <div className="mt-1.5 p-2 rounded-lg bg-slate-100 border border-slate-200 font-mono text-[10px] break-all flex items-start justify-between gap-2">
                              <span>{l.details}</span>
                              <button
                                type="button"
                                onClick={() => navigator.clipboard.writeText(l.details)}
                                className="px-2 py-0.5 rounded bg-white border border-slate-300 text-slate-700 font-sans font-bold shrink-0 cursor-pointer"
                              >
                                Copy
                              </button>
                            </div>
                          </details>
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
};

/* =========================================================================
   6. FULL LANDING CMS & NOTIFICATION SETTINGS PANEL (F14)
   ========================================================================= */
export const AdminCmsAndNotificationsPanel: React.FC<ExtraTabProps> = ({ onSuccess, onError }) => {
  const { user } = useAuth();
  const isSuperAdmin = user?.role === 'SUPER_ADMIN';
  const { refreshThemeConfig } = useTheme();
  const [cms, setCms] = useState<any>({});
  const [notif, setNotif] = useState<any>({
    depositApproved: true,
    depositRejected: true,
    withdrawalLifecycle: true,
    videoCompleted: true,
    rewardCredited: true,
    referralQualified: true,
    rankMilestone: true,
    supportReplies: true,
  });
  const [savingCms, setSavingCms] = useState(false);
  const [savingNotif, setSavingNotif] = useState(false);
  const [defaultTheme, setDefaultTheme] = useState<'orange' | 'green'>('orange');
  const [savingTheme, setSavingTheme] = useState(false);

  // Item #3 & #12: Automatic Welcome Bonus for All New Users (Credit Balance OR Withdrawable Bonus)
  const [autoCredit, setAutoCredit] = useState<{ enabled: boolean; amountUSD: number; walletType: 'CREDIT' | 'BONUS' }>({
    enabled: false,
    amountUSD: 0,
    walletType: 'CREDIT',
  });
  const [savingAutoCredit, setSavingAutoCredit] = useState(false);

  // Item #28: Chat Auto-Retention Settings (24h member / 7d admin)
  const [chatRetention, setChatRetention] = useState<{ memberHours: number; adminDays: number }>({
    memberHours: 24,
    adminDays: 7,
  });
  const [savingRetention, setSavingRetention] = useState(false);

  // Item #32: Community Buttons (2–5 buttons on Member Home right after Video Ads)
  const [communityButtons, setCommunityButtons] = useState<
    Array<{ id: string; name: string; url: string; icon: string; enabled: boolean }>
  >([]);
  const [savingCommunity, setSavingCommunity] = useState(false);

  // Item #23c: Admin / Super Admin Own Password Change
  const [ownCurrentPw, setOwnCurrentPw] = useState('');
  const [ownNewPw, setOwnNewPw] = useState('');
  const [savingOwnPw, setSavingOwnPw] = useState(false);

  useEffect(() => {
    api.adminGetLandingContent().then((r) => {
      if (r.success && r.data) setCms(r.data);
    });
    api
      .getThemeConfig()
      .then((r) => {
        if (r.success && r.data?.defaultTheme) {
          setDefaultTheme(r.data.defaultTheme === 'green' ? 'green' : 'orange');
        }
      })
      .catch(() => {});
    api.getNotificationSettings().then((r) => {
      if (r.success && r.data) setNotif((p: any) => ({ ...p, ...r.data }));
    });
    api
      .getNewUserAutoCredit()
      .then((r) => {
        if (r.success && r.data) {
          setAutoCredit({
            enabled: Boolean(r.data.enabled),
            amountUSD: Number(r.data.amountUSD ?? 0),
            walletType: r.data.walletType === 'BONUS' ? 'BONUS' : 'CREDIT',
          });
        }
      })
      .catch(() => {});
    api
      .getChatRetentionSettings()
      .then((r) => {
        if (r.success && r.data) {
          setChatRetention({
            memberHours: Number(r.data.memberRetentionHours ?? 24),
            adminDays: Number(r.data.adminRetentionDays ?? 7),
          });
        }
      })
      .catch(() => {});
    api
      .getAdminCommunityButtons()
      .then((r: any) => {
        if (r.success && Array.isArray(r.data)) {
          setCommunityButtons(r.data);
        }
      })
      .catch(() => {});
  }, []);

  const handleSaveAutoCredit = async () => {
    setSavingAutoCredit(true);
    try {
      const res = await api.updateNewUserAutoCredit({
        enabled: autoCredit.enabled,
        amountUSD: Math.max(0, Number(autoCredit.amountUSD) || 0),
        walletType: autoCredit.walletType,
      });
      if (res.success) onSuccess('Automatic welcome bonus setting for new users updated!');
      else onError(res.error?.message || 'Failed to save welcome bonus setting.');
    } finally {
      setSavingAutoCredit(false);
    }
  };

  const handleSaveChatRetention = async () => {
    setSavingRetention(true);
    try {
      const res = await api.updateChatRetentionSettings({
        memberRetentionHours: Math.max(1, Number(chatRetention.memberHours) || 24),
        adminRetentionDays: Math.max(1, Number(chatRetention.adminDays) || 7),
      });
      if (res.success) onSuccess('Automatic chat cleanup settings saved!');
      else onError(res.error?.message || 'Failed to save chat retention settings.');
    } finally {
      setSavingRetention(false);
    }
  };

  const handleSaveCommunityButtons = async () => {
    setSavingCommunity(true);
    try {
      const res = await api.updateAdminCommunityButtons(communityButtons);
      if (res.success) onSuccess('Community buttons saved!');
      else onError(res.error?.message || 'Failed to save community buttons.');
    } finally {
      setSavingCommunity(false);
    }
  };

  const handleChangeOwnPassword = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!ownCurrentPw || ownNewPw.length < 8) {
      onError('Enter your current password and a new password of at least 8 characters.');
      return;
    }
    setSavingOwnPw(true);
    try {
      const res = await api.changePassword({ currentPassword: ownCurrentPw, newPassword: ownNewPw });
      if (res.success) {
        onSuccess('Your password has been changed successfully.');
        setOwnCurrentPw('');
        setOwnNewPw('');
      } else {
        onError(res.error?.message || 'Unable to change password.');
      }
    } finally {
      setSavingOwnPw(false);
    }
  };

  const handleDefaultThemeChange = async (next: 'orange' | 'green') => {
    setSavingTheme(true);
    try {
      const res = await api.updateAdminDefaultTheme(next);
      if (res.success) {
        setDefaultTheme(next);
        await refreshThemeConfig();
        onSuccess(`Platform default theme set to ${next === 'orange' ? 'Orange (White Background)' : 'Green'}!`);
      } else {
        onError(res.error?.message || 'Failed to update default theme.');
      }
    } finally {
      setSavingTheme(false);
    }
  };

  const handleImageFieldUpload = (field: string) => (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    if (file.size > 4 * 1024 * 1024) {
      onError('Banner image must be under 4 MB.');
      return;
    }
    const reader = new FileReader();
    reader.onload = () => {
      setCms((prev: any) => ({ ...prev, [field]: reader.result as string }));
    };
    reader.readAsDataURL(file);
  };

  const saveCms = async () => {
    setSavingCms(true);
    try {
      const res = await api.adminUpdateLandingContent(cms);
      if (res.success) {
        await refreshThemeConfig();
        onSuccess('CMS banners, Company Info button & Landing settings updated!');
      } else {
        onError(res.error?.message || 'Failed to update landing content.');
      }
    } finally {
      setSavingCms(false);
    }
  };

  const saveNotif = async () => {
    setSavingNotif(true);
    try {
      const res = await api.updateNotificationSettings(notif);
      if (res.success) onSuccess('Notification event triggers updated!');
      else onError(res.error?.message || 'Failed to update notification settings.');
    } finally {
      setSavingNotif(false);
    }
  };

  return (
    <div className="grid grid-cols-1 lg:grid-cols-2 gap-6 pt-4">
      {/* Full Landing CMS */}
      <div className="p-6 rounded-2xl bg-white border border-slate-200 space-y-3.5">
        <div className="flex items-center justify-between">
          <h3 className="text-sm font-bold text-slate-900 flex items-center gap-2">
            <Globe className="w-4 h-4 text-emerald-600" />
            Full Landing Page CMS Editor
          </h3>
          <button
            type="button"
            onClick={saveCms}
            disabled={savingCms}
            className="px-3.5 py-1.5 rounded-xl bg-emerald-600 text-white text-xs font-bold cursor-pointer"
          >
            {savingCms ? 'Saving...' : 'Save Landing CMS'}
          </button>
        </div>

        <div className="space-y-2.5 text-xs">
          {/* Part 2 #3: Super Admin Default Website Theme */}
          <div className="p-3.5 rounded-xl bg-slate-50 border border-slate-200 space-y-2">
            <div className="flex items-center justify-between gap-2">
              <div>
                <div className="font-extrabold text-slate-900">Default Platform Theme</div>
                <div className="text-[11px] text-slate-500">
                  Shown to pre-login visitors &amp; new members until they pick their own theme.
                </div>
              </div>
              <div className="inline-flex items-center gap-1.5">
                <button
                  type="button"
                  disabled={savingTheme}
                  onClick={() => handleDefaultThemeChange('orange')}
                  className={`px-3 py-1.5 rounded-lg text-xs font-bold border flex items-center gap-1.5 cursor-pointer ${
                    defaultTheme === 'orange'
                      ? 'bg-orange-50 border-orange-500 text-orange-800 ring-2 ring-orange-500/20'
                      : 'bg-white border-slate-200 text-slate-600 hover:bg-slate-100'
                  }`}
                >
                  <span className="w-2.5 h-2.5 rounded-full bg-[#f97316]" />
                  Orange
                </button>
                <button
                  type="button"
                  disabled={savingTheme}
                  onClick={() => handleDefaultThemeChange('green')}
                  className={`px-3 py-1.5 rounded-lg text-xs font-bold border flex items-center gap-1.5 cursor-pointer ${
                    defaultTheme === 'green'
                      ? 'bg-emerald-50 border-emerald-600 text-emerald-800 ring-2 ring-emerald-500/20'
                      : 'bg-white border-slate-200 text-slate-600 hover:bg-slate-100'
                  }`}
                >
                  <span className="w-2.5 h-2.5 rounded-full bg-[#059669]" />
                  Green
                </button>
              </div>
            </div>
          </div>

          {/* Part 14: Editable Login & Sign Up Top Banner Image (Always shows current preview!) */}
          <div className="p-3.5 rounded-xl bg-slate-50 border border-slate-200 space-y-2.5">
            <div className="flex items-center justify-between gap-2">
              <div>
                <div className="font-extrabold text-slate-900">Login &amp; Sign Up Top Banner Image</div>
                <div className="text-[11px] text-slate-500">
                  Upload or replace the top picture shown on Login &amp; Sign Up, then click Save Landing CMS.
                </div>
              </div>
              <div className="flex flex-wrap items-center gap-2 shrink-0">
                <label className="px-3 py-1.5 rounded-lg bg-slate-900 hover:bg-slate-800 text-white text-[11px] font-bold cursor-pointer">
                  Upload Image
                  <input
                    type="file"
                    accept="image/*"
                    onChange={(e) => {
                      setCms((prev: any) => ({ ...prev, authBannerHidden: false }));
                      handleImageFieldUpload('authBannerImageUrl')(e);
                    }}
                    className="hidden"
                  />
                </label>
                <button
                  type="button"
                  onClick={() =>
                    setCms((prev: any) => ({ ...prev, authBannerImageUrl: '', authBannerHidden: true }))
                  }
                  className="px-2.5 py-1.5 rounded-lg bg-rose-50 hover:bg-rose-100 text-rose-700 border border-rose-200 text-[11px] font-bold cursor-pointer"
                >
                  Remove
                </button>
                <button
                  type="button"
                  onClick={() =>
                    setCms((prev: any) => ({ ...prev, authBannerImageUrl: '', authBannerHidden: false }))
                  }
                  className="px-2.5 py-1.5 rounded-lg bg-slate-100 hover:bg-slate-200 text-slate-700 border border-slate-200 text-[11px] font-bold cursor-pointer"
                >
                  Restore Default
                </button>
              </div>
            </div>
            {cms.authBannerHidden ? (
              <div className="rounded-xl border border-dashed border-rose-200 bg-rose-50/40 p-4 text-center space-y-1">
                <div className="text-xs font-extrabold text-rose-700">
                  Top Banner Removed (Hidden on Login &amp; Sign Up)
                </div>
                <div className="text-[11px] text-slate-500">
                  Click <strong>Save Landing CMS</strong> to apply, or click <strong>Restore Default</strong> / <strong>Upload Image</strong> anytime.
                </div>
              </div>
            ) : cms.authBannerImageUrl ? (
              <div className="rounded-xl overflow-hidden border border-slate-200 bg-white relative">
                <img
                  src={cms.authBannerImageUrl}
                  alt="Login top banner preview"
                  className="w-full h-32 object-cover"
                />
                <div className="px-3 py-1.5 bg-slate-900/80 text-white text-[10px] font-semibold flex items-center justify-between gap-2">
                  <span>Custom Uploaded Banner Active</span>
                  <div className="flex items-center gap-3">
                    <button
                      type="button"
                      onClick={() =>
                        setCms((prev: any) => ({ ...prev, authBannerImageUrl: '', authBannerHidden: true }))
                      }
                      className="underline text-rose-300 hover:text-rose-200 font-bold cursor-pointer"
                    >
                      Remove
                    </button>
                    <button
                      type="button"
                      onClick={() =>
                        setCms((prev: any) => ({ ...prev, authBannerImageUrl: '', authBannerHidden: false }))
                      }
                      className="underline text-amber-300 hover:text-amber-200 font-bold cursor-pointer"
                    >
                      Restore Default
                    </button>
                  </div>
                </div>
              </div>
            ) : (
              <div className="rounded-xl overflow-hidden border border-orange-200 bg-gradient-to-br from-[#FFF7ED] via-[#FFEDD5] to-white p-3.5 space-y-2">
                <div className="flex items-center justify-between">
                  <div className="flex items-center gap-2">
                    <span className="w-7 h-7 rounded-lg bg-gradient-to-br from-orange-500 to-orange-600 text-white font-black text-xs flex items-center justify-center shadow-xs">
                      U
                    </span>
                    <div>
                      <div className="text-[9px] font-extrabold uppercase tracking-wider text-orange-700">
                        Live Default Visual Preview
                      </div>
                      <div className="text-xs font-black text-slate-900 leading-tight">
                        Grow Your Earnings with U-ADS
                      </div>
                    </div>
                  </div>
                  <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-white text-orange-700 border border-orange-200">
                    Built-in Default
                  </span>
                </div>
                <div className="grid grid-cols-3 gap-1.5 text-center text-[9px] font-bold text-slate-700">
                  <div className="bg-white/90 rounded-lg py-1 px-1.5 border border-orange-100">95% Halal Ad Share</div>
                  <div className="bg-white/90 rounded-lg py-1 px-1.5 border border-orange-100">Lifetime Packages</div>
                  <div className="bg-white/90 rounded-lg py-1 px-1.5 border border-orange-100">Verified USD Payouts</div>
                </div>
              </div>
            )}
          </div>

          {/* S7: Member Packages Page Header & Halal Ad-Revenue Share Banner (Admin Editable) */}
          <div className="p-3.5 rounded-xl bg-slate-50 border border-slate-200 space-y-2.5">
            <div>
              <div className="font-extrabold text-slate-900">Member Packages Page Header &amp; Halal Banner</div>
              <div className="text-[11px] text-slate-500">
                Customize the top heading, subtitle, and Halal Ad-Revenue Share notice shown on the Member Packages page.
              </div>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
              <div>
                <label className="block text-[11px] font-bold text-slate-600 mb-1">Packages Page Title</label>
                <input
                  value={cms.packagesBannerTitle ?? 'Lifetime Packages (USD)'}
                  onChange={(e) => setCms({ ...cms, packagesBannerTitle: e.target.value })}
                  className="w-full px-3 py-1.5 rounded-xl bg-white border border-slate-200"
                />
              </div>
              <div>
                <label className="block text-[11px] font-bold text-slate-600 mb-1">Halal Banner Title</label>
                <input
                  value={cms.halalSectionTitle ?? 'HOW YOUR EARNINGS WORK (HALAL 95% AD-REVENUE SHARE)'}
                  onChange={(e) => setCms({ ...cms, halalSectionTitle: e.target.value })}
                  className="w-full px-3 py-1.5 rounded-xl bg-white border border-slate-200"
                />
              </div>
            </div>
            <div>
              <label className="block text-[11px] font-bold text-slate-600 mb-1">Packages Page Subtitle</label>
              <input
                value={
                  cms.packagesBannerSubtitle ??
                  'Pay once and stay a member for life. Upgrading charges only the price difference between your current plan and the new tier.'
                }
                onChange={(e) => setCms({ ...cms, packagesBannerSubtitle: e.target.value })}
                className="w-full px-3 py-1.5 rounded-xl bg-white border border-slate-200"
              />
            </div>
            <div>
              <label className="block text-[11px] font-bold text-slate-600 mb-1">Halal Ad-Revenue Share Body</label>
              <textarea
                rows={3}
                value={
                  cms.halalSectionBody ??
                  'You earn money by watching ads. Advertisers pay U-Ads to show their ads to our members. 95% of the money advertisers pay is shared with the members who watch those ads — that is where your earnings come from, and that is what makes them halal. The bigger your package, the bigger your share of every ad you watch. Your package is a lifetime subscription: watch ads, and keep earning.'
                }
                onChange={(e) => setCms({ ...cms, halalSectionBody: e.target.value })}
                className="w-full px-3 py-1.5 rounded-xl bg-white border border-slate-200"
              />
            </div>
          </div>

          {/* Items #11 & #12: Member Video Ads Display & Reward Cycle Controls */}
          <div className="p-3.5 rounded-xl bg-slate-50 border border-slate-200 space-y-3">
            <div>
              <div className="font-extrabold text-slate-900">Member Video Ads &amp; Reward Cycle Display</div>
              <div className="text-[11px] text-slate-500">
                Customize the reward cycle info text shown above ads and optionally hide dollar amounts on video cards.
              </div>
            </div>
            <div>
              <label className="block text-[11px] font-bold text-slate-600 mb-1">
                Reward Cycle Text (shown on Member Home &amp; Watch Ads)
              </label>
              <input
                value={cms.rewardCycleText ?? 'Rewards run on an 8 PM to 8 PM cycle'}
                onChange={(e) => setCms({ ...cms, rewardCycleText: e.target.value })}
                placeholder="Rewards run on an 8 PM to 8 PM cycle"
                className="w-full px-3 py-1.5 rounded-xl bg-white border border-slate-200"
              />
            </div>
            <div className="flex items-center justify-between gap-3 pt-1">
              <div>
                <div className="font-bold text-slate-800">Hide Dollar Amounts on Video/Ad Cards</div>
                <div className="text-[11px] text-slate-500">
                  When ON, hides &ldquo;Reward: $X / ad&rdquo;, &ldquo;+$X&rdquo;, and &ldquo;&amp; earn $X/ad&rdquo; on all video cards.
                </div>
              </div>
              <button
                type="button"
                onClick={() => setCms({ ...cms, hideVideoCardRewards: !Boolean(cms.hideVideoCardRewards) })}
                className={`px-3.5 py-1.5 rounded-full text-[11px] font-extrabold border shrink-0 cursor-pointer transition-colors ${
                  Boolean(cms.hideVideoCardRewards)
                    ? 'bg-orange-600 text-white border-orange-600'
                    : 'bg-white text-slate-600 border-slate-300'
                }`}
              >
                {Boolean(cms.hideVideoCardRewards) ? 'HIDDEN (ON)' : 'SHOWN (OFF)'}
              </button>
            </div>
          </div>

          {/* Part 5e: Referrals Page Promotional Banner Image */}
          <div className="p-3.5 rounded-xl bg-slate-50 border border-slate-200 space-y-2.5">
            <div className="flex items-center justify-between gap-2">
              <div>
                <div className="font-extrabold text-slate-900">Referrals Page Promotional Banner</div>
                <div className="text-[11px] text-slate-500">
                  Optional banner image displayed at the top of the Member Referrals page.
                </div>
              </div>
              <div className="flex items-center gap-2 shrink-0">
                <label className="px-3 py-1.5 rounded-lg bg-slate-900 hover:bg-slate-800 text-white text-[11px] font-bold cursor-pointer">
                  Upload Banner
                  <input
                    type="file"
                    accept="image/*"
                    onChange={handleImageFieldUpload('referralBannerImageUrl')}
                    className="hidden"
                  />
                </label>
                {cms.referralBannerImageUrl && (
                  <button
                    type="button"
                    onClick={() => setCms((prev: any) => ({ ...prev, referralBannerImageUrl: '' }))}
                    className="px-2.5 py-1.5 rounded-lg bg-rose-50 text-rose-700 border border-rose-200 text-[11px] font-bold cursor-pointer"
                  >
                    Remove
                  </button>
                )}
              </div>
            </div>
            {cms.referralBannerImageUrl && (
              <div className="rounded-xl overflow-hidden border border-slate-200 bg-white">
                <img
                  src={cms.referralBannerImageUrl}
                  alt="Referrals banner preview"
                  className="w-full h-24 object-cover"
                />
              </div>
            )}
          </div>

          {/* Part 16 a & b: Company Information Button ON/OFF + Editable Button Text */}
          <div className="p-3.5 rounded-xl bg-slate-50 border border-slate-200 space-y-2.5">
            <div className="flex items-center justify-between gap-2">
              <div>
                <div className="font-extrabold text-slate-900">Company Information Button (Login &amp; Sign Up)</div>
                <div className="text-[11px] text-slate-500">
                  Show or hide the Company Information &amp; Licenses button and customize its label.
                </div>
              </div>
              <label className="inline-flex items-center gap-1.5 font-bold text-slate-700 cursor-pointer shrink-0">
                <input
                  type="checkbox"
                  checked={cms.companyInfoEnabled !== false}
                  onChange={(e) => setCms({ ...cms, companyInfoEnabled: e.target.checked })}
                />
                <span>{cms.companyInfoEnabled !== false ? 'Visible' : 'Hidden'}</span>
              </label>
            </div>
            <div>
              <label className="block text-[11px] font-bold text-slate-600 mb-1">Button Text</label>
              <input
                value={cms.companyInfoButtonText ?? 'Verified Company Details'}
                onChange={(e) => setCms({ ...cms, companyInfoButtonText: e.target.value })}
                placeholder="Verified Company Details"
                className="w-full px-3 py-1.5 rounded-xl bg-white border border-slate-200"
              />
            </div>
          </div>

          {/* Part 16 c: Optional Promotional / Trust Image Below Login Form */}
          <div className="p-3.5 rounded-xl bg-slate-50 border border-slate-200 space-y-2.5">
            <div className="flex items-center justify-between gap-2">
              <div>
                <div className="font-extrabold text-slate-900">Login / Sign Up Bottom Promotional Image</div>
                <div className="text-[11px] text-slate-500">
                  Optional trust or promotional banner shown below the Login form (and optionally Sign Up).
                </div>
              </div>
              <div className="flex items-center gap-2 shrink-0">
                <label className="px-3 py-1.5 rounded-lg bg-slate-900 hover:bg-slate-800 text-white text-[11px] font-bold cursor-pointer">
                  Upload Image
                  <input
                    type="file"
                    accept="image/*"
                    onChange={handleImageFieldUpload('authBottomBannerImageUrl')}
                    className="hidden"
                  />
                </label>
                {cms.authBottomBannerImageUrl && (
                  <button
                    type="button"
                    onClick={() => setCms((prev: any) => ({ ...prev, authBottomBannerImageUrl: '' }))}
                    className="px-2.5 py-1.5 rounded-lg bg-rose-50 text-rose-700 border border-rose-200 text-[11px] font-bold cursor-pointer"
                  >
                    Remove
                  </button>
                )}
              </div>
            </div>
            {cms.authBottomBannerImageUrl && (
              <div className="rounded-xl overflow-hidden border border-slate-200 bg-white">
                <img
                  src={cms.authBottomBannerImageUrl}
                  alt="Bottom promo banner preview"
                  className="w-full h-24 object-cover"
                />
              </div>
            )}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 items-center">
              <input
                value={cms.authBottomBannerLink || ''}
                onChange={(e) => setCms({ ...cms, authBottomBannerLink: e.target.value })}
                placeholder="Optional click URL (https://...)"
                className="w-full px-3 py-1.5 rounded-xl bg-white border border-slate-200"
              />
              <label className="flex items-center gap-2 font-semibold text-slate-600 cursor-pointer">
                <input
                  type="checkbox"
                  checked={cms.authBottomBannerOnSignup !== false}
                  onChange={(e) => setCms({ ...cms, authBottomBannerOnSignup: e.target.checked })}
                />
                <span>Also show on Sign Up page</span>
              </label>
            </div>
          </div>

          <div>
            <label className="block font-bold text-slate-700 mb-1">Top Hero Badge</label>
            <input
              value={cms.badgeText || ''}
              onChange={(e) => setCms({ ...cms, badgeText: e.target.value })}
              className="w-full px-3 py-1.5 rounded-xl bg-slate-50 border border-slate-200"
            />
          </div>
          <div className="grid grid-cols-2 gap-2.5">
            <div>
              <label className="block font-bold text-slate-700 mb-1">Hero Title</label>
              <input
                value={cms.heroTitle || ''}
                onChange={(e) => setCms({ ...cms, heroTitle: e.target.value })}
                className="w-full px-3 py-1.5 rounded-xl bg-slate-50 border border-slate-200"
              />
            </div>
            <div>
              <label className="block font-bold text-slate-700 mb-1">Hero Highlight Phrase</label>
              <input
                value={cms.heroHighlight || ''}
                onChange={(e) => setCms({ ...cms, heroHighlight: e.target.value })}
                className="w-full px-3 py-1.5 rounded-xl bg-slate-50 border border-slate-200"
              />
            </div>
          </div>
          <div>
            <label className="block font-bold text-slate-700 mb-1">Hero Subtitle</label>
            <textarea
              rows={2}
              value={cms.heroSubtitle || ''}
              onChange={(e) => setCms({ ...cms, heroSubtitle: e.target.value })}
              className="w-full px-3 py-1.5 rounded-xl bg-slate-50 border border-slate-200"
            />
          </div>
          <div className="grid grid-cols-2 gap-2.5">
            <div>
              <label className="block font-bold text-slate-700 mb-1">Video Preview Heading</label>
              <input
                value={cms.videoPreviewHeading || ''}
                onChange={(e) => setCms({ ...cms, videoPreviewHeading: e.target.value })}
                className="w-full px-3 py-1.5 rounded-xl bg-slate-50 border border-slate-200"
              />
            </div>
            <div>
              <label className="block font-bold text-slate-700 mb-1">Rewards Section Heading</label>
              <input
                value={cms.rewardsHeading || ''}
                onChange={(e) => setCms({ ...cms, rewardsHeading: e.target.value })}
                className="w-full px-3 py-1.5 rounded-xl bg-slate-50 border border-slate-200"
              />
            </div>
          </div>
          <div className="grid grid-cols-2 gap-2.5">
            <div>
              <label className="block font-bold text-slate-700 mb-1">Packages Section Heading</label>
              <input
                value={cms.packagesTitle || ''}
                onChange={(e) => setCms({ ...cms, packagesTitle: e.target.value })}
                className="w-full px-3 py-1.5 rounded-xl bg-slate-50 border border-slate-200"
              />
            </div>
            <div>
              <label className="block font-bold text-slate-700 mb-1">Contact Section Heading</label>
              <input
                value={cms.contactHeading || ''}
                onChange={(e) => setCms({ ...cms, contactHeading: e.target.value })}
                className="w-full px-3 py-1.5 rounded-xl bg-slate-50 border border-slate-200"
              />
            </div>
          </div>
          <div className="grid grid-cols-2 gap-2.5">
            <div>
              <label className="block font-bold text-slate-700 mb-1">Contact Email</label>
              <input
                value={cms.contactEmail || ''}
                onChange={(e) => setCms({ ...cms, contactEmail: e.target.value })}
                className="w-full px-3 py-1.5 rounded-xl bg-slate-50 border border-slate-200"
              />
            </div>
            <div>
              <label className="block font-bold text-slate-700 mb-1">Contact Phone</label>
              <input
                value={cms.contactPhone || ''}
                onChange={(e) => setCms({ ...cms, contactPhone: e.target.value })}
                className="w-full px-3 py-1.5 rounded-xl bg-slate-50 border border-slate-200"
              />
            </div>
          </div>
          <div>
            <label className="block font-bold text-slate-700 mb-1">Support Hours / Turnaround</label>
            <input
              value={cms.contactHours || ''}
              onChange={(e) => setCms({ ...cms, contactHours: e.target.value })}
              className="w-full px-3 py-1.5 rounded-xl bg-slate-50 border border-slate-200"
            />
          </div>
          <div>
            <label className="block font-bold text-slate-700 mb-1">Announcement Banner</label>
            <input
              value={cms.announcementBanner || ''}
              onChange={(e) => setCms({ ...cms, announcementBanner: e.target.value })}
              placeholder="Optional announcement displayed at top of homepage"
              className="w-full px-3 py-1.5 rounded-xl bg-slate-50 border border-slate-200"
            />
            <label className="flex items-center gap-2 mt-1.5 font-semibold text-slate-600">
              <input
                type="checkbox"
                checked={Boolean(cms.announcementEnabled)}
                onChange={(e) => setCms({ ...cms, announcementEnabled: e.target.checked })}
              />
              Show Announcement Banner on Landing Page
            </label>
          </div>
        </div>
      </div>

      {/* Right Column: Notification Triggers + Auto-Credit + Chat Retention + Community Buttons + Own Password */}
      <div className="space-y-6">
        {/* Item #3: Automatic Credit for All New Users (Super Admin only) */}
        <div className="p-6 rounded-2xl bg-white border border-slate-200 space-y-4">
          <div className="flex items-center justify-between gap-2">
            <div>
              <h3 className="text-sm font-bold text-slate-900 flex items-center gap-2">
                <Gift className="w-4 h-4 text-orange-600" />
                Automatic Credit for All New Users
              </h3>
              <p className="text-[11px] text-slate-500 mt-0.5">
                Automatically adds USD credit to every newly registered member&apos;s Credit Balance (not withdrawable, earns $0 referral commission).
              </p>
            </div>
            {isSuperAdmin ? (
              <button
                type="button"
                onClick={handleSaveAutoCredit}
                disabled={savingAutoCredit}
                className="btn-primary !h-8 !px-3 shrink-0"
              >
                {savingAutoCredit ? 'Saving…' : 'Save'}
              </button>
            ) : (
              <span className="text-[10px] font-bold px-2.5 py-1 rounded-full border status-pending-pill shrink-0">
                Super Admin Only
              </span>
            )}
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
            <label className="p-3 rounded-xl bg-slate-50 border border-slate-200 flex items-center justify-between cursor-pointer">
              <span className="font-bold text-slate-700">Enable Welcome Bonus on Signup</span>
              <input
                type="checkbox"
                disabled={!isSuperAdmin}
                checked={autoCredit.enabled}
                onChange={(e) => setAutoCredit({ ...autoCredit, enabled: e.target.checked })}
              />
            </label>
            <div className="p-3 rounded-xl bg-slate-50 border border-slate-200 flex items-center justify-between gap-2">
              <span className="font-bold text-slate-700">Amount ($ USD)</span>
              <input
                type="number"
                step="0.5"
                min="0"
                disabled={!isSuperAdmin}
                value={autoCredit.amountUSD}
                onChange={(e) =>
                  setAutoCredit({ ...autoCredit, amountUSD: Math.max(0, parseFloat(e.target.value) || 0) })
                }
                className="w-24 px-2 py-1 rounded-lg bg-white border border-slate-300 font-mono font-bold text-right"
              />
            </div>
            <div className="sm:col-span-2 p-3 rounded-xl bg-slate-50 border border-slate-200 space-y-2">
              <div className="font-bold text-slate-700">Destination Balance Type</div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                <button
                  type="button"
                  disabled={!isSuperAdmin}
                  onClick={() => setAutoCredit({ ...autoCredit, walletType: 'CREDIT' })}
                  className={`p-2.5 rounded-xl border text-left transition-all cursor-pointer ${
                    autoCredit.walletType === 'CREDIT'
                      ? 'bg-slate-900 text-white border-slate-900'
                      : 'bg-white text-slate-700 border-slate-200 hover:bg-slate-100'
                  }`}
                >
                  <div className="font-extrabold text-xs">Credit Balance (Packages Only)</div>
                  <div className={`text-[10px] mt-0.5 ${autoCredit.walletType === 'CREDIT' ? 'text-slate-300' : 'text-slate-500'}`}>
                    Usable for package purchases &amp; upgrades · Not withdrawable
                  </div>
                </button>
                <button
                  type="button"
                  disabled={!isSuperAdmin}
                  onClick={() => setAutoCredit({ ...autoCredit, walletType: 'BONUS' })}
                  className={`p-2.5 rounded-xl border text-left transition-all cursor-pointer ${
                    autoCredit.walletType === 'BONUS'
                      ? 'bg-emerald-600 text-white border-emerald-600'
                      : 'bg-white text-slate-700 border-slate-200 hover:bg-slate-100'
                  }`}
                >
                  <div className="font-extrabold text-xs">Bonus Balance (Withdrawable)</div>
                  <div className={`text-[10px] mt-0.5 ${autoCredit.walletType === 'BONUS' ? 'text-emerald-100' : 'text-slate-500'}`}>
                    Added to withdrawable Bonus balance · Member can withdraw
                  </div>
                </button>
              </div>
            </div>
          </div>
        </div>

        {/* Item #28: Automatic Chat Removal Settings */}
        <div className="p-6 rounded-2xl bg-white border border-slate-200 space-y-4">
          <div className="flex items-center justify-between gap-2">
            <div>
              <h3 className="text-sm font-bold text-slate-900 flex items-center gap-2">
                <MessageSquare className="w-4 h-4 text-orange-600" />
                Automatic Chat Cleanup Retention
              </h3>
              <p className="text-[11px] text-slate-500 mt-0.5">
                Controls how long resolved/inactive chats stay visible to members (hours) vs archived in Admin (days).
              </p>
            </div>
            <button
              type="button"
              onClick={handleSaveChatRetention}
              disabled={savingRetention}
              className="btn-primary !h-8 !px-3 shrink-0"
            >
              {savingRetention ? 'Saving…' : 'Save'}
            </button>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
            <div className="p-3 rounded-xl bg-slate-50 border border-slate-200 flex items-center justify-between gap-2">
              <span className="font-bold text-slate-700">Member Side (Hours)</span>
              <input
                type="number"
                min="1"
                max="720"
                value={chatRetention.memberHours}
                onChange={(e) =>
                  setChatRetention({ ...chatRetention, memberHours: Math.max(1, parseInt(e.target.value, 10) || 24) })
                }
                className="w-20 px-2 py-1 rounded-lg bg-white border border-slate-300 font-mono font-bold text-center"
              />
            </div>
            <div className="p-3 rounded-xl bg-slate-50 border border-slate-200 flex items-center justify-between gap-2">
              <span className="font-bold text-slate-700">Admin Archive (Days)</span>
              <input
                type="number"
                min="1"
                max="365"
                value={chatRetention.adminDays}
                onChange={(e) =>
                  setChatRetention({ ...chatRetention, adminDays: Math.max(1, parseInt(e.target.value, 10) || 7) })
                }
                className="w-20 px-2 py-1 rounded-lg bg-white border border-slate-300 font-mono font-bold text-center"
              />
            </div>
          </div>
        </div>

        {/* Item #32: Community Buttons Manager (2–5 Links shown right after Video Ads on Member Home) */}
        <div className="p-6 rounded-2xl bg-white border border-slate-200 space-y-4">
          <div className="flex items-center justify-between gap-2">
            <div>
              <h3 className="text-sm font-bold text-slate-900 flex items-center gap-2">
                <Globe className="w-4 h-4 text-orange-600" />
                Member Home Community Buttons (2–5 Links)
              </h3>
              <p className="text-[11px] text-slate-500 mt-0.5">
                Shown right after the Video Ads section on Member Home. Only enabled buttons with a URL appear.
              </p>
            </div>
            <div className="flex items-center gap-1.5 shrink-0">
              {communityButtons.length < 5 && (
                <button
                  type="button"
                  onClick={() =>
                    setCommunityButtons((prev) => [
                      ...prev,
                      { id: `btn_${Date.now()}`, name: 'New Channel', url: '', icon: 'globe', enabled: true },
                    ])
                  }
                  className="btn-secondary !h-8 !px-2.5"
                >
                  + Add
                </button>
              )}
              <button
                type="button"
                onClick={handleSaveCommunityButtons}
                disabled={savingCommunity}
                className="btn-primary !h-8 !px-3"
              >
                {savingCommunity ? 'Saving…' : 'Save'}
              </button>
            </div>
          </div>
          <div className="space-y-2 text-xs">
            {communityButtons.map((btn, idx) => (
              <div key={btn.id || idx} className="p-3 rounded-xl bg-slate-50 border border-slate-200 space-y-2">
                <div className="grid grid-cols-12 gap-2 items-center">
                  <input
                    value={btn.name}
                    onChange={(e) => {
                      const next = [...communityButtons];
                      next[idx] = { ...next[idx], name: e.target.value };
                      setCommunityButtons(next);
                    }}
                    placeholder="Button label (e.g. WhatsApp Community)"
                    className="col-span-5 px-2.5 py-1.5 rounded-lg bg-white border border-slate-200 font-bold"
                  />
                  <select
                    value={btn.icon || 'globe'}
                    onChange={(e) => {
                      const next = [...communityButtons];
                      next[idx] = { ...next[idx], icon: e.target.value };
                      setCommunityButtons(next);
                    }}
                    className="col-span-3 px-2 py-1.5 rounded-lg bg-white border border-slate-200"
                  >
                    <option value="whatsapp">WhatsApp</option>
                    <option value="telegram">Telegram</option>
                    <option value="channel">Channel</option>
                    <option value="globe">Website / Social</option>
                  </select>
                  <label className="col-span-3 flex items-center gap-1.5 font-bold text-slate-600 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={Boolean(btn.enabled)}
                      onChange={(e) => {
                        const next = [...communityButtons];
                        next[idx] = { ...next[idx], enabled: e.target.checked };
                        setCommunityButtons(next);
                      }}
                    />
                    <span>On</span>
                  </label>
                  <button
                    type="button"
                    onClick={() => setCommunityButtons((prev) => prev.filter((_, i) => i !== idx))}
                    className="col-span-1 text-rose-600 hover:text-rose-700 flex justify-center cursor-pointer"
                    title="Remove button"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </div>
                <input
                  value={btn.url}
                  onChange={(e) => {
                    const next = [...communityButtons];
                    next[idx] = { ...next[idx], url: e.target.value };
                    setCommunityButtons(next);
                  }}
                  placeholder="https://chat.whatsapp.com/... or https://t.me/..."
                  className="w-full px-2.5 py-1.5 rounded-lg bg-white border border-slate-200 font-mono text-[11px]"
                />
              </div>
            ))}
          </div>
        </div>

        {/* Item #23c: Change Own Admin / Super Admin Password */}
        <form onSubmit={handleChangeOwnPassword} className="p-6 rounded-2xl bg-white border border-slate-200 space-y-3 text-xs">
          <h3 className="text-sm font-bold text-slate-900 flex items-center gap-2">
            <KeyRound className="w-4 h-4 text-orange-600" />
            Change My Account Password
          </h3>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
            <input
              type="password"
              value={ownCurrentPw}
              onChange={(e) => setOwnCurrentPw(e.target.value)}
              placeholder="Current password"
              required
              className="px-3 py-2 rounded-xl bg-slate-50 border border-slate-200"
            />
            <input
              type="password"
              value={ownNewPw}
              onChange={(e) => setOwnNewPw(e.target.value)}
              placeholder="New password (min 8 chars)"
              minLength={8}
              required
              className="px-3 py-2 rounded-xl bg-slate-50 border border-slate-200"
            />
          </div>
          <button type="submit" disabled={savingOwnPw} className="btn-primary !h-9">
            {savingOwnPw ? 'Updating…' : 'Update My Password'}
          </button>
        </form>

        {/* Notification Settings */}
        <div className="p-6 rounded-2xl bg-white border border-slate-200 space-y-4">
          <div className="flex items-center justify-between">
            <h3 className="text-sm font-bold text-slate-900 flex items-center gap-2">
              <Bell className="w-4 h-4 text-orange-600" />
              In-App Notification Triggers
            </h3>
            <button
              type="button"
              onClick={saveNotif}
              disabled={savingNotif}
              className="btn-primary !h-8 !px-3"
            >
              {savingNotif ? 'Saving...' : 'Save Triggers'}
            </button>
          </div>

          <div className="space-y-2.5 text-xs">
            {[
              ['depositApproved', 'Notify user when Deposit is Approved'],
              ['depositRejected', 'Notify user when Deposit is Rejected (includes reason)'],
              ['withdrawalLifecycle', 'Notify user on Withdrawal Status Updates & Rejection'],
              ['videoCompleted', 'Notify user on Video Completion'],
              ['rewardCredited', 'Notify user on Automatic Video & Wallet Reward Credits'],
              ['referralQualified', 'Notify referrer when Referral Qualifies'],
              ['rankMilestone', 'Notify user when Rank Milestone Bonus Unlocks'],
              ['supportReplies', 'Notify user on Support Agent Replies'],
            ].map(([key, label]) => (
              <label
                key={key}
                className="flex items-center justify-between p-2.5 rounded-xl bg-slate-50 border border-slate-200 cursor-pointer"
              >
                <span className="font-semibold text-slate-700">{label}</span>
                <input
                  type="checkbox"
                  checked={notif[key] !== false}
                  onChange={(e) => setNotif({ ...notif, [key]: e.target.checked })}
                />
              </label>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
};

/* =========================================================================
   7. SUPPORT AGENTS MANAGEMENT PANEL (Inline Remove, Activate/Deactivate, Performance — F5)
   ========================================================================= */
export const AdminSupportAgentsPanel: React.FC<ExtraTabProps> = ({ onSuccess, onError }) => {
  const [agents, setAgents] = useState<any[]>([]);
  const [fullName, setFullName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [creating, setCreating] = useState(false);
  const [confirmRemoveId, setConfirmRemoveId] = useState<string | null>(null);
  const [resetPwAgentId, setResetPwAgentId] = useState<string | null>(null);
  const [resetPwValue, setResetPwValue] = useState('');
  const [busyAgentId, setBusyAgentId] = useState<string | null>(null);

  const load = async () => {
    const res = await api.getSupportAgents();
    if (res.success && Array.isArray(res.data)) setAgents(res.data);
  };

  useEffect(() => {
    load();
  }, []);

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    setCreating(true);
    try {
      const res = await api.createSupportAgent({
        fullName: fullName.trim(),
        email: email.trim(),
        password,
      });
      if (res.success) {
        onSuccess(`Support Agent "${fullName}" created.`);
        setFullName('');
        setEmail('');
        setPassword('');
        load();
      } else {
        onError(res.error?.message || 'Failed to create agent.');
      }
    } finally {
      setCreating(false);
    }
  };

  const handleToggleStatus = async (agent: any) => {
    const nextStatus = agent.status === 'ACTIVE' ? 'SUSPENDED' : 'ACTIVE';
    setBusyAgentId(agent.id);
    try {
      const res = await api.toggleSupportAgentStatus(agent.id, nextStatus);
      if (res.success) {
        onSuccess(`Support Agent "${agent.fullName}" ${nextStatus === 'ACTIVE' ? 'activated' : 'deactivated'}.`);
        load();
      } else {
        onError(res.error?.message || 'Failed to update agent status.');
      }
    } finally {
      setBusyAgentId(null);
    }
  };

  const handleRemoveConfirmed = async (agent: any) => {
    setBusyAgentId(agent.id);
    try {
      const res = await api.deleteSupportAgent(agent.id);
      if (res.success) {
        onSuccess(`Support Agent "${agent.fullName}" removed from Support Roster.`);
        setConfirmRemoveId(null);
        load();
      } else {
        onError(res.error?.message || 'Failed to remove agent.');
      }
    } finally {
      setBusyAgentId(null);
    }
  };

  const handleResetPassword = async (agent: any) => {
    if (resetPwValue.trim().length < 8) {
      onError('New password must be at least 8 characters.');
      return;
    }
    setBusyAgentId(agent.id);
    try {
      const res = await api.resetSupportAgentPassword(agent.id, resetPwValue.trim());
      if (res.success) {
        onSuccess(`Password updated for Support Agent "${agent.fullName}".`);
        setResetPwAgentId(null);
        setResetPwValue('');
      } else {
        onError(res.error?.message || 'Failed to reset agent password.');
      }
    } finally {
      setBusyAgentId(null);
    }
  };

  const onlineAgentsCount = agents.filter((a) => Boolean(a.isOnline)).length;

  return (
    <div className="p-5 rounded-2xl bg-white border border-slate-200 space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h3 className="text-sm font-bold text-slate-900 flex items-center gap-2">
          <Headphones className="w-4 h-4 text-orange-600" />
          Support Agents Roster &amp; Performance ({agents.length} / 10 Max)
        </h3>
        <span className="text-[11px] font-semibold text-emerald-700">
          {onlineAgentsCount} Online •{' '}
          {agents.filter((a) => a.status === 'ACTIVE').length} Active
        </span>
      </div>

      <form onSubmit={handleCreate} className="grid grid-cols-1 sm:grid-cols-4 gap-2.5">
        <input
          value={fullName}
          onChange={(e) => setFullName(e.target.value)}
          placeholder="Agent Full Name"
          required
          className="px-3 py-2 rounded-xl bg-slate-50 border border-slate-200 text-xs"
        />
        <input
          type="email"
          value={email}
          onChange={(e) => setEmail(e.target.value)}
          placeholder="agent@u-ads.com"
          required
          className="px-3 py-2 rounded-xl bg-slate-50 border border-slate-200 text-xs"
        />
        <input
          type="password"
          value={password}
          onChange={(e) => setPassword(e.target.value)}
          placeholder="Password (min 8 chars)"
          minLength={8}
          required
          className="px-3 py-2 rounded-xl bg-slate-50 border border-slate-200 text-xs"
        />
        <button
          type="submit"
          disabled={creating || agents.length >= 10}
          className="btn-primary !h-9"
        >
          {creating ? 'Adding...' : '+ Add Agent'}
        </button>
      </form>

      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3">
        {agents.map((a) => {
          const perf = a.performance || { totalAssigned: 0, activeTickets: 0, resolvedTickets: 0, totalReplies: 0 };
          const isActive = a.status === 'ACTIVE';
          return (
            <div
              key={a.id}
              className="p-3.5 rounded-xl bg-slate-50 border border-slate-200 space-y-2.5 text-xs"
            >
              <div className="flex items-start justify-between gap-2">
                <div className="min-w-0">
                  <div className="font-bold text-slate-900 truncate">{a.fullName}</div>
                  <div className="text-[10px] text-slate-500 truncate">{a.email}</div>
                </div>
                <div className="flex items-center gap-1 shrink-0">
                  <span
                    className={`text-[9px] font-bold px-2 py-0.5 rounded-full ${
                      !isActive
                        ? 'bg-rose-100 text-rose-700'
                        : a.isOnline
                        ? 'bg-emerald-100 text-emerald-800'
                        : a.agentAvailability === 'BUSY'
                        ? 'bg-amber-100 text-amber-800'
                        : 'bg-slate-200 text-slate-600'
                    }`}
                  >
                    {!isActive ? 'INACTIVE' : a.isOnline ? 'ONLINE' : a.agentAvailability === 'BUSY' ? 'BUSY' : 'OFFLINE'}
                  </span>
                </div>
              </div>

              {/* Agent Performance Strip (Assigned, Active, Resolved, Replies, Avg 1st Reply & Avg Resolution) */}
              <div className="grid grid-cols-3 gap-1.5 text-center bg-white rounded-lg p-2 border border-slate-200 text-[10px]">
                <div>
                  <div className="font-black text-slate-800">{perf.totalAssigned}</div>
                  <div className="text-slate-400">Assigned</div>
                </div>
                <div>
                  <div className="font-black text-amber-600">{perf.activeTickets}</div>
                  <div className="text-slate-400">Active</div>
                </div>
                <div>
                  <div className="font-black text-emerald-600">{perf.resolvedTickets}</div>
                  <div className="text-slate-400">Resolved</div>
                </div>
                <div>
                  <div className="font-black text-indigo-600">{perf.totalReplies}</div>
                  <div className="text-slate-400">Replies</div>
                </div>
                <div>
                  <div className="font-black text-purple-700">
                    {perf.avgFirstResponseMinutes !== null && perf.avgFirstResponseMinutes !== undefined
                      ? `${perf.avgFirstResponseMinutes}m`
                      : '—'}
                  </div>
                  <div className="text-slate-400">Avg 1st Reply</div>
                </div>
                <div>
                  <div className="font-black text-teal-700">
                    {perf.avgResolutionMinutes !== null && perf.avgResolutionMinutes !== undefined
                      ? `${perf.avgResolutionMinutes}m`
                      : '—'}
                  </div>
                  <div className="text-slate-400">Avg Resolve</div>
                </div>
              </div>

              {/* Inline Reset Password Form (Round 7 Part 5 #3) */}
              {resetPwAgentId === a.id && (
                <div className="flex items-center gap-1.5 pt-1">
                  <input
                    type="password"
                    value={resetPwValue}
                    onChange={(e) => setResetPwValue(e.target.value)}
                    placeholder="New password (min 8 chars)"
                    className="flex-1 px-2.5 py-1 rounded-lg bg-white border border-slate-300 text-[11px]"
                  />
                  <button
                    type="button"
                    disabled={busyAgentId === a.id}
                    onClick={() => handleResetPassword(a)}
                    className="px-2.5 py-1 rounded-lg bg-emerald-600 text-white text-[10px] font-bold cursor-pointer"
                  >
                    Save
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setResetPwAgentId(null);
                      setResetPwValue('');
                    }}
                    className="px-2 py-1 rounded-lg bg-slate-200 text-slate-700 text-[10px] font-bold cursor-pointer"
                  >
                    Cancel
                  </button>
                </div>
              )}

              {/* Actions: Activate/Deactivate + Reset Password + Reliable Inline Confirm Remove */}
              <div className="flex flex-wrap items-center justify-between gap-1.5 pt-1">
                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    disabled={busyAgentId === a.id}
                    onClick={() => handleToggleStatus(a)}
                    className={`px-2.5 py-1 rounded-lg text-[10px] font-bold flex items-center gap-1 cursor-pointer border ${
                      isActive
                        ? 'bg-amber-50 text-amber-800 border-amber-200 hover:bg-amber-100'
                        : 'bg-emerald-50 text-emerald-800 border-emerald-200 hover:bg-emerald-100'
                    }`}
                  >
                    <Power className="w-3 h-3" />
                    {isActive ? 'Deactivate' : 'Activate'}
                  </button>
                  <button
                    type="button"
                    disabled={busyAgentId === a.id}
                    onClick={() => {
                      setResetPwAgentId(resetPwAgentId === a.id ? null : a.id);
                      setResetPwValue('');
                    }}
                    className="px-2.5 py-1 rounded-lg bg-white hover:bg-slate-100 text-slate-700 border border-slate-200 text-[10px] font-bold cursor-pointer"
                  >
                    Reset Password
                  </button>
                </div>

                {confirmRemoveId === a.id ? (
                  <div className="flex items-center gap-1">
                    <button
                      type="button"
                      disabled={busyAgentId === a.id}
                      onClick={() => handleRemoveConfirmed(a)}
                      className="px-2 py-1 rounded-lg bg-rose-600 text-white text-[10px] font-bold cursor-pointer flex items-center gap-1"
                    >
                      <CheckCircle2 className="w-3 h-3" /> Confirm
                    </button>
                    <button
                      type="button"
                      onClick={() => setConfirmRemoveId(null)}
                      className="px-2 py-1 rounded-lg bg-slate-200 text-slate-700 text-[10px] font-bold cursor-pointer"
                    >
                      Cancel
                    </button>
                  </div>
                ) : (
                  <button
                    type="button"
                    disabled={busyAgentId === a.id}
                    onClick={() => setConfirmRemoveId(a.id)}
                    className="px-2.5 py-1 rounded-lg bg-rose-50 hover:bg-rose-100 text-rose-700 border border-rose-200 text-[10px] font-bold flex items-center gap-1 cursor-pointer"
                  >
                    <Trash2 className="w-3 h-3" /> Remove
                  </button>
                )}
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
};

/* =========================================================================
   8. LIVE ACTIVITY POPUPS MANAGER (PART 2 #6 — 20 PRE-LOADED + FULL CRUD)
   ========================================================================= */
export const AdminLivePopupsTab: React.FC<ExtraTabProps> = ({ onSuccess, onError }) => {
  const [items, setItems] = useState<any[]>([]);
  const [settings, setSettings] = useState({ enabled: true, intervalSeconds: 6, durationSeconds: 5 });
  const [loading, setLoading] = useState(true);
  const [savingSettings, setSavingSettings] = useState(false);

  const [userName, setUserName] = useState('');
  const [eventType, setEventType] = useState('Withdrawal Approved');
  const [amountText, setAmountText] = useState('$50');
  const [timeText, setTimeText] = useState('2 minutes ago');
  const [editingId, setEditingId] = useState<string | null>(null);
  const [savingItem, setSavingItem] = useState(false);

  const loadPopups = async () => {
    setLoading(true);
    try {
      const res = await api.getAdminLivePopups();
      if (res.success && res.data) {
        setItems(res.data.items || []);
        if (res.data.settings) setSettings(res.data.settings);
      }
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadPopups();
  }, []);

  const handleSaveSettings = async () => {
    setSavingSettings(true);
    try {
      const res = await api.updateLivePopupSettings(settings);
      if (res.success) onSuccess('Live popup master settings saved!');
      else onError(res.error?.message || 'Failed to save popup settings.');
    } finally {
      setSavingSettings(false);
    }
  };

  const handleSaveItem = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!eventType.trim() || !amountText.trim() || !timeText.trim()) return;
    setSavingItem(true);
    try {
      const payload = {
        userName: userName.trim() || null,
        eventType: eventType.trim(),
        amountText: amountText.trim(),
        timeText: timeText.trim(),
      };
      const res = editingId
        ? await api.updateLivePopup(editingId, payload)
        : await api.createLivePopup({ ...payload, isActive: true });
      if (res.success) {
        onSuccess(editingId ? 'Popup entry updated.' : 'Popup entry added.');
        setEditingId(null);
        setUserName('');
        setEventType('Withdrawal Approved');
        setAmountText('$50');
        setTimeText('2 minutes ago');
        loadPopups();
      } else {
        onError(res.error?.message || 'Failed to save popup entry.');
      }
    } finally {
      setSavingItem(false);
    }
  };

  const handleToggleItem = async (item: any) => {
    const res = await api.updateLivePopup(item.id, { isActive: !item.isActive });
    if (res.success) {
      loadPopups();
    }
  };

  const handleDeleteItem = async (id: string) => {
    const res = await api.deleteLivePopup(id);
    if (res.success) {
      onSuccess('Popup entry deleted.');
      loadPopups();
    }
  };

  return (
    <div className="space-y-6">
      {/* Master Controls */}
      <div className="p-6 rounded-2xl bg-white border border-slate-200 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="text-lg font-extrabold text-slate-900">
              Live Activity Popups Manager ({items.length} entries)
            </h2>
            <p className="text-xs text-slate-500">
              Controls the smooth bottom-left rising popups shown on the member dashboard. Entries rotate randomly in a loop.
            </p>
          </div>
          <button
            type="button"
            onClick={handleSaveSettings}
            disabled={savingSettings}
            className="px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-bold flex items-center gap-1.5 cursor-pointer"
          >
            <Save className="w-4 h-4" />
            {savingSettings ? 'Saving…' : 'Save Master Settings'}
          </button>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 text-xs">
          <label className="p-3.5 rounded-xl bg-slate-50 border border-slate-200 flex items-center justify-between cursor-pointer">
            <span className="font-bold text-slate-800">Master On / Off Switch</span>
            <input
              type="checkbox"
              checked={settings.enabled}
              onChange={(e) => setSettings({ ...settings, enabled: e.target.checked })}
              className="w-4 h-4"
            />
          </label>
          <div className="p-3.5 rounded-xl bg-slate-50 border border-slate-200 flex items-center justify-between gap-2">
            <span className="font-bold text-slate-700">Interval (seconds)</span>
            <input
              type="number"
              min="1"
              max="60"
              value={settings.intervalSeconds}
              onChange={(e) => {
                const n = parseInt(e.target.value, 10);
                setSettings({ ...settings, intervalSeconds: Number.isNaN(n) ? 1 : Math.max(1, n) });
              }}
              className="w-20 px-2 py-1 rounded-lg bg-white border border-slate-300 font-mono font-bold text-center"
            />
          </div>
          <div className="p-3.5 rounded-xl bg-slate-50 border border-slate-200 flex items-center justify-between gap-2">
            <span className="font-bold text-slate-700">Display Duration (sec)</span>
            <input
              type="number"
              min="1"
              max="20"
              value={settings.durationSeconds}
              onChange={(e) => {
                const n = parseInt(e.target.value, 10);
                setSettings({ ...settings, durationSeconds: Number.isNaN(n) ? 1 : Math.max(1, n) });
              }}
              className="w-20 px-2 py-1 rounded-lg bg-white border border-slate-300 font-mono font-bold text-center"
            />
          </div>
        </div>
      </div>

      {/* Add / Edit Entry Form (S4: Supports Custom User Name) */}
      <form onSubmit={handleSaveItem} className="p-5 rounded-2xl bg-white border border-slate-200 grid grid-cols-1 sm:grid-cols-5 gap-3 text-xs">
        <input
          value={userName}
          onChange={(e) => setUserName(e.target.value)}
          placeholder="Member Name (e.g. Ahmad)"
          className="px-3 py-2 rounded-xl bg-slate-50 border border-slate-200 font-semibold"
        />
        <input
          value={eventType}
          onChange={(e) => setEventType(e.target.value)}
          placeholder="Type (e.g. Withdrawal Approved)"
          required
          className="px-3 py-2 rounded-xl bg-slate-50 border border-slate-200 font-semibold"
        />
        <input
          value={amountText}
          onChange={(e) => setAmountText(e.target.value)}
          placeholder="Amount (e.g. $50)"
          required
          className="px-3 py-2 rounded-xl bg-slate-50 border border-slate-200 font-mono font-bold"
        />
        <input
          value={timeText}
          onChange={(e) => setTimeText(e.target.value)}
          placeholder="Time text (e.g. 2 minutes ago)"
          required
          className="px-3 py-2 rounded-xl bg-slate-50 border border-slate-200"
        />
        <div className="flex gap-2">
          <button
            type="submit"
            disabled={savingItem}
            className="flex-1 px-4 py-2 rounded-xl bg-orange-600 hover:bg-orange-500 text-white font-bold cursor-pointer"
          >
            {savingItem ? 'Saving…' : editingId ? 'Update Entry' : '+ Add Entry'}
          </button>
          {editingId && (
            <button
              type="button"
              onClick={() => {
                setEditingId(null);
                setUserName('');
                setEventType('Withdrawal Approved');
                setAmountText('$50');
                setTimeText('2 minutes ago');
              }}
              className="px-3 py-2 rounded-xl bg-slate-200 text-slate-700 font-bold cursor-pointer"
            >
              Cancel
            </button>
          )}
        </div>
      </form>

      {/* Entries List */}
      <div className="rounded-2xl bg-white border border-slate-200 overflow-hidden">
        {loading ? (
          <div className="p-10 text-center text-xs text-slate-400">Loading live activity popups…</div>
        ) : (
          <div className="divide-y divide-slate-100">
            {items.map((item) => (
              <div key={item.id} className="px-5 py-3 flex flex-wrap items-center justify-between gap-3 text-xs">
                <div className="flex items-center gap-3 min-w-0">
                  <span
                    className={`px-2 py-0.5 rounded-full text-[10px] font-bold border ${
                      item.isActive
                        ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
                        : 'bg-slate-100 text-slate-500 border-slate-200'
                    }`}
                  >
                    {item.isActive ? 'Enabled' : 'Disabled'}
                  </span>
                  <span className="font-bold text-slate-900">
                    {item.userName && (
                      <span className="px-1.5 py-0.5 mr-1.5 rounded bg-slate-100 text-slate-700 border border-slate-200 font-mono text-[10px]">
                        {item.userName}
                      </span>
                    )}
                    {item.eventType} — <span className="text-orange-600">{item.amountText}</span> —{' '}
                    <span className="text-slate-500 font-normal">{item.timeText}</span>
                  </span>
                </div>
                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    onClick={() => handleToggleItem(item)}
                    className="px-2.5 py-1 rounded-lg bg-slate-100 hover:bg-slate-200 text-slate-700 font-bold text-[11px] cursor-pointer"
                  >
                    {item.isActive ? 'Disable' : 'Enable'}
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setEditingId(item.id);
                      setUserName(item.userName || '');
                      setEventType(item.eventType);
                      setAmountText(item.amountText);
                      setTimeText(item.timeText);
                    }}
                    className="px-2.5 py-1 rounded-lg bg-orange-50 hover:bg-orange-100 text-orange-700 font-bold text-[11px] cursor-pointer"
                  >
                    Edit
                  </button>
                  <button
                    type="button"
                    onClick={() => handleDeleteItem(item.id)}
                    className="px-2.5 py-1 rounded-lg bg-rose-50 hover:bg-rose-100 text-rose-700 font-bold text-[11px] cursor-pointer"
                  >
                    Delete
                  </button>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
};

/* =========================================================================
   9. AI SUPPORT BOT TRAINER PANEL (Item #29)
   ========================================================================= */
export const AdminBotKnowledgePanel: React.FC<ExtraTabProps> = ({ onSuccess, onError }) => {
  const [entries, setEntries] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [title, setTitle] = useState('');
  const [keywords, setKeywords] = useState('');
  const [answer, setAnswer] = useState('');
  const [isActive, setIsActive] = useState(true);
  const [saving, setSaving] = useState(false);

  const load = async () => {
    setLoading(true);
    try {
      const res = await api.getBotKnowledge();
      if (res.success && Array.isArray(res.data)) setEntries(res.data);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    load();
  }, []);

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!title.trim() || !answer.trim()) return;
    setSaving(true);
    try {
      const payload = {
        title: title.trim(),
        keywords: keywords.trim(),
        answer: answer.trim(),
        isActive,
      };
      const res = editingId
        ? await api.updateBotKnowledge(editingId, payload)
        : await api.createBotKnowledge(payload);
      if (res.success) {
        onSuccess(editingId ? 'AI Bot Q&A updated.' : 'AI Bot Q&A added & live immediately!');
        setEditingId(null);
        setTitle('');
        setKeywords('');
        setAnswer('');
        setIsActive(true);
        load();
      } else {
        onError(res.error?.message || 'Failed to save bot knowledge.');
      }
    } finally {
      setSaving(false);
    }
  };

  const handleDelete = async (id: string) => {
    const res = await api.deleteBotKnowledge(id);
    if (res.success) {
      onSuccess('AI Bot Q&A deleted.');
      load();
    } else {
      onError(res.error?.message || 'Failed to delete entry.');
    }
  };

  return (
    <div className="space-y-5">
      <form onSubmit={handleSave} className="p-5 rounded-2xl bg-white border border-slate-200 space-y-3 text-xs">
        <div className="flex items-center justify-between gap-2">
          <h3 className="text-sm font-extrabold text-slate-900 flex items-center gap-2">
            <Bot className="w-4 h-4 text-orange-600" />
            {editingId ? 'Edit AI Bot Knowledge Entry' : 'Train Support AI Bot — Add Custom Q&A'}
          </h3>
          {editingId && (
            <button
              type="button"
              onClick={() => {
                setEditingId(null);
                setTitle('');
                setKeywords('');
                setAnswer('');
                setIsActive(true);
              }}
              className="btn-secondary !h-8 !px-3"
            >
              Cancel Edit
            </button>
          )}
        </div>
        <p className="text-[11px] text-slate-500">
          The AI Support Bot checks these custom Admin answers FIRST whenever a customer sends a message. Separate trigger keywords with commas.
        </p>
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <div>
            <label className="block font-bold text-slate-700 mb-1">Topic / Question Title *</label>
            <input
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              required
              placeholder="e.g. Meezan Bank Deposit Timing"
              className="w-full px-3 py-2 rounded-xl bg-slate-50 border border-slate-200"
            />
          </div>
          <div>
            <label className="block font-bold text-slate-700 mb-1">Trigger Keywords (comma-separated) *</label>
            <input
              value={keywords}
              onChange={(e) => setKeywords(e.target.value)}
              required
              placeholder="e.g. meezan, pkr, pakistan bank, local deposit"
              className="w-full px-3 py-2 rounded-xl bg-slate-50 border border-slate-200"
            />
          </div>
        </div>
        <div>
          <label className="block font-bold text-slate-700 mb-1">Bot Answer *</label>
          <textarea
            rows={3}
            value={answer}
            onChange={(e) => setAnswer(e.target.value)}
            required
            placeholder="Write the exact helpful answer the AI Support Bot should reply with..."
            className="w-full px-3 py-2 rounded-xl bg-slate-50 border border-slate-200"
          />
        </div>
        <div className="flex items-center justify-between">
          <label className="flex items-center gap-2 font-semibold text-slate-700 cursor-pointer">
            <input type="checkbox" checked={isActive} onChange={(e) => setIsActive(e.target.checked)} />
            Active &amp; Used by Support Bot
          </label>
          <button type="submit" disabled={saving} className="btn-primary !h-9">
            <Save className="w-3.5 h-3.5" />
            <span>{saving ? 'Saving…' : editingId ? 'Update Q&A' : 'Add to Bot Brain'}</span>
          </button>
        </div>
      </form>

      <div className="rounded-2xl bg-white border border-slate-200 overflow-hidden">
        <div className="px-5 py-3 border-b border-slate-100 text-xs font-extrabold text-slate-900">
          Trained AI Bot Knowledge ({entries.length})
        </div>
        {loading ? (
          <div className="p-8 text-center text-xs text-slate-400">Loading bot knowledge…</div>
        ) : entries.length === 0 ? (
          <div className="p-8 text-center text-xs text-slate-500">
            No custom Q&amp;As added yet. Add your first training entry above!
          </div>
        ) : (
          <div className="divide-y divide-slate-100">
            {entries.map((item) => (
              <div key={item.id} className="p-4 flex flex-col sm:flex-row sm:items-start justify-between gap-3 text-xs">
                <div className="space-y-1 min-w-0">
                  <div className="flex items-center gap-2">
                    <span className="font-extrabold text-slate-900">{item.title}</span>
                    <span
                      className={`text-[10px] font-bold px-2 py-0.5 rounded-full border ${
                        item.isActive ? 'status-success-pill' : 'status-neutral-pill'
                      }`}
                    >
                      {item.isActive ? 'Active' : 'Paused'}
                    </span>
                  </div>
                  <div className="text-[11px] font-mono text-orange-700">Keywords: {item.keywords}</div>
                  <p className="text-slate-600 whitespace-pre-wrap">{item.answer}</p>
                </div>
                <div className="flex items-center gap-1.5 shrink-0">
                  <button
                    type="button"
                    onClick={() => {
                      setEditingId(item.id);
                      setTitle(item.title);
                      setKeywords(item.keywords);
                      setAnswer(item.answer);
                      setIsActive(Boolean(item.isActive));
                    }}
                    className="btn-secondary !h-8 !px-2.5"
                  >
                    Edit
                  </button>
                  <button
                    type="button"
                    onClick={() => handleDelete(item.id)}
                    className="px-2.5 h-8 rounded-lg bg-rose-50 hover:bg-rose-100 text-rose-700 font-bold text-[11px] cursor-pointer"
                  >
                    Delete
                  </button>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
};

/* =========================================================================
   10. CUSTOMER QUESTIONS LOG PANEL (Item #30 — Customer Questions ONLY + Username)
   ========================================================================= */
export const AdminCustomerQuestionsPanel: React.FC = () => {
  const [questions, setQuestions] = useState<any[]>([]);
  const [search, setSearch] = useState('');
  const [loading, setLoading] = useState(true);

  const load = async (q?: string) => {
    setLoading(true);
    try {
      const res = await api.getCustomerQuestions(q || undefined);
      if (res.success && res.data) {
        const list = Array.isArray(res.data) ? res.data : (res.data as any).items || [];
        setQuestions(list);
      }
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    load();
  }, []);

  return (
    <div className="rounded-2xl bg-white border border-slate-200 overflow-hidden space-y-0">
      <div className="p-4 border-b border-slate-100 flex flex-wrap items-center justify-between gap-3">
        <div>
          <h3 className="text-sm font-extrabold text-slate-900 flex items-center gap-2">
            <MessageSquare className="w-4 h-4 text-orange-600" />
            Customer Questions Feed ({questions.length})
          </h3>
          <p className="text-[11px] text-slate-500">
            Clean log of ONLY customer questions with username &amp; timestamp — use this to spot frequent questions and train the AI Bot.
          </p>
        </div>
        <form
          onSubmit={(e) => {
            e.preventDefault();
            load(search.trim());
          }}
          className="flex items-center gap-2"
        >
          <input
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search question or username..."
            className="h-9 px-3 rounded-xl bg-slate-50 border border-slate-200 text-xs w-56"
          />
          <button type="submit" className="btn-secondary !h-9 !px-3">
            <Search className="w-3.5 h-3.5" /> Search
          </button>
        </form>
      </div>

      {loading ? (
        <div className="p-8 text-center text-xs text-slate-400">Loading customer questions…</div>
      ) : questions.length === 0 ? (
        <div className="p-8 text-center text-xs text-slate-500">No customer questions recorded yet.</div>
      ) : (
        <div className="overflow-x-auto max-h-[520px] overflow-y-auto">
          <table className="w-full text-left text-xs">
            <thead className="bg-slate-50 text-[10px] uppercase text-slate-500 border-b border-slate-200 sticky top-0">
              <tr>
                <th className="py-2.5 px-4">Customer</th>
                <th className="py-2.5 px-4">Question Asked</th>
                <th className="py-2.5 px-4 text-right">Asked At</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {questions.map((q) => (
                <tr key={q.id} className="hover:bg-slate-50">
                  <td className="py-3 px-4 font-bold text-slate-900 whitespace-nowrap">
                    {q.username || q.userName || 'Guest Member'}
                    {q.userEmail && (
                      <div className="text-[10px] font-normal text-slate-400">{q.userEmail}</div>
                    )}
                  </td>
                  <td className="py-3 px-4 text-slate-700">{q.question}</td>
                  <td className="py-3 px-4 text-right text-[10px] text-slate-400 whitespace-nowrap">
                    {new Date(q.createdAt).toLocaleString()}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
};
