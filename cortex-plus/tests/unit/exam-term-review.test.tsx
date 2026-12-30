// @vitest-environment jsdom
import { PDFDocument, StandardFonts } from "pdf-lib";
import { afterEach, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { ExamResultCard } from "@/components/parity/exam-result-card";
import { NextTerm } from "@/components/parity/exam-term-review";
import { clearStudyHandoff } from "@/lib/auth/clear-study-handoff";
import { forecastComparison, paperOutline, rememberForecast, type StudyTerm } from "@/lib/learning/term-review";

vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: vi.fn(), replace: vi.fn(), refresh: vi.fn(), prefetch: vi.fn() }),
  usePathname: () => "/deneme-sinavlari", useSearchParams: () => new URLSearchParams(),
}));
vi.mock("@/components/parity/source-pdf-viewer", () => ({
  loadPdfjs: () => import("pdfjs-dist/legacy/build/pdf.mjs"),
}));
afterEach(() => {
  cleanup();
  localStorage.clear();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

const before: StudyTerm = {
  ownerId: "alice", prepId: "math-1", examDate: "2026-12-29", topics: ["Geometri", "Denklemler"],
  renderedAt: Date.parse("2026-12-28T20:59:00Z"),
};
const after = { ...before, renderedAt: Date.parse("2026-12-31T21:01:00Z") };
const future = { ...after, prepId: "math-2", examDate: "2027-04-30", topics: ["Geometri", "Kesirler"] };
const forecast = { kind: "ready", pct: 73, text: "Hedefe yakın.", confidence: "Orta" } as const;
const card = () => <ExamResultCard prepId={after.prepId} due={false} term={after}
  stored={{ score: 88, baselinePct: 40, baselineSource: "first_day_activity" }}
  readinessPct={99} landingUrl="https://local.test/" />;

it("K035 · sınavdan önceki son tahmin ve gerçek not, başlangıç ve sınav sonrası puandan ayrı kalır", () => {
  const view = render(<NextTerm term={before} forecast={forecast} />);
  view.rerender(<NextTerm term={{ ...before, renderedAt: before.renderedAt + 1000 }} forecast={{ ...forecast, pct: 80 }} />);
  view.unmount();
  rememberForecast(before, forecast);
  rememberForecast({ ...before, renderedAt: Date.parse("2026-12-28T21:00Z") }, { ...forecast, pct: 90 });
  rememberForecast(after, { ...forecast, pct: 99 });
  expect(forecastComparison({ ...after, ownerId: "bob" }, 88)).toBeNull();
  expect(forecastComparison({ ...after, examDate: "2026-12-30" }, 88)).toBeNull();
  expect(forecastComparison({ ...after, prepId: "another" }, 88)).toBeNull();
  render(card());
  expect(screen.getByText(/son tahmin %80. Notun 88, 8 puan üstünde/)).toBeTruthy();
  expect(forecastComparison(after, 80)).toContain("tahminle aynı");
  expect(forecastComparison(after, 68)).toContain("12 puan altında");
});

it("K035 · tahmin aralığını yapay tek puana dönüştürmez, veri yokken fark üretmez", () => {
  rememberForecast(before, { kind: "waiting", reason: "Yeterli yanıt yok." });
  expect(forecastComparison(after, 88)).toBeNull();
  rememberForecast(before, { kind: "estimate", lowPct: 65, highPct: 82, confidence: "Orta", text: "Son deneme" });
  expect(forecastComparison(after, 88)).toContain("%65–%82. Notun 88, 6 puan üstünde");
  expect(forecastComparison(after, 70)).toContain("tahmin aralığında");
  expect(forecastComparison(after, 60)).toContain("5 puan altında");
  clearStudyHandoff();
  expect(forecastComparison(after, 88)).toBeNull();
});

it("K035 · yerel PDF için ayrı izin, yalnız seçili plandaki konu ve soru türü, yeni planda onay ve arşiv", async () => {
  const pdf = await PDFDocument.create();
  const font = await pdf.embedFont(StandardFonts.Helvetica);
  pdf.addPage().drawText("Ayse 12345. Geometri. Denklemler. Çoktan seçmeli. Soru: kare nedir?", { font });
  const bytes = await pdf.save();
  const file = new File(["local"], "ayse.pdf", { type: "application/pdf" });
  Object.defineProperty(file, "arrayBuffer", { value: () => bytes.slice().buffer });
  const send = vi.fn();
  vi.stubGlobal("fetch", send);
  const view = render(card());
  fireEvent.click(screen.getByText("Yeni döneme çalışma notu bırak"));
  expect(screen.queryByLabelText("Sınav kâğıdı")).toBeNull();
  fireEvent.click(screen.getByRole("checkbox"));
  fireEvent.change(screen.getByLabelText("Sınav kâğıdı"), { target: { files: [file] } });
  const save = await screen.findByRole("button", { name: "Bu özeti yeni dönem için sakla" }, { timeout: 8000 });
  expect(screen.getByText("Geometri, Denklemler · Çoktan seçmeli")).toBeTruthy();
  expect(localStorage.length).toBe(0);
  fireEvent.click(save);
  expect(localStorage.length).toBe(1);
  expect(JSON.parse(localStorage.getItem(localStorage.key(0)!)!)).toEqual({
    source: "math-1", day: "2026-12-29", topics: ["Geometri", "Denklemler"], styles: ["Çoktan seçmeli"],
  });
  view.unmount();
  for (const other of [{ ownerId: "bob" }, { topics: ["Müzik"] }, { prepId: "math-1" }]) {
    const alternate = render(<NextTerm term={{ ...future, ...other }} />);
    expect(screen.queryByText("Bu plana ekle")).toBeNull();
    alternate.unmount();
  }
  const next = render(<NextTerm term={future} />);
  expect(screen.getByText("Geometri · Çoktan seçmeli")).toBeTruthy();
  expect(screen.getByRole("link", { name: "Arşivdeki hazırlığı aç" }).getAttribute("href")).toBe("/deneme-sinavlari/math-1");
  fireEvent.click(screen.getByText("Bu plana ekle"));
  next.unmount();
  render(<NextTerm term={future} />);
  expect(screen.getByText("Bu plana eklediğin tekrar notu")).toBeTruthy();
  fireEvent.click(screen.getByText("Notu bu cihazdan sil"));
  expect(localStorage.length).toBe(0);
  expect(send).not.toHaveBeenCalled();
}, 15000);

it("K035 · ilgisiz ders, eksik soru türü, geri çekilen izin ve kapalı depolama", () => {
  expect(paperOutline("Biyoloji. Doğru/Yanlış", before.topics)).toBeNull();
  expect(paperOutline("Geometri", before.topics)).toBeNull();
  expect(paperOutline("Geometri. Açık uçlu. Doğru/Yanlış. Boşlukları doldurunuz.", before.topics))
    .toEqual({ topics: ["Geometri"], styles: ["Doğru veya yanlış", "Boşluk doldurma", "Açık uçlu"] });
  render(card());
  fireEvent.click(screen.getByText("Yeni döneme çalışma notu bırak"));
  const consent = screen.getByRole("checkbox");
  fireEvent.click(consent);
  fireEvent.click(consent);
  expect(screen.queryByLabelText("Sınav kâğıdı")).toBeNull();
  vi.spyOn(Storage.prototype, "setItem").mockImplementation(() => { throw Error("storage"); });
  rememberForecast(before, forecast);
  expect(forecastComparison(after, 88)).toBeNull();
});

it("K035 · Geçmiş listesindeki eski hazırlık ve arşiv bağlantısı aynı kaydı açar", async () => {
  const { ParityExamPrep } = await import("@/components/parity/exam-prep");
  const prior = {
    id: before.prepId, title: "Önceki matematik", progressPct: 80, daysLabel: "Geçti",
    topicsDone: 1, topicsTotal: 2, targetScore: 85, examDate: before.examDate,
    past: true, continueHref: "/deneme-sinavlari/math-1",
  };
  render(<ParityExamPrep cards={[prior, { ...prior, id: future.prepId, title: "Yeni matematik", past: false,
    continueHref: "/deneme-sinavlari/math-2", examDate: future.examDate }]} userId={before.ownerId} />);
  expect(screen.queryByText("Önceki matematik")).toBeNull();
  fireEvent.click(screen.getByRole("tab", { name: "Geçmiş" }));
  expect(screen.queryByText("Yeni matematik")).toBeNull();
  expect(screen.getByText("Önceki matematik")).toBeTruthy();
  expect(screen.getByRole("link", { name: "Devam et" }).getAttribute("href")).toBe(prior.continueHref);
});
