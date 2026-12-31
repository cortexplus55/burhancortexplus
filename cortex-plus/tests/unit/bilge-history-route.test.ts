import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { Children, isValidElement, type ReactNode } from "react";
import { installQueryCounter, sessionCookie, SUPABASE_URL, TEST_USER_ID, SESSION_CONTEXT_RPC_PAYLOAD } from "./helpers/query-counter";
import { resetSharedCacheForTests } from "@/lib/cache/shared-ttl-cache";
import { ChatPanel } from "@/components/chat/chat-panel";

vi.mock("next/headers", () => ({
  cookies: async () => ({ getAll: () => [sessionCookie()], get: () => undefined, set: vi.fn(), has: () => false }),
  headers: async () => new Headers({ host: "cortexplus.app", "user-agent": "vitest" }),
}));
vi.mock("next/server", async original => ({
  ...await original<typeof import("next/server")>(), after: vi.fn(), connection: async () => undefined,
}));

const CHAT = "11111111-1111-4111-8111-111111111111";
const PDF = "22222222-2222-4222-8222-222222222222";
const OTHER = "33333333-3333-4333-8333-333333333333";
const marker = { kind: "typed_source", documentId: PDF, prepId: null, sourceMode: "only" };
let counter: ReturnType<typeof installQueryCounter>;

beforeEach(() => {
  vi.stubEnv("NEXT_PUBLIC_SUPABASE_URL", SUPABASE_URL);
  vi.stubEnv("NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY", "sb_publishable_test");
  vi.stubEnv("SUPABASE_SECRET_KEY", "sb_secret_test");
  resetSharedCacheForTests();
});

afterEach(() => {
  counter?.restore();
  vi.unstubAllEnvs();
  resetSharedCacheForTests();
});

function findChat(node: ReactNode): Record<string, unknown> | undefined {
  for (const child of Children.toArray(node)) {
    if (!isValidElement<{ children?: ReactNode }>(child)) continue;
    if (child.type === ChatPanel) return child.props;
    const nested = findChat(child.props.children);
    if (nested) return nested;
  }
}

async function openChat(citations: unknown, doc: string | null = PDF, belge?: string, role = "assistant") {
  const queries = new Map<string, URLSearchParams>();
  counter = installQueryCounter({
    rpc: { get_session_user_context: SESSION_CONTEXT_RPC_PAYLOAD },
    rows(table, url) {
      const params = url.searchParams;
      if (table === "conversations" && params.has("id")) {
        queries.set(table, params);
        return { id: CHAT };
      }
      if (table === "messages" && params.has("conversation_id")) {
        queries.set(table, params);
        return { role, content: "Son mesaj", citations };
      }
      if (table === "documents" && params.has("id")) {
        queries.set(table, params);
        return doc ? { id: doc, file_name: "dizin/özel\\Ders\u202e.pdf" } : null;
      }
      return null;
    },
  });
  const { default: Page } = await import("@/app/ogretmen/page");
  const page = await Page({ searchParams: Promise.resolve({ sohbet: CHAT, belge }) });
  const props = findChat(page);
  expect(props).toMatchObject({ initialConversationId: CHAT, initialMessages: [{ role, content: "Son mesaj" }] });
  expect(queries.get("conversations")?.get("deleted_at")).toBe("is.null");
  expect(queries.get("conversations")?.get("user_id")).toBe("eq." + TEST_USER_ID);
  expect(queries.get("messages")?.get("user_id")).toBe("eq." + TEST_USER_ID);
  expect(queries.get("messages")?.get("select")).toContain("citations");
  expect(queries.get("messages")?.get("order")).toBe("created_at.desc,role.asc");
  return { props, documentQuery: queries.get("documents") };
}

it.each(["typed_source", "voice_source"])("son seçimin sahibi ve durumu yeniden doğrulanır · %s", async kind => {
  const { props, documentQuery } = await openChat([{ documentId: OTHER, reference: 1 }, { ...marker, kind }]);
  expect(Object.fromEntries(documentQuery!)).toMatchObject({
    id: "eq." + PDF, user_id: "eq." + TEST_USER_ID, deleted_at: "is.null", status: "eq.completed",
  });
  expect(props).toMatchObject({ initialDocumentId: PDF, initialDocumentTitle: "Ders.pdf", initialDocumentsOnly: true, initialDocumentUnavailable: false });
  expect(JSON.stringify(props?.initialMessages)).not.toContain("citations");
});

it.each([
  [[], "assistant"],
  [[{ documentId: PDF, reference: 1 }], "assistant"],
  [[{ ...marker, prepId: OTHER, kind: "voice_source" }], "assistant"],
  [[marker], "user"],
] as const)("alıntı, hazırlık veya seçimsiz son tur belge seçimi sayılmaz · %#", async (entries, role) => {
  const { props, documentQuery } = await openChat(entries, PDF, undefined, role);
  expect(documentQuery).toBeUndefined();
  expect(props?.initialDocumentId).toBeUndefined();
  expect(props?.initialDocumentUnavailable).toBe(false);
});

it("doğrudan açılan yeni belge geçmişteki kilidin yerini alır", async () => {
  const { props } = await openChat([{ ...marker, sourceMode: "mixed", pdfIntro: true }], OTHER, OTHER);
  expect(props).toMatchObject({ initialDocumentId: OTHER, initialDocumentsOnly: false, initialDocumentUnavailable: false });
  expect(props?.initialPdfIntro).toBe(false);
});

it("K051 · sınavsız ilk bölüm, son yazılı turda seçili PDF ile yeniden açılır", async () => {
  const { props } = await openChat([{ ...marker, sourceMode: "mixed", pdfIntro: true }]);
  expect(props).toMatchObject({ initialDocumentId: PDF, initialPdfIntro: true, initialDocumentsOnly: false });
  expect(props?.initialStudyPrompt).toBe("");
});

it.each([
  [[marker], null, undefined],
  [[marker], OTHER, undefined],
  [[marker, { ...marker, documentId: OTHER }], PDF, undefined],
  [[marker], PDF, "bozuk"],
] as const)("eksik, karışık veya erişilemeyen belgede geçmiş okunur, belge seçilmez · %#", async (entries, id, direct) => {
  const { props } = await openChat(entries, id, direct);
  expect(props?.initialDocumentId).toBeUndefined();
  expect(props?.initialDocumentUnavailable).toBe(true);
});
