import { beforeEach, describe, expect, it, vi } from "vitest";

/*
  "Tahtada anlat" sunucu tarafı (11 Aralık 2026): ses yükleyicisi (ilk satır tek başına, sonra üçerli; gelmeyen satır
  null), imzalı ses belirteci (yalnız bu tahtanın, değişmemiş satırları), yazar akışı (bozuk senaryo bir kez yeniden,
  sonra düz anlatım; belgede olmayan şema sayfası düşer) ve üç uç.
*/

vi.mock("@/lib/env", () => ({ env: { APP_SECRET: "tahta-test-gizli-anahtar-0123456789", OPENAI_API_KEY: "x" } }));

const withUser = vi.fn();
const runWithTeacherModel = vi.fn();
const loadPrepChatGrounding = vi.fn();
const saveBoardLesson = vi.fn();
const saveBoardNote = vi.fn();
const synthesizeIncluded = vi.fn();

vi.mock("@/lib/api/guards", async () => {
  const { NextResponse } = await import("next/server");
  return {
    withUser: (...args: unknown[]) => withUser(...args),
    errorResponse: (status: number, code: string, extras: Record<string, unknown> = {}) =>
      NextResponse.json({ error: code, code, ...extras }, { status }),
  };
});
vi.mock("@/lib/learning/teacher-engine-run", () => ({ runWithTeacherModel: (...args: unknown[]) => runWithTeacherModel(...args) }));
vi.mock("@/lib/learning/prep-chat-grounding", () => ({ loadPrepChatGrounding: (...args: unknown[]) => loadPrepChatGrounding(...args) }));
vi.mock("@/lib/board/store", () => ({
  saveBoardLesson: (...args: unknown[]) => saveBoardLesson(...args),
  saveBoardNote: (...args: unknown[]) => saveBoardNote(...args),
}));
vi.mock("@/lib/learning/audio-cache", () => ({ synthesizeIncluded: (...args: unknown[]) => synthesizeIncluded(...args) }));

import { AUDIO_BATCH, BoardAudioLoader, boardAudioFetcher, type BoardTrack } from "@/lib/board/audio-loader";
import {
  BOARD_AUDIO_MAX_LINES,
  BOARD_TOKEN_TTL_MS,
  boardAudioBudget,
  boardTokenLineCount,
  createBoardToken,
  speechHash,
  verifyBoardLines,
} from "@/lib/board/token";
import { authorBoard } from "@/lib/board/generate";
import { boardSampleScript, boardSampleModel } from "@/lib/board/samples";
import { boardAudience } from "@/lib/board/audience";
import { boardQuestionFromSolution, boardSolutionText } from "@/lib/board/solution";
import { boardHref } from "@/lib/board/copy";

const USER = "11111111-1111-4111-8111-111111111111";
const PREP = "22222222-2222-4222-8222-222222222222";
const DOC = "33333333-3333-4333-8333-333333333333";

/** Sahte veritabanı: hazırlık satırı ve öğrencinin kendi belgeleri (`documents`, sahiplik süzgeci). */
function prepService(owned: boolean, ownDocuments: string[] = [DOC]) {
  const prepChain = {
    select: () => prepChain,
    eq: () => prepChain,
    maybeSingle: async () => ({ data: owned ? { id: PREP, title: "TYT Fizik", exam_type: "TYT" } : null, error: null }),
  };
  const filters: { ids: string[]; user: string | null; deleted: boolean } = { ids: [], user: null, deleted: false };
  const docChain = {
    select: () => docChain,
    in: (_column: string, ids: string[]) => {
      filters.ids = ids;
      return docChain;
    },
    eq: (column: string, value: string) => {
      if (column === "user_id") filters.user = value;
      return docChain;
    },
    is: (column: string, value: null) => {
      if (column === "deleted_at" && value === null) filters.deleted = true;
      return docChain;
    },
    then: (resolve: (value: unknown) => void) =>
      resolve({
        data: filters.user === USER && filters.deleted ? filters.ids.filter((id) => ownDocuments.includes(id)).map((id) => ({ id })) : [],
        error: null,
      }),
  };
  return { from: vi.fn((table: string) => (table === "documents" ? docChain : prepChain)), filters };
}

beforeEach(() => {
  vi.clearAllMocks();
});

describe("ses yükleyicisi", () => {
  it("ilk satır tek başına, sonra üçerli istenir; gelmeyen satır null olur", async () => {
    const speech = Array.from({ length: 8 }, (_, i) => ({ id: `s${i}`, text: `Satır ${i}` }));
    const calls: string[][] = [];
    const loader = new BoardAudioLoader(speech, async (ids) => {
      calls.push(ids);
      const out: Record<string, BoardTrack | null> = {};
      for (const id of ids) if (id !== "s4") out[id] = { url: `blob:${id}`, durationMs: 1000 };
      return out;
    });
    const ready: string[] = [];
    loader.onReady((id) => ready.push(id));
    loader.start();
    await vi.waitFor(() => expect(ready.length).toBe(8));
    expect(calls[0]).toEqual(["s0"]);
    expect(calls.slice(1).every((batch) => batch.length <= AUDIO_BATCH)).toBe(true);
    expect(loader.get("s4")).toBeNull();
    expect(loader.get("s1")).toEqual({ url: "blob:s1", durationMs: 1000 });
  });

  it("istek düşerse satırlar null olur (tahta altyazıyla sürer)", async () => {
    const loader = new BoardAudioLoader([{ id: "a", text: "x" }], async () => {
      throw new Error("ağ");
    });
    const ready: Array<BoardTrack | null> = [];
    loader.onReady((_, track) => ready.push(track));
    loader.start();
    await vi.waitFor(() => expect(ready).toEqual([null]));
  });

  it("öne alınan satır sıranın başına geçer", async () => {
    const speech = Array.from({ length: 6 }, (_, i) => ({ id: `s${i}`, text: `t${i}` }));
    const calls: string[][] = [];
    let release: () => void = () => undefined;
    const gate = new Promise<void>((resolve) => (release = resolve));
    const loader = new BoardAudioLoader(speech, async (ids) => {
      calls.push(ids);
      if (calls.length === 1) await gate;
      return Object.fromEntries(ids.map((id) => [id, { url: id, durationMs: 1 }]));
    });
    loader.start();
    loader.prioritize("s5");
    release();
    await vi.waitFor(() => expect(calls.flat().length).toBe(6));
    expect(calls[1]![0]).toBe("s5");
  });

  it("tarayıcı isteği satırların metnini ve belirteci gönderir", async () => {
    const fetchMock = vi.fn(async () => new Response(JSON.stringify({ tracks: [{ id: "s0", url: "u", durationMs: 1200 }] }), { status: 200 }));
    vi.stubGlobal("fetch", fetchMock);
    try {
      const fetcher = boardAudioFetcher({ boardId: "b", token: "t" }, [{ id: "s0", text: "Merhaba" }]);
      expect(await fetcher(["s0", "yok"])).toEqual({ s0: { url: "u", durationMs: 1200 } });
      const body = JSON.parse((fetchMock.mock.calls[0] as unknown as [string, RequestInit])[1].body as string);
      expect(body).toEqual({ boardId: "b", token: "t", items: [{ id: "s0", text: "Merhaba" }] });
    } finally {
      vi.unstubAllGlobals();
    }
  });
});

describe("ses belirteci", () => {
  const speech = [
    { id: "s0", text: "Hücre zarı seçici geçirgendir." },
    { id: "s1", text: "Çekirdek yönetim merkezidir." },
  ];

  it("yalnız bu öğrencinin bu tahtasındaki, metni değişmemiş satırları geçirir", () => {
    const token = createBoardToken(USER, "board-1", speech)!;
    expect(verifyBoardLines(token, { userId: USER, boardId: "board-1", items: speech })).toEqual(speech);
    expect(verifyBoardLines(token, { userId: USER, boardId: "board-1", items: [{ id: "s0", text: "Bambaşka metin" }] })).toEqual([]);
    expect(verifyBoardLines(token, { userId: PREP, boardId: "board-1", items: speech })).toBeNull();
    expect(verifyBoardLines(token, { userId: USER, boardId: "board-2", items: speech })).toBeNull();
    expect(verifyBoardLines(`${token}x`, { userId: USER, boardId: "board-1", items: speech })).toBeNull();
    expect(verifyBoardLines(token, { userId: USER, boardId: "board-1", items: speech }, Date.now() + BOARD_TOKEN_TTL_MS + 1000)).toBeNull();
    expect(speechHash("a")).toHaveLength(16);
  });

  it("ders başına sayı sınırı: belirteç en çok 80 satır taşır, bütçe satır sayısına bağlı", () => {
    const many = Array.from({ length: BOARD_AUDIO_MAX_LINES + 20 }, (_, i) => ({ id: `s${i}`, text: `Satır ${i}` }));
    const token = createBoardToken(USER, "board-1", many)!;
    expect(boardTokenLineCount(token, { userId: USER, boardId: "board-1" })).toBe(BOARD_AUDIO_MAX_LINES);
    expect(verifyBoardLines(token, { userId: USER, boardId: "board-1", items: [many[BOARD_AUDIO_MAX_LINES + 1]!] })).toEqual([]);
    expect(boardTokenLineCount(token, { userId: PREP, boardId: "board-1" })).toBe(0);
    expect(boardAudioBudget(2)).toBe(10);
    expect(boardAudioBudget(500)).toBe(BOARD_AUDIO_MAX_LINES * 2 + 6);
  });
});

describe("yazar akışı", () => {
  const input = { question: "Hücre nasıl çalışır?" };

  it("geçerli senaryo tek çağrıda tahta olur", async () => {
    const ask = vi.fn(async () => boardSampleScript("hucre"));
    const outcome = await authorBoard(ask, input);
    expect(ask).toHaveBeenCalledTimes(1);
    expect(outcome.ok && outcome.result.mode).toBe("board");
  });

  it("bozuk senaryo sorunlarıyla bir kez yeniden yazılır", async () => {
    const ask = vi.fn().mockResolvedValueOnce({ title: "x", steps: [{ type: "say", text: "Merhaba" }] }).mockResolvedValueOnce(boardSampleScript("newton"));
    const outcome = await authorBoard(ask, input);
    expect(ask).toHaveBeenCalledTimes(2);
    expect((ask.mock.calls[1] as unknown as [string, string])[1]).toMatch(/ÖNCEKİ SENARYO KULLANILAMADI/);
    expect(outcome.ok && outcome.result.mode === "board" && outcome.result.attempts).toBe(2);
  });

  it("iki kez bozuksa düz anlatıma (Canlı Defter) düşülür", async () => {
    const ask = vi
      .fn()
      .mockResolvedValueOnce(null)
      .mockResolvedValueOnce(null)
      .mockResolvedValueOnce({ text: "Hücre zarı, hücreye giren ve çıkan maddeleri seçer. Çekirdek, hücrenin yönetim merkezidir ve kalıtım bilgisini taşır." });
    const outcome = await authorBoard(ask, input);
    expect(ask).toHaveBeenCalledTimes(3);
    expect(outcome.ok && outcome.result.mode).toBe("notebook");
  });

  it("hiçbir şey çıkmazsa başarısız (kredi iade edilir)", async () => {
    const outcome = await authorBoard(vi.fn(async () => null), input);
    expect(outcome.ok).toBe(false);
  });

  it("öğrencinin belgesinde olmayan şema sayfası düşer, olan kalır", async () => {
    const script = boardSampleScript("hucre") as { steps: unknown[] };
    const withFigures = {
      ...script,
      steps: [
        ...script.steps.slice(0, 2),
        { type: "figure", id: "fig-ok", documentId: DOC, page: 3, x: 100, y: 400, w: 400, h: 300 },
        { type: "figure", id: "fig-yok", documentId: DOC, page: 9, x: 100, y: 400, w: 400, h: 300 },
        ...script.steps.slice(2),
      ],
    };
    const outcome = await authorBoard(vi.fn(async () => withFigures), { ...input, allowedFigures: new Set([`${DOC}:3`]) });
    expect(outcome.ok && outcome.result.mode).toBe("board");
    if (outcome.ok && outcome.result.mode === "board") {
      const figures = outcome.result.model.elements.filter((el) => el.kind === "figure");
      expect(figures.map((el) => (el.kind === "figure" ? el.page : null))).toEqual([3]);
    }
  });
});

describe("yardımcılar", () => {
  it("hedef kitle hazırlıktan", () => {
    expect(boardAudience({ examType: "TYT" })).toBe("yks-lgs");
    expect(boardAudience({ title: "KPSS Tarih" })).toBe("akademik");
    expect(boardAudience({ title: "Mühendislik vize" })).toBe("universite");
    expect(boardAudience({ grade: "10. sınıf" })).toBe("lise");
    expect(boardAudience({})).toBeNull();
  });

  it("çözüm metni ve adres", () => {
    const text = boardSolutionText({ question: "x² = 4 ise x?", steps: [{ title: "Kök al", say: "İki yanın kökü.", math: "x = ±2" }], answerLine: "±2" });
    expect(text).toContain("1. Kök al: İki yanın kökü. (x = ±2)");
    expect(text).toContain("Cevap: ±2");
    expect(boardQuestionFromSolution("a ".repeat(300)).length).toBeLessThanOrEqual(380);
    expect(boardHref({ question: "Türev nedir?", prepId: PREP, source: "cozum" })).toBe(`/tahta?soru=T%C3%BCrev+nedir%3F&hazirlik=${PREP}&kaynak=cozum`);
    expect(boardHref()).toBe("/tahta");
  });
});

describe("uçlar", () => {
  function ctx(service: unknown) {
    return { ok: true, ctx: { userId: USER, service, userMetadata: { teacher_character: "duru" } } };
  }

  it("tahta: yerleşimden geçmiş model, imzalı ses belirteci ve öğretmenin adı döner", async () => {
    withUser.mockResolvedValue(ctx(prepService(true)));
    const model = boardSampleModel("newton");
    runWithTeacherModel.mockResolvedValue({ ok: true, result: { mode: "board", model, attempts: 1, repaired: [] } });
    saveBoardLesson.mockResolvedValue(true);
    const { POST } = await import("@/app/api/learning/board/route");
    const response = await POST(new Request("http://localhost/api/learning/board", { method: "POST", body: JSON.stringify({ question: "Newton'un ikinci yasası" }) }));
    expect(response.status).toBe(200);
    const body = await response.json();
    expect(body).toMatchObject({ mode: "board", teacherName: "Duru", saved: true });
    expect(typeof body.token).toBe("string");
    expect(verifyBoardLines(body.token, { userId: USER, boardId: body.boardId, items: model.speech })).toHaveLength(model.speech.length);
    const options = runWithTeacherModel.mock.calls[0]![1] as { actionCode: string; label: string; reasoningEffort: string };
    expect(options).toMatchObject({ actionCode: "BOARD_LESSON_GENERATE", label: "teacher_board", reasoningEffort: "low" });
  });

  it("tahta: başkasının hazırlığı 404, kredi ayrılmaz", async () => {
    withUser.mockResolvedValue(ctx(prepService(false)));
    const { POST } = await import("@/app/api/learning/board/route");
    const response = await POST(new Request("http://localhost/api/learning/board", { method: "POST", body: JSON.stringify({ question: "Soru", prepId: PREP }) }));
    expect(response.status).toBe(404);
    expect(runWithTeacherModel).not.toHaveBeenCalled();
  });

  it("tahta: hazırlığın notu, kuralları ve şema sayfası yazara gider", async () => {
    withUser.mockResolvedValue(ctx(prepService(true)));
    loadPrepChatGrounding.mockResolvedValue({
      passages: [
        { documentId: DOC, documentName: "Fizik notu", pageNumber: 3, slide: false, content: "Kuvvet kütle çarpı ivmedir.\nŞekilde işaretli değerler:\nF = 20 N\nm = 4 kg", href: "" },
      ],
      excerpts: "",
      sourceRules: ["g = 10 alınız."],
    });
    let captured: { prompt?: unknown } = {};
    runWithTeacherModel.mockImplementation(async (_service, options: { work: (ask: unknown) => Promise<unknown> }) => {
      const fake = vi.fn(async (_system: string, user: string) => {
        captured = { prompt: user };
        return boardSampleScript("newton");
      });
      const result = (await options.work(fake)) as { ok: true; result: unknown };
      return { ok: true, result: result.result };
    });
    saveBoardLesson.mockResolvedValue(true);
    const { POST } = await import("@/app/api/learning/board/route");
    const response = await POST(new Request("http://localhost/api/learning/board", { method: "POST", body: JSON.stringify({ question: "F=ma", prepId: PREP }) }));
    expect(response.status).toBe(200);
    expect(String(captured.prompt)).toContain("NOTUN KURALLARI");
    expect(String(captured.prompt)).toContain("g = 10 alınız.");
    expect(String(captured.prompt)).toContain(`documentId ${DOC}, page 3`);
  });

  it("tahta: şema sayfası yalnız öğrencinin kendi belgesinden; başkasının belgesi yazara gitmez, adımı düşer", async () => {
    const service = prepService(true, []);
    withUser.mockResolvedValue(ctx(service));
    loadPrepChatGrounding.mockResolvedValue({
      passages: [
        { documentId: DOC, documentName: "Fizik notu", pageNumber: 3, slide: false, content: "Kuvvet.\nŞekilde işaretli değerler:\nF = 20 N", href: "" },
      ],
      excerpts: "",
      sourceRules: [],
    });
    let captured = "";
    let model: { elements: { kind: string }[] } | null = null;
    runWithTeacherModel.mockImplementation(async (_service, options: { work: (ask: unknown) => Promise<unknown> }) => {
      const fake = vi.fn(async (_system: string, user: string) => {
        captured = user;
        const script = boardSampleScript("newton");
        // Model yine de o belgeyi gösterecek bir şema adımı yazar.
        return { ...script, steps: [...script.steps, { type: "figure", documentId: DOC, page: 3 }] };
      });
      const result = (await options.work(fake)) as { ok: true; result: { model: typeof model } };
      model = result.result.model;
      return { ok: true, result: result.result };
    });
    saveBoardLesson.mockResolvedValue(true);
    const { POST } = await import("@/app/api/learning/board/route");
    const response = await POST(new Request("http://localhost/api/learning/board", { method: "POST", body: JSON.stringify({ question: "F=ma", prepId: PREP }) }));
    expect(response.status).toBe(200);
    expect(service.filters).toMatchObject({ ids: [DOC], user: USER, deleted: true });
    expect(captured).not.toContain(`documentId ${DOC}`);
    expect(model!.elements.some((element) => element.kind === "figure")).toBe(false);
  });

  it("tahta: kredi yetmezse motorun 402'si aynen döner", async () => {
    withUser.mockResolvedValue(ctx(prepService(true)));
    runWithTeacherModel.mockResolvedValue({ ok: false, status: 402, error: "INSUFFICIENT_CREDITS", reasons: [], credit: { required: 5, available: 2, deficit: 3 } });
    const { POST } = await import("@/app/api/learning/board/route");
    const response = await POST(new Request("http://localhost/api/learning/board", { method: "POST", body: JSON.stringify({ question: "Soru" }) }));
    expect(response.status).toBe(402);
    expect(await response.json()).toMatchObject({ code: "INSUFFICIENT_CREDITS", required: 5 });
    expect(saveBoardLesson).not.toHaveBeenCalled();
  });

  it("ses: yalnız imzalı satırlar seslendirilir; belirteç yoksa 403", async () => {
    withUser.mockResolvedValue(ctx({}));
    const model = boardSampleModel("hucre");
    const token = createBoardToken(USER, "44444444-4444-4444-8444-444444444444", model.speech)!;
    synthesizeIncluded.mockImplementation(async (_s, _u, lines: { text: string; style: string }[]) => ({
      ok: true,
      tracks: lines.map((_, i) => ({ url: `u${i}`, durationMs: 1000 + i })),
    }));
    const { POST } = await import("@/app/api/learning/board/audio/route");
    const items = [model.speech[0]!, { id: model.speech[1]!.id, text: "uydurma metin" }];
    const response = await POST(
      new Request("http://localhost/api/learning/board/audio", {
        method: "POST",
        body: JSON.stringify({ boardId: "44444444-4444-4444-8444-444444444444", token, items }),
      }),
    );
    expect(response.status).toBe(200);
    const body = await response.json();
    expect(body.tracks).toEqual([{ id: model.speech[0]!.id, url: "u0", durationMs: 1000 }]);
    const lines = synthesizeIncluded.mock.calls[0]![2] as { style: string }[];
    expect(lines).toHaveLength(1);
    expect(lines[0]!.style).toBe("tutor:duru");

    const bad = await POST(
      new Request("http://localhost/api/learning/board/audio", {
        method: "POST",
        body: JSON.stringify({ boardId: "44444444-4444-4444-8444-444444444444", token: "a.b.c.d.e.f.g", items }),
      }),
    );
    expect(bad.status).toBe(403);
  });

  it("ses: bir tahtanın satır bütçesi dolunca 429 (tahta altyazıyla sürer)", async () => {
    withUser.mockResolvedValue(ctx({}));
    const board = crypto.randomUUID(); // her koşuda yeni sayaç (paylaşımlı sayaç bağlıysa da önceki koşu etkilemez)
    const speech = [{ id: "s0", text: "Kuvvet kütle çarpı ivmedir." }];
    const token = createBoardToken(USER, board, speech)!;
    synthesizeIncluded.mockImplementation(async (_s, _u, lines: unknown[]) => ({ ok: true, tracks: lines.map(() => ({ url: "u", durationMs: 1000 })) }));
    const { POST } = await import("@/app/api/learning/board/audio/route");
    const send = () =>
      POST(
        new Request("http://localhost/api/learning/board/audio", {
          method: "POST",
          body: JSON.stringify({ boardId: board, token, items: Array.from({ length: 4 }, () => speech[0]) }),
        }),
      );
    // Bütçe: 1 satır × 2 + 6 = 8. İki istek (4 + 4) geçer, üçüncüsü sınırda durur.
    expect((await send()).status).toBe(200);
    expect((await send()).status).toBe(200);
    const blocked = await send();
    expect(blocked.status).toBe(429);
    expect(await blocked.json()).toMatchObject({ code: "board_audio_limit" });
    expect(synthesizeIncluded).toHaveBeenCalledTimes(2);
  });

  it("not: kaydedilir, Sınav Sabahı Kağıdı'na eklenir; tablo yoksa 503", async () => {
    withUser.mockResolvedValue(ctx({}));
    const { POST } = await import("@/app/api/learning/board/note/route");
    const body = { boardId: "44444444-4444-4444-8444-444444444444", prepId: PREP, cram: true };
    saveBoardNote.mockResolvedValueOnce("saved");
    const ok = await POST(new Request("http://localhost/api/learning/board/note", { method: "POST", body: JSON.stringify(body) }));
    expect(ok.status).toBe(200);
    expect(saveBoardNote).toHaveBeenCalledWith({}, { userId: USER, ...body });
    saveBoardNote.mockResolvedValueOnce("unavailable");
    const down = await POST(new Request("http://localhost/api/learning/board/note", { method: "POST", body: JSON.stringify(body) }));
    expect(down.status).toBe(503);
    saveBoardNote.mockResolvedValueOnce("missing");
    const missing = await POST(new Request("http://localhost/api/learning/board/note", { method: "POST", body: JSON.stringify(body) }));
    expect(missing.status).toBe(404);
  });
});
