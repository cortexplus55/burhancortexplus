/**
 * P0-4 (25 Ekim 2026): denemede %89 alıp %80 hedefi geçen öğrenci "Henüz hazırsın diyemeyiz"
 * görüyordu, sağlam konular "Çalışılacak"taydı ve Hazırsın düğümü hiç tamamlanmıyordu.
 * Kural ders-bağımsız: yalnız sayılar (deneme, genel skor, hedef, konu doğruluğu).
 */
import { computeTopicPolicy } from "@/lib/learning/mastery-policy";
import { readSource } from "./helpers/node-sources";
import path from "node:path";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import {
  DEFAULT_TARGET_SCORE,
  READY_HEADLINE,
  buildLearningIndicators,
  effectiveTarget,
  readyForTarget,
  topicAccuracyPct,
  type TopicMasterySnapshot,
} from "@/lib/learning/learning-tracking";
import { buildReadinessScreen, topicState } from "@/lib/learning/readiness-screen";
import { ExamReadinessScreen, reportActionPlan } from "@/components/parity/exam-readiness-screen";
import type { PlanNodeKind } from "@/lib/learning/exam-prep-plan";

const ROOT = path.resolve(__dirname, "../..");

function topic(key: string, correct: number, total = 10): TopicMasterySnapshot {
  return {
    topicKey: key,
    measured: true,
    level: correct / total >= 0.85 ? "solid" : correct / total >= 0.6 ? "emerging" : "weak",
    confidence: Math.round((correct / total) * 100),
    evidenceCount: total,
    firstAttemptCorrect: correct,
    firstAttemptTotal: total,
    independentCorrect: correct,
    independentTotal: total,
    lastPracticedAt: "2026-10-20T09:00:00.000Z",
  };
}

const allDone = (["lesson", "quiz", "written_exam", "final_check"] as PlanNodeKind[]).map((kind) => ({
  kind,
  status: "done" as const,
}));
const links = { focused: "/odak", written: "/deneme", quiz: "/test", home: "/ev" };

describe("readyForTarget: tek kural", () => {
  it("deneme ya da genel skor hedefe ulaşınca true", () => {
    expect(readyForTarget({ mockScorePct: 89, targetScore: 80 })).toBe(true);
    expect(readyForTarget({ mockScorePct: 80, targetScore: 80 })).toBe(true);
    expect(readyForTarget({ mockScorePct: 79, overallPct: 81, targetScore: 80 })).toBe(true);
    expect(readyForTarget({ mockScorePct: 79, overallPct: 70, targetScore: 80 })).toBe(false);
    expect(readyForTarget({ mockScorePct: null, overallPct: null, targetScore: 80 })).toBe(false);
  });

  it("hedef yoksa varsayılan; sayı olmayan değer karar vermez", () => {
    expect(effectiveTarget(null)).toBe(DEFAULT_TARGET_SCORE);
    expect(effectiveTarget(Number.NaN)).toBe(DEFAULT_TARGET_SCORE);
    expect(readyForTarget({ mockScorePct: DEFAULT_TARGET_SCORE })).toBe(true);
    expect(readyForTarget({ mockScorePct: Number.NaN, overallPct: Number.NaN, targetScore: 50 })).toBe(false);
  });
});

describe("konu barajı = hedef", () => {
  it("doğruluk hedefte ya da üstünde → ready, altında → needs_work, kayıt yok → unmeasured", () => {
    expect(topicState(topic("integral", 8), 80)).toBe("ready");
    expect(topicState(topic("integral", 7), 80)).toBe("needs_work");
    expect(topicState({ ...topic("integral", 0), measured: false, evidenceCount: 0 }, 80)).toBe("unmeasured");
    expect(topicAccuracyPct(topic("x", 9))).toBe(90);
  });
});

describe("her ders aynı kurala bağlı", () => {
  const subjects = [
    ["Matematik", ["Türev", "İntegral"]],
    ["Tarih", ["Osmanlı kuruluş", "Tanzimat"]],
    ["Hukuk", ["Borçlar", "Eşya"]],
    ["TUS", ["Pediatri solunum", "Nefroloji"]],
  ] as const;

  for (const [subject, [strong, weak]] of subjects) {
    it(`${subject}: %89 deneme / %80 hedef, konu barajı sınava hazır oluşu kanıtlamaz`, () => {
      const screen = buildReadinessScreen({
        plannedTopics: [strong, weak],
        mastery: [topic(strong, 9), topic(weak, 6)],
        openMissesByTopic: [],
        mockScorePct: 89,
        targetScore: 80,
        nodes: allDone,
        links,
      });
      expect(screen.ready).toBe(false);
      expect(screen.headline).not.toBe(READY_HEADLINE);
      expect(screen.topics.map((row) => row.state)).toEqual(["ready", "needs_work"]);
    });
  }

  it("deneme ve genel skor hedefin altında → Hazırsın yok", () => {
    const screen = buildReadinessScreen({
      plannedTopics: ["Kinematik"],
      mastery: [topic("kinematik", 5)],
      openMissesByTopic: [],
      mockScorePct: 55,
      targetScore: 80,
      nodes: allDone,
      links,
    });
    expect(screen.ready).toBe(false);
    expect(screen.headline).not.toBe(READY_HEADLINE);
  });

  it("göstergeler (değerlendirme sayfası ve yol) aynı kararı verir", () => {
    const indicators = buildLearningIndicators({
      nodes: allDone,
      topics: [topic("türev", 9), topic("integral", 6)],
      plannedTopicKeys: ["Türev", "İntegral"],
      openMisconceptions: 2,
      mockScorePct: 89,
      targetScore: 80,
    });
    expect(indicators.examReadiness.claimFullyReady).toBe(false);
    expect(indicators.examReadiness.pct).toBe(75);
  });
});

describe("ekran ve düğüm", () => {
  it("K033 · yanılgı uyarısı dahil iki doğrudan işlem gösterir, diğer önerileri korur", () => {
    const actions = ["Odaklı pratik", "Yazılı deneme", "Yol"].map((label, i) => ({ label, href: "/a" + i }));
    const bar = [{ label: "Tekrar", href: "/tekrar" }];
    for (const trap of [null, { count: 1, line: "Yanılgı", action: bar[0]! }]) {
      for (const options of [{}, { onContinue: () => undefined }, { nextHref: "/sonraki" }]) {
        const plan = reportActionPlan({ actions, bar, trap }, options);
        expect(Number(Boolean(plan.primary)) + plan.secondary.length + Number(Boolean(trap))).toBe(2);
        expect([...plan.secondary, ...plan.more]).toEqual([...actions, ...bar].slice("nextHref" in options || "onContinue" in options ? 0 : 1));
      }
    }
  });

  // Faz 4 karnesi: dört rozet (Öğrendin / Gelişiyor / Zayıf / Ölçülmedi), grup başlıkları rozete göre.
  it("Hazırsın ekranı Öğrendin / Gelişiyor gruplarını ayrı başlıkla gösterir", () => {
    const screen = buildReadinessScreen({
      plannedTopics: ["Türev", "İntegral"],
      mastery: [{
        ...topic("Türev", 9),
        policy: { ...computeTopicPolicy([], new Date("2026-10-20")), measured: true, pct: 90, rawPct: 90,
          evidenceCount: 10, objectiveCount: 10, independentCorrect: 9, distinctAttempts: 2, delayedTransfer: true },
      }, topic("İntegral", 6)],
      openMissesByTopic: [],
      openMisconceptionsTotal: 0,
      mockScorePct: 89,
      targetScore: 80,
      nodes: allDone,
      links,
    });
    const html = renderToStaticMarkup(createElement(ExamReadinessScreen, { screen }));
    expect(html).not.toContain(READY_HEADLINE);
    expect(html).toContain("1 / 2 Konuyu Öğrendin");
    expect(html).toContain("<h2>Öğrendiğin konular</h2>");
    expect(html).toContain('<span class="cp-badge cp-badge--emerald">Öğrendin · %90</span>');
    expect(html).toContain("<h2>Gelişen konular</h2>");
    expect(html).toContain('<span class="cp-badge cp-badge--cobalt">Gelişiyor · %60</span>');
    expect(html).toContain("Eksik &amp; Tuzak Soruları Çalış (Ücretsiz)");
    expect(html).not.toContain("Hazır konular");
    expect(html).not.toContain("Sağlam");
  });

  it("hazırlık ekranı görünce düğüm kendiliğinden tamamlanır (bir kez, bitmiş düğümde değil)", () => {
    const session = readSource(path.join(ROOT, "src/components/parity/exam-node-session.tsx"));
    expect(session).toMatch(/readinessAutoDone = useRef\(false\)/);
    expect(session).toMatch(/kind !== "readiness" \|\| nodeDone \|\| readinessAutoDone\.current/);
    expect(session).toMatch(/payload\.type !== "readiness" \|\| !payload\.screen/);
    const page = readSource(path.join(ROOT, "src/app/deneme-sinavlari/[prepId]/dugum/[nodeId]/page.tsx"));
    expect(page).toContain('nodeDone={node.status === "done"}');
  });
});
