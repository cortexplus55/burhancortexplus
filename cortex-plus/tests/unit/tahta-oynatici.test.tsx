// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { BoardPlayer } from "@/components/board/board-player";
import { boardSampleModel } from "@/lib/board/samples";
import { BOARD_COPY } from "@/lib/board/copy";
import { beatCost, planBeat } from "@/lib/board/playback";

/*
  "Tahtada anlat" oynatıcısı (11 Aralık 2026): kontroller (oynat/duraklat, hız, altyazı, "…" menüsü), "Sıra sende"
  kartı (yanlış → ikinci hak, iki yanlış → kart kapanır), bitişte takip sorusu ve "Tahta notu" kaydı, ekranda ham
  simge olmaması ve hareket azaltma. Kareler elle ilerletilir.
*/

// next/font birim testinde çalışmaz; tahtanın yazı tipi sınıfı sahte (ilk açılış testleriyle aynı yol).
vi.mock("@/components/board/board-fonts", () => ({ BOARD_FONT_CLASS: "board-fonts" }));
vi.mock("next/link", () => ({
  default: ({ href, children, ...rest }: { href: string; children: React.ReactNode }) => (
    <a href={href} {...rest}>
      {children}
    </a>
  ),
}));

function frames() {
  let queue: FrameRequestCallback[] = [];
  let id = 0;
  let now = 0;
  const raf = window.requestAnimationFrame;
  const caf = window.cancelAnimationFrame;
  window.requestAnimationFrame = (callback) => {
    queue.push(callback);
    id += 1;
    return id;
  };
  window.cancelAnimationFrame = () => {
    queue = [];
  };
  return {
    advance(ms: number) {
      act(() => {
        for (let elapsed = 0; elapsed < ms; elapsed += 16) {
          now += 16;
          const run = queue;
          queue = [];
          for (const callback of run) callback(now);
        }
      });
    },
    restore() {
      window.requestAnimationFrame = raf;
      window.cancelAnimationFrame = caf;
    },
  };
}

let clock: ReturnType<typeof frames>;
let reduced = false;

beforeEach(() => {
  clock = frames();
  reduced = false;
  window.matchMedia = ((query: string) => ({
    matches: reduced && query.includes("reduce"),
    media: query,
    addEventListener: () => undefined,
    removeEventListener: () => undefined,
  })) as unknown as typeof window.matchMedia;
  vi.spyOn(HTMLMediaElement.prototype, "pause").mockImplementation(() => undefined);
  vi.spyOn(HTMLMediaElement.prototype, "play").mockImplementation(() => Promise.resolve());
});

afterEach(() => {
  cleanup();
  clock.restore();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

function untilAsk(limitMs = 180_000) {
  for (let spent = 0; spent < limitMs; spent += 1000) {
    if (document.querySelector("[data-board-ask]")) return;
    clock.advance(1000);
  }
  throw new Error("soru gelmedi");
}

function untilEnd(limitMs = 240_000) {
  for (let spent = 0; spent < limitMs; spent += 1000) {
    if (document.querySelector(".cx-board")?.getAttribute("data-status") === "ended") return;
    clock.advance(1000);
  }
  throw new Error("tahta bitmedi");
}

function player(extra: Partial<React.ComponentProps<typeof BoardPlayer>> = {}) {
  const model = boardSampleModel("hucre");
  const onFollowUp = vi.fn();
  render(<BoardPlayer model={model} teacherName="Bilge" audio={null} closeHref="/ogretmen" onFollowUp={onFollowUp} {...extra} />);
  return { model, onFollowUp };
}

describe("tahta oynatıcısı", () => {
  it("üst çubuk, öğretmenin adı ve ilk altyazı; ham simge yok", () => {
    const { model } = player();
    clock.advance(32);
    expect(screen.getByText(BOARD_COPY.title)).toBeTruthy();
    expect(screen.getByText("Bilge")).toBeTruthy();
    expect(document.querySelector("[data-board-caption]")?.textContent).toBe(model.beats[0]!.say);
    clock.advance(120_000);
    const visible = (document.querySelector(".cx-board")?.textContent ?? "").replace(/\s+/g, " ");
    expect(visible).not.toMatch(/[$\\^]|\*\*|==/);
    expect(visible).not.toMatch(/[A-Za-z]_[A-Za-z0-9]/);
  });

  it("duraklat / sürdür, hız ve altyazı düğmeleri", () => {
    player();
    clock.advance(32);
    const play = document.querySelector<HTMLButtonElement>("[data-board-play]")!;
    expect(play.getAttribute("aria-label")).toBe(BOARD_COPY.pause);
    fireEvent.click(play);
    expect(play.getAttribute("aria-label")).toBe(BOARD_COPY.play);
    const caption = document.querySelector("[data-board-caption]")!.textContent;
    clock.advance(30_000);
    expect(document.querySelector("[data-board-caption]")!.textContent).toBe(caption);
    fireEvent.click(play);
    expect(play.getAttribute("aria-label")).toBe(BOARD_COPY.pause);

    const speed = document.querySelector<HTMLButtonElement>("[data-board-speed]")!;
    expect(speed.textContent).toBe("1×");
    fireEvent.click(speed);
    expect(speed.textContent).toBe("1,25×");
    fireEvent.click(speed);
    expect(speed.textContent).toBe("1,5×");
    fireEvent.click(speed);
    expect(speed.textContent).toBe("0,75×");
    fireEvent.click(speed);
    expect(speed.textContent).toBe("1×");

    const cc = document.querySelector<HTMLButtonElement>("[data-board-cc]")!;
    fireEvent.click(cc);
    expect((document.querySelector("[data-board-caption]") as HTMLElement).hidden).toBe(true);
    expect(document.querySelector(".cx-board")!.getAttribute("data-captions")).toBe("off");
    fireEvent.click(cc);
    expect((document.querySelector("[data-board-caption]") as HTMLElement).hidden).toBe(false);

    // Örnekte ses yok: ses düğmesi kapalı ve nedenini söyler.
    const sound = document.querySelector<HTMLButtonElement>("[data-board-sound]")!;
    expect(sound.disabled).toBe(true);
    expect(sound.getAttribute("aria-label")).toBe(BOARD_COPY.soundMissing);
  });

  it("Sıra sende: tahta durur; yanlış → ipucu ve ikinci hak; ikinci yanlış → kart kapanır, ders sürer", () => {
    const { model } = player();
    untilAsk();
    const ask = model.asks[0]!;
    expect(screen.getByText(BOARD_COPY.askInput)).toBeTruthy();
    expect(screen.getByText(ask.question, { selector: ".cx-board-ask-question" })).toBeTruthy();
    const wrongs = [0, 1, 2].filter((index) => index !== ask.correct);
    const options = () => [...document.querySelectorAll<HTMLButtonElement>(".cx-board-option")];
    expect(options()).toHaveLength(3);

    fireEvent.click(options()[wrongs[0]!]!);
    clock.advance(15_000);
    expect(document.querySelector("[data-board-ask]")).toBeTruthy();
    expect(options()[wrongs[0]!]!.disabled).toBe(true);
    expect(options()[wrongs[0]!]!.getAttribute("aria-label")).toContain(BOARD_COPY.askWrong);
    // İpucu tahtaya yazıldı.
    expect(document.querySelector('[data-board-el$="-hint"]')).toBeTruthy();

    fireEvent.click(options()[wrongs[1]!]!);
    expect(document.querySelector("[data-board-ask]")).toBeNull();
    clock.advance(20_000);
    expect(document.querySelector('[data-board-el$="-answer"]')).toBeTruthy();
  });

  it("doğru cevap kartı kapatır; bitişte takip sorusu yeni tahtayı ister ve Tahta notu kaydedilir", async () => {
    const fetchMock = vi.fn(async () => new Response(JSON.stringify({ saved: true }), { status: 200 }));
    vi.stubGlobal("fetch", fetchMock);
    const { model, onFollowUp } = player({ note: { boardId: "b1", prepId: "p1" } });
    untilAsk();
    fireEvent.click(document.querySelectorAll<HTMLButtonElement>(".cx-board-option")[model.asks[0]!.correct]!);
    untilEnd();
    expect(document.querySelector("[data-board-caption]")!.textContent).toBe(BOARD_COPY.endLine);
    expect(fetchMock).toHaveBeenCalledWith("/api/learning/board/note", expect.objectContaining({ method: "POST" }));
    await act(async () => undefined);
    expect(screen.getByText(BOARD_COPY.noteSaved)).toBeTruthy();

    const input = screen.getByLabelText(BOARD_COPY.endLine);
    fireEvent.change(input, { target: { value: "Peki mitokondri?" } });
    fireEvent.click(screen.getByLabelText(BOARD_COPY.followSend()));
    expect(onFollowUp).toHaveBeenCalledWith("Peki mitokondri?");
  });

  it("… menüsü: Hepsini göster sona atlar, Baştan oynat ilk vuruşa döner; Escape kapatır", () => {
    const { model } = player();
    clock.advance(32);
    const more = document.querySelector<HTMLButtonElement>("[data-board-more]")!;
    fireEvent.click(more);
    expect(screen.getByRole("menu")).toBeTruthy();
    fireEvent.keyDown(window, { key: "Escape" });
    expect(screen.queryByRole("menu")).toBeNull();
    // U4: "Hepsini göster" menüde değil, kontrol satırında görünür.
    expect(screen.queryByRole("menuitem", { name: new RegExp(BOARD_COPY.showAll) })).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: BOARD_COPY.showAll }));
    clock.advance(32);
    expect(document.querySelector("[data-board-show-all]")).toBeNull();
    expect(document.querySelector(".cx-board")!.getAttribute("data-status")).toBe("ended");
    // Baştan oynat "…" menüsünde (referans düzeni: üstte beş kontrol).
    fireEvent.click(more);
    fireEvent.click(document.querySelector<HTMLButtonElement>("[data-board-replay]")!);
    clock.advance(32);
    expect(document.querySelector(".cx-board")!.getAttribute("data-status")).toBe("playing");
    expect(document.querySelector("[data-board-caption]")!.textContent).toBe(model.beats[0]!.say);
  });

  it("geç gelen sesi yalnız ilgili adımda başlatır ve bitmesini bekler", async () => {
    const model = boardSampleModel("hucre");
    const first = model.beats[0]!;
    const { holdMs } = planBeat(beatCost(model.elements.filter((element) => element.beat === 0)), first.say, null);
    player({ model, audio: { tracks: { [first.speechId!]: { url: "blob:ilk", durationMs: holdMs } } } });
    // İlk sesin yüklenmesi gecikti, altyazı süresinin yarısından fazlası geçti.
    clock.advance(holdMs * 0.75);
    expect(HTMLMediaElement.prototype.play).not.toHaveBeenCalled();
    await act(async () => undefined);
    expect(HTMLMediaElement.prototype.play).toHaveBeenCalledOnce();
    clock.advance(holdMs * 0.5);
    expect(document.querySelector("[data-board-caption]")?.textContent).toBe(first.say);
  });

  it("duraklatma sırasında gelen ses kullanıcı sürdürünce başlar", async () => {
    const model = boardSampleModel("hucre");
    player({ model, audio: { tracks: { [model.beats[0]!.speechId!]: { url: "blob:ilk", durationMs: 3000 } } } });
    const play = document.querySelector<HTMLButtonElement>("[data-board-play]")!;
    fireEvent.click(play);
    await act(async () => undefined);
    expect(HTMLMediaElement.prototype.play).not.toHaveBeenCalled();
    fireEvent.click(play);
    await act(async () => undefined);
    expect(HTMLMediaElement.prototype.play).toHaveBeenCalledOnce();
  });

  it("otomatik oynatma engellenince görünür düğme aynı sesi yeniden başlatır", async () => {
    const model = boardSampleModel("hucre");
    const play = vi.mocked(HTMLMediaElement.prototype.play);
    play.mockRejectedValueOnce(new DOMException("Engellendi", "NotAllowedError"));
    player({ model, audio: { tracks: { [model.beats[0]!.speechId!]: { url: "blob:ilk", durationMs: 3000 } } } });
    await act(async () => undefined);
    fireEvent.click(screen.getByRole("button", { name: "Sesi başlat" }));
    await act(async () => undefined);
    expect(play).toHaveBeenCalledTimes(2);
    expect(screen.queryByRole("button", { name: "Sesi başlat" })).toBeNull();
    expect(document.querySelector("[data-board-sound]")?.getAttribute("aria-pressed")).toBe("true");
  });

  it("sesi olmayan örneği açıkça belirtir, adım göstergesi oynatma ile ilerler", () => {
    const { model } = player({ demo: true });
    expect(screen.getByText("Sessiz örnek")).toBeTruthy();
    const progress = screen.getByRole("progressbar", { name: "Anlatım adımı" }) as HTMLProgressElement;
    expect(progress.value).toBe(1);
    expect(progress.max).toBe(model.beats.length);
    fireEvent.click(screen.getByRole("button", { name: BOARD_COPY.showAll }));
    expect(progress.value).toBe(model.beats.length);
  });

  it("hareket azaltma: ilk vuruşun yazıları anında tam çizili (kırpma yok)", () => {
    reduced = true;
    const { model } = player();
    clock.advance(32);
    const first = model.elements.find((el) => el.beat === 0 && el.kind === "text")!;
    const root = document.querySelector(`[data-board-el="${first.id}"]`)!;
    expect(root.getAttribute("data-done")).toBe("1");
    const clip = root.querySelector("rect[data-clip-line]")!;
    expect(Number(clip.getAttribute("width"))).toBeGreaterThan(40);
  });
});
