import { cn } from "@/lib/utils";
import "@/styles/mobile.css";

/*
 * Uygulamadaki Sınavlar ve profil iskeletleri (10 Aralık 2026, PR-5): `shell-skeleton.tsx` çizer, CSS yalnız
 * uygulamada gösterir (`cxm-skel-native`). Ayrı dosyada: anında iskelet sayfanın bileşenlerini yüklemesin.
 */

/** Uygulamadaki Sınavlar listesinin iskeleti (`shell-skeleton.tsx`): aynı blok ölçüleri; CSS uygulamada seçer. */
export function MobileExamsSkeleton({ className }: { className?: string } = {}) {
  return (
    <div className={cn("cxm-exams cxm-skel", className)} aria-hidden data-mobile-exams-skeleton>
      <span className="cxm-skel-line" style={{ width: "62%", height: 34 }} />
      <span className="cxm-skel-line" style={{ width: "100%", height: 52, borderRadius: 999 }} />
      <span className="cxm-skel-line" style={{ width: 92, height: 14 }} />
      {[0, 1].map((index) => (
        <div key={index} className="cxm-exam-row">
          <span className="cxm-skel-line" style={{ width: 44, height: 64, margin: "14px auto 0", borderRadius: 14 }} />
          <span className="cxm-skel-line" style={{ width: "100%", height: 236, borderRadius: 24 }} />
        </div>
      ))}
    </div>
  );
}

/** Uygulamadaki profilin iskeleti (`shell-skeleton.tsx`): aynı blok ölçüleri; CSS uygulamada seçer. */
export function MobileProfileSkeleton({ className }: { className?: string } = {}) {
  return (
    <div className={cn("cxm-profile cxm-skel", className)} aria-hidden data-mobile-profile-skeleton>
      <div className="cxm-profile-id">
        <span className="cxm-skel-line" style={{ width: 72, height: 72, borderRadius: "50%", flex: "none" }} />
        <span className="cxm-skel-line" style={{ width: "55%", height: 28 }} />
      </div>
      <span className="cxm-skel-line" style={{ width: "100%", height: 124, borderRadius: 24 }} />
      <span className="cxm-skel-line" style={{ width: "100%", height: 150, borderRadius: 24 }} />
      <span className="cxm-skel-line" style={{ width: "100%", height: 210, borderRadius: 24 }} />
    </div>
  );
}
