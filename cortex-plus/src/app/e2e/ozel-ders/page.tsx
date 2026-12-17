import { notFound } from "next/navigation";
import { e2eFixturesEnabled } from "@/lib/e2e-fixture";
import type { PublicLessonV3 } from "@/lib/learning/lesson-play-v3";
import { OzelDersFixture } from "./fixture";
import { TUTOR_SAMPLE_LESSON, TUTOR_SAMPLE_SOURCES } from "./lesson";
// Ders oturumunun sarmalayıcısı (.cp-exam-page: yan boşluk) gerçek sayfadaki gibi.
import "@/styles/parity-shell.css";

export const dynamic = "force-dynamic";

/**
 * Özel Ders Hocası fikstürü (29 Kasım 2026), veritabanısız: yeni ritimle yazılmış örnek ders ve karma kaynaklar (PDF,
 * slayt, defter fotoğrafı). `?kaynak=yok`: hazır müfredat / belgesiz ders gibi kaynaksız ("Kaynak notu gör" görünmez).
 */
export default async function E2eOzelDersPage({ searchParams }: { searchParams: Promise<{ kaynak?: string }> }) {
  if (!e2eFixturesEnabled()) notFound();
  const params = await searchParams;
  const sources = params.kaynak === "yok" ? [] : TUTOR_SAMPLE_SOURCES;
  return <OzelDersFixture lesson={TUTOR_SAMPLE_LESSON as unknown as PublicLessonV3} sources={sources} />;
}
