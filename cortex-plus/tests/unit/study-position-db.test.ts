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

it("izole geri yükleme genel okuma iznini özel tahta tablosuna taşımaz", async () => {
  const db = new PGlite();
  try {
    await db.exec(`CREATE ROLE anon;
      CREATE ROLE authenticated;
      CREATE ROLE service_role;
      CREATE TABLE public.board_lessons (id int PRIMARY KEY);
      CREATE TABLE public.podcasts (id int PRIMARY KEY);`);
    const rehearsal = readFileSync("scripts/geri-yukleme-provasi.sh","utf8");
    const grants = rehearsal.match(/GRANT SELECT ON ALL TABLES IN SCHEMA public TO anon, authenticated;[\s\S]*?GRANT ALL ON ALL TABLES IN SCHEMA public TO service_role;/);
    expect(grants).not.toBeNull();
    await db.exec(grants![0]);
    await db.exec(migration("migrations"));
    const privileges = await db.query(`SELECT
      has_table_privilege('anon','public.board_lessons','SELECT') AS visitor,
      has_table_privilege('authenticated','public.board_lessons','SELECT') AS student,
      has_table_privilege('service_role','public.board_lessons','SELECT') AS service`);
    expect(privileges.rows).toEqual([{visitor:false,student:false,service:true}]);
  } finally { await db.close(); }
}, 120_000);

it("9.4 · sınav yayını için boş göç geri alınır, bir hesap kaydettiyse konum silinmez", async()=>{
  const db=new PGlite();
  const run=(folder:string)=>db.exec(readFileSync("supabase/"+folder+"/20261230183100_prep_podcast_position.sql","utf8"));
  try {
    await db.exec("create table exam_prep_podcasts(id int primary key);insert into exam_prep_podcasts values(1)");
    await run("migrations");
    expect((await db.query("select study_position from exam_prep_podcasts")).rows).toEqual([{study_position:null}]);
    await run("rollback");
    await run("migrations");
    await db.exec(`update exam_prep_podcasts set study_position='{"revision":"A","snapshot":{"step":1,"offsetMs":7123}}'`);
    await expect(run("rollback")).rejects.toThrow("study_positions_present");
    await db.exec("rollback");
    expect((await db.query("select study_position#>>'{snapshot,offsetMs}' as ms from exam_prep_podcasts")).rows).toEqual([{ms:"7123"}]);
  } finally { await db.close(); }
},30000);
