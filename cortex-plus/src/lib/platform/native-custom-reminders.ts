"use client";

import { isNativeApp } from "@/lib/platform/native";
import { withoutThen } from "@/lib/platform/native-device";
import {
  CUSTOM_REMINDERS_STORAGE_KEY,
  customReminderNotifications,
  isCustomReminderId,
  normalizeCustomReminders,
  type CustomReminder,
} from "@/lib/notifications/custom-reminders";

/**
 * Özel hatırlatıcılar, telefon tarafı (11 Aralık 2026, L-5). Liste yalnız bu cihazda (sunucuya gitmez); her
 * değişiklikte bizim aralığımızdaki (62000–62099) bekleyen bildirimler silinip liste yeniden kurulur. Çalışma
 * hatırlatmasının 61000–61099 aralığına dokunulmaz.
 *
 * - İzin ilk hatırlatıcı kurulurken istenir (öğrencinin kendi dokunuşuyla); verilmezse liste kaydedilmez.
 * - Tam zamanlı alarm istenmez (`isExactNotification: false`; Android 12+ aksi hâlde "Alarmlar" ayarını açar).
 * - Çıkışta liste ve bildirimler silinir (aynı telefonda başka öğrenci görmesin).
 */

export const CUSTOM_REMINDER_CHANNEL_ID = "cortex_hatirlatici";
export const CUSTOM_REMINDER_PATH = "/takvimim";

type LocalNotificationsApi = (typeof import("@capacitor/local-notifications"))["LocalNotifications"];

async function localNotifications(): Promise<LocalNotificationsApi | null> {
  if (!isNativeApp()) return null;
  try {
    return withoutThen((await import("@capacitor/local-notifications")).LocalNotifications);
  } catch {
    return null;
  }
}

export function readCustomReminders(): CustomReminder[] {
  try {
    return normalizeCustomReminders(JSON.parse(window.localStorage.getItem(CUSTOM_REMINDERS_STORAGE_KEY) ?? "[]"));
  } catch {
    return [];
  }
}

function writeCustomReminders(list: readonly CustomReminder[]): void {
  try {
    if (list.length) window.localStorage.setItem(CUSTOM_REMINDERS_STORAGE_KEY, JSON.stringify(list));
    else window.localStorage.removeItem(CUSTOM_REMINDERS_STORAGE_KEY);
  } catch {
    /* depolama kapalıysa liste bu oturumda kalır */
  }
}

async function cancelOurs(api: LocalNotificationsApi): Promise<void> {
  try {
    const pending = await api.getPending();
    const ids = pending.notifications.filter((item) => isCustomReminderId(item.id)).map((item) => ({ id: item.id }));
    if (ids.length) await api.cancel({ notifications: ids });
  } catch {
    /* silinemezse bir sonraki kurulum yeniden dener */
  }
}

export type SaveCustomRemindersResult = "saved" | "permission_denied" | "unavailable";

/**
 * Listeyi kaydeder ve telefona kurar. Liste boş değilse önce bildirim izni sorulur (yalnız ilk kez sistem penceresi
 * açılır); izin yoksa hiçbir şey kaydedilmez.
 */
export async function saveCustomReminders(next: readonly CustomReminder[]): Promise<SaveCustomRemindersResult> {
  const list = normalizeCustomReminders(next);
  const api = await localNotifications();
  if (!api) return "unavailable";
  if (list.length) {
    try {
      let permission = await api.checkPermissions();
      if (permission.display !== "granted") permission = await api.requestPermissions();
      if (permission.display !== "granted") return "permission_denied";
    } catch {
      return "unavailable";
    }
  }
  await cancelOurs(api);
  writeCustomReminders(list);
  if (!list.length) return "saved";
  try {
    await api.createChannel({
      id: CUSTOM_REMINDER_CHANNEL_ID,
      name: "Hatırlatıcılarım",
      description: "Takvimim'de kurduğun hatırlatıcılar.",
      importance: 3,
    });
  } catch {
    /* iOS'ta kanal yok */
  }
  try {
    await api.schedule({
      notifications: customReminderNotifications(list).map((item) => ({
        id: item.id,
        title: item.title,
        body: item.body,
        channelId: CUSTOM_REMINDER_CHANNEL_ID,
        isExactNotification: false,
        schedule: { on: { weekday: item.weekday, hour: item.hour, minute: item.minute }, allowWhileIdle: true },
        extra: { path: CUSTOM_REMINDER_PATH },
      })),
    });
  } catch {
    return "unavailable";
  }
  return "saved";
}

/** Çıkışta ve oturum düşünce: liste ve bekleyen bildirimler silinir. Hiçbir zaman atmaz. */
export async function clearCustomReminders(): Promise<void> {
  writeCustomReminders([]);
  const api = await localNotifications();
  if (api) await cancelOurs(api);
}
