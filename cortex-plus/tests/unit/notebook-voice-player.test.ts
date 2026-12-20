// @vitest-environment jsdom
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { createVoicePlayer, type VoiceChunk } from "@/components/parity/live-notebook/voice-player";

const local = { name: "Tolga", localService: true, lang: "tr-TR" };
const remote = { ...local, localService: false };
const other = { ...local, lang: "en-US" };
const chunks: VoiceChunk[] = [
  { text: "Işık ve ısı", cues: [{ offset: 0, unit: 2 }, { offset: 5, unit: 3 }, { offset: 8, unit: 4 }] },
  { text: "Kök iki", cues: [{ offset: 0, unit: 7 }] },
];

class Utterance {
  voice?: SpeechSynthesisVoice;
  rate = 1;
  onstart?: () => void;
  onboundary?: (event: { name: string; charIndex: number }) => void;
  onend?: () => void;
  onerror?: (event: { error: string }) => void;
  constructor(public text: string) {}
  mark(charIndex: number, name = "word") { this.onboundary?.({ name, charIndex }); }
}

function setup(voices = [local]) {
  const queue: Utterance[] = [];
  const synth = Object.assign(new EventTarget(), {
    getVoices: () => voices, speaking: false, pending: false, paused: false,
    speak: (item: Utterance) => queue.push(item), cancel: vi.fn(),
  });
  vi.stubGlobal("speechSynthesis", synth);
  const events = { onPhrase: vi.fn(), onPhraseEnd: vi.fn(), onWord: vi.fn(), onEnd: vi.fn(), onError: vi.fn() };
  const player = createVoicePlayer(chunks, events);
  return { ...events, queue, synth, player };
}

beforeEach(() => {
  vi.useFakeTimers();
  vi.stubGlobal("SpeechSynthesisUtterance", Utterance);
});

afterEach(() => {
  localStorage.removeItem("cortex-learning-prefs");
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

it("tercih edilen yerel sesi sabitler ve yalnız gerçek, artan kelime olaylarını işler", () => {
  localStorage.setItem("cortex-learning-prefs", JSON.stringify({ voice: "male" }));
  // jsdom setItem sonrasında storage olayını sıfır gecikmeyle zamanlar.
  vi.advanceTimersByTime(0);
  expect(vi.getTimerCount()).toBe(0);
  const voices = [other, remote, { ...local, name: "Filiz" }, local];
  const { player, queue, onPhrase, onWord, onEnd } = setup(voices);
  player.start();
  player.start();
  expect(queue).toHaveLength(1);
  const first = queue[0];
  expect(first.voice).toBe(local);
  first.mark(0);
  expect(onWord).not.toHaveBeenCalled();
  expect(onPhrase).not.toHaveBeenCalled();
  first.onstart!();
  first.onstart!();
  expect(onPhrase.mock.calls).toEqual([[0]]);
  first.mark(0);
  first.mark(8, "sentence");
  first.mark(5);
  for (const i of [5, 0, -1, NaN, 7, 7.1, 100]) first.mark(i);
  expect(onWord.mock.calls).toEqual([[2], [3]]);
  voices.length = 0;
  player.setRate(1.5);
  expect(first.rate).toBe(1);
  first.onend!();
  expect(queue[1].voice).toBe(local);
  expect(queue[1].rate).toBe(1.5);
  queue[1].onstart!();
  queue[1].mark(0);
  queue[1].mark(4);
  expect(onWord.mock.calls).toEqual([[2], [3], [7]]);
  queue[1].onend!();
  expect(onEnd).toHaveBeenCalledTimes(1);
  expect(vi.getTimerCount()).toBe(0);
});

it("duraklamada eski olayları bırakır, iki kez sürdürmede konumu mutlak tutar", () => {
  const { player, synth, queue, onWord, onError, onEnd } = setup();
  player.start();
  const old = queue[0];
  const { onend, onboundary, onerror } = old;
  old.onstart!();
  old.mark(5);
  player.pause();
  player.setRate(0.75);
  player.resume();
  onboundary!({ name: "word", charIndex: 8 });
  onend!();
  onerror!({ error: "canceled" });
  expect(queue[1].text).toBe("ve ısı");
  expect(queue[1].rate).toBe(0.75);
  queue[1].onstart!();
  queue[1].mark(3);
  player.pause();
  player.resume();
  expect(queue[2].text).toBe("ısı");
  expect(onWord.mock.calls).toEqual([[3], [4]]);
  player.stop();
  player.resume();
  player.stop();
  vi.runAllTimers();
  expect(synth.cancel).toHaveBeenCalledTimes(3);
  expect(onEnd).not.toHaveBeenCalled();
  expect(onError).not.toHaveBeenCalled();
});

it("kelime desteği yokken cümleden devam eder, süre geçişi ses yerine kullanmaz", () => {
  const { player, queue, onWord, onPhrase, onEnd } = setup();
  player.start();
  queue[0].onstart!();
  vi.advanceTimersByTime(25_000);
  expect(queue).toHaveLength(1);
  expect(onWord).not.toHaveBeenCalled();
  player.pause();
  player.resume();
  expect(queue[1].text).toBe(chunks[0].text);
  queue[1].onstart!();
  queue[1].onend!();
  expect(onPhrase.mock.calls).toEqual([[0], [0]]);
  expect(onEnd).not.toHaveBeenCalled();
  player.stop();
});

it("geç gelen yerel sesi bekler, listede yoksa uzak sese geçmez", () => {
  const voices = [remote, other];
  const { player, queue, synth } = setup(voices);
  player.start();
  expect(queue).toHaveLength(0);
  voices.push(local);
  synth.dispatchEvent(new Event("voiceschanged"));
  synth.dispatchEvent(new Event("voiceschanged"));
  expect(queue).toHaveLength(1);
  player.stop();
  const absent = setup([remote]);
  absent.player.start();
  vi.advanceTimersByTime(1_500);
  expect(absent.onError).toHaveBeenCalledWith("no-local-turkish");
  expect(absent.queue).toHaveLength(0);
  expect(absent.synth.cancel).not.toHaveBeenCalled();
});

it("liste beklerken kapatılan ders geç gelen sesle başlamaz, başka sesi kesmez", () => {
  const voices: typeof local[] = [];
  const { player, queue, synth, onError } = setup(voices);
  player.start();
  player.stop();
  voices.push(local);
  synth.dispatchEvent(new Event("voiceschanged"));
  vi.runAllTimers();
  expect(queue).toHaveLength(0);
  expect(onError).not.toHaveBeenCalled();
  expect(synth.cancel).not.toHaveBeenCalled();
  const busy = setup();
  busy.synth.speaking = true;
  busy.player.start();
  busy.player.stop();
  expect(busy.onError).toHaveBeenCalledWith("busy");
  expect(busy.synth.cancel).not.toHaveBeenCalled();
});

it("başlamayan, takılan ya da hata veren konuşmada dersi ilerletmez", () => {
  for (const mode of ["premature-end", "missing-start", "stalled", "error"]) {
    const { player, queue, onError, onEnd } = setup();
    player.start();
    if (mode === "premature-end") queue[0].onend!();
    if (mode === "stalled") queue[0].onstart!();
    if (mode === "error") queue[0].onerror!({ error: "synthesis-failed" });
    vi.runAllTimers();
    expect(onError).toHaveBeenCalledTimes(1);
    expect(onEnd).not.toHaveBeenCalled();
    expect(queue).toHaveLength(1);
  }
});

it("iki bölüm arasındaki sessizlikte eski kalemi kaldırır, geciken konuşma durumunu bir kez bekler", () => {
  for (const stop of [true, false]) {
    const { player, queue, synth, onPhraseEnd, onPhrase, onError } = setup();
    player.start();
    queue[0].onstart!();
    queue[0].mark(0);
    synth.speaking = true;
    queue[0].onend!();
    expect(onPhraseEnd).toHaveBeenCalledTimes(1);
    expect(queue).toHaveLength(1);
    if (stop) player.stop();
    synth.speaking = false;
    vi.advanceTimersByTime(1);
    expect(queue).toHaveLength(stop ? 1 : 2);
    expect(onPhrase).toHaveBeenCalledTimes(1);
    if (!stop) {
      queue[1].onstart!();
      expect(onPhrase.mock.calls).toEqual([[0], [1]]);
      player.pause();
      expect(onPhraseEnd).toHaveBeenCalledTimes(1);
    }
    expect(onError).not.toHaveBeenCalled();
    expect(vi.getTimerCount()).toBe(0);
  }
});

it("Android yerel ayarını tanır, önceki cümlenin bitişi gecikirse kendi sesini bekler", () => {
  const { player, queue, synth, onError } = setup([{ ...local, lang: "tr_TR" }]);
  player.start();
  expect(queue[0]).toMatchObject({ lang: "tr-TR" });
  queue[0].onstart!();
  synth.speaking = true;
  queue[0].onend!();
  vi.advanceTimersByTime(80);
  expect(queue).toHaveLength(1);
  synth.speaking = false;
  vi.advanceTimersByTime(40);
  expect(queue).toHaveLength(2);
  expect(queue[1].voice).toBe(queue[0].voice);
  expect(onError).not.toHaveBeenCalled();
  player.stop();
  expect(vi.getTimerCount()).toBe(0);
});
