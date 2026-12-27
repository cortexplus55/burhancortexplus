/**
 * Teknik kodların gündelik Türkçe karşılıkları.
 *
 * İşlem geçmişinde "credit_rule.updated", kredi bedellerinde
 * "IMAGE_SOLUTION" gibi kodlar duruyordu. Bunlar veritabanının dili;
 * yönetim panelini kullanan kişinin bilmesi gerekmiyor. Kod yine gösteriliyor
 * ama küçük ve ikincil — asıl satır artık okunabilir bir cümle.
 */

/** İşlem geçmişindeki kayıtlar. */
export const AUDIT_LABELS: Record<string, string> = {
  "credit_rule.updated": "Bir işlemin kredi bedeli değiştirildi",
  "credits.granted": "Kullanıcıya kredi verildi",
  "credits.adjusted": "Kullanıcının kredisi değiştirildi",
  "feature_flag.toggled": "Bir özellik açıldı ya da kapatıldı",
  "feature_flag.pilot_self": "Bir özellik yalnız kurucunun hesabında açıldı ya da kaldırıldı",
  "payment.refunded": "Ödeme iade edildi olarak işaretlendi",
  "plan.updated": "Paket bilgileri güncellendi",
  "promo.created": "Kampanya kodu oluşturuldu",
  "promo.enabled": "Kampanya kodu açıldı",
  "promo.disabled": "Kampanya kodu kapatıldı",
  "promo.beta_batch_created": "Toplu beta kodları üretildi",
  "promo.beta_shared_created": "Ortak beta kodu oluşturuldu",
  "email.campaign_created": "Toplu e-posta gönderimi başlatıldı",
  "email.campaign_cancelled": "Toplu e-posta gönderimi durduruldu",
  "email.single_sent": "Tek kişiye e-posta gönderildi",
  "email.test_sent": "Deneme e-postası gönderildi",
  "email.resend_probe": "Resend gönderim testi yapıldı",
  "email.smtp_probe": "Yedek SMTP gönderim testi yapıldı",
  "email.lifecycle_test": "Otomatik e-posta denemesi gönderildi",
  "email.referral_cap.saved": "Davet hediyesi günlük tavanı değiştirildi",
  "voice.gift_cap.saved": "Sesli öğretmen hediyesinin günlük tavanı değiştirildi",
  "cockpit.fx_rate.saved": "Dolar kuru kaydedildi",
  "cockpit.spend_cap.saved": "Günlük harcama tavanı kaydedildi",
  "founder_cockpit.settings.saved": "Kurucu Kokpiti ayarları kaydedildi",
  "founder_cockpit.expense.added": "Yurt dışı fatura eklendi",
  "founder_cockpit.expense.updated": "Yurt dışı fatura güncellendi",
  "founder_cockpit.expense.deleted": "Yurt dışı fatura silindi",
  "founder_cockpit.breaker.reset": "Koruma modu kaldırıldı",
  "founder_cockpit.alert.test": "Deneme alarm e-postası gönderildi",
  "founder_cockpit.push.test": "Deneme telefon bildirimi gönderildi",
  "founder_cockpit.check.run": "Sağlık kontrolü elle çalıştırıldı",
  "founder_cockpit.export": "Mali müşavir paketi indirildi",
  "prompt.activated": "Bir AI talimatı yayına alındı",
  "role.granted": "Kullanıcıya yetki verildi",
  "role.revoked": "Kullanıcının yetkisi geri alındı",
  "smtp.verify_ok": "E-posta bağlantısı test edildi ve çalıştı",
  "teacher_application.reviewed": "Öğretmen başvurusu sonuçlandırıldı",
  "admin_role.granted": "Bir hesaba yönetici yetkisi verildi",
  "admin_role.revoked": "Bir hesabın yönetici yetkisi geri alındı",
  "admin_gate.passed": "Kurucu yönetim girişi PIN ile doğrulandı",
  "admin_gate.wrong": "Kurucu yönetim girişinde yanlış PIN",
  "admin_gate.locked": "Kurucu yönetim girişi çok fazla yanlış PIN yüzünden kilitlendi",
  "admin_gate.misconfigured": "Kurucu yönetim girişi ayarı okunamadı",
  "admin_gate.locked_by_user": "Yönetim girişi bu cihazda kilitlendi",
  // 6 Kasım 2026: kodun yazdığı bütün eylemler (bekçi: yonetim-sistem.test.ts kaynakta arar).
  "payment.token.created": "Ödeme sayfası açıldı (sözleşme onayıyla)",
  "payment.completed": "Ödeme tamamlandı",
  "payment.amount_mismatch": "Ödeme tutarı beklenenle uyuşmadı",
  "payment.held_for_review": "Ödeme incelemeye alındı (kredi verilmedi)",
  "payment.review_approved": "İncelemedeki ödeme onaylandı",
  "payment.paytr_status_checked": "PayTR ödeme durumu yeniden sorgulandı",
  "payment.store_sandbox_ignored": "Mağaza test (SANDBOX) olayı canlıda uygulanmadı",
  "payment.store_environment_ignored": "Mağaza bildirimi ortam uyuşmadığı için işlenmedi",
  "payment.store_purchase_review": "Mağaza ödemesi doğrulanamadı ve incelemeye alındı",
  "payment.store_refund_review": "Mağaza iadesi dönem kontrolü için bekliyor",
  "subscription.store_trial_review": "Mağaza denemesinin işlem belgesi kontrol edilmeli",
  "payment.refund.partial": "Ödemenin bir kısmı iade edildi",
  "subscription.extended": "Abonelik süresi elle uzatıldı",
  "subscription.cancelled": "Öğrenci aboneliğini yenilemeyeceğini bildirdi",
  "subscription.resumed": "Öğrenci aboneliğini yeniden sürdürdü",
  "subscription.test_granted": "Deneme amaçlı abonelik tanımlandı",
  // Mağaza (App Store / Google Play, RevenueCat bildirimi).
  "payment.store_completed": "Mağaza satın alması tamamlandı",
  "payment.store_refunded": "Mağaza satın alması iade edildi",
  "subscription.store_trial_started": "Mağazada ücretsiz deneme başladı",
  "subscription.store_cancelled": "Mağaza aboneliğinin yenilenmesi kapatıldı",
  "subscription.store_uncancelled": "Mağaza aboneliğinin yenilenmesi yeniden açıldı",
  "subscription.store_expired": "Mağaza aboneliği sona erdi",
  "subscription.store_billing_issue": "Mağaza yenileme ücretini alamadı",
  "support.created": "Destek talebi açıldı",
  "privacy.account_deleted_by_email": "Hesap, e-postadaki onay bağlantısıyla silindi",
  "auth.new_account_discarded": "Girişte yanlışlıkla açılan boş hesap öğrencinin isteğiyle silindi",
  "auth.apple_revoke_failed": "Apple ile girişin iptali başarısız oldu (günlük tur bir kez daha dener)",
  "auth.apple_consent_revoked": "Öğrenci Apple ayarlarından uygulamanın erişimini kaldırdı; oturumları kapatıldı",
  "auth.apple_account_deleted": "Öğrenci Apple hesabını sildi (Cortex Plus hesabı yerinde)",
  "auth.apple_email_disabled": "Öğrenci Apple gizli e-posta yönlendirmesini kapattı",
  "auth.apple_email_enabled": "Öğrenci Apple gizli e-posta yönlendirmesini açtı",
  "auth.identity_unlinked": "Öğrenci bir giriş yöntemini hesabından kaldırdı",
  "auth.identity_linked": "Öğrenci hesabına yeni bir giriş yöntemi bağladı",
  "auth.identity_change_reported": "Öğrenci giriş yöntemindeki bir değişikliği tanımadı (bağlantı kaldırıldı, oturumlar kapandı)",
  "ai.reply_reported": "Öğretmen yanıtı bildirildi",
  "support.answered": "Destek talebi cevaplandı olarak işaretlendi",
  "prep.share_hidden": "Telif bildirimi üzerine paylaşım kapatıldı",
  "duel.report_hidden": "Düello oyuncusunun adı gizlendi",
  "testimonial.approved": "Öğrenci yorumu onaylandı",
  "testimonial.hidden": "Öğrenci yorumu gizlendi",
  "duel.report_dismissed": "Düello bildirimi kapatıldı",
  "support.prep_viewed": "Destek için öğrencinin hazırlığına bakıldı",
  "prompt.saved": "Bir AI talimatının yeni sürümü kaydedildi",
  "promo.redeemed": "Bir kod kullanıldı",
  "campaign.started": "Duyuru bandı başlatıldı",
  "campaign.ended": "Duyuru bandı kapatıldı",
  "pool_item.restored": "Karantinadaki soru havuza geri alındı",
  "pool_item.rejected": "Karantinadaki soru reddedildi",
  "pool_item.regenerated": "Karantinadaki soru reddedildi ve yerine yenisi üretildi",
  "pool_item.superseded_archived": "Eski sürüm sorular arşivlendi",
  "founder.daily_costs_confirmed": "Kurucu günlük toplam gideri doğruladı",
  "founder.package_costs_confirmed": "Kurucu paket giderlerini kaydetti",
  "ops.daily_digest": "Günlük özet e-postası gönderildi",
  "ops.daily_digest_manual": "Günlük özet e-postası elle gönderildi",
  "generation.admin_reset": "Takılı kalan bir üretim elle sıfırlandı",
  "document.analysis_rerun": "Belgenin öğretmen analizi yeniden başlatıldı",
  "teacher.application.approved": "Öğretmen başvurusu onaylandı",
  "teacher.application.rejected": "Öğretmen başvurusu reddedildi",
  "user.suspended": "Hesap askıya alındı",
  "user.unsuspended": "Hesabın askısı kaldırıldı",
  free_preview_on: "\"Ücretsiz gibi gör\" önizlemesi açıldı",
  free_preview_off: "\"Ücretsiz gibi gör\" önizlemesi kapatıldı",
  "subscription.granted": "Kullanıcıya ücretsiz paket tanımlandı",
  "subscription.cancelled_by_admin": "Kullanıcının aboneliği yönetici tarafından iptal edildi",
  "stars.adjusted": "Kullanıcının yıldızı değiştirildi",
  "email.confirmed_by_admin": "Kullanıcının e-postası onaylı işaretlendi",
  "devices.reset": "Kullanıcı bütün cihazlardan çıkarıldı",
  "exam_preps.deleted_by_founder": "Kullanıcının hazırlıkları kalıcı olarak silindi",
  "documents.deleted_by_founder": "Kullanıcının belgeleri kalıcı olarak silindi",
  "system.maintenance_run": "Elle bakım: yetim yüklemeler ve soğuk vektörler temizlendi",
};

/** İşlem kaydının "ilgili kayıt" türü (`entity_type`) — ham tablo adı gösterilmez. */
export const ENTITY_LABELS: Record<string, string> = {
  store_event: "Mağaza olayı",
  user_push_tokens: "Telefon bildirim anahtarı",
  student_testimonial: "Öğrenci yorumu",
  admin_gate: "Yönetim girişi",
  credit_rule: "Kredi kuralı",
  day: "Gün",
  document: "Belge",
  duel_report: "Düello bildirimi",
  email_campaign: "E-posta gönderimi",
  exam_prep: "Sınav hazırlığı",
  exam_prep_generation_job: "Üretim işi",
  feature_flag: "Özellik anahtarı",
  founder_alert_logs: "Kurucu alarmı",
  founder_cloud_expenses: "Yurt dışı fatura",
  founder_cockpit: "Kurucu Kokpiti",
  founder_cockpit_settings: "Kurucu Kokpiti ayarları",
  founder_health_snapshots: "Sağlık kontrolü",
  item_bank: "Havuz sorusu",
  payment: "Ödeme",
  plan: "Paket",
  profile: "Hesap",
  promo_batch: "Kod paketi",
  promo_campaign: "Duyuru bandı",
  promo_code: "Kod",
  prompt_version: "AI talimatı",
  subscription: "Abonelik",
  support_request: "Destek talebi",
  data_deletion_request: "Hesap silme talebi",
  message: "Sohbet mesajı",
  system: "Sistem",
  teacher_application: "Öğretmen başvurusu",
  user: "Hesap",
  auth_identity: "Giriş yöntemi",
  user_role: "Yetki",
};

/** Kredi bedeli tablosundaki işlem kodları. */
export const ACTION_LABELS: Record<string, string> = {
  CHAT_MESSAGE: "Sohbette bir soru sorma",
  IMAGE_SOLUTION: "Fotoğraftan soru çözme",
  QUIZ_GENERATE: "Konu testi üretme",
  TRUE_FALSE_GENERATE: "Doğru/yanlış üretme",
  STEP_REEXPLAIN: "Ders adımını farklı anlatma",
  DUEL_GENERATE: "Düello kurma",
  FLASHCARD_GENERATE: "Kart seti üretme",
  EXAM_GENERATE: "Deneme sınavı üretme",
  STUDY_PLAN_GENERATE: "Ders üretme",
  DOCUMENT_PAGE_PROCESS: "Yüklenen dokümanın bir sayfasını işleme",
  DOCUMENT_SCAN_PAGE: "Taranmış sayfa okuma (ek)",
  PODCAST_GENERATE: "Podcast üretme",
  ORAL_EXAM: "Sözlü sınav",
  ORAL_EXAM_GENERATE: "Sözlü deneme",
  VOICE_TURN: "Sesli sohbet turu",
  AI_CHAT_STANDARD: "Sohbet mesajı",
  PRACTICE_EXAM_GENERATE: "Yazılı deneme sınavı",
  WRITTEN_EXAM: "Yazılı sınav değerlendirme",
  // Kullanım kaydındaki (ai_usage_events) iç kodlar: öğrenciden kredi düşmeyen işler de burada sayılır.
  AI_CHAT_ADVANCED: "Sohbet mesajı (ayrıntılı)",
  AI_CHAT_PARENT: "Veli sohbeti",
  PRACTICE_EXAM_GRADE: "Yazılı deneme notlama",
  VIDEO_GENERATE: "Video ders üretme",
  SKETCH_VIDEO_GENERATE: "Çizimli video üretme",
  AUDIO_SYNTHESIZE: "Seslendirme",
  TTS_SYNTHESIZE: "Seslendirme (metinden sese)",
  TTS_MIGRATION: "Seslendirme (model geçişi, öğrenciden ücretsiz)",
  STT_TRANSCRIBE: "Sesi yazıya çevirme",
  DOCUMENT_CLEAN: "Belge sayfasını temizleme",
  DOCUMENT_SUPPLEMENT_GENERATE: "Ünite eki üretme",
  TOPIC_MAP_OUTLINE: "Konu haritası çıkarma",
  TOPIC_MAP_GROUP: "Konuları gruplama",
  TOPIC_UNITS: "Kavram birimleri çıkarma",
  PREP_TITLE: "Hazırlık adı yazma",
  PREP_SPINE: "Ders omurgası yazma",
  PREP_INTAKE: "Kurulum sohbeti",
  CHAT_TITLE: "Sohbet başlığı yazma",
  SOLVE_DETECT: "Fotoğraftaki soruları sayma",
  TUTOR_MEMORY_NOTE: "Öğretmen notu yazma",
  LESSON_PREFETCH: "Dersi önceden yazma (kredisiz)",
  CONTENT_PREFETCH: "İçeriği önceden yazma (kredisiz)",
  SHARED_CONTENT_LESSON: "Hazır müfredat dersi",
  SHARED_CONTENT_MEDIA: "Hazır müfredat ses ve görseli",
  ADAPTIVE_JEV: "Uyarlamalı oturum",
  ADAPTIVE_ANSWER_EVAL: "Uyarlamalı cevap değerlendirme",
  ADAPTIVE_ACTION_CONTENT: "Uyarlamalı içerik",
  POOL_LESSON_VIEW: "Hazır ders açma",
  POOL_CARDS: "Hazır kart seti",
  POOL_QUIZ: "Hazır test",
  EXPORT_PDF: "PDF olarak dışa aktarma",
  REALTIME_VOICE_MINUTE: "Canlı sesli öğretmen (dakika)",
  REALTIME_VOICE: "Canlı sesli öğretmen",
  REALTIME_VOICE_TRIAL: "Canlı sesli öğretmen denemesi",
};

/** Ödeme durumları (payments.status). */
export const PAYMENT_STATUS = {
  paid: { label: "Ödendi", tone: "ok" },
  pending: { label: "Bekliyor", tone: "warn" },
  failed: { label: "Başarısız", tone: "bad" },
  refunded: { label: "İade edildi", tone: "mute" },
} as const;

/** PayTR bildiriminin sonucu: "success" ya da "failed". */
export function webhookStatusLabel(status: string | null | undefined): string {
  if (status === "success") return "Başarılı";
  if (status === "failed") return "Başarısız";
  return "Bilinmiyor";
}

/** Sistem durumundaki servislerin ne işe yaradığı. */
export const SERVICE_NOTES: Record<string, string> = {
  Supabase: "Kullanıcılar, sohbetler ve bütün veriler burada tutuluyor.",
  "Supabase service key": "Yönetim panelinin veriye erişmesi için gerekli.",
  OpenAI: "Yapay zekâ yanıtları buradan geliyor. Eksikse AI hiç çalışmaz.",
  PayTR: "Ödeme altyapısı. Eksikse paket satın alınamaz.",
  "Workspace SMTP": "Doğrulama ve bildirim e-postaları buradan gidiyor (Resend tanımlıysa yedek yol).",
  Resend: "İşlem e-postası sağlayıcısı. Anahtar tanımlıysa e-postalar önce buradan gider; eksikse Workspace SMTP tek yoldur.",
  "Upstash Redis":
    "İstek sınırlama sayacı. Tanımsızsa sayaç her sunucuda ayrı tutulur ve sınır fiilen çalışmaz.",
  PostHog: "Kullanım istatistikleri. Eksikse kimin ne yaptığı ölçülmez.",
  Sentry: "Hata takibi. Eksikse bir kullanıcıda site patlarsa haberin olmaz.",
};

/** Sistem sayfasında servisin görünen adı (kod içindeki ad İngilizce kalabilir; ekranda Türkçe). */
export const SERVICE_DISPLAY: Record<string, string> = {
  "Supabase service key": "Supabase servis anahtarı",
  "Workspace SMTP": "E-posta sunucusu (Workspace SMTP)",
  Resend: "İşlem e-postası (Resend)",
  "Upstash Redis": "Hız Sınırı sayacı (Upstash Redis)",
  PostHog: "Kullanım istatistiği (PostHog)",
  Sentry: "Hata takibi (Sentry)",
};

export function serviceDisplay(name: string): string {
  return SERVICE_DISPLAY[name] ?? name;
}

/** Bilinmeyen eylemde ham kod ana satıra çıkmaz; kod yalnız küçük ikincil yazıda kalır. */
export const UNKNOWN_AUDIT_LABEL = "Tanımlanmamış işlem";

export function auditLabel(action: string): string {
  return AUDIT_LABELS[action] ?? UNKNOWN_AUDIT_LABEL;
}

export function entityLabel(entityType: string | null | undefined): string {
  if (!entityType) return "—";
  return ENTITY_LABELS[entityType] ?? "Diğer kayıt";
}

/** Kimlik ya da kısa kod: uzun kimlik ilk 8 karakteriyle (tamamı ipucunda). */
export function shortEntityId(id: string | null | undefined): string {
  if (!id) return "";
  return id.length > 12 ? `${id.slice(0, 8)}…` : id;
}

export function actionLabel(code: string): string {
  return ACTION_LABELS[code] ?? code;
}

/** Kullanım tablosunda: bilinmeyen iç kod ekranda kod olarak değil "Diğer işlem" diye görünür. */
export function usageActionLabel(code: string | null | undefined): string {
  return (code && ACTION_LABELS[code]) || "Diğer işlem";
}
