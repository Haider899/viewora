import React, { useState, useEffect, useMemo } from 'react';
import api from '../services/api.js';
import { useAuth } from '../context/AuthContext.js';
import { PaymentMethod, DepositRequest } from '../types/index.js';
import { useToast } from '../components/ToastProvider.js';
import { formatDateTime, formatUSD } from '../utils/formatters.js';
import {
  ArrowDownLeft,
  CheckCircle2,
  AlertCircle,
  Copy,
  Check,
  ShieldCheck,
  UploadCloud,
  Trash2,
  RefreshCw,
  Eye,
  X,
  ChevronDown,
  ChevronUp,
  Lock,
  Globe,
  Building2,
  Sparkles,
} from 'lucide-react';

interface DepositProps {
  navigate?: (route: string, state?: any) => void;
  prefillAmountUSD?: string | null;
  prefillPackageName?: string | null;
  prefillPackageId?: string | null;
  prefillIsUpgrade?: boolean;
  onClearPackageFlow?: () => void;
}

export const DepositPage: React.FC<DepositProps> = ({
  navigate,
  prefillAmountUSD,
  prefillPackageName,
  prefillPackageId,
  prefillIsUpgrade,
  onClearPackageFlow,
}) => {
  const { user, wallet, walletLoaded, refreshWallet } = useAuth();
  const { showToast } = useToast();

  const [methods, setMethods] = useState<PaymentMethod[]>([]);
  const [loadingMethods, setLoadingMethods] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [openCountryGroup, setOpenCountryGroup] = useState<string | null>(null);
  const [selectedMethod, setSelectedMethod] = useState<PaymentMethod | null>(null);
  const [deposits, setDeposits] = useState<DepositRequest[]>([]);

  // Item #14: One-flow package purchase lock state
  const [lockedPackage, setLockedPackage] = useState<{
    packageId: string;
    packageName: string;
    amountUSD: string;
    isUpgrade: boolean;
  } | null>(
    prefillPackageId && prefillAmountUSD
      ? {
          packageId: prefillPackageId,
          packageName: prefillPackageName || 'Selected Plan',
          amountUSD: prefillAmountUSD,
          isUpgrade: Boolean(prefillIsUpgrade),
        }
      : null
  );

  const [amountInput, setAmountInput] = useState(prefillAmountUSD || '');
  const [txRefInput, setTxRefInput] = useState('');
  const [senderName, setSenderName] = useState(user?.fullName || '');
  const [senderPhone, setSenderPhone] = useState('');
  const [showOptionalDetails, setShowOptionalDetails] = useState(false);
  const [proofImage, setProofImage] = useState<string>('');
  const [proofFileName, setProofFileName] = useState<string>('');

  useEffect(() => {
    if (prefillPackageId && prefillAmountUSD) {
      setLockedPackage({
        packageId: prefillPackageId,
        packageName: prefillPackageName || 'Selected Plan',
        amountUSD: prefillAmountUSD,
        isUpgrade: Boolean(prefillIsUpgrade),
      });
      setAmountInput(prefillAmountUSD);
    } else if (prefillAmountUSD) {
      setLockedPackage(null);
      setAmountInput(prefillAmountUSD);
    } else {
      setLockedPackage(null);
    }
  }, [prefillPackageId, prefillPackageName, prefillAmountUSD, prefillIsUpgrade]);

  const [submitting, setSubmitting] = useState(false);
  const [copied, setCopied] = useState(false);
  const [successMsg, setSuccessMsg] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [fieldErrors, setFieldErrors] = useState<{ amount?: string; txRef?: string; proof?: string }>({});
  const [viewingSlipUrl, setViewingSlipUrl] = useState<string | null>(null);

  const fetchDepositData = async (isManualRefresh = false, isSilent = false) => {
    if (isManualRefresh) {
      setRefreshing(true);
      setSuccessMsg(null);
      setErrorMsg(null);
    } else if (!isSilent) {
      setLoadingMethods(true);
    }
    try {
      const [methodsRes, myDepositsRes] = await Promise.all([
        api.getPaymentMethods(),
        api.getMyDeposits(),
      ]);

      if (methodsRes.success && Array.isArray(methodsRes.data)) {
        // Strictly ONLY Super Admin-added active channels (Item #17)
        const activeMethods = methodsRes.data.filter((m: PaymentMethod) => m.isActive);
        setMethods(activeMethods);
        // Item #3: If an already-selected channel was deleted/deactivated by Super Admin, clear it live!
        setSelectedMethod((prev) =>
          prev ? activeMethods.find((m: PaymentMethod) => m.id === prev.id) || null : null
        );
      }
      if (myDepositsRes.success && Array.isArray(myDepositsRes.data)) {
        setDeposits(myDepositsRes.data);
      }
      if (isManualRefresh) {
        await refreshWallet();
        showToast('Deposit channels and history refreshed.', 'success');
      }
    } catch (err) {
      if (!isSilent) {
        console.error('Failed to load deposit methods:', err);
        setErrorMsg('Unable to load deposit channels. Please refresh.');
      }
    } finally {
      if (!isSilent) setLoadingMethods(false);
      setRefreshing(false);
    }
  };

  useEffect(() => {
    fetchDepositData(false, false);
    // Item #3: Live auto-refresh every 10s + on window focus so approved deposits & channel changes update automatically!
    const timer = setInterval(() => {
      fetchDepositData(false, true);
      refreshWallet();
    }, 10000);
    const onFocus = () => {
      fetchDepositData(false, true);
      refreshWallet();
    };
    window.addEventListener('focus', onFocus);
    return () => {
      clearInterval(timer);
      window.removeEventListener('focus', onFocus);
    };
  }, []);

  // Item #15(d): Group Super Admin channels cleanly by Country Group (no dropdown!)
  const countryGroups = useMemo(() => {
    const map = new Map<string, { groupTitle: string; countryName: string; currency: string; channels: PaymentMethod[] }>();
    for (const m of methods) {
      const title =
        m.countryGroup?.trim() ||
        (m.currency === 'USD'
          ? 'USD — USDT (TRC-20)'
          : m.currency === 'PKR'
          ? 'Pakistan — Pakistani Accounts'
          : `${m.countryName || m.currency} — Accounts`);
      const existing = map.get(title);
      if (existing) {
        existing.channels.push(m);
      } else {
        map.set(title, {
          groupTitle: title,
          countryName: m.countryName || (m.currency === 'USD' ? 'USD' : m.currency),
          currency: m.currency || 'USD',
          channels: [m],
        });
      }
    }
    return Array.from(map.values());
  }, [methods]);

  const handleCopyAccount = (text?: string) => {
    if (!text) return;
    navigator.clipboard.writeText(text);
    setCopied(true);
    showToast('Copied to clipboard.', 'success');
    setTimeout(() => setCopied(false), 2000);
  };

  const handleReceiptFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    if (!file.type.startsWith('image/')) {
      setErrorMsg('Please upload an image file (PNG, JPG, or WEBP).');
      return;
    }
    if (file.size > 5 * 1024 * 1024) {
      setErrorMsg('Receipt image must be smaller than 5 MB.');
      return;
    }
    setErrorMsg(null);
    setFieldErrors((f) => ({ ...f, proof: undefined }));
    setProofFileName(file.name);
    const reader = new FileReader();
    reader.onload = () => setProofImage(reader.result as string);
    reader.readAsDataURL(file);
  };

  const handleSubmitDeposit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);
    setSuccessMsg(null);

    const nextFieldErrors: { amount?: string; txRef?: string; proof?: string } = {};

    if (!selectedMethod) {
      setErrorMsg('Please select a payment channel first.');
      return;
    }

    const effectiveAmountStr = lockedPackage ? lockedPackage.amountUSD : amountInput;
    const normalizedAmount = effectiveAmountStr.replace(/[$,\s]/g, '');
    const parsedAmount = Number(normalizedAmount);
    if (!normalizedAmount || !Number.isFinite(parsedAmount) || parsedAmount <= 0) {
      nextFieldErrors.amount = 'Enter a valid USD amount.';
    } else if (!lockedPackage) {
      const amountCents = Math.round(parsedAmount * 100);
      if (amountCents < selectedMethod.minAmountCents || amountCents > selectedMethod.maxAmountCents) {
        nextFieldErrors.amount = `Amount must be between ${formatUSD(selectedMethod.minAmountCents)} and ${formatUSD(
          selectedMethod.maxAmountCents
        )}.`;
      }
    }

    if (!proofImage) {
      nextFieldErrors.proof = 'Please upload your payment receipt screenshot.';
    }

    if (Object.keys(nextFieldErrors).length > 0) {
      setFieldErrors(nextFieldErrors);
      return;
    }
    setFieldErrors({});

    const amountCents = Math.round(parsedAmount * 100);
    setSubmitting(true);
    try {
      const res = await api.createDepositRequest({
        paymentMethodId: selectedMethod.id,
        amountCents,
        currency: 'USD',
        transactionRef: txRefInput.trim() || undefined,
        senderName: senderName.trim() || undefined,
        senderPhone: senderPhone.trim() || undefined,
        proofImageUrl: proofImage || undefined,
        targetPackageId: lockedPackage?.packageId || undefined,
      });

      if (res.success) {
        setSuccessMsg(
          lockedPackage
            ? `Deposit of ${formatUSD(amountCents)} submitted for ${lockedPackage.packageName}. Your plan activates automatically once approved.`
            : `Deposit of ${formatUSD(amountCents)} submitted for review.`
        );
        showToast('Deposit submitted.', 'success');
        if (!lockedPackage) setAmountInput('');
        setTxRefInput('');
        setProofImage('');
        setProofFileName('');
        if (lockedPackage) {
          setLockedPackage(null);
          onClearPackageFlow?.();
          setAmountInput('');
        }
        await fetchDepositData(false, true);
        await refreshWallet();
      } else {
        setErrorMsg(res.error?.message || 'Submission failed. Please check your details.');
      }
    } catch {
      setErrorMsg('Network error submitting deposit. Please try again.');
    } finally {
      setSubmitting(false);
    }
  };

  const creditBalanceCents = wallet?.USD?.creditBalanceCents ?? wallet?.USD?.availableCents ?? 0;
  const activeUsdNumber = Number((lockedPackage ? lockedPackage.amountUSD : amountInput).replace(/[$,\s]/g, ''));

  return (
    <div className="space-y-5">
      {/* Compact Credit Balance Strip */}
      <div className="card-white p-4 flex flex-wrap items-center justify-between gap-3 border-orange-200/80 bg-gradient-to-r from-[#FFF7ED]/70 to-white">
        <div>
          <div className="text-[11px] font-extrabold uppercase tracking-wider text-orange-600">
            Credit Balance
          </div>
          <div className="text-2xl font-black text-slate-900 tabular-nums">
            {walletLoaded ? (
              formatUSD(creditBalanceCents)
            ) : (
              <span className="inline-block w-24 h-7 rounded-lg skeleton-shimmer align-middle" />
            )}
          </div>
        </div>
        {navigate && (
          <button type="button" onClick={() => navigate('packages')} className="btn-secondary !h-9 shrink-0">
            View Packages
          </button>
        )}
      </div>

      {/* Item #14: Selected Package Banner (One-Flow Deposit & Auto-Activate) */}
      {lockedPackage && (
        <div className="p-4 rounded-2xl bg-emerald-50 border-2 border-emerald-400 flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-start gap-2.5">
            <Sparkles className="w-5 h-5 text-emerald-600 shrink-0 mt-0.5" />
            <div className="text-xs space-y-0.5">
              <div className="font-extrabold text-emerald-950 text-sm">
                {lockedPackage.isUpgrade ? 'Upgrading to' : 'Activating'}: {lockedPackage.packageName} Plan — $
                {Number(lockedPackage.amountUSD).toFixed(2)} USD
              </div>
              <p className="text-emerald-800">
                Choose any payment account below and submit your receipt. Your {lockedPackage.packageName} plan activates automatically once approved.
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={() => {
              setLockedPackage(null);
              setAmountInput('');
              onClearPackageFlow?.();
            }}
            className="text-[11px] font-bold text-slate-600 hover:text-slate-900 underline cursor-pointer shrink-0"
          >
            Deposit custom amount instead
          </button>
        </div>
      )}

      {/* Step 1: Country Groups -> Super Admin Channels List (Clean, Collapsed Until Clicked!) */}
      <div className="card-white p-5 space-y-4">
        <div className="flex items-center justify-between gap-2">
          <div>
            <h3 className="text-sm font-extrabold text-slate-900">Choose Payment Account</h3>
            <p className="text-[11px] text-slate-500">
              Select a country below, then choose an account to view details and submit your transfer.
            </p>
          </div>
          <button
            type="button"
            onClick={() => fetchDepositData(true, false)}
            disabled={refreshing}
            className="btn-secondary !h-8 !px-3 shrink-0"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${refreshing ? 'animate-spin' : ''}`} />
            <span>{refreshing ? 'Refreshing…' : 'Refresh'}</span>
          </button>
        </div>

        {loadingMethods ? (
          <div className="space-y-2.5">
            <div className="h-16 rounded-2xl skeleton-shimmer" />
            <div className="h-16 rounded-2xl skeleton-shimmer" />
          </div>
        ) : countryGroups.length === 0 ? (
          <div className="p-4 rounded-xl bg-rose-50 border border-rose-200 text-xs text-rose-800 flex items-center gap-2">
            <AlertCircle className="w-4 h-4 shrink-0" />
            <span>No active deposit accounts available right now. Please contact Support.</span>
          </div>
        ) : (
          <div className="space-y-3">
            {countryGroups.map((group) => {
              const isGroupOpen =
                openCountryGroup === group.groupTitle ||
                (selectedMethod && group.channels.some((c) => c.id === selectedMethod.id));

              return (
                <div
                  key={group.groupTitle}
                  className={`rounded-2xl border transition-all overflow-hidden ${
                    isGroupOpen ? 'border-orange-300 bg-orange-50/20' : 'border-slate-200 bg-white'
                  }`}
                >
                  {/* Country Header Button (NOT a dropdown!) */}
                  <button
                    type="button"
                    onClick={() => {
                      if (isGroupOpen) {
                        setOpenCountryGroup(null);
                        if (selectedMethod && group.channels.some((c) => c.id === selectedMethod.id)) {
                          setSelectedMethod(null);
                        }
                      } else {
                        setOpenCountryGroup(group.groupTitle);
                        setSelectedMethod(null);
                        setErrorMsg(null);
                        setSuccessMsg(null);
                        setFieldErrors({});
                      }
                    }}
                    className="w-full p-4 flex items-center justify-between gap-3 text-left cursor-pointer hover:bg-slate-50/70 transition-colors"
                  >
                    <div className="flex items-center gap-3 min-w-0">
                      <div className="w-9 h-9 rounded-xl bg-slate-900 text-white flex items-center justify-center shrink-0">
                        <Globe className="w-4 h-4 text-orange-400" />
                      </div>
                      <div className="min-w-0">
                        <div className="text-sm font-extrabold text-slate-900 truncate">
                          {group.groupTitle}
                        </div>
                        <div className="text-[11px] text-slate-500">
                          {group.channels.length} {group.channels.length === 1 ? 'account' : 'accounts'} · {group.currency}
                        </div>
                      </div>
                    </div>
                    <div className="flex items-center gap-1.5 shrink-0 text-xs font-bold text-slate-500">
                      <span>{isGroupOpen ? 'Hide' : 'Open'}</span>
                      {isGroupOpen ? (
                        <ChevronUp className="w-4 h-4 text-orange-600" />
                      ) : (
                        <ChevronDown className="w-4 h-4 text-slate-400" />
                      )}
                    </div>
                  </button>

                  {/* Accounts inside this Country Group */}
                  {isGroupOpen && (
                    <div className="px-3 pb-3 pt-1 space-y-2.5 border-t border-slate-200/70 bg-slate-50/50">
                      {group.channels.map((method) => {
                        const isSelected = selectedMethod?.id === method.id;
                        const fieldLabel = method.accountFieldLabel || 'Account Number / IBAN';
                        return (
                          <div
                            key={method.id}
                            className={`rounded-2xl border overflow-hidden transition-all ${
                              isSelected
                                ? 'border-emerald-500 bg-white shadow-sm'
                                : 'border-slate-200 bg-white hover:border-slate-300'
                            }`}
                          >
                            <button
                              type="button"
                              onClick={() => {
                                setSelectedMethod((prev) => (prev?.id === method.id ? null : method));
                                setErrorMsg(null);
                                setSuccessMsg(null);
                                setFieldErrors({});
                              }}
                              className="w-full p-3.5 flex items-center justify-between gap-3 text-left cursor-pointer"
                            >
                              <div className="flex items-center gap-3 min-w-0">
                                {method.iconUrl ? (
                                  <img
                                    src={method.iconUrl}
                                    alt={method.name}
                                    className="w-8 h-8 rounded-lg object-contain border border-slate-200 bg-white p-0.5 shrink-0"
                                  />
                                ) : (
                                  <div className="w-8 h-8 rounded-lg bg-orange-50 border border-orange-200 text-orange-600 flex items-center justify-center shrink-0">
                                    <Building2 className="w-4 h-4" />
                                  </div>
                                )}
                                <div className="min-w-0">
                                  <div className="text-sm font-bold text-slate-900 flex items-center gap-2 flex-wrap">
                                    <span className="truncate">{method.name}</span>
                                    <span className="text-[10px] font-extrabold px-1.5 py-0.5 rounded bg-slate-100 text-slate-700 border border-slate-200">
                                      {method.currency || 'USD'}
                                    </span>
                                  </div>
                                  {method.currency && method.currency !== 'USD' && method.exchangeRate ? (
                                    <div className="text-[11px] text-slate-500 tabular-nums">
                                      Fixed Rate: 1 USD = {method.exchangeRate} {method.currency}
                                    </div>
                                  ) : (
                                    <div className="text-[11px] text-slate-500 tabular-nums">
                                      Min {formatUSD(method.minAmountCents)} · Max {formatUSD(method.maxAmountCents)}
                                    </div>
                                  )}
                                </div>
                              </div>
                              <div className="flex items-center gap-1.5 shrink-0">
                                <span className={`text-[11px] font-bold ${isSelected ? 'text-emerald-700' : 'text-slate-500'}`}>
                                  {isSelected ? 'Selected' : 'Select'}
                                </span>
                                {isSelected ? (
                                  <ChevronUp className="w-4 h-4 text-emerald-600" />
                                ) : (
                                  <ChevronDown className="w-4 h-4 text-slate-400" />
                                )}
                              </div>
                            </button>

                            {/* Item #15(c) & (e): Account Details + Deposit Form appear ONLY after channel is selected! */}
                            {isSelected && (
                              <form
                                onSubmit={handleSubmitDeposit}
                                noValidate
                                className="px-4 pb-5 pt-4 border-t border-emerald-200/80 bg-white space-y-4 text-xs"
                              >
                                {/* Account Details Card */}
                                <div className="p-3.5 rounded-xl bg-slate-50 border border-slate-200 space-y-3">
                                  <div className="font-bold text-emerald-700 flex items-center gap-1.5">
                                    <ShieldCheck className="w-4 h-4 text-emerald-600" />
                                    <span>Send Payment To — {method.name}</span>
                                  </div>

                                  {method.accountTitle && (
                                    <div>
                                      <div className="text-[11px] text-slate-500">Account Name</div>
                                      <div className="font-bold text-slate-900 text-sm mt-0.5">
                                        {method.accountTitle}
                                      </div>
                                    </div>
                                  )}

                                  <div>
                                    <div className="text-[11px] text-slate-500">{fieldLabel}</div>
                                    <div className="mt-1 flex items-center justify-between gap-2 p-2.5 rounded-xl bg-white border border-slate-200 font-mono font-bold text-slate-900">
                                      <span className="break-all text-xs">{method.accountNumber}</span>
                                      <button
                                        type="button"
                                        onClick={() => handleCopyAccount(method.accountNumber)}
                                        className="btn-secondary !h-8 !px-2.5 shrink-0"
                                      >
                                        {copied ? (
                                          <Check className="w-3.5 h-3.5 text-emerald-600" />
                                        ) : (
                                          <Copy className="w-3.5 h-3.5" />
                                        )}
                                        <span>{copied ? 'Copied' : 'Copy'}</span>
                                      </button>
                                    </div>
                                  </div>

                                  {method.qrCodeUrl && method.qrCodeUrl.trim() !== '' && (
                                    <div className="pt-1 flex flex-col items-center gap-2 p-3 rounded-xl bg-white border border-slate-200">
                                      <span className="text-[10px] font-bold text-slate-500 uppercase tracking-wider">
                                        Scan QR Code
                                      </span>
                                      <div className="w-full max-w-[340px] aspect-square rounded-xl bg-white p-1 border border-slate-100">
                                        <img
                                          src={method.qrCodeUrl}
                                          alt={`${method.name} QR Code`}
                                          className="w-full h-full object-contain"
                                          style={{ imageRendering: 'pixelated' }}
                                        />
                                      </div>
                                    </div>
                                  )}
                                </div>

                                {/* Amount (USD) — Locked when coming from Package selection (Item #14) */}
                                <div>
                                  <div className="flex items-center justify-between gap-2 mb-1.5">
                                    <label className="text-xs font-bold text-slate-700 flex items-center gap-1.5">
                                      <span>Amount (USD)</span>
                                      <span className="text-rose-600">*</span>
                                      {lockedPackage && (
                                        <span className="inline-flex items-center gap-1 text-[10px] font-bold px-2 py-0.5 rounded-full bg-emerald-50 border border-emerald-200 text-emerald-700">
                                          <Lock className="w-3 h-3" /> Fixed for {lockedPackage.packageName}
                                        </span>
                                      )}
                                    </label>
                                  </div>
                                  <input
                                    type="text"
                                    inputMode="decimal"
                                    placeholder="50.00"
                                    readOnly={Boolean(lockedPackage)}
                                    value={lockedPackage ? lockedPackage.amountUSD : amountInput}
                                    onChange={(e) => {
                                      if (lockedPackage) return;
                                      const val = e.target.value;
                                      if (/^[0-9.,\s$]*$/.test(val)) {
                                        setAmountInput(val);
                                        setFieldErrors((f) => ({ ...f, amount: undefined }));
                                      }
                                    }}
                                    className={`w-full h-11 rounded-[10px] px-3.5 text-sm font-bold tabular-nums border ${
                                      lockedPackage
                                        ? 'bg-slate-100 border-slate-200 text-slate-700 cursor-not-allowed'
                                        : fieldErrors.amount
                                        ? 'bg-rose-50/30 border-rose-400 text-slate-900'
                                        : 'bg-slate-50 border-slate-200 text-slate-900 focus:border-orange-500'
                                    }`}
                                  />
                                  {fieldErrors.amount && (
                                    <p className="mt-1.5 text-xs text-rose-600 flex items-center gap-1">
                                      <AlertCircle className="w-3.5 h-3.5 shrink-0" />
                                      {fieldErrors.amount}
                                    </p>
                                  )}

                                  {/* Item #18: Fixed Rate & Exact Converted Amount to Send */}
                                  {method.currency && method.currency !== 'USD' && (method.exchangeRate || 1) > 0 && (
                                    <div className="mt-2 p-3 rounded-xl bg-orange-50/70 border border-orange-200 text-xs flex flex-wrap items-center justify-between gap-2">
                                      <span className="text-slate-700 font-semibold">
                                        Rate: <strong>1 USD = {method.exchangeRate} {method.currency}</strong>
                                      </span>
                                      {Number.isFinite(activeUsdNumber) && activeUsdNumber > 0 ? (
                                        <span className="font-extrabold text-orange-700 tabular-nums">
                                          Send:{' '}
                                          {(activeUsdNumber * (method.exchangeRate || 1)).toLocaleString('en-US', {
                                            minimumFractionDigits: 2,
                                            maximumFractionDigits: 2,
                                          })}{' '}
                                          {method.currency}
                                        </span>
                                      ) : (
                                        <span className="text-[11px] text-slate-500">
                                          Enter USD amount to see {method.currency}
                                        </span>
                                      )}
                                    </div>
                                  )}
                                </div>

                                {/* Receipt Upload (Required) */}
                                <div>
                                  <label className="block text-xs font-bold text-slate-700 mb-1.5">
                                    Payment Receipt Screenshot <span className="text-rose-600">*</span>
                                  </label>
                                  {!proofImage ? (
                                    <label
                                      className={`border-2 border-dashed rounded-xl p-4 flex flex-col items-center justify-center gap-1.5 cursor-pointer transition-all text-center ${
                                        fieldErrors.proof
                                          ? 'border-rose-400 bg-rose-50/40'
                                          : 'border-slate-200 hover:border-emerald-500 bg-slate-50/60 hover:bg-emerald-50/30'
                                      }`}
                                    >
                                      <UploadCloud className={`w-5 h-5 ${fieldErrors.proof ? 'text-rose-500' : 'text-slate-400'}`} />
                                      <span className="text-xs font-bold text-slate-700">Upload receipt image</span>
                                      <span className="text-[11px] text-slate-400">PNG, JPG, or WEBP (max 5 MB)</span>
                                      <input type="file" accept="image/*" onChange={handleReceiptFileChange} className="hidden" />
                                    </label>
                                  ) : (
                                    <div className="p-3 rounded-xl bg-slate-50 border border-slate-200 flex items-center justify-between gap-3">
                                      <div className="flex items-center gap-3 min-w-0">
                                        <img
                                          src={proofImage}
                                          alt="Receipt preview"
                                          className="w-11 h-11 rounded-lg object-cover border border-slate-200 shrink-0"
                                        />
                                        <div className="min-w-0">
                                          <div className="text-xs font-bold text-slate-900 truncate">
                                            {proofFileName || 'Receipt attached'}
                                          </div>
                                          <span className="text-[11px] font-semibold text-emerald-700 flex items-center gap-1">
                                            <CheckCircle2 className="w-3 h-3" /> Ready
                                          </span>
                                        </div>
                                      </div>
                                      <button
                                        type="button"
                                        onClick={() => {
                                          setProofImage('');
                                          setProofFileName('');
                                        }}
                                        className="p-2 rounded-lg text-slate-400 hover:text-rose-600 hover:bg-rose-50 cursor-pointer"
                                      >
                                        <Trash2 className="w-4 h-4" />
                                      </button>
                                    </div>
                                  )}
                                  {fieldErrors.proof && (
                                    <p className="mt-1.5 text-xs text-rose-600 flex items-center gap-1">
                                      <AlertCircle className="w-3.5 h-3.5 shrink-0" />
                                      {fieldErrors.proof}
                                    </p>
                                  )}
                                </div>

                                {/* Optional TxID / Sender Details */}
                                <div>
                                  <button
                                    type="button"
                                    onClick={() => setShowOptionalDetails((v) => !v)}
                                    className="text-xs font-bold text-slate-500 hover:text-orange-600 underline cursor-pointer"
                                  >
                                    {showOptionalDetails
                                      ? 'Hide optional details'
                                      : '+ Add Transaction ID / Sender Name (Optional)'}
                                  </button>
                                  {showOptionalDetails && (
                                    <div className="mt-2.5 space-y-3 p-3.5 rounded-xl bg-slate-50 border border-slate-200">
                                      <div>
                                        <label className="block text-xs font-bold text-slate-700 mb-1">
                                          Transaction ID / Reference (Optional)
                                        </label>
                                        <input
                                          type="text"
                                          placeholder="Optional transaction reference"
                                          value={txRefInput}
                                          onChange={(e) => setTxRefInput(e.target.value)}
                                          className="w-full h-10 rounded-[10px] px-3 text-xs font-mono bg-white border border-slate-200"
                                        />
                                      </div>
                                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                                        <div>
                                          <label className="block text-xs font-bold text-slate-700 mb-1">
                                            Sender Name
                                          </label>
                                          <input
                                            type="text"
                                            placeholder="Account holder name"
                                            value={senderName}
                                            onChange={(e) => setSenderName(e.target.value)}
                                            className="w-full h-10 rounded-[10px] px-3 text-xs bg-white border border-slate-200"
                                          />
                                        </div>
                                        <div>
                                          <label className="block text-xs font-bold text-slate-700 mb-1">
                                            Sender Wallet / Phone
                                          </label>
                                          <input
                                            type="text"
                                            placeholder="Optional"
                                            value={senderPhone}
                                            onChange={(e) => setSenderPhone(e.target.value)}
                                            className="w-full h-10 rounded-[10px] px-3 text-xs bg-white border border-slate-200"
                                          />
                                        </div>
                                      </div>
                                    </div>
                                  )}
                                </div>

                                {errorMsg && (
                                  <div className="p-3 rounded-xl bg-rose-50 border border-rose-200 text-rose-700 text-xs flex items-start gap-2">
                                    <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
                                    <span>{errorMsg}</span>
                                  </div>
                                )}
                                {successMsg && (
                                  <div className="p-3 rounded-xl bg-emerald-50 border border-emerald-200 text-emerald-900 text-xs flex items-start gap-2">
                                    <CheckCircle2 className="w-4 h-4 shrink-0 text-emerald-600 mt-0.5" />
                                    <span>{successMsg}</span>
                                  </div>
                                )}

                                <button type="submit" disabled={submitting} className="btn-primary w-full !h-11">
                                  <ArrowDownLeft className="w-4 h-4" />
                                  <span>
                                    {submitting
                                      ? 'Submitting…'
                                      : lockedPackage
                                      ? `Submit Deposit & Activate ${lockedPackage.packageName}`
                                      : 'Submit Deposit'}
                                  </span>
                                </button>
                              </form>
                            )}
                          </div>
                        );
                      })}
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        )}
      </div>

      {/* Deposit History (Auto-updates live every 10s!) */}
      <div className="card-white p-5 space-y-4">
        <h3 className="text-sm font-bold text-slate-900">Your Deposit History</h3>
        {deposits.length === 0 ? (
          <p className="text-xs text-slate-500 py-4 text-center">No deposit requests yet.</p>
        ) : (
          <div className="space-y-2.5">
            {deposits.map((dep) => (
              <div
                key={dep.id}
                className="p-4 rounded-xl bg-slate-50 border border-slate-200 space-y-2 text-xs"
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <div className="font-extrabold text-slate-900 text-sm tabular-nums flex items-center gap-2 flex-wrap">
                      <span>{formatUSD(dep.amountCents)}</span>
                      {dep.targetPackage && (
                        <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-orange-50 border border-orange-200 text-orange-700">
                          {dep.targetPackage.packageName} Plan
                        </span>
                      )}
                    </div>
                    <div className="text-[11px] text-slate-500 mt-0.5">
                      {dep.paymentMethod?.name ? `${dep.paymentMethod.name} · ` : ''}
                      <span className="font-mono">{dep.transactionRef}</span> · {formatDateTime(dep.createdAt)}
                    </div>
                  </div>
                  <div className="flex items-center gap-2 shrink-0">
                    {dep.proofImageUrl && (
                      <button
                        type="button"
                        onClick={() => setViewingSlipUrl(dep.proofImageUrl || null)}
                        className="btn-secondary !h-8 !px-2.5 text-[11px]"
                      >
                        <Eye className="w-3.5 h-3.5 text-slate-500" />
                        <span>View slip</span>
                      </button>
                    )}
                    <span
                      className={`text-[11px] font-bold px-2.5 py-1 rounded-full border ${
                        dep.status === 'APPROVED'
                          ? 'status-success-pill'
                          : dep.status === 'REJECTED'
                          ? 'status-error-pill'
                          : 'status-pending-pill'
                      }`}
                    >
                      {dep.status === 'PENDING'
                        ? 'Pending'
                        : dep.status === 'APPROVED'
                        ? 'Approved'
                        : 'Rejected'}
                    </span>
                  </div>
                </div>
                {dep.rejectionReason && (
                  <div className="text-xs text-rose-700 pt-1.5 border-t border-slate-200">
                    Reason: {dep.rejectionReason}
                  </div>
                )}
              </div>
            ))}
          </div>
        )}
      </div>

      {/* View Slip Modal */}
      {viewingSlipUrl && (
        <div
          onClick={() => setViewingSlipUrl(null)}
          className="fixed inset-0 z-50 bg-slate-950/75 backdrop-blur-xs flex items-center justify-center p-4"
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="bg-white rounded-2xl max-w-lg w-full p-4 space-y-3 shadow-2xl relative animate-modal-in"
          >
            <div className="flex items-center justify-between">
              <span className="text-sm font-bold text-slate-900">Payment Receipt</span>
              <button
                type="button"
                onClick={() => setViewingSlipUrl(null)}
                className="w-8 h-8 rounded-lg hover:bg-slate-100 text-slate-500 flex items-center justify-center cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <img
              src={viewingSlipUrl}
              alt="Payment receipt"
              className="w-full max-h-[70vh] object-contain rounded-xl border border-slate-200 bg-slate-50"
            />
          </div>
        </div>
      )}
    </div>
  );
};
