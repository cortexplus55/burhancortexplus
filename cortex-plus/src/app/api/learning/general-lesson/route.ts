import { z } from "zod";
import { withUser } from "@/lib/api/guards";
import { generalLessonEntry } from "@/lib/learning/local-practice/server";
import { saveUpload, selectionSchema, uploadedPdf, uploadRoot, uploadsFor } from "@/lib/learning/local-practice/uploads";

const missing = () => new Response(null, { status: 404 });
const maxBytes = 512 * 1024;
const invalid = (status: number) => Response.json({ ok: false }, { status });

export async function POST(request: Request) {
  if (!uploadRoot()) return missing();
  const guard = await withUser(request, { scope: "general-lesson-upload", limit: 12 });
  if (!guard.ok) return guard.response;
  const requestId = z.string().uuid().safeParse(request.headers.get("x-upload-id"));
  const selected = selectionSchema.safeParse({
    page: Number(request.headers.get("x-pdf-page") ?? 1),
    level: request.headers.get("x-lesson-level") ?? "unsure",
  });
  if (!selected.success) return invalid(400);
  let name: string;
  try {
    name = decodeURIComponent(request.headers.get("x-pdf-name") ?? "").trim();
  } catch {
    return invalid(400);
  }
  if (!requestId.success || !/^[\p{L}\p{M}\p{N} ._()-]{1,140}\.pdf$/iu.test(name) ||
      new URL(request.url).search) return invalid(400);
  if (request.headers.get("content-type") !== "application/pdf" || !request.body) return invalid(415);
  if (Number(request.headers.get("content-length")) > maxBytes) return invalid(413);
  try {
    const reader = request.body.getReader();
    const chunks: Uint8Array[] = [];
    let size = 0;
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      size += value.length;
      if (size > maxBytes) {
        await reader.cancel();
        return invalid(413);
      }
      chunks.push(value);
    }
    const result = await saveUpload(guard.ctx.userId, requestId.data, name, Buffer.concat(chunks),
      selected.data, guard.ctx.userMetadata);
    if (result === "conflict") return invalid(409);
    if (!z.string().uuid().safeParse(result).success) return Response.json({ ok: false, reason: result }, { status: 422 });
    return Response.json({ prepId: result });
  } catch {
    return invalid(503);
  }
}

export async function GET(request: Request) {
  if (!uploadRoot()) return missing();
  const guard = await withUser(request, { scope: "general-lesson-source", limit: 30 });
  if (!guard.ok) return guard.response;
  const { service, userId } = guard.ctx;
  const documentId = new URL(request.url).searchParams.get("documentId");
  const p = (await uploadsFor(userId)).find(item => item.documentId === documentId);
  if (!p || !await generalLessonEntry(service, userId, p.prepId, p.documentId)) return missing();
  const bytes = await uploadedPdf(p);
  if (!bytes) return missing();
  return new Response(new Uint8Array(bytes), { headers: {
    "Content-Type": "application/pdf", "Content-Disposition": "inline; filename*=UTF-8''" + encodeURIComponent(p.file),
    "Cache-Control": "private, no-store", "X-Content-Type-Options": "nosniff",
  } });
}
