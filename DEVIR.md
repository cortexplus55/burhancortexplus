# Cortex Plus: proje devir belgesi

## Görsel kabul kuralı · 19 Aralık 2026

Burhan önceden açıkça onaylamadan yeni ekran dili, ayrı ders arayüzü veya alternatif tema eklenmez. Yeni öğrenme
davranışı mevcut rotalara ve onaylı bileşenlere bağlanır. Öğretmen yüzü, tahta, kartlar, gezinme, düğmeler,
tipografi, renkler ve yerleşim korunur. Referans, değişiklikler öncesindeki ana dal `1b7004196ab387bb660fe005e0de5dfbc12f40b4`
(#891, uygulama 0.1.0). Aynı koşullarda 360 ve 390 CSS pikselde gerçek öğrenci yolunu karşılaştırın. Eşi olmayan
adımı “en yakın ekran” olarak işaretleyin. Görsel farkları ve yeni referansları otomatik onaylamayın. Yeni referans
için Burhan’ın açık onayı gerekir. İşlev testi, görsel onay ve fiziksel cihaz kabulü ayrı değerlendirilir.


**Son güncelleme:** 20 Aralık 2026 (öğretmen, yazılı sohbet ve sesli ders denemesi) · **main:** `9d05e679`

**19 Aralık kapsamı** yalnız geliştirme, test ve inceleme. Birleştirme, canlı yayın, göç, gerçek veri, satın alma ve bayrak değişiklikleri için ayrı onay gerekir. Eski yayın kararları bu çalışmayı kapsamaz.

Bu belge işi devralan kişinin (ya da oturumun) ilk okuyacağı yerdir: proje ne durumda, ne bekliyor, neye onay gerekiyor.
Kuralların ve geçmiş kararların tamamı `AGENTS.md`'dedir; bu belge onun yerine geçmez, bugünkü durumu özetler.

> **Depo herkese açık.** Bu belgeye parola, anahtar, bağlantı adresi, kişi e-postası ya da canlı veritabanından satır
> yazılmaz. Bekçi test: `cortex-plus/tests/unit/devir-belgesi.test.ts`.

## 1. Proje ve mimari

Cortex Plus (cortexplus.app), öğrencinin ders notundan ya da hazır müfredattan kişisel çalışma yolu kuran bir öğrenme
uygulaması: ders, test, kartlar, doğru/yanlış, podcast, video, sözlü, yazılı deneme, öğretmen sohbeti, sesli öğretmen,
Yanlışlar Defteri, tekrar.

| Katman | Ne |
|---|---|
| Uygulama | Next.js (App Router), kök dizin `cortex-plus/` |
| Veritabanı ve kimlik | Supabase (Postgres 17, satır güvenliği, Auth, Storage). Son kayıt ücretsiz, güncel plan teyit bekliyor |
| Yayın | `main`'e push → GitHub Actions "Canlı yayın (Vercel)" → hazır derleme Vercel'e. CI kırmızıysa yayın çıkmaz |
| Model | OpenAI (metin, görsel, ses); model adları tek yerde: `src/lib/ai/model-retirement.ts` |
| Ödeme | Web: PayTR iFrame (otomatik yenileme yok). Mobil: mağaza + RevenueCat (satış anahtarı kapalı) |
| Mobil | Capacitor kabuğu canlı siteyi açar (`cortex-plus/android`, `cortex-plus/ios`) |
| Zamanlanmış işler | Vercel cron (4 adet; hazırlık işçisi dakikada bir) + GitHub Actions gece yedeği |
| Özellik bayrakları | `feature_flags` tablosu; yönetim: `/admin/feature-flags`. Yeni özellik kapalı bayrakla gelir |

Göçler `cortex-plus/supabase/migrations/` altında durur ve canlıya **yalnız SQL ekranından, ürün sahibinin onayıyla**
uygulanır (`supabase db push` kullanılmaz).

## 2. Açık PR'lar

| PR | Ne | Durum |
|---|---|---|
| #902 | #901 üstünde #900 öğretmeni ve #899 Canlı Defter ile ortak deneme | Taslaklar korunur. Gerçek cihaz, ses, görsel kabul ve yayın bekliyor |
| #900 | Ders ve sohbetlerde atlama, yardım ve kısmi yanıt | Taslak. Anlamsal değerlendirme varsayılan olarak kapalı |
| #901 | Sınavsız PDF dersinde puansız geri bildirim ve bağımsız tekrar | #896 üzerinde taslak. Yerel deneme komutu `node --conditions=react-server tests/local/student-route.mjs --upload --study-sheet`. Gerçek hizmet ve telefon kabulü bekliyor |
| #892 | Tarihsiz PDF girişi ve ilk pilot | `3c311cd` CI 50472289792 yeşil |
| #893 | Tarihli derste örnek, dinleme ve erken Enter | #892 üzerinde `56345de` CI 50477030690 yeşil |
| #894 | Tek ders, kaynak, tercih, tahta ve günlük uygulama | #893 üzerinde `340cd67` CI 50480888666 yeşil |
| #894 sonrası | Biyoloji sayfası, yardım sinyali, Stüdyo ve yayın denetimi | Ayrı inceleme. Pilot varsayılan olarak kapalı |
| #837 | Gece yedeğinin güvenliği (açık anahtarla şifreleme, özel kova) | **Birleşmez**: yedekleme mimarisi kararını bekliyor (Supabase Pro + Supabase ve GitHub dışında bağımsız depo önerildi). Şifreleme kısmı kalır, hedef değişir |
| #880 | A8 + U4: tahta çapaları (bayrak kapalı), 0,75 hız, şema yedeği | CI yeşil; **en son birleşir**: gerçek telefonda tahta testi bekliyor |
| #854–#861 | Bağımlılık güncellemeleri (otomatik) | Tek tek değerlendirilecek; büyük sürüm atlamaları ayrı iş |

**17 Aralık akşamı birleşenler** (ürün sahibinin "listeyi bitir ve canlıya al" kararıyla): canlı duman testi düzeltmesi
(#878), davet sözü (#872), soru çubuğu (#873), göç denetimi + yerel prova + göç sonrası doğrulama + dosya yedeği
(#874, #876, #877 tek birleştirme), kısa ilk deneyim (#870, bayrak kapalı), bu belge (#875).

## 3. Birleşenler (hepsi kapalı bayrakla ya da belge)

**18 Aralık:** #889 titanyum ana düğme (`ui.v2.titanyum`; ürün sahibinin seçimi "Fırçalanmış titanyum") · #879 M1 mağaza ödemesinden önce · #881 P9 Çalışma Stüdyosu (`ui.v2.studyoTek`) · #882 + #887 P10 cevap
şıkları (`ui.v2.sik`) · #883 P11 deneme sınavı ekranları (`ui.v2.deneme`) · #884 P12 sakin hareket (`ui.v2.sakin`) ·
#885 P13 ödeme ekranı (`ui.v2.odeme`) · #886 P14 tanıtım sayfaları (`ui.v2.tanitim`) · #888 K5 Ekspres mod
(`express_mode`). Tasarım işleri ürün sahibinin 18 Aralık uyarısından sonra tasarım sistemine göre yeniden geçildi
(yalnız token, ekranda tek marka düğmesi); sakin kipte logo değişmez (ürün sahibinin kararı).

**17 Aralık:**

#849 G4 mağaza paketi · #850 G6 model adları · #851 G7 + hukuki metinler (2026-12-17 sürümü, canlıda) · #852 K3 davet v2 ·
#853 G9 güvenlik temizliği · #862 P5 öğretmenin yüzü · #863 A5 önden üretim · #864 P6 Sınavlar listesi · #865 A6 tek
hazırlık puanı · #866 P7 sonuç ekranı · #867 P8 paket adları · #868 A7 sıradaki adım kararı · #869 K2 kredi ve kullanım
ekranı · #871 paket kartı tasarım belgesi.

## 4. CI ve test durumu

- #902 devamı. Öğretmen sohbeti ve ders içindeki metin, ses, tahta, ipucu ve geri dönüş yolları birlikte deneniyor. Öğrencinin kendi cümleleriyle verdiği yanıtlar için ölçüt, sayı, birim, yön ve özne korunur. Sesli sınav ile konu anlatımı ayrılır. Kesilen akışlar ve geç gelen yanıtlar için benzetim testleri eklendi. Anlam okuyucusu ve denetim ayarları değişmedi. Gerçek model kalitesi, maliyet, cihaz ve kullanıcı kabulü ayrıca gerekir.
- 20 Aralık denemesi #902, #901 `5ec1e0c2` ile #900 `30db5647` kaynaklarını aynı sürümde sınar. Tarihli derste geciken notun başka adıma geçmemesi, ağ hatasında taslağın korunması, ekran kilidinden sonra sesin öğrenci isteğiyle sürmesi ve PDF dersinde cihaz sesinin sabit kalması kontrol edilir. Metin, ses ve tahta kesintileri için sentetik testler eklendi. Birkaç niceliğin nasıl değiştiğini soran alıştırmalarda her özne ayrı doğrulanır. PDF alıştırmasında eksik birim ilk denemede puansız sorulur. Ertesi gün ipucu verilmez. Ses düzeyi, öğretmen kimliği, hoparlör ve Bluetooth için iki fiziksel cihazda kabul hâlâ açık. Referanslar ve eşikler değiştirilmez.

- #894 için altı iş geçti. 11.489 birim testi geçti, 6 atlandı. Tarayıcıda 925 geçti, 351 atlandı. Her tuş taramasında 421 geçti. Fiziksel cihaz, mağaza veya sağlayıcı kabulü açık.

- Her PR'da: tip denetimi, lint, birim testleri (vitest), uçtan uca (Playwright), "her tuş" taraması, mobil derleme.
- Göç dosyası değişince: bütün göçler boş veritabanına uygulanır (`goc-temiz.yml`); #874 ile birlikte geri yükleme
  provası sentetik veriyle de koşar.
- Bilinen kararsızlık: "her tuş" taraması soru çubuğunun hareket anına denk gelince ara sıra düşüyordu; kök neden #873.
- Birim testleri tam paket: `npx vitest run --exclude "tests/unit/_tmp/**"` (`_tmp` altı canlı model çağırır).

## 5. Göçler

**18 Aralık 2026: bekleyen 12 göçün hepsi ve M1'in ödeme net tutar sütunu (göç 20261217200000) canlıda.** Ürün sahibinin
kararıyla (canlıda gerçek hesap yok) gerçek yedekle yerel prova atlandı; göçten hemen önce gece yedeği elle alındı (döküm,
doğrulama, şifreleme ve açma provası yeşil). Her göç tek işlemde, kilit bekleme sınırı 5 sn, kayıt satırıyla uygulandı;
her birinden sonra `cortex-plus/scripts/goc-sonrasi-dogrulama.sql`: 24 satırın hepsi `tamam`, işlev gövdeleri depodaki
dosyalarla birebir aynı.

| # | Göç | Bayrak | Uygulama notu |
|---|---|---|---|
| 1 | `20261212120000_prep_jobs` | `prep_engine_jobs` | Tablo ve dört işlev |
| 2 | `20261212130000_step_keys` | `prep_engine_step_keys` | Boş sütun, arşiv tablosu, takvim işlevi |
| 3 | `20261212140000_prep_spine` | `prep_spine_shadow` | İki tablo |
| 4 | `20261217120000_device_rewards` | (5 ve 6) | Tablo ve işlev |
| 5 | `20261217130000_free_daily_credits` | `free_daily_credits` | Yalnız işlev; bayrak kapalıyken kimsenin kredisi değişmez |
| 6 | `20261217140000_referral_v2` | `referral_v2` | Tablo ve dört işlev; bayrak kapalıyken çağrılmaz |
| 7 | `20261217150000_v2_rls_hizlandirma` | yok | Aynı işlemde her kullanıcının ve misafirin her tabloda gördüğü satır sayısı önce ve sonra sayıldı (6.144 ölçüm, fark 0; fark çıksaydı işlem geri alınacaktı). Misafir etkin paketleri okuyor, fiyat sayfası fiyatlı. Canlı duman testi yeşil |
| 8 | `20261217160000_solve_question_starts` | yok | Tablo |
| 9 | `20261217161000_extensions_schema` | yok | Eklentiler `extensions` şemasında; vektör sayısı aynı; belge araması gerçek bir vektörle denendi, çalışıyor |
| 10 | `20261217170000_prep_topic_state` | `prep_engine_state` | Tablo, sarılı sahip kuralı |
| 11 | `20261217180000_prep_decisions` | `prep_engine_decide` | Tablo, yol ekleme işlevinin yeni gövdesi, iki Yanlışlar Defteri işlevi |
| 12 | `20261217190000_first_run_metric_web` | `web_first_run_counting` | Platform kısıtına web eklendi |

Geri alma dosyaları duruyor: `cortex-plus/supabase/rollback/20261217_bekleyen_gocler_geri_al.sql`,
`cortex-plus/supabase/rollback/20261217_v2_rls_geri_al.sql` (eski kurallar `rls_policy_backup_v2` tablosunda).

**Uygulama sırasında bulunan eski kusur (göçten bağımsız, göçten önce de vardı):** sınıf tablolarının
(`classrooms`, `classroom_members`, `classroom_posts`, `assignments`, `assignment_submissions`) satır güvenliği kuralları
birbirini çağırıyor; öğrenci oturumuyla okununca "sonsuz döngü" hatası veriyor. Uygulama bu tabloları yalnız sunucu
anahtarıyla okuduğu için bugün öğrenciye yansımıyor; öğrenci oturumuyla okuyan bir kod eklenmeden önce düzeltilmeli.

## 6. Bayraklar (18 Aralık)

**Açık:** `teacher.v2`, `pdf_learning_v2`, `spaced_review`, `quiz.option_check`, `vector_eviction`, `voice_gift`,
`weekly_survey`, `chat_audit_sample`, `referral_gifts`, `ui.v2.araclar2`, `ui.v2.ayarlar`, `ui.v2.buyume`, `ui.v2.ders`,
`ui.v2.giris`, `ui.v2.kurulum`, `ui.v2.kutuphane`, `ui.v2.ogretmen`, `ui.v2.pay`, `ui.v2.studyo`, `ui.v2.tekrar`;
ayar taşıyanlar `admin_ai_daily_cap`, `admin_usd_try`.

**Açılması kararlaştırılan (ürün sahibinin 18 Aralık "canlıya al" kararı; göçleri canlıda):** hazırlık motoru
`prep_engine_jobs`, `prep_engine_step_keys`, `prep_spine_shadow`, `prep_engine_state`, `prep_station_context`,
`prep_engine_prefetch`; `privacy_v2`, `moderation_v2`, `teacher_face`, `rate_limit_strict` (ortak sayaç canlıda bağlı),
`express_mode`; görünüm `ui.v2.sinavlar`, `ui.v2.sonuc`, `ui.v2.kullanim`, `ui.v2.ilkdeneyim`, `ui.v2.studyoTek`,
`ui.v2.sik`, `ui.v2.deneme`, `ui.v2.sakin`, `ui.v2.odeme`, `ui.v2.tanitim`, `ui.v2.titanyum`. Hangilerinin açıldığı
`/admin/feature-flags`'ten okunur; açılış sırası ve her birinden sonraki canlı kontrol bu belgenin 9. bölümünde.

**Kapalı kalan ve nedeni:**

| Bayrak | Neden |
|---|---|
| `credit_tariff_v2`, `free_daily_credits`, `referral_v2` | Öğrencinin harcadığı ya da aldığı kredi miktarını değiştirir; ayrı ve açık karar ister |
| `ui.v2.plan` | Paket adlarını Go, Pro, Elite yapar; sözleşmeler, ödeme sayfası ve mağaza hâlâ Sınav Haftası, Plus, Sigma diyor. Adlar ancak hepsi birlikte değişince açılır |
| `payment_guard_v2` | Canlıdaki ödeme test ayarı gizli türde saklanıyor, değeri okunamadı; ürün sahibi Vercel panelinden "0" olduğunu doğrulayınca açılır |
| `prep_engine_decide` | Puan bayrağından en az üç gün sonra |
| `quiz.option_check_enforce` | İlk 100 sorunun gölge sayımı raporlanıp onaylanınca |
| `marketing_email` | İYS kaydı yok |
| `ui.v2.mobilWeb`, `ui.v2.duello`, `duel.v2` | 17 Aralık listesinin dışında |
| `content_pool_fill`, `content_pool_refresh`, uyarlamalı öğrenme bayrakları | Maliyetli toplu üretim ya da eski deneysel motor |

13 yaş kapısı (`AGE_UNDER13_GATE`) bir ortam değişkeni, kapalı. `privacy_v2` kapalıyken hukuki metnin andığı üç şey
çalışmıyordu; ayrıntı `cortex-plus/docs/delivery/HUKUKI-METIN-UYUMU-17-ARALIK.md`.

## 7. Bekleyen cihaz testleri

Önce ayrı uygulama kimliği ve üretime bağlanmayan hedef gerekiyor. Mevcut Capacitor hedefini test paketi diye paylaşmayın. Beş dakikalık kontrol aşağıdaki 19 Aralık belgesinde.

Gerçek telefonda denenmedi (kod ve otomatik testler tamam): öğretmenin yüzü (P5), Sınavlar satır kartları (P6), sonuç
ekranı (P7), paket adları (P8), kredi ve kullanım ekranı (K2), kısa ilk deneyim (U1), soru çubuğu hareketi (#873),
Çalışma Stüdyosu (P9), cevap şıkları (P10), deneme sınavı ekranları (P11), sakin hareket (P12), ödeme ekranı (P13),
tanıtım sayfaları (P14), Ekspres mod (K5), titanyum ana düğme, tahta (A8 + U4, #880).
Daha önceki liste: `cortex-plus/docs/delivery/CIHAZ-KONTROL-LISTESI.md`.

## 8. Ürün sahibinin açık onayını bekleyenler

| İş | Not |
|---|---|
| Açık PR'ların birleştirilmesi | #880 tahta (gerçek telefonda tahta testinden sonra); #837 yedek (mimari kararından sonra) |
| Geri yükleme provasını gerçek yedekle çalıştırmak | 18 Aralık göçlerinden önce ürün sahibinin kararıyla atlandı; yine yapılmalı. Yalnız ürün sahibinin bilgisayarında (`cortex-plus/scripts/prova-yerel.sh`, #876); gerçek veri GitHub'a gitmez |
| Kredi miktarını değiştiren üç bayrak | Yeni tarife, günlük ücretsiz kredi, yeni davet ödülü (6. bölüm) |
| Paket adları (Go, Pro, Elite) | Sözleşme, ödeme sayfası ve mağaza adlarıyla birlikte |
| Ödeme test ayarının doğrulanması | Vercel panelinde değeri "0" mı; sonra ödeme koruması açılır |
| Gece yedeğinin erişim izinleriyle alınması | Bugün izinler yedekte yok |
| 13 yaş kapısı (`AGE_UNDER13_GATE`) | Metin kuralı söylüyor, kayıt ekranı sormuyor |
| Hukuki metin uyumsuzlukları | Raporda; metin ya da davranış değişikliği onay ister |
| Paket kartlarının yeni tasarımı (9A-2+) | Tasarım belgesi birleşti, kod yazılmadı |

## 9. Sıradaki işler

19 Aralık için [sıralı kabul listesi](cortex-plus/docs/delivery/19-ARALIK-YAYIN-DENETIMI.md) geçerli. Haftalık mağaza teklifinde otomatik yenileme yazısı ile tek seferlik Go koşulu çelişiyor. Ürün türü, gerçek maliyet, cihaz kabulü ve yedek kurtarma teyit edilmeden yayın kararı verilmedi.

### 17 ve 18 Aralık geçmişi

**Yetki (17 Aralık 19:46, ürün sahibi):** 17 Aralık listesinin tamamı sırayla bitirilip canlıya alınır; tek tek sorulmaz.
Emniyet sırası değişmez:

1. **Gerçek yedekle yerel prova.** 18 Aralık'ta ürün sahibinin kararıyla atlandı (canlıda gerçek hesap yok); yine
   yapılmalı. Parola yalnız ürün sahibinde; `cortex-plus/scripts/prova-yerel.sh` onun bilgisayarında çalışır.
2. **Göçler:** tamam (18 Aralık, 5. bölüm).
3. **Bayraklar sırayla**, her birinden sonra canlı kontrol (6. bölümdeki "açılması kararlaştırılan" liste). Önce
   ekranda görünmeyen hazırlık motoru, sonra görünüm bayrakları, en son önden üretim. Kapalı kalanlar ve nedenleri
   6. bölümde. Cihaz testi gerekenler "ürün sahibinin cihaz testini bekliyor" diye işaretlenir.
4. **Yol haritasının kalanı:** M1, P9–P14 ve K5 birleşti (18 Aralık). Kalan A8 + U4 (#880): gerçek telefonda tahta
   testinden sonra, en son. Kapsam dışı: G8, U2, U3, M2, M3.
5. Yedekleme ve felaket kurtarma mimarisi (rapor verildi, karar bekliyor); bütünleşik akış denetiminin üç iş paketi.

**Bilinenler:** gece yedeği yeşil ama GitHub zamanlamayı 5 ile 19 saat geciktiriyor (göçten hemen önce yedek elle
tetiklenir). Öğrencinin yüklediği belge asılları hiçbir yedekte yok; yerel yedek betiği
`cortex-plus/scripts/dosya-yedegi.mjs`, gerçek dosyalarla henüz çalıştırılmadı. Canlı duman testi 17 Aralık 13:29–19:55
arasında kırmızıydı (onay kapısının yeni sorusu test hesabını örtüyordu; yayın sağlamdı), #878 ile düzeldi.

## 10. Bu belge nasıl güncel kalır

Her önemli iş bittiğinde (PR açıldı ya da birleşti, göç uygulandı, bayrak açıldı, cihaz testi yapıldı) aynı PR'da bu
belgenin ilgili satırı ve "Son güncelleme" başlığı güncellenir. Çalışma sırasındaki ayrıntılı notlar depoya girmez.
