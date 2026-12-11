#!/usr/bin/env node
/**
 * Mağaza inceleme hesabı (10 Aralık 2026, L-1). App Store ve Google Play incelemesi için tek hesap: 30 günlük Plus,
 * hazır müfredattan bir örnek hazırlık. Model çağrısı yok; öğrenciye düşen kredi 0 (aşağıda).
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
 *    model yok. Belgesiz kurulum 2 Kredi düşer; ardından paket kredisi yeniden 600'e yazıldığı için hesapta 0 harcanmış
 *    görünür (`grant_period_credits` havuzu yeniler, eklemez).
 *  - Servis anahtarı yalnız yerel ortamdan (`.env.local`, `SUPABASE_SECRET_KEY`).
 */
import { pathToFileURL } from "node:url";
import nextEnv from "@next/env";
import { createServerClient } from "@supabase/ssr";
import { createClient } from "@supabase/supabase-js";

const ROOT = process.cwd();
nextEnv.loadEnvConfig(ROOT, false, { info() {}, error: console.error });

const args = process.argv.slice(2);
const REMOVE = args.includes("--remove");
const DRY = args.includes("--dry-run");

export const PROJECT_REF = "dgjfyewgrukglsehyntc";
/** Plus aylık paketin Paket Kredisi (`PLAN_CREDIT_GRANTS`, `config.ts`); bekçi test eşitliği tutar. */
export const REVIEW_PLAN_CREDITS = 600;
export const REVIEW_PLAN_SLUG = "plus-aylik";
export const REVIEW_PLAN_DAYS = 30;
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
  if (process.env.REVIEW_SEED_ONAY !== "evet") die("Onay yok: REVIEW_SEED_ONAY=evet ile çalıştırın. Hiçbir şey yapılmadı.", 2);
  url = process.env.NEXT_PUBLIC_SUPABASE_URL?.trim() ?? "";
  const secret = process.env.SUPABASE_SECRET_KEY?.trim();
  publishable = process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY?.trim() ?? "";
  email = process.env.REVIEW_ACCOUNT_EMAIL?.trim().toLowerCase() ?? "";
  password = process.env.REVIEW_ACCOUNT_PASSWORD ?? "";
  appUrl = (process.env.REVIEW_APP_URL?.trim() || "https://cortexplus.app").replace(/\/$/, "");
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
  if (error && !isMissingTable(error)) throw new Error(`${label}: ${error.code ?? ""} ${error.message ?? ""}`.trim());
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
  if (existing) {
    const { error } = await service.auth.admin.updateUserById(existing.id, attrs);
    if (error) throw new Error(`güncellenemedi (${error.code ?? error.status ?? "?"})`);
    return existing.id;
  }
  const { data, error } = await service.auth.admin.createUser({ email, ...attrs });
  if (error || !data?.user) throw new Error(`açılamadı (${error?.code ?? error?.status ?? "?"})`);
  return data.user.id;
}

async function seedProfile(id) {
  const { data: profile } = await service.from("profiles").select("id, onboarding_completed_at").eq("id", id).maybeSingle();
  const fields = {
    full_name: "App Review",
    grade_level: "12",
    primary_role: "student",
    study_reminder_email: false,
    deleted_at: null,
    onboarding_completed_at: profile?.onboarding_completed_at ?? new Date().toISOString(),
  };
  if (profile) await must("profil", service.from("profiles").update(fields).eq("id", id));
  else await must("profil", service.from("profiles").insert({ id, ...fields }));
  for (const template of ["once:welcome", "once:referral_invite"]) {
    const { data } = await service.from("email_events").select("id").eq("user_id", id).eq("template_key", template).limit(1);
    if (!data?.length) await must(template, service.from("email_events").insert({ user_id: id, template_key: template, status: "sent" }));
  }
}

async function seedPlan(id, now) {
  const { data: plan, error } = await service.from("plans").select("id, billing_period").eq("slug", REVIEW_PLAN_SLUG).maybeSingle();
  if (error || !plan) throw new Error(`plan bulunamadı: ${REVIEW_PLAN_SLUG}`);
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
    // Sessiz hesap: dönem sonu hatırlatması ve bitiş bildirimi "gönderildi" sayılır.
    renewal_reminder_sent_at: stamp,
    expired_notified_at: stamp,
    updated_at: stamp,
  };
  const { data: subs } = await service.from("subscriptions").select("id").eq("user_id", id).order("updated_at", { ascending: false });
  if (subs?.length) {
    const [latest, ...older] = subs;
    if (older.length) await must("abonelik", service.from("subscriptions").update({ status: "inactive", updated_at: stamp }).in("id", older.map((s) => s.id)));
    await must("abonelik", service.from("subscriptions").update(sub).eq("id", latest.id));
  } else {
    await must("abonelik", service.from("subscriptions").insert({ user_id: id, ...sub }));
  }
  return end;
}

/** Paket kredisini 600'e yazar (havuzu yeniler, eklemez); her çalıştırma yeni anahtar. */
async function grantCredits(id, end) {
  await must(
    "paket kredisi",
    service.rpc("grant_period_credits", {
      p_user_id: id,
      p_amount: REVIEW_PLAN_CREDITS,
      p_expires_at: end.toISOString(),
      p_idempotency_key: `review-seed:${id}:${Date.now()}`,
      p_metadata: { source: "review_seed" },
    }),
  );
}

/** Hesabın oturum çerezleri (@supabase/ssr kendi biçiminde yazar); ekrana ve kayda yazılmaz. */
async function sessionCookieHeader() {
  const jar = new Map();
  const auth = createServerClient(url, publishable, {
    cookies: {
      getAll: () => [...jar.entries()].map(([name, value]) => ({ name, value })),
      setAll: (list) => list.forEach(({ name, value }) => (value ? jar.set(name, value) : jar.delete(name))),
    },
  });
  const { error } = await auth.auth.signInWithPassword({ email, password });
  if (error) throw new Error(`giriş yapılamadı (${error.code ?? error.status ?? "?"})`);
  return [...jar.entries()].map(([name, value]) => `${name}=${value}`).join("; ");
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

async function seedPrep(id, now) {
  const { data: existing } = await service.from("exam_preps").select("id").eq("user_id", id).eq("title", REVIEW_PREP_TITLE).limit(1).maybeSingle();
  if (existing) return { id: existing.id, created: false };
  const treeResponse = await fetch(`${appUrl}/api/curriculum/setup?sinav=yks`, { cache: "no-store" });
  if (!treeResponse.ok) throw new Error(`kurulum ağacı okunamadı (${treeResponse.status})`);
  const examDate = istanbulDay(new Date(now.getTime() + 60 * DAY_MS));
  const body = reviewPrepBody(await treeResponse.json(), examDate);
  const cookie = await sessionCookieHeader();
  const response = await fetch(`${appUrl}/api/learning/exam-prep/create`, {
    method: "POST",
    headers: { "content-type": "application/json", origin: appUrl, cookie },
    body: JSON.stringify(body),
  });
  const result = await response.json().catch(() => ({}));
  if (!response.ok || typeof result.prepId !== "string") throw new Error(`hazırlık kurulamadı (${response.status} ${result.error ?? ""})`.trim());
  return { id: result.prepId, created: true };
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
    console.log(`  hesap: ${(await reviewUser()) ? "güncellenecek" : "açılacak"} · Plus ${REVIEW_PLAN_DAYS} gün · ${REVIEW_PLAN_CREDITS} Paket Kredisi · örnek hazırlık`);
    return;
  }
  const now = new Date();
  const id = await upsertAccount();
  await seedProfile(id);
  const end = await seedPlan(id, now);
  const prep = await seedPrep(id, now);
  // Kurulumun 2 Kredisi bu yazımla sıfırlanır: hesap 600 Paket Kredisiyle açılır.
  await grantCredits(id, end);
  console.log(`  hesap hazır · Plus bitişi ${istanbulDay(end)} · hazırlık ${prep.created ? "kuruldu" : "zaten var"}`);
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  main().catch((error) => die(`Durdu: ${error.message}`));
}
