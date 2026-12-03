"use client";

import Link from "next/link";
import { CRAM_SHEET_TITLE, examPrepCramSheetHref } from "@/lib/learning/cram-sheet";
import "@/styles/cram-sheet.css";

/**
 * Yolun altındaki sınav sabahı kâğıdı düğmesi (31 Ekim 2026, Paket J3 #14; tek dokunuş, yazdırılır).
 *
 * 20 Kasım 2026 (Faz 7): sınıf grubuyla paylaşım buradan kalktı; tek paylaşım girişi hazırlık sayfasının üst
 * simgelerindeki "📲 Sınıfla Paylaş" (`class-share-button.tsx`). İki ayrı paylaşım düğmesi aynı işi yapıyordu.
 *
 * Merkezi Kredi (3 Aralık 2026): Plus kilidi kalktı. Kâğıdın sayfası hazırlık başına ilk açılışta 3 Kredi ister
 * ("Aç (3 Kredi)", `sinav-sabahi/page.tsx`), sonra 0 Kredi.
 */
export function PrepShareTools({ prepId }: { prepId: string }) {
  return (
    <section className="cp-prep-extras" aria-label="Sınav sabahı kâğıdı">
      <Link href={examPrepCramSheetHref(prepId)} className="cp-prep-extra">
        {CRAM_SHEET_TITLE}
      </Link>
    </section>
  );
}
