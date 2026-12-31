import { marginLabel } from "@/lib/admin/margin-label";
import Link from "next/link";
import { AdminCard, AdminNote } from "@/components/admin/admin-ui";
import { DailyCostForm } from "@/components/admin/daily-cost-form";
import type { DailyBalance, DailyEvents } from "@/lib/admin/daily-operations";
import type { StoredSnapshot } from "@/lib/founder-cockpit/health-run";
import { formatTry, formatDate } from "@/lib/format";

export function DailyOverview({ events, balance, snapshot, day, calls }: {
  events: DailyEvents; balance: DailyBalance | null; snapshot: StoredSnapshot | null; day: string; calls: number | null;
}) {
  const issues = [
    ...(snapshot?.services ?? []).filter(item => item.level === "critical").map(item => ({
      label: item.label + " · " + item.summary, href: "/admin/sistem", hint: "Kontrolü yenile ve son değişikliklere bak.",
    })),
    ...(events.payments ? [{
      label: events.payments + " başarısız ödeme", href: "/admin/odemeler", hint: "İşlem kodlarını karşılaştır, ortak bir neden varsa sağlayıcıya bildir.",
    }] : []),
    ...(events.lessons ? [{
      label: events.lessons + " ders üretim hatası", href: "/admin/ders-hatalari", hint: "Tekrarlanan hata nedenlerini ve bekleyen dersleri incele.",
    }] : []),
    ...(balance?.low ? [{
      label: "Net marj %25 eşiğinin altında", href: "/admin/maliyetler", hint: "Giderler net tahsilatın %75’ini aştı. Önce en yüksek maliyetli çağrıları incele.",
    }] : []),
  ];
  const readable = Object.values(events).every(n => n !== null);
  return (
    <>
      {issues.length > 0 && <AdminNote tone="warn">
        <div className="min-w-0 space-y-2">
          <strong>Öncelikli kontroller</strong>
          {issues.map(item => (
            <div key={item.label}><Link href={item.href} className="underline">{item.label}</Link> · {item.hint}</div>
          ))}
        </div>
      </AdminNote>}
      <AdminCard title="Bugün" desc={snapshot ? "Son sistem kontrolü " + formatDate(snapshot.checkedAt) : "Güncel sistem kontrolü okunamadı."}>
        <div className="space-y-2 text-sm">
          <p>{events.subscriptions ?? "—"} yeni abonelik kaydı · {events.cancellations ?? "—"} iptal işlemi · {events.support ?? "—"} destek talebi · {calls ?? "—"} yapay zekâ çağrısı</p>
          {!readable && <p>Okunamayan kayıtlarda sayı gösterilmedi.</p>}
          {balance && <>
            <p>Net tahsilat {balance.revenue == null ? "—" : formatTry(balance.revenue)}
              {" · "}Gider {balance.cost == null ? "—" : formatTry(balance.cost)}
              {" · "}Net kâr {balance.profit == null ? "—" : formatTry(balance.profit)}
              {" · "}Marj {balance.margin == null ? "—" : marginLabel(balance.margin)}</p>
            {balance.cost == null && <p>Güncel gider toplamı doğrulanmadı. Kâr ve net marj hesaplanmadı.</p>}
            {balance.revenue != null && <DailyCostForm day={day} revenue={balance.revenue} />}
          </>}
        </div>
      </AdminCard>
    </>
  );
}
