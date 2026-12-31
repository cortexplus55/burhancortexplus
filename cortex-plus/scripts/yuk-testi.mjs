#!/usr/bin/env node
/**
 * Yük deneyi yalnız yerel uygulama ve yerel Supabase ile çalışır.
 * YUK_TESTI_SUPABASE_URL, YUK_TESTI_SECRET_KEY ve YUK_TESTI_PUBLISHABLE_KEY ile
 * yalıtılmış test hesabını tanımla. Canlı ortam değişkenleri okunmaz.
 * Önce ücretsiz SQL provası için npm run test:credit-ramp kullan.
 *
 *   YUK_TESTI_ONAY=evet node scripts/yuk-testi.mjs --users=2                 # ön deneme
 *   YUK_TESTI_ONAY=evet node scripts/yuk-testi.mjs --users=50 --ramp=30      # asıl koşu
 *   node scripts/yuk-testi.mjs --remove=last                                  # bu koşunun bütün hesap ve satırlarını sil
 *   node scripts/yuk-testi.mjs --dry-run --users=3                            # ne yapacağını söyler
 *
 * Her sanal öğrenci (ücretsiz hesap, gerçek model hızı): sayfalar → sohbet → hazırlık kur → ders yazdır (ilk ekran +
 * tamamı) → konu testi → kartlar → ikinci sohbet. Aynı yollardan, çerezle, yerel uygulamanın uçlarına gider.
 *
 * Güvenlik:
 *  - `YUK_TESTI_ONAY=evet` olmadan koşmaz. Yerel adres dışındaki hedefler reddedilir.
 *  - Hesaplar yönetici API'siyle, e-posta GÖNDERMEYEN yolla, ulaşılamaz `.test` adreslerle açılır (`seed-e2e-users.mjs` ile aynı
 *    "sessiz hesap" kalıbı: hoş geldin/davet e-postası "gönderildi" işaretli). Parola bellekte kalır, dosyaya yazılmaz.
 *  - Bütçe tavanı: koşu sırasında gerçek maliyet `ai_usage_events`ten 15 sn'de bir okunur; tavanın %90'ında yeni adım
 *    başlamaz. Hata oranı çok yüksekse de durur. Servis anahtarı yalnız `.env.local`den okunur, yazdırılmaz.
 *  - Koşunun hesap kimlikleri `tests/.auth/yuk-testi-<koşu>.json` dosyasına (gitignore) yazılır; `--remove` buradan siler.
 */
import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import nextEnv from "@next/env";
import { createClient } from "@supabase/supabase-js";
import { createServerClient } from "@supabase/ssr";

const ROOT = process.cwd();
nextEnv.loadEnvConfig(ROOT, false, { info() {}, error: console.error });

const args = process.argv.slice(2);
const flag = (name, fallback) => {
  const hit = args.find((a) => a.startsWith(`--${name}=`));
  return hit ? hit.slice(name.length + 3) : fallback;
};
const REMOVE = flag("remove", "");
const DRY = args.includes("--dry-run");
const USERS = Math.max(1, Math.min(100, Number(flag("users", "2"))));
const RAMP_SEC = Math.max(0, Number(flag("ramp", "20")));
const BUDGET_USD = Number(flag("budget", "4"));
const BASE = flag("base", "http://127.0.0.1:3000");
const STAGES = new Set(flag("stages", "pages,chat,lesson,quiz,cards").split(",").map((s) => s.trim()));

const EMAIL_DOMAIN = "yuktesti.cortexplus.test";
const AUTH_DIR = path.join(ROOT, "tests/.auth");

function die(message, code = 1) {
  console.error(message);
  process.exit(code);
}

const url = process.env.YUK_TESTI_SUPABASE_URL?.trim();
const secretKey = process.env.YUK_TESTI_SECRET_KEY?.trim();
const publishableKey = process.env.YUK_TESTI_PUBLISHABLE_KEY?.trim();
function isolatedOrigin(value) {
  try {
    const target = new URL(value);
    return target.origin === value && target.protocol === "http:" && target.hostname === "127.0.0.1" &&
      Number(target.port) >= 1024;
  } catch { return false; }
}
if (!isolatedOrigin(BASE) || !isolatedOrigin(url) || url === BASE || process.env.VERCEL_ENV === "production") {
  die("Yük testi yalnız ayrı yerel uygulama ve yerel veri projesiyle çalışır.", 2);
}
if (!secretKey || !publishableKey) die("Yalıtılmış test anahtarları eksik.", 2);
if (!Number.isInteger(USERS) || !Number.isFinite(RAMP_SEC) || !Number.isFinite(BUDGET_USD) || BUDGET_USD <= 0) die("Geçersiz yük ayarı.", 2);

const noRedirect = (input, init) => fetch(input, { ...init, redirect: "error" });
const service = createClient(url, secretKey, { global: { fetch: noRedirect }, auth: { persistSession: false, autoRefreshToken: false } });
const isMissing = (error) => error && (error.code === "42P01" || error.code === "PGRST205" || /does not exist|schema cache/i.test(error.message ?? ""));

/* ------------------------------------------------------------------------------------------------ yardımcılar */

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
const now = () => performance.now();
const pct = (sorted, p) => (sorted.length ? sorted[Math.min(sorted.length - 1, Math.floor((p / 100) * sorted.length))] : null);
const fmtMs = (ms) => (ms == null ? "—" : ms >= 10_000 ? `${(ms / 1000).toFixed(1)} sn` : `${Math.round(ms)} ms`);

function strongPassword() {
  const pick = (set) => set[crypto.randomInt(set.length)];
  return pick("ABCDEFGHJKLMNPQRSTUVWXYZ") + pick("abcdefghijkmnopqrstuvwxyz") + pick("23456789") + pick("!#%+=?@") + crypto.randomBytes(24).toString("base64url");
}

const metrics = new Map();
const errors = [];
function record(op, { ms, status, ok = true, note }) {
  const row = metrics.get(op) ?? { op, ms: [], statuses: new Map(), fail: 0, count: 0 };
  row.count += 1;
  if (ms != null) row.ms.push(ms);
  row.statuses.set(status ?? "—", (row.statuses.get(status ?? "—") ?? 0) + 1);
  if (!ok) {
    row.fail += 1;
    if (errors.length < 40) errors.push(`${op}: ${status ?? "?"}${note ? ` · ${String(note).slice(0, 140)}` : ""}`);
  }
  metrics.set(op, row);
}

let runId = "";
let stopped = null; // neden dizesi: bütçe ya da hata oranı yüzünden yeni adım başlamaz
const state = { users: [] };

function stateFile(id) {
  return path.join(AUTH_DIR, `yuk-testi-${id}.json`);
}
function saveState() {
  fs.mkdirSync(AUTH_DIR, { recursive: true });
  fs.writeFileSync(stateFile(runId), `${JSON.stringify({ runId, base: BASE, project: url, startedAt: state.startedAt, users: state.users }, null, 2)}\n`);
}

/* ------------------------------------------------------------------------------------------------ hesap açma */

async function createStudent(index) {
  const email = `yuktesti-${runId}-${String(index).padStart(2, "0")}@${EMAIL_DOMAIN}`;
  const password = strongPassword();
  const { data, error } = await service.auth.admin.createUser({
    email,
    password,
    email_confirm: true,
    app_metadata: { yuktesti: true, yuk_run: runId },
    user_metadata: { full_name: `Yük Testi ${index}` },
  });
  if (error || !data?.user) throw new Error(`hesap açılamadı (${error?.code ?? error?.status ?? "?"})`);
  const id = data.user.id;
  state.users.push({ id, email });
  saveState();

  const stamp = new Date().toISOString();
  const { data: profile } = await service.from("profiles").select("id").eq("id", id).maybeSingle();
  const fields = {
    full_name: `Yük Testi ${index}`,
    grade_level: "12",
    primary_role: "student",
    study_reminder_email: false,
    deleted_at: null,
    onboarding_completed_at: stamp,
  };
  const wrote = profile ? await service.from("profiles").update(fields).eq("id", id) : await service.from("profiles").insert({ id, ...fields });
  if (wrote.error) throw new Error(`profil yazılamadı (${wrote.error.code ?? "?"})`);
  // Hoş geldin kredisi gerçek akışla gelmez: 40 Ek Kredi tek satırla (ders 5 + test 4 + kart 3 + hazırlık 2 + sohbet 2 = 16).
  await service.from("profiles").update({ welcome_credits_granted_at: stamp }).eq("id", id);
  const wallet = await service.from("credit_wallets").upsert({ user_id: id, bonus_topup_credits: 40 }, { onConflict: "user_id" });
  if (wallet.error) throw new Error(`cüzdan yazılamadı (${wallet.error.code ?? "?"} ${wallet.error.message ?? ""})`);
  // Sessiz hesap: e-posta tetikleyen her işaret "gönderildi" (seed-e2e-users.mjs ile aynı).
  for (const template of ["once:welcome", "once:referral_invite"]) {
    await service.from("email_events").insert({ user_id: id, template_key: template, status: "sent" });
  }
  return { id, email, password };
}

/** Supabase'in kendi çerez biçimiyle oturum: `@supabase/ssr` bellekte bir çerez kabına yazar. */
async function signIn({ email, password }) {
  const jar = new Map();
  const client = createServerClient(url, publishableKey, {
    global: { fetch: noRedirect },
    cookies: {
      getAll: () => [...jar].map(([name, value]) => ({ name, value })),
      setAll: (list) => list.forEach((cookie) => (cookie.value ? jar.set(cookie.name, cookie.value) : jar.delete(cookie.name))),
    },
  });
  const { error } = await client.auth.signInWithPassword({ email, password });
  if (error) throw new Error(`giriş yapılamadı (${error.status ?? error.code ?? "?"})`);
  return [...jar].map(([name, value]) => `${name}=${value}`).join("; ");
}

/* ------------------------------------------------------------------------------------------------ istekler */

async function http(user, method, route, body, { timeoutMs = 330_000 } = {}) {
  const started = now();
  try {
    const response = await fetch(`${BASE}${route}`, {
      method,
      headers: {
        cookie: user.cookie,
        origin: new URL(BASE).origin,
        "user-agent": "CortexYukTesti/1",
        ...(body !== undefined ? { "content-type": "application/json" } : {}),
      },
      body: body !== undefined ? JSON.stringify(body) : undefined,
      redirect: "manual",
      signal: AbortSignal.timeout(timeoutMs),
    });
    const headersMs = now() - started;
    const text = await response.text();
    return { status: response.status, headersMs, totalMs: now() - started, text, headers: response.headers };
  } catch (error) {
    return { status: 0, headersMs: now() - started, totalMs: now() - started, text: "", headers: new Headers(), error: String(error?.message ?? error).slice(0, 120) };
  }
}

const json = (text) => {
  try {
    return JSON.parse(text);
  } catch {
    return null;
  }
};

async function page(user, route, op) {
  const result = await http(user, "GET", route, undefined, { timeoutMs: 60_000 });
  const ok = result.status === 200;
  record(op, { ms: result.totalMs, status: result.status, ok, note: result.error ?? (ok ? "" : result.text.slice(0, 80)) });
  return result;
}

async function chat(user, message, op, conversationId) {
  const result = await http(user, "POST", "/api/ai/chat", {
    message,
    useDocuments: false,
    documentsOnly: false,
    operationId: crypto.randomUUID(),
    ...(conversationId ? { conversationId } : {}),
  });
  const ok = (result.status === 200 || result.status === 204) && result.text.length > 20;
  record(`${op} ilk söz`, { ms: result.headersMs, status: result.status, ok, note: result.error ?? result.text.slice(0, 100) });
  record(`${op} tamamı`, { ms: result.totalMs, status: result.status, ok });
  return { ok, conversationId: result.headers.get("x-conversation-id") ?? undefined };
}

async function lesson(user) {
  const { data: nodes } = await service.from("exam_prep_nodes").select("id, kind, status, sort_order").eq("exam_prep_id", user.prepId).order("sort_order");
  const first = (nodes ?? []).find((n) => n.kind === "lesson");
  if (!first) {
    record("ders ilk ekran", { status: "yok", ok: false, note: "yolda ders adımı yok" });
    return false;
  }
  // Yol sıralı (ilk adımlar tanı ve seviye): ders adımı doğrudan açık yapılır; içerik yolu gerçek akışla aynı.
  const earlier = (nodes ?? []).filter((n) => n.sort_order < first.sort_order).map((n) => n.id);
  if (earlier.length) await service.from("exam_prep_nodes").update({ status: "skipped" }).in("id", earlier);
  await service.from("exam_prep_nodes").update({ status: "ready" }).eq("id", first.id);

  const body = () => ({
    prepId: user.prepId,
    nodeId: first.id,
    action: "start",
    lessonFormat: 3,
    lessonStream: true,
    familiarity: "basics",
    mood: "neutral",
    clientRequestId: crypto.randomUUID(),
  });
  const started = now();
  let result = await http(user, "POST", "/api/learning/exam-prep/node", body());
  let busy = 0;
  // Üretim yuvaları dolu: ekran 3 sn'de bir yeniden sorar (en çok 6 kez).
  while (result.status === 503 && json(result.text)?.code === "generation_busy" && busy < 6) {
    busy += 1;
    await sleep(3_000);
    result = await http(user, "POST", "/api/learning/exam-prep/node", body());
  }
  if (busy) record("ders: sırada bekledi", { ms: now() - started, status: 503, ok: true });
  const data = json(result.text);
  const ok = result.status === 200 && data?.ok !== false && Boolean(data?.attemptId);
  record("ders ilk ekran", { ms: now() - started, status: result.status, ok, note: result.error ?? data?.code ?? data?.error ?? result.text.slice(0, 100) });
  if (!ok) return false;

  let building = data?.payload?.building === true;
  const poll = now();
  while (building && now() - started < 330_000) {
    if (stopped === "bütçe") break;
    await sleep(4_000);
    const next = await http(user, "POST", "/api/learning/exam-prep/node", {
      prepId: user.prepId,
      nodeId: first.id,
      action: "progress",
      attemptId: data.attemptId,
      lessonFormat: 3,
    }, { timeoutMs: 60_000 });
    const parsed = json(next.text);
    if (next.status !== 200 || parsed?.ok === false) {
      record("ders tamamı", { ms: now() - started, status: next.status, ok: false, note: next.text.slice(0, 100) });
      return false;
    }
    building = parsed?.building === true;
  }
  record("ders tamamı", { ms: now() - started, status: 200, ok: !building, note: building ? "330 sn'de bitmedi" : "" });
  void poll;
  return !building;
}

async function studio(user, route, op, payload) {
  const result = await http(user, "POST", route, payload);
  const ok = result.status === 200 && result.text.length > 100;
  record(op, { ms: result.totalMs, status: result.status, ok, note: result.error ?? json(result.text)?.code ?? json(result.text)?.error ?? result.text.slice(0, 100) });
  return ok;
}

const TOPICS = [
  ["Biyoloji", ["Hücre zarı ve madde geçişi", "Fotosentez", "Hücre bölünmeleri"]],
  ["Fizik", ["Kuvvet ve hareket", "Basınç", "Elektrik akımı"]],
  ["Kimya", ["Mol kavramı", "Asitler ve bazlar", "Periyodik sistem"]],
  ["Matematik", ["Köklü sayılar", "Üslü sayılar", "Fonksiyonlar"]],
  ["Tarih", ["Tanzimat Dönemi", "Kurtuluş Savaşı", "Cumhuriyet'in ilanı"]],
];

async function student(index) {
  const label = `ö${String(index).padStart(2, "0")}`;
  if (RAMP_SEC) await sleep(Math.floor(Math.random() * RAMP_SEC * 1000));
  if (stopped) return;
  let user;
  try {
    const created = await createStudent(index);
    user = { ...created, cookie: await signIn(created) };
  } catch (error) {
    record("hesap kurulumu", { status: "—", ok: false, note: `${label}: ${error.message}` });
    return;
  }
  const [course, topics] = TOPICS[index % TOPICS.length];
  const guard = () => !stopped;

  if (STAGES.has("pages") && guard()) {
    for (const route of ["/ogretmen", "/deneme-sinavlari", "/araclar"]) await page(user, route, `sayfa ${route}`);
  }
  let conversationId;
  if (STAGES.has("chat") && guard()) {
    const first = await chat(user, `${topics[0]} konusunu iki üç cümleyle, sınava yönelik anlatır mısın?`, "sohbet 1");
    conversationId = first.conversationId;
  }
  if ((STAGES.has("lesson")) && guard()) {
    const started = now();
    const date = new Date(Date.now() + 30 * 86_400_000).toISOString().slice(0, 10);
    const created = await http(user, "POST", "/api/learning/exam-prep/create", { title: `${course} hazırlığı`, examType: course, topics, examDate: date });
    const data = json(created.text);
    const ok = created.status === 200 && data?.ok === true && typeof data.prepId === "string";
    record("hazırlık kur", { ms: now() - started, status: created.status, ok, note: created.error ?? data?.error ?? created.text.slice(0, 100) });
    if (ok) {
      user.prepId = data.prepId;
      await page(user, `/deneme-sinavlari/${data.prepId}`, "sayfa hazırlık");
      if (guard()) await lesson(user);
    }
  }
  if (STAGES.has("quiz") && guard()) {
    await studio(user, "/api/learning/exam/generate", "konu testi", { topic: topics[1], questionCount: 5, difficulty: "medium" });
  }
  if (STAGES.has("cards") && guard()) {
    await studio(user, "/api/learning/flashcards/generate", "kartlar", { topic: topics[2], count: 6 });
  }
  if (STAGES.has("chat") && guard()) {
    await chat(user, "Peki bunu aklımda tutmak için kısa bir ipucu verir misin?", "sohbet 2", conversationId);
  }
  record("öğrenci turu tamam", { status: 200, ok: true });
}

/* ------------------------------------------------------------------------------------------------ maliyet */

async function priceMap() {
  const { data } = await service.from("ai_model_prices").select("model, input_per_1k, output_per_1k");
  return new Map((data ?? []).map((row) => [row.model, { input: Number(row.input_per_1k), output: Number(row.output_per_1k) }]));
}

async function runCost(ids, prices) {
  let usd = 0;
  let tokens = 0;
  let unpriced = 0;
  const byAction = new Map();
  for (let i = 0; i < ids.length; i += 40) {
    const { data, error } = await service
      .from("ai_usage_events")
      .select("action_code, model, tokens_in, tokens_out, cost_usd_estimate")
      .in("user_id", ids.slice(i, i + 40))
      .limit(20_000);
    if (error) return null;
    for (const row of data ?? []) {
      const price = prices.get(row.model);
      const own = row.cost_usd_estimate != null ? Number(row.cost_usd_estimate) : null;
      const calc = price ? (Number(row.tokens_in) / 1000) * price.input + (Number(row.tokens_out) / 1000) * price.output : null;
      const cost = own ?? calc;
      if (cost == null) unpriced += 1;
      else {
        usd += cost;
        byAction.set(row.action_code, (byAction.get(row.action_code) ?? 0) + cost);
      }
      tokens += Number(row.tokens_in) + Number(row.tokens_out);
    }
  }
  return { usd, tokens, unpriced, byAction };
}

/* ------------------------------------------------------------------------------------------------ temizlik */

const PURGE_TABLES = [
  "notifications", "in_app_notifications", "email_events", "email_dispatch_log", "weekly_surveys", "free_usage", "user_device_sessions",
  "consent_records", "cookie_consent_events", "email_preferences", "user_notification_preferences", "study_session_moods", "star_events",
  "open_timings", "exam_prep_review_items", "general_review_cards", "student_learning_memory", "question_reports", "exam_wizard_drafts",
  "explain_attempts", "ai_usage_events", "ai_validation_events", "abuse_events", "user_activity_days", "user_streaks", "learning_time",
  "messages", "conversations", "mistake_entries", "practice_exam_attempts", "practice_exams", "quiz_attempts", "quizzes",
  "flashcard_reviews", "flashcard_sets", "calendar_events", "exam_prep_node_attempts", "exam_prep_prefetch", "exam_preps", "study_plans",
  "subscriptions", "credit_reservations", "credit_ledger", "credit_wallets", "lesson_quality_samples", "tutor_memory_notes",
  "tutor_conversation_preps", "user_roles",
];

async function removeRun(id) {
  const file = id === "last"
    ? fs.readdirSync(AUTH_DIR).filter((f) => /^yuk-testi-.+\.json$/.test(f)).sort().pop()
    : `yuk-testi-${id}.json`;
  if (!file) die("Silinecek koşu dosyası yok (tests/.auth/yuk-testi-*.json).", 2);
  const saved = JSON.parse(fs.readFileSync(path.join(AUTH_DIR, file), "utf8"));
  if (saved.base !== BASE || saved.project !== url) die("Koşu ile hedef ortam eşleşmiyor.", 2);
  console.log(`Koşu ${saved.runId}: ${saved.users.length} hesap silinecek${DRY ? " (deneme)" : ""}`);
  let removed = 0;
  let failed = 0;
  for (const user of saved.users) {
    try {
      // Yalnız bu betiğin işaretli hesabı: başka bir kullanıcıya dokunulmaz.
      const { data } = await service.auth.admin.getUserById(user.id);
      if (!data?.user) {
        console.log(`  ${user.email}: zaten yok`);
        continue;
      }
      if (data.user.app_metadata?.yuktesti !== true || !String(data.user.email).endsWith(`@${EMAIL_DOMAIN}`)) {
        console.log(`  ${user.email}: işaret/adres uymuyor, dokunulmadı`);
        failed += 1;
        continue;
      }
      if (DRY) {
        console.log(`  ${user.email}: silinecek`);
        continue;
      }
      const { data: docs } = await service.from("documents").select("storage_path").eq("user_id", user.id);
      const paths = (docs ?? []).map((d) => d.storage_path).filter((p) => typeof p === "string" && p.startsWith(`${user.id}/`));
      if (paths.length) await service.storage.from("documents").remove(paths);
      for (const table of ["documents", ...PURGE_TABLES]) {
        const { error } = await service.from(table).delete().eq("user_id", user.id);
        if (error && !isMissing(error)) console.log(`  ${user.email}: ${table} silinemedi (${error.code ?? "?"})`);
      }
      const { error } = await service.auth.admin.deleteUser(user.id, false);
      if (error && error.code !== "user_not_found") throw new Error(`hesap silinemedi (${error.code ?? error.status ?? "?"})`);
      removed += 1;
    } catch (error) {
      failed += 1;
      console.log(`  ${user.email}: ${error.message}`);
    }
  }
  console.log(`Silinen: ${removed}, sorunlu: ${failed}`);
  if (!DRY && !failed) fs.rmSync(path.join(AUTH_DIR, file), { force: true });
}

/* ------------------------------------------------------------------------------------------------ koşu */

function report(startedAt, finishedAt, cost) {
  const rows = [...metrics.values()].sort((a, b) => a.op.localeCompare(b.op, "tr"));
  const lines = [];
  lines.push(`Koşu ${runId} · ${BASE} · ${USERS} öğrenci · ${Math.round((finishedAt - startedAt) / 1000)} sn`);
  if (stopped) lines.push(`DURDURULDU: ${stopped}`);
  lines.push("");
  lines.push("| İşlem | adet | başarısız | p50 | p95 | en yavaş | durum kodları |");
  lines.push("|---|---:|---:|---:|---:|---:|---|");
  for (const row of rows) {
    const sorted = [...row.ms].sort((a, b) => a - b);
    const statuses = [...row.statuses].map(([code, n]) => `${code}×${n}`).join(" ");
    lines.push(`| ${row.op} | ${row.count} | ${row.fail} | ${fmtMs(pct(sorted, 50))} | ${fmtMs(pct(sorted, 95))} | ${fmtMs(sorted.at(-1) ?? null)} | ${statuses} |`);
  }
  if (cost) {
    lines.push("");
    lines.push(`Gerçek maliyet (ai_usage_events, yalnız bu koşunun hesapları): ${cost.usd.toFixed(3)} $ · ${cost.tokens.toLocaleString("tr-TR")} jeton/birim${cost.unpriced ? ` · fiyatsız satır: ${cost.unpriced}` : ""}`);
    lines.push(`Eylem dökümü: ${[...cost.byAction].sort((a, b) => b[1] - a[1]).map(([code, usd]) => `${code} ${usd.toFixed(3)} $`).join(" · ")}`);
  }
  if (errors.length) {
    lines.push("");
    lines.push("İlk hatalar:");
    for (const line of errors.slice(0, 15)) lines.push(`  - ${line}`);
  }
  return lines.join("\n");
}

async function main() {
  if (REMOVE) return removeRun(REMOVE);
  if (DRY) {
    console.log(`Deneme: ${USERS} hesap (${EMAIL_DOMAIN}), hedef ${BASE}, bütçe ${BUDGET_USD} $, adımlar ${[...STAGES].join(",")}, açılış ${RAMP_SEC} sn.`);
    return;
  }
  if (process.env.YUK_TESTI_ONAY !== "evet") die("YUK_TESTI_ONAY=evet olmadan koşmaz (yerel uygulama ücretli modele istek gönderebilir).", 2);
  runId = new Date().toISOString().replace(/[-:T]/g, "").slice(2, 12) + crypto.randomBytes(2).toString("hex");
  state.startedAt = new Date().toISOString();
  console.log(`Koşu ${runId}: ${USERS} öğrenci → ${BASE} (bütçe ${BUDGET_USD} $, açılış ${RAMP_SEC} sn)`);

  const health = await fetch(`${BASE}/api/health`, { redirect: "error" }).then((r) => r.status).catch(() => 0);
  if (health !== 200) die(`${BASE}/api/health ${health || "ulaşılamadı"}; koşu başlamadı.`, 2);

  const prices = await priceMap();
  const startedAt = now();
  let lastCost = null;
  const monitor = setInterval(async () => {
    const ids = state.users.map((u) => u.id);
    if (!ids.length) return;
    const cost = await runCost(ids, prices);
    if (cost) lastCost = cost;
    if (cost && cost.usd >= BUDGET_USD * 0.9 && !stopped) stopped = "bütçe";
    const rows = [...metrics.values()];
    const total = rows.reduce((sum, r) => sum + r.count, 0);
    const failed = rows.reduce((sum, r) => sum + r.fail, 0);
    if (total >= 30 && failed / total > 0.5 && !stopped) stopped = "hata oranı %50'yi aştı";
    console.log(`  … ${Math.round((now() - startedAt) / 1000)} sn · hesap ${ids.length} · işlem ${total} (başarısız ${failed}) · maliyet ${cost ? cost.usd.toFixed(3) : "?"} $${stopped ? ` · DURDURULDU (${stopped})` : ""}`);
  }, 15_000);

  await Promise.all(Array.from({ length: USERS }, (_, i) => student(i + 1)));
  clearInterval(monitor);
  const finishedAt = now();
  const cost = (await runCost(state.users.map((u) => u.id), prices)) ?? lastCost;
  const text = report(startedAt, finishedAt, cost);
  fs.mkdirSync(AUTH_DIR, { recursive: true });
  fs.writeFileSync(path.join(AUTH_DIR, `yuk-testi-${runId}.rapor.md`), `${text}\n`);
  console.log(`\n${text}\n`);
  console.log(`Temizlik: node scripts/yuk-testi.mjs --remove=${runId}`);
}

main().catch((error) => die(`Durdu: ${error.message}`));
