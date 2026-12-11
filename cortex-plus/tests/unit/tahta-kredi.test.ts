import { PGlite } from "@electric-sql/pglite";
import { readFileSync } from "fs";
import { afterAll, describe, expect, it } from "vitest";
import { BOARD_ACTION_CODE, boardCredits } from "@/lib/board/copy";
import { ACTION_FEATURE, CREDIT_COSTS, FEATURE_LABELS, actionCreditCost, creditCostTable } from "@/lib/credits/config";
import { CREDIT_PRICE_TABLE } from "@/lib/credits/price-table";

/**
 * "Tahtada anlat" kendi kredi satırıyla (11 Aralık 2026, ürün sahibinin kararı): ders + Canlı Defter'in eylem kodunu
 * (`STUDY_PLAN_GENERATE`) paylaşmaz; "Hangi özellik kaç kredi?" tablosunda ayrı satır, yönetim aynasında ayrı satır.
 */
const read = (path: string) => readFileSync(path, "utf8");
const MIGRATION = "supabase/migrations/20261211180000_tahta_kredi.sql";

describe("tahta kredisi: kendi anahtarı", () => {
  it("eylem kodu ders ile paylaşılmaz; 5 Kredi config.ts'ten", () => {
    expect(BOARD_ACTION_CODE).toBe("BOARD_LESSON_GENERATE");
    expect(ACTION_FEATURE.BOARD_LESSON_GENERATE).toBe("board_lesson");
    expect(CREDIT_COSTS.board_lesson).toBe(5);
    expect(actionCreditCost("BOARD_LESSON_GENERATE")).toBe(5);
    expect(boardCredits()).toBe(CREDIT_COSTS.board_lesson);
    expect(CREDIT_PRICE_TABLE.BOARD_LESSON_GENERATE.credits).toBe(5);
    expect(ACTION_FEATURE.STUDY_PLAN_GENERATE).toBe("lesson");
  });

  it("\"Hangi özellik kaç kredi?\" tablosunda dersten ayrı satır", () => {
    const rows = creditCostTable();
    const board = rows.find((row) => row.key === "board_lesson");
    expect(board).toEqual({ key: "board_lesson", label: "Tahtada anlat", credits: "5 Kredi" });
    expect(FEATURE_LABELS.board_lesson).toBe("Tahtada anlat");
    const keys = rows.map((row) => row.key);
    expect(keys.indexOf("board_lesson")).toBe(keys.indexOf("lesson") + 1);
  });

  it("göç yalnız ekler", () => {
    const sql = read(MIGRATION);
    expect(sql).toContain("('BOARD_LESSON_GENERATE', 5,");
    expect(sql).toContain("ON CONFLICT (action_code) DO NOTHING");
    expect(sql).not.toMatch(/^\s*(DROP|DELETE|UPDATE|TRUNCATE|ALTER)\b/im);
  });

  const db = new PGlite();
  afterAll(() => db.close());

  it("göç PGlite'ta: ayna satırı config.ts ile aynı, ikinci çalıştırma bir şey değiştirmez", async () => {
    const init = read("supabase/migrations/20250825120000_init.sql");
    const table = init.slice(init.indexOf("CREATE TABLE public.credit_rules"), init.indexOf("CREATE TABLE public.credit_ledger"));
    await db.exec(table);
    await db.exec(read(MIGRATION));
    await db.exec("UPDATE public.credit_rules SET description = 'elle' WHERE action_code = 'BOARD_LESSON_GENERATE'");
    await db.exec(read(MIGRATION));
    const rows = await db.query<{ action_code: string; credit_cost: number; active: boolean; description: string }>(
      "SELECT action_code, credit_cost, active, description FROM public.credit_rules",
    );
    expect(rows.rows).toHaveLength(1);
    expect(rows.rows[0]).toMatchObject({
      action_code: BOARD_ACTION_CODE,
      credit_cost: actionCreditCost(BOARD_ACTION_CODE),
      active: true,
      description: "elle",
    });
  });
});
