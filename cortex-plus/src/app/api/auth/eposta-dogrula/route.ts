import { NextResponse } from "next/server";
import { prepInviteReturnPath } from "@/lib/learning/prep-invite-return";
import { createClient, createServiceClient } from "@/lib/supabase/server";
import { guestLimit } from "@/lib/api/guards";
import { isEmailUnverified, markEmailVerified, readEmailToken, tokenMatchesEmail } from "@/lib/auth/email-verification";
import { grantWelcomeWithNotice } from "@/lib/credits/welcome";

export const dynamic = "force-dynamic";

/**
 * Doğrulama bağlantısı (31 Ekim 2026, Paket J1 #1): imza ve süre tutarsa ve hesabın e-postası bağlantının
 * yazıldığı adresse `email_unverified` bayrağı kalkar; öğrenci ana sayfaya "doğrulandı" notuyla döner. Oturum
 * gerekmez (bağlantı e-posta uygulamasında, başka tarayıcıda açılabilir). Bozuk ya da süresi geçmiş bağlantı
 * öğrenciyi yeni bağlantı isteyebileceği yere götürür.
 */
export async function GET(request: Request) {
  const { origin, searchParams } = new URL(request.url);
  const limited = await guestLimit(request, { scope: "email-verify", limit: 30 });
  if (limited) return limited;

  const token = readEmailToken(searchParams.get("t"));
  if (!token) return NextResponse.redirect(`${origin}/ogretmen?eposta=gecersiz`);

  const service = createServiceClient();
  const { data } = await service.auth.admin.getUserById(token.userId);
  const email = data.user?.email ?? "";
  if (!email || !tokenMatchesEmail(token, email)) {
    return NextResponse.redirect(`${origin}/ogretmen?eposta=gecersiz`);
  }
  const invite = isEmailUnverified(data.user?.app_metadata)
    ? prepInviteReturnPath(data.user?.user_metadata?.signup_next)
    : undefined;
  const ok = await markEmailVerified(service, token.userId);
  // Merkezi Kredi (3 Aralık 2026): doğrulanan hesaba bir kez 25 Kredi Hediye (SQL doğrulamayı ve tekilliği sınar).
  if (ok) await grantWelcomeWithNotice(service, token.userId);
  // Doğrulama başka bir cihazda da açılabilir. Davet yalnız kendi hesabında, ilk doğrulamada gösterilir.
  if (ok && invite) {
    try {
      const client = await createClient();
      const { data: session } = await client.auth.getUser();
      if (session.user?.id === token.userId) return NextResponse.redirect(new URL(invite, origin));
    } catch {
      // Oturum okunamazsa doğrulama yine tamamlanır, bağlantı paylaşılmaz.
    }
  }
  return NextResponse.redirect(`${origin}/ogretmen?eposta=${ok ? "dogrulandi" : "gecersiz"}`);
}
