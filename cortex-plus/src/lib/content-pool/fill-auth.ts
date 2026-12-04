import "server-only";
import { createHash, timingSafeEqual } from "node:crypto";
import { readAdminGate } from "@/lib/auth/admin-gate";
import { isAdminUser } from "@/lib/auth/roles";
import { logSecurityEvent } from "@/lib/security/security-event";
import { createClient, createServiceClient } from "@/lib/supabase/server";

/** Sabit süreli `CRON_SECRET` karşılaştırması tek yerde (güvenlik denetimi, 4 Aralık 2026). */
export { cronAuthorized } from "@/lib/notifications/cron-auth";

/**
 * Yalnız yönetici (user_roles → public.is_admin) ve PIN kapısı geçilmiş oturum; değilse null. Kapı, yönetim
 * sayfalarındakiyle aynı (`readAdminGate`): sayfalar kapıyı istiyordu, bu uçlar istemiyordu.
 */
export async function adminUserId(request?: Request): Promise<string | null> {
  const { data } = await (await createClient()).auth.getUser();
  const userId = data.user?.id;
  if (!userId) return null;
  const admin = await isAdminUser(createServiceClient(), userId).catch(() => false);
  if (!admin) {
    logSecurityEvent("admin_denied", { request, scope: "content-pool", userId });
    return null;
  }
  const gate = await readAdminGate(userId);
  return gate.passed ? userId : null;
}

/**
 * Zamanlanmış devam tetiği (GitHub Actions): `x-pool-resume-token` başlığının sha256'sı bayrak metadata'sındaki
 * resume_token_sha256 ile eşleşmeli. Düz anahtar sunucuda tutulmaz; tetik yalnız yöneticinin açtığı, tavanlı işi sürdürür.
 */
export function resumeTokenAuthorized(request: Request, expectedSha256: unknown): boolean {
  const token = request.headers.get("x-pool-resume-token");
  if (!token || typeof expectedSha256 !== "string" || expectedSha256.length !== 64) return false;
  const got = createHash("sha256").update(token).digest();
  const want = Buffer.from(expectedSha256, "hex");
  return want.length === got.length && timingSafeEqual(got, want);
}
