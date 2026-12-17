import { notFound } from "next/navigation";
import { e2eFixturesEnabled } from "@/lib/e2e-fixture";
import { HazirlikSekmelerFixture } from "./fixture";

export const dynamic = "force-dynamic";

/**
 * Uçtan uca fikstür (29 Kasım 2026): resmî müfredat hazırlığının sekmeleri veritabanısız. `?veri=yok` hiç yanıt yok
 * (tek yönlendirme kartı), `?veri=var` (varsayılan) 12 ünite, zayıf kazanımlar ve plan. `?kontrol=1` ünite seviye
 * kontrolü önerisi. `?sor=1` soru çubuğuyla (11 Aralık 2026; uygulama kimliğiyle görünür).
 */
export default async function E2eHazirlikSekmelerPage({ searchParams }: { searchParams: Promise<{ veri?: string; kontrol?: string; sor?: string }> }) {
  if (!e2eFixturesEnabled()) notFound();
  const params = await searchParams;
  return <HazirlikSekmelerFixture data={params.veri !== "yok"} unitCheck={params.kontrol === "1"} askBar={params.sor === "1"} />;
}
