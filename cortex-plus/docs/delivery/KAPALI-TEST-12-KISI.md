# Google Play kapalı testi: 12 kişi, 14 gün (L-8, 11 Aralık 2026)

Bu belge Play'de üretim erişimi almadan önceki zorunlu kapalı testin adımlarını anlatır. Kuralları Google Play'in
kendi sayfasından aldık: "Yeni kişisel geliştirici hesapları için uygulama test şartları" (Play Console Yardım,
makale 14151465; 11 Aralık 2026'da okundu). Kural değişirse önce o sayfaya bak, sonra bu belgeyi düzelt.

## 1. Kural (Google Play)

| Şart | Ayrıntı |
|---|---|
| Kimler için | 13 Kasım 2023'ten sonra açılmış **kişisel** geliştirici hesabı (bizimki) |
| Kapalı test | En az **12 test kullanıcısı**, başvuru gününden önceki **14 gün boyunca aralıksız** kapalı teste kayıtlı |
| Aralık sayılır mı | Testten çıkıp yeniden kaydolan kişinin 14 günü **baştan** sayılır |
| Başvuru | Play Console → Kontrol paneli → **Üretime başvur**. Üç bölüm: kapalı testin, uygulaman, üretime hazırlık |
| İnceleme | Google'a göre genelde 7 gün ya da daha kısa; kullanıcı sayısı 12'nin altındaysa ya da etkileşim azsa test sürdürülür |
| Giriş isteyen uygulama | İnceleme için çalışan bir hesap Play Console'da verilir (`scripts/seed-review-account.mjs`; uyumluluk belgesi bölüm 4) |

Bu yüzden **15–20 kişi** çağırıyoruz: birkaç kişi ayrılsa da 12'nin altına inmeyelim.

## 2. Testten önce (kurucu)

1. Play Console'da uygulama kurulumu tamam: mağaza girişi (`MAGAZA-METINLERI.md`), görseller
   (`scripts/magaza-gorselleri.mjs`), Data safety ve içerik derecelendirmesi (`MAGAZA-UYUMLULUK-KONTROL.md`),
   hedef kitle ve yaş derecesi `MAGAZA-UYUMLULUK-KONTROL.md` #yas-derecesi.
2. İmzalı `.aab` sürümü (Mobil derleme iş akışı ya da yerel imza) **Kapalı test** kanalına yüklenir. İsteğe bağlı:
   önce birkaç kişilik **Dahili test** (şartı yok, derleme saniyeler içinde gelir).
3. Test kullanıcıları listesi: e-posta listesi ya da bir Google Grubu. Ülke: Türkiye.
4. Uygulamada satın alma **kapalı** kalır (`MOBILE_STORE_BILLING` tanımlı değil). Test kullanıcıları Plus
   özelliklerini ortak beta koduyla dener (aşağıda).
5. **Ortak beta kodu:** `/admin/promosyonlar` → "Ortak beta kodu (sosyal medya)": kişi sayısı 20, süre 21 gün (14
   gün test + pay). Kod uygulamada **girilmez** (mağaza kuralı: uygulamada kod kutusu yok); test kullanıcısı aynı
   hesapla tarayıcıda `https://cortexplus.app/pay?kod=<KOD>` açar, Plus hesabına yazılır ve uygulamada da görünür.
   Kod hesap başına bir kez kullanılır.
6. Ölçüm hazır: Kurucu Kokpiti → ilk açılış hunisi (kimliksiz), `/admin/destek`, `/admin/etkinlik`.

## 3. Davet metni (WhatsApp ya da e-posta)

> Cortex Plus'ın Android uygulamasını yayından önce deniyoruz ve senin yardımına ihtiyacımız var.
> 1) Bu bağlantıdan teste katıl: <Play Console'daki katılım bağlantısı>
> 2) Uygulamayı Google Play'den yükle.
> 3) **14 gün boyunca uygulamayı silme ve testten çıkma.** (Google'ın şartı; çıkarsan süre baştan başlar.)
> 4) Her gün kısa bir görev göndereceğiz; 5 dakikanı alır.
> Plus özellikleri için kod: <KOD> (tarayıcıda https://cortexplus.app/pay?kod=<KOD>, uygulamadaki hesabınla).
> Sorun ya da fikir için uygulamada Profil → Yardım ve destek, ya da cortexplus@cortexplus.app.

Kimleri çağıralım: hedef kitleye benzeyenler (lise ve YKS öğrencisi, 8. sınıf ve velisi, üniversite öğrencisi,
KPSS adayı); farklı Android telefonlar (eski ve yeni, küçük ekran); en az iki kişi yavaş internetle.

## 4. 14 günlük görev listesi

Her gün tek görev; uygulamayı en az bir kez açmak yeter, görev isteğe bağlı ama özellikleri denemek başvurunun
"bütün özellikleri kullandılar mı" sorusunun cevabı olur.

| Gün | Görev | Ne denenir |
|---|---|---|
| 1 | Yükle, ilk açılışı baştan sona geç, kayıt ol (Google ya da e-posta), e-postanı doğrula | İlk açılış, kayıt, 25 Kredi hediye |
| 2 | Ders notunun fotoğrafını çek ya da PDF yükle, çalışma yolunu aç | Kurulum, yükleme, yol |
| 3 | İlk dersi oku (Canlı Defter), sonra konu testini çöz | Ders, test |
| 4 | Testte bir soruda "Eğitmene Sor"u ve "İki şık arasında kaldım"ı dene | Öğretmen, ipucu |
| 5 | Kartlar ve Doğru/Yanlış; günlük görevleri bitir | Kartlar, D/Y, yıldız |
| 6 | Bir sorunun fotoğrafını çek, Soru Çöz'de çözdür | Soru çözücü, kamera |
| 7 | Sesli öğretmenle (Beta) konuş; ilk 2 dakika hediye. Mikrofon iznini bir kez reddet, sonra ver | Sesli görüşme, izinler |
| 8 | Ders programının fotoğrafını yükle, haftalık planı ve hatırlatıcıları kur; bildirim iznini ver | Ders programı, bildirim |
| 9 | Beta koduyla Plus'ı aç; podcast dinle, Sınav Radyosu'nu kilit ekranından yönet | Podcast, radyo, arka plan sesi |
| 10 | Yazılı deneme çöz; incelemedeki kırmızı kalemi oku | Deneme, notlama |
| 11 | Ana ekrana Cortex Plus widget'ını ekle; bir etkinlik bitir, widget'ın güncellendiğine bak | Widget |
| 12 | Sonuç ekranından paylaşım kartını bir arkadaşına gönder | Paylaşım kartı |
| 13 | Uygulama kilidini aç (Ayarlar), Android geri tuşunu dene, uçak modunda uygulamayı aç | Kilit, geri tuşu, çevrimdışı ekranı |
| 14 | Haftalık anketi yanıtla; Profil → Yardım ve destek bölümünden genel izlenimini yaz. **Uygulamayı silme** (başvuru bitene kadar) | Geri bildirim |

## 5. Geri bildirim kanalları

| Kanal | Nerede okunur |
|---|---|
| Play'in gizli test geri bildirimi | Play Console → İzleyin ve geliştirin → Puanlar ve yorumlar → **Test geri bildirimleri** |
| Uygulamada Profil → Yardım ve destek → destek formu ("Teknik sorun" konusu) | `/admin/destek` |
| Öğretmen yanıtında "Bildir" | `/admin/destek` (`[Yapay zekâ yanıtı bildirimi]` öneki) |
| Testte "Soruda hata bildir" | Kurucu Kokpiti → Bildirimler |
| Haftalık anket | `/admin/anket` |
| E-posta | `cortexplus@cortexplus.app` |

## 6. Günlük takip (kurucu doldurur)

| Gün | Play'de kayıtlı test kullanıcısı | O gün uygulamayı açan (kokpit) | Gelen bildirim | Yapılan düzeltme (PR) |
|---|---|---|---|---|
| 1 | | | | |
| … | | | | |
| 14 | | | | |

12'nin altına inen gün olursa o gün yeni kişi çağır; yeni kişinin 14 günü kendi katıldığı günden sayılır.

## 7. Üretim erişimi başvurusu: taslak cevaplar

Köşeli parantezli yerler **test bitince gerçek sayılarla** doldurulur; tahmin ya da uydurma sayı yazılmaz.

### Bölüm 1: Kapalı testin hakkında
- **Test kullanıcısı bulmak ne kadar kolaydı:** [kolay / orta / zor: kurucu seçer]
- **Test kullanıcıları bütün özellikleri kullandı mı:** [Evet / Kısmen]. Kullanılan özellikler: kayıt ve ilk açılış,
  not ve fotoğraf yükleme, çalışma yolu, ders, konu testi, kartlar, doğru/yanlış, soru çözme, sesli öğretmen (Beta),
  ders programı ve hatırlatıcılar, podcast, yazılı deneme, widget, paylaşım kartı. [Kullanılmayanlar ve nedeni.]
  Uygulama içi satın alma test sırasında kapalıydı; ücretli özellikler ortak test koduyla denendi.
- **Kullanım üretimdeki beklenen davranışa benziyor mu:** [Evet / farklar]. [Ör. öğrenciler akşam saatlerinde
  ders + test sırasıyla çalıştı: kokpitteki ilk açılış hunisinden ve `/admin/etkinlik`ten.]
- **Geri bildirim özeti ve nasıl toplandı:** Play test geri bildirimi, uygulama içi destek formu, yanıt bildirimi,
  haftalık anket ve e-posta. [Gelen bildirim sayısı, en sık üç konu, her birinde ne yapıldı.]

### Bölüm 2: Uygulaman hakkında
- **Hedef kitle:** Türkiye'de okul sınavlarına, LGS'ye, YKS'ye, üniversite vize ve finallerine, KPSS ve benzeri
  sınavlara hazırlanan, 13 yaş ve üstü öğrenciler.
- **Değer teklifi:** Öğrencinin kendi ders notunu (PDF, fotoğraf, slayt) ya da resmî müfredatı gün gün çalışma
  yoluna çevirir; ders, konu testi, kartlar, doğru/yanlış, soru çözme ve sesli öğretmenle notuna sadık kalarak
  çalıştırır. Mağaza açıklaması: `MAGAZA-METINLERI.md`.
- **İlk yıl tahmini yükleme aralığı:** [kurucu seçer]

### Bölüm 3: Üretime hazırlık
- **Testten sonra yapılan değişiklikler:** [Test sırasında birleşen düzeltme PR'larının listesi, birer cümle.]
- **Hazır olduğumuzu nasıl belirledik:** `scripts/acilis-kapisi.mjs --db` yeşil; yük testi (`lansman-gunu.md`)
  geçti; cihaz kontrol listesi (`CIHAZ-KONTROL-LISTESI.md`) Android sütunu işaretli; Play Console → Android
  vitals'ta [çökme ve ANR oranı]; açık kritik destek bildirimi yok.

## 8. Başvurudan sonra

- İnceleme sonucu hesap sahibine e-postayla gelir. Ret ya da "teste devam" gelirse kapalı test sürer; gerekçe bu
  belgenin 6. bölümüne yazılır.
- Onaydan sonra üretim sürümü: `docs/ops/lansman-gunu.md`. Satın alma ancak sandbox satırları cihazda yeşilken
  açılır (`MOBIL-MAGAZA-TESLIMAT.md`).
