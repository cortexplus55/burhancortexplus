// İzole PGlite bağlantısı. Dışarıya ağ isteği yok. Kimlik, konuşma ve model yanıtları örnektir.
// Üretim rotası, kalite kuralları, ücret servisi ve SQL işlevleri uygulamadan gelir.
import type { PGlite } from "@electric-sql/pglite";
import { readFileSync } from "node:fs";
import { expect, vi } from "vitest";
import { CREDIT_COSTS } from "@/lib/credits/config";
import { explanationDeckMessage } from "@/lib/tutor/deck-intent";
import { runVoiceTurn, type VoiceTurnDeps } from "@/lib/tutor/realtime/voice-turn";
import type { VoiceTurnEvent } from "@/lib/tutor/realtime/config";
import { buildVoiceInstructions } from "@/lib/tutor/realtime-instructions";
import type { AskJson } from "@/lib/learning/teacher-engine-run";

const student = "ed000000-0000-4000-a000-000000000015";
const topic = "Üslü sayılar";
const cards = [
  ["İşlemin sonucu kaçtır?", "2 + 3 = 8"], // Yanlış anahtar atılmalı.
  ["Sıfırdan farklı bir sayının sıfırıncı kuvveti kaçtır?", "Sonuç her zaman birdir."],
  ["Tabanları eşit iki kuvvet çarpılırken üsler nasıl değişir?", "Taban korunur ve üsler toplanır."],
  ["Negatif bir üs nasıl pozitife çevrilir?", "Sıfır olmayan tabanın çarpma işlemine göre tersi alınır."],
  ["Bir kuvvetin tekrar kuvveti alındığında hangi işlem uygulanır?", "İç ve dış üsler çarpılır."],
  ["Negatif bir tam sayının çift kuvvetinin işareti nedir?", "Çarpanlar çiftler halinde pozitif sonuç verir."],
  ["Onun üçüncü kuvveti kaçtır?", "On çarpı on çarpı on bin eder."],
].map(([front, back]) => ({ front, back, difficulty: "medium" }));

type Row = Record<string, unknown>;
function table(db: PGlite, name: string) {
  if (!["flashcard_sets", "flashcards", "credit_reservations", "documents", "document_pages", "mistake_entries"].includes(name)) throw new Error(name);
  const column = (field: string) => {
    if (!/^[a-z_]+$/.test(field)) throw new Error(field);
    return field;
  };
  const filters: string[] = [];
  const values: unknown[] = [];
  let order = "", range = "";
  let add: Row[] | undefined;
  let remove = false;
  const bind = (value: unknown) => "$" + values.push(value);
  async function execute() {
    const where = filters.length ? " WHERE " + filters.join(" AND ") : "";
    let sql = "SELECT * FROM " + name + where + order + range;
    if (add) {
      const fields = Object.keys(add[0]).map(column);
      const rows = add.map(row => "(" + fields.map(key => bind(row[key])).join(",") + ")");
      sql = "INSERT INTO " + name + " (" + fields.join(",") + ") VALUES " + rows.join(",") + " RETURNING *";
    } else if (remove && where) {
      sql = "DELETE FROM " + name + where;
    }
    const result = await db.query<Row>(sql, values);
    return { data: result.rows, error: null };
  }
  const builder = {
    select() { return builder; },
    eq(key: string, val: unknown) { filters.push(column(key) + "=" + bind(val)); return builder; },
    is(key: string, val: null) { expect(val).toBeNull(); filters.push(column(key) + " IS NULL"); return builder; },
    in(key: string, options: unknown[]) {
      filters.push(column(key) + " IN (" + options.map(bind).join(",") + ")");
      return builder;
    },
    range(first: number, last: number) {
      range = " LIMIT " + bind(last - first + 1) + " OFFSET " + bind(first);
      return builder;
    },
    insert(data: Row[] | Row) { add = Array.isArray(data) ? data : [data]; return builder; },
    delete() { remove = true; return builder; },
    order(key: string, options?: { ascending?: boolean }) {
      order += (order ? ", " : " ORDER BY ") + column(key) + (options?.ascending === false ? " DESC" : " ASC");
      return builder;
    },
    async maybeSingle() {
      const { data } = await execute();
      if (data.length > 1) throw new Error("duplicate");
      return { data: data[0] ?? null, error: null };
    },
    then(resolve: (value: Awaited<ReturnType<typeof execute>>) => void, reject: (error: unknown) => void) {
      return execute().then(resolve, reject);
    },
  };
  return builder;
}

async function voiceRequest(documentId?: string, notebook = false, combined = "Daha basit anlat ve bu konudan bana beş kart oluştur.") {
  const text = notebook ? "Yanlış yaptığım konulardan beş kart oluştur." : documentId ? "Bu PDF’den beş kart hazırla." : combined;
  const events: VoiceTurnEvent[] = [];
  const deps: VoiceTurnDeps = {
    now: () => 0, log() {}, usage() {}, ttsModel: "fixture",
    stt: async () => ({ text, uncertain: [], model: "fixture", fallback: false, seconds: 2 }),
    searchWeb: async () => null, searchDocuments: async () => [], filler: async () => null,
    llm: async ({ onEvent }) => { onEvent({ type: "text", text: "İkinin üçüncü kuvvetinde üç tane ikiyi çarparız." }); },
    tts: async ({ text }) => ({ chars: text.length, audio: Buffer.from([0, 1]) }),
  };
  await runVoiceTurn({
    kind: "speech", audioParts: [new File(["test"], "input.wav")], priorText: [],
    ...(documentId ? { source: { mode: "only" as const, documentIds: [documentId], documentNames: { [documentId]: "Alistirma.pdf" } } } : {}),
    greeting: "", history: [{ role: "user", text: documentId || notebook ? "Eski konu: Hücre bölünmesi" : topic }], seedHistory: [], imageDataUrl: null, speed: 1,
    voice: "marin", instructions: buildVoiceInstructions({ prep: null }), deckOperationId: crypto.randomUUID(),
  }, deps, event => events.push(event), new AbortController().signal);
  const offers = events.filter(e => e.t === "deck_request");
  expect(offers).toHaveLength(1);
  expect(events.findIndex(e => e.t === "audio")).toBeGreaterThan(-1);
  if (notebook) {
    expect(offers[0].request).toMatchObject({ history: [], message: text });
    return offers[0].request;
  }
  if (documentId) {
    expect(offers[0].request).toMatchObject({ documentId, history: [], message: text });
    return offers[0].request;
  }
  expect(events.indexOf(offers[0])).toBeGreaterThan(events.findIndex(e => e.t === "audio"));
  expect(offers[0].request.message).toBe(text);
  return { ...offers[0].request, message: explanationDeckMessage(text) };
}

export async function checkBilgeTask(db: PGlite) {
  const init = readFileSync("supabase/migrations/20250825120000_init.sql", "utf8");
  await db.exec(init.slice(init.indexOf("CREATE TABLE public.flashcard_sets"), init.indexOf("CREATE TABLE public.flashcard_reviews")));
  await db.query("INSERT INTO profiles(id) VALUES ($1)", [student]);
  await db.query("SELECT grant_topup_credits($1, 12, 'bilge:topup', '{}'::jsonb)", [student]);
  const balance = async () => (await db.query<{ n: number }>(
    "SELECT bonus_topup_credits AS n FROM credit_wallets WHERE user_id=$1", [student])).rows[0].n;
  const service = {
    from: (name: string) => table(db, name),
    async rpc(name: string, args: Row) {
      const params: Record<string, string[]> = {
        credit_reserve_amount: ["p_user_id", "p_action_code", "p_amount", "p_idempotency_key", "p_metadata"],
        credit_claim_operation: ["p_reservation_id", "p_token"], credit_refund: ["p_reservation_id"], credit_commit: ["p_reservation_id"],
      };
      const keys = params[name];
      if (!keys) throw new Error(name);
      const query = "SELECT " + name + "(" + keys.map((_, index) => "$" + (index + 1)).join(",") + ") AS data";
      const res = await db.query<Row>(query, keys.map(key => args[key]));
      return { data: res.rows[0].data, error: null };
    },
  };
  vi.doMock("@/lib/auth/session-context", () => ({ invalidateSessionUserContext: async () => {} }));
  vi.doMock("@/lib/abuse/fail-closed", () => ({ failClosedBlocks: async () => false }));
  vi.doMock("@/lib/billing/spend-breaker", () => ({ spendBreakerBlocks: async () => false, SPEND_CAP_CODE: "limit" }));
  vi.doMock("@/lib/billing/photo-abuse-guard", () => ({ photoAbuseBlocked: async () => false, PHOTO_ABUSE_CODE: "limit" }));
  vi.doMock("@/lib/credits/free-plan", () => ({ freePlanLocks: async () => false }));
  vi.doMock("@/lib/credits/tariff", () => ({ creditTariff: async () => "v1", HOURLY_LIMIT_CODE: "limit" }));
  vi.doMock("@/lib/api/guards", () => ({
    withUser: async () => ({ ok: true, ctx: { userId: student, service } }),
    errorResponse: (status: number, code: string) => Response.json({ code }, { status }),
  }));
  vi.doMock("@/lib/ai/moderation", () => ({ moderate: async () => ({ action: "allow" }) }));
  const prompts: string[] = [];
  let calls = 0;
  let fail = false;
  vi.doMock("@/lib/learning/teacher-engine-run", () => ({
    runWithTeacherModel: async (_service: unknown, options: { work: (ask: AskJson, now: number) => Promise<{ ok: boolean }> }) => {
      calls++;
      const result = await options.work(async (_system, user) => {
        prompts.push(user);
        return { cards: fail ? [cards[0]] : cards };
      }, Date.now());
      return result.ok ? result : { ok: false, error: "generation_failed", status: 503 };
    },
  }));
  const { POST } = await import("@/app/api/tutor/study-deck/route");
  const send = (body: object) => POST(new Request("http://localhost/api/tutor/study-deck", {
    method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body),
  }));
  // İlk teklif iptal edildi. Yeni sözün adedi, ücreti ve işlem kimliği bağımsız.
  const cancelled = await voiceRequest();
  const offer = await voiceRequest(undefined, false, "Bunu anlamadım, bir de beş kart hazırla");
  expect(offer.operationId).not.toBe(cancelled.operationId);
  expect(offer.message).toBe("beş kart hazırla");
  const request = { ...offer, approvedCredits: CREDIT_COSTS.flashcards };
  expect((await send({ ...request, approvedCredits: CREDIT_COSTS.flashcards + 1 })).status).toBe(409);
  expect(await balance()).toBe(12);
  expect(calls).toBe(0);
  const response = await send(request);
  const body = await response.json();
  expect(body).toMatchObject({ topic, kind: "flashcards", credits: CREDIT_COSTS.flashcards });
  const saved = await db.query("SELECT front_text AS front, back_text AS back FROM flashcards WHERE set_id=$1 ORDER BY sort_order", [body.setId]);
  expect(saved.rows).toHaveLength(5);
  expect(saved.rows).toEqual(body.cards);
  expect(new Set(body.cards.map((card: Row) => card.front)).size).toBe(5);
  expect(JSON.stringify(saved.rows)).not.toContain("2 + 3 = 8");
  const retry = await send(request);
  expect(await retry.json()).toEqual({ ...body, credits: 0 });
  expect((await send({ ...request, message: "Bu konudan altı kart hazırla" })).status).toBe(409);
  expect(calls).toBe(1);
  const remaining = 12 - CREDIT_COSTS.flashcards;
  expect(await balance()).toBe(remaining);
  fail = true;
  expect((await send({ ...request, operationId: crypto.randomUUID() })).status).toBe(503);
  expect(await balance()).toBe(remaining);
  expect((await db.query("SELECT id FROM flashcard_sets WHERE user_id=$1", [student])).rows).toEqual([{ id: body.setId }]);
  expect((await db.query("SELECT status FROM credit_reservations WHERE user_id=$1 ORDER BY status", [student])).rows)
    .toEqual([{ status: "committed" }, { status: "refunded" }]);

  // Gerçek dosyayı üretim okuyucusuyla aç ve aynı SQL bağlantısında ikinci
  // yoldan çalış. Yükleme servisi ve dış model bu deneyin kapsamı dışındadır.
  const { PDFDocument } = await import("pdf-lib");
  const { extractText } = await import("@/lib/documents/extract-text");
  const file = await PDFDocument.create();
  for (const group of [
    ["Ornek 314: Sifir olmayan bir sayinin sifirinci kuvveti birdir.",
      "Ayni tabanli kuvvetler carpilirken usler toplanir.",
      "Negatif uslu ifadede tabanin carpma islemine gore tersi alinir."],
    ["Ornek 628: Kuvvetin kuvveti alinirken usler carpilir.",
      "Negatif bir tam sayinin cift kuvveti pozitiftir.",
      "Onun ucuncu kuvveti bin eder."],
  ]) {
    const page = file.addPage();
    group.forEach((line, i) => page.drawText(line, { x: 35, y: 600 - i * 26, size: 12 }));
  }
  const bytes = Buffer.from(await file.save());
  const { pages } = await extractText(bytes, "application/pdf");
  expect(pages).toHaveLength(2);
  expect(pages[0]).toContain("Ornek 314");
  expect(pages[1]).toContain("Ornek 628");
  const meta = readFileSync("supabase/migrations/20260908152147_pdf_learning_v2.sql", "utf8");
  const links = readFileSync("supabase/migrations/20260924070000_generation_sources.sql", "utf8");
  const definition = (sql: string, start: string) => sql.slice(sql.indexOf(start), sql.indexOf(";", sql.indexOf(start)) + 1);
  await db.exec(init.slice(init.indexOf("CREATE TABLE public.documents ("), init.indexOf("CREATE TABLE public.document_chunks (")));
  await db.exec(definition(meta, "ALTER TABLE public.document_pages"));
  await db.exec(definition(links, "ALTER TABLE public.flashcard_sets"));
  const id = crypto.randomUUID();
  await db.query(`INSERT INTO documents (id, user_id, file_name, storage_path, mime_type, size_bytes, status, page_count)
    VALUES ($1, $2, 'Alistirma.pdf', 'local-only', 'application/pdf', $3, 'completed', 2)`, [id, student, bytes.length]);
  for (const [i, page] of pages.entries()) {
    await db.query("INSERT INTO document_pages (document_id, page_number, text_content) VALUES ($1,$2,$3)", [id, i + 1, page]);
  }
  fail = false;
  const pdfRequest = await voiceRequest(id);
  const before = calls;
  prompts.length = 0;
  expect((await send({ ...pdfRequest, documentId: crypto.randomUUID() })).status).toBe(409);
  expect(calls).toBe(before);
  expect(await balance()).toBe(remaining);
  const pdfResponse = await send(pdfRequest);
  expect(pdfResponse.status).toBe(200);
  const pdfCards = await pdfResponse.json();
  expect(pdfCards.cards).toHaveLength(5);
  expect(prompts[0]).toContain("Ornek 314");
  expect(prompts[0]).toContain("Ornek 628");
  expect(prompts.join(" ")).not.toMatch(/Hücre bölünmesi|Alistirma[.]pdf/);
  const rows = await db.query(`SELECT front_text AS front, back_text AS back FROM flashcards c JOIN flashcard_sets s
    ON s.id=c.set_id WHERE s.id=$1 AND s.user_id=$2 AND s.document_id=$3 ORDER BY c.sort_order`,
    [pdfCards.setId, student, id]);
  expect(rows.rows).toEqual(pdfCards.cards);
  expect(await (await send(pdfRequest)).json()).toEqual({ ...pdfCards, credits: 0 });
  expect(calls).toBe(before + 1);
  expect(await balance()).toBe(remaining - CREDIT_COSTS.flashcards);

  // Öğrenilmiş, başka hesaba ait, etiketsiz veya güvenilmez konuya geçiş yok.
  const notebook = readFileSync("supabase/migrations/20260905120000_mistake_notebook.sql", "utf8");
  await db.exec(definition(notebook, "CREATE TABLE public.mistake_entries"));
  const other = crypto.randomUUID();
  await db.query("INSERT INTO profiles(id) VALUES ($1)", [other]);
  const mistake = (owner: string, label: string | null, done: boolean, errors = 1) => db.query(
    `INSERT INTO mistake_entries(user_id,source,source_question_id,topic_label,question_text,mastered_at,wrong_count)
     VALUES ($1,'quiz',gen_random_uuid(),$2,'Kişisel soru metni',CASE WHEN $3 THEN now() ELSE NULL END,$4)`,
    [owner, label, done, errors]);
  await mistake(other, "Başkasının konusu", false);
  await mistake(student, "Öğrenilmiş konu", true);
  await mistake(student, null, false);
  await mistake(student, "deneme@example.com", false);
  const noteRequest = await voiceRequest(undefined, true);
  const noteBalance = await balance();
  const noteCalls = calls;
  const empty = await send(noteRequest);
  expect(empty.status).toBe(422);
  expect(await empty.json()).toMatchObject({ code: "deck_mistakes_empty" });
  expect(await balance()).toBe(noteBalance);
  expect(calls).toBe(noteCalls);
  // Eşit zaman damgasında UUID sırasına güvenme. En sık yanlış yapılan
  // başlık öne geçmeli ve büyük harfli eski kayıtla tek başlığa inmelidir.
  await mistake(student, "ÜSLÜ SAYILAR", false);
  await mistake(student, topic, false, 2);
  prompts.length = 0;
  const actual = await send({ ...noteRequest, history: [{ role: "user", text: "Hücre bölünmesi" }] });
  expect(actual.status).toBe(200);
  const deck = await actual.json();
  expect(deck.cards).toHaveLength(5);
  expect(deck.credits).toBe(CREDIT_COSTS.flashcards);
  expect(prompts[0]).toContain(JSON.stringify([topic]));
  expect(prompts.join(" ")).not.toMatch(/Kişisel|Başkasının|Hücre|Öğrenilmiş|example.com|ÜSLÜ SAYILAR/);
  expect((await db.query("SELECT id FROM flashcards WHERE set_id=$1", [deck.setId])).rows).toHaveLength(5);
  await db.query("UPDATE mistake_entries SET mastered_at=now() WHERE user_id=$1", [student]);
  expect(await (await send(noteRequest)).json()).toEqual({ ...deck, credits: 0 });
  expect((await send({ ...noteRequest, operationId: crypto.randomUUID() })).status).toBe(422);
  expect(await balance()).toBe(noteBalance - CREDIT_COSTS.flashcards);
  expect(calls).toBe(noteCalls + 1);

  // K086 ve 6.8. İki gerçek PDF dosyasından her sayfayı oku. Önceki destede
  // sayfa başına bir kart ve farklı tekrar aralıkları var. Tam satırları karşılaştır.
  await db.exec(definition(init, "CREATE TABLE public.flashcard_reviews"));
  // Gerçek kart takvimi "studio:<deste>:<kart>" anahtarını kullanıyor.
  // Eski flashcard_id ve yeni kart anahtarı ile tutulan iki geçmişi de sınayalım.
  await db.exec("CREATE TABLE IF NOT EXISTS public.exam_preps(id uuid PRIMARY KEY)");
  await db.exec(readFileSync("supabase/migrations/20261120100000_flashcard_reviews_canli_sema.sql", "utf8"));
  await db.exec(definition(readFileSync("supabase/migrations/20261003130000_free_page_cap.sql","utf8"),
    "ALTER TABLE public.documents ADD COLUMN IF NOT EXISTS source_page_count"));
  await db.query("SELECT grant_topup_credits($1, 12, 'bilge:revision', '{}'::jsonb)", [student]);
  for (const [size, changed, insert] of [
    [10, [7], false], [100, [1, 15, 29, 75, 100], false],
    [10, [1], true], [10, [6], true],
  ] as const) {
    const makeDocument = async (updated:boolean) => {
      const pdf = await PDFDocument.create();
      const count = updated && insert ? size + 1 : size;
      for (let n = 1; n <= count; n++) {
        const page = pdf.addPage();
        const marker = updated && changed.some(k => k === n) ? "YENISAYFA" : "ESKISAYFA";
        const original = updated && insert && n > changed[0] ? n - 1 : n;
        const lines = [marker + original + "SON", "Ortak tabanli uslu ifadelerde carpma ve bolme kurallari.",
          "Kuvvetin kuvvetinde usler carpilir. Onun ucuncu kuvveti bindir.",
          "Sifir olmayan bir sayinin sifirinci kuvveti birdir. Negatif us icin tersi alinir."];
        lines.forEach((line,i)=>page.drawText(line,{ x:35,y:600-i*22,size:11 }));
      }
      const bytes = Buffer.from(await pdf.save());
      const parsed = await extractText(bytes,"application/pdf");
      expect(parsed.pages).toHaveLength(count);
      const doc = crypto.randomUUID();
      await db.query(`INSERT INTO documents(id,user_id,file_name,storage_path,mime_type,size_bytes,status,page_count,source_page_count)
        VALUES ($1,$2,'Alistirma.pdf',$1::uuid::text,'application/pdf',$3,'completed',$4,$4)`,
        [doc,student,bytes.length,count]);
      await db.query(`INSERT INTO document_pages(document_id,page_number,text_content)
        SELECT $1, n, t FROM unnest($2::text[]) WITH ORDINALITY AS p(t,n)`,[doc,parsed.pages]);
      return doc;
    };
    const older = await makeDocument(false);
    const newer = await makeDocument(true);
    const previous = crypto.randomUUID();
    await db.query("INSERT INTO flashcard_sets(id,user_id,title,document_id) VALUES ($1,$2,'Önceki kartlar',$3)", [previous,student,older]);
    await db.query(`WITH saved AS (INSERT INTO flashcards(set_id,front_text,back_text,sort_order)
      SELECT $1,'Soru '||page_number,text_content,page_number FROM document_pages WHERE document_id=$2
      RETURNING id,sort_order) INSERT INTO flashcard_reviews(flashcard_id,user_id,interval_days)
      SELECT id,$3,sort_order FROM saved`,[previous,older,student]);
    await db.query(`INSERT INTO flashcard_reviews(user_id,card_key,card_source,interval_days,due_at,reps,lapses,last_rating,last_reviewed_at)
      SELECT $1, 'studio:'||set_id||':'||id,'studio',sort_order,now()+sort_order*interval '1 day',
        sort_order,1,'knew',now() FROM flashcards WHERE set_id=$2`,[student,previous]);
    const snapshot = async () => (await db.query(`SELECT f.*,to_jsonb(r) AS original,to_jsonb(t) AS schedule
      FROM flashcards f JOIN flashcard_reviews r ON r.flashcard_id=f.id
      JOIN flashcard_reviews t ON t.card_key='studio:'||f.set_id||':'||f.id AND t.user_id=r.user_id
      WHERE f.set_id=$1 ORDER BY f.sort_order`,[previous])).rows;
    const initial = await snapshot();
    expect(initial).toHaveLength(size);
    const revision = { before:older, pages:changed, credits:CREDIT_COSTS.flashcards };
    const input = { operationId:crypto.randomUUID(), message:"Bu PDF’den 5 kart hazırla", documentId:newer, history:[], revision };
    const start = await balance();
    const seen = calls;
    prompts.length = 0;
    expect((await send({...input, revision:{...revision,pages:[2]}})).status).toBe(409);
    expect((await send({...input, revision:{...revision,credits:0}})).status).toBe(409);
    expect(await balance()).toBe(start);
    expect(calls).toBe(seen);
    const { revisionFromScreen } = await import("./revision-flow");
    const { created, input: submitted } = insert
      ? { created: await send(input), input }
      : await revisionFromScreen(db, older, newer, size, changed, send);
    expect(created.status).toBe(200);
    const result = await created.json();
    expect(result.cards).toHaveLength(5);
    for (const number of changed) expect(prompts.join(" ")).toContain("YENISAYFA" + number + "SON");
    expect(prompts.join(" ")).not.toMatch(/ESKISAYFA|Alistirma[.]pdf/);
    expect(await (await send(submitted)).json()).toEqual({...result,credits:0});
    expect(await balance()).toBe(start-CREDIT_COSTS.flashcards);
    expect(calls).toBe(seen+1);
    expect((await db.query("SELECT id FROM flashcard_sets WHERE document_id=$1 AND user_id=$2",[newer,student])).rows)
      .toEqual([{id:result.setId}]);
    expect(await snapshot()).toEqual(initial);
  }
}
