"use client";

export function OfflineReview({ text }: { text?:string | null }) {
  if (!text?.trim()) return null;
  return <details className="my-2 w-full min-w-0 text-sm">
    <summary className="min-h-11 cursor-pointer py-3 font-medium">Son yanıtı tekrar oku · Ücretsiz</summary>
    <div className="max-h-[28dvh] overflow-y-auto overscroll-contain">
      <p className="whitespace-pre-wrap wrap-anywhere">{text.replaceAll("**","")}</p>
    </div>
    <p>Bu yanıt ekranda açık. Bağlantı düzeldiğinde yeniden deneyebilirsin.</p>
  </details>;
}
