"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { GenerationWaitCard, generationWaitStage, generationWaitStages } from "@/components/learning/generation-wait-card";
import { deckFailureMessage } from "./use-deck-request";
import type { FeatureKey } from "@/lib/credits/config";

/*
  Stüdyo üretimini beklerken (1 Aralık 2026, canlı stres testi). Kartlar, Doğru/Yanlış ve Konu Testi "Belgemden"
  üretirken öğrenci 18-42 sn yalnız dönen bir halkaya bakıyordu; istemcide zaman sınırı yoktu, sunucu cevabı
  gelmezse halka sonsuza kadar dönüyordu. Şimdi:
  - aşamalı durum ("Belge okunuyor → İçerik hazırlanıyor → Son kontrol yapılıyor"), geçen süreyle ilerler; son aşama
    cevap gelene kadar döner (sahte "bitti" yok);
  - podcast ve ders beklemesindeki "Zihin Isıtma" (`GenerationWarmup`, model çağrısı yok);
  - 45 sn'de net uyarı ve "Tekrar dene" (istek sürer: bu arada cevap gelirse yine açılır);
  - 120 sn'de istek kesilir, hata ve "Tekrar dene"; sunucu hatasında da aynı ekran (sonsuz dönme yok).
*/

export const STUDIO_SLOW_MS = 45_000;
export const STUDIO_HARD_TIMEOUT_MS = 120_000;

export const STUDIO_WAIT_COPY = {
  slowTitle: "Hazırlık beklenenden uzun sürüyor.",
  slowBody: "Genelde 15-40 saniyede açılır. Biraz daha bekleyebilir ya da yeniden deneyebilirsin; cevap bu arada gelirse kendiliğinden açılır.",
  timeout: "Hazırlık çok uzun sürdü ve durduruldu. Yeniden dene; sorun sürerse konuyu biraz daraltmayı dene.",
  connection: "Bağlantı koptu. İnternetini kontrol edip yeniden dene.",
  generic: "Bu sefer hazırlanamadı. Yeniden dene.",
  notReady: "Belge henüz hazır değil ya da içi boş. Belge işlenince yeniden dene.",
  conversationTooShort: "Bu görüşme kart ya da test çıkarmak için çok kısa. Biraz daha konuştuktan sonra yeniden dene.",
  retry: "Tekrar dene",
  back: "Başa dön",
} as const;

/** Aşama adları (ortak bekleme kartıyla aynı): belgeli üretimde önce notlar taranır, konu yazılan üretimde konu. */
export function studioWaitStages(documentMode: boolean): string[] {
  return generationWaitStages(documentMode);
}

/** Geçen süreye göre etkin aşama (0, 1, 2). Son aşama cevap gelene kadar etkin kalır. */
export function studioWaitStage(elapsedMs: number, feature?: FeatureKey | null): number {
  return generationWaitStage(elapsedMs, feature);
}

export type StudioWaitState = { startedAt: number; slow: boolean; failed: string | null; failedTitle?: string; refunded?: boolean };
export type StudioRun = { id: number; signal: AbortSignal };

/**
 * İsteğin yaşam döngüsü: her başlatma öncekini keser, 45 sn'de `slow`, 120 sn'de keser ve hata yazar. Çağıran cevabı
 * `isCurrent(run)` ile kontrol eder: yeniden denenen ya da iptal edilen eski isteğin cevabı ekranı değiştirmez.
 */
export function useStudioWait(options: { slowMs?: number; timeoutMs?: number } = {}) {
  const slowMs = options.slowMs ?? STUDIO_SLOW_MS;
  const timeoutMs = options.timeoutMs ?? STUDIO_HARD_TIMEOUT_MS;
  const [state, setState] = useState<StudioWaitState | null>(null);
  const idRef = useRef(0);
  const runRef = useRef<{ controller: AbortController; timers: number[] } | null>(null);

  const clear = useCallback(() => {
    for (const timer of runRef.current?.timers ?? []) window.clearTimeout(timer);
    runRef.current = null;
  }, []);

  const begin = useCallback((): StudioRun => {
    runRef.current?.controller.abort();
    clear();
    idRef.current += 1;
    const id = idRef.current;
    const controller = new AbortController();
    const slowTimer = window.setTimeout(() => {
      if (idRef.current === id) setState((prev) => (prev && !prev.failed ? { ...prev, slow: true } : prev));
    }, slowMs);
    const hardTimer = window.setTimeout(() => {
      if (idRef.current !== id) return;
      controller.abort();
      setState((prev) => ({ startedAt: prev?.startedAt ?? Date.now(), slow: true, failed: STUDIO_WAIT_COPY.timeout }));
    }, timeoutMs);
    runRef.current = { controller, timers: [slowTimer, hardTimer] };
    setState({ startedAt: Date.now(), slow: false, failed: null });
    return { id, signal: controller.signal };
  }, [clear, slowMs, timeoutMs]);

  const isCurrent = useCallback((run: StudioRun) => idRef.current === run.id && !run.signal.aborted, []);

  const fail = useCallback(
    (message: string, code?: string, refunded?: boolean) => {
      clear();
      const failedTitle = code === "operation_in_progress" ? "Hazırlık sürüyor" : undefined;
      setState((prev) => ({ startedAt: prev?.startedAt ?? Date.now(), slow: prev?.slow ?? false, failed: message, failedTitle, refunded }));
    },
    [clear],
  );

  const finish = useCallback(() => {
    clear();
    setState(null);
  }, [clear]);

  const cancel = useCallback(() => {
    runRef.current?.controller.abort();
    idRef.current += 1;
    clear();
    setState(null);
  }, [clear]);

  useEffect(
    () => () => {
      runRef.current?.controller.abort();
      for (const timer of runRef.current?.timers ?? []) window.clearTimeout(timer);
    },
    [],
  );

  const running = () => Boolean(runRef.current && !runRef.current.controller.signal.aborted);
  return { state, begin, isCurrent, fail, finish, cancel, running };
}

/** Sunucunun hata kodu → öğrencinin göreceği cümle. */
export function studioFailureMessage(error: string | null | undefined, kind?: "kart" | "önerme"): string {
  const message = kind && deckFailureMessage(error ?? undefined, kind);
  if (message) return message;
  if (error === "document_not_ready") return STUDIO_WAIT_COPY.notReady;
  if (error === "conversation_not_ready") return STUDIO_WAIT_COPY.conversationTooShort;
  if (error === "Bağlantı hatası.") return STUDIO_WAIT_COPY.connection;
  return STUDIO_WAIT_COPY.generic;
}

/** Stüdyo üretimi ortak bekleme kartıyla (3 Aralık 2026): ortalama süre, aşamalar, Zihin Isıtma, 45 sn / 120 sn. */
export function StudioWaiting({
  title,
  lead,
  topic,
  documentMode,
  state,
  onRetry,
  onBack,
  feature = null,
}: {
  title: string;
  lead: string;
  topic: string;
  documentMode: boolean;
  state: StudioWaitState | null;
  onRetry: () => void;
  onBack: () => void;
  /** İşin tarifesi: "Ort. ~10–15 sn" etiketi (`config.ts`). */
  feature?: FeatureKey | null;
}) {
  return (
    <GenerationWaitCard
      title={title}
      lead={lead}
      topic={topic}
      feature={feature}
      documentMode={documentMode}
      startedAt={state?.startedAt ?? null}
      slow={state?.slow ?? false}
      failed={state?.failed ?? null}
      failedTitle={state?.failedTitle}
      refunded={state?.refunded}
      onRetry={onRetry}
      onBack={onBack}
    />
  );
}
