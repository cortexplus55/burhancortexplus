import {
  FIRST_RUN_ANSWERS_KEY,
  FIRST_RUN_DONE_EVENT,
  FIRST_RUN_KEY,
  LEGACY_GUEST_INTRO_KEY,
  parseAnswers,
  signupPresetFrom,
  type FirstRunAnswers,
  type FirstRunSignupPreset,
} from "@/lib/platform/first-run";
import { isNativeApp } from "@/lib/platform/native";

/** İlk açılış akışının cihazdaki kaydı (6 Aralık 2026). Depo okunamazsa akış açılmaz, yazılamazsa sessizce geçilir. */

export function firstRunSeen(): boolean {
  try {
    return window.localStorage.getItem(FIRST_RUN_KEY) === "1" || window.localStorage.getItem(LEGACY_GUEST_INTRO_KEY) === "1";
  } catch {
    return true;
  }
}

export function markFirstRunSeen(): void {
  try {
    window.localStorage.setItem(FIRST_RUN_KEY, "1");
  } catch {
    /* yazılamazsa bir sonraki açılışta yeniden gösterilir */
  }
}

export function saveFirstRunAnswers(answers: FirstRunAnswers): void {
  try {
    window.localStorage.setItem(FIRST_RUN_ANSWERS_KEY, JSON.stringify(answers));
  } catch {
    /* cevaplar yalnız bu oturumda kalır */
  }
}

export function clearFirstRunAnswers(): void {
  try {
    window.localStorage.removeItem(FIRST_RUN_ANSWERS_KEY);
  } catch {
    /* yok say */
  }
}

export function readFirstRunAnswers(): FirstRunAnswers | null {
  try {
    return parseAnswers(window.localStorage.getItem(FIRST_RUN_ANSWERS_KEY));
  } catch {
    return null;
  }
}

/** Kayıt sihirbazının ön dolumu; yalnız uygulamada ve akış cevaplandıysa. */
export function readFirstRunSignupPreset(): FirstRunSignupPreset | null {
  if (!isNativeApp()) return null;
  const answers = readFirstRunAnswers();
  return answers ? signupPresetFrom(answers) : null;
}

export function announceFirstRunDone(): void {
  try {
    window.dispatchEvent(new Event(FIRST_RUN_DONE_EVENT));
  } catch {
    /* dinleyen yoksa sorun değil */
  }
}
