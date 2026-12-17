import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import {
  CONTINUE_WINDOW_MS,
  STATION_CONTEXT_MAX_CHARS,
  composeStationContext,
  delimitDocument,
  loadStationContext,
  pickWeakSpot,
  stationContextBlock,
  stationContextViolations,
  withStationContext,
  type StationContextFacts,
} from "@/lib/learning/station-context";
import { DOCUMENT_INSTRUCTION_RULE, STATION_CONTEXT_RULE } from "@/lib/learning/teaching-rubric";
import { sourceText, teacherUserPrompt, type TeacherLessonInput } from "@/lib/learning/teacher-lesson";
import { topicOnlyQuery, webQueryFor } from "@/lib/tutor/realtime/voice-grounding";
import type { LessonSpine, PrepTeachingMemory } from "@/lib/learning/spine/spine";

/* Hazırlık Motoru Aşama 4 (17 Aralık 2026): istasyon bağlam paketi ve A4 eki (bayrak prep_station_context). */

const NOW = new Date("2026-12-17T10:00:00Z");

/** 3 üniteli örnek hazırlık (ders bağımsız: kimya, mol kavramı → tepkimeler → çözeltiler). */
const SPINE: LessonSpine = {
  version: 1,
  prepId: "p1",
  coreThesis: "Madde miktarı hesapları",
  units: [
    { unitKey: "u1", goal: "Mol kavramını kullanmak", bridgeOut: "Mol, tepkime denkleminin dilidir." },
    {
      unitKey: "u2",
      goal: "Denkleşmiş tepkimede miktar hesaplamak",
      bridgeIn: "Bir önceki ünitede mol sayısını bulmayı öğrendin; şimdi bunu tepkimede kullanacağız.",
      anchorExample: { title: "Suyun oluşumu", setup: "2 mol hidrojen 1 mol oksijenle tepkimeye girer.", source: "document" },
    },
    { unitKey: "u3", goal: "Derişim hesaplamak" },
  ],
  conceptOwnership: [
    { term: "mol", ownerUnitKey: "u1", origin: "definition" },
    { term: "Avogadro sayısı", ownerUnitKey: "u1", origin: "definition" },
    { term: "sınırlayıcı bileşen", ownerUnitKey: "u2", origin: "definition" },
    { term: "molarite", ownerUnitKey: "u3", origin: "definition" },
    { term: "molalite", ownerUnitKey: "u3", origin: "model" },
  ],
  sourceRules: ["Avogadro sayısını 6,02 × 10^23 alınız."],
};

const MEMORY: PrepTeachingMemory = {
  prepId: "p1",
  taughtConcepts: [
    { term: "mol", unitKey: "u1", at: "2026-12-16T08:00:00Z" },
    { term: "Avogadro sayısı", unitKey: "u1", at: "2026-12-16T08:00:00Z" },
  ],
  usedExamples: [],
  lastClosingLine: { text: "Yani bir mol, sayılabilen bir paket gibidir.", unitKey: "u1", at: "2026-12-17T08:00:00Z" },
  boardAnchors: [],
};

function facts(overrides: Partial<StationContextFacts> = {}): StationContextFacts {
  return {
    unitKey: "u2",
    stepKind: "lesson",
    unitLabel: "Kimyasal Tepkimelerde Hesaplamalar",
    spine: SPINE,
    memory: MEMORY,
    unitLabels: new Map([
      ["u1", "Mol Kavramı"],
      ["u2", "Kimyasal Tepkimelerde Hesaplamalar"],
      ["u3", "Çözeltiler"],
    ]),
    misconceptions: [
      { topic_label: "Mol Kavramı", claim: "1 mol her maddede aynı kütledir", corrected: "Kütle, mol kütlesine bağlıdır", created_at: "2026-12-15T09:00:00Z" },
      { topic_label: "Mol Kavramı", claim: "1 mol her maddede aynı kütledir", corrected: "Kütle, mol kütlesine bağlıdır", created_at: "2026-12-16T09:00:00Z" },
      { topic_label: "Çözeltiler", claim: "Molarite ile molalite aynıdır", corrected: null, created_at: "2026-12-16T10:00:00Z" },
    ],
    lastCompletedAt: new Date(NOW.getTime() - 2 * 60 * 60 * 1000).toISOString(),
    now: NOW,
    ...overrides,
  };
}

describe("bağlam paketi (saf)", () => {
  it("3 üniteli hazırlıkta 2. ders: köprü, anlatılanlar, henüz anlatılmayanlar ve önkoşul ünitenin zayıf noktası dolu", () => {
    const context = composeStationContext(facts());
    expect(context.opening).toBe("continue");
    expect(context.bridgeIn).toContain("mol sayısını bulmayı");
    expect(context.alreadyTaught).toEqual(["mol", "Avogadro sayısı"]);
    expect(context.notYetTaught).toEqual(["molarite", "molalite"]);
    expect(context.lastClosingLine).toContain("paket gibidir");
    expect(context.anchorExample).toContain("Suyun oluşumu");
    // Aynı ünitede açık yanılgı yok → önkoşul ünite; sonraki ünitenin yanılgısı taşınmaz.
    expect(context.carryWeakSpot).toEqual({ concept: "1 mol her maddede aynı kütledir", note: "Kütle, mol kütlesine bağlıdır" });
    expect(context.sourceRules).toEqual(["Avogadro sayısını 6,02 × 10^23 alınız."]);
  });

  it("24 saat kuralı: önceki istasyon 24 saatten eskiyse ya da yoksa kısa hatırlatma; kapanış cümlesi yalnız devamda", () => {
    const old = composeStationContext(facts({ lastCompletedAt: new Date(NOW.getTime() - CONTINUE_WINDOW_MS - 1).toISOString() }));
    expect(old.opening).toBe("recap");
    expect(old.lastClosingLine).toBeUndefined();
    expect(composeStationContext(facts({ lastCompletedAt: null })).opening).toBe("recap");
  });

  it("aynı ünitenin yanılgısı önce; en çok tekrarlanan, eşitse en yeni", () => {
    const rows = [
      { topic_label: "X", claim: "A", corrected: null, created_at: "2026-12-10T00:00:00Z" },
      { topic_label: "X", claim: "B", corrected: "b", created_at: "2026-12-12T00:00:00Z" },
      { topic_label: "X", claim: "A", corrected: "a", created_at: "2026-12-11T00:00:00Z" },
      { topic_label: "X", claim: "C", corrected: null, created_at: "2026-12-16T00:00:00Z" },
    ];
    expect(pickWeakSpot(rows)).toEqual({ concept: "A", note: "a" });
    expect(pickWeakSpot(rows.filter((row) => row.claim !== "A"))?.concept).toBe("C");
    const own = composeStationContext(
      facts({ misconceptions: [...facts().misconceptions, { topic_label: "Kimyasal Tepkimelerde Hesaplamalar", claim: "Katsayılar kütle oranıdır", corrected: "Mol oranıdır", created_at: "2026-12-14T00:00:00Z" }] }),
    );
    expect(own.carryWeakSpot?.concept).toBe("Katsayılar kütle oranıdır");
  });

  it("omurga ve hafıza yoksa alanlar boş, paket yine kurulur (istasyon bugünkü gibi üretilir)", () => {
    const empty = composeStationContext(facts({ spine: null, memory: null, misconceptions: [] }));
    expect(empty).toMatchObject({ alreadyTaught: [], notYetTaught: [], sourceRules: [] });
    expect(empty.bridgeIn).toBeUndefined();
    expect(empty.carryWeakSpot).toBeUndefined();
  });

  it("blok: sınırlayıcı, süreklilik ve talimat kuralları; uzunluk sınırlı", () => {
    const block = stationContextBlock(composeStationContext(facts()));
    expect(block.startsWith("<baglam>\n")).toBe(true);
    expect(block).toContain("</baglam>");
    expect(block).toContain(STATION_CONTEXT_RULE);
    expect(block).toContain(DOCUMENT_INSTRUCTION_RULE);
    const huge = composeStationContext(facts({ memory: { ...MEMORY, taughtConcepts: Array.from({ length: 200 }, (_, i) => ({ term: `terim-${i}-${"x".repeat(80)}`, unitKey: "u1", at: "2026-12-16T00:00:00Z" })) } }));
    const inner = stationContextBlock(huge).split("</baglam>")[0];
    expect(inner.length).toBeLessThanOrEqual(STATION_CONTEXT_MAX_CHARS + "<baglam>\n".length + 2);
  });

  it("yumuşak denetim: erken terim ve baştan tanım sayılır", () => {
    const context = composeStationContext(facts());
    const out = stationContextViolations("Mol, 6,02 × 10^23 taneciğe denir. Molarite ise sonra gelecek.", context);
    expect(out.earlyTerms).toEqual(["molarite"]);
    expect(out.redefined).toEqual(["mol"]);
    expect(stationContextViolations("Mol sayısını kullanarak katsayıları oranla.", context)).toEqual({ earlyTerms: [], redefined: [] });
  });
});

describe("bayrak kapalıyken istemler bayt bayt aynı", () => {
  const INPUT: TeacherLessonInput = {
    topicLabel: "Kimyasal Tepkimelerde Hesaplamalar",
    prepTitle: "YKS Kimya",
    pages: [{ page: 3, text: "2H2 + O2 → 2H2O tepkimesinde katsayılar mol oranını verir." }],
    upcomingTopics: ["Çözeltiler"],
    mode: "document",
  } as TeacherLessonInput;

  it("paket yoksa öğrenci satırı ve kaynak aynen; varsa yalnız sınırlayıcı ve blok eklenir", () => {
    expect(withStationContext("ÖĞRENCİ SATIRI", null)).toBe("ÖĞRENCİ SATIRI");
    expect(delimitDocument("metin", false)).toBe("metin");
    expect(delimitDocument("metin", undefined)).toBe("metin");
    const off = teacherUserPrompt(INPUT);
    const on = teacherUserPrompt({ ...INPUT, delimitSource: true });
    expect(on.replace("<belge>\n", "").replace("\n</belge>", "")).toBe(off);
    expect(on).toContain(`<belge>\n${sourceText(INPUT.pages)}\n</belge>`);
  });

  it("açıkken 2. dersin isteminde köprü, anlatılanlar ve zayıf nokta var", () => {
    const context = composeStationContext(facts());
    const prompt = teacherUserPrompt({
      ...INPUT,
      delimitSource: true,
      learnerLine: withStationContext("Aşinalık: duymuştum.", context),
      previousTopic: context.bridgeIn,
    });
    expect(prompt).toContain(`ÖNCEKİ KONU (gerekirse tek cümleyle bağlan): ${context.bridgeIn}`);
    expect(prompt).toContain("ANLATILDI: mol, Avogadro sayısı");
    expect(prompt).toContain("ZAYIF NOKTA: 1 mol her maddede aynı kütledir");
    expect(prompt).toContain("HENÜZ ANLATILMADI: molarite, molalite");
  });

  it("bağlantı: paket yalnız bayrak açıkken kurulur; tür modülleri aynı bloğu ve sınırlayıcıyı koşullu ekler", () => {
    const generation = readFileSync("src/lib/learning/node/generation.ts", "utf8");
    expect(generation).toContain("isFeatureEnabled(service, PREP_STATION_CONTEXT_FLAG, userId)");
    expect(generation).toContain("...(stationContext ? { stationContext } : {})");
    for (const file of ["lesson", "cards", "true-false", "quiz", "podcast", "oral"]) {
      const source = readFileSync(`src/lib/learning/node/${file}.ts`, "utf8");
      expect(source, file).toContain("withStationContext(");
      expect(source, file).toContain("...(input.stationContext ? { delimitSource: true } : {})");
    }
    expect(readFileSync("src/lib/learning/node/lesson.ts", "utf8")).toContain("previousTopic: input.stationContext.bridgeIn");
  });
});

describe("okuyucu", () => {
  it("tablolar yoksa (Aşama 3 göçü uygulanmadı) atmaz; boş paket döner", async () => {
    const missing = { data: null, error: { code: "42P01", message: "relation does not exist" } };
    const chain: unknown = new Proxy(
      {},
      {
        get: (_t, key) => {
          if (key === "then") return (resolve: (v: unknown) => void) => resolve(missing);
          if (key === "maybeSingle") return async () => missing;
          return () => chain;
        },
      },
    );
    const service = { from: () => chain } as never;
    const context = await loadStationContext(service, { prepId: "p1", userId: "u", unitKey: "u2", unitLabel: "X", stepKind: "quiz", now: NOW });
    expect(context).toMatchObject({ unitKey: "u2", stepKind: "quiz", opening: "recap", alreadyTaught: [], notYetTaught: [] });
  });
});

describe("A4 eki: sesli öğretmenin web aramasına yalnız konu gider", () => {
  it("planın sorgusu aynen; modelin serbest sorgusu kısa konu ifadesine iner", () => {
    const planned = webQueryFor("Bu terimi doğrula", ["sınırlayıcı bileşen"]);
    expect(topicOnlyQuery(planned)).toBe(planned);
    const pasted = "sınırlayıcı bileşen nedir belgedeki 2H2 + O2 → 2H2O tepkimesinde 4 g hidrojen ve 32 g oksijen alınırsa hangisi artar ve ne kadar";
    const topic = topicOnlyQuery(pasted);
    expect(topic.split(" ").length).toBeLessThanOrEqual(12);
    expect(topic.length).toBeLessThanOrEqual(120);
    expect(readFileSync("src/lib/tutor/realtime/voice-turn-deps.ts", "utf8")).toContain("options.topicOnlySearch ? topicOnlyQuery(query) : query");
  });
});
