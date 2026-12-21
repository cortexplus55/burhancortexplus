// @vitest-environment jsdom
import { beforeEach, describe, expect, it, vi } from "vitest";
import { normalizeWidgetPayload, widgetPath, widgetView } from "@/lib/mobile/widget";
import { nextGeneralReview } from "@/lib/mobile/next-general-review";
import { consumeWidgetLaunch } from "@/lib/platform/widget-launch";
import { buildLocalReminderPlan } from "@/lib/notifications/local-reminders";

const base = {
  now: new Date("2026-12-21T12:00:00Z"),
  studyHour: 19 as const,
  inAppNotifications: true,
  studiedToday: false,
  prep: null,
  reviewDueOn: "2026-12-22",
};

describe("Sınavsız öğrencinin kartları", () => {
  beforeEach(() => sessionStorage.clear());

  it("yalnız ilk bekleyen güne tek hatırlatma koyar, kart metnini istemez", async () => {
    const query = {
      select: vi.fn().mockReturnThis(), eq: vi.fn().mockReturnThis(), order: vi.fn().mockReturnThis(),
      limit: vi.fn().mockReturnThis(), maybeSingle: vi.fn(async () => ({ data: { due_on: base.reviewDueOn } })),
    };
    const service = { from: vi.fn(() => query) };
    const reviewDueOn = await nextGeneralReview(service as never, "u1");
    expect(query.select).toHaveBeenCalledWith("due_on");
    expect(query.eq).toHaveBeenCalledWith("user_id", "u1");
    expect(query.eq).toHaveBeenCalledWith("status", "active");
    expect(query.limit).toHaveBeenCalledWith(1);
    const { items } = buildLocalReminderPlan({ ...base, reviewDueOn });
    expect(items).toHaveLength(1);
    expect(items[0]).toMatchObject({ path: "/tekrar", at: "2026-12-22T16:00:00.000Z" });
    expect(await nextGeneralReview({} as never, "u1")).toBeNull();
  });

  it("çalışılmış günde, saat geçince, hazırlık varken ve bildirim kapalıyken çakışmaz", () => {
    const due = { ...base, reviewDueOn: "2026-12-18" };
    expect(buildLocalReminderPlan({ ...due, studiedToday: true }).items[0]?.at).toContain("2026-12-22");
    expect(buildLocalReminderPlan({ ...due, now: new Date("2026-12-21T15:59:00Z") }).items[0]?.at).toContain("2026-12-22");
    expect(buildLocalReminderPlan({ ...due, inAppNotifications: false }).items).toEqual([]);
    expect(buildLocalReminderPlan({ ...due, prep: { id: "p", examDate: null, title: "Matematik" } })
      .items.some((item) => item.path === "/tekrar")).toBe(false);
  });

  it("widget yalnız tekrar günü geldiğinde desteyi açar", () => {
    const data = normalizeWidgetPayload({ weekStart: "2026-12-21", reviewDueOn: base.reviewDueOn });
    expect(widgetPath(widgetView(data, "2026-12-21"))).toBe("/ogretmen");
    expect(widgetView(data, "2026-12-22")).toMatchObject({ nextStepTitle: "Tekrar zamanı" });
    expect(widgetPath(widgetView(data, "2026-12-22"))).toBe("/tekrar");
    expect(widgetPath(widgetView(null, "2026-12-22"))).toBe("/ogretmen");
  });

  it("soğuk açılışta yalnız bilinen ekranı bir kez açar", () => {
    expect(consumeWidgetLaunch("https://example.invalid/tekrar", false)).toBeNull();
    expect(consumeWidgetLaunch("app.cortexplus.mobile://tekrar?redirect=/pay", false)).toBeNull();
    expect(consumeWidgetLaunch("app.cortexplus.mobile://tekrar", false)).toBe("/tekrar");
    expect(consumeWidgetLaunch("app.cortexplus.mobile://tekrar", false)).toBeNull();
    sessionStorage.clear();
    expect(consumeWidgetLaunch("https://cortexplus.app/deneme-sinavlari/12345678", true)).toBeNull();
    expect(consumeWidgetLaunch("https://cortexplus.app/deneme-sinavlari/12345678", false)).toBeNull();
  });
});
