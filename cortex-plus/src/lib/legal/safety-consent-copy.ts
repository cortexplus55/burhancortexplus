/** Güvenlik kaydı için açık rızanın metinleri (istemci ve sunucu ortak; sunucu kodu içe aktarmaz). */
export const SAFETY_CONSENT_COPY = {
  title: "Güvenlik kaydı için açık rıza",
  text: "Mesajlarımda kendime zarar verme ya da hayatımı tehlikeye atma işareti görülürse, öğretmenin sonraki cevaplarını buna göre dikkatle verebilmesi için bu durumun (mesajın kendisi değil, yalnız işaretin görüldüğü bilgisinin) 24 saat kaydedilmesine açık rıza veriyorum.",
  note: "İsteğe bağlıdır. Vermesen de her şeyi kullanırsın ve böyle bir durumda yardım hattı bilgisi yine gösterilir. Kararını Ayarlar'dan istediğin an değiştirebilirsin.",
  on: "Verildi: işaret görülürse 24 saat kaydedilir.",
  off: "Verilmedi: işaret kaydedilmez; yardım hattı bilgisi yine gösterilir.",
  granted: "Açık rızan kaydedildi.",
  withdrawn: "Açık rızanı geri aldın; varsa kayıtlar silindi.",
  failed: "Kararın kaydedilemedi. Yeniden dene.",
} as const;

export type SafetyConsentState = "granted" | "refused" | "unknown";
