import "server-only";
import { createHmac, randomUUID, timingSafeEqual } from "node:crypto";
import type { SupabaseClient } from "@supabase/supabase-js";
import { env } from "@/lib/env";
import { CREDIT_COSTS } from "@/lib/credits/config";
import { spendableCredits } from "@/lib/credits/spendable-server";
import { spendBreakerState } from "@/lib/billing/spend-breaker";
import { heavyAiProtectionActive } from "@/lib/founder-cockpit/breaker";
import { poolSliceForTopic } from "@/lib/content-pool/serve";
import { prepTopicMatch } from "@/lib/learning/prep-topic-lookup";
import { difficultyFromFamiliarity } from "@/lib/learning/lesson-open";
import { buildingPayload } from "@/lib/learning/lesson-build";
import { creditIdempotencyKeyForStart } from "@/lib/learning/attempt-lifecycle";
import { DEFAULT_FAMILIARITY, DEFAULT_MOOD, parseFamiliarity, type Familiarity } from "@/lib/learning/session-signals";
import { canIssuePrefetch } from "@/lib/credits/cost-cap";

/**
 * İlk dersin önden yazımı (10 Aralık 2026, T-2; ürün sahibinin kararı). "Önceden üretim yok" kuralının (3 Aralık 2026)
 * TEK istisnası: hesabın İLK hazırlığı kurulunca yolun ilk ders adımı yanıttan sonra arkada, kredisiz yazılır ve
 * `exam_prep_prefetch`'te bekler. Öğrenci açınca 5 Kredi düşer; yazım sürerken açarsa yazım devralınır (ikinci kez
 * yazılmaz). Açılmayan dersin model maliyeti bizde (kullanım kodu `LESSON_PREFETCH`); 14 gün açılmayan kayıt günlük
 * bakımda silinir. İkinci hazırlık, ikinci ders, test/kart/podcast hiçbir zaman önceden yazılmaz (bekçi test).
 *
 * Kapı üç katlı: (1) kurulumda uygunluk (`decideFirstLessonPrefetch`) ve düğüme işaret (`firstLessonPrefetch`),
 * (2) iç istek sunucunun imzalı kısa ömürlü başlığıyla (öğrencinin çerezi taşınmaz), (3) yazım yalnız işaretli ders
 * düğümünde. Öğrencinin açılışı yalnız işaretli düğümde bu tabloya bakar: öbür açılışların sorgu sırası değişmez.
 */

export const FIRST_LESSON_PREFETCH_HEADER = "x-cp-first-lesson-prefetch";
/** Düğümün `session_meta` işareti: bu düğüm hesabın tek önden yazılan dersi. */
export const FIRST_LESSON_PREFETCH_META = "firstLessonPrefetch";
const TOKEN_TTL_MS = 2 * 60_000;
/** İlerlemeyen "creating" satırı bu kadar sonra ölü sayılır (eski önceden yazımla aynı ölçü). */
export const FIRST_LESSON_STALE_MS = 3 * 60_000;
/** Öğrenci açılışı, yazımı yeni başlamış dersin ilk ekranını en çok bu kadar bekler; sonra soğuk yazıma geçer. */
export const FIRST_LESSON_ADOPT_WAIT_MS = 20_000;
/** Açılmayan hazır ders bu kadar gün sonra günlük bakımda silinir. */
export const FIRST_LESSON_PREFETCH_TTL_DAYS = 14;
/** Hazırlık sayılmayan kayıt türleri (yazılı deneme aracının geçici hazırlığı, hedef puan kaydı). */
const NOT_A_PREP: readonly string[] = ["deneme", "hedef"];

const TABLE = "exam_prep_prefetch";

function secret(): string | null {
  return env.APP_SECRET || null;
}

function sign(payload: string, key: string): string {
  return createHmac("sha256", key).update(`first-lesson-prefetch:${payload}`).digest("hex");
}

/** İç isteğin başlığı: `kullanıcı.düğüm.bitiş.imza`. Sır yoksa null (önden yazım hiç başlamaz). */
export function firstLessonPrefetchToken(userId: string, nodeId: string, now = Date.now()): string | null {
  const key = secret();
  if (!key) return null;
  const payload = `${userId}.${nodeId}.${now + TOKEN_TTL_MS}`;
  return `${payload}.${sign(payload, key)}`;
}

/** Geçerli imza → çağıranın kimliği. Süresi geçmiş ya da bozuk imza → null. Sabit sürede karşılaştırılır. */
export function verifyFirstLessonPrefetchToken(token: string | null, now = Date.now()): { userId: string; nodeId: string } | null {
  const key = secret();
  if (!key || !token) return null;
  const parts = token.split(".");
  if (parts.length !== 4) return null;
  const [userId, nodeId, exp, mac] = parts as [string, string, string, string];
  const expected = sign(`${userId}.${nodeId}.${exp}`, key);
  if (mac.length !== expected.length) return null;
  if (!timingSafeEqual(Buffer.from(mac), Buffer.from(expected))) return null;
  if (!(Number(exp) > now)) return null;
  return { userId, nodeId };
}

/** Düğüm önden yazılacak ilk ders mi (kurulumun koyduğu işaret). */
export function isFirstLessonPrefetchNode(sessionMeta: unknown): boolean {
  return Boolean(
    sessionMeta &&
      typeof sessionMeta === "object" &&
      !Array.isArray(sessionMeta) &&
      (sessionMeta as Record<string, unknown>)[FIRST_LESSON_PREFETCH_META] === true,
  );
}

/** Öğrencinin açılış kredisinin anahtarı. İlerleme yoklaması (`progress`) aynı ekle iade eder. */
export function firstLessonCreditKey(input: { userId: string; nodeId: string; clientRequestId: string }): string {
  return `${creditIdempotencyKeyForStart(input)}_prefetched`;
}

/**
 * Aşinalık dersin nereden başlayacağını belirliyor. Hazır ders, öğrencinin seçimi aynı kuşaktaysa kullanılır;
 * değilse soğuk yazıma geçilir.
 */
export function familiarityBand(level: Familiarity): "weak" | "mid" | "strong" {
  if (level === "new" || level === "heard") return "weak";
  if (level === "good" || level === "confident") return "strong";
  return "mid";
}

export type FirstLessonFacts = {
  /** Hesabın bu hazırlık dışındaki hazırlık sayısı (deneme ve hedef kaydı sayılmaz). */
  otherPreps: number;
  /** Hesapta daha önce önden yazım olmuş mu (kullanım kaydı ya da tablo satırı). */
  prefetchedBefore: boolean;
  /** Yolun ilk ders adımı; yoksa null. */
  lessonNode: { id: string; status: string | null } | null;
  /** O düğümde kayıt açılmış mı (öğrenci zaten açtı). */
  nodeOpened: boolean;
  /** Ders hazır müfredat havuzundan açılacak mı (model çağrısı yok, önden yazıma gerek yok). */
  poolServed: boolean;
  /** Öğrencinin harcayabileceği kredi (kurucu: sonsuz). */
  spendable: number;
  breakerTripped: boolean;
  protectionActive: boolean;
  /** K1: aylık maliyet tavanı doldu (yalnız credit_tariff_v2 açıkken). */
  costCapReached?: boolean;
  /** İç isteği imzalayacak sır var mı. */
  canSign: boolean;
};

export type FirstLessonDecision = { ok: true; nodeId: string } | { ok: false; reason: string };

/** Saf karar: yalnız ilk hazırlığın ilk ders adımı, kredisi dersin bedeline yeten ve sigortası kapalı hesapta. */
export function decideFirstLessonPrefetch(facts: FirstLessonFacts): FirstLessonDecision {
  if (!facts.canSign) return { ok: false, reason: "no_secret" };
  if (facts.otherPreps > 0) return { ok: false, reason: "not_first_prep" };
  if (facts.prefetchedBefore) return { ok: false, reason: "prefetched_before" };
  if (!facts.lessonNode) return { ok: false, reason: "no_lesson" };
  if (facts.lessonNode.status === "done" || facts.lessonNode.status === "hidden" || facts.lessonNode.status === "skipped") {
    return { ok: false, reason: "lesson_closed" };
  }
  if (facts.nodeOpened) return { ok: false, reason: "lesson_opened" };
  if (facts.poolServed) return { ok: false, reason: "pool_lesson" };
  if (!(facts.spendable >= CREDIT_COSTS.lesson)) return { ok: false, reason: "insufficient_credits" };
  if (facts.breakerTripped) return { ok: false, reason: "spend_cap" };
  if (facts.protectionActive) return { ok: false, reason: "protection_mode" };
  if (facts.costCapReached) return { ok: false, reason: "cost_cap" };
  return { ok: true, nodeId: facts.lessonNode.id };
}

async function countRows(query: PromiseLike<{ data: unknown[] | null; error: unknown }>): Promise<number> {
  const { data, error } = await query;
  if (error) throw error;
  return data?.length ?? 0;
}

/** Düğümün konusunun kurulumda kaydedilen aşinalığı; yoksa varsayılan. */
export async function nodeFamiliarity(service: SupabaseClient, prepId: string, sessionMeta: unknown): Promise<Familiarity> {
  const meta = sessionMeta as { topicId?: unknown } | null;
  const topicId = meta && typeof meta.topicId === "string" ? meta.topicId : null;
  const match = topicId ? prepTopicMatch(topicId) : null;
  if (!match) return DEFAULT_FAMILIARITY;
  const { data } = await service
    .from("exam_prep_topics")
    .select("familiarity")
    .eq("exam_prep_id", prepId)
    .or(match)
    .limit(1)
    .maybeSingle();
  return parseFamiliarity(data?.familiarity ?? DEFAULT_FAMILIARITY);
}

/** Kurulumun bütün okumaları; biri düşerse önden yazım yok (hata, olmayan bir izni açmasın). */
export async function loadFirstLessonFacts(
  service: SupabaseClient,
  input: { userId: string; prepId: string },
): Promise<{ facts: FirstLessonFacts; lessonMeta: unknown } | null> {
  try {
    const [prepRow, otherPreps, usageBefore, rowBefore, lessonRow] = await Promise.all([
      service.from("exam_preps").select("learning_preferences").eq("id", input.prepId).eq("user_id", input.userId).maybeSingle(),
      countRows(
        service
          .from("exam_preps")
          .select("id")
          .eq("user_id", input.userId)
          .neq("id", input.prepId)
          // `exam_type` NOT NULL (init göçü): `not in` her gerçek hazırlığı sayar.
          .not("exam_type", "in", `(${NOT_A_PREP.join(",")})`)
          .limit(1),
      ),
      countRows(
        service.from("ai_usage_events").select("id").eq("user_id", input.userId).eq("action_code", "LESSON_PREFETCH").limit(1),
      ),
      countRows(service.from(TABLE).select("node_id").eq("user_id", input.userId).limit(1)),
      service
        .from("exam_prep_nodes")
        .select("id, status, session_meta")
        .eq("exam_prep_id", input.prepId)
        .eq("kind", "lesson")
        .order("sort_order")
        .limit(1)
        .maybeSingle(),
    ]);
    if (prepRow.error || !prepRow.data || lessonRow.error) return null;
    const node = lessonRow.data as { id: string; status: string | null; session_meta: unknown } | null;
    const topicTitle =
      node?.session_meta && typeof node.session_meta === "object"
        ? String((node.session_meta as { topicTitle?: unknown }).topicTitle ?? "")
        : "";
    const [opened, spendable, breaker, protection, prefetchAllowed] = await Promise.all([
      node ? countRows(service.from("exam_prep_node_attempts").select("id").eq("node_id", node.id).limit(1)) : Promise.resolve(0),
      spendableCredits(service, input.userId),
      spendBreakerState(service).then((state) => state.tripped),
      heavyAiProtectionActive(service),
      canIssuePrefetch(service, input.userId).catch(() => true),
    ]);
    return {
      facts: {
        otherPreps,
        prefetchedBefore: usageBefore > 0 || rowBefore > 0,
        lessonNode: node ? { id: node.id, status: node.status } : null,
        nodeOpened: opened > 0,
        poolServed: Boolean(poolSliceForTopic(prepRow.data.learning_preferences, topicTitle)),
        spendable,
        breakerTripped: breaker,
        protectionActive: protection,
        costCapReached: !prefetchAllowed,
        canSign: Boolean(secret()),
      },
      lessonMeta: node?.session_meta ?? null,
    };
  } catch (error) {
    console.warn("first_lesson_prefetch_facts_failed", { cause: error instanceof Error ? error.message.slice(0, 120) : "unknown" });
    return null;
  }
}

/**
 * Kurulum yanıtından sonra (`after`): uygunsa ilk ders düğümünü işaretler ve yazımı imzalı iç istekle başlatır.
 * Yazım ayrı bir fonksiyonda kendi süresiyle koşar; bu çağrı beklemez. Hiçbir zaman atmaz.
 */
export async function requestFirstLessonPrefetch(
  service: SupabaseClient,
  input: { origin: string; userId: string; prepId: string },
  deps: { fetch?: typeof fetch } = {},
): Promise<FirstLessonDecision> {
  try {
    const loaded = await loadFirstLessonFacts(service, input);
    if (!loaded) return { ok: false, reason: "facts_unavailable" };
    const decision = decideFirstLessonPrefetch(loaded.facts);
    if (!decision.ok) {
      console.info("first_lesson_prefetch_skipped", { reason: decision.reason });
      return decision;
    }
    const meta =
      loaded.lessonMeta && typeof loaded.lessonMeta === "object" && !Array.isArray(loaded.lessonMeta)
        ? (loaded.lessonMeta as Record<string, unknown>)
        : {};
    const { error: flagError } = await service
      .from("exam_prep_nodes")
      .update({ session_meta: { ...meta, [FIRST_LESSON_PREFETCH_META]: true } })
      .eq("id", decision.nodeId)
      .eq("exam_prep_id", input.prepId);
    if (flagError) return { ok: false, reason: "flag_failed" };
    const token = firstLessonPrefetchToken(input.userId, decision.nodeId);
    if (!token) return { ok: false, reason: "no_secret" };
    const familiarity = await nodeFamiliarity(service, input.prepId, meta).catch(() => DEFAULT_FAMILIARITY);
    await (deps.fetch ?? fetch)(`${input.origin}/api/learning/exam-prep/node`, {
      method: "POST",
      headers: { "content-type": "application/json", [FIRST_LESSON_PREFETCH_HEADER]: token },
      body: JSON.stringify({
        prepId: input.prepId,
        nodeId: decision.nodeId,
        action: "start",
        familiarity,
        mood: DEFAULT_MOOD,
        difficulty: difficultyFromFamiliarity(familiarity),
        lessonFormat: 3,
        clientRequestId: randomUUID(),
      }),
      // Yazım dakikalar sürer; beklemiyoruz. Bağlantı kopsa da öteki fonksiyon işini bitirir.
      signal: AbortSignal.timeout(8_000),
    }).catch(() => undefined);
    console.info("first_lesson_prefetch_requested", { nodeId: decision.nodeId });
    return decision;
  } catch (error) {
    console.error("first_lesson_prefetch_request_failed", { cause: error instanceof Error ? error.message.slice(0, 160) : "unknown" });
    return { ok: false, reason: "request_failed" };
  }
}

/** Yazıma başlamadan düğümü sahiplen. Başka bir yazım sürüyorsa false; ölü (bayat) yazım devralınır. */
export async function claimFirstLessonSlot(
  service: SupabaseClient,
  row: { nodeId: string; prepId: string; userId: string; topicId: string | null; familiarity: Familiarity },
): Promise<boolean> {
  const record = {
    node_id: row.nodeId,
    exam_prep_id: row.prepId,
    user_id: row.userId,
    topic_id: row.topicId,
    familiarity: row.familiarity,
    status: "creating",
    payload: null,
    created_at: new Date().toISOString(),
    updated_at: new Date().toISOString(),
  };
  const inserted = await service.from(TABLE).insert(record);
  if (!inserted.error) return true;
  const { data } = await service
    .from(TABLE)
    .update(record)
    .eq("node_id", row.nodeId)
    .eq("status", "creating")
    .lt("updated_at", new Date(Date.now() - FIRST_LESSON_STALE_MS).toISOString())
    .select("node_id");
  return Boolean(data?.length);
}

export async function dropFirstLessonPrefetch(service: SupabaseClient, nodeId: string): Promise<void> {
  await service.from(TABLE).delete().eq("node_id", nodeId).then(undefined, () => undefined);
}

/** Yazımı devralmış öğrenci kaydı (önden yazım her kavramda onu da günceller). */
export async function adoptedFirstLessonAttempt(
  service: SupabaseClient,
  nodeId: string,
): Promise<{ id: string; generationId: string; clientRequestId: string | null; userId: string } | null> {
  const { data } = await service
    .from("exam_prep_node_attempts")
    .select("id, generation_id, client_request_id, user_id, payload")
    .eq("node_id", nodeId)
    .eq("status", "active")
    .order("created_at", { ascending: false })
    .limit(1)
    .maybeSingle();
  const payload = data?.payload as { adoptedPrefetch?: unknown } | null | undefined;
  if (!data?.id || payload?.adoptedPrefetch !== true) return null;
  return {
    id: data.id as string,
    generationId: data.generation_id as string,
    clientRequestId: (data.client_request_id as string | null) ?? null,
    userId: data.user_id as string,
  };
}

/** Önden yazımın denetlenmiş kısmı: hazır ders satırına (ve devralındıysa öğrencinin kaydına). */
export async function publishFirstLessonPartial(
  service: SupabaseClient,
  nodeId: string,
  payload: Record<string, unknown>,
  now = Date.now(),
): Promise<void> {
  const partial = buildingPayload(payload, now);
  await service
    .from(TABLE)
    .update({ payload: partial, updated_at: new Date(now).toISOString() })
    .eq("node_id", nodeId)
    .eq("status", "creating")
    .then(undefined, () => undefined);
  const adopted = await adoptedFirstLessonAttempt(service, nodeId).catch(() => null);
  if (adopted) {
    await service
      .from("exam_prep_node_attempts")
      .update({ payload: { ...partial, adoptedPrefetch: true }, updated_at: new Date(now).toISOString() })
      .eq("id", adopted.id)
      .eq("generation_id", adopted.generationId)
      .then(undefined, () => undefined);
  }
}

/** Yazım bitti. Bu arada öğrenci dersi kendisi (soğuk) açtıysa hazır ders atılır. */
export async function storeFirstLessonReady(service: SupabaseClient, nodeId: string, payload: Record<string, unknown>): Promise<boolean> {
  const { data: attempts } = await service.from("exam_prep_node_attempts").select("id").eq("node_id", nodeId).limit(1);
  if (attempts?.length) {
    await dropFirstLessonPrefetch(service, nodeId);
    return false;
  }
  const { error } = await service
    .from(TABLE)
    .update({ status: "ready", payload, updated_at: new Date().toISOString() })
    .eq("node_id", nodeId)
    .eq("status", "creating");
  return !error;
}

export type FirstLessonRow =
  | { status: "ready" }
  | { status: "building"; payload: Record<string, unknown> | null; claimedAt: number };

/**
 * Öğrencinin açılışında: hazır mı, yazılıyor mu (yayımlanmış kısmıyla). Aşinalık kuşağı tutmazsa ya da yazım ölüyse
 * null (öğrenci soğuk yazıma geçer). Yayımlanmış kısım yoksa ve yazım yeniyse `waitMs` kadar beklenir.
 */
export async function peekFirstLessonPrefetch(
  service: SupabaseClient,
  input: { userId: string; nodeId: string; familiarity: Familiarity; waitMs?: number },
  now: () => number = Date.now,
  sleep: (ms: number) => Promise<void> = (ms) => new Promise((resolve) => setTimeout(resolve, ms)),
): Promise<FirstLessonRow | null> {
  const deadline = now() + (input.waitMs ?? 0);
  for (;;) {
    const { data } = await service
      .from(TABLE)
      .select("familiarity, status, payload, updated_at")
      .eq("node_id", input.nodeId)
      .eq("user_id", input.userId)
      .maybeSingle();
    if (!data) return null;
    if (familiarityBand(parseFamiliarity(data.familiarity)) !== familiarityBand(input.familiarity)) return null;
    if (data.status === "ready") return { status: "ready" };
    const claimedAt = Date.parse(String(data.updated_at ?? ""));
    if (!Number.isFinite(claimedAt) || now() - claimedAt >= FIRST_LESSON_STALE_MS) return null;
    const payload = data.payload && typeof data.payload === "object" ? (data.payload as Record<string, unknown>) : null;
    if (payload?.type === "lesson") return { status: "building", payload, claimedAt };
    if (now() >= deadline) return null;
    await sleep(1_000);
  }
}

/** Hazır dersi tek seferlik al (siler). Aynı anda iki açılışta yalnız biri alır. */
export async function takeFirstLessonReady(
  service: SupabaseClient,
  input: { userId: string; nodeId: string },
): Promise<{ payload: Record<string, unknown>; topicId: string | null } | null> {
  const { data } = await service
    .from(TABLE)
    .delete()
    .eq("node_id", input.nodeId)
    .eq("user_id", input.userId)
    .eq("status", "ready")
    .select("payload, topic_id")
    .maybeSingle();
  if (!data?.payload || typeof data.payload !== "object") return null;
  return { payload: data.payload as Record<string, unknown>, topicId: (data.topic_id as string | null) ?? null };
}

/** Günlük bakım: 14 gündür açılmayan önden yazım silinir (ölü "creating" satırları da). Silinen satır sayısı. */
export async function cleanupFirstLessonPrefetch(service: SupabaseClient, now = Date.now()): Promise<number> {
  const before = new Date(now - FIRST_LESSON_PREFETCH_TTL_DAYS * 24 * 60 * 60_000).toISOString();
  const { data, error } = await service.from(TABLE).delete().lt("created_at", before).select("node_id");
  if (error) {
    console.warn("first_lesson_prefetch_cleanup_failed", { cause: error.message.slice(0, 120) });
    return 0;
  }
  return data?.length ?? 0;
}
