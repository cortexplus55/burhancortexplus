/** @vitest-environment jsdom */
import { act, cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { WeeklyScheduleSection } from "@/components/schedule/weekly-schedule-section";
import { CustomRemindersSection } from "@/components/schedule/custom-reminders-section";

const refresh = vi.fn();
vi.mock("next/navigation", () => ({ useRouter: () => ({ refresh, push: vi.fn() }) }));
vi.mock("sonner", () => ({ toast: { success: vi.fn(), error: vi.fn() } }));
vi.mock("@/lib/solve/solve-client", () => ({
  solveUploadFile: async (file: File) => file,
  SolveImageError: class extends Error {},
}));

/*
  Ders programı, ekranlar (11 Aralık 2026, L-5): onaysız kayıt yok (okunan tablo önce düzenleme ekranında), hatalı satır
  işaretlenir, kayıt yalnız "Kaydet"le; hatırlatıcılar web'de çizilmez.
*/

type Call = { url: string; init?: RequestInit };

function mockFetch(handler: (url: string, init?: RequestInit) => { status: number; body: unknown }) {
  const calls: Call[] = [];
  vi.stubGlobal(
    "fetch",
    vi.fn(async (url: string, init?: RequestInit) => {
      calls.push({ url, init });
      const { status, body } = handler(url, init);
      return { ok: status < 400, status, json: async () => body } as Response;
    }),
  );
  return calls;
}

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  refresh.mockReset();
});

describe("Haftalık ders programı", () => {
  it("boşken fotoğraf (2 Kredi) ve elle giriş seçenekleri", () => {
    render(<WeeklyScheduleSection initialEntries={[]} />);
    expect(screen.getByRole("button", { name: /Fotoğrafla ekle · 2 Kredi/ })).toBeTruthy();
    expect(screen.getByRole("button", { name: "Elle gir" })).toBeTruthy();
  });

  it("elle giriş: hatalı satır işaretlenir, kayıt yapılmaz; düzeltilince PUT ve haftalık görünüm", async () => {
    const calls = mockFetch((url, init) =>
      init?.method === "PUT"
        ? { status: 200, body: { ok: true, entries: [{ day: 1, start: "08:30", end: "09:10", subject: "Matematik" }] } }
        : { status: 404, body: {} },
    );
    render(<WeeklyScheduleSection initialEntries={[]} />);
    fireEvent.click(screen.getByRole("button", { name: "Elle gir" }));
    const dialog = screen.getByRole("dialog", { name: "Programını kontrol et" });
    expect(dialog).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Kaydet" }));
    expect(screen.getByRole("alert").textContent).toMatch(/1 satır eksik ya da hatalı/);
    expect(calls).toHaveLength(0);
    fireEvent.change(screen.getByRole("textbox", { name: "1. satır ders adı" }), { target: { value: "Matematik" } });
    fireEvent.click(screen.getByRole("button", { name: "Kaydet" }));
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
    expect(JSON.parse(String(calls[0]!.init!.body))).toEqual({ entries: [{ day: 1, start: "08:30", end: "09:10", subject: "Matematik" }] });
    expect(screen.getByText("Pazartesi")).toBeTruthy();
    expect(screen.getByText("Matematik")).toBeTruthy();
    expect(refresh).toHaveBeenCalled();
  });

  it("fotoğraf: okunan tablo önce onay ekranında; Vazgeç denirse hiçbir şey kaydedilmez", async () => {
    const calls = mockFetch((url) =>
      url === "/api/schedule/read"
        ? { status: 200, body: { entries: [{ day: 2, start: "10:00", end: "10:40", subject: "Kimya" }], charged: 2 } }
        : { status: 500, body: {} },
    );
    const { container } = render(<WeeklyScheduleSection initialEntries={[]} />);
    const input = container.querySelector('input[type="file"]') as HTMLInputElement;
    await act(async () => {
      fireEvent.change(input, { target: { files: [new File([new Uint8Array([1])], "program.jpg", { type: "image/jpeg" })] } });
    });
    await screen.findByText(/Fotoğraftan okundu/);
    const body = calls[0]!.init!.body as FormData;
    expect(body.get("file")).toBeInstanceOf(File);
    expect(String(body.get("requestId")).length).toBeGreaterThanOrEqual(8);
    expect((screen.getByRole("textbox", { name: "1. satır ders adı" }) as HTMLInputElement).value).toBe("Kimya");
    fireEvent.click(screen.getByRole("button", { name: "Vazgeç" }));
    expect(screen.queryByRole("dialog")).toBeNull();
    expect(calls.filter((call) => call.init?.method === "PUT")).toHaveLength(0);
    expect(screen.getByRole("button", { name: "Elle gir" })).toBeTruthy();
  });

  it("okunamayan fotoğraf: iade iletisi, düzenleme ekranı açılmaz", async () => {
    mockFetch(() => ({ status: 422, body: { code: "schedule_unreadable", error: "Bu fotoğrafta ders programı okunamadı. Kredin iade edildi; daha net bir fotoğraf dene ya da elle gir." } }));
    const { container } = render(<WeeklyScheduleSection initialEntries={[]} />);
    const input = container.querySelector('input[type="file"]') as HTMLInputElement;
    await act(async () => {
      fireEvent.change(input, { target: { files: [new File([new Uint8Array([1])], "p.jpg", { type: "image/jpeg" })] } });
    });
    expect((await screen.findByRole("alert")).textContent).toMatch(/Kredin iade edildi/);
    expect(screen.queryByRole("dialog")).toBeNull();
  });

  it("kayıtlı program günlere göre; Düzenle mevcut satırlarla açılır", () => {
    render(
      <WeeklyScheduleSection
        initialEntries={[
          { day: 1, start: "08:30", end: "09:10", subject: "Matematik" },
          { day: 3, start: "10:10", end: "10:50", subject: "Kimya" },
        ]}
      />,
    );
    expect(screen.getByText("Pazartesi")).toBeTruthy();
    expect(screen.getByText("Çarşamba")).toBeTruthy();
    expect(screen.queryByText("Salı")).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "Düzenle" }));
    expect(screen.getAllByRole("textbox", { name: /ders adı/ })).toHaveLength(2);
  });
});

describe("Hatırlatıcılarım", () => {
  it("web'de çizilmez", () => {
    const { container } = render(<CustomRemindersSection />);
    expect(container.innerHTML).toBe("");
  });
});
