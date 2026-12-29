"use client";

import { useState } from "react";
import { reviewQuestion } from "@/app/admin/question-review-actions";

export function QuestionVoidReview({ reportId }: { reportId: string }) {
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  return <form className="mt-2 space-y-2" onSubmit={async event => {
    event.preventDefault();
    if (busy) return;
    const form = new FormData(event.currentTarget);
    const decision = form.get("decision");
    if (decision === "void" && !window.confirm("Aynı sorunun tüm doğrulanmış kopyaları iptal edilsin mi? Puan ve kesin ücret payları güncellenecek.")) return;
    setBusy(true);
    try {
      const result = await reviewQuestion({ id: reportId, decision, reason: form.get("reason") });
      setMessage(result.message);
    } catch {
      setMessage("Karar sonucu alınamadı. Kaydı yeniden kontrol et.");
    } finally { setBusy(false); }
  }}>
    <label className="block">Bağımsız çözüm ve gerekçe
      <textarea name="reason" required minLength={12} maxLength={420} className="block w-full" />
    </label>
    <select name="decision" aria-label="İnceleme sonucu" required defaultValue="">
      <option value="" disabled>Karar seç</option>
      <option value="void">Soruyu iptal et</option>
      <option value="reject">Genel iptali reddet</option>
    </select>
    <button className="ml-2 underline" disabled={busy} type="submit">Kararı kaydet</button>
    {message && <p role="status">{message}</p>}
  </form>;
}
