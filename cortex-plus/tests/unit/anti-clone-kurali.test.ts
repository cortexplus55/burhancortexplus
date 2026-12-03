import { beforeEach, describe, expect, it, vi } from "vitest";

/*
  Anti-Clone (3 Aralık 2026, Burhan'ın kilitli kuralı D): yeniden üretimde konunun eski setleri (`previousQuestions`)
  yazar ve doğrulayıcı istemine Burhan'ın birebir kuralıyla girer; kod da yalnız rakamı, özel adı ya da şık sırası
  değişmiş kalıp kopyasını eler. Test, kart, doğru/yanlış, yazılı deneme, podcast dinleme kontrolü ve ders içi soru
  aynı metni okur. Liste yoksa istemler değişmez. Örnekler farklı derslerden.
*/

const credits = vi.hoisted(() => ({
  reserveCredits: vi.fn(async () => ({ ok: true, reservationId: "res-1", cost: 4 })),
  commitCredits: vi.fn(async () => undefined),
  refundCredits: vi.fn(async () => undefined),
  recordUsage: vi.fn(async () => undefined),
  refusalCode: vi.fn(() => "INSUFFICIENT_CREDITS"),
}));
const ai = vi.hoisted(() => ({ calls: [] as { system: string; user: string }[], draft: [] as unknown[] }));

vi.mock("server-only", () => ({}));
vi.mock("@/lib/credits/service", () => credits);
vi.mock("@/lib/env", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/env")>();
  return { ...actual, env: { ...actual.env, OPENAI_API_KEY: "k", OPENAI_CONTENT_MODEL: "luna-test" } };
});
vi.mock("openai", () => ({
  default: class {
    chat = {
      completions: {
        create: async (params: { messages: { role: string; content: string }[] }) => {
          const system = params.messages[0]?.content ?? "";
          const user = params.messages[1]?.content ?? "";
          ai.calls.push({ system, user });
          const content = system.includes("editörü") ? JSON.stringify({ patches: [] }) : JSON.stringify({ questions: ai.draft });
          return { choices: [{ message: { content } }], usage: {} };
        },
      },
    };
  },
}));

const { ANTI_CLONE_RULE, ANTI_CLONE_ISSUE, dropTemplateClones, limitPreviousQuestions, previousQuestionsBlock, templateClone, PREVIOUS_QUESTIONS_MAX } =
  await import("@/lib/learning/anti-clone");
const { runTeacherQuiz } = await import("@/lib/learning/teacher-quiz-run");
const { quizSanityUserPrompt } = await import("@/lib/learning/quiz-sanity");
const { cardsUserPrompt, cardsVerifyUserPrompt, teacherCardsLoop } = await import("@/lib/learning/teacher-cards");
const { teacherTrueFalseLoop, teacherOralLoop } = await import("@/lib/learning/teacher-practice");
const { teacherUserPrompt, verifyPartUserPrompt } = await import("@/lib/learning/teacher-lesson");
const { lessonSanityUserPrompt } = await import("@/lib/learning/lesson-sanity");
const { podcastListeningCheck } = await import("@/lib/learning/teacher-podcast-run");
const { regenerateLabel, regenerateCredits, REGENERATE_KINDS, reopenLabel, REOPENED_BADGE, previousSetLine, studioRegenerateLabel } = await import(
  "@/lib/learning/regenerate-copy"
);
const { CREDIT_COSTS, actionCreditCost } = await import("@/lib/credits/config");
const { actionForKind } = await import("@/lib/learning/node/shared");
const { collectRegenerationItems, lessonItemsFromPayload } = await import("@/lib/learning/regeneration-items");

const BURHAN_RULE =
  "Önceki soruların yalnızca rakamlarını, kişi/nesne isimlerini veya şık sırasını değiştirerek aynı soru kalıbını ASLA tekrar üretme; mutlaka konunun farklı alt başlıklarını, farklı yorum/analiz açılarını, farklı çeldirici tuzaklarını ve özgün senaryoları test eden yepyeni sorular üret.";

const OLD = "Ayşe Hanım 5 yıl önce kurucu unsuru eksik bir satış sözleşmesi imzaladı; bu işlem hangi durumdadır?";
const CLONE = "Mehmet Bey 2 yıl önce kurucu unsuru eksik bir satış sözleşmesi imzaladı; bu işlem hangi durumdadır?";

beforeEach(() => {
  vi.clearAllMocks();
  ai.calls = [];
  ai.draft = [];
});

describe("kural metni", () => {
  it("Burhan'ın kuralı birebir", () => {
    expect(ANTI_CLONE_RULE).toBe(BURHAN_RULE);
  });

  it("yazar, denetçi ve hafif doğrulayıcı bloğu aynı kural metnini taşır; liste yoksa boş", () => {
    for (const role of ["writer", "verifier", "editor"] as const) {
      const block = previousQuestionsBlock([OLD], role);
      expect(block).toContain(ANTI_CLONE_RULE);
      expect(block).toContain(OLD);
      expect(previousQuestionsBlock([], role)).toBe("");
      expect(previousQuestionsBlock(undefined, role)).toBe("");
    }
    expect(previousQuestionsBlock([OLD], "verifier", { verifierCode: "I" })).toContain("'I'");
  });

  it("liste sınırlı, tekrarsız, kısaltılmış", () => {
    const many = Array.from({ length: 200 }, (_, i) => `Fotosentezde ${i}. basamakta hangi molekül üretilir?`);
    const list = limitPreviousQuestions([...many, many[0]!, "  ", "x".repeat(900)]);
    expect(list.length).toBeLessThanOrEqual(PREVIOUS_QUESTIONS_MAX);
    expect(new Set(list).size).toBe(list.length);
    expect(list.every((text) => text.length <= 220)).toBe(true);
  });
});

describe("kalıp kopyası (kod)", () => {
  it("yalnız rakam ve kişi adı değişen soru kopyadır", () => {
    expect(templateClone(CLONE, OLD)).toBe(true);
    // Fizik: yalnız sayılar ve cisim adı değişmiş.
    expect(
      templateClone(
        "Kütlesi 4 kg olan bir cisme yatay düzlemde 20 N kuvvet uygulanırsa sürtünmesiz ortamda cismin ivmesi kaç m/s² olur?",
        "Kütlesi 5 kg olan bir cisme yatay düzlemde 30 N kuvvet uygulanırsa sürtünmesiz ortamda cismin ivmesi kaç m/s² olur?",
      ),
    ).toBe(true);
  });

  it("başka alt başlığı soran soru kopya değildir; kısa kökte karar verilmez", () => {
    expect(templateClone("Mitozun hangi evresinde kromozomlar ekvatorda dizilir?", "Mayozda krossing-over hangi evrede gerçekleşir?")).toBe(false);
    expect(templateClone("Osmanlı'da tımar sistemi neyi amaçlar?", "Osmanlı'da iltizam sistemi neyi amaçlar?")).toBe(false);
    expect(
      templateClone(
        "Sözleşmenin şekil şartına aykırılığı hangi sonucu doğurur?",
        "Kurucu unsuru eksik bir satış sözleşmesi imzalanan işlem hangi durumdadır?",
      ),
    ).toBe(false);
  });

  it("dropTemplateClones listeyi süzer; önceki liste yoksa aynen döner", () => {
    expect(dropTemplateClones([CLONE, "Ahlaka aykırı edimin ifası geri istenebilir mi?"], (text) => text, [OLD])).toEqual([
      "Ahlaka aykırı edimin ifası geri istenebilir mi?",
    ]);
    expect(dropTemplateClones([CLONE], (text) => text, [])).toEqual([CLONE]);
  });
});

const LAW_STEMS = [
  "Kurucu unsuru eksik işlem hangi durumdadır?",
  "Sözleşmenin şekil şartına aykırılığı hangi sonucu doğurur?",
  "Ehliyetsiz kişinin yaptığı satış nasıl nitelendirilir?",
  "Yanılma nedeniyle iptal süresi ne zaman başlar?",
  "Aşırı yararlanmada zarar gören taraf neyi isteyebilir?",
];
const OPTIONS = ["Yokluk", "Mutlak butlan", "Nispi butlan", "Tek taraflı bağlamazlık"];
const draftQuestion = (text: string, index: number) => ({
  text,
  options: OPTIONS,
  correct: OPTIONS[index % 4]!,
  multi: false,
  explanation: "Kurucu unsur eksikse işlem hiç doğmamıştır; diğerlerinde işlem doğmuştur.",
  optionWhy: [
    "Kurucu unsur eksik olduğu için işlem hiç doğmamıştır.",
    "Mutlak butlanda işlem doğmuş ama kesin geçersizdir.",
    "Nispi butlan irade sakatlığında iptal hakkı verir.",
    "Tek taraflı bağlamazlıkta işlem onaya kadar askıdadır.",
  ],
  misconceptionTag: "yokluk-butlan karışıklığı",
  learningObjective: "Kurucu unsur eksikliğini yoklukla eşleştirir.",
});

describe("test motoru (Yeni Sorularla Üret)", () => {
  it("standart tarifeyle ayırır (test 4 Kredi), yazar ve doğrulayıcı kuralı okur, kalıp kopyası öğrenciye gitmez", async () => {
    ai.draft = [...LAW_STEMS.map(draftQuestion), draftQuestion(CLONE, 5)];
    const out = await runTeacherQuiz({} as never, {
      userId: "u1",
      actionCode: "QUIZ_GENERATE",
      idempotencyKey: "regen-1",
      topicLabel: "Hükümsüzlük",
      prepTitle: "KPSS",
      pages: [{ page: 8, text: "Yokluk: kurucu unsur eksikse işlem hiç doğmamıştır." }],
      count: 5,
      optionCount: 4,
      previousQuestions: [OLD],
    });
    expect(out.ok).toBe(true);
    if (!out.ok) return;
    expect(out.questions.map((question) => question.text)).not.toContain(CLONE);
    // Ücret: eylem kodu testinki; tutar çağıran tarafından ezilmez → tek kaynak tarife (4).
    expect(credits.reserveCredits).toHaveBeenCalledTimes(1);
    const reserve = credits.reserveCredits.mock.calls[0] as unknown as unknown[];
    expect(reserve[2]).toBe("QUIZ_GENERATE");
    expect((reserve[5] as { amount?: number } | undefined)?.amount).toBeUndefined();
    expect(actionCreditCost("QUIZ_GENERATE")).toBe(4);
    // Yazar ve hafif doğrulayıcı aynı kural metnini ve önceki seti okur.
    const writer = ai.calls.find((call) => !call.system.includes("editörü"))!;
    const editor = ai.calls.find((call) => call.system.includes("editörü"))!;
    for (const call of [writer, editor]) {
      expect(call.user).toContain(BURHAN_RULE);
      expect(call.user).toContain(OLD);
    }
  });

  it("yeniden üretim değilse istem kuralı taşımaz", () => {
    const plain = quizSanityUserPrompt({ mode: "document", topicLabel: "Hükümsüzlük", source: "kaynak", questions: [] });
    expect(plain).not.toContain(ANTI_CLONE_RULE);
    const regen = quizSanityUserPrompt({ mode: "document", topicLabel: "Hükümsüzlük", source: "kaynak", questions: [], previousQuestions: [OLD] });
    expect(regen).toContain(ANTI_CLONE_RULE);
  });
});

describe("kart, doğru/yanlış, sözlü, ders, podcast kontrolü aynı kuralı okur", () => {
  const pages = [{ page: 3, text: "Fotosentez kloroplastta gerçekleşir; ışık tepkimeleri tilakoit zarda olur." }];
  const prevCard = "Işık tepkimeleri nerede gerçekleşir? Tilakoit zarda.";

  it("kartlar: yazar ve denetçi istemi; kopya kart yapı sorunu sayılır", async () => {
    const input = { topicLabel: "Fotosentez", prepTitle: "TYT Biyoloji", pages, count: 2, previousQuestions: [prevCard] };
    expect(cardsUserPrompt(input)).toContain(ANTI_CLONE_RULE);
    expect(cardsVerifyUserPrompt([], input)).toContain(ANTI_CLONE_RULE);
    expect(cardsUserPrompt({ ...input, previousQuestions: [] })).not.toContain(ANTI_CLONE_RULE);
    const seen: string[] = [];
    const out = await teacherCardsLoop(
      async (_system, user) => {
        seen.push(user);
        return {
          cards: [
            { front: "Fotosentezin ışık tepkimeleri kloroplastın hangi zar yapısında gerçekleşir?", back: "Tilakoit zarda." },
            { front: "Fotosentezin ışık tepkimeleri kloroplastın hangi zar yapısında gerçekleşir?", back: "Tilakoit zarda." },
          ],
        };
      },
      { ...input, previousQuestions: ["Fotosentezin ışık tepkimeleri kloroplastın hangi zar yapısında gerçekleşir? Tilakoit zarda."] },
    );
    expect(seen[0]).toContain(ANTI_CLONE_RULE);
    expect(out.rejected.some((row) => row.problems.includes(ANTI_CLONE_ISSUE))).toBe(true);
  });

  it("doğru/yanlış ve sözlü: yazar istemi kuralı taşır", async () => {
    const tfSeen: string[] = [];
    await teacherTrueFalseLoop(
      async (_system, user) => {
        tfSeen.push(user);
        return { items: [] };
      },
      { topicLabel: "Fotosentez", prepTitle: "TYT Biyoloji", pages, count: 2, previousQuestions: ["Işık tepkimeleri stromada olur."] },
    );
    expect(tfSeen[0]).toContain(ANTI_CLONE_RULE);
    expect(tfSeen[0]).toContain("Işık tepkimeleri stromada olur.");
    const oralSeen: string[] = [];
    await teacherOralLoop(
      async (_system, user) => {
        oralSeen.push(user);
        return { questions: [] };
      },
      { topicLabel: "Fotosentez", prepTitle: "TYT Biyoloji", pages, count: 2, previousQuestions: ["Işık tepkimelerini anlat."] },
    );
    expect(oralSeen[0]).toContain(ANTI_CLONE_RULE);
  });

  it("ders içi sorular: yazar, denetçi ve hafif doğrulayıcı", () => {
    const input = {
      topicLabel: "Fotosentez",
      prepTitle: "TYT Biyoloji",
      pages,
      upcomingTopics: [],
      examPoints: [],
      previousQuestions: ["Kavram: Işık tepkimeleri", "Işık tepkimeleri nerede olur?"],
    };
    expect(teacherUserPrompt(input)).toContain(ANTI_CLONE_RULE);
    const lesson = { format: 3, title: "Fotosentez", screens: [{ heading: "Işık", concept: "Işık", blocks: [{ type: "text", text: "..." }] }] };
    expect(verifyPartUserPrompt(lesson as never, { from: 0, to: 0, header: true, closing: true }, input)).toContain(ANTI_CLONE_RULE);
    expect(lessonSanityUserPrompt({ mode: "document", topicLabel: "Fotosentez", source: "kaynak", screens: [], previousQuestions: input.previousQuestions })).toContain(
      ANTI_CLONE_RULE,
    );
    expect(teacherUserPrompt({ ...input, previousQuestions: undefined })).not.toContain(ANTI_CLONE_RULE);
  });

  it("podcast dinleme kontrolü: test motoruna önceki kontrollerle gider", async () => {
    const seen: string[] = [];
    await podcastListeningCheck(
      async (_system, user) => {
        seen.push(user);
        return { questions: [] };
      },
      {
        title: "Fotosentez",
        length: "kisa",
        chapters: [{ title: "Işık", lines: [{ speaker: "ada", text: "Işık tepkimeleri tilakoit zarda olur." }] }],
      } as never,
      { topicLabel: "Fotosentez", prepTitle: "TYT Biyoloji", listeningCheck: true, previousQuestions: ["Işık tepkimeleri nerede olur?"] },
      Date.now(),
    );
    expect(seen.some((user) => user.includes(ANTI_CLONE_RULE) && user.includes("Işık tepkimeleri nerede olur?"))).toBe(true);
  });
});

describe("düğme metinleri tek kaynaktan", () => {
  it("türün tarifesi kesilen eylemle aynı tutar; ad türe uygun", () => {
    for (const kind of REGENERATE_KINDS) {
      expect(regenerateCredits(kind), kind).toBe(actionCreditCost(actionForKind(kind as never)));
    }
    expect(regenerateLabel("quiz")).toBe(`Yeni Sorularla Üret · ${CREDIT_COSTS.quiz} Kredi`);
    expect(regenerateLabel("quiz")).toBe("Yeni Sorularla Üret · 4 Kredi");
    expect(regenerateLabel("lesson")).toBe(`Farklı anlat · ${CREDIT_COSTS.lesson} Kredi`);
    expect(regenerateLabel("flashcards")).toBe(`Yeni Kartlarla Üret · ${CREDIT_COSTS.flashcards} Kredi`);
    expect(regenerateLabel("podcast")).toBe(`Yeniden Üret · ${CREDIT_COSTS.podcast} Kredi`);
    expect(regenerateLabel("readiness")).toBeNull();
    expect(studioRegenerateLabel("written_exam")).toBe(`Yeni Sorularla Üret · ${CREDIT_COSTS.written_exam} Kredi`);
    expect(REOPENED_BADGE).toBe("Açıldı · 0 Kredi");
    expect(reopenLabel("Tekrar çöz")).toBe("Tekrar çöz · 0 Kredi");
    expect(previousSetLine({ id: "x", createdAt: "2026-12-03T09:00:00.000Z", score: 4, total: 5 }, 0)).toBe("1. set · 3 Ara · 4/5");
  });
});

describe("eski setlerin öğeleri", () => {
  it("bu adımın setleri önce; ders soruları ve kavramlar da girer", () => {
    const lesson = {
      type: "lesson",
      lesson: {
        format: 3,
        title: "Tarih",
        screens: [
          {
            heading: "Tımar",
            concept: "Tımar sistemi",
            blocks: [
              { type: "text", text: "Tımar dirlik sistemidir." },
              {
                type: "check",
                check: {
                  type: "mcq",
                  prompt: "Tımar sisteminin amacı nedir?",
                  options: ["Asker yetiştirmek", "Vergi affı", "Ticaret", "Denizcilik", "Matbaa"],
                  answerIndex: 0,
                  explanation: "Tımar, toprak gelirine karşılık asker yetiştirilmesini sağlar.",
                  optionWhy: ["Doğru.", "Af değil.", "Ticaret değil.", "Denizcilik değil.", "Matbaa değil."],
                  review: { prompt: "Tımarlı sipahi neyle beslenir?" },
                },
              },
            ],
          },
        ],
      },
    };
    expect(lessonItemsFromPayload(lesson)).toEqual(expect.arrayContaining(["Kavram: Tımar sistemi", "Tımar sisteminin amacı nedir?"]));
    const items = collectRegenerationItems(
      [
        { payload: { type: "true_false", items: [{ text: "İltizam vergi toplama usulüdür.", correct: true }] }, nodeId: "other" },
        { payload: { type: "quiz", questions: [{ text: "Devşirme hangi kurumu besler?" }] }, nodeId: "own" },
      ],
      { nodeId: "own" },
    );
    expect(items[0]).toBe("Devşirme hangi kurumu besler?");
    expect(items).toContain("İltizam vergi toplama usulüdür.");
  });
});
