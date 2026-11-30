// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, render, screen, waitFor } from "@testing-library/react";

/*
  Sor ekranı son cilaları (30 Kasım 2026, canlı doğrulamadan sonra):
  1. Profil panelindeki "Bugünkü ruh hali" ilk karede "Seçilmedi · Seç" yazıp yanıp sönmüyor.
  2. Yanlışlar defteri turunda soru kartı ham alıntı olarak yazılmıyor; kart gelene kadar durum satırı.
  3. "Bu Konudan Ders Yolu Oluştur ve Aç" kurulumu konuyu kendiliğinden gönderir.
  4. "8. Sınıf" isteğinde sınav türü LGS olur.
*/

vi.mock("server-only", () => ({}));
vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: vi.fn(), replace: vi.fn(), refresh: vi.fn(), prefetch: vi.fn() }),
  usePathname: () => "/ogretmen",
  useSearchParams: () => new URLSearchParams(),
}));
vi.mock("next/link", () => ({
  default: ({ href, children, ...rest }: { href: string; children: React.ReactNode }) => (
    <a href={href} {...rest}>
      {children}
    </a>
  ),
}));
vi.mock("sonner", () => ({ toast: Object.assign(vi.fn(), { error: vi.fn(), success: vi.fn(), message: vi.fn() }) }));
vi.mock("@/lib/student/student-shell-context", () => ({
  useStudentShellAccount: () => ({ audience: "plus" }),
  useDocumentLimits: () => ({ isAdmin: false }),
  useIsFounder: () => true,
}));

Element.prototype.scrollIntoView = vi.fn();
Element.prototype.scrollTo = vi.fn() as unknown as typeof Element.prototype.scrollTo;
window.scrollTo = vi.fn() as unknown as typeof window.scrollTo;

const { DailyMoodPill } = await import("@/components/companion/daily-mood-pill");
const { writeDailyMoodCache } = await import("@/lib/companion/daily-mood");
const { rememberDailyMood, resetDailyMoodMemory } = await import("@/lib/companion/daily-mood-store");
const { TeacherV3Reply } = await import("@/components/chat/teacher-v3/teacher-v3-reply");
const { withoutQuickCheckDraft } = await import("@/lib/teacher/quick-check");
const { MISTAKE_PENDING_LABEL } = await import("@/lib/teacher/mistake-run");
const { ExamCreateEntry } = await import("@/components/parity/exam-create-entry");
const { examTypeForGrade } = await import("@/lib/learning/grade-exam-type");

/** Sunucu cevabını testin istediği ana kadar bekleten fetch. */
function deferredFetch(body: unknown) {
  let release: () => void = () => undefined;
  const gate = new Promise<void>((resolve) => {
    release = resolve;
  });
  const fetchMock = vi.fn(async () => {
    await gate;
    return new Response(JSON.stringify(body), { status: 200 });
  });
  globalThis.fetch = fetchMock as unknown as typeof fetch;
  return { fetchMock, release };
}

beforeEach(() => {
  localStorage.clear();
  resetDailyMoodMemory();
  window.matchMedia = vi.fn().mockReturnValue({ matches: false, addEventListener: vi.fn(), removeEventListener: vi.fn() });
});
afterEach(() => {
  cleanup();
});

describe("1. ruh hali satırı ilk karede doğru", () => {
  it("bu tarayıcı bugün seçtiyse sunucu cevabı gelmeden 'Stresli · Değiştir' çizilir", () => {
    writeDailyMoodCache(localStorage, "stressed");
    deferredFetch({ mood: "stressed" });
    render(<DailyMoodPill />);
    expect(screen.getByText("Stresli")).toBeTruthy();
    expect(screen.getByText("Değiştir")).toBeTruthy();
    expect(screen.queryByText("Seçilmedi")).toBeNull();
    expect(screen.queryByText("Seç")).toBeNull();
  });

  it("sekmede bugünkü değer biliniyorsa (ana ekran, baloncuk) panel beklemez", () => {
    rememberDailyMood("tired");
    deferredFetch({ mood: "tired" });
    render(<DailyMoodPill />);
    expect(screen.getByText("Yorgun")).toBeTruthy();
    expect(screen.queryByText("Seçilmedi")).toBeNull();
  });

  it("hiçbir şey bilinmiyorsa 'Seçilmedi' yanıp sönmez; sunucu cevabı gelince yerleşir", async () => {
    const { release } = deferredFetch({ mood: "great" });
    const { container } = render(<DailyMoodPill />);
    expect(screen.queryByText("Seçilmedi")).toBeNull();
    expect(container.querySelector(".cx-mood-pill[aria-busy='true']")).toBeTruthy();
    await act(async () => {
      release();
    });
    await waitFor(() => expect(screen.getByText("Çok iyi")).toBeTruthy());
    expect(container.querySelector(".cx-mood-pill[aria-busy]")).toBeNull();
  });

  it("sunucu da bugün kayıt görmediyse 'Seçilmedi · Seç'", async () => {
    const { release } = deferredFetch({ mood: null });
    render(<DailyMoodPill />);
    await act(async () => {
      release();
    });
    await waitFor(() => expect(screen.getByText("Seçilmedi")).toBeTruthy());
    expect(screen.getByText("Seç")).toBeTruthy();
  });
});

const CARD = "> ❓ Yoklama: Boşluk oranı nasıl hesaplanır?\n> A) Vv / Vs\n> B) Vs / Vv\n> C) Vw / Vs";

describe("2. yanlışlar defteri kartı ham metin olarak yazılmaz", () => {
  it("yarım yoklama taslağı akışta kesilir", () => {
    expect(withoutQuickCheckDraft(`Giriş cümlesi.\n\n${CARD}`)).toEqual({ text: "Giriş cümlesi.", cut: true });
    expect(withoutQuickCheckDraft("Giriş cümlesi.\n\n> ❓ Yok").cut).toBe(true);
    expect(withoutQuickCheckDraft("Giriş cümlesi.\n\n> Yokla").cut).toBe(true);
    // Sondaki tek ">" geçici olarak gizlenir ama yoklama sayılmaz (başka bir kutunun başı olabilir).
    expect(withoutQuickCheckDraft("Giriş.\n\n>")).toEqual({ text: "Giriş.", cut: false });
    expect(withoutQuickCheckDraft("> 📌 Sınav ipucu: oran sorulur")).toEqual({ text: "> 📌 Sınav ipucu: oran sorulur", cut: false });
  });

  it("akarken taslak görünmez, durum satırı durur; kesin yanıtta şıklı kart ve düğmeler", () => {
    const streamingText = `İlk sorudan başlayalım.\n\n${CARD}`;
    const view = render(
      <TeacherV3Reply content={streamingText} streaming animate={false} interactiveCheck={false} pendingCardLabel={MISTAKE_PENDING_LABEL} />,
    );
    expect(screen.getByText("İlk sorudan başlayalım.")).toBeTruthy();
    expect(screen.queryByText(/Yoklama/)).toBeNull();
    expect(screen.queryByText(/Vv \/ Vs/)).toBeNull();
    expect(screen.getByRole("status").textContent).toBe(MISTAKE_PENDING_LABEL);

    const final = `İlk sorudan başlayalım.\n\n${CARD}\n\n[[action:mistakes|📕 Yanlışlar Defterini Aç|Bütün çözülmemiş soruların|/yanlislarim]]`;
    view.rerender(
      <TeacherV3Reply content={final} streaming={false} animate={false} interactiveCheck pendingCardLabel={MISTAKE_PENDING_LABEL} />,
    );
    expect(screen.queryByText(MISTAKE_PENDING_LABEL)).toBeNull();
    expect(screen.getByText("Boşluk oranı nasıl hesaplanır?")).toBeTruthy();
    expect(screen.getAllByRole("button").length).toBeGreaterThanOrEqual(3);
  });

  it("kart beklenmeyen bir turda (etiket yok, yoklama yok) durum satırı çıkmaz", () => {
    render(<TeacherV3Reply content="Kısa bir açıklama." streaming animate={false} interactiveCheck={false} />);
    expect(screen.queryByRole("status")).toBeNull();
  });
});

describe("3. konudan ders yolu kurulumu konuyu kendiliğinden gönderir", () => {
  it("?istem= ile açılan sohbetli kurulum ilk mesajı beklemeden gönderir", async () => {
    const fetchMock = vi.fn<(url: RequestInfo | URL, init?: RequestInit) => Promise<Response>>(async () =>
      new Response(JSON.stringify({ ok: true, reply: "Konu net: DNA ve Genetik Kod. Sınav tarihini yazar mısın?", draft: null }), {
        status: 200,
      }),
    );
    globalThis.fetch = fetchMock as unknown as typeof fetch;
    render(<ExamCreateEntry initialPrompt="8. Sınıf Fen DNA ve Genetik Kod ders yolu oluştur" userId="ogrenci-1" />);
    await waitFor(() =>
      expect(fetchMock.mock.calls.some(([url]) => String(url).includes("/api/learning/exam-prep/intake"))).toBe(true),
    );
    const call = fetchMock.mock.calls.find(([url]) => String(url).includes("/api/learning/exam-prep/intake"))!;
    const body = JSON.parse(String(call[1]?.body)) as { messages: { role: string; content: string }[] };
    expect(body.messages.filter((message) => message.role === "user").map((message) => message.content)).toEqual([
      "8. Sınıf Fen DNA ve Genetik Kod ders yolu oluştur",
    ]);
    expect(await screen.findByText(/Konu net: DNA ve Genetik Kod/)).toBeTruthy();
  });
});

describe("4. '8. Sınıf' isteği LGS etiketi alır", () => {
  it("genel tür (Okul, Serbest) 8. sınıfta LGS olur", () => {
    expect(examTypeForGrade("Okul", "8. Sınıf Fen DNA ve Genetik Kod ders yolu oluştur")).toBe("LGS");
    expect(examTypeForGrade("okul", "8. sınıf fen dna")).toBe("LGS");
    expect(examTypeForGrade("Serbest", "8.sınıf matematik üslü ifadeler")).toBe("LGS");
    expect(examTypeForGrade("Okul", "Sekizinci sınıf İngilizce")).toBe("LGS");
  });

  it("öbür sınıflar, açık seçimler ve okul yazılısı değişmez", () => {
    expect(examTypeForGrade("Okul", "7. Sınıf Matematik oran orantı")).toBe("Okul");
    expect(examTypeForGrade("Okul", "9. sınıf fizik")).toBe("Okul");
    expect(examTypeForGrade("Okul", "18. sınıf")).toBe("Okul");
    expect(examTypeForGrade("TYT", "8. sınıf konuları da var")).toBe("TYT");
    expect(examTypeForGrade("Okul", "8. sınıf fen 1. dönem 2. yazılı")).toBe("Okul");
  });
});
