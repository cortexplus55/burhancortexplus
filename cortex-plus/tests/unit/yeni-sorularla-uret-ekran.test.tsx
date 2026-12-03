// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { ResultScreen } from "@/components/parity/exam-node/result";
import { ReopenedBadge } from "@/components/parity/exam-node/chrome";
import type { NodeLifecycle } from "@/components/parity/exam-node/use-node-lifecycle";
import { StudioResults } from "@/components/learning/studio/studio-shared";

/*
  Merkezi Kredi kural D (3 Aralık 2026): sonuç ekranında yeni set düğmede kredisiyle ("Yeni Sorularla Üret · 4 Kredi"),
  eski setler "Önceki setler"de 0 Kredi; kayıtlı içerik yeniden açılınca "Açıldı · 0 Kredi" rozeti. Stüdyo sonuçları da
  aynı dil. Çizim bileşenleri durum tutmaz; istek yaşam döngüsü kancasında (`beginRegenerate`).
*/

vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: vi.fn(), replace: vi.fn(), refresh: vi.fn(), prefetch: vi.fn() }),
  usePathname: () => "/deneme-sinavlari/prep-1",
  useSearchParams: () => new URLSearchParams(),
}));

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

const noop = () => undefined;
const asyncNoop = async () => undefined;
function life(extra: Record<string, unknown> = {}): NodeLifecycle {
  return {
    prepId: "prep-1",
    nodeId: "node-1",
    kind: "quiz",
    topicId: "topic-1",
    rewriteHref: null,
    beginRewrite: asyncNoop,
    resumeEnabled: false,
    isOral: false,
    stage: "result",
    setStage: noop,
    payload: { type: "quiz", questions: [] },
    attemptId: null,
    setIndex: noop,
    setAnswers: noop,
    setCardOffer: noop,
    setCardRepeat: noop,
    cardSummary: null,
    setCardSummary: noop,
    score: { score: 4, total: 5, retried: 0 },
    spentMinutes: () => 7,
    oralGrade: null,
    nextHref: "/sonraki",
    levelHint: null,
    topicGain: null,
    pathChange: null,
    reviewScheduled: null,
    gainOpen: false,
    setGainOpen: noop,
    feedback: null,
    setFeedback: noop,
    feedbackLoading: false,
    podcastLoading: false,
    setPodcastCheckOpen: noop,
    lessonPodcast: null,
    setLessonPodcast: noop,
    lessonPodcastStatusId: null,
    lessonPodcastAudioReady: false,
    setLessonPodcastAudioReady: noop,
    isTimedExam: false,
    start: asyncNoop,
    loadLessonPodcast: asyncNoop,
    loadFeedback: asyncNoop,
    structuredLesson: null,
    unscored: false,
    heroScore: 4,
    heroTotal: 5,
    mood: null,
    rewritePending: false,
    regenerateHref: "/deneme-sinavlari/prep-1/dugum/node-1?yeni=1",
    beginRegenerate: asyncNoop,
    regeneratePending: false,
    previousSets: [],
    restudyNextHref: null,
    ...extra,
  } as unknown as NodeLifecycle;
}

describe("yol adımı sonuç ekranı", () => {
  it("'Yeni Sorularla Üret · 4 Kredi' yerinde yeni seti ister; ikincil düğme sayısı değişmez", () => {
    const beginRegenerate = vi.fn(async () => undefined);
    const setStage = vi.fn();
    const { container } = render(<ResultScreen life={life({ beginRegenerate, setStage })} />);
    const secondary = container.querySelector(".cp-result-secondary")!;
    expect(secondary.children).toHaveLength(2);
    fireEvent.click(screen.getByRole("button", { name: "Yeni Sorularla Üret · 4 Kredi" }));
    expect(setStage).toHaveBeenCalledWith("setup");
    expect(beginRegenerate).toHaveBeenCalledWith("/deneme-sinavlari/prep-1/dugum/node-1?yeni=1");
  });

  it("türe uygun ad ve tarife: kart, doğru/yanlış, podcast", () => {
    render(<ResultScreen life={life({ kind: "flashcards", payload: { type: "cards", cards: [] } })} />);
    expect(screen.getByRole("button", { name: "Yeni Kartlarla Üret · 3 Kredi" })).toBeTruthy();
    cleanup();
    render(<ResultScreen life={life({ kind: "true_false", payload: { type: "true_false", items: [] } })} />);
    expect(screen.getByRole("button", { name: "Yeni Önermelerle Üret · 3 Kredi" })).toBeTruthy();
    cleanup();
    render(<ResultScreen life={life({ kind: "podcast", payload: { type: "podcast", chapters: [] }, unscored: true })} />);
    expect(screen.getByRole("button", { name: "Yeniden Üret · 15 Kredi" })).toBeTruthy();
  });

  it("ders: 'Farklı anlat · 5 Kredi' (yeni anlatım); ayrı yeni set düğmesi yok", () => {
    render(
      <ResultScreen
        life={life({ kind: "lesson", payload: { type: "lesson", title: "Ders" }, rewriteHref: "/x", regenerateHref: null })}
      />,
    );
    expect(screen.getByRole("button", { name: "Farklı anlat · 5 Kredi" })).toBeTruthy();
    expect(screen.queryByTestId("result-regenerate")).toBeNull();
  });

  it("'Önceki setler': her biri 0 Kredi bağlantısıyla, silinmeden", () => {
    render(
      <ResultScreen
        life={life({
          previousSets: [
            { id: "set-b", createdAt: "2026-12-02T09:00:00.000Z", score: 3, total: 5 },
            { id: "set-a", createdAt: "2026-12-01T09:00:00.000Z", score: 5, total: 5 },
          ],
        })}
      />,
    );
    const group = screen.getByTestId("result-previous-sets");
    expect(group.textContent).toContain("Önceki setler");
    expect(group.textContent).toContain("0 Kredi");
    const links = group.querySelectorAll("a");
    expect(links).toHaveLength(2);
    expect(links[0]!.getAttribute("href")).toBe("/deneme-sinavlari/prep-1/dugum/node-1?incele=1&set=set-b");
    expect(links[0]!.textContent).toBe("1. set · 2 Ara · 3/5");
  });
});

describe("Açıldı · 0 Kredi rozeti", () => {
  it("kayıtlı içerik (tekrar incele / dersi tekrarla) açıkken görünür; yeni üretimde görünmez", () => {
    const { rerender } = render(<ReopenedBadge life={life({ stage: "play", payload: { type: "quiz", questions: [], reviewed: true } })} />);
    expect(screen.getByTestId("reopened-badge").textContent).toBe("Açıldı · 0 Kredi");
    rerender(<ReopenedBadge life={life({ stage: "play", payload: { type: "lesson", replayed: true } })} />);
    expect(screen.getByTestId("reopened-badge")).toBeTruthy();
    rerender(<ReopenedBadge life={life({ stage: "play", payload: { type: "quiz", questions: [] } })} />);
    expect(screen.queryByTestId("reopened-badge")).toBeNull();
  });
});

describe("Çalışma Stüdyosu sonuçları", () => {
  it("tekrar 0 Kredi, yeni set kredisiyle, önceki setler 0 Kredi", () => {
    const onRegenerate = vi.fn();
    const onOpen = vi.fn();
    render(
      <StudioResults
        tool="flash"
        topic="Fotosentez"
        title="Deste kapandı."
        lead="Öğrenildi: 8"
        onAgain={noop}
        onNew={noop}
        regenerate={{ label: "Yeni Kartlarla Üret · 3 Kredi", onClick: onRegenerate }}
        previousSets={[{ id: "deste-1", label: "1. deste · Fotosentez · 10 kart · 0 Kredi", onOpen }]}
      />,
    );
    expect(screen.getByRole("button", { name: "Tekrar dene · 0 Kredi" })).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Yeni Kartlarla Üret · 3 Kredi" }));
    expect(onRegenerate).toHaveBeenCalledTimes(1);
    fireEvent.click(screen.getByRole("button", { name: "1. deste · Fotosentez · 10 kart · 0 Kredi" }));
    expect(onOpen).toHaveBeenCalledTimes(1);
  });
});
