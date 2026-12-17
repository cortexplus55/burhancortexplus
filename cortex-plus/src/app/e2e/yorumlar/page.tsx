import { notFound } from "next/navigation";
import { e2eFixturesEnabled } from "@/lib/e2e-fixture";
import { TestimonialPromptCard } from "@/components/feedback/testimonial-prompt-card";
import { TestimonialsSection } from "@/components/landing/testimonials-section";
import { TestimonialConsentCard } from "@/components/settings/testimonial-consent-card";
import { publicTestimonials, type PublicTestimonialRow } from "@/lib/feedback/testimonials";
import "@/styles/landing.css";
import "@/styles/home-cinema.css";

export const dynamic = "force-dynamic";

/*
  Uçtan uca fikstür (11 Aralık 2026, L-4): öğrenci yorumları, giriş ve veritabanı olmadan. Varsayılan: ana sayfanın
  "Öğrenciler ne diyor" bölümü üç örnek satırla (biri 18 yaşından küçük, adı satırda olsa da gösterilmez). `?sayi=2`:
  iki satır (bölüm çizilmez). `?ekran=ogrenci`: Sınavlar'daki kart ve Ayarlar'daki "Yorum iznim" (uçlar testte yakalanır).
  Satırlar ana sayfanın kendi kuralından (`publicTestimonials`) geçer.
*/
const ROWS: PublicTestimonialRow[] = [
  { body: "Notlarım derse dönüşünce konuyu ilk kez gerçekten anladım.", display_name: null, grade_label: "11. sınıf", exam_label: "TYT", minor: true },
  { body: "Kartlarla tekrar sayesinde formülleri sınav sabahı unutmadım.", display_name: "Mert", grade_label: "Mezun", exam_label: "KPSS", minor: false },
  { body: "Hocamın kuralını derste de testte de aynı gördüm, kafam karışmadı.", display_name: "Zeynep", grade_label: "12. sınıf", exam_label: "AYT", minor: true },
];

export default async function E2eTestimonialsPage({ searchParams }: { searchParams: Promise<{ sayi?: string; ekran?: string }> }) {
  if (!e2eFixturesEnabled()) notFound();
  const params = await searchParams;
  if (params.ekran === "ogrenci") {
    return (
      <main className="cp-sor-main" style={{ padding: 16, maxWidth: 816, margin: "0 auto" }}>
        <h1 style={{ fontSize: 20, fontWeight: 700, marginBottom: 12 }}>Sınavlar</h1>
        <TestimonialPromptCard />
        <h2 style={{ fontSize: 17, fontWeight: 600, marginTop: 24 }}>Gizlilik ve yasal</h2>
        <TestimonialConsentCard />
      </main>
    );
  }
  const count = params.sayi === "2" ? 2 : 3;
  const testimonials = publicTestimonials(ROWS.slice(0, count));
  return (
    <div className="lp hm">
      <TestimonialsSection testimonials={testimonials} />
      <p data-testid="testimonials-count" style={{ padding: 16, color: "#b9ada0" }}>
        Gösterilen yorum: {testimonials.length}
      </p>
    </div>
  );
}
