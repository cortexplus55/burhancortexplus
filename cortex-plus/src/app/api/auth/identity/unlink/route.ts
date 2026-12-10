import { NextResponse } from "next/server";
import { z } from "zod";
import { guestLimit } from "@/lib/api/guards";
import { auditLog } from "@/lib/audit";
import { revokeStoredAppleToken } from "@/lib/auth/apple-server";
import { canRemoveIdentity } from "@/lib/auth/sign-in-methods";
import { createClient, createServiceClient } from "@/lib/supabase/server";

export const dynamic = "force-dynamic";

/**
 * Ayarlar → Giriş yöntemleri → "Kaldır" (10 Aralık 2026, G-3). Yalnız Google ve Apple; son giriş yöntemi kaldırılamaz
 * (409 `last_method`). Supabase'de elle bağlama kapalıysa (`AUTH_MANUAL_LINKING`) 409 `linking_off`. Apple kaldırılınca
 * saklı Apple belirteci de iptal edilir. Köken denetimi ara katmanda (CSRF), kişi başına dakikada 10.
 */
const bodySchema = z.object({ provider: z.enum(["google", "apple"]) });

export async function POST(request: Request) {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return NextResponse.json({ error: "unauthorized" }, { status: 401 });
  const limited = await guestLimit(request, { scope: "identity-unlink", limit: 10, windowSeconds: 60, subject: user.id });
  if (limited) return limited;
  if (process.env.AUTH_MANUAL_LINKING?.trim().toLowerCase() !== "on") {
    return NextResponse.json({ error: "linking_off" }, { status: 409 });
  }
  const parsed = bodySchema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ error: "invalid_input" }, { status: 400 });
  const { provider } = parsed.data;

  const identities = user.identities ?? [];
  if (!canRemoveIdentity(identities, provider)) {
    return NextResponse.json({ error: "last_method" }, { status: 409 });
  }
  const identity = identities.find((item) => item.provider === provider);
  if (!identity) return NextResponse.json({ error: "not_linked" }, { status: 409 });
  const { error } = await supabase.auth.unlinkIdentity(identity);
  if (error) {
    console.warn("identity_unlink_failed", { userId: user.id, provider, code: error.code ?? null });
    return NextResponse.json({ error: "unlink_failed" }, { status: 502 });
  }
  const service = createServiceClient();
  if (provider === "apple") await revokeStoredAppleToken(service, user.id).catch(() => "none");
  await auditLog(service, {
    actorId: user.id,
    action: "auth.identity_unlinked",
    entityType: "user",
    entityId: user.id,
    metadata: { provider },
  }).catch(() => undefined);
  return NextResponse.json({ ok: true });
}
