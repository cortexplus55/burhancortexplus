import Link from "next/link";
import { AdminShell } from "@/components/admin/admin-shell";
import { AdminBadge, AdminCard, AdminEmpty, AdminNote, AdminTableFrame } from "@/components/admin/admin-ui";
import { TestimonialDecision } from "@/components/admin/testimonial-decision";
import { requireAdminPage } from "@/lib/auth/admin-guard";
import { createServiceClient } from "@/lib/supabase/server";
import { countPendingApplications } from "@/lib/admin/pending";
import { formatDate } from "@/lib/format";
import { missingRelation } from "@/lib/learning/missing-column";
import {
  TESTIMONIAL_SHOWCASE_MIN,
  TESTIMONIAL_SOURCE_LABEL,
  TESTIMONIAL_STATUS_LABEL,
  TESTIMONIAL_TABLE,
  testimonialAttribution,
  type TestimonialStatus,
} from "@/lib/feedback/testimonials";

export const metadata = { title: "Yönetim · Öğrenci Yorumları" };
export const dynamic = "force-dynamic";

type Row = {
  id: string;
  user_id: string;
  source: string;
  body: string | null;
  display_name: string | null;
  minor: boolean | null;
  grade_label: string | null;
  exam_label: string | null;
  consent_public: boolean | null;
  status: TestimonialStatus;
  created_at: string;
};

const TONE: Record<TestimonialStatus, "gold" | "ok" | "bad"> = {
  pending: "gold",
  approved: "ok",
  hidden: "bad",
  dismissed: "bad",
};

/**
 * Öğrenci yorumları onay kuyruğu (11 Aralık 2026, L-4). Onay bekleyenler üstte. Metin düzenlenmez; yalnız "Onayla" ya da
 * "Gizle". Ana sayfada ancak onaylı ve izni süren en az üç yorum varken "Öğrenciler ne diyor" bölümü çizilir. İzni
 * geri çekilen yorum onaylı olsa da görünmez. 18 yaşından küçüğün adı saklanmaz (altta yalnız sınıfı yazar).
 */
export default async function AdminTestimonialsPage() {
  await requireAdminPage();
  const service = createServiceClient();
  const [{ data, error }, pending] = await Promise.all([
    service
      .from(TESTIMONIAL_TABLE)
      .select("id, user_id, source, body, display_name, minor, grade_label, exam_label, consent_public, status, created_at")
      .neq("status", "dismissed")
      .order("created_at", { ascending: false })
      .limit(200),
    countPendingApplications(service),
  ]);
  const rows = ((data ?? []) as Row[]).sort((a, b) => Number(a.status !== "pending") - Number(b.status !== "pending"));
  const waiting = rows.filter((row) => row.status === "pending").length;
  const live = rows.filter((row) => row.status === "approved" && row.consent_public === true).length;

  return (
    <AdminShell href="/admin/yorumlar" pendingApplications={pending}>
      {error ? (
        <AdminNote tone="warn">
          {missingRelation(error)
            ? "Yorum tablosu henüz yok: 20261211150000_ogrenci_yorumlari göçü uygulanınca yorumlar burada görünür."
            : `Yorumlar okunamadı (hata kodu: ${error.code ?? "yok"}).`}
        </AdminNote>
      ) : (
        <AdminNote tone={waiting ? "warn" : "info"}>
          Onay bekleyen: {waiting}. Ana sayfada gösterilebilir (onaylı ve izinli): {live}. Bölüm ancak en az{" "}
          {TESTIMONIAL_SHOWCASE_MIN} yorumla çizilir. Metin düzenlenmez; uygun değilse gizle.
        </AdminNote>
      )}

      <AdminCard title="Yorumlar" desc="Onay bekleyenler üstte. Öğrencinin adı kullanıcı sayfasını açar." bodyless>
        {rows.length ? (
          <AdminTableFrame columns={["Zaman", "Kaynak", "Yorum", "Altında yazacak", "İzin", "Durum", "İşlem"]}>
            {rows.map((row) => (
              <tr key={row.id}>
                <td className="adm-num text-xs">{formatDate(row.created_at)}</td>
                <td className="text-xs">{TESTIMONIAL_SOURCE_LABEL[row.source] ?? row.source}</td>
                <td className="text-sm" style={{ maxWidth: 420 }}>
                  {row.body ?? "—"}
                </td>
                <td className="text-xs">
                  <Link href={`/admin/kullanicilar/${row.user_id}`} className="underline">
                    {testimonialAttribution(row)}
                  </Link>
                </td>
                <td>
                  <AdminBadge tone={row.consent_public ? "ok" : "bad"}>
                    {row.consent_public ? "Var" : "Yok (gösterilmez)"}
                  </AdminBadge>
                </td>
                <td>
                  <AdminBadge tone={TONE[row.status] ?? "gold"}>{TESTIMONIAL_STATUS_LABEL[row.status] ?? row.status}</AdminBadge>
                </td>
                <td>
                  <TestimonialDecision id={row.id} status={row.status} />
                </td>
              </tr>
            ))}
          </AdminTableFrame>
        ) : error ? null : (
          <AdminEmpty title="Yorum yok">
            Öğrenciler Başarı Karnesi&apos;nde ya da Sınavlar&apos;daki &quot;Bir cümleyle anlat&quot; kartında yazınca burada görünür.
          </AdminEmpty>
        )}
      </AdminCard>
    </AdminShell>
  );
}
