import { AppShell } from "@/components/layout/app-shell";
import { SectionCard } from "@/components/ui-kit/empty-state";
import { SupportForm } from "@/components/support/support-form";
import { requireUser } from "@/lib/auth/session";
import { formatDate } from "@/lib/format";
import { supportSlaLine } from "@/lib/support/sla";
import { isSupportCategory } from "@/lib/support/categories";

export const metadata = { title: "Destek" };

const SUPPORT_STATUS: Record<string, string> = {
  open: "Açık",
  pending: "Bekliyor",
  closed: "Kapandı",
  resolved: "Çözüldü",
  // 19 Ekim 2026: yönetim panelinde "Cevaplandı" denince. Cevap e-postayla gider.
  answered: "Cevaplandı · e-postana bak",
};

export default async function DestekPage({
  searchParams,
}: {
  searchParams: Promise<{ konu?: string | string[] }>;
}) {
  const { supabase, user } = await requireUser();
  // Aydınlatma metni ve Ayarlar "Kişisel veri başvurusu"na, iade metni "Ödeme ve iade"ye buradan gelir.
  const konu = (await searchParams).konu;
  const defaultCategory = isSupportCategory(konu) ? konu : "genel";

  const { data: requests } = await supabase
    .from("support_requests")
    .select("id, subject, status, created_at")
    .eq("user_id", user.id)
    .order("created_at", { ascending: false })
    .limit(10);

  return (
    <AppShell studioId={128} title="Destek" creditHint="Destek talebi göndermek ücretsizdir." width="read">
      <div className="space-y-6">
        <SectionCard
          title="Yeni destek talebi"
          description={`Sorununu yaz; ekibimiz e-posta ile dönüş yapar. ${supportSlaLine()}`}
        >
          <SupportForm defaultCategory={defaultCategory} />
        </SectionCard>

        {requests?.length ? (
          <SectionCard title="Taleplerin">
            <ul className="divide-y">
              {requests.map((request) => (
                <li
                  key={request.id}
                  className="flex items-center justify-between gap-3 py-2 text-sm"
                >
                  <span>{request.subject}</span>
                  <span className="text-xs text-muted-foreground">
                    {SUPPORT_STATUS[request.status] ?? request.status} ·{" "}
                    {formatDate(request.created_at)}
                  </span>
                </li>
              ))}
            </ul>
          </SectionCard>
        ) : null}
      </div>
    </AppShell>
  );
}
