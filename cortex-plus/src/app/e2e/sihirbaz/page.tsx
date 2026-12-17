import { notFound } from "next/navigation";
import { e2eFixturesEnabled } from "@/lib/e2e-fixture";
import { SihirbazFixture } from "./fixture";
import { UiScope } from "@/lib/ui-v2/scope";
import "@/styles/ui-v2-kurulum.css";

export const dynamic = "force-dynamic";

/**
 * Uçtan uca fikstür (8 Kasım 2026): sınav hazırlığı kurulum sihirbazı, veritabanısız. `?adim=` taslağı o adımda
 * açar (tarayıcı kopyası; dosya ve konular örnek): subject, date, target, material, language, modality,
 * familiarity, topics, focus, plan. `?ui=v2` (Faz 7B): kurulum sayfasının `ui.v2.kurulum` açıkken yaptığı gibi sarmalar.
 * `?konu=1` (29 Kasım 2026): tek konu (odak adımı atlanır). `?belge=1`: materyal adımı belgeler eklenmiş açılır.
 */
export default async function E2eSihirbazPage({
  searchParams,
}: {
  searchParams: Promise<{ adim?: string; ui?: string; konu?: string; belge?: string }>;
}) {
  if (!e2eFixturesEnabled()) notFound();
  const params = await searchParams;
  return (
    <UiScope keys={params.ui === "v2" ? ["kurulum"] : []}>
      <SihirbazFixture
        step={params.adim ?? "subject"}
        topicCount={params.konu ? Number(params.konu) || 4 : 4}
        withDocs={params.belge === "1"}
      />
    </UiScope>
  );
}
