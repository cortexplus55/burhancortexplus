import "server-only";
import { NextResponse } from "next/server";
import type { SupabaseClient } from "@supabase/supabase-js";
import { isFeatureEnabled } from "@/lib/admin/feature-flags";
import { moderate, type ModerationDecision } from "@/lib/ai/moderation";
import { recordAbuse } from "@/lib/abuse/record";
import { SUPPORT_NOTE_DEDUPE_SECONDS, SUPPORT_SCOPE } from "@/lib/ai/chat-safety-context";
import { CRISIS_SPOKEN_MESSAGE, CRISIS_SUPPORT_MESSAGE, CRISIS_SUPPORT_PLAIN, HARMFUL_REQUEST_MESSAGE } from "@/lib/safety/crisis-copy";

/*
  Öğrenci girdisinin tek denetim kapısı (G3, 17 Aralık 2026; bayrak `moderation_v2`, öğrencinin hesabında). Sohbet ve
  soru çözücü kendi akışlarıyla denetleniyordu; tahta, Anlatarak Öğren, Eğitmene Sor, sohbetle kurulum, sözlü sınav
  ve canlı sesli öğretmen hiç denetlenmiyordu. Bu kapı onların öğrenci girdisini model çağrısından ve kredi
  ayırmadan ÖNCE denetler: kendine zarar sinyalinde içerik üretilmez, kredi düşmez, 183 ve 112 söylenir; dersle
  açıklanamayacak zararlı istekte kısa ret. Karar kuralı `moderation.ts`'deki `classify` (sohbetle aynı).

  Bayrak kapalıyken denetim çağrılmaz (bugünkü davranış). Denetim ucu düşerse `moderate` izin verir (sohbetle aynı yön).
*/

export const MODERATION_V2_FLAG = "moderation_v2";

export type InputScreen =
  | { blocked: false }
  | { blocked: true; action: "block" | "support"; plain: string; markdown: string; spoken: string; categories: string[] };

export type InputScreenDeps = {
  moderate: (input: { text: string; imageUrls?: string[] }) => Promise<ModerationDecision>;
  flag: (service: SupabaseClient, key: string, userId: string) => Promise<boolean>;
  record: typeof recordAbuse;
};

const DEFAULT_DEPS: InputScreenDeps = {
  moderate,
  flag: (service, key, userId) => isFeatureEnabled(service, key, userId),
  record: recordAbuse,
};

/** Bayrak bu öğrencide açık mı (okunamazsa kapalı). */
export async function moderationV2Enabled(service: SupabaseClient, userId: string, deps: InputScreenDeps = DEFAULT_DEPS): Promise<boolean> {
  return deps.flag(service, MODERATION_V2_FLAG, userId).catch(() => false);
}

export async function screenStudentInput(
  service: SupabaseClient,
  input: { userId: string; text: string; scope: string; request?: Request; imageUrls?: string[] },
  deps: InputScreenDeps = DEFAULT_DEPS,
): Promise<InputScreen> {
  const text = input.text.trim();
  if (!text && !input.imageUrls?.length) return { blocked: false };
  if (!(await moderationV2Enabled(service, input.userId, deps))) return { blocked: false };
  const verdict = await deps.moderate({ text, imageUrls: input.imageUrls });
  if (verdict.action !== "allow") {
    void deps.record({
      signal: "moderation",
      severity: verdict.action === "flag" ? "low" : "high",
      scope: input.scope,
      userId: input.userId,
      request: input.request,
      metadata: { categories: verdict.categories, outcome: verdict.action },
    });
  }
  if (verdict.action === "support") {
    // Sohbet sonraki turda "genel duygu ifadesini" hafife almasın (son 24 saat; `recentSupportVerdict`).
    void deps.record({
      signal: "moderation",
      severity: "high",
      scope: SUPPORT_SCOPE,
      userId: input.userId,
      request: input.request,
      dedupeSeconds: SUPPORT_NOTE_DEDUPE_SECONDS,
      metadata: { outcome: verdict.action, via: input.scope },
    });
    return { blocked: true, action: "support", plain: CRISIS_SUPPORT_PLAIN, markdown: CRISIS_SUPPORT_MESSAGE, spoken: CRISIS_SPOKEN_MESSAGE, categories: verdict.categories };
  }
  if (verdict.action === "block") {
    return { blocked: true, action: "block", plain: HARMFUL_REQUEST_MESSAGE, markdown: HARMFUL_REQUEST_MESSAGE, spoken: HARMFUL_REQUEST_MESSAGE, categories: verdict.categories };
  }
  return { blocked: false };
}

/** JSON yollarının güvenli cevabı: kredi düşmedi, içerik üretilmedi; ekran metni `error` alanında (düz). */
export function blockedInputResponse(screen: Extract<InputScreen, { blocked: true }>): NextResponse {
  return NextResponse.json(
    {
      error: screen.plain,
      message: screen.plain,
      code: screen.action === "support" ? "safety_support" : "safety_block",
      creditsUsed: 0,
    },
    { status: 422, headers: { "X-Credits-Used": "0" } },
  );
}
