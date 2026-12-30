// @vitest-environment jsdom
import { afterEach, expect, it, vi } from "vitest";
import { act, cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { buildExamScheduleV2, redistributeRemainingSchedule, scheduleSessionsToNodeDrafts, type ScheduleSession } from "@/lib/learning/exam-schedule-v2";
import { fitStudySlots, studyAvailabilitySchema, type StudyAvailability } from "@/lib/learning/study-availability";
import { buildDailyPlanItems } from "@/lib/adaptive/daily-planner";
import { lastDaySteps, availableReviewBudgets, REVIEW_BUDGETS } from "@/lib/learning/last-day-review";
import { PrepExpressCard } from "@/components/parity/prep-express-card";
import { ExamPrepSettingsPanel } from "@/components/parity/exam-prep-settings-panel";
import { expressWindow } from "@/lib/learning/express-mode";
import { istanbulDay } from "@/lib/istanbul-day";

vi.mock("next/navigation", () => ({ useRouter: () => ({ refresh: vi.fn() }) }));
afterEach(() => { cleanup(); localStorage.clear(); vi.unstubAllGlobals(); });

const availability: StudyAvailability = {
  weekendMinutes: 60,
  windows: Array.from({ length: 7 }, (_, i) => i === 2
    ? { start: "10:00", end: "10:20" }
    : { start: "17:00", end: "21:00" }),
};
const input = {
  fromDate: new Date("2026-12-14T10:00:00+03:00"),
  studyDays: [1, 2, 3, 4, 5, 6],
  daysToExam: 7,
  dailyMinutes: 30,
  topics: [{ id: "t", title: "Kuvvet" }, {id: "u", title: "Hareket"}],
  availability,
};
const daily = {
  userId: "u", examPrepId: "p", masterPlanVersion: 1,
  reviewItems: [{ title: "Madde", topicKey: "m" }], weakTopics: [{ topicKey: "a", title: "Asitler" }],
  dailyMinutesCap: 30,
};

it("K040 · hafta içi 30, cumartesi 60, çarşamba akşamı kapalı ve pazar tatil", () => {
  const result = buildExamScheduleV2(input);
  expect(result.slots?.map(s => s.minutes)).toEqual([30,30,20,30,30,60]);
  expect(result.availableMinutes).toBe(200);
  const drafts = scheduleSessionsToNodeDrafts(result.sessions);
  for (const slot of result.slots!) {
    const day = drafts.filter(d => !d.meta.outsideWindow && d.meta.calendarDate === slot.date);
    expect(day.reduce((sum, d) => sum + d.meta.durationMinutes, 0)).toBeLessThanOrEqual(slot.minutes);
    expect(day.every(d => d.meta.startTime && d.meta.startTime >= (slot.minutes === 20 ? "10:00" : "17:00"))).toBe(true);
    if (slot.minutes === 20) expect(day.every(d => d.meta.startTime! < "10:20")).toBe(true);
  }
  expect(buildDailyPlanItems({ ...daily, schedule: result, planDate: "2026-12-20" }).items).toEqual([]);
  const fullWeekend = buildDailyPlanItems({ ...daily, schedule: result, planDate: "2026-12-19",
    reviewItems: [{title:"Kuvvet",topicKey:"k",minutes:46}] });
  expect(fullWeekend.estimatedMinutes).toBeGreaterThanOrEqual(46);
  expect(fullWeekend.estimatedMinutes).toBeLessThanOrEqual(60);
});

it("K040 · iki gün kaçırıp yorgun olduğunda yalnız kalan işi boş saatlere taşır, ilk dersi korur", () => {
  const previous = buildExamScheduleV2(input);
  const first = previous.sessions[0]!;
  const rebuilt = redistributeRemainingSchedule({
    ...input, previous, completed: [first], fromDate: new Date("2026-12-16T10:15:00+03:00"),
    availability: { ...availability, lightDay: {date: "2026-12-16", minutes: 5} }, daysToExam: 5,
  });
  expect(rebuilt.sessions[0]).toBe(first);
  expect(rebuilt.slots?.map(slot => slot.minutes)).toEqual([5,30,30,60]);
  expect(rebuilt.sessions.slice(1).every(s => s.outsideWindow || s.calendarDate >= "2026-12-16")).toBe(true);
  expect(rebuilt.sessions.some(s => !s.outsideWindow && s.role === "learn" && s.calendarDate > "2026-12-16")).toBe(true);
  expect(buildDailyPlanItems({ ...daily, schedule: rebuilt, planDate: "2026-12-16" })).toMatchObject({
    estimatedMinutes: 3, items: [{ reasonCode: "LOW_MASTERY", minutes: 3 }],
  });
  const again = redistributeRemainingSchedule({
    ...input, previous: rebuilt, availability: undefined, completed: [first], fromDate: new Date("2026-12-17T10:00:00+03:00"), daysToExam: 3,
  });
  expect(again.slots?.map(slot => slot.minutes)).toEqual([30,30,60]);
});

it("4.10 · 15 dakikalık dersi 5 dakikaya sıkıştırmaz, sonraki 30 dakikalık aralığa yazar", () => {
  const session = { dayIndex: 1, calendarDate: "2026-12-16", topicId:"t", kind:"lesson", role:"learn", durationMinutes:15 } as ScheduleSession;
  expect(fitStudySlots([session], [
    {date:"2026-12-16",minutes:5,start:615},{date:"2026-12-17",minutes:30,start:1020},
  ])).toBe(0);
  expect(scheduleSessionsToNodeDrafts([session])[0].meta).toMatchObject({calendarDate:"2026-12-17", startTime:"17:00",durationMinutes:15});
});

it("K040 · kalan tek gün kapalıysa yeni görev dayatmaz ve sığmayan iş sayısını bildirir", () => {
  const result = buildExamScheduleV2({ ...input, fromDate: new Date("2026-12-20T10:00:00+03:00"), daysToExam: 1 });
  expect(result.availableMinutes).toBe(0);
  expect(result.fits).toBe(false);
  expect(result.unscheduledCount).toBe(result.sessions.length);
  expect(result.summary).toContain("sığmadı");
  expect(studyAvailabilitySchema.safeParse({ ...availability, windows:availability.windows.slice(0,6) }).success).toBe(false);
  expect(studyAvailabilitySchema.safeParse({ ...availability, windows:availability.windows.map(() => ({start:"18:00",end:"10:00"})) }).success).toBe(false);
});

it("K040 · ayarlarda dinlenme günü, boş saat ve yalnız bugünün yorgunluğu aynı istekte yenilenir", async () => {
  const post = vi.fn<(url: string, init: RequestInit) => Promise<Response>>().mockResolvedValue(Response.json({ok:true,rebuilt:true}));
  vi.stubGlobal("fetch", post);
  render(<ExamPrepSettingsPanel prepId="p" initial={{
    examDate:"2027-10-11", dailyMinutes:30, studyDays:[1,2,3,4,5,6,7], preferences:{},
    hardTopics:[], topicOptions:[], scheduleFits:true, optionsIfTight:[],
  }} />);
  fireEvent.click(screen.getByText("Sınav tarihi · tercihler"));
  fireEvent.click(screen.getByText("Paz"));
  fireEvent.click(screen.getByText("Hafta sonunu ve boş saatlerimi ayarla"));
  fireEvent.change(screen.getByLabelText(/Hafta içi 30 dk/), { target:{value:"60"} });
  fireEvent.change(screen.getByLabelText("Çar başlangıç"), { target:{value:"10:00"} });
  fireEvent.change(screen.getByLabelText("Çar bitiş"), { target:{value:"10:20"} });
  fireEvent.change(screen.getByLabelText("Bugün yorgunum"), { target:{value:"5"} });
  fireEvent.click(screen.getByText("Kaydet ve kalan planı yenile"));
  await waitFor(() => expect(post).toHaveBeenCalledTimes(1));
  const body = JSON.parse(String(post.mock.calls[0]![1].body));
  expect(body).toMatchObject({rebuildSchedule:true, studyDays:[1,2,3,4,5,6],
    availability:{weekendMinutes:60,lightDay:{date:istanbulDay(),minutes:5}}});
  expect(body.availability.windows[2]).toEqual({start:"10:00",end:"10:20"});
});

const review = {
  weak:["Kuvvet","Hareket","Yay"], due:4, examDate:"2027-01-01",
  startsAt:Date.parse("2027-01-01T10:00:00+03:00"), checkedAt:Date.parse("2026-12-31T11:00:00+03:00"),
};
it("K034 · 25 saatte kapalı, 23 saatte üç süre, 29 dakika kalınca yalnız 10 dakika", () => {
  const prefs = {examTime:"10:00"};
  expect(expressWindow(review.examDate,new Date(review.checkedAt - 7_200_000),prefs)).toBeNull();
  expect(expressWindow(review.examDate,new Date(review.checkedAt),prefs)).toBeTruthy();
  expect(availableReviewBudgets(review,review.checkedAt)).toEqual([10,30,60]);
  expect(availableReviewBudgets(review,review.startsAt - 29*60_000)).toEqual([10]);
  expect(availableReviewBudgets(review,review.startsAt - 9*60_000)).toEqual([]);
  for (const minutes of REVIEW_BUDGETS) {
    const steps = lastDaySteps("p", review, minutes);
    expect(steps.reduce((sum, s) => sum+s.minutes,0)).toBe(minutes);
    expect(steps[0].label).toContain("Kuvvet");
    expect(steps.every(s => s.minutes > 0 && s.href?.startsWith("/deneme-sinavlari/p/"))).toBe(true);
    expect(steps.map(s => s.href?.split("/p/")[1])).toEqual(["tekrar?hedef=1","tekrar","sinav-sabahi",minutes === 10 ? "podcast?length=ozet" : "podcast"]);
    expect(lastDaySteps("p",{...review,due:0,weak:[]},minutes).reduce((sum, s) => sum+s.minutes,0)).toBe(minutes);
  }
});

it("K034 · süre seçimi üretim başlatmaz, gizleme tercihi yalnız ilgili sınava bağlanır", () => {
  const post = vi.fn();
  vi.stubGlobal("fetch",post);
  const mount = (id:string) => render(<PrepExpressCard prepId={id} active={false} days={1} examDay={false} review={review} />);
  const panel = mount("p");
  fireEvent.click(screen.getByText("10 dk"));
  expect(screen.getByText(/Özet podcast/).getAttribute("href")).toBe("/deneme-sinavlari/p/podcast?length=ozet");
  fireEvent.click(screen.getByText("60 dk"));
  expect(screen.getByText(/Kuvvet, Hareket, Yay/)).toBeTruthy();
  fireEvent.click(screen.getByText("Bu sınav için öneriyi gizle"));
  panel.unmount();
  mount("p");
  expect(screen.queryByText("30 dk")).toBeNull();
  mount("other");
  expect(screen.getByText("30 dk")).toBeTruthy();
  expect(post).not.toHaveBeenCalled();
});

it("K040 · kayıttan dönünce ikinci yenileme biten işi çoğaltmaz, yorgunluk yalnız o güne uygulanır", () => {
  const original = buildExamScheduleV2(input);
  const first = original.sessions[0]!;
  const settings = {
    ...input, fromDate: new Date("2026-12-16T10:15:00+03:00"), daysToExam: 5, completed: [first],
    availability: { ...availability, lightDay: { date: "2026-12-16", minutes: 5 as const } },
  };
  const saved = JSON.stringify(redistributeRemainingSchedule({ ...settings, previous: original }));
  const refreshed = redistributeRemainingSchedule({ ...settings, previous: JSON.parse(saved) });
  expect(refreshed.sessions.filter(s => s.calendarDate === first.calendarDate)).toEqual([first]);
  expect(refreshed.slots?.map(slot => slot.minutes)).toEqual([5, 30, 30, 60]);
  for (const slot of refreshed.slots!) {
    const day = refreshed.sessions.filter(s => !s.outsideWindow && s.calendarDate === slot.date);
    expect(day.reduce((sum, s) => sum + s.durationMinutes, 0)).toBeLessThanOrEqual(slot.minutes);
  }
  const latest = JSON.stringify(refreshed);
  const readDay = (planDate: string) => buildDailyPlanItems({ ...daily, planDate, schedule: JSON.parse(latest) });
  expect(readDay("2026-12-16").estimatedMinutes).toBeLessThanOrEqual(5);
  expect(readDay("2026-12-17").estimatedMinutes).toBeGreaterThan(5);
  expect(readDay("2026-12-20").items).toEqual([]);
});

it("K034 · açık kalan kartta geçersiz süreler ve sınav başlayınca kart kendiliğinden kalkar", () => {
  vi.useFakeTimers({ toFake: ["Date", "setInterval", "clearInterval"] });
  vi.setSystemTime(review.checkedAt);
  try {
    const cardAt = (now: number) => {
      const window = expressWindow(review.examDate, new Date(now), { examTime: "10:00" });
      return window && <PrepExpressCard prepId="p" active={false} {...window} review={{ ...review, checkedAt: now }} />;
    };
    const tickAt = (now: number) => {
      vi.setSystemTime(now - 1000);
      act(() => { vi.advanceTimersByTime(1000); });
    };
    const view = render(cardAt(review.checkedAt - 7_200_000));
    expect(screen.queryByTestId("prep-express-card")).toBeNull();
    view.rerender(cardAt(review.checkedAt));
    for (const minutes of REVIEW_BUDGETS) {
      fireEvent.click(screen.getByText(minutes + " dk"));
      const steps = screen.getAllByRole("listitem");
      expect(steps).toHaveLength(4);
      expect(steps.reduce((sum, step) => sum + Number.parseInt(step.textContent!, 10), 0)).toBe(minutes);
    }
    tickAt(review.startsAt - 29 * 60_000);
    expect(screen.queryByText("60 dk")).toBeNull();
    expect(screen.queryByText("30 dk")).toBeNull();
    expect(screen.queryByRole("list")).toBeNull();
    fireEvent.click(screen.getByText("10 dk"));
    expect(screen.getByRole("list")).toBeTruthy();
    tickAt(review.startsAt - 9 * 60_000);
    expect(screen.queryByRole("list")).toBeNull();
    expect(screen.queryByText("10 dk")).toBeNull();
    tickAt(review.startsAt);
    expect(screen.queryByTestId("prep-express-card")).toBeNull();
    view.unmount();
  } finally {
    vi.useRealTimers();
  }
});

it.each(REVIEW_BUDGETS)("K034 · %i dakikada ses payı uzun metne de yeter, öneri bütçeyi aşmaz", minutes => {
  const steps = lastDaySteps("p", review, minutes);
  const audio = steps.at(-1)!;
  // Mevcut format tavanları ve ölçülmüş sözcük/dakika. Yuvarlayarak süre kaybetme.
  expect(audio.minutes * 60).toBeGreaterThanOrEqual(minutes === 10 ? 105 * 60 / 95 : 880 * 60 / 88);
  expect(steps.reduce((sum, step) => sum + step.minutes, 0)).toBe(minutes);
  expect(steps.every(step => step.minutes > 0)).toBe(true);
  expect(steps.map(step => step.label.split(" · ")[0])).toEqual(["Eksiklerini tamamla",
    "Günü gelenleri hatırla", "Önemli formüller ve tuzaklar", minutes === 10 ? "Özet podcast" : "Diyalog podcast"]);
});
