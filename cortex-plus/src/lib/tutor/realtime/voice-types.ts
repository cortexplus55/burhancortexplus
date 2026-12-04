/*
  Canlı sesli öğretmenin ekrana giden söz güncellemesi ve görsel satırının adı (motordan bağımsız; ses çubuğu ve sohbet
  entegrasyonu bunları kullanır).
*/

export type TranscriptUpdate = { role: "user" | "assistant"; text: string; final: boolean; id: string };

/** Öğrencinin paylaştığı görselin satırdaki adı (sohbete de böyle yazılır). */
export const IMAGE_TURN_TEXT = "📷 Fotoğraf";

/** Konuşmanın durumu (bağlantı ve bitiş kancadadır). */
export type ConversationStatus = "listening" | "thinking" | "speaking";
