import { describe, expect, it, vi } from "vitest";
import type { QuizQuestion } from "@/lib/learning/exam-quiz";
import { teacherQuizLoop } from "@/lib/learning/teacher-quiz-run";
import { examReviewDigest, reviewExamChoices } from "@/lib/learning/mock-exam/independent-review";
import { insertMockExamQuestions, mockQuestionRows } from "@/lib/learning/mock-exam/create";
import { reviewedPoolChoice } from "@/lib/learning/mock-exam/pool-exam";
import { poolChoiceDigest } from "@/lib/content-pool/verified-choice";
import type { MockExamQuestionDraft } from "@/lib/learning/mock-exam/types";
import { QUIZ_SANITY_TIMEOUT_MS } from "@/lib/learning/quiz-sanity";

vi.mock("server-only", () => ({}));

const prime: QuizQuestion = {
  text: "Aşağıdaki doğal sayılardan hangisi bir asal sayıdır?",
  options: ["2", "3", "4", "6", "8"], correct: ["2"], multi: false,
  explanation: "2 sayısının tam olarak iki pozitif böleni vardır.",
};

const solow: QuizQuestion = {
  text: "Solow büyüme modeline göre aşağıdaki ifadelerden hangisi doğrudur?",
  options: [
    "Sürekli büyüme hızını artıran unsur teknolojik ilerlemedir.",
    "Tasarruf oranındaki artış uzun dönem gelir düzeyini düşürür.",
    "Tasarruf oranındaki artış sürekli büyüme hızını tek başına artırır.",
    "Nüfus artışı, teknolojik ilerleme olmadan sürekli büyüme hızını yükseltir.",
    "Tasarruf oranındaki artış uzun dönem gelir düzeyini yükseltir.",
  ],
  correct: ["Sürekli büyüme hızını artıran unsur teknolojik ilerlemedir."], multi: false,
  explanation: "Yazarın gerekçesi anahtarı ele vermemeli.",
};

function draft(q: QuizQuestion): MockExamQuestionDraft {
  return {
    type: "mcq", text: q.text, options: q.options, correctAnswers: q.correct, explanation: q.explanation ?? "",
    optionWhy: q.optionWhy ?? [], points: 4, topicId: "t", topicLabel: "Konu", difficulty: "medium",
    rubric: [], modelAnswer: "", source: { documentId: null, page: null, label: "Not" }, examReview: q.examReview,
  };
}

const reviewed = (q: QuizQuestion) => draft({ ...q, examReview: examReviewDigest(q, q.correct[0]) });
const unique = { ...prime, options: ["2", "9", "4", "6", "8"] };
const check = (result: unknown) => reviewExamChoices(async () => result, { topic: "İktisat", source: "", questions: [solow] });

describe("Deneme bağımsız çözümü", () => {
  it.each(["Soru 1. ", "12) ", "Alıştırma 3: ", "2. Soru: ", "7 – "])("numaralandırma çift doğruyu gizlemez (%s)", async prefix => {
    const conflict = { ...prime, text: prefix + prime.text };
    const conditional = { ...prime, text: prefix + "Aşağıdaki sayılardan hangisi çift asal sayıdır?" };
    const issues = await reviewExamChoices(async () => ({ rows: [
      { index: 0, verdicts: "10000" }, { index: 1, verdicts: "10000" },
    ] }), { topic: "Sayılar", source: "", questions: [conflict, conditional] });
    expect(issues.map(issue => issue.question)).toEqual([0]);
    expect(mockQuestionRows("e", [reviewed(conflict), reviewed(conditional)]).map(row => row.question_text)).toEqual([conditional.text]);
  });

  it("tek anahtarlı iki asal sayıyı çözücü de kaçırsa yazmaz, koşullu ve olumsuz köklere genellemez", async () => {
    const conflict = reviewed(prime);
    const conditional = reviewed({ ...prime, text: "Aşağıdaki sayılardan hangisi çift asal sayıdır?" });
    const negative = reviewed({ ...prime, text: "Hangisi asal değildir?", options: ["2", "3", "4", "5", "7"], correct: ["4"], explanation: "Dördün üç pozitif böleni vardır." });
    expect(mockQuestionRows("e", [conflict, conditional, reviewed(unique), negative]).map(r => r.correct_answer)).toEqual(["2", "2", "4"]);
    expect(await reviewExamChoices(async () => ({ rows: [{ index: 0, verdicts: "10000" }] }), {
      topic: "Sayılar", source: "", questions: [prime],
    })).toHaveLength(1);
  });

  it("tekil köklü Solow sorusunun iki savunulabilir yanıtını eler, anahtarı çözücüye göndermez", async () => {
    const ask = vi.fn().mockResolvedValue({ rows: [{ index: 0, verdicts: "10001" }] });
    const issues = await reviewExamChoices(ask, { topic: "İktisat", source: "", questions: [solow] });
    expect(JSON.parse(ask.mock.calls[0][1]).rows).toEqual([{ index: 0, text: solow.text, options: solow.options }]);
    expect(issues).toHaveLength(1);
    expect(mockQuestionRows("e", [draft(solow)])).toEqual([]);
  });

  it("çelişki, belirsizlik, eksik satır, eksik şık ve yinelenen sıra kabul edilmez", async () => {
    for (const verdicts of ["00000", "01000", "100?0", "1000", "100000", "1", ["1", "0", "0", "0", "0"], null]) {
      expect(await check({ rows: [{ index: 0, verdicts }] })).toHaveLength(1);
    }
    const row = { index: 0, verdicts: "10000" };
    expect(await check({ rows: [row, row] })).toHaveLength(1);
    expect(await check({ rows: [] })).toHaveLength(1);
    expect(await check(null)).toHaveLength(1);
  });

  it("çağrı hatası ve zaman aşımında soru onaylanmaz", async () => {
    const input = { topic: "İktisat", source: "", questions: [solow] };
    expect(await reviewExamChoices(async () => { throw new Error("offline"); }, input)).toHaveLength(1);
    vi.useFakeTimers();
    try {
      const pending = reviewExamChoices(() => new Promise(() => {}), input);
      await vi.advanceTimersByTimeAsync(QUIZ_SANITY_TIMEOUT_MS);
      expect(await pending).toHaveLength(1);
    } finally { vi.useRealTimers(); }
  });

  it("gerçek üretim döngüsünde tek doğrulama çağrısı yapar, karıştırma denetim kaydını bozmaz", async () => {
    const q = {
      text: "Kurucu unsuru eksik işlem hangi durumdadır?",
      options: ["Yokluk", "Mutlak butlan", "Nispi butlan", "Tek taraflı bağlamazlık"],
      correct: "Yokluk", multi: false,
      explanation: "Kurucu unsur eksikse işlem hiç doğmamıştır.",
      optionWhy: [
        "Kurucu unsur eksik olduğu için işlem hiç doğmamıştır.",
        "Mutlak butlanda işlem doğmuş ama kesin geçersizdir.",
        "Nispi butlan irade sakatlığında iptal hakkı verir.",
        "Tek taraflı bağlamazlıkta işlem onaya kadar askıdadır.",
      ],
      misconceptionTag: "yokluk-butlan karışıklığı",
      learningObjective: "Kurucu unsur eksikliğini yoklukla eşleştirir.",
    };
    const input = { topicLabel: "Hükümsüzlük", prepTitle: "KPSS", pages: [], count: 1, rephrase: true, optionCount: 4 as const };
    for (const verdicts of ["1000", "1010"]) {
      const ask = vi.fn().mockResolvedValueOnce({ questions: [q] }).mockResolvedValueOnce({ rows: [{ index: 0, verdicts }] });
      const result = await teacherQuizLoop(ask, input);
      expect(ask.mock.calls.map(call => call[2])).toEqual(["draft", "verify"]);
      expect(result.questions, JSON.stringify(result.rejected)).toHaveLength(verdicts === "1000" ? 1 : 0);
      if (result.questions.length) {
        expect(mockQuestionRows("e", result.questions.map(draft))).toHaveLength(1);
        expect(mockQuestionRows("e", result.questions.map(draft))[0]).not.toHaveProperty("examReview");
      }
    }
  });

  it("bankada doğrulama kaydı olmayan, çoğul yönergeli veya çifte doğru olan adayı almaz", () => {
    const item = { id: "i", unit_id: "u", outcome_id: "o", difficulty: null, stem: unique.text,
      choices: unique.options, answer: 0, explanation: unique.explanation!, qa: { verified_by: "test" } };
    expect(reviewedPoolChoice(item)).toBe(true);
    expect(reviewedPoolChoice({ ...item, qa: null })).toBe(false);
    expect(reviewedPoolChoice({ ...item, choices: prime.options })).toBe(false);
    expect(reviewedPoolChoice({ ...item, stem: "Soru 6: " + item.stem, choices: prime.options })).toBe(false);
    expect(reviewedPoolChoice({ ...item, stem: "Aşağıdakilerden hangileri asal sayıdır?" })).toBe(false);
    const checked = { ...item, qa: { ...item.qa, verified_content_sha256: poolChoiceDigest(item) } };
    expect(reviewedPoolChoice(checked)).toBe(true);
    expect(reviewedPoolChoice({ ...checked, stem: "Soru 7: " + item.stem })).toBe(false);
    expect(reviewedPoolChoice({ ...checked, explanation: "2 asaldır." })).toBe(false);
    expect(reviewedPoolChoice({ ...checked, choices: ["2", "9", "4", "6", "10"] })).toBe(false);
    expect(reviewedPoolChoice({ ...checked, qa: { ...checked.qa, verified_content_sha256: null } })).toBe(false);
  });

  it("20 adaydan iki doğrulama eksikse 18 soru yazmaz, doğrulanmış yedeklerle tam 20 yazar", async () => {
    const items = Array.from({ length: 20 }, (_, index) => reviewed({ ...unique, text: `Alıştırma ${index}. ${unique.text}` }));
    const insert = vi.fn(async (rows: unknown[]) => ({ error: null, count: rows.length }));
    const service = { from: () => ({ insert }) };
    const stale = { ...items[0], explanation: "Sonradan değişmiş açıklama." };
    const missing = { ...items[1], examReview: undefined };
    expect(await insertMockExamQuestions(service as never, "e", [stale, missing, ...items.slice(2)])).toBe(false);
    expect(insert).not.toHaveBeenCalled();
    expect(await insertMockExamQuestions(service as never, "e", items)).toBe(true);
    expect(insert).toHaveBeenCalledTimes(1);
    expect(insert.mock.calls[0][0]).toHaveLength(20);
  });
});

it.each([
  "Hangisi söylenemez?", "Hangisi yer almaz?", "Hangisi bulunmaz?", "Hangisi hariç diğerleri doğrudur?",
  "Aşağıdakilerden hangisi yanlıştır?", "Yanlış olan hangisidir?", "Hangisi hatalıdır?",
  "Hangisi doğru DEĞİLDİR?", "Aşağıdaki ifadelerden hangisi SÖYLENEMEZ?",
])(
  "K042 · bağımsız incelemeden sonra olumsuz kökün doğru önermeleri ikinci anahtar sayılmaz · %s", text => {
    const q = { ...unique, text, explanation: "İlk seçenek kapsam dışındadır.",
      optionWhy: ["Kapsam dışı.", "Doğru.", "Doğru.", "Doğru.", "Doğru."] };
    expect(mockQuestionRows("e", [reviewed(q)])).toHaveLength(1);
    expect(mockQuestionRows("e", [reviewed({ ...q, text: "Hangisi yer alır?" })])).toHaveLength(0);
    expect(mockQuestionRows("e", [draft(q)])).toHaveLength(0);
  });

it.each([
  "Öğrenci ilk hesabı yanlış yaptı. Aşağıdakilerden hangisi doğrudur?",
  "Hatalı ölçüm tekrarlanıyor. Bu verilere göre hangisi söylenebilir?",
  "Kırmızı değil mavi kart seçildi. Hangisi yer alır?",
  "Yanlış birim kullanımını önlemek için hangisi doğrudur?",
])("K042 · olumlu soru kökünde bağlamdaki olumsuzluk çift doğruyu gizlemez · %s", text => {
  const q = { ...unique, text, explanation: "İlk seçeneği kullanırız.",
    optionWhy: ["Doğru.", "Doğru.", "Bu sonuç uymaz.", "Veriye aykırı.", "İlgisiz."] };
  expect(mockQuestionRows("e", [reviewed(q)])).toHaveLength(0);
});

it("K042 · oranı anahtarı görmeden çözer, eşdeğer iki yanıtı ve belirsiz çeldiriciyi yayımlamaz", async () => {
  const a: QuizQuestion = {
    text: "Altı kırmızı ve dokuz mavi pul var. Kırmızıların mavilere oranı kaçtır?",
    options: ["2:3", "3:2", "2:5", "3:5"], correct: ["2:3"], multi: false,
  };
  const questions = [a, { ...a, options: ["2:3", "3:2", "4:6", "3:5"] },
    { ...a, correct: ["3:2"] }, { ...a, options: ["2:3", "3:2", "2:5", "bir masa"] }];
  const issues = await reviewExamChoices(async (_system, prompt) => {
    const rows: { index: number; options: string[] }[] = JSON.parse(prompt).rows;
    expect(rows.every(row => !("correct" in row) && !("explanation" in row))).toBe(true);
    return { rows: rows.map(({ index, options }) => ({ index, verdicts: options.map(option => {
      const m = /^(\d+):(\d+)$/.exec(option);
      if (!m || !Number(m[2])) return "?";
      return Number(m[1]) * 9 === Number(m[2]) * 6 ? "1" : "0";
    }).join("") })) };
  }, { topic: "Oran", source: "İlk grubu ikinci gruba böl.", questions });
  expect(issues.map(issue => issue.question)).toEqual([1, 2, 3]);
});

it("K042 · biyolojide bağımsız çözümün reddettiği bilimsel hata ve belirsiz seçenek yayına ulaşmaz", async () => {
  const sample: QuizQuestion = {
    text: "Fotosentezde bitkinin enerji kaynağı hangisidir?",
    options: ["Su", "Işık", "Oksijen", "Karbondioksit"], correct: ["Işık"], multi: false,
  };
  const issues = await reviewExamChoices(async () => ({ rows: [
    { index: 0, verdicts: "0100" }, { index: 1, verdicts: "0100" }, { index: 2, verdicts: "010?" },
  ] }), {
    topic: "Fotosentez", source: "Işık enerji sağlar.",
    questions: [sample, { ...sample, correct: ["Su"] }, { ...sample, options: ["Su", "Işık", "Oksijen", "Diğeri"] }],
  });
  expect(issues.map(issue => issue.question)).toEqual([1, 2]);
});
