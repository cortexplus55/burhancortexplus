"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { BellRing, Camera, Check, FileUp, ImagePlus, LibraryBig, MailCheck, MessageCircle, Mic } from "lucide-react";
import { toast } from "sonner";
import { isNativeApp, triggerHaptic } from "@/lib/platform/native";
import {
  CAMERA_PERMISSION_MESSAGE,
  CAMERA_UNAVAILABLE_MESSAGE,
  takeNativePhoto,
} from "@/lib/platform/native-camera";
import { syncFirstRunAfterLogin } from "@/lib/platform/first-run-sync";
import { clearFirstRunStart, readFirstRunStart } from "@/lib/platform/first-run-storage";
import {
  START_COPY,
  VERIFY_ACTIONS,
  VERIFY_POLL_MS,
  startBelongsToAccount,
  verifyCopy,
  type FirstRunStart,
} from "@/lib/platform/first-run-start";
import { LEVEL_GROUPS, levelGroup, preselectLevel, type LevelGroupId } from "@/lib/platform/native-onboarding";
import { pushPermissionState, requestPushPermission, type PushPermission } from "@/lib/platform/native-push";
import {
  GUEST_DOCUMENT_NEXT,
  GUEST_HANDOFF_MAX_FILES,
  holdGuestDocuments,
  pickGuestFiles,
} from "@/lib/documents/guest-handoff";
import { DOCUMENT_UPLOAD_ACCEPT } from "@/lib/documents/upload-accept";
import { firstStepPlan } from "@/lib/student/first-step";

/**
 * Mobil uygulamanın ilk açılışı (26 Kasım 2026, Aşama 1). Yalnız uygulamada, cihaz başına bir kez; web'de hiç çizilmez.
 *
 * 1. Seviye ve sınav: dört grup, sonra kesin seçim; profildeki sınıf ve hedefe yazılır (`/api/app/onboarding`).
 *    Kayıtta seçilmişse ön seçili gelir, öğrenci tek dokunuşla geçer.
 * 2. İlk adım: notunun fotoğrafını çek (telefonun kamerası, en çok 10 sayfa, galeriden de eklenir) ya da öğretmene sor
 *    (teacher.v2 açıksa "Canlı sesli öğretmene sor"). Fotoğraflar sunucuya burada gitmez: tarayıcıda bekler ve kurulumun
 *    materyal adımında bildiğimiz yükleme hattına girer (sayfa tepsisi, 1600 px küçültme, fotoğraf seti).
 * 3. Bildirim izni: önce değeri anlatılır, sonra sistem izni. "Şimdi değil" ile geçilir.
 *
 * İlk açılış akışında "İlk adım" seçildiyse (10 Aralık 2026; `first-run-start.ts`) seviye ve ilk adım sorulmaz (ikisi de
 * akışta ve kayıtta verildi): açılış o işi başlatır. Hesap doğrulanmadıysa (25 Kredi Hediye doğrulamada tanımlanır)
 * önce doğrulama istenir, doğrulanınca iş kendiliğinden başlar: fotoğrafta kamera açılır, hazır müfredatta kurulum
 * açılır, dosyada seçici tek dokunuşla açılır. "Sonra" denirse seçim bekler, sonraki açılışta yeniden sorulur.
 */

export const NATIVE_ONBOARDING_KEY = "cp.native.onboarding.v1";

type Intent = "photos" | "teacher" | "curriculum" | null;
/** 0 seviye · 1 ilk adım · 2 bildirim · 3 ilk açılışta seçilen ilk adım (doğrulama ve başlatma). */
type Step = 0 | 1 | 2 | 3;

async function onboardingDone(): Promise<boolean> {
  try {
    const { Preferences } = await import("@capacitor/preferences");
    return (await Preferences.get({ key: NATIVE_ONBOARDING_KEY })).value === "1";
  } catch {
    return true;
  }
}

async function markOnboardingDone(): Promise<void> {
  try {
    const { Preferences } = await import("@capacitor/preferences");
    await Preferences.set({ key: NATIVE_ONBOARDING_KEY, value: "1" });
  } catch {
    /* kaydedilemezse bir sonraki açılışta yeniden sorulur */
  }
}

/**
 * Öğrenci kabuğunda bir kez kurulur; yalnız uygulamada ve ilk açılışta açılır. Açılış bitmiş olsa da ilk açılış
 * akışında seçilen ilk adım hâlâ bekliyorsa (öğrenci "Sonra" dediyse) yalnız o adım açılır.
 */
export function NativeOnboardingGate({ suppressed = false }: { suppressed?: boolean }) {
  const [open, setOpen] = useState<{ startOnly: boolean } | null>(null);
  useEffect(() => {
    // İlk açılış akışında (kayıttan önce) seçilen akşam saati hatırlatma saatine yazılır; bir kez.
    void syncFirstRunAfterLogin();
  }, []);
  useEffect(() => {
    if (suppressed || !isNativeApp()) return;
    let active = true;
    void onboardingDone().then((done) => {
      if (!active) return;
      if (!done) setOpen({ startOnly: false });
      else if (readFirstRunStart()) setOpen({ startOnly: true });
    });
    return () => {
      active = false;
    };
  }, [suppressed]);
  if (!open) return null;
  return <NativeOnboarding startOnly={open.startOnly} onClose={() => setOpen(null)} />;
}

type Profile = {
  gradeLevel: string | null;
  learningGoal: string | null;
  firstName: string | null;
  voiceTutor: boolean;
  /** Hesap doğrulandı mı (Google ya da onaylı e-posta); yoksa ilk adım başlamaz. */
  verified?: boolean;
  createdAt?: string | null;
};

async function fetchProfile(): Promise<Profile | null> {
  try {
    const response = await fetch("/api/app/onboarding", { credentials: "same-origin", cache: "no-store" });
    return response.ok ? ((await response.json()) as Profile) : null;
  } catch {
    return null;
  }
}

export function NativeOnboarding({ onClose, startOnly = false }: { onClose: () => void; startOnly?: boolean }) {
  const router = useRouter();
  // Açılış yalnız istemcide ve gerektiğinde takılır: depo ilk çizimde okunabilir.
  const [start, setStart] = useState<FirstRunStart | null>(() => readFirstRunStart());
  const [step, setStep] = useState<Step>(() => (start ? 3 : 0));
  const [profile, setProfile] = useState<Profile | null>(null);
  const [groupId, setGroupId] = useState<LevelGroupId | null>(null);
  const [choiceId, setChoiceId] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [saveError, setSaveError] = useState(false);
  const [intent, setIntent] = useState<Intent>(null);
  const [photos, setPhotos] = useState<File[]>([]);
  const [permission, setPermission] = useState<PushPermission>("prompt");
  const [finishing, setFinishing] = useState(false);
  const [checking, setChecking] = useState(false);
  const [sending, setSending] = useState(false);
  const [verifyNote, setVerifyNote] = useState("");
  const galleryRef = useRef<HTMLInputElement>(null);
  const fileRef = useRef<HTMLInputElement>(null);
  const headingRef = useRef<HTMLHeadingElement>(null);
  const autoStarted = useRef(false);
  const wasVerified = useRef<boolean | null>(null);

  useEffect(() => {
    let active = true;
    void fetchProfile().then((data) => {
      if (!active || !data) return;
      setProfile(data);
      wasVerified.current = data.verified === true;
      const preset = preselectLevel(data.gradeLevel, data.learningGoal);
      if (preset) {
        setGroupId(preset.groupId);
        setChoiceId(preset.choiceId);
      }
    });
    void pushPermissionState().then((state) => {
      if (active) setPermission(state);
    });
    return () => {
      active = false;
    };
  }, []);

  // İlk adım yalnız seçimden sonra açılmış hesaba uygulanır; var olan hesabıyla giren başkası görmez.
  useEffect(() => {
    if (!start || !profile) return;
    if (startBelongsToAccount(start, profile.createdAt)) return;
    clearFirstRunStart();
    setStart(null);
    if (startOnly) onClose();
    else setStep(0);
  }, [start, profile, startOnly, onClose]);

  /** Doğrulamaya yeniden bakar; doğrulandıysa oturum belirteci tazelenir (doğrulama şeridi de kalkar). */
  const recheck = useCallback(async (silent: boolean) => {
    if (!silent) {
      setChecking(true);
      setVerifyNote("");
    }
    const data = await fetchProfile();
    if (!silent) setChecking(false);
    if (!data) return;
    setProfile(data);
    if (data.verified && wasVerified.current === false) {
      wasVerified.current = true;
      void triggerHaptic("success");
      void import("@/lib/supabase/client")
        .then(({ createClient }) => createClient().auth.refreshSession())
        .catch(() => undefined);
    } else if (!data.verified && !silent) {
      setVerifyNote(VERIFY_ACTIONS.stillUnverified);
    }
  }, []);

  const verified = profile?.verified === true;
  const waitingVerify = step === 3 && profile !== null && !verified;

  // Doğrulanmamışken ekran görünürken ara ara ve uygulamaya dönülünce yeniden bakılır.
  useEffect(() => {
    if (!waitingVerify) return;
    const look = () => {
      if (document.visibilityState === "visible") void recheck(true);
    };
    const timer = window.setInterval(look, VERIFY_POLL_MS);
    document.addEventListener("visibilitychange", look);
    window.addEventListener("focus", look);
    return () => {
      window.clearInterval(timer);
      document.removeEventListener("visibilitychange", look);
      window.removeEventListener("focus", look);
    };
  }, [waitingVerify, recheck]);

  useEffect(() => {
    headingRef.current?.focus();
  }, [step]);

  const group = levelGroup(groupId);

  function pickGroup(id: LevelGroupId) {
    void triggerHaptic("selection");
    setGroupId(id);
    const next = levelGroup(id);
    setChoiceId(next && next.choices.length === 1 ? next.choices[0].id : null);
    setSaveError(false);
  }

  async function saveLevel() {
    if (!groupId || !choiceId) return;
    setSaving(true);
    setSaveError(false);
    try {
      const response = await fetch("/api/app/onboarding", {
        method: "POST",
        credentials: "same-origin",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ group: groupId, choice: choiceId }),
      });
      if (!response.ok) throw new Error(String(response.status));
      void triggerHaptic("light");
      setStep(1);
    } catch {
      setSaveError(true);
    } finally {
      setSaving(false);
    }
  }

  /** Seçilen dosyalar (fotoğraf ya da belge) cihazda bekler; kabul edilenleri döner. */
  function addPhotos(files: File[], unit: "sayfa" | "dosya" = "sayfa"): File[] {
    const room = GUEST_HANDOFF_MAX_FILES - photos.length;
    if (room <= 0) {
      toast.message(`Burada en çok ${GUEST_HANDOFF_MAX_FILES} ${unit}; kalanını kurulumda eklersin.`);
      return [];
    }
    const { accepted, problems } = pickGuestFiles(files.slice(0, room));
    if (problems.length) toast.message(problems[0]);
    if (!accepted.length) return [];
    setPhotos((current) => [...current, ...accepted]);
    setIntent("photos");
    void triggerHaptic("success");
    return accepted;
  }

  /** `quiet`: kendiliğinden açılan kamera; açılamazsa uyarı yok, düğme yerinde kalır. */
  async function shoot(quiet = false) {
    const result = await takeNativePhoto();
    if ("file" in result) addPhotos([result.file]);
    else if ("error" in result && !(quiet && result.error === "unavailable")) {
      toast.error(result.error === "permission" ? CAMERA_PERMISSION_MESSAGE : CAMERA_UNAVAILABLE_MESSAGE);
    }
  }

  function chooseTeacher() {
    void triggerHaptic("selection");
    setIntent("teacher");
  }

  async function finish(allowPush: boolean, chosen: Intent = intent, held: File[] = photos) {
    setFinishing(true);
    if (allowPush) {
      const granted = await requestPushPermission();
      setPermission(granted ? "granted" : "denied");
    }
    await markOnboardingDone();
    void triggerHaptic("success");
    if (chosen === "photos" && held.length) {
      clearFirstRunStart();
      await holdGuestDocuments(held);
      onClose();
      router.push(GUEST_DOCUMENT_NEXT);
      return;
    }
    if (chosen === "curriculum") {
      clearFirstRunStart();
      onClose();
      router.push(firstStepPlan({ gradeLevel: profile?.gradeLevel, goalText: profile?.learningGoal }).curriculumHref);
      return;
    }
    onClose();
    if (chosen === "teacher") router.push("/ogretmen");
  }

  /** İlk açılışta seçilen işi başlatır: bildirim izni sorulmadıysa önce o, sonra iş. */
  function proceed(chosen: Intent, held: File[] = photos) {
    void triggerHaptic("light");
    setIntent(chosen);
    if (!startOnly && permission !== "granted") setStep(2);
    else void finish(false, chosen, held);
  }

  /** "Sonra": seçim bekler; sonraki açılışta yalnız bu adım yeniden açılır. */
  async function later() {
    await markOnboardingDone();
    onClose();
  }

  async function resendVerification() {
    if (sending) return;
    setSending(true);
    try {
      const response = await fetch("/api/auth/eposta-dogrula/gonder", { method: "POST", credentials: "same-origin" });
      const body = (await response.json().catch(() => ({}))) as { error?: string; verified?: boolean };
      if (body.verified) {
        await recheck(false);
        return;
      }
      if (!response.ok) {
        toast.error(response.status === 429 ? "Az önce gönderdik; birkaç dakika sonra tekrar dene." : body.error ?? "Gönderilemedi.");
        return;
      }
      toast.success("Doğrulama bağlantısını e-postana gönderdik. Gereksiz klasörüne de bak.");
    } finally {
      setSending(false);
    }
  }

  // Doğrulanmış hesapta seçilen iş kendiliğinden başlar: kamera açılır ya da hazır müfredat kurulumu açılır.
  // Dosya seçici dokunuşsuz açılmaz (tarayıcı kuralı): o seçenek tek düğmeyle bekler.
  useEffect(() => {
    if (step !== 3 || !start || !verified || autoStarted.current) return;
    if (!startBelongsToAccount(start, profile?.createdAt)) return;
    autoStarted.current = true;
    if (start.source === "foto") void shoot(true);
    else if (start.source === "hazir") proceed("curriculum");
    // shoot ve proceed her çizimde yeniden kurulur; tetik yalnız doğrulama anı.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [step, start, verified, profile?.createdAt]);

  const voice = profile?.voiceTutor === true;
  const greeting = profile?.firstName ? `Hoş geldin ${profile.firstName}!` : "Hoş geldin!";
  const flowSteps: Step[] = start ? (startOnly ? [3] : [3, 2]) : [0, 1, 2];
  const flowIndex = Math.max(0, flowSteps.indexOf(step));
  const startCopy = start ? START_COPY[start.source] : null;
  const verify = start ? verifyCopy(start.source) : null;

  return (
    <div className="cx-nob" role="dialog" aria-modal="true" aria-labelledby="cx-nob-title" data-native-onboarding>
      <div className="cx-nob-sheet">
        {flowSteps.length > 1 ? (
          <div className="cx-nob-progress" aria-label={`Adım ${flowIndex + 1} / ${flowSteps.length}`}>
            {flowSteps.map((item, index) => (
              <span key={item} className={index <= flowIndex ? "is-done" : undefined} />
            ))}
          </div>
        ) : null}

        {step === 0 ? (
          <section className="cx-nob-step">
            <p className="cx-nob-eyebrow">{greeting}</p>
            <h2 id="cx-nob-title" ref={headingRef} tabIndex={-1} className="cx-nob-title">
              Hangi sınava hazırlanıyorsun?
            </h2>
            <p className="cx-nob-lead">Öğretmenin anlatımını ve soruların zorluğunu buna göre ayarlarız.</p>
            <div className="cx-nob-groups" role="radiogroup" aria-label="Seviye">
              {LEVEL_GROUPS.map((item) => (
                <button
                  key={item.id}
                  type="button"
                  role="radio"
                  aria-checked={groupId === item.id}
                  className={groupId === item.id ? "cx-nob-card is-selected" : "cx-nob-card"}
                  onClick={() => pickGroup(item.id)}
                >
                  <span className="cx-nob-card-title">{item.title}</span>
                  <span className="cx-nob-card-hint">{item.hint}</span>
                </button>
              ))}
            </div>
            {group && group.choices.length > 1 ? (
              <div className="cx-nob-chips" role="radiogroup" aria-label={`${group.title}: seçim`}>
                {group.choices.map((choice) => (
                  <button
                    key={choice.id}
                    type="button"
                    role="radio"
                    aria-checked={choiceId === choice.id}
                    className={choiceId === choice.id ? "cx-nob-chip is-selected" : "cx-nob-chip"}
                    onClick={() => {
                      void triggerHaptic("selection");
                      setChoiceId(choice.id);
                      setSaveError(false);
                    }}
                  >
                    {choice.label}
                  </button>
                ))}
              </div>
            ) : null}
            {saveError ? (
              <p className="cx-nob-error" role="alert">
                Seçimin kaydedilemedi. Bağlantını kontrol edip yeniden dene.
              </p>
            ) : null}
            <div className="cx-nob-actions">
              <button
                type="button"
                className="cx-nob-primary"
                disabled={!groupId || !choiceId || saving}
                onClick={() => void saveLevel()}
              >
                {saving ? "Kaydediliyor…" : "Devam et"}
              </button>
            </div>
          </section>
        ) : null}

        {step === 1 ? (
          <section className="cx-nob-step">
            <h2 id="cx-nob-title" ref={headingRef} tabIndex={-1} className="cx-nob-title">
              İlk adımı şimdi at
            </h2>
            <p className="cx-nob-lead">Notundan çalışma yolu kuralım ya da takıldığın soruyu hemen sor.</p>
            <div className="cx-nob-options">
              <div className={intent === "photos" ? "cx-nob-option is-selected" : "cx-nob-option"}>
                <button type="button" className="cx-nob-option-main" onClick={() => void shoot()}>
                  <Camera className="cx-nob-option-icon" aria-hidden />
                  <span className="cx-nob-option-text">
                    <span className="cx-nob-card-title">Notunun fotoğrafını çek</span>
                    <span className="cx-nob-card-hint">
                      {photos.length
                        ? `${photos.length} sayfa hazır · bir sayfa daha çekmek için dokun`
                        : "Defter sayfalarını çek; yolunu notundan kuralım."}
                    </span>
                  </span>
                  {photos.length ? <Check className="cx-nob-option-check" aria-hidden /> : null}
                </button>
                <button type="button" className="cx-nob-option-extra" onClick={() => galleryRef.current?.click()}>
                  <ImagePlus className="h-4 w-4" aria-hidden />
                  Galeriden ekle
                </button>
                <input
                  ref={galleryRef}
                  type="file"
                  accept="image/*"
                  multiple
                  className="hidden"
                  onChange={(event) => {
                    const files = event.target.files ? [...event.target.files] : [];
                    event.target.value = "";
                    if (files.length) addPhotos(files);
                  }}
                />
              </div>
              <button
                type="button"
                className={intent === "teacher" ? "cx-nob-option cx-nob-option-main is-selected" : "cx-nob-option cx-nob-option-main"}
                aria-pressed={intent === "teacher"}
                onClick={chooseTeacher}
              >
                {voice ? <Mic className="cx-nob-option-icon" aria-hidden /> : <MessageCircle className="cx-nob-option-icon" aria-hidden />}
                <span className="cx-nob-option-text">
                  <span className="cx-nob-card-title">{voice ? "Canlı sesli öğretmene sor" : "Öğretmenine sor"}</span>
                  <span className="cx-nob-card-hint">
                    {voice ? "Konuş'a dokun, sorunu sesle anlat." : "Takıldığın soruyu yaz ya da fotoğrafını gönder."}
                  </span>
                </span>
                {intent === "teacher" ? <Check className="cx-nob-option-check" aria-hidden /> : null}
              </button>
            </div>
            <div className="cx-nob-actions">
              <button
                type="button"
                className="cx-nob-primary"
                disabled={!intent}
                onClick={() => {
                  void triggerHaptic("light");
                  if (permission === "granted") void finish(false);
                  else setStep(2);
                }}
              >
                Devam et
              </button>
              <button
                type="button"
                className="cx-nob-secondary"
                onClick={() => {
                  setIntent(null);
                  if (permission === "granted") void finish(false);
                  else setStep(2);
                }}
              >
                Bu adımı geç
              </button>
            </div>
          </section>
        ) : null}

        {step === 2 ? (
          <section className="cx-nob-step">
            <BellRing className="cx-nob-hero-icon" aria-hidden />
            <h2 id="cx-nob-title" ref={headingRef} tabIndex={-1} className="cx-nob-title">
              Hatırlatmaları açalım mı?
            </h2>
            <ul className="cx-nob-list">
              <li>Sınavına kaç gün kaldığını haber veririz.</li>
              <li>Günü gelen tekrarlarını ve sıradaki dersini hatırlatırız.</li>
              <li>Gece 22:00 ile sabah 08:00 arası hatırlatma göndermeyiz.</li>
            </ul>
            {permission === "denied" ? (
              <p className="cx-nob-lead">
                Bildirimler bu telefonda kapalı. İstersen telefonunun Ayarlar &gt; Cortex Plus bölümünden açabilirsin.
              </p>
            ) : null}
            <div className="cx-nob-actions">
              {permission === "denied" ? (
                <button type="button" className="cx-nob-primary" disabled={finishing} onClick={() => void finish(false)}>
                  Başla
                </button>
              ) : (
                <>
                  <button type="button" className="cx-nob-primary" disabled={finishing} onClick={() => void finish(true)}>
                    Bildirimleri aç
                  </button>
                  <button type="button" className="cx-nob-secondary" disabled={finishing} onClick={() => void finish(false)}>
                    Şimdi değil
                  </button>
                </>
              )}
            </div>
          </section>
        ) : null}

        {step === 3 && start && startCopy && verify ? (
          <section className="cx-nob-step" data-first-run-start={start.source}>
            <p className="cx-nob-eyebrow">{greeting}</p>
            <h2 id="cx-nob-title" ref={headingRef} tabIndex={-1} className="cx-nob-title">
              {startCopy.title}
            </h2>
            <p className="cx-nob-lead">{startCopy.lead}</p>

            {profile === null ? (
              <p className="cx-nob-lead" role="status">
                Hesabın kontrol ediliyor…
              </p>
            ) : !verified ? (
              <>
                <div className="cx-nob-verify" role="status">
                  <MailCheck className="cx-nob-option-icon" aria-hidden />
                  <span className="cx-nob-option-text">
                    <span className="cx-nob-card-title">{verify.title}</span>
                    <span className="cx-nob-card-hint">{verify.body}</span>
                  </span>
                </div>
                {verifyNote ? (
                  <p className="cx-nob-error" role="alert">
                    {verifyNote}
                  </p>
                ) : null}
                <div className="cx-nob-actions">
                  <button type="button" className="cx-nob-primary" disabled={checking} onClick={() => void recheck(false)}>
                    {checking ? VERIFY_ACTIONS.checking : VERIFY_ACTIONS.check}
                  </button>
                  <button type="button" className="cx-nob-secondary" disabled={sending} onClick={() => void resendVerification()}>
                    {VERIFY_ACTIONS.resend}
                  </button>
                  <button type="button" className="cx-nob-secondary" onClick={() => void later()}>
                    {VERIFY_ACTIONS.later}
                  </button>
                </div>
              </>
            ) : start.source === "foto" ? (
              <>
                <div className="cx-nob-options">
                  <div className={photos.length ? "cx-nob-option is-selected" : "cx-nob-option"}>
                    <button type="button" className="cx-nob-option-main" onClick={() => void shoot()}>
                      <Camera className="cx-nob-option-icon" aria-hidden />
                      <span className="cx-nob-option-text">
                        <span className="cx-nob-card-title">{startCopy.action}</span>
                        <span className="cx-nob-card-hint">
                          {photos.length ? `${photos.length} sayfa hazır · bir sayfa daha çekmek için dokun` : "Defter sayfasını çek; birden fazla sayfa ekleyebilirsin."}
                        </span>
                      </span>
                      {photos.length ? <Check className="cx-nob-option-check" aria-hidden /> : null}
                    </button>
                    <button type="button" className="cx-nob-option-extra" onClick={() => galleryRef.current?.click()}>
                      <ImagePlus className="h-4 w-4" aria-hidden />
                      Galeriden ekle
                    </button>
                    <input
                      ref={galleryRef}
                      type="file"
                      accept="image/*"
                      multiple
                      className="hidden"
                      onChange={(event) => {
                        const files = event.target.files ? [...event.target.files] : [];
                        event.target.value = "";
                        if (files.length) addPhotos(files);
                      }}
                    />
                  </div>
                </div>
                <div className="cx-nob-actions">
                  <button type="button" className="cx-nob-primary" disabled={!photos.length || finishing} onClick={() => proceed("photos")}>
                    Çalışma yolumu kur
                  </button>
                  <button type="button" className="cx-nob-secondary" onClick={() => void later()}>
                    {VERIFY_ACTIONS.later}
                  </button>
                </div>
              </>
            ) : start.source === "dosya" ? (
              <>
                <div className="cx-nob-options">
                  <button type="button" className="cx-nob-option cx-nob-option-main" onClick={() => fileRef.current?.click()}>
                    <FileUp className="cx-nob-option-icon" aria-hidden />
                    <span className="cx-nob-option-text">
                      <span className="cx-nob-card-title">{startCopy.action}</span>
                      <span className="cx-nob-card-hint">PDF, PPTX, DOCX ya da fotoğraf · en çok {GUEST_HANDOFF_MAX_FILES} dosya</span>
                    </span>
                  </button>
                  <input
                    ref={fileRef}
                    type="file"
                    accept={DOCUMENT_UPLOAD_ACCEPT}
                    multiple
                    className="hidden"
                    data-first-run-file
                    onChange={(event) => {
                      const files = event.target.files ? [...event.target.files] : [];
                      event.target.value = "";
                      const accepted = files.length ? addPhotos(files, "dosya") : [];
                      if (accepted.length) proceed("photos", [...photos, ...accepted]);
                    }}
                  />
                </div>
                <div className="cx-nob-actions">
                  <button type="button" className="cx-nob-secondary" onClick={() => void later()}>
                    {VERIFY_ACTIONS.later}
                  </button>
                </div>
              </>
            ) : (
              <>
                <div className="cx-nob-options">
                  <button type="button" className="cx-nob-option cx-nob-option-main is-selected" disabled={finishing} onClick={() => proceed("curriculum")}>
                    <LibraryBig className="cx-nob-option-icon" aria-hidden />
                    <span className="cx-nob-option-text">
                      <span className="cx-nob-card-title">{startCopy.action}</span>
                      <span className="cx-nob-card-hint">Hazır müfredat kurulumu açılıyor…</span>
                    </span>
                  </button>
                </div>
              </>
            )}
          </section>
        ) : null}
      </div>
    </div>
  );
}
