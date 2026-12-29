#!/usr/bin/env node
/**
 * Mağaza inceleme hesabı (10 Aralık 2026, L-1). App Store ve Google Play incelemesi için tek hesap: 30 günlük Pro,
 * hazır müfredattan bir örnek hazırlık. İlk dersin arka planda hazırlanmasına uygulama karar verir.
 *
 *   REVIEW_SEED_ONAY=evet node scripts/seed-review-account.mjs            # açar ya da günceller
 *   REVIEW_SEED_ONAY=evet node scripts/seed-review-account.mjs --dry-run  # yalnız ne yapacağını söyler
 *   REVIEW_SEED_ONAY=evet node scripts/seed-review-account.mjs --remove   # hesabı ve satırlarını siler
 *
 * Kurallar (`seed-e2e-users.mjs` kalıbı):
 *  - Onay değişkeni (`REVIEW_SEED_ONAY=evet`) olmadan koşmaz; Supabase projesi `dgjfyewgrukglsehyntc` değilse durur.
 *  - E-posta ve parola yalnız ortamdan (`REVIEW_ACCOUNT_EMAIL`, `REVIEW_ACCOUNT_PASSWORD`); depoya, ekrana, kayda yazılmaz.
 *  - Yalnız `app_metadata.review` işaretli hesaba yazar; adres başka bir hesaba aitse dokunmaz.
 *  - Hesap yönetici API'siyle, e-posta göndermeyen yolla açılır (`email_confirm: true`). Hoş geldin ve davet e-postası
 *    "gönderildi" işaretlenir; hatırlatma e-postası kapalı.
 *  - Hazırlık kurulumun KENDİ ucundan (`/api/learning/exam-prep/create`, resmî müfredat gövdesi) kurulur: aynı kod yolu,
 *    önce paket açılır. İlk kurulumun 2 kredisi geri konur. Aynı dönemde tekrar çalıştırma harcanan krediyi korur.
 *  - Servis anahtarı yalnız yerel ortamdan (`.env.local`, `SUPABASE_SECRET_KEY`).
 */
import { pathToFileURL } from "node:url";
import nextEnv from "@next/env";
import { createServerClient } from "@supabase/ssr";
import { createClient } from "@supabase/supabase-js";

const args = process.argv.slice(2);
const REMOVE = args.includes("--remove");
const DRY = args.includes("--dry-run");

export const PROJECT_REF = "dgjfyewgrukglsehyntc";
/** Plus aylık paketin Paket Kredisi (`PLAN_CREDIT_GRANTS`, `config.ts`); bekçi test eşitliği tutar. */
export const REVIEW_PLAN_CREDITS = 600;
export const REVIEW_PLAN_SLUG = "plus-aylik";
export const REVIEW_PLAN_DAYS = 30;
export const REVIEW_MIN_LESSON_CREDITS = 6;
export const REVIEW_SETUP_COST = 2;
/** Örnek hazırlık: resmî kurulum ağacından TYT Temel Matematik'in ilk üniteleri. */
export const REVIEW_SUBJECT_KEY = "tyt-matematik";
export const REVIEW_UNIT_COUNT = 4;
export const REVIEW_PREP_TITLE = "YKS TYT Temel Matematik Hazırlığı";
const DAY_MS = 86_400_000;

function die(message, code = 1) {
  console.error(message);
  process.exit(code);
}

let url = "";
let ref = "";
let publishable = "";
let email = "";
let password = "";
let appUrl = "";
/** @type {import("@supabase/supabase-js").SupabaseClient} */
let service;

/** Ortam ve onay denetimi; yalnız komut satırından çalıştırılınca (içe aktarılınca değil). */
function boot() {
  nextEnv.loadEnvConfig(process.cwd(), false, { info() {}, error: console.error });
  if (process.env.REVIEW_SEED_ONAY !== "evet") die("Onay yok: REVIEW_SEED_ONAY=evet ile çalıştırın. Hiçbir şey yapılmadı.", 2);
  url = process.env.NEXT_PUBLIC_SUPABASE_URL?.trim() ?? "";
  const secret = process.env.SUPABASE_SECRET_KEY?.trim();
  publishable = process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY?.trim() ?? "";
  email = process.env.REVIEW_ACCOUNT_EMAIL?.trim().toLowerCase() ?? "";
  password = process.env.REVIEW_ACCOUNT_PASSWORD ?? "";
  appUrl = (process.env.REVIEW_APP_URL?.trim() || "https://cortexplus.app").replace(/\/$/, "");
  if (appUrl !== "https://cortexplus.app") die("Oturum yalnız Cortex Plus adresine gönderilebilir.", 2);
  if (!url || !secret || !publishable) die("NEXT_PUBLIC_SUPABASE_URL, NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY ya da SUPABASE_SECRET_KEY yerelde yok.", 2);
  ref = /^https:\/\/([a-z0-9]+)\.supabase\.co\/?$/.exec(url)?.[1] ?? "";
  if (ref !== PROJECT_REF) die(`Supabase projesi ${ref || "?"}; yalnız ${PROJECT_REF} için çalışır.`, 2);
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) die("REVIEW_ACCOUNT_EMAIL geçerli bir adres değil.", 2);
  if (!REMOVE && !reviewPasswordStrong(password)) {
    die("REVIEW_ACCOUNT_PASSWORD en az 12 karakter olmalı ve büyük harf, küçük harf, rakam içermeli.", 2);
  }
  service = createClient(url, secret, { auth: { persistSession: false, autoRefreshToken: false } });
}

/** İnceleme hesabının parolası: en az 12 karakter, büyük ve küçük harf, rakam. */
export function reviewPasswordStrong(value) {
  return typeof value === "string" && value.length >= 12 && /[a-zçğıöşü]/.test(value) && /[A-ZÇĞİÖŞÜ]/.test(value) && /\d/.test(value);
}

const isMissingTable = (error) => error && (error.code === "42P01" || error.code === "PGRST205" || /does not exist|schema cache/i.test(error.message ?? ""));

async function must(label, promise) {
  const { error, data } = await promise;
  // Eksik tablo yalnız kaldırmada tolere edilir. Ham hata metni kişisel veri içerebilir.
  if (error) throw new Error(`${label} başarısız (${error.code ?? "?"})`);
  return data;
}

function istanbulDay(now = new Date()) {
  return new Intl.DateTimeFormat("en-CA", { timeZone: "Europe/Istanbul", year: "numeric", month: "2-digit", day: "2-digit" }).format(now);
}

/** Yalnız bu adresin kimliği: SQL `admin_user_id_by_email`, service_role. */
async function reviewUser() {
  const { data: id, error } = await service.rpc("admin_user_id_by_email", { p_email: email });
  if (error) throw new Error(`kimlik okunamadı (${error.code ?? "?"})`);
  if (typeof id !== "string") return null;
  const { data, error: readError } = await service.auth.admin.getUserById(id);
  if (readError || !data?.user) throw new Error("hesap okunamadı");
  if (data.user.app_metadata?.review !== true) throw new Error("adres var ama inceleme işareti yok; dokunulmadı");
  return data.user;
}

async function upsertAccount() {
  const attrs = {
    password,
    email_confirm: true,
    app_metadata: { review: true },
    user_metadata: { full_name: "App Review" },
  };
  const existing = await reviewUser();
  // Tekrar çalıştırma açık test oturumlarını ve parolayı değiştirmez.
  if (existing) return existing.id;
  const { data, error } = await service.auth.admin.createUser({ email, ...attrs });
  if (error || !data?.user) throw new Error(`açılamadı (${error?.code ?? error?.status ?? "?"})`);
  return data.user.id;
}

async function seedProfile(id) {
  const profile = await must("profil okuma", service.from("profiles")
    .select("id, onboarding_completed_at, deleted_at, suspended_at, primary_role").eq("id", id).single());
  if (profile?.primary_role !== "student" || profile.deleted_at || profile.suspended_at ||
      await must("rol", service.rpc("is_admin", { uid: id })) !== false) {
    throw new Error("Etkin inceleme öğrencisi doğrulanamadı.");
  }
  const fields = {
    full_name: "App Review",
    grade_level: "12",
    primary_role: "student",
    study_reminder_email: false,
    onboarding_completed_at: profile?.onboarding_completed_at ?? new Date().toISOString(),
  };
  await must("profil", service.from("profiles").update(fields).eq("id", id).select("id").single());
  for (const template of ["once:welcome", "once:referral_invite"]) {
    const data = await must(template, service.from("email_events").select("id").eq("user_id", id).eq("template_key", template).limit(1));
    if (!data?.length) await must(template, service.from("email_events").insert({ user_id: id, template_key: template, status: "sent" }));
  }
}

async function seedPlan(db, id, now) {
  const plan = await must("plan", db.from("plans").select("id, billing_period").eq("slug", REVIEW_PLAN_SLUG).single());
  const existing = await must("abonelik okuma", db.from("subscriptions")
    .select("id, plan_id, current_period_end, auto_renew, trial_until").eq("user_id", id).eq("status", "active").maybeSingle());
  if (existing) {
    if (existing.plan_id !== plan.id || existing.auto_renew !== false || existing.trial_until || !Date.parse(existing.current_period_end)) {
      throw new Error("Başka bir aboneliğin üzerine yazılamaz.");
    }
    const end = new Date(existing.current_period_end);
    if (end > now) return end;
  }
  const end = new Date(now.getTime() + REVIEW_PLAN_DAYS * DAY_MS);
  const stamp = now.toISOString();
  const sub = {
    plan_id: plan.id,
    status: "active",
    billing_period: plan.billing_period ?? "monthly",
    current_period_start: stamp,
    current_period_end: end.toISOString(),
    trial_until: null,
    cancel_at_period_end: false,
    auto_renew: false,
    renewal_reminder_sent_at: stamp,
    expired_notified_at: stamp,
    updated_at: stamp,
  };
  const rows = db.from("subscriptions");
  const change = existing
    ? rows.update(sub).eq("id", existing.id).eq("user_id", id).eq("current_period_end", existing.current_period_end)
    : rows.insert({ user_id: id, ...sub });
  await must("abonelik", change.select("id").single());
  return end;
}

// Aynı dönemde yeniden deneme önceden harcanan kredileri geri yüklememeli.
async function grantCredits(db, id, end, phase) {
  const result = await must("paket kredisi", db.rpc("grant_period_credits", {
    p_user_id: id,
    p_amount: REVIEW_PLAN_CREDITS,
    p_expires_at: end.toISOString(),
    p_idempotency_key: `review-seed:${id}:${end.getTime()}:${phase}`,
    p_metadata: { source: "review_seed" },
  }));
  if (result?.ok !== true) throw new Error("Paket kredisi tanımlanamadı.");
}

/** Hesabın oturum çerezleri (@supabase/ssr kendi biçiminde yazar); ekrana ve kayda yazılmaz. */
async function reviewSession(id) {
  const jar = new Map();
  const auth = createServerClient(url, publishable, {
    cookies: {
      getAll: () => [...jar.entries()].map(([name, value]) => ({ name, value })),
      setAll: (list) => list.forEach(({ name, value }) => (value ? jar.set(name, value) : jar.delete(name))),
    },
  });
  const { data, error } = await auth.auth.signInWithPassword({ email, password });
  if (error) throw new Error(`giriş yapılamadı (${error.code ?? error.status ?? "?"})`);
  if (data?.user?.id !== id || data.user.app_metadata?.review !== true || !jar.size) {
    throw new Error("İnceleme oturumu doğrulanamadı.");
  }
  return { user: data.user, cookie: [...jar.entries()].map(([name, value]) => `${name}=${value}`).join("; ") };
}

/** Resmî kurulum ağacından (herkese açık, model yok) örnek hazırlığın gövdesi. */
export function reviewPrepBody(tree, examDate) {
  const subject = tree.subjects.find((s) => s.key === REVIEW_SUBJECT_KEY);
  if (!subject) throw new Error(`kurulum ağacında ${REVIEW_SUBJECT_KEY} yok`);
  const units = subject.units.slice(0, REVIEW_UNIT_COUNT).map((unit) => ({
    topic: unit.title.slice(0, 120),
    programId: unit.programId,
    part: subject.part,
    unitId: unit.id,
    codes: unit.outcomes.map((o) => o.code),
    rating: null,
    ratingSource: null,
  }));
  return {
    title: REVIEW_PREP_TITLE,
    examType: "YKS",
    topics: units.map((u) => u.topic),
    examDate,
    dailyMinutes: 45,
    hardTopics: [],
    topicOrderManual: true,
    learningPreferences: {
      examTrack: "tyt",
      studyBand: "sinav",
      officialPlan: { exam: "yks", alan: "tyt", singleSubject: true, units },
    },
  };
}

async function createPrep(cookie, now) {
  const treeResponse = await fetch(`${appUrl}/api/curriculum/setup?sinav=yks`, { cache: "no-store" });
  if (!treeResponse.ok) throw new Error(`kurulum ağacı okunamadı (${treeResponse.status})`);
  const examDate = istanbulDay(new Date(now.getTime() + 60 * DAY_MS));
  const body = reviewPrepBody(await treeResponse.json(), examDate);
  const response = await fetch(`${appUrl}/api/learning/exam-prep/create`, {
    method: "POST",
    redirect: "error",
    headers: { "content-type": "application/json", origin: appUrl, cookie },
    body: JSON.stringify(body),
  });
  const result = await response.json().catch(() => ({}));
  if (!response.ok || result?.ok !== true || !result.prepId) throw new Error(`hazırlık kurulamadı (${response.status})`);
  return result.prepId;
}

async function verifyPrep(db, id, prepId, now) {
  const prep = await must("hazırlık", db.from("exam_preps").select("exam_date, schedule_v2, learning_preferences")
    .eq("id", prepId).eq("user_id", id).eq("title", REVIEW_PREP_TITLE).single());
  const topics = await must("konular", db.from("exam_prep_topics").select("id").eq("exam_prep_id", prepId));
  const lesson = await must("ilk ders", db.from("exam_prep_nodes").select("status, session_meta")
    .eq("exam_prep_id", prepId).eq("kind", "lesson").order("sort_order").limit(1).single());
  if (!prep.exam_date || prep.exam_date < istanbulDay(now) || topics?.length !== REVIEW_UNIT_COUNT ||
      prep.learning_preferences?.officialPlan?.units?.length !== REVIEW_UNIT_COUNT ||
      lesson?.status !== "ready" || (prep.schedule_v2 && !topics.some((t) => t.id === lesson.session_meta?.topicId))) {
    throw new Error("Örnek hazırlık ya da ilk ders hazır değil. Mevcut ilerleme değiştirilmedi.");
  }
}

/** Giriş doğrulandıktan sonra çalışır. İstemci ve kurulum çağrısı yerel provada taklit edilir. */
export async function prepareReviewLesson(db, user, now, create) {
  if (!user?.id || user.app_metadata?.review !== true) throw new Error("İnceleme hesabı doğrulanamadı.");
  const id = user.id;
  const existing = await must("hazırlık okuma", db.from("exam_preps").select("id")
    .eq("user_id", id).eq("title", REVIEW_PREP_TITLE).maybeSingle());
  if (existing) await verifyPrep(db, id, existing.id, now);
  const end = await seedPlan(db, id, now);
  const readWallet = () => must("cüzdan", db.from("credit_wallets")
    .select("period_expires_at, period_credits").eq("user_id", id).single());
  let wallet = await readWallet();
  // Yönetici API'siyle açılan yeni hesapta hoş geldin kredisi yok. Yol kurulumundan önce bakiye gerekir.
  if (Date.parse(wallet.period_expires_at) !== end.getTime()) {
    await grantCredits(db, id, end, "start");
    wallet = await readWallet();
  }
  if (!existing) {
    if (wallet.period_credits !== REVIEW_PLAN_CREDITS || Date.parse(wallet.period_expires_at) !== end.getTime()) {
      throw new Error("Kurulum öncesi paket kredisi doğrulanamadı.");
    }
    const prepId = await create();
    await verifyPrep(db, id, prepId, now);
    // Eşzamanlı başka bir harcama varsa üzerine yazma.
    const after = await readWallet();
    if (after.period_credits !== REVIEW_PLAN_CREDITS - REVIEW_SETUP_COST || Date.parse(after.period_expires_at) !== end.getTime()) {
      throw new Error("Kurulum harcaması doğrulanamadı.");
    }
    await grantCredits(db, id, end, "ready");
  }
  const ctx = await must("oturum kontrolü", db.rpc("get_session_user_context", { p_user_id: id }));
  const balance = ctx?.wallet?.period_credits;
  if (ctx?.active !== true || ctx.is_admin !== false || ctx.profile?.primary_role !== "student" ||
      !ctx.profile.onboarding_completed_at || ctx.subscription?.status !== "active" ||
      ctx.subscription.plans?.slug !== REVIEW_PLAN_SLUG || Date.parse(ctx.subscription.current_period_end) !== end.getTime() ||
      Date.parse(ctx.wallet?.period_expires_at) !== end.getTime() || ctx.wallet?.period_credits_total !== REVIEW_PLAN_CREDITS ||
      !Number.isInteger(balance) || balance < REVIEW_MIN_LESSON_CREDITS || balance > REVIEW_PLAN_CREDITS || (!existing && balance !== REVIEW_PLAN_CREDITS)) {
    throw new Error("Öğrenci, abonelik veya kredi doğrulaması başarısız.");
  }
  return { end, created: !existing, balance };
}

// Kaldırmada silinen tablolar: hesap silme işçisinin listesiyle aynı aile (`seed-e2e-users.mjs`).
const PURGE_TABLES = [
  "notifications", "in_app_notifications", "email_events", "weekly_surveys", "free_usage", "user_device_sessions",
  "consent_records", "cookie_consent_events", "email_preferences", "study_session_moods", "star_events", "open_timings",
  "exam_prep_review_items", "general_review_cards", "student_learning_memory", "question_reports", "exam_wizard_drafts",
  "ai_usage_events", "abuse_events", "user_activity_days", "user_streaks", "learning_time", "messages", "conversations",
  "mistake_entries", "practice_exam_attempts", "practice_exams", "quiz_attempts", "quizzes", "flashcard_reviews",
  "flashcard_sets", "calendar_events", "exam_preps", "study_plans", "user_push_tokens", "subscriptions",
  "credit_reservations", "credit_ledger", "credit_wallets",
];

async function removeAccount() {
  const user = await reviewUser();
  if (!user) return "yok";
  if (DRY) return "silinecek";
  for (const table of PURGE_TABLES) {
    const { error } = await service.from(table).delete().eq("user_id", user.id);
    if (error && !isMissingTable(error)) throw new Error(`${table} silinemedi (${error.code ?? "?"})`);
  }
  const { error } = await service.auth.admin.deleteUser(user.id, false);
  if (error && error.code !== "user_not_found") throw new Error(`hesap silinemedi (${error.code ?? error.status ?? "?"})`);
  return "silindi";
}

async function main() {
  boot();
  console.log(`Supabase projesi: ${ref} · inceleme hesabı · ${REMOVE ? "kaldır" : "aç/güncelle"}${DRY ? " (deneme)" : ""}`);
  if (REMOVE) {
    console.log(`  hesap: ${await removeAccount()}`);
    return;
  }
  if (DRY) {
    console.log((await reviewUser())
      ? "  Mevcut inceleme hesabının girişi, aboneliği ve örnek hazırlığı kontrol edilecek."
      : `  Yeni inceleme hesabı · Pro ${REVIEW_PLAN_DAYS} gün · ${REVIEW_PLAN_CREDITS} Paket Kredisi · örnek hazırlık`);
    return;
  }
  const now = new Date();
  const id = await upsertAccount();
  const { user, cookie } = await reviewSession(id);
  await seedProfile(id);
  const { end, created, balance } = await prepareReviewLesson(service, user, now, () => createPrep(cookie, now));
  console.log(`  hesap doğrulandı · Pro bitişi ${istanbulDay(end)} · ${balance} Paket Kredisi · hazırlık ${created ? "kuruldu" : "zaten var"}`);
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  main().catch((error) => die(`Durdu: ${error.message}`));
}
