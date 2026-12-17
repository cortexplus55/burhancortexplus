import { notFound } from "next/navigation";
import { e2eFixturesEnabled } from "@/lib/e2e-fixture";
import { NodeResultV2 } from "@/components/parity/node-result-v2";
import "@/styles/parity-shell.css";
import "@/styles/node-result.css";
import { resultHeadline, resultMonoLine, weakAreaDeck, type WeakAreaRow } from "@/lib/learning/result-deck";

export const dynamic = "force-dynamic";

/*
  Uçtan uca örnek (P7, 17 Aralık 2026): yön veren adım sonucu, veritabanısız. `?durum=eksik` (varsayılan: 3 yanlış,
  üç zayıf alan), `?durum=tamam` (hepsi doğru), `?durum=olcumsuz` (soru taşımayan adım). Satırlar kayıtlı yanılgı
  biçiminde; içerik örnek matematik.
*/
const ROWS: WeakAreaRow[] = [
  { id: "m1", claim: "Mutlak değerin içindeki ifadenin işareti", corrected: "|x − 3| = 3 − x, çünkü x < 3", questionPreview: "x − 3" },
  { id: "m2", claim: "Köklü ifadede kök dışına çıkarma: √(x²) = |x|", corrected: "−4", questionPreview: "4" },
  { id: "m3", claim: "Ardışık iki yüzde değişiminin toplam etkisi", corrected: "%10 artış ve %10 azalış sonunda %1 azalır", questionPreview: "Değişmez" },
];

export default async function E2eSonucPage({ searchParams }: { searchParams: Promise<{ durum?: string }> }) {
  if (!e2eFixturesEnabled()) notFound();
  const durum = (await searchParams).durum ?? "eksik";
  const score = durum === "tamam" ? 10 : durum === "olcumsuz" ? null : 7;
  const total = durum === "olcumsuz" ? null : 10;
  const headline = resultHeadline({ score, total });
  return (
    <div className="cp-sor-root cp-sor-root--session">
      <main className="cp-sor-main">
        <NodeResultV2
          headline={headline}
          kicker={durum === "olcumsuz" ? "Podcast · Mutlak değer" : "Konu testi · Mutlak değer"}
          mono={resultMonoLine({ score, total, pct: score != null && total ? Math.round((score / total) * 100) : null, minutes: 6, stars: score ?? 0, gain: durum === "tamam" ? 12 : null })}
          cards={headline.tone === "gaps" ? weakAreaDeck(ROWS) : []}
          prepId="e2e-hazirlik"
          backHref="/e2e/sonuc?durum=tamam"
          replayHref="/e2e/sonuc?durum=eksik"
          replayText="Tekrar incele"
          rewriteHref={null}
          attemptId="e2e-deneme"
          nodeKind={durum === "olcumsuz" ? "podcast" : "quiz"}
          levelHint={null}
        />
      </main>
    </div>
  );
}
