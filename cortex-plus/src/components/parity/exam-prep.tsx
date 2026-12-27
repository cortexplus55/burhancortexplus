"use client";

import { useRef, useState } from "react";
import Link from "next/link";
import { BookOpen, CalendarClock, ChevronRight, Landmark, Pencil, Plus, School, Search, Trash2, X } from "lucide-react";
import { Icon3D, type Icon3DName } from "@/components/ui/icon-3d";
import { WeeklySurveyCard } from "@/components/feedback/weekly-survey-card";
import { TestimonialPromptCard } from "@/components/feedback/testimonial-prompt-card";
import { PageShell } from "@/components/parity/page-shell";
import { PrepDeleteButton } from "@/components/parity/prep-delete-button";
import { cn } from "@/lib/utils";
import { useDismiss } from "@/lib/ui/use-dismiss";
import { WRITTEN_EXAM_AVAILABILITY } from "@/lib/marketing/plan-copy";
import { setExamWizardDraftOwner } from "@/lib/learning/exam-wizard-draft";
import { useWizardDraft } from "@/components/parity/use-wizard-draft";
import { MobileExamList, NewPrepOptions } from "@/components/mobile/mobile-exam-list";
import { PrepRowCard } from "@/components/parity/prep-row-card";
import "@/styles/prep-focus.css";

export type ExamPrepCard = {
  id: string;
  title: string;
  examType?: string;
  progressPct: number;
  daysLabel: string;
  topicsDone: number;
  topicsTotal: number;
  targetScore: number | null;
  /** Sınav tarihi var: kartın başında kalan süre çipi (8 Kasım 2026). */
  dated?: boolean;
  /** Sınav günü ("YYYY-MM-DD"); uygulamadaki listenin tarih sütunu ve haftalık grupları (10 Aralık 2026). */
  examDate?: string | null;
  continueHref: string;
  /** Sınav günü geçti ("Geçmiş" sekmesi). */
  past?: boolean;
  /** Okulda paylaşıldıysa katılım sayısı. */
  joinCount?: number;
  /** Yolda sıradaki adım (8 Kasım 2026): kartta "Sıradaki" satırı; "Devam et" doğrudan oraya gider. */
  next?: {
    kind: string;
    kindLabel: string;
    heading: string;
    minutes: number;
    href: string;
  } | null;
};

/**
 * kıyas ürününün sınav listesindeki üç kutu (17 Ekim 2026, yan yana bakıldı): her biri ayrı
 * sayfa açar. Önceden listenin altında aynı sayfada sekmeydiler.
 */
/** P6 (bayrak `ui.v2.sinavlar`): aynı üç sayfa, ikonlu bölümlü seçici (3B karolar yerine). */
const CATALOG_SEGMENTS = [
  { href: "/deneme-sinavlari/okulum", label: "Okulum", Icon: School },
  { href: "/deneme-sinavlari/mufredat", label: "Müfredat", Icon: BookOpen },
  { href: "/deneme-sinavlari/resmi", label: "Resmî sınavlar", Icon: Landmark },
] as const;

const CATALOG_TILES: { href: string; label: string; icon: Icon3DName }[] = [
  { href: "/deneme-sinavlari/okulum", label: "Okulum", icon: "okulum" },
  { href: "/deneme-sinavlari/mufredat", label: "Müfredat", icon: "mufredat" },
  { href: "/deneme-sinavlari/resmi", label: "Resmî sınavlar", icon: "resmi-sinavlar" },
];

export function ParityExamPrep({
  cards,
  userId = null,
  native = false,
  today = null,
  rowCards = false,
}: {
  /** P6 (17 Aralık 2026, bayrak `ui.v2.sinavlar`): satır kartları ve ikonlu bölümlü seçici. Kapalıyken bugünkü görünüm. */
  rowCards?: boolean;
  cards: ExamPrepCard[];
  userId?: string | null;
  /** Uygulama (10 Aralık 2026, PR-5): tarih sütunlu, haftalık gruplu liste ve "Yeni hazırlık başlat". Web değişmez. */
  native?: boolean;
  /** İstanbul günü ("YYYY-MM-DD"), sunucudan: tarih grupları sunucu ve tarayıcıda aynı. */
  today?: string | null;
}) {
  setExamWizardDraftOwner(userId);
  const [tab, setTab] = useState<"upcoming" | "past">("upcoming");
  const optionsRef = useRef<HTMLDialogElement>(null);
  const singlePrep = Boolean(native && cards.length && today);
  const [mobileTab, setMobileTab] = useState<"upcoming" | "drafts" | "past">("upcoming");
  const [howOpen, setHowOpen] = useState(false);
  useDismiss(howOpen, () => setHowOpen(false));
  const upcoming = cards.filter((card) => !card.past);
  const past = cards.filter((card) => card.past);
  const shown = tab === "upcoming" ? upcoming : past;

  return (
    /*
      13 Kasım 2026, ortak sayfa iskeleti (skill §7 liste sayfası): başlık en üstte, sağında cam "Ara" ve "Yeni
      hazırlık". Hazırlık yokken başlık boş durum kartının içinde kalır (sayfada tek h1).
    */
    <PageShell
      studioId={cards.length ? 24 : 25}
      className={singlePrep ? "cxm-prep-page" : undefined}
      titleId={cards.length ? "my-preps-title" : undefined}
      title={
        cards.length ? (
          /* Başlık bütün hazırlıkların sayfasını açar. */
          <Link href="/deneme-sinavlari/hazirliklarim" className="cp-prep-title-link">
            <span className="exam-standard-title">Sınav hazırlıklarım</span>
            <span className="exam-next-title">
              {singlePrep && mobileTab === "drafts" ? "Taslakların" : (singlePrep ? mobileTab : tab) !== "upcoming" ? <>Önceki <em>çalışmaların</em></> : upcoming.length ? <>Sıradaki <em>sınavın</em></> : "Sınav hazırlıklarım"}
            </span>
            <ChevronRight aria-hidden />
          </Link>
        ) : undefined
      }
      actions={
        <>
          <Link href="/deneme-sinavlari/ara" className="cx-page-btn cx-glass">
            <Search aria-hidden />
            <span>Ara</span>
          </Link>
          {singlePrep ? (
            <button className="cx-page-btn cx-glass" type="button" aria-haspopup="dialog"
              aria-label="Yeni hazırlık" onClick={() => optionsRef.current?.showModal()}>
              <Plus aria-hidden /><span>Yeni hazırlık</span>
            </button>
          ) : (
          <Link href="/deneme-sinavlari/olustur" className="cx-page-btn cx-glass">
            <Plus aria-hidden />
            Yeni hazırlık
          </Link>
          )}
        </>
      }
    >

      {singlePrep ? (
        <dialog ref={optionsRef} className="cxm-prep-dialog" aria-labelledby="cxm-newprep-title"
          onClick={(event) => {
            if (event.target === event.currentTarget) optionsRef.current?.close();
          }}>
          <div>
            <button type="button" className="cxm-prep-dismiss" aria-label="Hazırlık menüsünü kapat"
              onClick={() => optionsRef.current?.close()}><X aria-hidden /></button>
            <NewPrepOptions />
            <Link href="/deneme-sinavlari/okulum" className="cxm-school-link">
              <School aria-hidden /> Okulum <ChevronRight aria-hidden />
            </Link>
          </div>
        </dialog>
      ) : rowCards ? (
        <nav className="cx-catalog-seg" aria-label="Hazır hazırlıklar">
          {CATALOG_SEGMENTS.map(({ href, label, Icon }) => (
            <Link key={href} href={href} className="cx-catalog-seg-item">
              <Icon aria-hidden />
              <span>{label}</span>
            </Link>
          ))}
        </nav>
      ) : (
      <nav className="cp-catalog-tiles" aria-label="Hazır hazırlıklar">
        {CATALOG_TILES.map(({ href, label, icon }) => (
          <Link key={href} href={href} className="cp-catalog-tile">
            <span className="cp-catalog-tile-icon cp-catalog-tile-icon--3d" aria-hidden>
              <Icon3D name={icon} size={44} />
            </span>
            <span className="cp-catalog-tile-label">{label}</span>
          </Link>
        ))}
      </nav>
      )}

      {/* Haftalık kısa anket (kapalı beta): o hafta çalışana haftada bir kez; kararı sunucu verir. */}
      <WeeklySurveyCard />
      {/* "Bir cümleyle anlat" (L-4): en az 5 etkinlik ve hesabın 7. gününden sonra bir kez; anketle aynı hafta çıkmaz. */}
      <TestimonialPromptCard />

      {native && cards.length && today ? (
        <MobileExamList cards={cards} today={today} onTabChange={setMobileTab} />
      ) : cards.length ? (
        <section className="cp-prep-row-section" aria-labelledby="my-preps-title">
          <div className="cp-prep-list-head">
            <div className="cp-prep-when" role="tablist" aria-label="Hazırlıklar">
              <button
                type="button"
                role="tab"
                aria-selected={tab === "upcoming"}
                className={cn(tab === "upcoming" && "is-on")}
                onClick={() => setTab("upcoming")}
              >
                Yaklaşan
              </button>
              <button
                type="button"
                role="tab"
                aria-selected={tab === "past"}
                className={cn(tab === "past" && "is-on")}
                onClick={() => setTab("past")}
              >
                Geçmiş
              </button>
            </div>
          </div>
          {shown.length && rowCards ? (
            <div className="cx-prep-rows">
              {shown.map((card) => (
                <PrepRowCard key={card.id} card={card} />
              ))}
            </div>
          ) : shown.length ? (
            <div className="cp-prep-grid">
              {shown.map((card, index) => (
                <PrepCard key={card.id} card={card} showTargetLabel={index === 0} />
              ))}
            </div>
          ) : (
            <p className="cp-upload-hint">
              {tab === "upcoming"
                ? "Yaklaşan sınavın yok. Yeni bir hazırlık kurabilirsin."
                : "Sınav günü geçmiş bir hazırlığın yok."}
            </p>
          )}
        </section>
      ) : (
        <article className="cp-exam-active-card cp-exam-discover">
          <Icon3D name="bos-hazirlik" size={72} className="cp-empty-art" />
          <span aria-hidden="true" className="v2-gem v2-gem-12 exam-orbit" />
          <p className="cp-exam-discover-kicker">Henüz hazırlık yok</p>
          <h1 className="cp-exam-active-title">İlk sınavın için bir plan yapalım</h1>
          <p className="mt-2 text-sm text-[var(--cp-muted)]">
            Sınavını seç, konuları birlikte sıralayalım.
          </p>
          <ol className="cp-exam-discover-steps" aria-label="Nasıl başlanır">
            <li><strong>1</strong><span>Sınav</span></li>
            <li><strong>2</strong><span>Konular</span></li>
            <li><strong>3</strong><span>Plan</span></li>
          </ol>
          <div className="cp-exam-active-footer">
            <button type="button" className="cp-exam-how cp-exam-how--ghost" onClick={() => setHowOpen(true)}>
              Nasıl çalışır?
            </button>
            <Link href="/deneme-sinavlari/olustur" className="cp-exam-continue cp-exam-continue--primary">
              Sınav seç
            </Link>
          </div>
        </article>
      )}

      {native && cards.length && today ? null : <WizardDrafts />}

      {native && !singlePrep && cards.length > 0 ? <NewPrepOptions /> : null}

      {howOpen ? (
        <div
          className="cp-exam-how-backdrop"
          role="dialog"
          aria-modal="true"
          aria-labelledby="exam-how-title"
          onClick={() => setHowOpen(false)}
        >
          <article className="cp-exam-how-sheet" onClick={(event) => event.stopPropagation()}>
            <div className="cp-exam-how-head">
              <h2 id="exam-how-title">Nasıl çalışır</h2>
              <button type="button" aria-label="Kapat" onClick={() => setHowOpen(false)}>
                <X className="h-5 w-5" />
              </button>
            </div>
            <ol className="cp-exam-how-steps">
              <li>
                <strong>Sınavını anlat</strong>
                <span>Sohbette neler çıkacağını söyle. Konular toplanır, sınav tarihini seçersin.</span>
              </li>
              <li>
                <strong>Hadi başlayalım</strong>
                <span>Bir konu seç. Kısa başlangıç soruları o konudaki seviyeni ölçer; sonra derse geçersin.</span>
              </li>
              <li>
                <strong>Yolda ilerle</strong>
                <span>Sıradaki adım öneridir. İstediğin konunun dersini veya etkinliğini şimdi açabilirsin. {WRITTEN_EXAM_AVAILABILITY}</span>
              </li>
              <li>
                <strong>Ders bitince</strong>
                <span>Skorunu gör, eğitmenden kısa not al, sonraki düğüme geç.</span>
              </li>
            </ol>
            <Link
              href="/deneme-sinavlari/olustur"
              className="cp-exam-continue cp-exam-continue--primary"
              onClick={() => setHowOpen(false)}
            >
              Hazırlık oluştur
            </Link>
          </article>
        </div>
      ) : null}
    </PageShell>
  );
}

/**
 * kıyas ürünündeki "Taslaklar": yarım bırakılan kurulum, kaldığı yerden tamamlanır ya da atılır.
 * Taslak tarayıcıda (24 saat) ve 18 Ekim 2026'dan beri sunucuda da durur: bu cihazda yoksa
 * sunucudaki (başka cihazda bırakılan) gösterilir. Sunucuda yarım hazırlık açılmıyor.
 */
function WizardDrafts() {
  const { draft, drop } = useWizardDraft();
  if (!draft) return null;
  return (
    <section className="cp-prep-drafts" aria-label="Taslaklar">
      <h2 className="cp-prep-drafts-title">Taslaklar</h2>
      <div className="cp-prep-draft">
        <span className="cp-prep-draft-name">{draft.name}</span>
        <Link href="/deneme-sinavlari/olustur" className="cp-prep-draft-resume">
          <Pencil className="h-3.5 w-3.5" aria-hidden />
          Oluşturmayı tamamla
        </Link>
        <button
          type="button"
          className="cp-prep-draft-drop"
          aria-label="Taslağı sil"
          onClick={drop}
        >
          <Trash2 className="h-4 w-4" aria-hidden />
        </button>
      </div>
    </section>
  );
}

/**
 * kıyas ürününün hazırlık kartı: üstte başlık ve hedef işaretli ilerleme çubuğu (noktalı ray,
 * ilerleme noktası, yüzde); altta ayrı şeritte gün · konu ve Devam et.
 */
export function PrepCard({ card, showTargetLabel }: { card: ExamPrepCard; showTargetLabel: boolean }) {
  const target =
    card.targetScore != null && card.targetScore > 0 && card.targetScore <= 100
      ? Math.min(100, Math.max(8, card.targetScore))
      : 75;
  const finished = card.topicsTotal > 0 && card.topicsDone === card.topicsTotal;
  const dated = Boolean(card.dated && card.daysLabel);
  return (
    <article className="cp-prep-card">
      <div className="cp-prep-card-body">
        {/* 8 Kasım 2026: sınav tarihi varsa kartın başında kalan süre çipi; önceden yalnız başlık ve ince bir çizgi vardı.
            21 Kasım 2026: köşede "Hazırlığı sil" (onay penceresiyle); sınav günü geçmiş ya da çalışılmayan hazırlık
            buradan silinir. */}
        <div className={cn("cp-prep-card-top", !dated && "cp-prep-card-top--bare")}>
          {dated ? (
            <span className={cn("cp-prep-card-days", card.past && "is-past")}>
              <CalendarClock className="h-3.5 w-3.5" aria-hidden />
              {card.daysLabel}
            </span>
          ) : null}
          <PrepDeleteButton prepId={card.id} title={card.title} variant="icon" />
        </div>
        <h2 className="cp-prep-card-title">{card.title}</h2>
        <div className="cp-prep-meter">
          <div className="cp-prep-meter-rail">
            {showTargetLabel ? (
              <span className="cp-exam-target-label" style={{ left: `${target}%` }}>
                hedef puan
              </span>
            ) : null}
            <span className="cp-prep-meter-fill" style={{ width: `${card.progressPct}%` }} />
            <span
              className={cn("cp-prep-meter-knob", card.progressPct > 0 && "is-moving")}
              style={{ left: `${card.progressPct}%` }}
              aria-hidden
            />
            <span className="cp-exam-target-marker" style={{ left: `${target}%` }} aria-hidden />
          </div>
          <span className="cp-prep-meter-pct">{card.progressPct}%</span>
        </div>
        {card.next && !finished ? (
          <p className="cp-prep-card-next" data-kind={card.next.kind}>
            <span className="cp-prep-card-next-dot" aria-hidden />
            <span className="cp-prep-card-next-text">
              <small>Sıradaki · {card.next.kindLabel}</small>
              <strong>{card.next.heading}</strong>
            </span>
            <span className="cp-prep-card-next-min">~{card.next.minutes} dk</span>
          </p>
        ) : null}
      </div>
      <div className="cp-prep-card-foot">
        <span className="cp-prep-card-meta">
          {/* Tarihli kartta gün üstteki çipte; altta ikinci kez yazılmaz. */}
          {card.dated && card.daysLabel ? null : (
            <>
              {card.daysLabel}
              <span aria-hidden> · </span>
            </>
          )}
          <strong>
            {card.topicsDone} / {card.topicsTotal}
          </strong>{" "}
          <small>konu</small>
        </span>
        {/* Ekranda tek brand (13 Kasım 2026): yalnız ilk kartın "Devam et"i; öbürleri glass. */}
        <Link
          href={card.next && !finished ? card.next.href : card.continueHref}
          className={cn("cp-prep-card-go", !showTargetLabel && "is-glass")}
        >
          {finished ? "Deneme çöz" : "Devam et"}
        </Link>
      </div>
    </article>
  );
}
