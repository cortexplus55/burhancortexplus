import { randomUUID } from "node:crypto";
import { mkdir, readFile, rm, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import type { SupabaseClient } from "@supabase/supabase-js";
import { fakeSupabase } from "./helpers/query-recorder";
import { lessonCharacter, studioLesson, tutorCheckpoint } from "@/lib/learning/local-practice/server";
import sample from "../fixtures/general-lesson.json";
import { initialCheckpoint, practiceSchema, view } from "@/lib/learning/local-practice/contract";
import { current, localScope, persist, practiceRoot } from "@/lib/learning/local-practice/store";
import { saveUpload, uploadedPdf, uploadRoot, uploadsFor } from "@/lib/learning/local-practice/uploads";

const user = randomUUID();
const other = randomUUID();
const id = randomUUID();
const filename = "Öğrenme.pdf";
let root: string;
let pdf: Buffer;
beforeEach(async () => {
  vi.stubEnv("VERCEL", "");
  vi.stubEnv("VERCEL_ENV", "");
  vi.stubEnv("E2E_FIXTURE", "");
  vi.stubEnv("CORTEX_LOCAL_PRACTICE_DB", undefined);
  vi.stubEnv("CORTEX_LOCAL_PRACTICE", randomUUID());
  vi.stubEnv("NEXT_PUBLIC_SUPABASE_URL", "http://127.0.0.1:3177");
  vi.stubEnv("NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY", "local-test-only");
  vi.stubEnv("SUPABASE_SECRET_KEY", "local-test-only");
  root = practiceRoot()!;
  await mkdir(root, { mode: 0o700 });
  expect(uploadRoot()).toBeNull();
  await writeFile(join(root, "lessons.json"), "[]");
  await writeFile(join(root, "clock.json"), "1800000000000");
  await writeFile(join(root, "upload.json"), JSON.stringify(sample));
  pdf = await readFile("public/ornek/fotosentez-ders-notu.pdf");
});

afterEach(async () => {
  vi.unstubAllEnvs();
  await rm(root, { recursive: true, force: true });
});

it("yalnız geçici dosya deposu, PostgreSQL ve barındırılan ortam kapalı", async () => {
  expect(uploadRoot()).toBe(root);
  vi.stubEnv("CORTEX_LOCAL_PRACTICE_DB", "postgres");
  expect(uploadRoot()).toBeNull();
  vi.stubEnv("CORTEX_LOCAL_PRACTICE_DB", undefined);
  vi.stubEnv("VERCEL", "1");
  await expect(saveUpload(user, id, filename, pdf)).rejects.toThrow("upload_closed");
});

it("aynı isim ve PDF başlığı yeterli olmaz, eksik veya değişmiş dosya ders açmaz", async () => {
  for (const bytes of [pdf.subarray(0, 10), Buffer.concat([pdf, Buffer.from("x")])]) {
    expect(await saveUpload(user, id, sample.definition.file, bytes)).toBe("unsupported");
  }
  expect(await uploadsFor(user)).toEqual([]);
});

it("aynı dosyanın adı değişebilir, kaynak bağlantısı sunucuya ve belgeye bağlı kalır", async () => {
  const prepId = await saveUpload(user, id, filename, pdf);
  const [p] = (await localScope(user))!.lessons;
  expect(p).toMatchObject({ file: filename, prepId, userId: user, upload: { requestId: id, sha256: sample.sha256 } });
  expect(view(p, initialCheckpoint, 1).sourceHref).toBe("/api/learning/general-lesson?documentId=" + p.documentId + "#page=1");
  expect(practiceSchema.safeParse({ ...p, sourceHref: sample.definition.sourceHref }).success).toBe(false);
  expect(practiceSchema.safeParse({ ...p, general: undefined }).success).toBe(false);
  expect(Buffer.compare((await uploadedPdf(p))!, pdf)).toBe(0);
  await writeFile(join(root, "uploads", user, id, "source.pdf"), "damaged");
  expect(await uploadedPdf(p)).toBeNull();
  expect(await saveUpload(user, id, filename, pdf)).toBe("conflict");
});

it("eşzamanlı tekrar ve ayrı öğrenci aynı kayıt veya kanıtı paylaşmaz", async () => {
  const send = () => saveUpload(user, id, filename, pdf);
  const result = await Promise.all([send(), send(), send()]);
  expect(new Set(result).size).toBe(1);
  const lessons = await uploadsFor(user);
  expect(lessons).toHaveLength(1);
  const [a] = lessons;
  await persist(root, a, { requestId: randomUUID(), action: "next", revision: 0 }, 1);
  expect(await send()).toBe(a.prepId);
  expect(await saveUpload(user, id, "ikinci.pdf", pdf)).toBe("conflict");
  expect(await uploadsFor(other)).toEqual([]);
  await saveUpload(other, id, filename, pdf);
  await saveUpload(user, randomUUID(), filename, pdf);
  const b = (await uploadsFor(user)).find(p => p.prepId !== a.prepId)!;
  expect((await current(root, a)).state.phase).toBe("example");
  for (const lesson of [b, ...(await uploadsFor(other))]) {
    expect(lesson.documentId).not.toBe(a.documentId);
    expect((await current(root, lesson)).state.phase).toBe("intro");
  }
});

it("yardım, atlama ve süreli geri dönüş aynı denemeyi korur", async () => {
  await saveUpload(user, id, filename, pdf, { level: "familiar", page: 1 });
  const [p] = await uploadsFor(user);
  expect(p.general?.teacher).toBe("duru");
  const at = 1800000000000;
  const send = (revision: number, action: "next" | "help" | "defer" | "submit", text?: string) =>
    persist(root,p,{action, revision, requestId: randomUUID(), text},at);
  expect(await send(0,"help")).toBe("conflict");
  await send(0,"next");
  await send(1,"next");
  for (const text of ["bilmiyorum", "uzay", "uzay"]) expect(await send(2,"submit",text)).toBe("unclear");
  expect(await send(2,"help")).toMatchObject({ phase:"repair", evidence:"none", feedback:p.repairs[0].text });
  expect(await send(3,"next")).toMatchObject({phase:"retry",prompt:p.retry.check.prompt});
  expect(await send(4,"defer")).toMatchObject({phase:"result", evidence:"none", deferred:true});
  const {state} = await current(root,p);
  expect(state.answers).toEqual({});
  expect(view(p,state,at+86399999).phase).toBe("result");
  expect(view(p,state,at+86400000)).toMatchObject({phase:"transfer", reasonText:expect.stringContaining("bir gün")});
  expect(await saveUpload(user,id,filename,pdf)).toBe("conflict");
});

it("kaynak ve konu değişirse Stüdyo, yazılı ve sesli öğretmen eski ilerlemeyi alamaz", async () => {
  await saveUpload(user,id,filename,pdf,{ page:1,level:"new" }, {teacher_character:"aras"});
  const [p] = await uploadsFor(user);
  const {lesson} = JSON.parse(await readFile(join(root,"uploads",user,id,"lesson.json"),"utf8"));
  let correct = true;
  const fake = fakeSupabase(call => {
    if (call.table === "exam_prep_topics") return {data:{source_refs:[{documentId: correct ? p.documentId : randomUUID(), pages:[1]}]}};
    if (call.table === "exam_prep_node_attempts") return {data:{payload:{type:"lesson", lesson}}};
    return {data:{id:p.prepId}};
  });
  const service = fake.service as unknown as SupabaseClient;
  expect(await lessonCharacter(service,user,p.prepId,{})).toBe("aras");
  expect(await lessonCharacter(service,user,p.prepId,{teacher_character:"duru"})).toBe("duru");
  expect(await lessonCharacter(service,other,p.prepId,{})).toBeNull();
  expect(await studioLesson(service,other,p.prepId)).toBeNull();
  for (const revision of [0,1]) await persist(root,p,{requestId:randomUUID(),action:"next",revision},1);
  expect(await tutorCheckpoint(service,user,p.prepId)).toContain("Bağımsız uygulama");
  await persist(root,p,{requestId:randomUUID(),action:"submit",revision:2,text:"su sağlar"},2);
  const summary = await tutorCheckpoint(service,user,p.prepId);
  expect(summary).toContain("yeni başlıyor");
  expect(summary).toContain("yanlış sayısı 1");
  for (const privateText of [p.transfer.check.prompt,p.apply.check.prompt,p.file,p.documentId,"su sağlar"]) {
    expect(summary).not.toContain(privateText);
  }
  expect(await studioLesson(service,user,p.prepId)).toMatchObject({href:"/deneme-sinavlari/"+p.prepId+"/dugum/"+p.nodeId});
  correct = false;
  expect(await studioLesson(service,user,p.prepId)).toBeNull();
  expect(await tutorCheckpoint(service,user,p.prepId)).toBe("");
  expect(await lessonCharacter(service,user,p.prepId,{})).toBeNull();
});

it.runIf(process.env.CP_PDF_CORPUS)("aynı oran kitabında sayfa ve öğrenci sınırı, tekrar ve çakışma", async () => {
  const bytes = await readFile(join(process.env.CP_PDF_CORPUS!, "02-oran-ve-gundelik-kararlar.pdf"));
  const upload = (owner: string, key: string, page: number) =>
    saveUpload(owner,key,filename,bytes,{page,level:"unsure"});
  const [a,b] = await Promise.all([upload(user,id,1),upload(user,id,1)]);
  expect(a).toBe(b);
  expect(await upload(user,id,24)).toBe("conflict");
  const secondId = randomUUID();
  await upload(user,secondId,24);
  const group = await uploadsFor(user);
  expect(group).toHaveLength(2);
  const first = group.find(p => p.page === 1)!;
  const last = group.find(p => p.page === 24)!;
  expect(first.apply.check.answer).toBe("21");
  expect(last.apply.check.answer).toBe("159");
  expect(first.topicId).not.toBe(last.topicId);
  await persist(root,first,{action:"next",revision:0,requestId:randomUUID()},1);
  expect(await upload(user,id,1)).toBe(a);
  expect((await current(root,first)).state.phase).toBe("example");
  expect((await current(root,last)).state.phase).toBe("intro");
  expect(await upload(other,id,1)).not.toBe(a);
  const [own] = await uploadsFor(other);
  expect(own.attemptId).not.toBe(first.attemptId);
  expect((await current(root,own)).state.answers).toEqual({});
});

it("testsiz seçim geri açılır, ölçüm eklemez, aynı yükleme kimliğiyle değiştirilemez", async () => {
  const input = { page: 1, level: "new" as const, skipCheck: true };
  const created = await saveUpload(user, id, filename, pdf, input);
  const [p] = await uploadsFor(user);
  const at = 1800000000000;
  for (const revision of [0, 1]) await persist(root, p, { action: "next", requestId: randomUUID(), revision }, at);
  expect(await saveUpload(user, id, filename, pdf, input)).toBe(created);
  expect(await saveUpload(user, id, filename, pdf, { ...input, skipCheck: false })).toBe("conflict");
  const reopened = await current(root, (await uploadsFor(user))[0]);
  expect(reopened.state.answers).toEqual({});
  expect(view(p, reopened.state, at + 86399999)).toMatchObject({ phase: "result", deferred: true, evidence: "none" });
  expect(view(p, reopened.state, at + 86400000)).toMatchObject({ phase: "transfer", evidence: "none" });
});

it.runIf(process.env.CP_PDF_CORPUS)("denetim belgesindeki yanlış, aynı sayfada farklı bir öğreti ve yeni soru getirir", async () => {
  const bytes = await readFile(join(process.env.CP_PDF_CORPUS!, "01-isik-ve-fotosentez.pdf"));
  await saveUpload(user, id, filename, bytes, { page: 1, level: "new" });
  const [p] = await uploadsFor(user);
  const {lesson} = JSON.parse(await readFile(join(root,"uploads",user,id,"lesson.json"),"utf8"));
  const fake = fakeSupabase(call => {
    if (call.table === "exam_prep_topics") return {data:{source_refs:[{documentId:p.documentId,pages:[1]}]}};
    if (call.table === "exam_prep_node_attempts") return {data:{payload:{type:"lesson",lesson}}};
    return {data:{id:p.prepId}};
  });
  const service = fake.service as unknown as SupabaseClient;
  const at = 1800000000000;
  const send = async (revision: number, text?: string) => {
    await persist(root,p,{action:text ? "submit" : "next",revision,requestId:randomUUID(),text},at);
    return view(p,(await current(root,p)).state,at);
  };
  expect(JSON.stringify(lesson)).not.toMatch(/fırın|su bitkisinden/i);
  expect((await send(0)).phase).toBe("example");
  const original = await send(1);
  expect(original.prompt).toContain("sera");
  expect((await send(2, "su sağlar")).feedback).toContain("Fırını");
  const context = await tutorCheckpoint(service,user,p.prepId);
  for (const term of ["Işık ve fotosentez", "sayfa 1", "yeni başlıyor", "Fırın örneği", "yanlış sayısı 1"]) {
    expect(context).toContain(term);
  }
  expect((await send(3)).prompt).toContain("dolap");
  const retry = await tutorCheckpoint(service,user,p.prepId);
  expect(retry).not.toMatch(/Fırın|enerji|su sağlar|örtülü/);
  expect((await send(4, "enerji sağlar")).evidence).toBe("after_repair");
  const done = (await current(root,p)).state;
  expect(view(p,done,at + 86399999).prompt).toBeUndefined();
  expect(view(p,done,at + 86400000).prompt).toContain("örtülü");
});
