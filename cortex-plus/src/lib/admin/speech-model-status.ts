import { daysUntilShutdown, retiredModel, type RetiredEnvSetting } from "@/lib/ai/model-retirement";
import type { HealthRow } from "@/lib/admin/system-health";

/*
  "Ses modeli" satırı (10 Aralık 2026, L-0): yönetimdeki Sistem sayfası ve Kurucu Kokpiti aynı işlevi okur.
  Etkin model, yedek, son başarılı seslendirme, kapanışa kalan gün ve ortamda yazılı kalmış emekli model ayarları.
*/

export type SpeechModelStatusInput = {
  model: string;
  fallback: string | null;
  lastOk: { at: string; model: string } | null;
  missing: { at: string; model: string } | null;
  retiredSettings: readonly RetiredEnvSetting[];
  now?: Date;
};

export type SpeechModelStatus = {
  health: HealthRow;
  model: string;
  fallback: string | null;
  lastOkLabel: string;
  shutdownLabel: string;
  retiredSettings: readonly RetiredEnvSetting[];
};

function dateTime(iso: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return "bilinmiyor";
  return date.toLocaleString("tr-TR", { timeZone: "Europe/Istanbul", day: "numeric", month: "long", hour: "2-digit", minute: "2-digit" });
}

export function speechModelStatus(input: SpeechModelStatusInput): SpeechModelStatus {
  const now = input.now ?? new Date();
  const retired = retiredModel(input.model);
  const days = retired ? daysUntilShutdown(retired.shutdown, now) : null;
  const shutdownLabel =
    days === null ? "Kapanış tarihi ilan edilmedi" : days < 0 ? `Kapandı (${retired!.shutdown})` : `${days} gün kaldı (${retired!.shutdown})`;
  const lastOkLabel = input.lastOk ? `${dateTime(input.lastOk.at)} · ${input.lastOk.model}` : "Henüz kayıt yok";

  let health: HealthRow;
  const missingRecent = input.missing && now.getTime() - new Date(input.missing.at).getTime() < 6 * 3_600_000;
  if (missingRecent && !input.fallback) {
    health = { state: "down", detail: `${input.missing!.model} "bulunamadı" diyor ve yedek tanımlı değil: sesli özellikler düşüyor.` };
  } else if (missingRecent) {
    health = { state: "critical", detail: `${input.missing!.model} "bulunamadı" diyor; istekler yedek modelle (${input.fallback}) yineleniyor.` };
  } else if (days !== null && days <= 30) {
    health = { state: days < 0 ? "down" : "critical", detail: `Etkin ses modeli ${shutdownLabel.toLocaleLowerCase("tr")} kapanıyor.` };
  } else if (input.retiredSettings.length) {
    health = {
      state: "warn",
      detail: `Ortamda emekli model ayarı var (${input.retiredSettings.map((row) => row.key).join(", ")}); kod yerine geçen modeli kullanıyor, ayarı düzeltin.`,
    };
  } else {
    health = { state: "ok", detail: `${input.model} etkin${input.fallback ? `, yedek ${input.fallback}` : ""}. Son başarılı seslendirme: ${lastOkLabel}.` };
  }
  return { health, model: input.model, fallback: input.fallback, lastOkLabel, shutdownLabel, retiredSettings: input.retiredSettings };
}
