// @vitest-environment jsdom
import { StrictMode } from "react";
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { BoardLauncher } from "@/components/board/board-launcher";
import { boardSampleModel } from "@/lib/board/samples";
import { BOARD_COPY, BOARD_SOLUTION_KEY } from "@/lib/board/copy";
import { buildCramSheet, CRAM_BOARD_PREFIX } from "@/lib/learning/cram-sheet";
import { BOARD_PLUS_ITEM_ID, plusGroups } from "@/lib/mobile/home";

/*
  "Tahtada anlat" sayfasının başlatıcısı (11 Aralık 2026): yazma → bekleme → tahta; kredi yetmezse demo bağlantısı;
  hata ve iade dürüstçe; düz anlatım yedeği; adresten gelen soru bir kez (StrictMode'da da tek istek). Ayrıca Sınav
  Sabahı Kağıdı'nın tahta notları ve "+" sayfasının satırı.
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
vi.mock("@/lib/board/export", () => ({ exportBoardImage: vi.fn() }));

beforeEach(() => {
  window.requestAnimationFrame = () => 0;
  window.cancelAnimationFrame = () => undefined;
  vi.spyOn(HTMLMediaElement.prototype, "pause").mockImplementation(() => undefined);
  vi.spyOn(HTMLMediaElement.prototype, "play").mockImplementation(() => Promise.resolve());
  window.sessionStorage.clear();
});

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

/** Yalnız tahta ucuna giden istekler (oynatıcı açılınca ses ucuna da istek gider). */
function boardCalls(mock: ReturnType<typeof vi.fn>) {
  return mock.mock.calls.filter((call) => (call as unknown[])[0] === "/api/learning/board");
}

function json(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json" } });
}

const BOARD_BODY = { boardId: "b-1", mode: "board", model: boardSampleModel("turev"), token: "t", teacherName: "Aras", saved: true };

describe("tahta başlatıcısı", () => {
  it("yazılan soru tahtaya gider; beklerken soru ve durum görünür; gelince oynatıcı açılır", async () => {
    let resolve: (value: Response) => void = () => undefined;
    const fetchMock = vi.fn(() => new Promise<Response>((r) => (resolve = r)));
    vi.stubGlobal("fetch", fetchMock);
    render(<BoardLauncher initialQuestion="" prepId="p-1" fromSolution={false} teacherName="Bilge" closeHref="/deneme-sinavlari/p-1" />);
    const start = document.querySelector<HTMLButtonElement>("[data-board-start]")!;
    expect(start.textContent).toBe(BOARD_COPY.start());
    expect(start.disabled).toBe(true);
    expect(document.querySelector("[data-board-demo]")?.textContent).toBe(BOARD_COPY.demoLink);
    fireEvent.change(screen.getByLabelText(BOARD_COPY.composeTitle), { target: { value: "Türev nedir?" } });
    fireEvent.click(start);
    expect(screen.getByText("Türev nedir?")).toBeTruthy();
    expect(screen.getByRole("progressbar", { name: BOARD_COPY.preparing })).toBeTruthy();
    const body = JSON.parse((fetchMock.mock.calls[0] as unknown as [string, RequestInit])[1].body as string);
    expect(body).toMatchObject({ question: "Türev nedir?", prepId: "p-1" });
    expect(typeof body.requestId).toBe("string");
    await act(async () => resolve(json(BOARD_BODY)));
    expect(document.querySelector(".cx-board")?.getAttribute("data-status")).toBe("playing");
    expect(screen.getByText("Aras")).toBeTruthy();
  });

  it("adresten gelen soru bir kez gönderilir (StrictMode'da da); çözüm sekme belleğinden okunur ve silinir", async () => {
    window.sessionStorage.setItem(BOARD_SOLUTION_KEY, "Soru: x\n1. Adım");
    const fetchMock = vi.fn(async () => json(BOARD_BODY));
    vi.stubGlobal("fetch", fetchMock);
    await act(async () => {
      render(
        <StrictMode>
          <BoardLauncher initialQuestion="Limit nedir?" prepId={null} fromSolution teacherName="Bilge" closeHref="/ogretmen" />
        </StrictMode>,
      );
    });
    expect(boardCalls(fetchMock)).toHaveLength(1);
    const body = JSON.parse((fetchMock.mock.calls[0] as unknown as [string, RequestInit])[1].body as string);
    expect(body).toMatchObject({ question: "Limit nedir?", solution: "Soru: x\n1. Adım" });
    expect(body.prepId).toBeUndefined();
    expect(window.sessionStorage.getItem(BOARD_SOLUTION_KEY)).toBeNull();
  });

  it("kredi yetmezse yazma ekranına döner, demo bağlantısı öne çıkar (genel pencereyi gözlemci açar)", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => json({ code: "INSUFFICIENT_CREDITS", required: 5, available: 1 }, 402)));
    await act(async () => {
      render(<BoardLauncher initialQuestion="Fotosentez" prepId={null} fromSolution={false} teacherName="Bilge" closeHref="/ogretmen" />);
    });
    expect(screen.getByText(BOARD_COPY.shortfall)).toBeTruthy();
    expect((screen.getByLabelText(BOARD_COPY.composeTitle) as HTMLTextAreaElement).value).toBe("Fotosentez");
    expect(document.querySelector("[data-board-demo]")?.getAttribute("href")).toBe("/tahta/ornek");
  });

  it("sunucu hatası: dürüst cümle, iade notu ve Tekrar dene aynı soruyu yeniden gönderir", async () => {
    const fetchMock = vi.fn().mockResolvedValueOnce(json({ code: "generation_failed", refunded: true }, 503)).mockResolvedValueOnce(json(BOARD_BODY));
    vi.stubGlobal("fetch", fetchMock);
    await act(async () => {
      render(<BoardLauncher initialQuestion="Hücre" prepId={null} fromSolution={false} teacherName="Bilge" closeHref="/ogretmen" />);
    });
    expect(screen.getByText(BOARD_COPY.failed)).toBeTruthy();
    expect(screen.getByText(BOARD_COPY.refunded)).toBeTruthy();
    await act(async () => {
      fireEvent.click(document.querySelector("[data-board-retry]")!);
    });
    expect(boardCalls(fetchMock)).toHaveLength(2);
    expect(document.querySelector(".cx-board")?.getAttribute("data-status")).toBe("playing");
  });

  it("ağ kopması, 503 ve bozuk yanıttan sonra aynı işlem izlenir, doğrulanmamış iade gösterilmez", async () => {
    const send = vi.fn()
      .mockRejectedValueOnce(new Error("offline"))
      .mockResolvedValueOnce(json({ code: "generation_failed" }, 503))
      .mockResolvedValueOnce(json({ refunded: "true" }, 409))
      .mockResolvedValueOnce(json({}))
      .mockResolvedValueOnce(json(BOARD_BODY));
    vi.stubGlobal("fetch", send);
    await act(async () => {
      render(<BoardLauncher initialQuestion="Türev nedir?" prepId={null} fromSolution={false} teacherName="Bilge" closeHref="/ogretmen" />);
    });
    for (let i = 0; i < 4; i++) {
      expect(screen.queryByText(BOARD_COPY.refunded)).toBeNull();
      expect(screen.getByText(BOARD_COPY.unconfirmed)).toBeTruthy();
      await act(async () => { fireEvent.click(document.querySelector("[data-board-retry]")!); });
    }
    const ids = boardCalls(send).map(call => JSON.parse(call[1].body).requestId);
    expect(ids).toHaveLength(5);
    expect(ids[0]).toBeTruthy();
    expect(new Set(ids).size).toBe(1);
    expect(screen.getByText("Aras")).toBeTruthy();
  });

  it("düz anlatım yedeği: Canlı Defter yazısı ve takip sorusu", async () => {
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce(json({ boardId: "b-2", mode: "notebook", title: "Hücre", text: "Hücre zarı seçicidir.\n\nÇekirdek yönetir.", teacherName: "Bilge", saved: false }))
      .mockResolvedValueOnce(json(BOARD_BODY));
    vi.stubGlobal("fetch", fetchMock);
    await act(async () => {
      render(<BoardLauncher initialQuestion="Hücre" prepId={null} fromSolution={false} teacherName="Bilge" closeHref="/ogretmen" />);
    });
    expect(screen.getByText(BOARD_COPY.fallbackNote)).toBeTruthy();
    expect(document.querySelector(".cx-board-notebook-inner")?.textContent).toContain("Çekirdek yönetir");
    fireEvent.change(screen.getByLabelText(BOARD_COPY.endLine), { target: { value: "Mitoz" } });
    await act(async () => {
      fireEvent.click(screen.getByLabelText(BOARD_COPY.followSend()));
    });
    expect(boardCalls(fetchMock)).toHaveLength(2);
    expect(new Set(boardCalls(fetchMock).map(call => JSON.parse(call[1].body).requestId)).size).toBe(2);
  });
});

describe("Sınav Sabahı Kağıdı: tahta notları", () => {
  it("eklenen tahtanın maddeleri kendi bölümünde 'Akılda tut' satırı olur", () => {
    const sheet = buildCramSheet({
      topics: [{ key: "t1", label: "Hücre" }],
      lessons: [],
      boardNotes: [{ title: "Hücre organelleri", lines: ["Mitokondri enerji üretir.", "Ribozom protein sentezler."] }],
    });
    const section = sheet.sections.find((row) => row.topic === `${CRAM_BOARD_PREFIX}Hücre organelleri`);
    expect(section?.items.map((row) => [row.kind, row.text])).toEqual([
      ["remember", "Mitokondri enerji üretir."],
      ["remember", "Ribozom protein sentezler."],
    ]);
    expect(sheet.empty).toBe(false);
  });

  it("aynı madde iki tahtada bir kez basılır", () => {
    const sheet = buildCramSheet({
      topics: [],
      lessons: [],
      boardNotes: [
        { title: "A", lines: ["Kuvvet kütle çarpı ivmedir."] },
        { title: "B", lines: ["Kuvvet kütle çarpı ivmedir.", "İvme hızın değişimidir."] },
      ],
    });
    const texts = sheet.sections.flatMap((row) => row.items.map((item) => item.text));
    expect(texts.filter((text) => text === "Kuvvet kütle çarpı ivmedir.")).toHaveLength(1);
  });
});

describe('"+" sayfası', () => {
  it("Ders ve tekrar grubunun başında Tahtada anlat (5 Kredi), son hazırlıkla", () => {
    const groups = plusGroups("p-9");
    const lesson = groups.find((group) => group.id === "ders")!;
    expect(lesson.items[0]).toMatchObject({ id: BOARD_PLUS_ITEM_ID, title: BOARD_COPY.title, href: "/tahta?hazirlik=p-9", cost: "5 Kredi" });
    expect(plusGroups(null).find((group) => group.id === "ders")!.items[0]!.href).toBe("/tahta");
  });
});
