import { beforeEach, expect, it, vi } from "vitest";
import { fakeSupabase, has } from "./helpers/query-recorder";
import { POST } from "@/app/api/learning/study-position/route";
import { draftScope } from "@/lib/student/draft-scope";
import { BoardPlayback } from "@/lib/board/playback";
import { boardSampleModel } from "@/lib/board/samples";

const mocks = vi.hoisted(() => ({ guard: vi.fn(), read: vi.fn(), podcast: vi.fn() }));
vi.mock("server-only", () => ({}));
vi.mock("@/lib/api/guards", () => ({
  withUser: mocks.guard, errorResponse: (status: number, code: string) => Response.json({ code }, { status }),
}));
vi.mock("@/lib/board/delivery", () => ({ boardDelivery: () => ({ read: mocks.read }) }));
vi.mock("@/lib/learning/studio-podcast-settlement", () => ({ studioPodcastAccess: mocks.podcast }));

const userId = crypto.randomUUID();
const claims = { sub: userId, session_id: crypto.randomUUID() };
const id = crypto.randomUUID();
const prepId = crypto.randomUUID();
const revision = crypto.randomUUID();
const notebook = { question: "Matrisin boyutu?", mode: "type", checked: "type",
  note: "İlk hata · 2. satır", text: "A = 4 × 3\nAᵀA = 4 × 4", pen: "10203ea" };
const snapshot = { requestId: crypto.randomUUID(), tag: crypto.randomUUID(), step: 1, notebook };
const save = { action: "saveBoard", id, prepId, revision: null, snapshot };
const saved = { revision, snapshot };
const model = boardSampleModel("hucre");
const ready = { state: "ready", question: notebook.question, boardId: id, result: { mode: "board", model } };
const chapters = [{ title: "Sütunlar", lines: [{ speaker: "ada", text: "Üç sütun." }] }];
const request = (input: object, account = draftScope(userId)) => POST(new Request("https://localhost/api/learning/study-position", {
  method: "POST", body: JSON.stringify({ input, account }),
}));
function fixture() {
  return fakeSupabase(call => {
    expect(has(call,"eq","user_id",userId)).toBe(true);
    if (call.op === "update") {
      expect(has(call,"eq","id",id)).toBe(true);
      if (has(call,"is","study_position",null) || has(call,"eq","study_position->>revision",revision)) return { data: { id } };
      return { data: null };
    }
    return { data: call.table === "podcasts" ? { chapters } : { exam_prep_id: prepId, study_position: saved } };
  });
}
let db: ReturnType<typeof fixture>;
beforeEach(() => {
  db = fixture();
  db.setRpcResult({ data: [{ current_device: true }] });
  mocks.guard.mockResolvedValue({ ok: true, ctx: { service: db.service, userId,
    supabase: { auth: { getClaims: async () => ({ data: { claims } }) } } } });
  mocks.read.mockResolvedValue(ready);
  mocks.podcast.mockResolvedValue("ready");
});

it("hesap değişmiş veya oturum kapatılmışsa özel içeriği okumadan reddeder", async () => {
  expect((await request(save,draftScope(crypto.randomUUID()))).status).toBe(403);
  db.setRpcResult({ data: [{ current_device: false }] });
  expect((await request({ action:"openBoard", id, prepId })).status).toBe(403);
  expect((await request(save)).status).toBe(403);
  expect(db.calls).toHaveLength(0);
  expect(db.rpcCalls.every(c => c.name==="student_devices")).toBe(true);
});

it("teslim, hazırlık, soru veya çizim uyuşmuyorsa yazmaz", async () => {
  expect((await request({ ...save, prepId: null })).status).toBe(404);
  expect((await request({ ...save, snapshot: { ...snapshot, notebook:{...notebook,pen:"bozuk"} } })).status).toBe(400);
  for (const delivery of [{ state:"pending" }, { state:"refunded" }, {...ready,question:"Başka?"}, {...ready,boardId:prepId}]) {
    mocks.read.mockResolvedValueOnce(delivery);
    expect((await request(save)).status).toBe(409);
  }
  expect(db.calls.some(c => c.op !== "select")).toBe(false);
});

it("açmak kayıt izni değildir, doğru kaydı ses anahtarı olmadan aynı adımda duraklatır", async () => {
  const response = await request({action:"openBoard", id, prepId});
  expect(response.headers.get("Cache-Control")).toContain("no-store");
  const result = await response.json();
  expect(result).toMatchObject(saved);
  expect(result.token).toBeUndefined();
  expect(db.calls.some(c=>c.op!=="select")).toBe(false);
  const player = new BoardPlayback(model,{sound:false});
  expect(player.start(result.snapshot.step)).toEqual([]);
  player.tick(60_000);
  expect(player.state).toMatchObject({status:"paused",beat:1,caption:model.beats[1].say});
});

it("son adım da kaydedilir, sınır ötesi ve eski sürüm reddedilir, silme sürüm bırakır", async () => {
  expect((await request(save)).status).toBe(200);
  const complete = {...save,revision,snapshot:{...snapshot,step:model.beats.length}};
  expect((await request(complete)).status).toBe(200);
  expect((await request({...complete,snapshot:{...snapshot,step:model.beats.length+1}})).status).toBe(409);
  expect((await request({...save,revision:crypto.randomUUID()})).status).toBe(409);
  const remove = await request({action:"remove",kind:"board",id,revision});
  const next = (await remove.json()).revision;
  expect(next).not.toBe(revision);
  expect(db.calls.at(-1)?.payload).toMatchObject({study_position:{revision:next,snapshot:null}});
});

it("podcast için kesin teslim ve geçerli satır ister, önceki sürümle ilerlemez", async () => {
  const line = {action:"savePodcast",id,revision,step:0};
  mocks.podcast.mockResolvedValueOnce("unconfirmed");
  expect((await request(line)).status).toBe(409);
  expect((await request({...line,step:1})).status).toBe(400);
  expect((await request({...line,revision:crypto.randomUUID()})).status).toBe(409);
  expect((await request(line)).status).toBe(200);
  expect(db.calls.at(-1)?.payload).toMatchObject({study_position:{snapshot:{step:0}}});
  expect(db.rpcCalls.every(c=>c.name==="student_devices")).toBe(true);
});

it("K047 · podcast saniyesi ve hız birlikte yazılır, bozuk konum veya hız hiç yazılmaz",async()=>{
  const line={action:"savePodcast",id,revision,step:0,offsetMs:7123,speed:1.25};
  for (const change of [{offsetMs:-1},{offsetMs:1.25},{offsetMs:86400001},{speed:3},{speed:"1"}]) {
    expect((await request({...line,...change})).status).toBe(400);
  }
  expect(db.calls.filter(c=>c.op==="update")).toHaveLength(0);
  expect((await request(line)).status).toBe(200);
  expect(db.calls.at(-1)?.payload).toMatchObject({study_position:{snapshot:{step:0,offsetMs:7123,speed:1.25}}});
});
