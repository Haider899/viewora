import React, { useEffect, useState } from 'react';
import api from '../services/api.js';
import { Plus, Trash2, Save, Image as ImageIcon, Upload, CreditCard, Megaphone, AlertTriangle, Loader2 } from 'lucide-react';

/* =========================================================================
   1. DEDICATED W.D PAYMENT CHANNELS MANAGER (Separate from Deposit Channels)
   ========================================================================= */
export const AdminWithdrawChannelsSection: React.FC<{
  onSuccess: (msg: string) => void;
  onError: (msg: string) => void;
}> = ({ onSuccess, onError }) => {
  const [channels, setChannels] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    api
      .adminGetWithdrawChannels()
      .then((res) => {
        if (res.success && Array.isArray(res.data)) setChannels(res.data);
      })
      .finally(() => setLoading(false));
  }, []);

  const addChannel = () => {
    setChannels((prev) => [
      ...prev,
      {
        id: `wdch-${Date.now()}-${Math.random().toString(36).slice(2, 5)}`,
        name: '',
        country: 'Pakistan',
        currency: 'PKR',
        exchangeRate: 278,
        payoutMethod: 'LOCAL_BANK',
        accountLabel: 'Account Number / IBAN',
        iconUrl: '',
        instructions: '',
        isActive: true,
      },
    ]);
  };

  const updateField = (idx: number, key: string, val: any) => {
    setChannels((prev) => prev.map((c, i) => (i === idx ? { ...c, [key]: val } : c)));
  };

  const handleIconUpload = (idx: number, file: File | null) => {
    if (!file) return;
    if (file.size > 2 * 1024 * 1024) {
      onError('Channel logo must be under 2 MB.');
      return;
    }
    const reader = new FileReader();
    reader.onload = () => updateField(idx, 'iconUrl', String(reader.result || ''));
    reader.readAsDataURL(file);
  };

  const handleSave = async () => {
    setSaving(true);
    try {
      const res = await api.adminSaveWithdrawChannels(channels);
      if (res.success) {
        if (Array.isArray(res.data)) setChannels(res.data);
        onSuccess('W.D Payment Channels saved! Only active channels here will appear on the member Withdraw page.');
      } else {
        onError(res.error?.message || 'Failed to save withdrawal channels.');
      }
    } finally {
      setSaving(false);
    }
  };

  if (loading) {
    return (
      <div className="p-5 rounded-2xl bg-white border border-slate-200 text-xs text-slate-500 flex items-center gap-2">
        <Loader2 className="w-4 h-4 animate-spin text-orange-600" /> Loading W.D Payment Channels...
      </div>
    );
  }

  return (
    <div className="p-5 rounded-2xl bg-white border-2 border-indigo-200 space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h3 className="text-base font-extrabold text-slate-900 flex items-center gap-2">
            <CreditCard className="w-5 h-5 text-indigo-600" />
            W.D Payment Channels (Dedicated Withdrawal Channels)
          </h3>
          <p className="text-xs text-slate-500 mt-0.5">
            Completely separate from Deposit accounts! Add as many withdrawal channels as you want (e.g. 5 W.D channels while keeping 2 Deposit accounts) with logos, countries, and fixed withdraw exchange rates.
          </p>
        </div>
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={addChannel}
            className="px-3 py-2 rounded-xl bg-indigo-50 hover:bg-indigo-100 text-indigo-700 border border-indigo-200 text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer"
          >
            <Plus className="w-3.5 h-3.5" /> Add W.D Channel
          </button>
          <button
            type="button"
            onClick={handleSave}
            disabled={saving}
            className="px-4 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer"
          >
            <Save className="w-3.5 h-3.5" /> {saving ? 'Saving…' : 'Save W.D Channels'}
          </button>
        </div>
      </div>

      {channels.length === 0 ? (
        <div className="p-5 rounded-xl bg-slate-50 border border-dashed border-slate-200 text-center text-xs text-slate-500">
          No separate W.D Payment Channels added yet (Withdraw page currently mirrors Deposit channels). Click <strong>Add W.D Channel</strong> to configure independent withdrawal channels!
        </div>
      ) : (
        <div className="space-y-3">
          {channels.map((ch, idx) => (
            <div key={ch.id || idx} className="p-4 rounded-xl bg-slate-50/80 border border-slate-200 space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2.5">
                  {ch.iconUrl ? (
                    <img src={ch.iconUrl} alt={ch.name} className="w-9 h-9 rounded-lg object-contain bg-white border border-slate-200 p-1" />
                  ) : (
                    <div className="w-9 h-9 rounded-lg bg-indigo-100 text-indigo-700 flex items-center justify-center text-xs font-black">
                      WD
                    </div>
                  )}
                  <label className="px-2.5 py-1.5 rounded-lg bg-white hover:bg-slate-100 border border-slate-200 text-[11px] font-bold text-slate-700 inline-flex items-center gap-1 cursor-pointer">
                    <Upload className="w-3 h-3" /> Upload Logo
                    <input
                      type="file"
                      accept="image/*"
                      className="hidden"
                      onChange={(e) => handleIconUpload(idx, e.target.files?.[0] || null)}
                    />
                  </label>
                </div>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => updateField(idx, 'isActive', !ch.isActive)}
                    className={`px-3 py-1 rounded-full text-[11px] font-extrabold border cursor-pointer ${
                      ch.isActive ? 'bg-emerald-600 text-white border-emerald-600' : 'bg-white text-slate-500 border-slate-300'
                    }`}
                  >
                    {ch.isActive ? 'ACTIVE' : 'HIDDEN'}
                  </button>
                  <button
                    type="button"
                    onClick={() => setChannels((prev) => prev.filter((_, i) => i !== idx))}
                    className="p-1.5 rounded-lg text-rose-600 hover:bg-rose-50 cursor-pointer"
                    title="Delete W.D Channel"
                  >
                    <Trash2 className="w-4 h-4" />
                  </button>
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-2.5 text-xs">
                <div>
                  <label className="block text-[10px] font-bold text-slate-500 mb-1">Channel Name</label>
                  <input
                    value={ch.name}
                    onChange={(e) => updateField(idx, 'name', e.target.value)}
                    placeholder="e.g. JazzCash / USDT TRC-20"
                    className="w-full px-2.5 py-1.5 rounded-lg bg-white border border-slate-200 font-bold"
                  />
                </div>
                <div>
                  <label className="block text-[10px] font-bold text-slate-500 mb-1">Country / Group</label>
                  <input
                    value={ch.country}
                    onChange={(e) => updateField(idx, 'country', e.target.value)}
                    placeholder="e.g. Pakistan / Crypto"
                    className="w-full px-2.5 py-1.5 rounded-lg bg-white border border-slate-200"
                  />
                </div>
                <div>
                  <label className="block text-[10px] font-bold text-slate-500 mb-1">Currency</label>
                  <input
                    value={ch.currency}
                    onChange={(e) => updateField(idx, 'currency', e.target.value.toUpperCase())}
                    placeholder="USD / PKR / INR"
                    className="w-full px-2.5 py-1.5 rounded-lg bg-white border border-slate-200 font-mono font-bold"
                  />
                </div>
                <div>
                  <label className="block text-[10px] font-bold text-slate-500 mb-1">Rate (1 USD = ?)</label>
                  <input
                    type="number"
                    step="0.0001"
                    min="0.0001"
                    value={ch.exchangeRate}
                    onChange={(e) => updateField(idx, 'exchangeRate', parseFloat(e.target.value) || 1)}
                    className="w-full px-2.5 py-1.5 rounded-lg bg-white border border-slate-200 font-mono font-bold"
                  />
                </div>
                <div>
                  <label className="block text-[10px] font-bold text-slate-500 mb-1">Payout Type</label>
                  <select
                    value={ch.payoutMethod}
                    onChange={(e) => updateField(idx, 'payoutMethod', e.target.value)}
                    className="w-full px-2.5 py-1.5 rounded-lg bg-white border border-slate-200 font-semibold"
                  >
                    <option value="LOCAL_BANK">Local Bank / Mobile Wallet</option>
                    <option value="CRYPTO_USDT">USDT (TRC-20)</option>
                    <option value="USD_BANK_WIRE">USD Bank Wire</option>
                  </select>
                </div>
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
};

/* =========================================================================
   2. PROMOTIONAL POPUPS MANAGER (Item #9 — Up to 3 Image Popups on Login/Signup)
   ========================================================================= */
export const AdminPromoPopupsSection: React.FC<{
  onSuccess: (msg: string) => void;
  onError: (msg: string) => void;
}> = ({ onSuccess, onError }) => {
  const [items, setItems] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    api
      .adminGetPromoPopups()
      .then((res) => {
        if (res.success && Array.isArray(res.data)) setItems(res.data);
      })
      .finally(() => setLoading(false));
  }, []);

  const addPromo = () => {
    if (items.length >= 3) {
      onError('Maximum 3 promotional popups are allowed.');
      return;
    }
    setItems((prev) => [
      ...prev,
      {
        id: `promo-${Date.now()}`,
        title: '',
        imageUrl: '',
        buttonText: 'View Packages',
        targetPage: 'PACKAGES',
        enabled: true,
      },
    ]);
  };

  const updateItem = (idx: number, key: string, val: any) => {
    setItems((prev) => prev.map((it, i) => (i === idx ? { ...it, [key]: val } : it)));
  };

  const handleImageUpload = (idx: number, file: File | null) => {
    if (!file) return;
    if (file.size > 4 * 1024 * 1024) {
      onError('Promotional image must be under 4 MB.');
      return;
    }
    const reader = new FileReader();
    reader.onload = () => updateItem(idx, 'imageUrl', String(reader.result || ''));
    reader.readAsDataURL(file);
  };

  const handleSave = async () => {
    setSaving(true);
    try {
      const res = await api.adminSavePromoPopups(items);
      if (res.success) {
        if (Array.isArray(res.data)) setItems(res.data);
        onSuccess('Promotional popups saved! They will appear once per login/signup session.');
      } else {
        onError(res.error?.message || 'Failed to save promotional popups.');
      }
    } finally {
      setSaving(false);
    }
  };

  if (loading) return null;

  return (
    <div className="p-5 rounded-2xl bg-white border-2 border-orange-200 space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h3 className="text-base font-extrabold text-slate-900 flex items-center gap-2">
            <Megaphone className="w-5 h-5 text-orange-600" />
            Promotional Popups (Up to 3 — Shown Once on Login / Signup)
          </h3>
          <p className="text-xs text-slate-500 mt-0.5">
            Upload promotional banners with an optional working button to Deposit or Packages. Appears at the top of the member dashboard once per login session and never repeats after dismissal.
          </p>
        </div>
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={addPromo}
            disabled={items.length >= 3}
            className="px-3 py-2 rounded-xl bg-orange-50 hover:bg-orange-100 disabled:opacity-40 text-orange-700 border border-orange-200 text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer"
          >
            <Plus className="w-3.5 h-3.5" /> Add Promo ({items.length}/3)
          </button>
          <button
            type="button"
            onClick={handleSave}
            disabled={saving}
            className="px-4 py-2 rounded-xl bg-orange-600 hover:bg-orange-700 text-white text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer"
          >
            <Save className="w-3.5 h-3.5" /> {saving ? 'Saving…' : 'Save Promo Popups'}
          </button>
        </div>
      </div>

      {items.length === 0 ? (
        <div className="p-5 rounded-xl bg-slate-50 border border-dashed border-slate-200 text-center text-xs text-slate-500">
          No promotional popups configured. Click <strong>Add Promo</strong> to upload up to 3 login/signup promotional banners.
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
          {items.map((it, idx) => (
            <div key={it.id || idx} className="p-4 rounded-xl bg-slate-50 border border-slate-200 space-y-3">
              <div className="flex items-center justify-between">
                <span className="text-xs font-extrabold text-slate-800">Promo #{idx + 1}</span>
                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    onClick={() => updateItem(idx, 'enabled', !it.enabled)}
                    className={`px-2.5 py-0.5 rounded-full text-[10px] font-extrabold border cursor-pointer ${
                      it.enabled ? 'bg-emerald-600 text-white border-emerald-600' : 'bg-white text-slate-500 border-slate-300'
                    }`}
                  >
                    {it.enabled ? 'ON' : 'OFF'}
                  </button>
                  <button
                    type="button"
                    onClick={() => setItems((prev) => prev.filter((_, i) => i !== idx))}
                    className="p-1 text-rose-600 hover:bg-rose-50 rounded cursor-pointer"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </div>
              </div>

              {it.imageUrl ? (
                <img src={it.imageUrl} alt="Promo preview" className="w-full h-32 object-cover rounded-lg border border-slate-200 bg-white" />
              ) : (
                <div className="w-full h-32 rounded-lg border border-dashed border-slate-300 bg-white flex flex-col items-center justify-center text-slate-400 text-[11px] gap-1">
                  <ImageIcon className="w-5 h-5" />
                  <span>No image uploaded</span>
                </div>
              )}

              <label className="w-full py-1.5 px-3 rounded-lg bg-white hover:bg-slate-100 border border-slate-200 text-xs font-bold text-slate-700 flex items-center justify-center gap-1.5 cursor-pointer">
                <Upload className="w-3.5 h-3.5" /> Upload Promo Image
                <input
                  type="file"
                  accept="image/*"
                  className="hidden"
                  onChange={(e) => handleImageUpload(idx, e.target.files?.[0] || null)}
                />
              </label>

              <input
                value={it.title}
                onChange={(e) => updateItem(idx, 'title', e.target.value)}
                placeholder="Optional heading..."
                className="w-full px-2.5 py-1.5 rounded-lg bg-white border border-slate-200 text-xs"
              />

              <div className="grid grid-cols-2 gap-2">
                <select
                  value={it.targetPage}
                  onChange={(e) => updateItem(idx, 'targetPage', e.target.value)}
                  className="px-2 py-1.5 rounded-lg bg-white border border-slate-200 text-xs font-semibold"
                >
                  <option value="NONE">No Button</option>
                  <option value="DEPOSIT">Go to Deposit</option>
                  <option value="PACKAGES">Go to Packages</option>
                </select>
                <input
                  value={it.buttonText}
                  onChange={(e) => updateItem(idx, 'buttonText', e.target.value)}
                  placeholder="Button label..."
                  className="px-2.5 py-1.5 rounded-lg bg-white border border-slate-200 text-xs"
                />
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
};

/* =========================================================================
   3. BULK SCREENSHOTS CLEANUP & DELETE DEPOSIT HISTORY (Super Admin Only)
   ========================================================================= */
export const AdminStorageCleanupBar: React.FC<{
  onSuccess: (msg: string) => void;
  onError: (msg: string) => void;
  onDone?: () => void;
}> = ({ onSuccess, onError, onDone }) => {
  const [confirmMode, setConfirmMode] = useState<'NONE' | 'ALL_SS' | 'ALL_DEP'>('NONE');
  const [busy, setBusy] = useState(false);

  const runAction = async (mode: 'ALL_SS' | 'ALL_DEP') => {
    setBusy(true);
    try {
      const res =
        mode === 'ALL_SS'
          ? await api.adminBulkDeleteScreenshots({ scope: 'ALL', target: 'BOTH' })
          : await api.adminDeleteDepositHistory();
      if (res.success) {
        onSuccess(res.message || 'Cleanup completed successfully.');
        setConfirmMode('NONE');
        onDone?.();
      } else {
        onError(res.error?.message || 'Cleanup failed.');
      }
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="p-4 rounded-2xl bg-rose-50/70 border border-rose-200 flex flex-wrap items-center justify-between gap-3">
      <div className="flex items-start gap-2.5">
        <AlertTriangle className="w-4 h-4 text-rose-600 shrink-0 mt-0.5" />
        <div className="text-xs">
          <div className="font-extrabold text-rose-950">Super Admin Cleanup Tools (Safe — Zero Account Impact)</div>
          <div className="text-[11px] text-rose-800">
            Delete all users&apos; deposit &amp; withdrawal screenshots, or clear deposit history without affecting any member&apos;s balance, package, or ledger.
          </div>
        </div>
      </div>

      <div className="flex flex-wrap items-center gap-2">
        {confirmMode === 'ALL_SS' ? (
          <div className="flex items-center gap-1.5">
            <button
              type="button"
              disabled={busy}
              onClick={() => runAction('ALL_SS')}
              className="px-3 py-1.5 rounded-lg bg-rose-600 hover:bg-rose-700 text-white text-xs font-bold cursor-pointer"
            >
              {busy ? 'Clearing…' : 'Confirm Delete All Screenshots'}
            </button>
            <button
              type="button"
              onClick={() => setConfirmMode('NONE')}
              className="px-2.5 py-1.5 rounded-lg bg-white border border-slate-200 text-xs font-bold text-slate-700 cursor-pointer"
            >
              Cancel
            </button>
          </div>
        ) : confirmMode === 'ALL_DEP' ? (
          <div className="flex items-center gap-1.5">
            <button
              type="button"
              disabled={busy}
              onClick={() => runAction('ALL_DEP')}
              className="px-3 py-1.5 rounded-lg bg-rose-600 hover:bg-rose-700 text-white text-xs font-bold cursor-pointer"
            >
              {busy ? 'Deleting…' : 'Confirm Delete All Deposit History'}
            </button>
            <button
              type="button"
              onClick={() => setConfirmMode('NONE')}
              className="px-2.5 py-1.5 rounded-lg bg-white border border-slate-200 text-xs font-bold text-slate-700 cursor-pointer"
            >
              Cancel
            </button>
          </div>
        ) : (
          <>
            <button
              type="button"
              onClick={() => setConfirmMode('ALL_SS')}
              className="px-3 py-1.5 rounded-lg bg-white hover:bg-rose-100 text-rose-700 border border-rose-300 text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer"
            >
              <Trash2 className="w-3.5 h-3.5" /> Delete All Screenshots (All Users)
            </button>
            <button
              type="button"
              onClick={() => setConfirmMode('ALL_DEP')}
              className="px-3 py-1.5 rounded-lg bg-rose-600 hover:bg-rose-700 text-white text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer"
            >
              <Trash2 className="w-3.5 h-3.5" /> Delete All Deposit History
            </button>
          </>
        )}
      </div>
    </div>
  );
};
