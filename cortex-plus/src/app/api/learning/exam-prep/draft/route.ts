import { NextResponse } from "next/server";
import { errorResponse, withUser } from "@/lib/api/guards";
import {
  DRAFT_OWNER_HEADER,
  EXAM_WIZARD_DRAFT_MAX_BYTES,
  draftStarted,
  parseExamWizardDraft,
} from "@/lib/learning/exam-wizard-draft";

/**
 * Kurulum sihirbazı taslağının sunucu kopyası (18 Ekim 2026, plan 2.3): kullanıcı
 * başına tek satır, cihazlar arası "kaldığın yerden devam". Gövde tarayıcıdaki
 * taslakla aynı biçimde ve aynı süzgeçten (`parseExamWizardDraft`) geçer; boş
 * taslak mevcut çalışmayı değiştirmez. Tablo yoksa ya da veritabanı cevap vermezse uç sessizce
 * "yok" der — sihirbaz tarayıcı kopyasıyla çalışmayı sürdürür.
 */
const TABLE = "exam_wizard_drafts";
const GUARD = { scope: "exam-wizard-draft", limit: 90 };

export async function GET(request: Request) {
  const guard = await withUser(request, GUARD);
  if (!guard.ok) return guard.response;
  const { userId, service } = guard.ctx;
  if (request.headers.get(DRAFT_OWNER_HEADER) !== userId) return errorResponse(409, "session_changed");

  const { data, error } = await service
    .from(TABLE)
    .select("draft")
    .eq("user_id", userId)
    .maybeSingle();
  if (error || !data) return NextResponse.json({ draft: null });
  return NextResponse.json({ draft: parseExamWizardDraft(data.draft) });
}

export async function PUT(request: Request) {
  const guard = await withUser(request, GUARD);
  if (!guard.ok) return guard.response;
  const { userId, service } = guard.ctx;
  if (request.headers.get(DRAFT_OWNER_HEADER) !== userId) return errorResponse(409, "session_changed");

  const text = await request.text().catch(() => "");
  if (text.length > EXAM_WIZARD_DRAFT_MAX_BYTES) return errorResponse(413, "draft_too_large");
  let body: unknown = null;
  try {
    body = JSON.parse(text);
  } catch {
    return errorResponse(400, "invalid_input");
  }
  const raw = body && typeof body === "object" ? (body as { draft?: unknown }).draft : null;
  const draft = parseExamWizardDraft(raw);
  if (!draft) return errorResponse(400, "invalid_input");

  if (!draftStarted(draft)) {
    return NextResponse.json({ ok: true, stored: false });
  }

  // Başka cihaz daha güncel bir taslak kaydettiyse geç kalan PUT onu değiştiremez.
  const row = { user_id: userId, draft, updated_at: draft.updatedAt };
  const created = await service.from(TABLE).upsert(row, { onConflict: "user_id", ignoreDuplicates: true }).select("user_id");
  if (created.error) return errorResponse(500, "save_failed");
  if (!created.data?.length) {
    const updated = await service.from(TABLE).update({ draft, updated_at: draft.updatedAt })
      .eq("user_id", userId).lte("updated_at", draft.updatedAt).select("user_id");
    if (updated.error) return errorResponse(500, "save_failed");
    if (!updated.data?.length) return errorResponse(409, "draft_changed");
  }
  return NextResponse.json({ ok: true, stored: true });
}

export async function DELETE(request: Request) {
  const guard = await withUser(request, GUARD);
  if (!guard.ok) return guard.response;
  const { userId, service } = guard.ctx;
  if (request.headers.get(DRAFT_OWNER_HEADER) !== userId) return errorResponse(409, "session_changed");

  await service.from(TABLE).delete().eq("user_id", userId);
  return NextResponse.json({ ok: true });
}
