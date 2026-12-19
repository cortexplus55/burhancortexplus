import { z } from "zod";
import { withUser } from "@/lib/api/guards";
import { ownedAttachment } from "@/lib/learning/local-practice/attachment";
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
    goal: request.headers.get("x-lesson-goal") || undefined,
    listen: request.headers.get("x-lesson-listen") === "1",
    skipCheck: request.headers.get("x-skip-check") === "1",
    page: Number(request.headers.get("x-pdf-page") ?? 1),
    level: request.headers.get("x-lesson-level") ?? "unsure",
  });
  if (!selected.success || !requestId.success || new URL(request.url).search) return invalid(400);

  const store = async (file: string, bytes: Buffer, attached?: { documentId: string; fingerprint: string }) => {
    const result = await saveUpload(guard.ctx.userId, requestId.data, file, bytes,
      selected.data, guard.ctx.userMetadata, attached);
    if (result === "conflict") return invalid(409);
    if (!z.string().uuid().safeParse(result).success) return Response.json({ ok: false, reason: result }, { status: 422 });
    return Response.json({ prepId: result });
  };
  const source = request.headers.get("x-source-document");
  if (source !== null) {
    if (request.headers.has("x-pdf-name") || !z.string().uuid().safeParse(source).success) return invalid(400);
    try {
      // The Node adapter can expose an empty POST as a non-null stream.
      // Reject mixed sources at the first chunk without buffering a second file.
      const reader = request.body?.getReader();
      if (reader && !(await reader.read()).done) {
        await reader.cancel();
        return invalid(400);
      }
      const doc = await ownedAttachment(guard.ctx.service, guard.ctx.userId, source);
      if (!doc) return missing();
      const { data, error } = await guard.ctx.service.storage.from("documents").download(doc.path);
      if (error || !data || data.size !== doc.size) return missing();
      return await store(doc.name, Buffer.from(await data.arrayBuffer()), { documentId: source, fingerprint: doc.fingerprint });
    } catch {
      return invalid(503);
    }
  }
  let name: string;
  try {
    name = decodeURIComponent(request.headers.get("x-pdf-name") ?? "").trim();
  } catch {
    return invalid(400);
  }
  if (!/^[\p{L}\p{M}\p{N} ._()-]{1,140}\.pdf$/iu.test(name)) return invalid(400);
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
    return await store(name, Buffer.concat(chunks));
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
  const prepId = new URL(request.url).searchParams.get("prepId");
  const p = (await uploadsFor(userId)).find(item => item.documentId === documentId &&
    (item.upload?.attachment ? item.prepId === prepId : !prepId));
  if (!p || !await generalLessonEntry(service, userId, p.prepId, p.documentId)) return missing();
  const bytes = await uploadedPdf(p);
  if (!bytes) return missing();
  return new Response(new Uint8Array(bytes), { headers: {
    "Content-Type": "application/pdf", "Content-Disposition": "inline; filename*=UTF-8''" + encodeURIComponent(p.file),
    "Cache-Control": "private, no-store", "X-Content-Type-Options": "nosniff",
  } });
}
