import { PGlite } from "@electric-sql/pglite";
import { readFileSync } from "node:fs";
import path from "node:path";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";

/*
  Hazırlık Motoru Aşama 3 (12 Aralık 2026): Ders Omurgası ve Öğretim Hafızası, gölge mod. Omurga ünite listesini
  değiştiremez (kod doğrular), terim sahipliği kodla çıkar, çapa örnek belgeden değilse "general" sayılır, hafıza yalnız
  ünitenin sahip olduğu terimleri yazar. Göç gerçek PostgreSQL'de (PGlite): öğrenci yalnız kendi satırını okur, yazamaz.
*/

vi.mock("server-only", () => ({}));

import {
  applyStationToMemory,
  buildSpine,
  emptyTeachingMemory,
  lastSentence,
  ownershipFromDefinitions,
  SPINE_SYSTEM,
  spineUserPrompt,
  type SpineInput,
} from "@/lib/learning/spine/spine";
import { SOURCE_NUMBER_PRIORITY } from "@/lib/learning/teaching-rubric";
import { PREP_JOB_KINDS } from "@/lib/learning/prep-jobs-core";

const ROOT = path.resolve(__dirname, "../..");
const MIGRATION = readFileSync(path.join(ROOT, "supabase/migrations/20261212140000_prep_spine.sql"), "utf8");

const INPUT: SpineInput = {
  prepId: "p1",
  units: [
    { unitKey: "u1", title: "Hücre", subtopics: ["Zar"], pageRange: [1, 4], excerpts: ["Hücre zarı seçici geçirgendir; 7 nm kalınlıktadır."] },
    { unitKey: "u2", title: "Mitoz", subtopics: [], pageRange: [5, 9], excerpts: ["Mitoz dört evreden oluşur."] },
    { unitKey: "u3", title: "Mayoz", subtopics: [], pageRange: [10, 14], excerpts: [] },
  ],
  objectives: ["Hücre bölünmesini açıklar"],
  keyDefinitions: [
    { term: "Seçici geçirgenlik", definition: "Zarın bazı maddeleri geçirmesi", pageNumbers: [2] },
    { term: "Profaz", definition: "Mitozun ilk evresi", pageNumbers: [6] },
    { term: "Krossing-over", definition: "Parça değişimi", pageNumbers: [40] },
  ],
  misconceptions: [],
  sourceRules: ["Avogadro sayısı 6×10²³ alınacak."],
};

const MODEL = {
  coreThesis: "Hücre yapısı bölünmenin kurallarını belirler.",
  units: [
    { unitKey: "u1", goal: "Zarın görevini anlarsın.", bridgeOut: "Zar sağlamsa hücre bölünebilir.", anchorExample: { title: "Zar örneği", setup: "Zar 7 nm kalınlıktadır.", source: "document" } },
    { unitKey: "u2", goal: "Mitozu sıralarsın.", bridgeIn: "Zardan bölünmeye geçiyoruz.", bridgeOut: "Mayoz farklıdır.", anchorExample: { title: "Soğan kökü", setup: "Kökte 40 hücre sayılır.", source: "document" } },
    { unitKey: "u3", goal: "Mayozu karşılaştırırsın.", bridgeIn: "Mitozdan sonra mayoz." },
  ],
  extraOwnership: [
    { term: "Krossing-over", unitKey: "u3" },
    { term: "Profaz", unitKey: "u3" },
    { term: "Uydurma terim", unitKey: "u2" },
  ],
};

describe("omurga (saf)", () => {
  it("terim sahipliği kodla: sayfası ünite aralığına düşen ilk üniteye; düşmeyen boşta", () => {
    const { owned, free } = ownershipFromDefinitions(INPUT.units, INPUT.keyDefinitions);
    expect(owned.map((o) => [o.term, o.ownerUnitKey, o.origin])).toEqual([
      ["Seçici geçirgenlik", "u1", "definition"],
      ["Profaz", "u2", "definition"],
    ]);
    expect(free).toEqual(["Krossing-over"]);
  });

  it("geçerli çıktıdan omurga; model yalnız boştaki terimi sahiplenir; belgede olmayan sayılı çapa 'general'", () => {
    const spine = buildSpine(INPUT, MODEL)!;
    expect(spine.units.map((u) => u.unitKey)).toEqual(["u1", "u2", "u3"]);
    expect(spine.conceptOwnership).toEqual([
      expect.objectContaining({ term: "Seçici geçirgenlik", ownerUnitKey: "u1", origin: "definition" }),
      expect.objectContaining({ term: "Profaz", ownerUnitKey: "u2", origin: "definition" }),
      expect.objectContaining({ term: "Krossing-over", ownerUnitKey: "u3", origin: "model" }),
    ]);
    expect(spine.units[0].anchorExample?.source).toBe("document");
    expect(spine.units[1].anchorExample?.source).toBe("general");
    // İlk ünitede bridgeIn, son ünitede bridgeOut yok.
    expect(spine.units[0].bridgeIn).toBeUndefined();
    expect(spine.units[2].bridgeOut).toBeUndefined();
    expect(spine.sourceRules).toEqual(INPUT.sourceRules);
  });

  it("ünite eklemek, çıkarmak, sırayı değiştirmek ya da bozuk şema reddedilir", () => {
    expect(buildSpine(INPUT, { ...MODEL, units: [...MODEL.units].reverse() })).toBeNull();
    expect(buildSpine(INPUT, { ...MODEL, units: MODEL.units.slice(0, 2) })).toBeNull();
    expect(buildSpine(INPUT, { ...MODEL, units: [...MODEL.units, { unitKey: "u4", goal: "Yeni ünite olmaz." }] })).toBeNull();
    expect(buildSpine(INPUT, { coreThesis: "x" })).toBeNull();
  });

  it("istem: hocanın kuralı ve notun kuralları her zaman; belgenin tamamı değil alıntı", () => {
    expect(SPINE_SYSTEM).toContain(SOURCE_NUMBER_PRIORITY);
    const prompt = spineUserPrompt(INPUT, ["Krossing-over"]);
    expect(prompt).toContain("NOTUN ÖZEL KURALLARI");
    expect(prompt).toContain("Avogadro sayısı 6×10²³ alınacak.");
    expect(prompt).toContain("unitKey=u2");
    expect(prompt).toContain("BOŞTA KALAN TERİMLER: Krossing-over");
  });

  it("hafıza yalnız ünitenin sahip olduğu ve istasyonda geçen terimleri yazar; tekrar etmez; son cümle", () => {
    const spine = buildSpine(INPUT, MODEL)!;
    const at = "2026-12-12T10:00:00.000Z";
    const text = "Hücre zarı seçici geçirgenlik gösterir. Profaz da anılır ama u1'in terimi değil. Zar her şeyi geçirmez.";
    let memory = applyStationToMemory(emptyTeachingMemory("p1"), spine, { unitKey: "u1", text, closingLine: lastSentence(text), at });
    expect(memory.taughtConcepts).toEqual([{ term: "Seçici geçirgenlik", unitKey: "u1", at }]);
    expect(memory.usedExamples).toEqual([{ title: "Zar örneği", unitKey: "u1" }]);
    expect(memory.lastClosingLine?.text).toBe("Zar her şeyi geçirmez.");
    memory = applyStationToMemory(memory, spine, { unitKey: "u1", text, at });
    expect(memory.taughtConcepts).toHaveLength(1);
    expect(memory.usedExamples).toHaveLength(1);
  });

  it("kuyrukta omurga işi tanınır", () => {
    expect(PREP_JOB_KINDS).toContain("spine_build");
  });
});

describe("göç: prep_lesson_spine ve prep_teaching_memory (gerçek PostgreSQL)", () => {
  const db = new PGlite();
  const OWNER = "11111111-1111-4111-8111-111111111111";
  const OTHER = "33333333-3333-4333-8333-333333333333";
  const PREP = "22222222-2222-4222-8222-222222222222";

  beforeAll(async () => {
    await db.exec(`CREATE ROLE anon; CREATE ROLE authenticated; CREATE ROLE service_role;
      CREATE SCHEMA auth; CREATE TABLE auth.users (id uuid PRIMARY KEY);
      CREATE FUNCTION auth.uid() RETURNS uuid LANGUAGE sql STABLE AS $$ SELECT nullif(current_setting('test.uid', true), '')::uuid $$;
      GRANT USAGE ON SCHEMA auth TO authenticated; GRANT EXECUTE ON FUNCTION auth.uid() TO authenticated;
      CREATE TABLE public.exam_preps (id uuid PRIMARY KEY);
      GRANT USAGE ON SCHEMA public TO authenticated;`);
    await db.query("INSERT INTO auth.users (id) VALUES ($1), ($2)", [OWNER, OTHER]);
    await db.query("INSERT INTO public.exam_preps (id) VALUES ($1)", [PREP]);
    await db.exec(MIGRATION);
    await db.exec(MIGRATION);
    await db.query("INSERT INTO public.prep_lesson_spine (prep_id, user_id, status, spine) VALUES ($1, $2, 'ready', '{}'::jsonb)", [PREP, OWNER]);
    await db.query("INSERT INTO public.prep_teaching_memory (prep_id, user_id) VALUES ($1, $2)", [PREP, OWNER]);
  });
  afterAll(() => db.close());

  it("öğrenci yalnız kendi satırını okur, yazamaz; başkası göremez", async () => {
    await db.exec(`SET test.uid = '${OWNER}'; SET ROLE authenticated;`);
    expect((await db.query("SELECT prep_id FROM public.prep_lesson_spine")).rows).toHaveLength(1);
    expect((await db.query("SELECT prep_id FROM public.prep_teaching_memory")).rows).toHaveLength(1);
    await expect(db.query("UPDATE public.prep_lesson_spine SET status = 'failed'")).rejects.toThrow();
    await expect(db.query("INSERT INTO public.prep_teaching_memory (prep_id, user_id) VALUES ($1, $2)", [PREP, OWNER])).rejects.toThrow();
    await db.exec(`RESET ROLE; SET test.uid = '${OTHER}'; SET ROLE authenticated;`);
    expect((await db.query("SELECT prep_id FROM public.prep_lesson_spine")).rows).toHaveLength(0);
    await db.exec("RESET ROLE");
  });

  it("hazırlık silinince ikisi de gider; göç yalnız ekler", async () => {
    await db.query("DELETE FROM public.exam_preps WHERE id = $1", [PREP]);
    expect((await db.query("SELECT 1 FROM public.prep_lesson_spine")).rows).toHaveLength(0);
    expect((await db.query("SELECT 1 FROM public.prep_teaching_memory")).rows).toHaveLength(0);
    expect(MIGRATION.replace(/--.*$/gm, "")).not.toMatch(/\bDROP\b|\bDELETE\s+FROM\b|ALTER TABLE public\.(?!prep_)/i);
  });
});

describe("sunucu tarafı (sahte istemci)", () => {
  function fake(tables: Record<string, { data?: unknown; error?: unknown }>) {
    const writes: Array<{ table: string; row: unknown }> = [];
    const service = {
      from(table: string) {
        const result = tables[table] ?? { data: null, error: null };
        const chain: Record<string, unknown> = {};
        for (const name of ["select", "eq", "order", "in", "limit"]) chain[name] = () => chain;
        chain.maybeSingle = async () => result;
        chain.then = (resolve: (value: unknown) => void) => resolve(result);
        chain.upsert = async (row: unknown) => {
          writes.push({ table, row });
          return { error: null };
        };
        return chain;
      },
    };
    return { service, writes };
  }

  it("hafıza: omurga hazır değilse ya da tablo yoksa hiçbir şey yazmaz; hazırsa ünitenin terimini yazar", async () => {
    const { recordStationMemory } = await import("@/lib/learning/spine/teaching-memory");
    const notReady = fake({ prep_lesson_spine: { data: { status: "pending", spine: null } } });
    expect(await recordStationMemory(notReady.service as never, { prepId: "p1", userId: "u", unitKey: "u1", kind: "lesson", payload: {} })).toBe("skipped");
    const missing = fake({ prep_lesson_spine: { error: { code: "42P01", message: "does not exist" } } });
    expect(await recordStationMemory(missing.service as never, { prepId: "p1", userId: "u", unitKey: "u1", kind: "lesson", payload: {} })).toBe("skipped");
    const spine = buildSpine(INPUT, MODEL);
    const ready = fake({ prep_lesson_spine: { data: { status: "ready", spine } }, prep_teaching_memory: { data: null } });
    const result = await recordStationMemory(ready.service as never, {
      prepId: "p1",
      userId: "u",
      unitKey: "u1",
      kind: "lesson",
      payload: { screens: [{ text: "Seçici geçirgenlik zarın özelliğidir. Ders burada biter." }] },
      at: "2026-12-12T10:00:00.000Z",
    });
    expect(result).toBe("written");
    const written = ready.writes[0].row as { memory: { taughtConcepts: Array<{ term: string }>; lastClosingLine?: { text: string } } };
    expect(written.memory.taughtConcepts.map((c) => c.term)).toEqual(["Seçici geçirgenlik"]);
    expect(written.memory.lastClosingLine?.text).toBe("Ders burada biter.");
  });
});
