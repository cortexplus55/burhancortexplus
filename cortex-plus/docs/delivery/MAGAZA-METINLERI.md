# Mağaza metinleri — 11 Aralık 2026 (L-7)

App Store Connect ve Google Play Console'a girilecek metinler. **Her söz bugün çalışan bir özellikten**; kredi, fiyat ve
süre dışında sayı yok; yorum, puan, kullanıcı sayısı ve başka uygulama adı yok. Görünür metinde "yapay zekâ" ve "AI"
geçmez; yalnız iOS anahtar kelime alanı için iki seçenek var (bölüm 4), karar ürün sahibinde. Sesli öğretmen her
yerde **Beta** diye anılır. Fiyatlar `plans` tablosuyla ve `PLAN_CREDIT_GRANTS` ile aynı; değişirse bu belge de değişir.
Bekçi: `tests/unit/magaza-metinleri.test.ts` (yasak ifadeler, uzunluk sınırları, fiyat ve kredi eşleşmesi).

Sınırlar (mağazaların kendi alan sınırları): App Store ad 30, alt başlık 30, tanıtım metni 170, açıklama 4.000,
anahtar kelimeler 100 karakter; Google Play başlık 30, kısa açıklama 80, tam açıklama 4.000 karakter.

## 1. Ad ve alt başlık

<!-- magaza:ios-ad -->
Cortex Plus
<!-- /magaza -->

<!-- magaza:ios-alt-baslik -->
Notundan kişisel çalışma yolu
<!-- /magaza -->

<!-- magaza:play-baslik -->
Cortex Plus: Sınav Hazırlığı
<!-- /magaza -->

## 2. Kısa metinler

<!-- magaza:ios-tanitim -->
Notunu yükle, sınav tarihini seç: dersin, testin, kartların ve günlük çalışma yolun hazır. Takıldığın yerde öğretmenine sor.
<!-- /magaza -->

<!-- magaza:play-kisa -->
Notunu yükle; ders, test, kart ve günlük çalışma yolun hazır olsun.
<!-- /magaza -->

## 3. Tam açıklama (iki mağazada aynı)

<!-- magaza:aciklama -->
Cortex Plus, kendi ders notundan ya da resmî müfredattan sana özel bir çalışma yolu kurar. PDF, slayt, Word belgesi ya da defterinin fotoğrafını yükle, sınav tarihini seç; dersler, konu testleri, kartlar ve günlük plan notuna sadık kalarak hazırlanır.

NASIL ÇALIŞIR
• Notunu yükle ya da hazır müfredattan başla.
• Sınav tarihini ve günlük çalışma süreni seç.
• Yolundaki sıradaki adımı aç: ders, test, kart, doğru/yanlış.
• Yanlışların Yanlışlar Defteri'ne düşer, tekrar günü gelince yeniden sorulur.

DERS
• Canlı Defter: anlatım kelime kelime yazılır, kilit bilgi fosforlu kalemle işaretlenir.
• Formül kartı, sınav tuzağı ve hafıza çivisi kutuları.
• Anlamadığın adımda "Farklı anlat".

TEST VE KOÇ
• Konu testinde her şıkkın neden doğru ya da yanlış olduğu ayrı anlatılır.
• "İki şık arasında kaldım": cevabı söylemeden iki şıkkın farkını hatırlatır.
• Eğitmene Sor: soruya özel sohbet, ipucu ve örnekle.

SORU ÇÖZ
• Sorunun fotoğrafını çek; çözüm adım adım gelir.
• Kendi çözümünü yükle; hangi satırda hata yaptığını gösterir.

SESLİ ÖĞRETMEN (BETA)
• Öğretmeninle konuşarak çalış; söylediklerin ve tahtaya yazdıkları sohbete kaydedilir.
• İlk sesli görüşmende 2 dakika hediye (doğrulanmış hesapta bir kez).

DİNLE VE TEKRAR ET
• Konunu iki sesli podcast olarak dinle.
• Sınav Radyosu: hazır podcast'lerin arka arkaya çalar, kilit ekranından yönetilir.
• Sınav Sabahı Kâğıdı: formüller, sınav tuzakları ve yanıldığın noktalar tek sayfada.

PLAN VE HATIRLATMA
• Takvimim: ders programının fotoğrafını çek ya da elle gir; ders bir hazırlığınla eşleşirse önceki akşam hatırlatılır.
• Kendi hatırlatıcılarını kur.
• Ana ekran widget'ı: sınavına kalan gün, serin ve sıradaki adımın.

KİMLER İÇİN
LGS, YKS (TYT ve AYT), KPSS, ALES, DGS, YDS, TUS ve DUS'a hazırlanan; lise yazılısına ya da üniversitede vize ve finale çalışan öğrenciler.

KREDİ VE PAKETLER
• E-postanı doğrulayınca 25 Kredi Hediye.
• Her özellik kredinle açık; hiçbir özellik pakete kilitli değil. Ne kaç kredi tutar uygulamada yazar.
• Sınav Haftası: 7 gün, 350 Paket Kredisi.
• Plus: aylık, 600 Paket Kredisi.
• Sigma: aylık, 2.200 Paket Kredisi.
• Ek Kredi süresizdir; Paket Kredisi dönem sonunda yenilenir.

ABONELİK
Abonelikler otomatik yenilenir; dönem bitmeden en az 24 saat önce mağaza ayarlarından kapatılmazsa ücret mağaza hesabından alınır. Plus aylıkta ilk kez abone olana 3 gün ücretsiz deneme; deneme bitmeden kapatılırsa ücret alınmaz. Aboneliği mağaza ayarlarından yönetebilir ve kapatabilirsin.

Gizlilik Politikası: https://cortexplus.app/gizlilik
Kullanım Koşulları: https://cortexplus.app/kullanim-kosullari
<!-- /magaza -->

## 4. iOS anahtar kelimeler (100 karakter; karar ürün sahibinde)

Seçenek A (görünür metinle aynı dil, "yapay zekâ" yok):

<!-- magaza:ios-anahtar-a -->
lgs,yks,tyt,ayt,kpss,ders notu,sınav,test,soru çöz,özel ders,podcast,flashcard,çalışma planı
<!-- /magaza -->

Seçenek B (arama için "yapay zeka" sözcüğüyle; yalnız bu alanda, görünmez):

<!-- magaza:ios-anahtar-b -->
yapay zeka,lgs,yks,tyt,ayt,kpss,ders notu,sınav,soru çöz,özel ders,podcast,çalışma planı
<!-- /magaza -->

## 5. Yenilikler (1.0)

<!-- magaza:yenilikler -->
İlk sürüm. Notundan çalışma yolu, Canlı Defter dersleri, konu testleri ve kartlar, fotoğraftan soru çözümü, sesli öğretmen (Beta), Sınav Radyosu, ders programından hatırlatma ve ana ekran widget'ı.
<!-- /magaza -->

## 6. Abonelik ürünlerinin açıklaması (mağazadaki ürün adı ve açıklaması)

<!-- magaza:abonelik -->
Sınav Haftası (sinav_haftasi): 7 gün, 349 TL. Her dönem 350 Paket Kredisi. Otomatik yenilenir.
Plus (plus_monthly): aylık, 599 TL. Her dönem 600 Paket Kredisi. İlk kez başlatana 3 gün ücretsiz deneme; deneme boyunca 60 Paket Kredisi. Otomatik yenilenir.
Sigma (sigma_monthly): aylık, 1.999 TL. Her dönem 2.200 Paket Kredisi. Otomatik yenilenir.
Yenileme dönem bitmeden en az 24 saat önce mağaza ayarlarından kapatılabilir. Ödeme ve iade mağazanın kendi kurallarıyla.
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

