// @vitest-environment jsdom
import { readFileSync } from "node:fs";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";

const mocks = vi.hoisted(() => ({ guard: vi.fn(), award: vi.fn() }));
vi.mock("server-only", () => ({}));
vi.mock("@/lib/api/guards", () => ({
  withUser: mocks.guard,
  errorResponse: (status: number, code: string) => Response.json({ error: code, code }, { status }),
}));
vi.mock("@/lib/stars/award", () => ({ awardStars: mocks.award }));

import { DAILY_QUEST_COPY, DAILY_QUEST_STARS, buildDailyQuest, dailyQuestRef } from "@/lib/gamification/daily-quest";
import { loadDailyQuest } from "@/lib/gamification/load-daily-quest";
import { GET, POST } from "@/app/api/gunluk-gorev/route";
import { DailyQuestCard } from "@/components/parity/daily-quest-card";
import { STARS_CHANGED_EVENT } from "@/lib/stars/events";
import { STAR_RULES } from "@/lib/stars/rules";
import { celebrationFor } from "@/lib/stars/celebration";

/**
 * Günlük görevler ve seri ateşi (5 Aralık 2026, ürün sahibinin kararları: "günlük görev + seri ateşi", ödül "XP ve seri,
 * kredi yok", "XP yalnız öğrenmeye"). Üç görev öğrencinin bugünkü yıldız kayıtlarından ve günü gelen tekrarından okunur;
 * üçü bitince "Ödülü al" +20 yıldız, günde bir kez. Alev bugün çalışılmadıysa sönük, günün ilk etkinliğinde bir kez yanar.
 */

const USER = "11111111-1111-4111-8111-111111111111";
const PREP_A = "22222222-2222-4222-8222-222222222222";
const PREP_B = "33333333-3333-4333-8333-333333333333";
const DAY = "2026-12-05";
const NOW = new Date("2026-12-05T09:00:00Z");

describe("görevlerin kararı", () => {
  const base = { events: [], starsToday: 0, dueReviews: 0, duePrepId: null, day: DAY };

  it("boş gün: üç görev, hiçbiri bitmedi; tekrar yoksa ikinci görev 'Öğretmenle konuş'", () => {
    const quest = buildDailyQuest(base);
    expect(quest.tasks.map((task) => task.id)).toEqual(["activity", "chat", "goal"]);
    expect(quest.doneCount).toBe(0);
    expect(quest.allDone).toBe(false);
    expect(quest.claimed).toBe(false);
    expect(quest.reward).toBe(DAILY_QUEST_STARS);
    expect(quest.tasks[2]!.progress).toBe("0 / 50");
  });

  it("günü gelen tekrar varsa ikinci görev tekrar; bağlantı en çok bekleyen hazırlığın tekrarı", () => {
    const quest = buildDailyQuest({ ...base, dueReviews: 4, duePrepId: PREP_A });
    expect(quest.tasks[1]).toMatchObject({ id: "review", done: false, href: `/deneme-sinavlari/${PREP_A}/tekrar`, hint: "4 soru seni bekliyor" });
  });

  it("etkinlik yalnız ders/test/video bitişinden; soru bildirimi, ikiz soru ve tekrar bonusu sayılmaz", () => {
    for (const ref of ["attempt:x", "review:node:2026-12-05", "video:v"]) {
      expect(buildDailyQuest({ ...base, events: [{ source: "prep", ref }] }).tasks[0]!.done, ref).toBe(true);
    }
    for (const ref of ["report:r", "twin:a:1", "review-day:p:2026-12-05"]) {
      expect(buildDailyQuest({ ...base, events: [{ source: "prep", ref }] }).tasks[0]!.done, ref).toBe(false);
    }
  });

  it("tekrar bitince (tekrar bonusu) görev tamam; sohbet yıldızı 'Öğretmenle konuş'u bitirir", () => {
    const review = buildDailyQuest({ ...base, events: [{ source: "prep", ref: `review-day:${PREP_A}:${DAY}` }] });
    expect(review.tasks[1]).toMatchObject({ id: "review", done: true });
    const chat = buildDailyQuest({ ...base, events: [{ source: "chat", ref: `chat:${DAY}` }] });
    expect(chat.tasks[1]).toMatchObject({ id: "chat", done: true });
  });

  it("hedef 50 yıldızla ya da hedef bonusuyla biter; üçü bitince ödül hazır, alınınca 'alındı'", () => {
    const events = [
      { source: "prep", ref: "attempt:x" },
      { source: "chat", ref: `chat:${DAY}` },
      { source: "daily_goal", ref: DAY },
    ];
    const done = buildDailyQuest({ ...base, events, starsToday: 40 });
    expect(done.allDone).toBe(true);
    expect(done.claimed).toBe(false);
    expect(buildDailyQuest({ ...base, events: events.slice(0, 2), starsToday: 55 }).allDone).toBe(true);
    const claimed = buildDailyQuest({ ...base, events: [...events, { source: "daily_goal", ref: dailyQuestRef(DAY) }], starsToday: 60 });
    expect(claimed.claimed).toBe(true);
    // Görev ödülü hedef bonusuyla karışmaz: ödül anahtarı ayrı.
    expect(dailyQuestRef(DAY)).toBe(`quest:${DAY}`);
  });
});

/* ---------- Sunucu ---------- */

type Row = Record<string, unknown>;
function fakeService(tables: Record<string, Row[]>, options: { failEvents?: boolean } = {}) {
  const from = (name: string) => {
    const filters: ((row: Row) => boolean)[] = [];
    let max = Infinity;
    const data = () => (tables[name] ?? []).filter((row) => filters.every((filter) => filter(row))).slice(0, max);
    const builder: Record<string, unknown> = {
      select: () => builder,
      eq: (col: string, value: unknown) => {
        filters.push((row) => row[col] === value);
        return builder;
      },
      lte: (col: string, value: string) => {
        filters.push((row) => String(row[col]) <= value);
        return builder;
      },
      in: (col: string, values: unknown[]) => {
        filters.push((row) => values.includes(row[col]));
        return builder;
      },
      limit: (count: number) => {
        max = count;
        return builder;
      },
      then: (resolve: (value: unknown) => void, reject: (error: unknown) => void) =>
        Promise.resolve()
          .then(() =>
            name === "star_events" && options.failEvents ? { data: null, error: { message: "down" } } : { data: data(), error: null },
          )
          .then(resolve, reject),
    };
    return builder;
  };
  return { from } as never;
}

const star = (source: string, ref: string, amount: number, day = DAY): Row => ({ user_id: USER, source, ref, amount, day });
const due = (prep: string, overrides: Row = {}): Row => ({ user_id: USER, exam_prep_id: prep, status: "active", due_on: DAY, ...overrides });

describe("görev verisi", () => {
  it("bugünkü yıldız (bonuslar hariç), sınavı geçmemiş hazırlıkların günü gelen tekrarı, en çok bekleyen hazırlık", async () => {
    const service = fakeService({
      star_events: [star("prep", "attempt:a", 30), star("daily_goal", DAY, 25), star("prep", "attempt:old", 40, "2026-12-04"), star("chat", `chat:${DAY}`, 15)],
      exam_preps: [
        { id: PREP_A, user_id: USER, exam_date: "2027-01-01" },
        { id: PREP_B, user_id: USER, exam_date: null },
        { id: "44444444-4444-4444-8444-444444444444", user_id: USER, exam_date: "2026-11-01" },
      ],
      exam_prep_review_items: [
        due(PREP_B),
        due(PREP_B),
        due(PREP_A),
        due(PREP_A, { due_on: "2026-12-09" }),
        due("44444444-4444-4444-8444-444444444444"),
        due(PREP_A, { user_id: "99999999-9999-4999-8999-999999999999" }),
      ],
    });
    const quest = (await loadDailyQuest(service, USER, NOW))!;
    expect(quest.tasks[2]!.progress).toBe("45 / 50");
    expect(quest.tasks[1]).toMatchObject({ id: "review", hint: "3 soru seni bekliyor", href: `/deneme-sinavlari/${PREP_B}/tekrar` });
    expect(quest.tasks[0]!.done).toBe(true);
    // Hedef bonusu yazılmış: görev tamam (bugün 45 olsa da).
    expect(quest.tasks[2]!.done).toBe(true);
  });

  it("yıldızlar okunamazsa null (kart çizilmez)", async () => {
    expect(await loadDailyQuest(fakeService({}, { failEvents: true }), USER, NOW)).toBeNull();
  });
});

describe("uç: GET ve POST /api/gunluk-gorev", () => {
  beforeEach(() => {
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(NOW);
    mocks.award.mockReset();
  });
  afterEach(() => vi.useRealTimers());

  const arrange = (rows: Row[]) =>
    mocks.guard.mockResolvedValue({ ok: true, ctx: { userId: USER, service: fakeService({ star_events: rows, exam_preps: [], exam_prep_review_items: [] }) } });
  const allDone = [star("prep", "attempt:a", 30), star("chat", `chat:${DAY}`, 15), star("daily_goal", DAY, 25)];

  it("GET bugünkü görevleri verir, önbellek yok", async () => {
    arrange([]);
    const res = await GET(new Request("http://localhost/api/gunluk-gorev"));
    expect(res.status).toBe(200);
    expect(res.headers.get("cache-control")).toBe("no-store");
    expect(((await res.json()) as { quest: { doneCount: number } }).quest.doneCount).toBe(0);
  });

  it("görevler bitmeden ödül yok (409); bitince günde bir +20 (kaynak daily_goal, anahtar quest:gün)", async () => {
    arrange([star("prep", "attempt:a", 30)]);
    expect((await POST(new Request("http://localhost/api/gunluk-gorev", { method: "POST" }))).status).toBe(409);
    expect(mocks.award).not.toHaveBeenCalled();

    arrange(allDone);
    mocks.award.mockResolvedValue(DAILY_QUEST_STARS);
    const res = await POST(new Request("http://localhost/api/gunluk-gorev", { method: "POST" }));
    expect(res.status).toBe(200);
    expect(await res.json()).toMatchObject({ stars: DAILY_QUEST_STARS, quest: { claimed: true } });
    expect(mocks.award).toHaveBeenCalledWith(expect.anything(), { userId: USER, source: "daily_goal", ref: `quest:${DAY}`, amount: DAILY_QUEST_STARS });
  });

  it("alınmış ödül yeniden yazılmaz; yazım düşerse 503", async () => {
    arrange([...allDone, star("daily_goal", `quest:${DAY}`, 20)]);
    const again = await POST(new Request("http://localhost/api/gunluk-gorev", { method: "POST" }));
    expect(await again.json()).toMatchObject({ stars: 0, quest: { claimed: true } });
    expect(mocks.award).not.toHaveBeenCalled();

    arrange(allDone);
    mocks.award.mockResolvedValue(0);
    expect((await POST(new Request("http://localhost/api/gunluk-gorev", { method: "POST" }))).status).toBe(503);
  });

  it("oturumsuz istek koruyucudan döner", async () => {
    mocks.guard.mockResolvedValue({ ok: false, response: Response.json({ error: "unauthorized" }, { status: 401 }) });
    expect((await GET(new Request("http://localhost/api/gunluk-gorev"))).status).toBe(401);
  });
});

/* ---------- Kart ---------- */

describe("görev kartı", () => {
  afterEach(() => {
    cleanup();
    vi.unstubAllGlobals();
  });

  const questJson = (overrides: Record<string, unknown> = {}) => ({
    ...buildDailyQuest({ events: [{ source: "prep", ref: "attempt:a" }], starsToday: 30, dueReviews: 2, duePrepId: PREP_A, day: DAY }),
    ...overrides,
  });

  it("üç görev, biten işaretli, bitmeyenin bağlantısı; ödül bitmeden düğme yok", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => new Response(JSON.stringify({ quest: questJson() }), { status: 200 })));
    await act(async () => {
      render(<DailyQuestCard />);
    });
    expect(screen.getByRole("heading", { name: DAILY_QUEST_COPY.title })).toBeTruthy();
    expect(screen.getByText("1 / 3")).toBeTruthy();
    expect(screen.getByRole("link", { name: "Tekrara git" }).getAttribute("href")).toBe(`/deneme-sinavlari/${PREP_A}/tekrar`);
    expect(screen.queryByRole("link", { name: "Yoluna git" })).toBeNull();
    expect(screen.queryByRole("button", { name: /Ödülü al/ })).toBeNull();
    expect(screen.getByText(/2 görev kaldı/)).toBeTruthy();
  });

  it("üçü bitince 'Ödülü al'; alınca yıldız olayı ve 'tamam' satırı", async () => {
    const done = questJson({ tasks: questJson().tasks.map((task) => ({ ...task, done: true })), doneCount: 3, allDone: true });
    const fetchMock = vi.fn(async (_url: string, init?: RequestInit) =>
      init?.method === "POST"
        ? new Response(JSON.stringify({ quest: { ...done, claimed: true }, stars: DAILY_QUEST_STARS }), { status: 200 })
        : new Response(JSON.stringify({ quest: done }), { status: 200 }),
    );
    vi.stubGlobal("fetch", fetchMock);
    const earned = vi.fn();
    window.addEventListener(STARS_CHANGED_EVENT, earned);
    await act(async () => {
      render(<DailyQuestCard />);
    });
    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: DAILY_QUEST_COPY.claim(DAILY_QUEST_STARS) }));
    });
    expect(earned).toHaveBeenCalledTimes(1);
    expect((earned.mock.calls[0]![0] as CustomEvent).detail).toEqual({ earned: DAILY_QUEST_STARS, todayEarned: 0 });
    expect(screen.getByText(new RegExp(DAILY_QUEST_COPY.claimed))).toBeTruthy();
    window.removeEventListener(STARS_CHANGED_EVENT, earned);
  });

  it("veri okunamazsa kart çizilmez", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => new Response("{}", { status: 503 })));
    let container!: HTMLElement;
    await act(async () => {
      ({ container } = render(<DailyQuestCard />));
    });
    expect(container.textContent).toBe("");
  });
});

/* ---------- Seri ateşi ve bağlantılar ---------- */

describe("seri ateşi ve yerleşim", () => {
  it("seri ucu bugünkü çalışmayı söyler; alev sönük/yanık ve günün ilk etkinliğinde bir kez yanar", () => {
    expect(readFileSync("src/app/api/streak/route.ts", "utf8")).toContain("activeToday: state.activeToday === true");
    expect(readFileSync("src/lib/streak/record-activity.ts", "utf8")).toContain("activeToday: last === today");
    const shell = readFileSync("src/components/parity/sor-shell.tsx", "utf8");
    expect(shell).toContain("data-lit={activeToday == null ? undefined : activeToday}");
    expect(shell).toContain("if (activeTodayRef.current === false && data.activeToday) setIgnite(true);");
    expect(shell).toContain("window.addEventListener(STARS_CHANGED_EVENT, onEarn);");
    const css = readFileSync("src/styles/daily-quest.css", "utf8");
    expect(css).toContain('.cx-home-streak[data-ignite="true"] svg');
    expect(css).toMatch(/prefers-reduced-motion: reduce\)[\s\S]*cx-home-streak\[data-ignite="true"\] svg[\s\S]*animation: none/);
  });

  it("görev ödülü 'bugün' sayacına girmez: hedef kutlaması yanlışlıkla çıkmaz, seviye atlaması yine çıkar", () => {
    const seen = { level: 9, goalDay: null };
    // Bugün 55 (bonussuz), ödül 20: eski hesap "önce 35" deyip hedefi yeni geçilmiş sanırdı.
    expect(celebrationFor({ earned: 20, todayEarned: 0, me: { all: 600, today: 55 }, day: DAY, seen }).celebration.kind).toBe("complete");
    expect(celebrationFor({ earned: 20, me: { all: 600, today: 55 }, day: DAY, seen }).celebration.kind).toBe("goal");
    // Ödül seviye atlatırsa seviye kutlanır (toplam bonusları da sayar): 440 → 460, seviye 3 → 4 (eşik 450).
    const levelUp = celebrationFor({ earned: 20, todayEarned: 0, me: { all: 460, today: 55 }, day: DAY, seen: { level: 0, goalDay: null } });
    expect(levelUp.celebration.kind).toBe("levelUp");
  });

  it("kart Seri penceresinin başında; kural yıldız listesinde ve ödülle aynı sayı", () => {
    expect(readFileSync("src/components/parity/journey-dialog.tsx", "utf8")).toContain("<DailyQuestCard onNavigate={onClose} />");
    expect(STAR_RULES.find((rule) => rule.title === "Günlük görevler")?.amount).toBe(String(DAILY_QUEST_STARS));
  });
});
