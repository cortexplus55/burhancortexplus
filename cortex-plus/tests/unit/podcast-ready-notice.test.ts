import { expect, it, vi } from "vitest";
import { notifyPodcastReady } from "@/lib/notifications/events";
import { listInAppNotifications } from "@/lib/notifications/in-app";
import { makeFakeDb } from "./helpers/fake-supabase";

vi.mock("@/lib/notifications/push", () => ({ pushConfigured: () => false }));
vi.mock("@/lib/notifications/preferences", () => ({
  loadNotificationPreferences: async () => ({ inAppNotifications: true }),
}));

it("6.9 · eski ve yeni hazır bildirimleri aynı kayıtlı bölümü açar, üretim başlatmaz", async () => {
  const { client, db } = makeFakeDb({});
  const info = { userId: "a", prepId: "p", topicId: "t", topicLabel: "Matris", length: "ozet" };
  const url = "/deneme-sinavlari/p/podcast?topicId=t&length=ozet";
  const stored = url + "&kayitli=1";
  expect(await notifyPodcastReady(client, info)).toBe("created");
  expect(await notifyPodcastReady(client, info)).toBe("duplicate");
  const rows = db.tables.in_app_notifications;
  expect(rows).toHaveLength(1);
  expect(rows[0].action_url).toBe(stored);
  const read = async () => (await listInAppNotifications(client, "a")).items[0]?.actionUrl;
  expect(await read()).toBe(stored);
  rows[0].action_url = url;
  expect(await read()).toBe(stored);
  expect(rows[0].action_url).toBe(url);
  expect((await listInAppNotifications(client, "b")).items).toEqual([]);
  rows[0].action_url = "/deneme-sinavlari/p/dugum/node";
  expect(await read()).toBe(rows[0].action_url);
  rows[0].action_url = "//external.example" + url;
  expect(await read()).toBeNull();
});
