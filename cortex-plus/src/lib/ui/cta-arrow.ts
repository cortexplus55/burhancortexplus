/**
 * Düğme ve bağlantı oklarının tek kuralı (1 Aralık 2026, ürün sahibi). Saf modül.
 *
 * Kök neden: düğme metni ham ok karakteri taşıyordu ("Başla →", "← Geri") ve aynı düğmede ok simgesi de vardı;
 * dersin ana düğmesinde ayrıca CSS bir "↵" daha ekliyordu (`CornerDownLeft` simgesinin yanında). Ekranda çift ok
 * (bazen iki ayrı yön) çıkıyordu. Kural: düğme ve bağlantı metninde ham ok **yok**; yön yalnız `CtaArrow`
 * bileşeninden (simge, `aria-hidden`) gelir. Etiket veriden geliyorsa `ctaLabel` baştaki/sondaki oku söker.
 *
 * İçerikteki ok (formül, "A → B" süreci, klavye tuşu) bu kuralın dışındadır: yalnız etiketin başı ve sonu sökülür.
 */

/**
 * Düğme etiketinin başında ya da sonunda duran ham ok karakterleri. «…» Türkçe tırnaktır, ok sayılmaz.
 */
export const RAW_CTA_ARROWS = ["→", "←", "⟶", "⟵", "›", "‹", "↗", "➜", "➔", "⇒", "⇐", "↵"] as const;

const ARROW_CLASS = RAW_CTA_ARROWS.map((char) => char.replace(/[\\\]^-]/g, "\\$&")).join("");
const LEADING = new RegExp(`^[\\s${ARROW_CLASS}]+`, "u");
const TRAILING = new RegExp(`[\\s${ARROW_CLASS}]+$`, "u");

/** Etiket başında ya da sonunda ham ok var mı (içerikteki "A → B" sayılmaz). */
export function hasRawCtaArrow(label: string): boolean {
  const trimmed = label.trim();
  if (!trimmed) return false;
  return RAW_CTA_ARROWS.some((char) => trimmed.startsWith(char) || trimmed.endsWith(char));
}

/**
 * Düğme etiketinin başındaki ve sonundaki ham okları söker; ortadaki içerik ("35 → 100") dokunulmaz.
 * Yönü `CtaArrow` çizer.
 */
export function ctaLabel(label: string): string {
  return label.trim().replace(LEADING, "").replace(TRAILING, "");
}
