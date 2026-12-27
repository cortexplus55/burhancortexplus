"use client";

import { studioScreen } from "@/lib/studio-screen";
import { useEffect, useState, type ReactNode } from "react";
import { Check, Clock, LoaderCircle, RotateCcw, X } from "lucide-react";
import { CortexLogoMotion } from "@/components/brand/cortex-logo-motion";
import { GenerationWarmup } from "@/components/parity/generation-warmup";
import { WaitReviewGame } from "@/components/learning/wait-review-game";
import { FEATURE_ESTIMATES, estimateLabel, type FeatureKey } from "@/lib/credits/config";
import { cn } from "@/lib/utils";
import "@/styles/node-generation-progress.css";
import "@/styles/generation-wait.css";

/*
  Talep anında üretimin TEK ortak bekleme kartı (3 Aralık 2026, Merkezi Kredi). Hiçbir adım önceden üretilmediği için
  öğrenci `Aç ({X} Kredi)` deyince içerik o an yazılır; kart sakin ve akışa uyumlu:
  (1) gerçekçi ortalama süre ("Ort. ~10–15 sn", `config.ts` → `estimateLabel`),
  (2) aşama aşama ilerleyen durum satırı ("Notların taranıyor → Kavramlar düzenleniyor → İçerik hazırlanıyor"; son
      aşama cevap gelene kadar etkin kalır, sahte "bitti" yok),
  (3) "Zihin Isıtma" (`GenerationWarmup`, model çağrısı yok),
  (4) bekleme oyunu (5 Aralık 2026, `WaitReviewGame`): hazırlığın kayıtlı tekrar sorularından en çok üçü; yalnız hazırlığa
      bağlı beklemelerde (`reviewPrepId`) ve bekleme 3 sn'yi aşarsa; oyun görününce ısıtma kartları kapanır.
  45 sn'de net uyarı ve "Tekrar dene"; hata ekranı "Tekrar dene" / "Başa dön". Uzun adımda (podcast, video, yazılı
  deneme) "sayfadan ayrılabilirsin" notu: iş sunucuda sürer, köşedeki gösterge izler.
  Çalışma Stüdyosu (`StudioWaiting`) ve yol adımının "hazırlanıyor" ekranı (`NodeGenerationProgress`) bu kartı çizer.
*/

export const GENERATION_SLOW_MS = 45_000;

export const GENERATION_WAIT_COPY = {
  slowTitle: "Hazırlık beklenenden uzun sürüyor.",
  slowBody: "Biraz daha bekleyebilir ya da yeniden deneyebilirsin; cevap bu arada gelirse kendiliğinden açılır.",
  leaveOk: "Sayfadan ayrılabilirsin: hazırlanmaya devam eder, bitince köşede ve bildirimlerde haber veririz.",
  refunded: "Kredin iade edildi.",
  failedTitle: "Hazırlanamadı",
  retry: "Tekrar dene",
  back: "Başa dön",
} as const;

/** Aşama adları: belgeli üretimde önce notlar taranır, belgesiz üretimde konu. */
export function generationWaitStages(documentMode: boolean): string[] {
  return [documentMode ? "Notların taranıyor" : "Konu taranıyor", "Kavramlar düzenleniyor", "İçerik hazırlanıyor"];
}

/**
 * Geçen süreye göre etkin aşama (0, 1, 2), işin gerçekçi süresine göre ölçeklenir: ilk aşama tahminin en kısasının
 * ~%25'i, ikinci ~%70'i; son aşama cevap gelene kadar etkin kalır. Tahmin yoksa 4 sn / 22 sn.
 */
export function generationWaitStage(elapsedMs: number, feature?: FeatureKey | null): number {
  const estimate = feature ? FEATURE_ESTIMATES[feature] : undefined;
  const first = estimate ? Math.max(1_500, estimate.minSeconds * 250) : 4_000;
  const second = estimate ? Math.max(first + 1_500, estimate.minSeconds * 700) : 22_000;
  if (elapsedMs < first) return 0;
  if (elapsedMs < second) return 1;
  return 2;
}

export type GenerationWaitCardProps = {
  title: string;
  /** İşin tarifesi: "Ort. ~10–15 sn" etiketi ve aşama zamanlaması buradan. */
  feature?: FeatureKey | null;
  lead?: string | null;
  topic?: string | null;
  /** Belgeli üretim: ilk aşama "Notların taranıyor". */
  documentMode?: boolean;
  /** Bekleme başlangıcı (ms); verilmezse kart açıldığı an. */
  startedAt?: number | null;
  /** Dışarıdan yönetilen 45 sn uyarısı (Stüdyo); verilmezse kart kendi sayar (`warnSlow`). */
  slow?: boolean;
  warnSlow?: boolean;
  /** Yol adımı beklemesi: bu hazırlığın kayıtlı tekrar soruları beklerken oynar (Stüdyo beklemesinde verilmez). */
  reviewPrepId?: string | null;
  /** Hata: kart hata ekranına döner. */
  failed?: string | null;
  failedTitle?: string;
  /** Hata kredi iadesiyle bittiyse "Kredin iade edildi." */
  refunded?: boolean;
  /** Ek durum notu (ör. üretim yuvaları dolu: "sıradasın"). */
  note?: string | null;
  /** Gerçek adımlar (podcast sunucu aşamaları); verilirse tahmini aşama satırının yerine. */
  stepsSlot?: ReactNode;
  /** Söz verilen sayıya göre çubuk (akan test). */
  ready?: number;
  promised?: number;
  onRetry?: () => void;
  onBack?: () => void;
  onClose?: () => void;
  headingLevel?: 1 | 2;
  className?: string;
  /**
   * Yol adımının bekleme ekranı (10 Aralık 2026, T-2): mobilde tam ekran, masaüstünde kart; aşamalar GERÇEK aşama
   * kaydından (`node-stage.ts`), zamanla ilerleyen tahmin yok. Verilmezse bugünkü (Stüdyo) görünümü.
   */
  stageView?: WaitStageView | null;
};

export type WaitStageView = {
  kicker: string | null;
  heading: { lead: string; emphasis: string };
  subline: string | null;
  labels: [string, string, string];
  active: 0 | 1 | 2;
  refundLine: string;
};

export function GenerationWaitCard({
  title,
  feature = null,
  lead = null,
  topic = null,
  documentMode = true,
  startedAt = null,
  slow,
  warnSlow = true,
  failed = null,
  failedTitle = GENERATION_WAIT_COPY.failedTitle,
  refunded = false,
  note = null,
  stepsSlot,
  ready,
  promised,
  reviewPrepId = null,
  onRetry,
  onBack,
  onClose,
  headingLevel = 2,
  className,
  stageView = null,
}: GenerationWaitCardProps) {
  const [reviewShown, setReviewShown] = useState(false);
  const [openedAt] = useState(() => Date.now());
  const began = startedAt ?? openedAt;
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    if (failed) return;
    setNow(Date.now());
    const timer = window.setInterval(() => setNow(Date.now()), 1_000);
    return () => window.clearInterval(timer);
  }, [failed, began]);
  const elapsed = Math.max(0, now - began);
  const active = generationWaitStage(elapsed, feature);
  const stages = generationWaitStages(documentMode);
  const estimate = feature ? estimateLabel(feature) : null;
  const long = Boolean(feature && FEATURE_ESTIMATES[feature]?.pace === "long");
  // Durum notu varken (ör. "sıradasın") uzun bekleme uyarısı çıkmaz: bekleme zaten açıklanmış.
  const showSlow = slow ?? (warnSlow && !note && elapsed >= GENERATION_SLOW_MS);
  const Heading = headingLevel === 1 ? "h1" : "h2";

  if (failed) {
    return (
      <div className={cn("gw-card gw-card--failed", className)} role="alert">
        <Heading className="gw-title">{failedTitle}</Heading>
        <p className="gw-lead">{failed}</p>
        {refunded ? <p className="gw-refund">{GENERATION_WAIT_COPY.refunded}</p> : null}
        <div className="gw-actions">
          {onRetry ? (
            <button type="button" className="gw-primary" onClick={onRetry}>
              <RotateCcw className="h-4 w-4" aria-hidden />
              {GENERATION_WAIT_COPY.retry}
            </button>
          ) : null}
          {onBack ? (
            <button type="button" className="gw-secondary" onClick={onBack}>
              {GENERATION_WAIT_COPY.back}
            </button>
          ) : null}
        </div>
      </div>
    );
  }

  if (stageView) {
    return (
      <div {...studioScreen(13)} className={cn("gw-card gw-card--node", className)} role="status" aria-live="polite" data-feature={feature ?? undefined} data-node-wait>
        <div className="gw-node-top">
          {onClose ? (
            <button type="button" className="gw-node-close" onClick={onClose} aria-label="Kapat">
              <X aria-hidden />
            </button>
          ) : (
            <span className="gw-node-close-space" aria-hidden />
          )}
          {stageView.kicker ? <p className="gw-node-kicker">{stageView.kicker}</p> : null}
          <span className="gw-node-close-space" aria-hidden />
        </div>
        <Heading className="gw-node-title">
          {stageView.heading.lead} <em>{stageView.heading.emphasis}</em>
        </Heading>
        {stageView.subline ? <p className="gw-node-sub">{stageView.subline}</p> : null}
        <div className="gw-node-progress">
          <span className="gw-node-ring" aria-hidden><span className="v2-gem v2-gem-8" /></span>
          {stepsSlot ?? (
            <ol className="gw-node-stages" aria-label="Hazırlık aşamaları">
              {stageView.labels.map((label, index) => {
                const state = index < stageView.active ? "done" : index === stageView.active ? "active" : "pending";
                return (
                  <li key={label} className={cn("gw-node-stage", `is-${state}`)} data-state={state}>
                    <span className="gw-node-dot" aria-hidden>
                      {state === "done" ? <Check /> : null}
                    </span>
                    <span className="gw-node-stage-label">{label}</span>
                    {state === "active" && estimate ? (
                      <span className="gw-node-eta" data-testid="generation-estimate">
                        {estimate}
                      </span>
                    ) : null}
                  </li>
                );
              })}
            </ol>
          )}
        </div>
        {promised && promised > 0 ? (
          <div
            className="gw-meter"
            role="progressbar"
            aria-valuemin={0}
            aria-valuemax={promised}
            aria-valuenow={Math.min(promised, ready ?? 0)}
            aria-label="Hazırlanıyor"
          >
            <span style={{ width: `${Math.min(100, Math.round(((ready ?? 0) / promised) * 100))}%` }} />
          </div>
        ) : null}
        {note ? <p className="gw-note">{note}</p> : null}
        {long ? <p className="gw-note">{GENERATION_WAIT_COPY.leaveOk}</p> : null}
        {showSlow ? (
          <div className="gw-slow">
            <p className="gw-slow-title">{GENERATION_WAIT_COPY.slowTitle}</p>
            <p>{GENERATION_WAIT_COPY.slowBody}</p>
            {onRetry ? (
              <button type="button" className="gw-secondary" onClick={onRetry}>
                <RotateCcw className="h-4 w-4" aria-hidden />
                {GENERATION_WAIT_COPY.retry}
              </button>
            ) : null}
          </div>
        ) : null}
        {reviewPrepId ? <WaitReviewGame prepId={reviewPrepId} onShown={setReviewShown} /> : null}
        <div className="gw-warmup">
          <GenerationWarmup topic={topic ?? ""} collapsed={reviewShown} />
        </div>
        <p className="gw-node-refund">{stageView.refundLine}</p>
      </div>
    );
  }

  return (
    <div {...studioScreen(13)} className={cn("gw-card", className)} role="status" aria-live="polite" data-feature={feature ?? undefined}>
      {onClose ? (
        <button type="button" className="gw-close" onClick={onClose} aria-label="Kapat">
          <X className="h-4 w-4" aria-hidden />
        </button>
      ) : null}
      {/* Yükleniyor ekranında hareketli marka (19 Ekim 2026 kuralı: sürekli, `mode="loop"`; hareket azaltmada durur). */}
      <div className="gw-mark" aria-hidden>
        <span className="v2-gem v2-gem-8" />
        <CortexLogoMotion size={96} mode="loop" />
      </div>
      <Heading className="gw-title">{title}</Heading>
      {estimate ? (
        <p className="gw-estimate" data-testid="generation-estimate">
          <Clock className="h-3.5 w-3.5" aria-hidden />
          {estimate}
        </p>
      ) : null}
      {lead ? <p className="gw-lead">{lead}</p> : null}
      {stepsSlot ?? (
        <ol className="gw-stages" aria-label="Hazırlık aşamaları">
          {stages.map((label, index) => {
            const state = index < active ? "done" : index === active ? "active" : "pending";
            return (
              <li key={label} className={cn("gw-stage", `is-${state}`)} data-state={state}>
                <span className="gw-dot" aria-hidden>
                  {state === "done" ? <Check className="h-3.5 w-3.5" /> : state === "active" ? <LoaderCircle className="h-3.5 w-3.5" /> : null}
                </span>
                <span>{label}</span>
              </li>
            );
          })}
        </ol>
      )}
      {promised && promised > 0 ? (
        <div
          className="gw-meter"
          role="progressbar"
          aria-valuemin={0}
          aria-valuemax={promised}
          aria-valuenow={Math.min(promised, ready ?? 0)}
          aria-label="Hazırlanıyor"
        >
          <span style={{ width: `${Math.min(100, Math.round(((ready ?? 0) / promised) * 100))}%` }} />
        </div>
      ) : null}
      {note ? <p className="gw-note">{note}</p> : null}
      {long ? <p className="gw-note">{GENERATION_WAIT_COPY.leaveOk}</p> : null}
      {showSlow ? (
        <div className="gw-slow">
          <p className="gw-slow-title">{GENERATION_WAIT_COPY.slowTitle}</p>
          <p>{GENERATION_WAIT_COPY.slowBody}</p>
          {onRetry ? (
            <button type="button" className="gw-secondary" onClick={onRetry}>
              <RotateCcw className="h-4 w-4" aria-hidden />
              {GENERATION_WAIT_COPY.retry}
            </button>
          ) : null}
        </div>
      ) : null}
      {reviewPrepId ? <WaitReviewGame prepId={reviewPrepId} onShown={setReviewShown} /> : null}
      <div className="gw-warmup">
        <GenerationWarmup topic={topic ?? ""} collapsed={reviewShown} />
      </div>
    </div>
  );
}
