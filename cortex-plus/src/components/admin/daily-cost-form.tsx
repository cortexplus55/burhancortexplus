"use client";

import { useState, useTransition } from "react";
import { confirmDailyCost } from "@/app/admin/daily-cost-action";

export function DailyCostForm({ day, revenue }: { day: string; revenue: number }) {
  const [note, setNote] = useState("");
  const [pending, start] = useTransition();
  return (
    <details className="mt-2">
      <summary className="cursor-pointer py-2 font-medium">Günlük gideri doğrula</summary>
      <form className="space-y-2" onSubmit={(event) => {
        event.preventDefault();
        const value = String(new FormData(event.currentTarget).get("amount") ?? "").trim();
        start(async () => {
          try {
            setNote((await confirmDailyCost(day, revenue, value)).message);
          } catch {
            setNote("İşlem doğrulanamadı. Sayfayı yenile.");
          }
        });
      }}>
        <label className="block">Bugünün toplam gideri (TL)
          <input className="adm-input mt-1 block w-full max-w-xs" inputMode="decimal" required maxLength={12} name="amount" />
        </label>
        <p>Yapay zekâ, vergi, komisyon ve tüm diğer giderleri dahil et. İadeler tahsilattan düşüldü. Yeni tutar öncekinin yerini alır.</p>
        <button disabled={pending} className="adm-btn" type="submit">{pending ? "Kaydediliyor…" : "Toplamı doğrula"}</button>
        <p role="status">{note}</p>
      </form>
    </details>
  );
}
