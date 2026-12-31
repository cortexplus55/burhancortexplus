import { noExamRequested } from "@/lib/teacher/lesson-path";
// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { approvePlanTransfer, matchingPlan, planTransfer, finishPlanTransfer, examFamily,
  PLAN_TRANSFER_PATH, planDestination, samplePlan, samplePrompt, sampleSetup, sampleStartHref } from "@/lib/platform/guest-plan-transfer";
import { rememberGuest, resumeGuest, type GuestDraft } from "@/lib/platform/guest-lesson";
import { ChooseStudyPlan } from "@/app/deneme-sinavlari/planimi-kaydet/choose-study-plan";

const nav = vi.hoisted(() => ({ replace: vi.fn(), refresh: vi.fn() }));
const guard = vi.hoisted(() => vi.fn());
vi.mock("next/navigation", () => ({useRouter:() => nav}));
vi.mock("@/lib/api/guards", () => ({
  withUser:guard, errorResponse:(status:number, error:string) => Response.json({error}, {status}),
}));
import { POST } from "@/app/api/learning/study-plan/sample/route";
const draft: GuestDraft = {goal:"yks",detail:"tyt",sample:"math"};
const owner = "abe12a6e-1111-4111-8111-111111111111";
const old = {id:"existing",title:"YKS",exam:"yks",done:5,total:10};
beforeEach(() => { sessionStorage.clear(); localStorage.clear(); rememberGuest(draft); });
afterEach(() => { cleanup(); vi.unstubAllGlobals(); vi.useRealTimers(); vi.clearAllMocks(); });

describe("3.6 · aynı sınava ait eski plan korunur", () => {
  it("cihazdaki taslak tek başına taşınmaz, açık onay yalnız bir sekme, süre ve hesapta geçerlidir", () => {
    vi.useFakeTimers();
    expect(planDestination("/ogretmen")).toBe("/ogretmen");
    expect(approvePlanTransfer(draft)).toBe(true);
    expect(planDestination("/ogretmen")).toBe(PLAN_TRANSFER_PATH);
    expect(planDestination("/deneme-sinavlari/olustur")).toBe("/deneme-sinavlari/olustur");
    expect(planDestination("/davet/a")).toBe("/davet/a");
    const current = planTransfer(owner)!;
    expect(current.draft).toEqual(draft);
    expect(planTransfer("different")).toBeNull();
    finishPlanTransfer(current.id, "different");
    expect(planTransfer(owner)).not.toBeNull();
    vi.advanceTimersByTime(30*60*1000);
    expect(planTransfer(owner)).toBeNull();
    expect(resumeGuest()).toEqual(draft);
  });
  it("değişen örnek ve başka sınav ile eşleşmez", () => {
    approvePlanTransfer(draft);
    rememberGuest({...draft, sample:"physics"});
    expect(planTransfer()).toBeNull();
    expect(examFamily("Fizik",{examTrack:"ayt"})).toBe("yks");
    expect(examFamily("Fizik",{officialPlan:{exam:"kpss"}})).toBe("kpss");
    expect(matchingPlan(draft,[{...old,exam:"lgs"}, {...old,done:0},{...old,done:10}])).toBeNull();
  });
  it("eski plana dönüşte veritabanına yazmaz", () => {
    const post = vi.fn(); vi.stubGlobal("fetch", post);
    approvePlanTransfer(draft);
    render(<ChooseStudyPlan owner={owner} failed={false} plans={[old]} />);
    expect(screen.getByText(/%50/)).toBeTruthy();
    expect(screen.getByText(/Yüzde hesabı/)).toBeTruthy();
    fireEvent.click(screen.getByText("Planıma devam et"));
    expect(post).not.toHaveBeenCalled();
    expect(nav.replace).toHaveBeenCalledWith("/deneme-sinavlari/existing");
    expect(resumeGuest()).toBeNull();
  });
  it("yeni planı çift dokunmada bir kez ve eski kimliği göndermeden kaydeder", async () => {
    approvePlanTransfer(draft);
    const intent = planTransfer(owner)!;
    const post = vi.fn(async () => Response.json({planId:intent.id}));
    vi.stubGlobal("fetch", post);
    render(<ChooseStudyPlan owner={owner} failed={false} plans={[old]} />);
    const save = screen.getByText("Yeni planı ayrı kaydet");
    fireEvent.click(save); fireEvent.click(save);
    await waitFor(() => expect(nav.replace).toHaveBeenCalledWith(`/deneme-sinavlari/hazirliklarim#plan-${intent.id}`));
    expect(post).toHaveBeenCalledTimes(1);
    expect(post).toHaveBeenCalledWith("/api/learning/study-plan/sample",expect.objectContaining({
      body:JSON.stringify({id:intent.id,draft,owner}),
    }));
    expect(resumeGuest()).toBeNull();
  });
  it("sunucu sahibi ve katalog dışı içeriği reddeder, ayrı plana yalnız katalogdan üç adım ekler", async () => {
    const insert = vi.fn(async () => ({error:null}));
    const from = vi.fn(() => ({insert}));
    guard.mockResolvedValue({ok:true,ctx:{userId:owner,service:{from}}});
    const id = crypto.randomUUID();
    function save(data:unknown) { return POST(new Request("http://localhost", { method:"POST",body:JSON.stringify(data) })); }
    expect((await save({id,owner:"abe12a6e-2222-4222-8222-222222222222",draft})).status).toBe(400);
    expect((await save({id,owner,draft:{...draft,sample:"anatomy"}})).status).toBe(400);
    expect((await save({id,owner,draft:{...draft,answer:"private"}})).status).toBe(400);
    expect(from).not.toHaveBeenCalled();
    expect((await save({id,owner,draft})).status).toBe(200);
    expect(from.mock.calls).toEqual([["study_plans"],["study_plan_tasks"]]);
    expect(insert).toHaveBeenLastCalledWith(samplePlan(draft).tasks.map((title, sort_order) => ({plan_id:id, title, sort_order})));
  });
});

describe("K008 · planı koruyarak derse başlama", () => {
  it.each([["Ders notlarımı yükle","notlar"], ["Notum olmadan başla","hazir"]] as const)(
    "%s, aynı ders ve sınıfı aktarır", async (label, mode) => {
      const lesson: GuestDraft = {goal:"okul", detail:"s10", sample:"physics"};
      rememberGuest(lesson);
      approvePlanTransfer(lesson);
      const intent = planTransfer(owner)!;
      const post = vi.fn(async () => Response.json({planId:intent.id}));
      vi.stubGlobal("fetch", post);
      render(<ChooseStudyPlan owner={owner} failed={false} plans={[]} />);
      expect(screen.getAllByRole("button")).toHaveLength(2);
      expect(screen.getByText("10. sınıf · Fizik")).toBeTruthy();
      fireEvent.click(screen.getByRole("button", {name:label}));
      await waitFor(() => expect(nav.replace).toHaveBeenCalledTimes(1));
      const href = new URL(nav.replace.mock.calls[0]![0], "http://localhost");
      expect(href.pathname).toBe("/deneme-sinavlari/olustur");
      expect(href.searchParams.get("mod")).toBe(mode);
      expect(sampleSetup(href.searchParams.get("ilk"),mode)).toEqual({subject:"Fizik", gradeLevel:"10. sınıf",
        profileGoal:"Okul sınavları", curriculum:mode === "hazir"});
      expect(post).toHaveBeenCalledTimes(1);
      expect(planTransfer(owner)).toBeNull();
    });
  it.each([["notlar","dosya"],["hazir","yaz"]] as const)("genel öğrenci için %s konuşmayı hazırlar", (mode, kind) => {
    const href = new URL(sampleStartHref({ goal:"genel", detail:"", sample:"english" }, mode), "http://localhost");
    expect(href.pathname).toBe("/ogretmen");
    expect(href.searchParams.get("gonder")).toBe(kind);
    expect(samplePrompt(href.searchParams.get("ilk"))).toContain("Geçmiş zaman");
    expect(noExamRequested(samplePrompt(href.searchParams.get("ilk")))).toBe(true);
    expect(sampleSetup(href.searchParams.get("ilk"),mode)).toBeNull();
    expect(samplePrompt(href.searchParams.get("ilk") + ":yabancı")).toBe("");
    expect(samplePrompt("sample-v1:genel::kullanıcı")).toBe("");
  });
  it.each(["Ders notlarımı yükle", "Notum olmadan başla"])("K008 · %s kaydı teslimden sonra koparsa sunucu aynı planı açar", async label => {
    const lesson: GuestDraft = { goal:"okul", detail:"s10", sample:"physics" };
    rememberGuest(lesson);
    approvePlanTransfer(lesson);
    const intent = planTransfer(owner)!;
    const expected = samplePlan(lesson);
    const plans = new Map<string, Record<string, unknown>>();
    const tasks: { plan_id: string; title:string; sort_order:number }[] = [];
    const service = { from(table:string) {
      if (table === "study_plan_tasks") return {
        async insert(batch:typeof tasks) { tasks.push(...batch); return {error:null}; },
      };
      expect(table).toBe("study_plans");
      const where: Record<string,unknown> = {};
      return {
        async insert(data:{id:string}) {
          if (plans.has(data.id)) return {error:{code:"23505"}};
          plans.set(data.id,data);
          return {error:null};
        },
        select() { return this; },
        eq(key:string,value:unknown) { where[key] = value; return this; },
        async maybeSingle() {
          const row = plans.get(String(where.id));
          const found = row && Object.entries(where).every(([key,v])=>row[key]===v);
          return { data:found ? { id:where.id, study_plan_tasks:tasks.filter(t=>t.plan_id===where.id) } : null };
        },
      };
    }};
    guard.mockResolvedValue({ok:true,ctx:{userId:owner,service}});
    let lost = true;
    const post = vi.fn(async (path:string,init:RequestInit) => {
      const result = await POST(new Request("http://localhost"+path,init));
      if (lost) { lost=false; throw new Error("response_lost"); }
      return result;
    });
    vi.stubGlobal("fetch",post);
    const first = render(<ChooseStudyPlan owner={owner} failed={false} plans={[]} />);
    fireEvent.click(screen.getByRole("button",{name:label}));
    await screen.findByRole("alert");
    expect(nav.replace).not.toHaveBeenCalled();
    expect(plans.size).toBe(1);
    expect(planTransfer(owner)?.id).toBe(intent.id);
    first.unmount();
    render(<ChooseStudyPlan owner={owner} failed={false} plans={[]} />);
    fireEvent.click(screen.getByRole("button",{name:label}));
    await waitFor(()=>expect(nav.replace).toHaveBeenCalledTimes(1));
    expect(plans.size).toBe(1);
    expect(plans.get(intent.id)).toMatchObject({ user_id:owner, title:expected.title, status:expected.status });
    expect(tasks).toEqual(expected.tasks.map((title,sort_order)=>({title,sort_order,plan_id:intent.id})));
    expect(nav.replace).toHaveBeenCalledWith(sampleStartHref(lesson, label==="Ders notlarımı yükle" ? "notlar":"hazir"));
    expect(planTransfer(owner)).toBeNull();
    expect(post).toHaveBeenCalledTimes(2);
  });

  it("hatalı kayıt yanıtında taslak ve iki seçenek korunur", async () => {
    approvePlanTransfer(draft);
    vi.stubGlobal("fetch", vi.fn(async () => Response.json({planId:crypto.randomUUID()})));
    render(<ChooseStudyPlan owner={owner} failed={false} plans={[]} />);
    fireEvent.click(screen.getByText("Ders notlarımı yükle"));
    await screen.findByRole("alert");
    expect(nav.replace).not.toHaveBeenCalled();
    expect(planTransfer(owner)?.draft).toEqual(draft);
    expect(screen.getAllByRole("button")).toHaveLength(2);
  });
});
