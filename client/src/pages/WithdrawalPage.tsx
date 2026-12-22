import React, { useState, useEffect } from 'react';
import api from '../services/api.js';
import { useAuth } from '../context/AuthContext.js';
import { PaymentMethod, WithdrawalRequest } from '../types/index.js';
import { useToast } from '../components/ToastProvider.js';
import {
  formatDateTime,
  formatPayoutMethod,
  formatUSD,
  shortenCode,
} from '../utils/formatters.js';
import {
  ArrowUpRight,
  CheckCircle2,
  AlertCircle,
  Clock,
  Lock,
  Copy,
  Check,
  RefreshCw,
  ChevronDown,
  ChevronUp,
} from 'lucide-react';

interface WithdrawalProps {
  navigate?: (route: string) => void;
}

const DEFAULT_MIN_WITHDRAWAL_USD = 10;

const CURRENCY_TO_COUNTRY: Record<string, string> = {
  PKR: 'Pakistan',
  INR: 'India',
  BDT: 'Bangladesh',
  QAR: 'Qatar',
  OMR: 'Oman',
  BHD: 'Bahrain',
  AED: 'UAE',
  SAR: 'Saudi Arabia',
  KWD: 'Kuwait',
};

function inferChannelPayoutMeta(channel: PaymentMethod): {
  payoutMethod: 'CRYPTO_USDT' | 'BINANCE' | 'LOCAL_BANK' | 'USD_BANK_WIRE';
  countryLabel: string;
  defaultCountry: string;
} {
  const hay = `${channel.code || ''} ${channel.name || ''}`.toLowerCase();
  const curr = (channel.currency || 'USD').toUpperCase();
  if (hay.includes('usdt') || hay.includes('trc') || hay.includes('crypto')) {
    return { payoutMethod: 'CRYPTO_USDT', countryLabel: 'Crypto · USD', defaultCountry: '' };
  }
  if (hay.includes('binance')) {
    return { payoutMethod: 'BINANCE', countryLabel: 'Binance · USD', defaultCountry: '' };
  }
  if (curr !== 'USD') {
    const mappedCountry = CURRENCY_TO_COUNTRY[curr] || 'Local Bank';
    return {
      payoutMethod: 'LOCAL_BANK',
      countryLabel: `${mappedCountry} · ${curr}`,
      defaultCountry: CURRENCY_TO_COUNTRY[curr] || 'Pakistan',
    };
  }
  return { payoutMethod: 'USD_BANK_WIRE', countryLabel: 'Bank Wire · USD', defaultCountry: '' };
}

function validatePayoutAddressClient(
  payoutMethod: string,
  accountNumber: string
): string | null {
  const num = accountNumber.trim();
  if (!num) {
    return payoutMethod === 'CRYPTO_USDT'
      ? 'Enter your USDT TRC-20 wallet address (starts with T, 34 characters).'
      : payoutMethod === 'BINANCE'
      ? 'Enter your Binance Pay ID / UID (6–15 digits) or registered email.'
      : payoutMethod === 'LOCAL_BANK'
      ? 'Enter your local bank IBAN or account number (8–40 characters).'
      : 'Enter your bank account / IBAN and SWIFT details (min 8 characters).';
  }
  if (payoutMethod === 'CRYPTO_USDT') {
    if (!/^T[1-9A-HJ-NP-Za-km-z]{33}$/.test(num)) {
      return 'Invalid USDT TRC-20 wallet address. It must start with "T" and be exactly 34 valid Base58 characters.';
    }
  } else if (payoutMethod === 'BINANCE') {
    const isUid = /^\d{6,15}$/.test(num);
    const isEmail = /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(num);
    if (!isUid && !isEmail) {
      return 'Invalid Binance destination. Enter a 6–15 digit Binance Pay ID / UID or a valid email address.';
    }
  } else if (payoutMethod === 'LOCAL_BANK') {
    const cleaned = num.replace(/\s+/g, '');
    if (!/^[A-Za-z0-9-]{8,40}$/.test(cleaned)) {
      return 'Invalid IBAN / Bank Account Number. Use 8–40 letters or digits.';
    }
  } else {
    if (num.length < 8) {
      return 'Please enter a valid bank account / IBAN & SWIFT number (minimum 8 characters).';
    }
  }
  return null;
}

export const WithdrawalPage: React.FC<WithdrawalProps> = () => {
  const { user, wallet, refreshWallet, refreshUser } = useAuth();
  const { showToast } = useToast();

  // Retest Item #14: Show ONLY Super Admin-added active payment channels, collapsed until user clicks one!
  const [channels, setChannels] = useState<PaymentMethod[]>([]);
  const [selectedChannel, setSelectedChannel] = useState<PaymentMethod | null>(null);
  const [payoutMethod, setPayoutMethod] = useState(user?.savedPayoutMethod || 'CRYPTO_USDT');
  const [country, setCountry] = useState(user?.savedCountry || 'Pakistan');
  const [bankName, setBankName] = useState(user?.savedBankName || '');
  const [amountInput, setAmountInput] = useState('');
  const [accountTitle, setAccountTitle] = useState(user?.savedAccountTitle || user?.fullName || '');
  const [accountNumber, setAccountNumber] = useState(user?.savedAccountNumber || '');
  const [withdrawals, setWithdrawals] = useState<WithdrawalRequest[]>([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [successMsg, setSuccessMsg] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [fieldErrors, setFieldErrors] = useState<{ amount?: string; title?: string; number?: string; bank?: string }>({});
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [minWithdrawalUSD, setMinWithdrawalUSD] = useState<number>(DEFAULT_MIN_WITHDRAWAL_USD);
  const [maxWithdrawalUSD, setMaxWithdrawalUSD] = useState<number>(0);

  const fetchWithdrawalData = async (isManual = false, isSilent = false) => {
    if (isManual) setRefreshing(true);
    else if (!isSilent) setLoading(true);
    try {
      const [res, wdChannelsRes, methodsRes, limitsRes] = await Promise.all([
        api.getMyWithdrawals(),
        api.getWithdrawChannels().catch(() => ({ success: false, data: [] })),
        api.getPaymentMethods(),
        api.getWithdrawalLimits().catch(() => ({ success: false, data: null })),
      ]);
      if (limitsRes.success && limitsRes.data) {
        setMinWithdrawalUSD(Number(limitsRes.data.minWithdrawalUSD ?? DEFAULT_MIN_WITHDRAWAL_USD));
        setMaxWithdrawalUSD(Number(limitsRes.data.maxWithdrawalUSD ?? 0));
      }
      if (res.success && res.data) {
        setWithdrawals(res.data);
      }
      // Use dedicated W.D Payment Channels if Super Admin configured them; otherwise fall back to active deposit channels
      const dedicatedWd =
        wdChannelsRes.success && Array.isArray(wdChannelsRes.data) && wdChannelsRes.data.length > 0
          ? wdChannelsRes.data
              .filter((c: any) => c && c.isActive !== false)
              .map((c: any) => ({
                id: c.id,
                name: c.name,
                code: c.payoutMethod || c.id,
                currency: c.currency || 'USD',
                exchangeRate: Number(c.exchangeRate) || 1,
                country: c.country || 'International (USD)',
                iconUrl: c.iconUrl || null,
                accountLabel: c.accountLabel || 'Account Number / IBAN / Wallet Address',
                instructions: c.instructions || '',
                isActive: true,
              }))
          : null;

      if (dedicatedWd && dedicatedWd.length > 0) {
        setChannels(dedicatedWd as any);
        setSelectedChannel((prev) =>
          prev ? (dedicatedWd.find((c: any) => c.id === prev.id) as any) || null : null
        );
      } else if (methodsRes.success && Array.isArray(methodsRes.data)) {
        const active = methodsRes.data.filter((m: PaymentMethod) => m.isActive);
        setChannels(active);
        setSelectedChannel((prev) =>
          prev ? active.find((c: PaymentMethod) => c.id === prev.id) || null : null
        );
      }
      if (isManual) {
        await refreshWallet();
        showToast('Withdrawal channels and status refreshed.', 'success');
      }
    } catch (err) {
      if (!isSilent) console.error('Failed to load withdrawals:', err);
    } finally {
      if (!isSilent) setLoading(false);
      setRefreshing(false);
    }
  };

  useEffect(() => {
    refreshWallet();
    fetchWithdrawalData(false, false);
    // Item #3: Live auto-refresh every 10s + on window focus so withdrawal status & channels update without reload!
    const timer = setInterval(() => {
      fetchWithdrawalData(false, true);
      refreshWallet();
    }, 10000);
    const onFocus = () => {
      fetchWithdrawalData(false, true);
      refreshWallet();
    };
    window.addEventListener('focus', onFocus);
    return () => {
      clearInterval(timer);
      window.removeEventListener('focus', onFocus);
    };
  }, []);

  const handleToggleChannel = (channel: PaymentMethod) => {
    setErrorMsg(null);
    setSuccessMsg(null);
    setFieldErrors({});
    if (selectedChannel?.id === channel.id) {
      setSelectedChannel(null);
      return;
    }
    setSelectedChannel(channel);
    const meta = inferChannelPayoutMeta(channel);
    setPayoutMethod(meta.payoutMethod);
    if (meta.payoutMethod === 'LOCAL_BANK') {
      // Strictly lock Country to the exact country of the Super Admin-added channel — NEVER let users pick unadded countries!
      const lockedCountry = meta.defaultCountry || 'Local Bank';
      setCountry(lockedCountry);
      setBankName(
        user?.savedPayoutMethod === 'LOCAL_BANK' &&
          user?.savedCountry === lockedCountry &&
          user?.savedBankName
          ? user.savedBankName
          : channel.name
      );
    } else {
      setCountry('');
      setBankName('');
    }
    setAccountTitle(user?.savedAccountTitle || user?.fullName || '');
    setAccountNumber(
      user?.savedPayoutMethod === meta.payoutMethod &&
        (meta.payoutMethod !== 'LOCAL_BANK' || user?.savedCountry === meta.defaultCountry) &&
        user?.savedAccountNumber
        ? user.savedAccountNumber
        : ''
    );
  };

  // Item #1: Unified "My Earnings" withdrawable balance (Video Ad Rewards + Referrals + Bonuses pooled together!)
  const videoRewardsCents = wallet?.USD?.videoRewardsCents ?? 0;
  const referralCents = wallet?.USD?.referralCents ?? 0;
  const otherRewardsCents = wallet?.USD?.otherRewardsCents ?? 0;
  const availableBalanceCents = videoRewardsCents + referralCents + otherRewardsCents;

  // Item #41: Strict status colors (Approved/Completed ALWAYS green!)
  const getStatusBadge = (status: string) => {
    switch (status) {
      case 'PAID':
      case 'COMPLETED':
        return { label: 'Completed', cls: 'status-success-pill' };
      case 'APPROVED':
        return { label: 'Approved', cls: 'status-success-pill' };
      case 'REJECTED':
      case 'FAILED':
      case 'CANCELLED':
        return { label: status === 'CANCELLED' ? 'Cancelled' : 'Rejected', cls: 'status-error-pill' };
      case 'PROCESSING':
        return { label: 'Processing', cls: 'status-pending-pill' };
      case 'UNDER_REVIEW':
        return { label: 'In Review', cls: 'status-pending-pill' };
      default:
        return { label: 'Pending', cls: 'status-pending-pill' };
    }
  };

  const handleCopyAddress = (id: string, val: string) => {
    navigator.clipboard.writeText(val);
    setCopiedId(id);
    showToast('Payout address copied.', 'success');
    setTimeout(() => setCopiedId(null), 1800);
  };

  const handleWithdrawalSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);
    setSuccessMsg(null);

    const errs: { amount?: string; title?: string; number?: string; bank?: string } = {};
    const parsedAmount = parseFloat(amountInput);

    if (isNaN(parsedAmount) || parsedAmount <= 0) {
      errs.amount = 'Enter a valid USD amount.';
    } else if (minWithdrawalUSD > 0 && parsedAmount < minWithdrawalUSD) {
      errs.amount = `Minimum withdrawal is $${minWithdrawalUSD.toFixed(2)} USD.`;
    } else if (maxWithdrawalUSD > 0 && parsedAmount > maxWithdrawalUSD) {
      errs.amount = `Maximum withdrawal per request is $${maxWithdrawalUSD.toFixed(2)} USD.`;
    } else if (Math.round(parsedAmount * 100) > availableBalanceCents) {
      errs.amount = `Exceeds available My Earnings balance (${formatUSD(availableBalanceCents)}).`;
    }

    if (payoutMethod === 'LOCAL_BANK' && !bankName.trim()) {
      errs.bank = 'Enter your bank name (e.g. Meezan Bank, HDFC, Emirates NBD).';
    }
    if (!accountTitle.trim()) {
      errs.title = 'Enter the recipient account holder name.';
    }
    if (!accountNumber.trim()) {
      errs.number = 'Account number or wallet address is required.';
    } else {
      const addrError = validatePayoutAddressClient(payoutMethod, accountNumber);
      if (addrError) {
        errs.number = addrError;
      }
    }

    if (Object.keys(errs).length > 0) {
      setFieldErrors(errs);
      return;
    }

    setFieldErrors({});
    const amountCents = Math.round(parsedAmount * 100);
    setSubmitting(true);
    try {
      const res = await api.createWithdrawalRequest({
        amountCents,
        currency: 'USD',
        payoutMethod,
        country: payoutMethod === 'LOCAL_BANK' ? country : undefined,
        bankName: payoutMethod === 'LOCAL_BANK' ? bankName.trim() : undefined,
        accountTitle: accountTitle.trim(),
        accountNumber: accountNumber.trim(),
        sourceWallet: 'COMBINED_EARNINGS',
      });

      if (res.success) {
        setSuccessMsg(
          `Withdrawal request for ${formatUSD(amountCents)} submitted. Your payout details have been saved for future withdrawals.`
        );
        showToast('Withdrawal request submitted & payout details saved.', 'success');
        setAmountInput('');
        await Promise.all([refreshWallet(), refreshUser(), fetchWithdrawalData(false)]);
      } else {
        setErrorMsg(res.error?.message || 'Unable to submit withdrawal request.');
      }
    } catch {
      setErrorMsg('Network error submitting withdrawal request.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
      {/* Left: My Earnings + Admin-Added Payout Channels Accordion (Retest Item #14) */}
      <div className="lg:col-span-6 space-y-5">
        <div className="card-white p-6 space-y-5">
          <div>
            <h3 className="text-base font-bold text-slate-900">Request a USD Payout</h3>
            <p className="text-xs text-slate-500 mt-0.5">
              Minimum withdrawal: <strong className="text-slate-800">${minWithdrawalUSD.toFixed(2)} USD</strong>
              {maxWithdrawalUSD > 0 && (
                <>
                  {' '}· Maximum: <strong className="text-slate-800">${maxWithdrawalUSD.toFixed(2)} USD</strong>
                </>
              )}{' '}
              from your combined My Earnings balance.
            </p>
          </div>

          {/* Item #1: ONE Unified "My Earnings" Withdrawable Balance Card */}
          <div className="p-4 rounded-2xl bg-orange-50/70 border border-orange-200 space-y-2.5">
            <div className="flex items-center justify-between gap-2">
              <span className="text-[11px] font-extrabold uppercase tracking-wider text-orange-700">
                My Earnings (Withdrawable)
              </span>
              <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-white border border-orange-200 text-slate-700">
                All Earnings Pooled
              </span>
            </div>
            <div className="text-3xl font-black text-slate-900 tabular-nums">
              {formatUSD(availableBalanceCents)}
            </div>
            <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-[11px] text-slate-600 pt-1.5 border-t border-orange-200/70 tabular-nums">
              <span>
                Video Ads: <strong className="status-money-in">{formatUSD(videoRewardsCents)}</strong>
              </span>
              <span>·</span>
              <span>
                Referrals: <strong className="status-money-in">{formatUSD(referralCents)}</strong>
              </span>
              <span>·</span>
              <span>
                Bonuses: <strong className="status-money-in">{formatUSD(otherRewardsCents)}</strong>
              </span>
            </div>
            <p className="text-[11px] text-slate-500">
              All your earnings (Video Ads, Referrals, and Bonuses) are combined here for easy withdrawal anytime once you reach ${minWithdrawalUSD.toFixed(2)} USD.
            </p>
          </div>

          {/* Retest Item #14: Admin-Added Payout Channels List — Collapsed Until Clicked! */}
          <div className="space-y-2.5">
            <div className="flex items-center justify-between">
              <label className="text-xs font-bold uppercase tracking-wider text-slate-500">
                Select Payout Channel
              </label>
              <span className="text-[11px] text-slate-400">
                Tap a channel to enter details
              </span>
            </div>

            {loading ? (
              <div className="space-y-2">
                <div className="h-14 rounded-2xl skeleton-shimmer" />
                <div className="h-14 rounded-2xl skeleton-shimmer" />
              </div>
            ) : channels.length === 0 ? (
              <div className="p-4 rounded-xl bg-slate-50 border border-slate-200 text-xs text-slate-600">
                No active payout channels are available right now. Please check back shortly or contact Support.
              </div>
            ) : (
              <div className="space-y-2.5">
                {channels.map((channel) => {
                  const isOpen = selectedChannel?.id === channel.id;
                  const meta = inferChannelPayoutMeta(channel);
                  return (
                    <div
                      key={channel.id}
                      className={`rounded-2xl border transition-all overflow-hidden ${
                        isOpen
                          ? 'border-emerald-500 bg-emerald-50/30 shadow-sm'
                          : 'border-slate-200 bg-white hover:border-slate-300'
                      }`}
                    >
                      <button
                        type="button"
                        onClick={() => handleToggleChannel(channel)}
                        className="w-full text-left p-4 flex items-center justify-between gap-3 cursor-pointer"
                      >
                        <div className="flex items-center gap-3 min-w-0">
                          {channel.iconUrl && (
                            <img
                              src={channel.iconUrl}
                              alt={channel.name}
                              className="w-8 h-8 rounded-lg object-contain border border-slate-200 bg-white p-0.5 shrink-0"
                            />
                          )}
                          <div className="space-y-0.5 min-w-0">
                            <div className="text-sm font-bold text-slate-900 flex items-center gap-2 flex-wrap">
                              <span className="truncate">{channel.name}</span>
                              <span className="text-[10px] font-extrabold px-1.5 py-0.5 rounded bg-slate-100 text-slate-700 border border-slate-200">
                                {channel.currency || 'USD'}
                              </span>
                            </div>
                            <div className="text-[11px] text-slate-500">
                              {meta.countryLabel}
                              {channel.currency && channel.currency !== 'USD' && channel.exchangeRate
                                ? ` · 1 USD = ${channel.exchangeRate} ${channel.currency}`
                                : ''}
                            </div>
                          </div>
                        </div>
                        <div className="flex items-center gap-1.5 shrink-0">
                          <span className="text-[11px] font-bold text-slate-500">
                            {isOpen ? 'Close' : 'Withdraw'}
                          </span>
                          {isOpen ? (
                            <ChevronUp className="w-4 h-4 text-emerald-600" />
                          ) : (
                            <ChevronDown className="w-4 h-4 text-slate-400" />
                          )}
                        </div>
                      </button>

                      {/* Form opens ONLY inside the clicked Admin-added channel! */}
                      {isOpen && (
                        <form
                          onSubmit={handleWithdrawalSubmit}
                          noValidate
                          className="px-4 pb-5 pt-4 border-t border-emerald-200/70 bg-white space-y-4"
                        >
                          {payoutMethod === 'LOCAL_BANK' && (
                            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 p-3.5 rounded-xl bg-slate-50 border border-slate-200">
                              <div>
                                <label className="block text-xs font-bold text-slate-700 mb-1.5">
                                  Country (Channel Provided)
                                </label>
                                <div className="w-full h-10 bg-slate-100 border border-slate-200 rounded-[10px] px-3 text-xs font-bold text-slate-800 flex items-center justify-between">
                                  <span>{country}</span>
                                  <span className="text-[10px] font-extrabold px-1.5 py-0.5 rounded bg-white border border-slate-200 text-slate-600">
                                    {channel.currency}
                                  </span>
                                </div>
                              </div>
                              <div>
                                <label className="block text-xs font-bold text-slate-700 mb-1.5">
                                  Bank Name <span className="text-rose-600">*</span>
                                </label>
                                <input
                                  type="text"
                                  placeholder={`Your bank name in ${country}`}
                                  value={bankName}
                                  onChange={(e) => {
                                    setBankName(e.target.value);
                                    setFieldErrors((f) => ({ ...f, bank: undefined }));
                                  }}
                                  className={`w-full h-10 rounded-[10px] px-3 text-xs bg-white border text-slate-900 ${
                                    fieldErrors.bank
                                      ? 'border-rose-400 bg-rose-50/30'
                                      : 'border-slate-200 focus:border-orange-500'
                                  }`}
                                />
                                {fieldErrors.bank && (
                                  <p className="mt-1 text-[11px] text-rose-600">{fieldErrors.bank}</p>
                                )}
                              </div>
                              <p className="sm:col-span-2 text-[11px] text-slate-500">
                                Your balance is calculated in USD. Once approved, administration sends the equivalent {channel.currency} amount directly to your {country} bank account.
                              </p>
                            </div>
                          )}

                          {/* Amount */}
                          <div>
                            <div className="flex justify-between items-center mb-1.5">
                              <label className="text-xs font-bold text-slate-700">
                                Withdrawal Amount (USD) <span className="text-rose-600">*</span>
                              </label>
                              <button
                                type="button"
                                disabled={availableBalanceCents <= 0}
                                onClick={() => {
                                  const cappedCents =
                                    maxWithdrawalUSD > 0
                                      ? Math.min(availableBalanceCents, Math.round(maxWithdrawalUSD * 100))
                                      : availableBalanceCents;
                                  setAmountInput((cappedCents / 100).toFixed(2));
                                  setFieldErrors((f) => ({ ...f, amount: undefined }));
                                }}
                                className="text-xs font-bold text-emerald-700 hover:underline disabled:opacity-40 cursor-pointer tabular-nums"
                              >
                                Use max ({formatUSD(maxWithdrawalUSD > 0 ? Math.min(availableBalanceCents, Math.round(maxWithdrawalUSD * 100)) : availableBalanceCents)})
                              </button>
                            </div>
                            <input
                              type="number"
                              step="0.01"
                              min={minWithdrawalUSD}
                              max={maxWithdrawalUSD > 0 ? maxWithdrawalUSD : undefined}
                              placeholder={`Minimum ${minWithdrawalUSD.toFixed(2)}${maxWithdrawalUSD > 0 ? ` · Max ${maxWithdrawalUSD.toFixed(2)}` : ''}`}
                              value={amountInput}
                              onChange={(e) => {
                                setAmountInput(e.target.value);
                                setFieldErrors((f) => ({ ...f, amount: undefined }));
                              }}
                              className={`w-full h-11 rounded-[10px] px-3.5 text-sm font-bold tabular-nums bg-slate-50 border text-slate-900 ${
                                fieldErrors.amount
                                  ? 'border-rose-400 bg-rose-50/30'
                                  : 'border-slate-200 focus:border-emerald-500'
                              }`}
                            />
                            {fieldErrors.amount && (
                              <p className="mt-1.5 text-xs text-rose-600 flex items-center gap-1">
                                <AlertCircle className="w-3.5 h-3.5 shrink-0" />
                                {fieldErrors.amount}
                              </p>
                            )}
                            {/* Item #18: Fixed Rate & Exact Converted Amount Member Will Receive */}
                            {channel.currency && channel.currency !== 'USD' && (channel.exchangeRate || 1) > 0 && (
                              <div className="mt-2 p-3 rounded-xl bg-emerald-50/70 border border-emerald-200 text-xs flex flex-wrap items-center justify-between gap-2">
                                <span className="text-slate-700 font-semibold">
                                  Fixed Rate: <strong>1 USD = {channel.exchangeRate} {channel.currency}</strong>
                                </span>
                                {(() => {
                                  const usdVal = parseFloat(amountInput);
                                  if (Number.isFinite(usdVal) && usdVal > 0) {
                                    return (
                                      <span className="font-extrabold text-emerald-700 tabular-nums">
                                        You will receive:{' '}
                                        {(usdVal * (channel.exchangeRate || 1)).toLocaleString('en-US', {
                                          minimumFractionDigits: 2,
                                          maximumFractionDigits: 2,
                                        })}{' '}
                                        {channel.currency}
                                      </span>
                                    );
                                  }
                                  return (
                                    <span className="text-[11px] text-slate-500">
                                      Enter USD amount to see {channel.currency} payout
                                    </span>
                                  );
                                })()}
                              </div>
                            )}
                          </div>

                          {/* Beneficiary Name */}
                          <div>
                            <label className="block text-xs font-bold text-slate-700 mb-1.5">
                              Account Holder Name <span className="text-rose-600">*</span>
                            </label>
                            <input
                              type="text"
                              placeholder="Full name on receiving account"
                              value={accountTitle}
                              onChange={(e) => {
                                setAccountTitle(e.target.value);
                                setFieldErrors((f) => ({ ...f, title: undefined }));
                              }}
                              className={`w-full h-10 rounded-[10px] px-3.5 text-xs bg-slate-50 border text-slate-900 ${
                                fieldErrors.title
                                  ? 'border-rose-400 bg-rose-50/30'
                                  : 'border-slate-200 focus:border-emerald-500'
                              }`}
                            />
                            {fieldErrors.title && (
                              <p className="mt-1.5 text-xs text-rose-600 flex items-center gap-1">
                                <AlertCircle className="w-3.5 h-3.5 shrink-0" />
                                {fieldErrors.title}
                              </p>
                            )}
                          </div>

                          {/* Destination Address */}
                          <div>
                            <label className="block text-xs font-bold text-slate-700 mb-1.5">
                              {payoutMethod === 'CRYPTO_USDT'
                                ? 'USDT TRC-20 Wallet Address'
                                : payoutMethod === 'BINANCE'
                                ? 'Binance Pay ID / UID / Email'
                                : payoutMethod === 'LOCAL_BANK'
                                ? 'IBAN / Local Bank Account Number'
                                : 'Bank Account / IBAN & SWIFT'}{' '}
                              <span className="text-rose-600">*</span>
                            </label>
                            <input
                              type="text"
                              required
                              placeholder={
                                payoutMethod === 'CRYPTO_USDT'
                                  ? 'Paste your TRC-20 wallet address'
                                  : payoutMethod === 'BINANCE'
                                  ? 'Enter your Binance Pay ID, UID, or Binance email'
                                  : payoutMethod === 'LOCAL_BANK'
                                  ? 'Enter your IBAN or bank account number'
                                  : 'Enter your IBAN / account number and SWIFT code'
                              }
                              value={accountNumber}
                              onChange={(e) => {
                                setAccountNumber(e.target.value);
                                setFieldErrors((f) => ({ ...f, number: undefined }));
                              }}
                              className={`w-full h-10 rounded-[10px] px-3.5 text-xs font-mono bg-slate-50 border text-slate-900 ${
                                fieldErrors.number
                                  ? 'border-rose-400 bg-rose-50/30'
                                  : 'border-slate-200 focus:border-orange-500'
                              }`}
                            />
                            {fieldErrors.number && (
                              <p className="mt-1.5 text-xs text-rose-600 flex items-center gap-1">
                                <AlertCircle className="w-3.5 h-3.5 shrink-0" />
                                {fieldErrors.number}
                              </p>
                            )}
                          </div>

                          <div className="p-3 rounded-xl bg-slate-50 border border-slate-200 text-xs text-slate-600 flex items-start gap-2 leading-relaxed">
                            <Lock className="w-4 h-4 text-slate-500 shrink-0 mt-0.5" />
                            <span>
                              Requested funds are temporarily held while our team reviews and sends your payout. If declined, the full amount returns automatically.
                            </span>
                          </div>

                          {errorMsg && (
                            <div className="p-3 rounded-xl bg-rose-50 border border-rose-200 text-rose-700 text-xs flex items-center gap-2">
                              <AlertCircle className="w-4 h-4 shrink-0" />
                              <span>{errorMsg}</span>
                            </div>
                          )}
                          {successMsg && (
                            <div className="p-3 rounded-xl bg-emerald-50 border border-emerald-200 text-emerald-900 text-xs flex items-center gap-2">
                              <CheckCircle2 className="w-4 h-4 shrink-0 text-emerald-600" />
                              <span>{successMsg}</span>
                            </div>
                          )}

                          <button
                            type="submit"
                            disabled={submitting || availableBalanceCents < Math.round(minWithdrawalUSD * 100)}
                            title={
                              availableBalanceCents < Math.round(minWithdrawalUSD * 100)
                                ? `At least $${minWithdrawalUSD.toFixed(2)} is required to withdraw`
                                : 'Submit withdrawal request'
                            }
                            className="btn-primary w-full !h-11"
                          >
                            <ArrowUpRight className="w-4 h-4" />
                            <span>{submitting ? 'Submitting Request…' : `Withdraw via ${channel.name}`}</span>
                          </button>
                        </form>
                      )}
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        </div>
      </div>

      {/* Right: Payout History */}
      <div className="lg:col-span-6">
        <div className="card-white p-6 space-y-4">
          <div className="flex items-center justify-between gap-2">
            <h3 className="text-sm font-bold text-slate-900 flex items-center gap-2">
              <Clock className="w-4 h-4 text-emerald-600" />
              Your Payout History
            </h3>
            <button
              type="button"
              onClick={() => fetchWithdrawalData(true)}
              disabled={refreshing}
              className="btn-secondary !h-8 !px-3"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${refreshing ? 'animate-spin' : ''}`} />
              <span>{refreshing ? 'Refreshing…' : 'Refresh'}</span>
            </button>
          </div>

          {loading ? (
            <div className="space-y-3">
              <div className="h-24 rounded-xl skeleton-shimmer" />
              <div className="h-24 rounded-xl skeleton-shimmer" />
            </div>
          ) : withdrawals.length === 0 ? (
            <div className="py-12 px-4 text-center space-y-2">
              <div className="text-sm font-bold text-slate-900">No withdrawal requests yet</div>
              <p className="text-xs text-slate-500 max-w-xs mx-auto">
                Once your balance reaches ${minWithdrawalUSD.toFixed(2)} USD, select any available payout channel above to request a withdrawal.
              </p>
            </div>
          ) : (
            <div className="space-y-3">
              {withdrawals.map((w) => {
                const badge = getStatusBadge(w.status);
                return (
                  <div
                    key={w.id}
                    className="p-4 rounded-xl bg-slate-50 border border-slate-200 space-y-2.5 text-xs"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <div className="font-extrabold text-slate-900 text-base tabular-nums">
                        {formatUSD(w.amountCents)}
                      </div>
                      <span className={`text-[11px] font-bold px-2.5 py-0.5 rounded-full border ${badge.cls}`}>
                        {badge.label}
                      </span>
                    </div>

                    <div className="flex flex-wrap items-center justify-between gap-2 text-slate-600">
                      <span className="font-semibold">
                        {formatPayoutMethod(w.payoutMethod)}
                        {w.country ? ` · ${w.country}` : ''}
                        {w.bankName ? ` (${w.bankName})` : ''}
                      </span>
                      <span className="text-slate-400">{formatDateTime(w.createdAt)}</span>
                    </div>

                    <div className="flex items-center justify-between gap-2 pt-1.5 border-t border-slate-200/80">
                      <div className="text-[11px] text-slate-600 truncate">
                        {w.accountTitle} ·{' '}
                        <span className="font-mono text-slate-800">{shortenCode(w.accountNumber, 8, 6)}</span>
                      </div>
                      <button
                        type="button"
                        onClick={() => handleCopyAddress(w.id, w.accountNumber)}
                        className="text-[11px] font-bold text-slate-500 hover:text-emerald-700 flex items-center gap-1 shrink-0 cursor-pointer"
                      >
                        {copiedId === w.id ? (
                          <Check className="w-3.5 h-3.5 text-emerald-600" />
                        ) : (
                          <Copy className="w-3.5 h-3.5" />
                        )}
                        <span>{copiedId === w.id ? 'Copied' : 'Copy'}</span>
                      </button>
                    </div>

                    {w.payoutRef && (
                      <div className="pt-1.5 border-t border-slate-200/80 text-[11px] text-emerald-700 font-semibold">
                        Payout Reference: <span className="font-mono">{w.payoutRef}</span>
                      </div>
                    )}
                    {w.rejectionReason && (
                      <div className="pt-1.5 border-t border-slate-200/80 text-[11px] text-rose-700">
                        Reason: {w.rejectionReason}
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
