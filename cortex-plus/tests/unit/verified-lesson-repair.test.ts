import { it, vi, expect } from "vitest";
import { fakeSupabase } from "./helpers/query-recorder";
import { lessonV3Schema } from "@/lib/learning/lesson-v3";
import { gradeCheckAction } from "@/lib/learning/node/actions/grade-check";
import type { NodeContext } from "@/lib/learning/node/context";

const reader = vi.hoisted(() => vi.fn());
vi.mock("server-only",()=>({}));
vi.mock("@/lib/learning/node/meaning",()=>({meaningEnabled:()=>true, tryMeaning: reader}));
vi.mock("@/lib/learning/local-practice/server",()=>({localPracticeAction:vi.fn()}));

it("anlam okumasının doğrulanmış yanlışı da aynı sayfa, örnek ve tekrar denetiminden geçer",async()=>{
  const source={file:"yönerge.pdf",page:6};
  const example={prompt:"Öyküyü Ece yazdı, Ali basıma hazırladı. Yazarı kim?",
    solution:"Ece metni oluşturdu. Ali yayıma hazırladı. Yazar Ece."};
  async function run(page:number,verdict:unknown,text="Matbaada basılmasını sağlar."){
    const lesson=lessonV3Schema.parse({format:3,title:"Metnin yolculuğu",screens:[{
      heading:"Roller",concept:"Yazar",source,blocks:[{type:"text",text:"Kitabın yazarı ve editörü farklı işler yapar."},
      {type:"check",check:{type:"explain",prompt:"Yazarın görevi nedir?",expectedPoints:["Yazar metni kaleme alır"],
        explanation:"Metni oluşturan kişi yazardır.",repairExample:{...source,concept:"Yazar",page,...example}}}]}]});
    reader.mockResolvedValue(verdict);
    const {service}=fakeSupabase(()=>({data:{payload:{lesson}}}));
    const res=await gradeCheckAction({service,kind:"lesson",userId:"owner",nodeId:"n",prepId:"p",prep:{},
      parsed:{data:{attemptId:"a",sectionIndex:0,checkAnswer:{text}}}} as unknown as NodeContext);
    return res.json();
  }
  const no={correct:false,message:"Yazarla baskıyı yapan kişinin görevleri farklı."};
  expect((await run(6,no)).repairExample).toEqual(example);
  for(const result of [await run(5,no),await run(6,{...no,unmeasured:true}),await run(6,null),await run(6,{correct:true})])
    expect(result).not.toHaveProperty("repairExample");
  reader.mockClear();
  expect(await run(6,no,"Emin değilim")).toMatchObject({unmeasured:true});
  expect(reader).not.toHaveBeenCalled();
});
