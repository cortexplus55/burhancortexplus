"use client";

import { useRef } from "react";
import { requestAccountRefresh } from "@/lib/credits/spendable";

/** Aynı ekranda yanıt kaybolsa da aynı işi sor. Konu ve belge bilgileri tarayıcıya yazılmaz. */
export function useDeckRequest() {
  const pending = useRef(new Map<string, string>());
  const last = useRef<Record<string, unknown> | null>(null);

  return (input: Record<string, unknown>, retry = false) => {
    // “Yeni Kartlarla Üret” yeniden denenirken previousSetIds dahil ilk gövdeyi koru.
    const body = retry && last.current ? last.current : input;
    last.current = body;
    const key = JSON.stringify(body);
    const requestId = pending.current.get(key) ?? crypto.randomUUID();
    pending.current.set(key, requestId);
    return {
      body: { ...body, requestId },
      finish: () => pending.current.delete(key),
      fail(code: string | undefined) {
        // Bağlantı hatası, bekleyen iş veya belirsiz yanıt yeni bir kesintiye dönüşmemeli.
        if (code === "delivery_failed" || code === "generation_failed") {
          pending.current.delete(key);
          requestAccountRefresh();
        }
      },
    };
  };
}

export function deckFailureMessage(code: string | undefined, kind: "kart" | "önerme") {
  if (code === "delivery_failed") return "İçerik kaydedilemedi. Lütfen tekrar dene.";
  if (code === "generation_failed") return `İstenen sayıda ${kind} hazırlanamadı. Tekrar dene.`;
  if (code === "operation_in_progress") return "İşlemin sürüyor. Biraz sonra aynı isteği tekrar kontrol edebilirsin.";
  if (code === "operation_completed") return "Bu çalışma daha önce kaydedildi. Kayıtlı çalışmalarını kontrol et.";
  if (code === "incomplete_response") return "İçeriğin tamamı yüklenemedi. Aynı çalışmayı açmak için tekrar dene.";
  return null;
}
