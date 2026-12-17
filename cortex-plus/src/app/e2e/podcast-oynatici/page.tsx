import { notFound } from "next/navigation";
import { e2eFixturesEnabled } from "@/lib/e2e-fixture";
import { PodcastOynaticiFixture } from "./fixture";

export const dynamic = "force-dynamic";

/**
 * Uçtan uca fikstür (30 Kasım 2026): hazırlığın podcast oynatıcısı oturum kabuğunda (`?ekran=oynatici`, döküm uzun,
 * ses ucu yanıt vermezse "Ses hazırlanıyor…"), Sınav Radyosu listesi (`?ekran=radyo`, `?ekran=radyo-bos`), mağaza görseli için ürünün ürettiği gerçek bölüm
 * (`?ekran=vitrin`, L-7).
 * Veritabanısız; ses uçları testte `page.route` ile karşılanır.
 */
export default async function E2ePodcastOynaticiPage({ searchParams }: { searchParams: Promise<{ ekran?: string }> }) {
  if (!e2eFixturesEnabled()) notFound();
  const params = await searchParams;
  return <PodcastOynaticiFixture screen={params.ekran ?? "oynatici"} />;
}
