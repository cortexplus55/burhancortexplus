export type LibraryCourse = { id: string; name: string; last: string | null };
export type LibraryEntry = {
  courseId: string;
  key: string;
  title: string;
  type: string;
  source: string;
  href?: string;
  ready?: boolean;
  repeated?: boolean;
  resumeKey?: string;
  quote?: { id: string; doc: string; file: string; page: number; target: number; start?: number; end?: number };
};

// Search across folders without merging different course journeys or changing
// their chronology. Normalize the common softened form of Turkish final ç.
const normalize = (text: string) => text.normalize("NFC").toLocaleLowerCase("tr-TR")
  .replace(/basınc(?=[ıiuüae])/gu, "basınç");
const aliases = [
  ["basınç", "tazyik"], ["kuvvet", "force"], ["soru", "test", "quiz"],
  ["alıntı", "not"], ["sesli ders", "podcast"], ["kart", "flashcard"],
  ["kalp", "yürek"], ["hücre", "cell"], ["alyuvar", "eritrosit"],
  ["akyuvar", "lökosit"], ["üçgen", "müselles"], ["olasılık", "ihtimal"],
  ["ısı sığası", "ısı kapasitesi"], ["öz kütle", "özkütle", "yoğunluk"],
];

export function libraryTerms(raw: string) {
  const q = normalize(raw.trim());
  return aliases.find(group => group.includes(q)) ?? [q];
}

export const groupLibrary = (courses: LibraryCourse[], entries: LibraryEntry[], query: string, readyOnly = false, all = false) => {
  const terms = libraryTerms(query);
  return courses.map(course => ({
    ...course,
    items: entries.filter(item => item.courseId === course.id && (
      readyOnly ? item.ready : all ? true : !terms[0] ? Boolean(item.quote) :
      [course.name, item.title, item.source, item.type, item.quote ? "Alıntı" : ""]
        .some(text => text && terms.some(term => normalize(text).includes(term)))
    )),
  })).filter(course => course.items.length).sort((a, b) =>
    (b.last ? Date.parse(b.last) : 0) - (a.last ? Date.parse(a.last) : 0));
};

export type LibraryGroup = ReturnType<typeof groupLibrary>[number];
export type QuoteTarget = { course: string; name: string; topic: string; label: string };
export function quoteText(source: string, start: number, end: number) {
  if (![start, end].every(Number.isSafeInteger) || start < 0 || end > source.length || end <= start || end - start > 2000) return null;
  return source.slice(start, end).trim() || null;
}

export function prepSources(prep: { document_id: string | null; source_document_ids: string[] | null }) {
  return [...new Set([prep.document_id, ...(prep.source_document_ids ?? [])].filter((v): v is string => Boolean(v)))];
}
