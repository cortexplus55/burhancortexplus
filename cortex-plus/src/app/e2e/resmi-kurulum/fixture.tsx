"use client";

import { useState } from "react";
import { FirstLessonLevel } from "@/components/level-check/first-lesson-level";
import { fakeLevelApi } from "../level-fake";
import { OfficialSetupFlow, type OfficialSetupBody } from "@/components/parity/official-setup-flow";
import type { SetupExam, YksAlan } from "@/lib/curriculum/yks-alan";
import { fixtureCallback } from "../fixture-callback";

/** Resmî kurulum fikstürü: oluşturma isteği sunucuya gitmez, gövde ekranda gösterilir. */
export function ResmiKurulumFixture({
  exam,
  alan = null,
  topic = null,
}: {
  exam: SetupExam | null;
  alan?: YksAlan | null;
  topic?: string | null;
}) {
  const [body, setBody] = useState<OfficialSetupBody | null>(null);
  const [finished, setFinished] = useState(false);
  if (body && finished) return <main>
    <FirstLessonLevel prepId="e2e-prep" units={(body.learningPreferences.officialPlan as { units: { unitId: string }[] }).units.map(u => u.unitId)} api={fakeLevelApi({ guest: false })} />
  </main>;
  return (
    <main style={{ padding: 0 }}>
      <OfficialSetupFlow
        initialExam={exam}
        initialAlan={alan}
        initialTopic={topic}
        submit={async (b) => {
          setBody(b);
          return { prepId: "e2e-prep" };
        }}
        onCreated={fixtureCallback("onCreated")}
      />
      {body && <button onClick={() => setFinished(true)}>İlk dersi tamamla</button>}
      {body ? (
        <pre data-testid="picked" style={{ whiteSpace: "pre-wrap", wordBreak: "break-all" }}>
          {JSON.stringify({
            title: body.title,
            examType: body.examType,
            examDate: body.examDate,
            dailyMinutes: body.dailyMinutes,
            topics: body.topics.length,
            hard: body.hardTopics.length,
            codes: (body.learningPreferences.officialPlan as { units: { codes: string[] }[] }).units.reduce((n, u) => n + u.codes.length, 0),
            units: (body.learningPreferences.officialPlan as { units: unknown[] }).units.length,
            alan: (body.learningPreferences.officialPlan as { alan: string | null }).alan,
            first: body.topics[0],
            scan: (body.learningPreferences.officialPlan as { units: { ratingSource?: string | null }[] }).units.filter((u) => u.ratingSource === "scan").length,
          })}
        </pre>
      ) : null}
    </main>
  );
}
