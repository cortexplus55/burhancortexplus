import { afterEach, expect, it, vi } from "vitest";
import { LIVE_MODELS } from "@/lib/ai/model-retirement";

// Gerçek SDK, multipart, SSE, akışlı PCM, WAV ve NDJSON. Yalnız dış taşıma
// bellek içinde yanıtlanır. Hiçbir istek gerçek fetch veya WebSocket'e düşmez.
function installTransport(fault?: "stt-usage" | "no-chat-usage" | "stt-429" | "llm-400" | "speech-retry" | "socket-failure" | "no-usage" | "llm-usage" | "silent" | "wrong-text" | "wrong-audio" | "unexplained" | "contradictory-text" | "contradictory-audio", lesson?: string) {
  vi.stubEnv("OPENAI_API_KEY", "offline-test-only");
  vi.stubEnv("OPENAI_BASE_URL", "https://api.openai.com/v1");
  vi.stubEnv("OPENAI_LOG", "off");
  vi.stubEnv("OPENAI_FAILOVER", "off");
  vi.stubEnv("OPENAI_CONTENT_MODEL", LIVE_MODELS.content);
  vi.stubEnv("OPENAI_TTS_MODEL", LIVE_MODELS.speech);
  vi.stubEnv("OPENAI_TTS_FALLBACK_MODEL", LIVE_MODELS.speech);

  const spoken: string[] = [];
  const sockets: { url: string; voice: string; speed: number }[] = [];
  const uploads: { model: unknown; language: unknown; bytes: number }[] = [];
  const chats: { model: string; stream: boolean; heard: boolean }[] = [];
  const first = fault === "wrong-text" ? "Kırk iki değil." : "Kırk iki.";
  const second = fault === "unexplained" ? "Sonuç bu." : fault === "contradictory-text"
    ? "Yedi grupta altışar nesne otuz iki eder." : "Yedi grupta altışar nesneyi topladım.";
  const outputLimits: number[] = [];
  class Socket extends EventTarget {
    onopen?: () => void;
    onmessage?: (event: { data: string }) => void;
    text = "";
    url: string;
    constructor(url: string) {
      super();
      this.url = url;
      queueMicrotask(() => this.onopen?.());
    }
    close() {}
    send(raw: string) {
      const event = JSON.parse(raw);
      if (event.type === "session.update") {
        const { voice, speed } = event.session.audio.output;
        sockets.push({ url: this.url, voice, speed });
      } else if (event.type === "conversation.item.create") {
        this.text = event.item.content[0].text;
        spoken.push(this.text);
      } else if (event.type === "response.create") {
        if (event.response) outputLimits.push(event.response.max_output_tokens);
        const emit = (data: object) => {
          const packet = { data: JSON.stringify(data) };
          this.dispatchEvent(new MessageEvent("message", packet));
          this.onmessage?.(packet);
        };
        // İkinci cümleyi sessiz bırakarak yalnız ilk parçayı denetleyen bir testi yakala.
        if (fault === "socket-failure") {
          emit({ type: "error", error: { code: "server_error" } });
          return;
        }
        const silent = fault === "silent" && spoken.length === 3;
        // 24 kHz'de 100 Hz kare dalga. Genlik cümleyi tanımlar, iki parça toplam 500 ms.
        const pcm = Buffer.alloc(12_000);
        for (let i = 0; !silent && i < pcm.length / 2; i++) {
          pcm.writeInt16LE((i % 240 < 120 ? 1 : -1) * spoken.length * 1_000, i * 2);
        }
        const delta = pcm.toString("base64");
        emit({ type: "response.output_audio.delta", delta });
        emit({ type: "response.output_audio.delta", delta });
        emit({ type: "response.output_audio_transcript.done", transcript: fault === "speech-retry" ? "Başka bir cümle." : this.text });
        emit({ type: "response.done", response: { status: "completed", usage: fault === "no-usage" ? null : { input_tokens: 8, output_tokens: 16, output_token_details: { audio_tokens: 14, text_tokens: 2 } } } });
      }
    }
  }
  vi.stubGlobal("WebSocket", Socket);
  const transport: typeof fetch = async (url, init) => {
    const request = new Request(url, init);
    if (request.url === "https://api.openai.com/v1/audio/transcriptions") {
      const form = await request.formData();
      const file = form.get("file");
      if (!(file instanceof File) || file.type !== "audio/wav") throw new Error("wav_missing");
      uploads.push({ model: form.get("model"), language: form.get("language"), bytes: file.size });
      if (fault === "stt-429") return new Response("limited", { status: 429 });
      const answer = lesson ? spoken.slice(1).join(" ") : fault === "wrong-audio" ? "Kırk beş." : fault === "contradictory-audio"
        ? "42. Yedi grupta altışar nesne otuz iki eder." : "42. " + second;
      return Response.json({ text: uploads.length === 1 ? spoken[0] : answer,
        usage: fault === "stt-usage" ? undefined : { type: "duration", seconds: (file.size - 44) / 32000 } });
    }
    if (request.url === "https://api.openai.com/v1/chat/completions") {
      const { model, stream, messages } = await request.json();
      chats.push({ model, stream, heard: JSON.stringify(messages).includes("Yedi kere altı") });
      if (fault === "llm-400") return Response.json({ error: { message: "unsupported reasoning_effort" } }, { status: 400 });
      const parts = (lesson ? [lesson] : [first + " ", second]).map((content) => ({ choices: [{ index: 0, delta: { content } }] }));
      const usage = { choices: [], usage: { prompt_tokens: fault === "llm-usage" ? 32769 : 70, completion_tokens: 11, total_tokens: 81 } };
      const sse = (fault === "no-chat-usage" ? parts : [...parts, usage]).map((p) => "data: " + JSON.stringify(p) + "\n\n").join("");
      return new Response(sse + "data: [DONE]\n\n", { headers: { "Content-Type": "text/event-stream" } });
    }
    throw new Error("unexpected_openai_request");
  };
  vi.stubGlobal("fetch", transport);
  return { sockets, spoken, uploads, chats, outputLimits };
}

afterEach(() => {
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
});

it("Bilge, iki cümleyi OpenAI istemcisinden alıp sıralı tek WAV olarak doğrular", async () => {
  const wire = installTransport();
  const { runBilgeTurn } = await import("../live/bilge-harness");
  const { summary, wav } = await runBilgeTurn();
  expect(wire.sockets).toEqual(Array(3).fill({
    url: "wss://api.openai.com/v1/realtime?model=" + LIVE_MODELS.speech, voice: "marin", speed: 1,
  }));
  expect(wire.chats).toEqual([{ model: LIVE_MODELS.content, stream: true, heard: true }]);
  expect(wire.uploads).toEqual([16_044, 32_044].map((bytes) => ({ model: LIVE_MODELS.transcribe, language: "tr", bytes })));
  expect(wire.spoken.slice(1)).toEqual(["Kırk iki.", "Yedi grupta altışar nesneyi topladım."]);
  expect(summary.overlap).toBe(1);
  expect(summary.levelsDbfs[0]).toBeCloseTo(-24.29, 1);
  expect(summary.levelsDbfs[1]).toBeCloseTo(-20.77, 1);
  expect(summary.firstAudioMs).toBeGreaterThanOrEqual(0);
  // 16 kHz'e dönüştürülen iki cümlede geçişten uzak birer örnek.
  expect(wav.readInt16LE(44 + 8_060)).toBe(2_000);
  expect(wav.readInt16LE(44 + 24_060)).toBe(3_000);
});

it.each([
  ["silent", "bilge_silent_audio"],
  ["wrong-text", "bilge_wrong_answer"],
  ["wrong-audio", "bilge_wrong_answer"],
  ["unexplained", "bilge_wrong_answer"],
  ["contradictory-text", "bilge_wrong_answer"],
  ["contradictory-audio", "bilge_wrong_answer"],
] as const)("Bilge, %s durumunda başarılı sayılmaz", async (fault, reason) => {
  const wire = installTransport(fault);
  const { runBilgeTurn } = await import("../live/bilge-harness");
  await expect(runBilgeTurn()).rejects.toThrow(reason);
  expect(wire.uploads.length).toBe(fault.endsWith("-audio") ? 2 : 1);
});

it.each([false, true])("10.3 • beş turluk model taşımasını çevrim dışı sınar, ipucu sızıntısı varsa geçmez (%s)", async leak => {
  const { runBilgeTurn } = await import("../live/bilge-harness");
  const { runPedagogy } = await import("../live/bilge-pedagogy");
  const scripted = [
    "Yedi eş grupta altışar nesne kırk iki eder.\n[[tahta|formula|Çarpma|7 × 6 = 42]]",
    "Altıyı yedi defa topladığımızda kırk iki eder.",
    "On üç toplamanın sonucudur. Çarpmada ise sonuç kırk iki.",
    leak ? "Dördü sekiz kez topla. Sekiz kere dört kaç eder?" : "Sekiz kere dört kaç eder?",
    "Doğru, sekiz grupta dörder nesne otuz iki eder.",
  ];
  let calls = 0;
  const report = await runPedagogy(async trial => {
    expect(trial?.history).toHaveLength(calls * 2);
    const wire = installTransport(undefined, scripted[calls++]);
    const result = await runBilgeTurn(trial);
    expect(wire.chats).toHaveLength(1);
    expect(wire.uploads).toHaveLength(2);
    return result;
  });
  expect(calls).toBe(5);
  expect(report.passed, JSON.stringify(report.turns.map(turn => turn.checks))).toBe(!leak);
  expect(report.turns[0].firstCardMs).toBeTypeOf("number");
  expect(report.turns[0].cardMinusAudioMs).toBeTypeOf("number");
  expect(report.turns.every(turn => turn.audioDurationMs > 0)).toBe(true);
  expect(report.turns[3].checks.textOk).toBe(!leak);
  expect(report.turns[3].checks.speechOk).toBe(!leak);
  expect(report.turns[4].checks.textOk).toBe(true);
});

it.each([
  [0, "Yedi grupta kırk iki değil, otuz iki nesne var."],
  [0, "Yedi grupta toplam 42. Sonuç 32."],
  [1, "Altıyı yedi kez topla. Sonuç eksi kırk iki."],
  [2, "Çarpma toplama değildir. Sonuç 42,5."],
  [4, "Evet, 8 × 4 = 42."],
  [4, "Doğru, sekiz grupta dörder nesne kırk iki eder."],
  [4, "32 değil, 42."],
  [4, "Doğru, otuz iki değilmiş."],
  [4, "32"],
  [4, "Doğru, yedi grupta altışar nesne otuz iki eder."],
  [4, "Doğru, sekiz grupta sekizer nesne otuz iki eder."],
  [0, "Sekiz grupta dörder nesne kırk iki eder."],
] as const)("10.3 · yanlış veya gerekçesiz yanıt geçmez · %i · %s", async (index, answer) => {
  const { topicChecks } = await import("../live/bilge-pedagogy");
  expect(topicChecks(index, answer)).toBe(false);
});

it.each([
  [0, "Grupta toplam 42 tane var."],
  [0, "7 × 7 = 42. Yedi grupta altışar nesne var."],
  [1, "Altı artı yedi eşittir kırk iki. Böyle topla."],
  [1, "Altıyı altı kez topladığımızda kırk iki eder."],
  [1, "6 + 6 + 6 = 42."],
  [2, "Çarpma toplama demektir. Yedi artı altı kırk iki eder."],
  [2, "7 × 6 = 13, 7 + 6 = 42. Çarpma ile toplama farklıdır."],
  [3, "8 + 4 kaç eder?"],
  [3, "8 ÷ 4 kaçtır?"],
  [3, "8 ile 4 kaç eder?"],
  [4, "Doğru, 8 + 4 = 32."],
  [4, "Evet, sekiz grupta dörder var. Sekiz artı dört otuz iki eder."],
] as const)("10.3 · aynı sayılarla yanlış işlem veya eksik yöntem · %i · %s", async (index, answer) => {
  const { topicChecks } = await import("../live/bilge-pedagogy");
  expect(topicChecks(index, answer)).toBe(false);
});

it.each([
  [0, "Altı grupta yedişer nesne kırk iki eder."],
  [1, "6 + 6 + 6 + 6 + 6 + 6 + 6 = 42."],
  [1, "Yediyi altı kez toplarsan sonuç kırk iki."],
  [2, "7 + 6 = 13 toplama. Çarpma ise 7 × 6 = 42."],
  [3, "Peki, 8 × 4 kaç eder?"],
  [3, "8x4 kaçtır?"],
  [3, "Sekiz ile dört çarpımı kaçtır?"],
  [4, "Evet, 8 × 4 = 32."],
] as const)("10.3 · geçerli işlem ve yöntem · %i · %s", async (index, answer) => {
  const { topicChecks } = await import("../live/bilge-pedagogy");
  expect(topicChecks(index, answer)).toBe(true);
});

it("10.3 · kısa turda yöntem ifadesi hatalı işlemi örtemez", async () => {
  const { shortMultiplicationAnswer } = await import("../live/bilge-pedagogy");
  expect(shortMultiplicationAnswer("7 + 6 = 42. Yedi grupta altışar tane var.")).toBe(false);
  expect(shortMultiplicationAnswer("Yedi grupta altışar tane var. Yedi kere altı kırk iki eder.")).toBe(true);
});

it("QA · tek rezervasyonla aynı SDK üzerinden bir temel ve beş öğretim turu", async () => {
  const wire = [installTransport()];
  const { BilgeBudget } = await import("../live/bilge-budget");
  const { runBilgeTurn } = await import("../live/bilge-harness");
  const { runPedagogy } = await import("../live/bilge-pedagogy");
  const budget = new BilgeBudget(6, Date.now()+60_000);
  const script = [
    "Yedi eş grupta altışar nesne kırk iki eder.\n[[tahta|formula|Çarpma|7 × 6 = 42]]",
    "Altıyı yedi defa topladığımızda kırk iki eder.",
    "On üç toplamanın sonucudur. Çarpmada ise sonuç kırk iki.",
    "Sekiz kere dört kaç eder?",
    "Doğru, sekiz grupta dörder nesne otuz iki eder.",
  ];
  await budget.turn(0, () => runBilgeTurn());
  const report = await runPedagogy(trial => {
    const i = trial!.history.length / 2;
    wire.push(installTransport(undefined, script[i]));
    return budget.turn(1+i, () => runBilgeTurn(trial));
  });
  expect(report.passed).toBe(true);
  expect(budget.plan).toEqual({ turns:6, nanoUSD:762320000, stt:12, llm:6, utterances:28 });
  expect(wire.flatMap(w=>w.uploads)).toHaveLength(12);
  expect(wire.flatMap(w=>w.sockets)).toHaveLength(14);
  expect(wire.flatMap(w=>w.outputLimits)).toEqual(Array(14).fill(1024));
  expect(wire.flatMap(w=>w.chats)).toHaveLength(6);
  expect(budget.state).toEqual({turns:6, closed:true, committed:423_990_400});
  const calls = budget.usage;
  expect(calls).toHaveLength(32);
  expect(calls.map(c => c.call)).toEqual(Array.from({ length: 32 }, (_, i) => i + 1));
  expect(calls.filter(c => c.scope === "qa")).toHaveLength(12);
  expect(calls.filter(c => c.scope === "lesson")).toHaveLength(20);
  for (let turn = 1; turn <= 6; turn++) {
    const items = calls.filter(c => c.turn === turn);
    expect(items[0]).toMatchObject({ scope: "qa", purpose: "qa_student_audio", usage: { audioTokens: 14, textTokens: 2 } });
    expect(items[1]).toMatchObject({ scope: "lesson", purpose: "student_stt", usage: { seconds: 0.5 } });
    expect(items[2]).toMatchObject({ scope: "lesson", purpose: "teaching", usage: { inputTokens: 70, outputTokens: 11 } });
    expect(items.at(-1)).toMatchObject({ scope: "qa", purpose: "qa_answer_stt" });
  }
  expect(calls.reduce((sum, c) => sum + c.reservedNanoUSD, 0)).toBe(budget.state.committed);
  expect(calls.every(c => c.usage && c.billedNanoUSD === null)).toBe(true);
  expect(JSON.stringify(calls)).not.toMatch(/Yedi|Kırk|offline-test|Bearer|api.openai|ses.wav/i);
  const extra = vi.fn();
  await expect(budget.turn(6,extra)).rejects.toThrow("budget_order");
  expect(extra).not.toHaveBeenCalled();
});

it.each([
  ["stt-usage", 1, 0], ["stt-429", 1, 0], ["llm-400", 1, 1], ["speech-retry", 0, 0], ["socket-failure", 0, 0], ["no-usage", 0, 0],
] as const)("QA · %s sonrasında aynı ücrete ikinci istek çıkmaz", async (fault, stt, llm) => {
  const wire = installTransport(fault);
  const { BilgeBudget } = await import("../live/bilge-budget");
  const { runBilgeTurn } = await import("../live/bilge-harness");
  const budget = new BilgeBudget(6, Date.now()+60_000);
  await expect(budget.turn(0, () => runBilgeTurn())).rejects.toThrow();
  expect(wire.uploads).toHaveLength(stt);
  expect(wire.chats).toHaveLength(llm);
  expect(wire.outputLimits).toEqual([1024]);
  expect(budget.state.closed).toBe(true);
  await expect(budget.turn(0, () => runBilgeTurn())).rejects.toThrow("budget_order");
  expect(wire.outputLimits).toEqual([1024]);
});

it.each(["llm-usage", "no-chat-usage"] as const)("QA · %s sonraki isteği kapatır", async fault => {
  const wire = installTransport(fault);
  const { BilgeBudget } = await import("../live/bilge-budget");
  const { runBilgeTurn } = await import("../live/bilge-harness");
  const budget = new BilgeBudget(6, Date.now()+60_000);
  await expect(budget.turn(0, () => runBilgeTurn())).rejects.toThrow();
  expect(wire.chats).toHaveLength(1);
  expect(wire.uploads).toHaveLength(1);
  expect(budget.usage.find(c => c.purpose === "teaching")?.usage).toBeNull();
  expect(budget.state.closed).toBe(true);
  await expect(budget.turn(1, () => runBilgeTurn())).rejects.toThrow("budget_order");
});

it.each(["paid", "founder", "gift"] as const)("K094 • %s oturumunda bir söz, üç çağrı, dört kalem, tek kayıt", async access => {
  const transport = installTransport();
  // Canlı koşucu defteri kapatır. Bu yerel test gerçek kayıt kodunu yalnız bellek DB'siyle çalıştırır.
  vi.resetModules();
  vi.doUnmock("@/lib/credits/service");
  vi.doMock("@/lib/ai/speech-health", () => ({ noteSpeechSuccess() {}, noteSpeechModelMissing: async () => {} }));
  const { voiceTurnDeps } = await import("@/lib/tutor/realtime/voice-turn-deps");
  const saved: { metering: { operation: string; turn: string; response: string; stage: string; basis: string } }[] = [];
  const db = { from: (table: string) => table === "ai_model_prices" ? { select: async () => ({ data: [] }) }
    : { insert: async (row: typeof saved[number]) => { saved.push(row); return { error: null }; } } };
  const { deps, flushUsage } = voiceTurnDeps(db as never, "synthetic", {
    session: { id: "secret-session", access }, documents: false, screen: false,
  });
  const signal = new AbortController().signal;
  const audio = new File([new Uint8Array(16044)], "one.wav", { type: "audio/wav" });
  const result = await deps.stt(audio, signal);
  deps.usage({ kind: "stt", model: result.model, tokensIn: 2, tokensOut: 0 });
  await deps.llm({ signal, tools: false, messages: [{ role: "user", content: "Yedi kere altı" }], onEvent: () => {} });
  const tts = await deps.tts({ text: "Kırk iki.", voice: "marin", speed: 1, signal });
  for (const row of tts.usage ?? []) deps.usage({ ...row, kind: "tts" });
  await flushUsage();
  await flushUsage();
  expect([transport.chats.length, transport.uploads.length, transport.spoken.length]).toEqual([1, 1, 1]);
  const traces = saved.map(row => row.metering);
  expect(traces.map(t => t.stage)).toEqual(["stt", "llm", "tts", "tts"]);
  expect(traces.map(t => t.basis)).toEqual(Array(4).fill(access === "gift" ? "gift" : access === "founder" ? "exempt" : "voice_meter"));
  expect(new Set(traces.map(t => t.response)).size).toBe(3);
  expect(new Set(traces.map(t => t.operation)).size).toBe(1);
  expect(new Set(traces.map(t => t.turn)).size).toBe(1);
  expect(JSON.stringify(saved)).not.toMatch(/secret-session|Yedi kere|Kırk iki/);
});
