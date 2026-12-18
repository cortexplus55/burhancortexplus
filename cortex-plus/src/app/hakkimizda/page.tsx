import { Compass, Receipt, ShieldCheck } from "lucide-react";
import { MarketingPage, MarketingCta } from "@/components/layout/marketing-page";
import { pageMetadata } from "@/lib/seo/page-metadata";
import { uiV2Static } from "@/lib/ui-v2/flags";
import { REOPEN_AND_REFUND_SENTENCE } from "@/lib/billing/free-tier-copy";

export const metadata = pageMetadata({
  title: "Hakkımızda",
  description:
    "Cortex Plus'ın üç çalışma ilkesi: cevabı değil yolu vermek, ne harcadığını önceden göstermek ve sohbetini yalnız senin hesabında tutmak.",
  path: "/hakkimizda",
});

/**
 * Sayfa üç ilke etrafında kuruldu. Önceden aynı içerik üç düz paragraftı;
 * okuyan kişi hangi cümlenin bir söz, hangisinin açıklama olduğunu ayıramıyordu.
 */
const principles: {
  icon: typeof Compass;
  title: string;
  body: string;
  webOnly?: string;
  appOnly?: string;
}[] = [
  {
    icon: Compass,
    title: "Cevabı değil yolu veriyoruz",
    body: "Yapay zekâ öğrencinin yerine düşünen değil, düşünmeyi öğreten bir araç olmalı. Yanıtlar hazır sonuç yerine adım adım anlatım sunar; ipucu, daha basit anlatım ve benzer örnek seçenekleriyle öğrenciyi çözüme kendi yürütür.",
  },
  {
    icon: Receipt,
    title: "Ne harcadığın önceden belli",
    body: "Ne kadar kullandığın Profil → Kullanım'da yüzde olarak görünür. Bir içerik hiç hazırlanamazsa hakkın iade edilir.",
    // 26 Kasım 2026 (mağaza uyumluluğu): yenileme cümlesi satın alınan yere göre (web'de PayTR, uygulamada mağaza).
    webOnly: "Abonelik kendiliğinden yenilenmez; sürpriz çekim ya da görünmeyen kesinti yok.",
    appOnly: "Uygulamada alınan abonelik mağazanın ayarlarından istediğin an iptal edilir; görünmeyen kesinti yok.",
  },
  {
    icon: ShieldCheck,
    title: "Sohbetin sana ait",
    body: "Sohbet içerikleri yalnızca senin hesabında kalır. Kullanıcı verisi yalnızca hizmetin çalışması için işlenir; ilerleme özetleri ise yalnızca sen istersen paylaşılır.",
  },
];

/**
 * P14 (`ui.v2.tanitim`): "Ne harcadığın önceden belli" ilkesi kredi düzenini anlatır (yüzde ve "hak" kredi öncesinin
 * dili). İade cümlesi tek kaynaktan.
 */
const SPEND_BODY_V2 = `Her işin kaç kredi tuttuğu başlatmadan önce yazar; kalan kredini Kredi & Kullanım sayfasında görürsün. ${REOPEN_AND_REFUND_SENTENCE}`;

export default async function HakkimizdaPage() {
  const v2 = await uiV2Static("tanitim");
  const items = v2
    ? principles.map((item) => (item.icon === Receipt ? { ...item, body: SPEND_BODY_V2 } : item))
    : principles;
  return (
    <MarketingPage
      title="Hakkımızda"
      description="Cortex Plus, öğrencinin kendi hızında ilerlemesini kolaylaştırmak için kuruldu."
    >
      <p className="mk-eyebrow">Çalışma ilkelerimiz</p>

      <div className="mt-5 grid gap-4 md:grid-cols-3">
        {items.map(({ icon: Icon, title, body, webOnly, appOnly }) => (
          <article key={title} className="mk-feature">
            <span className="mk-icon" aria-hidden>
              <Icon className="h-5 w-5" />
            </span>
            <h2 className="mt-4 text-lg font-semibold text-[var(--mk-text)]">
              {title}
            </h2>
            <p className="mt-2 text-sm leading-relaxed text-[var(--mk-muted)]">
              {body}
              {webOnly ? <span data-web-only> {webOnly}</span> : null}
              {appOnly ? <span data-app-only> {appOnly}</span> : null}
            </p>
          </article>
        ))}
      </div>

      <div className="mk-card mt-10 p-6 sm:p-8">
        <p className="text-base leading-relaxed text-[var(--mk-text)] sm:text-lg">
          Bir öğrencinin bir konuyu gerçekten anladığı an, cevabı gördüğü an
          değil; kendi adımıyla vardığı andır. Ürünü bu cümleye göre kuruyoruz —
          eklediğimiz her özellik o anı yaklaştırdığı için var.
        </p>
      </div>

      <MarketingCta tanitim={v2} />
    </MarketingPage>
  );
}
