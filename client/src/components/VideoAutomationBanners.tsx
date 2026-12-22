import React, { useEffect, useState, useCallback } from 'react';
import api from '../services/api.js';
import { useAuth } from '../context/AuthContext.js';
import { useToast } from './ToastProvider.js';
import { Zap, AlertTriangle, CheckCircle2, Users, Loader2, Sparkles, Copy, Check, ArrowUpCircle } from 'lucide-react';

interface VideoAutomationBannersProps {
  onCollected?: () => void;
  navigate?: (route: string) => void;
}

export const VideoAutomationBanners: React.FC<VideoAutomationBannersProps> = ({
  onCollected,
  navigate,
}) => {
  const { refreshWallet } = useAuth();
  const { showToast } = useToast();
  const [collectorStatus, setCollectorStatus] = useState<{
    globalEnabled: boolean;
    hasActivePackage?: boolean;
    userEnabled: boolean;
    lastCollectedCycle: string | null;
  } | null>(null);
  const [toggling, setToggling] = useState(false);
  const [taskEval, setTaskEval] = useState<any>(null);
  const [downgradeTask, setDowngradeTask] = useState<any>(null);
  const [copiedTaskLink, setCopiedTaskLink] = useState(false);

  const loadStatus = useCallback(async () => {
    try {
      const [colRes, taskRes, dtRes] = await Promise.all([
        api.getMyAutoCollectorStatus().catch(() => null),
        api.getMyRewardTaskStatus().catch(() => null),
        api.getMyDowngradeTaskStatus().catch(() => null),
      ]);
      if (colRes?.success && colRes.data) setCollectorStatus(colRes.data);
      if (taskRes?.success && taskRes.data) setTaskEval(taskRes.data);
      if (dtRes?.success) setDowngradeTask(dtRes.data || null);
    } catch {}
  }, []);

  useEffect(() => {
    loadStatus();
  }, [loadStatus]);

  const handleToggleCollector = async () => {
    if (!collectorStatus?.globalEnabled || toggling) return;
    if (collectorStatus.hasActivePackage === false && !collectorStatus.userEnabled) {
      showToast('Please activate a package first to use Auto $$ Collector.', 'error');
      navigate?.('packages');
      return;
    }
    const next = !collectorStatus.userEnabled;
    setToggling(true);
    try {
      const res = await api.setMyAutoCollector(next);
      if (res.success && res.data) {
        setCollectorStatus({
          globalEnabled: Boolean(res.data.globalEnabled),
          hasActivePackage: true,
          userEnabled: Boolean(res.data.userEnabled),
          lastCollectedCycle: res.data.lastCollectedCycle || null,
        });
        if (next) {
          const collected = res.data.collectedNow;
          if (collected && collected.collectedCount > 0) {
            showToast(
              `Auto $$ Collector Activated! +$${(collected.totalCreditedCents / 100).toFixed(2)} USD credited (${collected.collectedCount} ads).`,
              'success'
            );
          } else {
            showToast('Auto $$ Collector Activated! Your daily video ad rewards will now credit automatically.', 'success');
          }
          await refreshWallet();
          onCollected?.();
        } else {
          showToast('Auto $$ Collector turned OFF.', 'info');
        }
      } else {
        showToast(res.error?.message || 'Failed to update Auto $$ Collector.', 'error');
      }
    } catch (err: any) {
      showToast(err?.message || 'Failed to update Auto $$ Collector.', 'error');
    } finally {
      setToggling(false);
    }
  };

  const showCollector = Boolean(collectorStatus?.globalEnabled);
  const showTaskBanner = Boolean(taskEval && (taskEval.isReduced || (taskEval.taskProgress?.enabled && !taskEval.taskCompleted)));
  const showDowngradeTask = Boolean(downgradeTask && downgradeTask.status === 'ACTIVE');

  if (!showCollector && !showTaskBanner && !showDowngradeTask) return null;

  return (
    <div className="space-y-3">
      {/* Auto $$ Collector Toggle — ONLY shown when Super Admin enables it globally */}
      {showCollector && (
        <div className="rounded-2xl border border-orange-200 bg-gradient-to-r from-orange-50 via-amber-50/70 to-white p-4 shadow-2xs flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="flex items-start gap-3">
            <div
              className={`w-10 h-10 rounded-xl flex items-center justify-center shrink-0 ${
                collectorStatus?.userEnabled
                  ? 'bg-emerald-600 text-white shadow-sm'
                  : 'bg-orange-600 text-white shadow-sm'
              }`}
            >
              <Zap className="w-5 h-5" />
            </div>
            <div>
              <div className="flex items-center gap-2 flex-wrap">
                <h3 className="text-sm font-extrabold text-slate-900">Auto $$ Collector</h3>
                <span
                  className={`text-[10px] font-bold px-2 py-0.5 rounded-full uppercase tracking-wider ${
                    collectorStatus?.userEnabled
                      ? 'bg-emerald-100 text-emerald-800 border border-emerald-200'
                      : 'bg-slate-100 text-slate-600 border border-slate-200'
                  }`}
                >
                  {collectorStatus?.userEnabled ? 'ACTIVE' : 'OFF'}
                </span>
              </div>
              <p className="text-xs text-slate-600 mt-0.5 leading-relaxed">
                {collectorStatus?.userEnabled
                  ? 'Active! Your daily unlocked video ad rewards are automatically collected and credited to your account every day without watching.'
                  : 'Turn ON to automatically collect your daily video ad rewards into your account every day without watching videos.'}
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={handleToggleCollector}
            disabled={toggling}
            className={`shrink-0 inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl text-xs font-extrabold transition-all cursor-pointer ${
              collectorStatus?.hasActivePackage === false
                ? 'bg-slate-200 hover:bg-slate-300 text-slate-700'
                : collectorStatus?.userEnabled
                ? 'bg-emerald-600 hover:bg-emerald-700 text-white shadow-sm'
                : 'bg-orange-600 hover:bg-orange-700 text-white shadow-sm'
            }`}
          >
            {toggling ? (
              <Loader2 className="w-4 h-4 animate-spin" />
            ) : collectorStatus?.userEnabled ? (
              <CheckCircle2 className="w-4 h-4" />
            ) : (
              <Sparkles className="w-4 h-4" />
            )}
            {collectorStatus?.hasActivePackage === false
              ? 'Activate Package First'
              : collectorStatus?.userEnabled
              ? 'Auto Collector: ON'
              : 'Activate Auto $$ Collector'}
          </button>
        </div>
      )}

      {/* Package Downgrade Recovery Task Banner (Own Referral Code OR Auto-Generated Task Referral Code) */}
      {showDowngradeTask && downgradeTask && (() => {
        const shareUrl = `${typeof window !== 'undefined' ? window.location.origin : 'https://u-ads.com'}/signup?ref=${encodeURIComponent(downgradeTask.taskReferralCode || '')}`;
        return (
          <div className="rounded-2xl border-2 border-indigo-300 bg-gradient-to-r from-indigo-50 via-white to-orange-50/40 p-4 shadow-xs space-y-3">
            <div className="flex items-start gap-2.5">
              <div className="w-9 h-9 rounded-xl bg-indigo-600 text-white flex items-center justify-center shrink-0 mt-0.5">
                <ArrowUpCircle className="w-5 h-5" />
              </div>
              <div className="min-w-0 flex-1">
                <div className="flex flex-wrap items-center gap-2">
                  <h4 className="text-sm font-extrabold text-indigo-950">
                    Restore Your {downgradeTask.restorePackageName} Plan Automatically
                  </h4>
                  <span className="text-[10px] font-extrabold px-2 py-0.5 rounded-full bg-indigo-100 text-indigo-800 border border-indigo-200">
                    RECOVERY TASK
                  </span>
                </div>
                <p className="text-xs text-slate-700 mt-0.5 leading-relaxed">
                  {downgradeTask.customMessage}
                </p>
              </div>
            </div>

            {Array.isArray(downgradeTask.slots) && downgradeTask.slots.length > 0 && (
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                {downgradeTask.slots.map((slot: any, idx: number) => (
                  <div
                    key={idx}
                    className={`flex items-center justify-between px-3 py-2 rounded-xl border text-xs ${
                      slot.met ? 'bg-emerald-50 border-emerald-200' : 'bg-white border-indigo-200'
                    }`}
                  >
                    <span className="font-bold text-slate-800">
                      {slot.required} × {slot.packageName} (${(slot.priceCents / 100).toFixed(0)})
                    </span>
                    <span className={`font-extrabold tabular-nums ${slot.met ? 'text-emerald-700' : 'text-indigo-700'}`}>
                      {slot.completed} / {slot.required} {slot.met ? '✓' : ''}
                    </span>
                  </div>
                ))}
              </div>
            )}

            <div className="p-2.5 rounded-xl bg-white border border-indigo-200 flex flex-wrap items-center justify-between gap-2 text-xs">
              <div className="min-w-0 flex-1">
                <div className="text-[10px] font-bold uppercase text-indigo-600">
                  {downgradeTask.codeMode === 'TASK_CODE' ? 'Assigned Task Referral Link' : 'Your Referral Link'} (Code: {downgradeTask.taskReferralCode})
                </div>
                <div className="font-mono text-[11px] font-semibold text-slate-800 truncate">{shareUrl}</div>
              </div>
              <button
                type="button"
                onClick={() => {
                  navigator.clipboard.writeText(shareUrl);
                  setCopiedTaskLink(true);
                  showToast('Recovery task referral link copied!', 'success');
                  setTimeout(() => setCopiedTaskLink(false), 1800);
                }}
                className="shrink-0 px-3 py-1.5 rounded-lg bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer"
              >
                {copiedTaskLink ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
                {copiedTaskLink ? 'Copied' : 'Copy Link'}
              </button>
            </div>
          </div>
        );
      })()}

      {/* Reward Reduction & Referral Recovery Task Banner */}
      {showTaskBanner && taskEval && (
        <div className="rounded-2xl border border-amber-300 bg-amber-50/90 p-4 shadow-2xs space-y-2.5">
          <div className="flex items-start justify-between gap-3">
            <div className="flex items-start gap-2.5">
              <div className="w-9 h-9 rounded-xl bg-amber-500 text-white flex items-center justify-center shrink-0 mt-0.5">
                <AlertTriangle className="w-4 h-4" />
              </div>
              <div>
                <h4 className="text-sm font-extrabold text-amber-950">
                  {taskEval.isReduced
                    ? 'Daily Video Reward Rate Adjusted'
                    : 'Referral Task Assigned to Keep Full Daily Reward'}
                </h4>
                <p className="text-xs text-amber-900 mt-0.5 leading-relaxed">
                  {taskEval.taskProgress?.message ||
                    (taskEval.isReduced
                      ? 'Your daily video ad reward rate has been adjusted. Complete the referral target below to restore your full daily reward rate and earn referral bonuses.'
                      : `Complete your referral target within ${taskEval.daysRemaining} day(s) to keep your full daily video ad reward.`)}
                </p>
              </div>
            </div>
            {navigate && (
              <button
                type="button"
                onClick={() => navigate('referrals')}
                className="shrink-0 px-3 py-1.5 rounded-lg bg-amber-600 hover:bg-amber-700 text-white text-xs font-bold inline-flex items-center gap-1.5"
              >
                <Users className="w-3.5 h-3.5" />
                Invite Now
              </button>
            )}
          </div>

          {taskEval.taskProgress?.enabled && (
            <div className="bg-white/90 border border-amber-200 rounded-xl p-3 flex flex-wrap items-center justify-between gap-2">
              <div className="text-xs font-bold text-slate-800">
                Required Target:{' '}
                <span className="text-orange-600">
                  {taskEval.taskProgress.required} Referral{taskEval.taskProgress.required === 1 ? '' : 's'}
                </span>
                {taskEval.taskProgress.minPackageUSD > 0 && (
                  <span> with ${taskEval.taskProgress.minPackageUSD}+ Package</span>
                )}
              </div>
              <div className="flex items-center gap-2">
                <div className="w-28 h-2 rounded-full bg-amber-100 overflow-hidden">
                  <div
                    className="h-full bg-orange-500 rounded-full transition-all"
                    style={{
                      width: `${Math.min(
                        100,
                        Math.round(
                          (taskEval.taskProgress.completed / Math.max(1, taskEval.taskProgress.required)) * 100
                        )
                      )}%`,
                    }}
                  />
                </div>
                <span className="text-xs font-extrabold text-slate-900 tabular-nums">
                  {taskEval.taskProgress.completed} / {taskEval.taskProgress.required}
                </span>
              </div>
            </div>
          )}
        </div>
      )}
    </div>
  );
};
