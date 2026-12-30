import { afterEach, expect, it, vi } from "vitest";
import { runVoiceTurn, type VoiceTurnDeps, type VoiceTurnInput } from "@/lib/tutor/realtime/voice-turn";
import type { VoiceTurnEvent } from "@/lib/tutor/realtime/config";

afterEach(() => vi.unstubAllEnvs());

const user = (text: string) => ({role:"user" as const, text});
const teacher = (text: string) => ({role:"assistant" as const, text});
const start = user("İngilizce havalimanı diyaloğu yapalım.");
const sentence = "Sıkıldım demek istedim. I'm boring.";

async function say(text:string, history:VoiceTurnInput["history"], options: {
  confidence?: number; uncertain?: string[]; speed?: number; off?: boolean; refuse?: boolean;
  screen?: string; mode?: "general" | "only"; pointedStep?: string;
}={}) {
  vi.stubEnv("NEXT_PUBLIC_BILGE_LABS",options.off ? "off" : "on");
  const events: VoiceTurnEvent[] = [];
  const speech: {text:string;speed:number}[] = [];
  const phases: string[] = [];
  const model = vi.fn<VoiceTurnDeps["llm"]>(async ({onEvent})=>onEvent({type:"text",text:"Özgür yanıt."}));
  const deps: VoiceTurnDeps = {
    now:()=>0, log(){}, usage(){}, ttsModel:"fixture", screen:async()=>options.screen ?? null,
    authorizeReply:async(_,phase)=>{
      phases.push(phase);
      if (phase==="deliver" && options.refuse) return {ok:false,code:"quota",message:"Kredi yok"};
      return {ok:true,activeBilling:true,active:true,activeMs:100,sequence:1,minute:1,
        paidSeconds:60,balance:20,nextAffordable:true};
    },
    stt:async()=>({text,uncertain:options.uncertain ?? [],model:"fixture",fallback:false,
      seconds:2,confidence:options.confidence ?? 0.95}),
    tts:async({text,speed})=>{speech.push({text,speed}); return {chars:text.length,audio:Buffer.from([1])};},
    llm:model, searchWeb:async()=>null, searchDocuments:async()=>[], filler:async()=>null,
  };
  await runVoiceTurn({kind:"speech",audioParts:[new File(["fixture"], "speech.wav")],priorText:[],
    imageDataUrl:null,seedHistory:[],history,speed:options.speed ?? 1,voice:"marin",
    source:{mode:options.mode ?? "general",documentIds:[]}, supportsSpeechCheck:true,
    instructions:"Ders",greeting:"",pointedStep:options.pointedStep}, deps,
  event=>events.push(event),new AbortController().signal);
  const last = events.at(-1);
  return {events,speech,phases,model,reply:last?.t==="done" ? last.text : ""};
}

it.each([
  ["İngilizce", "havalimanı", "Passport", "Here are my", "Here are my passport and ticket."],
  ["Almanca", "havalimanı", "Reisepass", "Hier sind", "Hier sind mein Reisepass und mein Ticket."],
  ["Fransızca", "havalimanı", "Passeport", "Voici mon", "Voici mon passeport et mon billet."],
  ["İspanyolca", "havalimanı", "Pasaporte", "Aquí tiene", "Aquí tiene mi pasaporte y mi billete."],
  ["İngilizce", "restoran", "Soup", "I would like", "I would like soup and bread, please."],
  ["Almanca", "restoran", "Suppe", "Ich hätte gern", "Ich hätte gern Suppe und Brot."],
  ["Fransızca", "restoran", "Soupe", "Je voudrais", "Je voudrais de la soupe et du pain."],
  ["İspanyolca", "restoran", "Sopa", "Quisiera", "Quisiera sopa y pan, por favor."],
])("7.2 · %s %s rolünde üç yardım ve örnek ses isteği", async (language,scene,word,stem,answer)=>{
  const turns: VoiceTurnInput["history"] = [];
  const next = async (text:string) => {
    const result = await say(text,turns);
    expect(result.model).not.toHaveBeenCalled();
    expect(result.phases).toEqual(["check","deliver"]);
    turns.push(user(text),teacher(result.reply));
    return result;
  };
  await next(language+" "+scene+" diyaloğu yapalım.");
  const intro = await next("Bana Türkçe bir ipucu verir misin?");
  expect(intro.reply).toContain(word);
  expect(intro.reply).toContain(scene==="havalimanı" ? "pasaport" : "çorba");
  expect(intro.reply).not.toContain(stem);
  const second = await next("Biraz daha yardım eder misin?");
  expect(second.reply).toContain(stem);
  expect(second.reply).not.toContain(answer);
  const final = await next("Bir ipucu daha lütfen.");
  expect(final.speech).toEqual([{text:answer,speed:0.9},{text:answer,speed:1}]);
  expect(final.events.filter(e=>e.t==="audio")).toHaveLength(2);
  expect((await say("Serbest sohbete geç",turns)).model).toHaveBeenCalledTimes(1);
});

it("7.3 · İngilizce sözde niyeti ayırır, ertelemeyi ve öğrenci hızını korur",async()=>{
  const correction = await say(sentence,[start],{speed:1.15});
  expect(correction.speech.at(-1)).toEqual({text:"I’m bored.",speed:1.15});
  expect(correction.model).not.toHaveBeenCalled();
  const ambiguous = await say("I'm boring.",[start]);
  expect(ambiguous.reply).toContain("Sıkıldım");
  expect(ambiguous.reply).not.toContain("I’m bored");
  expect((await say("Sıkıcıyım demek istedim. I’m boring.",[start])).reply).not.toContain("I’m bored");
  expect((await say(sentence,[start,user("Düzeltmeleri sona bırak")])).model).toHaveBeenCalledTimes(1);
});

it("7.3 · düşük güven hataya, belirsiz sözcük sesli düzeltmeye dönüşmez", async()=>{
  const low = await say(sentence,[start],{confidence:0.5});
  expect(low.reply).toContain("tekrar");
  expect(low.model).not.toHaveBeenCalled();
  const uncertain = await say(sentence,[start],{uncertain:["boring"]});
  expect(uncertain.events).toContainEqual(expect.objectContaining({t:"speech_check"}));
  expect(uncertain.speech).toEqual([]);
  expect(uncertain.phases).toEqual([]);
});

it("K055 · durdurma, özel bağlam, kaynak, denetim ve kredi kapıları önce gelir", async()=>{
  expect((await say(sentence,[start],{off:true})).model).toHaveBeenCalledTimes(1);
  expect((await say(sentence,[start],{pointedStep:"2x"})).model).toHaveBeenCalledTimes(1);
  expect((await say(sentence,[start],{mode:"only"})).reply).not.toContain("I’m bored");
  expect((await say(sentence,[start,user("Pratiği bitir")])).model).toHaveBeenCalledTimes(1);
  expect((await say(sentence,[start],{screen:"Güvenli yanıt."})).reply).toBe("Güvenli yanıt.");
  const refused = await say(sentence,[start],{refuse:true});
  expect(refused.events.some(e=>e.t==="sentence" || e.t==="audio")).toBe(false);
  expect(refused.events.some(e=>e.t==="error" && e.code==="quota")).toBe(true);
  expect(refused.speech).toEqual([]);
  expect((await say("Yardım et",[start,teacher("Where do you live?")])).model).toHaveBeenCalledTimes(1);
});

it("K056 ve 7.3 · tek konuşmada anlam, küçük dil bilgisi, telaffuz tekrarı ve belirsiz sözü ayırır", async () => {
  const turns = [start, teacher("May I see your passport and ticket, please?")];
  const next = async (text: string, speed = 1) => {
    const result = await say(text, turns, { speed });
    expect(result.model).not.toHaveBeenCalled();
    expect(result.phases).toEqual(["check", "deliver"]);
    turns.push(user(text), teacher(result.reply));
    return result;
  };
  expect((await next(sentence, 1.15)).speech.at(-1)).toEqual({ text: "I’m bored.", speed: 1.15 });
  const minor = await next("I has a ticket.");
  expect(minor.reply).not.toMatch(/have|düzelt|yanlış/iu);
  const repeat = await next("Ticket kelimesini iki kez yanlış telaffuz ettim.");
  expect(repeat.speech).toEqual([{ text: "Ticket.", speed: 0.9 }, { text: "Ticket.", speed: 1 }]);
  const uncertain = await say("I has a passport.", turns, { uncertain: ["has"] });
  expect(uncertain.events.some(e => e.t === "speech_check")).toBe(true);
  expect(uncertain.speech).toEqual([]);
  const low = await say("I has a passport.", turns, { confidence: 0.4 });
  expect(low.reply).toContain("tekrar");
  turns.push(user("I has a passport."), teacher(low.reply));
  await next("I has a ticket.");
  const summary = await next("Pratiği bitir.");
  expect(summary.reply).toContain("I’m bored.");
  expect(summary.reply.match(/I have a ticket\./g)).toHaveLength(1);
  expect(summary.reply).not.toMatch(/passport|puan|telaffuz hatası/iu);
  expect(summary.events.filter(e => e.t === "audio")).toHaveLength(summary.speech.length);
});

it("K056 · ertelemeyi korur, kesilmiş veya önceki alıştırmadaki sözü özete taşımaz", async () => {
  const earlier = await say(sentence, [start]);
  const turns = [start, user(sentence), teacher(earlier.reply), user("Pratiği bitir"), teacher("Bitti."),
    user("İngilizce restoran diyaloğu yapalım."), user("Düzeltmeleri sona bırak")];
  const minor = await say("I has a reservation.", turns);
  expect(minor.reply).not.toContain("I have");
  turns.push(user("I has a reservation."), teacher(minor.reply));
  const pronunciation = "Soup kelimesini yine yanlış telaffuz ettim.";
  const later = await say(pronunciation, turns);
  expect(later.reply).not.toContain("Soup");
  const full = [...turns, user(pronunciation), teacher(later.reply)];
  const summarise = await say("Pratiği özetle.", full);
  expect(summarise.reply).toContain("I have a reservation.");
  expect(summarise.speech.slice(-2)).toEqual([{ text: "Soup.", speed: 0.9 }, { text: "Soup.", speed: 1 }]);
  expect(summarise.reply).not.toContain("bored");
  const interrupted = await say("Pratiği bitir.", [...turns.slice(0, -1), teacher(minor.reply.slice(0, 3))]);
  expect(interrupted.reply).not.toContain("I have a reservation.");
  expect((await say("Pratiği bitir.", turns, { confidence: 0.45 })).reply).not.toContain("reservation");
});

it("K056 · başka dil, olumsuzlama ve doğrulanmayan telaffuz kişisel hata sayılmaz", async () => {
  for (const text of ["I have a ticket.", "I has a ticket demedim.", "Ticket nasıl okunur?",
    "Ticket kelimesini yanlış telaffuz ettim mi?", "I has a ticket. Doğrusu ne?"]) {
    expect((await say(text, [start])).model).toHaveBeenCalledOnce();
  }
  const german = user("Almanca havalimanı diyaloğu yapalım.");
  expect((await say("I has a ticket.", [german])).model).toHaveBeenCalledOnce();
  expect((await say("I has a ticket.", [start], { screen: "Güvenli yanıt." })).reply).toBe("Güvenli yanıt.");
  const refused = await say("I has a ticket.", [start], { refuse: true });
  expect(refused.speech).toEqual([]);
});
