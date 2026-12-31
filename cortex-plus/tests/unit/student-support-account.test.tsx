import { PGlite } from "@electric-sql/pglite";
import { readFileSync } from "node:fs";
import type { ReactNode } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { afterAll, beforeAll, expect, it, vi } from "vitest";
import { POST } from "@/app/api/support/route";
import DestekPage from "@/app/destek/page";
import { readEvidence } from "@/lib/support/evidence";

const db = new PGlite();
const owner = "11111111-1111-4111-8111-111111111111";
const other = "22222222-2222-4222-8222-222222222222";
let viewer = owner;
const service = {
  from(table:string) {
    expect(table).toBe("support_requests");
    return {
      async insert(row:{ user_id:string; subject:string; message:string }) {
        await db.query("insert into support_requests (user_id,subject,message) values ($1,$2,$3)",
          [row.user_id,row.subject,row.message]);
        return { error:null };
      },
      select() {
        return {eq(field:string, id:string) {
          expect([field,id]).toEqual(["user_id",viewer]);
          return {order:()=>({limit: async (count:number) => ({
            data:(await db.query("select id,subject,status,created_at from support_requests where user_id=$1 order by created_at desc limit $2",[id,count])).rows,
          })})};
        }};
      },
    };
  },
};
vi.mock("@/lib/auth/session", () => ({requireUser:async () => ({ user:{id:viewer}, supabase:service })}));
vi.mock("@/lib/api/guards", () => ({withUser:async () => ({ok:true,ctx:{userId:owner,service}})}));
vi.mock("@/lib/audit", () => ({auditLog:vi.fn()}));
vi.mock("@/components/layout/app-shell", () => ({AppShell:({children}:{children:ReactNode})=>children}));
vi.mock("@/components/ui-kit/empty-state", () => ({SectionCard:({children}:{children:ReactNode})=>children}));
vi.mock("@/components/support/support-request", () => ({SupportRequest:()=>null}));

beforeAll(async () => {
  const schema = readFileSync("supabase/migrations/20250825120000_init.sql","utf8");
  const grants = readFileSync("supabase/migrations/20250825120200_rag_and_policies.sql","utf8");
  const definition = schema.match(/CREATE TABLE public\.support_requests \([\s\S]*?\n\);/)?.[0];
  const rls = grants.match(/ALTER TABLE public\.support_requests ENABLE ROW LEVEL SECURITY;/)?.[0];
  const policy = grants.match(/CREATE POLICY support_own ON public\.support_requests[\s\S]*?;/)?.[0];
  if (!definition || !rls || !policy) throw Error("Destek şeması veya sahiplik kuralı bulunamadı");
  await db.exec(`create role authenticated;
    create schema auth;
    create function auth.uid() returns uuid language sql stable as $$select current_setting('test.viewer')::uuid$$;
    create function public.is_admin(uuid) returns boolean language sql stable as $$select false$$;
    create table profiles(id uuid primary key);
    insert into profiles values ('${owner}'), ('${other}');
    ${definition}
    ${rls}
    ${policy}
    grant usage on schema public,auth to authenticated;
    grant select on support_requests to authenticated;`);
});
afterAll(async()=>db.close());

async function inbox(id:string) {
  viewer = id;
  await db.query("select set_config('test.viewer',$1,false)",[id]);
  await db.exec("set role authenticated");
  try {
    const all = await db.query("select subject from support_requests");
    const html = renderToStaticMarkup(await DestekPage({searchParams:Promise.resolve({})}));
    return { html, visible:all.rows.length };
  } finally {
    await db.exec("reset role");
  }
}

it("K091 ve 9.3 · yalnız sahibi talebi ve kapanışı görür, ekler açık seçimi izler", async () => {
  for (const layout of [undefined, "01".repeat(120)]) {
    const message = "Ders ekranında sorun yaşıyorum.";
    const res = await POST(new Request("http://localhost/api/support",{method:"POST",
      body:JSON.stringify({category:"teknik",subject:"Ders desteği",message,layout})}));
    expect(res.status).toBe(200);
    const result = await db.query<{message:string}>("select message from support_requests");
    expect(result.rows).toHaveLength(1);
    const saved = result.rows[0].message;
    expect(readEvidence(saved)).toMatchObject({message});
    expect(readEvidence(saved).diagnostic).toBeUndefined();
    expect(readEvidence(saved).layout).toBe(layout);
    if (layout === undefined) expect(saved).toBe(message);
    const open = await inbox(owner);
    expect(open.visible).toBe(1);
    expect(open.html).toContain("Ders desteği");
    expect(open.html).toContain("Açık");
    expect((await inbox(other)).visible).toBe(0);
    await db.query("update support_requests set status='closed' where user_id=$1",[owner]);
    expect((await inbox(owner)).html).toContain("Kapandı");
    const hidden = await inbox(other);
    expect(hidden.visible).toBe(0);
    expect(hidden.html).not.toContain("Ders desteği");
    await db.exec("truncate support_requests");
  }
});
