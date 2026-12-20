// @vitest-environment jsdom
import { readFileSync } from "node:fs";
import { render, screen, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import {
  appendBoardAnchor,
  BOARD_ANCHORS_MAX,
  boardAnchorsBlock,
  boardAnchorsHaveContent,
  composeBoardAnchors,
  pickBoardUnit,
} from "@/lib/board/board-anchors";
import { boardUserPrompt } from "@/lib/board/prompt";
import { BOARD_SPEEDS } from "@/lib/board/playback";
import { BoardFigure, FIGURE_FALLBACK } from "@/components/board/board-figure";
import { emptyTeachingMemory, type LessonSpine } from "@/lib/learning/spine/spine";

/* A8 + U4 (17 Aralık 2026): tahta aynı dersin devamı (bayrak prep_board_anchors), 0,75 hız, açılamayan şemada yazı, "Hepsini göster" görünür. */

const read = (path: string) => readFileSync(path, "utf8");
const spine = {
  version: 1,
  prepId: "p",
  coreThesis: "",
  units: [
    { unitKey: "u-hucre", goal: "", anchorExample: { title: "Fabrika", setup: "Hücre bir fabrikadır", source: "general" } },
    { unitKey: "u-mitoz", goal: "" },
  ],
  conceptOwnership: [],
  sourceRules: [],
} as unknown as LessonSpine;

describe("tahta çapaları (A8)", () => {
  it("soruyu üniteye ad kökleriyle bağlar", () => {
    const units = [
      { id: "u-hucre", label: "Hücre ve organeller" },
      { id: "u-mitoz", label: "Mitoz bölünme" },
    ];
    expect(pickBoardUnit("Mitoz bölünmenin evreleri nelerdir?", units)).toBe("u-mitoz");
    expect(pickBoardUnit("Organellerin görevi", units)).toBe("u-hucre");
    expect(pickBoardUnit("Türev nedir?", units)).toBeNull();
  });

  it("paket: çapa örnek, aynı ünitenin son tahtası, anlatılmış terimler; blok kısa ve kuralı söyler", () => {
    const memory = {
      ...emptyTeachingMemory("p"),
      taughtConcepts: [{ term: "Ribozom", unitKey: "u-hucre", at: "x" }],
      boardAnchors: [
        { unitKey: "u-hucre", label: "Hücre zarı" },
        { unitKey: "u-mitoz", label: "Profaz" },
      ],
    };
    const context = composeBoardAnchors({ unitKey: "u-hucre", spine, memory });
    expect(context).toMatchObject({ unitKey: "u-hucre", lastBoardTitle: "Hücre zarı", alreadyTaught: ["Ribozom"] });
    expect(context.anchorExample).toBe("Fabrika: Hücre bir fabrikadır");
    const block = boardAnchorsBlock(context);
    expect(block).toContain("Son tahta: Hücre zarı");
    expect(block).toContain("Anlatıldı: Ribozom");
    expect(block).toContain("baştan tanımlama");
    // Ünite bulunamazsa en son tahta.
    expect(composeBoardAnchors({ unitKey: null, spine, memory }).lastBoardTitle).toBe("Profaz");
    expect(boardAnchorsHaveContent(composeBoardAnchors({ unitKey: null, spine: null, memory: null }))).toBe(false);
  });

  it("bayrak kapalıyken (süreklilik verilmezse) tahta istemi bayt bayt aynı", () => {
    const base = { question: "Mitoz nedir?", prepTitle: "Biyoloji", notes: "not" };
    expect(boardUserPrompt({ ...base, continuity: null })).toBe(boardUserPrompt(base));
    expect(boardUserPrompt({ ...base, continuity: "SÜREKLİLİK" })).toContain("SÜREKLİLİK");
  });

  it("hafıza: aynı başlık art arda yazılmaz, en çok 20", () => {
    let memory = emptyTeachingMemory("p");
    memory = appendBoardAnchor(memory, { unitKey: "u", label: "A" });
    expect(appendBoardAnchor(memory, { unitKey: "u", label: "A" })).toBe(memory);
    for (let i = 0; i < 30; i += 1) memory = appendBoardAnchor(memory, { unitKey: "u", label: `T${i}` });
    expect(memory.boardAnchors).toHaveLength(BOARD_ANCHORS_MAX);
    expect(memory.boardAnchors.at(-1)?.label).toBe("T29");
  });

  it("uç: bayrak açıksa okur, istemi ekler, tahta bitince başlığı yazar; yeni komut türü yok", () => {
    const route = read("src/app/api/learning/board/route.ts");
    expect(route).toContain("isFeatureEnabled(service, PREP_BOARD_ANCHORS_FLAG, userId)");
    expect(route).toContain("boardAnchorsHaveContent(anchors) ? { continuity: boardAnchorsBlock(anchors) } : {}");
    expect(route).toContain("after(() => recordBoardAnchor(service, { prepId, userId, unitKey, title }))");
    expect(read("src/app/admin/feature-flags/page.tsx")).toContain('key: "prep_board_anchors"');
    expect(read("src/lib/board/board-anchors.ts")).not.toMatch(/generateJson|openai|ask\(/);
  });
});

describe("tahta kullanımı (U4)", () => {
  afterEach(() => vi.unstubAllGlobals());

  it("0,75 hız var, varsayılan 1", () => {
    expect(BOARD_SPEEDS).toEqual([0.75, 1, 1.25, 1.5]);
    expect(read("src/lib/board/playback.ts")).toContain("options.speed ?? 1");
  });

  it("belgedeki şema açılamazsa boş çerçeve yerine yazı", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => new Response("", { status: 404 })));
    render(<BoardFigure documentId="d1" page={3} />);
    await waitFor(() => expect(screen.getByText(FIGURE_FALLBACK(3))).toBeTruthy());
    render(<BoardFigure documentId={null} page={5} />);
    expect(screen.getByText(FIGURE_FALLBACK(5))).toBeTruthy();
  });

  it("'Hepsini göster' kontrol satırında, menüde değil", () => {
    const player = read("src/components/board/board-player.tsx");
    expect(player).toContain("data-board-show-all");
    expect(player).not.toMatch(/role="menuitem" onClick=\{showAll\}/);
  });
});
