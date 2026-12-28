import { EventEmitter } from "node:events";
import { randomUUID } from "node:crypto";
import type { WebSocket as Peer } from "ws";
import { PDFDocument } from "pdf-lib";
import { beforeAll, expect, it, vi } from "vitest";
import { extractText } from "@/lib/documents/extract-text";
import { makeFakeDb } from "./helpers/fake-supabase";
import { createVoiceSession, defaultRealtimeDeps, endRealtimeSession, voiceCreateBodySchema } from "@/lib/tutor/realtime/session";
import { memoryStore, type RealtimeSessionState } from "@/lib/tutor/realtime/store";
import { voiceTurnDeps } from "@/lib/tutor/realtime/voice-turn-deps";
import { voiceTurnStream } from "@/lib/tutor/realtime/voice-turn-response";
import { serveLiveVoice } from "@/lib/tutor/realtime/live-voice-server";
import type { VoiceTurnEvent } from "@/lib/tutor/realtime/config";

// Gerçek PDF okuyucu, oturum, iki taşıma yolu, gömme bağdaştırıcısı ve model istek gövdesi.
// Sınırdaki taklitler ses tanıma, dış model, veritabanı/RPC ve seslendirme.
const { completion, embedding } = vi.hoisted(() => ({
  completion: vi.fn<(input: { messages: unknown[]; tools?: unknown[] }) => Promise<unknown[]>>(async () => [
    { choices: [{ delta: { content: "Örnek yanıt.\n[[tahta|concept|Deney|Ölçüm]]" } }] },
  ]),
  embedding: vi.fn(async () => ({ data: [{ index: 0, embedding: [1] }] })),
}));
vi.mock("next/server", async (original) => ({ ...await original<typeof import("next/server")>(), after: vi.fn() }));
vi.mock("@/lib/env", async original => {
  const actual = await original<typeof import("@/lib/env")>();
  return { ...actual, env: { ...actual.env, OPENAI_API_KEY: "offline" } };
});
vi.mock("@/lib/ai/openai-client", () => ({
  openaiClient: () => ({ baseURL: "offline", embeddings: { create: embedding }, chat: { completions: { create: completion } } }),
}));
vi.mock("@/lib/ai/speech", async original => ({
  ...await original<typeof import("@/lib/ai/speech")>(), prepareSpeech: vi.fn(),
}));

const userId = randomUUID(), other = randomUUID(), prepA = randomUUID(), prepB = randomUUID();
const A = randomUUID(), B = randomUUID(), foreign = randomUUID(), removed = randomUUID();
const conversationId = randomUUID();
const question = "Notuma göre deneyde kaç mililitre su var?";
const pages = new Map<string, string>();
beforeAll(async () => {
  for (const [id, ml] of [[A, 12], [B, 48]] as const) {
    const pdf = await PDFDocument.create();
    pdf.addPage().drawText("Deneyde " + ml + " ml su var.", { x: 60, y: 500 });
    const read = await extractText(Buffer.from(await pdf.save()), "application/pdf");
    expect(read.pages).toEqual(["Deneyde " + ml + " ml su var."]);
    pages.set(id, read.pages[0]!);
  }
});

function fixture() {
  const { client, db } = makeFakeDb({
    exam_preps: [
      { id: prepA, user_id: userId, title: "Deney A", document_id: A },
      { id: prepB, user_id: userId, title: "Deney B", document_id: A, source_document_ids: [B, B, foreign, removed] },
    ],
    documents: [A, B, foreign, removed].map(id => ({
      id, file_name: id === A ? "A.pdf" : "B.pdf", user_id: id === foreign ? other : userId, status: "completed", deleted_at: id === removed ? "2020-01-01" : null,
    })),
    conversations: [{ id: conversationId, user_id: userId }],
    tutor_conversation_preps: [{ conversation_id: conversationId, user_id: userId, prep_id: prepA }],
    messages: [{ conversation_id: conversationId, user_id: userId, role: "assistant", content: "A notunda 12 ml.", citations: [{ documentId: A }] }],
  });
  const consent = { revision: "consent-1", transcript: true, board: true };
  // Geçmiş kaydı artık belge eşleştirme sonucunu değil konuşma kimliğini döndüren
  // ayrı bir RPC. Gerçek kaynak atıfları korunur, yalnız kayıt etiketi eklenir.
  const rpc = vi.fn(async (name: string, input: Record<string, unknown>) => {
    if (name === "store_voice_history") {
      expect(input.p_user).toBe(userId);
      expect(input.p_conversation).toBe(conversationId);
      expect(input.p_consent).toEqual(consent);
      expect(input.p_session).toEqual(expect.any(String));
      expect(input.p_rows).toEqual(expect.arrayContaining([expect.objectContaining({ role: "assistant" })]));
      const rows = input.p_rows as { role: string; content: string; citations: unknown[]; created_at: string }[];
      await client.from("messages").insert(rows.map(row => ({
        ...row, user_id: input.p_user, conversation_id: input.p_conversation,
        citations: [...row.citations, { kind: "voice_history_v1" }],
      })));
      return { data: conversationId, error: null };
    }
    return {
      data: [B, A].filter(id => !input.p_document_id || id === input.p_document_id).map(id => ({
        document_id: id, file_name: id === A ? "A.pdf" : "B.pdf",
        page_number: 1, content: pages.get(id), similarity: id === A ? 0.86 : 0.9,
      })), error: null,
    };
  });
  const service = { ...client, rpc };
  const store = memoryStore();
  const charge = vi.fn();
  const config = defaultRealtimeDeps({
    store, apiKey: "offline", gift: undefined, schedule: vi.fn(), charge,
    access: async () => ({ kind: "paid" }), balance: async () => 80,
  });
  const create = (body: object) => createVoiceSession(service, config, { userId, consent, body: voiceCreateBodySchema.parse(body) });
  async function start(body: object) {
    const result = await create(body);
    if (!result.body.ok) throw new Error(result.body.code);
    const row = await store.get(result.body.sessionId);
    if (!row.ok || !row.value) throw new Error("no session");
    return { ...row.value, connectedAt: Date.now(), minutes: [{ minute: 1, key: "offline", charged: 1, settle: "charged" }] } as RealtimeSessionState;
  }
  async function turn(state: RealtimeSessionState, via: "live" | "file", text = question,
    history: { role: "user" | "assistant"; text: string }[] = []) {
    completion.mockClear();
    embedding.mockClear();
    rpc.mockClear();
    const speech = { text, uncertain: [], seconds: 2, confidence: 1, fallback: false, model: "offline" };
    const engine = voiceTurnDeps(service, userId, { screen: false, record: async () => {} });
    const web = vi.fn(async () => ({ text: "Başka bir değer" }));
    Object.assign(engine.deps, {
      stt: async () => speech, tts: async () => ({ audio: Buffer.alloc(50), chars: 12 }),
      searchWeb: web, log: vi.fn(), prepareVoice: undefined, filler: async () => null,
    });
    const events: VoiceTurnEvent[] = [];
    if (via === "live") {
      const peer = Object.assign(new EventEmitter(), { readyState: 1, bufferedAmount: 0,
        close: vi.fn(), send: (s: string) => events.push(JSON.parse(s)) });
      const done = serveLiveVoice(peer as unknown as Peer, {
        session: async () => state, engine: async () => engine,
        transcribe: () => ({ result: Promise.resolve(speech), push: vi.fn(), finish: vi.fn() }),
      });
      peer.emit("message", Buffer.from(state.id), false);
      peer.emit("message", Buffer.from(JSON.stringify({ sessionId: state.id, speed: 1, opus: false, history })), false);
      peer.emit("message", Buffer.alloc(4800), true);
      peer.emit("message", Buffer.from("seal"), false);
      await done;
    } else {
      const res = await voiceTurnStream({
        ...engine, state, requestSignal: new AbortController().signal,
        body: { sessionId: state.id, kind: "speech", audioParts: [new File(["test"], "x.wav")],
          priorText: [], history, image: null, speed: 1, clientTiming: null, afterHoldMs: null, teacherRecent: null, stream: false },
      });
      for (const line of (await res.text()).trim().split("\n")) events.push(JSON.parse(line));
    }
    const request = completion.mock.calls[0]?.[0];
    const prompt = JSON.stringify(request?.messages ?? []);
    const card = events.find(event => event.t === "card")?.card;
    const reply = events.find(event => event.t === "done")?.text;
    return { prompt, request, card, reply, web };
  }
  const save = (sessionId: string, text: string) => endRealtimeSession(service, config, {
    userId, consent, body: { sessionId, reason: "user", connected: true, turns: [{ role: "assistant", text }] },
  });
  return { db, create, start, turn, charge, rpc, save };
}

it.each(["live", "file"] as const)("aynı öğrencinin A → Genel → B geçişinde yalnız o not model isteğine girer (%s)", async via => {
  const h = fixture();
  const a = await h.turn(await h.start({ prepId: prepA, sourceMode: "mixed", conversationId }), via);
  expect(h.rpc).toHaveBeenCalledExactlyOnceWith("match_document_chunks", expect.objectContaining({ p_user_id: userId, p_document_id: A }));
  expect(a.prompt).toContain("Deneyde 12 ml su var.");
  expect(a.prompt).not.toContain("48 ml");
  expect(a.card?.match).toEqual({ name: "A.pdf", page: 1 });
  const general = await h.start({ prepId: prepA, documentId: A, sourceMode: "general", conversationId });
  const missing = await h.turn(general, via);
  expect(missing.reply).toContain("belge seçili değil");
  expect(missing.request).toBeUndefined();
  expect(embedding).not.toHaveBeenCalled();
  const broad = await h.turn(general, via, "Hacim nedir?");
  expect(broad.request).toBeDefined();
  expect(broad.prompt).not.toMatch(/12 ml|48 ml|Deney A|Deney B/);
  expect(h.rpc).not.toHaveBeenCalled();
  const b = await h.turn(await h.start({ prepId: prepB, sourceMode: "mixed", conversationId }), via);
  expect(h.rpc).toHaveBeenCalledExactlyOnceWith("match_document_chunks", expect.objectContaining({ p_user_id: userId, p_document_id: B }));
  expect(b.prompt).toContain("Deneyde 48 ml su var.");
  expect(b.prompt).not.toMatch(/12 ml|Deney A/);
  expect(b.card?.match).toEqual({ name: "B.pdf", page: 1 });
});

it.each(["live", "file"] as const)("yalnız belgem modunda dosya dışı sonuç, eşleşmeme ve web (%s)", async via => {
  const h = fixture();
  const state = await h.start({ documentId: B, sourceMode: "only", conversationId });
  const scoped = await h.turn(state, via, "Bugün deneyde kaç mililitre su var?");
  expect(scoped.web).not.toHaveBeenCalled();
  expect(scoped.request?.tools).toBeUndefined();
  expect(scoped.prompt).toContain("Yalnızca bu alıntılara dayan.");
  expect(scoped.prompt).toContain("48 ml");
  expect(scoped.prompt).not.toContain("12 ml");
  completion.mockResolvedValueOnce([{ choices: [{ delta: {
    tool_calls: [{ index: 0, function: { name: "arastir", arguments: "{}" } }],
  } }] }]);
  const attempted = await h.turn(state, via, "Web üzerinden araştır.");
  expect(attempted.web).not.toHaveBeenCalled();
  expect(completion).toHaveBeenCalledTimes(1);
  h.rpc.mockResolvedValueOnce({ data: [], error: null });
  const empty = await h.turn(state, via);
  expect(empty.reply).toContain("doğrulayamadım");
  expect(empty.request).toBeUndefined();
  h.rpc.mockResolvedValueOnce({ data: [{ document_id: A, file_name: "A.pdf", page_number: 1, content: pages.get(A), similarity: 1 }], error: null });
  const stray = await h.turn(state, via);
  expect(stray.request).toBeUndefined();
  expect(stray.card).toBeUndefined();
  expect(stray.reply).toContain("doğrulayamadım");
});

it("hazırlıktaki belirli bir dosya seçilince diğer dosyalar aranmaz", async () => {
  const h = fixture();
  h.db.tables.exam_preps![0]!.source_document_ids = [A, B];
  const a = await h.turn(await h.start({ prepId: prepA, documentId: B, sourceMode: "mixed" }), "file", "Deneyde kaç mililitre su var?");
  expect(a.prompt).toContain("48 ml");
  expect(a.prompt).not.toContain("12 ml");
  expect(h.rpc).toHaveBeenCalledTimes(1);
});

it("yabancı, silinmiş, hazırlık dışı, eksik ve işlenmekte olan kaynağa ücretli görüşme açılmaz", async () => {
  const h = fixture();
  h.db.tables.documents![0]!.status = "processing";
  for (const body of [{ documentId: foreign }, { documentId: removed }, { prepId: prepA, documentId: B }, { prepId: other }, {}, { documentId: A }]) {
    expect(await h.create({ ...body, sourceMode: "only" })).toMatchObject({ status: 409, body: { code: "source_unavailable", message: expect.stringContaining("kaynağa") } });
  }
  expect(h.charge).not.toHaveBeenCalled();
});

it("hazırlıkta not yoksa hesabın başka dosyalarını aramaz, genel soruları engellemez", async () => {
  const h = fixture();
  h.db.tables.exam_preps![0]!.document_id = null;
  const state = await h.start({ prepId: prepA, sourceMode: "mixed" });
  expect((await h.turn(state, "file")).reply).toContain("belge seçili değil");
  expect(h.rpc).not.toHaveBeenCalled();
  expect((await h.turn(state, "file", "Hacim nedir?")).request).toBeDefined();
  expect(h.rpc).not.toHaveBeenCalled();
});

it.each(["live", "file"] as const)("hazırlıktan sorulan yalın soruda da doğru PDF aranır (%s)", async via => {
  const h = fixture();
  const state = await h.start({ prepId: prepA, sourceMode: "mixed" });
  const answer = await h.turn(state, via, "Deneyde kaç mililitre su var?");
  expect(answer.prompt).toContain("Deneyde 12 ml su var.");
  expect(answer.prompt).not.toContain("48 ml");
  expect(answer.card?.match).toEqual({ name: "A.pdf", page: 1 });
  for (const text of ["Sesim geliyor mu?", "Genel olarak hacim nedir?", "Web'den araştır.", "Teşekkür ederim.", "Dur."]) {
    await h.turn(state, via, text);
    expect(h.rpc).not.toHaveBeenCalled();
  }
});

it("hazırlıksız PDF geçmişinden Genel’e kaynak taşınmaz, sıradan sohbet sürdürülebilir", async () => {
  const h = fixture();
  h.db.tables.tutor_conversation_preps = [];
  h.db.tables.messages = [];
  const a = await h.start({ documentId: A, sourceMode: "mixed", conversationId });
  expect((await h.save(a.id, "Deneyde 12 ml su var.")).body).toMatchObject({ saved: true, conversationId });
  expect(h.db.tables.messages[0]?.citations).toEqual([
    expect.objectContaining({ kind: "voice_source", documentId: A }), { kind: "voice_history_v1" },
  ]);
  const general = await h.start({ sourceMode: "general", conversationId });
  expect(general.seedHistory).toEqual([]);
  expect((await h.turn(general, "file", "Hacim nedir?")).prompt).not.toContain("12 ml");
  expect((await h.save(general.id, "Hacim, cismin kapladığı yerdir.")).body).toMatchObject({ saved: true, conversationId });
  expect(h.db.tables.messages[1]?.citations).toEqual([{ kind: "voice_history_v1" }]);
  const continued = await h.start({ sourceMode: "general", conversationId });
  expect(continued.seedHistory).toEqual([{ role: "assistant", text: "Hacim, cismin kapladığı yerdir." }]);
});

it.each(["live", "file"] as const)("aynı hazırlıktaki iki PDF’de ad, takip sorusu ve karşılaştırma (%s)", async via => {
  const h = fixture();
  h.db.tables.exam_preps![0]!.source_document_ids = [A, B];
  const named = "Yalnızca A.pdf dosyasına göre deneyde kaç mililitre su var?";
  const previous = [{ role: "user", text: "B.pdf kaç ml?" }, { role: "assistant", text: "B.pdf içinde 48 ml var." }] as const;
  for (const sourceMode of ["mixed", "only"]) {
    const state = await h.start({ prepId: prepA, sourceMode, conversationId });
    const a = await h.turn(state, via, named, [...previous]);
    expect(h.rpc).toHaveBeenCalledExactlyOnceWith("match_document_chunks", expect.objectContaining({ p_document_id: A }));
    expect(a.prompt).toContain("12 ml");
    expect(a.prompt).not.toMatch(/48 ml|B\.pdf/);
    expect(a.prompt).toContain("Yalnızca bu alıntılara dayan.");
    expect(a.card?.match).toEqual({ name: "A.pdf", page: 1 });
    const follow = await h.turn(state, via, "Peki kaç ml?", [
      ...previous, { role: "user", text: named }, { role: "assistant", text: "Deneydeki su miktarını mı soruyorsun?" },
    ]);
    expect(follow.prompt).toContain("12 ml");
    expect(follow.prompt).toContain("Yalnızca bu alıntılara dayan.");
    expect(follow.prompt).not.toMatch(/48 ml|B\.pdf/);
    expect(follow.card?.match?.name).toEqual("A.pdf");
    expect(follow.web).not.toHaveBeenCalled();
    const b = await h.turn(state, via, "Notlarımdan bağımsız, sadece B.pdf'ye göre deneyde kaç ml var?");
    expect(b.prompt).toContain("48 ml");
    expect(b.prompt).not.toContain("12 ml");
    expect(b.card?.match?.name).toEqual("B.pdf");
    for (const question of ["A.pdf ve B.pdf dosyalarını karşılaştır.", "Deneyde kaç mililitre su var?"]) {
      const both = await h.turn(state, via, question);
      expect(both.prompt).toContain("12 ml");
      expect(both.prompt).toContain("48 ml");
      expect(both.prompt).toContain("Çelişki varsa tekini seçme");
      expect(both.card).toBeDefined();
      expect(both.card?.match).toBeUndefined();
    }
  }
});

it.each(["live", "file"] as const)("belirsiz ad, aynı ad veya kapsam dışı dosya adına tahmin yapılmaz (%s)", async via => {
  const h = fixture();
  h.db.tables.exam_preps![0]!.source_document_ids = [A, B];
  const state = await h.start({ prepId: prepA, sourceMode: "mixed" });
  for (const text of ["Bu PDF'te bugün ne yazıyor?", "Yalnızca C.pdf üzerinden güncel bilgiyi doğrula.", "AB.pdf dosyasını özetle.", "Deney-A.pdf dosyasını özetle.", "A.pdf ve C.pdf belgelerini karşılaştır."]) {
    const result = await h.turn(state, via, text);
    expect(result.reply).toContain("adını");
    expect(result.request).toBeUndefined();
    expect(result.web).not.toHaveBeenCalled();
    expect(embedding).not.toHaveBeenCalled();
  }
  h.db.tables.documents![1]!.file_name = "A.pdf";
  const duplicate = await h.turn(await h.start({ prepId: prepA, sourceMode: "only" }), via, "A.pdf'e göre hacim kaç?");
  expect(duplicate.request).toBeUndefined();
  expect(duplicate.reply).toContain("Birden fazla");
  expect(h.rpc).not.toHaveBeenCalled();
});

it("bağımsız açıklama, not puanı ve dosya kavramı bir belge seçtirmez, eski sayıları taşımaz", async () => {
  const h = fixture();
  for (const input of [{ sourceMode: "general" }, { sourceMode: "mixed", prepId: prepA }]) {
    const state = await h.start({ ...input, conversationId });
    for (const question of ["Notlarımdan bağımsız genel olarak hacim nedir?", "Belgemden bağımsız olarak hacmi anlat.", "A.pdf'den bağımsız hacmi anlat.", "PDF nedir?", "Dosya nedir?", "Belgesel nedir?", "Sunum nasıl hazırlanır?", "Notum 45, sınav ortalamam kaç?"]) {
      const res = await h.turn(state, "file", question);
      expect(res.request, question).toBeDefined();
      expect(res.prompt, question).not.toMatch(/12 ml|48 ml/);
      expect(h.rpc).not.toHaveBeenCalled();
    }
  }
});

it("kimliği belli ama erişilemeyen hazırlık belgeleri sessizce genel bilgiye düşmez", async () => {
  const h = fixture();
  for (const ids of [[foreign], [removed], [randomUUID()], [foreign, removed]]) {
    h.db.tables.exam_preps![0]!.source_document_ids = ids;
    expect(await h.create({ prepId: prepA, sourceMode: "mixed" })).toMatchObject({
      status: 409, body: { code: "source_unavailable" },
    });
  }
  expect(h.charge).not.toHaveBeenCalled();
});

it.each(["live", "file"] as const)("dosya adı yanıtı yalnız hemen önce netleştirilen soruyu tamamlar (%s)", async via => {
  const h = fixture();
  h.db.tables.exam_preps![0]!.source_document_ids = [A, B];
  const state = await h.start({ prepId: prepA, sourceMode: "mixed" });
  const ask = "Yalnızca bu PDF’te deneyde kaç mililitre su var?";
  const pending = await h.turn(state, via, ask);
  expect(pending.reply).toContain("Dosyanın adını");
  expect(pending.request).toBeUndefined();
  const history = [
    { role: "user", text: "B.pdf kaç ml?" },
    { role: "assistant", text: "B.pdf içinde 48 ml var." },
    { role: "user", text: ask },
    { role: "assistant", text: pending.reply! },
  ] as const;
  for (const name of ["A.pdf", "A PDF", "A dosyası", "A", "A.pdf’yi", "A.pdf’yi kullan.", "B değil A"]) {
    const result = await h.turn(state, via, name, [...history]);
    expect(h.rpc).toHaveBeenCalledExactlyOnceWith("match_document_chunks", expect.objectContaining({ p_document_id: A }));
    expect(result.prompt, name).toContain(ask);
    expect(JSON.stringify(embedding.mock.calls)).toContain(ask);
    expect(result.prompt).toContain("Yalnızca bu alıntılara dayan.");
    expect(result.prompt).toContain("12 ml");
    expect(result.prompt).not.toMatch(/48 ml|B\.pdf|Dosyanın adını/);
    expect(result.card?.match?.name).toBe("A.pdf");
    expect(result.web).not.toHaveBeenCalled();
  }
  const reverse = await h.turn(state, via, "A değil B", [...history]);
  expect(reverse.prompt).toContain(ask);
  expect(reverse.prompt).toContain("48 ml");
  expect(reverse.prompt).not.toContain("12 ml");
  expect(reverse.card?.match?.name).toBe("B.pdf");
  for (const name of ["C", "C.pdf", "A.pdf veya C.pdf", "A değil A", "A değil C", "B değil A değil B"]) {
    const unknown = await h.turn(state, via, name, [...history]);
    expect(unknown.request, name).toBeUndefined();
    expect(unknown.reply).toContain("adını");
    expect(h.rpc).not.toHaveBeenCalled();
    expect(unknown.web).not.toHaveBeenCalled();
  }
  const newQuestion = await h.turn(state, via, "A.pdf dosyasını özetle.", [...history]);
  expect(newQuestion.prompt).not.toMatch(/kaç mililitre|48 ml|B\.pdf/);
  for (const other of [
    [...history.slice(0, 3), { role: "assistant" as const, text: "Başka bir soru sor." }],
    [...history.slice(0, 2), history[3]],
    [...history, { role: "assistant" as const, text: history[3].text }],
  ]) {
    const fresh = await h.turn(state, via, "A.pdf", other);
    expect(fresh.prompt).toContain("12 ml");
    expect(fresh.prompt).not.toMatch(/kaç mililitre|B\.pdf|48 ml/);
  }
});

it.each(["live", "file"] as const)("açıkça dışlanan dosya aranmaz, belirsiz düzeltmede ad sorulur (%s)", async via => {
  const h = fixture();
  h.db.tables.exam_preps![0]!.source_document_ids = [A, B];
  const state = await h.start({ prepId: prepA, sourceMode: "mixed" });
  for (const question of [
    "B.pdf değil, A.pdf’ye göre kaç ml?",
    "Yalnızca A.pdf'ye göre, B.pdf'yi kullanma. Kaç ml?",
    "B.pdf'yi hariç tutup sadece A.pdf'ye göre deneyde kaç ml su var?",
    "B PDF dosyasını değil A PDF dosyasını kullan.",
  ]) {
    const result = await h.turn(state, via, question);
    expect(h.rpc, question).toHaveBeenCalledExactlyOnceWith("match_document_chunks", expect.objectContaining({ p_document_id: A }));
    expect(result.prompt).toContain("12 ml");
    expect(result.prompt).not.toContain("48 ml");
    expect(result.card?.match?.name).toBe("A.pdf");
    expect(result.web).not.toHaveBeenCalled();
  }
  for (const text of ["B.pdf'yi kullanma.", "B.pdf değil C.pdf’ye göre kaç ml?", "A.pdf değil A.pdf."]) {
    const ambiguous = await h.turn(state, via, text);
    expect(ambiguous.request, text).toBeUndefined();
    expect(ambiguous.reply).toContain("adını");
    expect(h.rpc).not.toHaveBeenCalled();
    expect(ambiguous.web).not.toHaveBeenCalled();
  }
});

it.each(["live", "file"] as const)("ret, kaynak seçimi ve birden çok dosyayı kapsayan belirsizlik (%s)", async via => {
  const h = fixture();
  h.db.tables.exam_preps![0]!.source_document_ids = [A, B];
  for (const sourceMode of ["mixed", "only"]) {
    const state = await h.start({ prepId: prepA, sourceMode });
    for (const text of [
      "B.pdf'yi kullanmadan A.pdf'ye göre anlat.",
      "B.pdf’ye göre değil, A.pdf’ye göre kaç ml?",
      "B PDFyi istemiyorum, sadece A PDFyi kullan.",
      "A.pdf'yi kullan, B.pdf'yi dikkate alma.",
      "B dosyasını göz ardı et ve A dosyasına göre anlat.",
      "B.pdf'yi lütfen kullanmayalım. A.pdf'den anlat.",
      "B.pdf'den bağımsız, yalnız A.pdf'ye göre anlat.",
      "A.pdf değil mi? Deneyde kaç ml su var?",
      "A.pdf'yi kullanmanı istiyorum.",
    ]) {
      const reply = await h.turn(state, via, text);
      expect(h.rpc, text).toHaveBeenCalledExactlyOnceWith("match_document_chunks", expect.objectContaining({ p_document_id: A }));
      expect(reply.prompt, text).toContain("12 ml");
      expect(reply.prompt, text).not.toContain("48 ml");
      expect(reply.card?.match?.name, text).toBe("A.pdf");
      expect(reply.web, text).not.toHaveBeenCalled();
    }
    for (const text of [
      "B.pdf'yi istemiyorum.",
      "B.pdf'yi kullanmanı istemiyorum.",
      "A.pdf'yi de B.pdf'yi de kullanma.",
      "Ne A.pdf ne de B.pdf kullan.",
      "A.pdf ve B.pdf'yi dikkate alma.",
      "A.pdf ve B.pdf’nin ikisini de kullanma.",
      "A.pdf ve B.pdf'den hiçbirini kullanma.",
      "A.pdf veya B.pdf'ye göre anlat.",
      "A.pdf'yi kullanmadan A.pdf'ye göre anlat.",
      "B.pdf'yi kullanma, C.pdf'yi kullan.",
    ]) {
      const reply = await h.turn(state, via, text);
      expect(reply.reply, text).toContain("adını");
      expect(reply.request, text).toBeUndefined();
      expect(h.rpc, text).not.toHaveBeenCalled();
      expect(embedding, text).not.toHaveBeenCalled();
      expect(reply.web, text).not.toHaveBeenCalled();
    }
  }
  const strict = await h.start({ documentId: A, sourceMode: "only" });
  const excluded = await h.turn(strict, via, "A.pdf'den bağımsız hacmi anlat.");
  expect(excluded.reply).toContain("adını");
  expect(excluded.request).toBeUndefined();
  expect(h.rpc).not.toHaveBeenCalled();
  expect(embedding).not.toHaveBeenCalled();
});
