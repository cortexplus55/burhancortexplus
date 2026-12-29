// @vitest-environment jsdom
import type { ReactNode } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import Cards from "@/app/flashcardlar/page";
import Podcast from "@/app/studio/podcast/page";
import { POST } from "@/app/api/learning/podcast/audio/route";

// 8.2 / K067. Saklanan kayıtlar oturumlar arasında kalır. Ekranlar, metin
// normalleştirme, ses ucu ve önbellek gerçek, oturum ve dış hizmetler yerel.
const id = "c40120c0-d7fc-57ce-b090-b71b7f824042";
const episode = {
  user_id: "u1", id, title: "Eski yayın", topic: "Basınç",
  // Eski kayıtta lines yok. İlk cümlenin JSON alanında aranması bu kaydı bulamaz.
  chapters: [{ title: "Giriş", script: "Kuvvet artınca basınç artar." }],
};
const deck = {
  user_id: "u1", id: "set1", title: "İlk setim",
  flashcards: [{ id: "c1", front_text: "Suyun simgesi?", back_text: "H₂O", sort_order: 0 }],
};
const state = vi.hoisted(() => ({
  user: "u1", balance: 0, readError: false,
  debit: vi.fn(async () => ({ ok: false, reason: "insufficient_credits" })),
  generate: vi.fn(), synth: vi.fn(), usage: vi.fn(),
}));
const tracks = new Map<string, { hash: string; storage_path: string; duration_ms: number }>();
function from(table: string) {
  let rows: Record<string, unknown>[] = table === "podcasts" ? [episode] : table === "flashcard_sets" ? [deck] : [];
  return {
    select() { return this; }, order() { return this; },
    eq(key: string, value: string) {
      rows = rows.filter(row => row[key] === value);
      return this;
    },
    contains: () => ({ limit: async () => ({ data: [] }) }),
    limit: async () => ({ data: rows }),
    maybeSingle: async () => state.readError ? { error: { code: "offline" } } : { data: rows[0] },
    in: async (_: string, keys: string[]) => ({ data: keys.map(key => tracks.get(key)).filter(Boolean) }),
    upsert: async (incoming: { hash: string; storage_path: string; duration_ms: number }[]) => {
      for (const row of incoming) tracks.set(row.hash, row);
      return {};
    },
    update() { return this; },
  };
}
const service = { from, storage: { from: () => ({
  upload: async () => ({}),
  createSignedUrls: async (paths: string[]) => ({ data: paths.map(() => ({ signedUrl: "https://example.invalid/arsiv.wav" })) }),
}) } };
const session = async () => ({ supabase: service, user: { id: state.user }, totalCredits: state.balance });
vi.mock("@/lib/auth/session", () => ({ requireUser: () => session(), requireStudentArea: () => session() }));
vi.mock("@/lib/api/guards", () => ({
  withUser: async () => ({ ok: true, ctx: { service, userId: state.user } }),
  errorResponse: (status: number) => new Response(null, { status }),
  creditRefusalResponse: () => new Response(null, { status: 402 }),
}));
vi.mock("@/lib/credits/service", () => ({ reserveCredits: state.debit, recordUsage: state.usage }));
vi.mock("@/lib/credits/rules", () => ({ getCreditCost: async (key: string) => key === "FLASHCARD_GENERATE" ? 3 : 15 }));
vi.mock("@/lib/ai/speech", () => ({
  audioHash: (text: string) => "new:" + text, legacyAudioHash: (text: string) => "old:" + text,
  synthesizeLine: state.synth,
}));
vi.mock("@/lib/content-pool/shared-media", () => ({ isSharedPodcastScript: async () => false }));
vi.mock("@/lib/documents/document-options", () => ({ loadCompletedDocumentOptions: async () => [] }));
vi.mock("@/lib/learning/library-card-reviews", () => ({ libraryPlans: async () => null }));
vi.mock("@/components/layout/app-shell", () => ({ AppShell: ({ children }: { children: ReactNode }) => children }));
vi.mock("@/components/ui-kit/empty-state", () => ({ SectionCard: () => null, EmptyState: () => null }));
vi.mock("@/components/native/offline-study", () => ({ OfflineOpen: () => null, OfflineSave: () => null }));
vi.mock("@/components/learning/learning-generate-panels", () => ({ FlashcardGeneratePanel: () => null }));
vi.mock("@/components/learning/practice-vocabulary", () => ({ PracticeVocabulary: () => null }));
vi.mock("@/components/learning/study-print", () => ({ StudyPrint: () => null }));
vi.mock("@/components/parity/lesson-listen", () => ({ Listen: () => null }));
vi.mock("@/components/parity/lesson-rich-text", () => ({ RichBody: ({ text }: { text: string }) => text }));
vi.mock("@/components/paywall/credit-gate", () => ({ CreditGate: ({ open }: { open: boolean }) => open ? "Kredi al" : null }));
vi.mock("@/components/learning/studio/studio-shared", () => ({
  StudioFrame: ({ children }: { children: ReactNode }) => children, StudioLoading: () => null, StudioEntry: () => null,
  postStudio: state.generate,
}));
vi.mock("@/components/learning/studio/studio-setup", () => ({
  useStudioAutoStart: (start: boolean) => { if (start) state.generate(); },
  autoStartReady: () => true, documentSuggestions: () => [], StudioSetup: () => null,
  StudioSourcePicker: () => null, StudioChoices: () => null,
}));

const request = (body: unknown) => POST(new Request("https://example.invalid/audio", { method: "POST", body: JSON.stringify(body) }));
beforeEach(() => {
  state.user = "u1";
  state.readError = false;
  state.synth.mockResolvedValue({ audio: Buffer.alloc(1), chars: 12, durationMs: 1200,
    format: { mime: "audio/wav", ext: "wav" }, usage: [{ model: "tts", tokensIn: 12, tokensOut: 0 }] });
});
afterEach(() => {
  cleanup();
  tracks.clear();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
  vi.clearAllMocks();
});

describe("sıfır krediyle kayıtlı içerik", () => {
  it("yeniden açılan kart çevrilir, eski yayın bir kez seslendirilip tekrar önbellekten dinlenir", async () => {
    const play = vi.spyOn(HTMLMediaElement.prototype, "play").mockResolvedValue();
    vi.spyOn(HTMLMediaElement.prototype, "pause").mockImplementation(() => undefined);
    const http = vi.fn(async (_path: string, options: RequestInit) => request(JSON.parse(String(options.body))));
    vi.stubGlobal("fetch", http);
    for (let turn = 0; turn < 2; turn++) {
      localStorage.clear();
      sessionStorage.clear();
      render(await Cards());
      fireEvent.click(screen.getByRole("button", { name: "Kartı cevaba çevir" }));
      expect(screen.getByText("H₂O").closest("[aria-hidden]")?.getAttribute("aria-hidden")).toBe("false");
      cleanup();
      render(await Podcast({ searchParams: Promise.resolve({ podcastId: id, baslat: "1" }) }));
      fireEvent.click(await screen.findByRole("button", { name: "Oynat" }, { timeout: 5000 }));
      expect(screen.queryByText("Kredi al")).toBeNull();
      cleanup();
    }
    expect(play).toHaveBeenCalledTimes(2);
    expect(http).toHaveBeenCalledTimes(2);
    for (const [path, options] of http.mock.calls) {
      expect(path).toBe("/api/learning/podcast/audio");
      expect(JSON.parse(String(options.body))).toEqual({ savedPodcastId: id, stream: true });
    }
    expect(state.generate).not.toHaveBeenCalled();
    expect(state.debit).not.toHaveBeenCalled();
    expect(state.synth).toHaveBeenCalledTimes(1);
    expect(state.usage).toHaveBeenCalledTimes(1);
  });

  it("kayıttan bağımsız ses isteği sıfır bakiyeyle ücretsiz üretim başlatmaz", async () => {
    expect((await request({ chapters: [{ title: "Yeni", script: "Farklı bir metin." }] })).status).toBe(402);
    expect(state.debit).toHaveBeenCalledTimes(1);
    expect(state.synth).not.toHaveBeenCalled();
  });

  it("başka bir hesabın kaydı, silinen kayıt ve okuma hatası ücretli seslendirmeye düşmez", async () => {
    state.user = "u2";
    expect((await request({ savedPodcastId: id })).status).toBe(404);
    state.user = "u1";
    expect((await request({ savedPodcastId: "898e0d33-4f2a-44ff-bf30-9b5f845461ce" })).status).toBe(404);
    state.readError = true;
    expect((await request({ savedPodcastId: id })).status).toBe(503);
    expect((await request({ savedPodcastId: id, chapters: episode.chapters })).status).toBe(400);
    expect(state.synth).not.toHaveBeenCalled();
    expect(state.debit).not.toHaveBeenCalled();
  });
});
