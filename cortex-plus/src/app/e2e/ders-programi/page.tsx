import { notFound } from "next/navigation";
import { e2eFixturesEnabled } from "@/lib/e2e-fixture";
import { CalendarView } from "@/components/parity/calendar-view";
import { CustomRemindersSection } from "@/components/schedule/custom-reminders-section";
import { WeeklyScheduleSection } from "@/components/schedule/weekly-schedule-section";
import type { ScheduleEntry } from "@/lib/schedule/weekly-schedule";
// Takvimim gerçek sayfada öğrenci kabuğunun içinde (`main.cx-app-main`): sekme ve düğme ölçüleri kabuğun stillerinden.
import "@/styles/parity-shell.css";
import "@/styles/cx-shell.css";
import "@/styles/cx-pages.css";

export const dynamic = "force-dynamic";

/*
  Uçtan uca fikstür (11 Aralık 2026, L-5): Takvimim'in haftalık ders programı ve hatırlatıcılar bölümü, giriş ve
  veritabanı olmadan. Varsayılan boş program; `?durum=dolu` örnek programla. Uçlar (`/api/schedule*`) testte
  yakalanır. Hatırlatıcılar yalnız uygulama kimliğiyle görünür.
*/
const SAMPLE: ScheduleEntry[] = [
  { day: 1, start: "08:30", end: "09:10", subject: "Matematik" },
  { day: 1, start: "09:20", end: "10:00", subject: "Fizik" },
  { day: 2, start: "08:30", end: "09:10", subject: "Türk Dili ve Edebiyatı" },
  { day: 3, start: "10:10", end: "10:50", subject: "Kimya" },
  { day: 5, start: "13:00", end: "13:40", subject: "Biyoloji" },
];

export default async function E2eSchedulePage({ searchParams }: { searchParams: Promise<{ durum?: string }> }) {
  if (!e2eFixturesEnabled()) notFound();
  const params = await searchParams;
  return (
    <main className="cp-sor-main cx-app-main">
      <CalendarView
      items={[]}
      extra={
        <>
          <WeeklyScheduleSection initialEntries={params.durum === "dolu" ? SAMPLE : []} />
          <CustomRemindersSection />
        </>
      }
      />
    </main>
  );
}
