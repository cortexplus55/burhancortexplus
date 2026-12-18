import { notFound } from "next/navigation";
import { e2eFixturesEnabled } from "@/lib/e2e-fixture";
import { StudyoFixture } from "./fixture";
import "@/styles/ui-v2-studyo.css";
import "@/styles/ui-v2-studyo-tek.css";

export const dynamic = "force-dynamic";

/**
 * Uçtan uca fikstür (8 Kasım 2026): Çalışma Stüdyosu sekmesi, veritabanısız. `?plan=plus` Plus hesap; `?ui=v2` Faz 8
 * görünümü; `?kredi=yok` kredisi kalmamış ücretsiz hesap (Merkezi Kredi); `?ui=tek` P9 tek dil (iki sekme).
 */
export default async function E2eStudyoPage({
  searchParams,
}: {
  searchParams: Promise<{ plan?: string; ui?: string; kredi?: string }>;
}) {
  if (!e2eFixturesEnabled()) notFound();
  const params = await searchParams;
  return (
    <StudyoFixture
      plus={params.plan === "plus"}
      v2={params.ui === "v2"}
      broke={params.kredi === "yok"}
      tek={params.ui === "tek"}
    />
  );
}
