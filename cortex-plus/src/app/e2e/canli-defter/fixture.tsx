"use client";

import { NodeSources } from "@/components/parity/node-sources";
import { ExamLessonSteps } from "@/components/parity/exam-lesson-steps";
import type { PublicLessonV3 } from "@/lib/learning/lesson-play-v3";

/**
 * Yalnız test fikstürü (E2E_FIXTURE=1): Canlı Defter Modu, gerçek ders ekranıyla (önsöz, anlatım, kapanış).
 * Ağ isteği yok; ders üründeki gibi üst çubuksuz (tek çıkış ×).
 */
export function CanliDefterFixture({
  lesson, autoplay, stepMotion = false, mobileCase = false,
}: { lesson: PublicLessonV3; autoplay: boolean; stepMotion?: boolean; mobileCase?: boolean }) {
  const sources = [{ id: "11111111-1111-4111-8111-111111111111", name: "Ders notu.pdf", href: "#", pages: "s.3–4", pageList: [3, 4] }];
  return (
    <main className="cp-exam-page cp-exam-node" data-ui={mobileCase ? "ders" : undefined}>
      <ExamLessonSteps
        lesson={lesson}
        closeHref="/e2e/canli-defter"
        plannedMinutes={6}
        brief={{ autoOpen: autoplay, levelLabel: "Temel", cramHref: "/deneme-sinavlari/fikstur/sinav-sabahi", cramCost: null }}
        toolbar={mobileCase ? <NodeSources sources={sources} /> : null}
        sourceDocs={mobileCase ? sources : []}
        live={{ autoplay }}
        stepMotion={stepMotion}
      />
    </main>
  );
}
