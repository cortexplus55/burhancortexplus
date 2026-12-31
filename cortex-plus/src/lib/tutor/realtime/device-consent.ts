import "server-only";
import { z } from "zod";
import type { ApiContext } from "@/lib/api/guards";
import { sessionIdOf } from "@/lib/auth/account-security";
import { EMPTY_HISTORY, HISTORY_REVISION, type Consent, type Retention } from "./retention";

const consent = z.object({ revision:z.string().uuid(), transcript:z.boolean(), board:z.boolean() }).strict();
type Change = { action:"write"; next:Retention } | { action:"erase" };

// The client can echo a revision, never choose the actor, owner or new revision.
// For lessons both a failed check and an unknown old client mean no retention.
export async function deviceConsent(ctx:ApiContext, request?:Request, change?:Change):Promise<Consent | null> {
  const expected = request?.headers.get(HISTORY_REVISION) ?? null;
  if ((request || change) && !consent.shape.revision.safeParse(expected).success) return null;
  try {
    const {data:auth,error:authError} = await ctx.supabase.auth.getClaims();
    if (authError || !auth?.claims || auth.claims.sub !== ctx.userId) return null;
    const actor = sessionIdOf(auth.claims);
    if (!actor) return null;
    const {data,error} = await ctx.service.rpc("voice_history_policy", {
      p_user:ctx.userId, p_actor:actor, p_action:change?.action ?? "read", p_expected:expected,
      p_next:change?.action === "write" ? change.next : null,
    });
    const parsed = consent.safeParse(data);
    if (error || !parsed.success) return null;
    return parsed.data;
  } catch { return null; }
}

export async function lessonConsent(ctx:ApiContext):Promise<Consent> {
  return await deviceConsent(ctx) ?? { ...EMPTY_HISTORY, revision:"" };
}
