// @vitest-environment jsdom
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { RealtimeCallScreen } from "@/components/chat/realtime/realtime-call-screen";
import { LabReviewList } from "@/components/chat/realtime/lab-review";
import { applyCallUpdate, EMPTY_CALL_LINES } from "@/lib/tutor/realtime/call-screen";
import type { RealtimeTutorController } from "@/lib/tutor/realtime/use-realtime-tutor";
import { draftScope } from "@/lib/student/draft-scope";
import { GET, POST } from "@/app/api/learning/exam-prep/lab/route";

const student = crypto.randomUUID(), other = crypto.randomUUID(), prep = crypto.randomUUID();
const topic = crypto.randomUUID(), lessonAttempt = crypto.randomUUID(), foreign = crypto.randomUUID();
let user = student, offline = false, loseReply = false;
type Row = Record<string, unknown>;
const events: Row[] = [];
const tables: Record<string, Row[]> = {
  exam_preps: [{ id: prep, user_id: student }],
  exam_prep_topics: [{ id: topic, exam_prep_id: prep, label: "Eğik atış" }],
  exam_prep_node_attempts: [
    { id: lessonAttempt, exam_prep_id: prep, user_id: student, "payload->>type": "lesson", status: "active", topic_id: topic },
    { id: foreign, exam_prep_id: prep, user_id: student, "payload->>type": "lesson", status: "active", topic_id: crypto.randomUUID() },
  ],
  adaptive_learning_events: events,
};

// Synthetic sessions and Supabase transport. No wallet, grading, lesson completion or provider is available.
const service = {
  from(name: string) {
    let data = tables[name];
    if (!data) throw new Error("unexpected table: " + name);
    return {
      select() { return this; },
      eq(key: string, value: unknown) { data = data.filter(r => r[key] === value); return this; },
      in(key: string, values: unknown[]) { data = data.filter(r => values.includes(r[key])); return this; },
      gte(key: string, value: string) { data = data.filter(r => String(r[key]) >= value); return this; },
      order() { return { data: [...data].reverse() }; },
      maybeSingle() { return { data: data[0] }; },
      then(resolve: (out: {data: Row[]}) => void) { resolve({ data }); },
      insert(row: Row) {
        expect(name).toBe("adaptive_learning_events");
        if (events.some(r => r.user_id === row.user_id && r.idempotency_key === row.idempotency_key)) {
          return { error: { code: "23505" } };
        }
        events.push({ ...row, created_at: new Date().toISOString() });
        return { error: null };
      },
    };
  },
};
vi.mock("@/lib/student/student-shell-context", () => ({ useStudentShellAccount: () => ({ draftScope: draftScope(user) }) }));
vi.mock("@/lib/api/guards", () => ({
  withUser: () => user ? { ok: true, ctx: { userId: user, service } } : { ok: false, response: new Response(null, { status: 401 }) },
  errorResponse: (status: number) => new Response(null, { status }),
}));
const url = "http://localhost/api/learning/exam-prep/lab?prepId=" + prep;
function send(body: object, owner = user) {
  return POST(new Request(url, { method: "POST", headers: { "x-lab-owner": draftScope(owner) }, body: JSON.stringify(body) }));
}
const transport = vi.fn(async (path: string, init: RequestInit) => {
  expect("http://localhost" + path).toBe(url);
  if (offline) throw new Error("offline");
  const request = new Request(url, init);
  if (init.method !== "POST") return GET(request);
  const res = await POST(request);
  if (loseReply) throw new Error("response lost");
  return res;
});
beforeEach(() => {
  vi.stubEnv("NEXT_PUBLIC_BILGE_LABS", "on");
  vi.stubGlobal("fetch", transport);
  user = student;
  offline = loseReply = false;
});
afterEach(() => {
  cleanup(); localStorage.clear(); events.length = 0; transport.mockClear(); vi.unstubAllGlobals(); vi.unstubAllEnvs();
});

const actor = { status:"listening", muted:false, pushToTalk:true, reconnecting:false, imagesLeft:3,
  getListeningState:()=>"quiet", readLevels:()=>({input:0,output:0}) } as unknown as RealtimeTutorController;
function enter() {
  const ask = applyCallUpdate(EMPTY_CALL_LINES,{role:"user",id:"u",text:"Eğik atış deneyini göster",final:true},[]);
  const reply = applyCallUpdate(ask.lines,{role:"assistant",id:"a",text:"Örneğe bakalım.",final:true},ask.userIds);
  return render(<RealtimeCallScreen tutor={actor} characterName="Bilge" clockLine="00:14" prepId={prep} lessonAttemptId={lessonAttempt}
    notice={null} idleWarning={false} lines={reply.lines} settings={null} card={null} onPhoto={vi.fn()}
    onType={vi.fn()} onEnd={vi.fn()} onMinimize={vi.fn()} onPoint={vi.fn()}/>);
}
const click = (name: string) => fireEvent.click(screen.getByRole("button", {name}));

it("7.10 · gerçek görüşme ekranından 49° → kayıp yanıt → çalışma yolunda tek ücretsiz soru", async () => {
  const lesson = enter();
  const slider = await screen.findByRole("slider", { name: "Atış açısı" });
  expect(transport).not.toHaveBeenCalled();
  fireEvent.change(screen.getByRole("combobox"), {target:{value:"up"}});
  fireEvent.change(slider, {target:{value:"49"}});
  expect(events).toHaveLength(0);
  loseReply = true;
  click("Derse devam et");
  await waitFor(() => expect(events).toHaveLength(1));
  expect(screen.getByText(/Son çalışman.*49°/)).toBeTruthy();
  expect(screen.getByText(/Çalışma yoluna kayıt henüz doğrulanmadı/)).toBeTruthy();
  expect(events[0]).toMatchObject({ user_id: student, exam_prep_id: prep, topic_key: topic,
    payload: { lessonAttemptId: lessonAttempt, work: {angle:49, prediction:"up"} } });
  expect(JSON.stringify(events)).not.toContain("Örneğe bakalım");
  lesson.unmount();
  user = other;
  loseReply = false;
  const second = render(<LabReviewList prepId={prep} />);
  await waitFor(() => expect(transport).toHaveBeenCalledTimes(2));
  expect(screen.queryByText(/49°/)).toBeNull();
  second.unmount();
  user = student;
  const first = render(<LabReviewList prepId={prep} />);
  await screen.findByText(/Deneyden kısa tekrar · 1/);
  expect(screen.getByText(/49°/)).toBeTruthy();
  click("45°");
  expect(screen.getByText(/toplamını 90°/)).toBeTruthy();
  expect(events).toHaveLength(1);
  first.unmount(); // leave the question unanswered
  localStorage.clear(); // second device
  const otherDevice = render(<LabReviewList prepId={prep} />);
  await screen.findByText(/Deneyden kısa tekrar · 1/);
  click("65°");
  await screen.findByText("Son deneyin");
  expect(events.map(e => e.event_type)).toEqual(["lab_observed","lab_answered"]);
  expect(tables.exam_prep_node_attempts[0].status).toBe("active");
  otherDevice.unmount();
  enter();
  expect((await screen.findByRole("slider")).getAttribute("aria-valuetext")).toBe("49 derece");
  click("Derse devam et");
  expect(screen.queryByText("45°")).toBeNull();
  expect(events).toHaveLength(2);
});

it("7.10 · açma iz bırakmaz, tahminsiz sürükleme çevrimdışı bitip tekrar bağlandığında yalnız ölçüm ekler", async () => {
  const board = enter();
  await screen.findByRole("slider");
  click("Derse devam et");
  expect(transport).not.toHaveBeenCalled();
  click("Deneyerek gör");
  fireEvent.change(await screen.findByRole("slider"), {target:{value:"52"}});
  offline = true;
  click("Derse devam et");
  board.unmount();
  expect(events).toHaveLength(0);
  offline = false;
  render(<LabReviewList prepId={prep} />);
  await screen.findByText("Son deneyin");
  expect(screen.getByText(/52°/)).toBeTruthy();
  expect(screen.queryByText("65°")).toBeNull();
  expect(events).toHaveLength(1);
});

it("7.10 · oturum, kapsam, düğüm ve konu doğrulanır; aynı işlem bir kez kaydedilir, yanlış cevap kapatmaz", async () => {
  const attempt = crypto.randomUUID();
  const body = {type:"finish", attempt, time:Date.now(), lessonAttemptId:lessonAttempt, work:{kind:"projectile",angle:60,prediction:"down"}};
  user = "";
  expect((await send(body)).status).toBe(401);
  user = other;
  expect((await send(body,student)).status).toBe(409);
  expect((await send(body)).status).toBe(404);
  user = student;
  expect((await send({...body,lessonAttemptId:crypto.randomUUID()})).status).toBe(404);
  expect((await send({...body,lessonAttemptId:foreign})).status).toBe(422);
  expect((await send({...body,topicId:topic})).status).toBe(400);
  expect((await send({...body,work:{kind:"projectile",angle:999}})).status).toBe(400);
  expect((await send({...body,score:1})).status).toBe(400);
  expect(events).toHaveLength(0);
  expect((await Promise.all([send(body), send(body)])).map(r => r.status)).toEqual([200,200]);
  expect((await send({...body,work:{...body.work,angle:50}})).status).toBe(409);
  const answer = {type:"answer",attempt,choice:0};
  expect((await send({...answer,choice:1})).status).toBe(422);
  expect((await send({...answer,attempt:crypto.randomUUID()})).status).toBe(404);
  expect(events).toHaveLength(1);
  expect((await send(answer)).status).toBe(200);
  expect((await send(answer)).status).toBe(200);
  expect(events).toHaveLength(2);
});

it("7.10 · hazırlık sohbeti yalnız tek eşleşmede konuya bağlanır, belirsiz veya kapalıysa yazmaz", async () => {
  const body = {type:"finish", attempt:crypto.randomUUID(), time:Date.now(),
    work:{kind:"projectile",angle:49, prediction:"", text:"öğrenci metni"}};
  vi.stubEnv("NEXT_PUBLIC_BILGE_LABS", "off");
  expect((await send(body)).status).toBe(404);
  vi.stubEnv("NEXT_PUBLIC_BILGE_LABS", "on");
  expect((await send({...body, work:{kind:"pendulum",length:50,g:9.81}})).status).toBe(422);
  tables.exam_prep_topics.push({ id:crypto.randomUUID(), exam_prep_id:prep, label:"Eğik atış deneyi" });
  try {
    expect((await send(body)).status).toBe(422);
  } finally {
    tables.exam_prep_topics.pop();
  }
  expect(events).toHaveLength(0);
  expect((await send(body)).status).toBe(200);
  expect(events[0].topic_key).toBe(topic);
  expect(JSON.stringify(events)).not.toContain("öğrenci metni");
  expect((await send({type:"answer",attempt:body.attempt,choice:0})).status).toBe(422);
});

it("7.10 · bağlantı yokken verilen doğru yanıt açılışta ilgili ölçümden sonra eşitlenir", async () => {
  const board = enter();
  await screen.findByRole("slider");
  fireEvent.change(screen.getByRole("combobox"), {target:{value:"down"}});
  offline = true;
  click("Derse devam et");
  click("65°");
  board.unmount();
  expect(events).toHaveLength(0);
  offline = false;
  render(<LabReviewList prepId={prep} />);
  await screen.findByText("Son deneyin");
  expect(events.map(e=>e.event_type)).toEqual(["lab_observed","lab_answered"]);
  expect(Object.keys(localStorage).filter(k => k.includes(":pending:"))).toEqual([]);
});
