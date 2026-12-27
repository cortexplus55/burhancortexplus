"use client";

import { useState, useTransition } from "react";
import { confirmPackageCosts } from "@/app/admin/daily-cost-action";
import { COST_CATEGORIES } from "@/lib/admin/package-input";
import type { WindowKey } from "@/lib/admin/cockpit-math";

export function PackageCostForm(props: { day:string; id:string; net:number; period:WindowKey }) {
  const [message,setMessage] = useState("");
  const [pending,start] = useTransition();
  return (
    <details>
      <summary className="cursor-pointer py-2">Dönem giderlerini gir</summary>
      <form className="space-y-3" onSubmit={event => {
        event.preventDefault();
        const data = new FormData(event.currentTarget);
        const costs = COST_CATEGORIES.map((_,i) => data.get("cost" + i));
        start(async () => {
          try {
            const result = await confirmPackageCosts({ ...props, costs, estimated:data.get("source") === "estimate" });
            setMessage(result.message);
          } catch {
            setMessage("İşlem doğrulanamadı. Sayfayı yenile.");
          }
        });
      }}>
        <p>Yalnız bu paketin seçilen dönemdeki payını TL olarak yaz. İadeleri tekrar düşme. Kayıt önceki toplamın yerini alır.</p>
        <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
          {COST_CATEGORIES.map((name,i) => <label key={name} className="min-w-0">{name}
            <input className="adm-input block w-full" inputMode="decimal" required maxLength={12} name={"cost" + i} />
          </label>)}
        </div>
        <label className="block">Gider kaynağı
          <select name="source" defaultValue="estimate" className="adm-input block w-full">
            <option value="estimate">Tahmin · eksik fatura var</option>
            <option value="invoice">Tüm giderler doğrulandı</option>
          </select>
        </label>
        <button type="submit" className="adm-btn" disabled={pending}>{pending ? "Kaydediliyor…" : "Giderleri kaydet"}</button>
        <p role="status">{message}</p>
      </form>
    </details>
  );
}
