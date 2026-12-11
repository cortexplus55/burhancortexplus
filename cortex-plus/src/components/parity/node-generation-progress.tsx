"use client";

import { useEffect, useState, type ReactNode } from "react";
import { GenerationWaitCard, type WaitStageView } from "@/components/learning/generation-wait-card";
import { stepCreditFeature } from "@/lib/learning/path-step-access";
import { waitHeading, waitKicker, waitRefundLine, waitStages, waitSubline } from "@/lib/learning/node-stage-copy";

/**
 * Yol adımının "hazırlanıyor" ekranı. 3 Aralık 2026'dan beri (Merkezi Kredi) hiçbir adım önceden üretilmez: öğrenci
 * `Aç ({X} Kredi)` deyince içerik o an yazılır ve Çalışma Stüdyosu ile aynı ortak bekleme kartı çizilir
 * (`GenerationWaitCard`: ortalama süre, aşamalar, Zihin Isıtma, 45 sn uyarısı). Son aşama cevap gelene kadar döner.
 */

/** Bekleme ekranının başlığı etkinliğin türüne göre; test açılırken "Dersin hazırlanıyor…" yazmasın. */
const PREPARING_TITLE: Record<string, string> = {
  lesson: "Dersin hazırlanıyor…",
  quiz: "Testin hazırlanıyor…",
  true_false: "Doğru/yanlış soruların hazırlanıyor…",
  flashcards: "Kartların hazırlanıyor…",
  spaced: "Kartların hazırlanıyor…",
  podcast: "Podcast hazırlanıyor…",
  qa: "Soru-cevap hazırlanıyor…",
  focused: "Alıştırman hazırlanıyor…",
  gaps: "Bilgi boşlukların hazırlanıyor…",
  final_check: "Son kontrolün hazırlanıyor…",
  written_exam: "Yazılı deneme hazırlanıyor…",
  oral: "Sözlü deneme sınavı oluşturuluyor",
};

export function preparingTitle(kind: string | null | undefined): string {
  return (kind && PREPARING_TITLE[kind]) || "Hazırlanıyor…";
}

/** Aşama kaydının yoklama aralığı (T-2): kısa; kayıt yoksa ilk aşamada kalınır. */
export const NODE_STAGE_POLL_MS = 1_200;

type StageRecord = { stage: 0 | 1 | 2; pages: number | null; documentFree: boolean };

/** Gerçek aşama kaydını yoklar (yalnız `nodeId` verilince ve hata yokken). */
function useNodeStage(nodeId: string | null, enabled: boolean): StageRecord | null {
  const [record, setRecord] = useState<StageRecord | null>(null);
  useEffect(() => {
    if (!nodeId || !enabled) return;
    let live = true;
    const controller = new AbortController();
    const poll = async () => {
      try {
        const res = await fetch(`/api/learning/exam-prep/wait-stage?nodeId=${encodeURIComponent(nodeId)}`, {
          cache: "no-store",
          signal: controller.signal,
        });
        if (!res.ok) return;
        const data = (await res.json()) as { stage?: unknown; pages?: unknown; documentFree?: unknown };
        if (!live || (data.stage !== 0 && data.stage !== 1 && data.stage !== 2)) return;
        setRecord({
          stage: data.stage,
          pages: typeof data.pages === "number" ? data.pages : null,
          documentFree: data.documentFree === true,
        });
      } catch {
        // Ağ düştü: ekran son bilinen aşamada kalır.
      }
    };
    void poll();
    const timer = window.setInterval(() => void poll(), NODE_STAGE_POLL_MS);
    return () => {
      live = false;
      controller.abort();
      window.clearInterval(timer);
    };
  }, [nodeId, enabled]);
  return record;
}

export function NodeGenerationProgress({
  onClose,
  nodeId = null,
  stepName = null,
  title = "Dersin hazırlanıyor…",
  kind = null,
  note,
  topic,
  warnSlow = true,
  ready,
  promised,
  documentFree,
  stepsSlot,
  reviewPrepId = null,
  failed = null,
  refunded = false,
  onRetry,
}: {
  /** Yol adımı: gerçek aşama kaydı yoklanır ve T-2 bekleme ekranı çizilir. */
  nodeId?: string | null;
  /** Adımın adı (alt satır: "{adım} · notunun N sayfasından"). */
  stepName?: string | null;
  /** Çağıran hâlâ geçirebilir; adım metni dosya adını içermez. */
  sourceName?: string | null;
  /** Çağıran hâlâ geçirebilir; çipler kalktı. */
  sourceChips?: string[];
  /** Adımın türü: ortalama süre ("Ort. ~10–15 sn") tarifeden (`stepCreditFeature`). */
  kind?: string | null;
  /** Gerçek adımlar (podcast: sunucudaki sıraya alındı → senaryo → ses → hazır). */
  stepsSlot?: ReactNode;
  /** Bekleme oyunu (5 Aralık 2026): bu hazırlığın kayıtlı tekrar soruları beklerken oynar; kayıtlı içerik açılırken verilmez. */
  reviewPrepId?: string | null;
  /** Belgesiz hazırlık: 1. aşama "Konu taranıyor". */
  documentFree?: boolean;
  onClose?: () => void;
  title?: string;
  /** Ek durum notu (ör. üretim yuvaları dolu: "sıradasın", 19 Ekim 2026). */
  note?: string;
  /** Isıtma kartlarının konu adı. */
  topic?: string | null;
  /** Test, kart ve tekrar kendi hedefiyle akar; uzun uyarı yalnız ölçülmeyen beklemelerde. */
  warnSlow?: boolean;
  /** Söz verilen sayıya göre çubuk. */
  ready?: number;
  promised?: number;
  /** Uzun adımın kalıcı işi düştü: hata ve "Kredin iade edildi". */
  failed?: string | null;
  refunded?: boolean;
  onRetry?: () => void;
}) {
  const record = useNodeStage(nodeId, !failed && Boolean(kind));
  const documentFreeNow = record ? record.documentFree || Boolean(documentFree) : Boolean(documentFree);
  const stageView: WaitStageView | null =
    nodeId && kind
      ? {
          kicker: waitKicker(kind),
          heading: waitHeading(kind),
          subline: waitSubline(stepName, record ? { pages: record.pages, documentFree: documentFreeNow } : null),
          labels: waitStages(kind, documentFreeNow),
          active: record?.stage ?? 0,
          refundLine: waitRefundLine(kind),
        }
      : null;
  return (
    <GenerationWaitCard
      stageView={stageView}
      headingLevel={1}
      title={title}
      feature={kind ? stepCreditFeature(kind) : null}
      topic={topic ?? null}
      documentMode={!documentFree}
      note={note ?? null}
      warnSlow={warnSlow}
      stepsSlot={stepsSlot}
      reviewPrepId={reviewPrepId}
      ready={ready}
      promised={promised}
      failed={failed}
      refunded={refunded}
      onRetry={onRetry}
      onBack={failed ? onClose : undefined}
      onClose={failed ? undefined : onClose}
    />
  );
}
