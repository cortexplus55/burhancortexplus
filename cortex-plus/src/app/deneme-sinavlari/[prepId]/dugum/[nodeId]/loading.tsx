"use client";

import { useEffect, useState } from "react";
import { useParams, usePathname } from "next/navigation";
import { markNodeClickIfMissing } from "@/lib/learning/node-open-click";
import { InstantLessonView } from "@/components/parity/instant-lesson-view";
import { peekInstantLesson, type InstantLesson } from "@/lib/learning/instant-lesson";
import { MAIN_CONTENT_ID } from "@/lib/ui/main-content";
import { isNodeResultPath } from "@/lib/learning/result-deck";
import "@/styles/node-result-v2.css";

/**
 * Anında ilk ekran (3 Kasım 2026): yoldan bir adıma tıklanınca oturum kabuğu sunucu çizimini beklemeden çizilir.
 * Havuz dersi açılışı (#543 deseni): yol sayfası sıradaki dersin ilk ekranını belleğe yazdıysa ilk ders metni
 * hemen görünür; yoksa ders biçimli iskelet (eski boş ekran + dönen simge yerine). Sayfa gelince gerçek ders geçer.
 */
export default function ExamNodeLoading() {
  const params = useParams<{ prepId: string; nodeId: string }>();
  const resultPath = isNodeResultPath(usePathname());
  const [lesson, setLesson] = useState<InstantLesson | null>(() =>
    params?.prepId && params?.nodeId ? peekInstantLesson(String(params.prepId), String(params.nodeId)) : null,
  );
  useEffect(() => {
    if (resultPath) return;
    markNodeClickIfMissing();
    if (!lesson && params?.prepId && params?.nodeId) setLesson(peekInstantLesson(String(params.prepId), String(params.nodeId)));
    try {
      performance.mark(lesson ? "cp-lesson-preview" : "cp-lesson-skeleton");
    } catch {}
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  if (resultPath) {
    // P7 (17 Aralık 2026): sonuç sayfası yüklenirken ders iskeleti (yanıp sönen satırlar, hatta bellekteki dersin ilk
    // ekranı) görünüyordu. Durağan, sonuç biçimli yer tutucu; animasyon yok. Veri ve oturum okumaz.
    return (
      <div className="cp-sor-root cp-sor-root--session">
        <main id={MAIN_CONTENT_ID} className="cp-sor-main">
          <div className="cx-result-skel" data-testid="result-skeleton" aria-busy="true" aria-label="Sonuç yükleniyor">
            <span style={{ width: "40%", height: 14 }} />
            <span style={{ width: "70%", height: 40 }} />
            <span style={{ width: "55%", height: 14 }} />
            <span style={{ width: "100%", height: 168, borderRadius: 24, marginTop: 12 }} />
            <span style={{ width: "100%", height: 52, borderRadius: 999, marginTop: 8 }} />
          </div>
        </main>
      </div>
    );
  }
  return (
    <div className="cp-sor-root cp-sor-root--session">
      <main id={MAIN_CONTENT_ID} className="cp-sor-main">
        <div className="cp-exam-page mx-auto w-full max-w-2xl px-4 py-6" aria-busy="true" aria-label="Ders yükleniyor">
          {lesson ? (
            <InstantLessonView lesson={lesson} />
          ) : (
            <div data-testid="lesson-skeleton" className="space-y-3 animate-pulse">
              <div className="h-6 w-3/4 rounded bg-black/10 dark:bg-white/10" />
              <div className="h-4 w-1/2 rounded bg-black/10 dark:bg-white/10" />
              {[100, 95, 98, 80, 92, 60].map((w, i) => (
                <div key={i} className="h-3.5 rounded bg-black/10 dark:bg-white/10" style={{ width: `${w}%` }} />
              ))}
            </div>
          )}
        </div>
      </main>
    </div>
  );
}
