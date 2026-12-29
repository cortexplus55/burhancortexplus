// Bu iki sekme anahtarı açık soru ve çözüm içerebilir. Oturumdan bağımsız
// ayarları, ödeme işaretlerini ve hesap kapsamlı tahta işlem numarasını koru.
// Salt anahtarlar kullanılır, çıkış formu çözücü veya ses motorunu yüklemez.
export function clearStudyHandoff() {
  for (const key of ["cp:tahta:cozum", "cortex-entry-prompt"]) {
    try { window.sessionStorage.removeItem(key); } catch { /* Depolama kapalı olsa da çıkışı tamamla. */ }
  }
}
