const clarify = "Sıkıldım mı demek istedin, yoksa kendini sıkıcı mı buluyorsun?";

export type Line = { text:string; speed?:number };
type Practice = { language:string|null; scene:string|null; level:string; defer:boolean };
type Exchange = { lines: Line[]; review?: Line[] };

// Changing a preference is not an attempt at the exercise.
export function practiceSetting(text: string) {
  const command = text.trim().toLocaleLowerCase("tr").replace(/[.!?…]+$/u, "").trim();
  if (/^(?:düzeltmeleri sona bırak|sonunda düzelt|en son düzelt)$/u.test(command)) return "later";
  if (/^(?:cümle bitince düzelt|hemen düzelt)$/u.test(command)) return "now";
  if (/^[abc][12] seviyesinde konuşalım$/u.test(command)) return "level";
  return null;
}

export function settingResponse(text: string) {
  const setting = practiceSetting(text);
  if (setting === "later") return "Düzeltmeleri konuşmanın sonuna bırakacağım.";
  if (setting === "now") return "Anlam değişirse cümlen bitince düzelteceğim.";
  if (setting === "level") return "Seçtiğin düzeyde devam edelim.";
}

// Only a completed preference change can sit between two stages of a hint.
export function beforeSettings(history: readonly Turn[], index=history.length) {
  let i=index-1;
  while (i>0 && history[i].role==="assistant" && history[i-1].role==="user" &&
    !history[i].interrupted && !history[i].uncertain && history[i].final!==false &&
    history[i].text.trim()===settingResponse(history[i-1].text)) i-=2;
  const prior = history[i];
  const reply = prior?.role === "assistant" && !prior.interrupted && !prior.uncertain && prior.final!==false ? prior.text.trim() : "";
  if (reply === clarify) {
    const original = history[i-1];
    if (original?.role !== "user" || original.interrupted || original.uncertain || original.final===false ||
        !/^(?:[iı]m|[iı] am) boring$/u.test(normalized(original.text))) return {reply:"", index:i};
  }
  return {reply,index:i};
}

export function normalized(text: string) {
  return text.normalize("NFC").toLocaleLowerCase("tr").replace(/[“”"‘’']/gu,"")
    .replace(/[.,!?…]+/gu," ").trim().replace(/\s+/gu," ").replace(/^ıngilizce /u,"ingilizce ");
}

export function englishExchange(turn: Practice, text: string, reply: string): Exchange | null {
  if (turn.language !== "İngilizce") return null;
  const request = normalized(text);
  if (text.includes("?") && !/^(?:can|could|may) [iı] have /u.test(request)) return null;
  if (/boring|sıkıldım|sıkıcıyım/u.test(request)) {
    const phrase = "(?:[iı]m|[iı] am) boring";
    const pair = new RegExp("^(?:(sıkıldım|sıkıcıyım) demek istedim "+phrase+"|"+phrase+" (sıkıldım|sıkıcıyım) demek istedim)$","u").exec(request);
    const followUp = reply === clarify && /^(sıkıldım|sıkıcıyım)(?: demek istedim)?$/u.exec(request);
    const meaning = pair?.[1] ?? pair?.[2] ?? (followUp && followUp[1]);
    if (meaning === "sıkıcıyım") return turn.defer ? null : { lines: [{ text: "Kendini sıkıcı bulduğunu anlatmak için doğru söyledin." }, { text: "I’m boring." }] };
    if (meaning === "sıkıldım") return {
      lines: turn.defer ? [{ text:"Anladım. Bu ifadeye konuşmanın sonunda dönelim." }] :
        [{ text: "I’m boring, sıkıcıyım demek. Sıkıldığını şöyle söyleyebilirsin." }, { text: "I’m bored." }],
      review: turn.defer
        ? [{ text: "I’m boring, sıkıcıyım demek. Sıkıldığını şöyle söyleyebilirsin." }, { text: "I’m bored." }]
        : [{ text: "Sıkıldığını söylemek için I’m bored." }],
    };
    if (new RegExp("^"+phrase+"$","u").test(request)) return { lines: [{ text: clarify }] };
  }
  // Telaffuz hatası ses dökümünden çıkarılamaz. Yalnız öğrenci tekrarını açıkça
  // bildirdiğinde örneği seslendir. Bunu bir ölçüm ya da puan olarak kaydetme.
  const word = /^(ticket|passport|soup|bread|reservation|menu) (?:kelimesini|sözcüğünü) (?:iki kez|yine|tekrar) yanlış telaffuz ettim$/u.exec(request)?.[1];
  if (word) {
    const example = word[0].toUpperCase() + word.slice(1) + ".";
    const sample = [{ text: example, speed: 0.9 }, { text: example, speed: 1 }];
    return turn.defer
      ? { lines: [{ text: "Bu sözcüğü kapanışta iki hızda dinleyelim." }], review: sample }
      : { lines: sample };
  }
  if (/[“”"]/u.test(text)) return null;
  // Accept common alternatives without claiming independent mastery.
  if (turn.scene === "Havalimanı" && (!turn.level || /^(?:A[12]|B1)$/u.test(turn.level)) && /^here are (?:my|the) (?:passport and (?:my )?ticket|ticket and (?:my )?passport)$/u.test(request)) {
    const question = turn.level === "A1" ? "Do you have any bags?" :
      turn.level === "B1" ? "Which bag would you like to check in, and why?" : "Do you have any luggage to check in?";
    return { lines: [{text:question}] };
  }
  if (turn.level && !/^A[12]$/u.test(turn.level)) return null;
  if (turn.scene === "Restoran" && /^(?:[iı] would like|[iı]d like|(?:can|could|may) [iı] have) (?:some )?soup(?: and bread)?(?: please)?$/u.test(request)) {
    return { lines: [{text:"What would you like to drink?"}] };
  }
  // Anlam açıkken rolü bölme. Kısa dil bilgisi düzeltmesi yalnız kapanışta.
  if (/[‘’']/u.test(text)) return null;
  const item = /^(?:i|ı) has a (ticket|passport|reservation)$/u.exec(request)?.[1];
  if (!item) return null;
  const review = [{ text: "I öznesiyle have kullanılır. I have a " + item + "." }];
  if (turn.scene === "Restoran" && item === "reservation") {
    return { lines: [{ text: "Thank you. What name is the reservation under?" }], review };
  }
  if (turn.scene === "Havalimanı" && item !== "reservation") {
    return { lines: [{ text: item === "ticket" ? "May I see your passport, too?" : "May I see your ticket, too?" }], review };
  }
  return null;
}


// The exact reply is proof of this particular exchange, never a language score.
type Turn = {role:string; text:string; uncertain?:unknown; interrupted?:boolean; final?:boolean};
export function matchedReview(turn:Practice, history: readonly Turn[], index:number) {
  const ask=history[index], answer=history[index+1];
  if (ask.role !== "user" || answer?.role !== "assistant" ||
      [ask,answer].some(row=>row.uncertain || row.interrupted || row.final===false)) return;
  const {reply,index:anchor} = beforeSettings(history,index);
  const pair = englishExchange(turn, ask.text, reply);
  if (!pair?.review || answer.text.trim() !== pair.lines.map(line=>line.text).join(" ")) return;
  return { lines: pair.review, clarification: reply===clarify && !/boring/iu.test(ask.text) ? anchor : null };
}
