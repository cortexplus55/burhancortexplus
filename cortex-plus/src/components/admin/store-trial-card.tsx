import { AdminCard, AdminNote, AdminTableFrame } from "@/components/admin/admin-ui";
import { WINDOW_KEYS, WINDOW_LABEL, type WindowCounts } from "@/lib/admin/cockpit-math";
import type { StoreTrialCockpit } from "@/lib/admin/store-trial-cockpit";
import { STORE_TRIAL_DAYS, storeTrialCredits } from "@/lib/credits/config";
import { formatNumber } from "@/lib/format";

/*
  Kokpitte "Mağaza denemesi" kartı (11 Aralık 2026, L-2). Sunucu bileşeni: sayılar `loadStoreTrialCockpit`'ten. Yalnız
  okur. Okunamayan sayı "okunamadı".
*/

function CountRow({ label, counts }: { label: string; counts: WindowCounts | null }) {
  return (
    <tr>
      <td>{label}</td>
      {WINDOW_KEYS.map((key) => (
        <td key={key} className={counts ? "adm-num" : "adm-num text-[var(--adm-muted)]"}>
          {counts ? formatNumber(counts[key]) : "okunamadı"}
        </td>
      ))}
    </tr>
  );
}

export function StoreTrialCard({ trial }: { trial: StoreTrialCockpit }) {
  return (
    <AdminCard
      title="Mağaza denemesi"
      desc={`Uygulamada Plus aylık ${STORE_TRIAL_DAYS} gün ücretsiz denemeyle başlar; ödeme satırı açılmaz, hesaba bir kez ${storeTrialCredits()} Paket Kredisi.`}
      bodyless
    >
      <AdminTableFrame columns={["", ...WINDOW_KEYS.map((key) => WINDOW_LABEL[key])]}>
        <CountRow label="Deneme başlatan" counts={trial.started} />
        <CountRow label="Ücretliye geçen" counts={trial.converted} />
        <CountRow label="Denemede iptal eden" counts={trial.cancelled} />
      </AdminTableFrame>
      {trial.truncated ? <AdminNote>Satır sınırına takıldı; sayılar eksik olabilir.</AdminNote> : null}
    </AdminCard>
  );
}
