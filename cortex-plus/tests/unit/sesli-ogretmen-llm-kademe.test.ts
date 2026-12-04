import { beforeEach, describe, expect, it, vi } from "vitest";
import type OpenAI from "openai";
import {
  effortRejected,
  resetVoiceEffortForTests,
  streamVoiceAnswer,
  VOICE_REASONING_EFFORT,
  VOICE_REASONING_LADDER,
} from "@/lib/tutor/realtime/voice-llm";

/*
  Sesli öğretmenin metin modeli çağrısı: düşünme kademesi ve araç (4 Aralık 2026). Canlı ölçümde yakalandı: model
  "minimal" kademesini tanımıyordu ve sohbet ucunda araç tanımıyla birlikte yalnız "none" kabul ediyordu; kod "low"a
  düşüp yine reddedildiği için araç açık her tur "Cevabımı şu an hazırlayamadım" ile bitiyordu. Sahte istemci gerçek
  API'nin hata biçimini (400 + ileti) taklit eder.
*/

type Body = { reasoning_effort?: string; tools?: unknown[] };

function apiError(message: string) {
  return Object.assign(new Error(message), { status: 400 });
}

function stream(text: string) {
  return (async function* () {
    yield { choices: [{ delta: { content: text } }] };
    yield { choices: [], usage: { prompt_tokens: 10, completion_tokens: 5 } };
  })();
}

/** Gerçek davranış: none/low/medium/high/xhigh tanınır, "minimal" tanınmaz; araçla yalnız "none". */
function fakeClient(rules: { accepts: (body: Body) => string | null }) {
  const create = vi.fn(async (body: Body) => {
    const problem = rules.accepts(body);
    if (problem) throw apiError(problem);
    return stream("Cevap.");
  });
  return { client: { chat: { completions: { create } } } as unknown as OpenAI, create };
}

const lunaLike = (body: Body) => {
  const effort = body.reasoning_effort;
  if (effort === "minimal")
    return "Unsupported value: 'reasoning_effort' does not support 'minimal' with this model. Supported values are: 'none', 'low', 'medium', 'high', and 'xhigh'.";
  if (body.tools?.length && effort && effort !== "none")
    return "Function tools with reasoning_effort are not supported for this model in /v1/chat/completions. To use function tools, use /v1/responses or set reasoning_effort to 'none'.";
  return null;
};

async function ask(client: OpenAI, tools: boolean) {
  let text = "";
  await streamVoiceAnswer(client, {
    model: "gpt-6-luna",
    messages: [{ role: "user", content: "Soru" }],
    tools,
    signal: new AbortController().signal,
    onEvent: (event) => {
      if (event.type === "text") text += event.text;
    },
  });
  return text;
}

beforeEach(() => {
  resetVoiceEffortForTests();
  vi.spyOn(console, "warn").mockImplementation(() => undefined);
});

describe("sesli öğretmen: düşünme kademesi", () => {
  it("en düşük kademe 'none'; araçlı ve araçsız tur tek çağrıda cevap alır", async () => {
    expect(VOICE_REASONING_EFFORT).toBe("none");
    expect(VOICE_REASONING_LADDER[0]).toBe("none");
    const { client, create } = fakeClient({ accepts: lunaLike });
    expect(await ask(client, true)).toBe("Cevap.");
    expect(await ask(client, false)).toBe("Cevap.");
    expect(create).toHaveBeenCalledTimes(2);
    expect(create.mock.calls.map(([body]) => (body as Body).reasoning_effort)).toEqual(["none", "none"]);
    expect((create.mock.calls[0]![0] as Body).tools).toHaveLength(1);
  });

  it("model 'none'u reddederse merdivende yukarı çıkar ve kabul edilen kademeyi hatırlar", async () => {
    const { client, create } = fakeClient({
      accepts: (body) =>
        body.reasoning_effort === "none" ? "Unsupported value: 'reasoning_effort' does not support 'none' with this model." : null,
    });
    expect(await ask(client, false)).toBe("Cevap.");
    expect(await ask(client, false)).toBe("Cevap.");
    expect(create.mock.calls.map(([body]) => (body as Body).reasoning_effort)).toEqual(["none", "minimal", "minimal"]);
  });

  it("araçla hiçbir kademe kabul edilmezse cevap araçsız yazılır: tur düşmez", async () => {
    const { client, create } = fakeClient({
      accepts: (body) => (body.tools?.length ? "Function tools with reasoning_effort are not supported for this model." : null),
    });
    expect(await ask(client, true)).toBe("Cevap.");
    const last = create.mock.calls.at(-1)![0] as Body;
    expect(last.tools).toBeUndefined();
    expect(last.reasoning_effort).toBe("none");
    // Sonraki araçlı tur doğrudan araçsız gider (yeniden reddedilmez).
    create.mockClear();
    expect(await ask(client, true)).toBe("Cevap.");
    expect(create).toHaveBeenCalledTimes(1);
  });

  it("kademe dışı hata (ağ, 500, iptal) yeniden denenmez, çağırana fırlar", async () => {
    const create = vi.fn(async () => {
      throw Object.assign(new Error("Internal error"), { status: 500 });
    });
    const client = { chat: { completions: { create } } } as unknown as OpenAI;
    await expect(ask(client, true)).rejects.toThrow("Internal error");
    expect(create).toHaveBeenCalledTimes(1);
    expect(effortRejected(Object.assign(new Error("reasoning_effort bad"), { status: 400 }))).toBe(true);
    expect(effortRejected(Object.assign(new Error("Unsupported value: 'temperature'"), { status: 400 }))).toBe(false);
  });
});
