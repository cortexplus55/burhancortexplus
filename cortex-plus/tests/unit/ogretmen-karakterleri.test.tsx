// @vitest-environment jsdom
import { createHash } from "node:crypto";
import { existsSync, readFileSync, statSync } from "node:fs";
import path from "node:path";
import { afterEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";

/*
  Öğretmen karakterleri (10 Aralık 2026, PR-3): Aras (net ve öz), Bilge (sakin ve sabırlı, varsayılan), Duru (canlı ve
  neşeli). Karakter yalnız üslubu ve sesi değiştirir; doğruluk, kaynak ve pedagoji değişmez.
  - Varsayılan Bilge bugünkü davranışın aynısıdır: üslup satırı boş, ses `marin`, ton `TUTOR_SPEECH_STYLE`; istem ve ses
    önbelleği anahtarı bayt bayt aynı.
  - Üslup satırı en çok 400, kısa hâli 160 karakter; doğruluk, kaynak, sayı, kredi, sınav sözü geçmez.
  - Eski ses tercihi kaybolmaz: `marin` Bilge, `cedar` Aras. Sunucu yalnız karakter seslerini kabul eder.
  - İçerik motorları (ders, test, kart, podcast, video, deneme) karakteri okumaz.
  - Ses örnekleri statik dosya; metinleri karakter dosyasıyla birebir, en çok 8 sn ve 150 KB.
*/

const mocks = vi.hoisted(() => ({ guard: vi.fn(), synth: vi.fn() }));
vi.mock("@/lib/api/guards", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/api/guards")>()),
  withUser: mocks.guard,
}));
vi.mock("@/lib/learning/audio-cache", () => ({ synthesizeCharged: mocks.synth }));
vi.mock("@/lib/platform/native", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/platform/native")>()),
  isNativeApp: () => true,
}));

const ROOT = process.cwd();
const read = (file: string) => readFileSync(path.join(ROOT, file), "utf8");

afterEach(() => {
  cleanup();
  vi.clearAllMocks();
  vi.unstubAllGlobals();
  window.localStorage.clear();
});

describe("tek kaynak (characters.ts)", async () => {
  const ch = await import("@/lib/teacher/characters");

  it("üç karakter; varsayılan Bilge ortada; tarifler iş emrindeki gibi", () => {
    expect(ch.TEACHER_CHARACTERS.map((item) => [item.id, item.name, item.tag])).toEqual([
      ["aras", "Aras", "Net ve öz"],
      ["bilge", "Bilge", "Sakin ve sabırlı"],
      ["duru", "Duru", "Canlı ve neşeli"],
    ]);
    expect(ch.DEFAULT_TEACHER_CHARACTER).toBe("bilge");
    expect(ch.teacherCharacter("bilinmeyen").id).toBe("bilge");
    expect(ch.teacherCharacter(undefined).id).toBe("bilge");
  });

  it("Bilge bugünkü davranışın aynısı: satır yok, ses marin, ton bugünkü metin (bayt bayt)", () => {
    const bilge = ch.teacherCharacter("bilge");
    // P5 (17 Aralık 2026): Bilge'nin üslup satırı var ama yalnız `teacher_face` bayrağıyla isteme girer.
    expect(ch.characterPromptLine("bilge")).toBe("");
    expect(ch.characterPromptLine(undefined)).toBe("");
    expect(ch.characterPromptLine("bilge", { withDefault: true })).toContain("Bilge, sakin ve sabırlı");
    expect(ch.characterPromptLine("aras", { withDefault: true })).toBe(ch.characterPromptLine("aras"));
    expect(bilge.shortLine).toBe("");
    expect(bilge.voice).toBe("marin");
    expect(ch.TUTOR_SPEECH_STYLE).toBe(
      "Türkçe konuşan, sıcak, sabırlı ve samimi bir özel ders öğretmenisin; öğrencine birebir anlatıyorsun. Doğal hızda, " +
        "akıcı ve canlı konuş: takdir ve cesaretlendirme cümlelerinde sesine içten bir gülümseme kat, açıklamada sakin ve net ol, " +
        "soruyu merak uyandıran bir tonla sor. Tıbbi, bilimsel ve yabancı kökenli terimleri (ilaç, hastalık, anatomi, hukuk ve " +
        "mühendislik terimleri) Türkiye'deki hekimlerin ve öğretmenlerin söylediği doğal telaffuzla oku; Latince ve İngilizce " +
        "kökenli adları harf harf heceleme. Ses yüksekliğini sabit tut.",
    );
    expect(bilge.speechInstructions).toBe(ch.TUTOR_SPEECH_STYLE);
  });

  it("üslup satırı sınırlı ve yalnız üslup söyler (doğruluk, kaynak, sayı, kredi, sınav yok)", () => {
    for (const character of ch.TEACHER_CHARACTERS) {
      expect(character.promptLine.length, character.id).toBeLessThanOrEqual(400);
      expect(character.shortLine.length, character.id).toBeLessThanOrEqual(160);
      for (const line of [character.promptLine, character.shortLine]) {
        expect(line, character.id).not.toMatch(/kaynak|belge|kredi|sınav|doğru|yanlış|puan|kural|\d/i);
      }
    }
    expect(ch.characterPromptLine("aras")).toContain("Kısa cümleler");
    expect(ch.characterPromptLine("duru")).toContain("benzetme");
  });

  it("eski ses tercihi kaybolmaz: marin Bilge, cedar Aras; bilinmeyen ses Bilge", () => {
    expect(ch.teacherCharacterByVoice("marin").id).toBe("bilge");
    expect(ch.teacherCharacterByVoice("cedar").id).toBe("aras");
    expect(ch.teacherCharacterByVoice("coral").id).toBe("duru");
    expect(ch.teacherCharacterByVoice("alloy").id).toBe("bilge");
    expect(new Set(ch.TEACHER_CHARACTER_VOICES).size).toBe(3);
    expect(ch.teacherCharacterFromMetadata({ teacher_character: "duru" })).toBe("duru");
    expect(ch.teacherCharacterFromMetadata({ teacher_character: "kötü" })).toBe("bilge");
    expect(ch.teacherCharacterFromMetadata(undefined)).toBe("bilge");
  });
});

describe("seslendirme ve önbellek anahtarı", async () => {
  const speech = await import("@/lib/ai/speech");
  const { env } = await import("@/lib/env");

  it("varsayılanda üslup 'tutor', ses marin ve anahtar eskisiyle birebir", () => {
    for (const value of [undefined, "bilge", "bilinmeyen"]) expect(speech.tutorSpeechStyle(value)).toBe("tutor");
    expect(speech.voiceFor("ada", "tutor")).toBe("marin");
    const text = "Mitoz ikiye bölünür.";
    const expected = createHash("sha256").update(`${env.OPENAI_TTS_MODEL}|marin|tutor|${text}`).digest("hex");
    expect(speech.audioHash(text, "ada", "tutor")).toBe(expected);
    // Üslupsuz (podcast) anahtar: 10 Aralık 2026'dan beri Ada'nın sesi `shimmer` (Realtime listesinde `nova` yok).
    expect(speech.audioHash(text, "ada")).toBe(createHash("sha256").update(`${env.OPENAI_TTS_MODEL}|shimmer|${text}`).digest("hex"));
    // Ses modeli geçişinden önceki anahtar eskisiyle birebir: eski bölümler ücretsiz çalmaya devam eder.
    expect(speech.legacyAudioHash(text, "ada", "tutor")).toBe(createHash("sha256").update(`gpt-4o-mini-tts|marin|tutor|${text}`).digest("hex"));
    expect(speech.legacyAudioHash(text, "ada")).toBe(createHash("sha256").update(`gpt-4o-mini-tts|nova|${text}`).digest("hex"));
    expect(speech.legacyAudioHash(text, "kerem")).toBe(createHash("sha256").update(`gpt-4o-mini-tts|onyx|${text}`).digest("hex"));
  });

  it("Aras ve Duru kendi sesi ve üslubuyla ayrı anahtar alır", () => {
    expect(speech.tutorSpeechStyle("aras")).toBe("tutor:aras");
    expect(speech.tutorSpeechStyle("duru")).toBe("tutor:duru");
    expect(speech.voiceFor("ada", "tutor:aras")).toBe("cedar");
    expect(speech.voiceFor("ada", "tutor:duru")).toBe("coral");
    const keys = new Set(["tutor", "tutor:aras", "tutor:duru"].map((style) => speech.audioHash("aynı", "ada", style as never)));
    expect(keys.size).toBe(3);
  });
});

describe("istemler", async () => {
  const { buildVoiceInstructions } = await import("@/lib/tutor/realtime-instructions");
  const { TOPIC_FREEDOM_RULE } = await import("@/lib/teacher/topic-freedom");
  const ch = await import("@/lib/teacher/characters");

  it("sesli öğretmen yönergesi: varsayılanda birebir aynı; karakter satırı doğruluk kurallarından sonra", () => {
    const base = buildVoiceInstructions({ prep: null });
    expect(buildVoiceInstructions({ prep: null, character: "bilge" })).toBe(base);
    expect(buildVoiceInstructions({ prep: null, character: null })).toBe(base);
    const aras = buildVoiceInstructions({ prep: null, character: "aras" });
    expect(aras.startsWith(TOPIC_FREEDOM_RULE)).toBe(true);
    expect(aras).toBe(`${base}\n\n${ch.characterPromptLine("aras")}`);
  });

  it("sohbet: üslup satırı TOPIC_FREEDOM_RULE ve korkuluktan sonra, yalnız doluysa; Eğitmene Sor ve Farklı anlat kısa hâli", () => {
    const chat = read("src/app/api/ai/chat/route.ts");
    const system = chat.slice(chat.indexOf('{ role: "system", content: `'));
    const line = system.indexOf("${characterLine ? ` ${characterLine}` : \"\"}");
    expect(line).toBeGreaterThan(system.indexOf("${SYSTEM_GUARDRAIL}"));
    expect(line).toBeGreaterThan(system.indexOf("${CHAT_NATURAL_VOICE}"));
    expect(chat).toContain("...(characterLine ? [characterLine] : [])");
    for (const file of ["src/app/api/learning/exam-prep/coach/route.ts", "src/app/api/learning/exam-prep/reexplain/route.ts"]) {
      const source = read(file);
      expect(source, file).toContain("characterShortLine(teacherCharacterFromMetadata(guard.ctx.userMetadata))");
      expect(source, file).toMatch(/characterLine \? `\$\{characterLine\}\\?\n?/);
    }
  });

  it("içerik motorları karakteri okumaz (ortak, denetimli içerik)", () => {
    const engines = [
      "src/lib/learning/teacher-lesson.ts",
      "src/lib/learning/teacher-lesson-run.ts",
      "src/lib/learning/teacher-quiz.ts",
      "src/lib/learning/teacher-quiz-run.ts",
      "src/lib/learning/teacher-cards.ts",
      "src/lib/learning/teacher-practice.ts",
      "src/lib/learning/teacher-podcast.ts",
      "src/lib/learning/teacher-podcast-run.ts",
      "src/lib/learning/video-lesson.ts",
      "src/lib/learning/mock-exam/create.ts",
    ].filter((file) => existsSync(path.join(ROOT, file)));
    expect(engines.length).toBeGreaterThan(6);
    for (const file of engines) {
      const source = read(file);
      expect(source, file).not.toContain("teacher/characters");
      expect(source, file).not.toMatch(/characterPromptLine|characterShortLine/);
    }
  });
});

describe("sunucu doğrulaması", async () => {
  const { voiceCreateBodySchema } = await import("@/lib/tutor/realtime/session");
  const { parseVoicePrefs } = await import("@/lib/tutor/realtime/voice-prefs");

  it("canlı sesli öğretmen yalnız karakter seslerini kabul eder; eski kayıt korunur", () => {
    for (const voice of ["marin", "cedar", "coral"]) expect(voiceCreateBodySchema.safeParse({ voice }).success, voice).toBe(true);
    for (const voice of ["alloy", "nova", "bilge"]) expect(voiceCreateBodySchema.safeParse({ voice }).success, voice).toBe(false);
    expect(parseVoicePrefs(JSON.stringify({ voice: "cedar", speed: 1, pushToTalk: false })).voice).toBe("cedar");
    expect(parseVoicePrefs(JSON.stringify({ voice: "alloy" })).voice).toBe("marin");
  });

  it("Sesli oku: ses ve ton hesaptaki karakterden; seçimsiz hesapta bugünkü üslup", async () => {
    const { POST } = await import("@/app/api/tutor/tts/route");
    mocks.synth.mockResolvedValue({ ok: true, creditsSpent: 0, tracks: [] });
    for (const [metadata, style] of [
      [{}, "tutor"],
      [{ teacher_character: "bilge" }, "tutor"],
      [{ teacher_character: "duru" }, "tutor:duru"],
    ] as const) {
      mocks.guard.mockResolvedValueOnce({ ok: true, ctx: { userId: "u1", service: {}, userMetadata: metadata } });
      const response = await POST(new Request("http://x/api/tutor/tts", { method: "POST", body: JSON.stringify({ text: "Mitoz ikiye bölünür." }) }));
      expect(response.status).toBe(200);
      expect(mocks.synth.mock.calls.at(-1)![2][0]).toMatchObject({ speaker: "ada", style });
    }
  });

  it("karakter ucu: geçersiz seçim 400; geçerli seçim oturum kaydına yazılır; okuma kullanıcı bilgisinden", async () => {
    const { GET, PATCH } = await import("@/app/api/teacher/character/route");
    const updateUser = vi.fn(async () => ({ error: null }));
    const ctx = { userId: "u1", service: {}, supabase: { auth: { updateUser } }, userMetadata: { teacher_character: "aras" } };
    mocks.guard.mockResolvedValue({ ok: true, ctx });
    expect(await (await GET(new Request("http://x/api/teacher/character"))).json()).toEqual({ character: "aras" });
    for (const [userMetadata, expected] of [
      [{}, { character: "bilge", automatic: true }],
      [{ teacher_character: "bilge" }, { character: "bilge" }],
    ]) {
      mocks.guard.mockResolvedValueOnce({ ok: true, ctx: { ...ctx, userMetadata } });
      expect(await (await GET(new Request("http://x/api/teacher/character"))).json()).toEqual(expected);
    }
    const bad = await PATCH(new Request("http://x", { method: "PATCH", body: JSON.stringify({ character: "hoca" }) }));
    expect(bad.status).toBe(400);
    expect(updateUser).not.toHaveBeenCalled();
    const ok = await PATCH(new Request("http://x", { method: "PATCH", body: JSON.stringify({ character: "duru" }) }));
    expect(ok.status).toBe(200);
    expect(updateUser).toHaveBeenCalledWith({ data: { teacher_character: "duru" } });
  });
});

describe("ses örnekleri (statik)", async () => {
  const ch = await import("@/lib/teacher/characters");

  it("dosyalar var; JSON metni karakter örneğiyle birebir; en çok 8 sn ve 150 KB; seçilen ses karakterin sesi", () => {
    const rows = JSON.parse(read("public/ornek/ogretmen-ornekleri.json")) as { id: string; voice: string; text: string; durationMs: number; bytes: number }[];
    expect(rows.map((row) => row.id).sort()).toEqual(["aras", "bilge", "duru"]);
    for (const character of ch.TEACHER_CHARACTERS) {
      const row = rows.find((item) => item.id === character.id)!;
      expect(row.text, character.id).toBe(character.sample);
      expect(row.voice, character.id).toBe(character.voice);
      expect(row.durationMs, character.id).toBeGreaterThan(1000);
      expect(row.durationMs, character.id).toBeLessThanOrEqual(8000);
      const file = path.join(ROOT, "public", character.sampleAudio);
      expect(existsSync(file), file).toBe(true);
      expect(statSync(file).size, file).toBeLessThanOrEqual(150 * 1024);
      expect(statSync(file).size, file).toBe(row.bytes);
      expect(character.sample.split(/[.!?](\s|$)/).filter((part) => part && part.trim()).length).toBeLessThanOrEqual(2);
    }
  });
});

describe("ekranlar", async () => {
  const { TeacherCharacterPicker } = await import("@/components/teacher/teacher-character-picker");
  const { TeacherCharacterSetting } = await import("@/components/settings/teacher-character-setting");
  const { VOICE_PREFS_KEY } = await import("@/lib/tutor/realtime/voice-prefs");

  class FakeAudio {
    static last: FakeAudio | null = null;
    src = "";
    paused = true;
    currentTime = 0;
    onended: (() => void) | null = null;
    onerror: (() => void) | null = null;
    constructor() {
      FakeAudio.last = this;
    }
    play() {
      this.paused = false;
      return Promise.resolve();
    }
    pause() {
      this.paused = true;
    }
  }

  it("seçici: radyo grubu, ok tuşları seçer; 'Dinle' ses kendiliğinden çalmaz, basınca çalar, başka karakterde durur", () => {
    vi.stubGlobal("Audio", FakeAudio);
    const onChange = vi.fn();
    render(<TeacherCharacterPicker value="bilge" onChange={onChange} />);
    const group = screen.getByRole("radiogroup", { name: "Öğretmenin" });
    expect(group.querySelectorAll('[role="radio"]').length).toBe(3);
    expect(FakeAudio.last).toBeNull();
    const bilge = screen.getByRole("radio", { name: /^Bilge/ });
    expect(bilge.getAttribute("aria-checked")).toBe("true");
    expect(bilge.tabIndex).toBe(0);
    fireEvent.keyDown(bilge, { key: "ArrowRight" });
    expect(onChange).toHaveBeenLastCalledWith("duru");
    fireEvent.click(screen.getByRole("button", { name: "Aras: sesini dinle" }));
    expect(FakeAudio.last?.src).toBe("/ornek/ogretmen-aras.mp3");
    expect(FakeAudio.last?.paused).toBe(false);
    fireEvent.click(screen.getByRole("radio", { name: /^Duru/ }));
    expect(FakeAudio.last?.paused).toBe(true);
  });

  it("Ayarlar satırı (web'de de): seçili karakteri yazar; pencerede seçim hesaba ve bu cihazın ses ayarına yazılır", async () => {
    const fetch = vi.fn(async () => Response.json({ ok: true }));
    vi.stubGlobal("fetch", fetch);
    render(<TeacherCharacterSetting initial="aras" />);
    const row = screen.getByRole("button", { name: /Öğretmenin/ });
    expect(row.textContent).toContain("Aras · Net ve öz");
    fireEvent.click(row);
    const dialog = await screen.findByRole("dialog");
    expect(dialog.textContent).toContain("doğruluk her karakterde aynı");
    await act(async () => {
      fireEvent.click(screen.getByRole("radio", { name: /^Duru/ }));
    });
    expect(fetch).toHaveBeenCalledWith("/api/teacher/character", expect.objectContaining({ method: "PATCH", body: JSON.stringify({ character: "duru" }) }));
    expect(JSON.parse(window.localStorage.getItem(VOICE_PREFS_KEY)!)).toMatchObject({ voice: "coral" });
    expect(row.textContent).toContain("Duru · Canlı ve neşeli");
  });

  it("girişten sonra ilk açılışta seçilen karakter hesaba yazılır; varsayılan Bilge yazılmaz; yazım düşerse yeniden denenir", async () => {
    const fr = await import("@/lib/platform/first-run");
    const { syncFirstRunAfterLogin, FIRST_RUN_SYNCED_KEY } = await import("@/lib/platform/first-run-sync");
    const calls: { url: string; body: unknown }[] = [];
    let fail = true;
    vi.stubGlobal(
      "fetch",
      vi.fn(async (url: string, init?: RequestInit) => {
        calls.push({ url, body: JSON.parse(String(init?.body ?? "null")) });
        return fail && url === "/api/teacher/character" ? new Response("{}", { status: 503 }) : Response.json({ ok: true });
      }),
    );
    window.localStorage.setItem(fr.FIRST_RUN_ANSWERS_KEY, JSON.stringify({ ...fr.EMPTY_ANSWERS, name: "Ece", character: "duru", startHour: 6 }));
    await syncFirstRunAfterLogin();
    expect(calls.map((call) => call.url)).toEqual(["/api/teacher/character"]);
    expect(window.localStorage.getItem(FIRST_RUN_SYNCED_KEY)).toBeNull();
    fail = false;
    await syncFirstRunAfterLogin();
    expect(calls.at(-1)).toEqual({ url: "/api/teacher/character", body: { character: "duru" } });
    expect(window.localStorage.getItem(FIRST_RUN_SYNCED_KEY)).toBe("1");
    window.localStorage.clear();
    calls.length = 0;
    window.localStorage.setItem(fr.FIRST_RUN_ANSWERS_KEY, JSON.stringify({ ...fr.EMPTY_ANSWERS, name: "Ece", startHour: 6 }));
    await syncFirstRunAfterLogin();
    expect(calls.map((call) => call.url)).not.toContain("/api/teacher/character");
  });

  it("Ayarlar sayfası satırı ek sorgu olmadan oturumdaki seçimle kurar", () => {
    const page = read("src/app/ayarlar/page.tsx");
    expect(page).toContain("<TeacherCharacterSetting initial={teacherCharacterFromMetadata(user.user_metadata)} />");
  });
});

it("geç dönen hesap okuması ve art arda iki kayıt son seçimi ezmez", async () => {
  const prefs = await import("@/lib/teacher/character-client");
  let release!: (r: Response) => void;
  const pending = new Promise<Response>((resolve) => { release = resolve; });
  const saved: string[] = [];
  vi.stubGlobal("fetch", vi.fn((_url, init) => {
    if (!init?.method) return pending;
    saved.push(JSON.parse(init.body).character);
    return Promise.resolve(Response.json({ ok: true }));
  }));
  try {
    const early = prefs.loadTeacherCharacter();
    await Promise.all([prefs.saveTeacherCharacter("aras"), prefs.saveTeacherCharacter("duru")]);
    release(Response.json({ character: "bilge" }));
    expect(await early).toBeNull();
    expect(saved).toEqual(["aras", "duru"]);
    expect(prefs.readTeacherCharacterMirror()).toBe("duru");
  } finally {
    vi.unstubAllGlobals();
  }
});
