import { notFound } from "next/navigation";
import { e2eFixturesEnabled } from "@/lib/e2e-fixture";
import type { PublicLessonV3 } from "@/lib/learning/lesson-play-v3";
import type { LessonV3 } from "@/lib/learning/lesson-v3";
import { SadelestirmeFixture } from "./fixture";
import "@/styles/parity-shell.css";

export const dynamic = "force-dynamic";

/**
 * Sadeleştirme fikstürü (29 Kasım 2026), veritabanısız ve ağ isteksiz:
 * `?ekran=bitis`: ders bitiş kartı (gerçek `ResultScreen`, sahte oturum durumu).
 * `?ekran=ders`: ders ekranı yazılırken (`building`): soru → "Harika! Devam et" çubuğu ve "Farklı anlat"; son adımda
 * bekleme kartı ve 8 sn sonra "Okuduklarımla bitir".
 */
const LESSON = {
  format: 3,
  title: "Köklü Sayılar",
  overview: "Kökün dışına çıkarma ve kök içine alma.",
  screens: [
    {
      heading: "Kök dışına çıkarma",
      concept: "Kök dışına çıkarma",
      lead: "Tam kare çarpan kökün dışına çıkar.",
      blocks: [
        {
          type: "text",
          text: "Kökün içindeki sayıyı **tam kare çarpan** ile başka bir çarpanın çarpımı olarak yaz; tam kare çarpan kökün dışına çıkar: $\sqrt{12} = \sqrt{4 \cdot 3} = 2\sqrt{3}$. Aynı yol $\sqrt{18} = 3\sqrt{2}$ ve $\sqrt{50} = 5\sqrt{2}$ için de geçerlidir; önce en büyük tam kare çarpanı bul.",
        },
        {
          type: "check",
          check: { type: "mcq", prompt: "√50 ifadesinin en sade hâli hangisidir?", options: ["5√2", "2√5", "25√2", "10√5", "5√10"], answerIndex: 0, explanation: "50 = 25 · 2 ve √25 = 5." },
        },
      ],
    },
  ],
} as unknown as LessonV3;

export default async function E2eSadelestirmePage({ searchParams }: { searchParams: Promise<{ ekran?: string }> }) {
  if (!e2eFixturesEnabled()) notFound();
  const params = await searchParams;
  const screen = params.ekran === "ders" ? "ders" : "bitis";
  // Mühürsüz paket: cevabı istemci notlar (sunucu yok).
  return <SadelestirmeFixture screen={screen} lesson={LESSON as unknown as PublicLessonV3} />;
}
