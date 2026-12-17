import { FIRST_RUN_METRIC_STEPS, type FirstRunMetricStep } from "@/lib/platform/first-run";

/** İlk açılış hunisi kartı (Kurucu Kokpiti, L-1): saf toplama. Sayılar kimliksiz günlük sayaçtan. */

export const FUNNEL_STEP_LABEL: Record<FirstRunMetricStep, string> = {
  welcome: "Karşılama",
  name: "Ad",
  goal: "Hedef",
  detail: "Sınıf / sınav",
  focus: "Sınav tarihi ve dersler",
  demo: "Hocanın kuralı",
  minutes: "Günlük süre",
  commit: "Hedefi kilitle",
  time: "Çalışma zamanı",
  style: "Öğretmen",
  source: "İlk adım",
  ready: "Plan",
  save: "Planı kaydet sayfası",
};

export type FunnelRow = { day: string; platform: string; step: string; count: number };

export type FunnelStep = {
  step: FirstRunMetricStep;
  label: string;
  ios: number;
  android: number;
  /** U1: web kayıt sihirbazı (yalnız "welcome" ve "save"). */
  web: number;
  total: number;
  /** Karşılamaya göre pay (0–100, tam sayı); karşılama 0 ise null. */
  share: number | null;
};

export function buildFunnel(rows: readonly FunnelRow[]): FunnelStep[] {
  const sums = new Map<string, { ios: number; android: number; web: number }>();
  for (const row of rows) {
    const count = Number.isFinite(row.count) && row.count > 0 ? Math.floor(row.count) : 0;
    const entry = sums.get(row.step) ?? { ios: 0, android: 0, web: 0 };
    if (row.platform === "ios") entry.ios += count;
    else if (row.platform === "android") entry.android += count;
    else if (row.platform === "web") entry.web += count;
    sums.set(row.step, entry);
  }
  const first = (() => {
    const entry = sums.get(FIRST_RUN_METRIC_STEPS[0]!);
    return entry ? entry.ios + entry.android + entry.web : 0;
  })();
  return FIRST_RUN_METRIC_STEPS.map((step) => {
    const entry = sums.get(step) ?? { ios: 0, android: 0, web: 0 };
    const total = entry.ios + entry.android + entry.web;
    return {
      step,
      label: FUNNEL_STEP_LABEL[step],
      ios: entry.ios,
      android: entry.android,
      web: entry.web,
      total,
      share: first > 0 ? Math.min(100, Math.round((total / first) * 100)) : null,
    };
  });
}

/** Gün sayısı kadar geri giden ilk gün ("YYYY-MM-DD"), bugün dahil. */
export function funnelSinceDay(today: string, days: number): string {
  const [year, month, date] = today.split("-").map(Number);
  const start = new Date(Date.UTC(year!, (month ?? 1) - 1, date ?? 1));
  start.setUTCDate(start.getUTCDate() - Math.max(0, days - 1));
  return start.toISOString().slice(0, 10);
}
