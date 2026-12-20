import { notFound } from "next/navigation";
import { e2eFixturesEnabled } from "@/lib/e2e-fixture";
import { fixturePlan } from "../ana-ekran/plan";
import { ProfilFixture } from "./fixture";

export const dynamic = "force-dynamic";

/**
 * Uçtan uca fikstür (13 Kasım 2026, Faz 2): /profil sayfası (kapsülün açtığı panelle aynı içerik), veritabanısız.
 * `?plan=plus|hafta|sigma|kurucu`, yoksa ücretsiz. Plus kullanım eşiği için `&kota=90`.
 */
export default async function E2eProfilPage({ searchParams }: { searchParams: Promise<{ plan?: string; kota?: string }> }) {
  if (!e2eFixturesEnabled()) notFound();
  const params = await searchParams;
  return <ProfilFixture plan={fixturePlan(params.plan)} quota={params.kota === "90" ? 90 : undefined} />;
}
