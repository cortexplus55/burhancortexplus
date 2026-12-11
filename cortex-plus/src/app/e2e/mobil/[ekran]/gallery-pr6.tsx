"use client";

import { useState } from "react";
import { MaterialFlow } from "@/components/mobile/material-flow";
import { TeacherContextStrip } from "@/components/mobile/teacher-context-strip";
import { ChatProductionCard } from "@/components/mobile/chat-production-card";
import { TeacherV3Welcome } from "@/components/chat/teacher-v3/teacher-v3-welcome";
import { teacherContextOptions } from "@/lib/mobile/teacher-context";
import type { FlowJob, FlowPrep } from "@/lib/mobile/material-flow";
import { runNativeBackHandler } from "@/lib/platform/native-back-intercept";
import "@/styles/teacher-v3.css";
import { ChatStudioProductionCard } from "@/components/mobile/chat-studio-production-card";
import { studioProductionTarget } from "@/lib/mobile/chat-production";
import { fixtureCallback } from "../../fixture-callback";

/** PR-6 galerisi (10 Aralık 2026): sabit örnek veri; ağ istekleri testte yakalanır. */
export const GALLERY_PREP_ID = "11111111-1111-4111-8111-111111111111";
export const GALLERY_TOPIC_ID = "22222222-2222-4222-8222-222222222222";

export const GALLERY_FLOW_PREPS: FlowPrep[] = [
  {
    id: GALLERY_PREP_ID,
    title: "Biyoloji · Hücre Bölünmeleri",
    progressPct: 34,
    daysLeft: 12,
    documentId: null,
    topics: [
      { id: GALLERY_TOPIC_ID, label: "Mitoz bölünme", subtopics: ["Evreler", "Sitokinez"], status: "weak" },
      { id: "33333333-3333-4333-8333-333333333333", label: "Mayoz bölünme", subtopics: ["Krossing over"], status: "unlearned" },
      { id: "44444444-4444-4444-8444-444444444444", label: "Hücre döngüsü", subtopics: [], status: "learned" },
    ],
  },
  {
    id: "55555555-5555-4555-8555-555555555555",
    title: "Matematik · Türev",
    progressPct: 8,
    daysLeft: 3,
    documentId: null,
    topics: [{ id: "66666666-6666-4666-8666-666666666666", label: "Türev kuralları", subtopics: [], status: null }],
  },
];

export function GalleryFlow({ job, empty }: { job: FlowJob; empty: boolean }) {
  const [passed, setPassed] = useState(0);
  return (
    <>
      <MaterialFlow job={job} preps={empty ? [] : GALLERY_FLOW_PREPS} />
      {/* Yalnız fikstür: tarayıcıda Android geri tuşu yok; e2e aynı kaydı (`runNativeBackHandler`) bu düğmeyle tetikler. */}
      <button
        type="button"
        data-e2e-back
        data-passed={passed}
        style={{ position: "fixed", left: -9999, top: 0 }}
        onClick={() => {
          if (!runNativeBackHandler()) setPassed((count) => count + 1);
        }}
      >
        Android geri
      </button>
    </>
  );
}

/** Öğretmen ekranının uygulamadaki boş durumu: sade selam ve kapsülün üstündeki bağlam şeridi. */
export function GalleryTeacherEmpty() {
  const [selected, setSelected] = useState<string | null>(GALLERY_PREP_ID);
  const options = teacherContextOptions(
    GALLERY_FLOW_PREPS.map((prep) => ({ id: prep.id, title: prep.title, daysLeft: prep.daysLeft, progress: { done: 0, total: 0, pct: prep.progressPct } })),
    null,
  );
  return (
    <div className="cx-v3" style={{ minHeight: "100dvh", display: "flex", flexDirection: "column", padding: 16 }}>
      <TeacherV3Welcome firstName="Deniz" minimal onPick={fixtureCallback("onPick")} onResume={fixtureCallback("onResume")} />
      <div className="cx-v3-dock" style={{ marginTop: "auto" }}>
        <TeacherContextStrip options={options} selectedId={selected} onSelect={setSelected} />
        <p data-selected-context className="sr-only">
          {selected ?? "genel"}
        </p>
      </div>
    </div>
  );
}

export function GalleryProductionCard({ job }: { job: "podcast" | "video" }) {
  return (
    <div className="cx-v3" style={{ padding: 16 }}>
      <ChatProductionCard target={{ job, prepId: GALLERY_PREP_ID, topicId: GALLERY_TOPIC_ID }} context="Biyoloji · Hücre Bölünmeleri · Mitoz bölünme" />
    </div>
  );
}

/** Sohbette birden çok konulu podcast isteği (10 Aralık 2026): stüdyo bağlantısı konu listesiyle. */
export function GalleryStudioProductionCard() {
  const target = studioProductionTarget(
    "/studio/podcast?topic=Mitoz+B%C3%B6l%C3%BCnme+ve+Mayoz+B%C3%B6l%C3%BCnme&topics=Mitoz+B%C3%B6l%C3%BCnme&topics=Mayoz+B%C3%B6l%C3%BCnme",
  );
  if (!target) return null;
  return (
    <div className="cx-v3" style={{ padding: 16 }}>
      <ChatStudioProductionCard target={target} context="Biyoloji · 2 konu" />
    </div>
  );
}
