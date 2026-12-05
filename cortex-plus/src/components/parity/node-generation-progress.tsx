"use client";

import type { ReactNode } from "react";
import { GenerationWaitCard } from "@/components/learning/generation-wait-card";
import { stepCreditFeature } from "@/lib/learning/path-step-access";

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

export function NodeGenerationProgress({
  onClose,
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
  return (
    <GenerationWaitCard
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
