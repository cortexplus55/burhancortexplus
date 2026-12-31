import { notifyLessonPrivacy } from "./lesson-privacy";

// Bu sekme anahtarı açık soru ve çözüm içerebilir. Oturumdan bağımsız
// ayarları, ödeme işaretlerini ve hesap kapsamlı tahta işlem numarasını koru.
// Salt anahtarlar kullanılır, çıkış formu çözücü veya ses motorunu yüklemez.
export function clearStudyHandoff() {
  notifyLessonPrivacy("signout");
  for (const key of ["cp:tahta:cozum", "cortex-entry-prompt", "cp:solve-route:v1", "cp:soru-coz:cozum"]) {
    try { window.sessionStorage.removeItem(key); } catch { /* Depolama kapalı olsa da çıkışı tamamla. */ }
  }
  try { window.localStorage.removeItem("cp:lesson:interrupted:v1"); } catch { /* Çıkışı engelleme. */ }
  // Taslak içeriğini okumadan temizle. Bir anahtar silinemese de diğerlerini dene.
  for (const [store, prefix] of [["localStorage", "cp:term:"], ["localStorage", "cp:exam-draft:"], ["sessionStorage", "cp:exam-tab:"]] as const) {
    try {
      const storage = window[store];
      for (let i = storage.length - 1; i >= 0; i--) {
        try {
          const key = storage.key(i);
          if (key?.startsWith(prefix)) storage.removeItem(key);
        } catch { /* Diğer kayıtları temizlemeye devam et. */ }
      }
    } catch { /* Engelli depolama çıkışı durduramaz. */ }
  }
}
