import { readFile } from "node:fs/promises";
import { afterEach, expect, it, vi } from "vitest";
import { POST } from "@/app/api/ai/chat/route";
import { GENERAL_PDF_PROMPT } from "@/lib/teacher/lesson-path";
import { pdfIntroPages } from "@/lib/teacher/pdf-intro";
import { extractText } from "@/lib/documents/extract-text";
import { loadTeacherDocument } from "@/lib/tutor/teacher-document";
import { makeFakeDb } from "./helpers/fake-supabase";

const { auth, reserve, draft, brief } = vi.hoisted(() => ({
  auth: vi.fn(), reserve: vi.fn(), draft: vi.fn(), brief: vi.fn(),
}));
vi.mock("next/server", async original => ({ ...await original<typeof import("next/server")>(), after: vi.fn() }));
vi.mock("@/lib/api/guards", () => ({
  withUser: auth, errorResponse: (status: number, error: string) => Response.json({ error }, { status }),
}));
vi.mock("@/lib/env", () => ({ env: { OPENAI_API_KEY: "local-test", OPENAI_STANDARD_MODEL: "test", OPENAI_CONTENT_MODEL: "test" } }));
vi.mock("@/lib/ai/openai-client", () => ({
  openaiClient: () => ({ baseURL: "https://test.invalid" }), isQuotaExhaustedError: () => false, providerQuotaLive: () => false,
}));
vi.mock("@/lib/ai/moderation", () => ({ moderate: async () => ({ action: "allow" }) }));
vi.mock("@/lib/billing/entitlements", () => ({
  getUserEntitlements: async () => ({ isPremium: false }), requireFeature: () => false,
}));
vi.mock("@/lib/admin/feature-flags", () => ({ isFeatureEnabled: async () => false }));
vi.mock("@/lib/learning/local-practice/server", () => ({ lessonCharacter: async () => null }));
vi.mock("@/lib/learning/student-pedagogy", () => ({
  studentCalibration: async () => ({ block: "" }), studentOptionCount: async () => 5,
}));
vi.mock("@/lib/documents/teacher-analysis-run", () => ({ loadTeacherBrief: brief }));
vi.mock("@/lib/credits/service", () => ({
  reserveCredits: reserve, recordUsage: vi.fn(), refundCredits: vi.fn(),
}));
vi.mock("@/lib/ai/chat-draft", () => ({ createChatDraft: draft }));
vi.mock("@/lib/ai/quality-gate", () => ({
  verifyEducationalContent: async ({ draft }: { draft: string }) => ({ content: draft, tokensIn: 1, tokensOut: 1 }),
}));
vi.mock("@/lib/streak/record-activity", () => ({ recordUserActivity: async () => undefined }));

const userId = "student";
const id = "55555555-5555-4555-8555-555555555555";
const doc = {
  id, user_id: userId, deleted_at: null, file_name: "notlar.pdf", status: "completed",
  storage_path: userId + "/" + id + "/notlar.pdf", mime_type: "application/pdf",
};
const chat = (extra: Record<string, unknown> = {}) => POST(new Request("https://test.invalid/api/ai/chat", {
  method: "POST", body: JSON.stringify({
    message: GENERAL_PDF_PROMPT, imageDocumentId: id, useDocuments: true, documentsOnly: false, ...extra,
  }),
}));
afterEach(() => vi.resetAllMocks());

it("K051 · gerçek 65 sayfalık PDF ile ilk öğretmen mesajı yalnız seçilen sayfaları içerir", async () => {
  const bytes = await readFile("tests/fixtures/sinav-seti/AYT-Biyoloji-Insan-Fizyolojisi.pdf");
  const { pages } = await extractText(bytes, "application/pdf");
  expect(pages).toHaveLength(65);
  expect(pages.join("").length).toBeGreaterThan(80_000);
  const { client } = makeFakeDb({
    documents: [doc],
    document_pages: pages.map((text, i) => ({ document_id: id, page_number: i + 1, text_content: text })),
  });
  const rpc = vi.fn(async (name, input) => ({
    data: { content: input.p_content, citations: input.p_citations, creditsUsed: 1, model: input.p_model }, error: null,
  }));
  auth.mockResolvedValue({ ok: true, ctx: { userId, service: { ...client, rpc } } });
  reserve.mockResolvedValue({ ok: true, reservationId: "hold" });
  draft.mockResolvedValue({ text: "Belgeden: İlk konumuz insan fizyolojisi [1].", tokensIn: 10, tokensOut: 5 });
  expect((await chat()).status).toBe(413);
  expect(reserve).not.toHaveBeenCalled();

  const response = await chat({ pdfIntro: true });
  expect(response.status).toBe(200);
  const note = "Bu derste PDF’nin yalnızca seçili bölümünü kullanıyoruz (s.1, s.2, s.3, s.4, s.5).";
  expect(await response.text()).toContain(note);
  expect(brief).not.toHaveBeenCalled();
  expect(draft).toHaveBeenCalledTimes(1);
  const { messages } = draft.mock.calls[0][1];
  expect(messages.at(-1)).toEqual({ role: "user", content: GENERAL_PDF_PROMPT });
  expect(messages[0].content).toContain(note);
  expect(messages[0].content).toContain("Sınav, tarih veya puan isteme");
  expect(messages[0].content).toContain("notlar.pdf · s.5: " + pages[4]);
  expect(messages[0].content).not.toContain("notlar.pdf · s.6:");
  expect(messages[0].content).not.toContain(pages[64]);
  expect(reserve).toHaveBeenCalledTimes(1);
  expect(rpc).toHaveBeenCalledTimes(1);
  const [name, saved] = rpc.mock.calls[0];
  expect(name).toBe("complete_chat_operation");
  expect(saved).toMatchObject({ p_charge: true, p_reservation_id: "hold", p_user_message: GENERAL_PDF_PROMPT });
  expect(saved.p_content).toContain(note);
  expect(await loadTeacherDocument(client, userId, undefined, { role: "assistant", citations: saved.p_citations }))
    .toMatchObject({ status: "selected", documentId: id, pdfIntro: true });
});

it("K051 · sınav, katı belge, başka tür ve farklı öğrenci uzun belge sınırını aşamaz", async () => {
  const { client, db } = makeFakeDb({
    documents: [{ ...doc }], document_pages: [{ document_id: id, page_number: 1, text_content: "a".repeat(80_001) }],
  });
  auth.mockResolvedValue({ ok: true, ctx: { userId, service: client } });
  for (const other of [{ prepId: id }, { contextPrepId: id }, { documentsOnly: true }, { useDocuments: false }]) {
    expect((await chat({ pdfIntro: true, ...other })).status).toBe(413);
  }
  db.tables.documents[0].mime_type = "text/plain";
  expect((await chat({ pdfIntro: true })).status).toBe(413);
  db.tables.documents[0].user_id = "other";
  expect((await chat({ pdfIntro: true })).status).toBe(404);
  expect(reserve).not.toHaveBeenCalled();
  expect(draft).not.toHaveBeenCalled();
});

it("K051 · boş sayfaları atlar, asıl sayfa numaralarını korur ve tek uzun sayfanın kesitini bildirir", () => {
  const source = [{ page: 24, text: " " }, { page: 25, text: "A" }, { page: 29, text: "B" }];
  const selection = pdfIntroPages(source);
  expect(selection?.pages).toEqual(source.slice(1));
  expect(selection?.note).toContain("s.25, s.29");
  const long = pdfIntroPages([{ page: 9, text: "A".repeat(80_001) }]);
  expect(long?.pages[0].text).toHaveLength(12_000);
  expect(long?.note).toContain("sayfanın başlangıcını kullanıyoruz (s.9)");
});

it("K051 · gerçek PDF’de sohbeti yeniden açıp 6–10. sayfalara geçer, takip sorusunda yerini korur", async () => {
  const bytes = await readFile("tests/fixtures/sinav-seti/AYT-Biyoloji-Insan-Fizyolojisi.pdf");
  const { pages } = await extractText(bytes, "application/pdf");
  const conversationId = "55555555-5555-4555-8555-555555555556";
  const { client, db } = makeFakeDb({
    documents: [doc], conversations: [{ id: conversationId, user_id: userId, deleted_at: null }],
    messages: [],
    document_pages: pages.map((text, i) => ({ document_id: id, page_number: i + 1, text_content: text })),
  });
  const rpc = vi.fn(async (name, input) => {
    expect(name).toBe("complete_chat_operation");
    db.tables.messages.unshift({ user_id: userId, conversation_id: conversationId, role: "assistant",
      citations: input.p_citations, content: input.p_content, created_at: db.tables.messages.length + 1 });
    return { data: { content: input.p_content, citations: input.p_citations, creditsUsed: 1, model: input.p_model }, error: null };
  });
  auth.mockResolvedValue({ ok: true, ctx: { userId, service: { ...client, rpc } } });
  reserve.mockResolvedValue({ ok: true, reservationId: "hold" });
  draft.mockResolvedValue({ text: "Belgeden: İlgili konuyu birlikte inceleyelim [1].", tokensIn: 10, tokensOut: 5 });
  expect((await chat({ pdfIntro: true })).status).toBe(200);
  for (const [message, first] of [["Sonraki sayfalara geç", 6], ["Burayı bir örnekle açıkla", 6], ["Devam et", 11]] as const) {
    const restored = await loadTeacherDocument(client, userId, undefined, db.tables.messages[0] as { role: string; citations: unknown });
    if (restored?.status !== "selected") throw new Error("Belge geri yüklenmedi");
    const response = await chat({ pdfIntro: restored.pdfIntro, conversationId, message });
    const answer = await response.text();
    expect(response.status, answer).toBe(200);
    expect(answer).toContain("(s." + first + ",");
    const context = draft.mock.calls.at(-1)![1].messages[0].content;
    expect(context).toContain("notlar.pdf · s." + first + ": " + pages[first - 1]);
    expect(context).not.toContain("notlar.pdf · s." + (first - 1) + ":");
    expect(context).toContain("Sınav, tarih veya puan isteme");
  }
});

it("K051 · uzun sayfanın kalanını atlamaz ve son bölümden sonra başa dönmez", () => {
  const source = [{ page: 4, text: "a".repeat(11999) + "🌱 bitki" }, { page: 6, text: "kök" }];
  expect(pdfIntroPages(source, 1)?.pages).toEqual([{ page: 4, text: "🌱 bitki" }]);
  expect(pdfIntroPages(source, 2)).toMatchObject({ pages: [source[1]], hasNext: false });
  expect(pdfIntroPages(source, 3)).toBeNull();
});

it("K051 · farklı belge, belirsiz seçim ve olumsuz komut konumu ilerletmez", async () => {
  const { pdfPosition } = await import("@/lib/teacher/pdf-intro");
  const marker = { kind: "typed_source", prepId: null, sourceMode: "mixed", pdfIntro: true, pdfSection: 4, documentId: id };
  const latest = { role: "assistant", citations: [marker] };
  expect(pdfPosition(latest, "other", "Devam et").selected).toBe(0);
  expect(pdfPosition({ ...latest, role: "user" }, id, "Devam et").selected).toBe(0);
  expect(pdfPosition({ ...latest, citations: [marker, marker] }, id, "Devam et").selected).toBe(0);
  expect(pdfPosition(latest, id, "Sonraki sayfaya geçme").selected).toBe(4);
  expect(pdfPosition(latest, id, "Sonraki sayfaya geç").selected).toBe(5);
});

it("K087 · notu güvenilir ek kaynakla karşılaştırırken iki oranı ve sınırı ilk yanıtta gösterir", async () => {
  const { client } = makeFakeDb({
    documents: [doc],
    document_pages: [{ document_id: id, page_number: 7, text_content: "Eğim: Δx/Δy" }],
  });
  const rpc = vi.fn(async (name, input) => ({
    data: { content: input.p_content, citations: input.p_citations, creditsUsed: 0, model: input.p_model }, error: null,
  }));
  auth.mockResolvedValue({ ok: true, ctx: { userId, service: { ...client, rpc } } });
  reserve.mockResolvedValue({ ok: true, reservationId: "hold" });
  const result = await chat({ message: "Notumdaki eğim formülünü güvenilir kaynakla karşılaştır." });
  const body = await result.text();
  expect(result.status, body).toBe(200);
  expect(body).toContain("Δx/Δy · s. 7");
  expect(body).toContain("Δy/Δx");
  expect(body).toContain("OpenStax");
  expect(body).toContain("4-1-linear-functions");
  expect(body).toContain("Eksenler farklı seçilmiş olabilir.");
  expect(body).toContain("doğrulayamıyorum");
  expect(draft).not.toHaveBeenCalled();
  expect(rpc.mock.calls[0][1]).toMatchObject({ p_charge: false });
});
