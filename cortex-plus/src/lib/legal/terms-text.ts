import { sellerField } from "@/lib/legal/seller";
import { LEGAL_VERSIONS } from "@/lib/legal/versions";
import type { LegalSection } from "@/lib/legal/legal-types";
import { PLAN_MARKETING_COPY } from "@/lib/marketing/plan-copy";
import { LIVE_VOICE_BILLING, STORE_TRIAL_DAYS, storeTrialCredits } from "@/lib/credits/config";
import { VOICE_GIFT_MINUTES } from "@/lib/tutor/realtime/voice-gift-rules";

/**
 * Kullanım Koşulları. Ürünün bugünkü davranışına göre yazıldı. 3 Aralık 2026 (Merkezi Kredi, Burhan'ın kararı): hizmet
 * krediyle; iki havuz (Paket Kredisi dönemle sıfırlanır, Ek Kredi süresiz), harcama önce Paket Kredisi, doğrulanmış hesaba bir
 * kez hoş geldin hediyesi, açılmış içerik 0 Kredi, kaydedilmeyen üretimde iade, paket bazlı kilit yok (kullanım cümlesi satış
 * sözleşmeleriyle aynı merkezden, `plan-copy.ts`;
 * eski "haftalık ders" sınırı 11 Kasım 2026'da kalkmıştı), otomatik yenileme yok (`AUTO_RENEW_SUPPORTED = false`), en çok iki cihaz, sıralamada ad +
 * soyadın baş harfi + okul. Eski metindeki "kredi bedelleri işlem öncesinde gösterilir" cümlesi kaldırıldı:
 * öğrenci 19 Ekim 2026'dan beri kredi sayısı görmüyor, söz tutulmuyordu.
 *
 * 26 Kasım 2026 (mağaza uyumluluğu): web satışı (PayTR, yenilenmez) ile mobil uygulamadaki mağaza aboneliği (App Store /
 * Google Play, otomatik yenilenir, 24 saat kuralı, mağazadan iptal ve iade) ayrı yazıldı; "Bildir" ve yapay zekâ
 * içeriğinin resmî sınav, tıbbi ya da hukuki tavsiye yerine geçmediği eklendi; giriş yapmadan silme yolu yazıldı.
 * Uygulamadaki abonelik ekranının cümleleri `store-products.ts` `storeRenewalTerms` ile aynı kuralı söyler.
 *
 * 11 Aralık 2026 (L-2): mağazanın Plus aylık aboneliğinde ücretsiz deneme (süre ve deneme kredisi `config.ts`'ten; ücret
 * deneme bitince, 24 saat önce iptal edilmezse) ve canlı sesli öğretmenin ilk dakikalarının hediye olması (T-3; süre
 * `voice-gift-rules.ts`'ten, dakika bedeli `LIVE_VOICE_BILLING`'den).
 *
 * Metin değişince `LEGAL_VERSIONS.kullanim_kosullari` de değişir; öğrenci bir sonraki girişte yeniden onaylar.
 */

export const TERMS_VERSION = LEGAL_VERSIONS.kullanim_kosullari;

export const TERMS_SECTIONS: LegalSection[] = [
  {
    heading: "Taraflar ve kapsam",
    body: [
      `Bu koşullar, ${sellerField("legalName")} (şahıs işletmesi, "Cortex Plus") ile cortexplus.app üzerinden ya da Cortex Plus mobil uygulamasıyla hesap açan veya hizmeti kullanan kişi arasındadır. Hesap açarak bu koşulları kabul etmiş olursun.`,
      "Web sitesinden ücretli bir plan satın aldığında ayrıca Ön Bilgilendirme Formu ve Mesafeli Satış Sözleşmesi uygulanır.",
      "Mobil uygulamayı App Store ya da Google Play'den indirdiysen uygulamayı kullanırken bu koşulların yanında indirdiğin mağazanın kendi kullanım koşulları da uygulanır.",
    ],
  },
  {
    heading: "Hesap",
    body: [
      "Hesabını doğru bilgilerle açman ve şifreni gizli tutman gerekir. Hesabın üzerinden yapılan işlemlerden sen sorumlusun.",
      "Her kişi kendi hesabını kullanır; hesabını başkasıyla paylaşamazsın. Hesap aynı anda en çok iki cihazda açık kalır; üçüncü cihazda giriş yapılınca en eski oturum kapanır.",
    ],
  },
  {
    heading: "18 yaşından küçük kullanıcılar",
    body: [
      "18 yaşından küçüksen hesabını velinin (anne, baba ya da yasal temsilcinin) bilgisi ve izniyle açarsın; kayıtta bunu beyan edersin.",
      "13 yaşından küçüksen hesabı kendin açamazsın; velin kendi bilgileriyle açar ve çalışma yolunu senin için kurar.",
      "Ücretli bir plan satın almak için velinin onayı gerekir. Web sitesinde velin ödemeyi \"Velime ödeme linki\" ile kendisi de yapabilir.",
      "Velin istediği zaman hesabının kapatılmasını isteyebilir.",
    ],
  },
  {
    heading: "Kredi, paketler ve kullanım",
    body: [
      `${PLAN_MARKETING_COPY.legalUsage} Güncel fiyatlar ve her özelliğin kaç kredi tuttuğu fiyatlandırma sayfasında yazar.`,
      "Paketlerin adları Ücretsiz, Go, Pro ve Elite'tir; Go daha önce Sınav Haftası, Pro daha önce Plus, Elite daha önce Sigma adıyla sunuldu. Ad değişikliği satın alınmış hakları, süreleri ve fiyatları değiştirmez.",
      "Go yedi gün geçerli, tek seferlik bir pakettir; abonelik değildir ve kendiliğinden yenilenmez. Web sitesinden alınan Pro ve Elite paketleri bir ay geçerlidir ve kendiliğinden yenilenmez.",
      "Her işin kaç kredi tuttuğunu ve paketlerin fiyatlarını değiştirebiliriz. Değişikliği yürürlüğe girmeden en az 7 gün önce uygulamada duyurur ve e-postayla bildiririz. Değişiklik o ana kadar satın alınmış Ek Krediyi, süren dönemde tanımlanmış Paket Kredisi miktarını ve satın alınmış bir paketin fiyatını geriye dönük değiştirmez.",
      "Ücretsiz planda hizmet sınırlı krediyle sunulur. Ücretsiz plana günlük kredi tanımlandığında bu kredi her gün gece yarısı (Türkiye saati) yenilenir; kullanılmayan kısmı ertesi güne devretmez ve birikmez. Ücretsiz planda bazı özellikler (örneğin podcast, video, sözlü ve yazılı deneme, sınav sabahı kâğıdı) kapalı olabilir; hangi özelliğin açık olduğu fiyatlandırma sayfasında ve özelliğin kendi ekranında yazar.",
      "Hoş geldin hediyesi ve ücretsiz günlük kredi her kişiye, her hesaba ve her cihaza bir kez verilir; hediyeler e-postası doğrulanmış hesaba tanımlanır.",
      "Hizmetin herkes için çalışması için kısa süreli kullanım sınırları uygulanabilir (örneğin bir saatte harcanabilecek kredi miktarı); sınıra ulaşırsan kredin düşmez, kısa bir süre sonra devam edersin.",
      "Bir iş teknik bir arıza yüzünden kaydedilmeden yarıda kalırsa düşülen kredi, harcandığı havuzlara (Paket Kredisi ve Ek Kredi) kendiliğinden geri verilir.",
      "Krediler nakde çevrilmez ve başka bir hesaba aktarılmaz. Ek Kredi paketleri tek seferlik alımdır; süresizdir ve paketin dönemi bitince silinmez.",
      "Web sitesinde ödemeler PayTR altyapısıyla alınır; kart bilgilerin bize gelmez ve bizde saklanmaz. Mobil uygulamada satın alma yalnız App Store ya da Google Play üzerinden yapılır ve ödemeyi mağaza alır.",
      "Satın aldığın paket ve Ek Kredi hesabına tanımlanır; aynı hesapla girdiğin her yerde kullanılır.",
    ],
  },
  {
    heading: "Cayma hakkı ve iade",
    body: [
      "Cortex Plus anında sunulan dijital bir hizmettir: ödeme onaylandığı anda kredi hesabına geçer ve hizmet kullanıma açılır; Ek Kredi paketi de aynı şekilde anında teslim edilen dijital içeriktir. Mesafeli Sözleşmeler Yönetmeliği'nin 15. maddesinin birinci fıkrasının (ğ) ve (h) bentleri uyarınca bu tür hizmetlerde cayma hakkı kullanılamaz. Web sitesindeki ödeme adımında hizmetin hemen başlamasını istediğini ayrı bir kutuyla onaylarsın.",
      "Web sitesinden alınan abonelikler otomatik olarak yenilenmez: dönem sona erdiğinde hesabından kendiliğinden tahsilat yapılmaz, devam etmek istersen yeni bir satın alma yaparsın. Ödediğin dönem sonuna kadar Paket Kredin kullanılabilir; dönem bitince kullanılmayan Paket Kredisi sıfırlanır, Ek Kredin kalır.",
      "Web sitesinden yapılan bir ödemede hatalı ya da yetkisiz bir işlem olduğunu düşünüyorsan Destek sayfasından \"Ödeme ve iade\" konusuyla yaz; her talebi tek tek inceleriz. Haklı bulunan işlemde tutar ödemenin yapıldığı karta iade edilir.",
    ],
  },
  {
    heading: "Davet ödülleri",
    body: [
      "Davet bağlantınla gelen arkadaşın e-postasını doğrulayıp hizmeti kullandığında (örneğin ilk dersini bitirdiğinde ya da ilk ücretli paketini aldığında) sana, ve koşul öyle yazıyorsa ona da, ödül kredisi tanımlanabilir. Ödülün miktarı ve koşulları davet sayfasında yazar. Ödül kredisi Ek Kredi olarak tanımlanır; nakde çevrilmez ve başka hesaba aktarılmaz.",
      "Ödül; aynı kişinin birden çok hesabına, aynı e-posta kutusunun farklı yazımlarına, aynı cihazda açılan hesaplara, kendi kendini davet etmeye ve deneme (test) ödemelerine verilmez. Bir ayda verilebilecek ödül sayısı ve bir günde verilebilecek hediye sayısı sınırlıdır.",
      "Ödüle yol açan ödeme iade edilirse ya da ödül kötüye kullanımla (sahte ya da otomatik açılmış hesap, ödülü satma gibi) elde edilmişse ödül geri alınır; harcandıysa kalanı geri alınır. Ağır ya da tekrarlanan kötüye kullanımda hesap askıya alınabilir.",
      "Davet programını ve ödül miktarlarını ileriye dönük değiştirebilir ya da sona erdirebiliriz; o ana kadar hesabına tanımlanmış ödüller geçerli kalır.",
    ],
  },
  {
    heading: "Mobil uygulamada mağaza aboneliği",
    body: [
      "Mobil uygulamada App Store ya da Google Play üzerinden satın aldığın paket mağaza hesabın üzerinden ücretlendirilir; fiyat ve dönem satın alma ekranında yazar. Pro ve Elite mağazada aylık abonelik olarak sunulur; Go mağazada da yedi günlük tek seferlik alımdır ve kendiliğinden yenilenmez.",
      "Mağazadaki Pro ve Elite aboneliği, dönem bitiminden en az 24 saat önce iptal edilmezse aynı süre ve aynı fiyatla otomatik olarak yenilenir; yenileme ücreti dönemin bitişinden önceki 24 saat içinde mağaza tarafından alınır.",
      "Otomatik yenilemeyi App Store ya da Google Play'in abonelik ayarlarından istediğin an kapatabilirsin; iptal, içinde bulunduğun dönemin sonunda geçerli olur ve dönem sonuna kadar planın açık kalır. Kullanılmayan süre için kısmi iade yapılmaz.",
      `Mağaza o hesap için sunuyorsa Pro (Plus) aylık abonelik ${STORE_TRIAL_DAYS} gün ücretsiz denemeyle başlar; deneme boyunca ${storeTrialCredits()} Paket Kredisi tanımlanır. Deneme bitmeden en az 24 saat önce mağazanın abonelik ayarlarından iptal edersen ücret alınmaz. İptal etmezsen deneme bittiğinde aylık ücret mağaza tarafından alınır, abonelik aylık olarak yenilenir ve planın Paket Kredisi tanımlanır. Deneme kredisi bir hesaba bir kez tanımlanır.`,
      "Mağazadan yapılan satın almaların iadesi Apple'ın ya da Google'ın iade kurallarına göre, satın aldığın mağaza üzerinden istenir.",
      "Hesabını silmek mağaza aboneliğini kendiliğinden iptal etmez; aboneliği mağazanın abonelik ayarlarından ayrıca iptal etmelisin.",
      `Canlı sesli öğretmenin ilk ${VOICE_GIFT_MINUTES} dakikası, e-postası doğrulanmış hesaba bir kez hediyedir ve kredi düşmez; aynı e-posta kutusuna bağlı başka bir hesap bu hediyeyi ikinci kez alamaz ve bir günde verilen hediye sayısı sınırlıdır. Hediye süresi dolunca görüşme biter; devam etmek senin onayınla yeni bir görüşmedir ve dakikası ${LIVE_VOICE_BILLING.minuteCredits} Kredi düşer.`,
    ],
  },
  {
    heading: "Yüklediğin içerik",
    body: [
      "Yalnız kullanma hakkın olan içerikleri yükle: kendi notların, öğretmeninin verdiği materyal ya da kişisel çalışman için kullandığın ders kitabı sayfaları gibi.",
      "Başkalarının kişisel verilerini (ör. arkadaşlarının adları, telefon numaraları, sağlık bilgileri) gereksiz yere yükleme.",
      "Yüklediğin içerik yalnız senin hesabında işlenir ve başka kullanıcılarla paylaşılmaz. İçeriğin üzerindeki haklar sende kalır; hizmeti sunmamız için gereken kadarıyla işlememize izin verirsin.",
      "Bir hazırlığı «Sınıfla Paylaş» ile paylaştığında arkadaşın yalnız konu başlıklarını alır; yüklediğin belgeler ve onlardan üretilen dersler kopyalanmaz. Hazır müfredattan (belge yüklemeden) kurulan hazırlıkta 1. konunun hazır dersi de kopyalanır.",
      "Paylaşılan bir içeriğin kendi eserini izinsiz kullandığını düşünen hak sahibi cortexplus.app/telif-bildirimi sayfasından bildirebilir; incelemede haklı bulunan paylaşım kapatılır.",
    ],
  },
  {
    heading: "Güvenlik ve acil durumlar",
    body: [
      "Cortex Plus bir sağlık, psikolojik destek ya da kriz hizmeti değildir. Mesajlarında kendine zarar verme ya da hayati tehlike işareti görülürse sana yardım hattı bilgisi gösterilir; bu otomatik bir uyarıdır ve profesyonel yardımın yerine geçmez. Acil bir durumda hemen 112 Acil Çağrı Merkezi'ni ara.",
      "Bu işaretin kaydedilmesi isteğe bağlı açık rızana dayanır; ayrıntısı KVKK Aydınlatma Metni'nde yazar.",
    ],
  },
  {
    heading: "Yapay zekâ içerikleri",
    body: [
      "Dersler, testler, podcast'ler ve cevaplar yapay zekâyla üretilir. Denetimden geçirilseler de hata içerebilirler. Bir hata görürsen soruda \"Hata bildir\"i, öğretmen sohbetinde yanıtın altındaki \"Bildir\"i kullan.",
      "Yapay zekâ içerikleri çalışmana yardım eder; resmî sınav kılavuzunun, tıbbi ya da hukuki tavsiyenin yerine geçmez. Önemli kararlarda (sınav, sağlık, hukuk gibi) içeriği kaynağından doğrula.",
    ],
  },
  {
    heading: "Kabul edilebilir kullanım",
    body: [
      "Hediye ve ödülleri tekrar tekrar almak için birden çok hesap açmak, cihaz tanımlayıcısını değiştirmek ya da otomatik araçlarla kayıt olmak yasaktır.",
      "Hizmeti yasa dışı amaçlarla, başkalarının haklarını ihlal edecek ya da sistemin güvenliğini tehdit edecek şekilde kullanamazsın.",
      "Sistemi otomatik araçlarla zorlamak, hakları kötüye kullanmak için birden çok hesap açmak ya da başkasının hesabına girmek yasaktır.",
      "Sınav kurallarına aykırı kullanım (ör. sınav sırasında kopya) senin sorumluluğundadır.",
    ],
  },
  {
    heading: "Yıldızlar ve sıralama",
    body: [
      "Sıralamada adın, soyadının baş harfi ve okulun diğer öğrencilere görünür; istersen yıldızlar penceresinden gizleyebilirsin. 18 yaşından küçük kullanıcılarda görünürlük kapalı başlar.",
    ],
  },
  {
    heading: "Fikri haklar",
    body: ["Platformun arayüzü, metinleri ve yazılımı Cortex Plus'a aittir; izin almadan kopyalanamaz ya da çoğaltılamaz."],
  },
  {
    heading: "Hesabın askıya alınması ve kapatılması",
    body: [
      "Bu koşulların ihlali hâlinde hesabın askıya alınabilir ya da kapatılabilir.",
      "Hesabını Ayarlar'dan ya da giriş yapmadan cortexplus.app/hesap-silme sayfasından istediğin zaman kalıcı olarak silebilirsin; verilerin KVKK Aydınlatma Metni'nde yazıldığı şekilde silinir.",
    ],
  },
  {
    heading: "Sorumluluğun sınırı",
    body: [
      "Hizmeti özenle sunarız ama her an kesintisiz ve hatasız olacağını garanti edemeyiz. Altyapı sağlayıcısından kaynaklanan kesintilerde hizmeti makul sürede geri getirmek için gereken özeni gösteririz.",
      "Tüketici olarak kanundan doğan hakların saklıdır.",
    ],
  },
  {
    heading: "Değişiklikler",
    body: [
      `Koşulları güncellersek sürüm tarihi değişir. Önemli değişikliklerde bir sonraki girişinde yeni metni gösterir ve onayını isteriz; onaylamak istemezsen hesabını kapatabilirsin. Bu metnin sürümü: ${TERMS_VERSION}.`,
    ],
  },
  {
    heading: "Uyuşmazlıklar",
    body: [
      `Talep ve şikâyetlerini ${sellerField("email")} adresine ya da Destek sayfasına iletebilirsin.`,
      "Bu koşullara Türk hukuku uygulanır. Tüketici uyuşmazlıklarında Ticaret Bakanlığı'nın ilan ettiği parasal sınırlar içinde Tüketici Hakem Heyetleri, bu sınırların üzerinde Tüketici Mahkemeleri yetkilidir.",
    ],
  },
];
