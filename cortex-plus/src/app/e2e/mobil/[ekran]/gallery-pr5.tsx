"use client";

import { PageShell } from "@/components/parity/page-shell";
import { ParitySorShell } from "@/components/parity/sor-shell";
import { ParityExamPrep, type ExamPrepCard } from "@/components/parity/exam-prep";
import { ProfileCard } from "@/components/parity/profile-identity";
import { MobileProfile } from "@/components/mobile/mobile-profile";
import { MobileExamsSkeleton, MobileProfileSkeleton } from "@/components/mobile/mobile-skeletons";
import { planIdentity } from "@/lib/student/plan-identity";
import { summarizeWeek } from "@/lib/mobile/profile-week";
import { formatDate } from "@/lib/format";
import { fixtureAccount } from "../../ana-ekran/fixture";

/**
 * Mobil galeri, PR-5 ekranları (10 Aralık 2026): uygulamadaki Sınavlar listesi ve profil, sabit örnek veriyle.
 * "Bugün" sabit (2026-12-10, perşembe): gruplar her gün aynı çizilir. Yalnız test fikstürü (E2E_FIXTURE=1).
 */
export const GALLERY_TODAY = "2026-12-10";

const STEP = (kind: string, kindLabel: string, heading: string, minutes: number, href: string) => ({
  kind,
  kindLabel,
  heading,
  minutes,
  href,
});

export const GALLERY_EXAM_CARDS: ExamPrepCard[] = [
  {
    id: "p-later",
    title: "Tarih: Osmanlı Devleti'nin kuruluşu",
    examType: "KPSS",
    progressPct: 12,
    daysLabel: "36 gün kaldı",
    topicsDone: 1,
    topicsTotal: 8,
    targetScore: 70,
    dated: true,
    examDate: "2027-01-15",
    continueHref: "/deneme-sinavlari/p-later",
    next: STEP("lesson", "Konu anlatımı", "Kuruluş dönemi", 12, "/deneme-sinavlari/p-later/dugum/n1"),
  },
  {
    id: "p-soon",
    title: "Biyoloji: Hücre bölünmeleri",
    examType: "YKS",
    progressPct: 34,
    daysLabel: "Yarın",
    topicsDone: 2,
    topicsTotal: 6,
    targetScore: 80,
    dated: true,
    examDate: "2026-12-11",
    continueHref: "/deneme-sinavlari/p-soon",
    next: STEP("quiz", "Konu testi", "Mayoz bölünmenin evreleri", 8, "/deneme-sinavlari/p-soon/dugum/n2"),
  },
  {
    id: "p-next",
    title: "Fizik: Elektrik devreleri",
    examType: "Okul",
    progressPct: 58,
    daysLabel: "7 gün kaldı",
    topicsDone: 3,
    topicsTotal: 5,
    targetScore: null,
    dated: true,
    examDate: "2026-12-17",
    continueHref: "/deneme-sinavlari/p-next",
    next: STEP("flashcards", "Kartlarla tekrar", "Ohm yasası", 6, "/deneme-sinavlari/p-next/dugum/n3"),
  },
  {
    id: "p-undated",
    title: "Matematik: Fonksiyonlar",
    examType: "Okul",
    progressPct: 0,
    daysLabel: "Yola başla",
    topicsDone: 0,
    topicsTotal: 4,
    targetScore: null,
    examDate: null,
    continueHref: "/deneme-sinavlari/p-undated",
    next: STEP("lesson", "Konu anlatımı", "Fonksiyon kavramı", 5, "/deneme-sinavlari/p-undated/dugum/n0"),
  },
  {
    id: "p-past",
    title: "Kimya: Mol kavramı",
    examType: "Okul",
    progressPct: 100,
    daysLabel: "Sınav geçti",
    topicsDone: 3,
    topicsTotal: 3,
    targetScore: 75,
    dated: true,
    examDate: "2026-12-01",
    continueHref: "/deneme-sinavlari/p-past",
    past: true,
    next: null,
  },
];

export function GalleryExams({ empty = false, askBar = false }: { empty?: boolean; askBar?: boolean }) {
  return (
    <ParitySorShell userInitial="Ö" userName="Öğrenci" streak={2} account={fixtureAccount(false)} askBar={askBar} teacherCharacterName="Duru">
      <ParityExamPrep cards={empty ? [] : GALLERY_EXAM_CARDS} userId="e2e-exam-list" native today={GALLERY_TODAY} />
    </ParitySorShell>
  );
}

const WEEK = ["Pzt", "Sal", "Çar", "Per", "Cum", "Cmt", "Paz"].map((label, index) => ({
  label,
  iso: `2026-12-${String(7 + index).padStart(2, "0")}`,
  active: index === 0 || index === 1 || index === 3,
  isToday: index === 3,
}));

const ATTEMPTS = [
  { nodeId: "a", day: "2026-12-07", kind: "lesson" },
  { nodeId: "b", day: "2026-12-07", kind: "quiz" },
  { nodeId: "c", day: "2026-12-08", kind: "lesson" },
  { nodeId: "d", day: "2026-12-10", kind: "flashcards" },
  { nodeId: "e", day: "2026-12-10", kind: "lesson" },
  { nodeId: "f", day: "2026-12-10", kind: "quiz" },
];

export function GalleryProfile({ empty = false, longName = false }: { empty?: boolean; longName?: boolean }) {
  const name = longName ? "Öğrenci Deniz Uzunsoy Çalışkan Yıldırımlı" : "Öğrenci";
  const account = fixtureAccount("plus");
  const identity = planIdentity(account);
  const stats = empty
    ? { goalMinutes: null, ...summarizeWeek([], GALLERY_TODAY) }
    : { goalMinutes: 45, ...summarizeWeek(ATTEMPTS, GALLERY_TODAY) };
  const dashboard = {
    fullName: name,
    schoolName: "Atatürk Anadolu Lisesi",
    gradeLevel: "12. sınıf",
    currentStreak: 4,
    longestStreak: 11,
    week: empty ? WEEK.map((day) => ({ ...day, active: false })) : WEEK,
    upcomingEvents: 2,
    avatarEmoji: null,
  };
  return (
    <ParitySorShell userInitial="Ö" userName={name} streak={4} account={account}>
      <PageShell width="read">
        <MobileProfile
          memoryAvailable={longName}
          name={name}
          initial="Ö"
          identity={identity}
          meta="Atatürk Anadolu Lisesi · 12. sınıf"
          credits={account.credits ?? null}
          stars={128}
          streak={4}
          week={dashboard.week}
          stats={stats}
        />
        <ProfileCard
          name={name}
          initial="Ö"
          identity={identity}
          heading="h1"
          periodEndLabel={account.subscriptionPeriodEnd ? formatDate(account.subscriptionPeriodEnd) : null}
          data={{ dashboard, stars: 128 }}
          hideSummary
        />
      </PageShell>
    </ParitySorShell>
  );
}

export function GallerySkeletons() {
  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 32, padding: 16 }}>
      <MobileExamsSkeleton />
      <MobileProfileSkeleton />
    </div>
  );
}
