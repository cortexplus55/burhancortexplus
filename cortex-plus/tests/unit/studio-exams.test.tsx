// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { CalendarView } from "@/components/parity/calendar-view";
import { ParityExamPrep } from "@/components/parity/exam-prep";
import { OfficialCurriculumPanel } from "@/components/parity/official-curriculum-panel";
import { PaperExamRunner } from "@/components/parity/paper-exam-runner";

vi.mock("next/navigation", () => ({
  usePathname: () => "/deneme-sinavlari",
  useRouter: () => ({ push: vi.fn(), replace: vi.fn(), refresh: vi.fn() }),
}));

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  vi.useRealTimers();
});

function expectScreen(id: number, design: string) {
  expect(document.querySelector(`[data-cp-screen="${id}"]`)?.getAttribute("data-cp-design")).toBe(design);
}

describe("Studio V2 · sınav ekranları", () => {
  it("ilk hazırlıktan kişisel listeye geçerken doğru tasarımı ve gerçek devam bağlantısını gösterir", () => {
    const { rerender } = render(<ParityExamPrep cards={[]} />);
    expectScreen(25, "A");
    rerender(<ParityExamPrep cards={[{
      id: "p1", title: "Biyoloji", progressPct: 50, daysLabel: "7 gün kaldı", topicsDone: 2, topicsTotal: 4,
      targetScore: null, continueHref: "/deneme-sinavlari/p1",
    }]} />);
    expectScreen(24, "C");
    expect(screen.getByText("Biyoloji")).toBeTruthy();
    expect(document.querySelector('a[href="/deneme-sinavlari/p1"]')).toBeTruthy();
  });

  it("mobil takvimde yıl başına denk gelen haftayı açar, ayın tamamına geçişi korur", () => {
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(new Date(2027, 0, 1, 12));
    const { container } = render(<CalendarView items={[]} />);
    const strip = () => container.querySelectorAll(".cp-cal-day:not([data-outside-week])");
    expectScreen(33, "A");
    expect([...strip()].map((day) => day.textContent)).toEqual(["28", "29", "30", "31", "1", "2", "3"]);
    fireEvent.click(screen.getByRole("button", { name: "Tüm ayı göster" }));
    expect(strip().length).toBeGreaterThanOrEqual(31);
    fireEvent.click(screen.getByRole("button", { name: "Bu haftayı göster" }));
    expect(strip()).toHaveLength(7);
    fireEvent.click(screen.getByRole("button", { name: "Sonraki ay" }));
    expect(strip().length).toBeGreaterThanOrEqual(28);
    expect(screen.queryByRole("button", { name: "Tüm ayı göster" })).toBeNull();
  });

  it("müfredat hatasını gösterir, tekrar denendiğinde sadece başarısız yüklemeyi yineler", async () => {
    const request = vi.fn()
      .mockResolvedValueOnce(new Response(null, { status: 503 }))
      .mockResolvedValueOnce(Response.json({ programs: [{ id: "fen", kind: "okul", grade: 7, subject: "Fen Bilimleri" }] }))
      .mockResolvedValueOnce(new Response(null, { status: 503 }))
      .mockResolvedValueOnce(new Response(null, { status: 503 }));
    vi.stubGlobal("fetch", request);
    render(<OfficialCurriculumPanel onClose={vi.fn()} onPick={vi.fn()} onChatFallback={vi.fn()} />);
    const retry = () => screen.getByRole("button", { name: "Tekrar dene" });
    await screen.findByRole("alert");
    expectScreen(29, "C");
    fireEvent.click(retry());
    const subject = await screen.findByRole("radio", { name: "Fen Bilimleri" });
    expectScreen(28, "C");
    fireEvent.click(subject);
    await screen.findByRole("alert");
    fireEvent.click(retry());
    await screen.findByRole("alert");
    expectScreen(29, "C");
    expect(subject.getAttribute("aria-checked")).toBe("true");
    expect(request.mock.calls.map(([url]) => url)).toEqual([
      "/api/curriculum", "/api/curriculum", "/api/curriculum/fen", "/api/curriculum/fen",
    ]);
  });

  it("kâğıt akışında baskı, gerçek sayaç ve yükleme farklı görünümlerde açılır", async () => {
    vi.stubGlobal("print", vi.fn());
    vi.stubGlobal("fetch", vi.fn(async () => Response.json({ timeLeftSec: 120, untimed: false })));
    render(<PaperExamRunner prepId="p" examId="e" title="Biyoloji" questions={[
      { id: "q1", text: "Hücre nedir?", question_type: "open", options: [] },
    ]} />);
    expectScreen(65, "A");
    fireEvent.click(screen.getByRole("button", { name: /Yazdır/ }));
    window.dispatchEvent(new Event("afterprint"));
    const start = screen.getByRole("button", { name: "Başla" }) as HTMLButtonElement;
    await waitFor(() => expect(start.disabled).toBe(false));
    fireEvent.click(start);
    const finish = await screen.findByRole("button", { name: "Bitir ve çözümlerini yükle" });
    expectScreen(66, "A");
    fireEvent.click(finish);
    expectScreen(67, "A");
    expect(document.querySelector('input[capture="environment"]')).toBeTruthy();
  });
});
