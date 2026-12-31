import { PGlite } from "@electric-sql/pglite";
import { readFileSync } from "node:fs";
import { expect, it } from "vitest";
import { parentTables, startPracticeDb } from "../local/practice-postgres.mjs";

const sql = (name: string) => readFileSync("supabase/migrations/" + name + ".sql", "utf8");
const draft = readFileSync("docs/review/sql/20261231151000_first_materials_ready.sql", "utf8");
const id = (n: number) => "'10000000-0000-4000-8000-" + String(n).padStart(12, "0") + "'";
const a = id(1), b = id(2), prep = id(3), one = id(4), two = id(5), extra = id(6);
const finish = (doc: string, user = a) =>
  "SELECT to_json(finish_pending_materials(" + prep + "," + user + ",ARRAY[" + doc + "::uuid])) AS v;";
const setup = [
  sql("20260924220000_prep_source_documents"),
  sql("20261031130000_prep_pending_materials"),
  "ALTER TABLE documents ADD part_of uuid REFERENCES documents(id);",
  sql("20261120120000_faz6_bildirim_eposta").split("CREATE TABLE IF NOT EXISTS public.email_dispatch_log")[0],
  "CREATE TABLE user_push_tokens(user_id uuid, updated_at timestamptz);",
  sql("20261228231000_education_notice_limit"),
  // Fix the test clock, not the quota. Its real BEFORE INSERT trigger runs on every notice.
  "ALTER TABLE in_app_notifications ALTER created_at SET DEFAULT '2026-12-31 09:00+00';",
  "INSERT INTO auth.users VALUES ("+a+"),("+b+"); INSERT INTO profiles(id) SELECT id FROM auth.users;",
  "INSERT INTO exam_preps(id,user_id,exam_type) VALUES ("+prep+","+a+",'okul');",
  ...[one,two,extra].map(doc => `INSERT INTO documents(id,user_id,file_name,storage_path,mime_type,size_bytes,status,page_count)
    VALUES (${doc},${a},'not.pdf','local','application/pdf',100,'completed',1);
    INSERT INTO exam_prep_topics(exam_prep_id,label,source_refs)
    VALUES (${prep},'Klorofil',jsonb_build_array(jsonb_build_object('documentId',${doc}::uuid,'pages',ARRAY[1])));
    UPDATE exam_preps SET source_document_ids = array_append(source_document_ids,${doc}::uuid);`),
].join("\n");
const queue = (doc: string, initial = true) => `INSERT INTO exam_prep_pending_materials(prep_id,user_id,document_id,initial_batch)
 VALUES (${prep},${a},${doc},${initial});`;
const reset = "TRUNCATE in_app_notifications, exam_prep_pending_materials, user_notification_preferences;";

// No DB URL. Optional native path runs precisely the same assertions plus two
// concurrent SCRAM sessions, on a freshly allocated disposable loopback cluster.
it("K010 · kayıp yanıt, bildirim yazımında kesinti, geri dönüş ve tek çan", async () => {
  const pg = process.env.CP_LOCAL_PG === "1" ? startPracticeDb() : null;
  const mem = pg ? null : new PGlite();
  const exec = async (q: string) => pg ? pg.sql(q) : mem!.exec(q);
  const scalar = async (q: string) => pg ? pg.sql(q) : (await mem!.query<{v:string}>(q)).rows[0]?.v;
  const counts = () => scalar(`SELECT (SELECT count(*) FROM exam_prep_pending_materials)::text || '/' ||
    (SELECT count(*) FROM in_app_notifications) AS v`);
  try {
    if (mem) await exec(parentTables());
    await exec(setup);
    // Old worker dies after the last DELETE. No evidence remains for an empty retry.
    await exec(`INSERT INTO exam_prep_pending_materials(prep_id,user_id,document_id) VALUES (${prep},${a},${one});
      DELETE FROM exam_prep_pending_materials WHERE prep_id=${prep};`);
    expect(await counts()).toBe("0/0");
    // The origin of a pre-existing job cannot be inferred after adding the marker.
    await exec(`INSERT INTO exam_prep_pending_materials(prep_id,user_id,document_id) VALUES (${prep},${a},${extra});`);
    await exec(draft);
    await exec(draft);
    for (const role of ["anon", "authenticated"]) {
      expect(await scalar("SELECT has_function_privilege('" + role +
        "','finish_pending_materials(uuid,uuid,uuid[])','EXECUTE')::text AS v")).toBe("false");
    }
    await exec(finish(extra));
    expect(await counts()).toBe("0/0");
    await exec(finish(one));
    expect(await counts()).toBe("0/0");
    await exec(queue(one) + queue(two) + queue(extra, false) + finish(one) + finish(one));
    expect(await counts()).toBe("2/0");
    expect(String(await scalar(finish(two,b)))).toBe("false");
    await exec(`CREATE FUNCTION simulate_cut() RETURNS trigger LANGUAGE plpgsql AS $$
      BEGIN
        IF EXISTS (SELECT FROM public.exam_prep_pending_materials WHERE document_id=${two}) THEN
          RAISE EXCEPTION 'wrong cut point';
        END IF;
        RAISE EXCEPTION 'cut_after_delete';
      END $$;
      CREATE TRIGGER inject_cut BEFORE INSERT ON in_app_notifications FOR EACH ROW EXECUTE FUNCTION simulate_cut();`);
    await expect(exec(finish(two))).rejects.toThrow("cut_after_delete");
    pg?.restart();
    expect(await counts()).toBe("2/0");
    await exec("DROP TRIGGER inject_cut ON in_app_notifications;");
    if (pg) expect(await pg.competing(finish(two), finish(two))).toBe(true);
    else await exec(finish(two));
    expect(await counts()).toBe("1/1");
    pg?.restart();
    await exec(finish(two) + finish(extra));
    expect(await counts()).toBe("0/1");
    await exec(queue(two) + finish(two));
    expect(await counts()).toBe("0/1");
    expect(await scalar(`SELECT count(*)::text AS v FROM in_app_notifications WHERE user_id=${a}
      AND action_url='/deneme-sinavlari/'||${prep} AND dedupe_key='first_materials_ready:'||${prep}`)).toBe("1");

    // A withdrawal in another session must not turn the last remaining document into a full batch.
    await exec(reset + queue(one) + queue(two));
    const withdraw = "DELETE FROM exam_prep_pending_materials WHERE document_id=" + one + "; SELECT 1;";
    if (pg) await pg.competing(withdraw,finish(two));
    else await exec(withdraw + finish(two));
    expect(await counts()).toBe("0/0");
    await exec(queue(extra,false) + finish(extra));
    expect(await counts()).toBe("0/0");
    for (const stale of [
      "UPDATE documents SET status='failed' WHERE id="+one,
      "UPDATE documents SET deleted_at=now() WHERE id="+one,
      "UPDATE documents SET user_id="+b+" WHERE id="+one,
      "UPDATE exam_preps SET source_document_ids='{}'",
      "UPDATE exam_prep_topics SET source_refs='[]'",
    ]) {
      await exec(`BEGIN; ${queue(one)} ${stale}; DO $$ BEGIN
        PERFORM finish_pending_materials(${prep},${a},ARRAY[${one}::uuid]);
        RAISE EXCEPTION 'invalid receipt';
        EXCEPTION WHEN raise_exception THEN
          IF SQLERRM <> 'pending_attachment_unconfirmed' THEN RAISE; END IF;
        END $$; ROLLBACK;`);
    }
    await exec(reset + queue(one) + "INSERT INTO user_notification_preferences(user_id,in_app_notifications) VALUES ("+a+",false);" + finish(one));
    expect(await counts()).toBe("0/0");
    await exec(reset + queue(one) + "ALTER TABLE in_app_notifications ALTER created_at SET DEFAULT '2026-12-31 21:00+00';" + finish(one));
    expect(await counts()).toBe("0/0");
    await exec(reset + queue(one) + "ALTER TABLE in_app_notifications ALTER created_at SET DEFAULT '2026-12-31 09:00+00';" +
      "INSERT INTO in_app_notifications(user_id,kind,title,body) SELECT "+a+",'study_reminder','test','test' FROM generate_series(1,2);" + finish(one));
    expect(await counts()).toBe("0/2");
    // A windowed source is represented by copies. A missing page is not a finished book.
    await exec(reset + queue(one) + `UPDATE documents SET page_count=2 WHERE id=${one};
      UPDATE documents SET part_of=${one} WHERE id IN (${two},${extra});
      UPDATE exam_preps SET source_document_ids=ARRAY[${two}::uuid,${extra}::uuid];
      INSERT INTO document_pages(document_id,page_number) VALUES (${two},1);`);
    await expect(exec(finish(one))).rejects.toThrow("pending_attachment_unconfirmed");
    expect(await counts()).toBe("1/0");
    await exec("INSERT INTO document_pages(document_id,page_number) VALUES (" + extra + ",2);" + finish(one));
    expect(await counts()).toBe("0/1");
  } finally {
    pg?.close();
    await mem?.close();
  }
});
