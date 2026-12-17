import { SELLER, sellerField } from "@/lib/legal/seller";
import { CROSS_BORDER_SCC_NOTIFIED } from "@/lib/legal/compliance-flags";
import { KVKK_TEXT_DATE, LEGAL_VERSIONS } from "@/lib/legal/versions";
import type { LegalSection } from "@/lib/legal/legal-types";

/**
 * KVKK Aydınlatma Metni — 6698 sayılı Kanun m.10 ve Aydınlatma Yükümlülüğünün Yerine Getirilmesinde Uyulacak Usul ve
 * Esaslar Hakkında Tebliğ'e göre. Tebliğ'in istediği beş unsur: veri sorumlusunun kimliği, işleme amaçları, kimlere
 * ve hangi amaçla aktarıldığı, toplama yöntemi ve hukuki sebebi, m.11 hakları. Kurul'un çocuk verisi rehberi (2025)
 * ayrıca çocuğun anlayacağı dilde kısa bir özet istiyor: `KVKK_SUMMARY`.
 *
 * Her cümle ürünün bugünkü davranışına dayanır (ses kaydı saklanmaz → yazıya çevirme ucu kaydetmez; analitik
 * yalnız izinle → `analytics.tsx`; kart bilgisi gelmez → PayTR iFrame). Bir davranış değişirse metin ve
 * `LEGAL_VERSIONS.kvkk_aydinlatma` birlikte değişir.
 *
 * Aydınlatma bir onay değil, bilgilendirmedir: öğrenci "okudum ve anladım" der. Açık rıza yalnız analitik çerezler
 * için istenir ve ayrı yerde (çerez tercihi) alınır; iki metin birbirine bağlanmaz.
 */

export const KVKK_VERSION = LEGAL_VERSIONS.kvkk_aydinlatma;

/** Sayfa başındaki satır: onay sürümü, metin ondan sonra açıklandıysa son güncelleme tarihi de. */
export const KVKK_VERSION_LABEL =
  KVKK_TEXT_DATE === KVKK_VERSION ? KVKK_VERSION : `${KVKK_VERSION} · son güncelleme ${KVKK_TEXT_DATE}`;

/** Kısaca — 12 yaşındaki bir öğrencinin bir dakikada okuyabileceği özet. Asıl metnin yerini tutmaz. */
export const KVKK_SUMMARY: string[] = [
  `Cortex Plus'ı ${SELLER.legalName} (şahıs işletmesi) sunar; verilerinden o sorumludur.`,
  "Hesabını açmak, sana ders hazırlamak ve ilerlemeni göstermek için adını, e-postanı, sınıfını, yüklediğin notları ve verdiğin cevapları kullanırız.",
  "Notlarını ve sorularını, ders hazırlaması için yapay zekâ hizmetine (OpenAI) göndeririz. OpenAI bunları kendi yapay zekâsını eğitmek için kullanmaz.",
  "Verilerini satmayız ve reklam için kullanmayız. Hediyelerin herkese bir kez verilmesi için cihazının tanımlayıcısının yalnız geri çevrilemez özetini saklarız.",
  "Mesajında kendine zarar verme işareti görülürse yardım hattı bilgisi gösterilir; bu işaret yalnız ayrıca izin verirsen 24 saat kaydedilir.",
  "Analitik çerezler yalnız izin verirsen çalışır. 18 yaşından küçüksen bu metni velinle birlikte oku. İstediğin zaman verilerini sorabilir, düzeltilmesini isteyebilir ya da hesabını silebilirsin.",
];

const transferBasis = CROSS_BORDER_SCC_NOTIFIED
  ? "Bu sağlayıcıların bir kısmının sunucuları ya da merkezleri yurt dışındadır. Yurt dışına aktarım, KVKK'nın 9. maddesi uyarınca Kişisel Verileri Koruma Kurulu'nun ilan ettiği standart sözleşmeler imzalanarak ve Kurul'a bildirilerek, yalnız hizmetin gerektirdiği kadar yapılır."
  : "Bu sağlayıcıların bir kısmının sunucuları ya da merkezleri yurt dışındadır; bu nedenle verilerin yurt dışına aktarılır. Aktarım yalnız hizmetin gerektirdiği kadardır ve sağlayıcılarla yapılan veri işleme sözleşmelerine dayanır.";

export const KVKK_SECTIONS: LegalSection[] = [
  {
    heading: "Veri sorumlusu",
    body: [
      `6698 sayılı Kişisel Verilerin Korunması Kanunu ("KVKK") uyarınca kişisel verilerin, veri sorumlusu sıfatıyla ${sellerField("legalName")} (şahıs işletmesi, "Cortex Plus") tarafından işlenir.`,
      `Adres: ${sellerField("address")}`,
      `E-posta: ${sellerField("email")}${SELLER.phone.trim() ? ` · Telefon: ${SELLER.phone.trim()}` : ""}`,
    ],
  },
  {
    heading: "Hangi verileri işliyoruz",
    body: [
      "Kimlik ve iletişim: ad soyad ve e-posta adresi. Google ya da Apple ile girersen sağlayıcının bize ilettiği ad, e-posta adresi ve hesap kimliği; Apple'da e-postanı gizlersen Apple'ın verdiği yönlendirme adresi. Apple ile girersen, hesabını silince Apple'daki yetkilendirmeyi iptal edebilmek için Apple'ın giriş belirtecini şifreli saklarız.",
      "Öğrenim bilgileri: sınıfın, hedef sınavın, yazarsan okulun, anlatım tercihin, çalışma tercihlerin ve sınav tarihin.",
      "Yüklediğin içerik: ders notların, belgelerin ve fotoğrafların ile bunlardan çıkarılan metin.",
      "Öğrenme kayıtları: sohbet mesajların, test ve deneme cevapların, puanların, ilerlemen, yanlışların, yıldızların ve bunlardan otomatik çıkarılan kısa öğrenme özeti.",
      "Sesli kullanım: canlı sesli öğretmende, sesli derste ve sözlü pratikte konuşman gerçek zamanlı olarak yazıya çevrilir ve cevaplanır; ses kaydı saklanmaz, konuşmanın yazılı dökümü sohbetinde kalır.",
      "Mobil uygulama: bildirim almayı kabul edersen telefonunun bildirim cihaz anahtarı ve telefonun türü (iOS ya da Android). Kamera, galeri ve mikrofon yalnız sen kullandığında açılır; uygulama kendiliğinden fotoğraf ya da ses kaydetmez.",
      "Cihaz tanımlayıcısı (yalnız özet): hoş geldin hediyesi, ücretsiz günlük kredi ve davet ödülü gibi hediyelerin aynı cihazda birden çok hesapla tekrar tekrar alınmasını önlemek için web sitesinde tarayıcına bıraktığımız rastgele bir tanımlayıcı (cp_did çerezi) ve mobil uygulamada telefonun işletim sisteminin bu uygulamaya verdiği tanımlayıcı (Android'de ANDROID_ID, iPhone'da satıcıya özel tanımlayıcı). Tanımlayıcının kendisi saklanmaz; yalnız geri çevrilemez özeti (SHA-256) ve hangi hediyede kullanıldığı kaydedilir. Reklam kimliği kullanmayız ve seni başka uygulamalarda ya da sitelerde izlemeyiz.",
      "Güvenlik denetimi: mesajların ve yüklediğin görseller, zararlı içeriği ve kendine zarar verme ya da hayati tehlike işaretlerini tanımak için otomatik içerik denetiminden geçer. Böyle bir işaret görülürse sana yardım hattı bilgisi gösterilir; bu denetim anlıktır ve mesajının içeriği bu amaçla ayrıca saklanmaz. İşaretin görüldüğü bilgisi (mesajın kendisi değil) yalnız ayrıca açık rıza verirsen kaydedilir; bu bilgi sağlık verisi niteliği taşıyabilir.",
      "Davet: seni kimin davet ettiği; davet ettiğin kişilerin e-postasını doğrulayıp doğrulamadığı, ilk dersini bitirip bitirmediği ve ilk ücretli paketini alıp almadığı (yalnız ödülü belirlemek için; davet edilenin ödeme tutarı ve kart bilgisi davet edene gösterilmez).",
      "Ödeme ve abonelik: satın aldığın plan, tutar, ödeme durumu ve tarihleri; mobil uygulamada mağazadan satın alırsan mağazanın satın alma kaydı (ürün, dönem ve yenileme durumu). Kart bilgilerin bize gelmez; ödeme kuruluşu ya da mağaza işler.",
      "Destek ve geri bildirim: destek taleplerin, anket cevapların ve sana gönderdiğimiz bildirimler.",
      "İşlem güvenliği: oturum ve cihaz kayıtları, giriş zamanları ve hata kayıtları.",
      "Hesap güvenliği: hesabına Google ya da Apple ile girişi bağladığında veya kaldırdığında hangi yöntemin ne zaman değiştiğinin kaydı; bu değişiklikten önce kimliğini doğrulamak için e-postana gönderdiğimiz 6 haneli kodun geri çevrilemez özeti (kodun kendisi saklanmaz). Bu kayıtlara IP adresi ve cihaz bilgisi yazılmaz.",
      "IP adresin üç biçimde tutulur: kötüye kullanım, metin onayı ve çerez tercihi kayıtlarında tek yönlü özet olarak (geri çevrilemez); hız sınırı için kısa süreli kayıtlarda olduğu gibi (dakikalar ya da günler içinde silinir); ödeme yaparsan ödeme kuruluşuna ve ödeme onayının kanıt kaydına olduğu gibi.",
      "Velime ödeme bağlantısıyla ödeme yapılırsa velinin e-posta adresi ödeme makbuzu için ödeme kuruluşuna iletilir ve sözleşme örneği bu adrese gönderilir; adres bizde saklanmaz.",
      "Çerez ve benzeri teknolojilerle toplanan veriler Çerez Politikası'nda ayrıca yazılıdır.",
    ],
  },
  {
    heading: "Verileri hangi amaçla işliyoruz",
    body: [
      "Hesabını açmak ve korumak; seni tanımak ve giriş yapmanı sağlamak.",
      "Yüklediğin notlardan ya da seçtiğin konudan ders, test, kart, podcast, sözlü pratik ve çalışma planı hazırlamak; cevaplarını değerlendirmek ve ilerlemeni göstermek.",
      "Çalışma, soru çözümü ve hata kayıtlarını sana özel anlatım hazırlamak ve eksik kaldığın konuları bulmak için kullanmak: öğretmen sohbeti, dersler ve çalışma yolu bu kayıtlara göre sana uyarlanır.",
      "Ödemeleri almak, aboneliğini yönetmek, iade ve itirazları sonuçlandırmak, fatura ve muhasebe yükümlülüklerini yerine getirmek.",
      "Destek taleplerini cevaplamak, sana hizmetle ilgili bildirim ve hatırlatma göndermek.",
      "Hizmetin güvenliğini sağlamak: kötüye kullanımı, sahte hesabı ve otomatik saldırıları önlemek, hataları bulup düzeltmek.",
      "Hoş geldin hediyesi, ücretsiz günlük kredi ve davet ödülü gibi hediyeleri her kişiye kuralına uygun olarak bir kez vermek; aynı kişinin birden çok hesapla ya da aynı cihazla hediyeleri tekrar tekrar almasını önlemek.",
      "Davet programını yürütmek: ödülün koşullarının oluşup oluşmadığını belirlemek, ödülü tanımlamak, ödemesi iade edilen ya da kötüye kullanımla elde edilen ödülü geri almak.",
      "Mesajlarında kendine zarar verme ya da hayati tehlike işareti görülürse sana yardım hattı bilgisi göstermek; açık rıza verdiysen öğretmenin sonraki cevaplarını buna göre dikkatle vermesini sağlamak.",
      "Hesabının ele geçirilmesini önlemek: giriş yöntemini değiştirmeden önce kimliğini doğrulamak, her değişikliği sana e-posta ve bildirimle haber vermek, tanımadığın bir değişikliği \"Bu ben değilim\" bağlantısıyla geri almanı sağlamak.",
      "İzin verirsen, hangi sayfaların ve özelliklerin kullanıldığını ölçerek hizmeti geliştirmek.",
      "Yasal yükümlülükleri yerine getirmek ve yetkili kurumların kanuni taleplerini karşılamak.",
    ],
  },
  {
    heading: "Hukuki sebepler",
    body: [
      "Sözleşmenin kurulması ve ifası (KVKK m.5/2-c): hesap, ders ve içerik üretimi, çalışma ve hata kayıtlarına göre kişiye özel anlatım ve eksik analizi, ilerleme, ödeme, destek, hediyelerin ve davet ödüllerinin tanımlanması.",
      "Hukuki yükümlülük (m.5/2-ç): vergi ve ticaret mevzuatı gereği ödeme kayıtları, elektronik ticaret mevzuatındaki yükümlülükler, yetkili kurumların talepleri.",
      "Bir hakkın tesisi, kullanılması veya korunması (m.5/2-e): bir uyuşmazlıkta kanıt olacak onay ve ödeme kayıtları.",
      "Meşru menfaat (m.5/2-f): güvenlik, kötüye kullanımın önlenmesi, içeriğin otomatik güvenlik denetimi, hız sınırı, cihaz sınırı, hediyelerin cihaz başına bir kez verilmesi için cihaz tanımlayıcısının özeti, davet programının kötüye kullanımının önlenmesi, giriş yöntemi değişikliklerinin doğrulanması ve kaydı ve hata izleme; temel haklarına zarar vermeyecek ölçüde.",
      "Açık rıza (m.5/1): analitik çerezler için. İzin vermemek hizmetten yararlanmanı engellemez; iznini istediğin zaman geri alabilirsin.",
      "Özel nitelikli kişisel veri için açık rıza (m.6): kendine zarar verme ya da hayati tehlike işaretinin görüldüğü bilginin kaydedilmesi yalnız ayrıca verdiğin açık rızaya dayanır. Bu rıza isteğe bağlıdır ve hizmet bu şarta bağlanmaz; vermezsen işaret kaydedilmez, yardım hattı bilgisi yine gösterilir. Rızanı Ayarlar → Gizlilik ve yasal → \"Güvenlik kaydı için açık rıza\" ile istediğin an verebilir ya da geri alabilirsin; geri aldığında var olan kayıtlar silinir.",
    ],
  },
  {
    heading: "Verileri nasıl topluyoruz",
    body: [
      "Kayıt formundan, web sitesindeki ve mobil uygulamadaki ekranlardan, yüklediğin dosyalardan, Google ya da Apple ile girmeyi seçersen o sağlayıcıdan (Apple ile girdiysen Apple hesabında yaptığın değişikliklerin bildirimi de: uygulamanın erişimini kaldırma, Apple hesabını silme, e-posta yönlendirmesini açıp kapama), ödeme yaptığında ödeme kuruluşunun ya da uygulama mağazasının bildirimlerinden ve çerezlerden; elektronik ortamda, otomatik ve kısmen otomatik yollarla.",
    ],
  },
  {
    heading: "Verileri kimlere aktarıyoruz",
    body: [
      "Verilerini satmayız, reklam ağlarıyla paylaşmayız. Yalnız hizmeti sunmak için çalıştığımız sağlayıcılara, işin gerektirdiği kadarını aktarırız:",
      "Supabase — veritabanı, dosya depolama ve oturum (sunucular Almanya, Frankfurt; şirket ABD).",
      "Vercel — sitenin barındırılması (işlem Almanya, Frankfurt bölgesinde; içerik dağıtım ağı küresel; şirket ABD).",
      "OpenAI — ders, test ve podcast üretimi, sohbet, fotoğraf okuma, seslendirme, konuşmayı yazıya çevirme ve mesajların otomatik içerik güvenlik denetimi (ABD). OpenAI, bu yolla gönderilen içeriği kendi modellerini eğitmek için kullanmaz; kötüye kullanım denetimi için en çok 30 gün saklayabilir.",
      "Google — e-posta gönderimi ve Google ile giriş (ABD). E-posta gönderiminde Resend de kullanılabilir (ABD).",
      "Apple — Apple ile giriş, hesabını silince Apple'daki yetkilendirmenin iptali ve Apple hesabındaki değişikliklerin bize bildirilmesi (ABD).",
      "Upstash — hız sınırı ve kısa süreli kilit kayıtları (kullanıcı kimliği ya da IP adresi; dakikalar ya da günler içinde silinir).",
      "Sentry — hata kayıtları; kişisel veriler ayıklanarak gönderilir.",
      "PostHog — yalnız analitik çerezlere izin verirsen, sayfa ve özellik kullanım sayıları (Avrupa Birliği sunucuları).",
      "PayTR Ödeme ve Elektronik Para Kuruluşu A.Ş. — web sitesinde ödemenin alınması ve iadesi (Türkiye).",
      "Apple ve Google — mobil uygulamada bildirimlerin telefonuna iletilmesi (Apple Push Notification service, Firebase Cloud Messaging) ve uygulama mağazasından satın alırsan ödemenin alınması ve aboneliğin yönetimi (App Store, Google Play; ABD).",
      "RevenueCat — mobil uygulamada mağazadan satın alırsan aboneliğinin hesabına tanımlanması (mağazanın satın alma kaydı ve hesap kimliği; ABD).",
      "Yetkili kamu kurum ve kuruluşları — yalnız kanunen zorunlu olduğunda.",
      transferBasis,
      "Sıralamada (yıldızlar) diğer öğrenciler adını, soyadının baş harfini ve okulunu görebilir; istersen yıldızlar penceresinden gizlersin. 18 yaşından küçük kullanıcılarda bu görünürlük kapalı başlar.",
      "Bir hazırlığı okul ağında ya da sınıf bağlantısıyla paylaşırsan yalnız başlığı, tarihi ve konu adları paylaşılır; belgelerin, cevapların ve puanların paylaşılmaz.",
    ],
  },
  {
    heading: "Otomatik değerlendirme",
    body: [
      "Test ve deneme puanların, hazır olma tahminin ve sana önerilen çalışma yolu otomatik sistemlerle hesaplanır. Bir soruda hata görürsen soruda \"Hata bildir\"i kullanabilirsin.",
      "Hediye ve ödüllerin her kişiye ve cihaza bir kez verilmesi kuralı da otomatik uygulanır; içerik güvenlik denetimi de otomatiktir.",
      "Otomatik bir sonuca itiraz etmek istersen Destek sayfasından bize yaz; itirazını bir kişi inceler.",
    ],
  },
  {
    heading: "Ne kadar saklıyoruz",
    body: [
      "Hesabın açık kaldıkça. Hesabını Ayarlar'dan ya da giriş yapmadan Hesap silme sayfasından (cortexplus.app/hesap-silme, e-postana gelen onay bağlantısıyla) silersen belgelerin, sohbetlerin, cevapların ve ilerlemen hemen silinmeye başlar; yarım kalan adımlar her gün otomatik olarak yeniden denenir.",
      "Mobil uygulamada mağazadan aldığın abonelik hesabını silince kendiliğinden iptal olmaz; aboneliği App Store ya da Google Play'in abonelik ayarlarından iptal edersin.",
      "Ödeme yapılmış hesaplarda ödeme kayıtları vergi ve ticaret mevzuatının öngördüğü süre (10 yıla kadar) saklanır; bu yüzden giriş kapatılır, e-posta adresi anonimleştirilir, ödeme kaydı kalır. Ödeme onayının kanıt kaydı (zaman ve IP adresi) da ödeme kaydıyla birlikte kalır.",
      "Hangi metni ne zaman onayladığının kaydı, olası bir uyuşmazlıkta kanıt olarak hesabınla (ödeme kaydı varsa onunla) birlikte saklanır.",
      "Apple giriş belirteci Apple ile girdiğin sürece saklanır; hesabını silince Apple'da iptal edilip silinir, iptal o an olmazsa ertesi gün bir kez daha denenir ve yine silinir. Apple bağlantısını Ayarlar'dan kaldırırsan da iptal edilir.",
      "Giriş yöntemi değişikliklerinin kaydı hesabın açık kaldıkça saklanır ve hesabını silince silinir. E-postana gönderilen doğrulama kodu 10 dakika geçerlidir; özeti kod kullanılınca silinir, kullanılmazsa bir sonraki kodla değişir ve hesabını silince silinir.",
      "Kötüye kullanım ve güvenlik olayı kayıtları ile içerik üretim hatası kayıtları 180 gün sonra silinir.",
      "Kendine zarar verme işaretinin kaydı (yalnız açık rıza verdiysen) 24 saat sonra kullanılmaz ve en geç 2 gün içinde silinir; açık rızanı geri alırsan hemen silinir.",
      "Cihaz tanımlayıcısının özeti hesabın açık kaldıkça hesabına bağlı saklanır. Hesabını silince hesabınla bağı kaldırılır; aynı cihazda hediyelerin yeniden alınmasını önlemek için bağı kaldırılmış özet, kaydedildiği tarihten itibaren en çok 2 yıl tutulur ve sonra silinir.",
      "Davet kayıtları (kimin kimi davet ettiği ve verilen ödüller) hesabın açık kaldıkça saklanır; ödülü ödemeye bağlı olanlar ödeme kaydıyla birlikte saklanır.",
      "Hız sınırı ve kilit kayıtları dakikalar ya da günler içinde kendiliğinden silinir; hata kayıtları hata izleme hizmetinde en çok 90 gün tutulur. Çerezlerin süreleri Çerez Politikası'nda yazar.",
    ],
  },
  {
    heading: "18 yaşından küçük kullanıcılar",
    body: [
      "Cortex Plus'ı ortaokul ve lise öğrencileri de kullanır. 18 yaşından küçüksen hesabını velinin (anne, baba ya da vasi gibi yasal temsilcinin) bilgisi ve izniyle açmalısın; kayıtta bunu beyan edersin.",
      "13 yaşından küçüksen hesabı kendin açamazsın; velin kendi bilgileriyle açar.",
      "Çocuklardan yalnız hizmet için gereken verileri isteriz; okul adı gibi alanlar zorunlu değildir. Adın sıralamada kapalı başlar ve analitik çerezler izin verilmeden çalışmaz.",
      "Velin, senin adına haklarını kullanmak ya da hesabının kapatılmasını istemek için bize yazabilir; velilik ilişkisini doğrulamak için bilgi isteyebiliriz.",
    ],
  },
  {
    heading: "Haklarınız (KVKK m.11)",
    body: [
      "a) Kişisel verilerinin işlenip işlenmediğini öğrenme,",
      "b) İşlenmişse buna ilişkin bilgi talep etme,",
      "c) İşlenme amacını ve amacına uygun kullanılıp kullanılmadığını öğrenme,",
      "ç) Yurt içinde veya yurt dışında aktarıldığı üçüncü kişileri bilme,",
      "d) Eksik veya yanlış işlenmişse düzeltilmesini isteme,",
      "e) KVKK m.7'deki şartlar çerçevesinde silinmesini veya yok edilmesini isteme,",
      "f) (d) ve (e) bentleri uyarınca yapılan işlemlerin, verilerin aktarıldığı üçüncü kişilere bildirilmesini isteme,",
      "g) Münhasıran otomatik sistemlerle analiz edilmesi suretiyle aleyhine bir sonucun ortaya çıkmasına itiraz etme,",
      "ğ) Kanuna aykırı işlenmesi sebebiyle zarara uğrarsan zararın giderilmesini talep etme.",
    ],
  },
  {
    heading: "Nasıl başvurursun",
    body: [
      `Hesabındayken Destek sayfasında "Kişisel veri başvurusu" konusunu seçerek, kayıtlı e-posta adresinden ${sellerField("email")} adresine yazarak ya da yukarıdaki adrese yazılı olarak başvurabilirsin. Başvuruda adını soyadını ve talebini açıkça yaz.`,
      "Başvurunu en geç 30 gün içinde ve kural olarak ücretsiz sonuçlandırırız; işlem ayrıca bir maliyet gerektirirse Kurul'un belirlediği tarife uygulanabilir.",
      "Başvurun reddedilirse, cevabı yetersiz bulursan ya da süresinde cevap alamazsan Kişisel Verileri Koruma Kurulu'na şikâyette bulunabilirsin.",
      "Hesabındaki kişisel verilerin bir kopyasını Ayarlar → Gizlilik ve yasal → «Verilerimi indir» ile istediğin an tek dosya olarak alabilirsin.",
      "Hesabını ve verilerini Ayarlar'dan kendin de silebilirsin; giriş yapamıyorsan cortexplus.app/hesap-silme sayfasından e-postanla silme talebi oluşturursun. Analitik çerez iznini sayfanın altındaki \"Çerez tercihleri\"nden geri alabilirsin.",
    ],
  },
  {
    heading: "Bu metindeki değişiklikler",
    body: [
      `Metni güncellersek tarihi değişir. Yeni bir veri, amaç, alıcı ya da hukuki sebep eklersek bir sonraki girişinde yeni metni gösterir ve okuduğunu yeniden onaylamanı isteriz; yalnız var olan bir maddeyi daha açık yazdığımızda yeniden onay istemeyiz. Son güncelleme: ${KVKK_TEXT_DATE}; onay sürümü: ${KVKK_VERSION}.`,
    ],
  },
];
