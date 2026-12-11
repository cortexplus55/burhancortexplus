"use client";

import { useEffect, useState } from "react";
import { WAIT_REVIEW_KICKER, waitReviewCount } from "@/lib/learning/node-stage-copy";
import { PrepReviewSession } from "@/components/parity/prep-review-session";
import type { ServedReviewItem } from "@/lib/learning/review-items";

/**
 * Bekleme oyunu (5 Aralık 2026, ürün sahibinin kararı: "beklemeyi kısalt + oyuna çevir"). Hiçbir içerik önceden
 * yazılmadığı için (3 Aralık kararı) öğrenci `Aç` dedikten sonra 10-90 sn bekler; o sürede bu hazırlığın kayıtlı tekrar
 * sorularından en çok üçü oynar: günü gelenler önce (cevap tekrar takvimini ilerletir), yoksa günü gelmemiş kayıtlı
 * sorular (yalnız notlanır). Model çağrısı yok, kredi yok; notlama sunucuda (`/api/learning/exam-prep/review`).
 *
 * Hareket beklemeye dönüşmez: içerik gelince bekleme kartı kalkar ve oyun onunla birlikte kapanır; yarım kalan soru
 * kaybolur, cevaplanan çoktan kaydedildi. Bekleme ilk 3 sn'de bitiyorsa (hazır ders, kayıtlı içerik) hiçbir istek
 * atılmaz ve hiçbir şey çizilmez. Kayıtlı soru yoksa ya da istek düşerse kart ısıtma kartlarıyla kalır.
 */

/** Oyun bu kadar beklemeden sonra açılır: anında açılan içerikte istek ve titreme olmasın. */
export const WAIT_REVIEW_DELAY_MS = 3_000;
/** Beklemede gösterilen en çok soru. */
export const WAIT_REVIEW_COUNT = 3;

export function WaitReviewGame({
  prepId,
  onShown,
}: {
  prepId: string;
  /** Oyun gösterildi ya da kalktı: bekleme kartı ısıtma kartlarını kapatır. */
  onShown?: (shown: boolean) => void;
}) {
  const [items, setItems] = useState<ServedReviewItem[] | null>(null);
  const [position, setPosition] = useState({ index: 0, total: 0 });

  useEffect(() => {
    let live = true;
    const controller = new AbortController();
    const timer = window.setTimeout(async () => {
      try {
        const res = await fetch(
          `/api/learning/exam-prep/review?prepId=${encodeURIComponent(prepId)}&limit=${WAIT_REVIEW_COUNT}`,
          { cache: "no-store", signal: controller.signal },
        );
        if (!res.ok) return;
        const data = (await res.json()) as { items?: unknown };
        const list = Array.isArray(data.items) ? (data.items as ServedReviewItem[]) : [];
        if (live) setItems(list.slice(0, WAIT_REVIEW_COUNT));
      } catch {
        // Ağ ya da sunucu düştü: oyun yok, kart ısıtma kartlarıyla sürer.
      }
    }, WAIT_REVIEW_DELAY_MS);
    return () => {
      live = false;
      controller.abort();
      window.clearTimeout(timer);
    };
  }, [prepId]);

  const shown = Boolean(items?.length);
  useEffect(() => {
    onShown?.(shown);
  }, [shown, onShown]);

  if (!items?.length) return null;
  return (
    <section className="gw-review" aria-label="Beklerken tekrar">
      {/* T-2 (10 Aralık 2026): kartın başlığı ve sayacı ("BEKLERKEN · DÜNKÜ TEKRARIN" · "1 / 3"). */}
      <p className="gw-review-head">
        <span className="gw-review-kicker">{WAIT_REVIEW_KICKER}</span>
        <span className="gw-review-count" aria-label={`${Math.min(position.total || items.length, position.index + 1)}. soru, toplam ${position.total || items.length}`}>
          {waitReviewCount(position.index, position.total || items.length)}
        </span>
      </p>
      <PrepReviewSession
        key={items.map((item) => item.id).join(":")}
        prepId={prepId}
        prepTitle=""
        items={items}
        total={items.length}
        practice
        embedded
        onProgress={(index, total) => setPosition({ index, total })}
      />
    </section>
  );
}
