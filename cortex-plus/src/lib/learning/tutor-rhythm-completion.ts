import type { LessonBlock, LessonV3 } from "@/lib/learning/lesson-v3";
import { EXAMPLE_CLASSIFICATION_RULE, TUTOR_VOICE_LINE } from "@/lib/learning/teaching-rubric";
import { opensWithAnchor } from "@/lib/learning/tutor-rhythm";

/**
 * Özel ders ritmi tamamlaması (29 Kasım 2026, canlı P1). 5 konulu canlı testte giriş derslerinin hiçbirinde "Şöyle
 * düşün:" çapası çıkmadı (0/5), çözümlü örnekte "Neden?" satırı yalnız 1/5 derste vardı: kural istemde yumuşak kaldı,
 * yazar atladı. Ders bitince iki vuruştan biri eksikse TEK küçük çağrı yalnız eksik olanı ister; şema tamamlamasıyla
 * (`completeLessonDiagram`) aynı kalıp ve aynı "tek geçiş" istisnası. Kod metin yazmaz, yalnız sıkı denetler:
 *   - Çapa "Şöyle düşün:" ile başlar, 2-3 cümle (en çok 480 karakter), dersin ve kaynağın taşımadığı sayı içermez; dersin
 *     seçilen ekranına, ilk anlatım metninin hemen arkasına girer.
 *   - Gerekçeler adımlı ama gerekçesiz çözümlü örneğe gelir; sayısı adım sayısına eşit, her biri tek kısa satır.
 * Geçmeyen parça alınmaz; çağrı düşer ya da süre aşarsa ders aynen yayımlanır.
 */

export const RHYTHM_COMPLETION_MS = 20_000;
const ANCHOR_MAX_CHARS = 480;
const ANCHOR_MIN_CHARS = 40;
const REASON_MAX_CHARS = 240;
const SCREEN_BLOCK_CAP = 12;

export type RhythmNeeds = {
  anchor: boolean;
  /** Adımlı (en az iki adım) ama gerekçesi eksik çözümlü örnekler. */
  examples: { screen: number; block: number; steps: string[] }[];
};

/** Dersin eksik vuruşları: metinde "Şöyle düşün:" yok mu, hangi çözümlü örneğin gerekçesi eksik. */
export function rhythmNeeds(lesson: Pick<LessonV3, "screens">): RhythmNeeds {
  let anchor = true;
  const examples: RhythmNeeds["examples"] = [];
  lesson.screens.forEach((screen, screenIndex) => {
    screen.blocks.forEach((block, blockIndex) => {
      if (block.type === "text" && opensWithAnchor(block.text)) anchor = false;
      if (block.type !== "example") return;
      const steps = block.example.steps ?? [];
      const reasons = block.example.reasons ?? [];
      if (steps.length >= 2 && steps.some((_, index) => !reasons[index]?.trim())) {
        examples.push({ screen: screenIndex, block: blockIndex, steps: [...steps] });
      }
    });
  });
  return { anchor, examples };
}

export function rhythmNeeded(needs: RhythmNeeds): boolean {
  return needs.anchor || needs.examples.length > 0;
}

export const RHYTHM_COMPLETION_SYSTEM =
  "Sen sabırlı bir özel ders hocasısın. Yazılmış bir dersin yalnız eksik olan iki vuruşunu tamamlarsın; dersin başka hiçbir " +
  "yerine dokunmazsın, yeni bilgi eklemezsin.\n" +
  "1) ŞÖYLE DÜŞÜN (yalnız EKSİK listesinde varsa): Dersin en soyut kavramını seç ve öğrencinin gündelik dünyasından somut " +
  "bir çapa yaz: 2-3 cümle, 'Şöyle düşün:' ile başlar. Kavramı kaynaktaki anlamıyla taşır; yeni sayı, eşik, formül ya da " +
  "kural yok. 'screen' çapanın konacağı ekranın sırasıdır (o kavramın anlatıldığı ekran).\n" +
  `${EXAMPLE_CLASSIFICATION_RULE}\n` +
  "2) NEDEN (yalnız EKSİK listesindeki örnekler): Listedeki her çözümlü örneğin her adımı için, adımın NEDEN yapıldığını tek " +
  "kısa satırla yaz (aynı sırada, adım sayısı kadar satır). Adımı tekrar etme; o adımı hangi kuralın ya da hangi verinin " +
  "gerektirdiğini söyle. Yeni bilgi yok.\n" +
  `${TUTOR_VOICE_LINE}\n\n` +
  "Yalnız JSON. Eksik olmayan parçayı yazma.\n" +
  '{"anchor":{"screen":1,"text":"Şöyle düşün: ..."},"reasons":[{"screen":2,"block":1,"reasons":["...","..."]}]}';

/** Ekranın kısa hâli: başlık ve anlatım metinleri (çapanın yeri için). */
function screenBrief(lesson: Pick<LessonV3, "screens">): string {
  return lesson.screens
    .map((screen, index) => {
      const texts = screen.blocks
        .filter((block): block is Extract<LessonBlock, { type: "text" }> => block.type === "text")
        .map((block) => block.text.replace(/\s+/g, " ").slice(0, 220));
      return `EKRAN ${index}: ${screen.heading}${texts.length ? `\n  ${texts.join("\n  ")}` : ""}`;
    })
    .join("\n");
}

export function rhythmCompletionUserPrompt(
  lesson: Pick<LessonV3, "screens">,
  needs: RhythmNeeds,
  input: { topicLabel: string; source: string; mode: "document" | "topic" },
): string {
  const missing: string[] = [];
  if (needs.anchor) missing.push("- Şöyle düşün çapası (dersin hiçbir yerinde yok)");
  for (const example of needs.examples) {
    missing.push(
      `- Çözümlü örnek (screen ${example.screen}, block ${example.block}) adımları:\n${example.steps
        .map((step, index) => `    ${index + 1}. ${step.replace(/\s+/g, " ").slice(0, 200)}`)
        .join("\n")}`,
    );
  }
  const source =
    input.mode === "document"
      ? `KAYNAK (kısaltılmış):\n${input.source.slice(0, 4_000)}`
      : "KAYNAK: (belgesiz ders; konunun yerleşik ders kitabı bilgisi geçerli)";
  return `KONU: ${input.topicLabel}\n\n${source}\n\nDERS:\n${screenBrief(lesson)}\n\nEKSİK:\n${missing.join("\n")}`;
}

const NUMBER = /\d+(?:[.,]\d+)?/g;

function numbersIn(text: string): Set<string> {
  return new Set((text.match(NUMBER) ?? []).map((value) => value.replace(",", ".")));
}

function lessonText(lesson: Pick<LessonV3, "screens">): string {
  return JSON.stringify(lesson.screens);
}

function sentenceCount(text: string): number {
  return text.split(/(?<=[.!?])\s+/u).filter((part) => part.trim()).length;
}

/** Çapa geçerli mi: "Şöyle düşün:" ile başlar, 2-3 cümle, uzunluk sınırında, ders ya da kaynakta olmayan sayı yok. */
export function validAnchor(text: string, known: string): boolean {
  const trimmed = text.trim();
  if (!opensWithAnchor(trimmed)) return false;
  if (trimmed.length < ANCHOR_MIN_CHARS || trimmed.length > ANCHOR_MAX_CHARS) return false;
  const count = sentenceCount(trimmed);
  if (count < 2 || count > 4) return false;
  const allowed = numbersIn(known);
  return [...numbersIn(trimmed)].every((value) => allowed.has(value));
}

export type RhythmApplied = { lesson: LessonV3; anchor: boolean; reasoned: number; rejected: number };

/**
 * Tamamlamayı uygular (saf). Çapa seçilen ekranda ilk anlatım metninin arkasına (yoksa ekranın başındaki sorudan sonraya)
 * girer; ekranın kutu tavanı aşılmaz. Gerekçe yalnız EKSİK listesindeki örneğe, adım sayısı kadar satırla.
 */
export function applyRhythmCompletion(
  lesson: LessonV3,
  needs: RhythmNeeds,
  raw: unknown,
  known: string,
): RhythmApplied {
  const record = raw && typeof raw === "object" ? (raw as Record<string, unknown>) : {};
  let rejected = 0;
  let anchored = false;
  let reasoned = 0;
  const screens = lesson.screens.map((screen) => ({ ...screen, blocks: [...screen.blocks] }));
  const knownText = `${lessonText(lesson)}\n${known}`;

  if (needs.anchor && record.anchor && typeof record.anchor === "object") {
    const anchor = record.anchor as Record<string, unknown>;
    const screenIndex = typeof anchor.screen === "number" && Number.isInteger(anchor.screen) ? anchor.screen : -1;
    const text = typeof anchor.text === "string" ? anchor.text.trim() : "";
    const screen = screens[screenIndex];
    if (screen && screen.blocks.length < SCREEN_BLOCK_CAP && validAnchor(text, knownText)) {
      const firstText = screen.blocks.findIndex((block) => block.type === "text");
      const leadingCheck = screen.blocks[0]?.type === "check" ? 1 : 0;
      const at = firstText >= 0 ? firstText + 1 : leadingCheck;
      screen.blocks.splice(at, 0, { type: "text", text } as LessonBlock);
      anchored = true;
    } else rejected += 1;
  }

  // Örnek ekran ve kutu sırasıyla eşlenir; şema/sahne aynı ekrana kutu eklediyse kutu sırası kayabilir: ekranda tek
  // eksik örnek varsa o, kutu ise adımlarıyla bulunur.
  const wanted = [...needs.examples];
  const patches = Array.isArray(record.reasons) ? (record.reasons as unknown[]) : [];
  for (const patch of patches) {
    if (!patch || typeof patch !== "object") continue;
    const row = patch as Record<string, unknown>;
    const onScreen = wanted.filter((item) => item.screen === row.screen);
    const example = onScreen.find((item) => item.block === row.block) ?? (onScreen.length === 1 ? onScreen[0] : undefined);
    const reasons = Array.isArray(row.reasons) ? (row.reasons as unknown[]) : null;
    if (
      !example ||
      !reasons ||
      reasons.length !== example.steps.length ||
      !reasons.every((reason) => typeof reason === "string" && reason.trim().length >= 4 && reason.length <= REASON_MAX_CHARS)
    ) {
      rejected += 1;
      continue;
    }
    const screen = screens[example.screen];
    if (!screen) {
      rejected += 1;
      continue;
    }
    const blockIndex = screen.blocks.findIndex(
      (block) => block.type === "example" && JSON.stringify(block.example.steps ?? []) === JSON.stringify(example.steps),
    );
    const block = screen.blocks[blockIndex];
    if (!block || block.type !== "example") {
      rejected += 1;
      continue;
    }
    screen.blocks[blockIndex] = {
      ...block,
      example: { ...block.example, reasons: (reasons as string[]).map((reason) => reason.trim()) },
    };
    wanted.splice(wanted.indexOf(example), 1);
    reasoned += 1;
  }
  return { lesson: { ...lesson, screens }, anchor: anchored, reasoned, rejected };
}
