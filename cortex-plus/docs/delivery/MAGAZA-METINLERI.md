# Cortex Plus mağaza metinleri · 22 Aralık 2026

Türkçe App Store ve Google Play taslakları. Satışlar kapalı olduğu sürece ilk üç bölümdeki metinler kullanılır.
Mağaza ürünleri, deneme ve fiyat bilgileri yalnızca 6. bölümdeki hazırlık notlarında yer alır.
Mağaza teklifi ve fiyat doğrulanmadan satış veya deneme vaadi yayımlanmaz.

Herkese açık destek sayfası [İletişim](https://cortexplus.app/iletisim), yardım sayfası [Yardım](https://cortexplus.app/yardim).
[Hesap ve veri silme](https://cortexplus.app/hesap-silme) bağlantısı oturum gerektirmez.
Hesap içi destek formu için kullanılan /destek adresi giriş istediğinden mağazanın destek alanında kullanılmaz.

Sınırlar (mağazaların kendi alan sınırları): App Store ad 30, alt başlık 30, tanıtım metni 170, açıklama 4.000,
anahtar kelimeler 100 karakter; Google Play başlık 30, kısa açıklama 80, tam açıklama 4.000 karakter.

## 1. Ad ve alt başlık

<!-- magaza:ios-ad -->
Cortex Plus
<!-- /magaza -->

<!-- magaza:ios-alt-baslik -->
Ders, sınav ve tekrar kartları
<!-- /magaza -->

<!-- magaza:play-baslik -->
Cortex Plus: Sınav Hazırlık
<!-- /magaza -->

## 2. Kısa metinler

<!-- magaza:ios-tanitim -->
Kendi notlarından çalış, takıldığın adımı Bilge’ye sor. Bir konuyu merak ettiğinde sınav tarihi seçmeden de başlayabilirsin.
<!-- /magaza -->

<!-- magaza:play-kisa -->
Bir konu seç ya da PDF yükle. Bilge ile öğren, kartlarla tekrar et.
<!-- /magaza -->

## 3. Tam açıklama (iki mağazada aynı)

<!-- magaza:aciklama -->
Bir konuyu anlamak için nereden başlayacağını bilmiyorsan Bilge’ye sor. İster tek bir kavramı öğren, ister bir sınava hazırlan. Cortex Plus’ta nasıl çalışacağını sen seçersin.

BİR KONUYU ÖĞREN
Merak ettiğin bir konuyu yaz. Canlı Defter’de anlatımı ve örnekleri adım adım takip et. Bir adım kafana yatmadığında farklı bir anlatım iste. Sesli öğretmen (Beta) ile konuşarak da çalışabilirsin.

KENDİ NOTLARINDAN ÇALIŞ
PDF’ini yükle veya notlarının fotoğrafını ekle. Konuyu kendi kaynağından çalış, kısa sorularla ne kadar anladığını kontrol et. Önemli bilgileri kartlarla tekrar et.

SINAVA HAZIRLAN
Hedefini ve sınav tarihini seç. Çalışma yolundan sıradaki dersine geç. Bir soruda takılırsan çözüm adımlarını incele. Yanlışlar Defteri’nden zorlandığın konulara geri dön.

KALDIĞIN YERDEN DEVAM ET
Dersini dinlemek istediğinde konunu podcast olarak aç. Sınavdan önce son tekrar için önemli bilgileri Sınav Sabahı Kâğıdı’nda gözden geçir.

Bazı özellikler için hesap, internet bağlantısı ve kredi gerekir. Üretilen yanıtlar hata içerebilir. Önemli bilgileri ders kaynaklarınla karşılaştır.

Gizlilik politikası https://cortexplus.app/gizlilik
Kullanım koşulları https://cortexplus.app/kullanim-kosullari
<!-- /magaza -->

## 4. iOS anahtar kelimeleri (taslakta A seçildi)

Seçenek A (görünür metinle aynı dil, "yapay zekâ" yok):

<!-- magaza:ios-anahtar-a -->
pdf,not,öğrenme,soru çözümü,yks,tyt,ayt,lgs,kpss,tus,podcast,çalışma planı
<!-- /magaza -->

Seçenek B (arama için "yapay zeka" sözcüğüyle; yalnız bu alanda, görünmez):

<!-- magaza:ios-anahtar-b -->
yapay zeka,lgs,yks,tyt,ayt,kpss,ders notu,sınav,soru çöz,özel ders,podcast,çalışma planı
<!-- /magaza -->

## 5. Yenilikler (1.0)

<!-- magaza:yenilikler -->
İlk dersi kayıt olmadan dene. Bilge ile konuş, notlarından çalış ve kaldığın adıma geri dön.
<!-- /magaza -->

## 6. Satış açılışı için iç kontrol metni

Bu alan genel mağaza açıklamasına eklenmez. Fiyatlar Türkiye için plan değerleridir. Satış açıldığında ilgili mağazadaki ürün ve fiyat doğrulanır.

<!-- magaza:abonelik -->
Doğrulanmış ve uygun hesaplara bir kez 25 Kredi Hediye.
Go (sinav_haftasi) 7 gün geçerli tek seferlik bir alımdır. 349 TL karşılığında 350 Paket Kredisi sağlar. Otomatik yenilenmez.
Pro (plus_monthly) aylık 599 TL karşılığında 600 Paket Kredisi sağlar. Mağaza uygunluk bildirirse 3 gün ücretsiz deneme sunulur, deneme boyunca 60 Paket Kredisi verilir.
Elite (sigma_monthly) aylık 1.999 TL karşılığında 2.200 Paket Kredisi sağlar.
Pro ve Elite mağaza abonelikleri otomatik yenilenir. Yenilemeyi dönem veya deneme bitmeden en az 24 saat önce mağaza ayarlarından kapatabilirsin. Ödeme ekranındaki güncel mağaza fiyatı geçerlidir.
<!-- /magaza -->

## 7. Önizleme videosu (20–30 sn) çekim senaryosu

Ham çekimler: `node scripts/magaza-gorselleri.mjs --video` (her sahne ayrı `.webm`, `store-assets/video/`, depoya
girmez). Kurgu elle; ses yok ya da yalnız uygulamanın kendi sesi (App Store önizlemesi uygulamanın içinden çekilmiş
görüntü ister; ekranda olmayan bir şey gösterilmez). Yazılar kısa, görünür metin kuralları geçerli.

| Süre | Sahne (fikstür) | Ekrandaki yazı |
|---|---|---|
| 0–3 sn | Ana ekran: sınav şeridi ve hazırlık halkası (`/e2e/ana-ekran?mobil=1&hazirlik=1`) | Notundan çalışma yolu |
| 3–8 sn | Ders, Canlı Defter yazılırken (`/e2e/canli-defter`, "Derse başla") | Dersin kelime kelime yazılır |
| 8–12 sn | Test ve Eğitmene Sor (`/e2e/egitmene-sor`) | Takıldığın yerde öğretmenine sor |
| 12–16 sn | Sesli görüşme, Beta (`/e2e/sesli-gorusme?baslat=0`) | Konuşarak çalış (Beta) |
| 16–20 sn | Soru çöz: adım adım çözüm (`/e2e/ic-ekran?ekran=cozum`) | Fotoğrafını çek, adım adım çöz |
| 20–24 sn | Çalışma yolu (`/e2e/hazirlik-sekmeler`) | Gün gün yolun hazır |
| 24–27 sn | Podcast (`/e2e/podcast-oynatici?ekran=vitrin`) | Konunu dinle |
| 27–30 sn | Sınav sabahı kâğıdı (`/e2e/sinav-sabahi`) ve logo | Cortex Plus |

## 8. Görseller

`scripts/magaza-gorselleri.mjs`: sekiz kare (ana ekran, ders, test ve koç, sesli görüşme, soru çöz, çalışma yolu,
podcast, sınav sabahı kâğıdı), her biri tek cümlelik başlıkla, üç ölçüde (App Store 1320×2868 ve 1284×2778, Google
Play 1080×1920; JPEG, saydamlık yok) ve Google Play öne çıkan görseli 1024×500. Ölçüler mağazaların yardım
sayfalarından 11 Aralık 2026'da doğrulandı (betiğin başında kaynak). Çalıştırma betiğin başında.

