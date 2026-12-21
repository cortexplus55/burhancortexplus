// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { ACCOUNT_REFRESH_EVENT } from "@/lib/credits/spendable";
import { FlashcardStudio } from "@/components/learning/studio/flashcard-studio";
import { TrueFalseStudio } from "@/components/learning/studio/true-false-studio";
import { FlashcardGeneratePanel } from "@/components/learning/learning-generate-panels";

const { refresh, toast } = vi.hoisted(() => ({
  refresh: vi.fn(),
  toast: { error: vi.fn(), success: vi.fn() },
}));
vi.mock("sonner", () => ({ toast }));
vi.mock("next/navigation", () => ({ useRouter: () => ({ refresh }) }));
vi.mock("@/lib/feedback/feedback", () => ({ feedback: vi.fn() }));

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  vi.clearAllMocks();
});

function requests(...responses: (Response | Error)[]) {
  const bodies: { requestId: string; previousSetIds?: string[] }[] = [];
  vi.stubGlobal("fetch", vi.fn(async (_url: string, init: RequestInit) => {
    bodies.push(JSON.parse(String(init.body)));
    const response = responses.shift();
    if (!response || response instanceof Error) throw response;
    return response;
  }));
  return bodies;
}

function failure(code: string, status = 409) {
  return Response.json({ code, error: "Sunucudan gelen farklı bir açıklama" }, { status });
}

function cards(count = 10) {
  return Response.json({
    setId: "deck",
    cards: Array.from({ length: count }, (_, i) => ({ id: `c${i}`, front: `Kart ${i}`, back: "Yanıt" })),
  });
}

function quiz(count = 8) {
  return Response.json({
    quizId: "quiz",
    items: Array.from({ length: count }, (_, i) => ({ id: `q${i}`, text: `Önerme ${i}`, correct: i % 2 === 0, explanation: "Açıklama" })),
  });
}

const click = (name: string) => fireEvent.click(screen.getByRole("button", { name }));

describe("Stüdyo teslimi", () => {
  it("hızlı çift dokunuşta tek istek başlatır", async () => {
    const bodies = requests(cards());
    render(<FlashcardStudio creditCost={3} initialTopic="Hücre" />);
    const form = screen.getByRole("button", { name: "Desteyi aç" }).closest("form")!;
    act(() => {
      fireEvent.submit(form);
      fireEvent.submit(form);
    });
    await screen.findByText("Kart 0");
    expect(bodies).toHaveLength(1);
  });

  it("kart yanıtı kaybolduğunda ve işlem hâlâ sürerken aynı kimlikle kaydı ister", async () => {
    const bodies = requests(new Error("offline"), failure("operation_in_progress"), cards());
    render(<FlashcardStudio creditCost={3} initialTopic="Hücre" />);
    click("Desteyi aç");
    await screen.findByText(/Bağlantı koptu/);
    click("Tekrar dene");
    await screen.findByText(/İşlemin sürüyor/);
    expect(screen.queryByText("Kredin iade edildi.")).toBeNull();
    expect(screen.getByRole("heading", { name: "Hazırlık sürüyor" })).toBeTruthy();
    click("Tekrar dene");
    await screen.findByText("Kart 0");
    expect(bodies[0].requestId).toMatch(/^[a-f0-9]{8}-(?:[a-f0-9]{4}-){3}[a-f0-9]{12}$/i);
    expect(bodies).toEqual([bodies[0], bodies[0], bodies[0]]);
  });

  it("otomatik denemede aynı kimliği gönderir, iki başarısız üretim sonrası eksik turu açmaz", async () => {
    const bodies = requests(failure("generation_failed", 503), failure("generation_failed", 503), quiz());
    render(<TrueFalseStudio creditCost={3} initialTopic="Hücre" />);
    click("Turu başlat");
    await screen.findByText(/İstenen sayıda önerme hazırlanamadı/, {}, { timeout: 5000 });
    expect(bodies[1]).toEqual(bodies[0]);
    click("Tekrar dene");
    await screen.findByText("Önerme 0");
    expect(bodies[2].requestId).not.toBe(bodies[0].requestId);
  });

  it("eksik desteyi veya kısa doğru/yanlış turunu açmaz", async () => {
    const bodies = requests(cards(2), quiz(4), quiz());
    const view = render(<FlashcardStudio creditCost={3} initialTopic="Hücre" />);
    click("Desteyi aç");
    await screen.findByText(/tamamı yüklenemedi/);
    expect(screen.queryByText("Kart 0")).toBeNull();
    view.unmount();
    render(<TrueFalseStudio creditCost={3} initialTopic="Hücre" />);
    click("Turu başlat");
    await screen.findByText(/tamamı yüklenemedi/);
    expect(screen.queryByText("Önerme 0")).toBeNull();
    click("Tekrar dene");
    await screen.findByText("Önerme 0");
    expect(bodies[2]).toEqual(bodies[1]);
  });

  it("kayıt hatasını gösterir, kesin başarısızlıktan sonra yeni iş başlatır", async () => {
    const bodies = requests(Response.json({ code: "delivery_failed", refunded: true }, { status: 503 }), cards());
    const refreshBadge = vi.fn();
    window.addEventListener(ACCOUNT_REFRESH_EVENT, refreshBadge, { once: true });
    render(<FlashcardStudio creditCost={3} initialTopic="Kuvvet" />);
    click("Desteyi aç");
    expect((await screen.findByRole("alert")).textContent).toContain("İçerik kaydedilemedi");
    expect(screen.getByText("Kredin iade edildi.")).toBeTruthy();
    expect(refreshBadge).toHaveBeenCalledTimes(1);
    click("Tekrar dene");
    await screen.findByText("Kart 0");
    expect(bodies[1].requestId).not.toBe(bodies[0].requestId);
  });

  it("yeniden üretimde kesilen isteği eski set kimlikleriyle ve aynı anahtarla sürdürür", async () => {
    const bodies = requests(quiz(), new Error("offline"), quiz());
    render(<TrueFalseStudio creditCost={3} initialTopic="Kuvvet" />);
    click("Turu başlat");
    await screen.findByText("Önerme 0");
    for (let i = 0; i < 8; i++) {
      click("Doğru");
      click(i === 7 ? "Sonucu gör" : "Sonraki iddia");
    }
    fireEvent.click(screen.getByTestId("studio-regenerate"));
    await screen.findByText(/Bağlantı koptu/);
    click("Tekrar dene");
    await screen.findByText("Önerme 0");
    expect(bodies[1].requestId).not.toBe(bodies[0].requestId);
    expect(bodies[1].previousSetIds).toEqual(["quiz"]);
    expect(bodies[2]).toEqual(bodies[1]);
  });

  it("başa dönülünce aynı isteği korur, sayı değişince ayrı istek gönderir", async () => {
    const bodies = requests(new Error("offline"), failure("operation_in_progress"), quiz(12));
    render(<TrueFalseStudio creditCost={3} initialTopic="Kuvvet" />);
    click("Turu başlat");
    await screen.findByRole("alert");
    click("Başa dön");
    click("Turu başlat");
    await screen.findByRole("alert");
    click("Başa dön");
    click("12 önerme");
    click("Turu başlat");
    await screen.findByText("Önerme 0");
    expect(bodies[1]).toEqual(bodies[0]);
    expect(bodies[2].requestId).not.toBe(bodies[0].requestId);
  });

  it("kart kitaplığında boş teslimi başarı saymaz, aynı iş tamamlandığında bir kez yeniler", async () => {
    const bodies = requests(cards(0), cards());
    render(<FlashcardGeneratePanel creditCost={3} />);
    fireEvent.change(screen.getByLabelText("Konu"), { target: { value: "Kuvvet" } });
    click("Kart üret");
    await waitFor(() => expect(toast.error).toHaveBeenCalledWith(expect.stringContaining("tamamı yüklenemedi")));
    expect(toast.success).not.toHaveBeenCalled();
    expect(refresh).not.toHaveBeenCalled();
    click("Kart üret");
    await waitFor(() => expect(refresh).toHaveBeenCalledTimes(1));
    expect(bodies[1]).toEqual(bodies[0]);
  });
});

describe("Stüdyo · ekrandan ayrılma", () => {
  it("aynı öğrenci geri dönünce kesilen kart isteğini sürdürür, diğer hesaba aktarmaz", async () => {
    const bodies = requests(new Error("offline"), cards(), cards(), cards());
    const first = render(<FlashcardStudio userId="a" creditCost={3} initialTopic="Hücre" />);
    click("Desteyi aç");
    await screen.findByText(/Bağlantı koptu/);
    first.unmount();
    for (const userId of ["b", "a", "a"]) {
      const next = render(<FlashcardStudio userId={userId} creditCost={3} initialTopic="Hücre" />);
      click("Desteyi aç");
      await screen.findByText("Kart 0");
      next.unmount();
    }
    expect(bodies[1].requestId).not.toBe(bodies[0].requestId);
    expect(bodies[2]).toEqual(bodies[0]);
    expect(bodies[3].requestId).not.toBe(bodies[0].requestId);
    expect(bodies[0]).not.toHaveProperty("userId");
  });

  it("önerme ekranı yeniden açılınca kimliği korur", async () => {
    const bodies = requests(new Error("offline"), quiz());
    const first = render(<TrueFalseStudio userId="a" creditCost={3} initialTopic="Hücre" />);
    click("Turu başlat");
    await screen.findByText(/Bağlantı koptu/);
    first.unmount();
    render(<TrueFalseStudio userId="a" creditCost={3} initialTopic="Hücre" />);
    click("Turu başlat");
    await screen.findByText("Önerme 0");
    expect(bodies[1]).toEqual(bodies[0]);
  });

  it("kart stüdyosundan kitaplığa dönerken aynı ücretli isteğe devam eder", async () => {
    const bodies = requests(new Error("offline"), cards());
    const first = render(<FlashcardStudio userId="a" creditCost={3} initialTopic="Basınç" />);
    click("Desteyi aç");
    await screen.findByText(/Bağlantı koptu/);
    first.unmount();
    render(<FlashcardGeneratePanel userId="a" creditCost={3} />);
    fireEvent.change(screen.getByLabelText("Konu"), { target: { value: "Basınç" } });
    click("Kart üret");
    await waitFor(() => expect(refresh).toHaveBeenCalledTimes(1));
    expect(bodies[1]).toEqual(bodies[0]);
  });
});
