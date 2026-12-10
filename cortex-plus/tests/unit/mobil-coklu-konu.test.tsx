// @vitest-environment jsdom
import { readFileSync } from "node:fs";
import path from "node:path";
import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import type { SupabaseClient } from "@supabase/supabase-js";
import {
  joinTopicLabels,
  readStudioTopics,
  STUDIO_MAX_TOPICS,
  studioTopicLabel,
  studioTopicsForRequest,
  topicsDisplayLabel,
  topicsScopeLine,
  uniqueTopics,
} from "@/lib/learning/studio-topics";
import { studioTopicsSchema } from "@/lib/learning/studio-topics-schema";
import { flowLaunchHref, materialCard, materialCards, topicsButtonLabel, withoutMaterialCard, type FlowPrep } from "@/lib/mobile/material-flow";
import { loadDocumentGenerationContext, WHOLE_DOCUMENT_PAGES } from "@/lib/documents/generation-context";

/*
  Stüdyoda birden çok konu (10 Aralık 2026, ürün sahibinin kararı: "çoklu konuyu da hallet"). Uçlar `topics` listesini
  alır; belgeyle her konunun sayfaları birleşir, toplam sayfa "belgenin tamamı" sınırını geçmez; akış konuları çoklu
  seçer, video tek konu kalır.
*/

vi.mock("server-only", () => ({}));
const push = vi.fn();
vi.mock("next/navigation", () => ({ useRouter: () => ({ push, replace: vi.fn(), refresh: vi.fn() }), usePathname: () => "/uret/test" }));

const ROOT = path.resolve(__dirname, "../..");
const read = (file: string) => readFileSync(path.join(ROOT, file), "utf8");

afterEach(() => {
  cleanup();
  push.mockReset();
});

describe("konu listesi kuralları", () => {
  it("Türkçe liste, tekrar yok, sınır 6", () => {
    expect(joinTopicLabels(["A"])).toBe("A");
    expect(joinTopicLabels(["A", "B"])).toBe("A ve B");
    expect(joinTopicLabels(["A", "B", "C"])).toBe("A, B ve C");
    expect(uniqueTopics(["Mitoz", "mitoz", " Mayoz ", "x"])).toEqual(["Mitoz", "Mayoz"]);
    expect(uniqueTopics(Array.from({ length: 9 }, (_, i) => `Konu ${i}`))).toHaveLength(STUDIO_MAX_TOPICS);
  });

  it("motora giden ad listeden; liste yoksa tek konu", () => {
    expect(studioTopicLabel("kutudaki ad", ["Mitoz", "Mayoz"])).toBe("Mitoz ve Mayoz");
    expect(studioTopicLabel(" Mitoz ", undefined)).toBe("Mitoz");
    expect(studioTopicLabel("Mitoz", ["Mitoz"])).toBe("Mitoz");
  });

  it("kapsam satırı her konuyu anar ve başka başlığı bölüm yaptırmaz", () => {
    const line = topicsScopeLine(["Mitoz", "Mayoz"]);
    expect(line).toContain("«Mitoz», «Mayoz»");
    expect(line).toContain("Her konuya yer ver");
    expect(line).toContain("bölüm yapma");
    expect(topicsScopeLine(["Mitoz"])).toBe("");
  });

  it("uç şeması 2–6 konu kabul eder", () => {
    expect(studioTopicsSchema.safeParse(["A1", "B1"]).success).toBe(true);
    expect(studioTopicsSchema.safeParse(["A1"]).success).toBe(false);
    expect(studioTopicsSchema.safeParse(Array.from({ length: 7 }, (_, i) => `K${i}`)).success).toBe(false);
  });

  it("adres listesi ve istek listesi: kutudaki ad değişince liste düşer", () => {
    expect(readStudioTopics(["Mitoz", "Mayoz"])).toEqual(["Mitoz", "Mayoz"]);
    expect(readStudioTopics("Mitoz")).toEqual([]);
    expect(readStudioTopics(undefined)).toEqual([]);
    expect(studioTopicsForRequest("Mitoz ve Mayoz", "Mitoz ve Mayoz", ["Mitoz", "Mayoz"])).toEqual(["Mitoz", "Mayoz"]);
    expect(studioTopicsForRequest("Hücre zarı", "Mitoz ve Mayoz", ["Mitoz", "Mayoz"])).toBeUndefined();
    expect(studioTopicsForRequest("Mitoz", "Mitoz", [])).toBeUndefined();
  });

  it("görünen ad uçların 300 harf sınırına sığar", () => {
    const long = Array.from({ length: 6 }, (_, i) => `Çok uzun bir ünite adı ${i} ve alt başlıklarıyla birlikte yazılmış`);
    const label = topicsDisplayLabel(long);
    expect(label.length).toBeLessThanOrEqual(280);
    expect(label).toMatch(/ve \d konu daha$/);
    expect(topicsDisplayLabel(["Mitoz", "Mayoz"])).toBe("Mitoz ve Mayoz");
  });
});

describe("akış: seçim → stüdyo adresi", () => {
  const PREP_ID = "11111111-1111-4111-8111-111111111111";
  const topics = [
    { id: "t1", label: "Mitoz bölünme" },
    { id: "t2", label: "Mayoz bölünme" },
  ];

  it("iki konu: `topics` listesi, görünen ad, belge, baslat=1", () => {
    const href = flowLaunchHref("kartlar", { kind: "prep-topics", prepId: PREP_ID, prepTitle: "Biyoloji", topics, documentId: "d1" });
    const url = new URL(`https://x${href}`);
    expect(url.pathname).toBe("/studio/flashcard");
    expect(url.searchParams.getAll("topics")).toEqual(["Mitoz bölünme", "Mayoz bölünme"]);
    expect(url.searchParams.get("topic")).toBe("Mitoz bölünme ve Mayoz bölünme");
    expect(url.searchParams.get("documentId")).toBe("d1");
    expect(url.searchParams.get("baslat")).toBe("1");
  });

  it("video çoklu konu almaz; düğme adı seçim sayısıyla", () => {
    expect(flowLaunchHref("video", { kind: "prep-topics", prepId: PREP_ID, prepTitle: "B", topics, documentId: null })).toBeNull();
    expect(topicsButtonLabel("test", 0)).toBe("Hazırlığın tamamını kullan");
    expect(topicsButtonLabel("test", 3)).toBe("Seçilenleri kullan (3)");
    expect(topicsButtonLabel("video", 0)).toBe("Bir konu seç");
    expect(topicsButtonLabel("video", 1)).toBe("Seçileni kullan");
    expect(materialCard({ kind: "prep-topics", prepId: PREP_ID, prepTitle: "Biyoloji", topics, documentId: null })).toEqual({
      title: "2 konu",
      detail: "Mitoz bölünme ve Mayoz bölünme · Biyoloji",
    });
  });

  it("özet kartları: konu başına kart; çıkarınca iki konudan tek konuya, son karttan boşa", () => {
    const material = { kind: "prep-topics" as const, prepId: PREP_ID, prepTitle: "Biyoloji", topics, documentId: null };
    expect(materialCards(material).map((card) => card.title)).toEqual(["Mitoz bölünme", "Mayoz bölünme"]);
    expect(withoutMaterialCard(material, "t1")).toMatchObject({ kind: "prep-topic", topicId: "t2", topicLabel: "Mayoz bölünme" });
    expect(withoutMaterialCard({ kind: "text", topic: "abc" }, "text")).toBeNull();
  });

  const PREP: FlowPrep = {
    id: PREP_ID,
    title: "Biyoloji",
    progressPct: 20,
    daysLeft: 5,
    documentId: null,
    topics: Array.from({ length: 7 }, (_, i) => ({ id: `t${i}`, label: `Konu ${i + 1}`, subtopics: [], status: null })),
  };

  it("ekran: onay kutulu çoklu seçim, en çok 6, özet ve adres", async () => {
    const { MaterialFlow } = await import("@/components/mobile/material-flow");
    render(<MaterialFlow job="test" preps={[PREP]} />);
    fireEvent.click(screen.getByText("Biyoloji"));
    expect(screen.getByRole("group", { name: "Konular" })).toBeTruthy();
    fireEvent.click(screen.getByRole("checkbox", { name: /Konu 1/ }));
    fireEvent.click(screen.getByRole("checkbox", { name: /Konu 3/ }));
    expect(screen.getByRole("button", { name: "Seçilenleri kullan (2)" })).toBeTruthy();
    for (const n of [2, 4, 5, 6]) fireEvent.click(screen.getByRole("checkbox", { name: new RegExp(`Konu ${n}$`) }));
    expect((screen.getByRole("checkbox", { name: /Konu 7/ }) as HTMLButtonElement).disabled).toBe(true);
    expect(screen.getByText(`Bir seferde en çok ${STUDIO_MAX_TOPICS} konu seçebilirsin.`)).toBeTruthy();
    fireEvent.click(screen.getByRole("checkbox", { name: /Konu 6/ }));
    fireEvent.click(screen.getByRole("button", { name: "Seçilenleri kullan (5)" }));
    // Özet: her konu ayrı numaralı kart, tek tek çıkarılır.
    expect(document.querySelectorAll(".cxm-flow-material")).toHaveLength(5);
    fireEvent.click(screen.getByRole("button", { name: "Konu 2 materyalini çıkar" }));
    expect(document.querySelectorAll(".cxm-flow-material")).toHaveLength(4);
    fireEvent.click(screen.getByRole("button", { name: /Testi oluştur · \d+ Kredi/ }));
    const url = new URL(`https://x${push.mock.calls[0][0]}`);
    expect(url.searchParams.getAll("topics")).toEqual(["Konu 1", "Konu 3", "Konu 4", "Konu 5"]);
  });

  it("video ekranında tek seçim kalır", async () => {
    const { MaterialFlow } = await import("@/components/mobile/material-flow");
    render(<MaterialFlow job="video" preps={[PREP]} />);
    fireEvent.click(screen.getByText("Biyoloji"));
    expect(screen.getByRole("radiogroup", { name: "Konular" })).toBeTruthy();
    fireEvent.click(screen.getByRole("radio", { name: /Konu 1/ }));
    fireEvent.click(screen.getByRole("radio", { name: /Konu 2/ }));
    expect(screen.getAllByRole("radio").filter((node) => node.getAttribute("aria-checked") === "true")).toHaveLength(1);
  });
});

describe("sunucu: her konunun sayfaları birleşir, toplam 14'ü geçmez", () => {
  function fakeService(links: Record<string, number[]>, pageCount: number) {
    const pageQueries: number[][] = [];
    const service = {
      from(table: string) {
        let columns = "";
        let topicId = "";
        let pages: number[] = [];
        const query = {
          select(value: string) {
            columns = value;
            return query;
          },
          eq(column: string, value: string) {
            if (column === "topic_id") topicId = value;
            return query;
          },
          is() {
            return query;
          },
          order() {
            return query;
          },
          range() {
            return query;
          },
          in(_column: string, values: number[]) {
            pages = values;
            pageQueries.push(values);
            return query;
          },
          maybeSingle: async () => ({ data: { id: "doc", file_name: "Biyoloji.pdf", status: "completed" }, error: null }),
          then(resolve: (value: unknown) => void) {
            const data =
              table === "document_topic_nodes"
                ? [
                    { id: "mitoz", title: "Mitoz Bölünme", parent_id: null },
                    { id: "mayoz", title: "Mayoz Bölünme", parent_id: null },
                  ]
                : table === "document_topic_page_links"
                  ? (links[topicId] ?? []).map((page_number) => ({ page_number }))
                  : columns.includes("text_content")
                    ? pages.map((page) => ({ page_number: page, text_content: `Sayfa ${page} metni.`, formulas: [], extraction_ok: true, page_kind: "content" }))
                    : Array.from({ length: pageCount }, (_, i) => ({ page_number: i + 1, headings: [], extraction_ok: true, page_kind: "content" }));
            return Promise.resolve({ data, error: null }).then(resolve);
          },
        };
        return query;
      },
    } as unknown as SupabaseClient;
    return { service, pageQueries };
  }

  it("iki konunun sayfaları birlikte gelir; bitişik çekirdeğe kesilmez", async () => {
    const { service } = fakeService({ mitoz: [3, 4], mayoz: [20, 21] }, 30);
    const context = await loadDocumentGenerationContext(service, "u", "doc", "Mitoz ve Mayoz", { topics: ["Mitoz", "Mayoz"] });
    expect(context?.topicPages).toEqual([3, 4, 20, 21]);
    expect(context?.topicTitles).toEqual(["Mitoz Bölünme", "Mayoz Bölünme"]);
    expect(context?.wholeDocument).toBe(false);
    expect(context?.excerpt).toContain("[s.3]");
    expect(context?.excerpt).toContain("[s.21]");
  });

  it("uzun konularda toplam sayfa belgenin tamamı sınırını geçmez (bedel aynı)", async () => {
    const many = (start: number) => Array.from({ length: 20 }, (_, i) => start + i);
    const { service } = fakeService({ mitoz: many(1), mayoz: many(40) }, 80);
    const context = await loadDocumentGenerationContext(service, "u", "doc", "Mitoz ve Mayoz", { topics: ["Mitoz", "Mayoz"] });
    expect(context?.topicPages.length).toBeLessThanOrEqual(WHOLE_DOCUMENT_PAGES);
    expect(context?.topicPages.some((page) => page < 40)).toBe(true);
    expect(context?.topicPages.some((page) => page >= 40)).toBe(true);
  });

  it("belgede olmayan konu atlanır; hiçbiri yoksa belgenin tamamına genişler", async () => {
    const one = fakeService({ mitoz: [5] }, 10);
    const partial = await loadDocumentGenerationContext(one.service, "u", "doc", "x", { topics: ["Mitoz", "Fotosentez"] });
    expect(partial?.topicTitles).toEqual(["Mitoz Bölünme"]);
    const none = fakeService({}, 10);
    const fallback = await loadDocumentGenerationContext(none.service, "u", "doc", "x", { topics: ["Fotosentez", "Solunum"] });
    expect(fallback?.wholeDocument).toBe(true);
    expect(fallback?.matched).toBe(false);
  });

  it("tek konuda davranış aynı (liste yokken eski yol)", async () => {
    const { service } = fakeService({ mitoz: [3, 4, 5] }, 10);
    const context = await loadDocumentGenerationContext(service, "u", "doc", "Mitoz");
    expect(context?.topicPages).toEqual([3, 4, 5]);
    expect(context?.topicTitles).toBeUndefined();
  });

  it("dört uç listeyi alır, kaynak satırına geçirir; açıklama ve video tek konu", () => {
    for (const route of ["flashcards", "podcast", "true-false", "quiz"]) {
      const text = read(`src/app/api/learning/${route}/generate/route.ts`);
      expect(text).toContain("topics: studioTopicsSchema.optional()");
      expect(text).toContain("studioTopicLabel(parsedBody.data.topic, topics)");
    }
    expect(read("src/lib/learning/studio-teacher-source.ts")).toContain("topicsScopeLine(context.topicTitles)");
    // İstemci paketine zod girmesin: şema ayrı dosyada.
    expect(read("src/lib/learning/studio-topics.ts")).not.toContain('from "zod"');
  });
});

describe("stüdyolar listeyi uca gönderir", () => {
  it("dört stüdyo ve dört sayfa", () => {
    for (const file of ["quiz-studio", "flashcard-studio", "podcast-studio", "true-false-studio"]) {
      const text = read(`src/components/learning/studio/${file}.tsx`);
      expect(text).toContain("...withTopics(");
      expect(text).toContain("studioTopicsForRequest(text, initialTopic, initialTopics)");
    }
    for (const page of ["quiz", "flashcard", "podcast", "dogru-yanlis"]) {
      const text = read(`src/app/studio/${page}/page.tsx`);
      expect(text).toContain("readStudioTopics(params.topics)");
      expect(text).toContain("initialTopics={initialTopics}");
    }
  });
});
