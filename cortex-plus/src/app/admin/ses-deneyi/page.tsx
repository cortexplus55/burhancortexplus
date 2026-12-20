import { AdminShell } from "@/components/admin/admin-shell";
import { AdminCard, AdminNote } from "@/components/admin/admin-ui";
import { requireFounderPage } from "@/lib/auth/admin-guard";
import { VoiceCheck } from "./voice-check";

export const dynamic = "force-dynamic";
export const metadata = { title: "Yönetim · Sesli ders deneyi" };

export default async function VoiceCheckPage() {
  await requireFounderPage();
  return (
    <AdminShell href="/admin/ses-deneyi" title="Sesli ders deneyi"
      blurb="Tek bir Türkçe soruyu sanal mikrofondan geçirir. Cihazın mikrofonu açılmaz.">
      <AdminCard title="Bilge ile bir soru">
        <AdminNote>
          Soru ve yanıt için gerçek ses hizmeti kullanılır. Görüşmeyi başlatmak bu hesaptaki
          diğer sesli oturumu kapatır. Konuşma geçmişe kaydedilebilir. Deney en geç 50 saniyede biter.
        </AdminNote>
        <VoiceCheck />
      </AdminCard>
    </AdminShell>
  );
}
