# Hukuki metinler ile gerçek davranışın uyumu (17 Aralık 2026)

17 Aralık'ta canlıya çıkan metinler (KVKK Aydınlatma Metni, Kullanım Koşulları, Çerez Politikası; sürüm `2026-12-17`)
kodla ve canlıdaki bayrak durumuyla tek tek karşılaştırıldı. **Bu belge yalnız rapordur:** metin, rıza kaydı ya da canlı
davranış değiştirilmedi. Hukuki görüş değildir; "hukuki değerlendirme" yazan satırlar bir hukukçuya sorulmalı.

Kaynaklar: metinler `src/lib/legal/kvkk-text.ts`, `terms-text.ts`, `cookie-text.ts`; canlı durum 17 Aralık akşamı salt
okunur sorgularla (yalnız sayım ve bayrak adı; satır içeriği okunmadı) ve canlı sayfalara istekle ölçüldü.

## Özet

| # | Önem | Uyumsuzluk | Bugün canlıda |
|---|---|---|---|
| 1 | **Yüksek** | Davet şeridi ve davet sayfası "ikinize 25 Kredi" diyor; bu ödülü veren kod yolu 3 Aralık'tan beri çağrılmıyor | Söz veriliyor, yerine gelmiyor. Düzeltme hazır: #872 (birleşmedi) |
| 2 | **Yüksek** | Koşullar telif bildirimi için `cortexplus.app/telif-bildirimi` adresini veriyor; sayfa `privacy_v2` kapalı olduğu için 404 | Metindeki adres açılmıyor |
| 3 | **Yüksek** | Aydınlatma metni "Ayarlar → Gizlilik ve yasal → Verilerimi indir" diyor; kart ve uç `privacy_v2` kapalıyken yok | Anlatılan yol ekranda yok (veri talebi Destek üzerinden yine yapılabiliyor) |
| 4 | Orta | "Kötüye kullanım, güvenlik ve üretim hatası kayıtları 180 gün sonra silinir": silme turu `privacy_v2` kapalıyken çalışmıyor | **Henüz ihlal yok**: en eski kayıt 88 günlük. İlk kayıt Mart 2027 ortasında 180 günü doldurur |
| 5 | Orta | "13 yaşından küçüksen hesabı kendin açamazsın": kayıt ekranı 13 yaşı sormuyor (`AGE_UNDER13_GATE` kapalı) | Kural yazılı, denetimi yok |
| 6 | Orta | "Mesajların ... otomatik içerik denetiminden geçer": ana sohbet ve yüklenen görseller denetleniyor; tahta, Eğitmene Sor, sözlü, kurulum sohbeti ve sesli öğretmen yalnız `moderation_v2` açıkken | Metin bütün mesajları söylüyor, denetim yüzeylerin bir kısmında |
| 7 | Orta | Gece yedeği (şifreli, 14 gün) GitHub'da duruyor; aydınlatma metninin alıcı listesinde GitHub ve yedekleme yok | Hukuki değerlendirme |
| 8 | Düşük | Cihaz tanımlayıcısı: `cp_did` çerezi giriş yapan herkese bırakılıyor ama özeti hiçbir yere yazılmıyor (tablo yok, bayraklar kapalı) | Metin "saklarız" diyor; bugün saklanmıyor. Çerez şimdilik işlevsiz |
| 9 | Düşük | Paket adları: Koşullar "Go, Pro, Elite" diyor (eski adları da anarak); arayüz `ui.v2.plan` kapalıyken eski adları gösteriyor | Metin iki adı da yazdığı için eşleşiyor; arayüz geride |
| 10 | Düşük | Davet verisi (davetlinin dersi, ödemesi): `referral_v2` kapalı, tablo yok | Metin anlatıyor, işlenmiyor |
| 11 | Bilgi | Ücretsiz günlük kredi: metin koşullu ("tanımlandığında"); `free_daily_credits` kapalı | Uyumlu |
| 12 | Bilgi | "Fiyat ve kredi değişikliği 7 gün önce duyurulur": kodda karşılığı yok, süreç taahhüdü | Değişiklik yapılırken elle uyulmalı |

## Madde madde

### A. 180 günlük silme

| Soru | Cevap |
|---|---|
| Metin | KVKK, "Ne kadar saklıyoruz": "Kötüye kullanım ve güvenlik olayı kayıtları ile içerik üretim hatası kayıtları 180 gün sonra silinir." |
| Kod | `src/lib/privacy/retention.ts` → `runRetentionSweep`: `abuse_events` ve `lesson_generation_failures` tablolarında 180 günden eski satırları siler. Günlük bakımın içinde çağrılır (`api/cron/subscription-renewal`) |
| Bayrak | `privacy_v2`: **kapalı** (satırı yok). Kapalıyken işlev hiçbir şey silmeden döner |
| Çalışıyor mu | Hayır. Canlıda `abuse_events` 542 satır, en eskisi 88 günlük; `lesson_generation_failures` 1.391 satır, en eskisi 62 günlük; 180 günü geçen **0** |
| Eksik | Silme turu devrede değil. Bugün ihlal yok; en eski kayıt ~19 Mart 2027'de 180 günü doldurur. O tarihten önce `privacy_v2` açılmalı ya da silme bayraktan ayrılmalı |

### B. Cihaz kimliği

| Soru | Cevap |
|---|---|
| Metin | KVKK: tarayıcıya rastgele tanımlayıcı (`cp_did`), mobilde telefonun kimliği; yalnız geri çevrilemez özeti saklanır; hesaba bağlı, hesap silinince bağ kalkar, bağı kalkmış özet en çok 2 yıl. Çerez Politikası: `cp_did`, "zorunlu", 400 gün |
| Kod | `src/lib/abuse/device-id.ts` (çerez, özet), `api/app/device` (mobil kimliğin özeti), `claim_device_reward` (göç 4), `sweepSensitiveRecords` (2 yıl) |
| Bayrak | Kuralı kullanan özellikler `free_daily_credits` ve `referral_v2`: ikisi de **kapalı**. `device_rewards` tablosu canlıda **yok** (göç uygulanmadı) |
| Çalışıyor mu | Kısmen. Çerez bırakılıyor: cüzdan okunurken ve kayıtta `requestDeviceHash({ issue: true })` bayraktan bağımsız çağrılıyor. Özet hiçbir tabloya yazılmıyor. 2 yıllık silme turu her gün çağrılıyor ama tablo olmadığı için bir şey yapmıyor |
| Eksik | Metin "saklarız" diyor, bugün saklanmıyor (metin davranışın önünde; kişi aleyhine değil). Çerez şu an işlevsiz olduğu hâlde bırakılıyor |
| Hukuki değerlendirme | Kötüye kullanımı önleme çerezinin rıza istemeyen "zorunlu" sınıfında sayılması; özellikle özellik kapalıyken bırakılması |

### C. Kriz denetimi ve özel nitelikli veri

| Soru | Cevap |
|---|---|
| Metin | Mesajlar ve görseller otomatik denetimden geçer; kendine zarar verme ya da hayati tehlike işaretinde yardım hattı gösterilir; işaret **yalnız ayrı açık rızayla** kaydedilir, 24 saat sonra kullanılmaz, en geç 2 gün içinde silinir, rıza geri alınınca hemen silinir (KVKK m.6). Koşullar: "kriz hizmeti değildir", 112 |
| Kod | Denetim: `src/lib/ai/moderation.ts`, ana sohbet (`api/ai/chat`) metni ve görseli her mesajda denetler. Kayıt: `recordAbuse` güvenlik işaretini yalnız `loadSafetyConsent` "verildi" dönerse yazar. Rıza: `src/lib/legal/safety-consent.ts`, `/api/consent/safety`, onay penceresinde işaretsiz gelen isteğe bağlı kutu, Ayarlar'da kart. Silme: `sweepSensitiveRecords` (24 saat; günlük turda, bayraktan bağımsız), geri almada anında |
| Bayrak | Rıza ve 24 saatlik silme bayraksız, **canlıda**. Öbür yüzeylerin denetimi `moderation_v2`: **kapalı** |
| Çalışıyor mu | Ana sohbette evet. Canlıda 1 açık rıza kaydı var (sürüm 2026-12-17); güvenlik işareti kaydı 0 (48 saatten eski 0) |
| Eksik | Tahta, Eğitmene Sor, Anlatarak Öğren, sözlü, kurulum sohbeti ve sesli öğretmenin kriz satırı `moderation_v2` kapalıyken eski hâlinde: bu yüzeylerde metnin söylediği denetim yok |
| Hukuki değerlendirme | 18 yaş altı öğrencinin kendi verdiği açık rızanın geçerliliği (veli rızası gerekir mi); rıza metninin yeterliliği |

### D. Öbür maddeler

| Konu | Metin | Kod ve bayrak | Bugün |
|---|---|---|---|
| Telif bildirimi | Koşullar: `cortexplus.app/telif-bildirimi` | Sayfa ve uç `privacy_v2` arkasında | 404 (canlıda istekle ölçüldü) |
| Verilerimi indir | KVKK: Ayarlar'da tek dosya | `api/privacy/export`, kart `privacy_v2` arkasında | Kart görünmüyor, uç 404 |
| 13 yaş | KVKK: 13 altı kendi açamaz | `ageProblem` sunucuda reddeder, ama seçenek yalnız `AGE_UNDER13_GATE=on` iken sorulur | Canlıda kapalı (`ageUnder13Gate: false`) |
| Davet ödülü | Koşullar: "miktar ve koşullar davet sayfasında yazar" | Yeni davet `referral_v2` (kapalı); eski ödül işlevi artık çağrılmıyor | Davet sayfası ve şerit eski sözü gösteriyor (#872 düzeltir) |
| Paket adları | Go, Pro, Elite (eski adlarıyla) | `ui.v2.plan` kapalı | Arayüz Sınav Haftası, Plus, Sigma diyor |
| Hesap silme | Hemen başlar, yarım kalan her gün yeniden denenir | `purgeUserData`, günlük tur | Çalışıyor; bekleyen silme talebi 0 |
| Yurt dışı aktarım | Standart sözleşme bildirilene kadar iddia edilmez | `CROSS_BORDER_SCC_NOTIFIED = false` | Uyumlu (metin iddia etmiyor) |
| Onay kayıtları | Hangi metnin ne zaman onaylandığı saklanır | `consent_records` | Çalışıyor; 2026-12-17 sürümünü şimdiye kadar 2 hesap onayladı, ötekiler ilk girişte onaylayacak |

## Önerilen adımlar (hiçbiri yapılmadı; her biri onay ister)

1. **#872'yi birleştir**: yerine gelmeyen davet sözü ekrandan kalkar.
2. **`privacy_v2` kararı**: açılırsa telif sayfası, "Verilerimi indir" ve 180 günlük silme birlikte devreye girer (göç
   gerektirmez). Açılmayacaksa metnin bu üç cümlesi bir sonraki sürümde düzeltilmeli.
3. **`AGE_UNDER13_GATE`**: açılırsa kayıt ekranı 13 yaşı sorar ve metinle uyuşur.
4. **`moderation_v2`**: açılırsa denetim metnin söylediği bütün yüzeylere yayılır.
5. **Yedek ve GitHub**: alıcı listesine eklenmesi ya da yedeğin başka yere alınması (#837) hukukçuyla değerlendirilmeli.
6. **`cp_did`**: özellik kapalıyken çerezi bırakmamak küçük bir kod değişikliği; ayrı PR.

## Kabul ölçütleri ve kanıt

- [x] Üç ana madde (180 gün, cihaz kimliği, kriz denetimi) için metin, kod, bayrak, çalışma durumu ve eksik yazılı.
- [x] Her "bugün canlıda" cümlesi ölçüme dayanıyor: bayrak listesi, kayıt yaşları ve sayıları salt okunur sorguyla;
      `/telif-bildirimi` 404 ve `ageUnder13Gate: false` canlı isteğiyle.
- [x] Metin, rıza kaydı ve canlı davranış değiştirilmedi.
- [ ] Hukuki değerlendirme isteyen dört konu (çerez sınıfı, küçüğün açık rızası, GitHub'daki yedek, koşucuda açılan
      veri) bir hukukçuya soruldu.

## Öncelik sırası (beş konu; hiçbiri uygulanmadı, her biri ürün sahibinin onayını bekler)

### 1. Telif bildirimi (öncelik 1: bugün kırık bağlantı)
- **Mevcut davranış:** `cortexplus.app/telif-bildirimi` 404; sayfa ve uç `privacy_v2` kapalıyken yok.
- **Hukuki metindeki ifade:** Kullanım Koşulları: hak sahibi bu adresten bildirebilir; haklı bulunan paylaşım kapatılır.
- **Teknik eksiklik:** kod yayında, bayrak kapalı. Göç gerekmez.
- **Önerilen çözüm:** `privacy_v2`'yi açmak (üçü birden gelir) ya da yalnız bu sayfayı bayraktan ayırmak (küçük PR).
- **Gerekli hukukçu kararı:** bildirimin içeriği ve cevap süresi 5651 sayılı Kanun'daki uyar-kaldır usulüne yeterli mi.

### 2. Veri indirme (öncelik 2: metin olmayan bir ekranı tarif ediyor)
- **Mevcut davranış:** Ayarlar'da "Verilerimi indir" kartı görünmüyor, uç 404. Talep Destek üzerinden elle karşılanabiliyor.
- **Hukuki metindeki ifade:** KVKK metni: Ayarlar → Gizlilik ve yasal → «Verilerimi indir» ile tek dosya.
- **Teknik eksiklik:** kod yayında, `privacy_v2` kapalı.
- **Önerilen çözüm:** bayrağı açmadan önce gerçek bir hesapla dosyanın içeriğini gözle doğrulamak; sonra açmak.
- **Gerekli hukukçu kararı:** dosyanın kapsamı KVKK m.11 erişim hakkı için yeterli mi (hangi kayıtlar dışarıda).

### 3. 13 yaş kontrolü (öncelik 3: çocuk verisi)
- **Mevcut davranış:** kayıtta yaş beyanı iki seçenekli (18 üstü / 18 altı + veli izni kutusu). 13 altı seçeneği
  sorulmuyor; sunucu 13 altı beyanını reddediyor ama arayüz bu beyanı hiç göndermiyor.
- **Hukuki metindeki ifade:** "13 yaşından küçüksen hesabı kendin açamazsın; velin kendi bilgileriyle açar."
- **Teknik eksiklik:** `AGE_UNDER13_GATE` ortam anahtarı kapalı. Açılınca üçüncü seçenek görünür. Mevcut hesaplara
  dokunmaz.
- **Önerilen çözüm:** anahtarı açmak (Vercel ortam değişkeni; yayın gerektirir). 5–7. sınıf öğrencileri etkilenir:
  mağaza yaş derecelendirmesiyle (13+) birlikte karar verilmeli.
- **Gerekli hukukçu kararı:** beyana dayalı yaş kontrolü yeterli mi; veli izninin kutuyla alınması geçerli mi; 13 yaş
  eşiğinin dayanağı.

### 4. Denetim kapsamı (öncelik 4: metin fazlasını söylüyor, güvenlik etkisi var)
- **Mevcut davranış:** ana öğretmen sohbeti ve yüklenen görseller denetleniyor. Tahta, Eğitmene Sor, Anlatarak Öğren,
  sözlü, kurulum sohbeti denetlenmiyor; sesli öğretmende eski kriz satırı var.
- **Hukuki metindeki ifade:** "Mesajların ve yüklediğin görseller otomatik içerik denetiminden geçer."
- **Teknik eksiklik:** `moderation_v2` kapalı. Göç gerekmez. Açılınca her yüzeyde ek bir denetim çağrısı (gecikme ve
  küçük maliyet).
- **Önerilen çözüm:** önce yalnız kurucu hesabında pilot (bayrağın kişi listesi), yanlış alarm oranına bakmak, sonra açmak.
- **Gerekli hukukçu kararı:** kriz işaretinde yalnız yardım hattı göstermek yeterli mi; 18 altı öğrencide veliye bildirim
  yükümlülüğü var mı.

### 5. 180 günlük silme (öncelik 5: bugün ihlal yok, takvimli)
- **Mevcut davranış:** silme turu çalışmıyor. En eski kayıt 88 günlük; ilk kayıt 19 Mart 2027 civarında 180 günü doldurur.
- **Hukuki metindeki ifade:** kötüye kullanım, güvenlik ve üretim hatası kayıtları 180 gün sonra silinir.
- **Teknik eksiklik:** `runRetentionSweep` `privacy_v2` kapalıyken hiçbir şey yapmadan dönüyor.
- **Önerilen çözüm:** silme turunu bayraktan ayırmak (metnin sözü bayrağa bağlı olmamalı; küçük PR) ya da `privacy_v2`'yi
  Mart 2027'den önce açmak. Silme geri alınamaz: ilk çalıştırmadan önce kaç satır gideceği sayılmalı.
- **Gerekli hukukçu kararı:** 180 gün uygun mu (kötüye kullanım kanıtı için daha uzun saklama gerekçesi var mı).
