import { beforeEach, describe, expect, it, vi } from "vitest";
import { decodeSchedule } from "@/lib/schedule/weekly-schedule";

/*
  Ders programı uçları (11 Aralık 2026, L-5): okuma kredisi `withCreditCharge` ile ayrılır, okunamazsa iade edilir ve
  hiçbir şey kaydedilmez; kayıt yalnız onay ekranından (PUT), öteki tercih anahtarları korunarak.
*/

const state = {
  metadata: { teacher_character: "aras", learning_preferences: { other: true } } as Record<string, unknown>,
  updates: [] as unknown[],
  updateError: null as { message: string } | null,
  charges: [] as { actionCode: string; key: string }[],
  refunds: 0,
  readResult: "ok" as "ok" | "unreadable" | "fail",
};

vi.mock("@/lib/api/guards", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/api/guards")>()),
  withUser: async () => ({
    ok: true,
    ctx: {
      userId: "u1",
      userMetadata: state.metadata,
      service: {},
      supabase: {
        auth: {
          updateUser: async (patch: unknown) => {
            state.updates.push(patch);
            return { error: state.updateError };
          },
        },
      },
    },
  }),
}));

vi.mock("@/lib/solve/solve-form-image", () => ({
  pickSolveImage: (form: FormData) => {
    const file = form.get("file");
    return file instanceof File ? { ok: true, uploaded: file, documentId: undefined } : { ok: true, uploaded: null, documentId: undefined };
  },
  loadSolveImage: async () => ({ ok: true, imageDataUrl: "data:image/jpeg;base64,AAAA" }),
}));

vi.mock("@/lib/credits/service", () => ({
  withCreditCharge: async (params: { actionCode: string; idempotencyKey: string; execute: (charge: { reservationId: string; cost: number }) => Promise<unknown> }) => {
    state.charges.push({ actionCode: params.actionCode, key: params.idempotencyKey });
    try {
      const value = await params.execute({ reservationId: "r1", cost: 2 });
      return { ok: true, value, charged: 2, reused: false, reservationId: "r1" };
    } catch (error) {
      state.refunds += 1;
      throw error;
    }
  },
}));

vi.mock("@/lib/schedule/schedule-reader", async (importOriginal) => {
  const real = await importOriginal<typeof import("@/lib/schedule/schedule-reader")>();
  return {
    ...real,
    readScheduleImage: async () => {
      if (state.readResult === "unreadable") throw new real.ScheduleUnreadableError();
      if (state.readResult === "fail") throw new Error("timeout");
      return [{ day: 1, start: "08:30", end: "09:10", subject: "Matematik" }];
    },
  };
});

function photoRequest(requestId = "req-12345678") {
  const form = new FormData();
  form.set("file", new File([new Uint8Array([1, 2, 3])], "program.jpg", { type: "image/jpeg" }));
  form.set("requestId", requestId);
  return new Request("https://cortexplus.app/api/schedule/read", { method: "POST", body: form });
}

describe("ders programı uçları", () => {
  beforeEach(() => {
    state.metadata = { teacher_character: "aras", learning_preferences: { other: true } };
    state.updates = [];
    state.updateError = null;
    state.charges = [];
    state.refunds = 0;
    state.readResult = "ok";
  });

  it("okuma: 2 Kredi ayrılır (aynı istek kimliğiyle tek anahtar), tablo döner, hiçbir şey kaydedilmez", async () => {
    const { POST } = await import("@/app/api/schedule/read/route");
    const response = await POST(photoRequest());
    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({ entries: [{ day: 1, start: "08:30", end: "09:10", subject: "Matematik" }], charged: 2 });
    expect(state.charges).toEqual([{ actionCode: "SCHEDULE_PHOTO_READ", key: "schedule_photo:u1:req-12345678" }]);
    expect(state.updates).toHaveLength(0);
  });

  it("okunamayan fotoğraf: 422, kredi iade, kayıt yok", async () => {
    state.readResult = "unreadable";
    const { POST } = await import("@/app/api/schedule/read/route");
    const response = await POST(photoRequest());
    expect(response.status).toBe(422);
    expect(await response.json()).toMatchObject({ code: "schedule_unreadable", refunded: true });
    expect(state.refunds).toBe(1);
    expect(state.updates).toHaveLength(0);
  });

  it("çağrı düşerse 503 ve iade", async () => {
    state.readResult = "fail";
    const { POST } = await import("@/app/api/schedule/read/route");
    const response = await POST(photoRequest());
    expect(response.status).toBe(503);
    expect(state.refunds).toBe(1);
  });

  it("fotoğraf yoksa ya da telefondan belge kimliğiyle gelirse 400, kredi yok", async () => {
    const { POST } = await import("@/app/api/schedule/read/route");
    const empty = new FormData();
    expect((await POST(new Request("https://cortexplus.app/api/schedule/read", { method: "POST", body: empty }))).status).toBe(400);
    const withDocument = new FormData();
    withDocument.set("documentId", "11111111-1111-4111-8111-111111111111");
    expect((await POST(new Request("https://cortexplus.app/api/schedule/read", { method: "POST", body: withDocument }))).status).toBe(400);
    expect(state.charges).toHaveLength(0);
  });

  it("kaydetme: temizlenmiş tablo, öteki tercih anahtarları korunur; boş liste programı siler", async () => {
    const { PUT, GET } = await import("@/app/api/schedule/route");
    const save = await PUT(
      new Request("https://cortexplus.app/api/schedule", {
        method: "PUT",
        body: JSON.stringify({ entries: [{ day: 3, start: "09:00", end: "09:40", subject: "Fizik - Ahmet Bey" }] }),
      }),
    );
    expect(save.status).toBe(200);
    const patch = state.updates[0] as { data: { learning_preferences: Record<string, unknown> } };
    expect(patch.data.learning_preferences.other).toBe(true);
    expect(decodeSchedule(patch.data.learning_preferences.weeklySchedule)).toEqual([{ day: 3, start: "09:00", end: "09:40", subject: "Fizik" }]);
    expect(Object.keys(patch.data)).toEqual(["learning_preferences"]);

    state.metadata = { learning_preferences: patch.data.learning_preferences };
    expect(await (await GET(new Request("https://cortexplus.app/api/schedule"))).json()).toEqual({
      entries: [{ day: 3, start: "09:00", end: "09:40", subject: "Fizik" }],
    });

    await PUT(new Request("https://cortexplus.app/api/schedule", { method: "PUT", body: JSON.stringify({ entries: [] }) }));
    const cleared = state.updates[1] as { data: { learning_preferences: Record<string, unknown> } };
    expect("weeklySchedule" in cleared.data.learning_preferences).toBe(false);
  });

  it("geçerli satırı olmayan liste 400; kayıt yapılmaz", async () => {
    const { PUT } = await import("@/app/api/schedule/route");
    const response = await PUT(
      new Request("https://cortexplus.app/api/schedule", {
        method: "PUT",
        body: JSON.stringify({ entries: [{ day: 1, start: "10:00", end: "09:00", subject: "Kimya" }] }),
      }),
    );
    expect(response.status).toBe(400);
    expect(state.updates).toHaveLength(0);
  });
});
