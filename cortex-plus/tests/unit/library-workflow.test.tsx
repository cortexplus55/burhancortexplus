// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { PdfQuote } from "@/components/parity/pdf-quote";
import { LibrarySearch } from "@/components/parity/library-search";
import { RunningJobsIndicator } from "@/components/learning/running-jobs-indicator";
import { groupLibrary, quoteText } from "@/lib/learning/library";
import { clearRunningJobs, trackRunningJob, settleRunningJob, jobProgress, readRunningJobs } from "@/lib/learning/running-jobs";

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

it("6.10 · defterden yalnız işaretlenen alıntının metni, dersi ve kaynak sayfası çıkar", async () => {
  const request = vi.fn().mockResolvedValueOnce(Response.json({ groups: [{
    id: "c", name: "Fizik", items: [1,2].map(page => ({
      key: String(page), title: "Örnek alıntı " + page, type: "Basınç", source: "Not.pdf · s. " + page,
      quote: {id:String(page),doc:"d",file:"Not.pdf",page,target:44},
    })),
  }] }));
  vi.stubGlobal("fetch", request);
  render(<LibrarySearch />);
  fireEvent.click(screen.getByText("Konu defterim"));
  fireEvent.click(await screen.findByText("PDF için seç"));
  fireEvent.click(screen.getByLabelText(/Örnek alıntı 2/));
  const frame = screen.getByTitle("PDF önizlemesi") as HTMLIFrameElement;
  const content = frame.contentDocument!.body.textContent;
  expect(content).toContain("Fizik · Basınç · Not.pdf · s. 2");
  expect(content).toContain("Örnek alıntı 2");
  expect(content).not.toContain("Örnek alıntı 1");
  expect(request).toHaveBeenCalledTimes(1);
});

it("eski podcast yanıtı yeni işi kapatamaz ve yavaş iş deneme sonucunu bekletmez", async () => {
  const startedAt = Date.now()-5000;
  const podcast = { id:"p", label:"Podcast", href:"/p", estimate:null,
    poll:{ type:"podcast" as const, jobId:"old" }, startedAt };
  trackRunningJob(podcast);
  trackRunningJob({ id:"mock", label:"Deneme", href:"/deneme-sinavlari/one/deneme/kurulum", estimate:null,
    poll:{ type:"mock", prepId:"one", since:"2026" }, startedAt });
  let finish!: (reply:Response)=>void;
  const old = new Promise<Response>(done=>{finish=done;});
  const calls = vi.fn(async (url:string) => url.includes("job=old") ? old :
    Response.json(url.includes("mock-exam") ? {state:"failed"} : {job:{status:"running"}}));
  vi.stubGlobal("fetch",calls);
  render(<RunningJobsIndicator />);
  fireEvent.click(await screen.findByRole("button",{ name:"Hazırlanan içerikler (2)" }));
  expect((await screen.findByRole("link",{ name:"Kredi hareketleri" })).getAttribute("href")).toBe("/krediler");
  expect(screen.getByRole("link",{ name:/ayarları gör/ }).getAttribute("href")).toBe("/deneme-sinavlari/one/deneme/kurulum");
  act(()=>trackRunningJob({ ...podcast, startedAt:Date.now(), poll:{type:"podcast",jobId:"new"} }));
  await act(async()=> { finish(Response.json({job:{status:"done"}})); });
  expect(readRunningJobs().find(j=>j.id==="p")?.state).toBe("running");
  expect(calls.mock.calls.every(([url]) => url.includes("/api/learning/exam-prep/"))).toBe(true);
});

it("çıkışta yeni öğrenciye önceki ders bağlantısı kalmaz", () => {
  trackRunningJob({ id:"old", href:"/deneme-sinavlari/old", label:"Kart", estimate:null, poll:{type:"cards"} });
  expect(readRunningJobs()).toHaveLength(1);
  clearRunningJobs();
  settleRunningJob("old","done");
  expect(readRunningJobs()).toEqual([]);
});

it("6.9 · sekme kapanınca kartı son sete göre değil iş kimliğiyle ücretsiz bulur", async () => {
  const request = { prepId: "p", nodeId: "n", clientRequestId: "r" };
  const card = { id: "cards:n:r", label: "Kartlar", href: "/k", estimate: "15 sn", poll: { type: "cards" as const, request } };
  trackRunningJob(card);
  trackRunningJob(card);
  const check = vi.fn().mockResolvedValueOnce(Response.json({ state: "unknown" }))
    .mockResolvedValueOnce(Response.json({ state: "done", attemptId: "saved" }));
  vi.stubGlobal("fetch", check);
  const first = render(<RunningJobsIndicator />);
  await waitFor(() => expect(check).toHaveBeenCalledTimes(1));
  expect(readRunningJobs()[0].state).toBe("running");
  first.unmount();
  render(<RunningJobsIndicator />);
  fireEvent.click(await screen.findByRole("button", { name: "Hazırlanan içerikler (1)" }));
  const link = await screen.findByRole("link", { name: /Hazır/ });
  expect(link.getAttribute("href")).toBe("/deneme-sinavlari/p/dugum/n?incele=1&set=saved");
  expect(check.mock.calls).toHaveLength(2);
  for (const [url, init] of check.mock.calls) {
    expect(url).toBe("/api/learning/exam-prep/node/cards/status?prepId=p&nodeId=n&clientRequestId=r");
    expect(init.method ?? "GET").toBe("GET");
    expect(init.cache).toBe("no-store");
  }
});

it("6.9 · hesap değişiminde eski sekmenin geç kapanışı diğer hesabı değiştirmez", () => {
  const job = { id:"same", href:"/ders", label:"Podcast", estimate:null, poll:{type:"podcast" as const,jobId:"p"} };
  trackRunningJob(job, "a");
  expect(readRunningJobs(Date.now(), "b")).toEqual([]);
  trackRunningJob({ ...job, href:"/diger" }, "b");
  settleRunningJob(job.id, "done", "/kayit", "a");
  expect(readRunningJobs(Date.now(), "a")[0]).toMatchObject({ state:"done", href:"/kayit" });
  expect(readRunningJobs(Date.now(), "b")[0]).toMatchObject({ state:"running", href:"/diger" });
  clearRunningJobs();
  expect(readRunningJobs(Date.now(), "a")).toEqual([]);
  expect(readRunningJobs(Date.now(), "b")).toEqual([]);
});
