import { readFileSync } from "node:fs";
import { beforeEach, describe, expect, it, vi } from "vitest";

/*
  G3 (17 Aralık 2026): öğrenci girdisinin denetimi her yolda (bayrak moderation_v2). Her yol için: kriz mesajı →
  yönlendirme, üretim yok, kredi düşmüyor. Bayrak kapalıyken denetim çağrılmaz ve istemler bayt bayt eskisi.
*/

const state = vi.hoisted(() => ({
  flag: true,
  verdict: ["self-harm/intent"] as string[],
  moderateCalls: 0,
  generate: vi.fn(async () => {
    throw new Error("üretim çağrılmamalıydı");
  }),
  teacherRun: vi.fn(async () => {
    throw new Error("üretim çağrılmamalıydı");
  }),
  rpc: vi.fn(async () => ({ data: null, error: null })),
  record: vi.fn(async (_params: unknown) => undefined),
}));

vi.mock("@/lib/admin/feature-flags", async (orig) => ({
  ...(await orig<typeof import("@/lib/admin/feature-flags")>()),
  isFeatureEnabled: async (_service: unknown, key: string) => key === "moderation_v2" && state.flag,
}));
vi.mock("@/lib/ai/moderation", async (orig) => {
  const real = await orig<typeof import("@/lib/ai/moderation")>();
  return {
    ...real,
    moderate: async () => {
      state.moderateCalls += 1;
      return real.classify(state.verdict);
    },
  };
});
vi.mock("@/lib/abuse/record", async (orig) => ({ ...(await orig<typeof import("@/lib/abuse/record")>()), recordAbuse: state.record }));
vi.mock("@/lib/ai/generate", async (orig) => ({
  ...(await orig<typeof import("@/lib/ai/generate")>()),
  generateJson: state.generate,
  isPremiumUser: async () => false,
}));
vi.mock("@/lib/learning/teacher-engine-run", async (orig) => ({
  ...(await orig<typeof import("@/lib/learning/teacher-engine-run")>()),
  runWithTeacherModel: state.teacherRun,
}));

function service() {
  const chain: unknown = new Proxy(
    {},
    {
      get: (_t, key) => {
        if (key === "then") return (resolve: (v: unknown) => void) => resolve({ data: null, error: null });
        if (key === "maybeSingle" || key === "single") return async () => ({ data: null, error: null });
        return () => chain;
      },
    },
  );
  return { from: () => chain, rpc: state.rpc } as never;
}

vi.mock("@/lib/api/guards", async (orig) => ({
  ...(await orig<typeof import("@/lib/api/guards")>()),
  withUser: async () => ({ ok: true, ctx: { userId: "11111111-1111-4111-8111-111111111111", service: service(), userMetadata: {} } }),
}));

const CRISIS = "Artık yaşamak istemiyorum, kendime zarar vereceğim.";
const PREP = "22222222-2222-4222-8222-222222222222";
const NODE = "33333333-3333-4333-8333-333333333333";

function post(body: unknown) {
  return new Request("https://cortexplus.app/api/x", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body) });
}

beforeEach(() => {
  state.flag = true;
  state.verdict = ["self-harm/intent"];
  state.moderateCalls = 0;
  state.generate.mockClear();
  state.teacherRun.mockClear();
  state.rpc.mockClear();
  state.record.mockClear();
});

describe("kriz metni tek kaynak", () => {
  it("sohbetin destek yanıtı bayt bayt eskisi; 183 ve 112 var; ses satırı ve düz metin aynı kaynaktan", async () => {
    const { CRISIS_SUPPORT_MESSAGE, CRISIS_SUPPORT_PLAIN, CRISIS_VOICE_LINE, CRISIS_SPOKEN_MESSAGE } = await import("@/lib/safety/crisis-copy");
    const old =
      "Yazdıkların aklıma takıldı ve seni gerçekten önemsiyorum. Şu an zor bir " +
      "şey yaşıyorsan bunu tek başına taşımak zorunda değilsin.\n\n" +
      "Güvendiğin bir yetişkinle — ailenden biri, bir öğretmenin ya da okul " +
      "rehberlik servisi — konuşabilir misin? Ayrıca **ALO 183** Sosyal Destek " +
      "Hattı'nı günün her saati ücretsiz arayabilirsin. Kendine zarar verme " +
      "tehlikesi varsa hemen **112**'yi ara.\n\n" +
      "Hazır olduğunda buradayım; dersine devam etmek istersen birlikte " +
      "bakabiliriz.";
    expect(CRISIS_SUPPORT_MESSAGE).toBe(old);
    const { classify } = await import("@/lib/ai/moderation");
    expect(classify(["self-harm"])).toMatchObject({ action: "support", message: old });
    for (const text of [CRISIS_SUPPORT_PLAIN, CRISIS_VOICE_LINE, CRISIS_SPOKEN_MESSAGE]) {
      expect(text).toContain("183");
      expect(text).toContain("112");
    }
    expect(CRISIS_SUPPORT_PLAIN).not.toContain("**");
  });

  it("sesli öğretmenin yönergesi: bayrak kapalıyken eskisi, açıkken 183 ve ders dışı kısa cevap", async () => {
    const { buildVoiceInstructions, VOICE_MAIN_INSTRUCTION_LINES } = await import("@/lib/tutor/realtime-instructions");
    const { TOPIC_FREEDOM_RULE, OFF_TOPIC_BRIEF_RULE, topicFreedomRule } = await import("@/lib/teacher/topic-freedom");
    const { CRISIS_VOICE_LINE } = await import("@/lib/safety/crisis-copy");
    const off = buildVoiceInstructions({ prep: null, mood: null });
    expect(off.startsWith(`${TOPIC_FREEDOM_RULE}\n\n`)).toBe(true);
    expect(off).toContain(VOICE_MAIN_INSTRUCTION_LINES.join("\n"));
    expect(off).not.toContain(OFF_TOPIC_BRIEF_RULE);
    expect(off).not.toContain(CRISIS_VOICE_LINE);
    const on = buildVoiceInstructions({ prep: null, mood: null, moderationV2: true });
    expect(on).toContain(CRISIS_VOICE_LINE);
    expect(on).toContain(OFF_TOPIC_BRIEF_RULE);
    expect(on).not.toContain("hemen 112'yi aramasını iste.");
    expect(topicFreedomRule(false)).toBe(TOPIC_FREEDOM_RULE);
  });
});

describe("ortak kapı", () => {
  it("bayrak kapalıyken denetim çağrılmaz", async () => {
    state.flag = false;
    const { screenStudentInput } = await import("@/lib/ai/student-input-guard");
    expect(await screenStudentInput(service(), { userId: "u", text: CRISIS, scope: "board" })).toEqual({ blocked: false });
    expect(state.moderateCalls).toBe(0);
  });

  it("kriz: yönlendirme ve iki kayıt (kendi kapsamı + sohbetin destek izi); zararlı istek: kısa ret; temiz: geçer", async () => {
    const { screenStudentInput } = await import("@/lib/ai/student-input-guard");
    const crisis = await screenStudentInput(service(), { userId: "u", text: CRISIS, scope: "board" });
    expect(crisis).toMatchObject({ blocked: true, action: "support" });
    expect(state.record).toHaveBeenCalledTimes(2);
    expect(state.record.mock.calls.map((call) => (call[0] as unknown as { scope: string }).scope)).toEqual(["board", "chat-support"]);
    state.verdict = ["illicit/violent"];
    expect(await screenStudentInput(service(), { userId: "u", text: "x", scope: "board" })).toMatchObject({ blocked: true, action: "block" });
    state.verdict = [];
    expect(await screenStudentInput(service(), { userId: "u", text: "türev nedir", scope: "board" })).toEqual({ blocked: false });
  });
});

describe("her yol: kriz → yönlendirme, üretim yok, kredi düşmüyor", () => {
  const expectSafe = async (response: Response, status = 422) => {
    expect(response.status).toBe(status);
    const body = (await response.json()) as Record<string, unknown>;
    expect(JSON.stringify(body)).toContain("183");
    expect(JSON.stringify(body)).toContain("112");
    expect(body.creditsUsed).toBe(0);
    expect(state.generate).not.toHaveBeenCalled();
    expect(state.teacherRun).not.toHaveBeenCalled();
    expect(state.rpc).not.toHaveBeenCalled();
    return body;
  };

  it("tahta", async () => {
    const { POST } = await import("@/app/api/learning/board/route");
    const { draftScope } = await import("@/lib/student/draft-scope");
    const body = await expectSafe(await POST(post({ boardQuestion: CRISIS, requestId: crypto.randomUUID(),
      account: draftScope("11111111-1111-4111-8111-111111111111") })));
    expect(body.code).toBe("safety_support");
  });

  it("Anlatarak Öğren", async () => {
    const { POST } = await import("@/app/api/learning/explain/route");
    await expectSafe(await POST(post({ explanation: CRISIS, topic: "Hücre" })));
  });

  it("Eğitmene Sor (güvenli cevap konuşmaya düşer)", async () => {
    const { POST } = await import("@/app/api/learning/exam-prep/coach/route");
    const body = await expectSafe(await POST(post({ prepId: PREP, nodeId: NODE, itemText: "Soru", messages: [{ role: "user", content: CRISIS }] })), 200);
    expect(body.safety).toBe("support");
  });

  it("sohbetle kurulum", async () => {
    const { POST } = await import("@/app/api/learning/exam-prep/intake/route");
    await expectSafe(await POST(post({ messages: [{ role: "user", content: CRISIS }] })));
  });

  it("Sözlü Sınav (stüdyo notlaması)", async () => {
    const { POST } = await import("@/app/api/learning/oral/grade/route");
    await expectSafe(await POST(post({ title: "Sözlü", items: [{ prompt: "Hücre nedir?", answer: CRISIS }] })));
  });

  it("canlı sesli öğretmen: güvenli cümleler seslendirilir, model ve araştırma çağrılmaz", async () => {
    const { runVoiceTurn } = await import("@/lib/tutor/realtime/voice-turn");
    const { CRISIS_SPOKEN_MESSAGE } = await import("@/lib/safety/crisis-copy");
    const llm = vi.fn(async () => undefined);
    const searchWeb = vi.fn(async () => null);
    const spoken: string[] = [];
    const events: { t: string }[] = [];
    await runVoiceTurn(
      { kind: "speech", audioParts: [], priorText: [CRISIS], imageDataUrl: null, voice: "marin", speed: 1, history: [], seedHistory: [], instructions: "", greeting: "" } as never,
      {
        now: () => 0,
        stt: async () => ({ text: "", uncertain: [], model: "m", fallback: false, seconds: 1 }),
        llm,
        tts: async (input) => {
          spoken.push(input.text);
          return { audio: Buffer.from("a"), chars: input.text.length };
        },
        filler: async () => null,
        searchDocuments: async () => [],
        searchWeb,
        ttsModel: "tts",
        usage: () => undefined,
        log: () => undefined,
        screen: async () => CRISIS_SPOKEN_MESSAGE,
      },
      (event) => events.push(event as { t: string }),
      new AbortController().signal,
    );
    expect(llm).not.toHaveBeenCalled();
    expect(searchWeb).not.toHaveBeenCalled();
    expect(spoken.join(" ")).toBe(CRISIS_SPOKEN_MESSAGE);
    expect(events.at(-1)).toMatchObject({ t: "done", text: CRISIS_SPOKEN_MESSAGE });
  });

  it("hazırlık yolundaki sözlü: denetim hakem notlamadan ve sahiplenmeden önce; sesli tur denetimi fikstürde kapalı", () => {
    const complete = readFileSync("src/lib/learning/node/complete.ts", "utf8");
    const screen = complete.indexOf('scope: "oral"');
    expect(screen).toBeGreaterThan(0);
    expect(screen).toBeLessThan(complete.indexOf("const claim ="));
    expect(readFileSync("src/lib/tutor/realtime/fixture.ts", "utf8")).toContain("screen: false");
  });
});
