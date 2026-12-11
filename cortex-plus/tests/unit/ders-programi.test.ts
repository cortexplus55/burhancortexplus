import { readFileSync } from "fs";
import { describe, expect, it, vi } from "vitest";
import { ACTION_FEATURE, actionCreditCost, creditCostTable } from "@/lib/credits/config";
import {
  CUSTOM_REMINDER_ID_BASE,
  CUSTOM_REMINDER_ID_SPAN,
  CUSTOM_REMINDER_MAX,
  capacitorWeekday,
  customReminderNotifications,
  customReminderProblem,
  inQuietHours,
  isCustomReminderId,
  normalizeCustomReminders,
  reminderRangesDisjoint,
} from "@/lib/notifications/custom-reminders";
import {
  LOCAL_REMINDER_ID_BASE,
  LOCAL_REMINDER_ID_SPAN,
  buildLocalReminderPlan,
  type ClassEve,
} from "@/lib/notifications/local-reminders";
import { readScheduleImage, ScheduleUnreadableError } from "@/lib/schedule/schedule-reader";
import {
  WEEKLY_SCHEDULE_MAX,
  cleanSubjectName,
  decodeSchedule,
  encodeSchedule,
  learningPreferencesWithSchedule,
  matchSchedulePrep,
  normalizeEntry,
  normalizeSchedule,
  scheduleFromMetadata,
  weekdayOf,
  type ScheduleEntry,
  type Weekday,
} from "@/lib/schedule/weekly-schedule";

vi.mock("@/lib/credits/service", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/credits/service")>()),
  recordUsage: async () => undefined,
}));

/*
  Ders programı ve özel hatırlatıcılar (11 Aralık 2026, L-5). Kabul: okunamayan fotoğrafta iade; kimlik aralıkları
  çakışmaz; eşleşme yoksa akşam hatırlatması yok. Örnek ders ve kişi adları test verisidir.
*/

const read = (path: string) => readFileSync(path, "utf8");

describe("ders adı: kişisel ayrıntı saklanmaz", () => {
  it.each([
    ["Matematik (Ayşe Hn.)", "Matematik"],
    ["Matematik - Ahmet Bey", "Matematik"],
    ["Matematik Ahmet Bey", "Matematik"],
    ["Türk Dili ve Edebiyatı Ayşe Öğretmen", "Türk Dili ve Edebiyatı"],
    ["Fizik Dr. Ali Veli", "Fizik"],
    ["Kimya 9-A", "Kimya"],
    ["Biyoloji 10/B", "Biyoloji"],
    ["Tarih 11 C", "Tarih"],
    ["İNGİLİZCE / İsmail Hoca", "İNGİLİZCE"],
    ["Fizik Lab 3", "Fizik"],
    ["Beden Eğitimi, Spor Salonu", "Beden Eğitimi"],
    ["Sınıf Rehberlik Etkinlikleri", "Sınıf Rehberlik Etkinlikleri"],
    ["Din Kültürü ve Ahlak Bilgisi", "Din Kültürü ve Ahlak Bilgisi"],
  ])("%s → %s", (raw, clean) => {
    expect(cleanSubjectName(raw)).toBe(clean);
  });

  it("en çok 32 harf; yalnız unvandan ibaret ad boş kalır ve satır düşer", () => {
    expect(cleanSubjectName("A".repeat(50))).toHaveLength(32);
    expect(normalizeEntry({ day: 1, start: "08:30", end: "09:10", subject: "(Ayşe Hn.)" })).toBeNull();
  });
});

describe("giriş ve liste", () => {
  it("saat biçimleri, gün aralığı, bitiş başlangıçtan sonra", () => {
    expect(normalizeEntry({ day: "2", start: "8.30", end: "0910", subject: "Fizik" })).toEqual({ day: 2, start: "08:30", end: "09:10", subject: "Fizik" });
    expect(normalizeEntry({ day: 8, start: "08:30", end: "09:10", subject: "Fizik" })).toBeNull();
    expect(normalizeEntry({ day: 1, start: "09:10", end: "08:30", subject: "Fizik" })).toBeNull();
    expect(normalizeEntry({ day: 1, start: "03:00", end: "04:00", subject: "Fizik" })).toBeNull();
  });

  it("tekrar eden atılır, sıralanır, en çok 60", () => {
    const many = Array.from({ length: 80 }, (_, at) => ({ day: (at % 7) + 1, start: `${String(8 + (at % 12)).padStart(2, "0")}:00`, end: `${String(8 + (at % 12)).padStart(2, "0")}:40`, subject: `Ders ${at}` }));
    expect(normalizeSchedule(many)).toHaveLength(WEEKLY_SCHEDULE_MAX);
    const twice = normalizeSchedule([
      { day: 2, start: "10:00", end: "10:40", subject: "Kimya" },
      { day: 1, start: "08:30", end: "09:10", subject: "Fizik" },
      { day: 1, start: "08:30", end: "09:10", subject: "fizik" },
    ]);
    expect(twice.map((entry) => `${entry.day} ${entry.subject}`)).toEqual(["1 Fizik", "2 Kimya"]);
  });

  it("sıkıştırılmış saklama gidiş-dönüş aynı; 60 girişte oturum bilgisine 1,6 KB'tan az ekler", () => {
    const subjects = ["Matematik", "Türk Dili ve Edebiyatı", "Fizik", "Kimya", "Biyoloji", "Tarih", "Coğrafya", "İngilizce", "Din Kültürü ve Ahlak Bilgisi", "Beden Eğitimi"];
    const week: ScheduleEntry[] = [];
    for (let day = 1; day <= 5; day += 1) {
      for (let slot = 0; slot < 12; slot += 1) {
        const from = 8 * 60 + slot * 50;
        const clock = (minutes: number) => `${String(Math.floor(minutes / 60)).padStart(2, "0")}:${String(minutes % 60).padStart(2, "0")}`;
        week.push({ day: day as ScheduleEntry["day"], start: clock(from), end: clock(from + 40), subject: subjects[(day + slot) % subjects.length]! });
      }
    }
    const stored = encodeSchedule(week);
    expect(decodeSchedule(stored)).toEqual(normalizeSchedule(week));
    expect(JSON.stringify(stored).length).toBeLessThan(1600);
  });

  it("oturum bilgisinden okurken her şey yeniden doğrulanır; öteki tercih anahtarları korunur", () => {
    const metadata = { teacher_character: "bilge", learning_preferences: { other: 1, weeklySchedule: { v: 1, n: ["Fizik Ahmet Bey", ""], e: ["1|0830|0910|0", "9|0830|0910|0", "2|0900|0800|0", "3|0900|0940|1"] } } };
    expect(scheduleFromMetadata(metadata)).toEqual([{ day: 1, start: "08:30", end: "09:10", subject: "Fizik" }]);
    expect(scheduleFromMetadata({ learning_preferences: { weeklySchedule: "bozuk" } })).toEqual([]);
    const next = learningPreferencesWithSchedule(metadata, [{ day: 2, start: "10:00", end: "10:40", subject: "Kimya" }]);
    expect(next.other).toBe(1);
    expect(decodeSchedule(next.weeklySchedule)).toEqual([{ day: 2, start: "10:00", end: "10:40", subject: "Kimya" }]);
    expect("weeklySchedule" in learningPreferencesWithSchedule(metadata, [])).toBe(false);
  });

  it("İstanbul günü → haftanın günü (1 Pazartesi … 7 Pazar)", () => {
    expect(weekdayOf("2026-12-14")).toBe(1);
    expect(weekdayOf("2026-12-13")).toBe(7);
    expect(weekdayOf("2026-12-11")).toBe(5);
  });
});

describe("hazırlık eşleşmesi", () => {
  const preps = [
    { id: "p-mat", title: "TYT Matematik Hazırlığı", exam_date: "2027-03-01", exam_type: "TYT", created_at: "2026-11-01" },
    { id: "p-mat2", title: "Matematik Yazılısı", exam_date: "2026-12-20", exam_type: "Okul", created_at: "2026-11-05" },
    { id: "p-den", title: "Fizik deneme", exam_date: null, exam_type: "deneme", created_at: "2026-11-06" },
    { id: "p-kim", title: "Kimya", exam_date: null, exam_type: "Okul", created_at: "2026-11-07" },
  ];

  it("ders adı hazırlık adında geçiyorsa eşleşir; birden çoksa sınavı en yakın olan", () => {
    expect(matchSchedulePrep("Matematik", preps)?.id).toBe("p-mat2");
    expect(matchSchedulePrep("Kimya", preps)?.id).toBe("p-kim");
  });

  it("deneme kaydı, kısa ya da ilgisiz ad eşleşmez", () => {
    expect(matchSchedulePrep("Fizik", preps)).toBeNull();
    expect(matchSchedulePrep("Tarih", preps)).toBeNull();
    expect(matchSchedulePrep("Mat", preps)).toBeNull();
  });
});

describe("ders akşamı hatırlatması (yerel plan)", () => {
  // 2026-12-14 Pazartesi 10:00 İstanbul.
  const now = new Date("2026-12-14T07:00:00Z");
  const eve = (over: Partial<ClassEve> = {}): ClassEve => ({
    day: 2,
    start: "08:30",
    subject: "Matematik",
    prepId: "p-mat",
    prepTitle: "TYT Matematik",
    examDate: null,
    path: "/deneme-sinavlari/p-mat/dugum/n1",
    ...over,
  });

  it("ders gününden önceki akşam o akşamın çalışma hatırlatmasının yerine, sıradaki adıma gider", () => {
    const plan = buildLocalReminderPlan({
      now,
      inAppNotifications: true,
      studyHour: 20,
      prep: { id: "p-genel", title: "Genel hazırlık", examDate: null },
      studiedToday: false,
      classEves: [eve()],
    });
    const monday = plan.items.find((item) => item.at === new Date("2026-12-14T20:00:00+03:00").toISOString())!;
    expect(monday).toMatchObject({ title: "Yarın Matematik dersin var", path: "/deneme-sinavlari/p-mat/dugum/n1" });
    expect(monday.body).toContain("TYT Matematik");
    const tuesday = plan.items.find((item) => item.at === new Date("2026-12-15T20:00:00+03:00").toISOString())!;
    expect(tuesday.path).toBe("/deneme-sinavlari/p-genel");
    expect(plan.items.filter((item) => item.title.startsWith("Yarın Matematik"))).toHaveLength(2);
    for (const item of plan.items) {
      expect(item.id).toBeGreaterThanOrEqual(LOCAL_REMINDER_ID_BASE);
      expect(item.id).toBeLessThan(LOCAL_REMINDER_ID_BASE + LOCAL_REMINDER_ID_SPAN);
    }
  });

  it("bugün çalışmış olsa da ders akşamı kurulur; genel hatırlatma kurulmaz", () => {
    const plan = buildLocalReminderPlan({
      now,
      inAppNotifications: true,
      studyHour: 20,
      prep: { id: "p-genel", title: "Genel", examDate: null },
      studiedToday: true,
      classEves: [eve()],
    });
    expect(plan.items[0]).toMatchObject({ title: "Yarın Matematik dersin var" });
  });

  it("eşleşme yoksa (liste boş) akşam hatırlatması yok; hazırlık da yoksa plan kapalı", () => {
    expect(buildLocalReminderPlan({ now, inAppNotifications: true, studyHour: 20, prep: null, studiedToday: false, classEves: [] })).toEqual({ enabled: false, items: [] });
    const plain = buildLocalReminderPlan({ now, inAppNotifications: true, studyHour: 20, prep: { id: "p", title: "X", examDate: null }, studiedToday: false });
    expect(plain.items.some((item) => item.title.startsWith("Yarın"))).toBe(false);
  });

  it("hazırlığın sınavı geçtiyse o dersin akşamı yok; bildirimler kapalıysa hiç yok", () => {
    const passed = buildLocalReminderPlan({ now, inAppNotifications: true, studyHour: 20, prep: null, studiedToday: false, classEves: [eve({ examDate: "2026-12-14" })] });
    expect(passed.items).toHaveLength(0);
    expect(buildLocalReminderPlan({ now, inAppNotifications: false, studyHour: 20, prep: null, studiedToday: false, classEves: [eve()] }).enabled).toBe(false);
  });

  it("aynı akşam iki ders tek bildirimde", () => {
    const plan = buildLocalReminderPlan({
      now,
      inAppNotifications: true,
      studyHour: 20,
      prep: null,
      studiedToday: false,
      classEves: [eve(), eve({ subject: "Fizik", start: "10:00", prepTitle: "Fizik" })],
    });
    expect(plan.items[0]?.title).toBe("Yarın Matematik ve Fizik dersin var");
  });
});

describe("özel hatırlatıcılar", () => {
  it("kimlik aralıkları çakışmaz (61000–61099 ile 62000–62099)", () => {
    expect(reminderRangesDisjoint()).toBe(true);
    expect(LOCAL_REMINDER_ID_BASE + LOCAL_REMINDER_ID_SPAN <= CUSTOM_REMINDER_ID_BASE).toBe(true);
    expect(isCustomReminderId(61_050)).toBe(false);
    expect(isCustomReminderId(62_069)).toBe(true);
  });

  it("gece 22:00–08:00 arasına kurulamaz", () => {
    expect(inQuietHours("22:00")).toBe(true);
    expect(inQuietHours("07:59")).toBe(true);
    expect(inQuietHours("08:00")).toBe(false);
    expect(inQuietHours("21:59")).toBe(false);
    expect(customReminderProblem({ title: "Tekrar", time: "23:30", days: [1] }, 0)).toMatch(/22:00–08:00/);
  });

  it("en çok 10; ad ve gün zorunlu", () => {
    expect(customReminderProblem({ title: "Tekrar", time: "19:00", days: [1] }, CUSTOM_REMINDER_MAX)).toMatch(/En çok 10/);
    expect(customReminderProblem({ title: " ", time: "19:00", days: [1] }, 0)).toMatch(/ad/);
    expect(customReminderProblem({ title: "Tekrar", time: "19:00", days: [] }, 0)).toMatch(/gün/);
    expect(customReminderProblem({ title: "Tekrar", time: "19:00", days: [1, 3] }, 0)).toBeNull();
  });

  it("bildirimler: hatırlatıcı başına seçilen günler, kimlikler 62000–62099, Capacitor gün numarası", () => {
    const list = Array.from({ length: 12 }, (_, at) => ({ id: `rem-${at}-x`, title: `Hatırlatıcı ${at}`, time: "19:30", days: [1, 2, 3, 4, 5, 6, 7] as Weekday[] }));
    const notes = customReminderNotifications(list);
    expect(notes).toHaveLength(CUSTOM_REMINDER_MAX * 7);
    for (const note of notes) {
      expect(note.id).toBeGreaterThanOrEqual(CUSTOM_REMINDER_ID_BASE);
      expect(note.id).toBeLessThan(CUSTOM_REMINDER_ID_BASE + CUSTOM_REMINDER_ID_SPAN);
    }
    expect(new Set(notes.map((note) => note.id)).size).toBe(notes.length);
    expect(capacitorWeekday(1)).toBe(2);
    expect(capacitorWeekday(7)).toBe(1);
    expect(notes[0]).toMatchObject({ hour: 19, minute: 30 });
    expect(normalizeCustomReminders([{ id: "abcd", title: "Gece", time: "23:00", days: [1] }])).toEqual([]);
  });

  it("telefon tarafı tam zamanlı alarm istemez; çıkışta ve oturum düşünce liste silinir", () => {
    const client = read("src/lib/platform/native-custom-reminders.ts");
    expect(client).toContain("isExactNotification: false");
    expect(client).toContain("requestPermissions");
    expect(read("src/components/native/native-push-token-field.tsx")).toContain("clearCustomReminders()");
    expect(read("src/lib/platform/native-reminders.ts")).toContain("clearCustomReminders()");
  });
});

describe("fotoğraf okuma: tek çağrı, 2 Kredi, okunamazsa iade", () => {
  it("yeni eylem kodu 2 Kredi, tabloda ve göçün aynasında", () => {
    expect(ACTION_FEATURE.SCHEDULE_PHOTO_READ).toBe("schedule_photo");
    expect(actionCreditCost("SCHEDULE_PHOTO_READ")).toBe(2);
    expect(creditCostTable().find((row) => row.key === "schedule_photo")?.credits).toBe("2 Kredi");
    const sql = read("supabase/migrations/20261211160000_ders_programi_kredi.sql");
    expect(sql).toContain("('SCHEDULE_PHOTO_READ', 2,");
    expect(sql).not.toMatch(/^\s*(DROP|DELETE|UPDATE|TRUNCATE)\b/im);
  });

  const fakeClient = (content: string) => {
    const calls: unknown[] = [];
    return {
      calls,
      client: {
        chat: {
          completions: {
            create: async (body: unknown) => {
              calls.push(body);
              return { choices: [{ message: { content } }], usage: { prompt_tokens: 10, completion_tokens: 5 } };
            },
          },
        },
      } as never,
    };
  };

  it("tek çağrı; öğretmen ve sınıf bilgisi düşer", async () => {
    const fake = fakeClient(JSON.stringify({ readable: true, entries: [{ day: 1, start: "8:30", end: "9:10", subject: "Matematik (Ayşe Hn.)" }, { day: 2, start: "10:00", end: "10:40", subject: "Kimya 9-A" }] }));
    const entries = await readScheduleImage({ service: {} as never, userId: "u1", imageDataUrl: "data:image/jpeg;base64,AAAA", reservationId: "r1", client: fake.client });
    expect(entries).toEqual([
      { day: 1, start: "08:30", end: "09:10", subject: "Matematik" },
      { day: 2, start: "10:00", end: "10:40", subject: "Kimya" },
    ]);
    expect(fake.calls).toHaveLength(1);
  });

  it("okunamayan ya da boş okuma hata fırlatır (çağıran krediyi iade eder)", async () => {
    for (const content of [JSON.stringify({ readable: false, entries: [] }), JSON.stringify({ readable: true, entries: [] }), "bozuk"]) {
      const fake = fakeClient(content);
      await expect(readScheduleImage({ service: {} as never, userId: "u1", imageDataUrl: "data:image/jpeg;base64,AAAA", reservationId: null, client: fake.client })).rejects.toBeInstanceOf(ScheduleUnreadableError);
    }
  });

  it("uç: kredi withCreditCharge ile; okunamazsa 422 ve refunded; okunan tablo kaydedilmez", () => {
    const route = read("src/app/api/schedule/read/route.ts");
    expect(route).toContain('actionCode: "SCHEDULE_PHOTO_READ"');
    expect(route).toContain("withCreditCharge(");
    expect(route).toContain('code: "schedule_unreadable", refunded: true');
    expect(route).not.toMatch(/updateUser|\.from\(|storage/);
  });
});
