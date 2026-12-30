// @vitest-environment jsdom
import { readFileSync } from "node:fs";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";

const native = vi.hoisted(() => ({ isNativeApp: vi.fn(() => false), triggerHaptic: vi.fn(async () => undefined) }));
vi.mock("@/lib/platform/native", () => native);

import { levelInfo, levelLine, levelStep } from "@/lib/stars/level";
import { celebrationFor, parseCelebrationSeen, CELEBRATION_COPY } from "@/lib/stars/celebration";
import { DAILY_GOAL_BONUS, DAILY_STAR_GOAL, REVIEW_DAY_STARS, STAR_RULES } from "@/lib/stars/rules";
import { DEFAULT_FEEDBACK_PREFS, FEEDBACK_PREFS_KEY, readFeedbackPrefs, writeFeedbackPrefs } from "@/lib/feedback/prefs";
import { FEEDBACK_TONES, feedback, resetFeedbackForTests } from "@/lib/feedback/feedback";
import { announceStarsEarned } from "@/lib/stars/events";
import { resetMyStarsCacheForTests } from "@/lib/stars/my-stars-client";
import { GamificationHost } from "@/components/parity/gamification-host";
import { FEEDBACK_SETTINGS_COPY, FeedbackSettings } from "@/components/parity/feedback-settings";
import { StarsCountUp } from "@/components/parity/stars-count-up";
import { LevelBar } from "@/components/parity/level-bar";
import { TrueFalseFocusCard } from "@/components/learning/true-false-focus-card";

/**
 * Oyunlaştırma (5 Aralık 2026, ürün sahibinin kararları): yıldızlar tek puan ve seviye (XP), kutlama, ses, titreşim.
 * Ses ve titreşim varsayılan açık, Ayarlar'dan kapatılır; abartısız (kısa yumuşak tonlar, tek küçük kart). Seviye ve
 * günlük hedef bir kez kutlanır; günlük tekrar bitince hazırlık başına günde bir +10 yıldız.
 */

class FakeAudioContext {
  static created = 0;
  static oscillators = 0;
  state = "running";
  currentTime = 0;
  destination = {};
  constructor() {
    FakeAudioContext.created += 1;
  }
  createOscillator() {
    FakeAudioContext.oscillators += 1;
    return { type: "sine", frequency: { value: 0 }, connect: vi.fn(), start: vi.fn(), stop: vi.fn() };
  }
  createGain() {
    return { gain: { value: 0, setValueAtTime: vi.fn(), exponentialRampToValueAtTime: vi.fn() }, connect: vi.fn() };
  }
  createBiquadFilter() {
    return { type: "lowpass", frequency: { value: 0 }, connect: vi.fn() };
  }
  resume() {
    return Promise.resolve();
  }
}

const vibrate = vi.fn();

beforeEach(() => {
  window.localStorage.clear();
  resetFeedbackForTests();
  resetMyStarsCacheForTests();
  FakeAudioContext.created = 0;
  FakeAudioContext.oscillators = 0;
  vi.stubGlobal("AudioContext", FakeAudioContext);
  Object.defineProperty(navigator, "vibrate", { value: vibrate, configurable: true, writable: true });
  vibrate.mockReset();
  native.isNativeApp.mockReturnValue(false);
  native.triggerHaptic.mockClear();
});

afterEach(() => {
  cleanup();
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

describe("seviye: yıldızlardan, yumuşak eğri", () => {
  it("1 → 2 için 100, her seviye 50 fazla; sınırlar doğru", () => {
    expect([1, 2, 3, 4].map(levelStep)).toEqual([100, 150, 200, 250]);
    expect(levelInfo(0)).toMatchObject({ level: 1, floor: 0, next: 100, into: 0, pct: 0 });
    expect(levelInfo(99).level).toBe(1);
    expect(levelInfo(100)).toMatchObject({ level: 2, floor: 100, next: 250, into: 0 });
    expect(levelInfo(249).level).toBe(2);
    expect(levelInfo(250)).toMatchObject({ level: 3, floor: 250, next: 450 });
    expect(levelInfo(340)).toMatchObject({ level: 3, into: 90, span: 200, pct: 45 });
    expect(levelLine(340)).toBe("Seviye 3 · sonrakine 110 yıldız");
    // Bozuk girdi seviye 1.
    expect(levelInfo(Number.NaN).level).toBe(1);
    expect(levelInfo(-50).level).toBe(1);
    // Düzenli çalışan öğrenci bir ayda (~2.000 yıldız) 8. seviye civarı; eğri uçmaz.
    expect(levelInfo(2_000).level).toBe(8);
  });

  it("seviye çubuğu: rozet, kalan yıldız ve ilerleme çubuğu ekran okuyucuya doğru değerle", () => {
    render(<LevelBar total={340} />);
    expect(screen.getByText("Seviye 3")).toBeTruthy();
    expect(screen.getByText("Sonraki seviyeye 110 yıldız")).toBeTruthy();
    const bar = screen.getByRole("progressbar", { name: "Seviye 3 ilerlemesi" });
    expect(bar.getAttribute("aria-valuenow")).toBe("90");
    expect(bar.getAttribute("aria-valuemax")).toBe("200");
  });
});

describe("kutlama kararı", () => {
  const day = "2026-12-05";
  const none = parseCelebrationSeen(null);

  it("seviye atlandıysa seviye kartı; aynı seviye ikinci kez kutlanmaz", () => {
    const first = celebrationFor({ earned: 40, me: { all: 120, today: 30 }, day, seen: none });
    expect(first.celebration).toMatchObject({ kind: "levelUp", level: 2 });
    const again = celebrationFor({ earned: 10, me: { all: 130, today: 40 }, day, seen: first.seen });
    expect(again.celebration.kind).toBe("complete");
  });

  it("günlük hedef ilk kez geçilince hedef kartı (bonus dahil kazançla), aynı gün bir kez", () => {
    // Önce 40, kazanç 10 + 25 bonus → bugün 50 (bonus "bugün"e sayılmaz).
    const first = celebrationFor({ earned: 10 + DAILY_GOAL_BONUS, me: { all: 90, today: DAILY_STAR_GOAL }, day, seen: none });
    expect(first.celebration).toEqual({ kind: "goal", today: DAILY_STAR_GOAL, bonus: DAILY_GOAL_BONUS });
    const later = celebrationFor({ earned: 10 + DAILY_GOAL_BONUS, me: { all: 90, today: DAILY_STAR_GOAL }, day, seen: first.seen });
    expect(later.celebration.kind).toBe("complete");
    // Hedef zaten geçilmişse (bonus yok) yeniden kutlanmaz.
    expect(celebrationFor({ earned: 10, me: { all: 95, today: 65 }, day, seen: none }).celebration.kind).toBe("complete");
    // Ertesi gün yeniden kutlanabilir.
    expect(celebrationFor({ earned: 35, me: { all: 99, today: 50 }, day: "2026-12-06", seen: first.seen }).celebration.kind).toBe("goal");
  });

  it("seviye hedeften önce gelir; yıldızlar okunamazsa yalnız sıradan kazanç", () => {
    expect(celebrationFor({ earned: 35, me: { all: 110, today: 50 }, day, seen: none }).celebration.kind).toBe("levelUp");
    expect(celebrationFor({ earned: 35, me: null, day, seen: none }).celebration.kind).toBe("complete");
    expect(parseCelebrationSeen("{bozuk")).toEqual({ level: 0, goalDay: null });
  });
});

describe("ses ve titreşim: varsayılan açık, Ayarlar'dan kapanır", () => {
  it("varsayılan açık; bozuk kayıt varsayılana düşer; yazılan tercih okunur", () => {
    expect(DEFAULT_FEEDBACK_PREFS).toEqual({ sound: true, haptics: true });
    expect(readFeedbackPrefs()).toEqual({ sound: true, haptics: true });
    window.localStorage.setItem(FEEDBACK_PREFS_KEY, "{bozuk");
    expect(readFeedbackPrefs()).toEqual({ sound: true, haptics: true });
    writeFeedbackPrefs({ sound: false });
    expect(readFeedbackPrefs()).toEqual({ sound: false, haptics: true });
  });

  it("açıkken ton ve kısa titreşim; ses kapalıyken ton yok, titreşim kapalıyken titreşim yok", () => {
    feedback("correct");
    expect(FakeAudioContext.oscillators).toBe(FEEDBACK_TONES.correct.length);
    expect(vibrate).toHaveBeenCalledWith(10);

    resetFeedbackForTests();
    FakeAudioContext.oscillators = 0;
    vibrate.mockReset();
    writeFeedbackPrefs({ sound: false, haptics: false });
    feedback("levelUp");
    expect(FakeAudioContext.oscillators).toBe(0);
    expect(vibrate).not.toHaveBeenCalled();
  });

  it("sekme görünmüyorsa hiçbir şey; aynı tür 200 ms içinde ikinci kez çalmaz", () => {
    const visibility = vi.spyOn(document, "visibilityState", "get").mockReturnValue("hidden");
    feedback("complete");
    expect(FakeAudioContext.oscillators).toBe(0);
    visibility.mockReturnValue("visible");
    feedback("complete");
    feedback("complete");
    expect(FakeAudioContext.oscillators).toBe(FEEDBACK_TONES.complete.length);
    visibility.mockRestore();
  });

  it("uygulamada telefonun dokunsal motoru; web titreşimi çağrılmaz", () => {
    native.isNativeApp.mockReturnValue(true);
    feedback("wrong");
    expect(native.triggerHaptic).toHaveBeenCalledWith("warning");
    expect(vibrate).not.toHaveBeenCalled();
  });

  it("abartısız: en uzun ton 1 sn'yi geçmez, ses düzeyi düşük; ses dosyası yok", () => {
    for (const notes of Object.values(FEEDBACK_TONES)) {
      expect(Math.max(...notes.map((note) => note.at + note.dur))).toBeLessThanOrEqual(1);
    }
    const source = readFileSync("src/lib/feedback/feedback.ts", "utf8");
    expect(source).toMatch(/const MASTER_GAIN = 0\.0\d/);
    expect(source).not.toMatch(/\.(mp3|wav|ogg)/);
  });

  it("Ayarlar anahtarları: iki anahtar, varsayılan açık; kapatınca kayıt ve öbür bileşenler güncellenir", () => {
    render(<FeedbackSettings />);
    const sound = screen.getByRole("switch", { name: new RegExp(FEEDBACK_SETTINGS_COPY.sound) });
    const haptics = screen.getByRole("switch", { name: new RegExp(FEEDBACK_SETTINGS_COPY.haptics) });
    expect((sound as HTMLInputElement).checked).toBe(true);
    expect((haptics as HTMLInputElement).checked).toBe(true);
    fireEvent.click(sound);
    expect((sound as HTMLInputElement).checked).toBe(false);
    expect(readFeedbackPrefs().sound).toBe(false);
    // Açınca örnek ton bir kez çalar.
    fireEvent.click(sound);
    expect(FakeAudioContext.oscillators).toBeGreaterThan(0);
  });

  it("Ayarlar sayfasında 'Ses ve titreşim' grubu", () => {
    const page = readFileSync("src/app/ayarlar/page.tsx", "utf8");
    expect(page).toContain('title="Ses ve titreşim"');
    expect(page).toContain("<FeedbackSettings />");
  });
});

describe("kutlama katmanı", () => {
  function stubStars(me: { all: number; today: number } | null) {
    vi.stubGlobal(
      "fetch",
      vi.fn(async () =>
        me ? new Response(JSON.stringify({ me: { ...me, week: me.all } }), { status: 200 }) : new Response("{}", { status: 503 }),
      ),
    );
  }

  it("K063 · kutlamayı kapatınca kazanım işlenir, pencere, ses ve titreşim gelmez", async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    stubStars({ all: 120, today: 30 });
    render(<><FeedbackSettings /><GamificationHost /></>);
    const toggle = screen.getByRole("switch", { name: /Başarı kutlamaları/ });
    fireEvent.click(toggle);
    expect(readFeedbackPrefs()).toMatchObject({ celebrations: false, sound: true, haptics: true });
    await act(async () => {
      announceStarsEarned(40);
      await vi.advanceTimersByTimeAsync(0);
    });
    expect(screen.queryByRole("status")).toBeNull();
    expect(FakeAudioContext.oscillators).toBe(0);
    expect(vibrate).not.toHaveBeenCalled();
    expect(localStorage.getItem("cp:kutlama")).toBeTruthy();
    fireEvent.click(toggle);
    resetMyStarsCacheForTests();
    await act(async () => {
      announceStarsEarned(5);
      await vi.advanceTimersByTimeAsync(0);
    });
    expect(screen.queryByText(CELEBRATION_COPY.levelUpTitle(2))).toBeNull();
  });

  it("seviye atlanınca küçük kart ve seviye tonu; kart kendiliğinden kalkar; aynı seviye yeniden çıkmaz", async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    stubStars({ all: 120, today: 30 });
    render(<GamificationHost />);
    await act(async () => {
      announceStarsEarned(40);
      await vi.advanceTimersByTimeAsync(0);
    });
    expect(screen.getByText(CELEBRATION_COPY.levelUpTitle(2))).toBeTruthy();
    const close = screen.getByRole("button", { name: /Seviye 2.*Kutlamayı kapat/ });
    expect(screen.getByRole("status").contains(close)).toBe(true);
    expect(FakeAudioContext.oscillators).toBe(FEEDBACK_TONES.levelUp.length);
    await act(async () => {
      await vi.advanceTimersByTimeAsync(3_000);
    });
    expect(screen.queryByText(CELEBRATION_COPY.levelUpTitle(2))).toBeNull();

    resetMyStarsCacheForTests();
    await act(async () => {
      announceStarsEarned(5);
      await vi.advanceTimersByTimeAsync(0);
    });
    expect(screen.queryByRole("status")).toBeNull();
  });

  it("sıradan kazançta kart yok, yalnız kısa ton; yıldızlar okunamazsa da ton çalar", async () => {
    stubStars(null);
    render(<GamificationHost />);
    await act(async () => {
      announceStarsEarned(12);
      await Promise.resolve();
      await Promise.resolve();
    });
    expect(screen.queryByRole("status")).toBeNull();
    expect(FakeAudioContext.oscillators).toBe(FEEDBACK_TONES.complete.length);
  });

  it("kabuğun her görünümünde bağlı (oturum ekranı dahil)", () => {
    const shell = readFileSync("src/components/parity/sor-shell.tsx", "utf8");
    expect(shell).toContain("<GamificationHost />");
  });
});

describe("sayaç ve cevap anları", () => {
  it("'+N yıldız' ekran okuyucuya yalnız son değer; hareket azaltmada doğrudan son değer", () => {
    vi.stubGlobal("matchMedia", (query: string) => ({ matches: query.includes("reduce"), addEventListener: vi.fn(), removeEventListener: vi.fn() }));
    const { container } = render(<StarsCountUp value={17} />);
    expect(container.querySelector(".sr-only")?.textContent).toBe("+17 yıldız");
    expect(container.querySelector('[aria-hidden="true"]:not(svg)')?.textContent).toBe("+17 yıldız");
  });

  it("doğru/yanlış kartı: cevap anında bir kez ses; cevaptan sonra tekrar çalmaz", () => {
    const onPick = vi.fn();
    const view = (revealed: boolean) => (
      <TrueFalseFocusCard index={0} total={2} statement="Önerme" picked={null} correct revealed={revealed} explanation="Açıklama" nextLabel="Sonraki" onPick={onPick} onNext={vi.fn()} />
    );
    const { rerender } = render(view(false));
    fireEvent.click(screen.getByRole("button", { name: /Yanlış/ }));
    expect(onPick).toHaveBeenCalledWith(false);
    expect(FakeAudioContext.oscillators).toBe(FEEDBACK_TONES.wrong.length);
    rerender(view(true));
    expect(vibrate).toHaveBeenCalledTimes(1);
  });

  it("stüdyoda ses artık herkese (önce yalnız Plus'a): eski Plus tonu yok, ortak giriş var", () => {
    for (const file of ["src/components/learning/studio/quiz-studio.tsx", "src/components/learning/studio/true-false-studio.tsx", "src/components/learning/studio/studio-shared.tsx"]) {
      const source = readFileSync(file, "utf8");
      expect(source, file).not.toContain("playPlusTone");
      expect(source, file).toContain('from "@/lib/feedback/feedback"');
    }
  });
});

describe("günlük tekrar yıldızı", () => {
  it("kural listede ve tek kaynaktan; soru başına değil, günde bir", () => {
    expect(REVIEW_DAY_STARS).toBe(10);
    expect(STAR_RULES.some((rule) => rule.title === "Günlük tekrar" && rule.amount === "10")).toBe(true);
    const route = readFileSync("src/app/api/learning/exam-prep/review/route.ts", "utf8");
    expect(route).toContain("!outcome.practiced && outcome.remaining === 0");
    expect(route).toContain("review-day:${prepId}:${istanbulDay()}");
  });
});
