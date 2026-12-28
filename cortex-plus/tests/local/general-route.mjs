import assert from "node:assert/strict";
import { createHash, randomUUID } from "node:crypto";
import { execFileSync } from "node:child_process";
import { JSDOM } from "jsdom";

// No browser, credentials, paid model or notification worker. Real Next SSR and POST handlers.
export async function runGeneral({ base, nodeApi, record, time, setTime, activate, dated, restart }) {
  const { row, definition: p } = record;
  let active;
  const enter = (r) => { active = activate(r); };
  const http = async (path, data) => {
    assert.ok(path.startsWith("/") && new URL(path, base).origin === base);
    return fetch(base + path, { redirect: "manual", headers: {
      Cookie: active.cookie.name + "=" + active.cookie.value,
      Origin: base, ...(data ? { "Content-Type": "application/json" } : {}),
    }, ...(data ? { method:"POST", body:JSON.stringify(data) } : {}) });
  };
  const page = async (path) => {
    const r = await http(path);
    assert.equal(r.status, 200, path + " " + r.headers.get("location"));
    const doc = new JSDOM(await r.text()).window.document;
    doc.querySelectorAll("script,style,template").forEach((el) => el.remove());
    return doc.body;
  };
  const visible = (body) => body.textContent.replace(/\s+/g," ").trim();
  const noExam = (body) => assert.doesNotMatch(visible(body),
    /\d+\s*gün kaldı|sınava hazır|hazırlık düzeyi|hazırlık puanı|yazılı deneme|deneme sınavı|sınavına \d+|tahmini puan|sınav tahmini|son kontrol/i);
  const enterLesson = async () => {
    const prep = await page(row.path);
    noExam(prep);
    assert.equal(prep.querySelector('a[href="' + row.lessonPath + '"]')?.textContent, "Derse başla");
    const lesson = await page(row.lessonPath);
    noExam(lesson);
  };
  const baseTurn = { prepId:p.prepId, nodeId:p.nodeId, lessonFormat:3 };
  const turn = async (data, status = 200) => {
    const res = await http(nodeApi, { ...baseTurn, ...data });
    const body = await res.json();
    assert.equal(res.status, status, JSON.stringify(body).slice(0,230));
    return body;
  };
  const resume = async () => (await turn({ action:"resume" })).practice;
  const cmd = (action, revision, text) => ({ action:"grade-check", attemptId:p.attemptId,
    generationId:p.generationId, lessonTurn:{action,revision}, clientRequestId:randomUUID(),
    ...(text ? {checkAnswer:{text}} : {}) });

  enter(row);
  await setTime(time);
  const sourcePath = p.upload ? "/api/learning/general-lesson?documentId=" + p.documentId : p.sourceHref;
  const pdf = Buffer.from(await (await http(sourcePath)).arrayBuffer());
  assert.equal(createHash("sha256").update(pdf).digest("hex"), "7c31bf5c20a681d05e322b4da8a0f0fe31f540135d1a884b872707e9f4efef1f");
  const source = execFileSync("pdftotext",["-f","1","-l","1","-","-"],{input:pdf,encoding:"utf8"});
  assert.match(source,/ışık enerjisi/);assert.match(source,/kendi besinini/);
  const create = await http("/api/learning/exam-prep/create", { title:"Fotosentez", topics:[p.concept], documentId:p.documentId });
  assert.equal(create.status,400);
  assert.match(await create.text(),/sınav tarihi|examDate/i);
  console.log("PASS real PDF bytes and page 1, exam create rejects missing date (400), score omitted");

  // Unmarked historical record: capture the real empty-path write in a disposable HTTP double.
  const orphan = dated();
  orphan.prep.exam_date = orphan.prep.target_score = null;
  orphan.tables.exam_prep_nodes = []; orphan.tables.exam_prep_node_attempts = [];
  enter(orphan);
  const expected = new Date(Date.now()+14*86400000).toISOString().slice(0,10);
  await page(orphan.path);
  assert.equal(orphan.prep.exam_date, expected);
  assert.ok(orphan.tables.exam_prep_nodes.some(n=>n.kind==="written_exam"));
  assert.ok(orphan.tables.exam_prep_nodes.some(n=>n.kind==="readiness"));
  console.log("REPRO legacy synthetic empty path persisted +14 days",expected,"nodes",orphan.tables.exam_prep_nodes.length);

  const exam = dated();
  const before = structuredClone(exam.prep);
  exam.tables.exam_prep_nodes = []; exam.tables.exam_prep_node_attempts = [];
  enter(exam);
  await page(exam.path);
  assert.deepEqual(exam.prep,before);
  assert.equal(exam.prep.target_score,75);
  assert.ok(exam.tables.exam_prep_nodes.some(n=>n.kind==="written_exam"));
  console.log("PASS dated empty recovery retained date, target 75 and written exam");

  enter(row);
  const home = await page("/ogretmen");
  noExam(home);
  assert.ok(home.querySelector('a[href="' + row.path + '"]'),visible(home).slice(0,300));
  const topic = row.tables.exam_prep_topics[0];
  const refs = topic.source_refs;
  topic.source_refs = [{ documentId: p.documentId, pages: [99] }];
  assert.match(visible(await page(row.path)), /Yeniden dene/);
  topic.source_refs = refs;
  await enterLesson();
  const initial = await resume();
  assert.equal(initial.phase,"intro"); assert.equal(initial.openBoard,true);
  const board = (await turn(cmd("board",0))).board;
  assert.match(JSON.stringify(board.model),/enerji/);
  assert.equal((await resume()).revision,0);
  assert.equal((await turn(cmd("next",0))).practice.phase,"example");
  await restart();
  await enterLesson();
  assert.equal((await resume()).phase,"example");
  if (p.upload) assert.deepEqual(Buffer.from(await (await http(sourcePath)).arrayBuffer()),pdf);
  const nodes=row.tables.exam_prep_nodes, attempts=row.tables.exam_prep_node_attempts;
  row.tables.exam_prep_nodes=[];row.tables.exam_prep_node_attempts=[];
  for(let i=0;i<2;i++){
    const empty=await page(row.path);
    assert.match(visible(empty),/Yeniden dene/);noExam(empty);
    assert.equal(row.prep.exam_date,null);
    assert.equal(row.prep.target_score,null);
    assert.deepEqual(row.tables.exam_prep_nodes,[]);
  }
  // Simulate recovery of the original snapshot, never manufacture a deleted attempt.
  row.tables.exam_prep_nodes=nodes; row.tables.exam_prep_node_attempts=attempts;
  await enterLesson();
  assert.equal((await resume()).phase,"example");
  console.log("PASS /ogretmen → prep → lesson, board, Next restart, 2 empty reads, restored snapshot at example");
  assert.equal((await turn(cmd("next",1))).practice.phase,"apply");
  const problemBoard = JSON.stringify((await turn(cmd("board",2))).board);
  assert.ok(problemBoard.includes(p.apply.check.prompt));
  assert.doesNotMatch(problemBoard,/enerji sağlar|ham madde|özdeş su bitkisi/);
  const answer=cmd("submit",2,"Işık enerji sağlar.");
  const done=(await turn(answer)).practice;
  assert.equal(done.dueAt,time+86400000);
  assert.equal(done.evidence,"initial");
  await setTime(done.dueAt-1);
  assert.equal((await resume()).phase,"result");
  assert.ok((await turn(cmd("board",3))).board);
  assert.deepEqual((await turn(answer)).practice,done);
  assert.doesNotMatch(visible(await page("/ogretmen")),/Bugünün uygulaması/);
  await setTime(done.dueAt);
  const check=await resume();
  assert.equal(check.phase,"transfer");
  assert.equal(check.prompt,p.transfer.check.prompt);
  const plain = await turn(cmd("board",3));
  const model = JSON.stringify(plain.board.model);
  assert.ok(model.includes(check.prompt));
  assert.doesNotMatch(model, /enerji sağlar|enerji verir|glikoz|A bitkisinde|B bitkisinde|ham madde/);
  assert.deepEqual(plain.board.clips, {});
  assert.equal(check.feedback,undefined);
  noExam(await page("/ogretmen"));
  assert.deepEqual(await resume(),check);
  const next=cmd("submit",3,"A bitkisinde, çünkü ışık enerji sağlar.");
  const result=(await turn(next)).practice;
  assert.equal(result.evidence,"delayed");
  assert.equal(result.phase,"report");
  assert.equal(result.revision,4);
  assert.doesNotMatch(JSON.stringify(result),/exam|score|tahmin|hazırsın|readiness|mock/i);
  assert.deepEqual((await turn(next)).practice,result);
  await turn(cmd("submit",3,"B bitkisinde."),409);
  assert.equal(row.prep.exam_date,null); assert.equal(row.prep.target_score,null);
  assert.deepEqual(row.tables.exam_prep_nodes.map(n=>n.kind),["lesson"]);
  assert.deepEqual(row.writes,[]); assert.deepEqual(row.billingWrites,[]);
  assert.ok(row.auth && row.reads);
  console.log("PASS early review T-1ms, T+24h unaided new question, skip unchanged, separate one answer, replay, no exam, score, notification or credit writes");
  row.tables.exam_prep_nodes = [];
  row.tables.exam_prep_node_attempts = [];
  await restart(false);
  const closed = await http(row.path);
  const html = await closed.text();
  assert.ok(closed.status === 404 || html.includes("NEXT_HTTP_ERROR_FALLBACK;404"), "missing local gate");
  assert.deepEqual(row.writes, []);
  assert.equal(row.prep.exam_date, null);
  assert.deepEqual(row.billingWrites, []);
  if (p.upload) {
    assert.equal((await http(sourcePath)).status,404);
    assert.equal((await http("/api/learning/general-lesson", {})).status,404);
    const wizard = await page("/deneme-sinavlari/olustur");
    assert.match(visible(wizard),/Hangi sınava, hangi derse/);
    assert.doesNotMatch(visible(wizard),/Sınavsız öğren/);
    // Yerel pilot kapalıyken bu adres normal öğretmenin PDF kontrolüne gider.
    // Yerel yükleme hizmeti gizli kalır, öğrenciye tarih sorulmaz.
    const study = await page("/deneme-sinavlari/olustur?mod=sinavsiz");
    assert.match(visible(study), /Sınavsız öğren/);
    assert.match(visible(study), /PDF’yi kontrol et/);
    assert.doesNotMatch(visible(study), /Hangi sınava, hangi derse|Sınav tarihi seç|PDF ile öğren/);
    assert.equal(study.querySelectorAll('input[type=date],input[type=range]').length, 0);
    console.log("PASS closed pilot 404, dated wizard and no-date teacher PDF preflight stay separate");
  }
  console.log("PASS restart with local gate removed: no legacy fallback or date update");
}
