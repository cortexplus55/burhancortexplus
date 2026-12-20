/**
 * Live Jev contract test — skipped unless RUN_JEV_LIVE=1.
 * Explicit runs require a usable TypeSafe key, Gateway key or Vercel OIDC token.
 * Does not print API keys.
 *
 * bash: RUN_JEV_LIVE=1 npm run test:jev-live
 * PowerShell: $env:RUN_JEV_LIVE='1'; npm run test:jev-live
 */

import { afterEach, describe, expect, it, vi } from "vitest";

// Model list + two decisions + negative case can take up to 75s before imports.
describe.skipIf(process.env.RUN_JEV_LIVE !== "1")("Jev live contract", { timeout: 120_000 }, () => {
  it("lists models, calls SystemOne with default questions, normalizes", async () => {
    const { callJevSystemOne, defaultJevQuestions, listJevModels } =
      await import("@/lib/adaptive/jev/client");
    const { normalizeJevAnswers } = await import(
      "@/lib/adaptive/jev/normalize"
    );
    const { estimateTokenCostUsd } = await import(
      "@/lib/adaptive/analytics"
    );

    const models = await listJevModels({ timeoutMs: 20_000 });
    if (!models.ok) throw new Error(`Jev model list failed: ${models.error}`);
    expect(models.names.length).toBeGreaterThan(0);

    const allowed = [
      "teach",
      "worked_example",
      "practice",
      "reteach",
      "advance",
    ] as const;

    const weakState = {
      student: {
        exam_days_remaining: 21,
        session_minutes_remaining: 45,
        fatigue_signal: 0.1,
      },
      objective: {
        topic_id: "synthetic-topic-a",
        mastery: 0.2,
        mastery_confidence: 0.3,
        recent_accuracy: 0.2,
        attempt_count: 4,
      },
      evidence: {
        last_answer_correct: false,
        hint_count: 2,
        repeated_misconception: true,
      },
      plan: {
        today_target: "Synthetic weak scenario",
        behind_schedule: true,
      },
      allowed_actions: [...allowed],
    };

    const strongState = {
      ...weakState,
      objective: {
        topic_id: "synthetic-topic-b",
        mastery: 0.88,
        mastery_confidence: 0.9,
        recent_accuracy: 0.95,
        attempt_count: 8,
        independent_evidence: 4,
      },
      evidence: {
        last_answer_correct: true,
        hint_count: 0,
        repeated_misconception: false,
      },
      plan: {
        today_target: "Synthetic strong scenario",
        behind_schedule: false,
      },
    };

    const questions = defaultJevQuestions([...allowed]);
    for (const [scenario, state] of [["weak", weakState], ["strong", strongState]] as const) {
      const response = await callJevSystemOne({ state, questions, timeoutMs: 20_000 });
      if (!response.ok) throw new Error(`Jev ${scenario} failed: ${response.error}`);
      expect(response.access).toBe(models.access);
      expect(response.usage.inputTokens).toBeGreaterThan(0);
      expect(typeof response.model).toBe("string");
      expect(response.model.trim().length).toBeGreaterThan(0);

      const { answers } = response.raw as { answers: Record<string, { type: string }> };
      for (const [key, question] of Object.entries(questions)) {
        expect(answers[key]?.type).toBe(question.type);
      }

      const normalized = normalizeJevAnswers(response.raw, {
        allowedActions: [...allowed],
        provider: "jev",
        latencyMs: response.latencyMs,
      });
      if (!normalized.ok) throw new Error(`Jev ${scenario} normalization: ${normalized.detail}`);
      expect(allowed).toContain(normalized.result.action);
      expect(normalized.result.confidence).toBeGreaterThanOrEqual(0);
      expect(normalized.result.confidence).toBeLessThanOrEqual(1);

      const cost = estimateTokenCostUsd(
        response.model,
        response.usage.inputTokens,
        response.usage.outputTokens,
      );
      console.info(
        `[jev-live] ${scenario} latency=${response.latencyMs}ms model=${response.model} tokensIn=${response.usage.inputTokens} estUsd=${cost.toFixed(6)} action=${normalized.result.action}`,
      );
    }

    // Resolve the same provider as the client, including Gateway OIDC when needed.
    const { env } = await import("@/lib/env");
    const { resolveJevCredential } = await import("@/lib/adaptive/jev/access");
    const credential = await resolveJevCredential({
      mode: models.access,
      typesafeKey: env.TYPESAFE_API_KEY,
      gatewayKey: env.AI_GATEWAY_API_KEY,
      baseUrlOverride: env.JEV_BASE_URL,
      modelOverride: "definitely-not-a-real-jev-model-xyz",
    });
    if (!credential.access) throw new Error("Jev negative case requires a credential");
    expect(credential.access).toBe(models.access);

    // Invalid model → invalid_request, no retry
    const bad = await callJevSystemOne({
      state: weakState,
      questions: {
        is_ok: {
          type: "noul",
          instructions: "Is the student ready?",
          criteria: { true: "yes", false: "no" },
        },
      },
      timeoutMs: 15_000,
      credential,
    });
    expect(bad.ok).toBe(false);
    if (!bad.ok) {
      expect(bad.error).toBe("invalid_request");
      expect(bad.attempts).toBe(1);
      expect(bad.retryable).toBe(false);
    }
  });
});

// Dinamik import tüm paket koşarken 5 sn varsayılanını aşıyordu.
describe("Jev client without credential", { timeout: 30_000 }, () => {
  afterEach(() => {
    vi.unstubAllGlobals();
    vi.unstubAllEnvs();
    vi.resetModules();
  });

  it("returns missing_credential without sending any request", async () => {
    // Force direct mode so a signed-in runner cannot silently fall back to OIDC.
    vi.stubEnv("JEV_ACCESS", "typesafe");
    vi.stubEnv("TYPESAFE_API_KEY", undefined);
    vi.stubEnv("AI_GATEWAY_API_KEY", undefined);
    vi.stubEnv("VERCEL_OIDC_TOKEN", undefined);
    let requests = 0;
    vi.stubGlobal("fetch", async () => {
      requests++;
      throw new Error("No request allowed without credentials");
    });
    vi.resetModules();
    const { callJevSystemOne, defaultJevQuestions, listJevModels } = await import(
      "@/lib/adaptive/jev/client"
    );
    expect(await listJevModels()).toEqual({ ok: false, error: "missing_credential" });
    const r = await callJevSystemOne({
      state: {
        student: {
          exam_days_remaining: 1,
          session_minutes_remaining: 5,
          fatigue_signal: 0,
        },
        objective: {
          topic_id: "x",
          mastery: 0,
          mastery_confidence: 0,
          recent_accuracy: null,
          attempt_count: 0,
        },
        evidence: {
          last_answer_correct: null,
          hint_count: 0,
          repeated_misconception: false,
        },
        plan: { today_target: "x", behind_schedule: false },
        allowed_actions: ["practice", "teach"],
      },
      questions: defaultJevQuestions(["practice", "teach"]),
    });
    expect(r).toMatchObject({
      ok: false,
      error: "missing_credential",
      attempts: 0,
      retryable: false,
    });
    expect(requests).toBe(0);
  });
});
