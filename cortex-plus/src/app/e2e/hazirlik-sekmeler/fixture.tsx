"use client";

import { ParitySorShell } from "@/components/parity/sor-shell";
import { ExamPrepHome, type HomeNode } from "@/components/parity/exam-prep-home";
import { MasteryAnalysis, PersonalPlanPanel } from "@/components/level-check/mastery-map";
import type { MapUnitInput } from "@/lib/mastery-map/plan";
import { estimateNet } from "@/lib/mastery-map/net";
import { fixtureAccount } from "../ana-ekran/fixture";
import { fakeLevelApi } from "../level-fake";

/** 12 ünite (KPSS Tarih benzeri); kazanım metinlerinin bir kısmı müfredat koduyla başlar (öğrenciye görünmemeli). */
const UNIT_TITLES = [
  "İslamiyet Öncesi Türk Tarihi",
  "İlk Türk-İslam Devletleri",
  "Türkiye Selçuklu Devleti",
  "Osmanlı Kuruluş Dönemi",
  "Osmanlı Yükselme Dönemi",
  "Osmanlı Kültür ve Medeniyeti",
  "Osmanlı Duraklama Dönemi",
  "Osmanlı Gerileme Dönemi",
  "Osmanlı Dağılma Dönemi",
  "Kurtuluş Savaşı Hazırlık Dönemi",
  "Kurtuluş Savaşı Muharebeler",
  "Atatürk İlke ve İnkılapları",
];
const OUTCOME_TEXTS = [
  (unit: string) => `${unit} döneminin siyasi yapısını açıklar.`,
  (unit: string) => `${unit} döneminde toplum ve ekonomi düzenini değerlendirir.`,
  (unit: string) => `${unit} döneminin kültür ve sanat eserlerini tanır.`,
];

function units(withData: boolean): MapUnitInput[] {
  return UNIT_TITLES.map((title, u) => ({
    unitId: `kpss-tarih#${u + 1}`,
    title,
    order: u,
    selfRating: null,
    outcomes: OUTCOME_TEXTS.map((make, o) => {
      const text = make(title);
      const code = `KPSS.GC.TR.${u + 1}.${String.fromCharCode(97 + o)}`;
      // Veri: ilk 8 ünitede yanıt var; çoğu zayıf (pekiştirme listesi 5'ten uzun olsun).
      const state = withData && u < 8 ? (o === 2 ? { alpha: 4, beta: 1, n: 3 } : { alpha: 1, beta: 2 + (u % 3), n: 2 }) : { alpha: 1, beta: 1, n: 0 };
      return { outcomeId: `kpss-tarih#${u + 1}#${o}`, code, text: o === 0 ? `${code} ${text}` : text, state, extra: u === 1 && o === 0 ? 2 : 0 };
    }),
  }));
}

const NODES: HomeNode[] = [
  ["lesson", "İslamiyet Öncesi Türk Tarihi"],
  ["quiz", "Konu testi"],
  ["flashcards", "Kartlarla tekrar"],
  ["lesson", "İlk Türk-İslam Devletleri"],
  ["quiz", "Konu testi"],
  ["true_false", "Doğru / Yanlış"],
  ["lesson", "Türkiye Selçuklu Devleti"],
  ["quiz", "Konu testi"],
].map(([kind, title], index) => ({
  id: `n${index}`,
  kind: kind as HomeNode["kind"],
  title,
  dayIndex: 1 + Math.floor(index / 3),
  sortOrder: index,
  status: index < 1 ? "done" : index === 1 ? "ready" : "locked",
  sessionMeta: { topicTitle: UNIT_TITLES[Math.floor(index / 3)] },
}));

/** Yalnız test fikstürü (E2E_FIXTURE=1). */
export function HazirlikSekmelerFixture({ data, unitCheck, askBar = false }: { data: boolean; unitCheck: boolean; askBar?: boolean }) {
  const map = units(data);
  const net = estimateNet(
    map.map((u) => ({ unitId: u.unitId, title: u.title, subjectKey: "kpss-tarih", outcomes: u.outcomes })),
    [{ key: "kpss-tarih", exam: "KPSS", questionCount: 27 }],
  );
  const api = fakeLevelApi({ guest: false });
  return (
    <ParitySorShell userInitial="Ö" streak={2} account={fixtureAccount(false)} chrome="focus" minimalTop askBar={askBar}>
      <ExamPrepHome
        prepId="fixture-prep"
        title="KPSS Tarih (Genel Kültür) Hazırlığı"
        examType="KPSS"
        examDate={null}
        daysLabel=""
        progressPct={12}
        nodes={NODES}
        hasTopic
        needsIntro={false}
        startHref="/deneme-sinavlari"
        topicCount={12}
        topicsDone={1}
        topicLabels={UNIT_TITLES}
        materials={[]}
        officialNote="Resmî ÖSYM kılavuzuna dayalı konu listesi."
        analysis={
          <MasteryAnalysis
            prepId="fixture-prep"
            units={map}
            net={data ? net : { status: "no_data", responses: 0 }}
            api={api}
            unitCheck={unitCheck ? { unitId: "e2e-prog#2", unitTitle: UNIT_TITLES[0]! } : null}
          />
        }
        program={<PersonalPlanPanel units={map} daysLeft={20} dailyMinutes={60} />}
      />
    </ParitySorShell>
  );
}
