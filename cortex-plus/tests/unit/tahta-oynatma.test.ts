import { describe, expect, it } from "vitest";
import {
  BEAT_GAP_MS,
  BoardPlayback,
  READ_MIN_MS,
  captionReadMs,
  elementProgress,
  planBeat,
  type PlaybackEvent,
} from "@/lib/board/playback";
import { askOpenOptions, askReaction } from "@/lib/board/ask";
import { BOARD_SAMPLE_IDS, boardSampleModel } from "@/lib/board/samples";
import { hintRevealsAnswer } from "@/lib/board/layout";
import { hasRawMarkup } from "@/lib/board/text";
import type { BoardModel } from "@/lib/board/model";

/*
  "Tahtada anlat" oynatıcısının durum makinesi (11 Aralık 2026): duraklat/sürdür, hız, ses kapalı (altyazı süresi),
  geç gelen ses, "Sıra sende" yolları (doğru · yanlış → ipucu → ikinci hak · iki yanlış → doğrusu), tekrar oynat,
  "Hepsini göster" ve hareket azaltma. Saat sahte: her şey `tick(dt)` ile ilerler.
*/

const STEP = 50;

function runUntil(playback: BoardPlayback, done: (events: PlaybackEvent[]) => boolean, limitMs = 10 * 60_000): { events: PlaybackEvent[]; ms: number } {
  const all: PlaybackEvent[] = [];
  let ms = 0;
  while (ms < limitMs) {
    const events = playback.tick(STEP);
    all.push(...events);
    ms += STEP;
    if (done(events)) return { events: all, ms };
  }
  throw new Error("zaman aşımı");
}

function toAsk(playback: BoardPlayback) {
  playback.start();
  return runUntil(playback, () => playback.state.status === "asking");
}

function sample(id: (typeof BOARD_SAMPLE_IDS)[number] = "hucre"): BoardModel {
  return boardSampleModel(id);
}

describe("tahta oynatma: akış", () => {
  it("vuruşlar sırayla çizilir; soru gelince tahta durur ve kart açılır", () => {
    const model = sample();
    const playback = new BoardPlayback(model, { sound: false });
    toAsk(playback);
    const ask = model.asks[0]!;
    expect(playback.state.askId).toBe(ask.id);
    expect(playback.state.caption).toMatch(/^Sıra sende\./);
    const beat = playback.state.beat;
    // Cevap gelene kadar dakikalarca beklese de vuruş değişmez.
    for (let i = 0; i < 1200; i += 1) playback.tick(STEP);
    expect(playback.state.status).toBe("asking");
    expect(playback.state.beat).toBe(beat);
    // Önceki vuruşların öğeleri tam çizili.
    for (const element of model.elements.filter((el) => el.beat < beat)) expect(elementProgress(model, playback.state, element)).toBe(1);
  });

  it("beş örnek konunun hepsi sona kadar oynar", () => {
    for (const id of BOARD_SAMPLE_IDS) {
      const model = sample(id);
      const playback = new BoardPlayback(model, { sound: false });
      toAsk(playback);
      playback.answer(model.asks[0]!.id, model.asks[0]!.correct);
      const { events } = runUntil(playback, (list) => list.some((event) => event.type === "ended"));
      expect(events.some((event) => event.type === "ended")).toBe(true);
      expect(playback.state.status).toBe("ended");
      for (const element of model.elements) expect(elementProgress(model, playback.state, element)).toBe(1);
    }
  });
});

describe("tahta oynatma: Sıra sende", () => {
  it("doğru cevap: yeşil yazılır, ✓ konur, ders sürer", () => {
    const model = sample("newton");
    const ask = model.asks[0]!;
    const playback = new BoardPlayback(model, { sound: false });
    toAsk(playback);
    const events = playback.answer(ask.id, ask.correct);
    expect(events).toEqual([expect.objectContaining({ type: "reaction", kind: "correct" })]);
    expect(playback.state.askId).toBeNull();
    const beat = playback.state.beat;
    runUntil(playback, () => playback.state.status !== "reacting");
    expect(playback.state.beat).toBe(beat + 1);
    const colors = playback.state.extras.flatMap((el) => (el.kind === "text" ? [el.color] : el.kind === "path" ? el.parts.map((p) => p.color) : []));
    expect(colors).toContain("green");
    expect(colors).not.toContain("red");
  });

  it("ilk yanlış: üstü kırmızıyla çizilir, ipucu yazılır, ikinci hak verilir; doğru cevap yine yeşil", () => {
    const model = sample("hucre");
    const ask = model.asks[0]!;
    const wrong = (ask.correct + 1) % 3;
    const playback = new BoardPlayback(model, { sound: false });
    toAsk(playback);
    const events = playback.answer(ask.id, wrong);
    expect(events[0]).toMatchObject({ type: "reaction", kind: "hint" });
    // Kart açık kalır, yanlış şık kapanır.
    expect(playback.state.askId).toBe(ask.id);
    expect(askOpenOptions(ask, playback.state.picks[ask.id]!)).toEqual(ask.options.map((_, i) => i !== wrong));
    runUntil(playback, () => playback.state.status === "asking");
    const hint = playback.state.extras.find((el) => el.role === "hint");
    expect(hint && hint.kind === "text" ? hint.color : null).toBe("indigo");
    expect(playback.state.extras.some((el) => el.kind === "path" && el.parts.some((p) => p.color === "red"))).toBe(true);
    // Aynı yanlışa ikinci kez basmak bir şey yapmaz.
    expect(playback.answer(ask.id, wrong)).toEqual([]);
    const second = playback.answer(ask.id, ask.correct);
    expect(second[0]).toMatchObject({ kind: "correct" });
    runUntil(playback, () => playback.state.status !== "reacting");
    expect(playback.state.status).not.toBe("asking");
  });

  it("iki yanlış: doğrusu yeşil ve ✓ ile yazılır, ders sürer; üçüncü seçim yok", () => {
    const model = sample("turev");
    const ask = model.asks[0]!;
    const wrongs = [0, 1, 2].filter((i) => i !== ask.correct);
    const playback = new BoardPlayback(model, { sound: false });
    toAsk(playback);
    playback.answer(ask.id, wrongs[0]!);
    runUntil(playback, () => playback.state.status === "asking");
    const events = playback.answer(ask.id, wrongs[1]!);
    expect(events[0]).toMatchObject({ kind: "reveal" });
    expect(playback.state.askId).toBeNull();
    runUntil(playback, () => playback.state.status !== "reacting");
    const answer = playback.state.extras.find((el) => el.id.endsWith("-answer"));
    expect(answer && answer.kind === "text" ? { color: answer.color, text: answer.lines.join(" ") } : null).toEqual({
      color: "green",
      text: expect.stringContaining(ask.options[ask.correct]!.slice(0, 8)),
    });
    expect(playback.answer(ask.id, ask.correct)).toEqual([]);
  });

  it("ipucu doğru cevabı söylemez; tepki yazılarında ham simge yok", () => {
    for (const id of BOARD_SAMPLE_IDS) {
      const model = sample(id);
      for (const ask of model.asks) {
        expect(hintRevealsAnswer(ask.hint, ask.options[ask.correct]!)).toBe(false);
        const wrong = (ask.correct + 1) % 3;
        const other = (ask.correct + 2) % 3;
        for (const picks of [[ask.correct], [wrong], [wrong, ask.correct], [wrong, other]]) {
          for (const el of askReaction(ask, picks).elements) {
            if (el.kind === "text") for (const line of el.lines) expect(hasRawMarkup(line)).toBe(false);
          }
        }
      }
    }
  });
});

describe("tahta oynatma: kontroller", () => {
  it("duraklat: saat ilerlese de tahta yerinde kalır; sürdür kaldığı yerden (soru açıkken de)", () => {
    const model = sample();
    const playback = new BoardPlayback(model, { sound: false });
    playback.start();
    for (let i = 0; i < 10; i += 1) playback.tick(STEP);
    const before = { ...playback.state };
    playback.pause();
    for (let i = 0; i < 200; i += 1) expect(playback.tick(STEP)).toEqual([]);
    expect(playback.state.elapsed).toBe(before.elapsed);
    expect(playback.state.progress).toBe(before.progress);
    playback.resume();
    expect(playback.state.status).toBe("playing");
    playback.tick(STEP);
    expect(playback.state.elapsed).toBeGreaterThan(before.elapsed);

    runUntil(playback, () => playback.state.status === "asking");
    playback.pause();
    expect(playback.answer(model.asks[0]!.id, 0)).toEqual([]);
    playback.resume();
    expect(playback.state.status).toBe("asking");
  });

  it("hız: 1,5× ile soruya ~1,5 kat çabuk varılır; ses hızlandırılmaz (vuruş planı aynı)", () => {
    const model = sample("fotosentez");
    const normal = new BoardPlayback(model, { sound: false });
    const fast = new BoardPlayback(model, { sound: false, speed: 1.5 });
    const a = toAsk(normal).ms;
    const b = toAsk(fast).ms;
    expect(b).toBeLessThan(a);
    expect(a / b).toBeGreaterThan(1.35);
    expect(a / b).toBeLessThan(1.65);
    expect(fast.state.plan).toEqual(normal.state.plan);
  });

  it("ses kapalı: vuruş altyazının okunma süresi kadar sürer", () => {
    const model = sample();
    const playback = new BoardPlayback(model, { sound: false });
    playback.start();
    const say = model.beats[0]!.say;
    expect(playback.state.plan.holdMs).toBeGreaterThanOrEqual(captionReadMs(say) + BEAT_GAP_MS);
    expect(captionReadMs("kısa")).toBe(READ_MIN_MS);
    expect(captionReadMs(null)).toBe(0);
  });

  it("ses: süresi önceden bilinen vuruş sesin sonunu bekler; geç gelen ses vuruşu uzatır, çizim geri gitmez", () => {
    const model = sample();
    const first = model.beats[0]!;
    const known = new BoardPlayback(model, { sound: true });
    known.setAudio(first.speechId!, 9000);
    known.start();
    expect(known.state.plan.holdMs).toBeGreaterThanOrEqual(9000);

    const late = new BoardPlayback(model, { sound: true });
    late.start();
    for (let i = 0; i < 20; i += 1) late.tick(STEP);
    const progress = late.state.progress;
    const at = late.state.elapsed;
    late.setAudio(first.speechId!, 12000);
    late.audioStarted(first.speechId!);
    expect(late.state.plan.holdMs).toBeGreaterThanOrEqual(at + 12000);
    late.tick(STEP);
    expect(late.state.progress).toBeGreaterThanOrEqual(progress);
  });

  it("sesi kapatmak süreyi altyazıya döndürür ama ilerlemeyi korur", () => {
    const model = sample();
    const playback = new BoardPlayback(model, { sound: true });
    playback.setAudio(model.beats[0]!.speechId!, 20000);
    playback.start();
    for (let i = 0; i < 10; i += 1) playback.tick(STEP);
    const elapsed = playback.state.elapsed;
    playback.setSound(false);
    expect(playback.state.sound).toBe(false);
    expect(playback.state.plan.holdMs).toBeLessThan(20000);
    expect(playback.state.plan.holdMs).toBeGreaterThanOrEqual(elapsed);
  });

  it("baştan oynat: ilk vuruşa döner, cevaplar ve tepkiler silinir", () => {
    const model = sample();
    const playback = new BoardPlayback(model, { sound: false });
    toAsk(playback);
    playback.answer(model.asks[0]!.id, (model.asks[0]!.correct + 1) % 3);
    runUntil(playback, () => playback.state.status === "asking");
    expect(playback.state.extras.length).toBeGreaterThan(0);
    const events = playback.replay();
    expect(events[0]).toMatchObject({ type: "beat", beat: 0 });
    expect(playback.state).toMatchObject({ beat: 0, status: "playing", extras: [], picks: {}, reaction: null });
  });

  it("Hepsini göster: tahta sona gider, bütün öğeler tam çizili, kart kapanır", () => {
    const model = sample("iklim");
    const playback = new BoardPlayback(model, { sound: false });
    playback.start();
    playback.tick(STEP);
    expect(playback.finishNow()).toEqual([{ type: "ended" }]);
    expect(playback.state.askId).toBeNull();
    for (const element of model.elements) expect(elementProgress(model, playback.state, element)).toBe(1);
  });

  it("hareket azaltma: her vuruşun çizimi anında tam; vuruş yine konuşma süresince bekler", () => {
    const model = sample();
    const playback = new BoardPlayback(model, { sound: false, reducedMotion: true });
    playback.start();
    expect(playback.state.progress).toBe(1);
    const current = model.elements.filter((el) => el.beat === 0);
    for (const element of current) expect(elementProgress(model, playback.state, element)).toBe(1);
    playback.tick(STEP);
    expect(playback.state.beat).toBe(0);
    const { events } = runUntil(playback, (list) => list.some((event) => event.type === "beat"));
    expect(events.find((event) => event.type === "beat")).toMatchObject({ beat: 1 });
    expect(playback.state.progress).toBe(1);
  });

  it("vuruş planı: ses varken çizim sesin %90'ına yayılır; en hızlı kalemden hızlı değildir", () => {
    expect(planBeat(10, "Bir iki üç dört.", 5000)).toEqual({ drawMs: 4500, holdMs: 5000 + BEAT_GAP_MS });
    expect(planBeat(1000, "Kısa.", 100).drawMs).toBeGreaterThanOrEqual(1000 * 18);
  });
});
