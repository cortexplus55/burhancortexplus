"use client";

/** Sonuç: yıldız, yazılı deneme sonucu, "+%X kazandın" ve etkinliğin sonuç ekranı. */
import { studioScreen } from "@/lib/studio-screen";
import { dedupePathLabels } from "@/lib/learning/path-labels";
import { MoreHorizontal, Swords } from "lucide-react";
import { ExamFinishButton } from "@/components/parity/exam-finish-button";
import { StarsCountUp } from "@/components/parity/stars-count-up";
import { ExamPodcastPlayer } from "@/components/parity/exam-podcast-player";
import { PodcastStatusSteps, reportPodcastReady, usePodcastServerStatus } from "@/components/parity/podcast-status-steps";
import { furtherPodcastStatus } from "@/lib/learning/podcast-status";
import { TopicGainCard } from "@/components/parity/topic-gain-card";
import { pathChangeLine } from "@/lib/learning/path-change";
import { reviewScheduledLine } from "@/lib/learning/review-copy";
import { ExamWrittenReview } from "@/components/parity/exam-written-review";
import { RichBody } from "@/components/parity/lesson-rich-text";
import { cn } from "@/lib/utils";
import { resultMood } from "@/lib/learning/result-mood";
import { unmeasuredResultLine } from "@/lib/learning/node-result";
import { measuredPct, UNMEASURED_NOTE } from "@/lib/learning/measured-score";
import { LessonRevisit } from "@/components/parity/lesson-revisit";
import { LessonRatingCard } from "@/components/parity/lesson-rating-card";
import { LevelSuggestCard } from "@/components/parity/level-suggest-card";
import { InstallAppCard } from "@/components/pwa/install-app-card";
import { repeatedCardsLine } from "@/lib/learning/flashcard-round";
import { replayLabel } from "@/lib/learning/feedback-copy";
import {
  FREE_RESTUDY_KINDS,
  RESTUDY_NEXT_LABEL,
  RESTUDY_RESULT_NOTE,
  RESTUDY_STEP_LABEL,
} from "@/lib/learning/free-restudy";
import { PREVIOUS_SETS_NOTE, PREVIOUS_SETS_TITLE, previousSetLine, regenerateLabel } from "@/lib/learning/regenerate-copy";
import { examPrepHomeHref, examPrepNodeHref, examPrepPreviousSetHref } from "@/lib/learning/exam-prep-hrefs";
import Link from "next/link";
import type { NodeLifecycle } from "./use-node-lifecycle";
import { EmojiIcon, EmojiLabel } from "@/components/ui/emoji-label";
import { ShareCardButton } from "@/components/share/share-card-button";
import { activityShareLabel } from "@/lib/share/share-card";

export function StarsEarned({ life }: { life: NodeLifecycle }) {
  const { stage, starsEarned } = life;
  return (
    <>
      {stage === "result" && starsEarned > 0 ? (
        // Sayarak yükselir (5 Aralık 2026, oyunlaştırma); durum sayaç bileşeninde, çizim bileşeni durum tutmaz.
        <StarsCountUp value={starsEarned} />
      ) : null}
    </>
  );
}

export function WrittenExamResult({ life }: { life: NodeLifecycle }) {
  const { signalStage, stage, setStage, setPayload, setIndex, setAnswers, setScore, writtenReview, setWrittenReview, nextHref, answersRef, isTimedExam } = life;
  return (
    <>
      {stage === "result" && isTimedExam && writtenReview ? (
        <ExamWrittenReview
          review={writtenReview}
          nextHref={nextHref}
          onRetry={() => {
            setWrittenReview(null);
            setIndex(0);
            setAnswers({});
            answersRef.current = {};
            setPayload({});
            setScore({ score: 0, total: 1, retried: 0 });
            setStage(signalStage);
          }}
        />
      ) : null}
    </>
  );
}

export function ResultScreen({ life }: { life: NodeLifecycle }) {
  const { prepId, kind, topicId, rewriteHref, beginRewrite, resumeEnabled, isOral, stage, setStage, payload, attemptId, setIndex, setAnswers, setCardOffer, setCardRepeat, cardSummary, setCardSummary, score, spentMinutes, oralGrade, nextHref, levelHint, topicGain, pathChange, reviewScheduled, gainOpen, setGainOpen, feedback, setFeedback, feedbackLoading, podcastLoading, setPodcastCheckOpen, lessonPodcast, setLessonPodcast, lessonPodcastStatusId, lessonPodcastAudioReady, setLessonPodcastAudioReady, isTimedExam, start, loadLessonPodcast, loadFeedback, structuredLesson, unscored, heroScore, heroTotal, mood } = life;
  // Ders sonu "Şimdi dinle" adımları (Faz 1-A §4.2): sunucu adımı + oynatıcının bildiği aşama; geri gitmez.
  const lessonPodcastServerStatus = usePodcastServerStatus(lessonPodcastStatusId, podcastLoading && !lessonPodcast);
  const lessonPodcastStage = furtherPodcastStatus(
    lessonPodcastServerStatus,
    lessonPodcastAudioReady ? "ready" : lessonPodcast ? "synthesizing_audio" : null,
  );
  const { rewritePending, regenerateHref, restudyNextHref, beginRegenerate, regeneratePending, nodeId } = life;
  // Merkezi Kredi kural D (3 Aralık 2026): yeni set düğmede kredisiyle; eski setler 0 Kredi ile açılır.
  const newSetLabel = regenerateLabel(kind);
  const previousSets = life.previousSets ?? [];
  // Faz 4: kayıtlı adım kayıttan, ücretsiz yeniden çözülür (sunucu kredi ayırmaz, model çağırmaz).
  const freeRestudy = FREE_RESTUDY_KINDS.has(kind) && kind !== "lesson";
  // Çözülen soru 0 (1 Aralık 2026): yüzde ve "x/y" yok; "Soru çözülmedi". Podcast'te satır yok (dinleme).
  const unmeasuredLine = unmeasuredResultLine(kind, score.total);
  const recap = payload.type === "lesson" && score.total > 0 && life.lessonRevisitItems?.length
    ? life.lessonRevisitItems : null;
  const planHref = examPrepHomeHref(prepId);
  // Yalnız etiket değişir. İlerleme adresi her zaman bitirme yanıtından gelir.
  const nextLesson = recap && life.readyLessonId && nextHref === examPrepNodeHref(prepId, life.readyLessonId);
  return (
    <>
      {stage === "result" && gainOpen && topicGain ? <TopicGainCard gain={topicGain} nextHref={nextHref} /> : null}

      {stage === "result" && !gainOpen && !isOral && !isTimedExam && payload.type !== "readiness" && payload.type !== "practice_empty" ? (
        <section
          {...studioScreen(payload.type === "lesson" ? 50 : payload.type === "podcast" ? 52 : 51)}
          className={cn(
            "cp-exam-node-result",
            `cp-exam-node-result--${unscored ? "done" : resultMood(heroScore, heroTotal).tone}`,
          )}
        >
          {payload.type === "podcast" ? (
            <span aria-hidden className="v2-gem v2-gem-4 exam-orbit" />
          ) : payload.type === "quiz" && !unscored && heroTotal > 0 && heroScore === heroTotal ? (
            <span aria-hidden className="v2-gem v2-gem-6 exam-orbit" />
          ) : null}
          {payload.type === "lesson" ? (
            <h1 className="cp-exam-result-title">Dersin tamamı bu kadar</h1>
          ) : null}
          {/* kıyas ürünü düzeni (30 Eylül 2026): büyük skor, emoji ve tek cümle,
              altında doğruluk ve süre satırları. */}
          {payload.type === "voice" ? (
            <>
              <p className="cp-lesson-kicker">Soru-cevap</p>
              <h1 className="cp-exam-result-title">Çalışmayı tamamladın.</h1>
              <p className="cp-result-mood">Sesli alıştırma doğruluk puanını değiştirmez.</p>
            </>
          ) : unmeasuredLine ? (
            <>
              <p className="cp-lesson-kicker">Doğru cevaplar</p>
              <p className="cp-result-unmeasured" data-testid="result-unmeasured">
                {unmeasuredLine}
              </p>
              <p className="cp-result-mood">{UNMEASURED_NOTE}</p>
            </>
          ) : unscored ? (
            <>
              <p className="cp-lesson-kicker">Podcast</p>
              <p className="cp-result-mood">
                <EmojiIcon emoji="🎧" /> Dinledin, konu kulağında.
              </p>
            </>
          ) : (
            <>
              <p className="cp-lesson-kicker">
                {payload.type === "cards" && cardSummary
                  ? "Bildiğin kartlar"
                  : payload.type === "podcast"
                    ? "Dinleme kontrolü"
                    : "Doğru cevaplar"}
              </p>
              <p
                className="cp-result-hero"
                aria-label={
                  payload.type === "cards" && cardSummary
                    ? `${heroTotal} karttan ${heroScore} biliniyor`
                    : `${heroTotal} sorudan ${heroScore} doğru`
                }
              >
                <strong>{heroScore}</strong>
                <span>/{heroTotal}</span>
              </p>
              <p className="cp-result-mood">
                <EmojiIcon emoji={resultMood(heroScore, heroTotal, mood).emoji} />{" "}
                {resultMood(heroScore, heroTotal, mood).text}
              </p>
            </>
          )}
          <dl className="cp-result-lines" aria-label="Oturum özeti">
            {payload.type !== "voice" && unmeasuredLine ? (
              <div>
                <dt>Doğruluk</dt>
                <dd>{unmeasuredLine}</dd>
              </div>
            ) : null}
            {unscored ? null : (
              <div>
                <dt>Doğruluk</dt>
                <dd>%{measuredPct(heroScore, heroTotal) ?? 0}</dd>
              </div>
            )}
            <div>
              <dt>Harcanan zaman</dt>
              <dd>
                {spentMinutes()} dk
              </dd>
            </div>
          </dl>
          {payload.type === "cards" && cardSummary && cardSummary.partial > 0 ? (
            <p className="text-sm text-[var(--cp-muted)]">
              {cardSummary.partial} kartta zorlandın; bunlar bilinen kart sayısına girmez.
            </p>
          ) : null}
          {payload.type === "cards" && cardSummary && repeatedCardsLine(cardSummary.repeated) ? (
            <p className="text-sm text-[var(--cp-muted)]">{repeatedCardsLine(cardSummary.repeated)}</p>
          ) : null}
          {score.retried > 0 ? (
            <p className="text-sm text-[var(--cp-muted)]">
              {score.retried === 1
                ? "1 soru ilk denemede yanlıştı. Tekrar ayrı durur ve bu sayıya eklenmez."
                : `${score.retried} soru ilk denemede yanlıştı. Tekrarlar ayrı durur ve bu sayıya eklenmez.`}
            </p>
          ) : null}
          {/* 29 Kasım 2026 (canlı denetim): eski cümle her sonuçta görünüyor ve doğru değildi (tekrarın yanlışı hâkimiyeti
              düşürüyordu). Artık yalnız serbest tekrarda ve kodun gerçekten yaptığını söyler. */}
          {unscored || (payload as { reviewed?: unknown }).reviewed !== true ? null : (
            <p className="text-sm text-[var(--cp-muted)]">{RESTUDY_RESULT_NOTE}</p>
          )}
          {oralGrade?.items?.some((item) => !item.correct && item.gap) ? (
            <ul className="mt-2 space-y-1 text-sm">
              {oralGrade.items
                .filter((item) => !item.correct && item.gap)
                .map((item) => (
                  <li key={item.index}>
                    <span className="text-[var(--cp-muted)]">Eksik: </span>
                    <RichBody text={item.gap ?? ""} inline />
                  </li>
                ))}
            </ul>
          ) : null}
          {recap ? (
            <LessonRevisit key={attemptId ?? "local"} items={recap} language={life.language} result
              planHref={!nextLesson && nextHref !== planHref && !restudyNextHref ? planHref : undefined}
              completed={attemptId && !life.reviewSaved ? { prepId, attemptId } : undefined} />
          ) : null}
          {resumeEnabled && (score.retried > 0 || (score.total > 0 && score.score < score.total)) ? (
            <div className="cp-exam-retry-card">
              <p className="cp-exam-debrief-label">Tekrar edilecekler</p>
              <p className="text-sm">
                <Link
                  href={`/deneme-sinavlari/${prepId}/tekrarlar`}
                  className="underline"
                >
                  Yanlışlar ve tekrarlar
                </Link>
                {" · "}
                <Link
                  href={`/deneme-sinavlari/${prepId}/degerlendirme`}
                  className="underline"
                >
                  Sınav öncesi değerlendirme
                </Link>
              </p>
            </div>
          ) : null}
          {/*
            Sadeleştirme (29 Kasım 2026, ürün sahibi): bitiş kartında altı düğme yarışıyordu (Sınavla bitir, Dersi
            tekrarla, Farklı anlat, Eğitmeninden geri bildirim, Şimdi dinle, Devam et). Şimdi tek baskın düğme
            ("Sıradaki adıma geç"), yanında "Dersi tekrarla" ve öbürleri "Diğer seçenekler"de. Hiçbir seçenek kalkmadı.
            Bu dosya durum tutmaz (oturum kuralı): açılır liste yerleşik `details`.
          */}
          <div className="cp-exam-node-actions cp-result-actions" data-testid="result-actions">
            {restudyNextHref ? (
              <a href={restudyNextHref} className="cp-exam-continue cp-exam-continue--primary">
                {RESTUDY_NEXT_LABEL}
              </a>
            ) : topicGain ? (
              // Konu hâkimiyeti arttıysa önce "+%X kazandın" kartı, sonra sıradaki adım (kıyas ürünü sırası).
              <button
                type="button"
                className="cp-exam-continue cp-exam-continue--primary"
                onClick={() => {
                  setGainOpen(true);
                  window.scrollTo({ top: 0 });
                }}
              >
                Devam et
              </button>
            ) : (
              <Link href={nextHref} className="cp-exam-continue cp-exam-continue--primary">
                {nextLesson ? "Sonraki ders" : recap && nextHref === planHref ? "Planıma dön"
                  : payload.type === "lesson" ? "Sıradaki adıma geç" : "Devam et"}
              </Link>
            )}
            <div className="cp-result-secondary">
              <button type="button" className="cp-exam-continue" onClick={() => {
                setStage("setup");
                setIndex(0);
                setAnswers({});
                setFeedback(null);
                setCardOffer(null);
                setCardRepeat(null);
                setCardSummary(null);
                setPodcastCheckOpen(false);
                // Ders aynı haliyle yeniden açılır (anında, kredisiz). Faz 4: test, doğru/yanlış, kart ve podcast da
                // kayıttan, karışık sırayla ve ücretsiz açılır; öbür etkinlikler yeniden kurulur.
                if (kind === "lesson") void start({ replay: true });
                else if (freeRestudy) void start({ review: true });
              }}>
                {freeRestudy ? RESTUDY_STEP_LABEL : replayLabel(kind)}
              </button>
              <details className="cp-result-more" data-testid="result-more">
                <summary className="cp-exam-continue">
                  <MoreHorizontal className="h-4 w-4" aria-hidden />
                  Diğer seçenekler
                </summary>
                <div className="cp-result-more-list" role="group" aria-label="Diğer seçenekler">
                  {restudyNextHref ? (
                    <Link href={nextHref} className="cp-result-more-item">
                      {payload.type === "lesson" ? "Sıradaki adıma geç" : "Devam et"}
                    </Link>
                  ) : null}
                  {payload.type === "lesson" ? (
                    // "Kendini test et" (30 Ekim 2026): dersin kendi konu testi.
                    <ExamFinishButton prepId={prepId} topicId={topicId} className="cp-result-more-item" label="Sınavla bitir (konu testi)" />
                  ) : null}
                  {kind === "lesson" ? (
                    <button type="button" className="cp-result-more-item" disabled={rewritePending} aria-busy={rewritePending} onClick={() => {
                      // İlk tık yerinde başlar (3 Kasım 2026): aynı rotaya router.push ekranı yeniden kurmuyordu (sonuç
                      // ekranı kalıyor, akış ikinci tıka kadar başlamıyordu). Bekleme ekranı + istek aynı tıkta.
                      setStage("setup");
                      setIndex(0);
                      setAnswers({});
                      setFeedback(null);
                      setCardOffer(null);
                      setCardRepeat(null);
                      setCardSummary(null);
                      setPodcastCheckOpen(false);
                      void beginRewrite(rewriteHref);
                    }}>
                      {rewritePending ? "Açılıyor…" : (newSetLabel ?? "Farklı anlat")}
                    </button>
                  ) : null}
                  {/* "Yeni Sorularla Üret · X Kredi" (3 Aralık 2026, kural D): yeni set yerinde istenir; eski set silinmez. */}
                  {kind !== "lesson" && regenerateHref && newSetLabel && beginRegenerate ? (
                    <button
                      type="button"
                      className="cp-result-more-item"
                      data-testid="result-regenerate"
                      disabled={regeneratePending}
                      aria-busy={regeneratePending}
                      onClick={() => {
                        setStage("setup");
                        setIndex(0);
                        setAnswers({});
                        setFeedback(null);
                        setCardOffer(null);
                        setCardRepeat(null);
                        setCardSummary(null);
                        setPodcastCheckOpen(false);
                        void beginRegenerate(regenerateHref);
                      }}
                    >
                      {regeneratePending ? "Hazırlanıyor…" : newSetLabel}
                    </button>
                  ) : null}
                  {previousSets.length ? (
                    <div className="cp-result-sets" role="group" aria-label={PREVIOUS_SETS_TITLE} data-testid="result-previous-sets">
                      <p className="cp-result-sets-title">{PREVIOUS_SETS_TITLE}</p>
                      <p className="cp-result-sets-note">{PREVIOUS_SETS_NOTE}</p>
                      {previousSets.map((set, index) => (
                        <a key={set.id} href={examPrepPreviousSetHref(prepId, nodeId, set.id)} className="cp-result-more-item">
                          {previousSetLine(set, index)}
                        </a>
                      ))}
                    </div>
                  ) : null}
                  {/* Podcast'te eğitmen notu yok: geri bildirim yalnız test ve doğru/yanlış cevaplarını okuyor
                      (dinleme kontrolü cevaplansa da). */}
                  {unscored || kind === "podcast" ? null : (
                    <button
                      type="button"
                      className="cp-result-more-item"
                      disabled={feedbackLoading}
                      onClick={() => void loadFeedback()}
                    >
                      {feedbackLoading ? "Yazıyor…" : "Eğitmeninden geri bildirim"}
                    </button>
                  )}
                  {/* Sesli tekrar dersin devamı: aynı bölümler, aynı örnek, kulakla bir kez daha. */}
                  {kind === "lesson" && topicId && !lessonPodcast ? (
                    <button
                      type="button"
                      className="cp-result-more-item"
                      disabled={podcastLoading}
                      onClick={() => void loadLessonPodcast()}
                    >
                      {podcastLoading ? "Hazırlanıyor…" : "Şimdi dinle (sesli tekrar)"}
                    </button>
                  ) : null}
                  {/* Paylaşım kartı (L-3, 11 Aralık 2026): ölçülen ve en az bir doğrusu olan sonuçta; puansız etkinlikte yok. */}
                  {unscored || unmeasuredLine ? null : (
                    <ShareCardButton
                      card={{
                        kind: "activity",
                        activity: activityShareLabel(kind),
                        correct: heroScore,
                        total: heroTotal,
                        topic: life.topicLabel,
                      }}
                      label="Sonucunu paylaş"
                      className="cp-result-more-item"
                    />
                  )}
                  {/* kıyas ürünü her dersin sonunda "arkadaşına meydan oku" diyor (1 Ekim 2026). */}
                  <Link href={`/deneme-sinavlari/${prepId}/duello`} className="cp-result-more-item">
                    <Swords className="h-4 w-4 shrink-0" aria-hidden />
                    Arkadaşına meydan oku (düello)
                  </Link>
                </div>
              </details>
            </div>
          </div>
          {/* Uzun üretimde ne olduğunu söyle (30 Ekim 2026, Paket I #9): konunun podcast'i hazırsa anında gelir.
              19 Kasım 2026 (Faz 1-A §4.2): sunucudaki gerçek adım (sıraya alındı → senaryo → ses → hazır). */}
          {(podcastLoading && !lessonPodcast) || (lessonPodcast && !lessonPodcastAudioReady) ? (
            <PodcastStatusSteps
              compact
              status={lessonPodcastStage}
              note={
                lessonPodcast
                  ? null
                  : "Sesli tekrar konunun sayfalarından yazılıyor ve seslendiriliyor; ilk kez hazırlanıyorsa bir iki dakika sürebilir."
              }
            />
          ) : null}
          {lessonPodcast ? (
            <ExamPodcastPlayer
              title={lessonPodcast.title}
              chapters={lessonPodcast.chapters}
              embed
              onAudioReady={() => {
                setLessonPodcastAudioReady(true);
                reportPodcastReady(lessonPodcastStatusId);
              }}
              onClose={() => setLessonPodcast(null)}
              onFinish={() => setLessonPodcast(null)}
            />
          ) : null}
          {feedback ? (
            <article className="cp-exam-debrief">
              <p className="cp-lesson-kicker">Eğitmen notu</p>
              <h2><EmojiLabel text={feedback.headline} /></h2>
              <p>{feedback.note}</p>
              {feedback.gaps.length ? (
                <>
                  <p className="cp-exam-debrief-label">Zayıf noktalar</p>
                  <ul>
                    {feedback.gaps.map((item) => (
                      <li key={item}>{item}</li>
                    ))}
                  </ul>
                </>
              ) : null}
              {feedback.nextFocus.length ? (
                <>
                  <p className="cp-exam-debrief-label">Bundan sonra</p>
                  <ul>
                    {feedback.nextFocus.map((item) => (
                      <li key={item}>{item}</li>
                    ))}
                  </ul>
                </>
              ) : null}
            </article>
          ) : null}
          {payload.type === "lesson" ? (
            structuredLesson?.nextFocus?.length ? (
              <>
                <p className="cp-exam-debrief-label">
                  Sıradaki adım
                  {dedupePathLabels(structuredLesson.nextFocus).prefix ? ` · ${dedupePathLabels(structuredLesson.nextFocus).prefix}` : ""}
                </p>
                <ul>
                  {dedupePathLabels(structuredLesson.nextFocus).items.map((item) => (
                    <li key={item}>{item}</li>
                  ))}
                </ul>
              </>
            ) : (
              <p className="text-sm text-[var(--cp-muted)]">Sıradaki adım, hazırlığın bir sonraki çalışmasıdır.</p>
            )
          ) : null}
          {pathChange ? (
            <p className="cp-path-change" role="status">
              {pathChangeLine(pathChange)}
            </p>
          ) : null}
          {reviewScheduledLine(reviewScheduled, kind) ? (
            <p className="cp-path-change" role="status">
              {reviewScheduledLine(reviewScheduled, kind)}
            </p>
          ) : null}
          {levelHint ? <LevelSuggestCard prepId={prepId} hint={levelHint} /> : null}
          {attemptId ? <LessonRatingCard attemptId={attemptId} kind={kind} /> : null}
          {/* Ders bitti (20 Kasım 2026, Faz 8): telefonda "Ana Ekrana Ekle" kartı; kararı kart verir (30 günde bir). */}
          {payload.type === "lesson" ? <InstallAppCard milestone="lesson_completed" placement="inline" /> : null}
        </section>
      ) : null}
    </>
  );
}
