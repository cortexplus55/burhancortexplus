import { notFound } from "next/navigation";
import { e2eFixturesEnabled } from "@/lib/e2e-fixture";
import { ShareFixture } from "./fixture";

export const dynamic = "force-dynamic";

/*
  Uçtan uca fikstür (11 Aralık 2026, L-3): paylaşım kartları, giriş ve veritabanı olmadan. Dört kartın girişi örnek
  verilerle; profil (davet bağlantısı, ad) hazır verilir, sunucuya gidilmez. `?veri=yok`: her kartın verisi eksik ya da
  anlamsız (kart sunulmaz). `?ad=yok`: ad gösterilemez (18 altı ya da beyan yok).
*/
export default async function E2eSharePage({ searchParams }: { searchParams: Promise<{ veri?: string; ad?: string }> }) {
  if (!e2eFixturesEnabled()) notFound();
  const params = await searchParams;
  return <ShareFixture empty={params.veri === "yok"} nameAllowed={params.ad !== "yok"} />;
}
