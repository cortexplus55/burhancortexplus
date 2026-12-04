/*
  Sağlayıcı kesintisi (4 Aralık 2026, ürün sahibinin kararı: "açık mesaj, boşa deneme yok").

  Model hesabının kredisi bitince ya da hizmet geçici olarak yanıt vermeyince her üretim düşer. Öğrenci bunu "hazırlık
  sürüyor, yeniden dene" diye okuyordu ve ekran aynı işi bir kez daha deniyordu (boşuna). Artık sunucu kesintiyi
  `ai_provider_unavailable` koduyla söyler; ekran kendiliğinden yeniden denemez, nedeni açıkça yazar. İstemci ve sunucu
  aynı cümleyi buradan okur. Kredi her üretim yolunda ya hiç ayrılmaz ya da hata anında iade edilir.
*/
export const PROVIDER_UNAVAILABLE_CODE = "ai_provider_unavailable";

export const PROVIDER_UNAVAILABLE_LINE =
  "Sistem şu an geçici olarak yanıt veremiyor. Birkaç dakika sonra yeniden dene; kredin düşmedi ya da iade edildi.";
