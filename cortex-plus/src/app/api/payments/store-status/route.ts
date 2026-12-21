import { NextResponse } from "next/server";
import { z } from "zod";
import { withUser, type ApiContext } from "@/lib/api/guards";
import { storeOrderId, storeProductFor } from "@/lib/billing/revenuecat-webhook";
import { GO_PASS, isGoPassReceipt } from "@/lib/billing/store-products";
import { storeBillingFor } from "@/lib/billing/store-billing-config";
import { matchesStoreReceipt, trialReceipt } from "@/lib/billing/store-receipt";
import { planCredits, STORE_TRIAL_PLAN_SLUG, TOPUP_PACKS } from "@/lib/credits/config";
import { RECENT_PAYMENT_WINDOW_MS } from "@/lib/payments/activation";
import { nativePlatformFromUserAgent, type NativePlatform } from "@/lib/platform/native-ua";

const schema = z.object({
  productId: z.string().max(160).regex(/^[A-Za-z0-9._-]+(?::[A-Za-z0-9._-]+)?$/),
  transactionId: z.string().max(128).regex(/^[A-Za-z0-9._-]+$/),
}).strict();

type State = "pass" | "pending" | "subscription" | "credits" | "trial" | "refunded";
type Input = z.infer<typeof schema>;
type Identity = Input & { store: string };

function reply(state: State, status = 200) {
  return NextResponse.json({ state }, { status, headers: { "Cache-Control": "no-store" } });
}

// start_store_trial bir ödeme açmaz. Hesabın eski denemesi veya kaydedilip plana
// uygulanmayan bir bildirim, bu siparişin hakkının açıldığını göstermez.
async function trialState({ service, userId }: ApiContext, identity: Identity, order: string, since: string) {
  const trial = await service.from("store_trials")
    .select("original_transaction_id, ends_at")
    .eq("user_id", userId).eq("order_id", order).eq("plan_slug", STORE_TRIAL_PLAN_SLUG)
    .eq("subscription_applied", true).is("converted_at", null).is("cancelled_at", null)
    .gte("started_at", since).gt("ends_at", new Date().toISOString()).maybeSingle();
  if (trial.error) return reply("pending", 503);
  if (!trial.data) return reply("pending");
  const proof = await trialReceipt(service, {
    ...identity, userId, order, slug: STORE_TRIAL_PLAN_SLUG,
    originalId: trial.data.original_transaction_id, endsAt: trial.data.ends_at,
  });
  if (proof !== "match") return reply("pending", proof === "error" ? 503 : 200);
  const sub = await service.from("subscriptions").select("id, plans!inner(slug)")
    .eq("user_id", userId).eq("plans.slug", STORE_TRIAL_PLAN_SLUG).eq("status", "active")
    .eq("cancel_at_period_end", false).eq("trial_until", trial.data.ends_at)
    .eq("current_period_end", trial.data.ends_at).maybeSingle();
  if (sub.error) return reply("pending", 503);
  return reply(sub.data ? "trial" : "pending");
}

async function readStatus(ctx: ApiContext, platform: NativePlatform, { productId, transactionId }: Input) {
  const { service, userId } = ctx;
  const identity = { productId, transactionId, store: platform === "android" ? "PLAY_STORE" : "APP_STORE" };
  const product = storeProductFor(productId);
  const order = storeOrderId(transactionId);
  if (!product || !order) return reply("pending");
  // Go geri yüklemesinde iki saatten eski bir işlem de geçerli olabilir.
  // Yalnız tam eşleşen fiş, kredi ve hâlâ etkin olan aynı dönem kabul edilir.
  const pass = productId === GO_PASS.productId;
  const since = new Date(Date.now() - (pass ? GO_PASS.periodDays * 86_400_000 : RECENT_PAYMENT_WINDOW_MS)).toISOString();
  const payment = await service.from("payments").select("id, plan_id, status, plans!inner(slug), refunds(id)")
    .eq("user_id", userId).eq("beneficiary_user_id", userId).eq("merchant_oid", order)
    .eq("plans.slug", product.slug).gte("created_at", since).maybeSingle();
  if (payment.error) return reply("pending", 503);
  const row = payment.data;
  if (!row) {
    return product.slug === STORE_TRIAL_PLAN_SLUG ? trialState(ctx, identity, order, since) : reply("pending");
  }
  if (row.status !== "paid" && row.status !== "refunded") return reply("pending");

  // storeOrderId ayraçları siler. Ham kimliği URL'ye veya günlüğe yazmadan, aynı
  // anahtara inen iki işlemi saklanan mağaza bildirimiyle birbirinden ayır.
  const webhook = await service.from("payment_webhook_events").select("raw_payload")
    .eq("merchant_oid", order).eq("status", "success").not("processed_at", "is", null).maybeSingle();
  if (webhook.error) return reply("pending", 503);
  if (!matchesStoreReceipt(webhook.data?.raw_payload, identity)) return reply("pending");
  if (row.status === "refunded") return reply("refunded");
  if (row.refunds.length) return reply("pending");
  if (pass && !isGoPassReceipt(webhook.data?.raw_payload)) return reply("pending");

  // finalize_paytr_payment hak satırını siparişle birlikte yazar. Kredi farkı sıfır
  // olabilen dönem yenilemelerinde de teslim edilen miktar "amount" sütunundadır.
  const topup = product.kind === "consumable";
  const expected = topup ? TOPUP_PACKS.find(pack => pack.slug === product.slug)?.credits : planCredits(product.slug);
  const grant = await service.from("credit_ledger").select("amount, metadata")
    .eq("user_id", userId).eq("idempotency_key", "paytr:" + order)
    .eq("entry_type", topup ? "topup_grant" : "period_grant").maybeSingle();
  if (grant.error) return reply("pending", 503);
  const meta = grant.data?.metadata;
  if (!expected || grant.data?.amount !== expected || meta?.payment_id !== row.id || meta?.plan !== product.slug) {
    return reply("pending");
  }
  if (topup) return reply("credits");
  if (typeof meta.expires_at !== "string" || !(Date.parse(meta.expires_at) > Date.now())) return reply("pending");
  const sub = await service.from("subscriptions").select("id").eq("user_id", userId)
    .eq("plan_id", row.plan_id).eq("status", "active").eq("cancel_at_period_end", false)
    .eq("current_period_end", meta.expires_at).maybeSingle();
  if (sub.error) return reply("pending", 503);
  return reply(sub.data ? (pass ? "pass" : "subscription") : "pending");
}

export async function POST(request: Request) {
  const guard = await withUser(request, { scope: "store-payment-status", limit: 60, dailyLimit: 600 });
  if (!guard.ok) {
    guard.response.headers.set("Cache-Control", "no-store");
    return guard.response;
  }
  const platform = nativePlatformFromUserAgent(request.headers.get("user-agent"));
  if (!platform || !storeBillingFor(platform).live) return reply("pending");
  const input = schema.safeParse(await request.json().catch(() => null));
  if (!input.success) return reply("pending", 400);
  try {
    return await readStatus(guard.ctx, platform, input.data);
  } catch {
    return reply("pending", 503);
  }
}
