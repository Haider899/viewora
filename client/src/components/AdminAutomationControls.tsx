import React, { useEffect, useState } from 'react';
import api from '../services/api.js';
import { Zap, Plus, Trash2, Save, Users, Clock, Target, Loader2, Search } from 'lucide-react';

interface AdminAutomationControlsProps {
  isSuperAdmin: boolean;
  videos: any[];
  onSuccess: (msg: string) => void;
  onError: (msg: string) => void;
}

const DEFAULT_NEW_RULE = () => ({
  id: `rule-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
  name: 'After 12 Days Reward Rule',
  enabled: false,
  targetScope: 'SELECTED_USERS' as 'ALL_EXISTING' | 'ALL_NEW' | 'ALL_BOTH' | 'SELECTED_USERS',
  selectedUserIds: [] as string[],
  afterDays: 12,
  mode: 'FLAT_PACKAGE_PERCENT' as 'FLAT_PACKAGE_PERCENT' | 'PER_VIDEO_PERCENT',
  flatPackagePercent: 2,
  perVideoPercents: {} as Record<string, number>,
  taskEnabled: false,
  taskRequiredReferrals: 3,
  taskMinPackageUSD: 50,
  taskMessage:
    'Bring 3 valid referrals with a $50+ package to earn their referral bonuses and restore your full daily video ads reward. Your daily reward was reduced because the referral target has not been met yet.',
  createdAt: new Date().toISOString(),
});

export const AdminAutomationControls: React.FC<AdminAutomationControlsProps> = ({
  isSuperAdmin,
  videos,
  onSuccess,
  onError,
}) => {
  const [autoCollectorEnabled, setAutoCollectorEnabled] = useState(false);
  const [savingCollector, setSavingCollector] = useState(false);

  const [rules, setRules] = useState<any[]>([]);
  const [savingRules, setSavingRules] = useState(false);
  const [members, setMembers] = useState<any[]>([]);
  const [memberSearch, setMemberSearch] = useState('');
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    if (!isSuperAdmin) {
      setLoading(false);
      return;
    }
    const load = async () => {
      try {
        const [colRes, rulesRes, usersRes] = await Promise.all([
          api.adminGetAutoCollectorConfig().catch(() => null),
          api.adminGetRewardDecayRules().catch(() => null),
          api.getAdminUsers({ page: 1 }).catch(() => null),
        ]);
        if (colRes?.success && colRes.data) setAutoCollectorEnabled(Boolean(colRes.data.enabled));
        if (rulesRes?.success && Array.isArray(rulesRes.data)) setRules(rulesRes.data);
        const uList = (usersRes?.data as any)?.users || (Array.isArray(usersRes?.data) ? usersRes.data : []);
        setMembers(uList.filter((u: any) => u.role === 'USER'));
      } finally {
        setLoading(false);
      }
    };
    load();
  }, [isSuperAdmin]);

  if (!isSuperAdmin) return null;

  const handleToggleAutoCollector = async () => {
    setSavingCollector(true);
    try {
      const next = !autoCollectorEnabled;
      const res = await api.adminUpdateAutoCollectorConfig(next);
      if (res.success) {
        setAutoCollectorEnabled(next);
        onSuccess(
          next
            ? 'Auto $$ Collector ENABLED — members can now activate it above their videos.'
            : 'Auto $$ Collector DISABLED & HIDDEN from all member pages.'
        );
      } else {
        onError(res.error?.message || 'Failed to update Auto $$ Collector setting.');
      }
    } finally {
      setSavingCollector(false);
    }
  };

  const handleSaveRules = async () => {
    setSavingRules(true);
    try {
      const res = await api.adminSaveRewardDecayRules(rules);
      if (res.success) {
        if (Array.isArray(res.data)) setRules(res.data);
        onSuccess('Reward schedule, per-user reduction & referral recovery task rules saved!');
      } else {
        onError(res.error?.message || 'Failed to save reward rules.');
      }
    } finally {
      setSavingRules(false);
    }
  };

  const updateRule = (idx: number, patch: Record<string, any>) => {
    setRules((prev) => prev.map((r, i) => (i === idx ? { ...r, ...patch } : r)));
  };

  const toggleUserInRule = (idx: number, userId: string) => {
    setRules((prev) =>
      prev.map((r, i) => {
        if (i !== idx) return r;
        const curr: string[] = Array.isArray(r.selectedUserIds) ? r.selectedUserIds : [];
        const exists = curr.includes(userId);
        return {
          ...r,
          selectedUserIds: exists ? curr.filter((id) => id !== userId) : [...curr, userId],
        };
      })
    );
  };

  const filteredMembers = members.filter((m) => {
    const q = memberSearch.trim().toLowerCase();
    if (!q) return true;
    return (
      String(m.fullName || '').toLowerCase().includes(q) ||
      String(m.email || '').toLowerCase().includes(q) ||
      String(m.username || '').toLowerCase().includes(q)
    );
  });

  if (loading) {
    return (
      <div className="p-5 rounded-2xl bg-white border border-slate-200 text-xs text-slate-500 flex items-center gap-2">
        <Loader2 className="w-4 h-4 animate-spin text-orange-600" />
        Loading Super Admin automation controls...
      </div>
    );
  }

  return (
    <div className="space-y-5">
      {/* 1. AUTO $$ COLLECTOR MASTER SWITCH */}
      <div className="p-5 rounded-2xl bg-gradient-to-r from-orange-50 via-white to-amber-50/40 border border-orange-200 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div className="flex items-start gap-3">
          <div
            className={`w-10 h-10 rounded-xl flex items-center justify-center shrink-0 ${
              autoCollectorEnabled ? 'bg-emerald-600 text-white' : 'bg-slate-200 text-slate-500'
            }`}
          >
            <Zap className="w-5 h-5" />
          </div>
          <div>
            <div className="flex items-center gap-2">
              <h3 className="text-sm font-extrabold text-slate-900">Auto $$ Collector (Global Master Switch)</h3>
              <span
                className={`text-[10px] font-extrabold px-2 py-0.5 rounded-full ${
                  autoCollectorEnabled
                    ? 'bg-emerald-100 text-emerald-800 border border-emerald-200'
                    : 'bg-slate-100 text-slate-600 border border-slate-200'
                }`}
              >
                {autoCollectorEnabled ? 'ENABLED' : 'DISABLED & HIDDEN'}
              </span>
            </div>
            <p className="text-xs text-slate-600 mt-0.5 max-w-2xl">
              When ON, members see the <strong>Auto $$ Collector</strong> button above their videos and can turn it on to receive daily video ad rewards automatically without watching. When OFF, it is completely hidden and does not run.
            </p>
          </div>
        </div>
        <button
          type="button"
          onClick={handleToggleAutoCollector}
          disabled={savingCollector}
          className={`shrink-0 px-4 py-2.5 rounded-xl text-xs font-extrabold cursor-pointer transition-colors ${
            autoCollectorEnabled
              ? 'bg-emerald-600 hover:bg-emerald-700 text-white'
              : 'bg-slate-800 hover:bg-slate-900 text-white'
          }`}
        >
          {savingCollector ? 'Updating...' : autoCollectorEnabled ? 'Turn OFF & Hide' : 'Turn ON for All Users'}
        </button>
      </div>

      {/* 2. DYNAMIC POST-N-DAYS REWARD REDUCTION & REFERRAL RECOVERY TASKS */}
      <div className="p-5 rounded-2xl bg-white border border-slate-200 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h3 className="text-sm font-extrabold text-slate-900 flex items-center gap-2">
              <Clock className="w-4 h-4 text-orange-600" />
              Post-N-Days Video Reward Reduction &amp; Referral Recovery Tasks
            </h3>
            <p className="text-xs text-slate-500 mt-0.5">
              Reduce video ad rewards after N days for All Existing, All New, Both, or Selected Users — with optional Referral Tasks that restore full rewards once completed.
            </p>
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => setRules((prev) => [...prev, DEFAULT_NEW_RULE()])}
              className="px-3 py-2 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-800 text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer"
            >
              <Plus className="w-3.5 h-3.5" /> Add Rule
            </button>
            <button
              type="button"
              onClick={handleSaveRules}
              disabled={savingRules}
              className="px-4 py-2 rounded-xl bg-orange-600 hover:bg-orange-700 text-white text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer"
            >
              <Save className="w-3.5 h-3.5" /> {savingRules ? 'Saving...' : 'Save Rules'}
            </button>
          </div>
        </div>

        {rules.length === 0 ? (
          <div className="p-6 rounded-xl bg-slate-50 border border-dashed border-slate-200 text-center text-xs text-slate-500">
            No post-N-days reward reduction rules active. Click <strong>Add Rule</strong> to schedule reward adjustments or assign referral tasks.
          </div>
        ) : (
          <div className="space-y-4">
            {rules.map((rule, idx) => (
              <div
                key={rule.id || idx}
                className={`p-4 rounded-2xl border space-y-3.5 ${
                  rule.enabled ? 'bg-slate-50/70 border-slate-200' : 'bg-slate-50/40 border-dashed border-slate-300 opacity-75'
                }`}
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-2 flex-1 min-w-[200px]">
                    <input
                      value={rule.name}
                      onChange={(e) => updateRule(idx, { name: e.target.value })}
                      placeholder="Rule title..."
                      className="flex-1 px-3 py-1.5 rounded-lg bg-white border border-slate-200 text-xs font-bold text-slate-900"
                    />
                  </div>
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => updateRule(idx, { enabled: !rule.enabled })}
                      className={`px-3 py-1 rounded-full text-[11px] font-extrabold border cursor-pointer ${
                        rule.enabled
                          ? 'bg-emerald-600 text-white border-emerald-600'
                          : 'bg-white text-slate-500 border-slate-300'
                      }`}
                    >
                      {rule.enabled ? 'ACTIVE' : 'OFF'}
                    </button>
                    <button
                      type="button"
                      onClick={() => setRules((prev) => prev.filter((_, i) => i !== idx))}
                      className="p-1.5 rounded-lg text-rose-600 hover:bg-rose-50 cursor-pointer"
                      title="Delete Rule"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  </div>
                </div>

                {/* Target Scope, After Days, Reward Mode */}
                <div className="grid grid-cols-1 sm:grid-cols-4 gap-3">
                  <div>
                    <label className="block text-[10px] font-bold uppercase text-slate-500 mb-1">
                      Target Users
                    </label>
                    <select
                      value={rule.targetScope}
                      onChange={(e) => updateRule(idx, { targetScope: e.target.value })}
                      className="w-full px-2.5 py-2 rounded-lg bg-white border border-slate-200 text-xs font-semibold"
                    >
                      <option value="ALL_BOTH">All Existing + All New Users</option>
                      <option value="ALL_EXISTING">All Existing Users Only</option>
                      <option value="ALL_NEW">All New Future Users Only</option>
                      <option value="SELECTED_USERS">Selected Users Only</option>
                    </select>
                  </div>

                  <div>
                    <label className="block text-[10px] font-bold uppercase text-slate-500 mb-1">
                      Apply After (Days)
                    </label>
                    <input
                      type="number"
                      min="0"
                      value={rule.afterDays}
                      onChange={(e) => updateRule(idx, { afterDays: Math.max(0, parseInt(e.target.value, 10) || 0) })}
                      className="w-full px-2.5 py-2 rounded-lg bg-white border border-slate-200 text-xs font-mono font-bold"
                    />
                  </div>

                  <div>
                    <label className="block text-[10px] font-bold uppercase text-slate-500 mb-1">
                      Reduced Reward Mode
                    </label>
                    <select
                      value={rule.mode}
                      onChange={(e) => updateRule(idx, { mode: e.target.value })}
                      className="w-full px-2.5 py-2 rounded-lg bg-white border border-slate-200 text-xs font-semibold"
                    >
                      <option value="FLAT_PACKAGE_PERCENT">Flat % of Package Price</option>
                      <option value="PER_VIDEO_PERCENT">Custom Per-Video %</option>
                    </select>
                  </div>

                  <div>
                    <label className="block text-[10px] font-bold uppercase text-slate-500 mb-1">
                      {rule.mode === 'PER_VIDEO_PERCENT' ? 'Fallback % of Pkg' : 'Fixed % of Pkg Price'}
                    </label>
                    <input
                      type="number"
                      min="0"
                      max="100"
                      step="0.1"
                      value={rule.flatPackagePercent}
                      onChange={(e) =>
                        updateRule(idx, { flatPackagePercent: Math.max(0, parseFloat(e.target.value) || 0) })
                      }
                      className="w-full px-2.5 py-2 rounded-lg bg-white border border-slate-200 text-xs font-mono font-bold"
                    />
                  </div>
                </div>

                {/* Selected Users Multi-Picker */}
                {rule.targetScope === 'SELECTED_USERS' && (
                  <div className="p-3 rounded-xl bg-white border border-slate-200 space-y-2">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span className="text-[11px] font-bold text-slate-700 flex items-center gap-1.5">
                        <Users className="w-3.5 h-3.5 text-orange-600" />
                        Select Specific Users ({(rule.selectedUserIds || []).length} selected)
                      </span>
                      <div className="relative">
                        <Search className="w-3 h-3 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2" />
                        <input
                          value={memberSearch}
                          onChange={(e) => setMemberSearch(e.target.value)}
                          placeholder="Filter member..."
                          className="pl-7 pr-2.5 py-1 rounded-lg bg-slate-50 border border-slate-200 text-[11px]"
                        />
                      </div>
                    </div>
                    <div className="max-h-36 overflow-y-auto grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 gap-1.5">
                      {filteredMembers.slice(0, 60).map((m) => {
                        const checked = (rule.selectedUserIds || []).includes(m.id);
                        return (
                          <label
                            key={m.id}
                            className={`flex items-center gap-2 px-2.5 py-1.5 rounded-lg border text-[11px] cursor-pointer ${
                              checked
                                ? 'bg-orange-50 border-orange-300 text-orange-900 font-bold'
                                : 'bg-slate-50 border-slate-200 text-slate-700'
                            }`}
                          >
                            <input
                              type="checkbox"
                              checked={checked}
                              onChange={() => toggleUserInRule(idx, m.id)}
                              className="accent-orange-600"
                            />
                            <span className="truncate">{m.fullName || m.email}</span>
                          </label>
                        );
                      })}
                    </div>
                  </div>
                )}

                {/* Per-Video % Grid when mode === PER_VIDEO_PERCENT */}
                {rule.mode === 'PER_VIDEO_PERCENT' && videos.length > 0 && (
                  <div className="p-3 rounded-xl bg-white border border-slate-200 space-y-2">
                    <div className="text-[11px] font-bold text-slate-700">
                      Per-Video Reduced % of Package Price (leave 0 to use fallback %)
                    </div>
                    <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 gap-2">
                      {videos.map((v, vIdx) => (
                        <div key={v.id} className="p-2 rounded-lg bg-slate-50 border border-slate-200 space-y-1">
                          <div className="text-[10px] font-bold text-slate-700 truncate">
                            #{vIdx + 1} {v.title}
                          </div>
                          <div className="flex items-center gap-1">
                            <input
                              type="number"
                              min="0"
                              max="100"
                              step="0.1"
                              value={rule.perVideoPercents?.[v.id] ?? ''}
                              placeholder="0"
                              onChange={(e) => {
                                const val = parseFloat(e.target.value);
                                const nextMap = { ...(rule.perVideoPercents || {}) };
                                if (!Number.isFinite(val) || val <= 0) delete nextMap[v.id];
                                else nextMap[v.id] = val;
                                updateRule(idx, { perVideoPercents: nextMap });
                              }}
                              className="w-full px-2 py-1 rounded bg-white border border-slate-200 text-xs font-mono font-bold"
                            />
                            <span className="text-[10px] font-bold text-slate-400">%</span>
                          </div>
                        </div>
                      ))}
                    </div>
                  </div>
                )}

                {/* Optional Referral Recovery Task */}
                <div className="p-3.5 rounded-xl bg-amber-50/70 border border-amber-200 space-y-2.5">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-xs font-extrabold text-amber-950 flex items-center gap-1.5">
                      <Target className="w-3.5 h-3.5 text-amber-600" />
                      Referral Recovery Task (Restore Full Reward When Completed)
                    </span>
                    <button
                      type="button"
                      onClick={() => updateRule(idx, { taskEnabled: !rule.taskEnabled })}
                      className={`px-2.5 py-0.5 rounded-full text-[10px] font-extrabold border cursor-pointer ${
                        rule.taskEnabled
                          ? 'bg-amber-600 text-white border-amber-600'
                          : 'bg-white text-slate-500 border-slate-300'
                      }`}
                    >
                      {rule.taskEnabled ? 'TASK ON' : 'TASK OFF'}
                    </button>
                  </div>

                  {rule.taskEnabled && (
                    <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                      <div>
                        <label className="block text-[10px] font-bold text-amber-900 mb-1">
                          Required Valid Referrals
                        </label>
                        <input
                          type="number"
                          min="1"
                          value={rule.taskRequiredReferrals}
                          onChange={(e) =>
                            updateRule(idx, { taskRequiredReferrals: Math.max(1, parseInt(e.target.value, 10) || 1) })
                          }
                          className="w-full px-2.5 py-1.5 rounded-lg bg-white border border-amber-200 text-xs font-mono font-bold"
                        />
                      </div>
                      <div>
                        <label className="block text-[10px] font-bold text-amber-900 mb-1">
                          Min Referral Package ($ USD)
                        </label>
                        <input
                          type="number"
                          min="0"
                          value={rule.taskMinPackageUSD}
                          onChange={(e) =>
                            updateRule(idx, { taskMinPackageUSD: Math.max(0, parseFloat(e.target.value) || 0) })
                          }
                          className="w-full px-2.5 py-1.5 rounded-lg bg-white border border-amber-200 text-xs font-mono font-bold"
                        />
                      </div>
                      <div className="sm:col-span-3">
                        <label className="block text-[10px] font-bold text-amber-900 mb-1">
                          Message Shown to Member
                        </label>
                        <textarea
                          rows={2}
                          value={rule.taskMessage}
                          onChange={(e) => updateRule(idx, { taskMessage: e.target.value })}
                          className="w-full px-3 py-2 rounded-lg bg-white border border-amber-200 text-xs"
                        />
                      </div>
                    </div>
                  )}
                </div>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
};
