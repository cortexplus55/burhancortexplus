"use client";

import { isPodcastRefund, isPodcastReview } from "@/lib/learning/podcast-retry";

import { studioScreen, type StudioScreenId } from "@/lib/studio-screen";
import Link from "next/link";
import { Icon3D } from "@/components/ui/icon-3d";
import { STUDIOS } from "@/lib/parity/studios";
import { useEffect, useRef, useState, type FormEvent, type ReactNode } from "react";
import { ArrowLeft } from "lucide-react";
import { CreditGate } from "@/components/paywall/credit-gate";
import type { ActionCode } from "@/lib/env";
import { freeLimitReachedLine, type FreeMeter } from "@/lib/billing/free-meters";
import { STUDIO_GENERATION_NAME } from "@/lib/billing/free-reach";
import { CortexMark } from "@/components/brand/cortex-mark";
import { STUDIO_INTRO } from "@/lib/learning/studio-intro";
import { useStudentShellAccount } from "@/lib/student/student-shell-context";
import { STUDIO_NEXT, studioHref, type StudioToolId } from "@/lib/learning/studio-next";
import { feedback } from "@/lib/feedback/feedback";
import { downloadStudioCard, downloadStudioCardV2, shareStudioCard } from "@/lib/learning/studio-share-card";
import { useInUiScope } from "@/lib/ui-v2/use-in-scope";
import { studentOutputPayload } from "@/lib/learning/student-output-firewall";
import { cn } from "@/lib/utils";
import { onGenerationSucceeded } from "@/lib/credits/spendable";
import { postJsonWithRetry } from "@/lib/learning/generation-retry";
import { PREVIOUS_SETS_NOTE, PREVIOUS_SETS_TITLE, REOPENED_BADGE, reopenLabel } from "@/lib/learning/regenerate-copy";
import { CreditTag } from "@/components/credits/credit-tag";
import type { FeatureKey } from "@/lib/credits/config";

/** K2: stüdyonun işinin kredi kalemi (etiket yalnız 8 Krediden pahalı işte çıkar). */
const STUDIO_TAG_FEATURE: Partial<Record<StudioToolId, FeatureKey>> = { podcast: "podcast", yazili: "written_exam" };
import "@/styles/learning-studio.css";

export type { StudioToolId };

export async function postStudio<T>(
  url: string,
  body: Record<string, unknown>,
  options: { signal?: AbortSignal; checkOnly?: boolean } = {},
): Promise<
  | { paywall: true; code?: string }
  | { ok: true; data: T }
  | { ok: false; error: string; code?: string; refunded?: boolean; refundReview?: boolean }
> {
  try {
    const podcast = url === "/api/learning/podcast/generate";
    // Üretim düşünce bir kez kendiliğinden yeniden (19 Ekim 2026, "üretilemedi" görülmesin).
    const { res, data: payload } = await postJsonWithRetry<T & { error?: string; code?: string; refunded?: boolean }>(url, () => body, {
      signal: options.signal,
      attemptHeaders: podcast ? (afterFailure): Record<string, string> =>
        afterFailure || options.checkOnly ? { "X-Podcast-Check": "1" } : {} : undefined,
    });
    /*
      402 iki ayrı sebeple geliyor ve ikisine farklı kapı açılıyor: kredisi
      biten aboneye "ay başında yenilenir", aboneliği olmayana "Plus'a geç".
      `code` olmadan ikisi ayrılamıyordu ve podcast Plus'a kapanınca ücretsiz
      kullanıcıya "kredin yetmiyor" denirdi — kredi alsa da açılmayan bir kapı.
    */
    if (res.status === 402) return { paywall: true, code: payload.code };
    if (!res.ok) return {
      ok: false, code: payload.code, error: payload.error ?? "İşlem tamamlanamadı.",
      ...(podcast && isPodcastReview(res.status, payload, body.clientRequestId) ? { refundReview: true } : {}),
      refunded: podcast ? isPodcastRefund(res.status, payload, body.clientRequestId) : payload.refunded === true,
    };
    onGenerationSucceeded();
    // Araçlar'ın her çıktısı aynı süzgeçten (29 Ekim 2026): kart, önerme, sözlü ve podcast metni.
    return { ok: true, data: studentOutputPayload(payload) };
  } catch {
    // Kesilen istek (yeniden dene, zaman sınırı, sayfadan çıkış) bağlantı hatası değildir: çağıran `isCurrent` ile atar.
    if (options.signal?.aborted) return { ok: false, error: "aborted" };
    return { ok: false, error: "Bağlantı hatası." };
  }
}

const entryScreens = {
  flash: 89, quiz: 78, tf: 79, podcast: 83, sozlu: 80, yazili: 81, anlat: 82,
} as const satisfies Record<StudioToolId, StudioScreenId>;

export function StudioFrame({
  tool,
  screen,
  kicker,
  children,
}: {
  tool: StudioToolId;
  screen?: StudioScreenId;
  kicker: string;
  children: ReactNode;
}) {
  const isPlus = Boolean(useStudentShellAccount()?.isPremium);

  return (
    <div {...studioScreen(screen ?? entryScreens[tool])} className={cn("ls-studio", `ls-studio--${tool}`, isPlus && "ls-studio--plus")}>
      <div className="ls-studio-ambient" aria-hidden />
      <header className="ls-studio-bar">
        {/* 8 Kasım 2026: stüdyolar "Çalışma Stüdyosu" sekmesinde; geri oraya döner (önce "Sor" ana ekrana gidiyordu). */}
        <Link href="/araclar" className="ls-back">
          <ArrowLeft className="h-4 w-4" aria-hidden />
          Çalışma Stüdyosu
        </Link>
        <p className="ls-studio-kicker">{kicker}</p>
      </header>
      <div className="ls-studio-body">{children}</div>
    </div>
  );
}

/**
 * Stüdyoların açılışı.
 *
 * Eskiden tek satırlık bir formdu: "Konu" yazan boş bir kutu ve bir düğme. O
 * kutu ne yazacağını bilmeyen öğrenciyi orada bırakıyordu — stüdyoya girip
 * hiçbir şey yazmadan çıkmak en kolay yoldu.
 *
 * Şimdi öğretmen soruyu soruyor ve üç somut örnek veriyor. Örneğe dokunmak konuyu kutuya yazar ve düğmeye
 * odaklanır; üretim düğmeyle başlar (30 Ekim 2026, canlı tur: dokunuş anında başlatınca öğrenci sayıyı ya da
 * belgeyi seçmeden hak harcıyordu). `onSubmit` sözleşmesi değişmedi, o yüzden altı stüdyo da tek yerden dönüştü.
 */
export function StudioEntry({
  tool,
  title,
  placeholder,
  submitLabel,
  initialTopic = "",
  suggestions,
  setup,
  belowHero,
  onSubmit,
  onTopicChange,
}: {
  tool: StudioToolId;
  title: string;
  placeholder: string;
  submitLabel: string;
  creditCost: number | null;
  initialTopic?: string;
  /** Belge seçiliyse belgenin kendi konuları (19 Ekim 2026); yoksa aracın örnekleri. */
  suggestions?: string[];
  /** Kaynak, sayı, süre seçimi: sorunun üstünde. */
  setup?: ReactNode;
  /** Başlığın hemen altında küçük ek (ör. podcast'te "Örnek bölümü dinle"). */
  belowHero?: ReactNode;
  onSubmit: (topic: string) => void;
  onTopicChange?: (topic: string) => void;
}) {
  const intro = STUDIO_INTRO[tool];
  const chips = suggestions?.length ? suggestions : intro.suggestions;
  const [draft, setDraft] = useState(initialTopic);
  const submitRef = useRef<HTMLButtonElement>(null);

  function start(topic: string) {
    const clean = topic.trim();
    if (clean.length < 3) return;
    onSubmit(clean);
  }

  function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    start(draft);
  }

  return (
    <div className="ls-chat">
      <h1 className="sr-only">{title}</h1>

      <StudioHero tool={tool} />

      {belowHero}

      {!onTopicChange && setup}

      <div className="ls-msg">
        <span className="ls-msg-mark" aria-hidden>
          <CortexMark size={20} />
        </span>
        <p className="ls-msg-body">{intro.greeting}</p>
      </div>

      <div className="ls-chips" role="group" aria-label="Örnek konular">
        {chips.map((suggestion) => (
          <button
            key={suggestion}
            type="button"
            className={cn("ls-chip", draft.trim() === suggestion && "is-on")}
            aria-pressed={draft.trim() === suggestion}
            onClick={() => {
              setDraft(suggestion);
              onTopicChange?.(suggestion);
              submitRef.current?.focus();
            }}
          >
            {suggestion}
          </button>
        ))}
      </div>

      {/* Keep the changing recommendation beside its confirmation. */}
      {onTopicChange && setup}
      <form className="ls-chat-form" onSubmit={handleSubmit}>
        <label className="sr-only" htmlFor="studio-topic">
          Konu
        </label>
        <input
          id="studio-topic"
          name="topic"
          className="ls-field"
          placeholder={placeholder}
          value={draft}
          onChange={(event) => { setDraft(event.target.value); onTopicChange?.(event.target.value); }}
          minLength={3}
          autoComplete="off"
        />
        <button
          ref={submitRef}
          type="submit"
          className="ls-cta"
          disabled={draft.trim().length < 3}
        >
          {submitLabel}
          {/* K2 (bayrak ui.v2.kullanim): pahalı işte küçük kredi etiketi. */}
          <CreditTag feature={STUDIO_TAG_FEATURE[tool]} />
        </button>
      </form>

    </div>
  );
}

export function StudioLoading({ title, lead }: { title: string; lead: string }) {
  return (
    <div className="ls-loading" role="status" aria-live="polite">
      <div className="ls-loading-ring" aria-hidden />
      <h2 className="ls-loading-title">{title}</h2>
      <p className="ls-entry-lead">{lead}</p>
    </div>
  );
}

export function StudioProgress({
  index,
  total,
}: {
  index: number;
  total: number;
}) {
  return (
    <div className="ls-play-head">
      <div className="ls-progress" aria-hidden>
        {Array.from({ length: total }, (_, i) => (
          <i
            key={i}
            className={cn(i === index && "is-on", i < index && "is-done")}
          />
        ))}
      </div>
      <span className="ls-count">
        {index + 1} / {total}
      </span>
    </div>
  );
}

export function StudioResults({
  tool,
  topic,
  scoreLabel,
  title,
  lead,
  onAgain,
  onNew,
  reviewHref,
  children,
  regenerate = null,
  previousSets = [],
}: {
  tool: StudioToolId;
  topic: string;
  scoreLabel?: string;
  title: string;
  lead: string;
  onAgain: () => void;
  onNew: () => void;
  /** Soru soru inceleme sayfası (yazılı deneme); verilirse ilk düğme o olur. */
  reviewHref?: string;
  /** Sonucun altında, düğmelerden önce: kaçırılanların listesi gibi. */
  children?: ReactNode;
  /** "Yeni Sorularla Üret · X Kredi" (3 Aralık 2026, Merkezi Kredi kural D): aynı ayarla yeni set; eski set silinmez. */
  regenerate?: { label: string; onClick: () => void } | null;
  /** "Önceki setler": bu oturumda üretilen eski setler, her biri 0 Kredi ile yeniden açılır. */
  previousSets?: { id: string; label: string; onOpen: () => void }[];
}) {
  const next = STUDIO_NEXT[tool];
  // P9 (ui.v2.studyoTek): şerit logolu kart ve "Paylaş". Kapalıyken ilk çizim ve DOM bugünkü gibi.
  const resultsRef = useRef<HTMLDivElement>(null);
  const tek = useInUiScope(resultsRef, "studyoTek");
  // Sonuç ekranı açılınca bir kez (5 Aralık 2026: ses herkese, Ayarlar'dan kapatılır; önce yalnız Plus'taydı).
  useEffect(() => {
    feedback("complete");
  }, []);

  return (
    <div className="ls-results" ref={resultsRef}>
      {scoreLabel ? <div className="ls-score">{scoreLabel}</div> : null}
      <h2>{title}</h2>
      <p>{lead}</p>
      {children}
      <div className="ls-actions">
        {reviewHref ? (
          <Link href={reviewHref} className="ls-cta">
            Cevaplarını incele
          </Link>
        ) : null}
        <button type="button" className={reviewHref ? "ls-ghost" : "ls-cta"} onClick={onAgain}>
          {reopenLabel("Tekrar dene")}
        </button>
        {regenerate ? (
          <button type="button" className="ls-ghost" data-testid="studio-regenerate" onClick={regenerate.onClick}>
            {regenerate.label}
          </button>
        ) : null}
        <button type="button" className="ls-ghost" onClick={onNew}>
          Yeni konu
        </button>
        <button
          type="button"
          className="ls-ghost"
          onClick={() =>
            tek
              ? void downloadStudioCardV2({ tool, topic, title, scoreLabel })
              : downloadStudioCard({ tool, topic, title, scoreLabel })
          }
        >
          Kartı indir
        </button>
        {tek ? (
          <button
            type="button"
            className="ls-ghost"
            data-studio-share
            onClick={() => void shareStudioCard({ tool, topic, title, scoreLabel })}
          >
            Paylaş
          </button>
        ) : null}
      </div>
      {previousSets.length ? <StudioPreviousSets sets={previousSets} /> : null}
      {topic.trim().length >= 3 ? (
        <div className="ls-next">
          <p className="ls-next-label">Sıradaki sahne</p>
          <div className="ls-next-row">
            {next.map((item) => (
              <Link
                key={item.id}
                href={studioHref(item.href, topic)}
                className={cn("ls-next-card", `ls-next-card--${item.id}`)}
              >
                {item.label}
              </Link>
            ))}
          </div>
        </div>
      ) : null}
    </div>
  );
}

/** "Önceki setler" (kural D): bu oturumun eski setleri; dokununca bellekten açılır, istek ve kredi yok. */
export function StudioPreviousSets({ sets }: { sets: { id: string; label: string; onOpen: () => void }[] }) {
  return (
    <div className="ls-previous-sets" role="group" aria-label={PREVIOUS_SETS_TITLE} data-testid="studio-previous-sets">
      <p className="ls-next-label">{PREVIOUS_SETS_TITLE}</p>
      <p className="ls-credit">{PREVIOUS_SETS_NOTE}</p>
      <div className="ls-actions">
        {sets.map((set) => (
          <button key={set.id} type="button" className="ls-ghost" onClick={set.onOpen}>
            {set.label}
          </button>
        ))}
      </div>
    </div>
  );
}

/** "Açıldı · 0 Kredi" (kural D): aynı set yeniden açıldı; üretim ve kredi yok. */
export function StudioReopenedBadge() {
  return (
    <p className="ls-reopened-badge" data-testid="studio-reopened-badge">
      {REOPENED_BADGE}
    </p>
  );
}

export function StudioPaywall({
  open,
  onOpenChange,
  returnPath,
  action,
  actionLabel,
  meter,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  returnPath: string;
  /** Ücretsiz hesapta açılmayan iş (sözlü, yazılı deneme): kapı "doldu" demez, geri sayım göstermez. */
  action?: ActionCode;
  actionLabel?: string;
  /**
   * Ücretsiz hesabın sayacı (24 Ekim 2026). İş kodu verilmezse ders sayacı: Stüdyo'daki test, kartlar ve
   * doğru/yanlış. 11 Kasım 2026 akşamından beri bu sayaçta hak yok (ücretsiz hesap = tek ders): kapı "doldu"
   * demez, üretimin Plus'ta olduğunu söyler. "Anlatarak öğren" mesaj hakkından.
   */
  meter?: FreeMeter;
}) {
  const account = useStudentShellAccount();
  const gateMeter = meter ?? (action ? undefined : "lesson");
  const free = account ? !account.isPremium : false;
  return (
    <CreditGate
      open={open}
      onOpenChange={onOpenChange}
      message={free && gateMeter ? freeLimitReachedLine(gateMeter) : "Bu stüdyo için kullanım hakkın yetmiyor."}
      action={action}
      actionLabel={actionLabel ?? (gateMeter === "lesson" ? STUDIO_GENERATION_NAME : undefined)}
      meter={gateMeter}
      returnPath={returnPath}
    />
  );
}

/** Stüdyo id'si (sayfa) → Çalışma Stüdyosu kartı: aynı ad, renk ve 3B simge. */
const STUDIO_CARD: Record<StudioToolId, string> = {
  quiz: "quiz",
  tf: "dogru-yanlis",
  flash: "flashcard",
  podcast: "podcast",
  sozlu: "sozlu",
  yazili: "yazili",
  anlat: "anlat",
};

/**
 * Stüdyonun başı (8 Kasım 2026): kartıyla aynı renk ve 3B simge, görünür başlık ve tek cümle. Önceki CSS çizimi
 * ("ls-world") Konu Testi'nde altın kenarlı boş bir kutu gibi görünüyordu.
 */
export function StudioHero({ tool }: { tool: StudioToolId }) {
  const studio = STUDIOS.find((item) => item.id === STUDIO_CARD[tool]);
  if (!studio) return null;
  return (
    <div className="ls-hero" aria-hidden>
      <span className="ls-hero-art">
        <span className="ls-hero-plate" />
        <Icon3D name={studio.icon} size={72} />
      </span>
      <span className="ls-hero-text">
        <span className="ls-hero-title">{studio.title}</span>
        <span className="ls-hero-blurb">{studio.blurb}</span>
      </span>
    </div>
  );
}
