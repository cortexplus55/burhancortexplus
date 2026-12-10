import { FIRST_RUN_METRIC_STEPS, type FirstRunMetricStep } from "@/lib/platform/first-run";

/**
 * İlk açılış sayacının gövde denetimi (L-1, saf). Yalnız bilinen adım ve uygulama platformu kabul edilir; sürüm
 * biçim olarak denetlenir ama saklanmaz.
 */

export type FirstRunMetricInput = { step: FirstRunMetricStep; platform: "ios" | "android" };

const VERSION = /^\d{1,4}(\.\d{1,4}){0,3}$/;

export function parseFirstRunMetric(body: unknown): FirstRunMetricInput | null {
  if (!body || typeof body !== "object" || Array.isArray(body)) return null;
  const row = body as Record<string, unknown>;
  const step = row.step;
  const platform = row.platform;
  const version = row.appVersion;
  if (typeof step !== "string" || !(FIRST_RUN_METRIC_STEPS as readonly string[]).includes(step)) return null;
  if (platform !== "ios" && platform !== "android") return null;
  if (version != null && (typeof version !== "string" || !VERSION.test(version))) return null;
  return { step: step as FirstRunMetricStep, platform };
}
