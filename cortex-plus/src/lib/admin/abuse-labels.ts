import type { AbuseSignal, AbuseSeverity } from "@/lib/abuse/record";

/**
 * Sinyal adlarının gündelik Türkçe karşılığı.
 *
 * Panelde `rate_limit` yazsaydı, paneli açan kişinin ne olduğunu anlaması için
 * koda bakması gerekirdi. Menüdeki diğer başlıklarda olduğu gibi burada da
 * ekranda görünen şey cümle, kod değil.
 */
export const ABUSE_LABELS: Record<string, string> = {
  rate_limit: "Hız Sınırına takıldı",
  daily_cap: "Günlük Tavanı doldurdu",
  moderation: "İçerik denetimi işaretledi",
  multi_account: "Çoklu hesap şüphesi",
  token_bruteforce: "Kod deneme",
  storage_cap: "Yükleme alanı doldu",
  session_spread: "Aynı hesap çok yerden",
  invalid_signature: "Geçersiz ödeme bildirimi imzası",
  admin_denied: "Yetkisiz yönetim erişimi",
  cron_denied: "Yetkisiz zamanlanmış iş çağrısı",
  cross_origin_blocked: "Başka siteden gelen istek",
};

export const ABUSE_EXPLANATIONS: Record<string, string> = {
  rate_limit:
    "Kısa sürede beklenenden çok istek gönderdi. Tek başına suç değil: sayfayı hızlı tıklayan bir öğrenci de buraya düşebilir.",
  daily_cap:
    "Gün boyunca bir ucun tavanına dayandı. Bir öğrencinin normal gününde olması beklenmez.",
  moderation:
    "Yazdığı ya da ürettiği metni içerik denetimi işaretledi. Konusuna göre bakılması gerekir.",
  multi_account:
    "Aynı kişiye ait olabilecek birden çok hesap belirtisi. Ücretsiz hak toplamak için açılmış olabilir.",
  token_bruteforce:
    "Var olmayan kodları arka arkaya denedi. Başkasının sınıfına ya da yükleme bağlantısına girmeye çalışıyor olabilir.",
  storage_cap:
    "Yükleme alanını doldurdu. Ders notu yükleyen biri buraya kolay kolay gelmez.",
  session_spread:
    "Aynı hesap birbirinden çok farklı yerlerden aynı anda kullanılıyor. Hesap paylaşımı olabilir.",
  invalid_signature:
    "PayTR ya da mağaza bildirimi doğru imza olmadan geldi. Sahte ödeme bildirimi denemesi olabilir; ödeme yazılmadı.",
  admin_denied:
    "Yönetici olmayan bir hesap yönetim paneline ya da yönetim uçlarına girmeye çalıştı. Erişim verilmedi.",
  cron_denied:
    "Zamanlanmış iş uçları doğru anahtar olmadan çağrıldı. Erişim verilmedi.",
  cross_origin_blocked:
    "Başka bir siteden, öğrencinin oturumuyla işlem yaptırılmaya çalışıldı. İstek reddedildi.",
};

export function abuseLabel(signal: string): string {
  return ABUSE_LABELS[signal] ?? signal;
}

export function severityTone(
  severity: AbuseSeverity | string,
): "ok" | "warn" | "bad" | "mute" {
  if (severity === "high") return "bad";
  if (severity === "medium") return "warn";
  return "mute";
}

export function severityLabel(severity: AbuseSeverity | string): string {
  if (severity === "high") return "Bakılmalı";
  if (severity === "medium") return "Dikkat";
  return "Not";
}

/**
 * Olayın geldiği uç (`scope`). Ham uç adı ana satırda yazılmaz; bilinenler adıyla, bilinmeyenler ön ekinden bir
 * bölüme bağlanır. Ham ad yalnız küçük ikincil yazıda kalır.
 */
export const ABUSE_SCOPE_LABELS: Record<string, string> = {
  "student-devices": "Cihazları görüntüleme",
  "student-device-manage": "Cihaz oturumunu yönetme",
  "voice-history-read": "Sesli ders geçmişi",
  "voice-history-delete": "Sesli ders geçmişi silme",
  "voice-preferences": "Sesli ders tercihleri",
  "voice-preferences-read": "Sesli ders tercihlerini okuma",
  "lesson-return": "Kayıtlı sohbeti yeniden açma",
  "documents-delete-preview": "Belge silme önizlemesi",
  "documents-trash": "Belge çöp kutusu",
  "document-compare": "Belge sürümlerini karşılaştırma",
  "library-search": "Kütüphanede arama",
  "library-quote": "Alıntıyı kaydetme",
  "library-move": "Kütüphanede taşıma",
  "offline-study": "Çevrimdışı çalışma",
  "offline-progress": "Çevrimdışı ilerlemeyi eşitleme",
  "study-reminder-pref": "Hatırlatıcı tercihi",
  "store-payment-status": "Mağaza ödemesini kontrol etme",
  "mistake-review": "Yanlışları inceleme",
  "lesson-timing": "Ders süresi",
  "save-first-study-plan": "İlk planı kaydetme",
  "review-deck-add": "Tekrar destesine ekleme",
  "review-deck-answer": "Tekrar kartını yanıtlama",
  "generation-job": "İçerik hazırlığını izleme",
  "generation-job-retry": "İçerik hazırlığını yeniden deneme",
  "board-audio": "Tahta anlatımını seslendirme",
  "board-note": "Tahta notu",
  board: "Ders tahtası",
  chat: "Sohbet",
  // G-4 (11 Aralık 2026): giriş yöntemleri.
  "account-reauth": "Kimlik doğrulama (giriş yöntemi değişikliği)",
  "identity-link-start": "Giriş yöntemi bağlama",
  "identity-unlink": "Giriş yöntemi kaldırma",
  "account-security-undo": "\"Bu ben değilim\" bağlantısı",
  "chat-support": "Sohbet (destek yanıtı verildi)",
  solve: "Fotoğraftan soru çözme",
  // Merkezi Kredi (3 Aralık 2026): çok sorulu sayfada kredisiz sayım, onaylı toplu kesinti ve durdurulan çözümün iadesi.
  "solve-detect": "Fotoğraftaki soruları sayma",
  "solve-confirm": "Çok sorulu sayfanın onayı",
  "solve-release": "Durdurulan toplu çözümün iadesi",
  "doc-upload": "Belge yükleme",
  "document-image": "Belgedeki resimleri okuma",
  "phone-upload": "Telefondan yükleme",
  "join-class": "Sınıfa katılma kodu",
  "exam-prep-node": "Yol etkinliği (ders, test, podcast)",
  "exam-prep-create": "Hazırlık kurma",
  "exam-mock": "Yazılı deneme",
  "promo-redeem": "Kod kullanma",
  "csp-report": "Tarayıcı güvenlik raporu",
  signup: "Kayıt",
  "email-verify": "E-posta doğrulama",
  "email-verify-resend": "Doğrulama e-postasını yeniden gönderme",
  "password-reset-ip": "Şifre sıfırlama (adres başına IP sınırı)",
  "password-reset-email": "Şifre sıfırlama (e-posta başına sınır)",
  "login-hint-ip": "Giriş ipucu (IP sınırı)",
  "login-hint-email": "Giriş ipucu (e-posta başına sınır)",
  podcast: "Podcast",
  "podcast-audio": "Podcast sesi",
  "question-report": "Soruda hata bildirme",
  "twin-question": "İkiz soru",
  "two-option-hint": "İki şık arasında kaldım",
  "paytr-token": "Ödeme sayfası",
  "credit-wallet": "Kredi bakiyesi",
  "first-run-metric": "İlk açılış ölçümü",
  "chat-feedback": "Sohbet geri bildirimi",
  "parent-pay-link": "Veli ödeme bağlantısı",
  "parent-pay-checkout": "Veli ödemesi",
  "parent-pay-status": "Veli ödeme durumu",
  "question-report-demo": "Tanıtım turunda hata bildirme",
  // Faz 6 (20 Kasım 2026): e-postadaki anahtarlı tercih bağlantıları (oturumsuz, IP başına sınır).
  "notification-prefs-token": "Bildirim tercihleri (e-postadaki bağlantı)",
  "notification-unsub": "Tek tıkla abonelikten çıkma",
  // Güvenlik denetimi (4 Aralık 2026).
  "paytr-callback": "PayTR ödeme bildirimi",
  "revenuecat-webhook": "Mağaza ödeme bildirimi",
  "admin-page": "Yönetim paneli sayfası",
  "admin-action": "Yönetim paneli işlemi",
  "content-pool": "İçerik havuzu yönetimi",
};

/** Ön ek → bölüm (bilinmeyen uç için). Sıra önemli: uzun ön ek önce. */
const ABUSE_SCOPE_PREFIXES: [string, string][] = [
  ["exam-prep-", "Sınav hazırlığı"],
  ["exam-", "Deneme ve sınav"],
  ["oral-", "Sözlü deneme"],
  ["doc-", "Belgeler"],
  ["documents-", "Belgeler"],
  ["phone-", "Telefondan yükleme"],
  ["podcast", "Podcast"],
  ["school", "Okul"],
  ["classroom", "Sınıf"],
  ["promo", "Kod kullanma"],
  ["payment", "Ödeme"],
  ["paytr", "Ödeme"],
  ["parent-pay", "Veli ödemesi"],
  ["subscription", "Abonelik"],
  ["signup", "Kayıt"],
  ["email-", "E-posta"],
  ["prep-", "Sınav hazırlığı"],
  ["quiz-", "Test"],
  ["duel", "Düello"],
  ["profile", "Profil"],
  ["weekly-survey", "Haftalık anket"],
  // L-4 (11 Aralık 2026): öğrenci yorumu kartı ve "Yorum iznim".
  ["testimonial-consent", "Yorum izni"],
  ["copyright-report", "Telif bildirimi"],
  ["data-export", "Verilerimi indir"],
  ["testimonial", "Öğrenci yorumu"],
  // L-5 (11 Aralık 2026): ders programı (okuma ve kayıt).
  ["schedule", "Ders programı"],
  // 7 Kasım 2026 (uyum paketi): metin onayı ve çerez tercihi uçları.
  ["consent-", "Metin onayı"],
  ["cookie-consent", "Çerez tercihi"],
  // Faz 6 (20 Kasım 2026): bildirim çanı ve bildirim tercihleri uçları.
  ["notification", "Bildirimler"],
  // Öğretmen v3 (21 Kasım 2026): canlı sesli öğretmen ve öğretmen sohbetinin uçları (notlar, geçmiş, karşılama).
  ["tutor-realtime", "Canlı sesli öğretmen"],
  // T-3 (11 Aralık 2026): ilk 2 dakika hediyesinin durum ucu.
  ["tutor-voice", "Canlı sesli öğretmen"],
  ["solve-", "Soru çözme"],
  ["tutor-tts", "Öğretmenin sesi"],
  ["teacher-", "Öğretmen sohbeti"],
  // Güvenlik denetimi (4 Aralık 2026): güvenlik olayı kapsamları ve sınırı eklenen uçlar.
  ["cron-", "Zamanlanmış iş"],
  ["jobs-", "Zamanlanmış iş"],
  ["admin-", "Yönetim paneli"],
  ["content-pool", "İçerik havuzu yönetimi"],
  ["revenuecat", "Mağaza ödeme bildirimi"],
  ["level-check", "Seviye kontrolü"],
  // L-6 (11 Aralık 2026): ana ekran widget'ının verisi; öbür mobil uygulama uçları.
  ["app-widget", "Ana ekran widget'ı"],
  ["app-", "Mobil uygulama"],
];

export const UNKNOWN_SCOPE_LABEL = "Diğer bir uç";

export function abuseScopeLabel(scope: string | null | undefined): string {
  if (!scope) return "—";
  const known = ABUSE_SCOPE_LABELS[scope];
  if (known) return known;
  const prefix = ABUSE_SCOPE_PREFIXES.find(([head]) => scope.startsWith(head));
  return prefix ? prefix[1] : UNKNOWN_SCOPE_LABEL;
}

export type { AbuseSignal };
