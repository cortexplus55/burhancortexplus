// @vitest-environment jsdom
import { render } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import {
  buildLearningIndicators,
  computeExamReadiness,
  holdTrackingOnSuccess,
  MASTERY_FORMULA_VERSION,
  masterySnapshotFromRow,
  parsePersistedTracking,
  toPersistedTracking,
  topicAccuracyPercent,
  topicBadge,
  topicMasteryGain,
  topicMasteryPercent,
  type TopicMasterySnapshot,
} from "@/lib/learning/learning-tracking";
import {
  computeTopicPolicy,
  policyDisplayPct,
  readTopicPolicy,
  stepCoverage,
  type PolicyEvidence,
} from "@/lib/learning/mastery-policy";
import { topicStepCounts, topicStepShares } from "@/lib/learning/topic-step-coverage";
import { pathCompletion } from "@/lib/learning/prep-metrics";
import { scoreLessonFromAnswers } from "@/lib/learning/lesson-play";
import { BUILD_STALE_AFTER_WRITING_MS, BUILD_STALE_MS, isStaleBuild } from "@/lib/learning/lesson-build";
import { FREE_RESTUDY_KINDS, restudySequence } from "@/lib/learning/free-restudy";
import { useFreshOnRestore } from "@/components/parity/exam-prep-home";
import { stripHtmlTags } from "@/lib/text/html-tags";
import { studentOutputText } from "@/lib/learning/student-output-firewall";
import { isPracticePage, markdownHeadingsToBold } from "@/lib/documents/outline-clean";
import { buildDocumentSkeleton, normalizeSectionHeadings, skeletonPromptBlock } from "@/lib/documents/outline-skeleton";
import { exclusivePageRanges } from "@/lib/documents/topic-page-ranges";
import { restoreSectionLeaves } from "@/lib/documents/shared-page-sections";
import { effectivePageCount, TEXT_PAGE_EQUIVALENT_CHARS } from "@/lib/learning/topic-consolidation";

/*
  P0 (29 Kasım 2026, ürün sahibinin canlı uçtan uca testi): ilerleme yüzdeleri, ders sonu sayacı, tekrar sayacı, ham
  HTML ve çok bölümlü nottan konu çıkarımı. Örnekler ders bağımsız; senaryonun kelimeleri yok.
*/

const NOW = new Date("2026-11-29T10:00:00Z");

function evidence(source: string, correct: boolean, attemptId: string, minute: number): PolicyEvidence {
  return {
    sourceKind: source,
    correct,
    hintAssisted: false,
    isFirstAttempt: true,
    attemptId,
    createdAt: new Date(NOW.getTime() - 60_000 + minute * 1000).toISOString(),
  };
}

function snapshot(topicKey: string, rows: PolicyEvidence[]): TopicMasterySnapshot {
  const policy = computeTopicPolicy(rows, NOW);
  const correct = rows.filter((row) => row.correct).length;
  return {
    topicKey,
    measured: rows.length > 0,
    level: "emerging",
    confidence: 0,
    evidenceCount: rows.length,
    firstAttemptCorrect: correct,
    firstAttemptTotal: rows.length,
    independentCorrect: correct,
    independentTotal: rows.length,
    lastPracticedAt: NOW.toISOString(),
    policy,
  };
}

const firstStep = [0, 1, 2].map((minute) => evidence("lesson_check", true, "lesson-1", minute));

/** 8 adımlık bir konunun yolu: ders, test, doğru/yanlış, kartlar, soru-cevap, podcast, sözlü, ikinci test. */
function unitNodes(done: number, topicId = "t-1") {
  const kinds = ["lesson", "quiz", "true_false", "spaced", "qa", "podcast", "oral", "quiz"];
  return kinds.map((kind, index) => ({
    id: `n-${topicId}-${index}`,
    kind,
    status: index < done ? "done" : index === done ? "ready" : "locked",
    sessionMeta: { topicId, topicTitle: "Konu A" },
  }));
}

/** Doğruluğu verilmiş politikalı konu (düzeltilmiş yüzde `pct`). */
function withAccuracy(topic: TopicMasterySnapshot, pct: number): TopicMasterySnapshot {
  return { ...topic, policy: { ...topic.policy!, pct } };
}

describe("P0 · Konu Hâkimiyeti = adım kapsamı × ipucusuz doğruluk", () => {
  it("8 adımlık konunun 1. adımında 3/3 doğru: hâkimiyet %13 (12,5), %100 ya da %30 değil", () => {
    const topic = { ...snapshot("Konu A", firstStep), stepCoverage: 1 / 8 };
    expect(topic.policy?.pct).toBe(100);
    expect(policyDisplayPct(topic.policy!, 1 / 8)).toBe(13);
    expect(topicMasteryPercent(topic)).toBe(13);
    expect(topicAccuracyPercent(topic)).toBe(100);
  });

  it("konunun bütün adımları bitmeden %100 olmaz; bütün adımlar %100 doğrulukla → 100, %80 doğrulukla → 80", () => {
    const base = snapshot("Konu A", firstStep);
    for (let done = 1; done < 8; done += 1) {
      expect(topicMasteryPercent({ ...base, stepCoverage: done / 8 })).toBeLessThan(100);
    }
    expect(topicMasteryPercent({ ...base, stepCoverage: 1 })).toBe(100);
    expect(topicMasteryPercent({ ...withAccuracy(base, 80), stepCoverage: 1 })).toBe(80);
    expect(topicMasteryPercent({ ...withAccuracy(base, 80), stepCoverage: 4 / 8 })).toBe(40);
  });

  it("soru taşımayan adım (okuma, dinleme) kapsamı artırır, doğruluğu değiştirmez", () => {
    const base = snapshot("Konu A", firstStep);
    const afterLesson = { ...base, stepCoverage: 1 / 8 };
    const afterPodcast = { ...base, stepCoverage: 2 / 8 };
    expect(topicAccuracyPercent(afterPodcast)).toBe(topicAccuracyPercent(afterLesson));
    expect(topicMasteryPercent(afterLesson)).toBe(13);
    expect(topicMasteryPercent(afterPodcast)).toBe(25);
  });

  it("ölçülmemiş konu (3 cevaptan az) 0; adımı bilinmeyen eski kayıtta yedek: doğruluk × kanıt payı", () => {
    expect(topicMasteryPercent({ ...snapshot("Konu A", firstStep.slice(0, 2)), stepCoverage: 1 })).toBe(0);
    expect(topicMasteryPercent(snapshot("Konu A", firstStep))).toBe(30);
  });

  it("adım sayısı kararın yanında saklanır (`policy.steps`) ve yolu okumayan ekran da aynı sayıyı gösterir; taze kapsam kayıtlıdan önce gelir", () => {
    const topic = snapshot("Konu A", firstStep);
    const stored = readTopicPolicy({ ...topic.policy, steps: { done: 1, total: 8 } });
    expect(stored?.steps).toEqual({ done: 1, total: 8 });
    expect(stepCoverage(stored?.steps)).toBe(1 / 8);
    const row = masterySnapshotFromRow({
      topic_key: "Konu A",
      evidence_count: 3,
      first_attempt_correct: 3,
      first_attempt_total: 3,
      independent_correct: 3,
      independent_total: 3,
      policy: { ...topic.policy, steps: { done: 1, total: 8 } },
    });
    expect(topicMasteryPercent(row)).toBe(13);
    expect(topicMasteryPercent({ ...row, stepCoverage: 2 / 8 })).toBe(25);
    // Bozuk ya da eksik adım kaydı okunmaz.
    expect(readTopicPolicy({ ...topic.policy, steps: { done: 3, total: 0 } })?.steps).toBeUndefined();
    expect(readTopicPolicy({ ...topic.policy, steps: { done: 9, total: 8 } })?.steps).toEqual({ done: 8, total: 8 });
  });

  it("'Öğrendin' ekrandaki hâkimiyet hedefteyken: kanıtı yeterli ama adımların çoğu bitmemiş konu Gelişiyor", () => {
    const rows = [...firstStep, ...[10, 11, 12, 13, 14].map((minute) => evidence("quiz", true, "quiz-1", minute))];
    const topic = snapshot("Konu A", rows);
    expect(topicBadge({ ...topic, stepCoverage: 2 / 8 }, 70)).toBe("developing");
    expect(topicBadge({ ...topic, stepCoverage: 6 / 8 }, 70)).toBe("learned");
    expect(topicBadge({ ...topic, stepCoverage: 1 }, 70)).toBe("learned");
  });

  it("bitiş kartı: '+%100 kazandın / Konu hâkimiyeti %100' yerine adım payı kadar ('+%13')", () => {
    const folded = { ...snapshot("Konu A", firstStep), stepCoverage: 1 / 8 };
    const gain = topicMasteryGain({ prior: [], folded: [folded], evidenceKeys: ["Konu A"], topicLabel: "Konu A" });
    expect(gain).toMatchObject({ before: 0, after: 13 });
    const before = { ...snapshot("Konu A", firstStep), stepCoverage: 1 / 8 };
    const after = { ...snapshot("Konu A", firstStep), stepCoverage: 2 / 8 };
    expect(
      topicMasteryGain({ prior: [before], folded: [after], evidenceKeys: ["Konu A"], topicLabel: "Konu A" }),
    ).toMatchObject({ before: 13, after: 25 });
  });
});

describe("P0 · Genel Hazırlık = konu hâkimiyetlerinin ortalaması", () => {
  const labels = Array.from({ length: 20 }, (_, index) => `Konu ${index + 1}`);

  it("20 konuluk hazırlıkta 1. konu %60, öbür 19 konu %0 → Genel Hazırlık tam %3", () => {
    const first = { ...withAccuracy(snapshot("Konu 1", firstStep), 60), stepCoverage: 1 };
    expect(topicMasteryPercent(first)).toBe(60);
    const readiness = computeExamReadiness({ programPct: 5, topics: [first], plannedTopicKeys: labels });
    expect(readiness.pct).toBe(3);
  });

  it("1. konu %100 olunca Genel Hazırlık tam %5", () => {
    const first = { ...snapshot("Konu 1", firstStep), stepCoverage: 1 };
    expect(topicMasteryPercent(first)).toBe(100);
    const readiness = computeExamReadiness({ programPct: 5, topics: [first], plannedTopicKeys: labels });
    expect(readiness.pct).toBe(5);
  });

  it("aynı sayılar adım kapsamı haritasıyla da (`topicStepCoverage`) ve gösterge özetinde", () => {
    const first = withAccuracy(snapshot("Konu 1", firstStep), 60);
    const readiness = computeExamReadiness({
      programPct: 5,
      topics: [first],
      plannedTopicKeys: labels,
      topicStepCoverage: { "konu 1": 1 },
    });
    expect(readiness.pct).toBe(3);
  });

  it("tek konulu hazırlık, 8 adımlık ünitenin 1. adımı 3/3 doğru → Genel Hazırlık %13, %99 değil", () => {
    const nodes = unitNodes(1);
    const topics = [{ id: "t-1", label: "Konu A" }];
    const shares = topicStepShares(topicStepCounts(nodes, topics));
    expect(shares).toEqual({ "konu a": 1 / 8 });
    const indicators = buildLearningIndicators({
      nodes: nodes as never,
      topics: [snapshot("Konu A", firstStep)],
      plannedTopicKeys: ["Konu A"],
      topicStepCoverage: shares,
    });
    expect(indicators.examReadiness.pct).toBe(13);
    expect(indicators.topicMastery.pct).toBe(13);
  });

  it("eski formülle yazılmış %99 yeni formülün sayısını ezmez; aynı formülde başarılı adım yüzdeyi düşürmez", () => {
    const indicators = buildLearningIndicators({
      nodes: unitNodes(1) as never,
      topics: [snapshot("Konu A", firstStep)],
      plannedTopicKeys: ["Konu A"],
      topicStepCoverage: { "konu a": 1 / 8 },
    });
    const next = toPersistedTracking(indicators);
    expect(next.formula).toBe(MASTERY_FORMULA_VERSION);
    const legacy = { ...next, formula: undefined, examReadinessPct: 99, topicMasteryPct: 100, programProgressPct: 6 };
    const held = holdTrackingOnSuccess(legacy, next, true);
    expect(held.examReadinessPct).toBe(13);
    expect(held.topicMasteryPct).toBe(13);
    expect(held.programProgressPct).toBe(next.programProgressPct);
    const sameFormula = holdTrackingOnSuccess({ ...next, examReadinessPct: 20 }, next, true);
    expect(sameFormula.examReadinessPct).toBe(20);
    expect(parsePersistedTracking(next)?.formula).toBe(MASTERY_FORMULA_VERSION);
  });
});

describe("P0 · konunun erişilebilir adımları", () => {
  it("düğüm konuya kimlikle (konu ya da belge konu düğümü) ya da adla bağlanır", () => {
    const nodes = [
      { kind: "lesson", status: "done", sessionMeta: { topicId: "t-1" } },
      { kind: "quiz", status: "ready", sessionMeta: { topicId: "doc-1" } },
      { kind: "true_false", status: "locked", sessionMeta: { topicTitle: "Konu A" } },
      { kind: "quiz", status: "locked", sessionMeta: { topicTitle: "Başka konu" } },
      { kind: "quiz", status: "locked", sessionMeta: null },
    ];
    const topics = [{ id: "t-1", label: "Konu A", documentTopicNodeId: "doc-1" }];
    expect(topicStepCounts(nodes, topics)).toEqual({ "konu a": { done: 1, total: 3 } });
  });

  it("hazırlık geneli final adımları, tarihli tekrar/ara kontrol ve 'Hazırsın' konunun adımı değildir", () => {
    const meta = { topicId: "t-1" };
    const nodes = [
      ...unitNodes(2),
      { kind: "written_exam", status: "locked", sessionMeta: meta },
      { kind: "final_check", status: "locked", sessionMeta: meta },
      { kind: "readiness", status: "locked", sessionMeta: meta },
      { kind: "spaced", status: "locked", sessionMeta: { ...meta, longReview: 21 } },
      { kind: "focused", status: "locked", sessionMeta: { ...meta, checkpoint: "2026-12-10" } },
      // Uyarlamalı odaklı pratik konunun kendi adımıdır ama bitmeden sayılmaz (29 Kasım 2026 canlı denetim: sonradan
      // eklenen telafi adımı yüzdeyi düşürmez; `deneme-sonrasi-hakimiyet.test.ts`).
      { kind: "focused", status: "locked", sessionMeta: { ...meta, adaptive: "low" } },
      { kind: "focused", status: "done", sessionMeta: { ...meta, adaptive: "low" } },
    ];
    expect(topicStepCounts(nodes, [{ id: "t-1", label: "Konu A" }])).toEqual({ "konu a": { done: 3, total: 9 } });
  });

  it("ücretsiz hesapta açılamayan Plus adımı (bitmemişse) erişilebilir adım sayılmaz; bitmişse sayılır", () => {
    const topics = [{ id: "t-1", label: "Konu A" }];
    const skip = new Set(["podcast", "oral"]);
    expect(topicStepCounts(unitNodes(1), topics, { skipKinds: skip })).toEqual({ "konu a": { done: 1, total: 6 } });
    expect(topicStepCounts(unitNodes(7), topics, { skipKinds: skip })).toEqual({ "konu a": { done: 7, total: 8 } });
  });

  it("'önce' sayısı az önce biten adım bitmemiş sayılarak hesaplanır (kazanç kartının farkı)", () => {
    const nodes = unitNodes(2);
    const topics = [{ id: "t-1", label: "Konu A" }];
    expect(topicStepCounts(nodes, topics, { undoneNodeId: "n-t-1-1" })).toEqual({ "konu a": { done: 1, total: 8 } });
    expect(topicStepCounts(nodes, topics)).toEqual({ "konu a": { done: 2, total: 8 } });
  });

  it("Tamamlama: açılamayan Plus adımı (bitmemişse) paydaya girmez; 'Hazırsın' hiç girmez", () => {
    const nodes = [
      { kind: "lesson", status: "done" as const },
      { kind: "quiz", status: "ready" as const },
      { kind: "podcast", status: "locked" as const },
      { kind: "readiness", status: "locked" as const },
    ];
    expect(pathCompletion(nodes)).toEqual({ done: 1, total: 3, pct: 33 });
    expect(pathCompletion(nodes, new Set(["podcast"]))).toEqual({ done: 1, total: 2, pct: 50 });
  });
});

describe("P0 · ders sonu sayacı", () => {
  const lesson = {
    sections: Array.from({ length: 8 }, (_, index) => ({
      check: index === 1 || index === 3 || index >= 4 ? { type: "mcq", prompt: `S${index}`, options: ["a", "b", "c", "d"], answerIndex: 0 } : undefined,
    })),
  };

  it("3 soru 3/3 doğru: gösterilmemiş sorular paydaya ve 'ilk denemede yanlış'a girmez (3/6 değil 3/3)", () => {
    const answers = { lessonAnswers: { "1": { pick: 0 }, "3": { pick: 0 }, "4": { pick: 0 } } };
    expect(scoreLessonFromAnswers(lesson, answers)).toEqual({ score: 3, total: 3, retried: 0 });
  });

  it("cevaplanan yanlış sayılır; hiç soru gösterilmeden biten ders ölçümsüz", () => {
    expect(scoreLessonFromAnswers(lesson, { lessonAnswers: { "1": { pick: 0 }, "3": { pick: 2 } } })).toEqual({
      score: 1,
      total: 2,
      retried: 1,
    });
    // 1 Aralık 2026: ölçümsüz ders 1/1 (%100) değil, 0/0 (ölçülmedi).
    expect(scoreLessonFromAnswers(lesson, { lessonAnswers: {} })).toEqual({ score: 0, total: 0, retried: 0 });
  });

  it("ana yazım bittikten sonra ekler sürerken ders 120 sn'de kesilmez (öğrencide kısa ders, kayıtta tam ders olmaz)", () => {
    const builtAt = new Date(NOW.getTime() - (BUILD_STALE_MS + 30_000)).toISOString();
    expect(isStaleBuild({ building: true, builtAt }, NOW.getTime())).toBe(true);
    expect(isStaleBuild({ building: true, builtAt, writingDone: true }, NOW.getTime())).toBe(false);
    const late = new Date(NOW.getTime() - (BUILD_STALE_AFTER_WRITING_MS + 1_000)).toISOString();
    expect(isStaleBuild({ building: true, builtAt: late, writingDone: true }, NOW.getTime())).toBe(true);
  });
});

describe("P0 · tekrar sayacı güncellenir", () => {
  it("Soru-Cevap Turu da yeniden çözülebilir adım (konu testi gibi kayıtlı çoktan seçmeli)", () => {
    expect(FREE_RESTUDY_KINDS.has("qa")).toBe(true);
    expect(FREE_RESTUDY_KINDS.has("oral")).toBe(false);
    const nodes = [
      { id: "a", kind: "lesson", status: "done", sortOrder: 1 },
      { id: "b", kind: "qa", status: "done", sortOrder: 2 },
    ];
    expect(restudySequence(nodes, "path", "")).toEqual(["a", "b"]);
  });

  it("önbellekten geri gelen sayfa (aynı çizim kimliği ikinci kez) sunucudan yenilenir; ilk gösterim yenilenmez", () => {
    const refresh = vi.fn();
    const router = { refresh };
    function Probe({ id }: { id: string }) {
      useFreshOnRestore(id, router);
      return null;
    }
    const first = render(<Probe id="render-1" />);
    expect(refresh).not.toHaveBeenCalled();
    first.unmount();
    render(<Probe id="render-1" />);
    expect(refresh).toHaveBeenCalledTimes(1);
    render(<Probe id="render-2" />);
    expect(refresh).toHaveBeenCalledTimes(1);
  });
});

describe("P0 · ham HTML etiketi", () => {
  it("biçim etiketleri sökülür, içindeki yazı kalır", () => {
    expect(stripHtmlTags('Önemli: <span style="color:#f00">kritik değer</span> burada.')).toBe("Önemli: kritik değer burada.");
    expect(stripHtmlTags("Satır<br>yeni satır")).toBe("Satır\nyeni satır");
    expect(stripHtmlTags("<p>Bir</p><p>İki</p>")).toBe("Bir\nİki\n");
    expect(stripHtmlTags("<strong>A &amp; B</strong>")).toBe("A & B");
    expect(studentOutputText('<span class="x">Merhaba</span> dünya')).toBe("Merhaba dünya");
  });

  it("matematik ve HTML'yi anlatan metin bozulmaz", () => {
    for (const text of ["x<5 ve y>2", "a < b", "x <= 3", "2<x<7", "a<b>c", "$\\frac{a}{b} < 1$"]) {
      expect(stripHtmlTags(text)).toBe(text);
    }
    expect(stripHtmlTags("Tek harfli <b>kalın</b> etiket")).toBe("Tek harfli kalın etiket");
    const lesson = "HTML'de <span> satır içi bir etikettir.";
    expect(stripHtmlTags(lesson)).toBe(lesson);
  });
});

const SECTIONS = ["Birinci Kavram", "İkinci Kavram", "Üçüncü Kavram", "Dördüncü Kavram", "Beşinci Kavram"];
const BODY =
  "Bu bölüm kavramın tanımını, temel özelliklerini ve bir örnekle nasıl uygulandığını anlatır. Ayrıntılar sınavda " +
  "doğrudan sorulabilir; kavramın diğerlerinden farkı ve sık yapılan hata ayrıca açıklanır.";

function note(heading: (title: string, index: number) => string): string {
  return ["Ders notu", ...SECTIONS.flatMap((title, index) => [heading(title, index), BODY, BODY])].join("\n");
}

function topLevel(text: string): string[] {
  return buildDocumentSkeleton([{ fileIndex: 0, pages: [{ pageNumber: 1, text }] }])
    .headings.filter((heading) => !heading.documentTitle && !heading.parent)
    .map((heading) => heading.title);
}

describe("P0 · çok bölümlü nottan konu çıkarımı", () => {
  it("'Bölüm N: …', 'ÜNİTE III – …' ve '1.X' başlık satırları numaralı başlığa çevrilir; gövde dokunulmaz", () => {
    expect(normalizeSectionHeadings("Bölüm 2: İkinci Kavram")).toBe("2. İkinci Kavram");
    expect(normalizeSectionHeadings("ÜNİTE III – üçüncü kavram")).toBe("3. Üçüncü kavram");
    expect(normalizeSectionHeadings("1.Birinci Kavram")).toBe("1. Birinci Kavram");
    expect(normalizeSectionHeadings("Bölüm 2: bir cümle burada biter.")).toBe("Bölüm 2: bir cümle burada biter.");
    expect(normalizeSectionHeadings("1.5 kg su eklenir")).toBe("1.5 kg su eklenir");
  });

  it("tek sayfalık yapıştırılmış notta beş bölüm başlığı ayrı ayrı tanınır (Bölüm N:, Markdown)", () => {
    expect(topLevel(note((title, index) => `Bölüm ${index + 1}: ${title}`))).toEqual(SECTIONS);
    const markdown = markdownHeadingsToBold(note((title) => `## ${title}`));
    expect(markdown).toContain(`**${SECTIONS[0]}**`);
    expect(topLevel(markdown)).toEqual(SECTIONS);
  });

  it("uzun notta iki soru cümlesi ya da dağınık 'A. …' başlıkları sayfayı soru sayfası yapmaz; gerçek test sayfası öyle kalır", () => {
    const withQuestions = `${note((title, index) => `${index + 1}. ${title}`)}\nPeki bu neden önemlidir?\nHangi durumda kullanılır?`;
    expect(isPracticePage(withQuestions)).toBe(false);
    expect(topLevel(withQuestions)).toEqual(SECTIONS);
    const lettered = note((title, index) => `${"ABCDE"[index]}. ${title}`);
    expect(isPracticePage(lettered)).toBe(false);
    const test = ["1. Aşağıdakilerden hangisi doğrudur?", "A) bir", "B) iki", "C) üç", "D) dört", "E) beş"].join("\n");
    expect(isPracticePage(test)).toBe(true);
  });

  it("aynı sayfadaki kardeş bölümler kayıtta düşmez: ortak kelimeli başlık daha iyi uyan konunun", () => {
    const titles = ["Dönem Kuruluş Evresi", "Dönem Yükselme Evresi", "Dönem Duraklama Evresi"];
    const text = ["Ders notu", ...titles.flatMap((title, index) => [`${index + 1}. ${title}`, BODY, BODY])].join("\n");
    type Leaf = { topic: { title: string; pageNumbers: number[] }; order: number };
    const cited: Leaf[] = titles.map((title, order) => ({ topic: { title, pageNumbers: [1] }, order }));
    const ranged = exclusivePageRanges(cited.map((leaf) => ({ title: leaf.topic.title, pageNumbers: leaf.topic.pageNumbers, leaf }))).topics;
    const kept = ranged.map((row) => ({ ...row.leaf, topic: { ...row.leaf.topic, pageNumbers: row.pageNumbers } }));
    expect(kept).toHaveLength(1);
    const skeleton = buildDocumentSkeleton([{ fileIndex: 0, pages: [{ pageNumber: 1, text }] }]);
    expect(restoreSectionLeaves(cited, kept, skeleton).map((leaf) => leaf.topic.title)).toEqual(titles);
  });

  it("yapıştırılan metin ve Word belgesinin sayfası metin hacmiyle tartılır; PDF sayfası bir sayfadır", () => {
    const chars = TEXT_PAGE_EQUIVALENT_CHARS * 5 + 10;
    expect(effectivePageCount([{ usablePages: [1], kind: "other", pageChars: { 1: chars } }])).toBe(6);
    expect(effectivePageCount([{ usablePages: [1], kind: "pdf", pageChars: { 1: chars } }])).toBe(1);
    expect(effectivePageCount([{ usablePages: [1] }])).toBe(1);
  });

  it("aynı sayfada birden çok bölüm varsa model istemi sayfa paylaşımına izin verir", () => {
    const text = note((title, index) => `${index + 1}. ${title}`);
    const skeleton = buildDocumentSkeleton([{ fileIndex: 0, pages: [{ pageNumber: 1, text }] }]);
    const block = skeletonPromptBlock(skeleton, { maxTopics: 40 });
    expect(block).toContain("aynı sayfayı paylaşabilir");
    for (const title of SECTIONS) expect(block).toContain(title);
  });
});
