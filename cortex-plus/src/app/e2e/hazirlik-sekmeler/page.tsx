import { notFound } from "next/navigation";
import { HazirlikSekmelerFixture } from "./fixture";

export const dynamic = "force-dynamic";

/**
 * Uçtan uca fikstür (29 Kasım 2026): resmî müfredat hazırlığının sekmeleri veritabanısız. `?veri=yok` hiç yanıt yok
 * (tek yönlendirme kartı), `?veri=var` (varsayılan) 12 ünite, zayıf kazanımlar ve plan. `?kontrol=1` ünite seviye
 * kontrolü önerisi.
 */
export default async function E2eHazirlikSekmelerPage({ searchParams }: { searchParams: Promise<{ veri?: string; kontrol?: string }> }) {
  if (process.env.E2E_FIXTURE !== "1") notFound();
  const params = await searchParams;
  return <HazirlikSekmelerFixture data={params.veri !== "yok"} unitCheck={params.kontrol === "1"} />;
}
