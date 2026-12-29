import {
  FIRST_RUN_ANSWERS_KEY,
  FIRST_RUN_DONE_EVENT,
  FIRST_RUN_KEY,
  LEGACY_GUEST_INTRO_KEY,
  parseAnswers,
  signupPresetFrom,
  type FirstRunAnswers,
  type FirstRunSignupPreset,
  type SourceId,
} from "@/lib/platform/first-run";
import { FIRST_RUN_START_KEY, parseFirstRunStart, type FirstRunStart } from "@/lib/platform/first-run-start";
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

/** "İlk adım" seçimi: yalnız "Planımı kaydet"te yazılır; hesap doğrulanınca giriş sonrası açılış başlatır. */
export function saveFirstRunStart(source: SourceId, now: number = Date.now()): void {
  try {
    window.localStorage.setItem(FIRST_RUN_START_KEY, JSON.stringify({ source, savedAt: now }));
  } catch {
    /* yazılamazsa ilk adım kendiliğinden başlamaz; öğrenci uygulamada kendisi seçer */
  }
}

export function readFirstRunStart(now: number = Date.now()): FirstRunStart | null {
  try {
    const raw = window.localStorage.getItem(FIRST_RUN_START_KEY);
    const start = parseFirstRunStart(raw, now);
    if (raw && !start) window.localStorage.removeItem(FIRST_RUN_START_KEY);
    return start;
  } catch {
    return null;
  }
}

/** Seçim başına tek otomatik açılış. İzin ekranı uygulamayı sonlandırabileceği için önce işaretle. */
export function claimFirstRunCamera(start: FirstRunStart): boolean {
  const current = readFirstRunStart();
  if (start.source !== "foto" || current?.source !== "foto" || current.savedAt !== start.savedAt || current.cameraRequested) return false;
  try {
    window.localStorage.setItem(FIRST_RUN_START_KEY, JSON.stringify({ ...current, cameraRequested: true }));
    return true;
  } catch {
    // İşaret yazılamıyorsa kamera yalnız öğrencinin dokunuşuyla açılır.
    return false;
  }
}

export function clearFirstRunStart(): void {
  try {
    window.localStorage.removeItem(FIRST_RUN_START_KEY);
  } catch {
    /* yok say */
  }
}

export function announceFirstRunDone(): void {
  try {
    window.dispatchEvent(new Event(FIRST_RUN_DONE_EVENT));
  } catch {
    /* dinleyen yoksa sorun değil */
  }
}
