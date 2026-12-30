import { NextResponse } from "next/server";
import { z } from "zod";
import { withUser, errorResponse, type ApiContext } from "@/lib/api/guards";
import { sessionIdOf } from "@/lib/auth/account-security";
import { boardDelivery } from "@/lib/board/delivery";
import { validSketch } from "@/lib/learning/mock-exam/sketch";
import { flattenLines, normalizeChapters } from "@/lib/learning/podcast-script";
import { studioPodcastAccess } from "@/lib/learning/studio-podcast-settlement";
import { draftScope } from "@/lib/student/draft-scope";
import { teacherCharacter } from "@/lib/teacher/characters";

const id = z.string().uuid();
const prepId = id.nullable();
const step = z.number().int().nonnegative().max(10000);
const mode = z.enum(["pen","type"]);
const notebook = z.object({
  question:z.string().min(2).max(400), mode, checked:mode.nullable(),
  pen:z.union([z.literal(""), z.string().refine(validSketch)]),
  text:z.string().max(2800), note:z.string().max(4000),
}).strict();
const saveBoard = z.object({ requestId:id, tag:id, step, notebook }).strict();
const input = z.discriminatedUnion("action",[
  z.object({action:z.literal("boards"),prepId,page:z.number().int().min(0).max(10000).default(0)}).strict(),
  z.object({action:z.literal("openBoard"),id,prepId}).strict(),
  z.object({action:z.literal("saveBoard"),id,prepId,revision:id.nullable(),snapshot:saveBoard}).strict(),
  z.object({action:z.literal("openPodcast"),id}).strict(),
  z.object({action:z.literal("savePodcast"),id,revision:id.nullable(),step}).strict(),
  z.object({action:z.literal("remove"),id,kind:z.enum(["board","podcast"]),revision:id}).strict(),
]);
const envelope = z.object({ account:z.string().length(32), input }).strict();
const ok = (value:object)=> NextResponse.json(value,{ headers:{"Cache-Control":"private, no-store"} });
const unavailable = ()=>errorResponse(503,"position_unavailable");
const conflict = ()=>errorResponse(409,"position_changed");

// A cached page or an old access token alone cannot reopen a private drawing.
async function currentDevice({supabase,service,userId}:ApiContext) {
  const auth = await supabase.auth.getClaims();
  const claims = auth.data?.claims;
  if (auth.error || !claims || claims.sub !== userId) return false;
  const actor = sessionIdOf(claims);
  if (!actor) return false;
  const {data,error} = await service.rpc("student_devices",{p_user:userId,p_actor:actor});
  return !error && Array.isArray(data) && data.some(row=>row.current_device === true);
}

async function write(ctx:ApiContext, table:"board_lessons"|"podcasts", row:string, prior:string|null, snapshot:object|null) {
  const revision = crypto.randomUUID();
  // A tombstone fences off old tabs, including a delayed first save with no revision.
  const value = { revision, snapshot, savedAt:new Date().toISOString() };
  const update = ctx.service.from(table).update({study_position:value}).eq("id",row).eq("user_id",ctx.userId);
  const result = await (prior === null ? update.is("study_position",null) :
    update.eq("study_position->>revision",prior)).select("id").maybeSingle();
  if (result.error) return unavailable();
  return result.data ? ok({revision}) : conflict();
}

export async function POST(request:Request) {
  const guard = await withUser(request,{scope:"study-position",limit:60});
  if (!guard.ok) return guard.response;
  const ctx = guard.ctx;
  const {service,userId} = ctx;
  const parsed = envelope.safeParse(await request.json().catch(()=>null));
  if (!parsed.success) return errorResponse(400,"invalid_input");
  if (draftScope(userId)!==parsed.data.account || !await currentDevice(ctx).catch(()=>false)) {
    return errorResponse(403,"session_unconfirmed");
  }
  const data = parsed.data.input;
  if (data.action === "remove") {
    return write(ctx,data.kind==="board"?"board_lessons":"podcasts",data.id,data.revision,null);
  }
  if (data.action==="openPodcast" || data.action==="savePodcast") {
    if (await studioPodcastAccess(service,userId,data.id)!=="ready") return errorResponse(409,"delivery_unconfirmed");
    const row = await service.from("podcasts").select("chapters,study_position")
      .eq("user_id",userId).eq("id",data.id).maybeSingle();
    if (row.error) return unavailable();
    if (!row.data) return errorResponse(404,"not_found");
    const saved = row.data.study_position;
    const cursor = data.action==="savePodcast" ? data.step : saved?.snapshot?.step ?? null;
    if (cursor!==null && (!step.safeParse(cursor).success || cursor>=flattenLines(normalizeChapters(row.data.chapters)).length)) {
      return errorResponse(400,"invalid_step");
    }
    return data.action==="openPodcast" ? ok({revision:saved?.revision ?? null,step:cursor}) :
      write(ctx,"podcasts",data.id,data.revision,{step:data.step});
  }
  if (data.action==="boards") {
    const pageSize = 6, offset = data.page * pageSize;
    const rows = service.from("board_lessons").select("id,title").eq("user_id",userId)
      .not("study_position->>snapshot","is",null);
    const {data:items,error} = await (data.prepId ? rows.eq("exam_prep_id",data.prepId) : rows.is("exam_prep_id",null))
      .order("study_position->>savedAt",{ascending:false}).order("id").range(offset,offset+pageSize);
    if (error || !items) return unavailable();
    return ok({items:items.slice(0,pageSize),page:data.page,more:items.length>pageSize});
  }
  const row = await service.from("board_lessons").select("study_position,exam_prep_id")
    .eq("user_id",userId).eq("id",data.id).maybeSingle();
  if (row.error) return unavailable();
  if (!row.data || row.data.exam_prep_id!==data.prepId) return errorResponse(404,"not_found");
  const current = row.data.study_position;
  const snapshot = saveBoard.safeParse(data.action==="saveBoard" ? data.snapshot : current?.snapshot);
  if (!snapshot.success) return conflict();
  const {requestId,tag,notebook:work,step:beat} = snapshot.data;
  const paid = await boardDelivery(service,{
    userId,key:"board:"+userId+":"+requestId,prepId:data.prepId ?? undefined,requestId,tag,
  }).read();
  if (paid.state!=="ready" || paid.boardId!==data.id || paid.question!==work.question ||
      paid.result.mode!=="board" || beat > paid.result.model.beats.length) return errorResponse(409,"delivery_unconfirmed");
  if (data.action==="saveBoard") return write(ctx,"board_lessons",data.id,data.revision,snapshot.data);
  // No audio token, model call or new charge on a cross-device read.
  return ok({revision:current.revision, snapshot:snapshot.data, model:paid.result.model,
    teacherName:teacherCharacter(paid.character).name});
}
