import { useEffect, useState, useCallback } from 'react';
import api from '../services/api.js';

interface BeforeInstallPromptEvent extends Event {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: 'accepted' | 'dismissed'; platform: string }>;
}

function urlBase64ToUint8Array(base64String: string): Uint8Array {
  const padding = '='.repeat((4 - (base64String.length % 4)) % 4);
  const base64 = (base64String + padding).replace(/-/g, '+').replace(/_/g, '/');
  const rawData = window.atob(base64);
  const outputArray = new Uint8Array(rawData.length);
  for (let i = 0; i < rawData.length; ++i) {
    outputArray[i] = rawData.charCodeAt(i);
  }
  return outputArray;
}

export async function subscribeUserToWebPush(isInstalledApp: boolean): Promise<boolean> {
  try {
    if (typeof window === 'undefined') return false;
    if (!('serviceWorker' in navigator) || !('PushManager' in window) || !('Notification' in window)) {
      return false;
    }
    const token = localStorage.getItem('uads_token');
    if (!token) return false;

    let permission = Notification.permission;
    if (permission === 'default') {
      permission = await Notification.requestPermission();
    }
    if (permission !== 'granted') return false;

    const reg = await navigator.serviceWorker.ready;
    let sub = await reg.pushManager.getSubscription();
    if (!sub) {
      const keyRes = await api.getPushVapidPublicKey();
      const publicKey = keyRes?.data?.publicKey;
      if (!publicKey) return false;
      sub = await reg.pushManager.subscribe({
        userVisibleOnly: true,
        applicationServerKey: urlBase64ToUint8Array(publicKey) as unknown as BufferSource,
      });
    }

    const json = sub.toJSON();
    if (json?.endpoint && json?.keys?.p256dh && json?.keys?.auth) {
      await api.subscribePush(
        {
          endpoint: json.endpoint,
          keys: { p256dh: json.keys.p256dh, auth: json.keys.auth },
        },
        isInstalledApp
      );
      return true;
    }
  } catch {
    // Non-fatal: browser or iOS version may restrict push outside standalone mode
  }
  return false;
}

export function usePwaInstall() {
  const [deferredPrompt, setDeferredPrompt] = useState<BeforeInstallPromptEvent | null>(() => {
    return (typeof window !== 'undefined' && (window as any).__uadsDeferredPrompt) || null;
  });
  const [isInstalled, setIsInstalled] = useState(false);
  const [justInstalledMessage, setJustInstalledMessage] = useState<string | null>(null);
  const [showIosGuide, setShowIosGuide] = useState(false);

  const ua = typeof navigator !== 'undefined' ? navigator.userAgent || '' : '';
  const isIos =
    typeof navigator !== 'undefined' &&
    (/iphone|ipad|ipod/i.test(ua) ||
      (/macintosh/i.test(ua) && (navigator.maxTouchPoints || 0) > 1));
  const isIosChrome = isIos && /CriOS/i.test(ua);
  const isIosFirefox = isIos && /FxiOS/i.test(ua);
  const isInAppBrowser = /FBAN|FBAV|Instagram|WhatsApp|Line\/|MicroMessenger|Telegram|TikTok|Snapchat|; wv\)/i.test(ua);
  const isIosSafari = isIos && !isIosChrome && !isIosFirefox && !isInAppBrowser && /Safari/i.test(ua);

  useEffect(() => {
    const checkStandalone = () => {
      const standalone =
        window.matchMedia?.('(display-mode: standalone)')?.matches ||
        (window.navigator as any)?.standalone === true;
      setIsInstalled(Boolean(standalone));
      if (standalone) {
        // Item #10: Automatically register Web Push for installed home-screen app users
        subscribeUserToWebPush(true).catch(() => {});
      }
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
      subscribeUserToWebPush(true).catch(() => {});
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
          subscribeUserToWebPush(true).catch(() => {});
        }
      } catch {
        // Fallback to manual instructions if browser cancels/rejects prompt
        setShowIosGuide(true);
      }
      return;
    }
    // iOS Safari, Chrome on iOS, In-App browsers, or browsers where beforeinstallprompt has not fired yet
    setShowIosGuide(true);
  }, [deferredPrompt]);

  const markManualInstallDone = useCallback(() => {
    setShowIosGuide(false);
    setJustInstalledMessage('App installed successfully! You can now open u-ads.com directly from your home screen.');
    subscribeUserToWebPush(true).catch(() => {});
  }, []);

  return {
    canInstall: !isInstalled,
    hasNativePrompt: Boolean(deferredPrompt),
    isInstalled,
    isIos,
    isIosSafari,
    isIosChrome,
    isInAppBrowser,
    justInstalledMessage,
    clearInstalledMessage: () => setJustInstalledMessage(null),
    showIosGuide,
    setShowIosGuide,
    triggerInstall,
    markManualInstallDone,
  };
}
