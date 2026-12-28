import { describe, expect, it } from "vitest";
import {
  buildExamScheduleV2,
  estimateTopicMinutes,
  listStudyDayDates,
  orderTopicsByPrerequisites,
  redistributeRemainingSchedule,
  scheduleSessionsToNodeDrafts,
  type ScheduleTopicInput,
} from "@/lib/learning/exam-schedule-v2";

const topics = (n: number): ScheduleTopicInput[] =>
  Array.from({ length: n }, (_, i) => ({
    id: `t${i + 1}`,
    title: `Konu ${i + 1}`,
    objective: `Hedef ${i + 1}`,
    pageNumbers: [i + 1, i + 2],
    measuredLevel: i === 0 ? "weak" : i === n - 1 ? "solid" : "emerging",
    prerequisites: i > 0 ? [`Konu ${i}`] : [],
  }));

describe("exam-schedule-v2", () => {
  it("orders by prerequisites before later topics", () => {
    const ordered = orderTopicsByPrerequisites([
      {
        id: "b",
        title: "Birim çember",
        prerequisites: ["Derece"],
        measuredLevel: "emerging",
      },
      { id: "a", title: "Derece", measuredLevel: "weak" },
      {
        id: "c",
        title: "Kimlikler",
        prerequisites: ["Birim çember"],
        measuredLevel: "solid",
      },
    ]);
    expect(ordered.map((t) => t.id)).toEqual(["a", "b", "c"]);
  });

  it("keeps the document's own order when nothing separates the topics", () => {
    // Canlıda olan buydu: yeni bir hazırlıkta hiçbir konu ölçülmemiş
    // olduğu için puanlar eşitti ve sıralamayı alfabe belirliyordu.
    // Zemin mekaniği planı kitabın üçüncü bölümüyle başlayıp birinci
    // bölümüyle bitiyordu. Konular buraya belgeden çıktıkları sırayla
    // geliyor; ölçülmüş bir zayıflık yoksa o sıra korunmalı.
    const ordered = orderTopicsByPrerequisites([
      { id: "1", title: "Zeminin Oluşumu ve Üç Fazlı Sistem" },
      { id: "2", title: "Faz Bağıntıları ve İndeks Özellikler" },
      { id: "3", title: "Dane Boyu Dağılımı ve Zemin Sınıflandırması" },
      { id: "4", title: "Konsolidasyon ve Oturma Analizi" },
    ]);
    expect(ordered.map((t) => t.id)).toEqual(["1", "2", "3", "4"]);
  });

  it("a measured weakness or a 'hard for me' pick does not reorder the path; it gets more time", () => {
    // 19 Ekim 2026'ya kadar zayıf ve "zorlandığım" konu öne geçiyordu; yeniden planlamada öğrencinin
    // odak seçtiği konular yolun başına sıçrıyordu. Sıra öğrencinin listesi; zayıflık süre verir.
    const topics: ScheduleTopicInput[] = [
      { id: "1", title: "Birinci bölüm", pageNumbers: [1, 2] },
      { id: "2", title: "İkinci bölüm", measuredLevel: "weak", selfHard: true, pageNumbers: [3, 4] },
      { id: "3", title: "Üçüncü bölüm", pageNumbers: [5, 6] },
    ];
    expect(orderTopicsByPrerequisites(topics).map((t) => t.id)).toEqual(["1", "2", "3"]);
    const plan = buildExamScheduleV2({
      daysToExam: 14,
      dailyMinutes: 45,
      studyDays: [1, 2, 3, 4, 5, 6, 7],
      topics,
      fromDate: new Date("2026-09-08T12:00:00"),
    });
    const lessons = plan.sessions.filter((s) => s.role === "learn").sort((a, b) => a.sortOrder - b.sortOrder);
    expect(lessons.map((s) => s.topicId)).toEqual(["1", "2", "3"]);
    expect(estimateTopicMinutes(topics[1]!)).toBeGreaterThan(estimateTopicMinutes(topics[0]!));
  });

  it("lists only selected study weekdays within the exam window", () => {
    // 2026-09-08 is Tuesday
    const dates = listStudyDayDates(7, [1, 3, 5], new Date("2026-09-08T12:00:00"));
    expect(dates.length).toBeGreaterThan(0);
    expect(dates.every((d) => {
      const day = new Date(`${d}T12:00:00`).getDay();
      return day === 1 || day === 3 || day === 5;
    })).toBe(true);
  });

  it("starts on the Turkish day when the server's UTC day is still yesterday", () => {
    // 1 Ekim 2026 (perşembe) 01:30 Türkiye = 30 Eylül (çarşamba) 22:30 UTC.
    // Sunucunun yerel günüyle ilk oturum dünün tarihini alıp doğar doğmaz
    // kaçırılmış sayılıyordu; gün filtresi de çarşambaya bakıyordu.
    const now = new Date("2026-09-30T22:30:00Z");
    expect(listStudyDayDates(3, [1, 2, 3, 4, 5, 6, 7], now)).toEqual([
      "2026-10-01",
      "2026-10-02",
      "2026-10-03",
    ]);
    // Çarşamba + perşembe: 30 Eylül çarşambası geçti, ilk gün perşembe.
    expect(listStudyDayDates(7, [3, 4], now)).toEqual(["2026-10-01", "2026-10-07"]);

    const plan = buildExamScheduleV2({
      daysToExam: 3,
      dailyMinutes: 45,
      studyDays: [1, 2, 3, 4, 5, 6, 7],
      topics: topics(2),
      fromDate: now,
    });
    expect(plan.sessions[0].calendarDate).toBe("2026-10-01");
  });

  it.each([2, 3, 5, 12, 70])("K021 · %i günlük planda son gün yalnız zayıf konuya kısa tekrar kalır", daysToExam => {
    const scope = topics(2);
    scope[0].measuredLevel = "weak";
    const plan = buildExamScheduleV2({
      daysToExam, dailyMinutes: 240, studyDays: [1, 2, 3, 4, 5, 6, 7], topics: scope,
      fromDate: new Date("2026-11-03T09:00:00+03:00"),
    });
    const final = plan.sessions.filter(s => s.dayIndex === daysToExam);
    expect(final).toHaveLength(1);
    expect(final[0]).toMatchObject({ role: "review", kind: "flashcards", topicId: scope[0].id, durationMinutes: 15 });
    const mock = plan.sessions.find(s => s.role === "mock")!;
    expect(mock.dayIndex).toBe(daysToExam - 1);
    expect(mock.sortOrder).toBeLessThan(final[0].sortOrder);
    expect(plan.orderedTopicIds).toEqual(scope.map(t => t.id));
  });

  it("builds sessions with topic, objective, pages, duration", () => {
    const plan = buildExamScheduleV2({
      daysToExam: 14,
      dailyMinutes: 60,
      studyDays: [1, 2, 3, 4, 5],
      topics: topics(4),
      fromDate: new Date("2026-09-08T12:00:00"),
    });
    expect(plan.sessions.length).toBeGreaterThan(3);
    for (const s of plan.sessions) {
      expect(s.topicTitle.length).toBeGreaterThan(0);
      expect(s.objective.length).toBeGreaterThan(0);
      expect(s.durationMinutes).toBeGreaterThanOrEqual(10);
      expect(s.calendarDate).toMatch(/^\d{4}-\d{2}-\d{2}$/);
    }
    const lastDay = Math.max(...plan.sessions.map((s) => s.dayIndex));
    expect(plan.sessions.find((s) => s.role === "mock")?.dayIndex).toBe(lastDay - 1);
    const final = plan.sessions.filter(s => s.dayIndex === lastDay);
    expect(final).toHaveLength(1);
    expect(final[0]).toMatchObject({ role: "review", durationMinutes: 15 });
    expect(plan.summary.startsWith("Planın 4")).toBe(true);
    expect(plan.summary).not.toMatch(/saat|\bdk\b/);
  });

  it("spreads new learning over a long plan instead of front-loading it", () => {
    // 30 günlük bir hazırlık, ilk 10 güne yığılıp ortada boş hafta bırakmamalı.
    const plan = buildExamScheduleV2({
      daysToExam: 30,
      dailyMinutes: 45,
      studyDays: [1, 2, 3, 4, 5],
      topics: topics(9),
      fromDate: new Date("2026-09-10T12:00:00"),
    });
    const learnDays = plan.sessions
      .filter((s) => s.role === "learn")
      .map((s) => s.dayIndex);
    const lastDay = Math.max(...plan.sessions.map((s) => s.dayIndex));
    // Son "yeni konu" günü, dönemin ilk üçte birinde bitmemeli.
    expect(Math.max(...learnDays)).toBeGreaterThan(lastDay / 3);
    // Ve dönemin sonuna da sarkmamalı — orası tekrar/deneme için.
    expect(Math.max(...learnDays)).toBeLessThan(lastDay);
  });

  it("keeps every topic when time is short — compresses instead of cutting", () => {
    const heavy = topics(8).map((t) => ({
      ...t,
      pageNumbers: [1, 2, 3, 4, 5, 6, 7, 8],
      measuredLevel: "weak" as const,
      selfHard: true,
    }));
    const plan = buildExamScheduleV2({
      daysToExam: 3,
      dailyMinutes: 20,
      studyDays: [1, 2, 3, 4, 5, 6, 7],
      topics: heavy,
      fromDate: new Date("2026-09-08T12:00:00"),
    });
    // Dar zaman planın vaadini daraltır, kapsamı değil: sınavda o konular da
    // çıkacağı için hiçbiri plandan atılmaz.
    expect(plan.fits).toBe(false);
    expect(plan.optionsIfTight.length).toBeGreaterThan(0);
    expect(plan.optionsIfTight).toContain("increase_daily_time");
    expect(plan.cutTopicIds).toEqual([]);
    expect(plan.orderedTopicIds).toHaveLength(heavy.length);
    const scheduled = new Set(plan.sessions.map((s) => s.topicId));
    for (const topic of heavy) expect(scheduled.has(topic.id)).toBe(true);
  });

  it("3/7/14 day plans are not the same list stretched", () => {
    const base = topics(6);
    const from = new Date("2026-09-08T12:00:00");
    const p3 = buildExamScheduleV2({
      daysToExam: 3,
      dailyMinutes: 45,
      studyDays: [1, 2, 3, 4, 5, 6, 7],
      topics: base,
      fromDate: from,
    });
    const p7 = buildExamScheduleV2({
      daysToExam: 7,
      dailyMinutes: 45,
      studyDays: [1, 2, 3, 4, 5, 6, 7],
      topics: base,
      fromDate: from,
    });
    const p14 = buildExamScheduleV2({
      daysToExam: 14,
      dailyMinutes: 45,
      studyDays: [1, 2, 3, 4, 5, 6, 7],
      topics: base,
      fromDate: from,
    });
    const fingerprint = (p: typeof p3) =>
      JSON.stringify({
        days: p.studyDayDates.length,
        cuts: p.cutTopicIds.slice().sort(),
        roles: p.sessions.map((s) => `${s.dayIndex}:${s.role}:${s.topicId}`),
        avail: p.availableMinutes,
      });
    expect(fingerprint(p3)).not.toEqual(fingerprint(p7));
    expect(fingerprint(p7)).not.toEqual(fingerprint(p14));
    // Short horizon should cut more or schedule denser differently.
    expect(p3.cutTopicIds.length).toBeGreaterThanOrEqual(p14.cutTopicIds.length);
  });

  it("redistribute keeps completed calendar rows and only rebuilds remaining", () => {
    const plan = buildExamScheduleV2({
      daysToExam: 10,
      dailyMinutes: 50,
      studyDays: [1, 2, 3, 4, 5],
      topics: topics(3),
      fromDate: new Date("2026-09-08T12:00:00"),
    });
    const first = plan.sessions[0];
    const next = redistributeRemainingSchedule({
      previous: plan,
      completed: [{ sortOrder: first.sortOrder, calendarDate: first.calendarDate }],
      dailyMinutes: 50,
      studyDays: [1, 2, 3, 4, 5],
      daysToExam: 8,
      topics: topics(3),
      fromDate: new Date("2026-09-10T12:00:00"),
    });
    expect(
      next.sessions.some(
        (s) =>
          s.calendarDate === first.calendarDate &&
          s.sortOrder === first.sortOrder,
      ),
    ).toBe(true);
    expect(next.summary).toMatch(/Kaçırılan günler|yeniden dağıtıldı/i);
  });

  it("does not keep a different activity that only shares the finished node's date and sort", () => {
    const plan = buildExamScheduleV2({
      daysToExam: 10,
      dailyMinutes: 50,
      studyDays: [1, 2, 3, 4, 5],
      topics: topics(1),
      fromDate: new Date("2026-09-08T12:00:00"),
    });
    const quiz = plan.sessions.find((session) => session.kind === "quiz");
    expect(quiz).toBeTruthy();
    const next = redistributeRemainingSchedule({
      previous: plan,
      completed: [
        {
          sortOrder: quiz!.sortOrder,
          calendarDate: quiz!.calendarDate,
          kind: "podcast",
        },
      ],
      dailyMinutes: 50,
      studyDays: [1, 2, 3, 4, 5],
      daysToExam: 8,
      topics: topics(1),
      fromDate: new Date("2026-09-10T12:00:00"),
    });
    expect(next.sessions.includes(quiz!)).toBe(false);
    expect(next.sessions.some((session) => session.kind === "quiz")).toBe(true);
  });

  it("does not hand back a session the student already finished", () => {
    // Canlıda olan: "Dane Boyu" dersini bitiren öğrenci sınav tarihini
    // değiştirince aynı dersi planda bir daha gördü. Konunun quiz'i
    // kalmıştı, konu "bitmemiş" sayıldı ve kurulum konunun BÜTÜN
    // oturumlarını — dersi dahil — yeniden üretti.
    const plan = buildExamScheduleV2({
      daysToExam: 10,
      dailyMinutes: 50,
      studyDays: [1, 2, 3, 4, 5],
      topics: topics(3),
      fromDate: new Date("2026-09-08T12:00:00"),
    });
    const learn = plan.sessions.find((s) => s.role === "learn")!;
    const next = redistributeRemainingSchedule({
      previous: plan,
      completed: [{ sortOrder: learn.sortOrder, calendarDate: learn.calendarDate }],
      dailyMinutes: 50,
      studyDays: [1, 2, 3, 4, 5],
      daysToExam: 8,
      topics: topics(3),
      fromDate: new Date("2026-09-10T12:00:00"),
    });

    const sameAgain = next.sessions.filter(
      (s) => s.topicId === learn.topicId && s.role === "learn",
    );
    expect(sameAgain).toHaveLength(1);
    expect(sameAgain[0].calendarDate).toBe(learn.calendarDate);

    // Ama o konunun yapılmamış alıştırması planda kalmalı — konuyu
    // tümden düşürmek de yanlış olurdu.
    expect(
      next.sessions.some(
        (s) => s.topicId === learn.topicId && s.role === "practice",
      ),
    ).toBe(true);
  });

  it("maps sessions to node drafts for the legacy graph insert", () => {
    const plan = buildExamScheduleV2({
      daysToExam: 5,
      dailyMinutes: 40,
      studyDays: [1, 2, 3, 4, 5],
      topics: topics(2),
      fromDate: new Date("2026-09-08T12:00:00"),
    });
    const drafts = scheduleSessionsToNodeDrafts(plan.sessions);
    expect(drafts[0].kind).toBeTruthy();
    expect(drafts[0].meta.durationMinutes).toBeGreaterThan(0);
  });

  it("teaches with a lesson, not a podcast", () => {
    // learn uzun süre "podcast"e bağlıydı: öğretme adımı en kırılgan ve
    // en pahalı üretim türüne dayanıyordu, üretim düştüğünde öğrencinin
    // o konuda okuyacak hiçbir şeyi kalmıyordu.
    const plan = buildExamScheduleV2({
      daysToExam: 5,
      dailyMinutes: 40,
      studyDays: [1, 2, 3, 4, 5],
      topics: topics(2),
      fromDate: new Date("2026-09-08T12:00:00"),
    });
    const drafts = scheduleSessionsToNodeDrafts(plan.sessions);
    const learn = plan.sessions
      .map((session, i) => ({ session, draft: drafts[i] }))
      .filter(({ session }) => session.role === "learn");
    expect(learn.length).toBeGreaterThan(0);
    for (const { draft } of learn) expect(draft.kind).toBe("lesson");
    // 25 Ekim 2026: konu bloğunda dönüşümlü podcast adımı var, ama öğretme adımı değil (pratik rolünde).
    expect(drafts.filter((d) => d.kind === "podcast").every((d) => d.meta.role === "practice")).toBe(true);
  });

  it("tightens the path for a peak target and compacts it for a pass target", () => {
    const from = new Date("2026-09-08T12:00:00");
    const base = {
      daysToExam: 21,
      dailyMinutes: 60,
      studyDays: [1, 2, 3, 4, 5, 6, 7],
      topics: topics(3),
      fromDate: from,
    };
    const solid = buildExamScheduleV2(base);
    const peak = buildExamScheduleV2({ ...base, targetScore: 90 });
    const pass = buildExamScheduleV2({ ...base, targetScore: 55 });
    expect(solid.targetMode).toBe("solid");
    expect(solid.masteryBar).toBe(75);
    expect(peak.targetMode).toBe("peak");
    expect(peak.masteryBar).toBe(90);
    expect(pass.targetMode).toBe("pass");
    expect(pass.masteryBar).toBe(55);
    const practice = (plan: typeof solid) => plan.sessions.filter((s) => s.role === "practice").length;
    const reviews = (plan: typeof solid) => plan.sessions.filter((s) => s.role === "review").length;
    expect(practice(peak)).toBeGreaterThan(practice(solid));
    expect(practice(pass)).toBeLessThanOrEqual(practice(solid));
    expect(reviews(pass)).toBeLessThan(reviews(solid));
    expect(peak.summary).toMatch(/zirve/);
    expect(pass.summary).toMatch(/baraj/);
    expect(solid.summary).not.toMatch(/zirve|baraj/);
  });

  it("estimates higher load for weak/self-hard topics", () => {
    const weak = estimateTopicMinutes({
      id: "1",
      title: "A",
      pageNumbers: [1, 2, 3],
      measuredLevel: "weak",
      selfHard: true,
    });
    const solid = estimateTopicMinutes({
      id: "2",
      title: "B",
      pageNumbers: [1, 2, 3],
      measuredLevel: "solid",
    });
    expect(weak).toBeGreaterThan(solid);
  });
});
