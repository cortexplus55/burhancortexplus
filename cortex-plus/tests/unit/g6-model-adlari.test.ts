import { readdirSync, readFileSync, statSync } from "node:fs";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

/* G6 (17 Aralık 2026): emekli model adları kodda kalmaz; eşleme devreye girince Sentry uyarısı düşer. */

const sentry = vi.hoisted(() => ({ captureMessage: vi.fn() }));
vi.mock("@sentry/nextjs", () => sentry);

const RETIRED_LITERAL = /["'`](gpt-4o-mini-tts|tts-1-hd|tts-1|gpt-4\.1-mini|gpt-4\.1|gpt-4o-mini-transcribe|gpt-4o-transcribe|whisper-1|gpt-4o-mini|gpt-4o|gpt-image-1-mini|gpt-image-1\.5|gpt-image-1|gpt-image-2|gpt-realtime-mini|gpt-realtime)["'`]/;

/** Bilinçli kalan yerler: emeklilik tablosunun kendisi ve eski ses önbelleği anahtarının formülü (eski sesler ücretsiz çalsın). */
const ALLOWED = new Set(["src/lib/ai/model-retirement.ts", "src/lib/ai/speech.ts"]);

function walk(dir: string, out: string[] = []): string[] {
  for (const name of readdirSync(dir)) {
    const full = path.join(dir, name);
    if (statSync(full).isDirectory()) walk(full, out);
    else if (/\.(ts|tsx|mjs|js)$/.test(name)) out.push(full.replace(/\\/g, "/"));
  }
  return out;
}

beforeEach(() => sentry.captureMessage.mockReset());
afterEach(() => vi.resetModules());

describe("kaynakta emekli model adı yok", () => {
  it("src ve iki betik: tırnak içinde emekli model adı kalmadı (tablo ve eski ses anahtarı hariç)", () => {
    const files = [...walk("src"), "scripts/generate-demo-lesson.mjs", "scripts/ogretmen-ses-ornekleri.mjs", "scripts/lib/realtime-tts.mjs"];
    const hits: string[] = [];
    for (const file of files) {
      if (ALLOWED.has(file)) continue;
      readFileSync(file, "utf8")
        .split(/\r?\n/)
        .forEach((line, index) => {
          if (RETIRED_LITERAL.test(line)) hits.push(`${file}:${index + 1}: ${line.trim()}`);
        });
    }
    expect(hits).toEqual([]);
  });

  it("speech.ts'deki tek eski ad yalnız önbellek anahtarı sabiti", () => {
    const lines = readFileSync("src/lib/ai/speech.ts", "utf8").split(/\r?\n/).filter((line) => RETIRED_LITERAL.test(line));
    expect(lines).toEqual(['export const LEGACY_TTS_MODEL = "gpt-4o-mini-tts";']);
  });

  it("betikler yeni karşılıkları kullanır", () => {
    const demo = readFileSync("scripts/generate-demo-lesson.mjs", "utf8");
    expect(demo).toContain('env.OPENAI_STANDARD_MODEL || "gpt-6-luna"');
    expect(demo).toContain("env.OPENAI_TTS_MODEL || REALTIME_SPEECH_MODEL");
    expect(demo).not.toContain("audio.speech.create");
    const voices = readFileSync("scripts/ogretmen-ses-ornekleri.mjs", "utf8");
    expect(voices).toContain('const STT_MODEL = "gpt-transcribe";');
    expect(voices).not.toContain("/v1/audio/speech");
    expect(readFileSync("scripts/lib/realtime-tts.mjs", "utf8")).toContain('REALTIME_SPEECH_MODEL = "gpt-realtime-2.1-mini"');
  });
});

describe("uyarlamalı motor: katman etiketi model adı değil", () => {
  it("tutorModelFrom eski etiketleri okur", async () => {
    const { tutorModelFrom } = await import("@/lib/adaptive/types");
    expect(tutorModelFrom("gpt-4o")).toBe("advanced");
    expect(tutorModelFrom("gpt-4o-mini")).toBe("standard");
    expect(tutorModelFrom("advanced")).toBe("advanced");
    expect(tutorModelFrom(undefined)).toBe("standard");
  });

  it("isStrongModel: güçlü katmanı adından ve ortamdan tanır", async () => {
    const { isStrongModel } = await import("@/lib/ai/model-retirement");
    expect(isStrongModel("gpt-6.1-terra")).toBe(true);
    expect(isStrongModel("gpt-4o")).toBe(true);
    expect(isStrongModel("gpt-4o-2024-08-06")).toBe(true);
    expect(isStrongModel("gpt-4.1")).toBe(true);
    expect(isStrongModel("advanced")).toBe(true);
    expect(isStrongModel("gpt-6-sol", "gpt-6-sol")).toBe(true);
    expect(isStrongModel("gpt-6-luna")).toBe(false);
    expect(isStrongModel("gpt-4o-mini")).toBe(false);
    expect(isStrongModel("gpt-4.1-mini")).toBe(false);
    expect(isStrongModel("")).toBe(false);
  });

  it("yönlendirici katman döner, gerçek model ortamdan", async () => {
    const { routeTutorModel } = await import("@/lib/adaptive/tutor-model-router");
    const base = routeTutorModel({ routerEnabled: true } as never);
    expect(base.model).toBe("standard");
    const up = routeTutorModel({ routerEnabled: true, hasComplexVisual: true } as never);
    expect(up.model).toBe("advanced");
    expect(up.modelId).not.toMatch(/gpt-4/);
  });

  it("maliyet tahmini: bugünkü modeller bugünkü fiyatla, eski satırlar eski fiyatla", async () => {
    const { estimateTokenCostUsd, isAdvancedDecisionModel } = await import("@/lib/adaptive/analytics");
    expect(estimateTokenCostUsd("gpt-6.1-terra", 1_000_000, 0)).toBeCloseTo(1);
    expect(estimateTokenCostUsd("gpt-6-luna", 1_000_000, 0)).toBeCloseTo(0.1);
    expect(estimateTokenCostUsd("gpt-4o", 1_000_000, 0)).toBeCloseTo(2.5);
    expect(estimateTokenCostUsd("gpt-4o-mini", 0, 1_000_000)).toBeCloseTo(0.6);
    expect(isAdvancedDecisionModel("gpt-6.1-terra")).toBe(true);
    expect(isAdvancedDecisionModel("gpt-6-luna")).toBe(false);
  });
});

describe("eşleme devreye girince Sentry uyarısı", () => {
  it("koda gömülü eski ad: model başına bir kez uyarı", async () => {
    const { reportRetiredModelMapping, resetRetiredModelAlertsForTest } = await import("@/lib/ai/retired-model-alert");
    resetRetiredModelAlertsForTest();
    reportRetiredModelMapping("gpt-4o-mini", "code");
    reportRetiredModelMapping("gpt-4o-mini", "code");
    reportRetiredModelMapping("gpt-6-luna", "code");
    expect(sentry.captureMessage).toHaveBeenCalledTimes(1);
    const [message, options] = sentry.captureMessage.mock.calls[0]!;
    expect(message).toBe("openai_retired_model_mapped");
    expect(options).toMatchObject({ level: "warning", tags: { area: "ai", source: "code", from: "gpt-4o-mini", to: "gpt-6-luna" } });
  });

  it("ortamdaki eski ayar: anahtarıyla uyarı, süreç başına bir tarama", async () => {
    const { reportRetiredEnvSettings, resetRetiredModelAlertsForTest } = await import("@/lib/ai/retired-model-alert");
    resetRetiredModelAlertsForTest();
    reportRetiredEnvSettings({ OPENAI_STANDARD_MODEL: "gpt-4o-mini", OPENAI_ADVANCED_MODEL: "gpt-4.1", OPENAI_CONTENT_MODEL: "gpt-6-luna" });
    reportRetiredEnvSettings({ OPENAI_STANDARD_MODEL: "gpt-4o-mini" });
    expect(sentry.captureMessage).toHaveBeenCalledTimes(2);
    const tags = sentry.captureMessage.mock.calls.map((call) => (call[1] as { tags: Record<string, string> }).tags);
    expect(tags).toEqual([
      expect.objectContaining({ source: "env", key: "OPENAI_STANDARD_MODEL", to: "gpt-6-luna" }),
      expect.objectContaining({ source: "env", key: "OPENAI_ADVANCED_MODEL", to: "gpt-6.1-terra" }),
    ]);
  });

  it("istek katmanı eski adı yeniden yazınca uyarıyı tetikler", async () => {
    const { withLiveModel } = await import("@/lib/ai/openai-client");
    const init = withLiveModel("https://api.openai.com/v1/chat/completions", {
      method: "POST",
      body: JSON.stringify({ model: "gpt-4.1-mini", messages: [] }),
    });
    expect(JSON.parse(String(init?.body)).model).toBe("gpt-6-luna");
    await vi.waitFor(() =>
      expect(sentry.captureMessage).toHaveBeenCalledWith(
        "openai_retired_model_mapped",
        expect.objectContaining({ tags: expect.objectContaining({ source: "code", from: "gpt-4.1-mini" }) }),
      ),
    );
  });
});
