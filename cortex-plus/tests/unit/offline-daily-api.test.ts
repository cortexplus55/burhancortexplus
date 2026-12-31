import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { GET, POST } from "@/app/api/learning/offline-study/route";
import { makeFakeDb } from "./helpers/fake-supabase";

const owner = vi.hoisted(() => vi.fn());
const audio = vi.hoisted(() => vi.fn());
vi.mock("@/lib/api/guards", () => ({
  withUser: owner, errorResponse: (status: number, code: string) => Response.json({ code }, { status }),
}));
vi.mock("@/lib/learning/audio-cache", () => ({ cachedAudioOnly: audio }));
vi.mock("@/lib/learning/lesson-v3", () => ({ readLessonV2: (value: unknown) => value }));
vi.mock("@/lib/learning/podcast-script", () => ({ normalizeChapters: () => [1], flattenLines: () => [{ speaker: "ada", text: "Giriş" }] }));
vi.mock("@/lib/learning/podcast-speech", () => ({ podcastLineSpeech: () => "Giriş" }));
const id = (n: number) => "00000000-0000-4000-8000-00000000000" + n;
const user = id(1), prep = id(2);
const base = { user_id: user, exam_prep_id: prep };
const seed = () => makeFakeDb({
  exam_preps: [{ id: prep, user_id: user, title: "Fizik" }],
  exam_prep_node_attempts: [
    { ...base, id: id(3), node_id: "l", "payload->>type": "lesson", payload: { type: "lesson", lesson: {
      title: "Basınç", sections: [{ heading: "Sıvılar", body: "Basınç artar", answerKey: "yasak" }], summary: ["Kısa özet"] } } },
    { ...base, id: id(4), node_id: "c", "payload->>type": "cards", payload: { type: "cards", cards: [{ front: "Ön", back: "Arka", extra: "yasak" }] } },
    { ...base, user_id: id(8), id: id(5), node_id: "d", "payload->>type": "cards", payload: { type: "cards", cards: [{ front: "yasak", back: "Arka" }] } },
  ],
  exam_prep_podcasts: [{ ...base, id: id(6), title: "Ses", chapters: [{}] }],
});
const url = "https://test.invalid/api/learning/offline-study";
const post = (ticket: string) => POST(new Request(url, { method: "POST", body: JSON.stringify({ ticket }) }));
let fake: ReturnType<typeof seed>;
beforeEach(() => {
  vi.stubEnv("APP_SECRET", "test-only-application-key-sample");
  fake = seed();
  owner.mockResolvedValue({ ok: true, ctx: { userId: user, service: fake.client } });
  audio.mockResolvedValue({ ok: true, tracks: [{ url: "https://storage.invalid" }] });
});
afterEach(() => vi.unstubAllEnvs());

describe("Günlük çevrimdışı paket API", () => {
  it("yalnız sahip olunan kayıtları ve mevcut sesleri içerir, puan ve kredi yollarına dokunmaz", async () => {
    const data = await (await GET(new Request(url))).json();
    expect(data.entries.map((entry: { kind: string }) => entry.kind)).toEqual(["lesson", "summary", "cards", "podcast"]);
    expect(JSON.stringify(data)).not.toContain(user);
    expect(JSON.stringify(data)).not.toContain("yasak");
    const { ticket } = data.entries[0];
    expect(await (await post(ticket)).json()).toEqual({ synced: true, duplicate: false });
    expect(fake.db.tables.adaptive_learning_events[0]).toMatchObject({
      user_id: user, exam_prep_id: prep, event_type: "offline_repeat", payload: { kind: "lesson", source: id(3) },
    });
    const insert = vi.fn().mockResolvedValue({ error: { code: "23505" } });
    const initial = fake.client.from;
    fake.client.from = (name: string) => name === "adaptive_learning_events" ? { insert } : initial(name);
    expect(await (await post(ticket)).json()).toEqual({ synced: true, duplicate: true });
    expect(insert.mock.calls[0][0].idempotency_key).toBe(fake.db.tables.adaptive_learning_events[0].idempotency_key);
    expect(fake.reservations()).toHaveLength(0);
    expect(fake.db.log.some(item => item.op === "update")).toBe(false);
  });

  it("eksik sesi üretmez, başkasının ya da artık silinmiş kaynağın biletiyle ilerleme yazmaz", async () => {
    audio.mockResolvedValue({ ok: false, reason: "not_cached" });
    const data = await (await GET(new Request(url))).json();
    expect(data.missingAudio).toBe(true);
    expect(data.entries).toHaveLength(3);
    const { ticket } = data.entries[0];
    owner.mockResolvedValueOnce({ ok: true, ctx: { userId: id(8), service: fake.client } });
    expect((await post(ticket)).status).toBe(404);
    fake.db.tables.exam_prep_node_attempts = [];
    expect((await post(ticket)).status).toBe(404);
    expect(fake.db.tables.adaptive_learning_events).toBeUndefined();
  });
});

describe("6.7 · takvimdeki gerçek kaynak",()=>{
  const schedule = async()=>{
    const { istanbulDay } = await import("@/lib/istanbul-day");
    const day = istanbulDay();
    fake.db.tables.exam_prep_nodes=[{id:"l",exam_prep_id:prep,status:"ready","session_meta->>calendarDate":day,
      session_meta:{topicId:"document-topic",topicTitle:"Eski etiket",calendarDate:day}}];
    fake.db.tables.exam_prep_topics=[
      {id:"topic",exam_prep_id:prep,document_topic_node_id:"document-topic",label:"Basınç"},
      {id:"other",exam_prep_id:prep,document_topic_node_id:"different",label:"Eski etiket"},
    ];
    fake.db.tables.exam_prep_node_attempts[0].topic_id="topic";
    fake.db.tables.exam_prep_node_attempts[1].topic_id="topic";
    fake.db.tables.exam_prep_node_attempts.push({...base,id:id(7),node_id:"else",topic_id:"other",
      "payload->>type":"cards",payload:{type:"cards",cards:[{front:"Alakasız",back:"Arka"}]}});
    fake.db.tables.exam_prep_podcasts=[
      {...base,id:id(8),title:"Alakasız",topic_label:"Eski etiket",created_at:"2026-01-04",chapters:[{}]},
      {...base,id:id(6),title:"Doğru ses",topic_label:"Basınç",created_at:"2026-01-01",chapters:[{}]},
    ];
  };
  it("belgedeki konu düğümünü hazırlık kimliğine bağlar, aynı konunun hazır kartı ve podcast’ini alır",async()=>{
    await schedule();
    const pack=await (await GET(new Request(url))).json();
    expect(pack.today).toBe(true);
    expect(pack.entries.map((e:{kind:string})=>e.kind)).toEqual(["lesson","summary","cards","podcast"]);
    expect(pack.entries[2].cards).toEqual([{front:"Ön",back:"Arka"}]);
    expect(pack.entries[3].title).toBe("Doğru ses");
    expect(JSON.stringify(pack)).not.toMatch(/Alakasız|yasak|document-topic|Eski etiket/u);
    expect(await (await post(pack.entries[2].ticket)).json()).toMatchObject({synced:true});
    expect(fake.db.tables.adaptive_learning_events[0].payload).toMatchObject({kind:"cards",source:id(4)});
    expect(fake.reservations()).toHaveLength(0);
  });
  it("ayrı deste yoksa ders kartlarını olduğu gibi taşır, sınav cevabı ve başka konunun sesi pakete girmez",async()=>{
    await schedule();
    fake.db.tables.exam_prep_node_attempts[1].payload.building=true;
    fake.db.tables.exam_prep_node_attempts[0].payload.lesson.sections[0].cards=[
      {title:"Kuvvet",body:"Newton ile ölçülür.",answerKey:"gizli"},
      {title:"Alan",body:"Metrekare ile ölçülür."},
    ];
    fake.db.tables.exam_prep_podcasts=fake.db.tables.exam_prep_podcasts.slice(0,1);
    const pack=await (await GET(new Request(url))).json();
    expect(pack.entries.map((e:{kind:string})=>e.kind)).toEqual(["lesson","summary","cards"]);
    expect(pack.entries[2].cards[0]).toEqual({front:"Kuvvet",back:"Newton ile ölçülür."});
    expect(JSON.stringify(pack)).not.toMatch(/gizli|yasak|Alakasız/u);
  });
  it("bugünkü podcast adımının hazır sesine öncelik verir ve bileti aynı adımdan doğrular",async()=>{
    await schedule();
    fake.db.tables.exam_prep_node_attempts.push({...base,id:id(9),node_id:"l",topic_id:"topic",
      "payload->>type":"podcast",payload:{type:"podcast",title:"Bugünkü bölüm",chapters:[{}]}});
    const pack=await (await GET(new Request(url))).json();
    const episode=pack.entries.find((e:{kind:string})=>e.kind==="podcast");
    expect(episode.title).toBe("Bugünkü bölüm");
    expect((await post(episode.ticket)).status).toBe(200);
    fake.db.tables.exam_prep_node_attempts=fake.db.tables.exam_prep_node_attempts.filter(row=>row.id!==id(9));
    expect((await post(episode.ticket)).status).toBe(404);
    expect(fake.reservations()).toHaveLength(0);
  });
});
