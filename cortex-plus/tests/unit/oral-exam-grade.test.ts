import { readFileSync } from "node:fs";
import { readSource } from "./helpers/node-sources";
import { describe, expect, it } from "vitest";
import { fluencyIssues } from "@/lib/learning/learner-fluency";
import { extractMisconceptions } from "@/lib/learning/teaching-standards";
import {
  dontKnowNote,
  gradeOralExam,
  isDontKnow,
  oralReviewItemFromGrade,
  presentOralReview,
  syllabusWeightLine,
  visibleProbe,
} from "@/lib/learning/oral-exam";
import { studyNodeAria, studyNodeOpenable } from "@/lib/learning/study-tools";
import { mayOpenPathStep, pathStepAccess } from "@/lib/learning/path-step-access";

const chemistrySource = "Sınırlayıcı bileşen bulunur: mol sayısı stokiyometrik katsayıya bölünür. Verim %80.";
const lawSource = "Borçlar hukukunda irade sakatlığı hata, hile ve ikrahtır. İrade fesadı sözleşmeyi sakatlar.";

describe("oral exam grading is grounded for every subject", () => {
  it("scores a chemistry answer against the material and cites the file", () => {
    const report = gradeOralExam(
      [
        {
          prompt: "Sınırlayıcı bileşen nasıl bulunur?",
          learningObjective: "Sınırlayıcı bileşen",
          expectedPoints: ["mol sayısı stokiyometrik katsayıya bölünür"],
          sourceFile: "kimya-notu.pdf",
          sourcePage: "s.12",
        },
      ],
      { "0": "Mol sayısı stokiyometrik katsayıya bölünür." },
      chemistrySource,
    );
    expect(report.pct).toBe(100);
    expect(report.fullCount).toBe(1);
    expect(report.items[0]?.citation).toBe("kimya-notu.pdf · s.12");
    expect(report.items[0]?.missing).toEqual([]);
    expect(report.strengths).toContain("Sınırlayıcı bileşen");
    expect(report.items[0]?.modelAnswer).toContain("katsayıya");
  });

  it("uses the same rules for a law prep", () => {
    const report = gradeOralExam(
      [
        {
          prompt: "İrade sakatlığı halleri nelerdir?",
          learningObjective: "İrade sakatlığı",
          expectedPoints: ["hata, hile ve ikrah"],
          sourceFile: "borclar.pdf",
          sourcePage: "s.3",
        },
      ],
      { "0": "Hata, hile ve ikrah irade sakatlığıdır." },
      lawSource,
    );
    expect(report.pct).toBe(100);
    expect(report.items[0]?.citation).toBe("borclar.pdf · s.3");
    expect(report.weaknesses).toEqual([]);
  });

  it("records bilmiyorum as a blank miss and does not invent a number", () => {
    const report = gradeOralExam(
      [
        {
          prompt: "Yüzde verim kaçtır?",
          learningObjective: "Yüzde verim",
          expectedPoints: ["verim %80"],
          sourceFile: "kimya-notu.pdf",
          sourcePage: "s.12",
        },
      ],
      { "0": "Bilmiyorum" },
      chemistrySource,
    );
    expect(isDontKnow("Bilmiyorum")).toBe(true);
    expect(report.pct).toBe(0);
    expect(report.items[0]?.dontKnow).toBe(true);
    expect(report.items[0]?.missing).toEqual(["verim %80"]);
    expect(report.items[0]?.modelAnswer).toContain("%80");
    expect(report.items[0]?.modelAnswer).not.toContain("%90");
    expect(dontKnowNote()).toMatch(/Bilmediğini kaydettim/);
  });

  it("caps a numeric answer that is not in the material", () => {
    const report = gradeOralExam(
      [
        {
          prompt: "Yüzde verim kaçtır?",
          learningObjective: "Yüzde verim",
          expectedPoints: ["verim %80"],
          sourceFile: "kimya-notu.pdf",
          sourcePage: "s.12",
        },
      ],
      { "0": "Verim %90 olur." },
      chemistrySource,
    );
    expect(report.items[0]?.numericIssue).toMatch(/90/);
    expect(report.items[0]?.ratio).toBeLessThan(1);
    expect(report.weaknesses.length + report.strengths.length).toBeGreaterThan(0);
  });

  it("drops an expected point whose number is not in the source", () => {
    const report = gradeOralExam(
      [
        {
          prompt: "Verim nedir?",
          expectedPoints: ["verim %80", "kaynakta olmayan %41"],
          sourceFile: "kimya-notu.pdf",
          sourcePage: "s.1",
        },
      ],
      { "0": "" },
      chemistrySource,
    );
    expect(report.items[0]?.modelAnswer).toContain("%80");
    expect(report.items[0]?.modelAnswer).not.toContain("%41");
  });

  it("repairs a model equation and rejects a wrong arithmetic claim", () => {
    const report = gradeOralExam(
      [
        {
          prompt: "İki ile ikiyi topla.",
          learningObjective: "Toplama",
          expectedPoints: ["2 + 2 = 5", "mol katsayı oranına bakılarak bulunur"],
        },
      ],
      { "0": "2 + 2 = 5 ve mol katsayı oranına bakılarak bulunur." },
      "Toplam 2 + 2 = 4. Mol sayısı stokiyometrik katsayıya bölünür.",
    );
    expect(report.items[0]?.modelAnswer).toContain("2 + 2 = 4");
    expect(report.items[0]?.modelAnswer).not.toContain("= 5");
    expect(report.items[0]?.ratio).toBe(0);
    expect(report.items[0]?.numericIssue).toMatch(/5|hesap/i);
  });

  it("cites the corpus passage when the question has no stamped file", () => {
    const report = gradeOralExam(
      [
        {
          prompt: "İrade sakatlığı halleri nelerdir?",
          expectedPoints: ["hata, hile ve ikrah"],
        },
      ],
      { "0": "Hata, hile ve ikrah." },
      lawSource,
      [
        {
          documentName: "anayasa.pptx",
          pageNumber: 2,
          slide: true,
          content: "Yasama organı meclistir.",
        },
        {
          documentName: "borclar.pdf",
          pageNumber: 9,
          content: "İrade sakatlığı hata, hile ve ikrahtır.",
        },
      ],
    );
    expect(report.items[0]?.citation).toBe("borclar.pdf · s.9");
  });

  it("asks one follow-up and hides the hint unless the teacher is helpful", () => {
    const partial = visibleProbe({
      answer: "18",
      probeKind: "unit",
      persona: "strict",
      alreadyProbed: false,
      hint: "Mol kütlesini düşün.",
    });
    expect(partial?.question).toBe("Birimi ne?");
    expect(partial?.hint).toBeNull();
    const helped = visibleProbe({
      answer: "18",
      probeKind: "unit",
      persona: "helpful",
      alreadyProbed: false,
      hint: "Mol kütlesini düşün.",
    });
    expect(helped?.hint).toBe("Mol kütlesini düşün.");
    expect(
      visibleProbe({
        answer: "18 gram",
        probeKind: "unit",
        persona: "helpful",
        alreadyProbed: true,
        hint: "Mol kütlesini düşün.",
      }),
    ).toBeNull();
    expect(
      visibleProbe({
        answer: "Bilmiyorum",
        probeKind: "why",
        persona: "harsh",
        alreadyProbed: false,
      }),
    ).toBeNull();
    const challenge = visibleProbe({
      answer: "enzim",
      probeKind: "detail",
      persona: "challenger",
      alreadyProbed: false,
      hint: "Aktif bölgeyi düşün.",
    });
    expect(challenge?.question).toMatch(/Emin misin/);
    expect(challenge?.hint).toBeNull();
  });

  it("weights the syllabus without dropping a less important topic", () => {
    const chemistry = syllabusWeightLine([
      { title: "Stokiyometri", emphasis: "core" },
      { title: "Gazlar", emphasis: "skim" },
    ]);
    const law = syllabusWeightLine([
      { title: "Borçlar Hukuku", emphasis: "core" },
      { title: "Anayasa", emphasis: "support" },
    ]);
    expect(chemistry.indexOf("Stokiyometri")).toBeLessThan(chemistry.indexOf("Gazlar"));
    expect(chemistry).toMatch(/eleme/);
    expect(chemistry).toMatch(/olmayan konu/);
    expect(law).toContain("Borçlar Hukuku");
    expect(law).toContain("Anayasa");
  });

  it("gives full marks to a correct typed calculation and never prints a score label", () => {
    const report = gradeOralExam(
      [
        {
          prompt: "88 gram karbondioksit kaç moldür?",
          learningObjective: "Mol hesabı",
          expectedPoints: ["Tam 2"],
          sourceFile: "foto-1.jpg",
          sourcePage: "s.1",
        },
        {
          prompt: "1 mol su kaç gramdır?",
          expectedPoints: ["Tam 2", "2 puan"],
        },
      ],
      {
        "0": "n = m/M = 88 g / 44 g·mol⁻¹ = 2 mol CO₂",
        "1": "M = 2×1 + 16 = 18 g/mol, yani 1 mol H₂O 18 g",
      },
      "Mol kütlesi CO₂ için 44 g/mol, H₂O için 18 g/mol.",
    );
    expect(report.pct).toBe(100);
    expect(report.fullCount).toBe(2);
    expect(report.items.every((item) => item.verdict === "dogru")).toBe(true);
    for (const item of report.items) {
      const review = oralReviewItemFromGrade(item);
      expect(review.solution).not.toMatch(/Tam 2/);
      expect(review.solution.length).toBeGreaterThan(8);
      expect(review.missing ?? "").not.toMatch(/Tam 2/);
    }
  });

  // 29 Ekim 2026: kod puan düşürmez — yarım örnek tavanı kalktı; doğru eşitlik tam puan kalır.
  it("does not cap a hollow announced example any more and still credits a finished equality", () => {
    const hollow = gradeOralExam(
      [{ prompt: "İki artı iki kaç eder?", expectedPoints: ["Tam 2"] }],
      { "0": "Örnek: 2 + 2 = 4." },
      "Toplama işlemi kaynakta anlatılır.",
    );
    expect(hollow.items[0]?.ratio).toBe(1);
    expect(hollow.items[0]?.verdict).toBe("dogru");
    expect(hollow.items[0]?.gap).toBe("");
    const finished = gradeOralExam(
      [{ prompt: "0,25 mol kaç gramdır?", expectedPoints: ["Tam 2"] }],
      { "0": "m = n × M = 0,25 mol × 98 g/mol = 24,5 g." },
      "Mol kütlesi 98 g/mol.",
    );
    expect(finished.pct).toBe(100);
    expect(finished.items[0]?.gap).toBe("");
  });

  it("does not publish a model answer that fails the fluency gate", () => {
    const report = gradeOralExam(
      [
        {
          prompt: "Mol hesabı neye bağlanır?",
          expectedPoints: ["Mol hesabında kullanılan kütle ve verilen miktar arasındaki bağlantı yalnızca sayı."],
        },
      ],
      { "0": "" },
      "Mol hesabı anlatılır.",
    );
    expect(report.items[0]?.modelAnswer).not.toMatch(/yalnızca sayı/);
    expect(fluencyIssues(report.items[0]?.modelAnswer ?? "")).toEqual([]);
  });

  it("explains a wrong arithmetic answer instead of repeating a rubric label", () => {
    const report = gradeOralExam(
      [
        {
          prompt: "Dört artı bir kaç eder?",
          learningObjective: "Toplama",
          expectedPoints: ["Tam 2"],
        },
      ],
      { "0": "4 + 1 = 6" },
      "Toplama işlemi kaynakta anlatılır.",
    );
    const item = report.items[0];
    expect(item?.ratio).toBe(0);
    expect(item?.verdict).toBe("yanlis");
    expect(item?.gap || item?.modelAnswer || item?.numericIssue).toMatch(/6|5/);
    const review = oralReviewItemFromGrade(item!);
    expect(review.solution).not.toMatch(/Tam 2/);
    expect(review.solution).toMatch(/5|hesap|6/);
  });

  it("does not render a garbled review string", () => {
    const shown = presentOralReview({
      question: "Soru 2",
      answer: "88 g / 44 = 2",
      solution: "Tam 2 Hatanız şuradaydı: Tam 2",
      missing: "Tam 2",
      citation: "foto-1.jpg · s.1",
      scoreLabel: "%0 puan",
    });
    expect(shown.solution).toBe("Bu cevap için ayrıntılı inceleme kurulamadı.");
    expect(shown.solution).not.toMatch(/Tam 2/);
    expect(shown.missing).toBeUndefined();
    expect(shown.citation).toBeNull();
  });

  it("asks the helpful teacher once when the answer skips the step", () => {
    const hedge = visibleProbe({
      answer: "Mol oranını ayrıca hesaplamadım; bu adımı boş bıraktım ve sonra döneceğim.",
      question: "Hangisi sınırlayıcı bileşendir?",
      probeKind: "detail",
      persona: "helpful",
      alreadyProbed: false,
      hint: "Katsayıya böl.",
    });
    expect(hedge?.question).toBe("Eksik kalan adımı da yazar mısın?");
    expect(hedge?.hint).toBe("Katsayıya böl.");
    const complete = visibleProbe({
      answer: "n = m/M = 88 g / 44 g·mol⁻¹ = 2 mol CO₂",
      question: "88 gram karbondioksit kaç moldür?",
      probeKind: "detail",
      persona: "helpful",
      alreadyProbed: false,
      hint: "Mol kütlesi 44.",
    });
    expect(complete).toBeNull();
    expect(
      visibleProbe({
        answer: "Mol oranını ayrıca hesaplamadım",
        question: "Hangisi sınırlayıcı bileşendir?",
        probeKind: "detail",
        persona: "strict",
        alreadyProbed: false,
        hint: "Katsayıya böl.",
      })?.hint,
    ).toBeNull();
  });

  it("files only a real miss under the topic that was tested", () => {
    const report = gradeOralExam(
      [
        {
          prompt: "88 gram karbondioksit kaç moldür?",
          expectedPoints: ["Tam 2"],
        },
        {
          prompt: "İrade sakatlığı halleri nelerdir?",
          learningObjective: "İrade sakatlığı",
          expectedPoints: ["hata, hile ve ikrah"],
        },
      ],
      {
        "0": "n = m/M = 88 g / 44 g·mol⁻¹ = 2 mol CO₂",
        "1": "Yalnızca hata.",
      },
      `${chemistrySource}\n${lawSource}`,
    );
    const drafts = extractMisconceptions({
      kind: "oral",
      topicLabel: "Mol kavramı ve Avogadro sayısı",
      payload: {
        type: "oral",
        testedTopic: "Stokiyometri: sınırlayıcı bileşen ve verim",
        questions: [
          { prompt: "88 gram karbondioksit kaç moldür?", expectedPoints: ["Tam 2"] },
          {
            prompt: "İrade sakatlığı halleri nelerdir?",
            expectedPoints: ["hata, hile ve ikrah"],
          },
        ],
        gradeMeta: report,
      },
      answers: {
        "0": "n = m/M = 88 g / 44 g·mol⁻¹ = 2 mol CO₂",
        "1": "Yalnızca hata.",
      },
    });
    expect(drafts.some((draft) => draft.claim.includes("88"))).toBe(false);
    expect(drafts).toHaveLength(1);
    expect(drafts[0]?.topicLabel).toBe("Stokiyometri: sınırlayıcı bileşen ve verim");
    expect(drafts[0]?.wrongType).toBe("oral_miss");
  });

  it("writes a misconception draft the review queue can store", () => {
    const drafts = extractMisconceptions({
      kind: "oral",
      topicLabel: "İrade sakatlığı",
      payload: {
        type: "oral",
        questions: [
          {
            prompt: "İrade sakatlığı halleri nelerdir?",
            learningObjective: "İrade sakatlığı",
            expectedPoints: ["hata, hile ve ikrah"],
          },
        ],
      },
      answers: { "0": "Yalnızca hata." },
    });
    expect(drafts[0]?.sourceKind).toBe("oral");
    expect(drafts[0]?.wrongType).toBe("oral_miss");
    expect(drafts[0]?.corrected).toMatch(/hile/);
    expect(drafts[0]?.topicLabel).toBe("İrade sakatlığı");
  });
});

// 3 Aralık 2026 (Merkezi Kredi): yol sıralı. Öğrenci etkin adımı "Aç" ya da "Atla (0 Kredi)" ile geçer;
// ilerideki adım kilitli kalır (27 Ekim'in "öğrenci kendi kilitli düğümünü açar" kuralı bilerek değişti).
// Gizli düğüm kapalı kalır. Açılmış, biten ve atlanan adım her zaman yeniden açılır.
describe("study path opens in order", () => {
  it("opens only the active step among locked ones; done, skipped and ready steps stay open; hidden stays closed", () => {
    expect(studyNodeOpenable("locked", "n2", "n2")).toBe(true);
    expect(studyNodeOpenable("locked", "n2", "n3")).toBe(false);
    expect(studyNodeOpenable("locked")).toBe(false);
    expect(studyNodeOpenable("ready")).toBe(true);
    expect(studyNodeOpenable("done")).toBe(true);
    expect(studyNodeOpenable("skipped")).toBe(true);
    expect(studyNodeOpenable("hidden")).toBe(false);
    expect(studyNodeAria("locked")).toBe("kilitli");
    expect(studyNodeAria("skipped")).toBe("atlandı");
    expect(mayOpenPathStep({ id: "n3", status: "locked" }, "n2")).toBe(false);
    expect(pathStepAccess({ id: "n2", status: "locked" }, "n2")).toBe("active");
  });

  it("the node route and the page share the same sequential gate; no student unlock, no prefetch", () => {
    const route = readSource("src/app/api/learning/exam-prep/node/route.ts");
    expect(route).not.toContain('"choose"');
    expect(route).not.toContain("nodeNeedsStudentUnlock");
    expect(route).not.toContain("studentMayStartNode");
    // Tek istisna (10 Aralık 2026, T-2): sunucunun imzalı ilk ders önden yazımı kilidi açmaz, yalnız yazar.
    expect(route).toContain('if (node.status === "locked" && action !== "skip" && !prefetch) {');
    expect(route).toContain("const prefetch = options.prefetch === true;");
    expect(route).toContain("const activeId = await activePathNodeId(service, prepId);");
    expect(route).toContain('return errorResponse(403, "node_locked");');
    const page = readSource("src/app/deneme-sinavlari/[prepId]/dugum/[nodeId]/page.tsx");
    expect(page).toContain("mayOpenPathStep");
    expect(page).toContain("activePathNodeId");
    expect(page).not.toContain("studentMayStartNode");
    expect(page).toContain("redirect(examPrepLockedHref(prepId, nodeId))");
  });

  it("keeps grading and misconception tracking on the node route", () => {
    const route = readSource("src/app/api/learning/exam-prep/node/route.ts");
    expect(route).toContain("gradeOralExam");
    expect(route).toContain("loadPrepChatGrounding");
    expect(route).toContain("rememberMisconceptions");
    expect(route).not.toContain("needsQuantModelCheck");
  });
});
