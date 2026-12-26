import { studioScreen } from "@/lib/studio-screen";
import { Quote } from "lucide-react";
import {
  TESTIMONIAL_SECTION_TITLE,
  TESTIMONIAL_SHOWCASE_MIN,
  type PublicTestimonial,
} from "@/lib/feedback/testimonials";
import "@/styles/home-testimonials.css";

/**
 * "Öğrenciler ne diyor" (11 Aralık 2026, L-4). Yalnız yönetimin onayladığı ve öğrencinin gösterim izni süren yorumlar;
 * en az üç yorum yoksa bölüm HİÇ çizilmez (yer tutucu, "yakında" yazısı yok). Yıldız puanı, yorum sayısı ve
 * yapılandırılmış veride puan/yorum yok. Metin olduğu gibi (düzenlenmez); 18 yaşından küçüğün altında yalnız sınıfı.
 */
export function TestimonialsSection({ testimonials }: { testimonials: readonly PublicTestimonial[] }) {
  if (testimonials.length < TESTIMONIAL_SHOWCASE_MIN) return null;
  return (
    <section {...studioScreen(143)} className="hm-section hm-tm" aria-labelledby="lp-tm-title" data-testid="home-testimonials">
      <div className="lp-wrap" data-cinematic-reveal>
        <div className="hm-head">
          <h2 id="lp-tm-title" className="hm-h2">
            {TESTIMONIAL_SECTION_TITLE}
          </h2>
        </div>
        <ul className="hm-tm-grid">
          {testimonials.map((item, at) => (
            <li key={`${at}-${item.attribution}`} className="hm-tm-card">
              <Quote className="hm-tm-mark" aria-hidden />
              <blockquote className="hm-tm-body">
                <p>{item.body}</p>
              </blockquote>
              <p className="hm-tm-who">{item.attribution}</p>
            </li>
          ))}
        </ul>
      </div>
    </section>
  );
}
