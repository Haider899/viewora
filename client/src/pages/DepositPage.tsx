import React, { useState, useEffect } from 'react';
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
  Clock,
  ShieldCheck,
  UploadCloud,
  Trash2,
  RefreshCw,
  Eye,
  X,
  ChevronDown,
  ChevronUp,
} from 'lucide-react';

interface DepositProps {
  navigate?: (route: string, state?: any) => void;
  prefillAmountUSD?: string | null;
  prefillPackageName?: string | null;
}

export const DepositPage: React.FC<DepositProps> = ({
  navigate,
  prefillAmountUSD,
  prefillPackageName,
}) => {
  const { user, wallet, walletLoaded, refreshWallet } = useAuth();
  const { showToast } = useToast();

  const [methods, setMethods] = useState<PaymentMethod[]>([]);
  const [loadingMethods, setLoadingMethods] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [selectedMethod, setSelectedMethod] = useState<PaymentMethod | null>(null);
  const [deposits, setDeposits] = useState<DepositRequest[]>([]);

  const [amountInput, setAmountInput] = useState(prefillAmountUSD || '');
  const [txRefInput, setTxRefInput] = useState('');
  const [senderName, setSenderName] = useState(user?.fullName || '');
  const [senderPhone, setSenderPhone] = useState('');
  const [showOptionalDetails, setShowOptionalDetails] = useState(false);
  const [proofImage, setProofImage] = useState<string>('');
  const [proofFileName, setProofFileName] = useState<string>('');

  // Auto-fill exact package amount when arriving from Packages page; stay empty on manual Deposit
  useEffect(() => {
    if (prefillAmountUSD) {
      setAmountInput(prefillAmountUSD);
    }
  }, [prefillAmountUSD]);

  const [submitting, setSubmitting] = useState(false);
  const [copied, setCopied] = useState(false);
  const [successMsg, setSuccessMsg] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [fieldErrors, setFieldErrors] = useState<{ amount?: string; txRef?: string; proof?: string }>({});
  const [viewingSlipUrl, setViewingSlipUrl] = useState<string | null>(null);

  const fetchDepositData = async (isManualRefresh = false) => {
    if (isManualRefresh) {
      setRefreshing(true);
      setSuccessMsg(null);
      setErrorMsg(null);
    } else {
      setLoadingMethods(true);
    }
    try {
      const [methodsRes, myDepositsRes] = await Promise.all([
        api.getPaymentMethods(),
        api.getMyDeposits(),
      ]);

      if (methodsRes.success && Array.isArray(methodsRes.data)) {
        // S2 + Accordion UX: Show ALL active payment channels collapsed initially — open ONLY when user taps a channel!
        const activeMethods = methodsRes.data.filter((m: PaymentMethod) => m.isActive);
        setMethods(activeMethods);
        setSelectedMethod((prev) =>
          prev && activeMethods.some((m: PaymentMethod) => m.id === prev.id) ? prev : null
        );
      }
      if (myDepositsRes.success && myDepositsRes.data) {
        setDeposits(myDepositsRes.data);
      }
      if (isManualRefresh) {
        showToast('Deposit channels and history refreshed.', 'success');
      }
    } catch (err) {
      console.error('Failed to load deposit methods:', err);
      setErrorMsg('Unable to load deposit channels. Please refresh.');
    } finally {
      setLoadingMethods(false);
      setRefreshing(false);
    }
  };

  useEffect(() => {
    fetchDepositData(false);
  }, []);

  const handleCopyAccount = (text?: string) => {
    if (!text) return;
    navigator.clipboard.writeText(text);
    setCopied(true);
    showToast('Recipient address copied to clipboard.', 'success');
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
      setErrorMsg('Please select a payment channel on the left before submitting.');
      return;
    }

    const normalizedAmount = amountInput.replace(/[$,\s]/g, '');
    const parsedAmount = Number(normalizedAmount);
    if (!normalizedAmount || !Number.isFinite(parsedAmount) || parsedAmount <= 0) {
      nextFieldErrors.amount = 'Enter a valid USD amount (e.g. 50 or 50.00).';
    } else {
      const amountCents = Math.round(parsedAmount * 100);
      if (amountCents < selectedMethod.minAmountCents || amountCents > selectedMethod.maxAmountCents) {
        nextFieldErrors.amount = `Amount must be between ${formatUSD(selectedMethod.minAmountCents)} and ${formatUSD(
          selectedMethod.maxAmountCents
        )}.`;
      }
    }

    // Item #47e: Transaction reference is OPTIONAL (if provided, backend enforces uniqueness)
    // Issue #3: Payment receipt screenshot is strictly required
    if (!proofImage) {
      nextFieldErrors.proof = 'Please upload your payment receipt screenshot before submitting.';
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
      });

      if (res.success) {
        setSuccessMsg(
          `Deposit of ${formatUSD(amountCents)} submitted. Verification normally takes 10–30 minutes.`
        );
        showToast('Deposit submitted for verification.', 'success');
        setAmountInput('');
        setTxRefInput('');
        setProofImage('');
        setProofFileName('');
        await fetchDepositData(false);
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

  return (
    <div className="space-y-6">
      {/* Credit Balance Card (Part 1: clear, consistent label across Deposit & Packages) */}
      <div className="card-white p-4 sm:p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-orange-200/80 bg-gradient-to-r from-[#FFF7ED]/70 to-white">
        <div className="space-y-0.5">
          <div className="text-[11px] font-extrabold uppercase tracking-wider text-orange-600">
            Credit Balance
          </div>
          <div className="text-2xl font-black text-slate-900 tabular-nums">
            {walletLoaded ? formatUSD(creditBalanceCents) : <span className="inline-block w-24 h-7 rounded-lg skeleton-shimmer align-middle" />}
          </div>
          <p className="text-xs text-slate-500">
            Ready to activate or upgrade your lifetime package
          </p>
        </div>
        {navigate && (
          <button
            type="button"
            onClick={() => navigate('packages')}
            className="btn-secondary !h-9 shrink-0"
          >
            View Packages
          </button>
        )}
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        {/* Step 1: Select Channel & Recipient Details */}
        <div className="lg:col-span-5 space-y-5">
          <div className="flex items-center justify-between">
            <h3 className="text-xs font-bold uppercase tracking-wider text-slate-500">
              Step 1 · Choose Payment Channel
            </h3>
            <button
              type="button"
              onClick={() => fetchDepositData(true)}
              disabled={refreshing}
              className="btn-secondary !h-8 !px-3"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${refreshing ? 'animate-spin' : ''}`} />
              <span>{refreshing ? 'Refreshing…' : 'Refresh'}</span>
            </button>
          </div>

          {loadingMethods ? (
            <div className="space-y-2.5">
              <div className="h-20 rounded-2xl skeleton-shimmer" />
              <div className="h-20 rounded-2xl skeleton-shimmer" />
            </div>
          ) : methods.length === 0 ? (
            <div className="card-white p-5 border-rose-200 bg-rose-50/40 text-xs text-rose-800 space-y-1.5">
              <div className="font-bold flex items-center gap-2">
                <AlertCircle className="w-4 h-4 text-rose-600 shrink-0" />
                No active USD channels right now
              </div>
              <p className="text-rose-700">
                Please refresh shortly or reach out to Support for assistance.
              </p>
            </div>
          ) : (
            <div className="space-y-2.5">
              {methods.map((method) => {
                const isSelected = selectedMethod?.id === method.id;
                return (
                  <div
                    key={method.id}
                    className={`rounded-2xl border transition-all overflow-hidden ${
                      isSelected
                        ? 'bg-emerald-50/40 border-emerald-500 shadow-sm'
                        : 'bg-white border-slate-200 hover:border-slate-300'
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
                      className="w-full text-left p-4 flex items-center justify-between gap-3 cursor-pointer"
                    >
                      <div className="space-y-0.5">
                        <div className="text-sm font-bold text-slate-900 flex items-center gap-2">
                          <span>{method.name}</span>
                          <span className="text-[10px] font-extrabold px-1.5 py-0.5 rounded bg-slate-100 text-slate-700 border border-slate-200">
                            {method.currency || 'USD'}
                          </span>
                        </div>
                        <div className="text-[11px] text-slate-500 tabular-nums">
                          {formatUSD(method.minAmountCents)} min · {formatUSD(method.maxAmountCents)} max
                          {method.currency && method.currency !== 'USD' && method.exchangeRate
                            ? ` · 1 USD = ${method.exchangeRate} ${method.currency}`
                            : ''}
                        </div>
                      </div>
                      <div className="flex items-center gap-2 shrink-0">
                        <span className="text-[11px] font-bold text-slate-500">
                          {isSelected ? 'Selected' : 'Select'}
                        </span>
                        {isSelected ? (
                          <ChevronUp className="w-4 h-4 text-emerald-600" />
                        ) : (
                          <ChevronDown className="w-4 h-4 text-slate-400" />
                        )}
                      </div>
                    </button>

                    {/* Expand ONLY the selected channel's account details directly beneath it */}
                    {isSelected && (
                      <div className="px-4 pb-4 pt-3 border-t border-emerald-200/70 bg-white space-y-3.5 text-xs">
                        <div className="font-bold text-emerald-700 flex items-center gap-1.5">
                          <ShieldCheck className="w-4 h-4 text-emerald-600" />
                          Account Details — {method.name}
                        </div>

                        <div>
                          <div className="text-slate-500">Account Name</div>
                          <div className="font-bold text-slate-900 text-sm mt-0.5">
                            {method.accountTitle}
                          </div>
                        </div>

                        <div>
                          <div className="text-slate-500">Wallet Address / Account Number</div>
                          <div className="mt-1 flex items-center justify-between gap-2 p-2.5 rounded-xl bg-slate-50 border border-slate-200 font-mono font-bold text-slate-900">
                            <span className="break-all text-xs">{method.accountNumber}</span>
                            <button
                              type="button"
                              onClick={() => handleCopyAccount(method.accountNumber)}
                              className="btn-secondary !h-8 !px-2.5 shrink-0"
                            >
                              {copied ? <Check className="w-3.5 h-3.5 text-emerald-600" /> : <Copy className="w-3.5 h-3.5" />}
                              <span>{copied ? 'Copied' : 'Copy'}</span>
                            </button>
                          </div>
                        </div>

                        {method.instructions && (
                          <div className="p-3 rounded-xl bg-slate-50 border border-slate-200 text-xs text-slate-600 leading-relaxed">
                            {method.instructions}
                          </div>
                        )}

                        {method.qrCodeUrl && method.qrCodeUrl.trim() !== '' && (
                          <div className="pt-1 flex flex-col items-center gap-2 p-3.5 rounded-xl bg-slate-50 border border-slate-200">
                            <span className="text-[11px] font-bold text-slate-600 uppercase tracking-wider">
                              Scan QR Code to Pay
                            </span>
                            <img
                              src={method.qrCodeUrl}
                              alt={`${method.name} QR Code`}
                              className="w-40 h-40 object-contain rounded-xl bg-white p-1.5 border border-slate-200 shadow-2xs"
                            />
                          </div>
                        )}
                      </div>
                    )}
                  </div>
                );
              })}
              {!selectedMethod && (
                <p className="text-[11px] text-slate-500 text-center pt-1">
                  Tap any bank or wallet above to view its account details.
                </p>
              )}
            </div>
          )}
        </div>

        {/* Step 2: Submit Payment Proof & History */}
        <div className="lg:col-span-7 space-y-6">
          <h3 className="text-xs font-bold uppercase tracking-wider text-slate-500">
            Step 2 · Submit Transfer Details
          </h3>

          <form onSubmit={handleSubmitDeposit} noValidate className="card-white p-6 space-y-5">
            {/* Expected Verification Time Info */}
            <div className="p-3.5 rounded-xl bg-emerald-50/60 border border-emerald-200 text-xs text-emerald-900 flex items-start gap-2.5">
              <Clock className="w-4 h-4 text-emerald-600 shrink-0 mt-0.5" />
              <div>
                <span className="font-bold">Typical verification time: 10–30 minutes.</span> Once approved, your deposit is added to your Credit Balance so you can activate or upgrade your lifetime package.
              </div>
            </div>

            <div>
              <div className="flex flex-wrap items-center justify-between gap-2 mb-1.5">
                <label className="text-xs font-bold text-slate-700">
                  Deposit Amount (USD) <span className="text-rose-600">*</span>
                </label>
                {prefillPackageName && prefillAmountUSD && (
                  <span className="text-[11px] font-bold px-2.5 py-0.5 rounded-full bg-orange-50 border border-orange-200 text-orange-700">
                    For {prefillPackageName} Plan (${prefillAmountUSD})
                  </span>
                )}
              </div>
              <input
                type="text"
                inputMode="decimal"
                placeholder="50.00"
                value={amountInput}
                onChange={(e) => {
                  const val = e.target.value;
                  if (/^[0-9.,\s$]*$/.test(val)) {
                    setAmountInput(val);
                    setFieldErrors((f) => ({ ...f, amount: undefined }));
                  }
                }}
                className={`w-full h-11 rounded-[10px] px-3.5 text-sm font-bold tabular-nums bg-slate-50 border text-slate-900 placeholder-slate-400 ${
                  fieldErrors.amount ? 'border-rose-400 bg-rose-50/30' : 'border-slate-200 focus:border-orange-500'
                }`}
              />
              {fieldErrors.amount && (
                <p className="mt-1.5 text-xs text-rose-600 flex items-center gap-1">
                  <AlertCircle className="w-3.5 h-3.5 shrink-0" />
                  {fieldErrors.amount}
                </p>
              )}
              {/* S2: Local Currency Live Conversion Calculator */}
              {selectedMethod && selectedMethod.currency && selectedMethod.currency !== 'USD' && (selectedMethod.exchangeRate || 1) > 0 && (
                <div className="mt-2 p-3 rounded-xl bg-orange-50/70 border border-orange-200 text-xs flex flex-wrap items-center justify-between gap-2">
                  <span className="text-slate-700 font-semibold">
                    Exchange Rate: <strong>1 USD = {selectedMethod.exchangeRate} {selectedMethod.currency}</strong>
                  </span>
                  {(() => {
                    const usdVal = Number(amountInput.replace(/[$,\s]/g, ''));
                    if (Number.isFinite(usdVal) && usdVal > 0) {
                      const localVal = usdVal * (selectedMethod.exchangeRate || 1);
                      return (
                        <span className="font-extrabold text-orange-700 tabular-nums">
                          Send: {localVal.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })} {selectedMethod.currency}
                        </span>
                      );
                    }
                    return (
                      <span className="text-[11px] text-slate-500">
                        Enter USD amount to calculate {selectedMethod.currency}
                      </span>
                    );
                  })()}
                </div>
              )}
            </div>

            {/* Simplified Deposit: Optional fields collapsed by default so deposit is super quick & simple! */}
            <div className="pt-1">
              <button
                type="button"
                onClick={() => setShowOptionalDetails((v) => !v)}
                className="text-xs font-bold text-slate-600 hover:text-orange-600 underline cursor-pointer"
              >
                {showOptionalDetails
                  ? 'Hide optional transaction ID & sender details'
                  : '+ Add Transaction ID or Sender Details (Optional)'}
              </button>
            </div>

            {showOptionalDetails && (
              <div className="space-y-4 p-4 rounded-xl bg-slate-50/70 border border-slate-200">
                <div>
                  <label className="block text-xs font-bold text-slate-700 mb-1.5">
                    Transaction ID / Reference{' '}
                    <span className="text-slate-400 font-medium">(Optional)</span>
                  </label>
                  <input
                    type="text"
                    placeholder="Optional — paste transaction reference if available"
                    value={txRefInput}
                    onChange={(e) => {
                      setTxRefInput(e.target.value);
                      setFieldErrors((f) => ({ ...f, txRef: undefined }));
                    }}
                    className={`w-full h-10 rounded-[10px] px-3.5 text-xs font-mono bg-white border text-slate-900 placeholder-slate-400 ${
                      fieldErrors.txRef ? 'border-rose-400 bg-rose-50/30' : 'border-slate-200 focus:border-emerald-500'
                    }`}
                  />
                  {fieldErrors.txRef && (
                    <p className="mt-1.5 text-xs text-rose-600 flex items-center gap-1">
                      <AlertCircle className="w-3.5 h-3.5 shrink-0" />
                      {fieldErrors.txRef}
                    </p>
                  )}
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label className="block text-xs font-bold text-slate-700 mb-1.5">Sender Name</label>
                    <input
                      type="text"
                      placeholder="Account holder name"
                      value={senderName}
                      onChange={(e) => setSenderName(e.target.value)}
                      className="w-full h-10 rounded-[10px] px-3.5 text-xs bg-white border border-slate-200 text-slate-900 focus:border-emerald-500"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-bold text-slate-700 mb-1.5">
                      Sender Wallet or Phone
                    </label>
                    <input
                      type="text"
                      placeholder="Optional sender address or phone"
                      value={senderPhone}
                      onChange={(e) => setSenderPhone(e.target.value)}
                      className="w-full h-10 rounded-[10px] px-3.5 text-xs bg-white border border-slate-200 text-slate-900 focus:border-emerald-500"
                    />
                  </div>
                </div>
              </div>
            )}

            {/* Receipt Upload (Required — Issue #3) */}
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
                  <span className="text-xs font-bold text-slate-700">Upload receipt image (required)</span>
                  <span className="text-[11px] text-slate-400">PNG, JPG, or WEBP up to 5 MB</span>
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
                        <CheckCircle2 className="w-3 h-3" /> Ready to submit
                      </span>
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => {
                      setProofImage('');
                      setProofFileName('');
                    }}
                    className="p-2 rounded-lg text-slate-400 hover:text-rose-600 hover:bg-rose-50 transition-colors cursor-pointer"
                    title="Remove receipt"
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

            {errorMsg && (
              <div className="p-3.5 rounded-xl bg-rose-50 border border-rose-200 text-rose-700 text-xs flex items-start gap-2">
                <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
                <span>{errorMsg}</span>
              </div>
            )}
            {successMsg && (
              <div className="p-3.5 rounded-xl bg-emerald-50 border border-emerald-200 text-emerald-900 text-xs flex items-start gap-2">
                <CheckCircle2 className="w-4 h-4 shrink-0 text-emerald-600 mt-0.5" />
                <span>{successMsg}</span>
              </div>
            )}

            <button type="submit" disabled={submitting} className="btn-primary w-full !h-11">
              <ArrowDownLeft className="w-4 h-4" />
              <span>{submitting ? 'Submitting…' : 'Submit Deposit for Verification'}</span>
            </button>
          </form>
        </div>
      </div>

      {/* Round 7 Part 8 #6: Full-width Deposit History below 2-column grid so there is zero empty whitespace */}
      <div className="card-white p-5 space-y-4">
        <h3 className="text-sm font-bold text-slate-900">Your Deposit History</h3>
        {deposits.length === 0 ? (
          <p className="text-xs text-slate-500 py-4 text-center">
            No deposit requests yet. Submit your first transfer above to activate or upgrade your lifetime package.
          </p>
        ) : (
          <div className="space-y-2.5">
            {deposits.map((dep) => (
              <div
                key={dep.id}
                className="p-4 rounded-xl bg-slate-50 border border-slate-200 space-y-2 text-xs"
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <div className="font-extrabold text-slate-900 text-sm tabular-nums">
                      {formatUSD(dep.amountCents)}
                    </div>
                    <div className="text-[11px] text-slate-500 mt-0.5">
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
                        ? 'Completed'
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
                aria-label="Close receipt"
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
