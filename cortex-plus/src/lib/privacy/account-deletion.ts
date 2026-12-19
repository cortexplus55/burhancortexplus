import "server-only";
import { localDatabase } from "@/lib/learning/local-practice/gate";
import { invalidateSessionUserContext } from "@/lib/auth/session-context";
import { revokeStoredAppleToken } from "@/lib/auth/apple-server";
import type { SupabaseClient } from "@supabase/supabase-js";
import { isOwnedDocumentStoragePath } from "@/lib/documents/storage-path";
import { missingRelation } from "@/lib/learning/missing-column";

// Financial records retain the anonymised profile key: for accounts with payments the auth user is only
// soft-deleted, because hard-deleting it would cascade through the profile and destroy the payment trail.
// Accounts without payments are removed completely (see deleteAuthUser).
const USER_CONTENT_TABLES = [
  "phone_upload_sessions", "exam_prep_generation_jobs", "exam_preps",
  "practice_exam_attempts", "practice_exams", "quiz_attempts", "quizzes",
  "flashcard_reviews", "flashcard_sets", "messages", "conversations",
  "study_plans", "learning_goals", "mistake_entries", "daily_drills",
  "calendar_events", "notifications", "user_progress", "mastery_scores",
  "weak_topics", "study_session_moods", "user_streaks", "user_activity_days", "learning_time",
  "classroom_posts", "user_apps", "lab_app_plays", "lab_app_ratings", "lab_puzzle_runs",
  "teacher_applications", "teacher_verifications", "teacher_usage",
  "support_requests", "email_events", "ai_usage_events", "ai_validation_events",
  "document_page_grants", "model_upgrade_grants", "abuse_events", "user_roles",
  "adaptive_jev_decisions", "adaptive_learning_events", "adaptive_learning_sessions",
  "adaptive_scheduled_reviews", "adaptive_daily_plan_items", "adaptive_daily_plans",
  "adaptive_master_plans",
  // 19 Ekim 2026: yıldız kayıtları, kurulum taslağı ve haftalık anket de öğrencinin verisi. İlk ikisi listede
  // yoktu: profil anonimleşse de satırlar kalıyordu (silme işçisi profili silmez, CASCADE çalışmaz).
  "star_events", "exam_wizard_drafts", "weekly_surveys", "open_timings",
  // 20 Ekim 2026: günü gelen tekrar kayıtları. Hazırlık silinince CASCADE; hesap silinince burada
  // (silme işçisi hazırlığı değil profili anonimleştirir). Tablo canlıda olmadan bu satır yayına çıkmaz.
  "exam_prep_review_items",
  // 24 Ekim 2026: ücretsiz katmanın sayaçları (haftalık ders, günlük mesaj/fotoğraf). Tablo koddan önce gelir:
  // 20261024121000 yalnız ekleme yapar ve kod yayınından ÖNCE uygulanır (KREDI-SISTEMI.md, "Canlıya geçiş"
  // a). Tablo yokken bu adım düşer ve silme isteği bekler; sıra bu yüzden önemli.
  "free_usage",
  // 25 Ekim 2026: anlatarak öğren geçmişi. Göç canlıda yoksa silme bu tabloyu atlar (missingRelation).
  "explain_attempts",
  // 31 Ekim 2026: hızlı başlatmanın bekleyen materyali. Hazırlık silinince CASCADE; tablo yoksa atlanır.
  "exam_prep_pending_materials",
  // 31 Ekim 2026: cihaz sınırının oturum kayıtları (tarayıcı bilgisi dahil). Silme işçisi auth.users'ı silmez,
  // CASCADE çalışmaz; satırlar burada gider. Göç canlıda yoksa atlanır.
  "user_device_sessions",
  // 31 Ekim 2026 (Paket J2 #10): soru hata bildirimleri. Tablo yoksa atlanır.
  "question_reports",
  // 5 Kasım 2026: öğrenme hafızası özeti. auth.users CASCADE var ama silme işçisi auth kullanıcısını her zaman
  // silmez (ödeme kaydı olan hesap yumuşak silinir); satır burada gider. Göç canlıda yoksa atlanır.
  "student_learning_memory",
  // 7 Kasım 2026 (uyum paketi): çerez tercihi kayıtları. Profil anonimleşse de satırlar kalırdı. Onay kayıtları
  // (`consent_records`) bilerek listede yok: ödeme kaydı olan hesapta uyuşmazlık kanıtı olarak profille kalır.
  "cookie_consent_events",
  // 7 Kasım 2026 (e-posta ağı): kampanya izni ve gönderim alıcı satırları. Silme işçisi profili anonimleştirir,
  // CASCADE çalışmaz; satırlar burada gider. Göç canlıda yoksa atlanır.
  "email_preferences",
  "email_campaign_recipients",
  // 8 Kasım 2026: genel tekrar destesi (sohbetin "Akılda kalsın" kartları). Göç canlıda yoksa atlanır.
  "general_review_cards",
  // 19 Kasım 2026 (Faz 4): "Farklı anlat" adım önbelleği. Hazırlık silinince CASCADE; tablo yoksa atlanır.
  "exam_prep_step_reexplains",
  // 20 Kasım 2026 (Faz 7): sınav sonrası not, yorum ve gösterim izni. Hazırlık silinince CASCADE da siler; açıkça
  // burada da (sıra ya da kısıt değişse de satır kalmasın). Göç canlıda yoksa atlanır.
  "exam_feedback_testimonials",
  // 21 Kasım 2026 (Faz 11): öğretmen notları (oturum sonu öğrenme gözlemleri). Konuşma silinince CASCADE; silme işçisi
  // konuşmasız kalan notları da burada siler. Göç canlıda yoksa atlanır.
  "tutor_memory_notes",
  // Faz 11: konuşmanın bağlandığı hazırlık (sohbet geçmişi gruplaması). Konuşma ya da hazırlık silinince CASCADE.
  "tutor_conversation_preps",
  // 26 Kasım 2026 (mobil uygulama): anlık bildirim cihaz anahtarları. Göç canlıda yoksa atlanır.
  "user_push_tokens",
  // 11 Aralık 2026 (G-4): giriş yöntemi bağlama izni, değişiklik kayıtları ve doğrulama kodu. Göç yoksa atlanır.
  "identity_link_permits",
  "account_security_events",
  "account_reauth_codes",
  // 11 Aralık 2026 (T-3): canlı sesli öğretmenin "ilk 2 dakika hediye" hakkı. auth.users CASCADE var ama yumuşak
  // silinen hesapta satır burada gider (posta kutusu kuralı yaşayan hesaplar arasında). Göç canlıda yoksa atlanır.
  "voice_gift_claims",
  // 11 Aralık 2026 (L-2): mağaza aboneliğinin ücretsiz deneme kaydı (ödeme değil; ödeme satırı açılmaz). auth.users
  // CASCADE var; yumuşak silinen hesapta satır burada gider. Göç canlıda yoksa atlanır.
  "store_trials",
  // 11 Aralık 2026 (L-4): öğrenci yorumları (onay kuyruğu, gösterim izni). auth.users CASCADE var; yumuşak silinen
  // hesapta da yorum burada gider (ana sayfadan da kalkar). Göç canlıda yoksa atlanır.
  "student_testimonials",
  // 11 Aralık 2026: "Tahtada anlat" dersleri ve tahta notları. auth.users CASCADE var; yumuşak silinen hesapta da
  // burada gider. Göç canlıda yoksa atlanır.
  "board_lessons",
  // 12 Aralık 2026 (Hazırlık Motoru Aşama 1): kalıcı iş kuyruğu. auth.users CASCADE var; yumuşak silinen hesapta da
  // burada gider. Göç canlıda yoksa atlanır.
  "prep_jobs",
  // 12 Aralık 2026 (Aşama 3): Ders Omurgası ve Öğretim Hafızası. Hazırlık ve auth.users CASCADE var; yumuşak silinen
  // hesapta burada gider. Göç canlıda yoksa atlanır.
  "prep_lesson_spine",
  "prep_teaching_memory",
  // G9 (17 Aralık 2026): toplu çözümde "başladı" işareti. auth.users CASCADE var; yumuşak silinen hesapta burada gider.
  // Göç canlıda yoksa atlanır.
  "solve_question_starts",
  // 17 Aralık 2026 (Hazırlık Motoru Aşama 6): tek hazırlık puanı (gölge mod). Hazırlık ve auth.users CASCADE var;
  // yumuşak silinen hesapta burada gider. Göç canlıda yoksa atlanır.
  "prep_topic_state",
  // 17 Aralık 2026 (Aşama 7): sıradaki adım kararları (gölge mod). Göç canlıda yoksa atlanır.
  "prep_decisions",
  "lesson_practice_turns",
] as const;

const OPTIONAL_PURGE_TABLES = new Set([
  "explain_attempts",
  "exam_prep_pending_materials",
  "user_device_sessions",
  "question_reports",
  "student_learning_memory",
  "cookie_consent_events",
  "email_preferences",
  "email_campaign_recipients",
  "general_review_cards",
  "exam_prep_step_reexplains",
  "exam_feedback_testimonials",
  "tutor_memory_notes",
  "tutor_conversation_preps",
  "user_push_tokens",
  "identity_link_permits",
  "account_security_events",
  "account_reauth_codes",
  "voice_gift_claims",
  "store_trials",
  "student_testimonials",
  "board_lessons",
  "prep_jobs",
  "prep_lesson_spine",
  "prep_teaching_memory",
  "solve_question_starts",
  "prep_topic_state",
  "prep_decisions",
  "lesson_practice_turns",
]);

/**
 * Ödeme kaydı olmayan hesapta auth kullanıcısı tamamen silinir (KVKK: "hesabın kapanır" = giriş kaydı da gider).
 * Ödeme kaydı varsa (payments / parent_payment_requests) yasal saklama için yumuşak silme: e-posta
 * anonimleşir, giriş kapanır, ödeme satırları CASCADE ile yok olmaz. Sert silme bir kısıt yüzünden
 * düşerse yine yumuşak silmeye iner; ikisi de düşerse adım başarısız sayılır ve cron yeniden dener.
 */
export async function hasFinancialRecords(service: SupabaseClient, userId: string): Promise<boolean> {
  for (const [table, column] of [["payments", "user_id"], ["payments", "beneficiary_user_id"], ["parent_payment_requests", "student_id"]] as const) {
    const { count, error } = await service.from(table).select("id", { count: "exact", head: true }).eq(column, userId);
    if (error) return true; // emin değilsek kaydı koru
    if ((count ?? 0) > 0) return true;
  }
  return false;
}

async function deleteAuthUser(service: SupabaseClient, userId: string): Promise<"hard" | "soft" | null> {
  const gone = (error: { code?: string } | null) => !error || error.code === "user_not_found";
  if (!(await hasFinancialRecords(service, userId))) {
    const { error } = await service.auth.admin.deleteUser(userId, false);
    if (gone(error)) return "hard";
  }
  const { error } = await service.auth.admin.deleteUser(userId, true);
  return gone(error) ? "soft" : null;
}

/**
 * Bu düzeltmeden önce tamamlanan taleplerde auth kaydı yumuşak silinmiş kaldı. Son 60 günde tamamlanan ve ödeme
 * kaydı olmayan taleplerin auth kullanıcısını tamamen siler (profil + talep satırı CASCADE ile gider, yani
 * iş kendini sınırlar). Tekrar çalışması zararsız: silinmiş kullanıcıda user_not_found döner.
 */
export async function finalizeCompletedDeletions(service: SupabaseClient, limit = 50): Promise<number> {
  const since = new Date(Date.now() - 60 * 86_400_000).toISOString();
  const { data, error } = await service.from("data_deletion_requests")
    .select("id, user_id").eq("status", "completed").gte("processed_at", since).limit(limit);
  if (error) return 0;
  let removed = 0;
  for (const row of data ?? []) {
    const userId = row.user_id as string;
    if (await hasFinancialRecords(service, userId)) continue;
    const { error: deleteError } = await service.auth.admin.deleteUser(userId, false);
    if (!deleteError) removed += 1;
    else if (deleteError.code !== "user_not_found") console.error("data_deletion_finalize_failed", { requestId: row.id });
  }
  return removed;
}

/** Every step is checked and repeatable by the deletion worker. */
export async function purgeUserData(service: SupabaseClient, userId: string): Promise<
  { ok: true } | { ok: false; error: string }
> {
  // G-3 (10 Aralık 2026, App Store 5.1.1(v)): Apple ile açılmış hesapta Apple'daki yetkilendirme önce iptal edilir.
  // Başarısızsa silme DURMAZ: satır "bekliyor" kalır, günlük tur bir kez daha dener (`retryPendingAppleRevokes`).
  await revokeStoredAppleToken(service, userId).catch(() => "none");

  let step = "profile_disable";
  try {
    const { error: disableError } = await service.from("profiles")
      .update({ deleted_at: new Date().toISOString() }).eq("id", userId);
    if (disableError) return { ok: false, error: step };
    // Faz 2: silinen hesap önbellekteki "etkin" kaydıyla bir an bile geçmesin.
    await invalidateSessionUserContext(userId);

    step = "subscription_cancel";
    const { error: subscriptionError } = await service.from("subscriptions")
      .update({ status: "cancelled", cancel_at_period_end: true, updated_at: new Date().toISOString() })
      .eq("user_id", userId).eq("status", "active");
    if (subscriptionError) return { ok: false, error: step };

    for (const table of USER_CONTENT_TABLES) {
      if (table === "lesson_practice_turns" && !localDatabase()) continue;
      step = `purge_${table}`;
      const { error } = await service.from(table).delete().eq("user_id", userId);
      if (error && OPTIONAL_PURGE_TABLES.has(table) && missingRelation(error)) continue;
      if (error) return { ok: false, error: step };
    }
    // 26 Kasım 2026 (mobil 1. adım): düello engelleri ve bildirimleri. Öğrencinin kendi engelleri ve bildirimleri
    // silinir; başkasının onu engellediği satır da gider, ona yapılan bildirimde kimliği boşalır (yönetici kararı ve
    // ad kalır). Göç canlıda yoksa atlanır.
    for (const [table, column, action] of [
      ["duel_blocks", "blocker_id", "delete"],
      ["duel_blocks", "blocked_user_id", "delete"],
      ["duel_reports", "reporter_id", "delete"],
      ["duel_reports", "reported_user_id", "clear"],
    ] as const) {
      step = `purge_${table}_${column}`;
      const query = action === "delete" ? service.from(table).delete() : service.from(table).update({ [column]: null });
      const { error } = await query.eq(column, userId);
      if (error && missingRelation(error)) continue;
      if (error) return { ok: false, error: step };
    }
    for (const table of ["classroom_members", "assignment_submissions"]) {
      step = `purge_${table}`;
      const { error } = await service.from(table).delete().eq("student_id", userId);
      if (error) return { ok: false, error: step };
    }
    // 20 Kasım 2026 (Faz 7): sınıfla paylaşım ödül kayıtları; öğrenci paylaşan ya da klonlayan taraf olabilir. Kredi
    // hareketinin kendisi deftere (credit_ledger) kalır. Göç canlıda yoksa atlanır.
    for (const column of ["referrer_user_id", "referred_user_id"]) {
      step = "purge_referral_credit_rewards";
      const { error } = await service.from("referral_credit_rewards").delete().eq(column, userId);
      if (error && missingRelation(error)) break;
      if (error) return { ok: false, error: step };
    }

    // Include soft-deleted documents and page beyond the API's default row cap.
    while (true) {
      step = "documents_list";
      const { data: docs, error } = await service.from("documents")
        .select("id, storage_path, part_of").eq("user_id", userId).limit(100);
      if (error) return { ok: false, error: step };
      if (!docs?.length) break;
      // Parça kopyası (document-head.ts) ana belgenin dosyasını paylaşır: yolu ana belgenin klasöründedir ve
      // dosya ana belgeyle silinir. Eskiden parçası olan her hesabın silinmesi burada takılıyordu.
      if (docs.some((d) => !isOwnedDocumentStoragePath(d.storage_path, userId, d))) {
        return { ok: false, error: "documents_storage_path" };
      }
      const paths = docs.filter((d) => !d.part_of).map((d) => d.storage_path as string).filter(Boolean);
      step = "documents_storage";
      if (paths.length) {
        const { error: storageError } = await service.storage.from("documents").remove(paths);
        if (storageError) return { ok: false, error: step };
      }
      step = "documents_records";
      const { error: deleteError } = await service.from("documents").delete()
        .eq("user_id", userId).in("id", docs.map((d) => d.id));
      if (deleteError) return { ok: false, error: step };
    }

    // G7 (17 Aralık 2026): öğrencinin video dersleri (`lesson-audio` kovasında `video/<kullanıcı>/<video>/`). Ders ve
    // podcast sesleri içerik özetiyle saklanır ve kimseye bağlı değildir (aynı cümle herkese aynı dosya); onlar kalır.
    // Paylaşımlı hazır ünite videoları `video/shared/` altında, kullanıcı klasörüne yazılmaz.
    step = "video_storage";
    if (!(await removeUserVideoFiles(service, userId))) return { ok: false, error: step };

    step = "profile_anonymize";
    const { error: profileError } = await service.from("profiles").update({
      full_name: "Silinmiş hesap", avatar_url: null, focus_subject: null,
      grade_level: null, school_name: null, phone: null, parent_relation: null,
      school_id: null, invite_code: null, referral_code: null, referred_by: null,
      study_reminder_email: false, onboarding_completed_at: null,
      updated_at: new Date().toISOString(),
    }).eq("id", userId);
    if (profileError) return { ok: false, error: step };

    step = "auth_delete";
    const authResult = await deleteAuthUser(service, userId);
    if (!authResult) return { ok: false, error: step };
    return { ok: true };
  } catch {
    return { ok: false, error: step };
  }
}

export async function processPendingDeletionRequests(service: SupabaseClient, limit = 20): Promise<number> {
  const { data: pending, error } = await service.from("data_deletion_requests")
    .select("id, user_id").is("processed_at", null)
    .order("requested_at", { ascending: true }).limit(limit);
  if (error) throw new Error("data_deletion_queue_unavailable");
  let processed = 0;
  for (const row of pending ?? []) {
    const result = await purgeUserData(service, row.user_id as string);
    if (!result.ok) {
      console.error("data_deletion_failed", { requestId: row.id, step: result.error });
      continue;
    }
    const { error: updateError } = await service.from("data_deletion_requests")
      .update({ processed_at: new Date().toISOString(), status: "completed" }).eq("id", row.id);
    if (updateError) throw new Error("data_deletion_receipt_failed");
    processed += 1;
  }
  return processed;
}

/**
 * Kullanıcının video klasörünü boşaltır (G7). Klasör iki düzey: `video/<kullanıcı>/<video>/<dosya>`. Kova ya da klasör
 * yoksa başarı; silme düşerse false (adım yeniden denenir).
 */
export async function removeUserVideoFiles(service: SupabaseClient, userId: string): Promise<boolean> {
  const bucket = service.storage.from("lesson-audio");
  if (typeof bucket?.list !== "function") return true;
  const root = `video/${userId}`;
  for (let round = 0; round < 20; round += 1) {
    const { data: folders, error } = await bucket.list(root, { limit: 100 });
    if (error) return /not.?found/i.test(error.message ?? "");
    if (!folders?.length) return true;
    const paths: string[] = [];
    for (const folder of folders) {
      if (folder.id) {
        paths.push(`${root}/${folder.name}`);
        continue;
      }
      const { data: files, error: listError } = await bucket.list(`${root}/${folder.name}`, { limit: 1000 });
      if (listError) return false;
      for (const file of files ?? []) paths.push(`${root}/${folder.name}/${file.name}`);
    }
    if (!paths.length) return true;
    const { error: removeError } = await bucket.remove(paths);
    if (removeError) return false;
  }
  return false;
}
