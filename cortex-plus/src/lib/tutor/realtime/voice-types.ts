/*
  Canlı sesli öğretmenin ekrana giden söz güncellemesi ve görsel satırının adı (motordan bağımsız; ses çubuğu ve sohbet
  entegrasyonu bunları kullanır).
*/

export type TranscriptUpdate = {
  role: "user" | "assistant";
  text: string;
  final: boolean;
  /** Kesilen söz kayıtta kesinleşir, fakat tahtada kalan adımları açmaz. */
  interrupted?: boolean;
  id: string;
  /**
   * Öğretmenin sözünde metni gelmiş ama sesi henüz okunmamış kısım (11 Aralık 2026, T-3): tam ekran görüşme onu soluk
   * gösterir. Söz kesinleşince ya da kesilince yok (okunmamış kısım ne kayda ne sohbete düşer).
   */
  upcoming?: string;
  /** Belirsiz ses dökümü, tahta veya ses komutu olarak işlenmez. */
  uncertain?: boolean;
};

/** Öğrencinin paylaştığı görselin satırdaki adı (sohbete de böyle yazılır). */
export const IMAGE_TURN_TEXT = "📷 Fotoğraf";

/** Konuşmanın durumu (bağlantı ve bitiş kancadadır). */
export type ConversationStatus = "listening" | "thinking" | "speaking";
