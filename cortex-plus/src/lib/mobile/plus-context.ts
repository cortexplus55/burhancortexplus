import { boardHref } from "@/lib/board/copy";
import { plusGroups, type PlusItem } from "./home";
import { WHOLE_DOCUMENT_TOPIC } from "./material-flow";

const id = (value?: string | null) => value && /^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/i.test(value) ? value : null;

export function plusContext(path: string, selected: string | null) {
  const [,area,first,kind,second,detail] = path.split("/");
  const prepId = area === "deneme-sinavlari" ? id(first) : area === "ogretmen" ? id(selected) : null;
  const documentId = area === "dokumanlar" ? id(first) : null;
  const examId = prepId && kind === "deneme" ? id(second) : null;
  return { prepId, documentId, examId, setup: kind === "deneme" && second === "kurulum", review: !!examId && detail === "incele", path };
}

// Only reference existing destinations. Choosing an action opens its setup, never paid generation.
export function plusShortcuts(source: ReturnType<typeof plusContext>): PlusItem[] {
  const {prepId, documentId, examId, path, review} = source;
  if (!prepId && !documentId) return [];
  const groups = plusGroups(prepId).flatMap(group => group.items);
  if (documentId) {
    const search = new URLSearchParams({ documentId, topic: WHOLE_DOCUMENT_TOPIC });
    return ["flashcard","quiz","podcast"].flatMap(key => {
      const item = groups.find(entry => entry.id === key);
      return item ? [{...item, id:"quick-" + key, blurb:"Bu belgeden hazırla", href:"/studio/" + key + "?" + search}] : [];
    });
  }
  const root = "/deneme-sinavlari/" + prepId;
  const plain = (key: string, title: string, href: string, blurb: string): PlusItem =>
    ({id:"quick-" + key, title, href, blurb, icon:"mufredat", accent:null, cost:""});
  const plan = plain("plan", "Ders yolum", root, "Bu hazırlığın konularını gör");
  const repeats = plain("review", "Yanlışlar ve tekrarlar", root + "/tekrarlar", "Bu hazırlıkta zorlandığın sorular");
  if (source.setup) return [
    plain("source", "Denemeye kaynak ekle", root + "?kaynak=ekle", "Bu hazırlığa belge yükle"),
    repeats, plan,
  ];
  if (examId) return [
    plain("exam",review ? "Denemeye dön" : "Denemeyi aç",root + "/deneme/" + examId,"Aynı denemeden devam et"),
    repeats, plan,
  ];
  const board = groups.find(item => item.id === "tahta");
  return [
    ...(board ? [{...board,id:"quick-board", href:boardHref({prepId,fromPath:path}), blurb:"Bu hazırlığın konusunu anlat"}] : []),
    repeats, plan,
  ];
}
