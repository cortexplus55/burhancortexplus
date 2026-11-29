/** Ders adımındaki kaynak künyesini öğrencinin belgesine bağlar. Yeni sekme açılmaz. */

/** Şekil sayfasının ekindeki satırlar (sunucu `figure-pages.ts` kurar; ilk 12). */
export type FigureHintRef = { page: number; lines: string[] };

export type SourceDocRef = {
  id: string;
  name: string;
  pages?: string;
  /** Şekil okunmuş sayfalar (29 Ekim 2026): adım bu sayfadaysa şekil derse gömülü gösterilir. */
  figurePages?: number[];
  /** Şekil sayfalarının ipucu satırları: kart, değeri anan ekrana yerleşir (Paket H). */
  figureHints?: FigureHintRef[];
  /**
   * Yalnız yardımcı kaynak olarak derse giren şekil sayfaları: ekran anmadıkça yedek yere
   * konmaz. Yardımcı kaynağın şekli, ders hiç anmadığı hâlde şema kartı oluyordu.
   */
  figureSupportOnly?: number[];
  /**
   * Konunun bu belgedeki sayfaları (kendi sayfaları, sonra yardımcı sayfalar; 29 Kasım 2026, "Kaynak notu gör"). Verilmezse
   * `pages` metninin ilk sayısı.
   */
  pageList?: number[];
};

export type LessonSourceMatch = { documentId: string; page: number; fileName: string };

/** Adımın kaynak sayfası belgenin şekil sayfalarından biri mi. */
export function isFigurePage(match: LessonSourceMatch | null, docs: readonly SourceDocRef[]): boolean {
  if (!match) return false;
  const doc = docs.find((item) => item.id === match.documentId);
  return Boolean(doc?.figurePages?.includes(match.page) || doc?.figureHints?.some((hint) => hint.page === match.page));
}

/** Eşleşen şekil sayfasının ipucu satırları (kart PDF dışı kaynakta bunları gösterir). */
export function figureHintsFor(match: LessonSourceMatch | null, docs: readonly SourceDocRef[]): string[] {
  if (!match) return [];
  const doc = docs.find((item) => item.id === match.documentId);
  return doc?.figureHints?.find((hint) => hint.page === match.page)?.lines ?? [];
}

function fold(value: string): string {
  return value.trim().toLocaleLowerCase("tr-TR");
}

export function firstPageNumber(pages: string | undefined): number | undefined {
  const match = pages?.match(/\d+/);
  if (!match) return undefined;
  const page = Number(match[0]);
  return page > 0 ? page : undefined;
}

/**
 * Adımın sayfası varsa onu kullan. Dosya adı bir belgeye oturursa o belge;
 * tek belge varsa adım dosya adı taşımasa da o. Birden çok belgede tahmin yok.
 */
export function matchLessonSource(
  source: { file: string; page?: number } | undefined,
  docs: SourceDocRef[],
): LessonSourceMatch | null {
  if (!docs.length) return null;
  const pageFromStep = source?.page && source.page > 0 ? source.page : undefined;
  const file = source?.file ? fold(source.file) : "";
  const named = file
    ? docs.find((doc) => fold(doc.name) === file) ??
      docs.find((doc) => {
        const name = fold(doc.name);
        return name.length > 0 && (name.includes(file) || file.includes(name));
      })
    : undefined;
  const doc = named ?? (docs.length === 1 ? docs[0] : undefined);
  if (!doc) return null;
  const page = pageFromStep ?? firstPageNumber(doc.pages);
  if (!page) return null;
  return { documentId: doc.id, page, fileName: doc.name };
}

/* ───────────── Şekil kartının yeri (29 Ekim 2026, Paket H) ───────────── */

/*
  Neden: V3 ekranları `source` taşımıyor; kart adımın sayfasına değil konunun ilk sayfasına
  düşüyordu, çok belgeli derste hiç eşleşmiyordu. Şimdi kart konunun ŞEKİL SAYFALARINA bağlı:
  ekran metninde şekil ekindeki bir değer ya da etiket geçiyorsa kart o ekranda, ders başına
  aynı sayfa bir kez. Hiçbir ekran anmıyorsa açılış ekranı dışındaki ilk boş ekran.
*/

/** Karşılaştırma anahtarı: aksan düşer, ı/İ → i, tire türleri birleşir, boşluk kalkar. */
export function figureKey(value: string): string {
  return value
    .normalize("NFKD")
    .replace(/\p{M}/gu, "")
    .replace(/[ıİ]/g, "i")
    .toLowerCase()
    .replace(/[−–—]/g, "-")
    .replace(/\s+/g, "");
}

const RELATION = /[=→←↔⇒⇐⇔≤≥<>≈≠]/;

/**
 * İpucu satırının ekranda aranacak parçaları: eşitlik/ok ifadesi ve sayı taşıyan yanları,
 * "etiket: değer" çiftinin değeri ve etiketi, birimli sayı, en az altı harflik etiket.
 * Çıplak sayı ("4") parça değildir — her ekranda geçer.
 */
export function hintAtoms(line: string): string[] {
  const atoms = new Set<string>();
  const chunks = line
    .split(/[;|]|,(?!\d)/)
    .map((chunk) => chunk.trim())
    .filter(Boolean);
  for (const chunk of chunks) {
    const key = figureKey(chunk);
    if (!key) continue;
    if (RELATION.test(key)) {
      if (key.length >= 3) atoms.add(key);
      // Yanlar: sayı taşıyan ifade ("f(-1)", "0,12sn") ya da en az altı harflik etiket ("pdalgasi").
      for (const side of key.split(/[=→←↔⇒⇐⇔≤≥<>≈≠]+/)) {
        if (/\d/.test(side)) {
          if (side.length >= 3 && /[a-z(]/.test(side)) atoms.add(side);
        } else if (side.length >= 6) {
          atoms.add(side);
        }
      }
      continue;
    }
    const colon = chunk.indexOf(":");
    if (colon > 0) {
      const label = figureKey(chunk.slice(0, colon));
      const value = figureKey(chunk.slice(colon + 1));
      if (value.length >= 3 && /\d/.test(value)) atoms.add(value);
      if (label.length >= 6 && !/\d/.test(label)) atoms.add(label);
      continue;
    }
    if (/\d/.test(key)) {
      if (/[a-z]/.test(key) && key.length >= 3) atoms.add(key);
    } else if (key.length >= 6) {
      atoms.add(key);
    }
  }
  return [...atoms];
}

/** Ekran metni ipucu satırlarından birinin değerini ya da etiketini anıyor mu. */
export function hintMatchesText(lines: readonly string[], text: string): boolean {
  const key = figureKey(text);
  if (!key) return false;
  return lines.some((line) => hintAtoms(line).some((atom) => key.includes(atom)));
}

/** Blokların bütün metin yaprakları (formül, tablo hücresi, kart, soru dahil) tek dize. */
export function blocksSearchText(blocks: readonly unknown[] | undefined): string {
  const parts: string[] = [];
  const walk = (value: unknown, depth: number) => {
    if (depth > 8 || value == null) return;
    if (typeof value === "string") {
      if (value.trim()) parts.push(value);
      return;
    }
    if (typeof value !== "object") return;
    if (Array.isArray(value)) {
      for (const item of value) walk(item, depth + 1);
      return;
    }
    for (const item of Object.values(value as Record<string, unknown>)) walk(item, depth + 1);
  };
  walk(blocks ?? [], 0);
  return parts.join(" ");
}

export type FigureScreen = {
  source?: { file: string; page?: number };
  blocks?: readonly unknown[];
  /** Ekranın dersin kaçıncı ekranı olduğu; açılış ekranı (0) yedek yer olarak son sırada. */
  sectionIndex: number;
};

type FigureEntry = { documentId: string; fileName: string; page: number; lines: string[]; supportOnly?: boolean };

function figureEntries(docs: readonly SourceDocRef[]): FigureEntry[] {
  const entries: FigureEntry[] = [];
  for (const doc of docs) {
    const seen = new Set<number>();
    for (const hint of doc.figureHints ?? []) {
      if (seen.has(hint.page)) continue;
      seen.add(hint.page);
      entries.push({ documentId: doc.id, fileName: doc.name, page: hint.page, lines: hint.lines, supportOnly: doc.figureSupportOnly?.includes(hint.page) });
    }
    for (const page of doc.figurePages ?? []) {
      if (seen.has(page)) continue;
      seen.add(page);
      entries.push({ documentId: doc.id, fileName: doc.name, page, lines: [], supportOnly: doc.figureSupportOnly?.includes(page) });
    }
  }
  return entries;
}

const entryKey = (entry: { documentId: string; page: number }) => `${entry.documentId}:${entry.page}`;

/**
 * Tek ekran için şekil kaynağı: adımın kendi kaynağı şekil sayfasıysa o; yoksa konunun şekil
 * sayfalarından (herhangi belge) ekran metninde ipucu değerini/etiketini anan ilk sayfa.
 * `used` verilirse o sayfalar atlanır (ders başına bir kez).
 */
export function figureSourceFor(
  step: { source?: { file: string; page?: number } },
  docs: readonly SourceDocRef[],
  screenText: string,
  used: ReadonlySet<string> = new Set(),
): LessonSourceMatch | null {
  if (step.source) {
    const own = matchLessonSource(step.source, docs as SourceDocRef[]);
    return own && isFigurePage(own, docs) && !used.has(entryKey(own)) ? own : null;
  }
  for (const entry of figureEntries(docs)) {
    if (used.has(entryKey(entry)) || !entry.lines.length) continue;
    if (hintMatchesText(entry.lines, screenText)) {
      return { documentId: entry.documentId, page: entry.page, fileName: entry.fileName };
    }
  }
  return null;
}

/**
 * Dersin bütün ekranları için şekil kartı planı: ekran sırası → eşleşme. Önce adımın kendi
 * kaynağı, sonra ipucu eşleşmesi, en son anılmayan şekil sayfası için yedek yer (açılış ekranı
 * dışındaki ilk boş ekran; başka yoksa açılış). Aynı sayfa ders başına bir kez.
 */
export function planFigureSources(
  screens: readonly FigureScreen[],
  docs: readonly SourceDocRef[],
): Map<number, LessonSourceMatch> {
  const plan = new Map<number, LessonSourceMatch>();
  const used = new Set<string>();
  if (!screens.length || !docs.length) return plan;
  const texts = screens.map((screen) => blocksSearchText(screen.blocks));

  // 1) Adımın kendi kaynağı şekil sayfasıysa kart orada.
  screens.forEach((screen, i) => {
    if (!screen.source) return;
    const match = figureSourceFor(screen, docs, texts[i]!, used);
    if (!match) return;
    used.add(entryKey(match));
    plan.set(i, match);
  });

  // 2) Değeri ya da etiketi anan ilk kaynaksız ekran.
  for (const entry of figureEntries(docs)) {
    if (used.has(entryKey(entry)) || !entry.lines.length) continue;
    const i = screens.findIndex(
      (screen, idx) => !screen.source && !plan.has(idx) && hintMatchesText(entry.lines, texts[idx]!),
    );
    if (i < 0) continue;
    const match = { documentId: entry.documentId, page: entry.page, fileName: entry.fileName };
    used.add(entryKey(match));
    plan.set(i, match);
  }

  // 3) Hiçbir ekran anmıyorsa: açılış ekranı dışındaki ilk boş ekran (yoksa açılış).
  const open = () => {
    const free = screens.map((screen, idx) => idx).filter((idx) => !screens[idx]!.source && !plan.has(idx));
    return free.find((idx) => screens[idx]!.sectionIndex > 0) ?? free[0];
  };
  for (const entry of figureEntries(docs)) {
    if (used.has(entryKey(entry)) || entry.supportOnly) continue;
    const i = open();
    if (i == null) break;
    const match = { documentId: entry.documentId, page: entry.page, fileName: entry.fileName };
    used.add(entryKey(match));
    plan.set(i, match);
  }
  return plan;
}

/* ───────────── Kaynak notu (29 Kasım 2026, Özel Ders Hocası Yükseltmesi) ───────────── */

/** Önizlemenin biçimi: PDF sayfası çizilir, fotoğraf kendisi gösterilir; slayt, Word ve HEIC okunan metinle. */
export type SourcePreviewKind = "pdf" | "image" | "text";

/** Tarayıcının doğrudan çizebildiği resim türleri (HEIC değil). */
const DRAWABLE_IMAGE = new Set(["image/jpeg", "image/jpg", "image/png", "image/webp", "image/gif"]);

export function previewKind(mime: string | null | undefined): SourcePreviewKind {
  const value = (mime ?? "").toLocaleLowerCase("en");
  if (value === "application/pdf") return "pdf";
  if (DRAWABLE_IMAGE.has(value)) return "image";
  return "text";
}

/** Kaynak notu penceresinde bir düğme: bir belgenin bir sayfası. */
export type SourceNoteTarget = { documentId: string; page: number; fileName: string; label: string };

/** Kaynak notu penceresinde en çok bu kadar sayfa düğmesi (uzun kitapta liste taşmasın). */
export const SOURCE_NOTE_TARGETS_MAX = 12;

/** Dosya adının türü: "Fotoğraf", "Slayt", "Belge" (yalnız uzantıdan; içerik okunmaz). */
function fileKindWord(fileName: string): "Fotoğraf" | "Slayt" | "Sayfa" {
  const ext = fileName.toLocaleLowerCase("en").split(".").pop() ?? "";
  if (["jpg", "jpeg", "png", "webp", "gif", "heic", "heif"].includes(ext)) return "Fotoğraf";
  if (["ppt", "pptx", "key", "odp"].includes(ext)) return "Slayt";
  return "Sayfa";
}

/**
 * Konunun kaynak sayfaları, belge sırasıyla: her belgenin `pageList`'i (yoksa `pages` metninin ilk sayısı). Belgesiz
 * ve hazır müfredat dersinde boş: düğme hiç görünmez. Etiket öğrencinin dilinde: "Ders notu.pdf · s.3", "Slayt 2",
 * tek resimli fotoğrafta yalnız dosya adı.
 */
export function sourceNoteTargets(docs: readonly SourceDocRef[]): SourceNoteTarget[] {
  const out: SourceNoteTarget[] = [];
  for (const doc of docs) {
    const pages = doc.pageList?.length ? doc.pageList : [firstPageNumber(doc.pages)].filter((page): page is number => page != null);
    const list = pages.length ? [...new Set(pages)] : [1];
    const kind = fileKindWord(doc.name);
    for (const page of list) {
      if (out.length >= SOURCE_NOTE_TARGETS_MAX) return out;
      const label =
        kind === "Fotoğraf" && list.length === 1
          ? doc.name
          : kind === "Slayt"
            ? `${doc.name} · Slayt ${page}`
            : `${doc.name} · s.${page}`;
      out.push({ documentId: doc.id, page, fileName: doc.name, label });
    }
  }
  return out;
}

/** Pencere açılınca seçili sayfa: adımın eşleşen kaynağı (şekil ya da künye) listede varsa o, yoksa ilki. */
export function defaultSourceNoteIndex(targets: readonly SourceNoteTarget[], current: LessonSourceMatch | null): number {
  if (!current) return 0;
  const index = targets.findIndex((target) => target.documentId === current.documentId && target.page === current.page);
  return index >= 0 ? index : 0;
}
