import { Flame, Camera, Wallet, Smartphone } from "lucide-react";
import { MarketingCta, MarketingPage } from "@/components/layout/marketing-page";
import { InstallApp } from "@/components/pwa/install-app";
import { PageShell } from "@/components/parity/page-shell";
import { ParitySorShell } from "@/components/parity/sor-shell";
import { loadOptionalStudentShell } from "@/lib/student/optional-shell";
import { pageMetadata } from "@/lib/seo/page-metadata";
import { uiV2Static } from "@/lib/ui-v2/flags";

/**
 * P14 (`ui.v2.tanitim`, 18 Aralık 2026): mağaza uygulaması hazırlanırken "mağaza uygulaması yok" sözü ve öğrenci
 * metninde "AI" kalkar. Bayrak kapalıyken metinler bugünküyle aynı.
 */
const COPY_V2 = {
  metaDescription:
    "Cortex Plus'ı tek dokunuşla telefonunun ana ekranına uygulama olarak kur (iOS ve Android); hesabın web'dekiyle aynı.",
  description: "Ders, podcast, test ve öğretmenin telefonunun ana ekranında; hesabın web'dekiyle aynı.",
  installTitle: "Ana ekranına ekle, uygulama gibi aç",
} as const;

export async function generateMetadata() {
  const v2 = await uiV2Static("tanitim");
  return pageMetadata({
    title: "Telefondan Cortex",
    description: v2
      ? COPY_V2.metaDescription
      : "Cortex Plus'ı tek dokunuşla telefonuna uygulama olarak kur (iOS ve Android) — mağaza uygulaması yok, web tam çalışır.",
    path: "/mobil-uygulama",
  });
}

const perks = [
  {
    icon: Flame,
    title: "Seri ve hatırlatma",
    body: "Günlük seriyi koru; sınavın varken o gün çalışmadıysan akşam hatırlatma gelir. E-postasını istersen kapatırsın.",
  },
  {
    icon: Camera,
    title: "Podcast ve kâğıtta çöz",
    body: "Podcast'i yolda dinle; yazılı denemeyi kâğıda çözüp telefonla fotoğrafını gönder.",
  },
  {
    icon: Wallet,
    title: "Tek hesap",
    body: "Telefonda ve bilgisayarda aynı hesap; yarım kalan hazırlığın kaldığın yerden açılır.",
  },
];

/**
 * Telefona kurulum (28 Ekim 2026): site PWA olarak kurulur (manifest, `display: standalone`, ana ekran
 * simgesi). Android/Chrome'da "Uygulamayı kur" tarayıcının kurulum penceresini açar; iOS'ta Safari'nin
 * "Ana Ekrana Ekle" adımları gösterilir. Bildirim ve çevrimdışı çalışma sözü verilmez.
 */
const TITLE = "📲 Tek Tıkla Telefonuna Uygulama Olarak Kur (iOS & Android)";
const DESCRIPTION = "Ders, podcast, test ve AI öğretmen telefonunun ana ekranında — mağazadan indirmeye gerek yok.";

/**
 * 13 Kasım 2026 (Faz 2): oturum açık öğrenci aynı içeriği uygulama kabuğunda görür; misafir bugünkü pazarlama
 * sayfasını. Misafirin kayıt çağrısı (MarketingCta) uygulama kabuğunda yok: öğrenci zaten içeride.
 */
export default async function MobilUygulamaPage() {
  const [shell, v2] = await Promise.all([loadOptionalStudentShell(), uiV2Static("tanitim")]);
  const description = v2 ? COPY_V2.description : DESCRIPTION;
  if (shell) {
    return (
      <ParitySorShell {...shell}>
        <PageShell width="read" title={TITLE} lead={description} className="cx-mk-body">
          <MobilContent v2={v2} />
        </PageShell>
      </ParitySorShell>
    );
  }
  return (
    <MarketingPage title={TITLE} description={description}>
      <MobilContent v2={v2} />
      <MarketingCta tanitim={v2} />
    </MarketingPage>
  );
}

function MobilContent({ v2 = false }: { v2?: boolean }) {
  return (
    <>
      <div className="mk-card flex flex-col gap-5 p-6 sm:p-8">
        <div className="flex items-start gap-4">
          <span className="mk-icon shrink-0" aria-hidden>
            <Smartphone className="h-5 w-5" />
          </span>
          <div className="min-w-0">
            <p className="font-semibold text-[var(--mk-text)]">
              {v2 ? COPY_V2.installTitle : "Mağaza uygulaması yok, gerek de yok"}
            </p>
            <p className="mt-1 text-sm leading-relaxed text-[var(--mk-muted)]">
              Cortex Plus ana ekranına uygulama olarak eklenir; adres çubuğu olmadan, kendi penceresinde açılır.
              Dersler canlı hazırlandığı için internet bağlantısı gerekir.
            </p>
          </div>
        </div>
        <InstallApp />
      </div>

      <p className="mk-eyebrow mt-12">Telefonda ne değişiyor</p>
      <div className="mt-5 grid gap-4 md:grid-cols-3">
        {perks.map(({ icon: Icon, title, body }) => (
          <article key={title} className="mk-feature">
            <span className="mk-icon" aria-hidden>
              <Icon className="h-5 w-5" />
            </span>
            <h2 className="mt-4 text-lg font-semibold text-[var(--mk-text)]">{title}</h2>
            <p className="mt-2 text-sm leading-relaxed text-[var(--mk-muted)]">{body}</p>
          </article>
        ))}
      </div>
    </>
  );
}
