import { randomUUID } from "node:crypto";
import { mkdir, readFile, rm, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import type { SupabaseClient } from "@supabase/supabase-js";
import { lessonPdf, pdfMode } from "./helpers/lesson-pdfs";
import { fakeSupabase } from "./helpers/query-recorder";
import { lessonCharacter, studioLesson, tutorCheckpoint } from "@/lib/learning/local-practice/server";
import sample from "../fixtures/general-lesson.json";
import type { NodeContext } from "@/lib/learning/node/context";
import { tutorPracticeContext } from "@/lib/learning/local-practice/tutor";
import { loadVoiceContext } from "@/lib/tutor/realtime/persist";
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
  expect(p.general?.teacher).toBe("bilge");
  const at = 1800000000000;
  const send = (revision: number, action: "next" | "help" | "defer" | "submit", text?: string) =>
    persist(root,p,{action, revision, requestId: randomUUID(), text},at);
  expect(await send(0,"help")).toBe("conflict");
  await send(0,"next");
  await send(1,"next");
  for (const text of ["bilmiyorum", "uzay", "uzay"]) expect(await send(2,"submit",text)).toBe("unclear");
  expect(await send(2,"help")).toMatchObject({ phase:"repair", evidence:"none", feedback:p.repairs[0].text });
  const {lesson, prep} = JSON.parse(await readFile(join(root,"uploads",user,id,"lesson.json"),"utf8"));
  const fake = fakeSupabase(call => {
    if (call.table === "exam_preps") return {data:prep};
    if (call.table === "exam_prep_node_attempts") return {data:{payload:{type:"lesson",lesson}}};
    if (call.table === "exam_prep_topics") return {data:{source_refs:[{documentId:p.documentId,pages:[p.page]}]}};
    return {data:{id:p.prepId}};
  });
  const context = {
    service: fake.service, kind: "lesson", lessonFormat: 3, teachingV2: true, node: {status:"ready"},
    userId:user, prepId:p.prepId, nodeId:p.nodeId, topic:{id:p.topicId},
    topicSourceRefs:[{documentId:p.documentId,pages:[p.page]}],
  } as unknown as NodeContext;
  expect(await tutorCheckpoint(context.service,user,p.prepId)).toContain("yanlış sayısı 0");
  expect(await tutorPracticeContext(context,p.attemptId,p.generationId))
    .toMatchObject({phase:"repair",signals:{openMistakes:[]}});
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
  const {lesson, prep} = JSON.parse(await readFile(join(root,"uploads",user,id,"lesson.json"),"utf8"));
  let correct = true;
  const fake = fakeSupabase(call => {
    if (call.table === "exam_preps") return {data:prep};
    if (call.table === "exam_prep_topics") return {data:{source_refs:[{documentId: correct ? p.documentId : randomUUID(), pages:[1]}]}};
    if (call.table === "exam_prep_node_attempts") return {data:{payload:{type:"lesson", lesson}}};
    return {data:{id:p.prepId}};
  });
  const service = fake.service as unknown as SupabaseClient;
  expect(await lessonCharacter(service,user,p.prepId,{})).toBe("aras");
  // A lesson keeps the preference captured at upload. Global changes apply to a new lesson.
  expect(await lessonCharacter(service,user,p.prepId,{teacher_character:"duru"})).toBe("aras");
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
  const selected = await persist(root,p,{requestId:randomUUID(),action:"teacher",revision:3,teacher:"duru"},3);
  expect(selected).toMatchObject({phase:"repair",teacherId:"duru"});
  expect(await lessonCharacter(service,user,p.prepId,{teacher_character:"aras"})).toBe("duru");
  const checkpoint = await tutorCheckpoint(service,user,p.prepId);
  expect(checkpoint).toContain("kısa tekrar");
  const voice = await loadVoiceContext(service,user,{
    prepId:p.prepId,conversationId:null,character:await lessonCharacter(service,user,p.prepId,{teacher_character:"aras"}),
  });
  expect(voice.prepId).toBe(p.prepId);
  expect(voice.instructions).toContain("Öğretmen adın Duru.");
  expect(voice.instructions).toContain(checkpoint);
  expect(voice.seedHistory).toEqual([]);
  for (const secret of [p.file,p.transfer.check.prompt,p.retry.check.prompt,p.documentId,"seçili sınav hazırlığı"]) {
    expect(voice.instructions).not.toContain(secret);
  }
  correct = false;
  expect(await studioLesson(service,user,p.prepId)).toBeNull();
  expect(await tutorCheckpoint(service,user,p.prepId)).toBe("");
  expect(await lessonCharacter(service,user,p.prepId,{})).toBeNull();
});

it("eşleşen kimlik ve sayfa, değiştirilmiş ders veya sınava çevrilmiş kayıt için yeterli değildir", async () => {
  await saveUpload(user,id,filename,pdf);
  const [p] = await uploadsFor(user);
  const {lesson, prep} = JSON.parse(await readFile(join(root,"uploads",user,id,"lesson.json"),"utf8"));
  const fake = fakeSupabase(call => {
    if (call.table === "exam_preps") return {data:prep};
    if (call.table === "exam_prep_topics") return {data:{source_refs:[{documentId:p.documentId,pages:[p.page]}]}};
    if (call.table === "exam_prep_node_attempts") return {data:{payload:{type:"lesson",lesson}}};
    return {data:{id:p.prepId}};
  });
  const service = fake.service as unknown as SupabaseClient;
  const read = () => studioLesson(service,user,p.prepId);
  expect(await read()).not.toBeNull();
  expect(await read()).not.toHaveProperty("card");
  const time = 1800000000000;
  await persist(root, p, {action:"next", revision:0, requestId:randomUUID()}, time);
  await persist(root, p, {action:"next", revision:1, requestId:randomUUID()}, time);
  expect(await read()).not.toHaveProperty("card");
  await persist(root, p, {action:"defer", revision:2, requestId:randomUUID()}, time);
  const saved = (await current(root,p)).state;
  const result = await read();
  expect(result?.card).toEqual({ prompt: sample.problem, solution: sample.solution });
  expect(result?.evidence).toBe("Ölçülmedi");
  expect(JSON.stringify(result)).not.toContain(p.transfer.check.prompt);
  expect((await current(root,p)).state).toEqual(saved);
  expect(await studioLesson(service,other,p.prepId)).toBeNull();
  await writeFile(join(root,"clock.json"), String(time + 86400000));
  expect(await read()).not.toHaveProperty("card");
  for (const [field,value] of Object.entries({exam_type:"AYT",document_id:randomUUID(),target_score:75,exam_date:"2030-01-01"})) {
    const original = prep[field];
    prep[field] = value;
    expect(await read()).toBeNull();
    prep[field] = original;
  }
  lesson.screens[1].blocks[0].example.solution = "Aynı sayfada başka bir soruya ait çözüm.";
  expect(await read()).toBeNull();
  expect(await tutorCheckpoint(service,user,p.prepId)).toBe("");
  expect(await lessonCharacter(service,user,p.prepId,{})).toBeNull();
});

it(`[${pdfMode("CP_PDF_CORPUS")}] aynı oran kitabında sayfa ve öğrenci sınırı, tekrar ve çakışma`, async () => {
  const bytes = await lessonPdf("CP_PDF_CORPUS", "02-oran-ve-gundelik-kararlar.pdf");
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

it(`[${pdfMode("CP_PDF_CORPUS")}] denetim belgesindeki yanlış, aynı sayfada farklı bir öğreti ve yeni soru getirir`, async () => {
  const bytes = await lessonPdf("CP_PDF_CORPUS", "01-isik-ve-fotosentez.pdf");
  await saveUpload(user, id, filename, bytes, { page: 1, level: "new" });
  const [p] = await uploadsFor(user);
  const {lesson, prep} = JSON.parse(await readFile(join(root,"uploads",user,id,"lesson.json"),"utf8"));
  const fake = fakeSupabase(call => {
    if (call.table === "exam_preps") return {data:prep};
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

it("aynı biyoloji sayfasında hedef ve düzey birlikte etkili, açık öğretmen tercihi öncelikli", async () => {
  const bytes = await readFile("tests/fixtures/feature-audit/Biyoloji-Fotosentez-ve-Solunum.pdf");
  for (const [level, goal, explicit, teacher] of [
    ["new", "use", undefined, "bilge"],
    ["familiar", "understand", undefined, "bilge"],
    ["familiar", "use", undefined, "aras"],
    ["familiar", "use", "duru", "duru"],
  ] as const) {
    const input = { page: 1, level, goal };
    const key = randomUUID();
    const prepId = await saveUpload(user, key, filename, bytes, input, {teacher_character: explicit});
    const saved = (await uploadsFor(user)).find(p => p.prepId === prepId);
    expect(saved?.general).toMatchObject({ teacher, level, goal });
    if (explicit) expect(saved?.general?.alternative).toMatchObject({ teacher: "aras", reason: expect.stringContaining("örnekle") });
    else expect(saved?.general?.alternative).toBeUndefined();
    // Retrying one upload must not replace an existing recommendation or preference.
    expect(await saveUpload(user, key, filename, bytes, input, {teacher_character: "aras"})).toBe(prepId);
    const replay = (await uploadsFor(user)).find(p => p.prepId === prepId);
    expect(replay?.general).toEqual(saved?.general);
    expect(replay?.attemptId).toBe(saved?.attemptId);
  }
}, 20_000);

it(`[${pdfMode("CP_FLOW_PDFS")}] aynı yeni düzeyinde doğrulanmış işleme Aras, karşılaştırmaya Duru`, async () => {
  for (const [file, teacher] of [["06-oran.pdf", "aras"], ["05-kaynaklar.pdf", "duru"]]) {
    const data = await lessonPdf("CP_FLOW_PDFS", file);
    const prep = await saveUpload(user,randomUUID(),"ders.pdf",data,{level:"new",page:1});
    const p = (await uploadsFor(user)).find(x => x.prepId === prep);
    expect(p?.general?.teacher).toBe(teacher);
    if (teacher === "aras") {
      const custom = await saveUpload(user,randomUUID(),"ders.pdf",data,{level:"new",page:1},{teacher_character:"bilge"});
      expect((await uploadsFor(user)).find(x=>x.prepId===custom)?.general?.teacher).toBe("bilge");
      expect(p?.transfer.check.prompt).toContain("yazıcı");
      expect(p?.retry.check.prompt).not.toContain("yazıcı");
    }
  }
}, 20000);

it(`[${pdfMode("CP_FLOW_PDFS")}] öğretmen, yardım, yanlış, gecikmeli deneme ve sürüm yalnız aynı kaynakta kalır`, async () => {
  const source = await lessonPdf("CP_FLOW_PDFS", "01-isik-ve-fotosentez.pdf");
  const selected = { level: "new", page: 1, goal: "use", listen: true } as const;
  const prep = await saveUpload(user,id,filename,source,selected);
  const [p] = await uploadsFor(user);
  expect(p.prepId).toBe(prep);
  expect(await saveUpload(user,id,filename,source,{...selected,listen:false})).toBe("conflict");
  const at = 1800000000000;
  const cmd = (revision: number, action: "teacher" | "next" | "submit", text?: string, teacher?: "aras" | "auto") =>
    ({ requestId:randomUUID(),action,revision,text,teacher });
  const send = (command: ReturnType<typeof cmd>, now = at) => persist(root,p,command,now);
  expect(view(p,initialCheckpoint,at)).toMatchObject({teacherName:"Bilge",listen:true});
  await send(cmd(0,"next"));
  const choose = cmd(1,"teacher",undefined,"aras");
  for(const result of await Promise.all([send(choose),send(choose)])) {
    expect(result).toMatchObject({teacherName:"Aras",phase:"example",revision:2});
  }
  expect(await send({...choose,teacher:"auto"})).toBe("conflict");
  expect(await send(cmd(1,"next"))).toBe("conflict");
  expect(await send(cmd(2,"teacher",undefined,"auto"))).toMatchObject({teacherName:"Bilge",phase:"example"});
  await send(cmd(3,"next"));
  for (const noise of ["Enerji sağlar mı?", "belki", "Işık şekere dönüşüyor ama enerji verir", "lahmacun"]) {
    expect(await send(cmd(4,"submit",noise))).toBe("unclear");
  }
  expect(await send(cmd(4,"submit","Işık şekere dönüşüyor"))).toMatchObject({phase:"repair",feedback:expect.stringContaining("fırında")});
  await send(cmd(5,"next"));
  const retry = cmd(6,"submit","Şeker üretmek için enerji veriyor");
  for(const result of [await send(retry),await send(retry,at+10)]) {
    expect(result).toMatchObject({outcomes:{apply:false,retry:true},dueAt:at+86400000, evidence:"after_repair"});
    expect(JSON.stringify(result)).not.toContain("su bitkisinden");
  }
  const state = (await current(root,p)).state;
  expect(view(p,state,at+86399999).phase).toBe("result");
  expect(view(p,state,at+86400000).prompt).toContain("su bitkisinden");
  const later = cmd(7,"submit","Enerji sağlar");
  expect(await send(later,at+86399999)).toBe("conflict");
  expect(await send(later,at+86400000)).toMatchObject({outcomes:{apply:false,retry:true,transfer:true},evidence:"delayed"});
  expect((await current(root,p)).entries).toHaveLength(8);
},20000);
