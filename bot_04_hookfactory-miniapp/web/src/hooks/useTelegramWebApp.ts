"use client";

import { useCallback, useEffect, useState } from "react";
import type { TelegramWebApp, TelegramWebAppUser } from "@/types/telegram";

const TG_SCRIPT_SRC = "https://telegram.org/js/telegram-web-app.js";
const READY_EVENT = "telegram-web-app-ready";

function getWebApp(): TelegramWebApp | null {
  if (typeof window === "undefined") return null;
  return window.Telegram?.WebApp ?? null;
}

function setCssPx(name: string, value: number | undefined) {
  document.documentElement.style.setProperty(
    name,
    `${Math.max(0, value ?? 0)}px`,
  );
}

function syncTelegramLayoutVars(webApp: TelegramWebApp) {
  document.documentElement.style.setProperty(
    "--tg-viewport-stable-height",
    `${webApp.viewportStableHeight}px`,
  );

  const safe = webApp.safeAreaInset;
  if (safe) {
    setCssPx("--tg-safe-area-inset-top", safe.top);
    setCssPx("--tg-safe-area-inset-bottom", safe.bottom);
    setCssPx("--tg-safe-area-inset-left", safe.left);
    setCssPx("--tg-safe-area-inset-right", safe.right);
  }

  const content = webApp.contentSafeAreaInset;
  if (content) {
    setCssPx("--tg-content-safe-area-inset-top", content.top);
    setCssPx("--tg-content-safe-area-inset-bottom", content.bottom);
    setCssPx("--tg-content-safe-area-inset-left", content.left);
    setCssPx("--tg-content-safe-area-inset-right", content.right);
  }
}

/** Strict client check: only a real Telegram launch signs initData. */
function hasSignedInitData(app: TelegramWebApp): boolean {
  return typeof app.initData === "string" && app.initData.trim().length > 0;
}

/** Ensure SDK script is present; resolve when window.Telegram.WebApp exists. */
function ensureTelegramScript(): () => void {
  if (getWebApp()) {
    window.dispatchEvent(new Event(READY_EVENT));
    return () => undefined;
  }

  const existing = document.querySelector<HTMLScriptElement>(
    `script[src="${TG_SCRIPT_SRC}"]`,
  );

  const notify = () => {
    if (getWebApp()) {
      window.dispatchEvent(new Event(READY_EVENT));
    }
  };

  if (existing) {
    existing.addEventListener("load", notify);
    // Already parsed/cached
    notify();
    return () => existing.removeEventListener("load", notify);
  }

  const script = document.createElement("script");
  script.src = TG_SCRIPT_SRC;
  script.async = false;
  script.addEventListener("load", notify);
  document.head.appendChild(script);
  return () => script.removeEventListener("load", notify);
}

export function useTelegramWebApp() {
  const [tg, setTg] = useState<TelegramWebApp | null>(null);
  const [isTelegram, setIsTelegram] = useState(false);
  const [user, setUser] = useState<TelegramWebAppUser | null>(null);

  useEffect(() => {
    if (typeof window === "undefined") return;

    let cancelled = false;
    let bound = false;
    let attempts = 0;
    let pollTimer: ReturnType<typeof setTimeout> | undefined;
    let webApp: TelegramWebApp | null = null;

    const onLayoutChange = () => {
      if (webApp) syncTelegramLayoutVars(webApp);
    };

    const bind = (app: TelegramWebApp) => {
      if (cancelled || bound) return;
      bound = true;
      webApp = app;
      app.ready();
      app.expand();
      syncTelegramLayoutVars(app);

      app.onEvent("viewportChanged", onLayoutChange);
      app.onEvent("safeAreaChanged", onLayoutChange);
      app.onEvent("contentSafeAreaChanged", onLayoutChange);

      setTg(app);
      const insideTelegram = hasSignedInitData(app);
      setIsTelegram(insideTelegram);
      // initDataUnsafe.user is only trusted together with signed initData
      setUser(insideTelegram ? (app.initDataUnsafe?.user ?? null) : null);
    };

    const tryInit = () => {
      if (cancelled || bound) return;
      const app = getWebApp();
      if (app) {
        bind(app);
        return;
      }
      attempts += 1;
      // ~5s of retries — WebView can inject SDK after first paint
      if (attempts < 50) {
        pollTimer = setTimeout(tryInit, 100);
      }
    };

    const onReadyEvent = () => tryInit();

    const removeScriptHook = ensureTelegramScript();
    window.addEventListener(READY_EVENT, onReadyEvent);
    tryInit();

    return () => {
      cancelled = true;
      if (pollTimer) clearTimeout(pollTimer);
      window.removeEventListener(READY_EVENT, onReadyEvent);
      removeScriptHook();
      if (webApp) {
        webApp.offEvent("viewportChanged", onLayoutChange);
        webApp.offEvent("safeAreaChanged", onLayoutChange);
        webApp.offEvent("contentSafeAreaChanged", onLayoutChange);
      }
    };
  }, []);

  const hapticSelection = useCallback(() => {
    getWebApp()?.HapticFeedback?.selectionChanged();
  }, []);

  const hapticImpact = useCallback(() => {
    getWebApp()?.HapticFeedback?.impactOccurred("light");
  }, []);

  const hapticSuccess = useCallback(() => {
    getWebApp()?.HapticFeedback?.notificationOccurred("success");
  }, []);

  return {
    tg,
    isTelegram,
    user,
    hapticSelection,
    hapticImpact,
    hapticSuccess,
  };
}
