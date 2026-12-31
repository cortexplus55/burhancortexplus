"use client";

import { useLayoutEffect, useRef, useState, type RefObject } from "react";
import { ExternalAnchor } from "@/components/ui/external-anchor";
import { airliftDates, airliftFor, canalFor, historyScene, historySources, initialCanal, initialHistory, milestones, periodRequest, type HistoryState } from "@/lib/lab/history-lab";
import { type StudioCache, useSaveStudio, useStudioStart, validFlag, validIndex } from "./studio-view";
import css from "./history-lab.module.css";

type HistoryProps = { cache?: StudioCache; onPoint: (s: string) => void; topic: string };
type SceneProps = HistoryProps & { switching: RefObject<boolean> };

// Yalnız öğrencinin dönem değişikliğinde, o dönemin kayıtlı görünümü
// okunduktan sonra seçili satırı güncelle. İlk açılış seçim sayılmaz.
function useSelectedPeriod({ switching, onPoint }: SceneProps, summary: string) {
  useLayoutEffect(() => {
    if (!switching.current) return;
    switching.current = false;
    onPoint(summary);
  }, [switching, onPoint, summary]);
}

function airliftStep(topic:string) {
  return periodRequest(topic, airliftDates).step ?? (/1949/u.test(topic) ? 2 : 1);
}

export function HistoryLab(props: HistoryProps) {
  const dates = canalFor(props.topic) ? canalDates : airliftFor(props.topic) ? airliftDates : milestones;
  const request = periodRequest(props.topic, dates);
  if (request.unavailable) {
    return <section className={css.lab} role="status">
      <p>İstediğin tarih için doğrulanmış bir harita yok. Şu olay günlerinden birini sorabilirsin.</p>
      <p>{dates.map(item=>item.date).join(" · ")}</p>
    </section>;
  }
  const cache = props.cache && request.explicit ? { ...props.cache, explicitStart:true } : props.cache;
  return <Timeline {...props} cache={cache} />;
}

function Timeline(props:HistoryProps) {
  if (canalFor(props.topic)) {
    const initial = initialCanal(props.topic, canalDates);
    const key = ["panama", initial.step, +initial.atlantic, +initial.climate].join("-");
    return <Canal key={key} cache={props.cache} onPoint={props.onPoint} initial={initial} cacheKey={key} />;
  }
  return <Berlin {...props} />;
}

function Berlin(props: HistoryProps) {
  const initial = airliftFor(props.topic);
  const focus = initialHistory(props.topic);
  const key = "berlin-mode-" + (initial ? "air-" + airliftStep(props.topic)
    : [focus.city,focus.step,Number(focus.climate)].join("-"));
  const start = useStudioStart(props.cache,key,{airlift:initial},{airlift:validFlag});
  const [airlift,setAirlift] = useState(start.airlift);
  const switching = useRef(false);
  function choosePeriod(next: boolean) {
    if (next === airlift) return;
    switching.current = true;
    setAirlift(next);
  }
  // The selected scene owns its own summary and controls.
  const modeCache = props.cache && {...props.cache,onSummary:()=>{}};
  useSaveStudio(modeCache,key,{airlift},"");
  return <>
    <div className="flex flex-wrap gap-2" role="group" aria-label="Berlin tarihi">
      <button type="button" className="cx-call-chip" aria-pressed={airlift} onClick={()=>choosePeriod(true)}>Abluka ve ticaret</button>
      <button type="button" className="cx-call-chip" aria-pressed={!airlift} onClick={()=>choosePeriod(false)}>Sınır ve göç</button>
    </div>
    {airlift ? <Airlift {...props} switching={switching}/> : <Border {...props} switching={switching}/>}
  </>;
}

function Airlift(props: SceneProps) {
  const {topic,cache,onPoint} = props;
  const initial = airliftStep(topic);
  const key = "airlift-" + initial;
  const saved = useStudioStart(cache,key,{step:initial, berlin:true, climate:false},
    {step:validIndex(2),berlin:validFlag,climate:validFlag});
  const [state,setState] = useState<{step:number; berlin:boolean; climate:boolean}>(saved);
  function describe(s:typeof state) {
    const date = airliftDates[s.step];
    return [date.date,s.berlin ? "Batı Berlin" : "Batıdaki işgal bölgeleri",
      date.road ? "Kara yolu açıldı" : "Kara yolu kapalı",
      date.air ? "Hava köprüsü etkin" : "Hava köprüsü henüz başlamadı",
      s.climate ? "Berlin iklimi" : "İkmal yolları"].join(" · ");
  }
  const summary = describe(state);
  useSelectedPeriod(props, summary);
  useSaveStudio(cache,key,state,summary);
  function change(patch:Partial<typeof state>) {
    const next = {...state,...patch};
    setState(next);
    onPoint(describe(next));
  }
  const date = airliftDates[state.step];
  return <section className={css.lab} aria-label="Berlin ablukası">
    <div className={css.header}>
      <strong>{date.date}</strong>
      <button type="button" aria-pressed={state.climate} onClick={()=>change({climate:!state.climate})}>İklim</button>
    </div>
    <div className={css.map}>
      <svg viewBox="0 0 300 155" preserveAspectRatio="none" role="img" aria-label={summary}>
        <path d="M0 0H100L118 57 106 95 120 155H0Z" fill="#daebfa" stroke="#74537b" strokeDasharray="4 4"/>
        <path d="M194 60L241 46 260 81 214 101 185 89Z" fill="#daebfa" stroke="#74537b"/>
        <path d="M56 119L215 80" fill="none" stroke={date.road?"#156d62":"#806f7b"} strokeWidth="3" strokeDasharray={date.road?undefined:"3 5"}/>
        {!date.road && <path d="M135 91l16 16m-16 0 16-16" stroke="#a83a30" strokeWidth="4"/>}
        {date.air && <g fill="none" stroke="#265e92" strokeWidth="2">
          <path d="M56 105Q102 -25 222 59l-17 2m17-2-7-15"/>
          <path d="M56 105Q102 0 209 63M56 105Q102 25 200 69" opacity=".55"/>
        </g>}
      </svg>
      {state.climate && <span className={css.air}>Atlantik etkisi · Karasal etki</span>}
      <button type="button" style={{left:"74%",top:"48%"}} aria-pressed={state.berlin} onClick={()=>change({berlin:true})}>Batı Berlin</button>
      <button type="button" aria-pressed={!state.berlin} onClick={()=>change({berlin:false})}>Batı bölgeleri</button>
    </div>
    <div className={css.status} role="status">{summary}</div>
    <label className={css.timeline}>
      <input type="range" aria-label="Abluka tarihi" aria-valuetext={date.date} min={0} max={2} step={1} value={state.step}
        onChange={e=>change({step:Number(e.target.value)})} />
      <span>24 Haz.</span><span>26 Haz.</span><span>12 May.</span>
    </label>
    <p>{date.event}</p>
    {state.climate && <p>Berlin, batıdan gelen Atlantik havası ile doğudan gelen kuru kara havasının etkisindedir.</p>}
    <small>Ölçeksiz şema · Mavi çizgiler hava koridorlarını gösterir.</small>
    <details>
      <summary>Kaynaklar ve sınırlar</summary>
      <p>Bölgeler ve hatlar temsilîdir. Hatlardan gerçek uçuş güzergâhı, süre veya yük miktarı çıkarılamaz.</p>
      <ExternalAnchor href={date.source}>{state.step===2 ? "Berlin Belediyesi" : "ABD Dışişleri Bakanlığı arşivi"} · {date.date}</ExternalAnchor>
      {state.climate && <ExternalAnchor href={historySources.climate}>Berlin Çevre Atlası · İklim</ExternalAnchor>}
    </details>
  </section>;
}

function Border(props: SceneProps) {
  const { onPoint, topic, cache } = props;
  const initial = initialHistory(topic);
  const key = ["history", initial.city, initial.step, +initial.climate].join("-");
  const start = useStudioStart(cache,key,initial,{step:validIndex(milestones.length-1),city:v=>v==="Berlin" || v==="Potsdam",climate:validFlag});
  const [state, setState] = useState(start);
  const { fact, feature, crossing, open, summary } = historyScene(state);
  useSelectedPeriod(props, summary);
  useSaveStudio(cache,key,state,summary);
  const berlin = state.city === "Berlin";
  function change(patch: Partial<HistoryState>) {
    const next = { ...state, ...patch };
    setState(next);
    onPoint(historyScene(next).summary);
  }
  return <section className={css.lab} aria-label="Berlin Duvarı ve Potsdam">
    <div className={css.header}>
      <strong>{fact.date}</strong>
      <button type="button" aria-pressed={state.climate}
        onClick={() => change({ climate: !state.climate })}>İklim</button>
    </div>
    <div className={css.map}>
      <svg viewBox="0 0 300 155" preserveAspectRatio="none" role="img" aria-label={summary}>
        {fact.boundary && <path d="M84 122 Q72 108 98 84 L95 49 Q126 29 166 46 L197 42 L211 66 L195 96 L198 115 Q168 135 130 120Z"
          fill="#daebfa" stroke="#74537b" strokeWidth="2.4" strokeDasharray={state.step === 0?"3 3":undefined} />}
        <g fill="none" strokeWidth="3" strokeLinecap="round">
          <path d="M49 123 L139 61" stroke={fact.bridge ? "#156d62" : "#806f7b"} strokeDasharray={fact.bridge?undefined:"3 6"} />
          <path d="M161 70 L195 95 L248 66" stroke={fact.bornholmer ? "#156d62" : "#806f7b"} strokeDasharray={fact.bornholmer?undefined:"3 6"} />
        </g>
        {state.climate && <g stroke="#336388" strokeWidth="2" fill="none" strokeLinecap="round">
          <path d="M19 23 L101 39 l-5 -8 M101 39 l-8 5 M286 34 L220 37 l7 -7 M220 37 l8 6" />
        </g>}
        <circle cx={berlin?195:89} cy={95} r="11" fill="white" stroke="#6754be" strokeWidth="2" />
        <path transform={berlin?"translate(195 95)":"translate(89 95)"} d={open?"M-5 0l3 3 7-7":"M-4-4l8 8m0-8l-8 8"}
          stroke={open?"#156d62":"#a83a30"} strokeWidth="2.5" fill="none" strokeLinecap="round" />
      </svg>
      {state.climate && <span className={css.air}>Atlantik etkisi · Karasal etki</span>}
      <button type="button" aria-pressed={berlin} onClick={() => change({city:"Berlin"})}>
        {fact.boundary ? "Batı Berlin" : "Berlin"}
      </button>
      {fact.boundary && <span className={css.east}>Doğu<br/>Berlin</span>}
      <button type="button" aria-pressed={!berlin} onClick={() => change({city:"Potsdam"})}>Potsdam</button>
    </div>
    <div className={css.status} role="status">{feature} · {crossing}</div>
    <label className={css.timeline}>
      <input type="range" aria-label="Olay tarihi" aria-valuetext={fact.date} min={0} max={milestones.length-1}
        step={1} value={state.step} onChange={e => change({step:Number(e.target.value)})} />
      <span aria-hidden="true">1961</span><span aria-hidden="true">9 Kas.</span>
      <span aria-hidden="true">10 Kas.</span><span aria-hidden="true">1990</span>
    </label>
    <p>{fact.event}</p>
    {state.climate && <p>Berlin’de batıdan gelen Atlantik havası ile doğudan gelen kuru kara havası etkili olur. Oklar genel iklimi gösterir.</p>}
    <small>Ölçeksiz şema · Geçişler temsili</small>
    <details>
      <summary>Kaynaklar ve sınırlar</summary>
      <p>{fact.note} Çizgiler iki geçiş noktasını gösterir. Kesin güzergâh ve uzaklık bu çizimden çıkarılamaz.</p>
      <ExternalAnchor href={fact.source}>Berlin Belediyesi · {fact.date}</ExternalAnchor>
      {state.step === 0 && <ExternalAnchor href={historySources.movement}>Berlin’in bölünmesi · PDF</ExternalAnchor>}
      {!berlin && <ExternalAnchor href={historySources.potsdam}>Potsdam · Köprünün tarihi</ExternalAnchor>}
      {state.climate && <ExternalAnchor href={historySources.climate}>Berlin Çevre Atlası · İklim</ExternalAnchor>}
    </details>
  </section>;
}

// İdari bölgenin kalkması, işletmenin devri ve gemi geçiş kapasitesi bağımsızdır.
const canalDates = [
  {
    date: "15 Ağustos 1914", match: /resm[îi] açılış/u, zone: true, expanded: false, label: "Kanal açıldı",
    event: "Panama Kanalı resmen açıldı. Ancon gemisi açılışta kanaldan geçti.",
    source: "https://pancanal.com/en/end-of-the-construction/",
  },
  {
    date: "7 Eylül 1977", match: /imza/u, zone: true, expanded: false, label: "Antlaşmalar imzalandı",
    event: "Panama ve ABD, Torrijos–Carter Antlaşmalarını imzaladı. Kanalın devri için süreç başladı.",
    source: "https://pancanal.com/tratados-torrijos-carter/",
  },
  {
    date: "1 Ekim 1979", match: /yürürlü|geçiş dönemi/u, zone: false, expanded: false, label: "Geçiş dönemi başladı",
    event: "Antlaşmalar yürürlüğe girdi. Kanal Bölgesi’nin ayrı sivil yönetimi sona erdi. Panama, kanalın işletilmesine aşamalı olarak katıldı.",
    source: "https://pancanal.com/canal-de-panama-destaca-35-anos-de-la-entrada-en-vigencia-de-los-tratados-torrijos-carter/",
  },
  {
    date: "31 Aralık 1999", match: /devra|devre[td]|devri|devir|teslim/u, zone: false, expanded: false, label: "Devir tamamlandı",
    event: "Panama, öğle saatinde kanalın işletmesini ve yönetimini ABD’den tümüyle devraldı.",
    source: "https://pancanal.com/panama-celebra-20-anos-de-la-transferencia-del-canal-con-izada-de-la-bandera/",
  },
  {
    date: "26 Haziran 2016", match: /genişle|üçüncü|agua clara|cocol[íi]/u, zone: false, expanded: true, label: "Kanal genişletildi",
    event: "Agua Clara ve Cocolí’de yeni havuzlar açıldı. Kanalın üçüncü geçiş hattı sayesinde daha büyük yük gemileri de geçebildi.",
    source: "https://pancanal.com/en/discover-the-expanded-canal/",
  },
  {
    date: "30 Temmuz 2023", match: /kuraklık|yağış az|su kıtlığı/u, zone: false, expanded: true, label: "Geçiş kapasitesi azaldı",
    event: "Yağmurlar gecikince kanal idaresi Gatún Gölü’ndeki suyu korumak için günlük geçiş kapasitesini yaklaşık 32 gemiye indirdi.",
    source: "https://pancanal.com/wp-content/uploads/2023/01/ADV48-2023-Reduction-in-Transits-Due-to-the-Ongoing-Deficit-in-Precipitation-in-the-Canal-Watershed.pdf",
  },
] as const;

type CanalState = ReturnType<typeof initialCanal>;
function canalScene(state: CanalState) {
  const fact = canalDates[state.step];
  const city = state.atlantic ? "Colón · Atlantik" : "Panama şehri · Pasifik";
  const layer = state.climate ? "İklim · Ortalama yağış" : "Ticaret yolu";
  const summary = ["Panama Kanalı", fact.date, city, fact.label, layer].join(" · ");
  return { fact, city, summary };
}

function Canal({cache, cacheKey, onPoint, initial}: Pick<HistoryProps, "cache" | "onPoint"> & {
  cacheKey: string; initial: CanalState;
}) {
  const start = useStudioStart(cache, cacheKey, initial, {
    step: validIndex(canalDates.length - 1), atlantic: validFlag, climate: validFlag,
  });
  const [state, setState] = useState(start);
  const {fact, city, summary} = canalScene(state);
  useSaveStudio(cache, cacheKey, state, summary);
  function change(patch: Partial<CanalState>) {
    const next = {...state, ...patch};
    setState(next);
    onPoint(canalScene(next).summary);
  }

  return <section className={css.lab} aria-label="Panama Kanalı">
    <div className={css.header}>
      <strong>{fact.date}</strong>
      <button type="button" aria-pressed={state.climate}
        onClick={() => change({climate: !state.climate})}>İklim</button>
    </div>
    <div className={css.map}>
      <svg viewBox="0 0 300 155" preserveAspectRatio="none" role="img" aria-label={summary}>
        <path d="M0 0H300V29Q213 54 124 27T0 49Z M0 155V101Q58 76 119 110T221 124Q265 101 300 108V155Z" fill="#daebfa" />
        {fact.zone && <path d="M92 27L106 82 145 104 162 122M137 27L151 56 191 82 211 128"
          fill="none" stroke="#74537b" strokeDasharray="4 4" strokeWidth="2" />}
        <path d="M119 46Q134 43 146 52L143 64 156 73 138 82 122 76 109 60Z" fill="#90bfdf" />
        <path d="M113 17L128 65 170 93 187 140" fill="none" stroke="#336388" strokeWidth="5" strokeLinejoin="round" />
        {fact.expanded && <path d="M126 17L138 60 180 86 200 140" stroke="#156d62" strokeWidth="3" fill="none" />}
        <path d="M119 62L90 72H82" fill="none" stroke="#336388" />
        <text x="8" y="76" fontSize="13" fill="#2a5371">Gatún Gölü</text>
        {state.climate && <g stroke="#336388" fill="none" strokeWidth="2" strokeLinecap="round">
          <path d="M177 21q-7 0-7-6t8-6q5-10 15 0q9 0 9 6t-7 6Z M174 27l-4 8m12-8-4 8m12-8-4 8m12-8-4 8" />
          <path d="M116 130q-7 0-7-6t8-6q5-10 15 0q9 0 9 6t-7 6Z M121 136l-4 8m17-8-4 8" />
        </g>}
        <circle cx={state.atlantic ? 116 : 183} cy={state.atlantic ? 26 : 128} r="7" fill="white" stroke="#6754be" strokeWidth="3" />
      </svg>
      <button type="button" style={{left:"2%",top:"3%",transform:"none"}}
        aria-pressed={state.atlantic} onClick={() => change({atlantic:true})}>Colón</button>
      <button type="button" style={{left:"auto",right:"2%",bottom:"3%"}}
        aria-pressed={!state.atlantic} onClick={() => change({atlantic:false})}>Panama</button>
    </div>
    <div className={css.status} role="status">{city} · {fact.label}</div>
    <label className={css.timeline}>
      <input type="range" aria-label="Kanal tarihi" aria-valuetext={fact.date} min={0} max={canalDates.length-1}
        step={1} value={state.step} onChange={e => change({step:Number(e.target.value)})} />
      {canalDates.map(({date}) => <span key={date} aria-hidden="true">{date.slice(-4)}</span>)}
    </label>
    <p>{fact.event}</p>
    {state.climate && <p>{state.atlantic ? "Colón’un yıllık yağış ortalaması Panama şehrinden yüksektir."
      : "Panama şehrinin yıllık yağış ortalaması Colón’dan düşüktür."} Damlalar bu farkı temsil eder. Seçilen günün hava durumunu göstermez.</p>}
    <small>Ölçeksiz şema · Mavi çizgi kanalın güzergâhını gösterir.
      {fact.zone && " Kesikli çizgiler dönemin idari bölgesini gösterir."}
      {fact.expanded && " Yeşil çizgi ek geçiş hattını gösterir."}</small>
    <details>
      <summary>Kaynaklar ve sınırlar</summary>
      <p>Konumlar ve hatlar temsilîdir. Çizimden kesin idari sınır veya mesafe çıkarılamaz.</p>
      <ExternalAnchor href={fact.source}>Panama Kanal İdaresi · {fact.date}{fact.source.endsWith(".pdf") && " · PDF"}</ExternalAnchor>
      <ExternalAnchor href="https://www.archives.gov/federal-register/codification/chapter-35.html">ABD Ulusal Arşivleri · Kanal Bölgesi</ExternalAnchor>
      <ExternalAnchor href="https://pancanal.com/wp-content/uploads/2024/04/1999_Panama-Canal-Reconnaissance-Volume-I-USACE.pdf#page=27">USACE · Kanalın güzergâhı · PDF</ExternalAnchor>
      {state.climate && <ExternalAnchor href="https://pancanal.com/wp-content/uploads/2024/04/1999_Panama-Canal-Reconnaissance-Volume-I-USACE.pdf#page=21">USACE · İki kıyının iklimi · PDF</ExternalAnchor>}
    </details>
  </section>;
}
