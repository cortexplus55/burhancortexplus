"use client";

import { ExamLessonSteps } from "@/components/parity/exam-lesson-steps";
import type { PublicLessonV3 } from "@/lib/learning/lesson-play-v3";

/**
 * Yalnız test fikstürü (E2E_FIXTURE=1): ders ekranının önsözü ve kapanışı, gerçek bileşenle. Ders oturumu üründe de
 * üst çubuksuz (tek çıkış ×), bu yüzden kabuk çizilmez. Ağ isteği yok.
 */
export function DersOnsozFixture({
  lesson,
  autoOpen,
  cramCost,
  writing = false,
  previewPending = false,
}: {
  lesson: PublicLessonV3;
  autoOpen: boolean;
  cramCost: number | null;
  /** Ders açıldı, kalan kavramlar yazılıyor (ana yazım bitmedi). */
  writing?: boolean;
  /** İlk ekranın anlatımı gösteriliyor, sorusu hazırlanıyor (5 Aralık 2026). */
  previewPending?: boolean;
}) {
  return (
    <main className="cp-exam-page cp-exam-node">
      <ExamLessonSteps
        lesson={lesson}
        closeHref="/e2e/ders-onsoz"
        plannedMinutes={7}
        building={writing}
        writingDone={!writing}
        previewPending={previewPending}
        brief={{ autoOpen, levelLabel: "Temel", cramHref: "/deneme-sinavlari/fikstur/sinav-sabahi", cramCost }}
      />
    </main>
  );
}
