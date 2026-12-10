import { NextResponse } from "next/server";
import { guestLimit } from "@/lib/api/guards";
import { auditLog } from "@/lib/audit";
import { canDiscardNewAccount } from "@/lib/auth/new-account";
import { purgeUserData } from "@/lib/privacy/account-deletion";
import { createClient, createServiceClient } from "@/lib/supabase/server";

export const dynamic = "force-dynamic";

/**
 * "Daha önce başka yöntemle kayıt oldum" (10 Aralık 2026, `/onay`). Oturumu her durumda kapatır; az önce Google ya da
 * Apple ile açılmış BOŞ hesabı yalnız bütün koşullar tutuyorsa siler (`canDiscardNewAccount`). Cevap `{ deleted }`;
 * öğrenci ardından giriş sayfasına döner. Koşul okunamazsa silme yok.
 */
export async function POST(request: Request) {
  const limited = await guestLimit(request, { scope: "new-account-discard", limit: 10, windowSeconds: 600 });
  if (limited) return limited;
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return NextResponse.json({ error: "unauthorized" }, { status: 401 });

  const service = createServiceClient();
  const check = await canDiscardNewAccount(service, user).catch(() => ({ ok: false as const, reason: "read_failed" }));
  await supabase.auth.signOut({ scope: "local" }).catch(() => undefined);
  if (!check.ok) {
    console.info("new_account_discard_skipped", { userId: user.id, reason: check.reason });
    return NextResponse.json({ deleted: false });
  }
  // Denetim kaydı hesaba bağlanmaz (actor yok): bağlansaydı silinen profil yüzünden hesap tam silinemezdi.
  await auditLog(service, {
    action: "auth.new_account_discarded",
    entityType: "user",
    entityId: user.id,
    metadata: { provider: user.app_metadata?.provider ?? null },
  }).catch(() => undefined);
  const purged = await purgeUserData(service, user.id).catch(() => ({ ok: false as const, error: "exception" }));
  if (!purged.ok) console.error("new_account_discard_failed", { userId: user.id, step: purged.error });
  return NextResponse.json({ deleted: purged.ok });
}
