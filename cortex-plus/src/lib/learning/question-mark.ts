/**
 * Soru kökü soru işaretiyle biter (29 Kasım 2026, canlı test: odaklı pratik kökleri "?"siz geliyordu). Modelsiz ve ders
 * bağımsız; kod metni yeniden yazmaz, yalnız sondaki noktalamayı düzeltir:
 *   - Zaten "?" ya da "!" / "…" / ":" ile bitiyorsa dokunulmaz (":" ile biten kök öncül listesidir).
 *   - Son sözcükler bir soru sözcüğü ya da soru eki taşıyorsa ("hangisidir", "nedir", "kaçtır", "nasıl", "neden",
 *     "kimdir", "nerede", "mi/mı/mu/mü") sona "?" konur; sondaki nokta "?" olur.
 *   - Soru sözcüğü yoksa (bildiren cümle, "… tamamlayınız.") olduğu gibi kalır.
 */

const QUESTION_WORD =
  /(?:^|[^\p{L}])(?:hangi\p{L}*|ne|nedir|neler\p{L}*|neden|niçin|niye|nasıl\p{L}*|kaç\p{L}*|kim\p{L}*|nere\p{L}*|ne\s+zaman|mı|mi|mu|mü|mıdır|midir|mudur|müdür)(?=$|[^\p{L}])/iu;

/** Kökün son kısmı (son 6 sözcük) bir soru sözcüğü taşıyor mu. */
export function endsAsQuestion(text: string): boolean {
  const tail = text.trim().replace(/[.\s]+$/u, "").split(/\s+/).slice(-6).join(" ");
  return QUESTION_WORD.test(tail.toLocaleLowerCase("tr"));
}

export function withQuestionMark(text: string): string {
  const trimmed = text.replace(/\s+$/u, "");
  if (!trimmed || /[?!…:]$/u.test(trimmed)) return text;
  if (!endsAsQuestion(trimmed)) return text;
  return `${trimmed.replace(/\.+$/u, "")}?`;
}
