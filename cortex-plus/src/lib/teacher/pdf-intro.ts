type SourcePage = { page: number; text: string };
const limit = 12_000;

// Bölüm numarası yalnızca aynı sohbetin, aynı PDF için son kaydedilmiş
// öğretmen yanıtından gelir. Eski kayıtlar ilk bölümde başlamıştı.
export function pdfPosition(latest: { role: string; citations: unknown } | undefined, documentId: string, message: string) {
  const markers = latest?.role === "assistant" && Array.isArray(latest.citations)
    ? latest.citations.filter(m => m?.kind === "typed_source" || m?.kind === "voice_source") : [];
  const marker = markers[0];
  if (markers.length !== 1 || marker.kind !== "typed_source" || marker.documentId !== documentId ||
      marker.pdfIntro !== true || marker.prepId !== null || marker.sourceMode !== "mixed") return { current: 0, selected: 0 };
  const current = Number.isSafeInteger(marker.pdfSection) && marker.pdfSection >= 0 ? marker.pdfSection : 0;
  const command = message.toLocaleLowerCase("tr").trim().replace(/\s+/gu, " ").replace(/[.?!]+$/u, "");
  const advance = /^(?:lütfen )?(?:devam(?: et| edelim)?|(?:bir )?sonraki (?:sayfa(?:lar)?(?:ya|a)?|bölüm(?:e)?)(?: geç| geçelim| geçer misin)?|kaldığımız yerden devam et)$/u.test(command);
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
