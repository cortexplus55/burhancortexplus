"use client";

import { ParitySorShell } from "@/components/parity/sor-shell";
import { ExamPodcastPlayer } from "@/components/parity/exam-podcast-player";
import { RadioStations } from "@/components/parity/radio-stations";
import { fixtureAccount } from "../ana-ekran/fixture";
import { fixtureCallback } from "../fixture-callback";
import tourPodcast from "@/lib/demo/tour-podcast.json";

/* Yer tutucu içerik (konu-bağımsız): satırlar uzun ki döküm ekrandan taşsın ve alt çubuğun arkasına kaysın. */
const CHAPTERS = [1, 2, 3].map((chapter) => ({
  title: `Bölüm ${chapter}`,
  lines: Array.from({ length: 6 }, (_, index) => ({
    speaker: index % 2 ? "ada" : "kerem",
    text:
      index % 3 === 1
        ? `Peki ${chapter}. bölümün ${index + 1}. noktası neden önemli?`
        : `${chapter}. bölümün ${index + 1}. satırı: bu cümle dökümün yeterince uzun olması için birkaç yan cümle taşıyor ve satır sarar.`,
  })),
}));

const LONG_CHAPTERS = [
  "Beklentilerle Genişletilmiş Phillips Eğrisi",
  "Uzun Dönem Phillips Eğrisi ve Zaman Tutarsızlığı",
  "Taylor Kuralı ve Taylor İlkesi",
  "Taylor Kuralı Sayısal Uygulama",
  "Parasal Taban, Para Çarpanı ve Likidite Tuzağı",
  "Sınav Öncesi Kısa Tekrar",
].map((title, chapter) => ({
  title,
  lines: Array.from({ length: chapter < 2 ? 8 : 7 }, (_, index) => ({
    speaker: index % 2 ? "ada" : "kerem",
    text: index === 0 && chapter === 0
      ? "Enflasyon beklentisi değiştiğinde aynı işsizlik oranına karşılık gelen enflasyon oranı da değişebildiği için kısa dönem ilişkisinin hangi beklenti altında çizildiğini bilmek gerekir."
      : index % 2
        ? "Kısa dönemle uzun dönemi ayıran temel fark nedir?"
        : "Beklentilerin zamanla değişmesi ekonomik kararları etkiler.",
  })),
}));

const STATIONS = [
  {
    prepId: "33333333-3333-4333-8333-333333333333",
    title: "Örnek hazırlık",
    items: [
      { id: "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa", title: "Birinci konu · Diyalog", topicLabel: "Birinci konu" },
      { id: "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb", title: "İkinci konu · Özet", topicLabel: "İkinci konu" },
    ],
  },
  {
    prepId: "44444444-4444-4444-8444-444444444444",
    title: "İkinci hazırlık, uzun bir başlıkla birlikte",
    items: [{ id: "cccccccc-cccc-4ccc-8ccc-cccccccccccc", title: "Üçüncü konu", topicLabel: "Üçüncü konu" }],
  },
];

/** Yalnız test fikstürü (E2E_FIXTURE=1). */
export function PodcastOynaticiFixture({ screen }: { screen: string }) {
  if (screen === "radyo" || screen === "radyo-bos") {
    return (
      <ParitySorShell userInitial="Ö" streak={2} account={fixtureAccount(false)}>
        <div className="cp-page">
          <h1>Sınav Radyosu</h1>
          <RadioStations stations={screen === "radyo-bos" ? [] : STATIONS} />
        </div>
      </ParitySorShell>
    );
  }
  if (screen === "uzun") {
    return (
      <ParitySorShell userInitial="Ö" streak={2} account={fixtureAccount(false)} chrome="session">
        <div className="cp-exam-page cp-exam-node">
          <ExamPodcastPlayer
            title="Makroekonomi"
            chapters={LONG_CHAPTERS}
            onFinish={fixtureCallback("onFinish")}
            onClose={fixtureCallback("onClose")}
          />
        </div>
      </ParitySorShell>
    );
  }
  // Mağaza görseli (L-7, 11 Aralık 2026): ürünün podcast motorunun turdaki dersten ürettiği gerçek bölüm (`?ekran=vitrin`).
  if (screen === "vitrin") {
    const episode = tourPodcast.episode as { title: string; chapters: { title: string; lines: { speaker: string; text: string }[] }[] };
    return (
      <ParitySorShell userInitial="Ö" streak={2} account={fixtureAccount(false)} chrome="session">
        <ExamPodcastPlayer
          title={episode.title}
          chapters={episode.chapters.map((chapter) => ({
            title: chapter.title,
            lines: chapter.lines.map((line) => ({ speaker: line.speaker, text: line.text })),
          }))}
          onFinish={fixtureCallback("onFinish")}
          onClose={fixtureCallback("onClose")}
        />
      </ParitySorShell>
    );
  }
  return (
    <ParitySorShell userInitial="Ö" streak={2} account={fixtureAccount(false)} chrome="session">
      <ExamPodcastPlayer title="Örnek podcast" chapters={CHAPTERS} onFinish={fixtureCallback("onFinish")} onClose={fixtureCallback("onClose")} />
    </ParitySorShell>
  );
}
