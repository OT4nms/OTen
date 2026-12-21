import { useEffect, useState } from "react";

interface BeforeInstallPromptEvent extends Event {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: "accepted" | "dismissed"; platform: string }>;
}

// Module-level capture ensures `beforeinstallprompt` is never missed while
// the app shows the auth loader or sign-in screen before the header mounts.
let capturedDeferredPrompt: BeforeInstallPromptEvent | null = null;
let capturedInstalled = false;
const listeners = new Set<() => void>();

function checkStandalone(): boolean {
  if (typeof window === "undefined") return false;
  return (
    window.matchMedia("(display-mode: standalone)").matches ||
    window.matchMedia("(display-mode: window-controls-overlay)").matches ||
    (window.navigator as unknown as { standalone?: boolean }).standalone === true
  );
}

function notifyListeners() {
  for (const listener of listeners) {
    listener();
  }
}

if (typeof window !== "undefined") {
  capturedInstalled = checkStandalone();

  window.addEventListener("beforeinstallprompt", (e: Event) => {
    e.preventDefault();
    capturedDeferredPrompt = e as BeforeInstallPromptEvent;
    notifyListeners();
  });

  window.addEventListener("appinstalled", () => {
    capturedInstalled = true;
    capturedDeferredPrompt = null;
    notifyListeners();
  });
}

export function usePWAInstall() {
  const [, forceUpdate] = useState(0);
  const [isIOS, setIsIOS] = useState(false);

  useEffect(() => {
    const sync = () => forceUpdate((n) => n + 1);
    listeners.add(sync);

    if (checkStandalone() && !capturedInstalled) {
      capturedInstalled = true;
      sync();
    }

    const ua = window.navigator.userAgent.toLowerCase();
    setIsIOS(/iphone|ipad|ipod/.test(ua));

    return () => {
      listeners.delete(sync);
    };
  }, []);

  const install = async () => {
    if (!capturedDeferredPrompt) return false;
    const promptEvent = capturedDeferredPrompt;
    try {
      await promptEvent.prompt();
      const { outcome } = await promptEvent.userChoice;
      if (outcome === "accepted") {
        capturedInstalled = true;
        capturedDeferredPrompt = null;
        notifyListeners();
        return true;
      }
      capturedDeferredPrompt = null;
      notifyListeners();
      return false;
    } catch {
      return false;
    }
  };

  return {
    isInstallable: Boolean(capturedDeferredPrompt),
    isInstalled: capturedInstalled,
    isIOS,
    install,
  };
}
