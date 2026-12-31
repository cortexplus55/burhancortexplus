import { deviceConsent } from "@/lib/tutor/realtime/device-consent";
import { NextResponse } from "next/server";
import { z } from "zod";
import { errorResponse, withUser, type ApiContext } from "@/lib/api/guards";
import { isFeatureEnabled } from "@/lib/admin/feature-flags";
import { TEACHER_V2_FLAG } from "@/lib/ai/teacher-v2";
import { NOTE_PERMISSION_FIELD, NOTE_CHANGE_FIELD, VOICE_NOTE_FIELD, grantVoiceNotes, newNoteConsent, noteConsent, voiceNoteRevision } from "@/lib/tutor/note-permission";
import { deleteTutorNotes, listTutorNotes, validTutorNote, tutorNoteMatches, TUTOR_NOTES_TABLE } from "@/lib/tutor/memory-notes";
import { forgetTutorContext } from "@/lib/tutor/student-context";

/**
 * "Öğretmenin seni nasıl tanıyor" (öğretmen v3, teacher.v2, 21 Kasım 2026): öğrencinin öğretmen notları. GET son 20
 * notu döndürür; DELETE gövdesi `{ id }` ile tek notu, `{ all: true }` ile hepsini siler. Yalnız öğrencinin kendi
 * satırları (`user_id` süzgeci). Model, kredi ve sayaç yok. Bayrak kapalıyken 404. Not tablosu yoksa boş liste / 200.
 * Silmeden sonra öğretmenin bağlam önbelleği düşer: bir sonraki tur silinen notu görmez.
 */
const NO_STORE = { "Cache-Control": "private, no-store" };

const deleteSchema = z.union([z.object({ id: z.string().uuid() }).strict(), z.object({ all: z.literal(true) }).strict()]);

export async function GET(request: Request) {
  const guard = await withUser(request, { scope: "teacher-memory-notes", limit: 30 });
  if (!guard.ok) return guard.response;
  const { userId, service } = guard.ctx;
  const on = await isFeatureEnabled(service, TEACHER_V2_FLAG, userId).catch(() => false);
  if (!on) return NextResponse.json({ error: "not_found" }, { status: 404 });
  if (!await deviceConsent(guard.ctx)) return errorResponse(403, "unavailable");
  const notes = await listTutorNotes(service, userId);
  if (!notes) return errorResponse(503, "notes_unavailable");
  return NextResponse.json({
    notes, enabled: Boolean(noteConsent(guard.ctx.userMetadata)),
    voiceEnabled: Boolean(voiceNoteRevision(guard.ctx.userMetadata)),
  }, { headers: NO_STORE });
}

export async function DELETE(request: Request) {
  const guard = await withUser(request, { scope: "teacher-memory-notes-delete", limit: 20 });
  if (!guard.ok) return guard.response;
  const { userId, service } = guard.ctx;
  const on = await isFeatureEnabled(service, TEACHER_V2_FLAG, userId).catch(() => false);
  if (!on) return NextResponse.json({ error: "not_found" }, { status: 404 });
  if (!await deviceConsent(guard.ctx)) return errorResponse(403, "unavailable");
  const parsed = deleteSchema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return errorResponse(400, "invalid_input");
  if (!(await invalidateOlderWrites(guard.ctx))) return errorResponse(503, "notes_unavailable");
  const deleted = await deleteTutorNotes(service, userId, "all" in parsed.data ? { all: true } : { id: parsed.data.id });
  if (deleted == null) return errorResponse(503, "notes_unavailable");
  forgetTutorContext(userId);
  return NextResponse.json({ ok: true, deleted }, { headers: NO_STORE });
}

async function invalidateOlderWrites(ctx: ApiContext) {
  if (!noteConsent(ctx.userMetadata)) return true;
  const { error } = await ctx.supabase.auth.updateUser({ data: { [NOTE_CHANGE_FIELD]: newNoteConsent() } });
  return !error;
}

const patch = z.union([
  z.object({ enabled: z.boolean() }).strict(),
  z.object({ voiceEnabled: z.boolean() }).strict(),
  z.object({
    id: z.string().uuid(),
    topic: z.string().trim().min(3).max(48).regex(/^[\p{L}\p{N} '-]+$/u),
    text: z.string().trim().min(2).max(150).regex(/^[\p{L}\p{N} .,?!()'’+-]+$/u),
  }).strict(),
]);

export async function PATCH(request: Request) {
  const guard = await withUser(request, { scope: "teacher-memory-notes-change", limit: 20 });
  if (!guard.ok) return guard.response;
  const { userId, service, supabase } = guard.ctx;
  const on = await isFeatureEnabled(service, TEACHER_V2_FLAG, userId).catch(() => false);
  if (!on) return NextResponse.json({ error: "not_found" }, { status: 404 });
  if (!await deviceConsent(guard.ctx)) return errorResponse(403, "unavailable");
  const parsed = patch.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return errorResponse(400, "invalid_input");
  if ("voiceEnabled" in parsed.data) {
    const { voiceEnabled } = parsed.data;
    const grant = voiceEnabled ? grantVoiceNotes(guard.ctx.userMetadata) : null;
    if (voiceEnabled && !grant) return errorResponse(409, "notes_disabled");
    const { error } = await supabase.auth.updateUser({ data: { [VOICE_NOTE_FIELD]: grant } });
    if (error) return errorResponse(503, "notes_unavailable");
    return NextResponse.json({ voiceEnabled }, { headers: NO_STORE });
  }
  if ("enabled" in parsed.data) {
    const { enabled } = parsed.data;
    const { error } = await supabase.auth.updateUser({
      data: { [NOTE_PERMISSION_FIELD]: enabled ? newNoteConsent() : null, [VOICE_NOTE_FIELD]: null },
    });
    if (error) return errorResponse(503, "notes_unavailable");
    forgetTutorContext(userId);
    return NextResponse.json({ enabled }, { headers: NO_STORE });
  }
  const { id, topic, text } = parsed.data;
  const note = `[${topic}] ${text}`.replace(/\s+/gu, " ");
  if (!validTutorNote(note) || !tutorNoteMatches(note, topic)) return errorResponse(400, "invalid_input");
  if (!(await invalidateOlderWrites(guard.ctx))) return errorResponse(503, "notes_unavailable");
  const { data, error } = await service.from(TUTOR_NOTES_TABLE).update({ note })
    .eq("user_id", userId).eq("id", id).select("id");
  if (error) return errorResponse(503, "notes_unavailable");
  if (!data?.length) return errorResponse(404, "not_found");
  forgetTutorContext(userId);
  return NextResponse.json({ id, note }, { headers: NO_STORE });
}
