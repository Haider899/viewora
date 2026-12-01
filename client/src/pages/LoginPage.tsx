import React, { useState } from 'react';
import api from '../services/api.js';
import { useAuth } from '../context/AuthContext.js';
import { useTheme } from '../context/ThemeContext.js';
import { useLanguage, SUPPORTED_LANGUAGES } from '../context/LanguageContext.js';
import { useToast } from '../components/ToastProvider.js';
import { CompanyInfoModal } from '../components/CompanyInfoModal.js';
import {
  User as UserIcon,
  ShieldCheck,
  Lock,
  ArrowRight,
  AlertCircle,
  Eye,
  EyeOff,
  KeyRound,
  CheckCircle2,
  X,
  TrendingUp,
  Globe,
  ChevronDown,
  Building2,
} from 'lucide-react';

interface LoginProps {
  navigate: (route: string) => void;
}

export const LoginPage: React.FC<LoginProps> = ({ navigate }) => {
  const { login, logout } = useAuth();
  const {
    authBannerImageUrl,
    authBannerHidden,
    companyInfoEnabled,
    companyInfoButtonText,
    authBottomBannerImageUrl,
    authBottomBannerLink,
  } = useTheme();
  const { lang, setLang, t } = useLanguage();
  const { showToast } = useToast();
  const [langOpen, setLangOpen] = useState(false);

  const isAdminPortal =
    typeof window !== 'undefined' &&
    (window.location.hostname.toLowerCase().startsWith('admin.') ||
      new URLSearchParams(window.location.search).get('portal') === 'admin');

  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [loading, setLoading] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [fieldErrors, setFieldErrors] = useState<{ email?: string; password?: string }>({});
  const [companyInfoOpen, setCompanyInfoOpen] = useState(false);

  // Forgot / Reset Password flow
  const [resetMode, setResetMode] = useState<'none' | 'request' | 'confirm'>('none');
  const [resetEmail, setResetEmail] = useState('');
  const [resetCode, setResetCode] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [showNewPassword, setShowNewPassword] = useState(false);
  const [resetMsg, setResetMsg] = useState<string | null>(null);
  const [resetErr, setResetErr] = useState<string | null>(null);
  const [resetLoading, setResetLoading] = useState(false);

  const handleRequestReset = async (e: React.FormEvent) => {
    e.preventDefault();
    setResetErr(null);
    setResetMsg(null);
    if (!resetEmail.trim() || !resetEmail.includes('@')) {
      setResetErr('Please enter a valid email address.');
      return;
    }
    setResetLoading(true);
    try {
      const res = await api.forgotPassword(resetEmail.trim());
      if (res.success) {
        setResetMsg(
          res.data?.message ||
          'If an account exists for that email, a 6-digit verification code has been sent to your email address.'
        );
        setResetMode('confirm');
      } else {
        setResetErr(res.error?.message || 'Unable to process recovery request.');
      }
    } finally {
      setResetLoading(false);
    }
  };

  const handleConfirmReset = async (e: React.FormEvent) => {
    e.preventDefault();
    setResetErr(null);
    setResetMsg(null);
    if (!resetCode.trim()) {
      setResetErr('Enter the 6-digit reset code sent to your email.');
      return;
    }
    if (newPassword.length < 8) {
      setResetErr('New password must be at least 8 characters.');
      return;
    }
    setResetLoading(true);
    try {
      const res = await api.resetPassword({
        email: resetEmail.trim(),
        token: resetCode.trim(),
        newPassword,
      });
      if (res.success) {
        setResetMsg('Password updated! You can now sign in.');
        showToast('Password reset successfully.', 'success');
        setEmail(resetEmail.trim());
        setPassword('');
        setTimeout(() => {
          setResetMode('none');
          setResetCode('');
          setNewPassword('');
        }, 1400);
      } else {
        setResetErr(res.error?.message || 'Reset failed. Check your code and try again.');
      }
    } finally {
      setResetLoading(false);
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);

    const errs: { email?: string; password?: string } = {};
    if (!email.trim() || email.trim().length < 2) {
      errs.email = isAdminPortal
        ? 'Enter a valid staff email address.'
        : 'Enter your email address or username.';
    }
    if (!password) errs.password = 'Enter your password.';
    if (Object.keys(errs).length > 0) {
      setFieldErrors(errs);
      return;
    }
    setFieldErrors({});

    setLoading(true);
    try {
      const loggedInUser = await login({ email: email.trim(), password });

      const isAdminRole = ['SUPER_ADMIN', 'ADMIN', 'FINANCE_ADMIN', 'CONTENT_ADMIN'].includes(
        loggedInUser.role
      );
      const isStaffOrAdmin = isAdminRole || loggedInUser.role === 'SUPPORT_AGENT';

      if (isAdminPortal && !isStaffOrAdmin) {
        logout();
        setErrorMsg('Member accounts cannot sign in through the Administrator Gateway.');
        return;
      }
      // Retest Item #7: Allow Support Agents to stay logged in cleanly on BOTH the member site and Admin Portal!
      // Only block SUPER_ADMIN / ADMIN from member portal if desired — Support Agents work seamlessly from either login screen.
      if (!isAdminPortal && isAdminRole) {
        logout();
        setErrorMsg('Please use the Administrator Portal to sign in with admin credentials.');
        return;
      }
      // Do NOT call navigate('home') here — AppContent automatically renders the user/support/admin portal,
      // and when signing out later, currentRoute stays cleanly on 'login' (Retest Item #10)!
    } catch (err: any) {
      setErrorMsg(err.message || 'Invalid email or password.');
    } finally {
      setLoading(false);
    }
  };

  if (isAdminPortal) {
    return (
      <div className="min-h-[88vh] flex items-center justify-center px-4 py-12 animate-page-in">
        <div className="w-full max-w-lg space-y-7">
          <div className="text-center space-y-3">
            <div className="w-16 h-16 rounded-2xl bg-slate-900 flex items-center justify-center mx-auto shadow-lg shadow-slate-900/20">
              <ShieldCheck className="w-8 h-8 text-orange-400" />
            </div>
            <h1 className="text-3xl font-extrabold text-slate-900 tracking-tight">
              Administrator Sign In
            </h1>
            <p className="text-sm text-slate-500">
              Authorized staff and operations access.
            </p>
          </div>

          <form
            onSubmit={handleSubmit}
            noValidate
            className="bg-white rounded-3xl border border-slate-200 shadow-xl shadow-slate-900/5 p-8 sm:p-10 space-y-6"
          >
            <div>
              <label className="block text-sm font-bold text-slate-700 mb-2">
                Staff Email or Username <span className="text-rose-600">*</span>
              </label>
              <input
                type="text"
                autoComplete="username"
                placeholder="admin@u-ads.com or agent email"
                value={email}
                onChange={(e) => {
                  setEmail(e.target.value);
                  setFieldErrors((f) => ({ ...f, email: undefined }));
                }}
                className={`w-full h-12 bg-slate-50 border rounded-xl px-4 text-sm text-slate-900 placeholder-slate-400 ${fieldErrors.email ? 'border-rose-400 bg-rose-50/30' : 'border-slate-200 focus:border-orange-500'
                  }`}
              />
              {fieldErrors.email && (
                <p className="mt-1 text-xs text-rose-600 flex items-center gap-1">
                  <AlertCircle className="w-3.5 h-3.5 shrink-0" />
                  {fieldErrors.email}
                </p>
              )}
            </div>
            <div>
              <label className="block text-sm font-bold text-slate-700 mb-2">
                Password <span className="text-rose-600">*</span>
              </label>
              <div className="relative">
                <input
                  type={showPassword ? 'text' : 'password'}
                  placeholder="Enter your password"
                  value={password}
                  onChange={(e) => {
                    setPassword(e.target.value);
                    setFieldErrors((f) => ({ ...f, password: undefined }));
                  }}
                  className={`w-full h-12 bg-slate-50 border rounded-xl pl-4 pr-11 text-sm text-slate-900 placeholder-slate-400 ${fieldErrors.password ? 'border-rose-400 bg-rose-50/30' : 'border-slate-200 focus:border-orange-500'
                    }`}
                />
                <button
                  type="button"
                  onClick={() => setShowPassword(!showPassword)}
                  className="absolute right-3.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600 cursor-pointer p-1"
                >
                  {showPassword ? <EyeOff className="w-5 h-5" /> : <Eye className="w-5 h-5" />}
                </button>
              </div>
              {fieldErrors.password && (
                <p className="mt-1 text-xs text-rose-600 flex items-center gap-1">
                  <AlertCircle className="w-3.5 h-3.5 shrink-0" />
                  {fieldErrors.password}
                </p>
              )}
            </div>
            {errorMsg && (
              <div className="p-3.5 rounded-xl bg-rose-50 border border-rose-200 text-rose-700 text-sm flex items-start gap-2">
                <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
                <span>{errorMsg}</span>
              </div>
            )}
            <button
              type="submit"
              disabled={loading}
              className="w-full h-12 rounded-xl bg-slate-900 hover:bg-slate-800 text-white text-sm font-bold flex items-center justify-center gap-2 shadow-md transition-colors cursor-pointer"
            >
              <span>{loading ? 'Signing in…' : 'Sign In to Admin Portal'}</span>
              <ArrowRight className="w-4 h-4" />
            </button>
            <div className="text-center pt-1">
              <button
                type="button"
                onClick={() => {
                  setResetMode('request');
                  setResetEmail(email.includes('@') ? email : '');
                  setResetMsg(null);
                  setResetErr(null);
                }}
                className="text-xs font-bold text-slate-600 hover:text-slate-900 hover:underline cursor-pointer"
              >
                Forgot Password?
              </button>
            </div>
          </form>

          {/* Item #23d: Admin Portal Forgot Password Modal */}
          {resetMode !== 'none' && (
            <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/50 backdrop-blur-xs">
              <div className="bg-white rounded-3xl max-w-md w-full p-6 space-y-4 shadow-2xl border border-slate-200">
                <div className="flex items-center justify-between">
                  <h3 className="text-base font-extrabold text-slate-900">Admin Password Recovery</h3>
                  <button
                    type="button"
                    onClick={() => setResetMode('none')}
                    className="text-slate-400 hover:text-slate-700 cursor-pointer"
                  >
                    <X className="w-5 h-5" />
                  </button>
                </div>
                {resetMode === 'request' ? (
                  <form onSubmit={handleRequestReset} className="space-y-3 text-xs">
                    <p className="text-slate-500">
                      Enter your administrator email address to receive a 6-digit password reset code.
                    </p>
                    <input
                      type="email"
                      required
                      value={resetEmail}
                      onChange={(e) => setResetEmail(e.target.value)}
                      placeholder="admin@u-ads.com"
                      className="w-full h-11 px-3.5 rounded-xl bg-slate-50 border border-slate-200 text-sm"
                    />
                    {resetErr && <p className="text-rose-600 font-semibold">{resetErr}</p>}
                    <button
                      type="submit"
                      disabled={resetLoading}
                      className="w-full h-11 rounded-xl bg-slate-900 hover:bg-slate-800 text-white font-bold cursor-pointer"
                    >
                      {resetLoading ? 'Sending Code…' : 'Send Reset Code'}
                    </button>
                  </form>
                ) : (
                  <form onSubmit={handleConfirmReset} className="space-y-3 text-xs">
                    {resetMsg && <p className="p-2.5 rounded-xl status-success-pill border font-semibold">{resetMsg}</p>}
                    <input
                      type="text"
                      required
                      value={resetCode}
                      onChange={(e) => setResetCode(e.target.value)}
                      placeholder="6-digit reset code"
                      className="w-full h-11 px-3.5 rounded-xl bg-slate-50 border border-slate-200 text-sm font-mono"
                    />
                    <input
                      type="password"
                      required
                      minLength={8}
                      value={newPassword}
                      onChange={(e) => setNewPassword(e.target.value)}
                      placeholder="New password (min 8 chars)"
                      className="w-full h-11 px-3.5 rounded-xl bg-slate-50 border border-slate-200 text-sm"
                    />
                    {resetErr && <p className="text-rose-600 font-semibold">{resetErr}</p>}
                    <button
                      type="submit"
                      disabled={resetLoading}
                      className="btn-primary w-full !h-11"
                    >
                      {resetLoading ? 'Resetting…' : 'Reset Password'}
                    </button>
                  </form>
                )}
              </div>
            </div>
          )}
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen auth-page-bg bg-white pb-12 animate-page-in">
      <div className="max-w-md mx-auto px-4 pt-6 space-y-5">
        {/* Top Brand Row + Multi-Language Selector */}
        <div className="flex items-center justify-between">
          <div className="w-16" />
          <div className="flex items-center gap-2.5">
            <div className="w-10 h-10 rounded-xl bg-gradient-to-br from-orange-500 to-amber-500 text-white flex items-center justify-center shadow-sm">
              <TrendingUp className="w-5 h-5 stroke-[2.5]" />
            </div>
            <span className="text-2xl font-black tracking-tight text-slate-900">U-ADS</span>
          </div>
          <div className="relative w-16 flex justify-end" data-notranslate="true">
            <button
              type="button"
              onClick={() => setLangOpen((o) => !o)}
              className="h-8 px-2.5 rounded-full bg-white border border-slate-200 hover:border-orange-300 text-slate-700 text-[11px] font-bold flex items-center gap-1 shadow-2xs cursor-pointer"
              aria-label="Select language"
            >
              <Globe className="w-3.5 h-3.5 text-orange-500" />
              <span>{lang}</span>
              <ChevronDown className="w-3 h-3 text-slate-400" />
            </button>
            {langOpen && (
              <div className="absolute right-0 top-9 z-30 w-36 rounded-xl bg-white border border-slate-200 shadow-lg py-1">
                {SUPPORTED_LANGUAGES.map((item) => (
                  <button
                    key={item.code}
                    type="button"
                    onClick={() => {
                      setLang(item.code);
                      setLangOpen(false);
                    }}
                    className={`w-full px-3 py-1.5 text-left text-xs flex items-center justify-between hover:bg-orange-50 cursor-pointer ${lang === item.code ? 'font-extrabold text-orange-600 bg-orange-50/50' : 'text-slate-700 font-medium'
                      }`}
                  >
                    <span>{item.native}</span>
                    <span className="text-[10px] text-slate-400">{item.code}</span>
                  </button>
                ))}
              </div>
            )}
          </div>
        </div>

        {/* Top Banner Image (Admin-editable via CMS — Retest Item #5: supports Custom, Hidden/Removed, or Default) */}
        {!authBannerHidden && (authBannerImageUrl ? (
          <div className="relative rounded-3xl overflow-hidden border border-orange-200/70 shadow-sm bg-white">
            <img
              src={authBannerImageUrl}
              alt="U-ADS Platform"
              className="w-full h-44 sm:h-48 object-cover"
            />
          </div>
        ) : (
          <div className="auth-hero-strip relative rounded-3xl bg-gradient-to-br from-[#FFF7ED] via-[#FFF3E6] to-[#FFEDD5] p-5 border border-orange-200/60 overflow-hidden">
            <div className="flex items-center justify-between gap-3">
              <div className="space-y-1.5 z-10">
                <h1 className="text-2xl sm:text-[26px] font-black text-slate-900 leading-tight">
                  {t('heroLine1')}
                  <br />
                  {t('heroLine2')}
                  <br />
                  <span className="text-orange-600">U-ADS</span>
                </h1>
                <p className="text-[11px] text-slate-600 font-medium leading-snug max-w-[180px]">
                  {t('heroSub')}
                </p>
                <div className="w-10 h-1 rounded-full bg-orange-500 mt-1" />
              </div>

              {/* Stylized Phone & Growth Chart Graphic */}
              <div className="relative shrink-0 w-32 h-32 flex items-center justify-center">
                <div className="w-24 h-28 rounded-2xl bg-white border-[3px] border-slate-900 shadow-lg flex flex-col items-center justify-between p-2.5 rotate-2">
                  <div className="flex items-center gap-1">
                    <TrendingUp className="w-3.5 h-3.5 text-orange-500" />
                    <span className="text-[10px] font-black text-slate-900">U-ADS</span>
                  </div>
                  <div className="flex items-end gap-1.5 h-12 w-full justify-center pb-1">
                    <span className="w-2.5 h-4 rounded-t bg-orange-300" />
                    <span className="w-2.5 h-6 rounded-t bg-orange-400" />
                    <span className="w-2.5 h-9 rounded-t bg-orange-500" />
                    <span className="w-2.5 h-12 rounded-t bg-gradient-to-t from-orange-500 to-amber-400" />
                  </div>
                </div>
                <div className="absolute -bottom-1 -right-1 w-10 h-10 rounded-full bg-gradient-to-br from-orange-500 to-amber-500 border-2 border-white shadow-md flex items-center justify-center text-white font-black text-base">
                  $
                </div>
              </div>
            </div>
          </div>
        ))}

        {/* Floating White Login Card */}
        <form
          onSubmit={handleSubmit}
          noValidate
          className="bg-white rounded-3xl border border-orange-100 shadow-xl shadow-orange-950/5 p-6 space-y-4 -mt-3 relative z-10"
        >
          <div className="text-center space-y-1.5">
            <div className="w-11 h-11 rounded-2xl bg-orange-50 border border-orange-200/80 text-orange-600 flex items-center justify-center mx-auto">
              <Lock className="w-5 h-5" />
            </div>
            <h2 className="text-xl font-extrabold text-slate-900">{t('welcomeBack')}</h2>
            <p className="text-xs text-slate-500">{t('loginSubtitle')}</p>
          </div>

          <div className="space-y-3 pt-1">
            <div>
              <div className="relative">
                <UserIcon className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  autoComplete="username"
                  placeholder={t('emailOrUsername')}
                  value={email}
                  onChange={(e) => {
                    setEmail(e.target.value);
                    setFieldErrors((f) => ({ ...f, email: undefined }));
                  }}
                  className={`w-full h-11 bg-slate-50/70 border rounded-xl pl-10 pr-4 text-xs text-slate-900 placeholder-slate-400 ${fieldErrors.email ? 'border-rose-400 bg-rose-50/30' : 'border-slate-200 focus:border-orange-500'
                    }`}
                />
              </div>
              {fieldErrors.email && (
                <p className="mt-1 text-xs text-rose-600 flex items-center gap-1">
                  <AlertCircle className="w-3.5 h-3.5 shrink-0" />
                  {fieldErrors.email}
                </p>
              )}
            </div>

            <div>
              <div className="relative">
                <Lock className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
                <input
                  type={showPassword ? 'text' : 'password'}
                  placeholder={t('password')}
                  value={password}
                  onChange={(e) => {
                    setPassword(e.target.value);
                    setFieldErrors((f) => ({ ...f, password: undefined }));
                  }}
                  className={`w-full h-11 bg-slate-50/70 border rounded-xl pl-10 pr-10 text-xs text-slate-900 placeholder-slate-400 ${fieldErrors.password ? 'border-rose-400 bg-rose-50/30' : 'border-slate-200 focus:border-orange-500'
                    }`}
                />
                <button
                  type="button"
                  onClick={() => setShowPassword(!showPassword)}
                  className="absolute right-3.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600 cursor-pointer p-0.5"
                  aria-label={showPassword ? 'Hide password' : 'Show password'}
                >
                  {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                </button>
              </div>
              {fieldErrors.password && (
                <p className="mt-1 text-xs text-rose-600 flex items-center gap-1">
                  <AlertCircle className="w-3.5 h-3.5 shrink-0" />
                  {fieldErrors.password}
                </p>
              )}
            </div>
          </div>

          {errorMsg && (
            <div className="p-3 rounded-xl bg-rose-50 border border-rose-200 text-rose-700 text-xs flex items-start gap-2">
              <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
              <span>{errorMsg}</span>
            </div>
          )}

          <button
            type="submit"
            disabled={loading}
            className="btn-primary w-full !h-12 !rounded-full !text-sm shadow-lg shadow-orange-500/25"
          >
            <span>{loading ? t('signingIn') : t('logIn')}</span>
            <ArrowRight className="w-4 h-4" />
          </button>

          <div className="flex items-center justify-between text-xs pt-1 border-t border-slate-100">
            <button
              type="button"
              onClick={() => {
                setResetEmail(email);
                setResetErr(null);
                setResetMsg(null);
                setResetMode('request');
              }}
              className="text-slate-600 hover:text-orange-600 font-semibold cursor-pointer"
            >
              {t('forgotPassword')}
            </button>
            <div className="text-slate-500">
              {t('newUser')}{' '}
              <button
                type="button"
                onClick={() => navigate('register')}
                className="text-orange-600 font-extrabold hover:underline cursor-pointer"
              >
                {t('signUp')}
              </button>
            </div>
          </div>
        </form>

        {/* Admin-controlled Company Info Button (Part 16 a & b) */}
        {companyInfoEnabled && (
          <div className="space-y-3">
            <div className="flex items-center gap-3 px-2">
              <div className="h-px flex-1 bg-slate-200" />
              <span className="text-xs font-bold text-slate-400">{t('or')}</span>
              <div className="h-px flex-1 bg-slate-200" />
            </div>

            <button
              type="button"
              onClick={() => setCompanyInfoOpen(true)}
              className="w-full h-11 rounded-2xl bg-slate-50 hover:bg-orange-50/70 border border-slate-200 hover:border-orange-300 text-slate-800 text-xs font-bold flex items-center justify-center gap-2 transition-colors cursor-pointer"
            >
              <Building2 className="w-4 h-4 text-orange-600" />
              <span>{companyInfoButtonText || 'Verified Company Details'}</span>
            </button>
          </div>
        )}

        {/* Admin-controlled Optional Promotional / Trust Banner Image below Login (Part 16 c) */}
        {authBottomBannerImageUrl && (
          <div className="rounded-2xl overflow-hidden border border-orange-200/70 shadow-xs bg-white">
            {authBottomBannerLink ? (
              <a
                href={authBottomBannerLink}
                target="_blank"
                rel="noopener noreferrer"
                className="block"
              >
                <img
                  src={authBottomBannerImageUrl}
                  alt="U-ADS Promotion"
                  className="w-full max-h-40 object-cover"
                />
              </a>
            ) : (
              <img
                src={authBottomBannerImageUrl}
                alt="U-ADS Promotion"
                className="w-full max-h-40 object-cover"
              />
            )}
          </div>
        )}

        {/* Bottom Soft Peach Trust Card */}
        <div className="rounded-2xl bg-[#FFF6EE] border border-orange-100 p-4 flex items-center gap-3.5">
          <div className="w-11 h-11 rounded-xl bg-white border border-orange-200/80 text-orange-500 flex items-center justify-center shrink-0 shadow-2xs">
            <ShieldCheck className="w-6 h-6" />
          </div>
          <div className="border-l border-orange-200 pl-3.5 space-y-0.5">
            <div className="text-sm font-black text-slate-900">U-ADS</div>
            <p className="text-[11px] text-slate-600 leading-snug">
              {t('secureFooter')}
            </p>
          </div>
        </div>
      </div>

      {/* Company Information & Public Licenses Modal */}
      <CompanyInfoModal open={companyInfoOpen} onClose={() => setCompanyInfoOpen(false)} />

      {/* Password Recovery Modal */}
      {resetMode !== 'none' && (
        <div className="fixed inset-0 z-50 bg-slate-900/50 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl max-w-md w-full p-6 border border-slate-200 shadow-2xl space-y-5 relative animate-modal-in">
            <button
              type="button"
              onClick={() => setResetMode('none')}
              className="absolute top-4 right-4 w-8 h-8 rounded-lg hover:bg-slate-100 text-slate-400 hover:text-slate-700 flex items-center justify-center cursor-pointer"
              aria-label="Close"
            >
              <X className="w-4 h-4" />
            </button>

            <div className="flex items-center gap-2 pr-8">
              <KeyRound className="w-5 h-5 text-orange-600" />
              <h3 className="text-base font-bold text-slate-900">Reset Your Password</h3>
            </div>

            {resetMode === 'request' ? (
              <form onSubmit={handleRequestReset} noValidate className="space-y-4">
                <p className="text-xs text-slate-500 leading-relaxed">
                  Enter your registered email address to receive a 6-digit recovery code.
                </p>
                <div>
                  <label className="block text-xs font-bold text-slate-700 mb-1.5">
                    Email Address <span className="text-rose-600">*</span>
                  </label>
                  <input
                    type="email"
                    value={resetEmail}
                    onChange={(e) => setResetEmail(e.target.value)}
                    placeholder="name@example.com"
                    className="w-full h-10 px-3.5 rounded-[10px] bg-slate-50 border border-slate-200 text-xs focus:border-orange-500"
                  />
                </div>
                {resetErr && (
                  <div className="p-3 rounded-xl bg-rose-50 border border-rose-200 text-rose-700 text-xs">{resetErr}</div>
                )}
                <div className="flex gap-2.5">
                  <button type="button" onClick={() => setResetMode('none')} className="btn-secondary flex-1">
                    Cancel
                  </button>
                  <button type="submit" disabled={resetLoading} className="btn-primary flex-1">
                    {resetLoading ? 'Sending…' : 'Get Reset Code'}
                  </button>
                </div>
              </form>
            ) : (
              <form onSubmit={handleConfirmReset} noValidate className="space-y-4">
                <div className="p-3 rounded-xl bg-orange-50 border border-orange-200 text-orange-900 text-xs">
                  Check your email inbox for the 6-digit recovery code (valid for 15 minutes).
                </div>
                <div>
                  <label className="block text-xs font-bold text-slate-700 mb-1.5">
                    6-Digit Code <span className="text-rose-600">*</span>
                  </label>
                  <input
                    type="text"
                    value={resetCode}
                    onChange={(e) => setResetCode(e.target.value)}
                    placeholder="Enter 6-digit code"
                    className="w-full h-10 px-3.5 rounded-[10px] bg-slate-50 border border-slate-200 text-xs font-mono font-bold focus:border-orange-500"
                  />
                </div>
                <div>
                  <label className="block text-xs font-bold text-slate-700 mb-1.5">
                    New Password <span className="text-rose-600">*</span>
                  </label>
                  <div className="relative">
                    <input
                      type={showNewPassword ? 'text' : 'password'}
                      value={newPassword}
                      onChange={(e) => setNewPassword(e.target.value)}
                      placeholder="Minimum 8 characters"
                      className="w-full h-10 pl-3.5 pr-10 rounded-[10px] bg-slate-50 border border-slate-200 text-xs focus:border-orange-500"
                    />
                    <button
                      type="button"
                      onClick={() => setShowNewPassword(!showNewPassword)}
                      className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600 cursor-pointer"
                    >
                      {showNewPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                    </button>
                  </div>
                </div>
                {resetErr && (
                  <div className="p-3 rounded-xl bg-rose-50 border border-rose-200 text-rose-700 text-xs">{resetErr}</div>
                )}
                {resetMsg && (
                  <div className="p-3 rounded-xl bg-emerald-50 border border-emerald-200 text-emerald-800 text-xs flex items-center gap-1.5">
                    <CheckCircle2 className="w-4 h-4 shrink-0" />
                    <span>{resetMsg}</span>
                  </div>
                )}
                <div className="flex gap-2.5">
                  <button type="button" onClick={() => setResetMode('none')} className="btn-secondary flex-1">
                    Cancel
                  </button>
                  <button type="submit" disabled={resetLoading} className="btn-primary flex-1">
                    {resetLoading ? 'Updating…' : 'Confirm Password'}
                  </button>
                </div>
              </form>
            )}
          </div>
        </div>
      )}
    </div>
  );
};
