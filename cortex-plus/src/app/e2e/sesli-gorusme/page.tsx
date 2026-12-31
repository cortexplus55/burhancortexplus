import { notFound } from "next/navigation";
import { e2eFixturesEnabled } from "@/lib/e2e-fixture";
import { SesliDersFixture } from "../sesli-ders/fixture";

export const dynamic = "force-dynamic";

/**
 * Uçtan uca fikstür (11 Aralık 2026, T-3): tam ekran sesli görüşme, veritabanısız. Aynı sohbet fikstürü, çubuk tam ekran
 * açılır. `?hediye=1` öğrenci hediye rozetini görmüş gibi başlar (`gift: true`), `?baslat=0` kendiliğinden bağlanmaz,
 * `?tema=acik`. Uçlar e2e testinde `page.route` ile karşılanır.
 */
export default async function E2eSesliGorusmePage({
  searchParams,
}: {
  searchParams: Promise<{ tema?: string; baslat?: string; hediye?: string; sinir?: string }>;
}) {
  if (!e2eFixturesEnabled()) notFound();
  const params = await searchParams;
  return (
    <SesliDersFixture
      endpoint="/api/e2e/realtime-session/paid"
      dock="bottom"
      theme={params.tema === "acik" ? "light" : "dark"}
      autoStart={params.baslat !== "0"}
      confirmStart={params.sinir === "1"}
      fullscreen="auto"
      gift={params.hediye === "1" ? true : null}
    />
  );
}
