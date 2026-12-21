import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import { storeProductFor } from "@/lib/billing/revenuecat-webhook";
import { acceptsStoreEnvironment } from "@/lib/billing/store-environment";

type Identity = {
  transactionId: string | null;
  productId: string | null;
  store: string | null;
  environment?: string | null;
};

/** Play temel ürünü ya da temel ürün:plan gönderir. İki açık plan kodunu asla birbirine eşleme. */
export function matchesStoreReceipt(payload: unknown, expected: Identity): boolean {
  const raw = payload as Record<string, unknown> | null;
  if (raw?.provider !== "revenuecat" || !expected.transactionId || raw.transaction_id !== expected.transactionId ||
      !acceptsStoreEnvironment(raw.environment) ||
      (expected.environment !== undefined && raw.environment !== expected.environment) ||
      (raw.store !== "PLAY_STORE" && raw.store !== "APP_STORE") || raw.store !== expected.store ||
      typeof raw.product_id !== "string" || !storeProductFor(raw.product_id)) return false;
  const product = expected.productId;
  // Ürün taşımayan iade için kimlik, mağaza ve özgün fişin ürünü ayrıca doğrulanır.
  if (product === null || product === raw.product_id) return true;
  if (raw.store !== "PLAY_STORE") return false;
  const [base, variant] = product.includes(":") ? [raw.product_id, product] : [product, raw.product_id];
  return !base.includes(":") && variant.startsWith(base + ":") && /^[A-Za-z0-9._-]+$/.test(variant.slice(base.length + 1));
}

/** Ücretsiz denemede ödeme fişi yok. Yalnız ilk bildirimin sunucudaki kaydı mağaza ve ortamı kanıtlar. */
export async function trialReceipt(service: SupabaseClient, expected: Identity & {
  userId: string;
  order: string;
  slug: string;
  endsAt: string;
  originalId: string | null;
}): Promise<"match" | "mismatch" | "missing" | "error"> {
  if (!expected.transactionId) return "mismatch";
  const { data, error } = await service.from("audit_logs").select("metadata")
    .eq("actor_id", expected.userId).eq("action", "subscription.store_trial_started")
    .eq("entity_type", "payment").eq("entity_id", expected.transactionId).maybeSingle();
  if (error) return "error";
  if (!data) return "missing";
  const raw = data.metadata;
  return matchesStoreReceipt(raw, expected) && raw.type === "INITIAL_PURCHASE" && raw.subscription === "trial" &&
    raw.original_transaction_id === expected.originalId && raw.order === expected.order && raw.slug === expected.slug &&
    typeof raw.ends_at === "string" && Date.parse(raw.ends_at) === Date.parse(expected.endsAt) ? "match" : "mismatch";
}
