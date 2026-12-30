"use client";

import { studioScreen } from "@/lib/studio-screen";
import { useMemo, useState } from "react";
import Link from "next/link";
import { toast } from "sonner";
import { Copy, FileText, Moon, Share2 } from "lucide-react";
import { OfflineSave } from "@/components/native/offline-study";
import { CramConcepts, useCramStars, type CramStudy } from "./cram-concepts";
import { CramPrintButton } from "@/components/parity/cram-print-button";
import { RichBody } from "@/components/parity/lesson-rich-text";
import { UnicodeFormulaText } from "@/components/parity/unicode-formula";
import { ExternalAnchor } from "@/components/ui/external-anchor";
import { CortexMark } from "@/components/brand/cortex-mark";
import { CRAM_QR_NOTE } from "@/lib/learning/class-share";
import {
  CRAM_EMPTY_TEXT,
  CRAM_KIND_LABEL,
  CRAM_SHEET_TITLE,
  CRAM_SIGNATURE,
  CRAM_TRAP_KINDS,
  CRAM_WEAK_HEADING,
  cramCoverageLine,
  cramFocusNote,
  cramFormulaMarkup,
  cramSectionBadge,
  isBoardNote,
  type CramSheet,
} from "@/lib/learning/cram-sheet";
import "@/styles/cram-sheet.css";
import { EmojiLabel } from "@/components/ui/emoji-label";

export type CramFilter = "all" | "formulas" | "traps" | "mistakes";
type Selection = CramFilter | "concepts" | "important";
type CramView = "dark" | "paper";

/** Paylaşım: bağlantı hazırlığın imzalı davetidir (kâğıdın kendi adresi yalnız sahibine açık). */
export type CramShare = { url: string; whatsappHref: string; qrSrc: string | null };

const FILTERS: { id: CramFilter; label: string }[] = [
  { id: "all", label: "Tümü" },
  { id: "formulas", label: "Formüller" },
  { id: "traps", label: "Sınav Tuzakları" },
  { id: "mistakes", label: "Yanıldığım Noktalar" },
];

/** Her süzgecin madde sayısı (çipteki sayı). */
export function cramFilterCounts(sheet: CramSheet): Record<CramFilter, number> {
  const formulas = sheet.formulas ?? [];
  const teacherRules = sheet.teacherRules ?? [];
  return {
    all: sheet.itemCount + formulas.length + sheet.weakSpots.length + teacherRules.length,
    formulas: formulas.length,
    traps:
      teacherRules.length +
      sheet.sections.reduce((sum, section) => sum + section.items.filter((item) => CRAM_TRAP_KINDS.has(item.kind)).length, 0),
    mistakes: sheet.weakSpots.length,
  };
}

/**
 * Görünen süzgeçler (30 Kasım 2026 canlı test: "Formüller 0" ve "Yanıldığım Noktalar 0" çipleri basılabiliyor, basılınca
 * boş bir kâğıt açıyordu). Sayısı 0 olan süzgeç çizilmez; "Tümü" hep kalır. Yalnız "Tümü" kalırsa çip satırı hiç
 * çizilmez.
 */
export function visibleCramFilters(counts: Record<CramFilter, number>): { id: CramFilter; label: string }[] {
  return FILTERS.filter((item) => item.id === "all" || counts[item.id] > 0);
}

/**
 * Sınav sabahı kâğıdının gövdesi (Paket J denetimi: sayfadan ayrıldı ki uçtan uca test veritabanısız fikstürle aynı
 * bileşeni çizebilsin). Veri yükleme sayfada kalır.
 *
 * 15 Kasım 2026 (ürün sahibi): üstte süzgeç çipleri (Tümü · Formüller · Sınav Tuzakları · Yanıldığım Noktalar), başta
 * formül özeti ve hoca uyarıları, "Koyu görünüm" ile "A4 kâğıt önizlemesi" arasında geçiş, yazdır düğmesinin yanında
 * WhatsApp ve bağlantı kopyalama, kâğıdın altında imza ve QR. Baskı ve çevrimdışı kayıt yalnız seçili alanı içerir.
 */
export function CramSheetView({
  sheet,
  prepTitle,
  examDay,
  homeHref,
  preview = false,
  share = null,
  study,
}: {
  sheet: CramSheet;
  prepTitle: string;
  examDay: string | null;
  homeHref: string;
  /**
   * Ana sayfadaki önizleme (11 Kasım 2026): aynı kâğıt, ama sayfanın tek başlığı o değil (h3), yazdırma düğmesi yok
   * ve baskı kurallarını tetikleyen `cp-cram-sheet` sınıfı taşınmaz (ana sayfa yazdırılırken kâğıt sayfayı gizlemesin).
   */
  preview?: boolean;
  share?: CramShare | null;
  study?: CramStudy;
}) {
  const Title = preview ? "h3" : "h1";
  const [printInvite, setPrintInvite] = useState(false);
  const [personalFor, setPersonalFor] = useState<CramSheet | null>(null);
  const { stars, toggle } = useCramStars(study);
  const [chosenFilter, setFilter] = useState<Selection>(study?.start ? (study.important ? "important" : "concepts") : "all");
  const [view, setView] = useState<CramView>("dark");
  const printPersonal = !preview && view === "paper" && personalFor === sheet;
  const showPersonal = view !== "paper" || printPersonal;
  const formulas = sheet.formulas ?? [];
  const teacherRules = sheet.teacherRules ?? [];
  const counts = cramFilterCounts(sheet);
  if (!showPersonal) {
    counts.all -= sheet.weakSpots.length + sheet.sections.reduce((sum, section) =>
      sum + (isBoardNote(section) ? section.items.length : 0), 0);
  }
  const concepts = !preview && study?.scope ? study.concepts : [];
  const important = concepts.filter(row => stars.has(row.id));
  const filters: { id: Selection; label: string; count: number }[] =
    visibleCramFilters(counts).map(item => ({ ...item, count: counts[item.id] }));
  if (concepts.length) filters.splice(1, 0,
    { id: "concepts", label: "Kavramlar", count: concepts.length },
    { id: "important", label: "Önemliler", count: important.length });
  const showFilterRow = filters.length > 1;
  // Seçili süzgeç artık görünmüyorsa (kâğıt değişti, sayısı 0'a indi) kâğıdın tamamı gösterilir.
  const filter: Selection = filters.some((item) => item.id === chosenFilter) ? chosenFilter : "all";

  const selectedConcepts = filter === "concepts" ? concepts : filter === "important" ? important : null;
  const selectedSections = useMemo(() => {
    if (filter === "traps") {
      return sheet.sections
        .map((section) => ({ ...section, items: section.items.filter((item) => CRAM_TRAP_KINDS.has(item.kind)) }))
        .filter((section) => section.items.length > 0);
    }
    // Özette duran formül konu bölümünde zaten yok (1 Aralık 2026, derleyicide: `buildCramSheet`); bütün görünümler aynı veri.
    return filter === "all" ? sheet.sections : [];
  }, [filter, sheet.sections]);
  const sections = showPersonal ? selectedSections : selectedSections.filter(section => !isBoardNote(section));
  const coverageLine = cramCoverageLine(sheet.coverage);
  const showFormulas = (filter === "all" || filter === "formulas") && formulas.length > 0;
  const showRules = (filter === "all" || filter === "traps") && teacherRules.length > 0;
  const selectedSpots = (filter === "all" || filter === "mistakes") && sheet.weakSpots.length > 0;
  const showSpots = selectedSpots && (showPersonal || filter === "mistakes");

  const showInvite = view !== "paper" || printInvite;

  function clearPrintChoices() {
    setPrintInvite(false);
    setPersonalFor(null);
  }

  async function copyLink() {
    if (!share) return;
    try {
      await navigator.clipboard.writeText(share.url);
      toast.success("Bağlantı kopyalandı.");
    } catch {
      toast.error(`Kopyalanamadı. Bağlantı: ${share.url}`);
    }
  }

  return (
    <article
      {...studioScreen(56)}
      className={preview ? "cp-cram cp-cram-preview" : "cp-cram cp-cram-sheet"}
      data-view={preview ? undefined : view}
      data-filter={preview ? undefined : filter}
      data-print-invite={printInvite && share?.qrSrc ? "yes" : undefined}
      data-print-personal={printPersonal ? "yes" : undefined}
      aria-labelledby="cram-title"
    >
      <header className="cp-cram-head">
        {showPersonal ? (
          <p className="cp-cram-kicker" data-cram-personal="">
            {prepTitle}
            {examDay ? ` · Sınav ${examDay}` : ""}
          </p>
        ) : null}
        <Title id="cram-title" className="cp-cram-title">
          <EmojiLabel text={CRAM_SHEET_TITLE} />
        </Title>
        {showPersonal ? (
          <p className="cp-cram-lead" data-cram-personal="">
            Derslerinden derlendi: formüller, sınav ipuçları, tuzaklar ve en çok
            yanıldığın noktalar.
          </p>
        ) : null}
        {/* Kapsam şeffaflığı (29 Kasım 2026): kâğıt yalnız işlenen konulardan derlenir. */}
        {coverageLine && !preview && showPersonal ? (
          <p className="cp-cram-coverage" data-testid="cram-coverage" data-cram-personal="">
            {coverageLine}
          </p>
        ) : null}
        {sheet.empty || preview ? null : (
          <div className="cp-cram-actions">
            {selectedConcepts?.length === 0 ? null : <>
              <CramPrintButton />
              <OfflineSave entry={{
                kind: "summary",
                title: prepTitle,
                lines: [
                  ...(selectedConcepts ?? []).map(row => [row.topic, row.title, row.text].filter(Boolean).join(" · ")),
                  ...(showFormulas ? formulas : []).map((row) => [row.topic, row.title, row.text].filter(Boolean).join(" · ")),
                  ...(showRules ? teacherRules : []),
                  ...selectedSections.flatMap((section) => section.items.map((item) =>
                    [section.topic, item.title, item.text].filter(Boolean).join(" · "))),
                  ...(selectedSpots ? sheet.weakSpots : []).map((spot) => [spot.topic, spot.text].filter(Boolean).join(" · ")),
                ],
              }} />
            </>}
            {share ? (
              <>
                <ExternalAnchor href={share.whatsappHref} className="cp-cram-share">
                  <Share2 className="h-4 w-4" aria-hidden />
                  <span>WhatsApp&apos;ta Paylaş</span>
                </ExternalAnchor>
                <button type="button" className="cp-cram-share" onClick={() => void copyLink()}>
                  <Copy className="h-4 w-4" aria-hidden />
                  <span>Bağlantıyı Kopyala</span>
                </button>
              </>
            ) : null}
          </div>
        )}
      </header>

      {sheet.empty ? (
        <div className="cp-cram-empty" role="status">
          <p>{CRAM_EMPTY_TEXT}</p>
          <Link href={homeHref} className="cp-cram-go">
            Yoluna dön
          </Link>
        </div>
      ) : (
        <>
          {preview ? null : (
            <div className="cp-cram-toolbar">
              {showFilterRow ? (
                <div className="cp-cram-filters" role="group" aria-label="Kâğıdı süz">
                  {filters.map((item) => (
                    <button
                      key={item.id}
                      type="button"
                      className="cp-cram-chip"
                      aria-pressed={filter === item.id}
                      onClick={() => { clearPrintChoices(); setFilter(item.id); }}
                    >
                      {item.label}
                      <span className="cp-cram-chip-count">{item.count}</span>
                    </button>
                  ))}
                </div>
              ) : null}
              {view === "paper" ? (
                <label className="cp-cram-invite-opt">
                  <input type="checkbox" checked={printPersonal} onChange={event => setPersonalFor(event.target.checked ? sheet : null)} />
                  {filter === "all"
                    ? "PDF’ye kişisel bilgilerimi, yanlışlarımı ve tahta notlarımı ekle"
                    : "PDF’ye kişisel bilgilerimi ekle"}
                </label>
              ) : null}
              {share?.qrSrc && view === "paper" ? (
                <label className="cp-cram-invite-opt">
                  <input type="checkbox" checked={printInvite} onChange={event => setPrintInvite(event.target.checked)} />
                  PDF’ye hazırlık davetini ekle
                </label>
              ) : null}
              <div className="cp-cram-views" role="group" aria-label="Görünüm">
                <button type="button" className="cp-cram-view" aria-pressed={view === "dark"} onClick={() => { clearPrintChoices(); setView("dark"); }}>
                  <Moon className="h-4 w-4" aria-hidden />
                  Koyu Görünüm
                </button>
                <button type="button" className="cp-cram-view" aria-pressed={view === "paper"} onClick={() => setView("paper")}>
                  <FileText className="h-4 w-4" aria-hidden />
                  A4 Kağıt Önizlemesi
                </button>
              </div>
            </div>
          )}

          <div className="cp-cram-page">
            {selectedConcepts && study && <CramConcepts key={filter} study={study} rows={selectedConcepts} stars={stars}
              important={filter === "important"} toggle={id => { clearPrintChoices(); toggle(id); }} />}
            {showPersonal && filter === "all" && sheet.focusTopics.length ? (
              <p className="cp-cram-focus" data-cram-personal="">
                <strong>Önce bunlara bak: </strong>
                <RichBody
                  text={sheet.focusTopics
                    .map((topic) => {
                      const note = cramFocusNote(topic);
                      return note ? `${topic.label} (${note})` : topic.label;
                    })
                    .join(" · ")}
                  inline
                />
              </p>
            ) : null}

            {showFormulas ? (
              <section className="cp-cram-formulas" aria-label="Formül özeti">
                <h2>Formül Özeti</h2>
                <ul className="cp-cram-formula-list">
                  {formulas.map((formula, index) => (
                    <li key={`formula-${index}`} className="cp-cram-formula">
                      {formula.title ? (
                        <span className="cp-cram-item-title">
                          <RichBody text={formula.title} topicHint={formula.topic} inline />:{" "}
                        </span>
                      ) : null}
                      {/* Faz 5 §1.1: yazı tipinden bağımsız Unicode formül (²ⁿ√(a²ⁿ) = |a|); çevrilemeyen KaTeX ile. */}
                      <UnicodeFormulaText text={cramFormulaMarkup(formula.text)} topicHint={formula.topic} />
                      <span className="cp-cram-formula-topic">
                        <RichBody text={formula.topic} inline />
                      </span>
                    </li>
                  ))}
                </ul>
              </section>
            ) : null}

            {showRules ? (
              <section className="cp-cram-rules" aria-label="Hoca uyarıları">
                <h2>Hoca Uyarıları</h2>
                <ul className="cp-cram-list">
                  {teacherRules.map((rule, index) => (
                    <li key={`rule-${index}`} className="cp-cram-item cp-cram-item--teacher">
                      <span className="cp-cram-tag">{CRAM_KIND_LABEL.teacher}</span>
                      <RichBody text={rule} topicHint="" />
                    </li>
                  ))}
                </ul>
              </section>
            ) : null}

            <div className="cp-cram-body">
              {showSpots ? (
                <section className="cp-cram-section" aria-label="En çok yanıldığın noktalar"
                  data-cram-personal={filter === "mistakes" ? undefined : ""}>
                  <h2><EmojiLabel text={CRAM_WEAK_HEADING} /></h2>
                  <ul className="cp-cram-list">
                    {sheet.weakSpots.map((spot, index) => (
                      <li key={`spot-${index}`} className="cp-cram-item cp-cram-item--trap" tabIndex={0}>
                        <RichBody text={spot.text} topicHint={spot.topic ?? ""} />
                        {spot.topic ? (
                          <span className="cp-cram-spot-topic">
                            <RichBody text={spot.topic} inline />
                          </span>
                        ) : null}
                      </li>
                    ))}
                  </ul>
                </section>
              ) : null}
              {sections.map((section, sectionIndex) => (
                <section key={`${section.topic}-${sectionIndex}`} className="cp-cram-section"
                  data-cram-personal={isBoardNote(section) ? "" : undefined}>
                  <h2>
                    <RichBody text={section.topic} inline />
                    {showPersonal && cramSectionBadge(section) ? (
                      <span className="cp-cram-weak" data-cram-personal="">{cramSectionBadge(section)}</span>
                    ) : null}
                  </h2>
                  <ul className="cp-cram-list">
                    {section.items.map((item, index) => (
                      <li key={`${item.kind}-${index}`} className={`cp-cram-item cp-cram-item--${item.kind}`}>
                        <span className="cp-cram-tag">{CRAM_KIND_LABEL[item.kind]}</span>
                        {item.title ? (
                          <span className="cp-cram-item-title">
                            <RichBody text={item.title} topicHint={section.topic} inline />:{" "}
                          </span>
                        ) : null}
                        <RichBody text={item.kind === "formula" ? cramFormulaMarkup(item.text) : item.text} topicHint={section.topic} />
                      </li>
                    ))}
                  </ul>
                </section>
              ))}
            </div>

            {preview ? (
              <p className="cp-cram-foot" data-cram-personal="">Cortex Plus · {prepTitle}</p>
            ) : (
              // Faz 7 (20 Kasım 2026): imza mührü (marka işareti, logo değişmez), not ve QR. Baskıda tek parça
              // (`break-inside: avoid`); QR bağlantısı hazırlığın paylaşım kodu (`/davet/<kod>`).
              <footer className="cp-cram-sign" data-has-qr={showInvite && share?.qrSrc ? "true" : undefined}>
                <div className="cp-cram-sign-seal">
                  <CortexMark size={28} className="cp-cram-sign-mark" />
                  <div className="cp-cram-sign-text">
                    <p className="cp-cram-sign-brand">{CRAM_SIGNATURE}</p>
                    {showPersonal ? (
                      <p className="cp-cram-sign-note" data-cram-personal="">{prepTitle} · notlarından ve derslerinden derlendi.</p>
                    ) : null}
                  </div>
                </div>
                {showInvite && share?.qrSrc ? (
                  <div className="cp-cram-sign-qr">
                    <p className="cp-cram-sign-cta">{CRAM_QR_NOTE}</p>
                    {/* QR yerel üreticiyle çizilir (ağ isteği yok). */}
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img className="cp-cram-qr" src={share.qrSrc} alt="Bu hazırlığı telefonunda açma bağlantısının QR kodu" width={96} height={96} />
                  </div>
                ) : null}
              </footer>
            )}
          </div>
        </>
      )}
    </article>
  );
}
