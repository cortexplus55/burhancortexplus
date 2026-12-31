import { SettingsSearch } from "@/components/settings/settings-search";
import { isFeatureEnabled } from "@/lib/admin/feature-flags";
import { TEACHER_V2_FLAG } from "@/lib/ai/teacher-v2";
import { createServiceClient } from "@/lib/supabase/server";
import { PageShell } from "@/components/parity/page-shell";
import { ParitySorShell } from "@/components/parity/sor-shell";
import { ProfileCard } from "@/components/parity/profile-identity";
import { MobileProfile } from "@/components/mobile/mobile-profile";
import { requireStudentArea } from "@/lib/auth/session";
import { loadParityShellProps } from "@/lib/student/parity-shell-props";
import { loadProfileDashboard } from "@/lib/student/profile-dashboard";
import { planIdentity } from "@/lib/student/plan-identity";
import { toMyStars } from "@/lib/stars/view";
import { formatDate } from "@/lib/format";
import { parityFullName } from "@/components/parity/app-utils";
import { readNativeRequest } from "@/lib/platform/native-request";
import { loadProfileWeek } from "@/lib/mobile/profile-week-load";

export const metadata = { title: "Profil" };

/**
 * Profil (13 Kasım 2026, Faz 2): kapsülün açtığı yan panelle aynı içerik, tam sayfa. Telefonda alt çubuğun Profil
 * sekmesi buraya gelir. Davet kartı kalktı: "Davet et" listede tek satır, kart /davet'te.
 *
 * 10 Aralık 2026 (mobil kalite paketi PR-5): uygulamada üstte kimlik ve kredi, günlük hedef, seviye ve yıldız, bu
 * hafta (`MobileProfile`); altında bugünkü liste. Web değişmez; ek okuma yalnız uygulamada.
 */
export default async function ProfilPage() {
  const { supabase, user } = await requireStudentArea();
  const native = await readNativeRequest();

  const [shell, dashboard, stars, week, memoryAvailable] = await Promise.all([
    loadParityShellProps(supabase, user.id, user.email),
    loadProfileDashboard(supabase, user.id),
    supabase.rpc("my_stars").then(
      (result) => (result.error ? null : toMyStars(result.data).all),
      () => null,
    ),
    native ? loadProfileWeek(supabase, user.id) : Promise.resolve(null),
    // Profil notları okumaz. Arama bağlantısı yalnız bu hesapta izinli özelliğe gider.
    native ? isFeatureEnabled(createServiceClient(), TEACHER_V2_FLAG, user.id).catch(() => false) : false,
  ]);

  const account = shell.account;
  const name = parityFullName(dashboard.fullName, user.email);
  const initial = name.slice(0, 1).toLocaleUpperCase("tr-TR");
  // P8 (bayrak ui.v2.plan): kartın plan adı kabukla aynı (Go, Pro, Elite).
  const identity = planIdentity(account, undefined, { v2: shell.planV2 });

  return (
    <ParitySorShell {...shell}>
      <PageShell studioId={117} width="read">
        {week ? (
          <MobileProfile
            memoryAvailable={memoryAvailable}
            name={name}
            initial={initial}
            identity={identity}
            meta={[dashboard.schoolName, dashboard.gradeLevel].filter(Boolean).join(" · ")}
            credits={account?.credits ?? null}
            stars={stars}
            streak={shell.streak ?? dashboard.currentStreak}
            week={dashboard.week}
            stats={week}
          />
        ) : <SettingsSearch profile memoryAvailable={memoryAvailable} />}
        <ProfileCard
          name={name}
          initial={initial}
          identity={identity}
          data={{ dashboard, stars }}
          streak={shell.streak ?? null}
          heading="h1"
          periodEndLabel={account?.subscriptionPeriodEnd ? formatDate(account.subscriptionPeriodEnd) : null}
          hideSummary={Boolean(week)}
        />
      </PageShell>
    </ParitySorShell>
  );
}
