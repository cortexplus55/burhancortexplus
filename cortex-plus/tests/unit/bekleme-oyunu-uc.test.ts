import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({ guard: vi.fn(), flag: vi.fn() }));
vi.mock("server-only", () => ({}));
vi.mock("@/lib/api/guards", () => ({
  withUser: mocks.guard,
  errorResponse: (status: number, code: string) => Response.json({ error: code, code }, { status }),
}));
vi.mock("@/lib/admin/feature-flags", () => ({ isFeatureEnabled: mocks.flag, SPACED_REVIEW_FLAG: "spaced_review" }));
vi.mock("@/lib/streak/record-activity", () => ({ recordUserActivity: vi.fn() }));
vi.mock("@/lib/learning/learning-tracking-persist", () => ({ recordReviewAnswerEvidence: vi.fn() }));

import { GET } from "@/app/api/learning/exam-prep/review/route";

/**
 * Bekleme oyunu ucu (5 Aralık 2026): `GET /api/learning/exam-prep/review?prepId=`. Salt okuma; yalnız kendi hazırlığı,
 * özellik kapalıyken boş liste, geçersiz kimlikte 400, sayı üst sınırı, cevap anahtarı yok, önbellek yok.
 */

const USER = "11111111-1111-4111-8111-111111111111";
const PREP = "22222222-2222-4222-8222-222222222222";

type Row = Record<string, unknown>;

function fakeService(tables: Record<string, Row[]>) {
  const from = (name: string) => {
    const filters: ((row: Row) => boolean)[] = [];
    let max = Infinity;
    const data = () => (tables[name] ?? []).filter((row) => filters.every((filter) => filter(row))).slice(0, max);
    const builder: Record<string, unknown> = {
      select: () => builder,
      eq: (col: string, value: unknown) => {
        filters.push((row) => row[col] === value);
        return builder;
      },
      lte: (col: string, value: string) => {
        filters.push((row) => String(row[col]) <= value);
        return builder;
      },
      order: () => builder,
      limit: (count: number) => {
        max = count;
        return builder;
      },
      maybeSingle: async () => ({ data: data()[0] ?? null, error: null }),
      then: (resolve: (value: unknown) => void, reject: (error: unknown) => void) =>
        Promise.resolve()
          .then(() => ({ data: data(), error: null }))
          .then(resolve, reject),
    };
    return builder;
  };
  return { from };
}

const item = (id: string): Row => ({
  id,
  user_id: USER,
  exam_prep_id: PREP,
  topic_label: "Atmosfer",
  source_kind: "quiz",
  source_ref: `a:quiz:${id}`,
  reason: "miss",
  item: {
    mode: "choice",
    prompt: `Soru ${id}`,
    options: ["Azot", "Karbondioksit", "Argon"],
    correct: ["Karbondioksit"],
    multi: false,
    explanation: "CO₂ ısıyı tutar.",
  },
  interval_step: 0,
  due_on: "2026-01-01",
  status: "active",
  ask_count: 0,
  lapse_count: 0,
});

function arrange(tables: Record<string, Row[]>, flag = true) {
  mocks.flag.mockResolvedValue(flag);
  mocks.guard.mockResolvedValue({ ok: true, ctx: { userId: USER, service: fakeService(tables) } });
}

const get = (query: string) => GET(new Request(`http://localhost/api/learning/exam-prep/review${query}`));

beforeEach(() => {
  mocks.guard.mockReset();
  mocks.flag.mockReset();
});

describe("GET /api/learning/exam-prep/review (bekleme oyunu)", () => {
  it("kendi hazırlığının sorularını verir; cevap anahtarı yok, önbellek yok", async () => {
    arrange({ exam_preps: [{ id: PREP, user_id: USER, exam_date: "2099-01-01" }], exam_prep_review_items: [item("a"), item("b")] });
    const res = await get(`?prepId=${PREP}`);
    expect(res.status).toBe(200);
    expect(res.headers.get("cache-control")).toBe("no-store");
    const body = (await res.json()) as { items: { id: string; prompt: string }[] };
    expect(body.items.map((entry) => entry.id).sort()).toEqual(["a", "b"]);
    expect(JSON.stringify(body)).not.toContain("correct");
    expect(JSON.stringify(body)).not.toContain("explanation");
  });

  it("limit üst sınırı: en çok 5 soru; 5'ten büyük istek reddedilir", async () => {
    const items = Array.from({ length: 9 }, (_, n) => item(`i-${n}`));
    arrange({ exam_preps: [{ id: PREP, user_id: USER, exam_date: "2099-01-01" }], exam_prep_review_items: items });
    expect(((await (await get(`?prepId=${PREP}&limit=5`)).json()) as { items: unknown[] }).items).toHaveLength(5);
    expect((await get(`?prepId=${PREP}&limit=6`)).status).toBe(400);
  });

  it("geçersiz ya da eksik kimlik 400; başkasının hazırlığı 404", async () => {
    arrange({ exam_preps: [{ id: PREP, user_id: "99999999-9999-4999-8999-999999999999", exam_date: null }], exam_prep_review_items: [item("a")] });
    expect((await get("")).status).toBe(400);
    expect((await get("?prepId=abc")).status).toBe(400);
    expect((await get(`?prepId=${PREP}`)).status).toBe(404);
  });

  it("özellik anahtarı kapalıysa ya da okunamıyorsa boş liste (200)", async () => {
    arrange({ exam_preps: [{ id: PREP, user_id: USER, exam_date: null }], exam_prep_review_items: [item("a")] }, false);
    expect(await (await get(`?prepId=${PREP}`)).json()).toEqual({ items: [] });
    mocks.flag.mockRejectedValue(new Error("down"));
    expect(await (await get(`?prepId=${PREP}`)).json()).toEqual({ items: [] });
  });

  it("oturumsuz istek rotanın koruyucusundan döner", async () => {
    mocks.guard.mockResolvedValue({ ok: false, response: Response.json({ error: "unauthorized" }, { status: 401 }) });
    expect((await get(`?prepId=${PREP}`)).status).toBe(401);
  });
});
