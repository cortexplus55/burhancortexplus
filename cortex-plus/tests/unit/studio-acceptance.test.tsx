// @vitest-environment jsdom
import { useState } from "react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { RealtimeCallBoard } from "@/components/chat/realtime/realtime-call-board";
import { RealtimeCallScreen } from "@/components/chat/realtime/realtime-call-screen";
import { PendulumLab, type Swing } from "@/components/chat/realtime/pendulum-lab";
import { HeartAtlas } from "@/components/chat/realtime/heart-atlas";
import { LabReviewList } from "@/components/chat/realtime/lab-review";
import { PlanetLab } from "@/components/chat/realtime/planet-lab";
import { chambers } from "@/lib/lab/heart-atlas";
import { observe } from "@/lib/lab/lesson-experiment";
import { projectile } from "@/lib/lab/projectile";
import { labScope, readLab } from "@/lib/lab/review";
import { applyCallUpdate, EMPTY_CALL_LINES } from "@/lib/tutor/realtime/call-screen";
import type { RealtimeTutorController } from "@/lib/tutor/realtime/use-realtime-tutor";

const account = vi.hoisted(() => ({ draftScope: "A" }));
vi.mock("@/lib/student/student-shell-context", () => ({ useStudentShellAccount: () => account }));

beforeEach(() => {
  vi.stubEnv("NEXT_PUBLIC_BILGE_LABS", "on");
  vi.spyOn(navigator, "hardwareConcurrency", "get").mockReturnValue(8);
});
afterEach(() => {
  cleanup();
  localStorage.clear();
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
  vi.restoreAllMocks();
  account.draftScope = "A";
});

const change = (label: string | RegExp, value: string) => fireEvent.change(screen.getByLabelText(label), { target: { value } });
const click = (name: string) => fireEvent.click(screen.getByRole("button", { name }));
const board = (question: string, point = vi.fn()) => (
  <RealtimeCallBoard prepId="lesson" onPoint={point} open toggleRef={null} waiting={false} onToggle={vi.fn()}
    board={{ key: question, question, spoken: "Örneğe bakalım.", complete: true, automatic: true, card: null }} />
);

// Beklenen değerler, uygulamadaki hesaplama işlevi kullanılmadan belirlendi.
const experiments = [
  ["quadratic", "Fonksiyonu anlat", "x", [1, 4, 9, 16, 25, 36]],
  ["light", "Noktasal ışık kaynağını anlat", "Uzaklık", [36, 9, 4, 2.25, 1.44, 1]],
  ["force", "Kuvveti anlat", "Kütle", [12, 6, 4, 3, 2.4, 2]],
  ["circuit", "Ohm kanununu anlat", "Direnç", [12, 6, 4, 3, 2.4, 2]],
  ["solution", "Kütle derişimini anlat", "Çözelti hacmi", [12, 6, 4, 3, 2.4]],
  ["cell", "Hücreyi anlat", "Kenar", [6, 3, 2, 1.5, 1.2, 1]],
] as const;

it.each(experiments)("K059 · %s tahmini kaydeder, her değerde iki görünüm aynı sonucu verir", (kind, question, label, expected) => {
  const point = vi.fn();
  const ui = render(board(question, point));
  const prediction = kind === "quadratic" ? "up" : "down";
  change("İsteğe bağlı tahmin", prediction);
  expect(screen.getByText(/Tahminin tuttu/)).toBeTruthy();
  expect(readLab(labScope("A", "lesson"), kind)?.work.prediction).toBe(prediction);
  const toggle = screen.getByRole("button", { name: "Hafif görünüm" });
  for (const [i, result] of expected.entries()) {
    change(label, String(i + 1));
    expect(observe(kind, i + 1).result).toBeCloseTo(result, 10);
    const summary = point.mock.lastCall?.[0];
    expect(screen.getByRole("img", { name: summary }).textContent).toContain("Şimdi" + result.toLocaleString("tr"));
    fireEvent.click(toggle);
    expect(screen.getByText(summary)).toBeTruthy();
    fireEvent.click(toggle);
  }
  expect(point).toHaveBeenCalledTimes(expected.length + 1);
  ui.unmount();
  vi.spyOn(navigator, "hardwareConcurrency", "get").mockReturnValue(2);
  render(board(question, point));
  expect(screen.getByRole("button", { name: "Hafif görünüm" }).getAttribute("aria-pressed")).toBe("true");
  expect(screen.getByText(point.mock.lastCall?.[0])).toBeTruthy();
});

it.each([[25, 9.81], [100, 9.81], [100, 1.62], [200, 3.71]])(
  "7.6 · %i cm ve %f m/s² için sarkaç çizimi ile iletilen periyot uyuşur", (cm, g) => {
    let frame: FrameRequestCallback;
    vi.stubGlobal("requestAnimationFrame", (next: FrameRequestCallback) => { frame = next; return 1; });
    vi.stubGlobal("cancelAnimationFrame", vi.fn());
    const point = vi.fn();
    function Host() {
      const [draft, save] = useState<Swing | null>(null);
      return <PendulumLab draft={draft} onSave={save} onPoint={point} />;
    }
    render(<Host />);
    change(/İpi iki kat/, "up");
    expect(screen.getByText(/Tahminin tuttu/)).toBeTruthy();
    click("Tekrar dene");
    change(/İp uzunluğu/, String(cm));
    change(/Yer çekimi/, String(g));
    const cycle = 2 * Math.PI * Math.sqrt(cm / 100 / g);
    const drawing = screen.getByRole("img");
    const label = drawing.getAttribute("aria-label");
    expect(label).toContain(cycle.toFixed(2).replace(".", ",") + " sn");
    expect(point.mock.lastCall?.[0]).toBe("Basit sarkaç. " + label);
    // En uzun periyotta da kareler arası süre 100 ms sınırının altında kalır.
    frame!(100);
    for (let i = 1; i <= 128; i++) {
      frame!(100 + 1000 * cycle * i / 128);
      if (i % 32 === 0) {
        const transform = drawing.querySelector("g")?.getAttribute("transform");
        expect(Number(transform?.match(/rotate\((\S+)/)?.[1])).toBeCloseTo([0, -9, 0, 9][i / 32 - 1], 8);
      }
    }
  },
);

it("7.7 · duvarı kaldırır, akışı durdurur, üç dilde dört odacığı doğru görevle eşler", () => {
  const point = vi.fn();
  const ui = render(<HeartAtlas topic="Kalbin yapısı" onPoint={point} />);
  change("Kalbi döndür", "90");
  const count = ui.container.querySelectorAll("polygon").length;
  click("Dış duvar");
  expect(ui.container.querySelectorAll("polygon").length).toBeLessThan(count);
  const flows = () => Array.from(ui.container.querySelectorAll('[stroke-dasharray="3 13"]'));
  click("Durdur");
  expect(flows().map(path => path.getAttribute("class"))).toEqual(["", ""]);
  click("Oynat");
  expect(flows().every(path => !!path.getAttribute("class"))).toBe(true);
  click("Kan akışı");
  expect(flows()).toHaveLength(0);
  click("Kan akışı");
  expect(flows()).toHaveLength(2);
  for (const light of [false, true]) {
    if (light) click("Hafif görünüm");
    for (const language of [0, 1, 2]) {
      change("Terim dili", String(language));
      for (const chamber of chambers) {
        const zone = screen.getByLabelText(chamber.name[language]);
        fireEvent.click(zone);
        expect(zone.getAttribute("aria-pressed")).toBe("true");
        expect(screen.getByText(chamber.tip)).toBeTruthy();
        expect(point.mock.lastCall?.[0]).toBe(chamber.name[0] + " · " + chamber.tip);
      }
    }
  }
});

it("7.10 · ertesi gün iki tekrarı sırayla çözer, diğer öğrencinin sorusu ve kendi açısı korunur", async () => {
  const day = 86400000;
  const start = Date.now();
  const now = vi.spyOn(Date, "now").mockReturnValue(start);
  const topic = "Eğik atışı göster";
  for (const student of ["A", "B"]) {
    account.draftScope = student;
    const ui = render(board(topic));
    await screen.findByLabelText("Atış açısı");
    change(/Açı 30°/, "up");
    const angle = student === "A" ? 49 : 57;
    change("Atış açısı", String(angle));
    click("Derse devam et");
    expect(screen.getByText(/Son çalışman/).textContent).toContain(projectile(angle).summary);
    ui.unmount();
  }
  account.draftScope = "A";
  now.mockReturnValue(start + 60000);
  const force = render(board("Kuvveti anlat"));
  change("İsteğe bağlı tahmin", "up");
  click("Derse devam et");
  force.unmount();
  now.mockReturnValue(start + day);
  const list = render(<LabReviewList prepId="lesson" />);
  expect(screen.getByText("Deneyden kısa tekrar · 2")).toBeTruthy();
  click("Üç katına çıkar");
  expect(screen.getByText(/Aynı kuvvet daha/)).toBeTruthy();
  click("Üçte birine iner");
  expect(screen.getByText("Deneyden kısa tekrar · 1")).toBeTruthy();
  expect(screen.getByText(projectile(49).summary)).toBeTruthy();
  click("65°");
  expect(screen.queryByText(/Deneyden kısa/)).toBeNull();
  account.draftScope = "B";
  list.rerender(<LabReviewList prepId="lesson" />);
  expect(screen.getByText("Deneyden kısa tekrar · 1")).toBeTruthy();
  expect(screen.getByText(projectile(57).summary)).toBeTruthy();
  list.unmount();
  account.draftScope = "A";
  render(board(topic));
  expect((await screen.findByLabelText("Atış açısı") as HTMLInputElement).value).toBe("49");
  now.mockReturnValue(start + day * 7);
  expect(readLab(labScope("B", "lesson"), "projectile")).toBeNull();
  expect(readLab(labScope("A", "lesson"), "projectile")?.review).toBe(false);
});

it("7.1 · seçilen açı bas konuş ve kısmi altyazı boyunca korunur", async () => {
  const point = vi.fn();
  const actor = {
    status: "listening", muted: false, pushToTalk: true, talkHeld: false, reconnecting: false, imagesLeft: 3,
    holdToTalk: vi.fn(), releaseTalk: vi.fn(), cancelTalk: vi.fn(),
    getListeningState: () => "quiet", readLevels: () => ({ input: 0, output: 0 }),
  };
  const ask = applyCallUpdate(EMPTY_CALL_LINES, { role: "user", id: "u1", text: "Eğik atışı göster", final: true }, []);
  const first = applyCallUpdate(ask.lines, { role: "assistant", id: "a1", text: "Deneye bakalım.", final: true }, ask.userIds);
  const draw = (lines: typeof first.lines, pointedStep?: string) => (
    <RealtimeCallScreen tutor={actor as unknown as RealtimeTutorController} characterName="Bilge" clockLine="00:14"
      prepId="lesson" notice={null} idleWarning={false} lines={lines} settings={null} card={null} onPhoto={vi.fn()}
      onType={vi.fn()} onEnd={vi.fn()} onMinimize={vi.fn()} onPoint={point} pointedStep={pointedStep} />
  );
  const ui = render(draw(first.lines));
  const angle = await screen.findByLabelText("Atış açısı") as HTMLInputElement;
  change("Atış açısı", "85");
  const step = point.mock.lastCall?.[0];
  expect(step).toContain("85°. Menzil 7,08 m");
  ui.rerender(draw(first.lines, step));
  for (const state of ["açık", "kapalı"]) {
    click("Ders araçları");
    click("Altyazı " + state);
    expect(screen.getByLabelText("Konuşma dökümü").getAttribute("data-captions")).toBe(String(state === "kapalı"));
  }
  const mic = screen.getByRole("button", { name: "Basılı tut ve konuş" });
  fireEvent.keyDown(mic, { key: " " });
  actor.talkHeld = true;
  ui.rerender(draw(first.lines, step));
  expect(screen.getByLabelText("Atış açısı")).toBe(angle);
  fireEvent.keyUp(mic, { key: " " });
  actor.talkHeld = false;
  expect(actor.holdToTalk).toHaveBeenCalledTimes(1);
  expect(actor.releaseTalk).toHaveBeenCalledTimes(1);
  let next = applyCallUpdate(first.lines, { role: "user", id: "u2", text: "Burayı anlat", final: true }, first.userIds, step);
  for (const final of [false, true]) {
    const text = final ? "Menzil azaldı." : "Menzil";
    next = applyCallUpdate(next.lines, { role: "assistant", id: "a2", text, final }, next.userIds);
    ui.rerender(draw(next.lines));
    expect(screen.getByLabelText("Konuşma dökümü").textContent).toContain(text);
    expect(screen.getByLabelText("Atış açısı")).toBe(angle);
    expect(angle.value).toBe("85");
  }
});

it("7.8 · Dünya ve Jüpiter'in çizimdeki gerçek çap oranı ile öğretim ölçeğini ayırır", () => {
  const ui = render(<PlanetLab topic="Dünya ile Jüpiter'i karşılaştır" onPoint={vi.fn()} />);
  const ratio = () => {
    const disks = Array.from(ui.container.querySelectorAll('svg g[transform*="scale"]'));
    const scale = disks.map(disk => Number(disk.getAttribute("transform")?.match(/scale\(([^)]+)\)/)?.[1]));
    return scale[0] / scale[1];
  };
  const real = 6371.0084 / 69911;
  expect(ratio()).toBeCloseTo(Math.sqrt(real), 8);
  change("Ölçek", "real");
  expect(ratio()).toBeCloseTo(real, 8);
  change("Deney", "tilt");
  for (const tilt of ["0", "23.4", "45"]) {
    change("Eksen eğikliği", tilt);
    const minutes = ["jun", "dec"].map(season => {
      change("Gündönümü", season);
      const time = screen.getByText(/gündönümünde.*gündüz yaklaşık/).textContent?.match(/(\d+) sa (\d+) dk/);
      return 60 * Number(time?.[1]) + Number(time?.[2]);
    });
    expect(minutes[0] + minutes[1]).toBe(1440);
    if (tilt === "0") expect(minutes).toEqual([720, 720]);
    else expect(minutes[0]).toBeGreaterThan(minutes[1]);
  }
});
