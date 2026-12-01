// @vitest-environment jsdom
/**
 * 30 Kasım 2026 canlı test (2 sayfalık basınç PDF'i): podcast oynatıcısı, ortak 15 sn / hız düğmeleri, kaynak notunun
 * PDF sayfası ve Sınav Radyosu sayfası.
 *
 * - Rozet rolü satırdan: Kerem açıklarken "Kerem soruyor" yazıyordu (rol addan çıkarılıyordu).
 * - "Ses hazırlanıyor…" alt çubuğun kendi satırında; çubuk opak, döküm açıkken üst çubuk yapışık.
 * - Stüdyo, hazırlık oynatıcısı ve radyo aynı 15 sn ve hız düğmesi (en az 44×44 px).
 * - Kaynak notunda "Sonraki" gerçekten 2. sayfayı çizer, başlık "s.2" olur; belge bir kez açılır, geç biten eski
 *   sayfa yenisinin üstüne yazılmaz.
 * - `/sinav-radyosu`: yalnız öğrencinin, sesi hazır bölümü olan hazırlıkları; Kütüphane, stüdyo ve oynatıcıdan bağlantı.
 */
import { readFileSync } from "node:fs";
import type { ReactNode } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { makeFakeDb } from "./helpers/fake-supabase";

const read = (path: string) => readFileSync(path, "utf8").replace(/\r\n/g, "\n");

const USER = "11111111-1111-4111-8111-111111111111";
const OTHER = "22222222-2222-4222-8222-222222222222";
const PREP_A = "33333333-3333-4333-8333-333333333333";
const PREP_B = "44444444-4444-4444-8444-444444444444";
const PREP_EMPTY = "55555555-5555-4555-8555-555555555555";
const PREP_OTHER = "66666666-6666-4666-8666-666666666666";
const DOC = "77777777-7777-4777-8777-777777777777";

const nav = vi.hoisted(() => ({ path: null as string | null }));
vi.mock("next/navigation", () => ({
  usePathname: () => nav.path,
  useRouter: () => ({ push: vi.fn(), replace: vi.fn(), refresh: vi.fn(), back: vi.fn() }),
  useSearchParams: () => new URLSearchParams(),
}));

// pdf.js taklidi: 2 sayfalık belge; `slow` içindeki sayfanın çizimi elle bitirilir (geç biten eski sayfa).
const pdf = vi.hoisted(() => {
  const slow = new Set<number>();
  const renders: { page: number; resolve: () => void }[] = [];
  const getDocument = vi.fn(() => {
    const doc = {
      numPages: 2,
      getPage: async (page: number) => ({
        getViewport: ({ scale }: { scale: number }) => ({ width: 600 * scale, height: 800 * scale }),
        render: () => {
          let resolve!: () => void;
          const promise = new Promise<void>((done) => {
            resolve = done;
          });
          renders.push({ page, resolve });
          if (!slow.has(page)) resolve();
          return { promise, cancel: vi.fn() };
        },
        cleanup: vi.fn(),
      }),
    };
    return { promise: Promise.resolve(doc), destroy: vi.fn(async () => undefined) };
  });
  return { slow, renders, getDocument };
});
vi.mock("pdfjs-dist/legacy/build/pdf.mjs", () => ({ GlobalWorkerOptions: { workerSrc: "" }, getDocument: pdf.getDocument }));

// Sınav Radyosu sayfası: oturum, sunucu istemcisi ve kabuk taklit; liste gerçek `loadRadioStations` ile kurulur.
const server = vi.hoisted(() => ({ client: null as unknown, playable: new Map<string, { id: string; title: string; topicLabel: string }[]>() }));
vi.mock("@/lib/auth/session", () => ({
  requireStudentArea: async () => ({ supabase: {}, user: { id: "11111111-1111-4111-8111-111111111111", email: "ogrenci@example.com" } }),
}));
vi.mock("@/lib/supabase/server", () => ({ createServiceClient: () => server.client }));
vi.mock("@/components/layout/app-shell", async () => {
  const { createElement } = await import("react");
  return {
    AppShell: ({ title, lead, children }: { title?: string; lead?: ReactNode; children: ReactNode }) =>
      createElement("main", null, createElement("h1", null, title), createElement("p", null, lead), children),
  };
});
vi.mock("@/lib/learning/prep-radio-server", () => ({
  loadPrepRadio: vi.fn(async (_service: unknown, input: { prepId: string }) => server.playable.get(input.prepId) ?? []),
}));

import { speakerLiveBadge, speakerRole } from "@/lib/learning/podcast-script";
import { ExamPodcastPlayer } from "@/components/parity/exam-podcast-player";
import {
  PodcastSeekButton,
  PodcastSpeedButton,
  prepIdFromPath,
  sinavRadyosuHref,
} from "@/components/parity/podcast-transport";
import { SourceNotesButton } from "@/components/parity/source-page-drawer";
import { DocumentPdfPreview } from "@/components/documents/document-pdf-preview";
import { isLibraryPath } from "@/components/parity/student-shell-nav";
import { loadRadioStations } from "@/lib/learning/prep-radio-stations";
import SinavRadyosuPage, { dynamic } from "@/app/sinav-radyosu/page";

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  nav.path = null;
  pdf.slow.clear();
  pdf.renders.length = 0;
  pdf.getDocument.mockClear();
});

describe("konuşmacı rozeti rolü satırdan", () => {
  it("açıklayan satır 'soruyor' değil; soru ya da dinleyiciye sorulan an 'soruyor'", () => {
    expect(speakerRole({ text: "Basınç, birim yüzeye düşen dik kuvvettir." })).toBe("explains");
    expect(speakerRole({ text: "Peki yüzey küçülünce basınç ne olur?" })).toBe("asks");
    expect(speakerRole({ beat: "ask", text: "Bir saniye dur ve düşün." })).toBe("asks");
    expect(speakerRole({ beat: "reveal", text: "Cevap: basınç artar." })).toBe("explains");
    expect(speakerLiveBadge("kerem", undefined, "Çivinin ucu sivri olduğu için yüzey küçüktür.")).toBe("🎙️ Kerem anlatıyor");
    expect(speakerLiveBadge("kerem", undefined, "Neden sivri uç daha kolay batar?")).toBe("🎙️ Kerem soruyor");
    // Ad rolü belirlemez: Ada da sorabilir, Kerem de anlatabilir.
    expect(speakerLiveBadge("ada", undefined, "Sence hangisi daha çok basınç yapar?")).toBe("🎙️ Ada soruyor");
  });

  it("iki oynatıcı rozete satırın metnini verir", () => {
    expect(read("src/components/parity/exam-podcast-player.tsx")).toContain(
      "speakerLiveBadge(activeLine.speaker, activeLine.beat, activeLine.text)",
    );
    expect(read("src/components/learning/studio/podcast-studio.tsx")).toContain(
      "speakerLiveBadge(liveSpeaker, activeFlat.beat, activeFlat.text)",
    );
  });
});

describe("hazırlık oynatıcısı", () => {
  const chapters = [
    {
      title: "Basınç",
      lines: [
        { speaker: "kerem", text: "Basınç, kuvvetin yüzey alanına bölümüdür." },
        { speaker: "ada", text: "Peki yüzey küçülürse ne olur?" },
      ],
    },
  ];

  beforeEach(() => {
    // Ses isteği bitmez: oynatıcı "Ses hazırlanıyor…" hâlinde kalır.
    vi.stubGlobal("fetch", vi.fn(() => new Promise<Response>(() => undefined)));
  });

  it("Kerem açıklarken rozet 'anlatıyor'; 'Ses hazırlanıyor…' alt çubuğun kendi satırında", () => {
    nav.path = `/deneme-sinavlari/${PREP_A}/dugum/${DOC}`;
    const { container } = render(<ExamPodcastPlayer title="Basınç" chapters={chapters} onFinish={vi.fn()} />);
    expect(container.querySelector(".cp-pod-who")?.textContent).toBe("🎙️ Kerem anlatıyor");
    const loading = container.querySelector(".cp-pod-dock > .cp-pod-state--loading");
    expect(loading?.textContent).toContain("Ses hazırlanıyor…");
    expect(loading?.getAttribute("role")).toBe("status");
    expect(container.querySelector("section.cp-pod")?.classList.contains("cx-pod")).toBe(true);
  });

  it("ortak 15 sn ve hız düğmeleri; Sınav Radyosu bağlantısı hazırlığın radyosuna", () => {
    nav.path = `/deneme-sinavlari/${PREP_A}/podcast`;
    render(<ExamPodcastPlayer title="Basınç" chapters={chapters} onFinish={vi.fn()} />);
    for (const name of ["15 saniye geri", "15 saniye ileri"]) {
      expect(screen.getByRole("button", { name }).classList.contains("cx-pod-seek")).toBe(true);
    }
    expect(screen.getByRole("button", { name: "Hız: 1×" }).classList.contains("cx-pod-speed")).toBe(true);
    const link = screen.getByTestId("sinav-radyosu-link");
    expect(link.getAttribute("href")).toBe(`/sinav-radyosu?hazirlik=${PREP_A}`);
    expect(link.textContent).toContain("Sınav Radyosu");
  });

  it("alt çubuk opak, döküm açıkken üst çubuk yapışık ve son satır çubuğun üstünde biter", () => {
    const css = read("src/styles/podcast-player.css");
    const dock = /\.cp-pod\.cx-pod:not\(\.cp-pod--embed\) > \.cp-pod-dock \{([^}]*)\}/.exec(css)?.[1] ?? "";
    expect(dock).toMatch(/background:\s*var\(--cp-bg, var\(--cx-bg-0\)\);/);
    expect(dock).not.toMatch(/transparent|linear-gradient/);
    const top = /\.cp-pod\.cx-pod:not\(\.cp-pod--embed\) > \.cp-pod-top \{([^}]*)\}/.exec(css)?.[1] ?? "";
    expect(top).toMatch(/position:\s*sticky;/);
    expect(top).toMatch(/top:\s*0;/);
    expect(top).toMatch(/background:\s*var\(--cp-bg, var\(--cx-bg-0\)\);/);
    expect(css).toMatch(/\.cp-pod\.cx-pod\.cp-pod--script > \.cp-pod-body \{[^}]*padding-bottom:/);
    expect(css).toMatch(/scroll-margin-bottom:\s*calc\(var\(--cp-pod-dock-h/);
    // Açık temada da çubuk ve döküm temanın değişkenleriyle.
    expect(css).toMatch(/:root:not\(\.dark\) \.cp-pod\.cx-pod/);
    expect(read("src/components/parity/exam-podcast-player.tsx")).toContain('import "@/styles/podcast-player.css";');
  });

  it("üst çubuğun yan boşluğu var: × kenara yapışmaz, 44 px dokunma alanı sayfayı taşırmaz", () => {
    const css = read("src/styles/podcast-player.css");
    const top = /\.cp-pod\.cx-pod > \.cp-pod-top \{([^}]*)\}/.exec(css)?.[1] ?? "";
    const pad = /padding-inline:\s*clamp\(([\d.]+)rem/.exec(top);
    // × 36 px, dokunma alanı 44 px: her yanda en az 4 px taşar; en küçük boşluk (12 px) bunu karşılar.
    expect(Number(pad?.[1] ?? 0) * 16).toBeGreaterThanOrEqual(8);
  });
});

describe("ortak 15 sn ve hız düğmesi", () => {
  it("tek bileşen, 44×44 px dokunma alanı, Türkçe hız yazımı", () => {
    const onSeek = vi.fn();
    const onSpeed = vi.fn();
    render(
      <div>
        <PodcastSeekButton direction="back" onClick={onSeek} />
        <PodcastSeekButton direction="forward" onClick={onSeek} />
        <PodcastSpeedButton speed={1.25} onClick={onSpeed} />
      </div>,
    );
    fireEvent.click(screen.getByRole("button", { name: "15 saniye geri" }));
    fireEvent.click(screen.getByRole("button", { name: "15 saniye ileri" }));
    fireEvent.click(screen.getByRole("button", { name: "Hız: 1,25×" }));
    expect(onSeek).toHaveBeenCalledTimes(2);
    expect(onSpeed).toHaveBeenCalledOnce();
    expect(screen.getByRole("button", { name: "Hız: 1,25×" }).textContent).toBe("1,25×");

    const css = read("src/styles/podcast-transport.css");
    const base = /\.cx-pod-seek,\n\.cx-pod-speed \{([^}]*)\}/.exec(css)?.[1] ?? "";
    expect(base).toMatch(/min-width:\s*var\(--cx-tap-min, 44px\);/);
    expect(base).toMatch(/min-height:\s*var\(--cx-tap-min, 44px\);/);
    expect(css).toMatch(/\.cx-pod-seek \{[^}]*width:\s*var\(--cx-tap-min, 44px\);/);
    expect(read("src/styles/tokens.css")).toMatch(/--cx-tap-min:\s*44px;/);
  });

  it("stüdyo, hazırlık oynatıcısı ve radyo aynı bileşeni kullanır; eski ayrı çizimler yok", () => {
    const studio = read("src/components/learning/studio/podcast-studio.tsx");
    const player = read("src/components/parity/exam-podcast-player.tsx");
    const radio = read("src/components/parity/prep-radio.tsx");
    for (const source of [studio, player, radio]) {
      expect(source).toMatch(/from "@\/components\/parity\/podcast-transport"/);
      expect(source).toContain("<PodcastSeekButton");
      expect(source).toContain("<PodcastSpeedButton");
    }
    expect(player).not.toContain("function SkipSeconds");
    expect(player).not.toContain('className="cp-pod-rate"');
    expect(studio).not.toContain("ls-pod-skip");
    expect(studio).not.toMatch(/RotateCcw|RotateCw/);
    expect(studio).not.toContain('role="group" aria-label="Oynatma hızı"');
  });
});

describe("kaynak notunun PDF sayfası", () => {
  const targets = [{ documentId: DOC, page: 1, fileName: "basinc.pdf", label: "basinc.pdf · s.1" }];

  beforeEach(() => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async () =>
        new Response(
          JSON.stringify({ ok: true, page: 1, fileName: "basinc.pdf", kind: "pdf", signedUrl: "https://depo.example/basinc.pdf", text: null }),
          { status: 200, headers: { "Content-Type": "application/json" } },
        ),
      ),
    );
  });

  const shown = () => screen.getByTestId("pdf-page").getAttribute("data-page");

  it("'Sonraki' 2. sayfayı çizer ve başlık 's.2' olur; 'Önceki' 1. sayfaya döner; belge bir kez açılır", async () => {
    render(<SourceNotesButton targets={targets} />);
    fireEvent.click(screen.getByRole("button", { name: "Kaynak notu gör" }));
    const dialog = screen.getByRole("dialog");
    await waitFor(() => expect(shown()).toBe("1"));
    expect(within(dialog).getByRole("heading").textContent).toBe("basinc.pdf · s.1");
    expect(within(dialog).getByTestId("pdf-page-count").textContent).toBe("s.1 / 2");

    fireEvent.click(within(dialog).getByRole("button", { name: /Sonraki/ }));
    expect(within(dialog).getByRole("heading").textContent).toBe("basinc.pdf · s.2");
    expect(within(dialog).getByTestId("pdf-page-count").textContent).toBe("s.2 / 2");
    await waitFor(() => expect(shown()).toBe("2"));
    expect(dialog.querySelector("canvas")?.getAttribute("aria-label")).toBe("Sayfa 2");
    expect(within(dialog).getByRole("button", { name: /Sonraki/ }).hasAttribute("disabled")).toBe(true);

    fireEvent.click(within(dialog).getByRole("button", { name: /Önceki/ }));
    await waitFor(() => expect(shown()).toBe("1"));
    expect(within(dialog).getByRole("heading").textContent).toBe("basinc.pdf · s.1");
    // Kök neden: her sayfa değişiminde belge baştan indirilip açılıyordu.
    expect(pdf.getDocument).toHaveBeenCalledTimes(1);
  });

  it("geç biten eski sayfa yenisinin üstüne yazılmaz; istenen sayfa gelene kadar 'açılıyor' yazar", async () => {
    pdf.slow.add(1);
    render(<SourceNotesButton targets={targets} />);
    fireEvent.click(screen.getByRole("button", { name: "Kaynak notu gör" }));
    const dialog = screen.getByRole("dialog");
    await waitFor(() => expect(within(dialog).getByRole("button", { name: /Sonraki/ })).toBeTruthy());
    expect(within(dialog).getByText("Sayfa 1 açılıyor…")).toBeTruthy();
    fireEvent.click(within(dialog).getByRole("button", { name: /Sonraki/ }));
    await waitFor(() => expect(shown()).toBe("2"));
    await act(async () => {
      pdf.renders.find((entry) => entry.page === 1)?.resolve();
      await new Promise((done) => setTimeout(done, 0));
    });
    expect(shown()).toBe("2");
    expect(dialog.querySelectorAll("canvas")).toHaveLength(1);
    expect(dialog.querySelector("canvas")?.getAttribute("aria-label")).toBe("Sayfa 2");
    expect(within(dialog).queryByText(/açılıyor/)).toBeNull();
  });

  it("kaynak çekmecesi ve şema kartı da aynı görüntüleyiciyi kullanır (eski önizleme yok)", () => {
    const drawer = read("src/components/parity/source-page-drawer.tsx");
    expect(drawer).not.toContain("DocumentPdfPreview");
    expect(drawer.match(/<SourcePdfViewer /g)).toHaveLength(3);
  });
});

describe("Belgelerim PDF önizlemesi (1 Aralık 2026)", () => {
  const URL_A = "https://depo.example/belge.pdf?imza=a";
  const shown = () => screen.getByTestId("pdf-page").getAttribute("data-page");

  it("'Sonraki' 2. sayfayı gerçekten çizer, sayaç ve çizim aynı; belge bir kez açılır", async () => {
    render(<DocumentPdfPreview signedUrl={URL_A} />);
    await waitFor(() => expect(shown()).toBe("1"));
    expect(screen.getByTestId("pdf-page-count").textContent).toBe("s.1 / 2");
    fireEvent.click(screen.getByRole("button", { name: /Sonraki/ }));
    expect(screen.getByTestId("pdf-page-count").textContent).toBe("s.2 / 2");
    await waitFor(() => expect(shown()).toBe("2"));
    expect(screen.getByRole("img", { name: "Sayfa 2" })).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: /Önceki/ }));
    await waitFor(() => expect(shown()).toBe("1"));
    // Kök neden: her sayfa değişiminde belge baştan indirilip yeni işçiyle açılıyordu.
    expect(pdf.getDocument).toHaveBeenCalledTimes(1);
  });

  it("geç biten eski sayfa yenisinin üstüne yazılmaz; beklerken 'Sayfa N açılıyor…'", async () => {
    pdf.slow.add(1);
    render(<DocumentPdfPreview signedUrl={URL_A} />);
    await waitFor(() => expect(screen.getByRole("button", { name: /Sonraki/ })).toBeTruthy());
    expect(screen.getByText("Sayfa 1 açılıyor…")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: /Sonraki/ }));
    await waitFor(() => expect(shown()).toBe("2"));
    await act(async () => {
      pdf.renders.find((entry) => entry.page === 1)?.resolve();
      await new Promise((done) => setTimeout(done, 0));
    });
    expect(shown()).toBe("2");
    expect(screen.getAllByRole("img")).toHaveLength(1);
    expect(screen.queryByText(/açılıyor/)).toBeNull();
  });

  it("adresteki ?sayfa= ilk sayfayı belirler ve değişince ona geçer; belgede olmayan sayfa son sayfaya çekilir", async () => {
    const view = render(<DocumentPdfPreview signedUrl={URL_A} initialPage={2} />);
    await waitFor(() => expect(shown()).toBe("2"));
    view.rerender(<DocumentPdfPreview signedUrl={URL_A} initialPage={1} />);
    await waitFor(() => expect(shown()).toBe("1"));
    view.rerender(<DocumentPdfPreview signedUrl={URL_A} initialPage={9} />);
    await waitFor(() => expect(shown()).toBe("2"));
    expect(screen.getByTestId("pdf-page-count").textContent).toBe("s.2 / 2");
  });

  it("Belgelerim önizlemesi ortak görüntüleyiciyi kullanır; kendi pdf.js kopyası yok", () => {
    const preview = read("src/components/documents/document-pdf-preview.tsx");
    expect(preview).toContain("<SourcePdfViewer ");
    expect(preview).not.toContain("pdfjs-dist");
    expect(preview).toContain('id="belge-onizleme"');
  });
});

describe("Sınav Radyosu sayfası", () => {
  function seed() {
    const fake = makeFakeDb({
      exam_preps: [
        { id: PREP_A, user_id: USER, title: "Fizik · Basınç", exam_type: "TYT", created_at: "2026-11-01T00:00:00Z" },
        { id: PREP_B, user_id: USER, title: "Kimya", exam_type: "AYT", created_at: "2026-11-20T00:00:00Z" },
        { id: PREP_EMPTY, user_id: USER, title: "Sesi hazır değil", exam_type: "TYT", created_at: "2026-11-25T00:00:00Z" },
        { id: PREP_OTHER, user_id: OTHER, title: "Başkasının hazırlığı", exam_type: "TYT", created_at: "2026-11-26T00:00:00Z" },
      ],
      exam_prep_podcasts: [
        { id: "p1", exam_prep_id: PREP_A, user_id: USER },
        { id: "p2", exam_prep_id: PREP_B, user_id: USER },
        { id: "p3", exam_prep_id: PREP_EMPTY, user_id: USER },
        { id: "p4", exam_prep_id: PREP_OTHER, user_id: OTHER },
      ],
      exam_prep_node_attempts: [
        // A en son çalışıldı (B daha yeni kurulmuş olsa da önce A).
        { exam_prep_id: PREP_A, user_id: USER, updated_at: "2026-11-30T09:00:00Z" },
        { exam_prep_id: PREP_B, user_id: USER, updated_at: "2026-11-22T09:00:00Z" },
      ],
      exam_prep_topics: [
        { exam_prep_id: PREP_A, label: "Katı basıncı", sort_order: 1 },
        { exam_prep_id: PREP_A, label: "Sıvı basıncı", sort_order: 2 },
      ],
      exam_prep_nodes: [],
    });
    server.client = fake.client;
    server.playable.clear();
    server.playable.set(PREP_A, [
      { id: "a1", title: "Katı basıncı", topicLabel: "Katı basıncı" },
      { id: "a2", title: "Sıvı basıncı", topicLabel: "Sıvı basıncı" },
    ]);
    server.playable.set(PREP_B, [{ id: "b1", title: "Mol kavramı", topicLabel: "Mol kavramı" }]);
    server.playable.set(PREP_OTHER, [{ id: "o1", title: "Başkası", topicLabel: "Başkası" }]);
    return fake;
  }

  beforeEach(() => {
    // Radyo çubuğu ses isteğini bekler (bitmez): çalma bu testin konusu değil.
    vi.stubGlobal("fetch", vi.fn(() => new Promise<Response>(() => undefined)));
  });

  it("yalnız öğrencinin, sesi hazır bölümü olan hazırlıkları; en son çalışılan önce", async () => {
    const fake = seed();
    const stations = await loadRadioStations(fake.client as never, USER);
    expect(stations.map((station) => station.prepId)).toEqual([PREP_A, PREP_B]);
    expect(stations[0]!.items.map((item) => item.id)).toEqual(["a1", "a2"]);
    // Her hazırlık ve bölüm okuması öğrencinin kimliğiyle süzülür.
    for (const table of ["exam_preps", "exam_prep_podcasts", "exam_prep_node_attempts"]) {
      const reads = fake.db.log.filter((entry) => entry.table === table);
      expect(reads.length, table).toBeGreaterThan(0);
      for (const entry of reads) expect(entry.filters, table).toContain(`user_id=${USER}`);
    }
  });

  it("sayfa listeyi çizer; ?hazirlik= o hazırlığın radyosunu açık getirir; tek radyo", async () => {
    seed();
    expect(dynamic).toBe("force-dynamic");
    render(await SinavRadyosuPage({ searchParams: Promise.resolve({ hazirlik: PREP_B }) }));
    expect(screen.getByRole("heading", { level: 1 }).textContent).toBe("Sınav Radyosu");
    const rows = [...document.querySelectorAll(".cx-radio-station")].map((row) => row.getAttribute("data-prep-id"));
    expect(rows).toEqual([PREP_A, PREP_B]);
    expect(document.body.textContent).not.toContain("Başkasının hazırlığı");
    expect(document.body.textContent).not.toContain("Sesi hazır değil");
    const listen = screen.getAllByRole("button", { name: /^Dinle/ });
    expect(listen.map((button) => button.getAttribute("aria-pressed"))).toEqual(["false", "true"]);
    expect(screen.getAllByRole("region", { name: "Sınav Radyosu" })).toHaveLength(1);
    // Başka hazırlık seçilince önceki çubuk kapanır: ekranda yine tek radyo.
    fireEvent.click(listen[0]!);
    expect(screen.getAllByRole("region", { name: "Sınav Radyosu" })).toHaveLength(1);
    expect(listen.map((button) => button.getAttribute("aria-pressed"))).toEqual(["true", "false"]);
  });

  it("hazır bölüm yoksa ne çaldığını anlatan boş durum ve hazırlıklara bağlantı", async () => {
    seed();
    server.playable.clear();
    render(await SinavRadyosuPage({ searchParams: Promise.resolve({}) }));
    const empty = screen.getByTestId("sinav-radyosu-empty");
    expect(empty.textContent).toContain("daha önce hazırlanan podcast'leri sırayla çalar");
    expect(within(empty).getByRole("link").getAttribute("href")).toBe("/deneme-sinavlari");
  });

  it("oturum isteyen sayfa: Suspense ve loading.tsx yok", () => {
    const page = read("src/app/sinav-radyosu/page.tsx");
    expect(page).not.toMatch(/<Suspense|import \{[^}]*Suspense/);
    expect(page).toContain("requireStudentArea()");
    expect(() => readFileSync("src/app/sinav-radyosu/loading.tsx")).toThrow();
  });
});

describe("Sınav Radyosu'na tek dokunuşla", () => {
  it("adres yardımcıları: hazırlık kimliği yalnız geçerliyse", () => {
    expect(sinavRadyosuHref(PREP_A)).toBe(`/sinav-radyosu?hazirlik=${PREP_A}`);
    expect(sinavRadyosuHref("x")).toBe("/sinav-radyosu");
    expect(sinavRadyosuHref(null)).toBe("/sinav-radyosu");
    expect(prepIdFromPath(`/deneme-sinavlari/${PREP_A}/dugum/${DOC}`)).toBe(PREP_A);
    expect(prepIdFromPath("/deneme-sinavlari/olustur")).toBeNull();
    expect(prepIdFromPath(null)).toBeNull();
  });

  it("stüdyo girişi ve oynatıcısı, hazırlık oynatıcısı ve Kütüphane bağlantı verir", () => {
    const studio = read("src/components/learning/studio/podcast-studio.tsx");
    const belowHero = studio.slice(studio.indexOf("belowHero={"), studio.indexOf("placeholder="));
    expect(belowHero).toContain("<SinavRadyosuLink />");
    expect(studio.match(/<SinavRadyosuLink/g)?.length).toBeGreaterThanOrEqual(2);
    expect(read("src/components/parity/exam-podcast-player.tsx")).toContain("<SinavRadyosuLink prepId={radioPrepId} />");
    expect(read("src/components/parity/sor-shell.tsx")).toContain('{ href: "/sinav-radyosu", label: "Sınav Radyosu", icon: Radio }');
    expect(isLibraryPath("/sinav-radyosu")).toBe(true);
  });
});
