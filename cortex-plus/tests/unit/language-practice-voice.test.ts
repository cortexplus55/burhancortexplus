import { practiceHistory } from "@/lib/tutor/realtime/language-practice";
import { VOICE_HISTORY_TURNS } from "@/lib/tutor/realtime/config";
import { afterEach, expect, it, vi } from "vitest";
import { runVoiceTurn, type VoiceTurnDeps, type VoiceTurnInput } from "@/lib/tutor/realtime/voice-turn";
import type { VoiceTurnEvent } from "@/lib/tutor/realtime/config";

afterEach(() => vi.unstubAllEnvs());

const user = (text: string) => ({role:"user" as const, text});
const teacher = (text: string) => ({role:"assistant" as const, text});
const start = user("İngilizce havalimanı diyaloğu yapalım.");
const sentence = "Sıkıldım demek istedim. I'm boring.";

async function say(text:string, history:VoiceTurnInput["history"], options: {
  confidence?: number; uncertain?: string[]; live?:boolean; speed?: number; off?: boolean; refuse?: boolean;
  screen?: string; mode?: "general" | "only" | "mixed"; documentIds?: string[]; unavailable?: true; pointedStep?: string;
}={}) {
  vi.stubEnv("NEXT_PUBLIC_BILGE_LABS",options.off ? "off" : "on");
  const events: VoiceTurnEvent[] = [];
  const speech: {text:string;speed:number}[] = [];
  const phases: string[] = [];
  const model = vi.fn<VoiceTurnDeps["llm"]>(async ({onEvent})=>onEvent({type:"text",text:"Özgür yanıt."}));
  const transcript = {text,uncertain:options.uncertain ?? [],model:"fixture",fallback:false,
    seconds:2,confidence:options.confidence ?? 0.95};
  const deps: VoiceTurnDeps = {
    now:()=>0, log(){}, usage(){}, ttsModel:"fixture", screen:async()=>options.screen ?? null,
    authorizeReply:async(_,phase)=>{
      phases.push(phase);
      if (phase==="deliver" && options.refuse) return {ok:false,code:"quota",message:"Kredi yok"};
      return {ok:true,activeBilling:true,active:true,activeMs:100,sequence:1,minute:1,
        paidSeconds:60,balance:20,nextAffordable:true};
    },
    stt:async()=>transcript,
    tts:async({text,speed})=>{speech.push({text,speed}); return {chars:text.length,audio:Buffer.from([1])};},
    llm:model, searchWeb:async()=>null, searchDocuments:async()=>[], filler:async()=>null,
  };
  await runVoiceTurn({kind:"speech",audioParts:options.live ? [] : [new File(["fixture"], "speech.wav")],liveSpeech:options.live ? transcript : undefined,priorText:[],
    imageDataUrl:null,seedHistory:[],history,speed:options.speed ?? 1,voice:"marin",
    source:{mode:options.mode ?? "general",documentIds:options.documentIds ?? [],unavailable:options.unavailable}, supportsSpeechCheck:!options.live,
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
  const later = [start,user("Düzeltmeleri sona bırak")];
  const deferred = await say(sentence,later);
  expect(deferred.model).not.toHaveBeenCalled();
  expect(deferred.reply).toContain("sonunda");
  expect(deferred.reply).not.toContain("bored");
  const review = await say("Pratiği bitir",[...later,user(sentence),teacher(deferred.reply)]);
  expect(review.speech.at(-1)?.text).toBe("I’m bored.");
});

it("7.3 · düşük güven hataya, belirsiz sözcük sesli düzeltmeye dönüşmez", async()=>{
  const low = await say(sentence,[start],{confidence:0.5});
  expect(low.reply).toContain("tekrar");
  expect(low.model).not.toHaveBeenCalled();
  const uncertain = await say(sentence,[start],{uncertain:["boring"]});
  expect(uncertain.events).toContainEqual(expect.objectContaining({t:"speech_check"}));
  expect(uncertain.speech).toEqual([]);
  expect(uncertain.phases).toEqual([]);
  expect(uncertain.events).toContainEqual(expect.objectContaining({t:"speech_check",check:expect.objectContaining({fragment:"boring"})}));
  const live = await say(sentence,[start],{live:true,uncertain:["boring"]});
  expect(live.model).not.toHaveBeenCalled();
  expect(live.reply).toContain("tekrar");
  expect(live.reply).not.toMatch(/bored|puan|hata/iu);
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

it("K055 · belgesiz dersin karma kaynağında da yardım sırası ayar değişince kaybolmaz", async () => {
  const turns: VoiceTurnInput["history"] = [];
  async function next(text: string) {
    const result = await say(text, turns, { mode: "mixed" });
    expect(result.model).not.toHaveBeenCalled();
    turns.push(user(text), teacher(result.reply));
    return result;
  }
  expect((await next(start.text)).reply).toContain("passport");
  expect((await next("Türkçe ipucu ver")).reply).toContain("pasaport");
  await next("Düzeltmeleri sona bırak");
  expect((await next("Bir ipucu daha")).reply).toBe("Here are my…");
  await next("A2 seviyesinde konuşalım");
  const third = await next("İpucu ver");
  expect(third.speech.map(line => line.speed)).toEqual([0.9, 1]);
  const helped = await next("Here are my passport and ticket.");
  expect(helped.reply).toMatch(/luggage/i);
  expect(helped.reply).not.toMatch(/başardın|puan|doğru|kendin/iu);
  await next("Restoran rolüne geç");
  expect((await next("Türkçe ipucu ver")).reply).toContain("çorba");
  expect((await next("Could I have soup, please?")).reply).toMatch(/drink/i);
  for (const source of [{ unavailable: true as const }, { documentIds: ["book"] }]) {
    const result = await say(start.text, [], { mode: "mixed", ...source });
    expect(result.reply).not.toContain("May I see");
  }
});

it("K056 · ertelenen anlam hatası küçük hatayla birlikte kapanışa kalır, tek başına boring hata sayılmaz", async () => {
  const turns: VoiceTurnInput["history"] = [start, user("Düzeltmeleri sona bırak")];
  const ambiguous = await say("I’m boring.", turns);
  expect(ambiguous.reply).toContain("Sıkıldım");
  expect(ambiguous.reply).not.toContain("bored");
  turns.push(teacher("Peki."), user("I’m boring."), teacher(ambiguous.reply));
  const confirmed = await say("Sıkıldım demek istedim.", turns);
  expect(confirmed.reply).not.toContain("bored");
  const minor = await say("I has a ticket.", turns);
  const history = [...turns, user("Sıkıldım demek istedim."), teacher(confirmed.reply),
    user("I has a ticket."), teacher(minor.reply)];
  const close = await say("Pratiği bitir", history);
  expect(close.reply.match(/I’m bored\./g)).toHaveLength(1);
  expect(close.reply).toContain("I have a ticket.");
  const another = [...turns, user("Sıkıcıyım demek istedim."), teacher(confirmed.reply),
    user("I has a ticket."), teacher(minor.reply)];
  expect((await say("Pratiği bitir", another)).reply).not.toContain("bored");
  expect((await say("Pratiği bitir", history.slice(0,-3))).reply).not.toContain("bored");
  expect((await say("I am bored.", turns, {confidence:0.4})).reply).toContain("tekrar");
});

it("K056 · uzun sohbette doğrulanmış iki düzeltme son tur sınırında kalır, başka derse geçmez", async () => {
  const turns: VoiceTurnInput["history"] = [start, user("Düzeltmeleri sona bırak")];
  for (const text of [sentence, "I has a passport.", "Restoran rolüne geç", "Serbest sohbete geç"]) {
    turns.push(user(text), teacher((await say(text, turns)).reply));
  }
  turns.push(...Array.from({length:17},()=>[user("It's raining."), teacher("Do you like rain?")]).flat());
  const saved = practiceHistory(turns, VOICE_HISTORY_TURNS);
  expect(saved).toHaveLength(VOICE_HISTORY_TURNS);
  expect(saved.at(-1)).toBe(turns.at(-1));
  const report = await say("Pratiği bitir",saved);
  expect(report.reply).toContain("I’m bored.");
  expect(report.reply).toContain("I have a passport.");
  const fresh = practiceHistory([...turns,user("Pratiği bitir"),start],VOICE_HISTORY_TURNS);
  expect((await say("Pratiği bitir",fresh)).reply).not.toMatch(/bored|passport/i);
});

it("7.3 · doğru alternatif, düzeltme arası tercih ve kapanışta sahte başarıyı ayırır",async()=>{
  const turns:VoiceTurnInput["history"]=[start];
  const next=async(text:string)=>{
    const result=await say(text,turns);
    turns.push(user(text),teacher(result.reply));
    return result;
  };
  await next("I’m boring.");
  await next("Sonunda düzelt");
  await next("Sıkıcıyım demek istedim.");
  await next("I'm bored.");
  const report=await next("Pratiği bitir");
  expect(report.model).not.toHaveBeenCalled();
  expect(report.reply).toContain("doğrulayabildiğim bir düzeltme yok");
  expect(report.reply).not.toMatch(/bored|boring|puan|başarı|mükemmel/i);
  await next(start.text);
  await next("I’m boring.");
  await next("Düzeltmeleri sona bırak");
  expect((await next("Sıkıldım")).reply).not.toMatch(/bored/);
  await next("Cümle bitince düzelt");
  expect((await next("Pratiği bitir")).reply).toContain("I’m bored.");
});

it.each([
  ["A1", "Passport, pasaport. Ticket, bilet.", "Do you have any bags?", 0.9],
  ["B1", "Passport, pasaport. Ticket, bilet. İki belgeyi kendi sözlerinle sun.", "Which bag would you like to check in, and why?", 1],
] as const)("K055 · aynı pasaport sorusundan sonra %s için ipucu ve devam",async(level,words,follow,speed)=>{
  const turns: VoiceTurnInput["history"]=[];
  const next=async(text:string,pace:number)=>{
    const result=await say(text,turns,{speed:pace,mode:"mixed"});
    expect(result.model).not.toHaveBeenCalled();
    turns.push(user(text),teacher(result.reply));
    return result;
  };
  expect((await next(start.text,1)).reply).toBe("May I see your passport and ticket, please?");
  await next(level+" seviyesinde konuşalım",1);
  const first=await next("Bir ipucu lütfen",speed);
  expect(first.speech).toEqual([{text:words,speed}]);
  expect(first.reply).not.toMatch(/Here are/);
  const second=await next("Bir ipucu daha lütfen",speed);
  expect(second.reply).toMatch(/^Here are( my)?…$/);
  const third=await next("Bir ipucu daha lütfen",speed);
  expect(third.speech.map(line=>line.speed)).toEqual([0.9,1]);
  const repeat=await next("Here are my passport and ticket.",speed);
  expect(repeat.speech).toEqual([{text:follow,speed}]);
  const manual=await next(sentence,1.15);
  expect(manual.speech.at(-1)).toEqual({text:"I’m bored.",speed:1.15});
  const close=await next("Pratiği bitir",1.15);
  expect(close.reply).not.toMatch(/passport|başarı|puan/i);
});
