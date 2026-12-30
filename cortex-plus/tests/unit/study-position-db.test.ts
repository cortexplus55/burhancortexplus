import { PGlite } from "@electric-sql/pglite";
import { readFileSync } from "node:fs";
import { expect, it } from "vitest";

const migration = (dir: string) => readFileSync("supabase/" + dir + "/20261230172000_study_position.sql","utf8");

it("yalnız doğru sürüm ilerler, silme sonrası gecikmiş ilk yazım çalışmayı geri getirmez, geri alma veri silmez", async () => {
  const db = new PGlite();
  try {
    await db.exec(`CREATE TABLE public.board_lessons (id int PRIMARY KEY);
      CREATE TABLE public.podcasts (id int PRIMARY KEY);
      INSERT INTO board_lessons VALUES (1);
      INSERT INTO podcasts VALUES (1);`);
    await db.exec(migration("migrations"));
    await db.exec(migration("rollback"));
    await db.exec(migration("migrations"));
    for (const table of ["board_lessons","podcasts"]) {
      const save = async (prior: string|null, revision: string, step: number|null) => {
        const position = {revision,snapshot:step===null ? null : {step}};
        const condition = prior===null ? "study_position IS NULL" : "study_position->>'revision'=$2";
        return (await db.query(`UPDATE ${table} SET study_position=$1 WHERE id=1 AND ${condition} RETURNING id`,
          prior===null ? [position] : [position,prior])).rows.length;
      };
      expect(await save(null,"one",1)).toBe(1);
      expect(await Promise.all([save("one","two",2),save("one","late",3)])).toEqual([1,0]);
      await expect(db.exec(migration("rollback"))).rejects.toThrow("study_positions_present");
      await db.exec("ROLLBACK");
      expect((await db.query(`SELECT study_position->'snapshot'->>'step' AS step FROM ${table}`)).rows).toEqual([{step:"2"}]);
      expect(await save("two","removed",null)).toBe(1);
      expect(await save(null,"stale",1)).toBe(0);
      expect(await save("two","stale",2)).toBe(0);
    }
  } finally { await db.close(); }
}, 120_000);
