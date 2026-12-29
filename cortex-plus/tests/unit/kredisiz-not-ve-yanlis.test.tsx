// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import Documents from "@/app/dokumanlar/page";
import DocumentDetail from "@/app/dokumanlar/[documentId]/page";
import Mistakes from "@/app/yanlislarim/page";
import { InsufficientCreditsDialog } from "@/components/credits/insufficient-credits-dialog";
import { hydrateCredits, resetCreditStoreForTests } from "@/lib/credits/wallet-store";
import { fakeSupabase, has } from "./helpers/query-recorder";

vi.mock("next/navigation", () => ({
  useRouter: () => ({ refresh: vi.fn() }),
  usePathname: () => "/dokumanlar",
  notFound: () => { throw new Error("not_found"); },
}));
vi.mock("@/components/layout/app-shell", () => ({ AppShell: ({ children }: React.PropsWithChildren) => children }));
vi.mock("@/components/parity/sor-shell", () => ({ ParitySorShell: ({ children }: React.PropsWithChildren) => children }));
vi.mock("@/components/parity/page-shell", () => ({ PageShell: ({ children }: React.PropsWithChildren) => children }));
vi.mock("@/components/documents/document-compare", () => ({ DocumentCompare: () => null }));
vi.mock("@/lib/student/parity-shell-props", () => ({ loadParityShellProps: () => ({}) }));
vi.mock("@/lib/auth/roles", () => ({ isAdminUser: () => false }));
vi.mock("@/lib/auth/session", () => ({ requireStudentArea: () => account, requireUser: () => account }));
vi.mock("@/lib/supabase/server", () => ({ createServiceClient: () => account.supabase }));
vi.mock("@/lib/admin/feature-flags", () => ({
  SPACED_REVIEW_FLAG: "review", PDF_LEARNING_V2_FLAG: "pdf",
  isFeatureEnabled: (_db: unknown, flag: string) => flag === "pdf",
}));
vi.mock("@/lib/documents/pdf-learning-v2", () => ({
  documentTopicMapIsInUse: () => true,
  loadTopicMapSnapshot: () => ({
    topicMapStatus: "ready", sourceBoundaryMode: "documents_only", topics: [
      { id: "t", title: "Kuvvet", pageNumbers: [1], studentNotes: "Kuvvetin birimi newtondur." },
    ],
  }),
}));

const doc = { id: "doc", user_id: "student", file_name: "Ders.pdf", created_at: "2026-12-20T12:00:00Z",
  status: "completed", topic_map_status: "ready", page_count: 1 };
const db = fakeSupabase(call => {
  if (call.table === "documents") {
    if (has(call, "eq", "id", "foreign")) return { data: { ...doc, user_id: "other" } };
    return { data: has(call, "eq", "id", doc.id) ? doc : [doc] };
  }
  if (call.table === "mistake_entries" && !call.options && !has(call, "eq", "source", "deneme")) {
    return { data: [{ id: "m", source: "quiz", topic_label: "Kuvvet", question_text: "Kuvvet neyle ölçülür?",
      options: ["Dinamometre", "Termometre"], wrong_count: 1, correct_streak: 0 }] };
  }
  return { data: [], count: 0 };
});
const account = { user: { id: "student" }, supabase: {
  ...db.service,
  from(table: string) {
    const query = db.service.from(table);
    return Object.assign(query, { range: () => query, returns: () => query });
  },
} };
afterEach(() => { cleanup(); resetCreditStoreForTests(); vi.unstubAllGlobals(); });

it("K067 ve 8.2 · sıfır krediyle kayıtlı not ve yanlış açılır, paket alınmaz ve üretim yapılmaz", async () => {
  const api = vi.fn();
  vi.stubGlobal("fetch", api);
  hydrateCredits({ totalCredits: 0, bonusTopupCredits: 0, periodCredits: 0, periodCreditsTotal: 0,
    periodExpiresAt: null, unlimited: false });
  const gate = render(<InsufficientCreditsDialog onClose={vi.fn()} shortfall={{ required: 1, available: 0, deficit: 1 }} />);
  fireEvent.click(screen.getByText("Ücretsiz çalışmaya devam et"));
  const link = (name: string) => screen.getByRole("link", { name }).getAttribute("href");
  expect(link("Ders notlarım")).toBe("/dokumanlar");
  expect(link("Yanlış defterim")).toBe("/yanlislarim");
  expect(link("Bilgi kartlarım")).toBe("/flashcardlar");
  expect(link("Stüdyo yayınlarım")).toBe("/studio/podcast#pod-library-heading");
  expect(screen.getByText("Kredi al").closest("details")?.open).toBe(false);
  gate.unmount();

  const list = render(await Documents());
  expect(link("Belge detayı")).toBe("/dokumanlar/doc");
  list.unmount();
  const detail = (documentId: string) => DocumentDetail({ params: Promise.resolve({ documentId }), searchParams: Promise.resolve({}) });
  const note = render(await detail("doc"));
  expect(screen.getByDisplayValue("Kuvvetin birimi newtondur.")).toBeTruthy();
  note.unmount();
  await expect(detail("foreign")).rejects.toThrow("not_found");

  render(await Mistakes());
  fireEvent.click(screen.getByRole("button", { name: /Tekrar et/ }));
  expect(screen.getByText("Kuvvet neyle ölçülür?")).toBeTruthy();
  expect(screen.getByRole("button", { name: /Dinamometre/ })).toBeTruthy();
  expect(db.calls.every(c => c.op === "select" &&
    ["documents", "document_trash", "exam_preps", "podcasts", "flashcard_sets", "quizzes", "mistake_entries"].includes(c.table) &&
    (has(c, "eq", "user_id", "student") || (c.table === "documents" && c.filters.some(f => f[1] === "id"))))).toBe(true);
  expect(db.rpcCalls).toEqual([]);
  expect(api).not.toHaveBeenCalled();
});
