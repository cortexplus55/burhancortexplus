import { marginLabel } from "@/lib/admin/margin-label";
import Link from "next/link";
import type { SupabaseClient } from "@supabase/supabase-js";
import { AdminCard, AdminNote } from "./admin-ui";
import { PackageCostForm } from "./package-cost-form";
import { packageReport, featureReport } from "@/lib/admin/package-finance";
import { WINDOW_KEYS, WINDOW_LABEL } from "@/lib/admin/cockpit-math";
import { istanbulDay } from "@/lib/istanbul-day";
import { formatTry } from "@/lib/format";
import { formatUsd } from "@/lib/admin/finance-math";

export async function PackageReport({ service, selected }: { service: SupabaseClient; selected?: string }) {
  const period = WINDOW_KEYS.find(key => key === selected);
  const now = new Date();
  const [plans, features] = period ? await Promise.all([
    packageReport(service, period, now).catch(() => null), featureReport(service, period, now).catch(() => null),
  ]) : [null,null];
  return (
    <AdminCard title="Paket marjı ve özellik maliyeti" desc="Bir dönem seç. Giderler yalnız kurucu tarafından girilir. Fiyatlar, modeller ve krediler değişmez.">
      <div className="space-y-3 text-sm">
        <nav className="flex flex-wrap gap-2" aria-label="Gider dönemi">
          {WINDOW_KEYS.map(key => <Link className="adm-btn" key={key} prefetch={false}
            aria-current={period === key ? "page" : undefined} href={"/admin/maliyetler?donem=" + key}>
            {WINDOW_LABEL[key]}
          </Link>)}
        </nav>
        {period && <>
          <p>Türkiye saatiyle {WINDOW_LABEL[period].toLocaleLowerCase("tr")}. Tahsilat veya dönem değişirse giderler yeniden doğrulanır.</p>
          {plans === null ? <p>Paket gelirleri veya gider kayıtları okunamadı.</p> : !plans.length ? <p>Dönemde paket işlemi yok.</p> :
            plans.map(plan => (
              <div key={plan.id + period} className="space-y-1 border-t py-3">
                <strong>{plan.name} · {plan.estimatedRevenue ? "Tahmini net tahsilat" : "Net tahsilat"} {formatTry(plan.net)}</strong>
                {plan.estimatedRevenue && <p>Mağaza işlemlerinde katalog fiyatı kullanıldı.{plan.cost !== null && " Kâr ve marj da tahminidir."}</p>}
                {plan.cost === null || plan.profit === null ? <p>Giderler eksik. Net marj hesaplanmadı.</p> :
                  <p>{plan.estimated ? "Tahmin · eksik fatura" : "Doğrulanmış giderler"} · {formatTry(plan.cost)} gider · {formatTry(plan.profit)} net kâr
                    {plan.margin == null ? " · Oran hesaplanamadı" : " · Net marj " + marginLabel(plan.margin)}</p>}
                {plan.low && <AdminNote tone="warn">Marj %25 altında. En büyük gider kalemi {plan.main}. Bu kalemin faturasını ve pakete ayrılan payı kontrol et.</AdminNote>}
                {plan.known && <PackageCostForm day={istanbulDay(now)} period={period} id={plan.id} net={plan.net} />}
              </div>
            ))}
          <h3 className="font-medium">Özellik başına tahmini API gideri</h3>
          {features == null ? <p>Kullanım verisi eksik veya çok büyük. Daha kısa dönem seç.</p> :
            !features.length ? <p>Dönemde kullanım yok.</p> :
            features.map(([name,value]) => <p key={name}>{name} · {value.calls} çağrı · {value.unknown
              ? (value.usd > 0 ? "Bilinen tutar " + formatUsd(value.usd) + " · Bazı fiyatlar eksik" : "Fiyat eksik")
              : formatUsd(value.usd)}</p>)}
          <p>Bu döküm tüm paketlerin model kullanımını kapsar. Giderlere otomatik eklenmez.</p>
        </>}
      </div>
    </AdminCard>
  );
}
