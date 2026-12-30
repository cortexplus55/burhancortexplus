import type { ProgrammeSource } from "@/lib/curriculum/university-courses";

export function ProgrammeNote({ source }: { source: ProgrammeSource }) {
  return <p className="cp-exam-source-note">
    Konu başlıkları · <a className="underline" href={source.url} target="_blank" rel="noopener noreferrer">{source.label}</a>
    {" · "}{source.year} ders programı · Kontrol tarihi {source.checked}.
  </p>;
}
