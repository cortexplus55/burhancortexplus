"use client";

import { ExamLessonSteps } from "@/components/parity/exam-lesson-steps";
import type { PublicLessonV3 } from "@/lib/learning/lesson-play-v3";
import type { SourceDocRef } from "@/lib/learning/source-preview";

/**
 * Yalnız test fikstürü (E2E_FIXTURE=1): yeni ritimle yazılmış örnek ders, gerçek ders ekranıyla. Mühürsüz paket: cevabı
 * istemci notlar (sunucu yok). Kaynak önizlemesi testte ağ katmanında sahte cevapla açılır.
 */
export function OzelDersFixture({ lesson, sources }: { lesson: PublicLessonV3; sources: SourceDocRef[] }) {
  return (
    <main className="cp-exam-page cp-exam-node">
      <ExamLessonSteps lesson={lesson} closeHref="/e2e/ozel-ders" plannedMinutes={6} sourceDocs={sources} />
    </main>
  );
}
