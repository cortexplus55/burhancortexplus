import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import {
  DAILY_MOOD_OPTIONS,
  dailyMoodAck,
  dailyMoodFromStored,
  dailyMoodPromptLine,
  getDailyMoodPromptDirective,
  readDailyMoodCache,
  shouldAskDailyMood,
  storedFromDailyMood,
  writeDailyMoodCache,
  DAILY_MOODS,
} from "@/lib/companion/daily-mood";
import { moodPrompt } from "@/lib/learning/session-signals";
import { openingStage } from "@/lib/learning/lesson-open";
import { buildRealtimeInstructions } from "@/lib/tutor/realtime-instructions";
import {
  buildChatActions,
  conversationTopic,
  detectChatIntent,
  matchChatMaterial,
  requestedTopic,
  type ChatMaterialIndex,
} from "@/lib/ai/chat-material-link";
import {
  MISTAKE_ACTIONS,
  askableMistake,
  mistakeForAnsweredCheck,
  mistakeGradeTurnLine,
  mistakeQuickCheckBlock,
  mistakeRunRequested,
  mistakeRunTurnLine,
  quickCheckAnswerText,
  type NotebookMistake,
} from "@/lib/teacher/mistake-run";
import { parseQuickCheck } from "@/lib/teacher/quick-check";
import { lessonPathAction, lessonPathCardText, lessonPathRequested } from "@/lib/teacher/lesson-path";
import {
  looksLikeQuestionSet,
  questionNote,
  remainingQuestionNumbers,
  sequenceLabel,
  sequenceOfferLine,
  sequentialSolveRequested,
  splitNumberedQuestions,
} from "@/lib/solve/multi-question";
import { ASKING_ACTION_CHIPS, v3ChipMode } from "@/lib/teacher/reply-chips";
import { STEP_FULL_SOLUTION_PROMPT } from "@/lib/learning/tutor-style";

/*
  Sor ekranı orkestrasyonu (30 Kasım 2026, ürün sahibinin istemi): günlük ruh hali, sadeleştirme ve orkestrasyonun
  modelsiz çekirdeği. Örnekler farklı derslerden (biyoloji, matematik, fizik, tarih); kodda ders sözcüğü yok.
*/

const read = (file: string) => readFileSync(file, "utf8").replace(/\r\n/g, "\n");

describe("günlük ruh hali", () => {
  it("dört seçenek, ürün sahibinin başlıklarıyla", () => {
    expect(DAILY_MOOD_OPTIONS.map((option) => option.title)).toEqual([
      "Stresli / Kafam karışık",
      "Yorgun / Enerjim düşük",
      "Normal / Hazırım",
      "Çok iyi / Motiveyim",
    ]);
  });

  it("her ruh halinin yönergesi farklı; normalde istem satırı yok", () => {
    const directives = DAILY_MOODS.map((mood) => getDailyMoodPromptDirective(mood));
    expect(new Set(directives).size).toBe(4);
    expect(getDailyMoodPromptDirective("normal")).toContain("Dengeli, net, standart özel öğretmen temposu.");
    expect(dailyMoodPromptLine("normal")).toBe("");
    expect(dailyMoodPromptLine(null)).toBe("");
    for (const mood of ["stressed", "tired", "great"] as const) {
      expect(dailyMoodPromptLine(mood)).toContain(getDailyMoodPromptDirective(mood));
    }
  });

  it("onay cümlesi stresliye sakin tempo söyler", () => {
    expect(dailyMoodAck("stressed")).toBe("Tamam, bugün sakin ve adım adım ilerliyoruz.");
  });

  it("göçsüz saklama: dört değer bugünkü sütuna gider ve geri okunur", () => {
    for (const mood of DAILY_MOODS) expect(dailyMoodFromStored(storedFromDailyMood(mood))).toBe(mood);
    expect(dailyMoodFromStored("calm")).toBe("normal");
    expect(dailyMoodFromStored(null)).toBe("normal");
  });

  it("öğretmen sohbetinin ruh hali satırı günlük yönergeden gelir", () => {
    expect(moodPrompt("stressed")).toContain(getDailyMoodPromptDirective("stressed"));
    expect(moodPrompt("low_energy")).toContain(getDailyMoodPromptDirective("tired"));
    expect(moodPrompt("ready")).toContain(getDailyMoodPromptDirective("great"));
  });

  it("canlı sesli öğretmenin talimatı ruh halini taşır; normalde taşımaz", () => {
    const base: Parameters<typeof buildRealtimeInstructions>[0] = {
      name: "Deniz",
      calibration: "",
      context: "",
      prep: null,
      history: [],
      trial: false,
    };
    const stressed = buildRealtimeInstructions({ ...base, mood: "stressed" });
    const normal = buildRealtimeInstructions({ ...base, mood: "normal" });
    expect(stressed).toContain(getDailyMoodPromptDirective("stressed"));
    expect(normal).not.toContain(getDailyMoodPromptDirective("stressed"));
  });

  it("üç yüzeyin hepsi ruh halini okur (sohbet, ders içi eğitmen, canlı ses)", () => {
    expect(read("src/app/api/ai/chat/route.ts")).toMatch(/moodPrompt\(/);
    const coach = read("src/app/api/learning/exam-prep/coach/route.ts");
    expect(coach).toContain("dailyMoodPromptLine");
    expect(coach).toContain("loadTodayMood");
    expect(read("src/lib/tutor/realtime/persist.ts")).toContain("loadTodayMood");
  });

  it("ders açılışı ruh halini artık sormaz (günde bir kez, ana ekranda)", () => {
    for (const kind of ["lesson", "quiz", "true_false", "flashcards"]) {
      for (const familiarityKnown of [true, false]) {
        for (const moodToday of [true, false]) {
          expect(openingStage(kind, { familiarityKnown, moodToday })).not.toBe("mood");
        }
      }
    }
  });

  it("tarayıcı önbelleği günle anahtarlı; ertesi gün yeniden sorulur", () => {
    const store = new Map<string, string>();
    const storage = { getItem: (key: string) => store.get(key) ?? null, setItem: (key: string, value: string) => void store.set(key, value) };
    const today = new Date("2026-11-30T09:00:00+03:00");
    const tomorrow = new Date("2026-12-01T09:00:00+03:00");
    expect(shouldAskDailyMood({ askedToday: false, cache: readDailyMoodCache(storage, today) })).toBe(true);
    writeDailyMoodCache(storage, "skip", today);
    expect(shouldAskDailyMood({ askedToday: false, cache: readDailyMoodCache(storage, today) })).toBe(false);
    expect(shouldAskDailyMood({ askedToday: false, cache: readDailyMoodCache(storage, tomorrow) })).toBe(true);
    expect(shouldAskDailyMood({ askedToday: true, cache: null })).toBe(false);
  });
});

/* ---------------------------------------------------------------------------------------------------------------- */

const INDEX: ChatMaterialIndex = {
  preps: [
    {
      id: "p-oran",
      title: "Oran ve Orantı",
      subject: "Matematik",
      daysLeft: 12,
      topics: [{ id: "t-oran", label: "Doğru orantı", documentTopicNodeId: null }],
    },
  ],
  documents: [],
};

describe("bağlam sızıntısı: başka konunun isteği seçili hazırlığa düşmez", () => {
  it("istenen konu ayrılır; işaret sözcükleri konu sayılmaz", () => {
    expect(requestedTopic("Mitoz bölünme konusunda kavram kartları hazırla")).toMatch(/mitoz bölünme/i);
    expect(requestedTopic("Bu konudan bir test yap")).toBeNull();
    expect(conversationTopic(["Selam", "Newton yasaları hakkında bilgi ver", "teşekkürler"])).toMatch(/newton yasaları/i);
  });

  it("seçili hazırlık Oran ve Orantı iken mitoz isteği yabancı konudur", () => {
    const match = matchChatMaterial("Mitoz bölünme için 8 kavram kartı ve doğru yanlış hazırla", INDEX, { contextPrepId: "p-oran" });
    expect(match.preps).toEqual([]);
    expect(match.reason).toBe("none");
    expect(match.foreignTopic).toMatch(/mitoz bölünme/i);
  });

  it("istenen her araç ayrı kart; hiçbiri düşmez ve hepsi istenen konuyla açılır", () => {
    const message = "Mitoz bölünme için 8 kavram kartı ve doğru yanlış hazırla";
    const intent = detectChatIntent(message);
    expect(intent.tools).toEqual(["flashcards", "true_false"]);
    const match = matchChatMaterial(message, INDEX, { contextPrepId: "p-oran" });
    const actions = buildChatActions({ intent, match, nodesByPrep: new Map() });
    expect(actions).toHaveLength(2);
    for (const action of actions) {
      expect(action.href).toMatch(/^\/studio\/[\w-]+\?topic=/);
      expect(decodeURIComponent(action.href)).toMatch(/mitoz bölünme/i);
      expect(action.label).not.toMatch(/oran/i);
    }
  });

  it("seçili hazırlığın kendi konusu istenirse hazırlığa bağlanır", () => {
    const match = matchChatMaterial("Doğru orantı konusundan mini test", INDEX, { contextPrepId: "p-oran" });
    expect(match.preps[0]?.prep.id).toBe("p-oran");
  });
});

/* ---------------------------------------------------------------------------------------------------------------- */

const MISTAKE: NotebookMistake = {
  id: "m1",
  topicLabel: "Kuvvet ve hareket",
  question: "Sürtünmesiz yatay düzlemde sabit hızla giden cisme etki eden net kuvvet nedir?",
  options: ["Hızla orantılı", "Sıfır", "Ağırlığa eşit", "Kütleyle ters orantılı", "Sürekli artar"],
  correctAnswer: "Sıfır",
  firstWrongAnswer: "Hızla orantılı",
  explanation: "Sabit hız ivme yok demektir; ivme yoksa net kuvvet sıfırdır.",
  wrongCount: 2,
};

describe("yanlışlar defteri sohbette", () => {
  it("istek tanınır", () => {
    expect(mistakeRunRequested("Yanlışlar defterimdeki soruları çalıştır ve ilerlememi göster")).toBe(true);
    expect(mistakeRunRequested("yanlışlarımdan soru sor")).toBe(true);
    expect(mistakeRunRequested("Mitoz nedir?")).toBe(false);
  });

  it("soru ve beş şık kayıttaki gibi; yoklama kartı olarak okunur", () => {
    expect(askableMistake(MISTAKE)).toBe(true);
    const block = mistakeQuickCheckBlock(MISTAKE);
    const check = parseQuickCheck(block);
    expect(check?.question).toBe(MISTAKE.question);
    expect(check?.options.map((option) => option.text)).toEqual(MISTAKE.options);
    expect(check?.options.map((option) => option.letter)).toEqual(["A", "B", "C", "D", "E"]);
  });

  it("öğretmenin bu tur satırı doğru cevabı ve şıkları taşımaz", () => {
    const line = mistakeRunTurnLine({ first: MISTAKE, counts: { open: 4, mastered: 1 }, progress: true });
    expect(line).not.toContain("Sıfır");
    expect(line).toContain("4 çözülmemiş");
    expect(line).toContain("1 öğrenilmiş");
  });

  it("şıkka dokunuş defterdeki kayda bağlanır ve notlanan sonuç kesin yazılır", () => {
    expect(quickCheckAnswerText("Cevabım: B) Sıfır")).toBe("Sıfır");
    expect(quickCheckAnswerText("Cevabım: E) Sürekli artar")).toBe("Sürekli artar");
    expect(mistakeForAnsweredCheck(`Hadi başlayalım.\n\n${mistakeQuickCheckBlock(MISTAKE)}`, [MISTAKE])?.id).toBe("m1");
    const line = mistakeGradeTurnLine({ correct: false, mastered: false, correctAnswer: "Sıfır", explanation: MISTAKE.explanation, remaining: 3 });
    expect(line).toContain("YANLIŞ");
    expect(line).toContain("«Sıfır»");
  });

  it("iki eylem kartı: defter ve ilerleme raporu", () => {
    expect(MISTAKE_ACTIONS.map((action) => action.href)).toEqual(["/yanlislarim", "/ilerleme"]);
  });
});

/* ---------------------------------------------------------------------------------------------------------------- */

describe("ders yolu: dosya kaybolmadan kuruluma", () => {
  it("istek tanınır", () => {
    expect(lessonPathRequested("Bu PDF'i ders yoluna dönüştür")).toBe(true);
    expect(lessonPathRequested("8. Sınıf Fen - DNA ve Genetik Kod ders yolu oluştur")).toBe(true);
    expect(lessonPathRequested("Ders yolum nerede?")).toBe(false);
  });

  it("dosyalı kart kurulumu dosya ekli açar; konulu kart istemle", () => {
    const fromFile = lessonPathAction({ documentId: "11111111-1111-4111-8111-111111111111", fileName: "Osmanlı notu.pdf", message: "" });
    expect(fromFile.href).toBe("/deneme-sinavlari/olustur?documentId=11111111-1111-4111-8111-111111111111");
    expect(fromFile.label).toBe("🧭 Bu Dosyadan Ders Yolu Oluştur ve Aç");
    const fromTopic = lessonPathAction({ message: "Hücre zarı ders yolu oluştur" });
    expect(fromTopic.href).toMatch(/^\/deneme-sinavlari\/olustur\?istem=/);
    expect(lessonPathCardText("Osmanlı notu.pdf")).toContain("«Osmanlı notu.pdf»");
  });
});

/* ---------------------------------------------------------------------------------------------------------------- */

describe("çok sorulu sayfa: her soru ayrı", () => {
  const TEXT = [
    "1) Bir sayının 3 katının 5 fazlası 26'dır. Bu sayı kaçtır?",
    "A) 5 B) 6 C) 7 D) 8 E) 9",
    "2) x + 2y = 10 ve x - y = 1 ise x kaçtır?",
    "A) 2 B) 3 C) 4 D) 5 E) 6",
  ].join("\n");

  it("numaralı sorular ayrılır; şık satırı soruya eklenir", () => {
    const questions = splitNumberedQuestions(TEXT);
    expect(questions.map((question) => question.n)).toEqual(["1", "2"]);
    expect(questions[0]!.text).toContain("A) 5");
    expect(looksLikeQuestionSet(questions)).toBe(true);
  });

  it("tek soru ya da konu listesi teklif açmaz", () => {
    expect(splitNumberedQuestions("1) Mitoz nedir?")).toEqual([]);
    const list = splitNumberedQuestions("1. Mitoz bölünmenin evreleri\n2. Mayoz bölünmenin evreleri");
    expect(looksLikeQuestionSet(list)).toBe(false);
  });

  it("numaralar ardışık olmalı; sayfa ortadan başlayabilir", () => {
    expect(splitNumberedQuestions("5. Işık yılı neyi ölçer?\n6. Güneş'e en yakın gezegen hangisidir?").map((q) => q.n)).toEqual(["5", "6"]);
    expect(splitNumberedQuestions("1. Işık yılı neyi ölçer?\n3. Güneş'e en yakın gezegen hangisidir?")).toEqual([]);
  });

  it("fotoğrafın kalan soruları ilk çözümden; çözülen ve yinelenen atılır", () => {
    expect(remainingQuestionNumbers(["2. soru", "3", "2", "Soru 4"], "1")).toEqual(["2", "3", "4"]);
    expect(remainingQuestionNumbers(["1", "2"], "1")).toEqual(["2"]);
    expect(questionNote("3")).toBe("3. soruyu çöz");
  });

  it("kredi düşmeden önce söylenen cümle soru sayısını ve toplam krediyi söyler (Merkezi Kredi: soru başına 2)", () => {
    expect(sequenceOfferLine(2, 2, false)).toBe("2 soru bulundu · Toplam 4 Kredi");
    expect(sequenceOfferLine(3, 2, true)).toBe("Bu sayfada 3 soru var · Kalan 2 soru · Toplam 4 Kredi");
    expect(sequenceLabel(2, 3, "2")).toBe("Soru 2/3 · 2. soru");
  });

  it("sırayla çöz isteği tanınır", () => {
    expect(sequentialSolveRequested("Bu soruları sırayla çöz")).toBe(true);
    expect(sequentialSolveRequested("hepsini çöz")).toBe(true);
    expect(sequentialSolveRequested("bu soruyu anlat")).toBe(false);
  });
});

/* ---------------------------------------------------------------------------------------------------------------- */

describe("sadeleştirme: yanıt altı çipleri", () => {
  it("soruyla biten yanıtta takip soruları yerine üç eylem", () => {
    expect(v3ChipMode("Sürtünme kuvveti iş yapar. Bu iş hangi enerjiye dönüşür?")).toBe("actions");
    expect(v3ChipMode("Sürtünme iş yapar ve ısıya dönüşür.")).toBe("questions");
    expect(v3ChipMode("Bak bakalım:\n\n> ❓ Yoklama: Hangisi skalerdir?\n> A) Hız\n> B) Sürat")).toBe("none");
    expect(ASKING_ACTION_CHIPS.map((chip) => chip.label)).toEqual(["Adımı göster", "Daha basit anlat", "Tam çözümü ver"]);
    expect(ASKING_ACTION_CHIPS.find((chip) => chip.id === "full")?.prompt).toBe(STEP_FULL_SOLUTION_PROMPT);
  });

  it("yanıtlarda 'vadesi gelen tekrar' önerisi yasak kuralıyla söylenir", () => {
    expect(read("src/lib/teacher/live-tutor.ts")).toContain("FOCUS_NO_SIDE_SUGGESTION_RULE");
  });
});
