// @vitest-environment jsdom
import { readFileSync } from "node:fs";
import path from "node:path";
import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import type { SupabaseClient } from "@supabase/supabase-js";
import {
  buildChatActions,
  detectChatIntent,
  matchChatMaterial,
  requestedTopicList,
  type ChatMaterialIndex,
} from "@/lib/ai/chat-material-link";
import { studioExamTopics } from "@/lib/learning/studio-exam-topics";
import {
  studioPodcastBody,
  studioPodcastReadyHref,
  studioProductionTarget,
} from "@/lib/mobile/chat-production";
import { flowJobForStudio, flowLaunchHref, isFlowJob, multiTopic, type FlowMaterial } from "@/lib/mobile/material-flow";

/*
  Çoklu konunun kalan dört yeri (10 Aralık 2026, ürün sahibinin onayı): Sözlü Sınav, Anlatarak Öğren, Yazılı deneme
  ve sohbetteki üretim isteği. Kural #799 ile aynı: 2–6 konu, belgeyle her konunun sayfaları, bedel aynı; konu listesi
  yoksa her şey eskisi gibi.
*/

vi.mock("server-only", () => ({}));
vi.mock("next/navigation", () => ({ useRouter: () => ({ push: vi.fn(), replace: vi.fn(), refresh: vi.fn() }) }));

const ROOT = path.resolve(__dirname, "../..");
const read = (file: string) => readFileSync(path.join(ROOT, file), "utf8");

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

describe("uçlar listeyi alır", () => {
  it("Sözlü, Anlatarak Öğren ve Yazılı deneme şeması ve kaynak satırı", () => {
    for (const route of ["oral/generate", "explain", "exam/generate"]) {
      const text = read(`src/app/api/learning/${route}/route.ts`);
      expect(text).toContain("topics: studioTopicsSchema.optional()");
      expect(text).toContain("studioTopicLabel(");
      expect(text).toContain("uniqueTopics(");
    }
    expect(read("src/app/api/learning/oral/generate/route.ts")).toContain(
      "studioTeacherSource(service, { userId, topic, documentId, ...(topics ? { topics } : {}) })",
    );
    const exam = read("src/app/api/learning/exam/generate/route.ts");
    expect(exam).toContain("studioExamTopics(service, userId, documentId, topic, questionCount, topics)");
    // Belgesiz birden çok konu: her konu kâğıtta ayrı bölüm; konu adıyla süzülmez.
    expect(exam).toContain("topics.map((label) => ({ label, refs: [] }))");
    expect(exam).toContain('topicLabel: source.kind === "document" || topics ? undefined : topic');
  });

  it("stüdyolar ve sayfalar listeyi taşır; Sözlü ve Yazılı kendiliğinden başlar", () => {
    for (const file of ["oral-studio", "explain-studio", "written-studio"]) {
      const text = read(`src/components/learning/studio/${file}.tsx`);
      expect(text).toContain("...withTopics(");
      expect(text).toContain("studioTopicsForRequest(text, initialTopic, initialTopics)");
    }
    for (const file of ["oral-studio", "written-studio"]) {
      expect(read(`src/components/learning/studio/${file}.tsx`)).toContain("useStudioAutoStart(");
    }
    expect(read("src/components/learning/studio/explain-studio.tsx")).not.toContain("useStudioAutoStart(");
    for (const page of ["sozlu", "anlat", "yazili"]) {
      const text = read(`src/app/studio/${page}/page.tsx`);
      expect(text).toContain("readStudioTopics(params.topics)");
      expect(text).toContain("initialTopics={initialTopics}");
    }
    expect(read("src/app/studio/sozlu/page.tsx")).toContain('autoStart={params.baslat === "1"}');
    expect(read("src/app/studio/anlat/page.tsx")).not.toContain("autoStart=");
  });
});

/** Zincirlenen sorgu taklidi: her tablo kendi satırlarını verir. */
function fakeService(tables: Record<string, unknown[] | Record<string, unknown>>) {
  return {
    from(table: string) {
      const rows = tables[table];
      const chain: Record<string, unknown> = {};
      for (const name of ["select", "eq", "is", "order", "in"]) chain[name] = () => chain;
      chain.maybeSingle = async () => ({ data: Array.isArray(rows) ? (rows[0] ?? null) : rows ?? null, error: null });
      chain.then = (resolve: (value: unknown) => unknown) =>
        resolve({ data: Array.isArray(rows) ? rows : [], error: null });
      return chain;
    },
  } as unknown as SupabaseClient;
}

describe("yazılı deneme: konular belgenin kendi konularıyla eşlenir", () => {
  const service = () =>
    fakeService({
      documents: { id: "d1", file_name: "Biyoloji.pdf", status: "completed" },
      document_topic_nodes: [
        { id: "n1", title: "Hücre Zarı", parent_id: null },
        { id: "n2", title: "Mitoz Bölünme", parent_id: null },
        { id: "n3", title: "Mayoz Bölünme", parent_id: null },
      ],
      document_topic_page_links: [
        { topic_id: "n2", page_number: 3 },
        { topic_id: "n3", page_number: 5 },
      ],
    });

  it("iki konu iki bölüm, sayfalarıyla", async () => {
    const result = await studioExamTopics(service(), "u1", "d1", "Mitoz ve Mayoz", 10, ["Mitoz", "Mayoz"]);
    expect(result?.matched).toBe(true);
    expect(result?.topics.map((item) => item.label)).toEqual(["Mitoz Bölünme", "Mayoz Bölünme"]);
    expect(result?.topics[0]?.refs[0]?.pages).toEqual([3]);
  });

  it("belgede olmayan konu atlanır; hiçbiri yoksa belgenin tamamı", async () => {
    const one = await studioExamTopics(service(), "u1", "d1", "Mitoz ve Fotosentez", 10, ["Mitoz", "Fotosentez"]);
    expect(one?.topics.map((item) => item.label)).toEqual(["Mitoz Bölünme"]);
    const none = await studioExamTopics(service(), "u1", "d1", "Optik ve Fotosentez", 10, ["Optik", "Fotosentez"]);
    expect(none?.matched).toBe(false);
    expect(none?.wholeDocument).toBe(true);
  });

  it("liste yokken tek konu (eski yol)", async () => {
    const result = await studioExamTopics(service(), "u1", "d1", "Mitoz", 10);
    expect(result?.topics.map((item) => item.label)).toEqual(["Mitoz Bölünme"]);
  });
});

describe("akış: Sözlü, Yazılı deneme ve Anlatarak Öğren", () => {

  it("üç iş akışta ve çoklu konu alır", () => {
    for (const job of ["sozlu", "yazili", "anlat"] as const) {
      expect(isFlowJob(job)).toBe(true);
      expect(multiTopic(job)).toBe(true);
    }
    expect(flowJobForStudio("sozlu")).toBe("sozlu");
    expect(flowJobForStudio("anlat")).toBe("anlat");
  });

  it("Sözlü kendiliğinden başlar; Anlatarak Öğren'de öğrenci önce yazar", () => {
    const material: FlowMaterial = {
      kind: "prep-topics",
      prepId: "11111111-1111-4111-8111-111111111111",
      prepTitle: "Biyoloji",
      topics: [
        { id: "a", label: "Mitoz" },
        { id: "b", label: "Mayoz" },
      ],
      documentId: "22222222-2222-4222-8222-222222222222",
    };
    const oral = new URL(flowLaunchHref("sozlu", material)!, "https://x.test");
    expect(oral.pathname).toBe("/studio/sozlu");
    expect(oral.searchParams.getAll("topics")).toEqual(["Mitoz", "Mayoz"]);
    expect(oral.searchParams.get("baslat")).toBe("1");
    const explain = new URL(flowLaunchHref("anlat", material)!, "https://x.test");
    expect(explain.pathname).toBe("/studio/anlat");
    expect(explain.searchParams.getAll("topics")).toEqual(["Mitoz", "Mayoz"]);
    expect(explain.searchParams.get("baslat")).toBeNull();
    expect(new URL(flowLaunchHref("yazili", material)!, "https://x.test").pathname).toBe("/studio/yazili");
  });
});

const index: ChatMaterialIndex = {
  preps: [
    {
      id: "p1",
      title: "Biyoloji",
      subject: null,
      daysLeft: 9,
      documentId: "33333333-3333-4333-8333-333333333333",
      topics: [
        { id: "t1", label: "Hücre Zarı", documentTopicNodeId: null },
        { id: "t2", label: "Mitoz Bölünme", documentTopicNodeId: null },
        { id: "t3", label: "Mayoz Bölünme", documentTopicNodeId: null },
      ],
    },
  ],
  documents: [],
};

describe("sohbet: mesajın saydığı konular", () => {
  it("konu listesi: virgül, 've', 'ile'; tek konuda boş", () => {
    expect(requestedTopicList("Mitoz ve mayoz için podcast hazırla")).toEqual(["Mitoz", "mayoz"]);
    expect(requestedTopicList("Hücre zarı, mitoz ve mayoz konularında test hazırla")).toEqual([
      "Hücre zarı",
      "mitoz",
      "mayoz",
    ]);
    expect(requestedTopicList("Mitoz konusunda test hazırla")).toEqual([]);
  });

  it("her konu eşleşirse araç stüdyoda konu listesi ve belgeyle açılır", () => {
    const message = "Mitoz ve mayoz için podcast hazırla";
    const match = matchChatMaterial(message, index);
    expect(match.preps[0]?.topics?.map((item) => item.label)).toEqual(["Mitoz Bölünme", "Mayoz Bölünme"]);
    const actions = buildChatActions({ intent: detectChatIntent(message), match, nodesByPrep: new Map() });
    const podcast = actions.find((action) => action.kind === "podcast");
    const url = new URL(podcast!.href, "https://x.test");
    expect(url.pathname).toBe("/studio/podcast");
    expect(url.searchParams.getAll("topics")).toEqual(["Mitoz Bölünme", "Mayoz Bölünme"]);
    expect(url.searchParams.get("documentId")).toBe("33333333-3333-4333-8333-333333333333");
    expect(podcast!.context).toBe("Biyoloji · 2 konu");
  });

  it("bir konu eşleşmezse çoklu yol açılmaz (konu sessizce düşmez)", () => {
    const match = matchChatMaterial("Mitoz ve fotosentez için test hazırla", index);
    expect(match.preps[0]?.topics).toBeUndefined();
  });

  it("tek konu isteği eskisi gibi", () => {
    const message = "Mitoz konusunda test hazırla";
    const match = matchChatMaterial(message, index);
    expect(match.preps[0]?.topics).toBeUndefined();
    const actions = buildChatActions({ intent: detectChatIntent(message), match, nodesByPrep: new Map() });
    expect(actions.every((action) => !action.href.includes("topics="))).toBe(true);
  });
});

describe("sohbette birden çok konulu podcast kartı", () => {
  const href =
    "/studio/podcast?topic=Mitoz+B%C3%B6l%C3%BCnme+ve+Mayoz+B%C3%B6l%C3%BCnme&topics=Mitoz+B%C3%B6l%C3%BCnme&topics=Mayoz+B%C3%B6l%C3%BCnme&documentId=33333333-3333-4333-8333-333333333333";

  it("hedef: konu listesi ve belge; tek konuda ya da başka sayfada kart yok", () => {
    const target = studioProductionTarget(href);
    expect(target).toEqual({
      job: "podcast",
      topics: ["Mitoz Bölünme", "Mayoz Bölünme"],
      documentId: "33333333-3333-4333-8333-333333333333",
    });
    expect(studioProductionTarget("/studio/podcast?topic=Mitoz")).toBeNull();
    expect(studioProductionTarget("/studio/quiz?topics=A1&topics=B1")).toBeNull();
    expect(studioPodcastBody(target!, "5")).toEqual({
      topic: "Mitoz Bölünme ve Mayoz Bölünme",
      topics: ["Mitoz Bölünme", "Mayoz Bölünme"],
      length: "5",
      documentId: "33333333-3333-4333-8333-333333333333",
    });
    expect(studioPodcastReadyHref("abc")).toBe("/studio/podcast?podcastId=abc");
  });

  it("kart: iki konu, 15 Kredi; bitince kayıtlı podcast 0 Kredi ile açılır", async () => {
    const { ChatStudioProductionCard } = await import("@/components/mobile/chat-studio-production-card");
    const fetchMock = vi.fn(async () =>
      new Response(JSON.stringify({ chapters: [{ title: "Giriş" }], podcastId: "pod-1" }), { status: 200 }),
    );
    vi.stubGlobal("fetch", fetchMock);
    render(<ChatStudioProductionCard target={studioProductionTarget(href)!} context="Biyoloji · 2 konu" />);
    expect(screen.getByText("2 konu")).toBeTruthy();
    expect(screen.getByText("Biyoloji")).toBeTruthy();
    expect(screen.getByText("Mitoz Bölünme")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Oluştur · 15 Kredi" }));
    expect(await screen.findByRole("link", { name: "Hazır · Aç (0 Kredi)" })).toHaveProperty(
      "href",
      expect.stringContaining("/studio/podcast?podcastId=pod-1"),
    );
    const [url, init] = fetchMock.mock.calls[0] as unknown as [string, RequestInit];
    expect(url).toBe("/api/learning/podcast/generate");
    expect(JSON.parse(String(init.body)).topics).toEqual(["Mitoz Bölünme", "Mayoz Bölünme"]);
    vi.unstubAllGlobals();
  });

  it("kayıtlı ama iade edilmiş podcast için teslim veya tekrar onayı sunmaz", async () => {
    const { ChatStudioProductionCard } = await import("@/components/mobile/chat-studio-production-card");
    const api = vi.fn(async (_url: string, req: RequestInit) => {
      const { clientRequestId } = JSON.parse(String(req.body));
      return Response.json({ code: "podcast_refund_review", clientRequestId,
        settlement: "refunded", delivery: "unverified" }, { status: 409 });
    });
    vi.stubGlobal("fetch", api);
    render(<ChatStudioProductionCard target={studioProductionTarget(href)!} context="Biyoloji · 2 konu" />);
    fireEvent.click(screen.getByRole("button", { name: "Oluştur · 15 Kredi" }));
    expect(await screen.findByText(/Kredin iade edildi.*teslimi doğrulanamadı/)).toBeTruthy();
    expect(screen.queryByRole("button")).toBeNull();
    expect(screen.queryByRole("link")).toBeNull();
    expect(api).toHaveBeenCalledOnce();
  });

  it("podcast kartında iade sonrası yeni fiyatı onaylamadan ikinci POST gitmez", async () => {
    const { ChatStudioProductionCard } = await import("@/components/mobile/chat-studio-production-card");
    const ids: string[] = [];
    vi.stubGlobal("fetch", vi.fn(async (_url: string, init?: RequestInit) => {
      if (!init?.body) return Response.json({ price: 30, total: 30 });
      const body = JSON.parse(String(init.body));
      ids.push(body.clientRequestId);
      return ids.length === 1
        ? Response.json({ code: "operation_refunded", settlement: "refunded", refunded: true, clientRequestId: ids[0] }, { status: 409 })
        : Response.json({ chapters: [{ title: "Giriş" }], podcastId: "pod-2" });
    }));
    render(<ChatStudioProductionCard target={studioProductionTarget(href)!} context="Biyoloji · 2 konu" />);
    fireEvent.click(screen.getByRole("button", { name: "Oluştur · 15 Kredi" }));
    const confirm = await screen.findByRole("button", { name: "Yeni podcast oluştur · 30 Kredi" });
    expect(ids).toHaveLength(1);
    fireEvent.click(confirm);
    expect(await screen.findByRole("link", { name: "Hazır · Aç (0 Kredi)" })).toBeTruthy();
    expect(new Set(ids).size).toBe(2);
    expect(JSON.parse(String(vi.mocked(fetch).mock.calls.at(-1)?.[1]?.body))).toMatchObject({ approvedCredits: 30 });
    vi.unstubAllGlobals();
  });

  it("kredi yetmezse tek 'Yetersiz Kredi' penceresi; belirsiz hatada iade varsayılmadan yeniden dene", async () => {
    const { ChatStudioProductionCard } = await import("@/components/mobile/chat-studio-production-card");
    const seen: unknown[] = [];
    const listener = (event: Event) => seen.push((event as CustomEvent).detail);
    window.addEventListener("cp:insufficient-credits", listener);
    vi.stubGlobal(
      "fetch",
      vi.fn(async () =>
        new Response(JSON.stringify({ code: "INSUFFICIENT_CREDITS", required: 15, available: 3, deficit: 12 }), {
          status: 402,
        }),
      ),
    );
    render(<ChatStudioProductionCard target={studioProductionTarget(href)!} context="Biyoloji · 2 konu" />);
    fireEvent.click(screen.getByRole("button", { name: "Oluştur · 15 Kredi" }));
    await waitFor(() => expect(seen.length).toBe(1));
    window.removeEventListener("cp:insufficient-credits", listener);
    cleanup();

    vi.stubGlobal("fetch", vi.fn(async () => new Response("{}", { status: 500 })));
    render(<ChatStudioProductionCard target={studioProductionTarget(href)!} context="Biyoloji · 2 konu" />);
    fireEvent.click(screen.getByRole("button", { name: "Oluştur · 15 Kredi" }));
    expect(await screen.findByText(/Kredi durumunu işlem geçmişinden/)).toBeTruthy();
    expect(screen.queryByText(/Kredin iade edildi/)).toBeNull();
    expect(screen.getByRole("button", { name: "Yeniden dene" })).toBeTruthy();
    vi.unstubAllGlobals();
  });
});
