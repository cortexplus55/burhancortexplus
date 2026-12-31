import { studentLedger } from "@/lib/credits/ledger-status";
import { NextResponse } from "next/server";
import { creditTariff } from "@/lib/credits/tariff";
import { loadCreditForecast } from "@/lib/credits/forecast-server";
import { withUser } from "@/lib/api/guards";
import { readCreditWallet } from "@/lib/credits/service";
import { freePreview } from "@/lib/billing/free-preview";
import { ensureFreeDailyCredits, freeDailySummaryFlag } from "@/lib/credits/free-plan";
import { requestDeviceHash } from "@/lib/abuse/device-id";
import { hashIp, requestIp } from "@/lib/abuse/record";
import { grantWelcomeWithNotice, shouldTryLazyWelcome } from "@/lib/credits/welcome";
import { LEDGER_ENTRY_TYPES, type LedgerRow, type WalletSummary } from "@/lib/credits/wallet-view";

export const dynamic = "force-dynamic";

const NO_STORE = { "Cache-Control": "no-store" };

/**
 * Kredi cüzdanı (3 Aralık 2026, Merkezi Kredi): üst çubuktaki gösterge (`?ozet=1`, yalnız iki havuz) ve "Kredi &
 * Kullanım" penceresi (son 20 defter kaydıyla). Yalnız oturumlu öğrencinin kendi satırları; yalnız okur. Tek istisna
 * tembel hoş geldin hediyesi: hesap doğrulanmış ve hediye verilmemişse burada da bir kez denenir (SQL doğrulamayı ve
 * tekilliği kendisi sınar).
 */
export async function GET(request: Request) {
  const guard = await withUser(request, { scope: "credit-wallet", limit: 90, dailyLimit: 3000 });
  if (!guard.ok) return guard.response;
  const { userId, service, isAdmin } = guard.ctx;
  const summaryOnly = new URL(request.url).searchParams.get("ozet") === "1";

  try {
    // K4: ücretsiz planın günlük kredisi (bayrak free_daily_credits; kapalıyken hiçbir şey yazmaz).
    const daily = await ensureFreeDailyCredits(service, {
      userId,
      deviceHash: await requestDeviceHash({ issue: true }),
      ipHash: hashIp(requestIp(request)),
    });
    let wallet = await readCreditWallet(service, userId);
    if (!wallet) {
      return NextResponse.json({ error: "Kredi bilgisi şu an okunamadı." }, { status: 503, headers: NO_STORE });
    }

    let welcomeGranted = 0;
    if (!wallet.welcomeGranted && shouldTryLazyWelcome(userId)) {
      const result = await grantWelcomeWithNotice(service, userId);
      if (result.granted > 0) {
        welcomeGranted = result.granted;
        wallet = (await readCreditWallet(service, userId)) ?? wallet;
      }
    }

    // Kurucu ve yönetici sınırsız (SQL `deduct_user_credits` ile aynı kural); "Ücretsiz gibi gör" açıkken değil.
    const unlimited = isAdmin && !(await freePreview(service, userId).catch(() => null));
    const summary: WalletSummary = {
      periodCredits: wallet.periodCredits,
      periodCreditsTotal: wallet.periodCreditsTotal,
      periodExpiresAt: wallet.periodExpiresAt,
      bonusTopupCredits: wallet.bonusTopupCredits,
      totalCredits: wallet.totalCredits,
      unlimited,
      ...(daily.reason === "flag_off" || daily.reason === "paid" ? {} : await freeDailySummaryFlag(service, userId)),
    };

    if (summaryOnly) {
      return NextResponse.json({ wallet: summary, welcomeGranted }, { headers: NO_STORE });
    }

    const { data: rows, error } = await service
      .from("credit_ledger")
      .select("id, created_at, entry_type, delta, amount, feature_key, action_code, idempotency_key, reference_id, metadata")
      .eq("user_id", userId)
      .in("entry_type", [...LEDGER_ENTRY_TYPES])
      .order("created_at", { ascending: false })
      .limit(20);
    // Defter okunamazsa havuzlar yine gösterilir; pencere "son işlemler okunamadı" der.
    const ledger = error ? null : await studentLedger(service, userId, (rows ?? []) as LedgerRow[]);
    const forecast = unlimited ? null : await loadCreditForecast(service, userId);
    if (!unlimited && (forecast?.tariff ?? await creditTariff(service, userId)) === "v2") summary.tariff = "v2";
    return NextResponse.json({ wallet: summary, ledger, welcomeGranted, ...(forecast ? { forecast } : {}) }, { headers: NO_STORE });
  } catch {
    return NextResponse.json({ error: "Kredi bilgisi şu an okunamadı." }, { status: 503, headers: NO_STORE });
  }
}
