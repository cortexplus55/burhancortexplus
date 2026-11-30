import { beforeEach, describe, expect, it, vi } from "vitest";
import type { SolveEvent } from "@/lib/solve/solve-run";

/*
  Sor ekranı stres testi (30 Kasım 2026): /ogretmen ve /soru-coz'da fotoğraf akışı ve yazılı soru.

  - Telefondan (QR) gelen fotoğraf soru çözücüye gider: istek `documentId` taşır, sunucu belgenin sahibini denetleyip
    depodan okur (başkasının belgesi, silinmiş belge, görüntü olmayan dosya geri çevrilir).
  - 3-10 MB telefon fotoğrafı küçültmeden sonra sınırı aşarsa daha küçük boy denenir; olmazsa istek atılmaz ve öğrenci
    nedenini görür ("soruyu yaz" değil).
  - Sunucunun 400'ü kendi cümlesiyle gelir; HEIC sunucuda çevrilir.
  - Yazılı soru okunamazsa fotoğraf uyarısı değil "Sorun eksik görünüyor" uyarısı.
  Örnekler sentetik; model, kredi ve depo sahte.
*/

vi.mock("server-only", () => ({}));

const image = await import("@/lib/solve/solve-image");

describe("fotoğraf sınırı ve türü (istemci ve sunucu aynı)", () => {
  it("tür boşsa uzantıdan; HEIC sunucuya gidebilir, GIF gidemez; 4 MB üstü büyük", () => {
    expect(image.solveImageType({ name: "IMG_1.JPG", type: "" })).toBe("image/jpeg");
    expect(image.solveImageType({ name: "a.heic", type: "" })).toBe("image/heic");
    expect(image.solveImageType({ name: "x", type: "image/jpg" })).toBe("image/jpeg");
    expect(image.solveImageProblem({ name: "a.heic", type: "image/heic", size: 2_000_000 })).toBeNull();
    expect(image.solveImageProblem({ name: "a.gif", type: "image/gif", size: 10 })).toBe("unsupported");
    expect(image.solveImageProblem({ name: "a.jpg", type: "image/jpeg", size: image.SOLVE_MAX_IMAGE_BYTES + 1 })).toBe("too_large");
    expect(image.solveImageProblemMessage("too_large")).toBe(image.SOLVE_IMAGE_TOO_LARGE);
  });

  it("yazılı soru uyarısı fotoğrafı anmaz", () => {
    expect(image.SOLVE_INCOMPLETE_TEXT).toBe("Sorun eksik görünüyor; bilinenleri veya denklemi biraz daha net yazar mısın?");
    expect(image.SOLVE_INCOMPLETE_TEXT).not.toMatch(/fotoğraf/i);
  });
});

/* ---------- istemci: küçültme güvencesi ve istek ---------- */

describe("istemci: requestSolve", () => {
  async function loadClient(compress: { size: number; type: string } | null, fallbacks: (number | null)[]) {
    vi.resetModules();
    const encode = vi.fn(async (_file: File, step: { maxSide: number }) => {
      const size = fallbacks.shift();
      return size == null ? null : { blob: new Blob([new Uint8Array(size)], { type: "image/jpeg" }), width: step.maxSide, height: step.maxSide };
    });
    vi.doMock("@/lib/upload/compress-image", async (importOriginal) => ({
      ...(await importOriginal<typeof import("@/lib/upload/compress-image")>()),
      compressImageForUpload: vi.fn(async (file: File) =>
        compress ? new File([new Uint8Array(compress.size)], file.name, { type: compress.type }) : file,
      ),
      encodeImage: encode,
    }));
    const client = await import("@/lib/solve/solve-client");
    return { client, encode };
  }

  function stubFetch(response: () => Response) {
    const fetchMock = vi.fn(async (_url: string, init?: RequestInit) => {
      void init;
      return response();
    });
    vi.stubGlobal("fetch", fetchMock);
    return fetchMock;
  }

  const stream = () =>
    new Response(`${JSON.stringify({ type: "done", ms: 1 })}\n`, { status: 200, headers: { "Content-Type": "application/x-ndjson" } });

  beforeEach(() => {
    vi.unstubAllGlobals();
  });

  it("küçültülmüş fotoğraf sınırın altındaysa o gider", async () => {
    const { client, encode } = await loadClient({ size: 600_000, type: "image/jpeg" }, []);
    const file = await client.solveUploadFile(new File([new Uint8Array(10)], "foto.jpg", { type: "image/jpeg" }));
    expect(file.size).toBe(600_000);
    expect(encode).not.toHaveBeenCalled();
  });

  it("küçültme sonrası hâlâ büyükse daha küçük boy denenir (1400, sonra 1024 px)", async () => {
    const { client, encode } = await loadClient({ size: 6_000_000, type: "image/jpeg" }, [5_000_000, 900_000]);
    const file = await client.solveUploadFile(new File([new Uint8Array(10)], "foto.png", { type: "image/png" }));
    expect(file.size).toBe(900_000);
    expect(file.type).toBe("image/jpeg");
    expect(file.name).toBe("foto.jpg");
    expect(encode.mock.calls.map((call) => call[1])).toEqual([
      { maxSide: 1400, quality: 0.75 },
      { maxSide: 1024, quality: 0.7 },
    ]);
  });

  it("hiçbir boy sığmazsa istek atılmaz; öğrenci fotoğrafın büyük olduğunu görür (soruyu yaz değil)", async () => {
    const { client } = await loadClient({ size: 6_000_000, type: "image/jpeg" }, [null, null]);
    const fetchMock = stubFetch(stream);
    const events: SolveEvent[] = [];
    await client.requestSolve({ file: new File([new Uint8Array(10)], "foto.jpg", { type: "image/jpeg" }) }, (event) => events.push(event));
    expect(fetchMock).not.toHaveBeenCalled();
    expect(events).toEqual([{ type: "error", code: "image_too_large", message: image.SOLVE_IMAGE_TOO_LARGE, status: 400 }]);
  });

  it("çözülemeyen HEIC sınırın altındaysa olduğu gibi gider (sunucu çevirir)", async () => {
    const { client } = await loadClient(null, []);
    const heic = new File([new Uint8Array(2_000_000)], "IMG_2.HEIC", { type: "image/heic" });
    expect(await client.solveUploadFile(heic)).toBe(heic);
  });

  it("telefondan gelen fotoğraf: istek dosya değil belge kimliği taşır", async () => {
    const { client } = await loadClient(null, []);
    const fetchMock = stubFetch(stream);
    await client.requestSolve({ documentId: "11111111-2222-4333-8444-555555555555", toChat: true }, () => undefined);
    const body = fetchMock.mock.calls[0]?.[1]?.body as FormData;
    expect(body.get("documentId")).toBe("11111111-2222-4333-8444-555555555555");
    expect(body.get("file")).toBeNull();
    expect(body.get("chat")).toBe("1");
  });

  it("sunucunun 400'ü kendi cümlesiyle; genel 400'de yazı/fotoğraf ipucu", async () => {
    const { client } = await loadClient(null, []);
    stubFetch(() => Response.json({ error: image.SOLVE_IMAGE_UNSUPPORTED, code: "image_unsupported" }, { status: 400 }));
    const first: SolveEvent[] = [];
    await client.requestSolve({ text: "kısa" }, (event) => first.push(event));
    expect(first[0]).toMatchObject({ type: "error", code: "image_unsupported", message: image.SOLVE_IMAGE_UNSUPPORTED });

    stubFetch(() => Response.json({ code: "invalid_input" }, { status: 400 }));
    const second: SolveEvent[] = [];
    await client.requestSolve({ text: "kısa" }, (event) => second.push(event));
    expect(second[0]).toMatchObject({ type: "error", message: image.SOLVE_TEXT_TOO_SHORT });
  });
});

/* ---------- sunucu: /api/ai/solve ---------- */

const OWNER = "u1";
const DOC_ID = "11111111-2222-4333-8444-555555555555";
const runSolveMock = vi.fn(async (_input: { imageDataUrl?: string; work?: string }, emit: (event: SolveEvent) => void) => {
  emit({ type: "done", ms: 1 });
});

type Doc = { id: string; user_id: string; file_name: string; mime_type: string; storage_path: string; deleted_at: string | null; part_of: null };

function serviceWith(doc: Doc | null, bytes = new Uint8Array([0xff, 0xd8, 0xff])) {
  const download = vi.fn(async () => ({ data: new Blob([bytes]), error: null }));
  const service = {
    from: () => ({
      select: () => ({ eq: () => ({ maybeSingle: async () => ({ data: doc }) }) }),
    }),
    storage: { from: () => ({ download }) },
  };
  return { service, download };
}

async function loadRoute(service: unknown, heic: (buffer: Buffer, mime: string) => Promise<{ buffer: Buffer; mimeType: string } | null>) {
  vi.resetModules();
  vi.doMock("server-only", () => ({}));
  vi.doMock("@/lib/api/guards", () => ({
    withUser: vi.fn(async () => ({ ok: true, ctx: { userId: OWNER, service } })),
    errorResponse: (status: number, code: string) => Response.json({ code }, { status }),
  }));
  vi.doMock("@/lib/admin/feature-flags", () => ({ isFeatureEnabled: vi.fn(async () => false) }));
  vi.doMock("@/lib/ai/moderation", () => ({ moderate: vi.fn(async () => ({ action: "allow" })) }));
  vi.doMock("@/lib/abuse/record", () => ({ recordAbuse: vi.fn() }));
  vi.doMock("@/lib/ai/conversation-title", () => ({ titleConversation: vi.fn() }));
  vi.doMock("@/lib/solve/solve-chat-save", () => ({ saveSolveToChat: vi.fn(async () => null) }));
  vi.doMock("@/lib/solve/solve-run", () => ({ runSolve: runSolveMock }));
  vi.doMock("@/lib/documents/vision-image", () => ({ visionReadyImage: heic }));
  return (await import("@/app/api/ai/solve/route")).POST;
}

const passThrough = async (buffer: Buffer, mimeType: string) =>
  mimeType === "image/heic" ? { buffer, mimeType: "image/jpeg" } : { buffer, mimeType };

async function post(POST: (request: Request) => Promise<Response>, fields: { file?: File; documentId?: string; text?: string }) {
  const form = new FormData();
  if (fields.file) form.append("file", fields.file);
  if (fields.documentId) form.append("documentId", fields.documentId);
  if (fields.text) form.append("text", fields.text);
  const response = await POST(new Request("http://localhost/api/ai/solve", { method: "POST", body: form }));
  return { status: response.status, body: await response.text() };
}

const photoDoc = (extra: Partial<Doc> = {}): Doc => ({
  id: DOC_ID,
  user_id: OWNER,
  file_name: "IMG_0042.jpg",
  mime_type: "image/jpeg",
  storage_path: `${OWNER}/${DOC_ID}/IMG_0042.jpg`,
  deleted_at: null,
  part_of: null,
  ...extra,
});

describe("POST /api/ai/solve: telefon fotoğrafı ve dosya sınırları", () => {
  beforeEach(() => {
    // Gövdeli: `mockClear()` taklidi döndürür; vitest dönen fonksiyonu temizlik sanıp çağırır.
    runSolveMock.mockClear();
  });

  it("telefondan gelen kendi fotoğrafı depodan okunur, çözücüye görüntü olarak gider", async () => {
    const { service, download } = serviceWith(photoDoc());
    const POST = await loadRoute(service, passThrough);
    const result = await post(POST, { documentId: DOC_ID });
    expect(result.status).toBe(200);
    expect(download).toHaveBeenCalledWith(`${OWNER}/${DOC_ID}/IMG_0042.jpg`);
    expect(runSolveMock.mock.calls[0]?.[0].imageDataUrl).toMatch(/^data:image\/jpeg;base64,/);
  });

  it("başkasının, silinmiş ya da başka klasördeki belge geri çevrilir; depo okunmaz", async () => {
    for (const doc of [
      photoDoc({ user_id: "u2" }),
      photoDoc({ deleted_at: "2026-11-30T00:00:00Z" }),
      photoDoc({ storage_path: `u2/${DOC_ID}/IMG_0042.jpg` }),
      null,
    ]) {
      const { service, download } = serviceWith(doc);
      const POST = await loadRoute(service, passThrough);
      const result = await post(POST, { documentId: DOC_ID });
      expect(result.status).toBe(400);
      expect(JSON.parse(result.body)).toMatchObject({ code: "image_missing", error: image.SOLVE_DOCUMENT_MISSING });
      expect(download).not.toHaveBeenCalled();
      expect(runSolveMock).not.toHaveBeenCalled();
    }
  });

  it("görüntü olmayan belge (PDF) çözücüye gitmez", async () => {
    const { service } = serviceWith(photoDoc({ file_name: "not.pdf", mime_type: "application/pdf" }));
    const POST = await loadRoute(service, passThrough);
    const result = await post(POST, { documentId: DOC_ID });
    expect(result.status).toBe(400);
    expect(JSON.parse(result.body)).toMatchObject({ code: "image_unsupported" });
  });

  it("4 MB'ı aşan dosya kendi cümlesiyle 400; HEIC sunucuda JPEG'e çevrilir", async () => {
    const { service } = serviceWith(null);
    const POST = await loadRoute(service, passThrough);
    const big = new File([new Uint8Array(image.SOLVE_MAX_IMAGE_BYTES + 1)], "foto.jpg", { type: "image/jpeg" });
    const tooBig = await post(POST, { file: big });
    expect(tooBig.status).toBe(400);
    expect(JSON.parse(tooBig.body)).toMatchObject({ code: "image_too_large", error: image.SOLVE_IMAGE_TOO_LARGE });

    const heic = new File([new Uint8Array([1, 2, 3])], "IMG.HEIC", { type: "image/heic" });
    const converted = await post(POST, { file: heic });
    expect(converted.status).toBe(200);
    expect(runSolveMock.mock.calls.at(-1)?.[0].imageDataUrl).toMatch(/^data:image\/jpeg;base64,/);
  });

  it("çevrilemeyen fotoğraf 400 image_unsupported; çözücü çalışmaz", async () => {
    const { service } = serviceWith(null);
    const POST = await loadRoute(service, async () => null);
    const result = await post(POST, { file: new File([new Uint8Array([1])], "IMG.HEIC", { type: "image/heic" }) });
    expect(result.status).toBe(400);
    expect(JSON.parse(result.body)).toMatchObject({ code: "image_unsupported" });
    expect(runSolveMock).not.toHaveBeenCalled();
  });

  it("yazılı soru bugünkü gibi (dosya ve belge yok)", async () => {
    const { service } = serviceWith(null);
    const POST = await loadRoute(service, passThrough);
    expect((await post(POST, { text: "2x + 6 = 14 ise x kaçtır?" })).status).toBe(200);
    expect(runSolveMock.mock.calls[0]?.[0].imageDataUrl).toBeUndefined();
  });
});

/* ---------- çözücü: okunamayan yazılı soru ---------- */

describe("runSolve: okunamayan soru", () => {
  async function runWith(input: { text?: string; image?: boolean }) {
    vi.resetModules();
    vi.doMock("server-only", () => ({}));
    vi.doMock("@/lib/ai/openai-client", () => ({
      openaiClient: () => ({
        chat: {
          completions: {
            create: vi.fn(async () => ({
              choices: [{ message: { content: JSON.stringify({ readable: false }) } }],
              usage: { prompt_tokens: 1, completion_tokens: 1 },
            })),
          },
        },
      }),
    }));
    vi.doMock("@/lib/billing/entitlements", () => ({ isPremiumUser: vi.fn(async () => false) }));
    vi.doMock("@/lib/credits/service", () => ({
      reserveCredits: vi.fn(async () => ({ ok: true, reservationId: "r1" })),
      commitCredits: vi.fn(async () => undefined),
      refundCredits: vi.fn(async () => undefined),
      recordUsage: vi.fn(async () => undefined),
      refusalCode: vi.fn(() => "insufficient_credits"),
    }));
    vi.doMock("@/lib/learning/fast-access", () => ({ fastAllowedFor: vi.fn(async () => false) }));
    vi.doMock("@/lib/learning/student-pedagogy", async (importOriginal) => ({
      ...(await importOriginal<typeof import("@/lib/learning/student-pedagogy")>()),
      studentPedagogyBlock: vi.fn(async () => ""),
    }));
    vi.doMock("@/lib/ai/generation-slots", () => ({ withGenerationSlot: async (_kind: string, run: () => Promise<void>) => run() }));
    const recordUnreadablePhoto = vi.fn(async () => undefined);
    vi.doMock("@/lib/billing/photo-abuse-guard", () => ({ recordUnreadablePhoto }));
    // Uç testlerinin sahte çözücüsü `resetModules` ile silinmez: gerçek çözücü için kayıt kaldırılır.
    vi.doUnmock("@/lib/solve/solve-run");
    const { runSolve } = await import("@/lib/solve/solve-run");
    const events: SolveEvent[] = [];
    await runSolve(
      {
        service: {} as never,
        userId: "u1",
        idempotencyKey: "solve:u1:op",
        ...(input.image ? { imageDataUrl: "data:image/png;base64,AAAA" } : {}),
        ...(input.text ? { text: input.text } : {}),
      },
      (event) => events.push(event),
    );
    return { error: events.find((event) => event.type === "error") as Extract<SolveEvent, { type: "error" }> | undefined, recordUnreadablePhoto };
  }

  it("yazılı eksik soru: 'Sorun eksik görünüyor', fotoğraf sayacına yazılmaz", async () => {
    const { error, recordUnreadablePhoto } = await runWith({ text: "x kaçtır?" });
    expect(error).toMatchObject({ code: "incomplete_text", message: image.SOLVE_INCOMPLETE_TEXT, status: 422 });
    expect(recordUnreadablePhoto).not.toHaveBeenCalled();
  });

  it("okunamayan fotoğraf: fotoğraf uyarısı ve sayaç", async () => {
    const { error, recordUnreadablePhoto } = await runWith({ image: true });
    expect(error).toMatchObject({ code: "unreadable", message: image.SOLVE_UNREADABLE_PHOTO });
    expect(recordUnreadablePhoto).toHaveBeenCalledWith("u1");
  });
});
