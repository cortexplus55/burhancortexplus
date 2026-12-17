import { notFound } from "next/navigation";
import { e2eFixturesEnabled } from "@/lib/e2e-fixture";
import { IcEkranFixture } from "./fixture";

export const dynamic = "force-dynamic";

/**
 * Uçtan uca fikstür (8 Kasım 2026): iç ekranlar veritabanısız. `?ekran=radar` İlerleme'nin hazırlık beşgeni,
 * `?ekran=test` Konu Testi stüdyosu, `?ekran=defter` boş Yanlışlar Defteri, `?ekran=yol-konu` konulu çalışma yolu,
 * `?ekran=kontrol` el yazısı çözüm kontrolünün kartı (21 Kasım 2026).
 */
export default async function E2eIcEkranPage({ searchParams }: { searchParams: Promise<{ ekran?: string }> }) {
  if (!e2eFixturesEnabled()) notFound();
  const params = await searchParams;
  return <IcEkranFixture screen={params.ekran ?? "radar"} />;
}
