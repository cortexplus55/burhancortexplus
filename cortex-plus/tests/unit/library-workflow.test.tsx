// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { PdfQuote } from "@/components/parity/pdf-quote";
import { LibrarySearch } from "@/components/parity/library-search";
import { RunningJobsIndicator } from "@/components/learning/running-jobs-indicator";
import { groupLibrary, quoteText } from "@/lib/learning/library";
import { trackRunningJob, settleRunningJob, jobProgress, readRunningJobs } from "@/lib/learning/running-jobs";

vi.mock("next/navigation", () => ({ usePathname: () => "/dokumanlar" }));
vi.mock("@/components/parity/source-page-drawer", () => ({
  SourcePageButton: ({ fileName, page }: { fileName: string; page: number }) => <span>{fileName} · {page}</span>,
}));

afterEach(() => {
  cleanup();
  localStorage.clear();
  vi.unstubAllGlobals();
});

describe("Ders kütüphanesi", () => {
  it("aynı terimi içeren farklı dersleri son çalışmaya göre sıralar", () => {
    const courses = [{ id: "a", name: "Fizik", last: "2026-02-10" }, { id: "b", name: "Kimya", last: "2026-02-12" }];
    const items = [
      { key: "1", title: "Sıvı basıncı", source: "Su.pdf", type: "Test", courseId: "a" },
      { key: "2", title: "Gaz basıncı", source: "Gaz.pdf", type: "Ders", courseId: "b", ready: true },
      { key: "3", title: "Sıcaklık", source: "Gaz.pdf", type: "Ders", courseId: "b" },
    ];
    expect(groupLibrary(courses, items, "BASINCI").map(g => [g.name, g.items.map(i => i.key)])).toEqual([
      ["Kimya", ["2"]], ["Fizik", ["1"]],
    ]);
    expect(groupLibrary(courses, items, "", true)[0].items).toEqual([items[1]]);
    expect(groupLibrary(courses, items, "")).toEqual([]);
    expect(quoteText("metin", -1, 4)).toBeNull();
    expect(quoteText("metin", 0, 6)).toBeNull();
    expect(quoteText("a".repeat(2001), 0, 2001)).toBeNull();
  });

  it("sadece seçilen aralığı belge, konu ve sayfayla kaydeder", async () => {
    const fetch = vi.fn()
      .mockResolvedValueOnce(Response.json({ text: "Önce Basınç sonra", targets: [{ course: "c", name: "Fizik", topic: "t", label: "Katılar" }] }))
      .mockResolvedValueOnce(Response.json({ saved: true }));
    vi.stubGlobal("fetch", fetch);
    render(<PdfQuote doc="d" page={14} />);
    fireEvent.click(screen.getByText("Alıntı seç"));
    const textarea = await screen.findByRole("textbox") as HTMLTextAreaElement;
    textarea.focus();
    textarea.setSelectionRange(5, 11);
    fireEvent.select(textarea);
    fireEvent.change(screen.getByLabelText("Defter sayfası"), { target: { value: "4" } });
    fireEvent.click(screen.getByText("Deftere ekle"));
    await screen.findByText(/konu defterine eklendi/);
    expect(JSON.parse(fetch.mock.calls[1][1].body)).toEqual({
      doc: "d", course: "c", topic: "t", page: 14, target: 4, start: 5, end: 11, text: "Basınç",
    });
  });

  it("defterde alıntının hedef sayfasını değiştirirken kaynak sayfasına dokunmaz", async () => {
    const fetch = vi.fn().mockResolvedValueOnce(Response.json({ groups: [
      { id: "c", name: "Fizik", items: [{ key: "q", title: "Basınç", type: "Katılar", source: "Örnek.pdf · s. 14",
        quote: { id: "q", doc: "d", file: "Örnek.pdf", page: 14, target: 4 } }] },
    ] })).mockResolvedValueOnce(Response.json({ moved: true }));
    vi.stubGlobal("fetch", fetch);
    render(<LibrarySearch />);
    fireEvent.click(screen.getByText("Konu defterim"));
    fireEvent.click(await screen.findByText(/Defter s. 4/));
    fireEvent.change(screen.getByLabelText("Hedef sayfa"), { target: { value: "9" } });
    fireEvent.click(screen.getByText("Taşı"));
    await screen.findByText(/Defter s. 9/);
    expect(screen.getByText("Örnek.pdf · 14")).toBeTruthy();
    expect(fetch.mock.calls[1][1].method).toBe("PATCH");
    expect(JSON.parse(fetch.mock.calls[1][1].body)).toEqual({ id: "q", target: 9 });
  });
});

describe("Hazırlanan içerikler", () => {
  it("üç farklı işi tek simgeden açar, tahmini ve doğrulanmış oranı ayırır", async () => {
    const start = Date.now() - 10000;
    const base = { startedAt: start, estimate: "Ort. ~45–60 sn" };
    trackRunningJob({ ...base, id: "p", label: "Podcast", href: "/p", poll: { type: "podcast", jobId: "p" } });
    trackRunningJob({ ...base, id: "m", label: "Deneme", href: "/m", poll: { type: "mock", prepId: "m", since: "2026" } });
    const cards = { ...base, id: "c", label: "Kartlar", href: "/c", poll: { type: "cards" as const } };
    trackRunningJob(cards);
    trackRunningJob(cards);
    expect(jobProgress(readRunningJobs()[0], start + 61000)).toBe("Tahmini %95 · Beklenenden uzun sürüyor");
    expect(jobProgress(readRunningJobs()[0], start + 61000, 100)).toContain("%99");
    vi.stubGlobal("fetch", vi.fn(async (url: string) => Response.json(url.includes("podcast")
      ? { job: { status: "running" } } : { state: "running", ready: 3, promised: 10 })));
    render(<RunningJobsIndicator />);
    fireEvent.click(await screen.findByRole("button", { name: "Hazırlanan içerikler (3)" }));
    await waitFor(() => expect(screen.getByText(/^%30 · Yaklaşık/)).toBeTruthy());
    expect(screen.getAllByText(/Tahmini %/)).toHaveLength(2);
    act(() => settleRunningJob("c", "done"));
    expect(screen.getByRole("link").getAttribute("href")).toBe("/c");
    expect(screen.getByRole("link").textContent).toContain("%100");
  });
});
