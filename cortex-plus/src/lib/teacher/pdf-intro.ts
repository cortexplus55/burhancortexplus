type SourcePage = { page: number; text: string };
const limit = 12_000;

export type SourceRow = { role: string; citations: unknown };

// En yeni satır başta. Kısa bir ara ve aynı PDF'ye bağlı sesli turlar
// dersin yerini değiştirmez. Açık seçim değişikliği bu aramayı sonlandırır.
export function pdfCheckpoint<T extends SourceRow>(rows: readonly T[], documentId?: string) {
  let target = documentId;
  for (const row of rows) {
    if (!Array.isArray(row.citations)) continue;
    const sources = row.citations.filter(m => (row.role === "assistant" &&
      (m?.kind === "typed_source" || m?.kind === "source_reset")) ||
      ((row.role === "assistant" || row.role === "user") && m?.kind === "voice_source"));
    if (!sources.length) continue;
    const [m] = sources;
    if (sources.length !== 1 || m.kind === "source_reset" || m.prepId !== null ||
        m.sourceMode !== "mixed" || !m.documentId || (target !== undefined && target !== m.documentId)) return null;
    target = m.documentId;
    if (m.pdfIntro === true) return { row, documentId: m.documentId as string,
      section: Number.isSafeInteger(m.pdfSection) && m.pdfSection >= 0 ? m.pdfSection as number : 0 };
    if (m.kind !== "voice_source") return null;
  }
  return null;
}

const commandText = (message: string) => message.toLocaleLowerCase("tr").trim().replace(/\s+/gu, " ").replace(/[.?!]+$/u, "");
export function resumePdfExample(message: string) {
  return /^(?:lütfen )?kaldı(?:ğımız|ğım) yerden devam(?: et| edelim)?$/u.test(commandText(message));
}

export function pdfPosition(latest: SourceRow | readonly SourceRow[] | undefined, documentId: string, message: string) {
  const selected = pdfCheckpoint(!latest ? [] : "role" in latest ? [latest] : latest, documentId);
  if (!selected) return { current: 0, selected: 0 };
  const current = selected.section;
  const command = commandText(message);
  const advance = /^(?:lütfen )?(?:devam(?: et| edelim)?|(?:bir )?sonraki (?:sayfa(?:lar)?(?:ya|a)?|bölüm(?:e)?)(?: geç| geçelim| geçer misin)?)$/u.test(command);
  return { current, selected: advance ? current + 1 : current };
}

// Kaynak sırası ve özgün numara korunur. Tek uzun sayfada kalan metin
// sonraki bölüme taşınır. Son sayfadan sonra başa sarılmaz.
function* sections(source: SourcePage[]) {
  let pages: SourcePage[] = [];
  let remaining = limit;
  for (const row of source) {
    if (!Number.isSafeInteger(row.page) || row.page < 1 || !row.text.trim()) continue;
    if (pages.length && (pages.length === 5 || row.text.length > remaining)) {
      yield { pages, part: "" };
      pages = [];
      remaining = limit;
    }
    if (row.text.length > limit) {
      for (let start = 0; start < row.text.length;) {
        const text = row.text.slice(start, start + limit).replace(/[\ud800-\udbff]$/u, "");
        if (!text) break;
        if (text.trim()) yield { pages: [{ page: row.page, text }], part: start ? "devamını" : "başlangıcını" };
        start += text.length;
      }
    } else {
      pages.push(row);
      remaining -= row.text.length;
    }
  }
  if (pages.length) yield { pages, part: "" };
}

export function pdfIntroPages(source: SourcePage[], section = 0) {
  const cursor = sections(source);
  for (let i = 0; i < section; i++) if (cursor.next().done) return null;
  const selected = cursor.next();
  if (selected.done) return null;
  const { pages, part } = selected.value;
  const labels = pages.map(row => "s." + row.page).join(", ");
  const note = part
    ? "Bu derste yalnızca bir sayfanın " + part + " kullanıyoruz (" + labels + ")."
    : "Bu derste PDF’nin yalnızca seçili bölümünü kullanıyoruz (" + labels + ").";
  return { pages, note, hasNext: !cursor.next().done };
}

/** Yalnız yanıtın kendi belgesine ait gerçek sayfa atfını göster. */
export function pdfSourceLabel(name: unknown, page: unknown) {
  if (typeof name !== "string" || !name.trim() || typeof page !== "number" || !Number.isSafeInteger(page) || page < 1) return;
  return name.trim() + " · s." + page;
}

export function savedPdfSource(row: SourceRow) {
  if (row.role !== "assistant" || !Array.isArray(row.citations)) return;
  const selected = pdfCheckpoint([row]);
  if (!selected) return;
  const ref = row.citations.find(item => item?.documentId === selected.documentId &&
    Number.isSafeInteger(item.reference) && item.reference > 0);
  return pdfSourceLabel(ref?.documentName, ref?.pageNumber);
}
