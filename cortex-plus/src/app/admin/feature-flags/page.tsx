import { AdminShell } from "@/components/admin/admin-shell";
import { AdminCard, AdminNote, AdminTableFrame } from "@/components/admin/admin-ui";
import { FeatureFlagRow } from "@/components/admin/admin-rows";
import { PilotSelfButton } from "@/components/admin/pilot-self-button";
import { requireFounderPage } from "@/lib/auth/admin-guard";
import { createServiceClient } from "@/lib/supabase/server";
import { countPendingApplications } from "@/lib/admin/pending";
import { paytrMode } from "@/lib/payments/paytr";

export const metadata = { title: "Yönetim · Özellik Anahtarları" };

/**
 * Bilinen anahtarların insan diliyle karşılığı. Veritabanında yalnızca kod ve
 * teknik bir açıklama duruyor; asıl önemli olan "kapatırsam ne olur" cevabı.
 *
 * 6 Kasım 2026: ad ve açıklamalar tamamen Türkçe (İngilizce terim bekçisi: `yonetim-sistem.test.ts`); kod
 * yalnız "Kod" sütununda küçük yazıyla durur.
 */
const KNOWN = [
  {
    key: "pdf_learning_v2",
    label: "Belgeden konu haritası (PDF öğrenme 2. sürüm)",
    description:
      "Açıkken belge işlendikten sonra sayfa bilgisi, konu haritası ve kapsam raporu çıkar; belge sayfasında incelenebilir. Kapalıyken sınav hazırlığı ve belgeyle sohbet eski yoldan aynen çalışır.",
  },
  {
    key: "adaptive_learning_enabled",
    label: "Uyarlamalı öğrenme motoru",
    description:
      "Genelde açarsan uyarlamalı yoldaki bütün öğrencileri etkiler. Deneme için genel anahtarı KAPALI tutup pilot listesini kullanın (Uyarlamalı Öğrenme Hata Ayıklama sayfası).",
  },
  {
    key: "jev_enabled",
    label: "Jev karar motoru",
    description:
      "Genelde açarsan uyarlamalı yoldaki bütün öğrencileri etkiler. Deneme için genel anahtarı KAPALI tutun; ortam ayarı ve pilot listesi de gerekir. Klasik sınav hazırlığı bu anahtardan bağımsızdır.",
  },
  {
    key: "adaptive_daily_replan_enabled",
    label: "Uyarlamalı günlük yeniden planlama",
    description:
      "Genelde açarsan uyarlamalı yoldaki bütün öğrencileri etkiler. Pilot listesi Uyarlamalı Öğrenme Hata Ayıklama sayfasından yönetilir.",
  },
  {
    key: "adaptive_model_router_enabled",
    label: "Uyarlamalı model yönlendirici",
    description:
      "Genelde açarsan uyarlamalı yoldaki bütün öğrencileri etkiler. Zor soruda daha büyük modele geçiş yolu; deneme için genel anahtarı kapalı tutun.",
  },
  {
    key: "spaced_review",
    label: "Aralıklı tekrar",
    description:
      "Açıkken yanlış yapılan sorular ve dersin sınav noktaları 1-3-7-14 gün sonra hazırlık sayfasında yeniden sorulur. Kapatırsan yeni tekrar yazılmaz, kart ve hatırlatma görünmez; kayıtlar silinmez.",
  },
  {
    key: "prep_engine_prefetch",
    label: "Hazırlık Motoru: bir sonraki adımı önden üret (A5)",
    description:
      "Açıkken (öğrencinin hesabında, kalıcı iş kuyruğu bayrağıyla birlikte): öğrenci bir adımı bitirince yolun bir sonraki adımı (ders, konu testi, doğru/yanlış, kartlar) arka planda kredisiz yazılır; kredi öğrenci açınca düşer. Podcast ve video önden yazılmaz. Öğrenci başına günde en çok 6; aylık maliyet tavanına uyar. Öğrenci iş koşmadan açarsa iş iptal edilir. Kapatırsan bugünkü davranış.",
  },
  {
    key: "prep_engine_jobs",
    label: "Hazırlık Motoru: kalıcı iş kuyruğu",
    description:
      "Açıkken ilk dersin önden yazımı kurulumun arka plan adımı yerine kalıcı kuyruğa yazılır; dakikalık işçi koşar, düşerse 30 sn, 2 dk ve 10 dk sonra yeniden dener, dördüncü denemede durur ve hata kaydına düşer. Kapatırsan bugünkü yol aynen çalışır. Önce kendinde (pilot) açın.",
  },
  {
    key: "prep_engine_step_keys",
    label: "Hazırlık Motoru: kalıcı adım anahtarı",
    description:
      "Açıkken yeniden planlama (kaçırılan gün, deneme sonrası, ayar değişikliği) bekleyen adımları silip yeniden yazmak yerine aynı işi taşıyan adımı yerinde günceller; adım kimliği ve ona bağlı kayıtlar korunur, plandan düşen bitmemiş adım arşive kopyalanır. Kapatırsan bugünkü yol aynen çalışır. Önce kendinde (pilot) açın.",
  },
  {
    key: "prep_spine_shadow",
    label: "Hazırlık Motoru: ders omurgası (gölge)",
    description:
      "Açıkken (iş kuyruğu da açık olmalı) yeni hazırlığın ders omurgası kurulur ve her adım bitince öğretim hafızası yazılır; bu aşamada hiçbir ders ya da test bunu okumaz, öğrenci fark görmez. Kurucu omurgayı hazırlığın yönetim ucundan okur. Kapatırsan yeni kayıt yazılmaz.",
  },
  {
    key: "privacy_v2",
    label: "Telif ve KVKK paketi (G7)",
    description:
      "Açıkken: Sınıfla Paylaş belge yüklenmiş hazırlıkta yalnız konu başlıklarını kopyalar (belgeden üretilen ders gitmez); /telif-bildirimi sayfası ve formu açılır; Ayarlar'da Verilerimi indir görünür; günlük bakım kötüye kullanım ve üretim hatası kayıtlarını 180 gün sonra siler. Hukuki metinlerin 17 Aralık sürümü yayındayken açılmalı. 13 yaş altı seçeneği ayrı bir Vercel ortam değişkeniyle açılır (DEVIR.md).",
  },
  {
    key: "teacher_face",
    label: "Öğretmenin yüzü ve tek kartlı cevap (P5)",
    description:
      "Açıkken (öğrencinin hesabında): öğretmen sohbetinin başında seçili öğretmenin yüzü ve adı, yanıtlarda küçük yüz; bir yanıtta en çok bir zengin kart, gerisi Daha fazla göster arkasında; Bilge'nin üslup satırı da isteme girer; öğretmen hissi bayrağı da açıksa yeni sohbet görünümü hazırlık sohbetinde de. Kapatırsan bugünkü davranış.",
  },
  {
    key: "rate_limit_strict",
    label: "Ortak sayaç yokken pahalı işleri durdur (G9)",
    description:
      "Açıkken (öğrencinin hesabında): canlıda ortak hız sayacı (Upstash) yokken ya da kesikken tahta, video, podcast ve deneme üretimi \"Sistem şu an yoğun\" ile durur, kredi düşmez; ucuz işler sürer. Kurucu muaf. Durdurulan her uç Sentry'ye uyarı düşer. Kapatırsan bugünkü davranış.",
  },
  {
    key: "prep_station_context",
    label: "İstasyon bağlam paketi (Hazırlık Motoru A4)",
    description:
      "Açıkken (öğrencinin hesabında): ders, kartlar, doğru/yanlış, konu testi, podcast ve sözlü bir önceki istasyonu bilerek yazılır (24 saat kuralı, önceki konudan köprü, anlatılmış ve henüz anlatılmamış terimler, tek zayıf nokta). Belge metni istemlere sınırlayıcıyla girer, içindeki talimatlara uyulmaz; sesli öğretmenin web aramasına yalnız konu gider. Omurga (prep_spine_shadow) yoksa paket yalnız 24 saat kuralını ve zayıf noktayı taşır. Model çağrısı eklemez.",
  },
  {
    key: "prep_board_anchors",
    label: "Tahta çapaları (Hazırlık Motoru A8)",
    description:
      "Açıkken (öğrencinin hesabında): hazırlıktan açılan \"Tahtada anlat\" aynı dersin devamı gibi yazılır (ünitenin çapa örneği, son tahtanın başlığı, anlatılmış terimler); tahta bitince başlığı öğretim hafızasına yazılır. Ders omurgası (A1–A3 göçleri ve prep_spine_shadow) yoksa paket yalnız son tahta başlığını taşır. Kapalıyken tahta istemi bugünkü gibi. Tahtanın gerçek cihaz testinden geçmesini bekler.",
  },
  {
    key: "prep_engine_decide",
    label: "Hazırlık Motoru: sıradaki adım kararı (gölge, A7)",
    description:
      "Açıkken (öğrencinin hesabında) her adım bitince ve deneme notlanınca sıradaki adım kuralla seçilir (sınav çok yakınsa en zayıf ünite ya da yazılı deneme; önkoşul ünitedeki açık zayıflık; tekrarı gelmiş kartlar; son testi eşiğin altında kalan ünite; yoksa planın sıradaki adımı) ve tek cümlelik gerekçesiyle kaydedilir. Ekran bugünkü sırayı gösterir; günlük bakım turu kural dağılımını ve bugünkü yolla uyuşmayı günlüğe yazar. Tek hazırlık puanı (prep_engine_state) de açık olmalı. Model çağrısı ve kredi yok.",
  },
  {
    key: "express_mode",
    label: "Ekspres mod (K5)",
    description:
      "Açıkken (öğrencinin hesabında) sınava 2 gün ya da daha az kalınca hazırlık sayfasında \"Ekspres modu aç\" kartı çıkar: henüz hazır olmayan konular için yaklaşık 5 dakikalık kısa ders ve soru seti, en sonda Sınav Sabahı Kağıdı. Sırayı sıradaki adım kuralı seçer (sınav yakın: hazır olmayan en düşük puanlı ünite); ünite puanı için prep_engine_state de açık olmalı, puan yoksa üniteler yol sırasıyla gelir. Ekspres adımlar yolda kendi bölümünde (\"⚡ Ekspres mod\") durur. Kısa ders aynı öğretmen hattından ve hafif doğrulayıcıdan geçer; hocanın sayı kuralı aynen. Kredi her adımda normal tarifeyle düşer. Göç yok. Kapatırsan kart kalkar ve yeni ekspres adım eklenmez; yolda kalan ekspres dersler açılınca normal uzunlukta ders olarak yazılır (adları ve yoldaki \"~5 dk\" yazısı kalır).",
  },
  {
    key: "prep_engine_state",
    label: "Hazırlık Motoru: tek hazırlık puanı (gölge, A6)",
    description:
      "Açıkken (öğrencinin hesabında) her adım bitince ve deneme notlanınca hazırlığın her ünitesi için 0-100 puan, durum (Başlanmadı, Çalışılıyor, Hazır; hazır eşiği 75) ve açık zayıf noktalar hesaplanıp kaydedilir. Ekranlar bugünkü ölçüyü göstermeye devam eder; günlük bakım turu eski ve yeni ölçünün farkını günlüğe yazar. Model çağrısı ve kredi yok.",
  },
  {
    key: "payment_guard_v2",
    label: "Ödeme güvenliği (G2)",
    description:
      "Açıkken: ödeme ayarında test modu tanımsızsa canlı sayılır; canlıda test modu açıksa ödeme başlamaz; canlıda test ödemesi ve fiyattan az ödenen tutar kredi ve davet ödülü vermez, Ödemeler sayfasında incelemeye düşer; mağaza test (SANDBOX) olayları canlıda uygulanmaz. Açmadan önce canlıdaki ödeme test modu ayarının 0 olduğundan emin ol. Kapatırsan bugünkü davranış.",
  },
  {
    key: "moderation_v2",
    label: "Denetim her yolda (G3)",
    description:
      "Açıkken: tahta, Anlatarak Öğren, Eğitmene Sor, sohbetle kurulum, sözlü sınav ve sesli öğretmende öğrencinin yazdığı denetlenir; kendine zarar sinyalinde içerik üretilmez, kredi düşmez, ALO 183 ve 112 söylenir. Sesli öğretmenin yönergesine 183 eklenir; ders dışı isteğe kısa cevap verilip çalışmaya dönülür. Göç gerekmez.",
  },
  {
    key: "referral_v2",
    label: "Yeni davet ödülü (K3)",
    description:
      "Açıkken (davetlinin hesabında): arkadaş ilk dersini bitirince iki tarafa 15 kredi; ilk kez paket alınca davet edene 300 kredi (ayda en çok 10, iade edilirse geri alınır). Aynı cihaz, aynı posta kutusu, davet edenin ödediği paket ve test ödemeleri ödül vermez. Önce 20261217140000_referral_v2 göçü canlıda olmalı.",
  },
  {
    key: "free_daily_credits",
    label: "Yeni ücretsiz plan (K4)",
    description:
      "Açıkken (paketi olmayan hesapta): her gün 5 kredi, gece yarısı yenilenir, birikmez; hoş geldin kredisi cihaz başına bir kez; ilk hazırlığın ilk konusu (ders, kartlar, doğru/yanlış, konu testi) kredisiz; podcast, video, sözlü, yazılı/ikiz deneme ve sınav sabahı kâğıdı kapalı. Önce iki göç canlıda olmalı (20261217120000_device_rewards, 20261217130000_free_daily_credits). Önce yalnız kendi hesabında aç.",
  },
  {
    key: "credit_tariff_v2",
    label: "Yeni kredi tarifesi (K1)",
    description:
      "Açıkken: ders 6, tahta 25 (sesli satır 40), podcast 30, resimli video 40 kredi; sesli okuma 150 karakterde 1; taranmış/fotoğraf belge 3 sayfada 1 (en az 2); iki şık ipucu ve ikiz soru günlük ücretsiz haktan sonra 1. Saatte 300 krediden fazlasına kısa bekleme; aylık maliyet tavanı dolunca önden hazırlama durur; Redis yokken ücretsizde pahalı işler durur. Önce yalnız kendi hesabında aç (pilot). Paket kredileri ve fiyatlar değişmez.",
  },
  {
    key: "weekly_survey",
    label: "Haftalık kısa anket",
    description:
      "Açıkken Sınavlar sayfasında o hafta çalışan öğrenciye dört soruluk kart çıkar. Kapatırsan kart görünmez; eski cevaplar durur.",
  },
  {
    key: "vector_eviction",
    label: "Soğuk belge vektörlerini boşaltma",
    description:
      "Açıkken günlük bakım (ve Sistem Sağlığı'ndaki elle bakım) sınavı 45+ gün geçmiş, 30 gündür açılmayan hazırlıkların belgelerinden yalnız arama vektörlerini siler; öğrenci açınca yeniden kurulur. Kapatırsan veritabanı daha hızlı dolar.",
  },
  {
    key: "content_pool_fill",
    label: "Ortak havuzu toplu doldurma (acil durdurma)",
    description:
      "Havuzu dolduran toplu üretimin acil durdurma anahtarı. Kapatırsan doldurucu yeni ders ve soru üretmez; hazır içerik öğrencilere sunulmaya devam eder.",
  },
  {
    key: "content_pool_refresh",
    label: "Havuz derslerini yenileme (acil durdurma)",
    description:
      "Havuz derslerinin anlatımını kalite ölçütüyle yeniden yazan işin acil durdurma anahtarı. Kapatırsan yenileme durur; yayındaki dersler aynen kalır.",
  },
  // Tasarım geçişi (14 Kasım 2026): yeni görünüm anahtarları. Satır yokken kapalı; açınca satır yazılır.
  {
    key: "ui.v2.ders",
    label: "Yeni görünüm · Ders ekranı",
    description: "Açıkken bu ekran yeni tasarımla görünür; kapatınca anında eski görünüme döner (geri alma). Davranış ve veriler iki durumda da aynı.",
  },
  {
    key: "ui.v2.tekrar",
    label: "Yeni görünüm · Konu testi, doğru / yanlış ve kartlar",
    description: "Açıkken bu ekran yeni tasarımla görünür; kapatınca anında eski görünüme döner (geri alma). Davranış ve veriler iki durumda da aynı.",
  },
  {
    key: "ui.v2.ogretmen",
    label: "Yeni görünüm · Öğretmen sohbeti",
    description: "Açıkken bu ekran yeni tasarımla görünür; kapatınca anında eski görünüme döner (geri alma). Davranış ve veriler iki durumda da aynı.",
  },
  {
    key: "ui.v2.giris",
    label: "Yeni görünüm · Giriş, kayıt ve şifre sıfırlama",
    description: "Açıkken bu ekran yeni tasarımla görünür; kapatınca anında eski görünüme döner (geri alma). Davranış ve veriler iki durumda da aynı.",
  },
  {
    key: "ui.v2.kurulum",
    label: "Yeni görünüm · Hazırlık kurulumu",
    description: "Açıkken bu ekran yeni tasarımla görünür; kapatınca anında eski görünüme döner (geri alma). Davranış ve veriler iki durumda da aynı.",
  },
  {
    key: "ui.v2.pay",
    label: "Yeni görünüm · Abonelik sayfası",
    description: "Açıkken bu ekran yeni tasarımla görünür; kapatınca anında eski görünüme döner (geri alma). Davranış ve veriler iki durumda da aynı. Açmadan önce önizlemede ödeme çerçevesinin açıldığını doğrula (kapanış raporu).",
  },
  {
    key: "ui.v2.studyo",
    label: "Yeni görünüm · Çalışma Stüdyosu",
    description: "Açıkken bu ekran yeni tasarımla görünür; kapatınca anında eski görünüme döner (geri alma). Davranış ve veriler iki durumda da aynı.",
  },
  {
    key: "ui.v2.ayarlar",
    label: "Yeni görünüm · Ayarlar ve davet",
    description: "Açıkken bu ekran yeni tasarımla görünür; kapatınca anında eski görünüme döner (geri alma). Davranış ve veriler iki durumda da aynı.",
  },
  {
    key: "ui.v2.kutuphane",
    label: "Yeni görünüm · Kütüphane ekranları",
    description: "Açıkken bu ekran yeni tasarımla görünür; kapatınca anında eski görünüme döner (geri alma). Davranış ve veriler iki durumda da aynı.",
  },
  {
    key: "ui.v2.araclar2",
    label: "Yeni görünüm · Laboratuvarlar ve hesap araçları",
    description: "Açıkken bu ekran yeni tasarımla görünür; kapatınca anında eski görünüme döner (geri alma). Davranış ve veriler iki durumda da aynı.",
  },
  {
    key: "ui.v2.buyume",
    label: "Yeni görünüm · Ana ekran davet şeridi",
    description: "Açıkken bu ekran yeni tasarımla görünür; kapatınca anında eski görünüme döner (geri alma). Davranış ve veriler iki durumda da aynı. Günde en çok bir öneri; kapatılınca 30 gün çıkmaz.",
  },
  {
    key: "ui.v2.mobilWeb",
    label: "Yeni görünüm · Telefon tarayıcısında mobil ana ekran",
    description: "Açıkken telefon tarayıcısında ana ekran uygulamadaki gibi açılır (sınav şeridi, hazırlık halkası, tek Devam et). Kapatınca anında bugünkü görünüme döner. Önce kendinde (pilot) açın.",
  },
  {
    key: "ui.v2.ilkdeneyim",
    label: "Yeni görünüm · Kısa ilk deneyim (U1)",
    description: "Genel açılınca uygulamanın ilk açılışı beş adım olur (karşılama, ad, hedef, ayrıntı, sınav ve dersler) ve doğrudan planı kaydetme sayfasına geçer; öğretmen, günlük süre ve saat varsayılanla kalır. Öğrenci için açılınca kayıttan sonraki ilk ekranda konu kutusu, ders çipleri, fotoğraf ipucu ve 0 Kredi örnek ders ile tahta demosu görünür. Kapatınca anında bugünkü 12 adım.",
  },
  {
    key: "ui.v2.kullanim",
    label: "Yeni görünüm · Kredi ve kullanım, kilitler (K2)",
    description: "Açıkken Kredi ve Kullanım sayfası tek doluluk çubuğu ve dönemde neye kaç kredi gittiğini gösterir; pahalı düğmelerde kredi etiketi çıkar; ücretsiz planın kilitli işleri (podcast, video, sözlü, yazılı ve ikiz deneme, sınav sabahı kağıdı) kartlarda baştan kilit rozetiyle görünür ve dokununca Go ile Pro seçen sade pencere açılır; kredi yetmezse pencere işin bedelini, bakiyeni ve varsa daha ucuz yolu yazar; veli ödeme bağlantısı pencerelerde de çıkar. Kilit rozeti yalnız yeni ücretsiz plan (free_daily_credits) bu hesapta açıksa görünür. Fiyat, kredi ve ödeme akışı değişmez.",
  },
  {
    key: "ui.v2.odeme",
    label: "Yeni görünüm · Ödeme ekranı sade (P13)",
    description:
      "Açıkken /pay'de koyu temadaki açık yeşil bilgi bandı nötr satıra döner, başlık kartlarla hizalanır, paket kartları alt alta, seçili kartın çerçevesi imza gradyanı, ekranda tek marka düğmesi (seçili ya da önerilen paket); Plus altın, Sigma kırmızı işaret. Fiyat, kredi, paket ve ödeme akışı değişmez; uygulamada yine yalnız mağaza aboneliği. Önce iPhone ve Android'de /pay'i aç (satın almayı tamamlama), alt düğme ev çizgisinin üstünde mi bak.",
  },
  {
    key: "ui.v2.sakin",
    label: "Yeni görünüm · Sakin hareket, düşük güçlü telefon (P12)",
    description:
      "Açıkken üye ekranlarında süs döngüleri durur (logo aynı kalır; nabız atan küreler, yanıp sönen sayaçlar, ses dalgaları, kalem titremesi); yalnız yükleme göstergeleri döner. Bulanıklık (backdrop-filter) yok. Hareket azaltma açıksa ölçek ve kayma geçişleri yok. Önce eski ya da ucuz bir Android'de ana ekran ve sohbette kaydırmanın akıcılığına, iPhone'da logoya bak.",
  },
  {
    key: "ui.v2.titanyum",
    label: "Yeni görünüm · Titanyum ana düğme",
    description:
      "Açıkken web'de ekranın ana düğmesi fırçalanmış titanyum: krom yüzey, ince fırça izi, kabartma kenar, kazınmış beyaz yazı; kenarda yavaş dönen gümüş ışık ve yüzeyden 8 saniyede bir geçen parıltı. Giriş, kayıt ve tanıtım sayfaları dahil (durağan sayfalar bayrağı en geç 60 sn'de görür). \"Hareketi azalt\" ve sakin kipte ışık durur. Mobil uygulamadaki beyaz düğme değişmez. Önce telefonda ve bilgisayarda bir ders ile ödeme ekranına bak.",
  },
  {
    key: "ui.v2.deneme",
    label: "Yeni görünüm · Deneme sınavı ekranları (P11)",
    description:
      "Açıkken deneme koşucusu ve soru soru inceleme bulanıklıksız ve token renkli; üstte 6 px ilerleme çizgisi ve kalan süre (sonsuz yanıp sönme yok); açık uçlu cevap yazılırken alt çubuk akışa iner, klavye metin kutusunu örtmez. Sonuç sayfasında büyük puan, altında soru başına çubuk ve tek \"Yanlışlarımı çalış\" düğmesi. Şıklar ui.v2.sik ile. Önce iPhone ve Android'de kısa bir deneme bitir; açık uçlu soruda klavye ve gönder düğmesine bak.",
  },
  {
    key: "ui.v2.studyoTek",
    label: "Yeni görünüm · Çalışma Stüdyosu tek dil (P9)",
    description:
      "Açıkken Plus ve ücretsiz stüdyo aynı görünür (Plus'a özel parıltı ve altın gölge yok), yedi vurgu rengi yerine tek eylem rengi, Anlatarak Öğren'in büyük parıltısı ve başlığı tekrar eden etiketi yok, ikincil düğmeler hap; /araclar'da iki sekme (Stüdyolar · Laboratuvar ve hesap), Kısayollar bloğu yok; sonuç kartı şerit logolu ve yanında Paylaş. Önce iPhone ve Android'de bir stüdyoda Paylaş'ın sistem paylaşım sayfasını açtığını kontrol et.",
  },
  {
    key: "ui.v2.sik",
    label: "Yeni görünüm · Cevap şıkları tek bileşen (P10)",
    description:
      "Açıkken konu testi, ders içi test, deneme, düello, günü gelen tekrar, stüdyo testi ve ikiz soru aynı şıkkı çizer: hap, en az 56 px, solda 40 px harf rozeti; doğru yeşil, yanlış kırmızı, kaçırılan doğru kehribar değil yeşil işaretli; cevaptan sonra ekran okuyucuya \"Doğru / Yanlış / Kaçırıldı\". Şık sayısı ve notlama değişmez. Önce iPhone ve Android'de bir konu testi çöz: dokunma alanı ve doğru/yanlış renkleri.",
  },
  {
    key: "ui.v2.tanitim",
    label: "Yeni görünüm · Tanıtım sayfaları (P14)",
    description:
      "Açıkken tanıtım sayfalarında üst çubuğun kayıt düğmesi öbür kayıt düğmeleriyle aynı etiketi taşır ve ikincil hap olur (ekranda tek ana düğme sayfanınki); ana sayfa ve Özellikler kredi tablosunu tekrar etmez, Fiyatlandırma'daki tabloya bağlanır; ana sayfanın ilk ekranında fotoğraftan çözüm ve tahtada anlatım tek cümleyle yazar; Telefondan kullanım ve Hakkımızda metinleri bugünkü kredi düzenini anlatır. Fiyat, kredi ve hukuki metin değişmez. Önce telefonda (320 ve 390 px) ana sayfayı aç: üst çubuk taşmıyor mu bak.",
  },
  {
    key: "ui.v2.plan",
    label: "Yeni görünüm · Paket adları ve plan kimliği (P8)",
    description: "Açıkken paketler her yerde yeni adlarıyla görünür (Go, Pro, Elite; Ücretsiz aynı): profil kapsülü ve kartı, kilit etiketi. Ücretsizde üst çubukta kredi göstergesinin yanında zayıf \"Pro'ya geç\" (telefonda gizli); Pro sayfalarındaki altın-mor parıltı kalkar; Abonelik sayfasında Elite simgesi kırmızı. Fiyat, kredi ve ürün kimlikleri değişmez. Kapatınca anında bugünkü görünüme döner.",
  },
  {
    key: "ui.v2.sonuc",
    label: "Yeni görünüm · Adım sonucu (P7)",
    description: "Açıkken bir adım bitince sonuç ekranı yön verir: önce eksik sayısı (\"3 eksik bulundu\" ya da \"Konu tamam\"), altında kaydırılan zayıf alan kartları ve tek cümle teşhis, tek ana düğme \"Bunu çalış\" (öğretmen sohbetini o noktayla açar) ve \"Yola dön\"; puan, doğruluk ve süre küçük satırda. Puanlama değişmez. Kapatınca anında bugünkü görünüme döner.",
  },
  {
    key: "ui.v2.sinavlar",
    label: "Yeni görünüm · Sınavlar listesi (P6)",
    description: "Açıkken Sınavlar listesi satır kartlarıyla görünür: tek yüzey, büyük yüzde, ince hedef çubuğu; silme \"…\" menüsünde ve telefonda sola kaydırınca (onaylı); üstteki üç karo ikonlu bölümlü seçici olur, tepedeki gün bandı kalkar. Kapatınca anında bugünkü görünüme döner.",
  },
  {
    key: "duel.v2",
    label: "Düello · yeni kurma kuralları (9B)",
    description:
      "Açıkken düello kurmak 20 kredi (DUEL_GENERATE, göç 20261115140000), günlük kurma sınırı (ücretsiz 1, Plus ve Sınav Haftası 10, Sigma 30, kurucu sınırsız), set istemi ve kendi notundan kurulan düelloda paylaşım uyarısı. Kapalıyken bugünkü düello (10 kredi, günlük sınır yok). Önce yalnız kurucuda aç (pilot); genel açma Burhan'ın kararı. Kapatınca en geç 30 sn'de bugünkü kurallar.",
  },
  {
    key: "chat_audit_sample",
    label: "Sohbet · arka plan örnek denetimi",
    description:
      "Açıkken kod kontrolünden şüphesiz geçen belge cevaplarının %5'i yanıttan sonra model denetiminden geçer; sonuç yalnız günlüğe (uyuşmazlık oranı), öğrenciye gösterilmez ve öğrenciyi bekletmez. Günde en çok 150 denetim (~0,30 $). Kapatınca en geç 30 sn'de durur.",
  },
  {
    key: "teacher.v2",
    label: "Öğretmen hissi · tek hamle (Faz 13A)",
    description:
      "Açıkken ana sohbette öğretmen turu kısa ve tek hamle: en çok bir soru ve bir destek kutusu, soru soran mesajda Akılda kalsın yok, öğrenciye iç sistem dili yok, en çok 3 çip; içerik denetimi modelle paralel (ilk metin daha erken). Önce yalnız kurucunun hesabında; genel açma yalnız ÖĞRETMEN V2 onayıyla. Kapatınca en geç 30 sn.",
  },
  {
    key: "quiz.option_check",
    label: "Test · şık ayrılabilirliği denetimi (H2) · gölge mod",
    description:
      "Açıkken test motoru iki kusuru yalnız SAYAR, soru elemez: 'ne … ne de' yapısında olumsuz fiil (dil bilgisi bozuk şık) ve aynı öğeleri yalnız başka sırayla sayan iki liste şıkkı. Sayım test günlüğünde (denetlenen, takılan, kurala göre). Model çağrısı yok. Kapatınca en geç 30 sn.",
  },
  {
    key: "quiz.option_check_enforce",
    label: "Test · şık ayrılabilirliği (H2) · eleme modu",
    description:
      "Yalnız gölge modla birlikte açıkken takılan soru elenir, yerine yedek gelir; soru metni değişmez. İlk 100 sorunun gölge sayımı raporlanıp Burhan onaylamadan açılmaz.",
  },
  {
    key: "ui.v2.duello",
    label: "Yeni görünüm · Düello",
    description: "Açıkken bu ekran yeni tasarımla görünür; kapatınca anında eski görünüme döner (geri alma). Davranış ve veriler iki durumda da aynı. Düello sunucusu hazır olmadan açma (kapanış raporu: park).",
  },
];

/**
 * Anahtar değil, ayar satırı: değeri (kur, tavan) kokpitteki formdan yazılır. Burada açıp kapatmak bir şey
 * değiştirmez; kilitli gösterilir ki "kapattım" sanılmasın.
 */
const SETTING_ROWS = [
  {
    key: "admin_ai_daily_cap",
    label: "Günlük Harcama Sigortası tavanı",
    description:
      "Türkiye gününün OpenAI gideri bu tavana ulaşınca ücretsiz hesapların maliyetli işleri durur (Plus sürer). Tavan Ana Kokpit'teki formdan değişir; açma kapatma ortam ayarıyla.",
    status: "Kokpitten ayarlanır",
  },
  {
    key: "admin_usd_try",
    label: "Dolar kuru (kâr marjı için)",
    description: "Kokpitteki kâr marjı hesabında 1 dolar kaç TL. Ana Kokpit'teki formdan girilir.",
    status: "Kokpitten ayarlanır",
  },
] as const;

/**
 * Kodun okumadığı eski bayraklar. Panelde anahtar gibi dururlarsa yönetici
 * canlı ödemeyi buradan açtığını sanır. Gerçek kontrol ortam değişkeninde.
 */
const INEFFECTIVE = [
  {
    key: "paytr_live",
    label: "Ödeme canlı kipi",
    description:
      "Bu anahtar kodda okunmuyor. Canlı tahsilat `PAYTR_TEST_MODE` ortam ayarıyla belirlenir (0 = canlı, 1 veya boş = test). Anahtarı açmak veya kapatmak hiçbir şeyi değiştirmez.",
  },
  {
    key: "rag_sources",
    label: "Sohbette kaynak gösterimi",
    description:
      "Bu anahtar kodda okunmuyor. Belgeye dayanan cevaplarda kaynak gösterimi her zaman çalışır; buradaki anahtar onu kapatmaz.",
  },
] as const;

/**
 * Üründen kaldırılmış özelliklerin eski veritabanı kayıtları bilerek kalabilir.
 * Bunları "tanımsız anahtar" olarak göstermek, yöneticiye artık var olmayan bir
 * özelliği açabileceği izlenimini verir.
 */
const RETIRED = new Set([
  "teacher_panel",
  ...INEFFECTIVE.map((flag) => flag.key),
  ...SETTING_ROWS.map((flag) => flag.key),
]);

/** Panelden yalnız kurucunun hesabında açılabilen anahtarlar (`setSelfFlagPilot` ile aynı liste). */
const PILOT_SELF = new Set(["duel.v2", "teacher.v2"]);

function pilotIdsOf(metadata: unknown): string[] {
  const raw =
    metadata && typeof metadata === "object" ? (metadata as { pilot_user_ids?: unknown }).pilot_user_ids : null;
  return Array.isArray(raw) ? raw.filter((id): id is string => typeof id === "string") : [];
}

export default async function AdminOzellikAnahtarlariPage() {
  const { user } = await requireFounderPage();
  const service = createServiceClient();
  const mode = paytrMode();

  const [{ data: flags }, pending] = await Promise.all([
    service.from("feature_flags").select("key, enabled, description, metadata"),
    countPendingApplications(service),
  ]);

  const stored = new Map((flags ?? []).map((flag) => [flag.key, flag]));

  const merged = [
    ...KNOWN.map((flag) => ({
      key: flag.key,
      label: flag.label,
      description: flag.description,
      enabled: stored.get(flag.key)?.enabled ?? false,
    })),
    // Veritabanına sonradan eklenmiş, burada tanımlamadığımız anahtarlar da
    // görünmeli; yoksa panelde olmayan bir ayar sessizce açık kalabilir.
    ...(flags ?? [])
      .filter(
        (flag) =>
          !RETIRED.has(flag.key) &&
          !KNOWN.some((item) => item.key === flag.key),
      )
      .map((flag) => ({
        key: flag.key,
        label: "Panelde tanımlanmamış anahtar",
        description:
          flag.description ?? "Bu anahtar panelde tanımlanmamış; ne yaptığı kodda yazıyor. Kodu sağdaki sütunda.",
        enabled: flag.enabled,
      })),
  ];

  const paytrStatus =
    mode === "live" ? "Canlı (PAYTR_TEST_MODE=0)" : mode === "test" ? "Test (PAYTR_TEST_MODE≠0)" : "Kurulu değil";

  return (
    <AdminShell href="/admin/feature-flags" pendingApplications={pending}>
      <AdminNote tone="warn">
        Bir anahtarı değiştirdiğinde <strong>tüm kullanıcılar anında</strong>{" "}
        etkilenir; sayfayı yenilemelerine bile gerek kalmaz. Emin değilsen
        dokunma.
      </AdminNote>
      <AdminNote tone="info">
        Canlı ödeme bu listedeki &quot;Canlı PayTR ödemesi&quot; anahtarıyla açılmaz. Gerçek kip{" "}
        <code>PAYTR_TEST_MODE</code>: şu an <strong>{paytrStatus}</strong>.
      </AdminNote>

      <AdminCard
        title="Anahtarlar"
        desc="Her satırın açıklaması, kapatırsan ne olacağını söylüyor."
        bodyless
      >
        <AdminTableFrame columns={["Özellik", "Durum", "Kod", "Değiştir"]}>
          {merged.map((flag) => (
            <FeatureFlagRow
              key={flag.key}
              flagKey={flag.key}
              label={flag.label}
              description={flag.description}
              enabled={flag.enabled}
              extra={
                PILOT_SELF.has(flag.key) ? (
                  <PilotSelfButton
                    flagKey={flag.key}
                    active={pilotIdsOf(stored.get(flag.key)?.metadata).includes(user.id)}
                    count={pilotIdsOf(stored.get(flag.key)?.metadata).length}
                  />
                ) : null
              }
            />
          ))}
          {SETTING_ROWS.map((flag) => (
            <FeatureFlagRow
              key={flag.key}
              flagKey={flag.key}
              label={flag.label}
              description={flag.description}
              enabled={false}
              locked
              statusLabel={flag.status}
            />
          ))}
          {INEFFECTIVE.map((flag) => (
            <FeatureFlagRow
              key={flag.key}
              flagKey={flag.key}
              label={flag.label}
              description={flag.description}
              enabled={false}
              locked
              statusLabel={flag.key === "paytr_live" ? paytrStatus : "Kod okumuyor"}
            />
          ))}
        </AdminTableFrame>
      </AdminCard>
    </AdminShell>
  );
}
