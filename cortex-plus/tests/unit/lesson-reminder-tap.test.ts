import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { buildLocalReminderPlan } from "@/lib/notifications/local-reminders";
import { initLocalReminderTaps, resetLocalRemindersForTests, syncLocalReminders } from "@/lib/platform/native-reminders";

type Reminder = { id: number; extra: { path: string } };
const local = vi.hoisted(() => ({
  checkPermissions: vi.fn(),
  getPending: vi.fn(),
  createChannel: vi.fn(),
  schedule: vi.fn<(input: { notifications: Reminder[] }) => Promise<void>>(),
  cancel: vi.fn(),
  addListener: vi.fn<(name: string, call: (action: { notification: Reminder }) => void) => void>(),
}));
vi.mock("@/lib/platform/native", () => ({ isNativeApp: () => true }));
vi.mock("@capacitor/local-notifications", () => ({ LocalNotifications: local }));

const now = new Date("2026-12-14T09:00:00+03:00");
const input = {
  now, inAppNotifications: true, studyHour: 19 as const, studiedToday: false,
  prep: { id: "mat", title: "Matematik", examDate: "2026-12-15" },
};
const path = "/deneme-sinavlari/mat/dugum/denklem";
const lesson = {
  day: 2 as const, start: "09:15", subject: "Matematik", prepId: "mat",
  prepTitle: "Matematik", examDate: "2026-12-15", path,
};

beforeEach(() => {
  resetLocalRemindersForTests();
  vi.resetAllMocks();
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(now);
  local.checkPermissions.mockResolvedValue({ display: "granted" });
  local.getPending.mockResolvedValue({ notifications: [] });
});
afterEach(() => { vi.useRealTimers(); vi.unstubAllGlobals(); });

it("K062 · izinli derse dokunuş ilgili düğüme gider, tamamlanan genel çalışma tekrar kurulmaz", async () => {
  const plan = buildLocalReminderPlan({ ...input, classEves: [lesson, lesson] });
  expect(plan.items).toHaveLength(1);
  expect(plan.items[0]).toMatchObject({ path, at: "2026-12-14T16:00:00.000Z" });
  const fetchPlan = vi.fn().mockResolvedValueOnce(Response.json(plan));
  vi.stubGlobal("fetch", fetchPlan);
  const navigate = vi.fn();
  await initLocalReminderTaps(navigate);
  await initLocalReminderTaps(navigate);
  await Promise.all([syncLocalReminders(), syncLocalReminders()]);
  expect(local.schedule).toHaveBeenCalledTimes(1);
  expect(local.addListener).toHaveBeenCalledTimes(1);
  const [name, tap] = local.addListener.mock.calls[0]!;
  expect(name).toBe("localNotificationActionPerformed");
  const [notification] = local.schedule.mock.calls[0]![0].notifications;
  tap({ notification: notification! });
  expect(navigate.mock.calls).toEqual([[path]]);

  const done = buildLocalReminderPlan({ ...input, studiedToday: true });
  fetchPlan.mockResolvedValueOnce(Response.json(done));
  local.getPending.mockResolvedValue({ notifications: [notification, { id: 98 }] });
  await syncLocalReminders(true);
  expect(local.cancel).toHaveBeenCalledWith({ notifications: [{ id: notification!.id }] });
  expect(local.schedule).toHaveBeenCalledTimes(1);
});

it("K062 · telefon izni kapandığında bekleyen çalışma uyarılarını temizler, kişisel hatırlatıcıya dokunmaz", async () => {
  const fetchPlan = vi.fn();
  vi.stubGlobal("fetch", fetchPlan);
  expect(buildLocalReminderPlan({ ...input, inAppNotifications: false }).items).toEqual([]);
  local.checkPermissions.mockResolvedValue({ display: "denied" });
  local.getPending.mockResolvedValue({ notifications: [{ id: 61000 }, { id: 62000 }] });
  await syncLocalReminders(true);
  expect(local.cancel).toHaveBeenCalledWith({ notifications: [{ id: 61000 }] });
  expect(local.schedule).not.toHaveBeenCalled();
  expect(fetchPlan).not.toHaveBeenCalled();
});
