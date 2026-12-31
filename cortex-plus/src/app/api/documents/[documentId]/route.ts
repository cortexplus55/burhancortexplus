import { NextResponse } from "next/server";
import { z } from "zod";
import { withUser } from "@/lib/api/guards";
import { purgeDeletedDocument } from "@/lib/privacy/document-deletion";

type Context = { params: Promise<{ documentId: string }> };
const uuid = z.string().uuid();
const move = z.object({ prepIds: z.array(uuid).max(100).default([]) }).strict();
const resolve = z.object({ ticket: uuid, action: z.enum(["restore", "purge"]) }).strict();
const invalid = () => NextResponse.json({ error: "Geçersiz belge veya seçim." }, { status: 400 });
const stale = () => NextResponse.json({ error: "Belge ya da bağlı çalışmalar değişti. Listeyi yenile." }, { status: 409 });
const unavailable = () => NextResponse.json({ error: "Çöp kutusuna ulaşılamadı. Biraz sonra tekrar dene." }, { status: 503 });

export async function GET(request: Request, context: Context) {
  const guard = await withUser(request, { scope: "documents-delete-preview", limit: 40 });
  if (!guard.ok) return guard.response;
  const { userId, service } = guard.ctx;
  const { documentId } = await context.params;
  if (!uuid.safeParse(documentId).success) return invalid();
  const { data, error } = await service.rpc("document_trash_impact", {
    p_user_id: userId, p_document_id: documentId,
  });
  if (error || !Array.isArray(data)) return unavailable();
  return NextResponse.json({ plans: data }, { headers: { "Cache-Control": "private, no-store" } });
}

// No destructive fallback if the trash migration has not yet been installed.
export async function DELETE(request: Request, context: Context) {
  const guard = await withUser(request, { scope: "documents-delete", limit: 20 });
  if (!guard.ok) return guard.response;
  const { userId, service } = guard.ctx;
  const { documentId } = await context.params;
  const input = move.safeParse(request.body ? await request.json().catch(() => null) : {});
  if (!uuid.safeParse(documentId).success || !input.success) return invalid();
  const { data, error } = await service.rpc("trash_document", {
    p_user_id: userId, p_document_id: documentId, p_prep_ids: input.data.prepIds,
  });
  if (error) return unavailable();
  if (!data) return stale();
  return NextResponse.json({ ok: true, status: "trashed" });
}

export async function PATCH(request: Request, context: Context) {
  const guard = await withUser(request, { scope: "documents-trash", limit: 20 });
  if (!guard.ok) return guard.response;
  const { userId, service } = guard.ctx;
  const { documentId } = await context.params;
  const input = resolve.safeParse(await request.json().catch(() => null));
  if (!uuid.safeParse(documentId).success || !input.success) return invalid();
  const { action, ticket } = input.data;
  const { data, error } = await service.rpc("resolve_document_trash", {
    p_user_id: userId, p_document_id: documentId, p_ticket: ticket, p_action: action,
  });
  if (error) return unavailable();
  if (data !== true) return stale();
  if (action === "restore") return NextResponse.json({ ok: true, status: "restored" });
  const completed = await purgeDeletedDocument(service, userId, documentId);
  return NextResponse.json({ ok: true, status: completed ? "completed" : "pending" }, { status: completed ? 200 : 202 });
}
