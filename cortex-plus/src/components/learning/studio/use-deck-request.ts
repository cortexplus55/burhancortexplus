"use client";

import { useRef } from "react";
import { requestAccountRefresh } from "@/lib/credits/spendable";

// Sayfa içi geçişlerde aynı hesabın bekleyen talebini sürdür. Cihaza kayıt yok.
const pendingByAccount = new Map<string, string>();

export function useDeckRequest(userId?: string, kind: "cards" | "tf" = "cards") {
  const local = useRef(new Map<string, string>());
  const last = useRef<{ userId?: string; body: Record<string, unknown> } | null>(null);

  return (input: Record<string, unknown>, retry = false) => {
    // “Yeni Kartlarla Üret” yeniden denenirken previousSetIds dahil ilk gövdeyi koru.
    const body = retry && last.current && last.current.userId === userId ? last.current.body : input;
    last.current = { userId, body };
    const pending = userId && typeof window !== "undefined" ? pendingByAccount : local.current;
    const key = JSON.stringify([userId, kind, body]);
    const requestId = pending.get(key) ?? crypto.randomUUID();
    pending.set(key, requestId);
    const finish = () => {
      if (pending.get(key) === requestId) pending.delete(key);
    };
    return {
      body: { ...body, requestId },
      finish,
      fail(code: string | undefined) {
        // Bağlantı hatası, bekleyen iş veya belirsiz yanıt yeni bir kesintiye dönüşmemeli.
        if (code === "delivery_failed" || code === "generation_failed") {
          finish();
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
