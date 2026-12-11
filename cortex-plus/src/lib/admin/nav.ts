import {
  Activity,
  AlertTriangle,
  ClipboardList,
  Coins,
  Crown,
  FileText,
  Flag,
  Quote,
  Gauge,
  GraduationCap,
  History,
  LifeBuoy,
  LayoutDashboard,
  ListChecks,
  Mail,
  MessageSquare,
  Package,
  Receipt,
  ServerCog,
  ShieldAlert,
  ShieldQuestion,
  Ticket,
  ToggleRight,
  TrendingUp,
  Users,
  type LucideIcon,
} from "lucide-react";
import type { AdminRole } from "@/lib/auth/admin-role";

/**
 * Yönetim panelinin menüsü — tek kaynak (6 Kasım 2026: beş kategori).
 *
 * Adlar gündelik Türkçe; İngilizce terim yazılmaz (bekçi: `yonetim-temeli.test.ts`). Her maddenin tek
 * cümlelik karşılığı menüde ipucu, sayfanın başında açıklama olarak görünür.
 *
 * YENİ SAYFA EKLERKEN: uygun kategoriye bir öğe ekleyin. Sayfa yalnız kurucuya açıksa `founderOnly: true`
 * yazın ve sayfada `requireFounderPage()` çağırın; yöneticiye öğe kilitli görünür.
 *
 * `href` değerleri değişmedi: mevcut yer imleri ve bağlantılar kırılmasın.
 */
export type AdminNavItem = {
  href: string;
  label: string;
  icon: LucideIcon;
  /** Menüde ipucu, sayfa başında açıklama olarak kullanılıyor. */
  blurb: string;
  /** Yalnız kurucu: yöneticiye kilitli görünür, sayfa 404 verir. */
  founderOnly?: boolean;
};

export type AdminNavGroup = {
  group: string;
  items: AdminNavItem[];
};

export const ADMIN_NAV: AdminNavGroup[] = [
  {
    group: "📊 Genel Bakış & Kokpit",
    items: [
      {
        href: "/admin",
        label: "Ana Kokpit",
        icon: LayoutDashboard,
        blurb: "Bütün iş tek ekranda: kayıt ve aktif öğrenci, ücretsizden ücretliye dönüşüm, OpenAI gideri ile gelir ve kâr marjı, karantinadaki sorular ve hata bildirimleri.",
      },
      {
        href: "/admin/kokpit",
        label: "Kurucu Kokpiti",
        icon: Gauge,
        blurb: "Sistem sağlığı, günlük OpenAI bütçesi ve koruma modu, ayın kasa ve vergi dökümü, vergi takvimi, yurt dışı faturalar ve mali müşavir paketi.",
        founderOnly: true,
      },
      {
        href: "/admin/maliyetler",
        label: "Birim Ekonomisi & Maliyetler",
        icon: TrendingUp,
        blurb: "Bugün, son 7 ve son 30 gün: PayTR tahsilatı ve iadeler, modele göre OpenAI gideri, net kâr ve marj; günlük harcama sigortası.",
      },
      {
        href: "/admin/ai-kullanimi",
        label: "AI Kullanımı",
        icon: Activity,
        blurb: "Hangi işlem ne sıklıkla çalışmış, ne kadar metin işlenmiş.",
      },
    ],
  },
  {
    group: "👥 Kullanıcılar & Ekip",
    items: [
      {
        href: "/admin/kullanicilar",
        label: "Kullanıcı Yönetimi",
        icon: Users,
        blurb: "Hesapları ara; paket tanımla ya da iptal et, hediye kredi ve yıldız ver ya da al, e-postayı onayla, cihaz oturumlarını sıfırla, hesabı askıya al. Hazırlık ve belgeyi yalnız kurucu kalıcı siler.",
      },
      {
        href: "/admin/etkinlik",
        label: "Kullanıcı Etkinlikleri",
        icon: ListChecks,
        blurb: "Kim ne zaman girdi, ne yaptı: giriş, yol etkinlikleri ve puanları, hazırlık, belge, sohbet ve araçlar, deneme, ödeme, destek. Kişiye, türe ve güne göre süz; içerik gösterilmez.",
      },
      {
        href: "/admin/yoneticiler",
        label: "Yöneticiler ve Yetkiler",
        icon: Crown,
        blurb: "Panele kimin girebildiği. Kurucu e-postayla var olan bir hesaba yönetici yetkisi verir ya da geri alır; her işlem kayda geçer.",
        founderOnly: true,
      },
      {
        href: "/admin/eposta",
        label: "E-posta ve Davet",
        icon: Mail,
        blurb: "Tek kişiye ya da herkese e-posta yaz (hizmet duyurusu ya da kampanya), son gönderimleri gör, davet programının durumuna bak.",
        founderOnly: true,
      },
      {
        href: "/admin/destek",
        label: "Destek Talepleri",
        icon: LifeBuoy,
        blurb: "Öğrencilerin /destek formundan yazdıkları. Cevap e-postayla gider; burada \"Cevaplandı\" ile süre yazılır.",
      },
      {
        href: "/admin/duello-bildirimleri",
        label: "Düello Bildirimleri",
        icon: Flag,
        blurb: "Oyuncuların düello sıralamasında bildirdiği adlar ve davranışlar. Adı gizle ya da bildirimi kapat; her karar kayda geçer.",
      },
      {
        href: "/admin/yorumlar",
        label: "Öğrenci Yorumları",
        icon: Quote,
        blurb: "Başarı Karnesi'nden ve \"Bir cümleyle anlat\" kartından gelen yorumlar. Onayla ya da gizle; metin düzenlenmez.",
      },
      {
        href: "/admin/kotuye-kullanim",
        label: "Kötüye Kullanım",
        icon: ShieldAlert,
        blurb: "Sınırlara takılan, tavanı zorlayan ya da kod deneyen hesaplar. Şimdilik yalnızca kaydediliyor, kimse kendiliğinden engellenmiyor.",
      },
    ],
  },
  {
    group: "💳 Gelir & Paketler",
    items: [
      {
        href: "/admin/odemeler",
        label: "Ödemeler",
        icon: Receipt,
        blurb: "Gelen ödemeleri gör, başarısız olanları incele, iade edileni işaretle.",
      },
      {
        href: "/admin/paketler",
        label: "Paket Fiyatları",
        icon: Package,
        blurb: "Satıştaki planlar ve fiyatları. Fiyat değişikliği herkesi anında etkiler; yalnız kurucu değiştirir.",
        founderOnly: true,
      },
      {
        href: "/admin/kredi-kurallari",
        label: "Kredi Kuralları",
        icon: Coins,
        blurb: "Her işlemin öğrenciden kaç kredi yaktığı. Buradaki sayı doğrudan faturayı etkiler; yalnız kurucu değiştirir.",
        founderOnly: true,
      },
      {
        href: "/admin/promosyonlar",
        label: "Promosyon ve Hediye Kodları",
        icon: Ticket,
        blurb: "Ana ekrandaki duyuru bandı, hediye kredi kodları ve beta kodları (Plus denemesi). Bant, verdiğin bitiş tarihinde kendiliğinden kaybolur.",
      },
    ],
  },
  {
    group: "📚 İçerik & Kalite",
    items: [
      {
        href: "/admin#karantina",
        label: "Karantina ve Soru Bildirimleri",
        icon: ShieldQuestion,
        blurb: "Kokpitteki kalite bölümü: saatlik denetimin kenara aldığı havuz soruları ve öğrencilerin hata bildirimleri.",
      },
      {
        href: "/admin/ders-hatalari",
        label: "Ders Hataları",
        icon: AlertTriangle,
        blurb: "Ders üretimi neden düştü: kaynak, kalite kapısı, sağlayıcı. Türkiye saatiyle.",
      },
      {
        href: "/admin/yanit-oylari",
        label: "Yanıt Oyları",
        icon: MessageSquare,
        blurb: "Öğrencilerin işine yaramadı dediği yanıtlar. Talimatları nereden düzelteceğini burası söylüyor.",
      },
      {
        href: "/admin/promptlar",
        label: "İstemler",
        icon: FileText,
        blurb: "Yapay zekâya verilen yönergeler. Öğretmenin nasıl anlattığını bunlar belirliyor.",
      },
      {
        href: "/admin/anket",
        label: "Haftalık Anket",
        icon: ClipboardList,
        blurb: "Öğrencilerin haftalık kısa ankete cevapları: ne kadar yardımcı oldu, önerir mi, en çok neyi kullandı, ne değişsin.",
      },
      {
        href: "/admin/beta",
        label: "Beta Ölçütleri",
        icon: Gauge,
        blurb: "Kapalı betadan lansmana geçiş için altı ölçüt: atılan kavram, ders açılış süreleri, ödeme başarısı, destek cevabı, Sentry.",
      },
    ],
  },
  {
    group: "⚙️ Sistem & Güvenlik",
    items: [
      {
        href: "/admin/sistem",
        label: "Sistem Sağlığı",
        icon: ServerCog,
        blurb: "Veritabanı ve dosya deposu ne kadar dolu, Redis ve OpenAI bağlantısı çalışıyor mu, içerik havuzunda kaç ders ve soru hazır; e-posta, ödeme ve şema durumu. Kurucu buradan elle bakım çalıştırır.",
      },
      {
        href: "/admin/feature-flags",
        label: "Özellik Anahtarları",
        icon: ToggleRight,
        blurb: "Bir özelliği tüm kullanıcılara açıp kapatan anahtarlar. Etkisi anında; yalnız kurucu değiştirir.",
        founderOnly: true,
      },
      {
        href: "/admin/audit-log",
        label: "İşlem Kayıtları",
        icon: History,
        blurb: "Bu panelde kim, ne zaman, neyi değiştirdi; ödeme, kod ve günlük özet gibi sistemin kendi kayıtları da burada.",
      },
      {
        href: "/admin/adaptive",
        label: "Uyarlamalı Öğrenme Hata Ayıklama",
        icon: Activity,
        blurb: "Öğrenci bazında Jev kararları, yedek yola düşme oranı, oturum ve plan sürümü.",
      },
      {
        href: "/admin/ogretmen-basvurulari",
        label: "Öğretmen Başvuruları",
        icon: GraduationCap,
        blurb: "Ürün yalnız öğrenciye dönmeden önce gelmiş başvurular. Yenisi gelmiyor; onaylamak yalnızca test sınırını yükseltiyor.",
      },
    ],
  },
];

/** Menü dışı sayfaların başlığı (kapı). */
export const ADMIN_GATE_NAV: AdminNavItem = {
  href: "/admin/kapi",
  label: "🔐 Kurucu Yönetim Girişi",
  icon: Crown,
  blurb: "Panele girmeden önce kurucunun belirlediği PIN istenir. Doğrulanınca bu cihazda 12 saat geçerli.",
};

/** Sayfa başlığı ve açıklaması için tek kaynak (ilk eşleşme; "/admin" Ana Kokpit'tir). */
export function adminNavItem(href: string): AdminNavItem | null {
  if (href === ADMIN_GATE_NAV.href) return ADMIN_GATE_NAV;
  for (const group of ADMIN_NAV) {
    const hit = group.items.find((item) => item.href === href);
    if (hit) return hit;
  }
  return null;
}

/** Bu rol öğeyi açabilir mi. */
export function canOpenAdminItem(item: Pick<AdminNavItem, "founderOnly">, role: AdminRole): boolean {
  return !item.founderOnly || role === "founder";
}
