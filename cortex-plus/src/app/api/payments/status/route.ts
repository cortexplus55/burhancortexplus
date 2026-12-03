import { NextResponse } from "next/server";
import type { SupabaseClient } from "@supabase/supabase-js";
import { withUser } from "@/lib/api/guards";
import { getUserEntitlements } from "@/lib/billing/entitlements";
import {
  RECENT_PAYMENT_WINDOW_MS,
  recentPaymentStatus,
  relevantPaymentRow,
  type ActivationStatus,
  type PurchaseInfo,
} from "@/lib/payments/activation";
import { purchasableKind } from "@/lib/payments/purchasable";
import { planCredits } from "@/lib/credits/config";

export const dynamic = "force-dynamic";

const NO_STORE = { "Cache-Control": "no-store" };

type Row = { status?: string | null; created_at?: string | null; plan_id?: string | null };

/**
 * Ödeme dönüşü ekranının yokladığı durum (31 Ekim 2026): paket açık mı ve son iki saatin ödemesi ödendi mi. Yalnız
 * okur; model çağrısı yok. `/odeme/basarili` 20 sn boyunca 1,5 sn'de bir sorar (tur başına ~14 istek); "Tekrar kontrol
 * et" yeni tur açar. Dakikada 60 bunu rahat taşır, elle döngüye sokulan sekme de sınıra takılır.
 *
 * 3 Aralık 2026 (Merkezi Kredi): Ek Kredi de aynı ekrandan doğrulanır (`payments.status = paid`); cevaba ödemenin türü
 * (`purchase`: paket ya da Ek Kredi ve kredi miktarı) eklendi. Plan okunamazsa alan yok, karar yine ödeme satırından.
 */
export async function GET(request: Request) {
  const guard = await withUser(request, { scope: "payment-status", limit: 60, dailyLimit: 600 });
  if (!guard.ok) return guard.response;
  const { userId, service } = guard.ctx;

  const now = Date.now();
  try {
    const [entitlements, { data: rows, error }] = await Promise.all([
      getUserEntitlements(service, userId),
      service
        .from("payments")
        .select("status, created_at, plan_id")
        .eq("user_id", userId)
        .gte("created_at", new Date(now - RECENT_PAYMENT_WINDOW_MS).toISOString())
        .order("created_at", { ascending: false })
        .limit(10),
    ]);
    // Okuma düştüyse "ödeme yok" demeyiz: o cevap Plus'ı olan öğrenciyi yanlışlıkla "hazır" sayardı.
    if (error) {
      return NextResponse.json({ error: "Durum şu an okunamadı." }, { status: 503, headers: NO_STORE });
    }

    const list = (rows ?? []) as Row[];
    const body: ActivationStatus = {
      plus: entitlements.isPremium,
      plan: entitlements.planName,
      badge: entitlements.badge,
      payment: recentPaymentStatus(list, now),
      purchase: await purchaseOf(service, relevantPaymentRow(list, now)),
    };
    return NextResponse.json(body, { headers: NO_STORE });
  } catch {
    // Ekran bu cevapta sessizce yeniden sorar; öğrenciye hata gösterilmez.
    return NextResponse.json({ error: "Durum şu an okunamadı." }, { status: 503, headers: NO_STORE });
  }
}

async function purchaseOf(service: SupabaseClient, row: Row | null): Promise<PurchaseInfo | null> {
  if (!row?.plan_id) return null;
  try {
    const { data: plan, error } = await service
      .from("plans")
      .select("slug, is_premium, billing_period, tier, credit_amount")
      .eq("id", row.plan_id)
      .maybeSingle();
    if (error || !plan) return null;
    const kind = purchasableKind(plan);
    if (!kind) return null;
    const credits = kind === "topup" ? Number(plan.credit_amount ?? 0) || null : planCredits(plan.slug);
    return { kind, credits };
  } catch {
    return null;
  }
}
