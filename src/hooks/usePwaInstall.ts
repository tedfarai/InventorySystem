import { useState, useEffect, useCallback } from 'react';
import { drainSyncQueue, registerBackgroundSync } from '../db/backgroundSync';

export interface PwaInstallState {
  isInstallable: boolean;
  isInstalled: boolean;
  isOffline: boolean;
  isUpdateAvailable: boolean;
  triggerInstall: () => Promise<boolean>;
  updateApp: () => void;
  dismissUpdate: () => void;
}

export function usePwaInstall(): PwaInstallState {
  const [deferredPrompt, setDeferredPrompt] = useState<any>(null);
  const [isInstallable, setIsInstallable] = useState(false);
  const [isInstalled, setIsInstalled] = useState(false);
  const [isOffline, setIsOffline] = useState(!navigator.onLine);
  const [isUpdateAvailable, setIsUpdateAvailable] = useState(false);

  useEffect(() => {
    // Check initial standalone / window-controls-overlay mode across desktop and mobile
    const isStandalone =
      window.matchMedia('(display-mode: standalone)').matches ||
      window.matchMedia('(display-mode: window-controls-overlay)').matches ||
      window.matchMedia('(display-mode: minimal-ui)').matches ||
      (window.navigator as any).standalone === true ||
      document.referrer.includes('android-app://');

    if (isStandalone) {
      setIsInstalled(true);
    }

    const handleBeforeInstallPrompt = (e: Event) => {
      e.preventDefault();
      setDeferredPrompt(e);
      setIsInstallable(true);
    };

    const handleAppInstalled = () => {
      setIsInstalled(true);
      setIsInstallable(false);
      setDeferredPrompt(null);
    };

    const handleOnline = () => {
      setIsOffline(false);
      registerBackgroundSync();
      void drainSyncQueue();
    };
    const handleOffline = () => setIsOffline(true);
    const handleServiceWorkerMessage = (event: MessageEvent) => {
      if (event.data?.type === 'SW_SYNC_TRIGGER') {
        void drainSyncQueue();
      }
    };

    window.addEventListener('beforeinstallprompt', handleBeforeInstallPrompt);
    window.addEventListener('appinstalled', handleAppInstalled);
    window.addEventListener('online', handleOnline);
    window.addEventListener('offline', handleOffline);
    if ('serviceWorker' in navigator) {
      navigator.serviceWorker.addEventListener('message', handleServiceWorkerMessage);
    }

    // Listen for display-mode media query change (standalone or window-controls-overlay)
    const mediaQueryStandalone = window.matchMedia('(display-mode: standalone)');
    const mediaQueryWco = window.matchMedia('(display-mode: window-controls-overlay)');

    const handleDisplayModeChange = (evt: MediaQueryListEvent) => {
      if (evt.matches) {
        setIsInstalled(true);
        setIsInstallable(false);
      }
    };

    if (mediaQueryStandalone.addEventListener) {
      mediaQueryStandalone.addEventListener('change', handleDisplayModeChange);
      mediaQueryWco.addEventListener('change', handleDisplayModeChange);
    }

    // Custom event listener for service worker updates
    const handleSwUpdate = () => {
      setIsUpdateAvailable(true);
    };
    window.addEventListener('pwa-update-available', handleSwUpdate);
    registerBackgroundSync();
    void drainSyncQueue();

    return () => {
      window.removeEventListener('beforeinstallprompt', handleBeforeInstallPrompt);
      window.removeEventListener('appinstalled', handleAppInstalled);
      window.removeEventListener('online', handleOnline);
      window.removeEventListener('offline', handleOffline);
      if ('serviceWorker' in navigator) {
        navigator.serviceWorker.removeEventListener('message', handleServiceWorkerMessage);
      }
      if (mediaQueryStandalone.removeEventListener) {
        mediaQueryStandalone.removeEventListener('change', handleDisplayModeChange);
        mediaQueryWco.removeEventListener('change', handleDisplayModeChange);
      }
      window.removeEventListener('pwa-update-available', handleSwUpdate);
    };
  }, []);

  const triggerInstall = useCallback(async (): Promise<boolean> => {
    if (!deferredPrompt) {
      return false;
    }
    try {
      deferredPrompt.prompt();
      const { outcome } = await deferredPrompt.userChoice;
      setDeferredPrompt(null);
      setIsInstallable(false);
      return outcome === 'accepted';
    } catch (err) {
      console.warn('[usePwaInstall] Install prompt error:', err);
      return false;
    }
  }, [deferredPrompt]);

  const updateApp = useCallback(() => {
    window.dispatchEvent(new Event('pwa-activate-update'));
  }, []);

  const dismissUpdate = useCallback(() => setIsUpdateAvailable(false), []);

  return {
    isInstallable,
    isInstalled,
    isOffline,
    isUpdateAvailable,
    triggerInstall,
    updateApp,
    dismissUpdate,
  };
}
