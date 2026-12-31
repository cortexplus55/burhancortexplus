import { ExternalAnchor } from "@/components/ui/external-anchor";
import type { ProgrammeSource } from "@/lib/curriculum/university-courses";

export function ProgrammeNote({ source }: { source: ProgrammeSource }) {
  return <p className="cp-exam-source-note">
    Konu başlıkları · <ExternalAnchor className="underline" href={source.url}>{source.label}</ExternalAnchor>
    {" · "}{source.year} ders programı · Öğretim dili {source.instructionLanguage} · Kontrol tarihi {source.checked}.
    {source.englishTerms && " Tercihin · İngilizce terimler, Türkçe açıklama."}
  </p>;
}
