import { AdminShell } from "@/components/admin/admin-shell";
import { AdminCard, AdminNote, AdminTableFrame } from "@/components/admin/admin-ui";
import { requireFounderPage } from "@/lib/auth/admin-guard";
import { createServiceClient } from "@/lib/supabase/server";
import { countPendingApplications } from "@/lib/admin/pending";
import { actionLabel } from "@/lib/admin/labels";
import { ACTION_CODES } from "@/lib/credits/price-table";
import { REWARD_CREDITS, WELCOME_CREDITS, ZERO_CREDIT_NOTE, actionCreditCost, creditCostTable, creditCostV2Label, creditLabel, featureForAction } from "@/lib/credits/config";

export const metadata = { title: "Yönetim · Kredi Kuralları" };

/**
 * Merkezi Kredi (3 Aralık 2026, Burhan'ın kararı): bedeller koddan (`src/lib/credits/config.ts`, tek kaynak) okunur ve
 * yönetimden düzenlenmez. Bu sayfa salt okunur tablodur: öğrencinin gördüğü tarife, eylem kodlarının bedeli, ödüller.
 * Bedel değişikliği config.ts ve yeni sürümle yapılır.
 */
export default async function AdminKrediBedelleriPage() {
  await requireFounderPage();
  const service = createServiceClient();
  const pending = await countPendingApplications(service);

  const tariff = creditCostTable();
  const codes = ACTION_CODES.map((code) => {
    const feature = featureForAction(code);
    const cost =
      feature === "document_upload" ? "Kademeli (sayfa)" : feature === null ? "Kredisiz" : creditLabel(actionCreditCost(code) ?? 0);
    return { code, cost };
  });

  return (
    <AdminShell href="/admin/kredi-kurallari" pendingApplications={pending}>
      <AdminNote>
        Kredi bedelleri koddan okunur (<strong>src/lib/credits/config.ts</strong>, tek kaynak) ve buradan
        değiştirilmez. Bir bedeli değiştirmek için config.ts güncellenir ve yeni sürüm yayına çıkar.
      </AdminNote>

      <AdminCard title="Kredi tarifesi" desc={`Öğrencinin gördüğü tablo. ${ZERO_CREDIT_NOTE}.`} bodyless>
        <AdminTableFrame columns={["İş", "Bedel", "Yeni tarife (K1)"]}>
          {tariff.map((row) => (
            <tr key={row.key}>
              <td className="font-medium">{row.label}</td>
              <td className="adm-num">{row.credits}</td>
              <td className="adm-num">{creditCostV2Label(row.key)}</td>
            </tr>
          ))}
        </AdminTableFrame>
      </AdminCard>

      <AdminCard title="Eylem kodları" desc="Kesinti kaydındaki kod ve bedeli. Belge kodu sayfa kademesiyle hesaplanır." bodyless>
        <AdminTableFrame columns={["İşlem", "Bedel"]}>
          {codes.map(({ code, cost }) => (
            <tr key={code}>
              <td>
                <div className="font-medium">{actionLabel(code)}</div>
                <div className="text-xs text-[var(--adm-muted)]">{code}</div>
              </td>
              <td className="adm-num">{cost}</td>
            </tr>
          ))}
        </AdminTableFrame>
      </AdminCard>

      <AdminCard title="Hediye ve ödüller" desc="Ek Kredi havuzuna yazılır." bodyless>
        <AdminTableFrame columns={["Ödül", "Tutar"]}>
          <tr>
            <td>Hoş geldin hediyesi</td>
            <td className="adm-num">{creditLabel(WELCOME_CREDITS)}</td>
          </tr>
          <tr>
            <td>Davet (iki tarafa, davet eden en çok 3 davet)</td>
            <td className="adm-num">{creditLabel(REWARD_CREDITS.referral)}</td>
          </tr>
          <tr>
            <td>Sınıfla paylaş (arkadaş 1. ünitenin testini bitirince)</td>
            <td className="adm-num">{creditLabel(REWARD_CREDITS.classClone)}</td>
          </tr>
          <tr>
            <td>Soruda geçerli hata bildirimi (günde en çok 3)</td>
            <td className="adm-num">{creditLabel(REWARD_CREDITS.questionReport)}</td>
          </tr>
        </AdminTableFrame>
      </AdminCard>
    </AdminShell>
  );
}
