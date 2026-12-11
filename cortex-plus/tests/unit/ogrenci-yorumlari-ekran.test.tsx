/** @vitest-environment jsdom */
import { act, cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { TestimonialPromptCard } from "@/components/feedback/testimonial-prompt-card";
import { TestimonialsSection } from "@/components/landing/testimonials-section";
import { TestimonialConsentCard } from "@/components/settings/testimonial-consent-card";
import {
  TESTIMONIAL_CONSENT_TEXT,
  TESTIMONIAL_PROMPT_TITLE,
  TESTIMONIAL_SECTION_TITLE,
} from "@/lib/feedback/testimonials";

vi.mock("sonner", () => ({ toast: { success: vi.fn(), error: vi.fn() } }));

/*
  Öğrenci yorumları, ekranlar (11 Aralık 2026, L-4): kart (izin işaretsiz, ad yalnız yetişkine), ana sayfa bölümü (üçten
  azsa yok, yıldız ve sayı yok), Ayarlar'daki "Yorum iznim".
*/

type Call = { url: string; init?: RequestInit };

function mockFetch(responses: Record<string, unknown>) {
  const calls: Call[] = [];
  const fetchMock = vi.fn(async (url: string, init?: RequestInit) => {
    calls.push({ url, init });
    const key = `${init?.method ?? "GET"} ${url}`;
    const body = responses[key];
    return { ok: body !== undefined, status: body === undefined ? 500 : 200, json: async () => body ?? {} } as Response;
  });
  vi.stubGlobal("fetch", fetchMock);
  return calls;
}

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

describe("Bir cümleyle anlat kartı", () => {
  it("sunucu göstermiyorsa hiçbir şey çizilmez", async () => {
    mockFetch({ "GET /api/feedback/testimonial": { show: false } });
    const { container } = render(<TestimonialPromptCard />);
    await act(async () => undefined);
    expect(container.innerHTML).toBe("");
  });

  it("önce şerit; açılınca izin işaretsiz, küçükte ad sorulmaz; gönderim izni kapalı yollar", async () => {
    const calls = mockFetch({
      "GET /api/feedback/testimonial": { show: true, nameAllowed: false },
      "POST /api/feedback/testimonial": { ok: true },
    });
    render(<TestimonialPromptCard />);
    await screen.findByText(TESTIMONIAL_PROMPT_TITLE);
    fireEvent.click(screen.getByRole("button", { name: "Yaz" }));
    const consent = screen.getByRole("checkbox", { name: new RegExp(TESTIMONIAL_CONSENT_TEXT.slice(0, 20)) }) as HTMLInputElement;
    expect(consent.checked).toBe(false);
    expect(screen.queryByLabelText(/Adın/)).toBeNull();
    const send = screen.getByRole("button", { name: "Gönder" });
    expect(send).toHaveProperty("disabled", true);
    fireEvent.change(screen.getByRole("textbox", { name: /Yorumun/ }), { target: { value: "Notlarım derse dönüşünce konuyu anladım." } });
    expect(send).toHaveProperty("disabled", false);
    fireEvent.click(send);
    await screen.findByText(/Yorumun ekibe ulaştı/);
    const post = calls.find((call) => call.init?.method === "POST")!;
    expect(JSON.parse(String(post.init!.body))).toEqual({ body: "Notlarım derse dönüşünce konuyu anladım.", displayName: null, consent: false });
  });

  it("yetişkinde ad alanı var; izin işaretlenince geri çekme yolu yazar", async () => {
    const calls = mockFetch({
      "GET /api/feedback/testimonial": { show: true, nameAllowed: true },
      "POST /api/feedback/testimonial": { ok: true },
    });
    render(<TestimonialPromptCard />);
    fireEvent.click(await screen.findByRole("button", { name: "Yaz" }));
    fireEvent.change(screen.getByLabelText(/Adın/), { target: { value: "Mert" } });
    fireEvent.change(screen.getByRole("textbox", { name: /Yorumun/ }), { target: { value: "Anayasa notlarım derse dönüştü." } });
    fireEvent.click(screen.getByRole("checkbox"));
    expect(screen.getByText(/Yorum iznim'den geri çekebilirsin/)).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Gönder" }));
    await screen.findByText(/incelendikten sonra gösterilebilir/);
    const post = calls.find((call) => call.init?.method === "POST")!;
    expect(JSON.parse(String(post.init!.body))).toMatchObject({ displayName: "Mert", consent: true });
  });

  it("Şimdi değil kartı kapatır ve sunucuya kalıcı kapatma yazar", async () => {
    const calls = mockFetch({
      "GET /api/feedback/testimonial": { show: true, nameAllowed: false },
      "POST /api/feedback/testimonial": { ok: true },
    });
    const { container } = render(<TestimonialPromptCard />);
    fireEvent.click(await screen.findByRole("button", { name: "Şimdi değil" }));
    await waitFor(() => expect(container.innerHTML).toBe(""));
    expect(JSON.parse(String(calls.find((call) => call.init?.method === "POST")!.init!.body))).toEqual({ dismiss: true });
  });
});

describe("Öğrenciler ne diyor", () => {
  const items = [
    { body: "Birinci yorum metni.", attribution: "11. sınıf öğrencisi" },
    { body: "İkinci yorum metni.", attribution: "Mert · KPSS" },
    { body: "Üçüncü yorum metni.", attribution: "Mezun öğrenci · TUS" },
  ];

  it("iki yorumla bölüm hiç çizilmez", () => {
    const { container } = render(<TestimonialsSection testimonials={items.slice(0, 2)} />);
    expect(container.innerHTML).toBe("");
  });

  it("üç yorumla çizilir; yıldız, puan ya da yorum sayısı yok", () => {
    const { container } = render(<TestimonialsSection testimonials={items} />);
    expect(screen.getByRole("heading", { name: TESTIMONIAL_SECTION_TITLE })).toBeTruthy();
    expect(screen.getAllByRole("listitem")).toHaveLength(3);
    expect(screen.getByText("11. sınıf öğrencisi")).toBeTruthy();
    const text = container.textContent ?? "";
    expect(text).not.toMatch(/★|⭐|\/5|puan|yorum sayısı|\b3 yorum\b/i);
  });
});

describe("Yorum iznim", () => {
  it("yorumu olmayana görünmez", async () => {
    mockFetch({ "GET /api/student/testimonial-consent": { hasTestimonial: false, consent: false } });
    const { container } = render(<TestimonialConsentCard />);
    await act(async () => undefined);
    expect(container.innerHTML).toBe("");
  });

  it("izni kapatmak sunucuya yazar ve anahtar kapanır", async () => {
    const calls = mockFetch({
      "GET /api/student/testimonial-consent": { hasTestimonial: true, consent: true },
      "PATCH /api/student/testimonial-consent": { ok: true, consent: false },
    });
    render(<TestimonialConsentCard />);
    const toggle = await screen.findByRole("switch", { name: "Yorum iznim" });
    expect(toggle.getAttribute("aria-checked")).toBe("true");
    fireEvent.click(toggle);
    await waitFor(() => expect(toggle.getAttribute("aria-checked")).toBe("false"));
    expect(JSON.parse(String(calls.find((call) => call.init?.method === "PATCH")!.init!.body))).toEqual({ consent: false });
  });
});
