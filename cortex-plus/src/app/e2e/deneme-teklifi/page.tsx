import { notFound } from "next/navigation";
import { e2eFixturesEnabled } from "@/lib/e2e-fixture";
import { TrialOfferFixture } from "./fixture";

export const dynamic = "force-dynamic";

/*
  Uçtan uca fikstür (11 Aralık 2026, L-2): mağaza deneme teklifi ekranı, giriş ve veritabanı olmadan. Tarih sabit
  (zaman çizgisinin gerçek tarihleri sınansın); fiyat canlı plan satırının biçiminde (kuruş). `?bakiye=` ikinci düğmenin
  yazısını belirler (verilmezse hoş geldin hediyesi kadar; `?bakiye=yok` bilinmiyor).
*/
export default async function E2eTrialOfferPage({ searchParams }: { searchParams: Promise<{ bakiye?: string }> }) {
  if (!e2eFixturesEnabled()) notFound();
  const params = await searchParams;
  const balance = params.bakiye === "yok" ? null : Number.isFinite(Number(params.bakiye)) && params.bakiye ? Number(params.bakiye) : undefined;
  return <TrialOfferFixture balance={balance} />;
}
