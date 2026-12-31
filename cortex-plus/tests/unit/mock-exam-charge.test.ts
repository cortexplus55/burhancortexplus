import { examReviewDigest, reviewExamChoices } from "@/lib/learning/mock-exam/independent-review";
import { beforeEach, describe, expect, it, vi } from "vitest";

/*
  Yazılı deneme tek ücret, bütün konular (17 Ekim 2026, canlıda bulundu).

  Pediatri'de (16 konu) 10 soruluk kâğıt denemesi "Planlanan 10 sorudan 1'i hazırlandı"
  ile açıldı. Deneme her konu için ayrı öğretmen üretimi başlatıyor ve hepsine aynı
  ödeme anahtarını veriyordu; kredi sistemi anahtarı yalnız ilk işe veriyor, ötekiler
  "işlem sürüyor / bitti" ile boş dönüyordu. Hata 2 Ekim'de deneme öğretmen motoruna
  geçtiğinden beri vardı. Şimdi kredi deneme başında bir kez ayrılır; konu üretimleri o
  ayrılışı kullanır. Söz verilen sayı dolunca kesinleşir; kısa kâğıt yazılmaz, dolmazsa iade edilir.

  Aynı denemede 10 sorunun 4'ü bozuktu: kod çoktan seçmeli soruyu şıklarını silip
  doğru/yanlış ("hangi grupta sınıflanır?" + Doğru/Yanlış), sayısal ve açık uçlu yapıyordu.
  Karar (ürün sahibi, kıyas ürünü gibi): çoktan seçmeli + açık uçlu; açık uçlu sözlü öğretmen
  motorundan, cevabı yapay zekâ ölçüt başına alıntıyla notlar.
*/

const credits = vi.hoisted(() => {
  const claimed = new Set<string>();
  return {
    claimed,
    reserveCredits: vi.fn(async (_service: unknown, _user: string, _action: string, key: string) => {
      // Gerçek credit_claim_operation gibi: aynı anahtar ikinci kez "busy".
      if (claimed.has(key)) return { ok: false as const, reason: "operation_in_progress" as const };
      claimed.add(key);
      return { ok: true as const, reservationId: `res:${key}`, cost: 15 };
    }),
    commitCredits: vi.fn(async () => undefined),
    refundCredits: vi.fn(async () => undefined),
    recordUsage: vi.fn(async () => undefined),
  };
});

const quiz = vi.hoisted(() => ({
  fail: false,
  twoKeysOnce: false,
  reviewQuestion: false,
  /** İlk denemede boş dönen konular (canlıda Nefroloji). */
  failOnce: new Set<string>(),
  calls: [] as Array<{ topicLabel?: string; held?: string; multi?: boolean; model?: string }>,
  oral: [] as Array<{ topicLabel: string; count: number }>,
}));
/** Modelin cevabı; varsayılan "{}" (motor soru çıkaramaz, kredi yolu görünür). */
const ai = vi.hoisted(() => ({ reply: "{}", calls: 0 }));

vi.mock("server-only", () => ({}));
// Ret kodu gerçek `refusalCode`'dan: ücretsiz hesabın "Plus'ta" reddi kapıya doğru kodla gitsin.
vi.mock("@/lib/credits/service", async (importOriginal) => ({
  ...credits,
  refusalCode: (await importOriginal<typeof import("@/lib/credits/service")>()).refusalCode,
  creditShortfallExtras: (await importOriginal<typeof import("@/lib/credits/service")>()).creditShortfallExtras,
}));
vi.mock("@/lib/env", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/env")>();
  return { ...actual, env: { ...actual.env, OPENAI_API_KEY: "k", OPENAI_CONTENT_MODEL: "luna-test" } };
});
vi.mock("openai", () => ({
  default: class {
    chat = {
      completions: {
        create: async () => {
          ai.calls += 1;
          return { choices: [{ message: { content: ai.reply } }], usage: {} };
        },
      },
    };
  },
}));
vi.mock("@/lib/learning/mistake-notebook", () => ({ recordMistakes: async () => ({ ok: true, savedCount: 0, error: null }) }));
vi.mock("@/lib/learning/missed-day-reschedule", () => ({ maybeRescheduleMissedDays: async () => undefined }));
vi.mock("@/lib/streak/record-activity", () => ({ recordUserActivity: async () => undefined }));
// Öğretmen sözlü motoru: denetlenmiş açık uçlu soru, beklenen noktalar ve örnek cevap.
vi.mock("@/lib/learning/teacher-practice", () => ({
  teacherOralLoop: async (_ask: unknown, input: { topicLabel: string; count: number }) => {
    quiz.oral.push({ topicLabel: input.topicLabel, count: input.count });
    if (quiz.fail) return { items: [], rejected: [], rounds: 0 };
    return {
      items: Array.from({ length: input.count }, (_, i) => ({
        prompt: `${input.topicLabel} ${input.topicLabel.split("").reverse().join("")} açıkla ${i}`,
        rubricCriteria: [],
        expectedPoints: ["Yaş ve genel görünüm belirleyicidir", "Ateş derecesi tek başına yetmez", "Alarm bulguları acildir"],
        modelAnswer: "Yaş, genel görünüm ve alarm bulguları ateş derecesinden daha belirleyicidir.",
      })),
      rejected: [],
      rounds: 0,
    };
  },
}));
vi.mock("@/lib/learning/source-context", () => ({
  loadTopicSpanContext: async (_s: unknown, _u: string, _d: string[], label: string) => ({
    block: `[s. 3] Pediatri: ${label} konusunun kaynak metni, ayırıcı bulgular ve yaklaşım.`,
    documentName: "Pediatri.pdf",
    pagesByDocument: [{ documentId: _d.includes("revised") ? "revised" : _d[0], pages: [3] }],
  }),
  loadMergedTopicContext: async () => ({ block: "", documentName: null }),
}));
// Öğretmen test motorunun kredi davranışı: ayrılış verilmezse anahtarla kendisi ayırır.
vi.mock("@/lib/learning/exam-quiz-generate", () => ({
  generateExamQuiz: async (input: {
    service: unknown;
    userId: string;
    idempotencyKey?: string;
    heldReservationId?: string;
    count?: number;
    multi?: boolean;
    model?: string;
    topicLabel?: string;
  }) => {
    quiz.calls.push({ topicLabel: input.topicLabel, held: input.heldReservationId, multi: input.multi, model: input.model });
    if (!input.heldReservationId) {
      const claim = await credits.reserveCredits(input.service, input.userId, "PRACTICE_EXAM_GENERATE", input.idempotencyKey ?? "");
      if (!claim.ok) return { ok: false, status: 409, error: claim.reason };
    }
    if (quiz.fail) return { ok: false, status: 503, error: "generation_failed" };
    if (input.topicLabel && quiz.failOnce.delete(input.topicLabel)) return { ok: false, status: 503, error: "generation_failed" };
    if (quiz.reviewQuestion) {
      const item = {
        text: "f(x) = 2x - 3 ve g(x) = x² + 1 ise g(f(5)) kaçtır?",
        options: ["50", "49", "26", "47"], correct: ["50"], multi: false,
        explanation: "Önce f(5) = 7, ardından g(7) = 50 bulunur.",
        optionWhy: ["Önce içteki fonksiyon uygulanır.", "Bir eklenmemiş.", "İç fonksiyon atlanmış.", "Dış fonksiyon yanlış."],
      };
      const verdicts = quiz.calls.length === 1 ? "0100" : "1000";
      const issues = await reviewExamChoices(async () => ({ rows: [{ index: 0, verdicts }] }),
        { topic: "Bileşke", source: "", questions: [item] });
      return { ok: true, questions: [{ ...item, examReview: issues.length ? undefined : examReviewDigest(item, "50") }] };
    }
    const count = input.count ?? 1;
    const twoKeys = quiz.twoKeysOnce;
    quiz.twoKeysOnce = false;
    // Deneme benzer soruları eler; her konunun sorusu kendi sözcükleriyle yazılır.
    const words = `${input.topicLabel} ${input.topicLabel?.split("").reverse().join("")} vaka${quiz.calls.length}`;
    return {
      ok: true,
      questions: Array.from({ length: count }, (_, i) => ({
        text: `${words} soru${i}${quiz.calls.length}?`,
        options: [`${input.topicLabel} A`, `${input.topicLabel} B`, `${input.topicLabel} C`, `${input.topicLabel} D`],
        // Model tek seçim istendiğinde de ikinci anahtar gönderebilir.
        correct:
          (input.multi || twoKeys) && i === count - 1
            ? [`${input.topicLabel} A`, `${input.topicLabel} C`]
            : [`${input.topicLabel} ${"ABCD"[i % 4]}`],
        multi: Boolean(input.multi && i === count - 1),
        explanation: "Kaynaktaki ayırıcı bulgu bu şıkkı gösterir.",
        optionWhy: ["a", "b", "c", "d"],
      })).map(q => ({ ...q, examReview: examReviewDigest(q, q.correct[0]) })),
    };
  },
}));

import { defaultSlots } from "@/lib/learning/mock-exam/blueprint";
import { assembleMockExamQuestions, createMockExam, topUpTargets } from "@/lib/learning/mock-exam/create";
import { gradeMockExam } from "@/lib/learning/mock-exam/grade-exam";
import { parseOpenGrade } from "@/lib/learning/mock-exam/open-grade";
import { env } from "@/lib/env";
import { runTeacherQuiz } from "@/lib/learning/teacher-quiz-run";

const TOPICS = [
  "Büyüme ve Gelişme", "Yenidoğan", "Beslenme", "Solunum", "Gastroenteroloji", "Enfeksiyon",
  "Hematoloji", "Nefroloji", "Kardiyoloji", "Nöroloji", "Endokrin", "Metabolizma",
  "İmmünoloji", "Romatoloji", "Genetik", "Acil",
].map((label, i) => ({ id: `t${i}`, label, status: "ready", source_refs: [] }));

/** Zincirlenebilen sahte Supabase istemcisi; eklenen satırları tutar. */
function fakeService(extra: Record<string, unknown> = {}) {
  const inserted: Record<string, unknown[]> = {};
  const tables: Record<string, unknown> = {
    exam_preps: { id: "p1", title: "Çocuk Sağlığı ve Hastalıkları", exam_type: "", user_id: "u1", document_id: "d1" },
    exam_prep_topics: TOPICS,
    exam_prep_source_documents: [],
    document_pages: [],
    practice_exams: { id: "e1" },
    ...extra,
  };
  return {
    inserted,
    async rpc(name: string, body: { p_attempt: unknown; p_reviews: unknown }) {
      if (name !== "commit_exam_submission") return { data: null, error: null };
      (inserted.practice_exam_attempts ??= []).push(body.p_attempt);
      (inserted.practice_exam_item_reviews ??= []).push(body.p_reviews);
      return { data: "a1", error: null };
    },
    from(table: string) {
      const result = { data: tables[table] ?? null, error: null };
      // "Notlanmış kayıt var mı" sorgusu (`.not("completed_at", "is", null)`, 22 Ekim 2026): bu denemede yok.
      let filtered = false;
      const answer = () => (filtered ? { data: null, error: null } : result);
      const chain: Record<string | symbol, unknown> = new Proxy(
        {},
        {
          get(_target, prop) {
            if (prop === "then") return (ok: (v: unknown) => unknown, bad: (e: unknown) => unknown) => Promise.resolve(answer()).then(ok, bad);
            if (prop === "not") {
              return () => {
                filtered = true;
                return chain;
              };
            }
            if (prop === "insert") {
              return (rows: unknown) => {
                (inserted[table] ??= []).push(rows);
                return chain;
              };
            }
            if (prop === "maybeSingle" || prop === "single") return () => Promise.resolve(answer());
            return () => chain;
          },
        },
      );
      return chain;
    },
  };
}

beforeEach(() => {
  credits.claimed.clear();
  credits.reserveCredits.mockClear();
  credits.commitCredits.mockClear();
  credits.refundCredits.mockClear();
  credits.recordUsage.mockClear();
  quiz.fail = false;
  quiz.twoKeysOnce = false;
  quiz.reviewQuestion = false;
  quiz.calls = [];
  quiz.oral = [];
  quiz.failOnce = new Set();
  ai.reply = "{}";
  ai.calls = 0;
});

describe("yazılı deneme: tek ücret, bütün konular", () => {
  it("deneme sayfayı aldığı sürümü kaydeder, hazırlığın eski ana belgesine bağlamaz", async () => {
    const service = fakeService({
      exam_prep_topics: TOPICS.map(t => ({ ...t, source_refs: [{ documentId: "revised", pages: [3] }] })),
    });
    const result = await createMockExam({ service: service as never, userId: "u1", isPremium: true, prepId: "p1", preset: "short" });
    expect(result.ok).toBe(true);
    const rows = service.inserted.practice_exam_questions[0] as Array<{source_document_id:string; source_page:number}>;
    expect(rows.length).toBeGreaterThan(0);
    expect([...new Set(rows.map(r=>r.source_document_id))]).toEqual(["revised"]);
    expect([...new Set(rows.map(r=>r.source_page))]).toEqual([3]);
    expect(credits.commitCredits).toHaveBeenCalledTimes(1);
  });

  it("16 konulu hazırlıkta kısa deneme planlanan bütün sorularla çıkar; kredi bir kez ayrılır ve kesinleşir", async () => {
    const service = fakeService();
    const result = await createMockExam({ service: service as never, userId: "u1", isPremium: true, prepId: "p1", preset: "short" });
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.planned).toBeGreaterThanOrEqual(10);
    expect(result.ready).toBe(result.planned);
    expect(result.note).toBeNull();
    const allocated = result.blueprint.allocation.filter((row) => row.count > 0).length;
    const topicsAsked = new Set([...quiz.calls.map((call) => call.topicLabel), ...quiz.oral.map((call) => call.topicLabel)]);
    expect(topicsAsked.size).toBe(allocated);
    expect(allocated).toBeGreaterThan(1);

    // Çoktan seçmeli + açık uçlu; açık uçlu sözlü motorundan, beklenen noktalar rubrik olur.
    const saved = service.inserted.practice_exam_questions?.[0] as Array<{ question_type: string; options: unknown; rubric: Array<{ criterion: string; points: number }> | null; model_answer: string | null; points: number }>;
    expect(new Set(saved.map((row) => row.question_type))).toEqual(new Set(["mcq", "open"]));
    expect(saved.filter((row) => row.question_type === "mcq")).toHaveLength(result.planned - Math.max(1, Math.round(result.planned * 0.2)));
    for (const row of saved.filter((question) => question.question_type === "mcq")) {
      expect((row as { correct_answers?: string[] }).correct_answers).toHaveLength(1);
    }
    const open = saved.filter((row) => row.question_type === "open");
    expect(open.length).toBe(quiz.oral.reduce((sum, call) => sum + call.count, 0));
    expect(open[0]?.options).toBeNull();
    expect(open[0]?.rubric?.map((row) => row.criterion)).toEqual(["Yaş ve genel görünüm belirleyicidir", "Ateş derecesi tek başına yetmez", "Alarm bulguları acildir"]);
    expect(open[0]?.rubric?.reduce((sum, row) => sum + row.points, 0)).toBe(open[0]?.points);
    expect(open[0]?.model_answer).toContain("alarm bulguları");
    expect(quiz.calls.every((call) => !call.multi)).toBe(true);

    expect(credits.reserveCredits).toHaveBeenCalledTimes(1);
    const reservationId = `res:${String(credits.reserveCredits.mock.calls[0]?.[3])}`;
    expect(quiz.calls.every((call) => call.held === reservationId)).toBe(true);
    expect(credits.commitCredits).toHaveBeenCalledTimes(1);
    expect(credits.commitCredits).toHaveBeenCalledWith(service, reservationId);
    expect(credits.refundCredits).not.toHaveBeenCalled();
    expect((service.inserted.practice_exam_questions?.[0] as unknown[]).length).toBe(result.planned);
  });

  it("hiç soru çıkmazsa deneme yazılmaz, kredi iade", async () => {
    quiz.fail = true;
    const service = fakeService();
    const result = await createMockExam({ service: service as never, userId: "u1", isPremium: true, prepId: "p1", preset: "short" });
    expect(result).toEqual({ ok: false, status: 500, error: "generation_failed" });
    expect(credits.refundCredits).toHaveBeenCalledTimes(1);
    expect(credits.commitCredits).not.toHaveBeenCalled();
    expect(service.inserted.practice_exams).toBeUndefined();
  });

  it("kredi yetmezse 402, hiçbir konu üretilmez", async () => {
    credits.reserveCredits.mockResolvedValueOnce({ ok: false, reason: "insufficient_credits" } as never);
    const result = await createMockExam({ service: fakeService() as never, userId: "u1", isPremium: false, prepId: "p1", preset: "short" });
    // Merkezi Kredi (3 Aralık 2026): standart 402 kodu INSUFFICIENT_CREDITS; Plus kilidi yok.
    expect(result).toMatchObject({ ok: false, status: 402, error: "INSUFFICIENT_CREDITS" });
    expect(quiz.calls).toEqual([]);
  });

  it("eksik tutar 402 gövdesine taşınır", async () => {
    credits.reserveCredits.mockResolvedValueOnce({
      ok: false,
      reason: "insufficient_credits",
      required: 12,
      available: 5,
      deficit: 7,
    } as never);
    const result = await createMockExam({ service: fakeService() as never, userId: "u1", isPremium: false, prepId: "p1", preset: "short" });
    expect(result).toMatchObject({ ok: false, status: 402, error: "INSUFFICIENT_CREDITS", credit: { required: 12, available: 5, deficit: 7 } });
    expect(quiz.calls).toEqual([]);
  });
});

describe("öğretmen test motoru: ayrılmış krediyle çalışma", () => {
  const input = {
    userId: "u1",
    actionCode: "PRACTICE_EXAM_GENERATE" as const,
    idempotencyKey: "practice-exam:p1:u1:1",
    topicLabel: "Enfeksiyon",
    prepTitle: "Pediatri",
    pages: [],
    sourceBlock: "[s. 3] Pediatri: ateşli çocukta yaklaşım.",
    mode: "document" as const,
    count: 2,
    minimum: 1,
  };

  it("ayrılış verilince kendisi ayırmaz, iade etmez; kullanım o ayrılışa yazılır", async () => {
    const out = await runTeacherQuiz({} as never, { ...input, heldReservationId: "res:held" });
    expect(out.ok).toBe(false);
    expect(credits.reserveCredits).not.toHaveBeenCalled();
    expect(credits.refundCredits).not.toHaveBeenCalled();
    expect(credits.commitCredits).not.toHaveBeenCalled();
    expect(credits.recordUsage).toHaveBeenCalledWith({}, expect.objectContaining({ reservationId: "res:held" }));
  });

  it("ayrılış yoksa eskisi gibi: kendisi ayırır, soru çıkmazsa iade eder", async () => {
    const out = await runTeacherQuiz({} as never, input);
    expect(out.ok).toBe(false);
    expect(credits.reserveCredits).toHaveBeenCalledTimes(1);
    expect(credits.refundCredits).toHaveBeenCalledTimes(1);
  });
});

describe("yazılı deneme: eksik kalan konu", () => {
  it("eski çoklu taslak ve ikinci anahtar eklense de aynı rezervasyonla geçerli soru tamamlanır", async () => {
    const { id: topicId, label: topicLabel } = TOPICS[0];
    quiz.twoKeysOnce = true;
    const result = await assembleMockExamQuestions({
      service: fakeService() as never, userId: "u1", isPremium: true, prepTitle: "Deneme",
      reservationId: "res:devam", chargeKey: "key", documentId: null, topics: [TOPICS[0]],
      blueprint: {
        preset: "real", questionCount: 1, durationMinutes: 5, slots: [{ type: "multi_mcq", points: 7 }],
        allocation: [{ topicId, topicLabel, count: 1, weightPercent: null, examHeavy: false }],
        formatSummary: null, fromSyllabus: true, allowNumeric: false,
      },
      prior: [{
        type: "multi_mcq", text: "Aşağıdaki durumlardan hangileri doğrudur?",
        options: ["Bir", "İki", "Üç"], correctAnswers: ["Bir", "İki"], explanation: "İlk ikisi.",
        points: 7, topicId, topicLabel, difficulty: "medium", optionWhy: [], rubric: [], modelAnswer: "",
        source: { documentId: null, page: null, label: "Kaynak" },
      }],
    });
    expect(result.ok).toBe(true);
    expect(result.questions).toHaveLength(1);
    expect(result.questions[0]).toMatchObject({ type: "mcq", points: 7, correctAnswers: [topicLabel + " A"] });
    expect(result.questions[0].text).toContain("vaka2");
    expect(quiz.calls).toHaveLength(2);
    expect(quiz.calls.every(call => call.held === "res:devam" && call.multi === false)).toBe(true);
    expect(credits.reserveCredits).not.toHaveBeenCalled();
  });

  it.each([false, true])("8.9 · bağımsız çözüm çelişirse yedek model aynı rezervasyonla çağrılır (abone %s)", async isPremium => {
    const { id: topicId, label: topicLabel } = TOPICS[0];
    quiz.reviewQuestion = true;
    const result = await assembleMockExamQuestions({
      service: fakeService() as never, userId: "u1", isPremium, prepTitle: "Deneme",
      chargeKey: "key", reservationId: "res:ilk", documentId: null, topics: [TOPICS[0]],
      blueprint: {
        preset: "real", questionCount: 1, durationMinutes: 5, slots: [{ type: "mcq", points: 7 }],
        allocation: [{ topicId, topicLabel, count: 1, weightPercent: null, examHeavy: false }],
        formatSummary: null, fromSyllabus: true, allowNumeric: false,
      },
    });
    expect(quiz.calls.map(call => call.model)).toEqual([env.OPENAI_CONTENT_MODEL, env.OPENAI_ADVANCED_MODEL]);
    expect(quiz.calls.every(call => call.held === "res:ilk")).toBe(true);
    expect(credits.reserveCredits).not.toHaveBeenCalled();
    expect(result.questions).toHaveLength(1);
    expect(result.questions[0].text).toContain("g(f(5))");
    expect(result.questions[0].correctAnswers).toEqual(["50"]);
  });

  it("ilk turda boş dönen konu yeniden denenir; listenin ilk konusu değil", async () => {
    quiz.failOnce = new Set(["Nefroloji"]);
    const service = fakeService();
    const result = await createMockExam({ service: service as never, userId: "u1", isPremium: true, prepId: "p1", preset: "short" });
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    const allocated = result.blueprint.allocation.filter((row) => row.count > 0).map((row) => row.topicLabel);
    expect(allocated).toContain("Nefroloji");
    expect(quiz.calls.filter((call) => call.topicLabel === "Nefroloji")).toHaveLength(2);
    expect([...quiz.calls, ...quiz.oral].filter((call) => call.topicLabel === allocated[0])).toHaveLength(1);
    const saved = service.inserted.practice_exam_questions?.[0] as Array<{ topic_label: string }>;
    expect(saved.some((row) => row.topic_label === "Nefroloji")).toBe(true);
    expect(result.ready).toBe(result.planned);
    expect(credits.reserveCredits).toHaveBeenCalledTimes(1);
  });
});

describe("yazılı deneme: kıyas ürünü gibi çoktan seçmeli + açık uçlu", () => {
  it("varsayılan plan doğru/yanlış ve sayısal yer açmaz; 10 soruda 8 tek cevaplı + 2 açık uçlu", () => {
    const count = (slots: { type: string }[], type: string) => slots.filter((slot) => slot.type === type).length;
    const ten = defaultSlots(10, true);
    expect([count(ten, "mcq"), count(ten, "multi_mcq"), count(ten, "open")]).toEqual([8, 0, 2]);
    for (const n of [5, 10, 20, 40]) {
      const slots = defaultSlots(n, true);
      expect(slots).toHaveLength(n);
      expect(slots.every((slot) => ["mcq", "open"].includes(slot.type))).toBe(true);
    }
  });

  const questions = [
    {
      id: "q1",
      question_text: "Ateşli çocukta aciliyeti neye göre değerlendirirsin?",
      question_type: "open",
      options: null,
      correct_answer: null,
      correct_answers: [],
      points: 10,
      explanation: "Yaş, genel görünüm ve alarm bulguları ateş derecesinden daha belirleyicidir.",
      topic_id: "t5",
      topic_label: "Enfeksiyon",
      rubric: [
        { criterion: "Yaş ve genel görünüm belirleyicidir", points: 5 },
        { criterion: "Ateş derecesi tek başına yetmez", points: 5 },
      ],
      model_answer: "Yaş, genel görünüm ve alarm bulguları ateş derecesinden daha belirleyicidir.",
    },
    {
      id: "q2",
      question_text: "Menenjitte alarm bulgularını say.",
      question_type: "open",
      options: null,
      correct_answer: null,
      correct_answers: [],
      points: 10,
      explanation: "Ense sertliği, bilinç değişikliği, peteşi.",
      topic_id: "t5",
      topic_label: "Enfeksiyon",
      rubric: [
        { criterion: "Ense sertliği", points: 5 },
        { criterion: "Bilinç değişikliği", points: 5 },
      ],
      model_answer: "Ense sertliği, bilinç değişikliği ve peteşi.",
    },
  ];
  const answers = {
    // Ölçütlerin sözcükleri geçmiyor ama ikisini de doğru söylüyor.
    q1: "Bebeğin kaç aylık olduğuna ve ne kadar hasta göründüğüne bakarım; termometredeki sayı tek başına karar verdirmez.",
    q2: "Ateş ve öksürük olur.",
  };
  const grade = async (given = answers) => {
    const service = fakeService({
      practice_exams: { id: "e1", title: "Pediatri", user_id: "u1", deadline_at: null, blueprint: null },
      practice_exam_questions: questions,
      practice_exam_attempts: { id: "a1" },
    });
    const result = await gradeMockExam({ submission: { token: "t1", submittedAt: Date.now() }, service: service as never, userId: "u1", examId: "e1", answers: given });
    const reviews = service.inserted.practice_exam_item_reviews?.[0] as Array<{ question_id: string; verdict: string; points_earned: number }>;
    return { result, reviews: Object.fromEntries((reviews ?? []).map((row) => [row.question_id, row])) };
  };

  it("açık uçlu cevabı yapay zekâ ölçüt başına alıntıyla notlar; sözcükleri farklı doğru cevap tam puan alır", async () => {
    ai.reply = JSON.stringify({
      items: [
        {
          index: 0,
          criteria: [
            { index: 0, met: true, quote: "kaç aylık olduğuna ve ne kadar hasta göründüğüne bakarım" },
            { index: 1, met: true, quote: "termometredeki sayı tek başına karar verdirmez" },
          ],
        },
        // Uydurma alıntı: cevapta yok, puan getirmez.
        { index: 1, criteria: [{ index: 0, met: true, quote: "ense sertliği olur" }, { index: 1, met: false, quote: "" }] },
      ],
    });
    const { result, reviews } = await grade();
    expect(result.ok).toBe(true);
    expect(ai.calls).toBe(1);
    expect(reviews.q1).toMatchObject({ verdict: "dogru", points_earned: 10 });
    expect(reviews.q2).toMatchObject({ verdict: "yanlis", points_earned: 0 });
    expect(credits.recordUsage).toHaveBeenCalledWith(expect.anything(), expect.objectContaining({ actionCode: "PRACTICE_EXAM_GRADE" }));
  });

  it("yarısını karşılayan cevap kısmen, değerlendirme kesilirse eksik not kesinleşmez", async () => {
    ai.reply = JSON.stringify({
      items: [{ index: 0, criteria: [{ index: 0, met: true, quote: "ne kadar hasta göründüğüne bakarım" }, { index: 1, met: false }] }],
    });
    const partial = await grade({ ...answers, q2: "" });
    expect(partial.reviews.q1).toMatchObject({ verdict: "kismen", points_earned: 5 });

    const missing = await grade();
    expect(missing.result).toMatchObject({ ok: false, status: 503 });
    expect(missing.reviews).toEqual({});
    for (const reply of ["bozuk", JSON.stringify({items:[{index:0,criteria:[]}]}),
      JSON.stringify({items:[{index:0,criteria:[{index:0,met:true,quote:"Ense sertliği"},{index:0,met:false}]}]})]) {
      ai.reply = reply;
      const failed = await grade({q1: "", q2: "Ense sertliği"});
      expect(failed.result).toMatchObject({ok:false, status:503});
      expect(failed.reviews).toEqual({});
    }
  });

  it.each(["18/12 = 3/2 = 1,5", "3/2"])("K028 · eşdeğer iki çözüm tam puan, tek hata tek kayıp, yanıtsız soru sıfır · %s", async modelAnswer => {
    const answers = {
      a: "Oran = 18/12 = 1,5",
      b: "Oran = 3/2 = 1,5",
      c: "Oran = 18/12 = 1,4",
      d: "Bilmiyorum.",
    };
    const service = fakeService({
      practice_exams: { id: "e1", title: "Oran", user_id: "u1", deadline_at: null, blueprint: null },
      practice_exam_questions: Object.keys(answers).map(id => ({
        id, question_type: "open", question_text: "18'in 12'ye oranını işlemle göster.", points: 10,
        model_answer: modelAnswer, rubric: [
          { criterion: "İşlem", points: 6 }, { criterion: "Sonuç", points: 4 },
        ],
      })),
    });
    // Denetçi son satıra da met:true döndürse cevapsız soru puan kazanamaz.
    ai.reply = JSON.stringify({ items: Object.values(answers).map((answer, index) => ({
      index, criteria: [
        { index: 0, met: true, quote: answer.split(" = ").slice(0, 2).join(" = ") },
        { index: 1, met: index !== 2, wrong: index === 2, quote: answer.split(" = ").at(-1) },
      ],
    })) });
    const result = await gradeMockExam({
      service: service as never, userId: "u1", examId: "e1", answers,
      submission: { token: "t1", submittedAt: Date.now() },
    });
    expect(result.ok).toBe(true);
    const rows = service.inserted.practice_exam_item_reviews[0] as Array<{ question_id: string; points_earned: number; is_correct: boolean }>;
    expect(rows.map(row => [row.question_id, row.points_earned, row.is_correct])).toEqual([
      ["a", 10, true], ["b", 10, true], ["c", 6, false], ["d", 0, false],
    ]);
  });

  it("K028 · örnek yanıttaki Bilmiyorum çevirisi gerçek bir cevaptır", async () => {
    const service = fakeService({
      practice_exams: { id: "e1", title: "Dil", user_id: "u1", deadline_at: null, blueprint: null },
      practice_exam_questions: [{
        id: "a", question_type: "short_answer", question_text: "I don't know ifadesini Türkçeye çevir.",
        model_answer: "Bilmiyorum.", points: 5, rubric: [{ criterion: "Anlamı korur", points: 5 }],
      }],
    });
    ai.reply = JSON.stringify({ items: [{ index: 0, criteria: [{ index: 0, met: true, quote: "Bilmiyorum" }] }] });
    const result = await gradeMockExam({
      service: service as never, userId: "u1", examId: "e1", answers: { a: "Bilmiyorum." },
      submission: { token: "t1", submittedAt: Date.now() },
    });
    expect(result).toMatchObject({ ok: true, correct: 1 });
    expect(ai.calls).toBe(1);
  });

  it("ayrıştırıcı: bilinmeyen soru ve ölçüt dizini, alıntısız 'met' düşer", () => {
    const items = [{ question: "S", criteria: ["A", "B"], modelAnswer: "", answer: "cevap" }];
    const parsed = parseOpenGrade(
      { items: [{ index: 0, criteria: [{ index: 0, met: true, quote: "cevap" }, { index: 5, met: true, quote: "x" }, { index: 1, met: true, quote: "" }] }, { index: 3, criteria: [] }] },
      items,
    );
    expect([...parsed.keys()]).toEqual([0]);
    expect(parsed.get(0)?.quotes).toEqual([{ criterion: "A", quote: "cevap" }]);
  });
});

/*
  19 Ekim 2026, Araçlar'daki Ekonomi yazılısı: tek konu 143 sn uğraşıp 1 soru verdi, tamamlama aynı
  konuyu 132 sn daha denedi; deneme 280 sn sürdü (tavan 300).
*/
describe("yazılı deneme: eksik tamamlama", () => {
  const rows = [
    { topicLabel: "Kıtlık", count: 3 },
    { topicLabel: "Türleri", count: 3 },
    { topicLabel: "Para politikası", count: 2 },
    { topicLabel: "Miktar teorisi", count: 2 },
  ];
  it("kısmen dolan konunun eksiği kendi kotasından kapanır; dolu konuya eklenmez", () => {
    const have = new Map([["Kıtlık", 3], ["Türleri", 1], ["Para politikası", 2], ["Miktar teorisi", 2]]);
    const targets = topUpTargets(rows, have, 2);
    expect(targets).toEqual([{ row: rows[1], missing: 2 }]);
  });
  it("hiç soru vermeyen konu yine kendisi denenir", () => {
    const have = new Map([["Kıtlık", 3], ["Para politikası", 2], ["Miktar teorisi", 2]]);
    expect(topUpTargets(rows, have, 3)).toEqual([{ row: rows[1], missing: 3 }]);
  });
  it("eksik en büyük açığı kapatır; kotası dolmuş konu almaz", () => {
    const have = new Map([["Kıtlık", 1], ["Türleri", 1], ["Para politikası", 1], ["Miktar teorisi", 1]]);
    expect(topUpTargets(rows, have, 2)).toEqual([{ row: rows[0], missing: 2 }]);
  });
  it("kısa kâğıt yazılmaz; kapı söz verilen sayıyı ister", async () => {
    const { readFileSync } = await import("node:fs");
    const source = readFileSync("src/lib/learning/mock-exam/create.ts", "utf8");
    expect(source).not.toContain("minimum: 1,");
    expect(source).not.toContain("TOPUP_DEADLINE_MS");
    expect(source).not.toContain("Planlanan ");
    expect(source).toContain("assertDeliverable");
    expect(source).toContain("note: null");
  });
});

describe("etkin denemede tek doğru şık", () => {
  const exam = { id: "e1", title: "Matematik", user_id: "u1", deadline_at: null, blueprint: null };
  const valid = { id: "ok", question_text: "Mutlak değer?", options: ["|x|", "x"], question_type: "mcq", correct_answer: "|x|", points: 5 };
  const invalid = [
    { ...valid, id: "multiple", question_type: "multi_mcq", correct_answers: ["|x|", "x"] },
    { ...valid, id: "conflict", correct_answers: ["x"] },
    { ...valid, id: "two", correct_answers: ["|x|", "x"] },
    { ...valid, id: "missing", correct_answer: null },
  ];

  it("K032 · yalnız teslim edilen seçime ulaşan gerçek değişimi saklar, puan değişmez", async () => {
    const service = fakeService({
      practice_exams: { ...exam, duration_minutes: 40 },
      practice_exam_questions: [valid, { ...valid, id: "other" }],
      practice_exam_attempts: { id: "a1" },
    });
    const result = await gradeMockExam({ submission: { token: "t1", submittedAt: Date.now() },
      service: service as never, userId: "u1", examId: "e1", answers: { ok: "|x|", other: "|x|" },
      choiceHistory: { ok: [1, 0], other: [0, 1], unknown: [2, 1] }, flaggedIds: ["ok"], uncertainIds: ["ok"],
    });
    expect(result).toMatchObject({ ok: true, score: 100 });
    const attempt = service.inserted.practice_exam_attempts[0] as { analysis: string };
    expect(JSON.parse(attempt.analysis)).toMatchObject({ choiceHistory: { ok: [1, 0] }, uncertainIds: ["ok"] });
    expect(Object.keys(JSON.parse(attempt.analysis).choiceHistory)).toEqual(["ok"]);
  });

  it.each([0, 40])("K023 · yalnız öğretici çalışmanın notunu konu ölçümünden ayırır (%s dk)", async duration => {
    const service = fakeService({
      practice_exams: { ...exam, duration_minutes: duration },
      practice_exam_questions: [{ ...valid, topic_label: "Matematik" }],
      practice_exam_attempts: { id: "a1" },
    });
    const result = await gradeMockExam({ submission: { token: "t1", submittedAt: Date.now() },
      service: service as never, userId: "u1", examId: "e1", answers: { ok: "x" },
    });
    expect(result).toMatchObject({ ok: true, score: 0, wrong: 1 });
    const attempt = service.inserted.practice_exam_attempts[0] as { analysis: string };
    expect(JSON.parse(attempt.analysis).practiceOnly === true).toBe(duration === 0);
    expect(Boolean(service.inserted.weak_topics)).toBe(duration > 0);
    expect(service.inserted.practice_exam_item_reviews[0]).toEqual([expect.objectContaining({ verdict: "yanlis" })]);
  });

  it("K044 · teslim sırasında iptal edilen sorunun puanı, yanıtı, tereddüdü ve yan etkileri geri gelemez", async () => {
    const service = fakeService({
      practice_exams: exam, practice_exam_questions: [valid, { ...valid, id: "gone", topic_label: "İptal" }],
      question_void_settlements: [{ question_ref: "gone" }],
    });
    const rpc = vi.fn(service.rpc).mockImplementationOnce(async () =>
      ({ data: null, error: { code: "P0440" } }) as never);
    const result = await gradeMockExam({ submission: { token: "same", submittedAt: Date.now() },
      service: { ...service, rpc } as never, userId: "u1", examId: "e1",
      answers: { gone: "x", ok: "|x|" }, flaggedIds: ["gone"], uncertainIds: ["gone"], choiceHistory: { gone: [1] },
    });
    expect(result).toMatchObject({ ok: true, score: 100, correct: 1, wrong: 0, blank: 0 });
    expect(rpc).toHaveBeenCalledTimes(2);
    expect(rpc.mock.calls.map(c => c[1])).toMatchObject([{ p_token: "same" }, { p_token: "same" }]);
    expect(service.inserted.practice_exam_attempts).toMatchObject([{ score: 100, answers: { ok: "|x|" }, flagged_ids: [] }]);
    expect(service.inserted.practice_exam_item_reviews).toEqual([[expect.objectContaining({ question_id:"ok" })]]);
    expect(JSON.stringify(service.inserted)).not.toContain("gone");
    expect(service.inserted.weak_topics).toBeUndefined();
    expect(ai.calls).toBe(0);
  });

  it.each([true,false])("K044 · son geçerli soru teslimden önce veya teslimde iptal edilir, sıfır puan üretilmez · %s", async before => {
    const service = fakeService({
      practice_exams: exam, practice_exam_questions: [before ? { ...valid, correct_answer: null } : valid],
      question_void_settlements: [{ question_ref: "ok" }],
    });
    const rpc = vi.fn(async () => ({ data: null, error: { code: "P0440" } }));
    const result = await gradeMockExam({ submission: { token:"same", submittedAt: Date.now() },
      service: { ...service, rpc } as never, userId:"u1", examId:"e1", answers:{ ok:"x" } });
    expect(result).toEqual({ ok:false, status:409, error:"exam_voided" });
    expect(rpc).toHaveBeenCalledTimes(before ? 0 : 1);
    expect(service.inserted).toEqual({});
    expect(ai.calls).toBe(0);
  });

  it("çıkarılan soruları puandan, kaydedilen cevaplardan, işaretlerden ve incelemeden ayırır", async () => {
    const service = fakeService({
      practice_exams: exam,
      practice_exam_questions: [invalid[0], valid, ...invalid.slice(1)],
      practice_exam_attempts: { id: "a1" },
    });
    const result = await gradeMockExam({ submission: { token: "t1", submittedAt: Date.now() },
      service: service as never, userId: "u1", examId: "e1",
      answers: { multiple: ["x", "|x|"], conflict: "x", two: "x", missing: "x", ok: "|x|" },
      flaggedIds: ["multiple", "ok"],
    });
    expect(result).toMatchObject({ ok: true, score: 100, correct: 1, wrong: 0, blank: 0 });
    const attempt = service.inserted.practice_exam_attempts[0] as { answers: unknown; flagged_ids: unknown };
    expect(attempt.answers).toEqual({ ok: "|x|" });
    expect(attempt.flagged_ids).toEqual(["ok"]);
    expect(service.inserted.practice_exam_item_reviews[0]).toEqual([expect.objectContaining({ question_id: "ok", verdict: "dogru" })]);
    expect(service.inserted.weak_topics).toBeUndefined();
  });

  it("geçerli tek şıklı soruya iki işaret verilirse birini seçmez", async () => {
    const service = fakeService({ practice_exams: exam, practice_exam_questions: [valid], practice_exam_attempts: { id: "a1" } });
    const result = await gradeMockExam({ submission: { token: "t1", submittedAt: Date.now() }, service: service as never, userId: "u1", examId: "e1", answers: { ok: ["x", "|x|"] } });
    expect(result).toMatchObject({ ok: true, score: 0, correct: 0, blank: 1 });
    expect(service.inserted.practice_exam_attempts[0]).toMatchObject({ answers: { ok: "" } });
  });

  it("geçerli soru yoksa hiçbir not, kullanım veya kredi işlemi yazmaz", async () => {
    const service = fakeService({ practice_exams: exam, practice_exam_questions: invalid });
    const result = await gradeMockExam({ submission: { token: "t1", submittedAt: Date.now() }, service: service as never, userId: "u1", examId: "e1", answers: { conflict: "|x|" } });
    expect(result).toMatchObject({ ok: false, status: 422 });
    expect(service.inserted).toEqual({});
    expect(ai.calls).toBe(0);
    expect(credits.recordUsage).not.toHaveBeenCalled();
    expect(credits.reserveCredits).not.toHaveBeenCalled();
    expect(credits.commitCredits).not.toHaveBeenCalled();
  });
});
