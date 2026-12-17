import { notFound } from "next/navigation";
import { e2eFixturesEnabled } from "@/lib/e2e-fixture";
import { SesliDersFixture } from "./fixture";

export const dynamic = "force-dynamic";

/**
 * Uçtan uca fikstür (21 Kasım 2026): sohbetin içinde canlı sesli ders, veritabanısız. `?kredi=yok` bakiye bir dakikaya
 * yetmiyor (Merkezi Kredi, 3 Aralık 2026: açılış 402), `?yer=alt` çubuk ekranın altında (telefon), `?tema=acik`,
 * `?baslat=0` kendiliğinden bağlanmaz.
 * Uç yerelde gerçek OpenAI çağrısı yapan fikstür ucudur (`/api/e2e/realtime-session/*`, üretimde 404); e2e testleri
 * ağı ve mikrofonu taklit eder (tarayıcıda gerçek söz algılama ve gerçek ses öğesi).
 */
export default async function E2eSesliDersPage({
  searchParams,
}: {
  searchParams: Promise<{ kredi?: string; yer?: string; tema?: string; baslat?: string; ses?: string }>;
}) {
  if (!e2eFixturesEnabled()) notFound();
  const params = await searchParams;
  const access = params.kredi === "yok" ? "broke" : "paid";
  // Ses karşılaştırması (yalnız yerel canlı deneme): ?ses=cedar
  const voice = params.ses && /^[a-z]{3,12}$/.test(params.ses) ? `-${params.ses}` : "";
  return (
    <SesliDersFixture
      endpoint={`/api/e2e/realtime-session/${access}${voice}`}
      dock={params.yer === "alt" ? "bottom" : "inline"}
      theme={params.tema === "acik" ? "light" : "dark"}
      autoStart={params.baslat !== "0"}
    />
  );
}
