"use client";

import { studioScreen } from "@/lib/studio-screen";
import { Fragment, useCallback, useEffect, useRef, useState, type CSSProperties, type FormEvent, type KeyboardEvent, type PointerEvent, type ReactNode, type UIEvent } from "react";
import { usePathname, useRouter } from "next/navigation";
import { loadMobileConfig } from "@/lib/platform/mobile-config-client";
import { reportFirstRunStep } from "@/lib/platform/first-run-metric";
import { getNativePlatform, triggerHaptic } from "@/lib/platform/native";
import { SocialSignInButtons } from "@/components/auth/social-sign-in-buttons";
import { signInProviders, type SocialProvider } from "@/lib/auth/sign-in-providers";
import { setNativeBackHandler } from "@/lib/platform/native-back-intercept";
import { createClient } from "@/lib/supabase/client";
import { usePasswordSignIn } from "@/lib/auth/use-password-sign-in";
import { guestHandoffTarget } from "@/lib/documents/guest-handoff";
import { createEmailAccount } from "@/lib/auth/email-signup";
import { completeSignupWithRetry } from "@/lib/auth/finish-signup";
import { passwordIssues } from "@/lib/auth/password";
import { DISPOSABLE_EMAIL_MESSAGE, isDisposableEmail } from "@/lib/auth/email-policy";
import { signupConsentIssue, type SignupConsentKey } from "@/lib/legal/signup-consent";
import { ReadGate, type ReadGateChange } from "@/components/legal/read-gate";
import { AgeDeclarationField, EMPTY_AGE, ageDeclarationOf, type AgeValue } from "@/components/legal/age-declaration";
import {
  clearSignupPayload,
  firstRunEmailSignupBody,
  firstRunSignupPayload,
  readFirstRunInvite,
  readReferralCode,
  stashSignupPayload,
} from "@/lib/platform/first-run-signup";
import {
  COPY,
  SIGNUP_GRADE_CHOICES,
  signupAsksGrade,
  missingSignupField,
  DEMO,
  DETAILS,
  EMPTY_ANSWERS,
  EXAM_DATES,
  GOALS,
  HOUR_MAX,
  HOUR_MIN,
  MINUTES_MAX,
  MINUTES_MIN,
  MINUTES_STEP,
  SKIPPABLE,
  firstRunSteps,
  nextStep,
  shortSegmentFill,
  SOURCES,
  STEP,
  firstRunStepKey,
  WIPE_INTO,
  buildItems,
  clampHour,
  clampMinutes,
  dayParts,
  daySlots,
  durationLabel,
  examDateOf,
  firstName,
  focusCtaLabel,
  headlineFor,
  headlineWords,
  hourRange,
  reminderLine,
  minutesFromAngle,
  minutesReaction,
  nextBlocked,
  previousStep,
  profileLine,
  segmentFill,
  slotIndex,
  sourceOf,
  characterOf,
  subFor,
  subjectsFor,
  teacherGreeting,
  toggled,
  withGoal,
  type FirstRunAnswers,
  type GoalId,
} from "@/lib/platform/first-run";
import {
  announceFirstRunDone,
  clearFirstRunAnswers,
  clearFirstRunStart,
  markFirstRunSeen,
  saveFirstRunAnswers,
  saveFirstRunStart,
} from "@/lib/platform/first-run-storage";
import { FIRST_RUN_FONT_CLASS } from "@/components/native/first-run/first-run-fonts";
import { CheckDot, DIAL_TICKS_MAJOR, DIAL_TICKS_MINOR, Icon, type IconName } from "@/components/native/first-run/first-run-icons";
import { GuestLesson } from "./guest-lesson";
import { GuestGoalInput } from "./guest-goal-input";
import { parseGuestGoal, type GuestTarget } from "@/lib/platform/guest-goal";
import { notePreview } from "@/lib/platform/sample-continuity";
import { approvePlanTransfer, finishPlanTransfer, planDestination, planTransfer, PLAN_TRANSFER_PATH } from "@/lib/platform/guest-plan-transfer";
import { rememberGuest, resumeGuest, SAMPLES, type GuestDraft } from "@/lib/platform/guest-lesson";
import { FirstLessonPreview } from "@/components/native/first-run/first-lesson-preview";
import { CharacterRibbon, FirstRunRibbon } from "@/components/native/first-run/ribbon";
import { useCharacterSample } from "@/components/teacher/use-character-sample";
import { CHARACTER_SAMPLE_QUESTION, TEACHER_CHARACTERS, teacherCharacter, type TeacherCharacterId } from "@/lib/teacher/characters";
import "@/styles/first-run.css";

/**
 * Mobil uygulamanın ilk açılış akışı (v2: 6 Aralık 2026; 12 adım: 10 Aralık 2026).
 * Sınav hedeflerinde 5 veya 12 adım. Genel öğrenmede iki akış da hedef seçiminden kayda geçer.
 * Yalnız uygulamada, oturumsuz `/kayit` ve `/giris` üstünde, cihaz başına bir kez
 * (`native-first-run-gate.tsx`). Görünüm, yazı tipleri, süreler ve eğriler onaylanan kurdele tasarımından; kurallar
 * ve metinler `first-run.ts`'te (saf).
 *
 * Geçişler CSS'te (`first-run.css`): soru → soru bulanıklaşıp söner ve kelime kelime gelir, plan adımında kurdele
 * perdesi (önce "plan kuruluyor", halka dolunca plan kartı), hedef kilitlenince dairesel açılış. Kurdele kalıcı
 * katmandır; yalnız kök sınıf (`a-*`) değişir.
 *
 * Hesap açılmadan hiçbir şey yüklenmez: "İlk adım" seçimi yalnız saklanır (`saveFirstRunStart`), hesap doğrulanınca
 * giriş sonrası açılış başlatır.
 *
 * Sayfalar tasarımdaki gibi: "Planını kaydet" ve "Giriş yap" sayfalarında Apple / Google / e-posta düğmeleri.
 * Kayıtta düğmeler öğrenciyi sihirbazın hesap adımına bırakır (yaş beyanı ve metin onayları yasal olarak orada
 * verilir; cevaplar ön dolum olarak taşınır). Girişte Apple ve Google doğrudan sistemin güvenli penceresini açar.
 * Apple ve Google düğmeleri uygulamada bu giriş açıkken ve sağlayıcı Supabase'de açıkken çizilir (`MOBILE_NATIVE_OAUTH`,
 * `/api/mobile/config` → `providers`); düğmeler ortak bileşenden (`SocialSignInButtons`, 10 Aralık 2026). Akış ancak
 * oturum gerçekten açılınca "görüldü" işaretlenir (öğrenci kabuğunda, `NativeOnboardingGate`): tarayıcıdan giriş
 * yapmadan dönen öğrenci akışı kaybetmez.
 *
 * Sayfa (10 Aralık 2026, PR-1): tek konum (alt), tek hareket (aşağıdan yukarı, 360–380 ms) ve aynı yoldan kapanış;
 * açıkken arka plan `inert` ve karartılmış, sayfa her şeyin üstünde. Android geri tuşu ve Esc kapatır, odak açan
 * öğeye döner. Girişte "E-posta ile devam et" web giriş sayfasına düşmez: sayfanın ikinci görünümü e-posta ve şifre
 * ister (`usePasswordSignIn`, web giriş sayfasıyla ortak); klavye açılınca alan ve düğme görünür kalır.
 */

type Sheet = "" | "preview" | "save" | "login" | "exit" | "email" | "signup";
/** Kayıt sayfasında eksik olan ilk şey: tek soru (sınıf) ya da onaylardan biri. */
type SignupGap = SignupConsentKey | "grade";
const UNREAD: ReadGateChange = { checked: false, evidence: null };
type Ui = {
  step: number;
  /** Plan adımı önce kurulur (`build`), halka dolunca plan kartı açılır (`plan`). */
  phase: "build" | "plan";
  dir: "f" | "b";
  leaving: boolean;
  wipe: boolean;
  sheet: Sheet;
  /** Sayfa kapanıyor: aynı yoldan aşağı iner, sonra kalkar. */
  sheetOut: boolean;
  slide: number;
  reveal: 0 | 1 | 2;
  drag: boolean;
  styleTyped: number;
  progress: number;
  toast: string;
};

const INITIAL_UI: Ui = {
  step: STEP.welcome,
  phase: "build",
  dir: "f",
  leaving: false,
  wipe: false,
  sheet: "",
  sheetOut: false,
  slide: 0,
  reveal: 0,
  drag: false,
  styleTyped: 9999,
  progress: 0,
  toast: "",
};

const LEAVE_MS = 210;
/** Sayfanın kapanış hareketi (CSS `cpfr-shd` ile aynı). */
const SHEET_OUT_MS = 360;
const WIPE_SWAP_MS = 440;
const WIPE_END_MS = 980;
const STYLE_TYPE_MS = 18;
/** Plan kuruluyor halkası ~6 sn (100 adım); "Atla" ile hemen geçilir. */
const BUILD_TICK_MS = 60;
const DIAL_LENGTH = 2 * Math.PI * 104;
const RING_LENGTH = 2 * Math.PI * 86;
const WEEK_DAYS = ["Pzt", "Sal", "Çar", "Per", "Cum", "Cmt", "Paz"];
const WEEK_COLORS = ["#FFA45C", "#F77A72", "#F0508A", "#C56BD0", "#A78BFA", "#6FA4F8", "#38BDF8"];
const GOAL_ICON: Record<GoalId, IconName> = { okul: "okul", yks: "yks", uni: "uni", akad: "akad", genel: "anla" };

const delay = (ms: number): CSSProperties => ({ animationDelay: `${ms}ms` });

function reducedMotion(): boolean {
  try {
    return window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  } catch {
    return false;
  }
}

function nextOnEnter(event: KeyboardEvent<HTMLInputElement>, next: () => void) {
  if (event.key !== "Enter" || event.nativeEvent.isComposing) return;
  event.preventDefault();
  if (!event.repeat && event.currentTarget.reportValidity()) next();
}

function Headline({ source, size, id }: { source: string; size?: number; id?: string }) {
  const ref = useRef<HTMLHeadingElement | null>(null);
  useEffect(() => {
    ref.current?.focus({ preventScroll: true });
  }, []);
  const words = headlineWords(source);
  return (
    <h1 ref={ref} id={id} tabIndex={-1} className="h1" style={size ? { fontSize: size, lineHeight: 1.06 } : undefined}>
      {words.map((word, index) => (
        <Fragment key={`${index}-${word.text}`}>
          {word.lineBreak ? <span className="br" /> : null}
          <span className={`${word.dim ? "g" : ""}${word.serif ? " s" : ""}`} style={delay(word.delay)}>
            {word.text}
          </span>{" "}
        </Fragment>
      ))}
    </h1>
  );
}

function Typed({ text, count }: { text: string; count: number }) {
  const shown = Math.min(count, text.length);
  return (
    <>
      <span aria-hidden="true">{text.slice(0, shown)}</span>
      <span className="car" aria-hidden="true" />
      <span aria-hidden="true" style={{ opacity: 0 }}>
        {text.slice(shown)}
      </span>
      <span className="sr">{text}</span>
    </>
  );
}

export function NativeFirstRun({ onClose, initialGuest = false }: { onClose: () => void; initialGuest?: boolean }) {
  const router = useRouter();
  const pathname = usePathname() ?? "/";
  const [answers, setAnswers] = useState<FirstRunAnswers>(EMPTY_ANSWERS);
  const [ui, setUi] = useState<Ui>(INITIAL_UI);
  const [scale, setScale] = useState(1);
  const [oauthProviders, setOauthProviders] = useState<SocialProvider[]>([]);
  const [appleNative, setAppleNative] = useState(false);
  // U1 (bayrak ui.v2.ilkdeneyim, genel): beş adım; sonra doğrudan "Planını kaydet". Yapılandırma gelmeden 12 adım.
  const [guided, setGuided] = useState(initialGuest);
  const [examBranch, setExamBranch] = useState<"exam" | "school" | "central">("exam");
  const [unmatchedTopic, setUnmatchedTopic] = useState(false);
  const [preferred, setPreferred] = useState<GuestTarget["sample"]>();
  const [moreSignup, setMoreSignup] = useState(false);
  const [draft, setDraft] = useState<GuestDraft | null>(() => initialGuest ? resumeGuest() : null);
  const [resume, setResume] = useState(false);
  const [saveApproved, setSaveApproved] = useState(false);
  const savingPlan = useRef<symbol | null>(null);
  const [checkingAccount, setCheckingAccount] = useState(false);
  const [shortFlow, setShortFlow] = useState(false);
  const shortFlowRef = useRef(false);
  shortFlowRef.current = shortFlow;
  const oauth = oauthProviders.length > 0;
  const [authBusy, setAuthBusy] = useState(false);
  const login = usePasswordSignIn();
  const invite = readFirstRunInvite();
  const createdEmail = useRef<string | null>(null);
  // 10. adım: öğretmen karakteri (10 Aralık 2026, PR-3). Ses kendiliğinden çalmaz; kaydırınca ya da adımdan çıkınca durur.
  const sample = useCharacterSample();
  const carouselRef = useRef<HTMLDivElement | null>(null);
  /** Kodla yapılan kaydırma bitene kadar (zaman damgası) kaydırma seçimi değiştirmez. */
  const carouselProgrammatic = useRef(0);
  // Kayıt sayfası (10 Aralık 2026, PR-2): onaylar ve e-postayla hesap açma sayfanın içinde.
  const [age, setAge] = useState<AgeValue>(EMPTY_AGE);
  const [under13Gate, setUnder13Gate] = useState(false);
  const [kvkk, setKvkk] = useState<ReadGateChange>(UNREAD);
  const [terms, setTerms] = useState<ReadGateChange>(UNREAD);
  const [gap, setGap] = useState<{ key: SignupGap; message: string } | null>(null);
  const [signupEmail, setSignupEmail] = useState("");
  const [signupPassword, setSignupPassword] = useState("");
  const [signupShow, setSignupShow] = useState(false);
  const [signupBusy, setSignupBusy] = useState(false);
  const [signupError, setSignupError] = useState("");
  const rootRef = useRef<HTMLDivElement | null>(null);
  const sheetRef = useRef<HTMLDivElement | null>(null);
  const passwordRef = useRef<HTMLInputElement | null>(null);
  const sheetOpener = useRef<HTMLElement | null>(null);
  const platform = getNativePlatform() === "android" ? "android" : "ios";

  // Olay işleyicileri son durumu buradan okur (her çizimden sonra güncellenir; çizim sırasında ref yazılmaz).
  const latest = useRef({ answers, ui });
  useEffect(() => {
    latest.current = { answers, ui };
  });
  const busy = useRef(false);
  const timers = useRef<ReturnType<typeof setTimeout>[]>([]);
  const styleTyping = useRef<ReturnType<typeof setInterval> | null>(null);
  const buildTimer = useRef<ReturnType<typeof setInterval> | null>(null);
  const dragging = useRef<"" | "dial" | "track" | "slide">("");
  const toastTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

  const patch = useCallback((next: Partial<Ui>) => setUi((current) => ({ ...current, ...next })), []);
  const answer = useCallback((next: Partial<FirstRunAnswers>) => setAnswers((current) => ({ ...current, ...next })), []);
  const later = useCallback((run: () => void, ms: number) => {
    timers.current.push(setTimeout(run, ms));
  }, []);

  const stopBuild = useCallback(() => {
    if (buildTimer.current) clearInterval(buildTimer.current);
    buildTimer.current = null;
  }, []);

  useEffect(() => {
    const measure = () => setScale(Math.max(0.9, Math.min(1.8, window.innerWidth / 390)));
    measure();
    window.addEventListener("resize", measure);
    const pending = timers.current;
    let active = true;
    void loadMobileConfig().then((config) => {
      if (!active) return;
      setAppleNative(Boolean(config?.appleNative));
      // Geç gelen ayar, uzun akışta sınav adımını geçmiş öğrenciyi birden kayda atmasın.
      const current = latest.current.ui.step;
      if (current === STEP.welcome && !busy.current && !latest.current.ui.sheet && config?.guestLesson) {
        setGuided(true);
        setDraft(resumeGuest());
      }
      if (current < STEP.focus || (current === STEP.focus && !busy.current)) {
        setShortFlow(Boolean(config?.firstRunShort));
      }
      setUnder13Gate(Boolean(config?.ageUnder13Gate));
      setOauthProviders(
        signInProviders({
          platform: getNativePlatform() === "android" ? "android" : "ios",
          enabled: config?.providers ?? null,
          nativeOAuth: Boolean(config?.nativeOAuth),
        }),
      );
    });
    return () => {
      active = false;
      savingPlan.current = null;
      window.removeEventListener("resize", measure);
      pending.forEach(clearTimeout);
      if (toastTimer.current) clearTimeout(toastTimer.current);
      if (styleTyping.current) clearInterval(styleTyping.current);
      if (buildTimer.current) clearInterval(buildTimer.current);
    };
  }, []);

  /** 10. adımda seçili karakterin örnek cevabı daktiloyla yazılır (bugünkü hız). */
  const typeSample = useCallback(
    (id: TeacherCharacterId) => {
      if (styleTyping.current) clearInterval(styleTyping.current);
      const length = teacherCharacter(id).sample.length;
      if (reducedMotion()) {
        patch({ styleTyped: length });
        return;
      }
      let count = 0;
      patch({ styleTyped: 0 });
      styleTyping.current = setInterval(() => {
        count += 1;
        patch({ styleTyped: count });
        if (count >= length && styleTyping.current) clearInterval(styleTyping.current);
      }, STYLE_TYPE_MS);
    },
    [patch],
  );

  /** Plan kuruldu: kurdele perdesi geçer, perdenin ortasında plan kartı açılır. */
  const showPlan = useCallback(function reveal() {
    if (latest.current.ui.phase === "plan" || latest.current.ui.step !== STEP.ready) return;
    if (busy.current) {
      // Plan adımına giriş perdesi sürerken: perde bitince yeniden dene.
      later(reveal, 200);
      return;
    }
    stopBuild();
    if (reducedMotion()) {
      patch({ phase: "plan", progress: 100 });
      void triggerHaptic("success");
      return;
    }
    busy.current = true;
    patch({ wipe: true, dir: "f", progress: 100 });
    later(() => {
      patch({ phase: "plan" });
      void triggerHaptic("success");
    }, WIPE_SWAP_MS);
    later(() => {
      patch({ wipe: false });
      busy.current = false;
    }, WIPE_END_MS);
  }, [later, patch, stopBuild]);

  const enter = useCallback(
    (step: number) => {
      if (step === STEP.style) {
        later(() => typeSample(latest.current.answers.character), 500);
      } else if (step === STEP.ready) {
        stopBuild();
        patch({ phase: "build", progress: 0 });
        let progress = 0;
        buildTimer.current = setInterval(() => {
          progress += 1;
          if (progress >= 100) {
            stopBuild();
            patch({ progress: 100 });
            later(showPlan, 600);
          } else patch({ progress });
        }, BUILD_TICK_MS);
      }
    },
    [later, patch, showPlan, stopBuild, typeSample],
  );

  const go = useCallback(
    (step: number, dir: "f" | "b", wipe = false) => {
      if (busy.current) return;
      busy.current = true;
      stopBuild();
      if (reducedMotion()) {
        patch({ step, dir, sheet: "", leaving: false, wipe: false });
        busy.current = false;
        enter(step);
        return;
      }
      if (wipe) {
        patch({ wipe: true, dir });
        later(() => {
          patch({ step, sheet: "" });
          enter(step);
        }, WIPE_SWAP_MS);
        later(() => {
          patch({ wipe: false });
          busy.current = false;
        }, WIPE_END_MS);
        return;
      }
      patch({ leaving: true, dir });
      later(() => {
        patch({ step, leaving: false, sheet: "" });
        busy.current = false;
        enter(step);
      }, LEAVE_MS);
    },
    [enter, later, patch, stopBuild],
  );

  /** Sayfayı açar; kapanınca odak açan öğeye döner. */
  const openSheet = useCallback(
    (sheet: Exclude<Sheet, "">, opener?: HTMLElement | null) => {
      if (!latest.current.ui.sheet) {
        // Dokunuşla açılınca düğme odak almayabilir (mobil): açan öğe olaydan gelir.
        const active = document.activeElement;
        sheetOpener.current = opener ?? (active instanceof HTMLElement && active !== document.body ? active : null);
      }
      patch({ sheet, sheetOut: false });
    },
    [patch],
  );

  // Odak, sayfa kalkıp arka planın kilidi (`inert`) açıldıktan sonra açan öğeye döner (aşağıdaki etki).
  const restoreFocus = useRef(false);
  const closeSheet = useCallback(() => {
    const { sheet, sheetOut } = latest.current.ui;
    if (!sheet || sheetOut) return;
    savingPlan.current = null;
    setCheckingAccount(false);
    restoreFocus.current = true;
    if (reducedMotion()) {
      patch({ sheet: "", sheetOut: false });
      return;
    }
    patch({ sheetOut: true });
    later(() => patch({ sheet: "", sheetOut: false }), SHEET_OUT_MS);
  }, [later, patch]);

  const forward = useCallback((event?: { currentTarget: EventTarget | null }) => {
    const { step } = latest.current.ui;
    if (guided) {
      if (step === STEP.welcome) {
        setExamBranch("exam");
        setPreferred(undefined);
        setResume(false);
        setDraft(null);
        setSaveApproved(false);
        notePreview(null, false);
        finishPlanTransfer();
        setAnswers(EMPTY_ANSWERS);
        rememberGuest(null);
      } else if (step === STEP.goal && latest.current.answers.goal !== "genel") {
        go(STEP.detail, "f");
      } else if (step === STEP.name) {
        openSheet("save");
      } else {
        setResume(false);
        openSheet("preview");
      }
      return;
    }
    const following = nextStep(step, latest.current.answers.goal, shortFlowRef.current);
    if (following === null) {
      openSheet("save", event?.currentTarget instanceof HTMLElement ? event.currentTarget : null);
      return;
    }
    go(following, "f", WIPE_INTO.includes(following));
  }, [go, guided, openSheet]);

  const back = useCallback((): boolean => {
    const { step, sheet, phase } = latest.current.ui;
    // Okuma penceresi (KVKK, Kullanım Koşulları) açıksa geri yalnız onu kapatır; kayıt sayfası yerinde kalır.
    const reader = document.querySelector<HTMLElement>(".cp-legal-dialog .cp-legal-close");
    if (reader) {
      reader.click();
      return true;
    }
    if (sheet) {
      // E-posta görünümünden geri: giriş (ya da kayıt) yollarına; öbür sayfalar kapanır.
      if (sheet === "email" && !login.loading) patch({ sheet: "login" });
      else if (sheet === "signup" && !signupBusy) patch({ sheet: "save" });
      else if (!signupBusy) closeSheet();
      return true;
    }
    if (step === STEP.ready) {
      // Plan kurulurken geri yok; plan hazırda geri çıkış onayını açar.
      if (phase === "plan") openSheet("exit");
      return true;
    }
    if (guided && step === STEP.name && draft) {
      setResume(true);
      openSheet("preview");
      return true;
    }
    if (guided && step === STEP.goal && examBranch !== "exam") {
      setExamBranch("exam");
      return true;
    }
    const previous = guided && step === STEP.goal ? STEP.welcome : previousStep(step, latest.current.answers.goal);
    if (previous === null) return false;
    go(previous, "b");
    return true;
  }, [closeSheet, go, guided, draft, examBranch, login.loading, openSheet, patch, signupBusy]);

  useEffect(() => {
    setNativeBackHandler(back);
    return () => setNativeBackHandler(null);
  }, [back]);

  // İlk açılış hunisi (L-1): her adıma bu açılışta ilk girişte bir kez, kimliksiz sayaç. Beklemez, atmaz.
  useEffect(() => {
    const key = firstRunStepKey(ui.step);
    if (key) reportFirstRunStep(key);
  }, [ui.step]);
  useEffect(() => {
    if (ui.sheet === "save") reportFirstRunStep("save");
  }, [ui.sheet]);

  // 10. adım: girişte seçili kart ortaya alınır (anında); adımdan çıkınca çalan örnek durur.
  const stopSample = sample.stop;
  useEffect(() => {
    if (ui.step !== STEP.style) {
      stopSample();
      return;
    }
    const track = carouselRef.current;
    const card = track?.querySelector<HTMLElement>(`[data-character="${latest.current.answers.character}"]`);
    if (!track || !card || typeof track.scrollTo !== "function") return;
    carouselProgrammatic.current = Date.now() + 450;
    track.scrollTo({ left: card.offsetLeft - (track.clientWidth - card.offsetWidth) / 2, behavior: "auto" });
  }, [ui.step, stopSample]);

  // Sayfa açıkken: Esc kapatır; odak sayfaya (e-posta görünümünde e-posta alanına) taşınır.
  const sheetOpen = ui.sheet !== "";
  useEffect(() => {
    if (!sheetOpen) return;
    const onKey = (event: globalThis.KeyboardEvent) => {
      if (event.key !== "Escape") return;
      // Okuma penceresi kendi Esc'ini işler; sayfa kapanmaz.
      if (document.querySelector(".cp-legal-dialog")) return;
      event.preventDefault();
      back();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [sheetOpen, back]);

  useEffect(() => {
    if (!ui.sheet) {
      if (!restoreFocus.current) return;
      restoreFocus.current = false;
      const opener = sheetOpener.current;
      sheetOpener.current = null;
      if (opener && opener.isConnected) opener.focus({ preventScroll: true });
      return;
    }
    if (sheetRef.current) sheetRef.current.scrollTop = 0;
    const target = ui.sheet === "email" ? sheetRef.current?.querySelector<HTMLInputElement>("input[type=email]") : sheetRef.current;
    target?.focus({ preventScroll: true });
  }, [ui.sheet]);

  // Klavye açılınca sayfa klavyenin üstünde kalır (iOS görünür alanı küçültür; Android'de sayfa zaten küçülür).
  const watchKeyboard = sheetOpen || ui.step === STEP.name || (guided && ui.step === STEP.goal);
  useEffect(() => {
    const root = rootRef.current;
    const viewport = typeof window !== "undefined" ? window.visualViewport : null;
    if (!watchKeyboard || !root || !viewport) return;
    const place = () => {
      const covered = Math.max(0, window.innerHeight - viewport.height - viewport.offsetTop);
      root.style.setProperty("--fr-kb", `${Math.round(covered)}px`);
      const field = document.activeElement;
      if (field instanceof HTMLInputElement && root.contains(field)) field.scrollIntoView?.({ block: "nearest" });
    };
    place();
    viewport.addEventListener("resize", place);
    viewport.addEventListener("scroll", place);
    return () => {
      viewport.removeEventListener("resize", place);
      viewport.removeEventListener("scroll", place);
      root.style.removeProperty("--fr-kb");
    };
  }, [watchKeyboard]);

  const finish = useCallback(
    (to: "/ornek" | "/sifremi-unuttum") => {
      // Kayıt artık sayfanın içinde biter (10 Aralık 2026, PR-2); cevaplar ve ilk adım `prepareSignup`ta saklanır.
      markFirstRunSeen();
      announceFirstRunDone();
      void triggerHaptic("light");
      onClose();
      if (to !== pathname) router.push(to);
    },
    [onClose, pathname, router],
  );

  const say = useCallback(
    (text: string) => {
      patch({ toast: text });
      if (toastTimer.current) clearTimeout(toastTimer.current);
      toastTimer.current = setTimeout(() => patch({ toast: "" }), 2600);
    },
    [patch],
  );

  // An existing session can return while the guest is doing the sample.
  // Only check it at save time. No profile name is read from shared storage.
  const saveGuestPlan = async (next: GuestDraft) => {
    if (savingPlan.current) return;
    const request = Symbol();
    savingPlan.current = request;
    setCheckingAccount(true);
    const retry = () => {
      if (savingPlan.current !== request) return;
      savingPlan.current = null;
      setCheckingAccount(false);
      say("Oturumunu doğrulayamadım. Planın burada, tekrar deneyebilirsin.");
    };
    later(retry, 10_000);
    try {
      const { auth } = createClient();
      const local = await auth.getSession();
      if (savingPlan.current !== request) return;
      if (local.error) return retry();
      const candidate = local.data.session?.user;
      if (candidate && !candidate.is_anonymous) {
        // The cached session alone cannot authorize a handoff. Verify against
        // Auth, then bind the draft to the same account before navigation.
        const verified = await auth.getUser();
        if (savingPlan.current !== request) return;
        const user = verified.data.user;
        if (verified.error || !user?.id || user.id !== candidate.id || user.is_anonymous) return retry();
        const current = await auth.getSession();
        if (savingPlan.current !== request) return;
        if (current.error || current.data.session?.user.id !== user.id) return retry();
        const target = guestHandoffTarget(invite ?? "/ogretmen", {explicitNext:Boolean(invite)});
        if (target === "/ogretmen") {
          if (!approvePlanTransfer(next) || !planTransfer(user.id)) {
            finishPlanTransfer();
            say("Planını bu cihazda saklayamadım. Tekrar deneyebilirsin.");
            return;
          }
        } else finishPlanTransfer();
        markFirstRunSeen();
        announceFirstRunDone();
        onClose();
        router.replace(target === "/ogretmen" ? PLAN_TRANSFER_PATH : target);
        router.refresh();
        return;
      }
      setDraft(next);
      setSaveApproved(approvePlanTransfer(next));
      answer({ goal: next.goal, detail: next.detail, subjects: [SAMPLES[next.sample].subject] });
      patch({ sheet: "" });
      go(STEP.name, "f");
    } catch {
      retry();
    } finally {
      if (savingPlan.current === request) {
        savingPlan.current = null;
        setCheckingAccount(false);
      }
    }
  };

  /**
   * Kayıt sayfası hazır mı (10 Aralık 2026, PR-2): cevaplardan çıkmayan tek soru (sınıf) ve üç onay. Eksik varsa düğme
   * çalışmaz, eksik satır vurgulanır ve oraya kaydırılır (düğme sebepsiz soluk bekletilmez).
   */
  const signupGapFor = (current: FirstRunAnswers): { key: SignupGap; message: string } | null => {
    if (missingSignupField(current) === "grade") return { key: "grade", message: COPY.gradeQuestion };
    return signupConsentIssue(ageDeclarationOf(age), kvkk, terms);
  };
  const signupGap = () => signupGapFor(latest.current.answers);

  const requireSignupReady = (): boolean => {
    const missing = signupGap();
    setGap(missing);
    if (!missing) return true;
    void triggerHaptic("warning");
    window.requestAnimationFrame(() => {
      const row = sheetRef.current?.querySelector<HTMLElement>(`[data-row="${missing.key}"]`);
      if (row && typeof row.scrollIntoView === "function") {
        row.scrollIntoView({ block: "center", behavior: reducedMotion() ? "auto" : "smooth" });
      }
    });
    return false;
  };

  /** Yük hazırlanır ve bırakılır; cevaplar ve ilk adım saklanır (giriş sonrası açılış okur). */
  const prepareSignup = () => {
    if (!requireSignupReady()) return null;
    const saved = latest.current.answers;
    saveFirstRunAnswers(saved);
    // Davetle gelen kişi önce paylaşılan hazırlığı görür. Sonraki açılışta kamera veya dosya seçici açılmaz.
    if (saved.source && !invite) saveFirstRunStart(saved.source);
    else clearFirstRunStart();
    const payload = firstRunSignupPayload(saved, { age: ageDeclarationOf(age), kvkk, terms }, { referralCode: readReferralCode() });
    createdEmail.current = null;
    if (!saveApproved || invite) finishPlanTransfer();
    stashSignupPayload(payload, invite);
    return payload;
  };

  /** E-postayla kayıt: sayfanın içinde biter; sihirbaz açılmaz. Hesap açılınca açık davet hedefi korunur. */
  const emailSignUp = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (signupBusy) return;
    const issue = passwordIssues(signupPassword)[0];
    if (issue) {
      setSignupError(issue);
      return;
    }
    if (isDisposableEmail(signupEmail)) {
      setSignupError(DISPOSABLE_EMAIL_MESSAGE);
      return;
    }
    const payload = prepareSignup();
    if (!payload) {
      patch({ sheet: "save" });
      return;
    }
    setSignupBusy(true);
    setSignupError("");
    void triggerHaptic("light");
    const result = await createEmailAccount(firstRunEmailSignupBody(payload, signupEmail, signupPassword, invite));
    if (result.kind === "error") {
      clearSignupPayload();
      setSignupBusy(false);
      setSignupError(result.message);
      void triggerHaptic("warning");
      return;
    }
    if (result.kind === "created") {
      setSignupBusy(false);
      createdEmail.current = signupEmail.trim().toLowerCase();
      login.setEmail(signupEmail.trim());
      patch({ sheet: "email" });
      say(COPY.accountCreatedLogin);
      return;
    }
    const done = await completeSignupWithRetry(payload);
    void triggerHaptic("success");
    if (saveApproved && invite) finishPlanTransfer();
    markFirstRunSeen();
    announceFirstRunDone();
    onClose();
    if (done.ok) {
      clearSignupPayload();
      router.replace(planDestination(guestHandoffTarget(invite ?? done.redirectTo, { explicitNext: Boolean(invite) })));
      router.refresh();
      return;
    }
    // Profil yazılamadıysa tamamlama sayfası bırakılan yükle yeniden dener.
    router.push("/kayit/tamamla");
  };

  const prepareLogin = () => {
    if (!saveApproved || invite) finishPlanTransfer();
    createdEmail.current = null;
    clearSignupPayload();
    if (invite) clearFirstRunStart();
    return true;
  };

  /** E-postayla giriş: açık davet varsa ona, yoksa olağan giriş hedefine dönülür. */
  const emailSignIn = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (login.loading) return;
    void triggerHaptic("light");
    const result = await login.submit();
    if (!result.ok) {
      void triggerHaptic("warning");
      return;
    }
    void triggerHaptic("success");
    if (saveApproved && invite) finishPlanTransfer();
    markFirstRunSeen();
    announceFirstRunDone();
    onClose();
    // Otomatik giriş başarısız olduysa taslak yalnız yeni oluşturulan hesapta tamamlanır.
    if (createdEmail.current === login.email.trim().toLowerCase()) {
      router.push("/kayit/tamamla");
      return;
    }
    prepareLogin();
    router.push(planDestination(guestHandoffTarget(invite ?? "/ogretmen", { explicitNext: Boolean(invite) })));
    router.refresh();
  };

  const lock = useCallback(() => {
    if (busy.current) return;
    busy.current = true;
    dragging.current = "";
    void triggerHaptic("heavy");
    patch({ slide: 1, drag: false, reveal: 1 });
    later(() => void triggerHaptic("success"), 650);
    const hold = reducedMotion() ? 900 : 1650;
    later(() => patch({ step: STEP.time, dir: "f" }), hold);
    later(() => patch({ reveal: 2 }), hold + 70);
    later(() => {
      patch({ reveal: 0, slide: 0 });
      busy.current = false;
    }, hold + 770);
  }, [later, patch]);

  const capture = (event: PointerEvent<HTMLElement>) => {
    try {
      event.currentTarget.setPointerCapture(event.pointerId);
    } catch {
      /* yakalanamazsa sürükleme öğenin içinde sürer */
    }
  };

  const setDial = (event: PointerEvent<HTMLElement>, guard: boolean) => {
    const box = event.currentTarget.getBoundingClientRect();
    const x = event.clientX - (box.left + box.width / 2);
    const y = event.clientY - (box.top + box.height / 2);
    let angle = Math.atan2(x, -y);
    if (angle < 0) angle += 2 * Math.PI;
    const previous = latest.current.answers.minutes;
    const minutes = minutesFromAngle(angle / (2 * Math.PI), previous, guard);
    if (minutes !== previous) {
      answer({ minutes });
      void triggerHaptic("selection");
    }
  };

  const setTrack = (event: PointerEvent<HTMLElement>) => {
    const box = event.currentTarget.getBoundingClientRect();
    const hour = clampHour(HOUR_MIN + ((event.clientX - box.left) / box.width) * 18 - 1.5);
    if (hour !== latest.current.answers.startHour) {
      answer({ startHour: hour });
      void triggerHaptic("selection");
    }
  };

  const setSlide = (event: PointerEvent<HTMLElement>) => {
    const box = event.currentTarget.getBoundingClientRect();
    const travel = box.width - 62;
    patch({ slide: Math.max(0, Math.min(1, (event.clientX - box.left - 31) / travel)) });
  };

  const endDrag = () => {
    dragging.current = "";
    patch({ drag: false });
  };

  const arrowKeys = (event: KeyboardEvent<HTMLElement>, change: (direction: 1 | -1) => void) => {
    if (event.key === "ArrowRight" || event.key === "ArrowUp") {
      event.preventDefault();
      change(1);
    } else if (event.key === "ArrowLeft" || event.key === "ArrowDown") {
      event.preventDefault();
      change(-1);
    }
  };

  const pick = (next: Partial<FirstRunAnswers>) => {
    void triggerHaptic("light");
    answer(next);
  };

  /** Seçili kartı şeridin ortasına alır (hareket azaltmada ve ilk girişte anında). */
  const centerCharacter = (id: TeacherCharacterId, smooth: boolean) => {
    const track = carouselRef.current;
    const card = track?.querySelector<HTMLElement>(`[data-character="${id}"]`);
    if (!track || !card || typeof track.scrollTo !== "function") return;
    carouselProgrammatic.current = Date.now() + 450;
    track.scrollTo({ left: card.offsetLeft - (track.clientWidth - card.offsetWidth) / 2, behavior: smooth && !reducedMotion() ? "smooth" : "auto" });
  };

  const pickCharacter = (id: TeacherCharacterId, scroll: boolean) => {
    if (sample.playing && sample.playing !== id) sample.stop();
    if (id !== latest.current.answers.character) {
      void triggerHaptic("light");
      answer({ character: id });
      typeSample(id);
    }
    if (scroll) centerCharacter(id, true);
  };

  /** Parmakla kaydırınca ortadaki kart seçilir. */
  const onCarouselScroll = (event: UIEvent<HTMLDivElement>) => {
    if (Date.now() < carouselProgrammatic.current) return;
    const track = event.currentTarget;
    const middle = track.scrollLeft + track.clientWidth / 2;
    let nearest: string | undefined;
    let distance = Infinity;
    for (const card of track.querySelectorAll<HTMLElement>("[data-character]")) {
      const gap = Math.abs(card.offsetLeft + card.offsetWidth / 2 - middle);
      if (gap < distance) {
        distance = gap;
        nearest = card.dataset.character;
      }
    }
    if (nearest && nearest !== latest.current.answers.character) pickCharacter(nearest as TeacherCharacterId, false);
  };

  const onCharacterKey = (event: KeyboardEvent<HTMLButtonElement>, index: number) => {
    const delta = event.key === "ArrowRight" || event.key === "ArrowDown" ? 1 : event.key === "ArrowLeft" || event.key === "ArrowUp" ? -1 : 0;
    if (!delta) return;
    event.preventDefault();
    const next = TEACHER_CHARACTERS[Math.min(TEACHER_CHARACTERS.length - 1, Math.max(0, index + delta))];
    pickCharacter(next.id, true);
    carouselRef.current?.querySelector<HTMLElement>(`[data-character="${next.id}"]`)?.focus();
  };

  const { step } = ui;
  const name = firstName(answers.name);
  const building = step === STEP.ready && ui.phase === "build";
  const scene = step === STEP.welcome ? "a-hero" : building ? "a-ring" : step === STEP.ready ? "a-low" : "a-q";
  const general = answers.goal === "genel";
  const steps = guided
    ? [STEP.welcome, STEP.goal, ...(general ? [] : [STEP.detail]), STEP.name]
    : firstRunSteps(shortFlow, answers.goal);
  const stepIndex = Math.max(0, steps.indexOf(step));
  const segments = guided ? {
    name: step === STEP.name ? "Kaydet" : "Hedef",
    fills: steps.map((_, i) => i <= stepIndex ? 100 : 0),
  } : shortFlow ? shortSegmentFill(step, answers.goal) : segmentFill(step, answers.goal);
  const progressLabel = `adım ${stepIndex + 1} / ${steps.length}`;
  const progress = Math.round(segments.fills.reduce((sum, fill) => sum + fill, 0) / segments.fills.length);
  const showTop = step >= STEP.name && !building;
  const pickingGoal = guided && (step === STEP.goal || (step === STEP.welcome && !draft));
  const showBottom = step !== STEP.commit && !building && !pickingGoal;
  const groupedSignup = guided && ui.sheet === "save" && platform === "ios" && oauthProviders.includes("apple");
  const collapsedSignup = groupedSignup && !moreSignup;
  const displayedProviders = !guided || ui.sheet !== "save" ? oauthProviders
    : collapsedSignup ? oauthProviders.filter(provider => provider === "apple")
    : platform === "android" && oauthProviders.includes("google") ? oauthProviders.filter(provider => provider === "google")
    : oauthProviders;
  const blocked = nextBlocked(step, answers);
  const moment = step === STEP.welcome || step === STEP.ready;
  const slots = daySlots(answers.goal);
  const slot = slots[slotIndex(answers.startHour)];
  const character = characterOf(answers);
  const reaction = minutesReaction(answers.minutes);
  const weekly = durationLabel(answers.minutes * 7);
  // Kayıt sayfasında vurgulanan eksik: öğrenci düzelttikçe bir sonrakine geçer, hepsi tamamsa kalkar.
  const liveGap = gap ? signupGapFor(answers) : null;
  const ctaLabel =
    step === STEP.welcome
      ? guided && draft ? "Yeni hedef seç" : COPY.start
      : step === STEP.focus
        ? focusCtaLabel(answers)
        : step === STEP.source
          ? COPY.plan
          : step === STEP.ready
            ? COPY.save
            : COPY.next;
  const vignette = ui.progress < 34 ? 0 : ui.progress < 67 ? 1 : 2;
  const intro = step === STEP.welcome ? 98 : step === STEP.name ? 99 : step === STEP.goal ? 100
    : step === STEP.detail ? 101 : step === STEP.focus ? 102 : null;
  const panel = ui.sheet === "save" || ui.sheet === "signup" ? (general ? 103 : 104)
    : ui.sheet === "login" || ui.sheet === "email" ? 111 : null;
  const rootStyle = { "--fr-k": scale } as CSSProperties;

  let screen: ReactNode = null;

  function chooseTarget({ goal, detail, sample }: GuestTarget, fromText = false) {
    if (busy.current) return;
    void triggerHaptic("light");
    finishPlanTransfer();
    notePreview(null, false);
    setResume(false);
    setSaveApproved(false);
    setMoreSignup(false);
    setUnmatchedTopic(fromText && !sample);
    setPreferred(sample);
    setAnswers({ ...EMPTY_ANSWERS, goal, detail });
    if (goal === "genel" || detail) openSheet("preview");
    else go(STEP.detail, "f");
  }

  if (pickingGoal) {
    const start = step === STEP.welcome;
    const choice = (title: string, icon: GoalId, action: () => void) => (
      <button type="button" className="opt big e" onClick={action}>
        <span className="tl" data-hue={GOALS.find(g => g.id === icon)?.hue}><Icon name={GOAL_ICON[icon]} /></span>
        <span className="tx"><b>{title}</b></span>
        <Icon name="arrow" size={18} />
      </button>
    );
    screen = <div className="scr goal-screen" key={examBranch}>
      <Headline source={start ? "~Hedefini seç./Bilge ile *dene.*" : examBranch === "exam"
        ? "~Hangi sınava/*hazırlanıyorsun?*" : examBranch === "school" ? "~Hangi/*ders sınavı?*" : "~Hangi/*merkezî sınav?*"} id="cpfr-title" />
      {start && <p className="sub e">Hedefine uygun 30 saniyelik ücretsiz örnekle başla.</p>}
      <div className="goal-options">
        {start ? <>
          {choice("Bir sınava hazırlanıyorum", "yks", () => go(STEP.goal, "f"))}
          {choice("Bir konuyu öğrenmek istiyorum", "genel", () => chooseTarget({goal:"genel", detail:""}))}
          <button type="button" className="lk" onClick={event => openSheet("login", event.currentTarget)}>
            {COPY.haveAccount} <b>{COPY.login}</b>
          </button>
        </> : examBranch === "exam" ? <>
          {choice("Okul veya üniversite sınavı", "okul", () => setExamBranch("school"))}
          {choice("Merkezî sınav", "yks", () => setExamBranch("central"))}
          {!sheetOpen && <GuestGoalInput onChoose={text => {
            const target = parseGuestGoal(text);
            if (!target) return false;
            chooseTarget(target, true);
            return true;
          }} />}
        </> : examBranch === "school" ? <>
          {choice("Yazılı", "okul", () => chooseTarget({goal:"okul",detail:""}))}
          {choice("Vize veya final", "uni", () => chooseTarget({goal:"uni",detail:""}))}
        </> : <div className="fr2-directory grid grid-cols-2 gap-2">
          {[{id:"yks",title:"YKS"}, {id:"lgs",title:"LGS"}, ...DETAILS.akad].map(item =>
            <button key={item.id} type="button" className="opt tile tall e" onClick={() =>
              chooseTarget({goal:item.id === "yks" || item.id === "lgs" ? "yks" : "akad",detail:item.id})}>
              <span className="tx"><b>{item.title}</b></span>
            </button>)}
        </div>}
      </div>
    </div>;
  } else if (step === STEP.welcome) {
    screen = (
      <div className="scr" style={{ paddingTop: 6 }}>
        <div className="e" style={{ display: "flex", alignItems: "center", gap: 10 }}>
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src="/logo-mark.png" alt="" width={38} height={38} style={{ display: "block" }} />
          <span style={{ fontWeight: 700, fontSize: 17, letterSpacing: "-.02em" }}>{COPY.brand}</span>
        </div>
        <div className="fr2-welcome">
          <div className="paper e fr2-note" style={delay(180)} aria-hidden="true">
            <span className="mono">Defterinden · Fizik</span>
            <div className="hw">G = m × g</div>
            <span>Bu örnekte g = 10 m/s²</span>
          </div>
          <div>
            <Headline source={guided ? draft ? "~Tekrar/*hoş geldin.*" : "~Hedefini seç./Bilge ile *dene.*" : headlineFor(step, answers)} size={36} id="cpfr-title" />
            <p className="sub e" style={delay(280)}>{guided ? draft ? "Ayrıntılarını görmek için planını aç." : "Hedefini seç, Bilge ile 30 saniyelik örneğe başla." : "Bilge, defterinden bir sayfayı adım adım anlatsın."}</p>
          </div>
          <button
            type="button"
            className="fr-preview-link fr2-sample"
            aria-haspopup={guided && !draft ? undefined : "dialog"}
            aria-label={guided && draft ? "Kaldığım yerden devam et" : "Örnek ders · 30 saniye"}
            onClick={event => {
              if (guided && !draft) return forward(event);
              setResume(guided && Boolean(draft));
              openSheet("preview", event.currentTarget);
            }}
          >
            <span className="fr2-sample-label">
              {guided && draft ? <strong>Kaldığım yerden devam et</strong> : <><strong>Örnek ders</strong><span className="mono">30 sn</span></>}
            </span>
            <span className="fr2-sound" aria-hidden>
              <Icon name="play" size={18} />
              <svg viewBox="0 0 296 38" preserveAspectRatio="none" fill="none" stroke="currentColor" strokeWidth="3" strokeLinecap="round">
                {[7,10,19,25,14,5,14,24,33,18,10,13,18,21,8,6,14,18,10,12,29,32,15,8,11,23,26,19,8,10,23,14,17,10,7,16,18,31,17,22,11,16,21,16,10,8,14,6,9].map((height, i) =>
                  <path key={i} d={`M${i * 6 + 3} ${19 - height / 2}v${height}`} />
                )}
              </svg>
            </span>
            <span>{guided ? draft ? "Planın bu cihazda saklı." : "Dersini sen seç." : "Kütleyi yer çekimi ivmesiyle çarpalım."}</span>
          </button>
        </div>
      </div>
    );
  } else if (step === STEP.name) {
    screen = (
      <div className="scr">
        <Headline source={headlineFor(step, answers)} id="cpfr-title" />
        <p className="sub e" style={delay(230)}>
          {subFor(step, answers)}
        </p>
        <div className="e" style={{ ...delay(340), marginTop: 38 }}>
          <input
            className="nm"
            type="text"
            aria-label={COPY.nameLabel}
            placeholder={COPY.namePlaceholder}
            value={answers.name}
            onChange={(event) => answer({ name: event.target.value })}
            onKeyDown={(event) => nextOnEnter(event, () => {
              if (!blocked) forward();
            })}
            autoComplete="given-name"
            enterKeyHint="next"
            maxLength={18}
          />
          <div className="ul">
            <i style={{ width: `${Math.min(100, answers.name.length * 14)}%` }} />
          </div>
        </div>
        <div className="e" style={{ ...delay(440), display: "flex", gap: 10, alignItems: "flex-end", marginTop: 30 }}>
          <span className="av">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src="/logo-mark.png" alt="" width={24} height={24} />
          </span>
          {/* Tanışma ekranının yerine: ad yazılınca öğretmen adıyla selam verir (`aria-live`, yazdıkça değişir). */}
          <div className="bub ai" aria-live="polite">
            {teacherGreeting(answers.name)}
          </div>
        </div>
      </div>
    );
  } else if (step === STEP.goal || step === STEP.source) {
    screen = (
      <div className={step === STEP.goal ? "scr goal-screen" : "scr"}>
        <Headline source={headlineFor(step, answers)} id="cpfr-title" />
        <p className="sub e" style={delay(230)}>
          {subFor(step, answers)}
        </p>
        <div className={step === STEP.goal ? "goal-options" : "source-options"}>
          {step === STEP.goal
            ? GOALS.map((item, index) => {
                const on = answers.goal === item.id;
                return (
                  <button
                    key={item.id}
                    type="button"
                    className={`opt big e${on ? " on" : ""}`}
                    aria-pressed={on}
                    style={delay(240 + index * 55)}
                    onClick={() => {
                      if (busy.current) return;
                      void triggerHaptic("light");
                      setAnswers((current) => withGoal(current, item.id));
                    }}
                  >
                    <span className="tl" data-hue={item.hue}>
                      <Icon name={GOAL_ICON[item.id]} />
                    </span>
                    <span className="tx">
                      <b>{item.title}</b>
                      <i>{item.hint}</i>
                    </span>
                    <CheckDot />
                  </button>
                );
              })
            : null}
          {step === STEP.source
            ? SOURCES.map((item, index) => {
                const on = answers.source === item.id;
                return (
                  <button key={item.id} type="button" className={`opt big e${on ? " on" : ""}`} aria-pressed={on} style={delay(240 + index * 55)} onClick={() => pick({ source: item.id })}>
                    <span className="tl" data-hue={item.hue}>
                      <Icon name={item.id as IconName} />
                    </span>
                    <span className="tx">
                      <b>{item.title}</b>
                      <i>{item.hint}</i>
                    </span>
                    <CheckDot />
                  </button>
                );
              })
            : null}
        </div>
      </div>
    );
  } else if (step === STEP.detail) {
    screen = (
      <div className="scr">
        <Headline source={headlineFor(step, answers)} id="cpfr-title" />
        <p className="sub e" style={delay(230)}>
          {subFor(step, answers)}
        </p>
        <div className="fr2-directory" style={{ display: "grid", gridTemplateColumns: "repeat(2,minmax(0,1fr))", gap: 9, marginTop: 22 }}>
          {DETAILS[answers.goal || "okul"].map((item, index) => {
            const on = answers.detail === item.id;
            return (
              <button
                key={item.id}
                type="button"
                className={`opt tile tall e${on ? " on" : ""}`}
                aria-pressed={on}
                style={delay(240 + index * 55)}
                onClick={() => pick({ detail: item.id, subjects: on ? answers.subjects : [] })}
              >
                <span className="tx">
                  <b>{item.title}</b>
                </span>
                <CheckDot />
              </button>
            );
          })}
        </div>
      </div>
    );
  } else if (step === STEP.focus) {
    // Sınava kalan süre ve zorlandığın dersler tek ekranda (10 Aralık 2026: iki anket adımı birleşti).
    const examDate = examDateOf(answers);
    const known = examDate && examDate.id !== "bilmem";
    screen = (
      <div className="scr">
        <Headline source={headlineFor(step, answers)} id="cpfr-title" />
        <p className="sub e" style={delay(230)}>
          {subFor(step, answers)}
        </p>
        <section className="e fs" style={delay(300)} aria-labelledby="cpfr-exam">
          <div className="fh">
            <span className="mono" id="cpfr-exam">
              {COPY.examLabel}
            </span>
            <span className="fv" aria-live="polite">
              {known ? (
                <>
                  <span className="num">{examDate.days}</span> <span className="mono">{COPY.daysLeft}</span>
                </>
              ) : examDate ? (
                <span className="mono">{COPY.daysUnknown}</span>
              ) : null}
            </span>
          </div>
          <div className="pills">
            {EXAM_DATES.map((item) => {
              const on = answers.examDate === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  className={`chip pk${on ? " on" : ""}`}
                  aria-pressed={on}
                  aria-label={item.title}
                  onClick={() => pick({ examDate: item.id })}
                >
                  {item.short}
                </button>
              );
            })}
          </div>
        </section>
        <section className="e fs" style={{ ...delay(380), marginTop: 22 }} aria-labelledby="cpfr-subjects">
          <div className="fh">
            <span className="mono" id="cpfr-subjects">
              {COPY.subjectsLabel}
            </span>
            <span className="mono">{COPY.subjectsHint}</span>
          </div>
          <div className="pills">
            {subjectsFor(answers.goal, answers.detail).map((item) => {
              const on = answers.subjects.includes(item.id);
              return (
                <button key={item.id} type="button" className={`chip pk${on ? " on" : ""}`} aria-pressed={on} onClick={() => pick({ subjects: toggled(answers.subjects, item.id) })}>
                  {on ? <Icon name="check" size={13} width={3} /> : null}
                  {item.title}
                </button>
              );
            })}
          </div>
        </section>
      </div>
    );
  } else if (step === STEP.demo) {
    const picked = answers.demoAnswer;
    screen = (
      <div className="scr">
        <div className="e">
          <span className="mono tag" style={{ background: "#ffffff14", color: "#D8D8DE" }}>
            {COPY.demoTag}
          </span>
        </div>
        <div style={{ height: 12, flex: "none" }} />
        <Headline source={headlineFor(step, answers)} id="cpfr-title" />
        <div className="e" style={{ ...delay(300), marginTop: 18 }}>
          <div className="paper" style={{ padding: "11px 16px 13px", transform: "rotate(-1.5deg)" }}>
            <div className="mono" style={{ color: "#8a8170" }}>
              {COPY.demoNote}
            </div>
            <div className="hw" style={{ fontSize: 27, lineHeight: 1.1, marginTop: 3 }}>
              Sınavda <span className="mk">g = 10 m/s²</span> alınacak!
            </div>
          </div>
        </div>
        <div className="e" style={{ ...delay(380), fontSize: 16, fontWeight: 600, letterSpacing: "-.01em", marginTop: 20 }}>
          {DEMO.question}
        </div>
        <div style={{ display: "grid", gridTemplateColumns: "repeat(3,minmax(0,1fr))", gap: 9, marginTop: 12 }}>
          {DEMO.options.map((option, index) => {
            const kind = !picked ? "idle" : option.id === picked ? (option.id === DEMO.correct ? "ok" : "bad") : option.id === DEMO.correct ? "miss" : "dim";
            const mark = kind === "ok" || kind === "miss" ? "✓ " : kind === "bad" ? "✕ " : "";
            const spoken = kind === "ok" ? "Doğru" : kind === "bad" ? "Yanlış" : kind === "miss" ? "Doğru cevap" : "";
            return (
              <button
                key={option.id}
                type="button"
                className="ans e"
                data-k={kind}
                disabled={Boolean(picked)}
                style={delay(440 + index * 60)}
                onClick={() => {
                  if (latest.current.answers.demoAnswer) return;
                  void triggerHaptic(option.id === DEMO.correct ? "success" : "warning");
                  answer({ demoAnswer: option.id });
                }}
              >
                <span className="mono" aria-hidden="true">
                  {mark}
                  {option.id}
                </span>
                <b>{option.title}</b>
                {spoken ? <span className="sr">{spoken}</span> : null}
              </button>
            );
          })}
        </div>
        {picked ? (
          <div style={{ display: "flex", flexDirection: "column", gap: 8, marginTop: 14 }} aria-live="polite">
            <div className="e" style={{ display: "flex", alignItems: "center", gap: 12, borderRadius: 16, background: "#0f0f12", boxShadow: "inset 0 0 0 1px #ffffff12", padding: "11px 14px" }}>
              <span style={{ width: 30, height: 30, borderRadius: "50%", background: "#F871711f", color: "#F87171", display: "flex", alignItems: "center", justifyContent: "center", flex: "none" }}>
                <Icon name="cross" size={14} width={3} />
              </span>
              <span className="tx">
                <b style={{ fontSize: 14, color: "#B4B4BD" }}>{COPY.demoGeneric}</b>
                <i>{COPY.demoGenericHint}</i>
              </span>
            </div>
            <div className="e" style={{ ...delay(140), display: "flex", alignItems: "center", gap: 12, borderRadius: 16, background: "#17171c", boxShadow: "inset 0 0 0 1px #34D39966", padding: "11px 14px" }}>
              <span style={{ width: 30, height: 30, borderRadius: "50%", background: "#34D399", color: "#050506", display: "flex", alignItems: "center", justifyContent: "center", flex: "none" }}>
                <Icon name="check" size={14} width={3.2} />
              </span>
              <span className="tx">
                <b style={{ fontSize: 14 }}>{COPY.demoOurs}</b>
                <i style={{ color: "#B4B4BD" }}>{COPY.demoOursHint}</i>
              </span>
            </div>
            <div className="e" style={{ ...delay(260), fontSize: 13, color: "#9A9AA4", padding: "0 2px" }}>
              {picked === DEMO.correct ? DEMO.right : DEMO.wrong}
            </div>
          </div>
        ) : null}
      </div>
    );
  } else if (step === STEP.minutes) {
    screen = (
      <div className="scr">
        <Headline source={headlineFor(step, answers)} id="cpfr-title" />
        <p className="sub e" style={delay(230)}>
          {subFor(step, answers)}
        </p>
        <div style={{ flex: 1, minHeight: 0, display: "flex", flexDirection: "column", alignItems: "center", justifyContent: "center", gap: 16 }}>
          <div className="e" style={{ ...delay(300), height: 34 }}>
            <span className={`rc ${reaction.index % 2 ? "b" : "a"}`}>{reaction.text}</span>
          </div>
          <div className="e" style={delay(360)}>
            <div
              className={`dial${ui.drag ? " dg" : ""}`}
              role="slider"
              tabIndex={0}
              aria-label={COPY.minutesLabel}
              aria-valuemin={MINUTES_MIN}
              aria-valuemax={MINUTES_MAX}
              aria-valuenow={answers.minutes}
              onPointerDown={(event) => {
                dragging.current = "dial";
                capture(event);
                patch({ drag: true });
                setDial(event, false);
              }}
              onPointerMove={(event) => {
                if (dragging.current === "dial") setDial(event, true);
              }}
              onPointerUp={endDrag}
              onPointerCancel={endDrag}
              onKeyDown={(event) => arrowKeys(event, (direction) => answer({ minutes: clampMinutes(latest.current.answers.minutes + direction * MINUTES_STEP) }))}
            >
              <svg width="252" height="252" viewBox="0 0 252 252" aria-hidden="true" style={{ display: "block", transform: "rotate(-90deg)" }}>
                <defs>
                  <linearGradient id="cpfr-dial" x1="0" y1="0" x2="252" y2="252" gradientUnits="userSpaceOnUse">
                    <stop offset="0" stopColor="#38BDF8" />
                    <stop offset=".35" stopColor="#A78BFA" />
                    <stop offset=".68" stopColor="#F0508A" />
                    <stop offset="1" stopColor="#FFA45C" />
                  </linearGradient>
                </defs>
                <circle cx="126" cy="126" r="104" fill="none" stroke="#141418" strokeWidth="22" />
                <path d={DIAL_TICKS_MINOR} stroke="#ffffff24" strokeWidth="1.5" strokeLinecap="round" />
                <path d={DIAL_TICKS_MAJOR} stroke="#ffffff59" strokeWidth="1.5" strokeLinecap="round" />
                <circle
                  className="arc"
                  cx="126"
                  cy="126"
                  r="104"
                  fill="none"
                  stroke="url(#cpfr-dial)"
                  strokeWidth="22"
                  strokeLinecap="round"
                  style={{ strokeDasharray: `${((DIAL_LENGTH * answers.minutes) / MINUTES_MAX).toFixed(1)} 999` }}
                />
              </svg>
              <div className="kn" style={{ transform: `rotate(${Math.round((answers.minutes / MINUTES_MAX) * 360)}deg)` }}>
                <i />
              </div>
              <div style={{ position: "absolute", inset: 0, display: "flex", flexDirection: "column", alignItems: "center", justifyContent: "center", pointerEvents: "none" }}>
                <div style={{ fontSize: 66, fontWeight: 700, letterSpacing: "-.05em", lineHeight: 1, fontVariantNumeric: "tabular-nums" }}>{answers.minutes}</div>
                <div className="mono" style={{ color: "#8F8F99", marginTop: 6 }}>
                  {COPY.perDay}
                </div>
              </div>
            </div>
          </div>
          <div className="e" style={{ ...delay(440), fontSize: 14, color: "#9A9AA4" }}>
            {COPY.weekly}{" "}
            <span className="num" style={{ fontSize: 17 }}>
              {weekly}
            </span>{" "}
            {COPY.weeklyTail}
          </div>
        </div>
      </div>
    );
  } else if (step === STEP.commit) {
    const parts = dayParts(answers.minutes);
    screen = (
      <div className="scr">
        <Headline source={headlineFor(step, answers)} id="cpfr-title" />
        <p className="sub e" style={delay(230)}>
          {subFor(step, answers)}
        </p>
        <div className="e" style={{ ...delay(320), borderRadius: 22, background: "#0f0f12", boxShadow: "inset 0 0 0 1px #ffffff12", padding: 18, marginTop: 24 }}>
          <div className="mono" style={{ color: "#8F8F99" }}>
            {answers.minutes} dakika nasıl geçer
          </div>
          <div style={{ display: "flex", gap: 4, height: 14, marginTop: 14 }} aria-hidden="true">
            {parts.map((part) => (
              <div key={part.title} style={{ flex: `${Math.max(part.minutes, 1)} 1 0`, borderRadius: 6, background: part.color }} />
            ))}
          </div>
          <div style={{ display: "flex", flexDirection: "column", marginTop: 12 }}>
            {parts.map((part) => (
              <div key={part.title} style={{ display: "flex", alignItems: "center", gap: 10, minHeight: 38 }}>
                <span style={{ width: 8, height: 8, borderRadius: "50%", background: part.color, flex: "none" }} />
                <span style={{ flex: 1, fontSize: 14.5, fontWeight: 500 }}>{part.title}</span>
                <span style={{ fontSize: 14.5, fontWeight: 600, fontVariantNumeric: "tabular-nums" }}>{part.minutes} dk</span>
              </div>
            ))}
          </div>
        </div>
        <p className="e" style={{ ...delay(420), margin: "16px 2px 0", fontSize: 13.5, lineHeight: 1.5, color: "#9A9AA4" }}>
          {COPY.commitNote}
        </p>
      </div>
    );
  } else if (step === STEP.time) {
    screen = (
      <div className="scr">
        <Headline source={headlineFor(step, answers)} id="cpfr-title" />
        <p className="sub e" style={delay(230)}>
          {subFor(step, answers)}
        </p>
        <div style={{ flex: 1, minHeight: 0, display: "flex", flexDirection: "column", justifyContent: "center", gap: 26 }}>
          <div className="e" style={{ ...delay(300), display: "flex", flexDirection: "column", alignItems: "center", gap: 6 }}>
            <Icon name={slot.icon} size={30} width={1.7} color="#fff" />
            <div aria-live="polite" style={{ fontSize: 34, fontWeight: 700, letterSpacing: "-.035em", lineHeight: 1.1, marginTop: 4 }}>
              {slot.title}
            </div>
            <div className="mono" style={{ color: "#C9C9D1", fontSize: 12 }}>
              {hourRange(answers.startHour)}
            </div>
            <div style={{ color: "#B4B4BD", fontSize: 13, lineHeight: 1.4, textAlign: "center", marginTop: 6, maxWidth: 300 }}>
              {reminderLine(answers.startHour)}
            </div>
          </div>
          <div className="e" style={delay(380)}>
            <div
              className={`trk${ui.drag ? " dg" : ""}`}
              role="slider"
              tabIndex={0}
              aria-label={COPY.timeLabel}
              aria-valuemin={HOUR_MIN}
              aria-valuemax={HOUR_MAX}
              aria-valuenow={answers.startHour}
              aria-valuetext={hourRange(answers.startHour)}
              style={{ "--fr-h": (answers.startHour - HOUR_MIN) / 18 } as CSSProperties}
              onPointerDown={(event) => {
                dragging.current = "track";
                capture(event);
                patch({ drag: true });
                setTrack(event);
              }}
              onPointerMove={(event) => {
                if (dragging.current === "track") setTrack(event);
              }}
              onPointerUp={endDrag}
              onPointerCancel={endDrag}
              onKeyDown={(event) => arrowKeys(event, (direction) => answer({ startHour: clampHour(latest.current.answers.startHour + direction * 0.5) }))}
            >
              <div className="thr" />
              <div className="win">
                <div className="day" />
              </div>
            </div>
            <div className="mono" aria-hidden="true" style={{ display: "flex", justifyContent: "space-between", color: "#6F6F79", marginTop: 8, padding: "0 2px" }}>
              {["06", "09", "12", "15", "18", "21", "24"].map((label) => (
                <span key={label}>{label}</span>
              ))}
            </div>
          </div>
          <div className="e" style={{ ...delay(460), display: "flex", flexWrap: "wrap", gap: 5, justifyContent: "center" }}>
            {slots.map((item) => {
              const on = item.id === slot.id;
              return (
                <button key={item.id} type="button" className={`chip tc${on ? " on" : ""}`} aria-pressed={on} onClick={() => pick({ startHour: item.preset })}>
                  {item.title}
                </button>
              );
            })}
          </div>
        </div>
      </div>
    );
  } else if (step === STEP.style) {
    // Öğretmen karakteri (10 Aralık 2026, PR-3): adım sayısı 12 kalır; anlatım yöntemi varsayılanla kalır.
    screen = (
      <div className="scr">
        <Headline source={headlineFor(step, answers)} id="cpfr-title" />
        <p className="sub e" style={delay(230)}>
          {subFor(step, answers)}
        </p>
        <div
          ref={carouselRef}
          className="e chs"
          style={delay(300)}
          role="radiogroup"
          aria-label={COPY.characterLabel}
          onScroll={onCarouselScroll}
          data-character-carousel
        >
          {TEACHER_CHARACTERS.map((item, index) => {
            const on = item.id === character.id;
            return (
              <button
                key={item.id}
                type="button"
                role="radio"
                aria-checked={on}
                tabIndex={on ? 0 : -1}
                className={`chc${on ? " on" : ""}`}
                data-character={item.id}
                onClick={() => pickCharacter(item.id, true)}
                onKeyDown={(event) => onCharacterKey(event, index)}
              >
                <CharacterRibbon shape={item.id} from={item.hue.from} to={item.hue.to} size={112} />
                <b>{item.name}</b>
                <span className="mono">{item.tag}</span>
              </button>
            );
          })}
        </div>
        <p className="e chb" style={delay(360)}>
          {character.blurb}
        </p>
        <div className="e chx" style={delay(420)}>
          <div className="bub me">{CHARACTER_SAMPLE_QUESTION}</div>
          <div style={{ display: "flex", gap: 9, alignItems: "flex-end" }}>
            <span className="av">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src="/logo-mark.png" alt="" width={24} height={24} />
            </span>
            <div className="bub ai" style={{ flex: 1 }}>
              <Typed text={character.sample} count={ui.styleTyped} />
            </div>
          </div>
        </div>
        <button
          type="button"
          className="e chl"
          style={delay(480)}
          aria-pressed={sample.playing === character.id}
          onClick={() => sample.toggle(character.id)}
        >
          <Icon name={sample.playing === character.id ? "pause" : "play"} size={16} width={2.2} />
          {sample.playing === character.id ? COPY.characterStop : COPY.characterListen}
        </button>
      </div>
    );
  } else if (building) {
    screen = (
      <div className="scr mid">
        <div className="e" style={{ alignSelf: "stretch", display: "flex", alignItems: "center", justifyContent: "space-between" }}>
          <span className="mono" style={{ color: "#C9C9D1" }}>
            {COPY.building}
          </span>
          <button type="button" className="chip hit" style={{ height: 36 }} onClick={showPlan}>
            {COPY.skip}
          </button>
        </div>
        <div className="e" style={{ ...delay(150), position: "relative", width: 196, height: 196, marginTop: 26, flex: "none" }}>
          <svg width="196" height="196" viewBox="0 0 196 196" aria-hidden="true" style={{ display: "block", transform: "rotate(-90deg)" }}>
            <circle cx="98" cy="98" r="86" fill="none" stroke="#141418" strokeWidth="10" />
            <circle className="ring" cx="98" cy="98" r="86" fill="none" stroke="url(#cpfr-rb)" strokeWidth="10" strokeLinecap="round" style={{ strokeDasharray: `${((RING_LENGTH * ui.progress) / 100).toFixed(1)} 999` }} />
          </svg>
          <div role="progressbar" aria-label={COPY.buildingLabel} aria-valuemin={0} aria-valuemax={100} aria-valuenow={ui.progress} style={{ position: "absolute", inset: 0, display: "flex", alignItems: "center", justifyContent: "center" }}>
            <span style={{ fontSize: 50, fontWeight: 700, letterSpacing: "-.04em", fontVariantNumeric: "tabular-nums" }}>%{ui.progress}</span>
          </div>
        </div>
        <div style={{ display: "flex", flexDirection: "column", gap: 12, marginTop: 26, alignSelf: "stretch", textAlign: "left", padding: "0 6px" }}>
          {buildItems(answers.minutes).map((item) => {
            const done = ui.progress >= item.at;
            return (
              <div key={item.text} style={{ display: "flex", alignItems: "center", gap: 12, opacity: done ? 1 : 0.42, transition: "opacity .5s" }}>
                <span style={{ width: 20, height: 20, borderRadius: "50%", flex: "none", display: "flex", alignItems: "center", justifyContent: "center", background: done ? "#fff" : "transparent", boxShadow: `inset 0 0 0 1.5px ${done ? "#fff" : "#ffffff40"}`, transition: "background .3s" }}>
                  {done ? <Icon name="check" size={11} width={3.6} color="#050506" /> : null}
                </span>
                <span style={{ fontSize: 14, lineHeight: 1.3 }}>{item.text}</span>
              </div>
            );
          })}
        </div>
        <div style={{ alignSelf: "stretch", marginTop: "auto", paddingTop: 20, textAlign: "left" }}>
          <div className="mono" style={{ color: "#8F8F99", marginBottom: 9 }}>
            {COPY.waiting}
          </div>
          <BuildVignette index={vignette} />
          <div style={{ display: "flex", gap: 5, justifyContent: "center", marginTop: 12 }} aria-hidden="true">
            {[0, 1, 2].map((dot) => (
              <i key={dot} style={{ width: dot === vignette ? 18 : 5, height: 5, borderRadius: 5, background: dot === vignette ? "#fff" : "#ffffff33", transition: "width .4s cubic-bezier(.22,1,.36,1),background .4s" }} />
            ))}
          </div>
        </div>
      </div>
    );
  } else if (step === STEP.ready) {
    const barHeight = Math.max(12, Math.min(44, Math.round((answers.minutes / MINUTES_MAX) * 44) + 8));
    const focus = answers.subjects.length ? answers.subjects : [COPY.allSubjects];
    const cell: CSSProperties = { borderRadius: 18, background: "#141418", padding: "12px 14px" };
    const firstStep = sourceOf(answers);
    screen = (
      <div className="scr">
        <Headline source={headlineFor(step, answers)} id="cpfr-title" />
        <div className="e pc" style={{ ...delay(300), borderRadius: 26, background: "#0d0d10", boxShadow: "inset 0 0 0 1px #ffffff14,0 30px 60px -30px #000", padding: 8, marginTop: 20, display: "flex", flexDirection: "column", gap: 8 }}>
          <div style={{ ...cell, display: "flex", alignItems: "center", gap: 12 }}>
            <Initial name={name} size={44} />
            <span className="tx">
              <b>{name || "Senin planın"}</b>
              <i>{profileLine(answers)}</i>
            </span>
            <span className="mono tag" style={{ background: "#34D39926", color: "#6EE7B7" }}>
              {COPY.readyTag}
            </span>
          </div>
          <div style={{ display: "grid", gridTemplateColumns: "repeat(2,minmax(0,1fr))", gap: 8 }}>
            <div style={cell}>
              <div className="mono" style={{ color: "#8F8F99" }}>
                {COPY.studyTime}
              </div>
              <div style={{ fontSize: 16, fontWeight: 600, marginTop: 6 }}>{slot.title}</div>
              <div style={{ fontSize: 12.5, color: "#8F8F99", marginTop: 2 }}>{hourRange(answers.startHour)}</div>
            </div>
            <div style={cell}>
              <div className="mono" style={{ color: "#8F8F99" }}>
                {COPY.teacher}
              </div>
              <div style={{ fontSize: 16, fontWeight: 600, marginTop: 6 }}>{character.name}</div>
              <div style={{ fontSize: 12.5, color: "#8F8F99", marginTop: 2 }}>{character.tag}</div>
            </div>
          </div>
          <div style={{ ...cell, padding: "13px 14px" }}>
            <div style={{ display: "flex", alignItems: "flex-end", justifyContent: "space-between" }}>
              <div>
                <div className="mono" style={{ color: "#8F8F99" }}>
                  {COPY.dailyGoal}
                </div>
                <div style={{ marginTop: 4 }}>
                  <span className="num" style={{ fontSize: 32, lineHeight: 1 }}>
                    {answers.minutes}
                  </span>
                  <span style={{ fontSize: 14, color: "#B4B4BD", fontWeight: 500 }}> {COPY.perDay}</span>
                </div>
              </div>
              <div style={{ textAlign: "right" }}>
                <span className="mono tag" style={{ background: "#ffffff14", color: "#E7E7EC" }}>
                  {COPY.lockedTag}
                </span>
                <div style={{ fontSize: 12.5, color: "#8F8F99", marginTop: 6 }}>haftada {weekly}</div>
              </div>
            </div>
            <div className="wk" style={{ display: "flex", justifyContent: "space-between", marginTop: 12 }} aria-hidden="true">
              {WEEK_DAYS.map((day, index) => (
                <div key={day} style={{ display: "flex", flexDirection: "column", alignItems: "center", gap: 5 }}>
                  <div style={{ width: 28, height: 44, borderRadius: 9, background: "#1d1d22", display: "flex", alignItems: "flex-end", overflow: "hidden" }}>
                    <div className="e" style={{ ...delay(500 + index * 60), width: "100%", height: barHeight, borderRadius: 9, background: WEEK_COLORS[index] }} />
                  </div>
                  <span className="mono" style={{ fontSize: 9, color: "#7C7C86" }}>
                    {day}
                  </span>
                </div>
              ))}
            </div>
          </div>
          <div style={{ display: "grid", gridTemplateColumns: firstStep ? "repeat(2,minmax(0,1fr))" : "minmax(0,1fr)", gap: 8 }}>
            <div style={cell}>
              <div className="mono" style={{ color: "#8F8F99" }}>
                {COPY.focus}
              </div>
              <div style={{ display: "flex", flexWrap: "wrap", gap: 6, marginTop: 8 }}>
                {focus.map((subject) => (
                  <span key={subject} style={{ height: 28, padding: "0 11px", borderRadius: 999, background: "#1f1f25", fontSize: 12.5, fontWeight: 600, display: "flex", alignItems: "center" }}>
                    {subject}
                  </span>
                ))}
              </div>
            </div>
            {firstStep ? (
              <div style={cell} data-first-step={firstStep.id}>
                <div className="mono" style={{ color: "#8F8F99" }}>
                  {COPY.firstStep}
                </div>
                <div style={{ display: "flex", alignItems: "center", gap: 8, marginTop: 8 }}>
                  <span className="tl" data-hue={firstStep.hue} style={{ width: 28, height: 28, borderRadius: 9 }}>
                    <Icon name={firstStep.id as IconName} size={15} />
                  </span>
                  <span style={{ fontSize: 14, fontWeight: 600, lineHeight: 1.2 }}>{firstStep.title}</span>
                </div>
                <div style={{ fontSize: 12, color: "#8F8F99", marginTop: 6, lineHeight: 1.3 }}>{COPY.firstStepWait}</div>
              </div>
            ) : null}
          </div>
        </div>
      </div>
    );
  }

  /* "overflow: clip" tanımayan eski WebView'de odak kökü kaydırabilir: kök hep (0, 0)'da kalır. */
  const pinRoot = (event: UIEvent<HTMLDivElement>) => {
    const el = event.currentTarget;
    if (event.target !== el) return;
    if (el.scrollLeft !== 0) el.scrollLeft = 0;
    if (el.scrollTop !== 0) el.scrollTop = 0;
  };

  return (
    <div className={`cpfr ${scene} ${FIRST_RUN_FONT_CLASS}`} {...(intro && studioScreen(intro))} data-d={ui.dir} data-p={platform} data-step={step} data-phase={step === STEP.ready ? ui.phase : undefined} role="dialog" aria-modal="true" aria-labelledby="cpfr-title" style={rootStyle} onScroll={pinRoot} ref={rootRef}>
      <FirstRunRibbon />
      {step === STEP.time ? <div className="tg" style={{ background: slot.color }} /> : null}
      <div className="vg" />

      {showTop ? (
        <div className="top" inert={sheetOpen || undefined}>
          <button type="button" className="ib" aria-label={COPY.back} onClick={() => void back()}>
            <Icon name={platform === "android" ? "backAndroid" : "backIos"} size={20} width={2.2} />
          </button>
          <div style={{ flex: 1, display: "flex", gap: 5 }} role="progressbar" aria-label={`Kurulum ilerlemesi: ${segments.name}, ${progressLabel}`} aria-valuemin={0} aria-valuemax={100} aria-valuenow={progress}>
            {segments.fills.map((fill, index) => (
              <div key={index} className="sg">
                <i style={{ width: `${fill}%` }} />
              </div>
            ))}
          </div>
          <div className="mono" style={{ minWidth: 66, textAlign: "right", color: "#8F8F99" }}>
            {segments.name}
          </div>
        </div>
      ) : (
        <div className="notop" />
      )}

      <div className={`st${ui.leaving ? " out" : ""}`} key={step === STEP.ready ? `ready-${ui.phase}` : step} inert={sheetOpen || undefined}>
        {screen}
      </div>

      {step === STEP.commit ? (
        <div className="bot e" style={delay(500)}>
          <div
            className={`sl${ui.drag ? " dg" : ""}`}
            style={{ "--fr-s": ui.slide } as CSSProperties}
            onPointerDown={(event) => {
              const box = event.currentTarget.getBoundingClientRect();
              if (event.clientX - box.left > 96 + latest.current.ui.slide * (box.width - 62)) return;
              dragging.current = "slide";
              capture(event);
              patch({ drag: true });
            }}
            onPointerMove={(event) => {
              if (dragging.current === "slide") setSlide(event);
            }}
            onPointerUp={() => {
              if (dragging.current !== "slide") return;
              dragging.current = "";
              if (latest.current.ui.slide > 0.8) lock();
              else patch({ slide: 0, drag: false });
            }}
            onPointerCancel={() => {
              dragging.current = "";
              patch({ slide: 0, drag: false });
            }}
          >
            <div className="fl" />
            <div className="lb" aria-hidden="true">
              {COPY.slide}
            </div>
            <button
              type="button"
              className="kb"
              aria-label={COPY.slideLabel}
              onClick={(event) => {
                // Klavye ve ekran okuyucu (detail 0) tek basışla kilitler; parmakla kaydırmak gerekir.
                if (event.detail === 0) lock();
              }}
            >
              <Icon name="arrow" width={2.4} />
            </button>
          </div>
        </div>
      ) : null}
      {showBottom ? (
        <div className={step === STEP.name ? "bot name-actions" : "bot"} inert={sheetOpen || undefined}>
          <div style={{ display: "flex", gap: 8 }}>
            {SKIPPABLE.includes(step) ? (
              <button type="button" className="gh" onClick={forward}>
                {COPY.skip}
              </button>
            ) : null}
            <button type="button" className={`cta${moment ? " mo" : ""}`} disabled={blocked} onClick={forward}>
              {ctaLabel}
              <Icon name="arrow" size={18} width={2.2} />
            </button>
          </div>
          {step === STEP.welcome || (guided && step === STEP.name && saveApproved) ? (
            <button type="button" className="lk" onClick={(event) => openSheet("login", event.currentTarget)}>
              {COPY.haveAccount} <b>{COPY.login}</b>
            </button>
          ) : null}
          {step === STEP.ready ? (
            <button type="button" className="lk" onClick={() => finish("/ornek")}>
              {COPY.sampleLead} <b>{COPY.sampleStrong}</b>
            </button>
          ) : null}
        </div>
      ) : null}
      {!showBottom && step !== STEP.commit ? <div className="nobot" /> : null}

      {ui.reveal > 0 ? (
        <div className={`rv${ui.reveal === 2 ? " go" : ""}`} role="status">
          <div className="rvc">
            <Icon name="check" size={44} width={2.6} color="#C2278F" />
          </div>
          <div className="e" style={{ ...delay(650), fontSize: 30, fontWeight: 700, letterSpacing: "-.03em", marginTop: 28 }}>
            {COPY.locked}
          </div>
          <div className="e mono" style={{ ...delay(760), fontSize: 12, marginTop: 8, color: "#fff" }}>
            {answers.minutes} {COPY.perDay}
          </div>
        </div>
      ) : null}
      {ui.wipe ? <div className="wp" aria-hidden="true" /> : null}

      {ui.sheet ? (
        <>
          <div className={`scrim${ui.sheetOut ? " out" : ""}`} onClick={closeSheet} />
          <div
            ref={sheetRef}
            tabIndex={-1}
            className={`sheet${ui.sheetOut ? " out" : ""}`}
            {...(panel && studioScreen(panel))}
            data-sheet={ui.sheet}
            role="dialog"
            aria-modal="true"
            aria-label={ui.sheet === "preview" ? "Örnek ders" : ui.sheet === "exit" ? COPY.exitLabel : ui.sheet === "login" || ui.sheet === "email" ? COPY.login : general ? COPY.generalSaveLabel : COPY.saveLabel}
            aria-busy={signupBusy || checkingAccount || undefined}
          >
            <div className="grip" />
            {ui.sheet === "preview" ? (
              <>
                <button type="button" className="ib sx" aria-label={COPY.close} onClick={closeSheet}>
                  <Icon name="cross" size={16} width={2.4} />
                </button>
                {guided ? <GuestLesson answers={answers} preferred={preferred} unmatchedTopic={unmatchedTopic} closing={ui.sheetOut || ui.leaving || checkingAccount} resume={resume ? draft : null}
                  onSave={next => void saveGuestPlan(next)} /> : <FirstLessonPreview closing={ui.sheetOut || ui.leaving} onContinue={() => {
                  patch({ sheet: "" });
                  forward();
                }} />}
              </>
            ) : ui.sheet === "exit" ? (
              <>
                <SheetTitle source={COPY.exitTitle} />
                <p className="sub" style={{ fontSize: 14 }}>
                  {COPY.exitBody}
                </p>
                <div style={{ display: "flex", flexDirection: "column", gap: 6, marginTop: 20 }}>
                  <button type="button" className="cta mo" style={{ flex: "none" }} onClick={() => openSheet("save")}>
                    {COPY.exitStay}
                  </button>
                  <button
                    type="button"
                    className="sb k"
                    onClick={() => {
                      clearFirstRunAnswers();
                      setAnswers(EMPTY_ANSWERS);
                      patch({ sheet: "", sheetOut: false });
                      go(STEP.welcome, "b", true);
                    }}
                  >
                    {COPY.exitLeave}
                  </button>
                </div>
              </>
            ) : ui.sheet === "signup" ? (
              <>
                <button type="button" className="ib sx" aria-label={COPY.close} onClick={closeSheet}>
                  <Icon name="cross" size={16} width={2.4} />
                </button>
                <SheetTitle source={COPY.signupTitle} padded />
                <p className="sub" style={{ fontSize: 14 }}>
                  {COPY.signupBody}
                </p>
                <form className="lf" onSubmit={(event) => void emailSignUp(event)}>
                  <label className="fl2">
                    <span className="mono">{COPY.emailLabel}</span>
                    <input
                      className="fi"
                      type="email"
                      inputMode="email"
                      autoComplete="email"
                      autoCapitalize="none"
                      spellCheck={false}
                      required
                      enterKeyHint="next"
                      value={signupEmail}
                      onChange={(event) => setSignupEmail(event.target.value)}
                      onKeyDown={(event) => nextOnEnter(event, () => passwordRef.current?.focus())}
                      aria-invalid={signupError ? true : undefined}
                    />
                  </label>
                  <div className="fl2">
                    <label className="mono" htmlFor="cpfr-signup-password">
                      {COPY.passwordLabel}
                    </label>
                    <span className="pw">
                      <input
                        id="cpfr-signup-password"
                        ref={passwordRef}
                        className="fi"
                        type={signupShow ? "text" : "password"}
                        autoComplete="new-password"
                        required
                        minLength={8}
                        enterKeyHint="go"
                        value={signupPassword}
                        onChange={(event) => setSignupPassword(event.target.value)}
                        aria-invalid={signupError ? true : undefined}
                        aria-describedby={signupError ? "cpfr-signup-error" : undefined}
                      />
                      <button type="button" className="eye" aria-label={signupShow ? COPY.hidePassword : COPY.showPassword} aria-pressed={signupShow} onClick={() => setSignupShow((current) => !current)}>
                        <Icon name={signupShow ? "eyeOff" : "eye"} size={18} width={1.9} />
                      </button>
                    </span>
                  </div>
                  {signupError ? (
                    <p className="fe" id="cpfr-signup-error" role="alert">
                      {signupError}
                    </p>
                  ) : null}
                  <button type="submit" className="cta" style={{ flex: "none", marginTop: 6 }} disabled={signupBusy} aria-busy={signupBusy}>
                    {signupBusy ? COPY.creatingAccount : COPY.createAccount}
                  </button>
                </form>
                {oauth ? (
                  <div className="la">
                    <button type="button" className="lk" onClick={() => patch({ sheet: "save" })}>
                      {COPY.otherSignupWays}
                    </button>
                  </div>
                ) : null}
              </>
            ) : ui.sheet === "email" ? (
              <>
                <button type="button" className="ib sx" aria-label={COPY.close} onClick={closeSheet}>
                  <Icon name="cross" size={16} width={2.4} />
                </button>
                <SheetTitle source={COPY.emailTitle} padded />
                <p className="sub" style={{ fontSize: 14 }}>
                  {COPY.emailBody}
                </p>
                <form className="lf" onSubmit={(event) => void emailSignIn(event)} noValidate={false}>
                  <label className="fl2">
                    <span className="mono">{COPY.emailLabel}</span>
                    <input
                      className="fi"
                      type="email"
                      inputMode="email"
                      autoComplete="email"
                      autoCapitalize="none"
                      spellCheck={false}
                      required
                      enterKeyHint="next"
                      value={login.email}
                      onChange={(event) => login.setEmail(event.target.value)}
                      onKeyDown={(event) => nextOnEnter(event, () => passwordRef.current?.focus())}
                      aria-invalid={login.error ? true : undefined}
                    />
                  </label>
                  <div className="fl2">
                    <label className="mono" htmlFor="cpfr-login-password">
                      {COPY.passwordLabel}
                    </label>
                    <span className="pw">
                      <input
                        id="cpfr-login-password"
                        ref={passwordRef}
                        className="fi"
                        type={login.showPassword ? "text" : "password"}
                        autoComplete="current-password"
                        required
                        enterKeyHint="go"
                        value={login.password}
                        onChange={(event) => login.setPassword(event.target.value)}
                        aria-invalid={login.error ? true : undefined}
                        aria-describedby={login.error ? "cpfr-login-error" : undefined}
                      />
                      <button type="button" className="eye" aria-label={login.showPassword ? COPY.hidePassword : COPY.showPassword} aria-pressed={login.showPassword} onClick={login.toggleShowPassword}>
                        <Icon name={login.showPassword ? "eyeOff" : "eye"} size={18} width={1.9} />
                      </button>
                    </span>
                  </div>
                  {login.error ? (
                    <p className="fe" id="cpfr-login-error" role="alert">
                      {login.error}
                    </p>
                  ) : null}
                  {login.googleHint ? (
                    <p className="fh2" role="status">
                      {login.googleHint}
                    </p>
                  ) : null}
                  {login.unconfirmed ? (
                    <p className="fh2" role="status">
                      {COPY.unconfirmedLead}{" "}
                      <a href="/email-dogrula" onClick={() => markFirstRunSeen()}>
                        {COPY.unconfirmedLink}
                      </a>
                    </p>
                  ) : null}
                  <button type="submit" className="cta" style={{ flex: "none", marginTop: 6 }} disabled={login.loading} aria-busy={login.loading}>
                    {login.loading ? COPY.signingIn : COPY.signIn}
                  </button>
                </form>
                <div className="la">
                  <button type="button" className="lk" onClick={() => finish("/sifremi-unuttum")}>
                    {COPY.forgot}
                  </button>
                  {oauth ? (
                    <button type="button" className="lk" onClick={() => patch({ sheet: "login" })}>
                      {COPY.otherWays}
                    </button>
                  ) : null}
                </div>
              </>
            ) : (
              <>
                <button type="button" className="ib sx" aria-label={COPY.close} onClick={closeSheet}>
                  <Icon name="cross" size={16} width={2.4} />
                </button>
                <SheetTitle source={ui.sheet === "login" ? COPY.loginTitle : general ? COPY.generalSaveTitle : COPY.sheetTitle} padded animate />
                <p className="sub" style={{ fontSize: 14 }}>
                  {ui.sheet === "login" ? COPY.loginBody : general ? COPY.generalSaveBody : COPY.sheetBody}
                </p>
                {ui.sheet === "save" ? (
                  <div style={{ display: "flex", alignItems: "center", gap: 12, borderRadius: 18, background: "#151519", padding: "10px 12px", marginTop: 16 }}>
                    <span className={general ? "v2-gem v2-gem-9 fr2-plan" : "v2-gem v2-gem-14 fr2-plan"} aria-hidden />
                    <Initial name={name} size={38} />
                    <span className="tx">
                      <b style={{ fontSize: 14.5 }}>{name || "Senin planın"}</b>
                      <i>{general ? profileLine(answers) : `${answers.minutes} ${COPY.perDay} · ${slot.title} · ${character.name}`}</i>
                    </span>
                  </div>
                ) : null}
                {ui.sheet === "save" && signupAsksGrade(answers) ? (
                  <div className="cr" data-row="grade" data-missing={liveGap?.key === "grade" || undefined}>
                    <div className="mono" style={{ color: "#8f8f99" }}>
                      {COPY.gradeQuestion}
                    </div>
                    <div className="pills" role="radiogroup" aria-label={COPY.gradeQuestion} style={{ marginTop: 8 }}>
                      {SIGNUP_GRADE_CHOICES.map((choice) => (
                        <button
                          key={choice}
                          type="button"
                          role="radio"
                          aria-checked={answers.grade === choice}
                          className={`chip pk${answers.grade === choice ? " on" : ""}`}
                          onClick={() => pick({ grade: choice })}
                        >
                          {choice}
                        </button>
                      ))}
                    </div>
                    <p className="fh2" style={{ marginTop: 6, color: "#8f8f99" }}>
                      {COPY.gradeHint}
                    </p>
                  </div>
                ) : null}
                {ui.sheet === "save" ? (
                  <div className="cs" data-consent>
                    <div className="cr" data-row="age" data-missing={liveGap?.key === "age" || undefined}>
                      <AgeDeclarationField value={age} onChange={setAge} under13Gate={under13Gate} />
                    </div>
                    <div {...studioScreen(105)} className="fr2-docs">
                      <span className="v2-gem v2-gem-14" aria-hidden />
                      <strong>Kayıt metinleri</strong>
                    </div>
                    <div className="cr" data-row="kvkk" data-missing={liveGap?.key === "kvkk" || undefined}>
                      <ReadGate
                        docId="kvkk_aydinlatma"
                        linkText="KVKK Aydınlatma Metni"
                        after="'ni okudum ve anladım."
                        ariaLabel="KVKK Aydınlatma Metni'ni okudum ve anladım"
                        checked={kvkk.checked}
                        onChange={setKvkk}
                      />
                    </div>
                    <div className="cr" data-row="terms" data-missing={liveGap?.key === "terms" || undefined}>
                      <ReadGate
                        docId="kullanim_kosullari"
                        linkText="Kullanım Koşulları"
                        after="'nı okudum ve kabul ediyorum."
                        ariaLabel="Kullanım Koşulları'nı okudum ve kabul ediyorum"
                        checked={terms.checked}
                        onChange={setTerms}
                      />
                    </div>
                    {liveGap ? (
                      <p className="fe" role="alert">
                        {liveGap.message}
                      </p>
                    ) : null}
                  </div>
                ) : null}
                <div style={{ display: "flex", flexDirection: "column", gap: 9, marginTop: 16 }}>
                  {/* Apple / Google: ortak bileşen. Girişte dönüş davet veya ana ekrana; kayıtta onaylar ve yük önce, dönüş
                      `/kayit/tamamla` (web'deki kayıtla aynı yol). */}
                  <SocialSignInButtons
                    variant="first-run"
                    providers={displayedProviders}
                    appleNative={appleNative}
                    next={ui.sheet === "login" ? invite ?? (saveApproved ? PLAN_TRANSFER_PATH : "/ogretmen") : "/kayit/tamamla"}
                    prepare={ui.sheet === "login" ? prepareLogin : () => prepareSignup() !== null}
                    onBusyChange={setAuthBusy}
                    onStart={() => void triggerHaptic("light")}
                  />
                  {groupedSignup && <button type="button" className="gh" aria-expanded={moreSignup}
                    disabled={authBusy} onClick={() => setMoreSignup(value => !value)}>
                    {moreSignup ? "Diğer seçenekleri gizle" : "Diğer kayıt seçenekleri"}
                  </button>}
                  {!collapsedSignup && <button type="button" className={`sb ${platform === "ios" ? "k" : "d"}`} disabled={authBusy} onClick={() => {
                      if (ui.sheet === "login") patch({ sheet: "email" });
                      else if (requireSignupReady()) patch({ sheet: "signup" });
                    }}
                  >
                    <Icon name="mail" size={18} width={1.8} />
                    {COPY.withEmail}
                  </button>}
                </div>
                {/* Kayıtta onay açık ve okumalı (yukarıdaki kutular); bu satır yalnız girişte. */}
                {ui.sheet === "login" ? (
                  <p style={{ margin: "14px 0 0", fontSize: 12, lineHeight: 1.45, color: "#7C7C86", textAlign: "center" }}>
                    {COPY.legalLead} <span style={{ color: "#C9C9D1", textDecoration: "underline" }}>{COPY.legalTerms}</span> {COPY.legalAnd}{" "}
                    <span style={{ color: "#C9C9D1", textDecoration: "underline" }}>{COPY.legalPrivacy}</span>
                    {COPY.legalTail}
                  </p>
                ) : null}
              </>
            )}
          </div>
        </>
      ) : null}

      {ui.toast ? (
        <div className="toast" role="status">
          {ui.toast}
        </div>
      ) : null}
    </div>
  );
}

/** Sayfa başlığı. Kayıt ve giriş sayfasında kelimeler tasarımdaki gibi sırayla gelir; çıkış onayında başlık durağan. */
function SheetTitle({ source, padded = false, animate = false }: { source: string; padded?: boolean; animate?: boolean }) {
  return (
    <h2 className="h1" style={{ fontSize: 27, paddingRight: padded ? 46 : undefined }}>
      {headlineWords(source).map((word, index) => (
        <Fragment key={`${index}-${word.text}`}>
          {word.lineBreak ? <span className="br" /> : null}
          <span className={`${word.dim ? "g" : ""}${word.serif ? " s" : ""}`} style={animate ? delay(word.delay) : undefined}>
            {word.text}
          </span>{" "}
        </Fragment>
      ))}
    </h2>
  );
}

function Initial({ name, size }: { name: string; size: number }) {
  return (
    <span
      aria-hidden="true"
      style={{
        width: size,
        height: size,
        borderRadius: "50%",
        background: "linear-gradient(120deg,#FFA45C,#F0508A 40%,#8B5CF6 75%,#38BDF8)",
        display: "flex",
        alignItems: "center",
        justifyContent: "center",
        fontSize: size > 40 ? 18 : 15,
        fontWeight: 700,
        color: "#050506",
        flex: "none",
      }}
    >
      {name ? name.charAt(0) : "C"}
    </span>
  );
}

const PILL: CSSProperties = { height: 30, padding: "0 12px", borderRadius: 999, background: "#17171b", display: "flex", alignItems: "center", color: "#8F8F99" };

function BuildVignette({ index }: { index: number }) {
  if (index === 0) {
    return (
      <div key="v0" className="e gc" style={{ display: "flex", gap: 14, alignItems: "center", minHeight: 118 }}>
        <div className="paper" style={{ width: 118, flex: "none", padding: "8px 10px", boxShadow: "none" }} aria-hidden="true">
          <div className="hw" style={{ fontSize: 16, lineHeight: 1.25 }}>
            2x + 6 = 14
          </div>
          <div className="hw" style={{ fontSize: 16, lineHeight: 1.25, background: "#F8717140", borderRadius: 4, margin: "0 -4px", padding: "0 4px" }}>
            2x = 14 + 6
          </div>
          <div className="hw" style={{ fontSize: 16, lineHeight: 1.25 }}>
            x = 10
          </div>
        </div>
        <div>
          <div style={{ fontSize: 15, fontWeight: 600, lineHeight: 1.3 }}>El yazını satır satır okur</div>
          <div style={{ fontSize: 13, lineHeight: 1.4, color: "#F8A0A0", marginTop: 5 }}>2. satır: işaret hatası burada.</div>
        </div>
      </div>
    );
  }
  if (index === 1) {
    return (
      <div key="v1" className="e gc" style={{ minHeight: 118 }}>
        <div style={{ fontSize: 15, fontWeight: 600 }}>İki şık arasında kaldıysan</div>
        <div style={{ display: "flex", gap: 6, marginTop: 10 }} aria-hidden="true">
          <span className="mono" style={{ ...PILL, background: "#A78BFA33", color: "#D6C8FF" }}>
            B · 50 N
          </span>
          <span className="mono" style={{ ...PILL, background: "#A78BFA33", color: "#D6C8FF" }}>
            A · 49 N
          </span>
        </div>
        <div style={{ fontSize: 13, lineHeight: 1.4, color: "#B4B4BD", marginTop: 10 }}>Cevabı söylemez. İkisinin farkını gösterir: “g için notunda ne yazıyor?”</div>
      </div>
    );
  }
  return (
    <div key="v2" className="e gc" style={{ display: "flex", gap: 14, alignItems: "center", minHeight: 118 }}>
      <div style={{ width: 76, height: 94, borderRadius: 8, background: "#fff", flex: "none", padding: "9px 8px", display: "flex", flexDirection: "column", gap: 5 }} aria-hidden="true">
        <i style={{ height: 5, width: "70%", borderRadius: 3, background: "#050506" }} />
        <i style={{ height: 3, borderRadius: 3, background: "#C9C9D1" }} />
        <i style={{ height: 3, width: "86%", borderRadius: 3, background: "#C9C9D1" }} />
        <i style={{ height: 12, borderRadius: 3, background: "#FF8A3D55" }} />
        <i style={{ height: 3, borderRadius: 3, background: "#C9C9D1" }} />
        <i style={{ height: 3, width: "60%", borderRadius: 3, background: "#C9C9D1" }} />
        <i style={{ height: 12, borderRadius: 3, background: "#E0409A44" }} />
      </div>
      <div>
        <span className="mono tag" style={{ background: "#FFFFFF14", color: "#E4E4EA" }}>
          {COPY.examSheetCost}
        </span>
        <div style={{ fontSize: 15, fontWeight: 600, lineHeight: 1.3, marginTop: 7 }}>{COPY.examSheet}</div>
        <div style={{ fontSize: 13, lineHeight: 1.4, color: "#B4B4BD", marginTop: 4 }}>Formüller, tuzaklar ve yanlışların tek sayfada.</div>
      </div>
    </div>
  );
}
