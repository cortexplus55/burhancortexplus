"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { Check, LoaderCircle, RotateCcw } from "lucide-react";
import { GenerationWarmup } from "@/components/parity/generation-warmup";
import { cn } from "@/lib/utils";
import "@/styles/node-generation-progress.css";
import "@/styles/studio-waiting.css";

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
  retry: "Tekrar dene",
  back: "Başa dön",
} as const;

/** Aşama adları: belgeli üretimde önce belge okunur, konu yazılan üretimde konu taranır. */
export function studioWaitStages(documentMode: boolean): string[] {
  return [documentMode ? "Belge okunuyor" : "Konu taranıyor", "İçerik hazırlanıyor", "Son kontrol yapılıyor"];
}

/** Geçen süreye göre etkin aşama (0, 1, 2). Son aşama cevap gelene kadar etkin kalır. */
export function studioWaitStage(elapsedMs: number): number {
  if (elapsedMs < 4_000) return 0;
  if (elapsedMs < 22_000) return 1;
  return 2;
}

export type StudioWaitState = { startedAt: number; slow: boolean; failed: string | null };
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
    (message: string) => {
      clear();
      setState((prev) => ({ startedAt: prev?.startedAt ?? Date.now(), slow: prev?.slow ?? false, failed: message }));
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

  return { state, begin, isCurrent, fail, finish, cancel };
}

/** Sunucunun hata kodu → öğrencinin göreceği cümle. */
export function studioFailureMessage(error: string | null | undefined): string {
  if (error === "document_not_ready") return STUDIO_WAIT_COPY.notReady;
  if (error === "Bağlantı hatası.") return STUDIO_WAIT_COPY.connection;
  return STUDIO_WAIT_COPY.generic;
}

export function StudioWaiting({
  title,
  lead,
  topic,
  documentMode,
  state,
  onRetry,
  onBack,
}: {
  title: string;
  lead: string;
  topic: string;
  documentMode: boolean;
  state: StudioWaitState | null;
  onRetry: () => void;
  onBack: () => void;
}) {
  const startedAt = state?.startedAt ?? null;
  const failed = state?.failed ?? null;
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    if (failed || startedAt == null) return;
    setNow(Date.now());
    const timer = window.setInterval(() => setNow(Date.now()), 1_000);
    return () => window.clearInterval(timer);
  }, [failed, startedAt]);
  const elapsed = startedAt == null ? 0 : Math.max(0, now - startedAt);
  const active = studioWaitStage(elapsed);
  const stages = studioWaitStages(documentMode);

  if (failed) {
    return (
      <div className="ls-wait ls-wait--failed" role="alert">
        <h2 className="ls-loading-title">Hazırlanamadı</h2>
        <p className="ls-entry-lead">{failed}</p>
        <div className="ls-wait-actions">
          <button type="button" className="ls-cta" onClick={onRetry}>
            <RotateCcw className="h-4 w-4" aria-hidden />
            {STUDIO_WAIT_COPY.retry}
          </button>
          <button type="button" className="ls-wait-back" onClick={onBack}>
            {STUDIO_WAIT_COPY.back}
          </button>
        </div>
      </div>
    );
  }

  return (
    <div className="ls-wait" role="status" aria-live="polite">
      <div className="ls-loading-ring" aria-hidden />
      <h2 className="ls-loading-title">{title}</h2>
      <p className="ls-entry-lead">{lead}</p>
      <ol className="ls-wait-stages" aria-label="Hazırlık aşamaları">
        {stages.map((label, index) => {
          const state = index < active ? "done" : index === active ? "active" : "pending";
          return (
            <li key={label} className={cn("ls-wait-stage", `is-${state}`)} data-state={state}>
              <span className="ls-wait-dot" aria-hidden>
                {state === "done" ? <Check className="h-3.5 w-3.5" /> : state === "active" ? <LoaderCircle className="h-3.5 w-3.5" /> : null}
              </span>
              <span>{label}</span>
            </li>
          );
        })}
      </ol>
      {state?.slow ? (
        <div className="ls-wait-slow">
          <p className="ls-wait-slow-title">{STUDIO_WAIT_COPY.slowTitle}</p>
          <p>{STUDIO_WAIT_COPY.slowBody}</p>
          <button type="button" className="ls-wait-back" onClick={onRetry}>
            <RotateCcw className="h-4 w-4" aria-hidden />
            {STUDIO_WAIT_COPY.retry}
          </button>
        </div>
      ) : null}
      <div className="ls-wait-warmup">
        <GenerationWarmup topic={topic} />
      </div>
    </div>
  );
}
