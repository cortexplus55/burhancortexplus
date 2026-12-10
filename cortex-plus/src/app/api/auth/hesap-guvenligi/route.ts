import { NextResponse } from "next/server";
import { z } from "zod";
import { guestLimit } from "@/lib/api/guards";
import { applyUndo } from "@/lib/auth/account-security-undo";
import { createServiceClient } from "@/lib/supabase/server";

export const dynamic = "force-dynamic";

/**
 * "Bu ben değilim" düğmesi (11 Aralık 2026, G-4). Oturum gerekmez: bağlantı imzalıdır (7 gün) ve hesabı bellidir.
 * Bağlama olayında yeni yöntem silinir, hesap bütün cihazlardan çıkar, destek ekibine talep açılır. Aynı bağlantı
 * ikinci kez işlenmez. Köken denetimi ara katmanda; adres başına 10 dakikada 10.
 */
const bodySchema = z.object({ t: z.string().min(10).max(300) });

export async function POST(request: Request) {
  const limited = await guestLimit(request, {
    scope: "account-security-undo",
    limit: 10,
    windowSeconds: 600,
    signal: "token_bruteforce",
    severity: "medium",
  });
  if (limited) return NextResponse.json({ error: "too_many" }, { status: 429 });
  const parsed = bodySchema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ error: "invalid" }, { status: 400 });

  const result = await applyUndo(createServiceClient(), parsed.data.t);
  if (result.status === "invalid") return NextResponse.json({ error: "invalid" }, { status: 404 });
  if (result.status === "failed") return NextResponse.json({ error: "failed" }, { status: 503 });
  if (result.status === "already") return NextResponse.json({ ok: true, already: true });
  return NextResponse.json({ ok: true, kind: result.kind, provider: result.provider, removed: result.removed });
}
