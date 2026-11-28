// @vitest-environment jsdom
import { readFileSync } from "node:fs";
import { useState } from "react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { COACH_ASK_LABEL, CoachAskButton, CoachDrawer } from "@/components/parity/coach-drawer";
import { ScratchPad } from "@/components/parity/scratch-pad";
import { ExamNodeSession } from "@/components/parity/exam-node-session";

/*
  "Eğitmene Sor" çekmecesi (29 Kasım 2026, ürün sahibinin isteği): sabit eğitmen kartı kalktı; eğitmen "İşlem Tahtası"nın
  yanındaki düğmeyle açılan çekmecede. Sohbet soruya bağlı ve kapatıp açınca kalır; sonraki soruda o sorunun konuşması.
*/

vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: vi.fn(), replace: vi.fn(), refresh: vi.fn(), prefetch: vi.fn() }),
  usePathname: () => "/deneme-sinavlari/prep-1/dugum/node-1",
  useSearchParams: () => new URLSearchParams(),
}));

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  document.documentElement.className = "";
});

describe("düğme", () => {
  it("adı sabit, çekmeceyi açtığını söyler; sohbet varsa nokta ve açıklama", () => {
    const { rerender } = render(<CoachAskButton expanded={false} active={false} onClick={() => undefined} />);
    const button = screen.getByRole("button", { name: COACH_ASK_LABEL });
    expect(button.getAttribute("aria-haspopup")).toBe("dialog");
    expect(button.getAttribute("aria-expanded")).toBe("false");
    expect(button.querySelector("svg")).toBeTruthy();
    expect(button.getAttribute("data-active")).toBeNull();
    rerender(<CoachAskButton expanded active onClick={() => undefined} />);
    expect(button.getAttribute("aria-expanded")).toBe("true");
    expect(button.getAttribute("data-active")).toBe("true");
    expect(screen.getByRole("button", { name: COACH_ASK_LABEL }).getAttribute("aria-describedby")).toBeTruthy();
    expect(document.querySelector(".cp-coach-ask-dot")).toBeTruthy();
  });

  it("İşlem Tahtası ile aynı satırda", () => {
    render(<ScratchPad aside={<CoachAskButton expanded={false} active={false} onClick={() => undefined} />} />);
    const row = document.querySelector(".cp-scratch-row")!;
    expect(row.textContent).toContain("İşlem Tahtası");
    expect(row.textContent).toContain(COACH_ASK_LABEL);
  });
});

function DrawerHarness({ onClose }: { onClose?: () => void }) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <CoachAskButton expanded={open} active={false} onClick={() => setOpen(true)} />
      <CoachDrawer
        open={open}
        onClose={() => {
          onClose?.();
          setOpen(false);
        }}
        title="Eğitmen • Soru 3"
      >
        <textarea aria-label="Eğitmene yaz" />
      </CoachDrawer>
    </>
  );
}

describe("çekmece", () => {
  it("kapalıyken ekranda değil; açılınca başlıklı pencere; × , Escape ve dışarı dokunuş kapatır; odak düğmeye döner", async () => {
    render(<DrawerHarness />);
    expect(screen.queryByRole("dialog")).toBeNull();
    const ask = screen.getByRole("button", { name: COACH_ASK_LABEL });
    ask.focus();
    fireEvent.click(ask);
    const dialog = screen.getByRole("dialog", { name: "Eğitmen • Soru 3" });
    // Test ortamında ekran ölçülemez: alttan sayfa (telefon) sayılır.
    expect(dialog.getAttribute("aria-modal")).toBe("true");
    expect(document.querySelector(".cp-coach-handle")).toBeTruthy();
    expect(document.documentElement.classList.contains("cx-coach-sheet-open")).toBe(true);

    fireEvent.keyDown(document, { key: "Escape" });
    expect(screen.queryByRole("dialog")).toBeNull();
    expect(document.documentElement.classList.contains("cx-coach-sheet-open")).toBe(false);
    expect(document.activeElement).toBe(ask);

    fireEvent.click(ask);
    fireEvent.click(screen.getByTestId("coach-scrim"));
    expect(screen.queryByRole("dialog")).toBeNull();

    fireEvent.click(ask);
    const close = screen.getByRole("button", { name: "Eğitmeni kapat" });
    expect(close.querySelector("svg")).toBeTruthy();
    expect(close.textContent).toBe("");
    fireEvent.click(close);
    expect(screen.queryByRole("dialog")).toBeNull();
  });

  it("kapalıyken içerik DOM'da kalır (yazılan mesaj kaybolmaz)", () => {
    render(<DrawerHarness />);
    fireEvent.click(screen.getByRole("button", { name: COACH_ASK_LABEL }));
    const box = screen.getByRole("textbox", { name: "Eğitmene yaz" }) as HTMLTextAreaElement;
    fireEvent.change(box, { target: { value: "yarım mesaj" } });
    fireEvent.keyDown(document, { key: "Escape" });
    fireEvent.click(screen.getByRole("button", { name: COACH_ASK_LABEL }));
    expect((screen.getByRole("textbox", { name: "Eğitmene yaz" }) as HTMLTextAreaElement).value).toBe("yarım mesaj");
  });
});

const QUIZ = {
  type: "quiz",
  questions: [
    { text: "Akım hangi birimle ölçülür?", options: ["Amper", "Newton"], correct: ["Amper"], multi: false, explanation: "Akımın birimi amperdir." },
    { text: "Kuvvetin birimi nedir?", options: ["Newton", "Volt"], correct: ["Newton"], multi: false, explanation: "Kuvvetin birimi newtondur." },
  ],
};

function renderQuiz() {
  const coachCalls: { itemText?: string; messages?: unknown[] }[] = [];
  vi.stubGlobal(
    "fetch",
    vi.fn((input: RequestInfo | URL, init?: RequestInit) => {
      const url = String(input);
      const body = JSON.parse(String(init?.body ?? "{}")) as Record<string, unknown>;
      if (url.includes("/coach")) {
        coachCalls.push(body as { itemText?: string; messages?: unknown[] });
        return Promise.resolve(new Response(JSON.stringify({ reply: `Cevap ${coachCalls.length}` }), { status: 200 }));
      }
      const data = body.action === "resume" ? { resumed: true, attemptId: "attempt-1", payload: QUIZ } : {};
      return Promise.resolve(new Response(JSON.stringify(data), { status: 200 }));
    }),
  );
  render(<ExamNodeSession prepId="prep-1" nodeId="node-1" kind="quiz" prepTitle="Fizik" topicLabel="Elektrik" resumeEnabled />);
  return { coachCalls };
}

describe("oturumda", () => {
  it("sabit kart yok; sohbet kapatıp açınca kalır; sonraki soruda o sorunun konuşması ve başlığı", async () => {
    const { coachCalls } = renderQuiz();
    await screen.findByText("Akım hangi birimle ölçülür?");
    // Sayfanın altında eğitmen kartı yok.
    expect(screen.queryByRole("button", { name: "Bilmiyorum, sen anlat" })).toBeNull();
    const ask = screen.getByRole("button", { name: COACH_ASK_LABEL });

    fireEvent.click(ask);
    expect(screen.getByRole("dialog", { name: "Eğitmen • Soru 1" })).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Bilmiyorum, sen anlat" }));
    await screen.findByText("Cevap 1");
    fireEvent.click(screen.getByRole("button", { name: "Eğitmeni kapat" }));
    expect(screen.queryByRole("dialog")).toBeNull();
    expect(ask.getAttribute("data-active")).toBe("true");
    fireEvent.click(ask);
    expect(screen.getByText("Cevap 1")).toBeTruthy();
    fireEvent.keyDown(document, { key: "Escape" });

    fireEvent.click(screen.getByRole("button", { name: /Amper/ }));
    fireEvent.click(screen.getByRole("button", { name: "Kontrol et" }));
    fireEvent.click(await screen.findByRole("button", { name: "Devam et" }));
    await screen.findByText("Kuvvetin birimi nedir?");
    const askNext = screen.getByRole("button", { name: COACH_ASK_LABEL });
    expect(askNext.getAttribute("data-active")).toBeNull();
    fireEvent.click(askNext);
    expect(screen.getByRole("dialog", { name: "Eğitmen • Soru 2" })).toBeTruthy();
    expect(screen.queryByText("Cevap 1")).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "Bir ipucu ver" }));
    await screen.findByText("Cevap 2");
    await waitFor(() => expect(coachCalls).toHaveLength(2));
    expect(coachCalls[1]!.itemText).toBe("Kuvvetin birimi nedir?");
    expect(coachCalls[1]!.messages).toHaveLength(1);
  });

  it("oturum bitince çekmece kapanır", async () => {
    renderQuiz();
    await screen.findByText("Akım hangi birimle ölçülür?");
    fireEvent.click(screen.getByRole("button", { name: COACH_ASK_LABEL }));
    expect(screen.getByRole("dialog")).toBeTruthy();
    await act(async () => {
      fireEvent.keyDown(document, { key: "Escape" });
    });
    expect(screen.queryByRole("dialog")).toBeNull();
  });
});

describe("kaynak bekçisi", () => {
  it("oturum çıkışı × çizim (yazı karakteri değil); D/Y klavye ipucu dokunmatikte gizli", () => {
    const chrome = readFileSync("src/components/parity/exam-node/chrome.tsx", "utf8");
    expect(chrome).toContain('className="cp-back-pill cp-session-close"');
    expect(chrome).not.toMatch(/onClick=\{requestExit\}>\s*×\s*</);
    const css = readFileSync("src/styles/true-false-focus.css", "utf8");
    expect(css).toMatch(/@media \(max-width: 767px\), \(hover: none\), \(pointer: coarse\) \{\s*\.tf-focus-hint \{\s*display: none;/);
  });

  it("eğitmen yalnız çekmecede (sayfanın altında sabit kart yok)", () => {
    const chrome = readFileSync("src/components/parity/exam-node/chrome.tsx", "utf8");
    expect(chrome).toMatch(/<CoachDrawer[\s\S]*<ExamNodeCoach\s+embedded/);
    for (const file of ["quiz", "true-false"]) {
      expect(readFileSync(`src/components/parity/exam-node/${file}.tsx`, "utf8")).toContain("<SessionTools life={life} scratch />");
    }
  });
});
