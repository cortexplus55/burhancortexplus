import { notFound } from "next/navigation";
import { e2eFixturesEnabled } from "@/lib/e2e-fixture";
import { FIRST_RUN_FONT_CLASS } from "@/components/native/first-run/first-run-fonts";
import { MobileFirstScreen } from "@/components/mobile/mobile-first-screen";
import { MobileHomeSkeleton } from "@/components/mobile/mobile-home";
import { IcEkranFixture } from "@/app/e2e/ic-ekran/fixture";
import E2eProfilPage from "@/app/e2e/profil/page";
import E2eAnaEkranPage from "@/app/e2e/ana-ekran/page";
import type { HomePrep } from "@/lib/mobile/home";
import { GalleryHome } from "./gallery-home";
import { GalleryExams, GalleryProfile, GallerySkeletons } from "./gallery-pr5";
import { GalleryFlow, GalleryProductionCard, GalleryStudioProductionCard, GalleryTeacherEmpty } from "./gallery-pr6";
import { isFlowJob } from "@/lib/mobile/material-flow";
import "@/styles/native-theme.css";
import "@/styles/mobile.css";

export const dynamic = "force-dynamic";

/**
 * Mobil ekran galerisi (10 Aralık 2026, PR-4A; onay kapısı). Gerçek veri biçimi, sabit örnek veri, veritabanısız.
 * Uygulama kimliğiyle açılınca (`html.cx-native`) mobil tema katmanı uygulanır; web'de tema yok. Ekranlar:
 * `ana-ekran` (`?durum=hazirlik|bos|iki`), `arti` ("+" sayfası açık), `sinavlar`, `profil`, `ogretmen` (boş durum),
 * `iskelet`. Gerçek sayfalar bu PR'da değişmez.
 *
 * PR-5 (10 Aralık 2026): `sinavlar-liste` (`?durum=bos`; `?sor=1` soru çubuğuyla, 11 Aralık 2026), `profil-mobil`
 * (`?durum=bos`), `iskelet-pr5`: uygulamadaki Sınavlar listesi ve profil, gerçek bileşenlerle.
 *
 * PR-6 (10 Aralık 2026): `uret-<iş>` ("Ne hakkında olsun?" akışı; `?durum=bos` hazırlıksız), `ogretmen-bos` (sade
 * selam ve bağlam şeridi), `uretim-podcast` / `uretim-video` (sohbetteki üretim kartı; uçlar testte yakalanır), `uretim-podcast-konular` (birden çok konulu podcast kartı).
 */

const STEP = (kind: string, kindLabel: string, heading: string, minutes: number, id: string) => ({
  kind,
  kindLabel,
  heading,
  minutes,
  href: `/deneme-sinavlari/p1/dugum/${id}`,
});

const PREP_A: HomePrep = {
  prepId: "p1",
  title: "Biyoloji · Hücre Bölünmeleri",
  subject: "Biyoloji",
  progressPct: 34,
  daysLeft: 12,
  steps: [STEP("lesson", "Konu anlatımı", "Mayoz bölünme", 12, "n1"), STEP("quiz", "Konu testi", "Mayoz bölünme", 8, "n2")],
  status: null,
};

const PREP_B: HomePrep = {
  prepId: "p2",
  title: "Matematik · Türev",
  subject: "Matematik",
  progressPct: 8,
  daysLeft: 0,
  steps: [STEP("flashcards", "Kartlarla tekrar", "Türev kuralları", 6, "n3"), STEP("lesson", "Konu anlatımı", "Zincir kuralı", 14, "n4")],
  status: null,
};

export default async function E2eMobileGalleryPage({
  params,
  searchParams,
}: {
  params: Promise<{ ekran: string }>;
  searchParams: Promise<{ durum?: string; sor?: string }>;
}) {
  if (!e2eFixturesEnabled()) notFound();
  const { ekran } = await params;
  const { durum, sor } = await searchParams;
  const shell = (body: React.ReactNode) => (
    <div className={`${FIRST_RUN_FONT_CLASS} cxm-root cxm-gallery`} data-gallery={ekran}>
      {body}
    </div>
  );
  if (ekran === "ana-ekran") {
    const preps = durum === "bos" ? [] : durum === "iki" ? [PREP_A, PREP_B] : [PREP_A];
    return shell(
      <GalleryHome
        preps={preps}
        emptyState={<MobileFirstScreen levelLabel="YKS (TYT-AYT)" curriculumHref="/deneme-sinavlari/resmi/kurulum?sinav=yks&alan=tyt" giftGranted />}
      />,
    );
  }
  if (ekran === "arti") return shell(<GalleryHome preps={[PREP_A]} plusOpen />);
  if (ekran === "sinavlar") return shell(<IcEkranFixture screen="sinavlar" />);
  if (ekran === "profil") return shell(await E2eProfilPage({ searchParams: Promise.resolve({ plan: "plus" }) }));
  if (ekran === "ogretmen")
    return shell(await E2eAnaEkranPage({ searchParams: Promise.resolve({ ogretmen: "v2" }) }));
  if (ekran === "iskelet") return shell(<MobileHomeSkeleton />);
  if (ekran === "sinavlar-liste") return shell(<GalleryExams empty={durum === "bos"} askBar={sor === "1"} />);
  if (ekran === "profil-mobil") return shell(<GalleryProfile empty={durum === "bos"} longName={durum === "uzun"} />);
  if (ekran === "iskelet-pr5") return shell(<GallerySkeletons />);
  if (ekran.startsWith("uret-")) {
    const job = ekran.slice("uret-".length);
    if (isFlowJob(job)) return shell(<GalleryFlow job={job} empty={durum === "bos"} />);
  }
  if (ekran === "ogretmen-bos") return shell(<GalleryTeacherEmpty />);
  if (ekran === "uretim-podcast") return shell(<GalleryProductionCard job="podcast" />);
  if (ekran === "uretim-video") return shell(<GalleryProductionCard job="video" />);
  if (ekran === "uretim-podcast-konular") return shell(<GalleryStudioProductionCard />);
  notFound();
}
