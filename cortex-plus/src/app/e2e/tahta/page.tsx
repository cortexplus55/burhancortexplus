import { notFound } from "next/navigation";
import { TahtaFixture } from "./fixture";
import { isBoardSampleId } from "@/lib/board/samples";

export const dynamic = "force-dynamic";

/**
 * Uçtan uca örnek ekran (11 Aralık 2026): "Tahtada anlat", veritabanısız ve sessiz. `?konu=hucre|newton|fotosentez|
 * turev|iklim` (varsayılan hücre). Ağ isteği yok; ses yerine altyazı süresi.
 */
export default async function E2eTahtaPage({ searchParams }: { searchParams: Promise<{ konu?: string }> }) {
  if (process.env.E2E_FIXTURE !== "1") notFound();
  const { konu } = await searchParams;
  return <TahtaFixture sample={isBoardSampleId(konu) ? konu : "hucre"} />;
}
