// Berlin Duvarı için yerel olaylar. Her adım seçili tarihin akşamını temsil eder.
// Bornholmer Strasse ile Glienicke aynı gün açılmadı. Geçiş ve sınır ayrı tutulur.
export const historySources = {
  construction: "https://www.berlin.de/ba-mitte/ueber-den-bezirk/erinnerungskultur/gedenktage/artikel.110198.php",
  movement: "https://www.berlin.de/aufarbeitung/veroeffentlichungen/einzelpublikationen/bab_lzpb_berlin_questions_and_answers_screen.pdf#page=9",
  crossing: "https://www.berlin.de/en/history/8482274-8619314-opening-and-fall-of-the-berlin-wall.en.html",
  bridge: "https://www.berlin.de/en/events/30-anniversary-fall-of-the-wall/5774222-5836657-remembrance-ceremony-at-glienicke-bridge.en.html",
  potsdam: "https://www.potsdam.de/en/glienicker-bruecke",
  unification: "https://www.berlin.de/en/history/8482304-8619314-the-new-berlin.en.html",
  climate: "https://www.berlin.de/umweltatlas/en/climate/development-of-climate-parameters/2013/introduction/",
};

export const milestones = [
  {
    date: "13 Ağustos 1961", boundary: true, bornholmer: false, bridge: false, source: historySources.construction,
    event: "Doğu Almanya, batıya göçü durdurmak için Berlin’deki geçişleri tel örgülerle kısıtladı.",
    note: "Beton duvar zamanla inşa edildi. Çizgi ilk engelleri temsil ediyor.",
  },
  {
    date: "9 Kasım 1989", boundary: true, bornholmer: true, bridge: false, source: historySources.crossing,
    event: "Gece Bornholmer Straße’deki bariyer kalktı. İnsanlar Doğu Berlin’den Batı Berlin’e geçti.",
    note: "Bazı geçiş noktaları hâlâ kapalıydı. Duvarın yıkımı tek gecede tamamlanmadı.",
  },
  {
    date: "10 Kasım 1989", boundary: true, bornholmer: true, bridge: true, source: historySources.bridge,
    event: "Potsdam ile Batı Berlin arasındaki Glienicke Köprüsü saat 18.00’de trafiğe açıldı.",
    note: "İki kent arasındaki geçiş açıldı. Almanya henüz birleşmedi.",
  },
  {
    date: "3 Ekim 1990", boundary: false, bornholmer: true, bridge: true, source: historySources.unification,
    event: "Almanya birleşti. Berlin’i bölen siyasi sınır kalktı.",
    note: "Sınırın kalkması duvarın tüm fiziksel izlerinin silindiği anlamına gelmez.",
  },
] as const;

export type Focus = "Berlin" | "Potsdam";
export type HistoryState = { step: number; city: Focus; climate: boolean };
function normalized(s: string) {
  return s.slice(0,1600).normalize("NFC").toLocaleLowerCase("tr-TR");
}
export function historyLabFor(question: string, title: string) {
  const text = normalized(question + " " + title);
  return !/cevabı (?:verme|söyleme)|ipucu|ben çözeyim/u.test(text)
    && /berlin (?:duvar|mauer)|berlin.{0,28}(?:1961|1989|1990|bölünme|birleşme)|(?:doğu|batı) berlin|glienicke köpr|almanya.{0,16}(?:yeniden birleş|birleş.{0,12}1990)|bornholmer stra/u.test(text);
}

export function initialHistory(topic:string): HistoryState {
  const text = normalized(topic);
  const city = /potsdam|glienicke/u.test(text) ? "Potsdam" : "Berlin";
  const step = /1961/u.test(text) ? 0 : /1990/u.test(text) ? 3 : /9 kasım/u.test(text) ? 1 :
    /10 kasım/u.test(text) || city === "Potsdam" ? 2 : /1989|yıkıl|düştü|açıldı/u.test(text) ? 1 :
      /birleş/u.test(text) ? 3 : 0;
  return { step, city, climate: text.includes("iklim") };
}

export function historyScene(state:HistoryState) {
  const fact = milestones[state.step] ?? milestones[0];
  const berlin = state.city === "Berlin";
  const open = berlin ? fact.bornholmer : fact.bridge;
  const feature = berlin ? "Bornholmer Straße" : "Glienicke Köprüsü";
  const crossing = !fact.boundary ? "Siyasi sınır kalktı" : open ? "Geçiş açık" : "Serbest geçiş yok";
  const layer = state.climate ? "Berlin iklimi" : "Sınır ve ulaşım";
  const summary = [fact.date,state.city,layer,feature,crossing].join(" · ");
  return { fact, feature, crossing, open, layer, summary };
}
