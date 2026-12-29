// @vitest-environment jsdom
import { afterEach, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { VoiceDeckOffer } from "@/components/chat/realtime/voice-deck-offer";
import { FlashcardLibrary } from "@/components/learning/flashcard-deck";
import { MobileHome } from "@/components/mobile/mobile-home";
import { buildDailyPlanItems } from "@/lib/adaptive/daily-planner";
import { CREDIT_COSTS } from "@/lib/credits/config";
import { addDays } from "@/lib/istanbul-day";
import type { ScheduleBuildResult, ScheduleSession } from "@/lib/learning/exam-schedule-v2";
import { loadHomeCockpit } from "@/lib/learning/home-cockpit";
import { fitStudySlots } from "@/lib/learning/study-availability";
import { homePrepsFromCockpit } from "@/lib/mobile/home";
import { readDayChoice, studyDay } from "@/lib/mobile/study-day";
import { useTeacherDeck } from "@/lib/tutor/use-teacher-deck";
import { makeFakeDb } from "./helpers/fake-supabase";

vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: vi.fn() }),
  usePathname: () => "/ogretmen",
}));

afterEach(() => {
  cleanup();
  localStorage.clear();
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
  vi.useRealTimers();
});

// Sunucu yanıtı örnektir. Veritabanı kaydı ve kredi hareketi merkezi-kredi-sql testinde sınanır.
function LessonDeck() {
  const { state, start } = useTeacherDeck();
  if (state?.status === "ready") {
    const { setId, topic, cards } = state.deck;
    return <FlashcardLibrary decks={[{
      id: setId, title: topic, cards: cards.map((card, i) => ({ ...card, id: String(i) })),
    }]} />;
  }
  return <VoiceDeckOffer
    request={{
      operationId: "one-turn", message: "Anlamadım, bir de beş kart hazırla.",
      history: [{ role: "user", text: "Üslü sayıları anlat." }],
    }}
    onDecision={input => { if (input) void start(input); }}
  />;
}

it("K015 · onaydan önce istek yok, çift dokunuştan sonra beş kart tek çağrıyla çalışılır", async () => {
  const cards = [1, 2, 3, 4, 5].map(n => ({
    front: "İkinin " + n + ". kuvveti kaçtır?", back: String(2 ** n),
  }));
  const send = vi.fn().mockResolvedValue(Response.json({
    kind: "flashcards", topic: "Üslü sayılar", setId: "set", credits: CREDIT_COSTS.flashcards, cards,
  }));
  vi.stubGlobal("fetch", send);
  render(<LessonDeck />);
  const approve = screen.getByRole("button", { name: /5 kart hazırla/ });
  expect(send).not.toHaveBeenCalled();
  fireEvent.click(approve);
  fireEvent.click(approve);
  await screen.findByText("1 / 5");
  expect(send.mock.calls[0][0]).toBe("/api/tutor/study-deck");
  expect(JSON.parse(send.mock.calls[0][1].body)).toMatchObject({
    operationId: "one-turn", approvedCredits: CREDIT_COSTS.flashcards, message: "beş kart hazırla.",
  });
  for (const [n, card] of cards.entries()) {
    expect(screen.getByText((n + 1) + " / 5")).toBeTruthy();
    const front = screen.getByRole("button", { name: "Kartı cevaba çevir" });
    expect(front.querySelector('[aria-hidden="false"]')?.textContent).toContain(card.front);
    fireEvent.click(front);
    const back = screen.getByRole("button", { name: "Kartı soruya çevir" });
    expect(back.querySelector('[aria-hidden="false"]')?.textContent).toContain(card.back);
    fireEvent.click(screen.getByRole("button", { name: "Hatırladım" }));
  }
  expect(screen.getByText(/Hatırladım: 5/)).toBeTruthy();
  expect(send).toHaveBeenCalledTimes(1);
});

function student() {
  vi.stubEnv("MOBILE_GUEST_LESSON", "on");
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(new Date("2026-12-28T23:59:30+03:00"));
  const preps = ["Fen", "Dil"].map((id, i) => ({
    id, user_id: "student", created_at: "2026-12-27", title: id, exam_type: id,
    exam_date: i === 0 ? "2027-01-02" : "2027-01-08", learning_tracking: null,
  }));
  const nodes = preps.flatMap(({ id }) => [1, 2, 3].map(i => ({
    id: id + i, exam_prep_id: id, status: "ready", kind: "lesson", title: id + " " + i,
    sort_order: i, session_meta: { topicTitle: id + " " + i, activityMinutes: 10 },
  })));
  const { client, reservations } = makeFakeDb({
    exam_preps: preps, exam_prep_nodes: nodes, exam_prep_topics: [],
  });
  const load = async () => homePrepsFromCockpit(await loadHomeCockpit(client, "student"), "Fen");
  const home = async () => render(
    <MobileHome dayScope="student" preps={await load()} lastPrepId="Fen" characterName="Bilge" />,
  );
  const setGap = () => client.from("exam_preps").update({
    learning_tracking: {
      version: 1, measuredTopicCount: 1, openMisconceptions: 1, updatedAt: new Date().toISOString(), topicMasteryPct: 20,
    },
  }).eq("id", "Dil");
  const finish = (href: string) => client.from("exam_prep_nodes").update({ status: "done" }).eq("id", href.split("/").at(-1));
  return { load, home, setGap, finish, reservations };
}

const startHref = () => screen.getByRole("link", { name: "Çalışmaya başla" }).getAttribute("href")!;
const planButton = () => screen.getByRole("button", { name: "Bugünkü planımı gör" });
const savedDay = () => localStorage.getItem("cp.study-day.1.student")!;

it("K018 · aynı hesapta İstanbul gece yarısından sonra dünkü eksik öne çıkar, bitince öneri değişir", async () => {
  const { home, setGap, finish } = student();
  await home();
  expect(startHref()).toContain("Fen1");
  expect(planButton()).toBeTruthy();
  cleanup();
  await setGap();
  vi.setSystemTime(new Date("2026-12-29T00:00:10+03:00"));
  await home();
  const first = startHref();
  expect(first).toContain("Dil1");
  expect(planButton()).toBeTruthy();
  expect(JSON.parse(savedDay()).day).toBe("2026-12-29");
  cleanup();
  await finish(first);
  await home();
  expect(startHref()).not.toBe(first);
  fireEvent.click(planButton());
  expect(screen.getByRole("img", { name: "Bugünkü plan yüzde 25" })).toBeTruthy();
});

it("K019 · 60→20 dakika, altı kayıtlı görev üç ayrı günde ve derse ücretsiz geçiş", async () => {
  const { home, load, finish, setGap, reservations } = student();
  const request = vi.fn();
  vi.stubGlobal("fetch", request);
  await home();
  fireEvent.click(planButton());
  const slider = screen.getByRole("slider");
  fireEvent.change(slider, { target: { value: "60" } });
  expect(JSON.parse(savedDay()).order).toHaveLength(6);
  await setGap();
  fireEvent.change(slider, { target: { value: "20" } });
  cleanup();

  const selected = new Set<string>();
  for (const day of ["2026-12-28", "2026-12-29", "2026-12-30"]) {
    vi.setSystemTime(new Date(day + "T23:59:35+03:00"));
    await home();
    const current = studyDay(await load(), readDayChoice(savedDay(), day));
    expect(current.active).toHaveLength(2);
    expect(current.used).toBe(20);
    for (const { step } of current.active) {
      expect(selected.has(step.href)).toBe(false);
      selected.add(step.href);
    }
    if (day === "2026-12-28") {
      expect(startHref()).toContain("Fen1");
      fireEvent.click(screen.getByRole("button", { name: /11 gün/ }));
      expect(startHref()).toContain("Dil1");
    } else {
      expect(startHref()).toContain("/Dil/");
    }
    cleanup();
    for (const { step } of current.active) await finish(step.href);
  }
  expect(selected.size).toBe(6);
  expect(reservations()).toHaveLength(0);
  expect(request).not.toHaveBeenCalled();
});

it("4.10 · beş dakikada kısa tekrar kalır, 15 dakikalık ders ertesi günün ilk uygun aralığına taşınır", () => {
  const today = "2026-12-31";
  const tomorrow = addDays(today, 1);
  const slots = [{ date: today, minutes: 5, start: 615 }, { date: tomorrow, minutes: 30, start: 1020 }];
  const sessions: ScheduleSession[] = [{
    dayIndex: 1, calendarDate: today, topicId: "t", topicTitle: "Asitler", kind: "lesson", role: "learn",
    durationMinutes: 15, objective: "Asitler", sourcePages: [], sortOrder: 1, practiceVariant: null, sourceLabel: null,
  }];
  expect(fitStudySlots(sessions, slots)).toBe(0);
  expect(sessions[0]).toMatchObject({ calendarDate: tomorrow, durationMinutes: 15, startTime: "17:00" });
  const schedule: ScheduleBuildResult = {
    slots, sessions, availableMinutes: 35, requiredMinutes: 15, fits: true, cutTopicIds: [], optionsIfTight: [],
    orderedTopicIds: ["t"], studyDayDates: [today, tomorrow], summary: "",
  };
  const daily = {
    userId: "student", examPrepId: "p", planDate: today, masterPlanVersion: 1,
    reviewItems: [{ title: "Asitler", topicKey: "a", minutes: 3 }], weakTopics: [], dailyMinutesCap: 30, schedule,
  };
  const current = buildDailyPlanItems(daily);
  expect(current.estimatedMinutes).toBe(3);
  expect(current.items).toEqual([expect.objectContaining({ kind: "review", minutes: 3 })]);
  const next = buildDailyPlanItems({ ...daily, planDate: tomorrow, reviewItems: [] });
  expect(next.items).toEqual([expect.objectContaining({ kind: "learn", minutes: 15 })]);
});
