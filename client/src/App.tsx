import React, { useState, useEffect, useRef } from 'react';
import { AuthProvider, useAuth } from './context/AuthContext.js';
import { ThemeProvider } from './context/ThemeContext.js';
import { LanguageProvider } from './context/LanguageContext.js';
import { ToastProvider } from './components/ToastProvider.js';
import { Navbar } from './components/Navbar.js';
import { Footer } from './components/Footer.js';
import { SupportChatWidget } from './components/SupportChatWidget.js';
import { LiveActivityPopups } from './components/LiveActivityPopups.js';
import { HomePage } from './pages/HomePage.js';
import { HowItWorksPage } from './pages/HowItWorksPage.js';
import { VideoCatalogPage } from './pages/VideoCatalogPage.js';
import { PackagesPage } from './pages/PackagesPage.js';
import { UserDashboardPage } from './pages/UserDashboardPage.js';
import { AdminDashboardPage } from './pages/AdminDashboardPage.js';
import { LoginPage } from './pages/LoginPage.js';
import { RegisterPage } from './pages/RegisterPage.js';
import { TermsPage } from './pages/TermsPage.js';
import { PrivacyPage } from './pages/PrivacyPage.js';

function resolveInitialPublicRoute(): string {
  if (typeof window === 'undefined') return 'login';
  const params = new URLSearchParams(window.location.search);
  const ref = params.get('ref');
  const path = window.location.pathname.toLowerCase().replace(/\/+$/, '');

  // Item #13 & #33: Most recent ?ref=... link wins and opens Create Account directly;
  // visiting without ?ref= clears any stale pending code so direct signups stay direct!
  if (ref && ref.trim().length > 0) {
    try {
      sessionStorage.setItem('uads_pending_ref', ref.trim().toUpperCase());
    } catch {}
    return 'register';
  }
  if (path === '/signup' || path === '/register') return 'register';
  if (path === '/login' || path === '/signin') return 'login';
  if (path === '/packages') return 'packages';
  if (path === '/how-it-works') return 'how-it-works';
  if (path === '/terms') return 'terms';
  if (path === '/privacy') return 'privacy';
  if (path === '/about' || path === '/landing') return 'home';

  // Visiting main link without a referral code opens Login directly (Item #33) and clears stale referral attribution (Item #13)
  try {
    sessionStorage.removeItem('uads_pending_ref');
  } catch {}
  return 'login';
}

function AppContent() {
  const { user, loading } = useAuth();
  const [currentRoute, setCurrentRoute] = useState<string>(() => resolveInitialPublicRoute());
  const [routeState, setRouteState] = useState<any>(null);
  const [forceReferralSignup, setForceReferralSignup] = useState<boolean>(() => {
    if (typeof window === 'undefined') return false;
    const ref = new URLSearchParams(window.location.search).get('ref');
    return Boolean(ref && ref.trim().length > 0);
  });
  const prevUserRef = useRef<typeof user>(null);

  useEffect(() => {
    const onPopState = () => {
      setCurrentRoute(resolveInitialPublicRoute());
      const ref = new URLSearchParams(window.location.search).get('ref');
      setForceReferralSignup(Boolean(ref && ref.trim().length > 0));
    };
    window.addEventListener('popstate', onPopState);
    return () => window.removeEventListener('popstate', onPopState);
  }, []);

  // Retest Item #10: Whenever a user signs out, ALWAYS land cleanly on the Login screen — never the marketing homepage!
  useEffect(() => {
    if (prevUserRef.current && !user) {
      setCurrentRoute('login');
      setRouteState(null);
      if (typeof window !== 'undefined' && window.location.pathname !== '/') {
        try {
          window.history.replaceState({}, '', '/');
        } catch {}
      }
    }
    // If a new user just signed up from a forced referral link, release the override so they enter their new dashboard!
    if (user && prevUserRef.current && prevUserRef.current.id !== user.id) {
      setForceReferralSignup(false);
    }
    prevUserRef.current = user;
  }, [user]);

  const navigate = (route: string, state?: any) => {
    setForceReferralSignup(false);
    setCurrentRoute(route);
    setRouteState(state || null);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  if (loading) {
    return (
      <div className="min-h-screen bg-slate-50 flex flex-col items-center justify-center space-y-4">
        <div className="w-12 h-12 border-4 border-emerald-600 border-t-transparent rounded-full animate-spin" />
        <p className="text-xs font-semibold text-slate-500">Loading U-Ads Platform...</p>
      </div>
    );
  }

  // Item #4: Opening a referral link (?ref=CODE) MUST open the Sign-Up form with the referral captured, EVEN IF signed in!
  if (forceReferralSignup) {
    return (
      <div className="min-h-screen flex flex-col bg-white text-slate-900 font-sans selection:bg-orange-500 selection:text-white">
        {user && (
          <div className="bg-slate-900 text-white px-4 py-2 text-xs flex items-center justify-between gap-2">
            <span>You opened a referral registration link. Complete sign-up below or return to your account.</span>
            <button
              type="button"
              onClick={() => {
                setForceReferralSignup(false);
                try {
                  window.history.replaceState({}, '', '/');
                } catch {}
              }}
              className="px-2.5 py-1 rounded-lg bg-orange-500 hover:bg-orange-600 text-white font-bold cursor-pointer shrink-0"
            >
              Back to My Dashboard
            </button>
          </div>
        )}
        <main className="flex-1 animate-page-in">
          <RegisterPage navigate={navigate} />
        </main>
      </div>
    );
  }

  // 1. If Super Admin, Admin, or Support Agent is logged in -> Directly show Dedicated Admin / Support Portal
  if (
    user &&
    ['SUPER_ADMIN', 'ADMIN', 'FINANCE_ADMIN', 'CONTENT_ADMIN', 'SUPPORT_AGENT'].includes(user.role)
  ) {
    return <AdminDashboardPage />;
  }

  // 2. If Regular User is logged in -> Directly show Dedicated User Portal (No marketing clutter / intro)
  if (user && user.role === 'USER') {
    return <UserDashboardPage />;
  }

  // 2.5 If visiting admin.* subdomain (or ?portal=admin) while not logged in -> Directly show dedicated Administrator Gateway
  const isAdminSubdomain =
    typeof window !== 'undefined' &&
    (window.location.hostname.toLowerCase().startsWith('admin.') ||
      new URLSearchParams(window.location.search).get('portal') === 'admin');

  if (isAdminSubdomain) {
    return (
      <div className="min-h-screen flex flex-col justify-center bg-slate-50 text-slate-900 font-sans selection:bg-slate-900 selection:text-white">
        <LoginPage navigate={navigate} />
      </div>
    );
  }

  // 3. If Public Visitor (Not logged in) -> Show Marketing Landing & Auth Pages
  const renderPublicPage = () => {
    switch (currentRoute) {
      case 'home':
        return <HomePage navigate={navigate} />;
      case 'how-it-works':
        return <HowItWorksPage navigate={navigate} />;
      case 'videos':
        return (
          <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-12">
            <VideoCatalogPage navigate={navigate} />
          </div>
        );
      case 'packages':
        return (
          <PackagesPage
            navigate={navigate}
            autoSelectTier={routeState?.autoSelectTier || null}
            onAutoSelectHandled={() => setRouteState(undefined)}
          />
        );
      case 'login':
        return <LoginPage navigate={navigate} />;
      case 'register':
        return <RegisterPage navigate={navigate} />;
      case 'terms':
        return <TermsPage navigate={navigate} />;
      case 'privacy':
        return <PrivacyPage navigate={navigate} />;
      default:
        return <LoginPage navigate={navigate} />;
    }
  };

  const isCleanEntryScreen = currentRoute === 'login' || currentRoute === 'register';

  return (
    <div className="min-h-screen flex flex-col bg-white text-slate-900 font-sans selection:bg-orange-500 selection:text-white">
      {!isCleanEntryScreen && <Navbar currentRoute={currentRoute} navigate={navigate} />}
      <main className="flex-1 animate-page-in" key={currentRoute}>{renderPublicPage()}</main>
      {!isCleanEntryScreen && <Footer navigate={navigate} />}
      <SupportChatWidget navigate={navigate} />
      <LiveActivityPopups />
    </div>
  );
}

export function App() {
  return (
    <ToastProvider>
      <LanguageProvider>
        <AuthProvider>
          <ThemeProvider>
            <AppContent />
          </ThemeProvider>
        </AuthProvider>
      </LanguageProvider>
    </ToastProvider>
  );
}

export default App;
