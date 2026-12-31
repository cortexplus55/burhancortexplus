/**
 * Sağlayıcı kesintisi (4 Aralık 2026, ürün sahibinin kararı: "açık mesaj, boşa deneme yok"). Canlı kayıt: 30 Kasım'da
 * model hesabının kredisi 1,5 dakika bitti; öğrenci "hazırlık sürüyor, yeniden dene" gördü ve ekran aynı işi bir kez
 * daha denedi. Şimdi kota cevabı görüldüğü an sunucu örneğinde iki dakika hatırlanır; düşen üretim açık bir cümleyle ve
 * kendiliğinden yeniden denemeden söylenir.
 */
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));
// Kota cevabında kurucuya e-posta ve Redis yazımı bu testin konusu değil.
vi.mock("@/lib/ai/provider-quota", () => ({ noteProviderQuotaExhausted: vi.fn(async () => "noted") }));
vi.mock("@/lib/supabase/server", () => ({ createClient: vi.fn(), createServiceClient: vi.fn() }));

import {
  guardedFetch,
  failoverModel,
  isQuotaExhaustedError,
  markProviderQuotaSeen,
  PROVIDER_QUOTA_LIVE_MS,
  providerQuotaLive,
  resetProviderQuotaLiveForTests,
} from "@/lib/ai/openai-client";
import { errorResponse } from "@/lib/api/guards";
import { describeGenerationFailure } from "@/lib/learning/generation-failure";
import { AUTO_RETRY_CODES, isRetryableFailure, postJsonWithRetry } from "@/lib/learning/generation-retry";
import { PROVIDER_UNAVAILABLE_CODE, PROVIDER_UNAVAILABLE_LINE } from "@/lib/learning/provider-unavailable";

const read = (path: string) => readFileSync(join(process.cwd(), path), "utf8");
const URL_CHAT = "https://api.openai.com/v1/chat/completions";
const chatBody = JSON.stringify({ model: "gpt-6-luna", messages: [] });

beforeEach(() => resetProviderQuotaLiveForTests());
afterEach(() => resetProviderQuotaLiveForTests());

describe("kota bitti anı", () => {
  it("kota cevabı görülünce iki dakika boyunca canlı sayılır, sonra söner", () => {
    expect(providerQuotaLive()).toBe(false);
    markProviderQuotaSeen(1_000_000);
    expect(providerQuotaLive(1_000_000 + 1_000)).toBe(true);
    expect(providerQuotaLive(1_000_000 + PROVIDER_QUOTA_LIVE_MS - 1)).toBe(true);
    expect(providerQuotaLive(1_000_000 + PROVIDER_QUOTA_LIVE_MS)).toBe(false);
  });

  it("istemci kota cevabını gördüğü anda (cevap dönmeden) işaretler; geçici hız sınırı 429'u işaretlemez", async () => {
    const quota = vi.fn(async () => new Response(JSON.stringify({ error: { code: "insufficient_quota", message: "You exceeded your current quota" } }), { status: 429 }));
    const quotaResponse = await guardedFetch(quota as never, null)(URL_CHAT, { method: "POST", body: chatBody });
    expect(quotaResponse.status).toBe(429);
    expect(providerQuotaLive()).toBe(true);

    resetProviderQuotaLiveForTests();
    // Hız sınırı (TPM/RPM) geçicidir: yedek modele geçilir, kesinti sayılmaz.
    const transient = vi.fn(async () => new Response(JSON.stringify({ error: { code: "rate_limit_exceeded" } }), { status: 429 }));
    await guardedFetch(transient as never, null)(URL_CHAT, { method: "POST", body: chatBody });
    expect(providerQuotaLive()).toBe(false);
  });

  it("SDK hata nesnesinde de aynı ayrım (sohbet ve çözücü bunu da okur)", () => {
    expect(isQuotaExhaustedError({ status: 429, code: "insufficient_quota" })).toBe(true);
    expect(isQuotaExhaustedError({ status: 429, code: "rate_limit_exceeded" })).toBe(false);
    expect(isQuotaExhaustedError({ status: 500, code: "insufficient_quota" })).toBe(false);
  });
});

describe("hata cevabı", () => {
  it("kesinti yokken düşen üretim eskisi gibi: generation_failed", async () => {
    const response = errorResponse(502, "generation_failed", { refunded: true });
    const body = await response.json();
    expect(response.status).toBe(502);
    expect(body.code).toBe("generation_failed");
    expect(body.refunded).toBe(true);
  });

  it("kota bittikten sonra aynı hata açık kesinti cevabına döner (503, aynı ek alanlar)", async () => {
    markProviderQuotaSeen();
    const response = errorResponse(502, "generation_failed", { refunded: true });
    const body = await response.json();
    expect(response.status).toBe(503);
    expect(body.code).toBe(PROVIDER_UNAVAILABLE_CODE);
    expect(body.error).toBe(PROVIDER_UNAVAILABLE_LINE);
    expect(body.refunded).toBe(true);
  });

  it("başka hata kodlarına dokunulmaz: yetersiz kredi, sırada bekleme, kaynak yok", async () => {
    markProviderQuotaSeen();
    for (const [status, code] of [[402, "INSUFFICIENT_CREDITS"], [503, "generation_busy"], [422, "source_unavailable"], [409, "operation_in_progress"]] as const) {
      const response = errorResponse(status, code);
      expect(response.status).toBe(status);
      expect((await response.json()).code).toBe(code);
    }
  });

  it("öğrenci cümlesi: nedeni söyler, krediyi güvenceye alır, markayı ya da tedarikçiyi anmaz", () => {
    expect(PROVIDER_UNAVAILABLE_LINE).toMatch(/geçici olarak yanıt veremiyor/);
    expect(PROVIDER_UNAVAILABLE_LINE).toMatch(/kredin düşmedi ya da iade edildi/);
    expect(PROVIDER_UNAVAILABLE_LINE).not.toMatch(/OpenAI|yapay zek|\bAI\b|kota|quota/i);
  });
});

describe("ekran: boşuna yeniden deneme yok", () => {
  it("kesinti kodu kendiliğinden yeniden denenen kodlardan değil; kalan üretim hataları eskisi gibi", () => {
    expect(AUTO_RETRY_CODES.has(PROVIDER_UNAVAILABLE_CODE)).toBe(false);
    expect(isRetryableFailure(503, PROVIDER_UNAVAILABLE_CODE)).toBe(false);
    expect(isRetryableFailure(502, "generation_failed")).toBe(true);
  });

  it("istek bir kez gider, ikinci deneme açılmaz", async () => {
    const fetchMock = vi.fn(async () => new Response(JSON.stringify({ error: PROVIDER_UNAVAILABLE_LINE, code: PROVIDER_UNAVAILABLE_CODE }), { status: 503 }));
    vi.stubGlobal("fetch", fetchMock);
    try {
      const result = await postJsonWithRetry("/api/learning/exam-prep/node", () => ({}), { delayMs: 0 });
      expect(result.retried).toBe(false);
      expect(result.res.status).toBe(503);
      expect(fetchMock).toHaveBeenCalledTimes(1);
    } finally {
      vi.unstubAllGlobals();
    }
  });

  it("öğrenciye giden açıklama: net cümle, 'tekrar dene' açık, çıkış yolu yok", () => {
    const failure = describeGenerationFailure(PROVIDER_UNAVAILABLE_CODE);
    expect(failure.message).toBe(PROVIDER_UNAVAILABLE_LINE);
    expect(failure.canRetryNow).toBe(true);
    expect(failure.retryMintsNewId).toBe(true);
    expect(failure.action).toBeUndefined();
  });
});

describe("sunucu uçları sözleşmesi", () => {
  it("sohbet: akış başlamış ya da başlamamış, iki yolda da kesinti cümlesi; hesap yoksa eski cümle", () => {
    const route = read("src/app/api/ai/chat/route.ts");
    const block = route.slice(route.indexOf("const providerDown ="), route.indexOf("Yanıt bu sefer gelmedi. Aynı soruyu yeniden deneyebilirsin; tamamlanmış"));
    expect(block).toContain("isQuotaExhaustedError(err) || providerQuotaLive()");
    expect(block).toContain("content: providerDown ? PROVIDER_UNAVAILABLE_LINE :");
    expect(block).toContain("code: PROVIDER_UNAVAILABLE_CODE");
    expect(route).toContain("Yanıt bu sefer tamamlanamadı. Aynı soruyu yeniden deneyebilirsin; kredin harcanmadı.");
  });

  it("soru çözücü: düşen çözüm kota bittiyse kesinti kodu, yoksa eski cümle", () => {
    const run = read("src/lib/solve/solve-run.ts");
    expect(run).toContain("if (isQuotaExhaustedError(error) || providerQuotaLive()) {");
    expect(run).toContain("code: PROVIDER_UNAVAILABLE_CODE, message: PROVIDER_UNAVAILABLE_LINE, status: 503");
    expect(run).toContain('code: "generation_failed", message: "Çözüm bu sefer gelmedi. Kredin düşmedi. Yeniden dene."');
  });

  it("yol etkinliği ucu bu işareti ortak hata cevabından alır (uçlarda ayrı ayrı değil)", () => {
    expect(read("src/lib/learning/node/generation.ts")).toContain('errorResponse(status, code, { refunded: true })');
    expect(read("src/lib/api/guards.ts")).toContain('if (code === "generation_failed" && providerQuotaLive())');
  });
});

it("yalnız başarılı yedek yanıtı bir kez bildirir ve ders bağlamını korur", async () => {
  const messages = [{ role:"system", content:"Öğretmen Bilge. Konu kesirler." },{ role:"user", content:"Neden?" }];
  const body = JSON.stringify({ model:"gpt-6-luna", messages });
  const backup = vi.fn();
  const inner = vi.fn().mockResolvedValueOnce(new Response(null,{status:503}))
    .mockResolvedValueOnce(new Response("hazır",{status:200}));
  const response = await guardedFetch(inner as never, null, backup)(URL_CHAT,{method:"POST",body});
  expect(response.ok).toBe(true);
  expect(JSON.parse(inner.mock.calls[1]![1].body).messages).toEqual(messages);
  expect(backup).toHaveBeenCalledTimes(1);
  expect(backup).toHaveBeenCalledWith(failoverModel());
  const down = vi.fn(async () => new Response(null,{ status:503 }));
  await guardedFetch(down as never,null,backup)(URL_CHAT,{method:"POST",body});
  expect(down).toHaveBeenCalledTimes(2);
  expect(backup).toHaveBeenCalledTimes(1);
});
