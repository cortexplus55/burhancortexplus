# Cihaz kontrol listesi (L-9B, 11 Aralık 2026)

Lansmandan önce gerçek telefonda, ekran ekran ve tuş tuş. Otomatik testler (birim, e2e, her-tuş taraması, CI'daki iOS ve
Android derlemesi) çizimi, sırayı ve dokunma alanını sınar; **izin pencereleri, kamera, mikrofon, titreşim, bildirim,
kilit ekranı, widget, mağaza satın alması ve sistem hareketleri yalnız cihazda** görülür. Bu liste onlar içindir.

Nasıl doldurulur: her satırı iki telefonda dene; çalışıyorsa ✓, çalışmıyorsa ✗ ve "Not" sütununa ne gördüğünü yaz.
Önerilen cihazlar: bir iPhone (iOS 17 ya da yenisi) ve bir Android (Android 12 ya da yenisi); mümkünse ikinci, eski ve
küçük ekranlı bir Android. Derleme: TestFlight ve Play kapalı test (ya da dahili test) sürümü; satın alma satırları
sandbox hesabıyla. Her satırın "beklenen"i kodun bugünkü kuralıdır (AGENTS.md'de ilgili bölüm).

## 1. Açılış ve ilk açılış akışı (12 adım)
İş emri "18 adım" diyor; akış 10 Aralık 2026'dan beri 12 adım (AGENTS.md "12 adım ve doğrulanınca başlayan ilk adım").

| # | Ekran ve tuş | Beklenen | iPhone | Android | Not |
|---|---|---|---|---|---|
| 1.1 | Soğuk açılış | Açılış ekranı ilk boyamaya kadar (en çok 4 sn), simsiyah boşluk yok | [ ] | [ ] | |
| 1.2 | Karşılama → "25 Kredi Hediye · Hemen Başla" | 600 ms içinde görünür, dokununca ad adımı | [ ] | [ ] | |
| 1.3 | Ad yaz | Klavye açılınca "Devam" görünür kalır; selam baloncuğu adı yazar | [ ] | [ ] | |
| 1.4 | Hedef, sınıf/sınav, sınav tarihi + dersler | Seçimler işaretlenir, geri düğmesi bir önceki adım | [ ] | [ ] | |
| 1.5 | Hocanın kuralı (demo) | Kart açılır, kurdele geçişi takılmadan | [ ] | [ ] | |
| 1.6 | Günlük süre kadranı | Parmakla döner, hafif titreşim | [ ] | [ ] | |
| 1.7 | "Kaydırarak kilitle" | Sona sürüklenince güçlü titreşim + kilit anı | [ ] | [ ] | |
| 1.8 | Çalışma saati şeridi | Sürüklenir; altındaki satır kurulacak hatırlatmayı doğru söyler | [ ] | [ ] | |
| 1.9 | Öğretmen seçimi (Aras / Bilge / Duru) + "Sesini dinle" | Ses yalnız dokununca çalar, kaydırınca durur | [ ] | [ ] | |
| 1.10 | İlk adım (Fotoğraf / Dosya / Hazır müfredat) | Yalnız seçim; hiçbir şey yüklenmez | [ ] | [ ] | |
| 1.11 | Plan hazırlanıyor → plan kartı | Halka ~6 sn, "Atla" çalışır; kart kaydırmadan sığar | [ ] | [ ] | |
| 1.12 | Android geri tuşu (akışta) | Bir önceki adım; ilk adımda çıkış sayfası | — | [ ] | |
| 1.13 | iPhone kenardan geri (akışta) | Akış katmanında geçmiş yok; sol üst geri düğmesi çalışır | [ ] | — | |
| 1.14 | Uygulamayı kapat, yeniden aç | Akış bir daha gösterilmez | [ ] | [ ] | |

## 2. Kayıt ve giriş
| # | Ekran ve tuş | Beklenen | iPhone | Android | Not |
|---|---|---|---|---|---|
| 2.1 | "Planını kaydet": yaş, KVKK ve Koşullar | Metin açılmadan kutu işaretlenmez; eksik satır kırmızı ve ekrana kayar | [ ] | [ ] | |
| 2.2 | Apple ile devam et (iPhone'da yerel sayfa; `MOBILE_APPLE_NATIVE=on` iken, kapalıyken güvenli pencere) | Face ID sayfası; vazgeçince sessizce geri; girişte ana ekran | [ ] | — | |
| 2.3 | Apple ile devam et (Android, tarayıcı) | Tarayıcı açılır, dönüşte oturum açık | — | [ ] | |
| 2.4 | Google ile devam et | Güvenli pencere/tarayıcı; dönüşte oturum; vazgeçince düğmeler 1,5 sn'de açılır | [ ] | [ ] | |
| 2.5 | E-posta ile kayıt (sayfanın içinde) | Zayıf şifre ve tek kullanımlık adres alanın altında; hesap açılınca ana ekran | [ ] | [ ] | |
| 2.6 | E-posta doğrulama bağlantısı (posta uygulamasından) | Doğrulanınca şerit kalkar | [ ] | [ ] | |
| 2.7 | **Hediye kredi** | Doğrulanınca ⚡ 25; bildirim bir kez | [ ] | [ ] | |
| 2.8 | Giriş: e-posta + şifre, "Şifremi unuttum" | Sayfanın içinde; sıfırlama e-postası gelir | [ ] | [ ] | |
| 2.9 | Klavye (kayıt ve giriş) | "Hesabımı aç" / "Giriş yap" klavyenin üstünde | [ ] | [ ] | |

## 3. İlk kurulum ve ilk ders
| # | Ekran ve tuş | Beklenen | iPhone | Android | Not |
|---|---|---|---|---|---|
| 3.1 | İlk adım "Fotoğraf" (doğrulanınca) | Kamera bir kez kendiliğinden açılır; sayfa tepsisinde sırala/sil | [ ] | [ ] | |
| 3.2 | "Dosya" | Seçici tek dokunuşla; PDF/Word/sunu kabul | [ ] | [ ] | |
| 3.3 | "Hazır müfredat" | Kurulum dolu açılır | [ ] | [ ] | |
| 3.4 | Kamera izni reddi | Açıklama ve tekrar deneme yolu; uygulama donmaz | [ ] | [ ] | |
| 3.5 | Bulanık fotoğraf uyarısı | "Yeniden çek / Yine de kullan" | [ ] | [ ] | |
| 3.6 | Plan → yol | Tek dokunuşla yol açılır | [ ] | [ ] | |
| 3.7 | **İlk dersin anında açılması** | Önden hazırlanan ders bekletmeden açılır; değilse bekleme ekranı | [ ] | [ ] | |
| 3.8 | Canlı Defter: hız, "Hepsini göster", Gece/Defter | Kelime kelime yazım; kalem görünür; düğmeler 44 px | [ ] | [ ] | |
| 3.9 | **Bekleme ekranı** (yeni içerik üretilirken) | Süre tahmini, aşama satırı, tekrar soruları; içerik gelince kalkar | [ ] | [ ] | |

## 4. Etkinlikler
| # | Ekran ve tuş | Beklenen | iPhone | Android | Not |
|---|---|---|---|---|---|
| 4.1 | **Test**: şık seç, "Kontrol et" | Dokunulan şık kilitlenir ve renklenir; ses + titreşim | [ ] | [ ] | |
| 4.2 | Test: "Eğitmene Sor" | Alttan sayfa; Esc/aşağı kaydır/geri tuşu kapatır | [ ] | [ ] | |
| 4.3 | Test: "İki şık arasında kaldım" | Fark cümlesi, cevap söylenmez | [ ] | [ ] | |
| 4.4 | **Kart**: dokun, çevir, Bildim/Zorlandım | 3B dönüş, ses | [ ] | [ ] | |
| 4.5 | **Doğru/Yanlış** | Tek dokunuş; yanlışta "Doğrusu" | [ ] | [ ] | |
| 4.6 | Sonuç ekranı: "+N yıldız", seviye kutlaması | Sayaç, kısa ton; kutlama 2,8 sn | [ ] | [ ] | |
| 4.7 | Soru çöz: fotoğraf çek, kırp | Kırpma çerçevesi, çözüm kalemle yazılır | [ ] | [ ] | |
| 4.8 | Yazılı deneme, "Kâğıtta çöz" | Yazdır, fotoğraflar küçültülür | [ ] | [ ] | |

## 5. Sesli görüşme (Beta)
| # | Ekran ve tuş | Beklenen | iPhone | Android | Not |
|---|---|---|---|---|---|
| 5.1 | "Konuş" (ilk kez) + mikrofon izni **reddi** | 0 Kredi; açıklama ve ayarlara yol; uygulama donmaz | [ ] | [ ] | |
| 5.2 | İzin ver → tam ekran | Dinliyor halkası mikrofon düzeyiyle oynar | [ ] | [ ] | |
| 5.3 | **Hediye 2 dakika** | Üstte "HEDİYE · 1:59"; kredi düşmez; süre dolunca temiz biter, "Devam et · dakikası 15 Kredi" | [ ] | [ ] | |
| 5.4 | **Araya girme** (öğretmen konuşurken konuş) | Öğretmen durur, seni dinler; yankı yanlış kesmez | [ ] | [ ] | |
| 5.5 | **Halkaya dokunma** | Sözü o anda keser, titreşim | [ ] | [ ] | |
| 5.6 | Çipler, "Yazı", "Fotoğraf" | Öğrencinin sözü olarak gider | [ ] | [ ] | |
| 5.7 | **Küçültme** (aşağı ok) ve "Tam ekrana dön" | Görüşme sürer | [ ] | [ ] | |
| 5.8 | **Arka plan** (ana ekrana çık, kilitle) | Ne olduğunu yaz: ses sürüyor mu, dönünce görüşme yerinde mi | [ ] | [ ] | |
| 5.9 | Bitir | Konuşma sohbete kaydedilir; özet ve kısayollar | [ ] | [ ] | |
| 5.10 | Kulaklık / Bluetooth | Ses doğru çıkıştan | [ ] | [ ] | |

## 6. Ses: sesli oku ve podcast (yeni ses modeli)
| # | Ekran ve tuş | Beklenen | iPhone | Android | Not |
|---|---|---|---|---|---|
| 6.1 | Öğretmen yanıtında 🔊 "Sesli oku" | Seçili öğretmenin sesiyle, formül Türkçe okunur | [ ] | [ ] | |
| 6.2 | "Sesli yanıt" anahtarı | Yeni yanıt kendiliğinden okunur, tek dokunuşla susar | [ ] | [ ] | |
| 6.3 | Podcast üret ve dinle | İki ses, kelime vurgusu, hız ve ±15 sn | [ ] | [ ] | |
| 6.4 | Sınav Radyosu: kilit ekranı denetimleri | Oynat/duraklat/sonraki kilit ekranından; Android'de bildirim | [ ] | [ ] | |
| 6.5 | Eski podcast (önceki model) | Ücretsiz çalar | [ ] | [ ] | |

## 7. Bildirim ve hatırlatma
| # | Ekran ve tuş | Beklenen | iPhone | Android | Not |
|---|---|---|---|---|---|
| 7.1 | **Bildirim izni** (bağlamda: ilk video/podcast) | Bir kez sorulur; "Şimdi değil" ve geri tuşu kapatır | [ ] | [ ] | |
| 7.2 | **Deneme bildirimi** (Kurucu Kokpiti → "Kendime deneme bildirimi gönder") | Telefona gelir; sağlayıcının cevabı kokpitte | [ ] | [ ] | |
| 7.3 | Bildirime dokun | İlgili sayfa açılır | [ ] | [ ] | |
| 7.4 | **Yerel hatırlatma** (çalışma saati) | Saatinde gelir; gece 22:00–08:00 gelmez | [ ] | [ ] | |
| 7.5 | Ders programı fotoğrafı → "Kaydet" | Kontrol ekranı; kayıt ancak onayla | [ ] | [ ] | |
| 7.6 | Ders akşamı hatırlatması ("Yarın {ders} dersin var") | Önceki akşam, çalışma saatinde | [ ] | [ ] | |
| 7.7 | Özel hatırlatıcı (en çok 10) | İzin dokunuşla; seçilen günlerde gelir | [ ] | [ ] | |

## 8. Telefona özgü
| # | Ekran ve tuş | Beklenen | iPhone | Android | Not |
|---|---|---|---|---|---|
| 8.1 | **Uygulama kilidi** (Ayarlar → Giriş ve güvenlik) | Soğuk açılışta ve 60 sn'den uzun arka plandan sonra Face ID / parmak izi; "Çıkış yap" her zaman açık | [ ] | [ ] | |
| 8.2 | **Android geri tuşu** | Geçmişte geri; kökte "Çıkmak için tekrar bas" | — | [ ] | |
| 8.3 | **iPhone kenardan geri** | Geçmişte geri; geçmiş boşsa hiçbir şey | [ ] | — | |
| 8.4 | **Klavye** (sohbet, kayıt, eğitmen) | Yazma alanı ve ana düğme klavyenin üstünde; alt çubuk gizli | [ ] | [ ] | |
| 8.5 | **Widget** ekle (küçük ve orta) | Galeride görünür; sınava kalan gün, seri, sıradaki adım | [ ] | [ ] | |
| 8.6 | Widget: etkinlik bitir | Widget güncellenir | [ ] | [ ] | |
| 8.7 | Widget: dokun | O hazırlık açılır | [ ] | [ ] | |
| 8.8 | Widget: çıkış yap | Widget "Cortex Plus'ı aç" der | [ ] | [ ] | |
| 8.9 | **Paylaşım kartı** (seri penceresi / sonuç / profil) | Önizleme, "Adımı göster" (18+), telefonun paylaşım ekranı; PNG doğru | [ ] | [ ] | |
| 8.10 | Paylaşılan karttaki QR | Okutunca kayda davet kodu taşınır | [ ] | [ ] | |
| 8.11 | **Çevrimdışı ekranı**: uçak modunda soğuk açılış | Açılış ekranı en çok 4 sn; "Bağlantı koptu — tekrar dene" sayfası (`offline.html`); ağ gelince "Tekrar dene" uygulamayı açar | [ ] | [ ] | |
| 8.12 | Uygulama açıkken bağlantıyı kes | Üstte bağlantı çubuğu, içerik yerinde; "Tekrar dene"; ağ gelince çubuk kalkar | [ ] | [ ] | |
| 8.13 | **Zorunlu güncelleme ekranı** (`MOBILE_MIN_VERSION_*` geçici yükseltilir) | Kapatılamayan ekran, mağaza bağlantısı; sonra eski değere döndürülür | [ ] | [ ] | |
| 8.14 | Bakım ekranı (`MOBILE_MAINTENANCE_MODE=on` geçici) | "Kısa bir bakım" + "Tekrar dene" | [ ] | [ ] | |
| 8.15 | Döndürme, büyük yazı boyutu | Dikey kilit; büyük yazıda taşma yok | [ ] | [ ] | |
| 8.16 | **Sor çubuğu** (ana ekran, Sınavlar, hazırlık, Stüdyo, Kütüphane): aşağı kaydır, yukarı kaydır, yuvarlağa dokun | Aşağıda yuvarlağa iner, alt çubuğun soluna oturur, takılmadan (eski ve ucuz bir Android'de de bak); yukarıda açılır; yuvarlak yazılı sohbeti açar, hafif titreşim; mikrofon her sekmede sesli görüşmeyi açar ve öğretmenin ilk sesi gelir (iPhone'da da); klavye açıkken kıpırdamaz | [ ] | [ ] | |

## 9. Satın alma (sandbox)
Satırların tamamı `MOBIL-MAGAZA-TESLIMAT.md`'deki sandbox listesindedir; o liste cihazda yeşil olmadan
`MOBILE_STORE_BILLING=on` yapılmaz. Burada yalnız özet:

| # | Ekran ve tuş | Beklenen | iPhone | Android | Not |
|---|---|---|---|---|---|
| 9.1 | Abonelik ekranı (Profil → Abonelik) | Fiyat, dönem, 3 günlük deneme (Plus), otomatik yenileme ve 24 saat kuralı | [ ] | [ ] | |
| 9.2 | Plus (deneme) satın al | Plan açılır, deneme kredisi yazılır | [ ] | [ ] | |
| 9.3 | Sınav Haftası / Sigma / Ek Kredi | Paket ya da Ek Kredi yazılır | [ ] | [ ] | |
| 9.4 | "Satın Alımları Geri Yükle" | Plan sunucudan okunur | [ ] | [ ] | |
| 9.5 | İade ve yenilemeyi kapatma (sandbox) | Kredi geri alınır / dönem sonu | [ ] | [ ] | |

## 10. Hesap
| # | Ekran ve tuş | Beklenen | iPhone | Android | Not |
|---|---|---|---|---|---|
| 10.1 | **Hesap silme** (Ayarlar → Hesabı sil) | Onay penceresi; mağaza aboneliği uyarısı; silinince çıkış | [ ] | [ ] | |
| 10.2 | Apple ile açılmış hesabı silme | Apple yetkisi de iptal (Ayarlar → Apple ID'de uygulama kalkar) | [ ] | — | |
| 10.3 | Çıkış yap | Widget, yerel hatırlatmalar ve bildirim anahtarı temizlenir | [ ] | [ ] | |

## Her-tuş taraması (11 Aralık 2026, L-9B)

L-9A'nın otomatik taraması lansman paketinin bütün yeni ekranlarıyla (L-2 deneme, L-3 paylaşım kartı, L-4 yorumlar,
L-5 ders programı, L-6 widget eşitlemesi, L-7 vitrin ekranları) yeniden koştu: **85 örnek ekran × 4 kip** (uygulama
kimliğiyle ve kimliksiz, 390×844 ve 360×800) **+ bağlantı taraması = 341 test, hepsi geçti** (yerel üretim derlemesi,
14,1 dk). Her yeni örnek ekran listede (`tests/e2e/her-tus-pages.ts`; eksik ekranı `her-tus-liste.test.ts` yakalar).
Tarama tuşun bir şey yaptığını, 44 px dokunma alanını, taşmayı ve konsol hatasını ölçer; telefonun izin penceresi,
titreşimi ve sistem hareketleri yukarıdaki satırlarda.

## Son durum (11 Aralık 2026, lansman paketi sonu)

Lansman paketinin (L-0 … L-9B) bıraktığı her açık iş tek tabloda. "Otomatik sınandı": CI'da ya da betikle her seferinde
ölçülüyor. "Cihazda sınanacak": yukarıdaki satırlar. "Açık": kod dışında, kurucunun ya da bir kararın elinde.

| Konu | Durum | Nerede / ne yapılır |
|---|---|---|
| Birim testleri (999 dosya) | Otomatik sınandı | Her PR'da CI `test` |
| Uçtan uca testler ve her-tuş taraması (bütün örnek ekranlar, 360×800 ve 390×844, uygulama kimliğiyle ve kimliksiz; dokunma ≥ 44 px, taşma, konsol hatası) | Otomatik sınandı | CI `e2e`, `her-tus`; yerelde tam tarama 341/341 (bölüm "Her-tuş taraması") |
| iOS simülatör ve Android derlemesi, widget uzantısı uygulamaya gömülü | Otomatik sınandı | CI `ios`, `android` (Mobil derleme) |
| TestFlight imzası (uzantı imzalı, App Group yetkisi) | Otomatik sınanır | `ios-testflight.yml`; ilk TestFlight yüklemesinde görülecek |
| Mağaza metinleri (uzunluk, yasak ifade, sayılar koddan) ve sekiz kare | Otomatik sınandı | `magaza-metinleri.test.ts`, `scripts/magaza-gorselleri.mjs` |
| Açılış kapısı: mobil ayar, hukuki sürüm, ses modeli, şema | Otomatik sınandı, canlıda yeşil | `scripts/acilis-kapisi.mjs` |
| İzin pencereleri, kamera, mikrofon, titreşim, kilit ekranı, arka plan sesi | Cihazda sınanacak | Bölüm 1, 3, 5, 6, 8 |
| Anlık bildirim (APNs, FCM) ve yerel hatırlatmalar | Cihazda sınanacak | Bölüm 7 |
| Widget (iOS ve Android) | Cihazda sınanacak | Bölüm 8.5–8.8 |
| Sor çubuğunun küçülme akıcılığı düşük seviye Android'de (masaüstü Chromium'da 6 kat CPU kısıtlamasıyla 59,5–60 kare/sn ölçüldü; ekran kartı kısıtlanmadı) | Cihazda sınanacak | Bölüm 8.16 |
| Apple ile yerel giriş, Google girişi | Cihazda sınanacak | Bölüm 2 |
| Mağaza satın alması (sandbox) | Cihazda sınanacak | Bölüm 9 ve `MOBIL-MAGAZA-TESLIMAT.md` |
| **Gece veritabanı yedeği hiç çalışmadı** | Açık | GitHub sırları `SUPABASE_DB_URL`, `BACKUP_PASSPHRASE`; iş bir kez elle (`docs/ops/veritabani-yedek.md`) |
| **Altı göç canlıda yok**: `20261210130000`, `20261210140000`, `20261211130000`, `20261211140000`, `20261211150000`, `20261211160000`; dört kayıt satırı eksik | Açık | SQL ekranında, `goc-kayitlari.md` kalıbıyla (`docs/ops/lansman-gunu.md` T-1) |
| Supabase Pro + hesaplama gücü, yük provası 50 ve 100 öğrenci | Açık | `docs/ops/lansman-gunu.md` T-3 |
| Resend ücretli plan, model sağlayıcısında otomatik yükleme ve bütçe, sızdırılmış şifre koruması | Açık | `docs/ops/lansman-gunu.md` T-3 |
| Play kapalı testi (12 kişi, 14 gün) ve üretim erişimi başvurusu | Açık | `KAPALI-TEST-12-KISI.md` |
| App Store Connect / Play Console: metinler, görseller, App Privacy, Data safety, yaş derecelendirmesi (tek kaynak: `MAGAZA-UYUMLULUK-KONTROL.md` #yas-derecesi), iOS anahtar kelime seçimi (A/B) | Açık (karar ürün sahibinde) | `MAGAZA-METINLERI.md`, `MAGAZA-UYUMLULUK-KONTROL.md` |
| RevenueCat, mağaza ürünleri, `MOBILE_STORE_BILLING=on` | Açık | `docs/ops/lansman-gunu.md` "Satın almayı açma sırası" |
| Apple Developer: App Group `group.app.cortexplus.mobile` (TestFlight imzası oluşturmazsa elle), Sign in with Apple | Açık | `MOBIL-MAGAZA-TESLIMAT.md`, `GIRIS-SAGLAYICILARI.md` |
| Test hesaplarının temizliği | Açık (SQL ürün sahibinde) | `docs/ops/lansman-gunu.md` T-3 |
| Eski ses modeli `gpt-4o-mini-tts` 6 Ocak 2027'de kapanıyor | Kodda geçildi | Vercel ortamında emekli ayar kalmadığı `/admin/sistem` → Ses modeli satırından görülür |
