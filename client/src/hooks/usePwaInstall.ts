import { useEffect, useState, useCallback } from 'react';

interface BeforeInstallPromptEvent extends Event {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: 'accepted' | 'dismissed'; platform: string }>;
}

export function usePwaInstall() {
  const [deferredPrompt, setDeferredPrompt] = useState<BeforeInstallPromptEvent | null>(() => {
    return (typeof window !== 'undefined' && (window as any).__uadsDeferredPrompt) || null;
  });
  const [isInstalled, setIsInstalled] = useState(false);
  const [justInstalledMessage, setJustInstalledMessage] = useState<string | null>(null);
  const [showIosGuide, setShowIosGuide] = useState(false);

  const isIos =
    typeof navigator !== 'undefined' &&
    /iphone|ipad|ipod/i.test(navigator.userAgent);

  useEffect(() => {
    const checkStandalone = () => {
      const standalone =
        window.matchMedia?.('(display-mode: standalone)')?.matches ||
        (window.navigator as any)?.standalone === true;
      setIsInstalled(Boolean(standalone));
    };
    checkStandalone();

    if ((window as any).__uadsDeferredPrompt) {
      setDeferredPrompt((window as any).__uadsDeferredPrompt);
    }

    const handleBeforeInstall = (e: Event) => {
      e.preventDefault();
      (window as any).__uadsDeferredPrompt = e;
      setDeferredPrompt(e as BeforeInstallPromptEvent);
    };

    const handleAppInstalled = () => {
      setIsInstalled(true);
      (window as any).__uadsDeferredPrompt = null;
      setDeferredPrompt(null);
      setJustInstalledMessage('App installed successfully! You can now open u-ads.com directly from your home screen.');
    };

    window.addEventListener('beforeinstallprompt', handleBeforeInstall);
    window.addEventListener('appinstalled', handleAppInstalled);
    return () => {
      window.removeEventListener('beforeinstallprompt', handleBeforeInstall);
      window.removeEventListener('appinstalled', handleAppInstalled);
    };
  }, []);

  const triggerInstall = useCallback(async () => {
    const promptEvt = deferredPrompt || (window as any).__uadsDeferredPrompt;
    if (promptEvt) {
      try {
        await promptEvt.prompt();
        const choice = await promptEvt.userChoice;
        if (choice.outcome === 'accepted') {
          (window as any).__uadsDeferredPrompt = null;
          setDeferredPrompt(null);
          setIsInstalled(true);
          setJustInstalledMessage('App installed successfully! You can now open u-ads.com directly from your home screen.');
        }
      } catch {
        // Ignore user cancel
      }
      return;
    }
    // iOS Safari or browsers without beforeinstallprompt show simple 2-step Add to Home Screen guide
    setShowIosGuide(true);
  }, [deferredPrompt]);

  return {
    canInstall: !isInstalled,
    hasNativePrompt: Boolean(deferredPrompt),
    isInstalled,
    isIos,
    justInstalledMessage,
    clearInstalledMessage: () => setJustInstalledMessage(null),
    showIosGuide,
    setShowIosGuide,
    triggerInstall,
  };
}
