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
  return !/cevab[ıi] (?:verme|söyleme)|[ıi]pucu|ben çözeyim/u.test(text)
    && (canalFor(text) || airliftFor(text) || /berlin (?:duvar|mauer)|berlin.{0,28}(?:1961|1989|1990|bölünme|birleşme)|(?:doğu|batı) berlin|glienicke köpr|almanya.{0,16}(?:yeniden birleş|birleş.{0,12}1990)|bornholmer stra/u.test(text));
}

// The timeline contains snapshots, not a continuous reconstruction.
// Never substitute the first milestone for an unsupported day or year.
const months = "ocak şubat mart nisan mayıs haziran temmuz ağustos eylül ekim kasım aralık".split(" ");
export function periodRequest(topic:string, dates:readonly {date:string}[]) {
  const text = normalized(topic);
  const iso = text.match(/\b(\d{4})-(\d{2})-(\d{2})\b/u);
  const numeric = iso ? [iso[0],iso[3],iso[2]] : text.match(/\b(\d{1,2})[./-](\d{1,2})[./-](\d{4})\b/u);
  const named = text.match(/\b(\d{1,2})\s+(ocak|şubat|mart|nisan|mayıs|haziran|temmuz|ağustos|eylül|ekim|kasım|aralık)(?!\p{L})/u);
  const day = numeric ? Number(numeric[1]) + " " + months[Number(numeric[2])-1]
    : named ? Number(named[1]) + " " + named[2] : "";
  const years: string[] = text.match(/\b\d{4}\b/gu) ?? [];
  const unsupported = years.some(year=>!dates.some(item=>item.date.endsWith(year)));
  const step = day ? dates.findIndex(item=>normalized(item.date).startsWith(day+" ") &&
    (!years.length || item.date.endsWith(years[0]))) : undefined;
  return { explicit: !!day || years.length>0, unavailable: unsupported || step === -1, step };
}

export function initialHistory(topic:string): HistoryState {
  const text = normalized(topic);
  const city = /potsdam|glienicke/u.test(text) ? "Potsdam" : "Berlin";
  const step = /1961/u.test(text) ? 0 : /1990/u.test(text) ? 3 : city === "Potsdam" ? 2 :
    /1989|yıkıl|düştü|açıldı/u.test(text) ? 1 :
      /birleş/u.test(text) ? 3 : 0;
  return { step: periodRequest(text,milestones).step ?? step, city, climate: text.includes("iklim") };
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

// The Berlin blockade affected access by land and canal. It is not the
// 1961 border. These events need their own scale and route geometry.
const airliftSources = {
  archive:"https://history.state.gov/milestones/1945-1952/berlin-airlift",
  city:"https://www.berlin.de/en/attractions-and-sights/4859718-3104052-berlin-airlift-monument.en.html",
};
export const airliftDates = [
  {date:"24 Haziran 1948", road:false, air:false, source:airliftSources.archive,
    event:"Soğuk Savaş’ın ilk Berlin krizinde Sovyet yönetimi batı bölgelerinden Batı Berlin’e kara, demir ve su yolu bağlantılarını kesti."},
  {date:"26 Haziran 1948", road:false, air:true, source:airliftSources.archive,
    event:"ABD hava köprüsü operasyonuna başladı. Batı Berlin’e gıda ve kömür gibi ihtiyaçlar uçaklarla taşındı."},
  {date:"12 Mayıs 1949", road:true, air:true, source:airliftSources.city,
    event:"Abluka kalktı. Batı Berlin’e kara ve demir yolu ulaşımı yeniden mümkün oldu. Bu tarih hava köprüsünün son uçuşunu göstermez."},
] as const;

export function airliftFor(topic:string) {
  return /berlin.{0,28}(?:abluka|hava köprüsü|1948|1949)|(?:1948|1949).{0,16}berlin/u.test(normalized(topic));
}

// Ülke, şehir ve kanal farklı konular. Sadece kanal açıkça sorulduğunda aç.
export function canalFor(topic: string) {
  return /(?:^|[^\p{L}])(?:panam[aá]\s+(?:kanal[ıi](?:n(?:[ıi]n?|a|dan?))?|canal)|canal de panamá)(?!\p{L})/u.test(normalized(topic));
}

export function initialCanal(topic: string, dates: readonly {date: string; match: RegExp}[]) {
  const text = normalized(topic);
  const years = dates.map(event => event.date.slice(-4));
  const year = text.match(/\b\d{4}\b/gu)?.find(n => years.includes(n));
  const step = year ? years.indexOf(year) : dates.findIndex(event => event.match.test(text));
  return {
    step: Math.max(0, periodRequest(text, dates).step ?? step),
    atlantic: !/pasifik|panama şehri|panama kent|cocol[íi]/u.test(text),
    climate: /[ıi]klim|yağış|yağmur|kuraklık/u.test(text),
  };
}
