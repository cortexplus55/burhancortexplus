import { NextResponse } from "next/server";
import { withUser } from "@/lib/api/guards";
import { appOrigin } from "@/lib/app-url";
import { ensureReferralCode } from "@/lib/credits/invite-code";
import { declaredAdult } from "@/lib/legal/age-status";
import { shareDisplayName, shareInviteUrl } from "@/lib/share/share-card";

export const dynamic = "force-dynamic";

/**
 * Paylaşım kartının sunucu tarafı (11 Aralık 2026, L-3). Kartın sayıları istemcideki kendi kayıtlarından gelir; bu uç
 * yalnız üç şeyi verir: QR'ın davet bağlantısı (`/?ref=<kod>`, kod yoksa üretilir), ilk ad ve adın gösterilebilir
 * olup olmadığı. Ad yalnız öğrenci 18 yaşından büyük olduğunu beyan ettiyse sunulur; beyan yoksa ya da 18 altıysa
 * ad hiç dönmez (`nameAllowed: false`). Okul adı ve e-posta dönmez.
 */
export async function GET(request: Request) {
  const guard = await withUser(request, { scope: "share-profile", limit: 30 });
  if (!guard.ok) return guard.response;
  const { supabase, service, userId } = guard.ctx;

  const [profile, adult] = await Promise.all([
    supabase.from("profiles").select("full_name, referral_code").eq("id", userId).maybeSingle(),
    declaredAdult(service, userId),
  ]);

  const code = await ensureReferralCode(
    supabase,
    userId,
    ((profile.data as { referral_code?: string | null } | null)?.referral_code as string | null) ?? null,
  ).catch(() => null);
  const name = adult ? shareDisplayName((profile.data as { full_name?: string | null } | null)?.full_name) : null;

  return NextResponse.json(
    { inviteUrl: shareInviteUrl(appOrigin(), code), name, nameAllowed: Boolean(name) },
    { headers: { "Cache-Control": "private, no-store" } },
  );
}
