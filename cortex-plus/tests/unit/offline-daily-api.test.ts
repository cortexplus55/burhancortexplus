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
