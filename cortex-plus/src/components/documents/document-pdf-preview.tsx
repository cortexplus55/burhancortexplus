"use client";

import { useEffect, useRef, useState } from "react";
import { SourcePdfViewer } from "@/components/parity/source-pdf-viewer";

/**
 * Belgelerim'deki PDF önizlemesi (1 Aralık 2026). Kaynak notunda düzeltilen hatanın aynısı buradaydı: "Sonraki"ye
 * basınca sayaç "s.2" oluyor ama çizim 1. sayfada kalıyordu. Bu bileşen her sayfa değişiminde PDF'i baştan indirip
 * yeni bir işçiyle açıyor, eski çizimin işini iptal etmiyordu; geç biten eski sayfa yenisinin üstüne yazılabiliyor,
 * sayfa saniyelerce gelmezken hiçbir şey "açılıyor" demiyordu.
 *
 * Şimdi kaynak notuyla aynı görüntüleyici (`SourcePdfViewer`): belge imzalı adres başına bir kez açılır, sayaç ve
 * çizim aynı sayıyı okur, eski çizim iptal edilir, istenen sayfa gelene kadar "Sayfa N açılıyor…" yazar. Sayfa
 * burada tutulur; adresteki `?page=` (kaynak bağlantıları) ilk sayfayı belirler ve değişince ona geçer.
 */
export function DocumentPdfPreview({
  signedUrl,
  initialPage = 1,
}: {
  signedUrl: string;
  initialPage?: number;
}) {
  const [page, setPage] = useState(Math.max(1, Math.trunc(initialPage) || 1));
  const documentPath = useRef("");

  useEffect(() => {
    // Geri dönüşte sunucunun ilk sayfası önbellekte kalabilir.
    const url = new URL(window.location.href);
    documentPath.current = url.pathname;
    const requested = Number(url.searchParams.get("page"));
    setPage(Math.max(1, Math.trunc(Number.isFinite(requested) && requested > 0 ? requested : initialPage) || 1));
  }, [initialPage]);

  function changePage(next: number) {
    setPage(next);
    // Yalnız açık belgenin sayfa numarasını güncelle. İmzalı adresi geçmişe yazma.
    const url = new URL(window.location.href);
    if (url.pathname !== documentPath.current || !/^\/dokumanlar\/[^/]+\/?$/.test(url.pathname)) return;
    url.searchParams.set("page", String(next));
    try {
      window.history.replaceState(window.history.state, "", url);
    } catch {
      // WebView geçmişi kilitlediğinde yerel sayfa geçişi yine çalışır.
    }
  }

  return (
    <section
      id="belge-onizleme"
      className="cs-pay-card scroll-mt-24 space-y-3 p-4"
      aria-label="Belge önizleme"
    >
      <p className="text-sm text-[var(--cs-muted)]">PDF önizleme</p>
      <SourcePdfViewer signedUrl={signedUrl} page={page} onPageChange={changePage} />
    </section>
  );
}
