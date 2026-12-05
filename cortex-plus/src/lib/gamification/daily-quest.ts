import { DAILY_STAR_GOAL } from "@/lib/stars/rules";

/**
 * Günlük görevler (5 Aralık 2026, ürün sahibinin kararları: "günlük görev + seri ateşi", "günlük görev ödülü: XP ve
 * seri, kredi yok", "XP yalnız öğrenmeye"). Her gün üç görev; hepsi öğrenme adımı, hiçbiri ekran açmak değil. Görevlerin
 * durumu öğrencinin bugünkü yıldız kayıtlarından (`star_events`) ve günü gelen tekrar sayısından okunur: yeni tablo yok.
 *
 * 1. Bir etkinlik bitir: ders, test, kartlar, sözlü, video … (bugün `prep` yıldızı, anahtar `attempt:`/`review:`/`video:`).
 * 2. Günü gelen tekrarını bitir (bugün tekrar varsa ya da bitirildiyse); tekrar yoksa yerine "Öğretmenle konuş"
 *    (bugünkü sohbet yıldızı, 3 mesajdan sonra).
 * 3. Günlük yıldız hedefi (50).
 *
 * Üçü bitince öğrenci "Ödülü al" der: +20 yıldız (kaynak `daily_goal`, anahtar `quest:<gün>`; günde bir kez, yeni kaynak
 * türü ve göç yok). Kod saf: sunucu ve istemci aynı sonucu verir.
 */

export const DAILY_QUEST_STARS = 20;

export type DailyQuestFacts = {
  /** Bugünkü yıldız kayıtları (yalnız kaynak ve anahtar). */
  events: { source: string; ref: string }[];
  /** "Bugün" yıldız sayacı (bonuslar hariç; `my_stars().today` ile aynı). */
  starsToday: number;
  /** Bugün günü gelmiş, cevaplanmamış tekrar sorusu (bütün hazırlıklar). */
  dueReviews: number;
  /** En çok tekrarı bekleyen hazırlık (görev bağlantısı için). */
  duePrepId: string | null;
  day: string;
};

export type DailyQuestTaskId = "activity" | "review" | "chat" | "goal";

export type DailyQuestTask = {
  id: DailyQuestTaskId;
  title: string;
  hint: string;
  done: boolean;
  /** "34 / 50" gibi; yoksa null. */
  progress: string | null;
  href: string;
  action: string;
};

export type DailyQuest = {
  day: string;
  tasks: DailyQuestTask[];
  doneCount: number;
  allDone: boolean;
  claimed: boolean;
  reward: number;
};

const ACTIVITY_REF = /^(attempt|review|video):/;

export function dailyQuestRef(day: string): string {
  return `quest:${day}`;
}

export function buildDailyQuest(facts: DailyQuestFacts): DailyQuest {
  const has = (source: string, test: (ref: string) => boolean) => facts.events.some((event) => event.source === source && test(event.ref));
  const activityDone = has("prep", (ref) => ACTIVITY_REF.test(ref));
  const reviewDone = has("prep", (ref) => ref.startsWith("review-day:"));
  const chatDone = has("chat", () => true);
  const goalDone = has("daily_goal", (ref) => ref === facts.day) || facts.starsToday >= DAILY_STAR_GOAL;
  const claimed = has("daily_goal", (ref) => ref === dailyQuestRef(facts.day));

  const second: DailyQuestTask =
    facts.dueReviews > 0 || reviewDone
      ? {
          id: "review",
          title: "Günü gelen tekrarını bitir",
          hint: reviewDone ? "Bugünkü tekrar tamam" : `${facts.dueReviews} soru seni bekliyor`,
          done: reviewDone,
          progress: null,
          href: facts.duePrepId ? `/deneme-sinavlari/${facts.duePrepId}/tekrar` : "/deneme-sinavlari",
          action: "Tekrara git",
        }
      : {
          id: "chat",
          title: "Öğretmenle konuş",
          hint: "Takıldığın bir yeri sor; üç mesajdan sonra sayılır",
          done: chatDone,
          progress: null,
          href: "/ogretmen",
          action: "Öğretmene sor",
        };

  const tasks: DailyQuestTask[] = [
    {
      id: "activity",
      title: "Bir etkinlik bitir",
      hint: "Ders, test, kartlar ya da sözlü",
      done: activityDone,
      progress: null,
      href: "/deneme-sinavlari",
      action: "Yoluna git",
    },
    second,
    {
      id: "goal",
      title: `Günlük ${DAILY_STAR_GOAL} yıldız`,
      hint: "Hedefe ulaşınca +25 bonus",
      done: goalDone,
      progress: `${Math.min(DAILY_STAR_GOAL, Math.max(0, Math.floor(facts.starsToday)))} / ${DAILY_STAR_GOAL}`,
      href: "/deneme-sinavlari",
      action: "Çalışmaya devam",
    },
  ];
  const doneCount = tasks.filter((task) => task.done).length;
  return { day: facts.day, tasks, doneCount, allDone: doneCount === tasks.length, claimed, reward: DAILY_QUEST_STARS };
}

export const DAILY_QUEST_COPY = {
  title: "Bugünün görevleri",
  claim: (reward: number) => `Ödülü al · +${reward} yıldız`,
  claimed: "Bugünün görevleri tamam",
  claimedHint: "Yarın yeni görevler gelir.",
  pending: (left: number) => `${left} görev kaldı`,
} as const;
