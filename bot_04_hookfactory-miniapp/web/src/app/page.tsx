"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  DEFAULT_PACKAGE_ID,
  DEFAULT_TONE_ID,
  OPTIONS,
  PACKAGES,
  TONES,
} from "@/data/catalog";
import { useTelegramWebApp } from "@/hooks/useTelegramWebApp";
import type { HookFactoryOrderPayload } from "@/types/telegram";

function formatPrice(value: number): string {
  return `${value.toLocaleString("ru-RU")} ₸`;
}

function createOrderId(): string {
  const n = Math.floor(1000 + Math.random() * 9000);
  return `HF-${n}`;
}

export default function HomePage() {
  const {
    tg,
    isTelegram,
    user,
    hapticSelection,
    hapticImpact,
    hapticSuccess,
  } = useTelegramWebApp();

  const [packageId, setPackageId] = useState(DEFAULT_PACKAGE_ID);
  const [selectedOptions, setSelectedOptions] = useState<string[]>([]);
  const [toneId, setToneId] = useState(DEFAULT_TONE_ID);
  const [topic, setTopic] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const submittingRef = useRef(false);

  const selectedPackage = useMemo(
    () => PACKAGES.find((p) => p.id === packageId) ?? PACKAGES[0],
    [packageId],
  );

  const selectedTone = useMemo(
    () => TONES.find((t) => t.id === toneId) ?? TONES[0],
    [toneId],
  );

  const activeOptions = useMemo(
    () => OPTIONS.filter((o) => selectedOptions.includes(o.id)),
    [selectedOptions],
  );

  const totalPrice = useMemo(() => {
    const optionsSum = activeOptions.reduce((sum, o) => sum + o.price, 0);
    return selectedPackage.price + optionsSum;
  }, [selectedPackage, activeOptions]);

  const buildPayload = useCallback((): HookFactoryOrderPayload => {
    return {
      orderId: createOrderId(),
      packageId: selectedPackage.id,
      optionIds: activeOptions.map((o) => o.id),
      toneId: selectedTone.id,
      topic: topic.trim(),
    };
  }, [selectedPackage, activeOptions, selectedTone, topic]);

  const resetSubmitState = useCallback(() => {
    submittingRef.current = false;
    setSubmitting(false);
    if (tg && isTelegram) {
      try {
        tg.MainButton.hideProgress();
        tg.MainButton.enable();
      } catch {
        // ignore SDK quirks outside Telegram
      }
    }
  }, [tg, isTelegram]);

  const handleOrderSubmit = useCallback(() => {
    // Ref guard: avoids re-subscribing MainButton when React state flips
    if (submittingRef.current) return;
    submittingRef.current = true;
    setSubmitting(true);
    hapticSuccess();

    const payload = buildPayload();
    const data = JSON.stringify(payload);

    // sendData only works with a signed Telegram session (non-empty initData)
    // and only when launched from Keyboard web_app (not Menu Button).
    if (tg && isTelegram && tg.initData.trim().length > 0) {
      tg.MainButton.showProgress(false);
      tg.MainButton.disable();
      try {
        tg.sendData(data);
      } catch {
        resetSubmitState();
        tg.showAlert(
          "Не удалось отправить заказ. Откройте Mini App кнопкой «Собрать сценарий» внизу чата после /start.",
        );
        return;
      }
      // If WebView stays open (Menu Button / broken launch), unlock CTA.
      window.setTimeout(() => {
        if (submittingRef.current) {
          resetSubmitState();
          tg.showAlert(
            "Заказ мог не дойти до бота. Откройте Mini App кнопкой внизу чата после /start и повторите.",
          );
        }
      }, 2500);
      return;
    }

    console.log("HookFactory order (browser preview):", payload);
    alert(
      `Заказ ${payload.orderId} на ${formatPrice(totalPrice)} сформирован.\nОткройте Mini App через бота, чтобы отправить заказ.`,
    );
    resetSubmitState();
  }, [hapticSuccess, buildPayload, tg, isTelegram, resetSubmitState, totalPrice]);

  useEffect(() => {
    // Only drive the native MainButton when initData is present (real Mini App session).
    if (!tg || !isTelegram) return;

    tg.MainButton.setText(
      `Заказать сценарий • ${formatPrice(totalPrice)}`,
    );
    tg.MainButton.show();
    if (!submittingRef.current) {
      tg.MainButton.enable();
    }
    tg.MainButton.onClick(handleOrderSubmit);

    return () => {
      tg.MainButton.offClick(handleOrderSubmit);
      tg.MainButton.hide();
    };
  }, [tg, isTelegram, totalPrice, handleOrderSubmit]);

  const onSelectPackage = (id: string) => {
    if (id === packageId) return;
    setPackageId(id);
    hapticSelection();
  };

  const onToggleOption = (id: string) => {
    setSelectedOptions((prev) =>
      prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id],
    );
    hapticImpact();
  };

  const onSelectTone = (id: string) => {
    if (id === toneId) return;
    setToneId(id);
    hapticSelection();
  };

  return (
    <main className="app-shell">
      <header className="mb-6">
        <p className="hint text-xs font-medium uppercase tracking-wide mb-1">
          HookFactory AI
        </p>
        <h1 className="text-2xl font-bold leading-tight mb-2">
          ИИ-сценарист для Reels и Shorts
        </h1>
        {user ? (
          <p className="hint text-sm mb-2">
            Привет,{" "}
            <span className="font-medium" style={{ color: "var(--text-color)" }}>
              {user.first_name}
              {user.last_name ? ` ${user.last_name}` : ""}
            </span>
            {" · "}
            id {user.id}
            {user.username ? ` · @${user.username}` : ""}
          </p>
        ) : (
          <p className="hint text-sm mb-2">
            Откройте через кнопку бота, чтобы подтянуть профиль Telegram.
          </p>
        )}
        <p className="hint text-sm leading-relaxed">
          Соберите пакет: хуки на первые 3 сек, сценарий 45 сек и пост для
          Telegram — в один клик.
        </p>
      </header>

      <section className="mb-6">
        <h2 className="text-sm font-semibold mb-3">Базовый пакет</h2>
        <div className="flex flex-col gap-3">
          {PACKAGES.map((pkg) => {
            const active = pkg.id === packageId;
            return (
              <button
                key={pkg.id}
                type="button"
                onClick={() => onSelectPackage(pkg.id)}
                className={`card pressable select-none text-left p-4 w-full ${
                  active ? "package-active" : ""
                }`}
              >
                <div className="flex items-start justify-between gap-3">
                  <div>
                    <div className="font-semibold text-base">{pkg.title}</div>
                    <p className="hint text-sm mt-1 leading-snug">
                      {pkg.description}
                    </p>
                  </div>
                  <div className="shrink-0 font-bold whitespace-nowrap">
                    {formatPrice(pkg.price)}
                  </div>
                </div>
              </button>
            );
          })}
        </div>
      </section>

      <section className="mb-6">
        <h2 className="text-sm font-semibold mb-3">Дополнительные опции</h2>
        <div className="flex flex-col gap-3">
          {OPTIONS.map((opt) => {
            const active = selectedOptions.includes(opt.id);
            return (
              <button
                key={opt.id}
                type="button"
                onClick={() => onToggleOption(opt.id)}
                className={`card pressable select-none text-left p-4 w-full ${
                  active ? "option-active" : ""
                }`}
              >
                <div className="flex items-start gap-3">
                  <span
                    className={`mt-0.5 flex h-5 w-5 shrink-0 items-center justify-center rounded border text-xs ${
                      active
                        ? "border-transparent text-white"
                        : "border-[var(--hint-color)]"
                    }`}
                    style={
                      active
                        ? { background: "var(--accent-color)" }
                        : undefined
                    }
                    aria-hidden
                  >
                    {active ? "✓" : ""}
                  </span>
                  <div className="flex-1 min-w-0">
                    <div className="flex items-start justify-between gap-3">
                      <div className="font-medium text-sm leading-snug">
                        {opt.title}
                      </div>
                      <div className="shrink-0 font-semibold whitespace-nowrap text-sm">
                        +{formatPrice(opt.price)}
                      </div>
                    </div>
                    <p className="hint text-xs mt-1">{opt.description}</p>
                  </div>
                </div>
              </button>
            );
          })}
        </div>
      </section>

      <section className="mb-6">
        <h2 className="text-sm font-semibold mb-3">Стиль подачи</h2>
        <div className="flex flex-wrap gap-2">
          {TONES.map((tone) => {
            const active = tone.id === toneId;
            return (
              <button
                key={tone.id}
                type="button"
                onClick={() => onSelectTone(tone.id)}
                className={`pressable select-none rounded-full px-3 py-2 text-sm card ${
                  active ? "chip-active" : ""
                }`}
              >
                {tone.emoji} {tone.label}
              </button>
            );
          })}
        </div>
      </section>

      <section className="mb-6">
        <h2 className="text-sm font-semibold mb-3">Тема / ниша</h2>
        <input
          type="text"
          value={topic}
          onChange={(e) => setTopic(e.target.value)}
          placeholder="Например: нутрициолог, разбор ошибок в питании"
          maxLength={120}
          className="card w-full px-4 py-3 text-sm outline-none border-0 placeholder:text-[var(--hint-color)]"
          style={{ color: "var(--text-color)", background: "var(--secondary-bg)" }}
        />
      </section>

      <section className="card p-4 mb-4">
        <div className="flex items-center justify-between">
          <span className="hint text-sm">Итого</span>
          <span className="text-xl font-bold">
            {formatPrice(totalPrice)}
          </span>
        </div>
        <p className="hint text-xs mt-2">
          {selectedPackage.shortTitle}
          {activeOptions.length > 0
            ? ` + ${activeOptions.length} опц.`
            : ""}
          {" · "}
          {selectedTone.emoji} {selectedTone.label}
        </p>
      </section>

      {!isTelegram && (
        <button
          type="button"
          disabled={submitting}
          onClick={handleOrderSubmit}
          className="main-fallback pressable select-none fixed left-4 right-4 z-50 rounded-xl py-3.5 text-center font-semibold text-base shadow-lg disabled:opacity-60"
        >
          {submitting
            ? "Отправка…"
            : `Заказать сценарий • ${formatPrice(totalPrice)}`}
        </button>
      )}
    </main>
  );
}
