import React, { useState, useEffect } from 'react';
import api from '../services/api.js';
import { useAuth } from '../context/AuthContext.js';
import { WithdrawalRequest } from '../types/index.js';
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
} from 'lucide-react';

interface WithdrawalProps {
  navigate?: (route: string) => void;
}

const MIN_WITHDRAWAL_USD = 10;

const LOCAL_BANK_COUNTRIES = [
  'Pakistan',
  'India',
  'Bangladesh',
  'Qatar',
  'Oman',
  'Bahrain',
  'UAE',
  'Saudi Arabia',
  'Kuwait',
];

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

  // Part 3 #8 & S2: Auto-fill saved payout details (including Local Bank Country & Bank Name)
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

  const fetchWithdrawalData = async (isManual = false) => {
    if (isManual) setRefreshing(true);
    else setLoading(true);
    try {
      const res = await api.getMyWithdrawals();
      if (res.success && res.data) {
        setWithdrawals(res.data);
      }
      if (isManual) {
        await refreshWallet();
        showToast('Withdrawal status refreshed.', 'success');
      }
    } catch (err) {
      console.error('Failed to load withdrawals:', err);
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  };

  useEffect(() => {
    refreshWallet();
    fetchWithdrawalData(false);
  }, []);

  useEffect(() => {
    if (user?.savedPayoutMethod) setPayoutMethod(user.savedPayoutMethod);
    if (user?.savedCountry) setCountry(user.savedCountry);
    if (user?.savedBankName) setBankName(user.savedBankName);
    if (user?.savedAccountTitle) setAccountTitle(user.savedAccountTitle);
    if (user?.savedAccountNumber) setAccountNumber(user.savedAccountNumber);
  }, [user?.savedPayoutMethod, user?.savedCountry, user?.savedBankName, user?.savedAccountTitle, user?.savedAccountNumber]);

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
    } else if (parsedAmount < MIN_WITHDRAWAL_USD) {
      errs.amount = `Minimum withdrawal is $${MIN_WITHDRAWAL_USD.toFixed(2)} USD.`;
    } else if (Math.round(parsedAmount * 100) > availableBalanceCents) {
      errs.amount = `Exceeds available My Earnings balance (${formatUSD(availableBalanceCents)}).`;
    }

    if (payoutMethod === 'LOCAL_BANK' && !bankName.trim()) {
      errs.bank = 'Enter your bank name (e.g. Meezan Bank, HDFC, Emirates NBD).';
    }
    if (!accountTitle.trim()) {
      errs.title = 'Enter the recipient account holder name.';
    }
    const addrError = validatePayoutAddressClient(payoutMethod, accountNumber);
    if (addrError) {
      errs.number = addrError;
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
      {/* Left: Request Form (consistent left-form / right-history layout) */}
      <div className="lg:col-span-6">
        <form onSubmit={handleWithdrawalSubmit} noValidate className="card-white p-6 space-y-5">
          <div>
            <h3 className="text-base font-bold text-slate-900">Request a USD Payout</h3>
            <p className="text-xs text-slate-500 mt-0.5">
              Minimum withdrawal: <strong className="text-slate-800">${MIN_WITHDRAWAL_USD}.00 USD</strong> from your combined My Earnings balance.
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
              All your earnings (Video Ads, Referrals, and Bonuses) are combined here for easy withdrawal anytime once you reach ${MIN_WITHDRAWAL_USD}.00 USD.
            </p>
          </div>

          {/* Payout Method (USDT TRC-20, Binance, USD Bank Wire, Local Bank — S2) */}
          <div>
            <label className="block text-xs font-bold text-slate-700 mb-1.5">
              Payout Channel <span className="text-rose-600">*</span>
            </label>
            <select
              value={payoutMethod}
              onChange={(e) => setPayoutMethod(e.target.value)}
              className="w-full h-10 bg-slate-50 border border-slate-200 rounded-[10px] px-3.5 text-xs font-semibold text-slate-900 focus:border-orange-500"
            >
              <option value="CRYPTO_USDT">Crypto — USDT TRC-20</option>
              <option value="BINANCE">Binance (Binance Pay / UID)</option>
              <option value="LOCAL_BANK">Local Bank Account (PK / IN / BD / GCC)</option>
              <option value="USD_BANK_WIRE">USD Bank Wire</option>
            </select>
          </div>

          {/* S2: Country & Bank Name fields when Local Bank Account is selected */}
          {payoutMethod === 'LOCAL_BANK' && (
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 p-3.5 rounded-xl bg-slate-50 border border-slate-200">
              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1.5">
                  Country <span className="text-rose-600">*</span>
                </label>
                <select
                  value={country}
                  onChange={(e) => setCountry(e.target.value)}
                  className="w-full h-10 bg-white border border-slate-200 rounded-[10px] px-3 text-xs font-semibold text-slate-900 focus:border-orange-500"
                >
                  {LOCAL_BANK_COUNTRIES.map((c) => (
                    <option key={c} value={c}>
                      {c}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1.5">
                  Bank Name <span className="text-rose-600">*</span>
                </label>
                <input
                  type="text"
                  placeholder="e.g. Meezan Bank / HBL / HDFC"
                  value={bankName}
                  onChange={(e) => {
                    setBankName(e.target.value);
                    setFieldErrors((f) => ({ ...f, bank: undefined }));
                  }}
                  className={`w-full h-10 rounded-[10px] px-3 text-xs bg-white border text-slate-900 ${
                    fieldErrors.bank ? 'border-rose-400 bg-rose-50/30' : 'border-slate-200 focus:border-orange-500'
                  }`}
                />
                {fieldErrors.bank && (
                  <p className="mt-1 text-[11px] text-rose-600">{fieldErrors.bank}</p>
                )}
              </div>
              <p className="sm:col-span-2 text-[11px] text-slate-500">
                Your balance is calculated in USD. Once approved, administration sends the equivalent amount directly to your local bank account.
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
                  setAmountInput((availableBalanceCents / 100).toFixed(2));
                  setFieldErrors((f) => ({ ...f, amount: undefined }));
                }}
                className="text-xs font-bold text-emerald-700 hover:underline disabled:opacity-40 cursor-pointer tabular-nums"
              >
                Use max ({formatUSD(availableBalanceCents)})
              </button>
            </div>
            <input
              type="number"
              step="0.01"
              min={MIN_WITHDRAWAL_USD}
              placeholder={`Minimum ${MIN_WITHDRAWAL_USD}.00`}
              value={amountInput}
              onChange={(e) => {
                setAmountInput(e.target.value);
                setFieldErrors((f) => ({ ...f, amount: undefined }));
              }}
              className={`w-full h-11 rounded-[10px] px-3.5 text-sm font-bold tabular-nums bg-slate-50 border text-slate-900 ${
                fieldErrors.amount ? 'border-rose-400 bg-rose-50/30' : 'border-slate-200 focus:border-emerald-500'
              }`}
            />
            {fieldErrors.amount && (
              <p className="mt-1.5 text-xs text-rose-600 flex items-center gap-1">
                <AlertCircle className="w-3.5 h-3.5 shrink-0" />
                {fieldErrors.amount}
              </p>
            )}
          </div>

          {/* Beneficiary Name */}
          <div>
            <label className="block text-xs font-bold text-slate-700 mb-1.5">
              Recipient Name <span className="text-rose-600">*</span>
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
                fieldErrors.title ? 'border-rose-400 bg-rose-50/30' : 'border-slate-200 focus:border-emerald-500'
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
                fieldErrors.number ? 'border-rose-400 bg-rose-50/30' : 'border-slate-200 focus:border-orange-500'
              }`}
            />
            {user?.savedAccountNumber && (
              <p className="mt-1 text-[11px] text-emerald-700 font-medium">
                Saved payout details auto-filled. Any update you submit will be saved automatically.
              </p>
            )}
            {fieldErrors.number && (
              <p className="mt-1.5 text-xs text-rose-600 flex items-center gap-1">
                <AlertCircle className="w-3.5 h-3.5 shrink-0" />
                {fieldErrors.number}
              </p>
            )}
          </div>

          {/* Plain-English Hold Explanation (no jargon!) */}
          <div className="p-3.5 rounded-xl bg-slate-50 border border-slate-200 text-xs text-slate-600 flex items-start gap-2.5 leading-relaxed">
            <Lock className="w-4 h-4 text-slate-500 shrink-0 mt-0.5" />
            <span>
              Requested funds are temporarily held while our team reviews and sends your payout. If a request is declined, the full amount returns to your wallet automatically.
            </span>
          </div>

          {errorMsg && (
            <div className="p-3.5 rounded-xl bg-rose-50 border border-rose-200 text-rose-700 text-xs flex items-center gap-2">
              <AlertCircle className="w-4 h-4 shrink-0" />
              <span>{errorMsg}</span>
            </div>
          )}
          {successMsg && (
            <div className="p-3.5 rounded-xl bg-emerald-50 border border-emerald-200 text-emerald-900 text-xs flex items-center gap-2">
              <CheckCircle2 className="w-4 h-4 shrink-0 text-emerald-600" />
              <span>{successMsg}</span>
            </div>
          )}

          <button
            type="submit"
            disabled={submitting || availableBalanceCents < MIN_WITHDRAWAL_USD * 100}
            title={
              availableBalanceCents < MIN_WITHDRAWAL_USD * 100
                ? `At least $${MIN_WITHDRAWAL_USD}.00 is required to withdraw from this wallet`
                : 'Submit withdrawal request'
            }
            className="btn-primary w-full !h-11"
          >
            <ArrowUpRight className="w-4 h-4" />
            <span>{submitting ? 'Submitting Request…' : 'Submit Withdrawal Request'}</span>
          </button>
        </form>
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
                Once your balance reaches ${MIN_WITHDRAWAL_USD}.00 USD, you can request a payout to USDT TRC-20 or USD Bank Wire.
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
