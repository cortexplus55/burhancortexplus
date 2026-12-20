import { FIRST_RUN_ANSWERS_KEY, reminderHourFor } from "@/lib/platform/first-run";
import { readFirstRunAnswers } from "@/lib/platform/first-run-storage";
import { isNativeApp } from "@/lib/platform/native";
import { REMINDERS_CHANGED_EVENT } from "@/lib/platform/native-reminders";
import { saveTeacherCharacter } from "@/lib/teacher/character-client";
import { DEFAULT_TEACHER_CHARACTER } from "@/lib/teacher/characters";

/**
 * İlk açılış akışında seçilen çalışma saati girişten sonra hatırlatma saatine yazılır (6 Aralık 2026). Yalnız seçilen
 * pencere ürünün hatırlatma saatlerinden birini (18:30–21:00) kapsıyorsa; kapsamıyorsa hiçbir şey değişmez (akış o
 * durumda "Bu saatlerde hatırlatma gelmez" der, `reminderLine`). Yazılan saat yerel hatırlatmayı yeniden kurar
 * (`REMINDERS_CHANGED_EVENT` → `/api/app/reminders` → `local-reminders.ts`, aynı saat ve dakika); bildirim izni
 * yoksa telefon göstermez, akış bunu da söyler. Cihaz başına bir kez; yazım düşerse bir sonraki açılışta yeniden denenir.
 *
 * Öğretmen karakteri (10 Aralık 2026, PR-3): 10. adımda seçilen karakter de hesaba yazılır (varsayılan Bilge yazılmaz:
 * seçimi olmayan hesap zaten Bilge'dir).
 */

export const FIRST_RUN_SYNCED_KEY = `${FIRST_RUN_ANSWERS_KEY}.synced`;

export async function syncFirstRunAfterLogin(): Promise<void> {
  if (!isNativeApp()) return;
  try {
    if (window.localStorage.getItem(FIRST_RUN_SYNCED_KEY) === "1") return;
    const answers = readFirstRunAnswers();
    // Sınavsız akışta saat ya da karakter sorulmaz. Varsayılanları tercih olarak yazma.
    if (!answers || answers.goal === "genel") return;
    if (answers.character !== DEFAULT_TEACHER_CHARACTER && !(await saveTeacherCharacter(answers.character))) return;
    const hour = reminderHourFor(answers.startHour);
    if (hour !== null) {
      const response = await fetch("/api/notification-preferences", {
        method: "POST",
        credentials: "same-origin",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ preferredStudyHour: hour }),
      });
      if (!response.ok) return;
      window.dispatchEvent(new Event(REMINDERS_CHANGED_EVENT));
    }
    window.localStorage.setItem(FIRST_RUN_SYNCED_KEY, "1");
  } catch {
    /* hatırlatma saati Ayarlar'dan her zaman seçilebilir */
  }
}
