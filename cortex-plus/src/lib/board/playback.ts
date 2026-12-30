import { askReaction, findAsk, type AskOutcome } from "@/lib/board/ask";
import type { BoardElement, BoardModel } from "@/lib/board/model";

/**
 * Tahta oynatıcısının durum makinesi (11 Aralık 2026). DOM'a ve saate dokunmaz: arayüz her karede `tick(dt)` çağırır,
 * ses gelince süresini bildirir (`setAudio`). Böylece duraklat/sürdür, hız, ses kapalı, "Sıra sende" ve tekrar oynat
 * yolları sahte saatle test edilir.
 *
 * Süre kuralı: bir vuruşun çizimi sesin süresine yayılır (sesi hızlandırma yok; hız yalnız öğrenci seçerse). Ses
 * gelmeden vuruş başlarsa çizim tahmini süreyle başlar; ses gelince kalan çizim yeni hedefe uyarlanır (ilerleme hiç
 * geri gitmez). Ses kapalıysa ya da gelmezse vuruş altyazının okunma süresi kadar sürer. Hareket azaltmada çizim
 * anlıktır; vuruş yine ses/altyazı süresince bekler.
 */

/** U4 (17 Aralık 2026): yavaş anlatım için 0,75×. Varsayılan 1×; düğme 1 → 1,25 → 1,5 → 0,75 → 1 döner. */
export const BOARD_SPEEDS = [0.75, 1, 1.25, 1.5] as const;
export type BoardSpeed = (typeof BOARD_SPEEDS)[number];

export type BoardStatus = "playing" | "paused" | "asking" | "reacting" | "ended";

/** En hızlı kalem: maliyet birimi başına ms (yaklaşık saniyede 55 harf). */
export const MIN_MS_PER_COST = 18;
/** Sessiz vuruşta rahat yazım hızı. */
export const CALM_MS_PER_COST = 42;
/** Altyazı okuma süresi: sözcük başına ms, en az. */
export const READ_MS_PER_WORD = 380;
export const READ_MIN_MS = 1600;
/** Vuruşlar arası kısa nefes. */
export const BEAT_GAP_MS = 260;

export type BeatPlan = { drawMs: number; holdMs: number };

export function captionReadMs(text: string | null): number {
  if (!text) return 0;
  const words = text.split(/\s+/).filter(Boolean).length;
  return Math.max(READ_MIN_MS, words * READ_MS_PER_WORD);
}

export function beatCost(elements: readonly BoardElement[]): number {
  return elements.reduce((sum, element) => sum + element.cost, 0);
}

/** Bir vuruşun planı (ders saati, 1×). `audioMs` null: ses yok/kapalı/gelmedi; altyazı süresi. */
export function planBeat(cost: number, say: string | null, audioMs: number | null): BeatPlan {
  const fastest = cost * MIN_MS_PER_COST;
  if (audioMs !== null && audioMs > 0) {
    const drawMs = Math.max(fastest, audioMs * 0.9);
    return { drawMs, holdMs: Math.max(drawMs, audioMs) + BEAT_GAP_MS };
  }
  const read = captionReadMs(say);
  const calm = cost * CALM_MS_PER_COST;
  const drawMs = Math.max(fastest, read ? Math.min(calm, read * 0.9) : calm);
  return { drawMs, holdMs: Math.max(drawMs, read) + BEAT_GAP_MS };
}

type Reaction = {
  askId: string;
  outcome: AskOutcome;
  elapsed: number;
  progress: number;
  plan: BeatPlan;
};

export type BoardPlaybackState = {
  status: BoardStatus;
  /** Duraklatılmadan önceki durum (sürdürünce dönülür). */
  resumeTo: Exclude<BoardStatus, "paused"> | null;
  beat: number;
  elapsed: number;
  progress: number;
  plan: BeatPlan;
  /** Bu vuruşun sesi ders saatinin hangi anında başladı (null: başlamadı). */
  audioStartedAt: number | null;
  speed: BoardSpeed;
  sound: boolean;
  reducedMotion: boolean;
  /** Soru başına seçimler. */
  picks: Record<string, number[]>;
  reaction: Reaction | null;
  /** Biten tepkilerin öğeleri (tahtada kalır). */
  extras: BoardElement[];
  /** Görünen altyazı. */
  caption: string | null;
  /** Açık soru (kart görünür). */
  askId: string | null;
};

export type PlaybackEvent =
  | { type: "beat"; beat: number; speechId: string | null }
  | { type: "ask"; askId: string }
  | { type: "reaction"; askId: string; speechId: string; kind: AskOutcome["kind"] }
  | { type: "ended" };

export class BoardPlayback {
  readonly model: BoardModel;
  private beatElements: BoardElement[][];
  private audio = new Map<string, number | null>();
  state: BoardPlaybackState;

  constructor(model: BoardModel, options: { speed?: BoardSpeed; sound?: boolean; reducedMotion?: boolean } = {}) {
    this.model = model;
    this.beatElements = model.beats.map((beat) => model.elements.filter((element) => element.beat === beat.index));
    this.state = this.initial(options.speed ?? 1, options.sound ?? true, options.reducedMotion ?? false);
  }

  private initial(speed: BoardSpeed, sound: boolean, reducedMotion: boolean): BoardPlaybackState {
    return {
      status: "playing",
      resumeTo: null,
      beat: 0,
      elapsed: 0,
      progress: 0,
      plan: { drawMs: 0, holdMs: 0 },
      audioStartedAt: null,
      speed,
      sound,
      reducedMotion,
      picks: {},
      reaction: null,
      extras: [],
      caption: null,
      askId: null,
    };
  }

  /** İlk vuruşu başlatır (oynatıcı kurulunca bir kez). */
  start(savedStep?: number): PlaybackEvent[] {
    if (savedStep !== undefined && Number.isInteger(savedStep) && this.model.beats[savedStep]) {
      this.enterBeat(savedStep);
      this.pause();
      return [];
    }
    return this.enterBeat(0);
  }

  private speechAudio(speechId: string | null): number | null {
    if (!speechId || !this.state.sound) return null;
    return this.audio.get(speechId) ?? null;
  }

  private enterBeat(index: number): PlaybackEvent[] {
    const beat = this.model.beats[index];
    if (!beat) {
      this.state = { ...this.state, status: "ended", askId: null, caption: null, progress: 1 };
      return [{ type: "ended" }];
    }
    const cost = beatCost(this.beatElements[index] ?? []);
    const plan = planBeat(cost, beat.say, this.speechAudio(beat.speechId));
    const events: PlaybackEvent[] = [{ type: "beat", beat: index, speechId: beat.speechId }];
    const asking = beat.kind === "ask" && beat.askId ? beat.askId : null;
    this.state = {
      ...this.state,
      status: asking ? "asking" : "playing",
      beat: index,
      elapsed: 0,
      progress: this.state.reducedMotion ? 1 : 0,
      plan,
      audioStartedAt: null,
      caption: beat.say,
      askId: asking,
    };
    if (asking) events.push({ type: "ask", askId: asking });
    return events;
  }

  /** Bir sesin süresi geldi (null: ses yok, altyazı süresiyle). Şu anki vuruşunsa plan uyarlanır. */
  setAudio(speechId: string, durationMs: number | null) {
    this.audio.set(speechId, durationMs);
  }

  /** Arayüz sesi gerçekten çalmaya başlattı: vuruş en az sesin sonuna kadar sürer. */
  audioStarted(speechId: string) {
    const s = this.state;
    const ms = this.speechAudio(speechId);
    if (ms === null) return;
    if (s.reaction && s.reaction.outcome.speechId === speechId) {
      const cost = beatCost(s.reaction.outcome.elements);
      const plan = planBeat(cost, s.reaction.outcome.say, ms);
      const at = s.reaction.elapsed;
      this.state = { ...s, reaction: { ...s.reaction, plan: { drawMs: Math.max(plan.drawMs, at), holdMs: Math.max(plan.holdMs, at + ms + BEAT_GAP_MS) } } };
      return;
    }
    const beat = this.model.beats[s.beat];
    if (!beat || beat.speechId !== speechId) return;
    const cost = beatCost(this.beatElements[s.beat] ?? []);
    const base = planBeat(cost, beat.say, ms);
    const at = s.elapsed;
    // Ses vuruşun ortasında başladıysa: çizim sesin ~%90'ına yayılır, vuruş sesin sonunu bekler.
    const plan = at > 0
      ? { drawMs: Math.max(s.plan.drawMs, at + Math.max(base.drawMs - at, ms * 0.9)), holdMs: Math.max(base.holdMs, at + ms + BEAT_GAP_MS) }
      : base;
    this.state = { ...s, plan, audioStartedAt: at };
  }

  /** Kare ilerletir. `dtMs` gerçek saat; ders saati hızla çarpılır. */
  tick(dtMs: number): PlaybackEvent[] {
    const s = this.state;
    if (s.status === "paused" || s.status === "ended") return [];
    const dt = Math.max(0, Math.min(dtMs, 250)) * s.speed;
    if (s.status === "reacting" && s.reaction) {
      const r = s.reaction;
      const elapsed = r.elapsed + dt;
      const progress = s.reducedMotion ? 1 : advance(r.progress, dt, r.plan.drawMs - r.elapsed);
      if (elapsed < r.plan.holdMs) {
        this.state = { ...s, reaction: { ...r, elapsed, progress } };
        return [];
      }
      return this.finishReaction();
    }
    const elapsed = s.elapsed + dt;
    const progress = s.reducedMotion ? 1 : advance(s.progress, dt, s.plan.drawMs - s.elapsed);
    if (s.status === "asking") {
      // Soru açıkken tahta durur: sorunun konuşması biter, çizim tamamlanır, cevap beklenir.
      this.state = { ...s, elapsed: Math.min(elapsed, s.plan.holdMs), progress };
      return [];
    }
    if (elapsed < s.plan.holdMs || progress < 1) {
      this.state = { ...s, elapsed, progress };
      return [];
    }
    return this.enterBeat(s.beat + 1);
  }

  /** Öğrencinin cevabı. Soru açık değilse ya da şık kapalıysa hiçbir şey olmaz. */
  answer(askId: string, choice: number): PlaybackEvent[] {
    const s = this.state;
    if (s.status !== "asking" || s.askId !== askId) return [];
    const ask = findAsk(this.model, askId);
    if (!ask || choice < 0 || choice > 2) return [];
    const previous = s.picks[askId] ?? [];
    if (previous.includes(choice) || previous.length >= 2) return [];
    const picks = [...previous, choice];
    const outcome = askReaction(ask, picks);
    const plan = planBeat(beatCost(outcome.elements), outcome.say, this.speechAudio(outcome.speechId));
    this.state = {
      ...s,
      status: "reacting",
      picks: { ...s.picks, [askId]: picks },
      reaction: { askId, outcome, elapsed: 0, progress: s.reducedMotion ? 1 : 0, plan },
      caption: outcome.say,
      // İkinci hakta kart açık kalır; ders sürecekse kapanır.
      askId: outcome.resume === "retry" ? askId : null,
    };
    return [{ type: "reaction", askId, speechId: outcome.speechId, kind: outcome.kind }];
  }

  private finishReaction(): PlaybackEvent[] {
    const s = this.state;
    const r = s.reaction!;
    const extras = [...s.extras, ...r.outcome.elements];
    if (r.outcome.resume === "retry") {
      const beat = this.model.beats[s.beat];
      this.state = { ...s, status: "asking", reaction: null, extras, askId: r.askId, caption: beat?.say ?? null };
      return [{ type: "ask", askId: r.askId }];
    }
    this.state = { ...s, reaction: null, extras };
    return this.enterBeat(s.beat + 1);
  }

  pause() {
    const s = this.state;
    if (s.status === "paused" || s.status === "ended") return;
    this.state = { ...s, status: "paused", resumeTo: s.status };
  }

  resume() {
    const s = this.state;
    if (s.status !== "paused") return;
    this.state = { ...s, status: s.resumeTo ?? "playing", resumeTo: null };
  }

  setSpeed(speed: BoardSpeed) {
    this.state = { ...this.state, speed };
  }

  /** Ses aç/kapa: kapanınca şu anki vuruş altyazı süresine döner (ilerleme korunur). */
  setSound(sound: boolean) {
    const s = this.state;
    if (s.sound === sound) return;
    const beat = this.model.beats[s.beat];
    const plan = beat ? planBeat(beatCost(this.beatElements[s.beat] ?? []), beat.say, sound ? (this.audio.get(beat.speechId ?? "") ?? null) : null) : s.plan;
    this.state = { ...s, sound, plan: { drawMs: Math.max(plan.drawMs, s.elapsed), holdMs: Math.max(plan.holdMs, s.elapsed) } };
  }

  setReducedMotion(reduced: boolean) {
    this.state = { ...this.state, reducedMotion: reduced, progress: reduced ? 1 : this.state.progress };
  }

  /** Baştan oynat. */
  replay(): PlaybackEvent[] {
    const s = this.state;
    this.state = this.initial(s.speed, s.sound, s.reducedMotion);
    return this.start();
  }

  /** Hepsini göster: bütün vuruşlar biter, sorular atlanır (kartlar kapanır). */
  finishNow(): PlaybackEvent[] {
    this.state = { ...this.state, status: "ended", askId: null, reaction: null, caption: null, beat: this.model.beats.length, progress: 1 };
    return [{ type: "ended" }];
  }
}

/** Doğrusal ilerleme: kalan çizimi kalan süreye yayar; hedef değişince geri gitmeden uyarlanır. */
export function advance(progress: number, dt: number, remainingMs: number): number {
  if (progress >= 1) return 1;
  if (remainingMs <= dt) return 1;
  return Math.min(1, progress + ((1 - progress) * dt) / remainingMs);
}

/**
 * Bir öğenin çizim oranı (0–1) ve silinme oranı (0–1). Çizici her karede bunu okur.
 * Tepki öğeleri (`state.extras` ve süren tepki) ayrıca hesaplanır (`reactionProgress`).
 */
export function elementProgress(model: BoardModel, state: BoardPlaybackState, element: BoardElement): number {
  if (state.status === "ended") return 1;
  if (element.beat < state.beat) return 1;
  if (element.beat > state.beat) return 0;
  return localProgress(model.elements.filter((other) => other.beat === element.beat), element, state.progress);
}

export function localProgress(siblings: readonly BoardElement[], element: BoardElement, progress: number): number {
  const sorted = [...siblings].sort((a, b) => a.order - b.order);
  const total = beatCost(sorted) || 1;
  let start = 0;
  for (const other of sorted) {
    if (other === element || other.id === element.id) break;
    start += other.cost;
  }
  const from = start / total;
  const to = (start + element.cost) / total;
  if (progress <= from) return 0;
  if (progress >= to) return 1;
  return (progress - from) / Math.max(1e-6, to - from);
}

/** Silgi öğelerinin hedeflerine göre her öğenin görünürlüğü (1 görünür, 0 silindi). */
export function visibilityMap(model: BoardModel, state: BoardPlaybackState): Map<string, number> {
  const out = new Map<string, number>();
  for (const element of model.elements) {
    if (element.kind !== "erase") continue;
    const p = elementProgress(model, state, element);
    if (p <= 0) continue;
    for (const target of element.targets) out.set(target, Math.min(out.get(target) ?? 1, 1 - p));
  }
  return out;
}

/** Süren tepkinin öğe oranı. */
export function reactionProgress(state: BoardPlaybackState, element: BoardElement): number {
  if (state.extras.some((done) => done.id === element.id)) return 1;
  const r = state.reaction;
  if (!r) return 0;
  return localProgress(r.outcome.elements, element, r.progress);
}
