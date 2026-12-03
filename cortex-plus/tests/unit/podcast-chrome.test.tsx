// @vitest-environment jsdom
import { readFileSync } from "node:fs";
import { readSource } from "./helpers/node-sources";
import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { ExamPodcastPlayer } from "@/components/parity/exam-podcast-player";

/*
  Sınav hazırlığı podcast kabuğu kıyas ürünü envanterindeki etiketleri taşır.
  Görsel ölçü tarayıcıda bakılır; bu dosya etiketlerin ve 15 sn atlamasının
  kaybolmamasını tutar. Özellik kilidi eklenmez — kapı kredi/oturumdur.
*/

afterEach(cleanup);

const player = readSource("src/components/parity/exam-podcast-player.tsx");
const session = readSource("src/components/parity/exam-node-session.tsx");
const generating = readSource("src/components/parity/node-generation-progress.tsx");
const topics = readSource("src/components/parity/exam-topic-pick.tsx");
const home = readSource("src/components/parity/exam-prep-home.tsx");

describe("podcast oynatıcı kabuğu", () => {
  it("üst başlık, transkript ve 15 saniyelik atlama duruyor", () => {
    expect(player).toContain(">Podcast<");
    expect(player).toContain("Tam transkript");
    expect(player).toContain('aria-label="15 saniye geri"');
    expect(player).toContain('aria-label="15 saniye ileri"');
    expect(player).toContain("const SKIP_MS = 15_000");
    expect(player).toContain("const SPEEDS = [1, 1.25, 1.5, 2]");
    expect(player).toContain("cycleSpeed");
    expect(player).toContain("İndir");
    expect(player).toContain("mediaSession");
    expect(player).toContain("resumeKey");
    expect(player).toContain("speakerLiveBadge");
    expect(player).toContain("cp-pod-orbs");
    expect(player).toContain("cp-pod-orb");
    // 5 Kasım 2026: yalnız konuşan sesler çizilir (`visibleSpeakers`, tek kaynak `podcast-speakers.ts`).
    expect(player).toContain("visibleSpeakers(timeline)");
    expect(player).toContain("is-${activeLine?.speaker ?? \"ada\"}");
    expect(player).toContain("cp-pod-live-script");
  });

  it("oynatma bitmeden de devam edilebiliyor", () => {
    expect(player).toContain("Devam et");
    expect(player).toContain("Dinledim, devam");
  });

  it("bölüm yokken kapatma hazırlığa döndürüyor", () => {
    const onClose = vi.fn();
    render(
      <ExamPodcastPlayer
        title="Podcast"
        chapters={[]}
        onFinish={vi.fn()}
        onClose={onClose}
      />,
    );
    expect(screen.getByText(/Podcast metni bu sefer gelmedi/)).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Kapat" }));
    expect(onClose).toHaveBeenCalledOnce();
  });

  it("satırı olmayan bölüm de kapatılabiliyor", () => {
    const onClose = vi.fn();
    render(
      <ExamPodcastPlayer
        title="Podcast"
        chapters={[{ title: "Boş", lines: [] }]}
        onFinish={vi.fn()}
        onClose={onClose}
      />,
    );
    fireEvent.click(screen.getByRole("button", { name: "Kapat" }));
    expect(onClose).toHaveBeenCalledOnce();
  });

  it("çalışma çubuğu yalnızca bölümü olan podcast'te gizleniyor", () => {
    expect(session).toContain("normalizeChapters(chapters).length > 0");
  });
});

describe("üretim ekranı", () => {
  it("bekleme başlığı duruyor; süre ve aşamalar ortak bekleme kartında (3 Aralık 2026)", () => {
    expect(generating).toContain("Dersin hazırlanıyor…");
    expect(generating).toContain("<GenerationWaitCard");
    expect(generating).toContain("feature={kind ? stepCreditFeature(kind) : null}");
  });
});

describe("konu seç ve yol", () => {
  it("konu satırı numaralı ve kapatılabilir", () => {
    expect(topics).toContain("Konu seç");
    expect(topics).toContain('aria-label="Kapat"');
    expect(topics).toContain("is-hot");
  });

  it("sıradaki etkinlik alt kartta türüyle, podcast düğümü altıgen", () => {
    // 29 Eylül 2026: kıyas ürünü düzeni — alt kart her türü (podcast dahil) aynı
    // biçimde gösteriyor; ayrı "ÖNERİLEN DERS" kartı yok.
    // 1 Aralık 2026: tür etiketi tek kaynaktan (`pathStepLabels`): aynı konudaki ikinci test "Pekiştirme testi".
    expect(home).toContain("stepLabelOf(nextNode)");
    expect(home).toContain('if (node.kind === "podcast") return "hex"');
    expect(home).toContain("cp-exam-trail-node--podcast");
    expect(home).toContain("PREP_HOME_COPY.materials");
  });
});
