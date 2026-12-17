# Cortex Plus: proje devir belgesi

**Son güncelleme:** 17 Aralık 2026 gece · **main:** `e5c8c956`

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
| Veritabanı ve kimlik | Supabase (Postgres 17, satır güvenliği, Auth, Storage); ücretsiz plan |
| Yayın | `main`'e push → GitHub Actions "Canlı yayın (Vercel)" → hazır derleme Vercel'e. CI kırmızıysa yayın çıkmaz |
| Model | OpenAI (metin, görsel, ses); model adları tek yerde: `src/lib/ai/model-retirement.ts` |
| Ödeme | Web: PayTR iFrame (otomatik yenileme yok). Mobil: mağaza + RevenueCat (satış anahtarı kapalı) |
| Mobil | Capacitor kabuğu canlı siteyi açar (`cortex-plus/android`, `cortex-plus/ios`) |
| Zamanlanmış işler | Vercel cron (3 adet) + GitHub Actions gece yedeği |
| Özellik bayrakları | `feature_flags` tablosu; yönetim: `/admin/feature-flags`. Yeni özellik kapalı bayrakla gelir |

Göçler `cortex-plus/supabase/migrations/` altında durur ve canlıya **yalnız SQL ekranından, ürün sahibinin onayıyla**
uygulanır (`supabase db push` kullanılmaz).

## 2. Açık PR'lar

| PR | Ne | CI | Bekleyen |
|---|---|---|---|
| #874 | Göç denetimi: 7. göçte ziyaretçinin fiyat okumasını bozan hata düzeltildi; geri yükleme provası; geri alma dosyaları | yeşil (8/8) | İnceleme. Gerçek yedekle prova yapılmadı. **#837 ile uyum açık:** #837 yedeği age ile şifreliyor, prova parola (gpg) bekliyor |
| #876 | Prova yalnız yerelde: GitHub iş akışı kalkar, yerel betik gpg ve age yedeğini açar | yeşil (8/8) | **Taban #874**; ondan sonra birleşir |
| #877 | Göç sonrası doğrulama dosyası, yüklenen dosyaların yerel yedeği, gölge mod ölçüm planı | çalışıyor | **Taban #876**; sıra #874, #876, #877 |
| #873 | Soru çubuğu küçülürken dokunuş almaz (taramanın ara sıra düşmesinin kök nedeni) | yeşil | İnceleme, cihazda bakış |
| #872 | Davet: eski "ikinize 25 Kredi" sözü kalkar | yeşil | İnceleme. **Öncelikli:** bugün ekranda verilen söz hiçbir kod yolunda yerine gelmiyor |
| #870 | U1: kısa ilk deneyim, web hunisi (bayrak kapalı) | yeşil | İnceleme; 12. göç bu PR'da |
| #837 | G1: gece yedeğini açık depodan çıkar (age, özel kova) | yeşil | İki adım ürün sahibinde: gizli anahtarı parola yöneticisine taşımak, `SUPABASE_BACKUP_KEY` sırrını eklemek. Sır eklenmeden birleşirse gece yedeği kırmızı olur |
| #854–#861 | Bağımlılık güncellemeleri (otomatik) | karışık | Tek tek değerlendirilecek; büyük sürüm atlamaları (TypeScript 7, ESLint 16) ayrı iş |
| (bu PR) | Devir belgesi, hukuki metin uyum raporu, bütünleşik akış denetimi | yeşil (6/6) | İnceleme |

Hiçbiri onaysız birleştirilmez. Yedi dal birlikte deneme olarak yerelde birleştirildi: çakışma yok, tip denetimi ve ilgili
testler geçiyor. Önerilen sıra: #872, #873, #874, #876, #870, #875; #837 sırları eklenince.

## 3. 17 Aralık'ta birleşenler (hepsi kapalı bayrakla ya da belge)

#849 G4 mağaza paketi · #850 G6 model adları · #851 G7 + hukuki metinler (2026-12-17 sürümü, canlıda) · #852 K3 davet v2 ·
#853 G9 güvenlik temizliği · #862 P5 öğretmenin yüzü · #863 A5 önden üretim · #864 P6 Sınavlar listesi · #865 A6 tek
hazırlık puanı · #866 P7 sonuç ekranı · #867 P8 paket adları · #868 A7 sıradaki adım kararı · #869 K2 kredi ve kullanım
ekranı · #871 paket kartı tasarım belgesi.

## 4. CI ve test durumu

- Her PR'da: tip denetimi, lint, birim testleri (vitest), uçtan uca (Playwright), "her tuş" taraması, mobil derleme.
- Göç dosyası değişince: bütün göçler boş veritabanına uygulanır (`goc-temiz.yml`); #874 ile birlikte geri yükleme
  provası sentetik veriyle de koşar.
- Bilinen kararsızlık: "her tuş" taraması soru çubuğunun hareket anına denk gelince ara sıra düşüyordu; kök neden #873.
- Birim testleri tam paket: `npx vitest run --exclude "tests/unit/_tmp/**"` (`_tmp` altı canlı model çağırır).

## 5. Göçler

Canlıda uygulanmış son göç: `20261211180000_tahta_kredi`. **Bekleyen 12 göç var** (11'i `main`'de, 12.'si #870'te).

| # | Göç | Bayrak | Risk |
|---|---|---|---|
| 1 | `20261212120000_prep_jobs` | `prep_engine_jobs` | Düşük |
| 2 | `20261212130000_step_keys` | `prep_engine_step_keys` | Düşük |
| 3 | `20261212140000_prep_spine` | `prep_spine_shadow` | Düşük |
| 4 | `20261217120000_device_rewards` | (5 ve 6) | Düşük |
| 5 | `20261217130000_free_daily_credits` | `free_daily_credits` | Düşük; bayrak kredi davranışını değiştirir |
| 6 | `20261217140000_referral_v2` | `referral_v2` | Düşük; bayrak kredi davranışını değiştirir |
| 7 | `20261217150000_v2_rls_hizlandirma` | yok | **Yüksek**: erişim kuralları. Yalnız #874'teki düzeltilmiş hâli uygulanır |
| 8 | `20261217160000_solve_question_starts` | yok | Düşük |
| 9 | `20261217161000_extensions_schema` | yok | Orta: belge araması |
| 10 | `20261217170000_prep_topic_state` | `prep_engine_state` | Düşük |
| 11 | `20261217180000_prep_decisions` | `prep_engine_decide` | Orta: yol ekleme işlevi |
| 12 | `20261217190000_first_run_metric_web` | `web_first_run_counting` | Düşük; #870 birleşmeden uygulanmaz |

Ayrıntı, sıra, geri alma ve temiz/canlı farkı: `docs/ops/goc-envanteri-17-aralik.md` (#874). Yedeğin geri
yüklenebildiği henüz kanıtlanmadı: `docs/ops/geri-yukleme-provasi.md` (#874).

## 6. Bayraklar (17 Aralık, canlıdan salt okunarak)

**Açık:** `teacher.v2`, `pdf_learning_v2`, `spaced_review`, `quiz.option_check`, `vector_eviction`, `voice_gift`,
`weekly_survey`, `chat_audit_sample`, `referral_gifts`, `ui.v2.araclar2`, `ui.v2.ayarlar`, `ui.v2.buyume`, `ui.v2.ders`,
`ui.v2.giris`, `ui.v2.kurulum`, `ui.v2.kutuphane`, `ui.v2.ogretmen`, `ui.v2.pay`, `ui.v2.studyo`, `ui.v2.tekrar`;
ayar taşıyanlar `admin_ai_daily_cap`, `admin_usd_try`.

**Kapalı (kodu yayında, açılması ayrı onay):** `privacy_v2`, `moderation_v2`, `free_daily_credits`, `referral_v2`,
`prep_engine_jobs`, `prep_engine_step_keys`, `prep_spine_shadow`, `prep_station_context`, `prep_engine_prefetch`,
`prep_engine_state`, `prep_engine_decide`, `teacher_face`, `ui.v2.sinavlar`, `ui.v2.sonuc`, `ui.v2.plan`,
`ui.v2.kullanim`, `ui.v2.ilkdeneyim`, `web_first_run_counting`, `duel.v2`, `marketing_email`, `content_pool_fill`,
`content_pool_refresh`, uyarlamalı öğrenme bayrakları.

Çoğu kapalı bayrak bir göçe bağlı: göç uygulanmadan bayrak açılmaz. `privacy_v2` kapalıyken hukuki metnin andığı üç şey
çalışmıyor; ayrıntı `cortex-plus/docs/delivery/HUKUKI-METIN-UYUMU-17-ARALIK.md`.

## 7. Bekleyen cihaz testleri

Gerçek telefonda denenmedi (kod ve otomatik testler tamam): öğretmenin yüzü (P5), Sınavlar satır kartları (P6), sonuç
ekranı (P7), paket adları (P8), kredi ve kullanım ekranı (K2), kısa ilk deneyim (U1), soru çubuğu hareketi (#873).
Daha önceki liste: `cortex-plus/docs/delivery/CIHAZ-KONTROL-LISTESI.md`.

## 8. Ürün sahibinin açık onayını bekleyenler

| İş | Not |
|---|---|
| Açık PR'ların birleştirilmesi | Sıra önerisi: #872, #873, #874, #870 |
| Geri yükleme provasını gerçek yedekle çalıştırmak | Yalnız ürün sahibinin bilgisayarında (`cortex-plus/scripts/prova-yerel.sh`, #876); gerçek veri GitHub'a gitmez |
| 12 göçün canlıya uygulanması | Yalnız "uygula" denince; önce prova |
| Her bayrağın açılması | Tek tek; göçü uygulanmış olmalı |
| Gece yedeğinin erişim izinleriyle alınması | Bugün izinler yedekte yok |
| 13 yaş kapısı (`AGE_UNDER13_GATE`) | Metin kuralı söylüyor, kayıt ekranı sormuyor |
| Hukuki metin uyumsuzlukları | Raporda; metin ya da davranış değişikliği onay ister |
| Paket kartlarının yeni tasarımı (9A-2+) | Tasarım belgesi birleşti, kod yazılmadı |

## 9. Sıradaki işler

**17 Aralık gece bulguları (kontrollü birleştirme hazırlığı):** gece yedeği main'de yeşil ama GitHub zamanlamayı 5 ile 19
saat arası geciktiriyor: göçten hemen önce yedek elle tetiklenir. #837 yedeği korunan projenin kendi deposuna koyuyor
(proje giderse yedek de gider) ve ücretsiz planın 50 MB dosya tavanına takılacak (yedek bugün 17 MB): birleşmeden önce
proje dışı ikinci kopya kararı gerekir. Öğrencinin yüklediği belge asılları (73 dosya, 42 MB) hiçbir yedekte yok; yerel
yedek betiği #877'de, gerçek dosyalarla henüz çalıştırılmadı.

**Süren iş (17 Aralık gece, ürün sahibinin yeni emri):** (a) #837 ile #874 yedek uyumu: prova **yalnız ürün sahibinin
bilgisayarında** çalışacak, gerçek veri GitHub koşucusuna gitmeyecek; düzeltme ayrı PR. (b) Beş PR'ın son kontrolü ve
bağımlılıkları. (c) Hukuki eksiklerin önceliklendirilmesi (uygulama yok). (d) Öğrenme motoru eksiklerinin ayrı iş
paketlerine bölünmesi (yeni motor yazılmaz). Yasaklar aynı: birleştirme, canlıya yazma, göç, bayrak, yayın yok.

1. Açık PR'ların incelenip birleştirilmesi.
2. Gerçek yedekle prova, sonra göçler (belgedeki sırayla), sonra bayraklar.
3. Bütünleşik akış denetiminin P0 ve P1 maddeleri: `cortex-plus/docs/delivery/BUTUNLESIK-AKIS-DENETIMI.md`.
4. Yol haritasının kalanı (M1, A8 + U4, P9–P14, K5); kapsam dışı: G8, U2, U3, M2, M3.

## 10. Bu belge nasıl güncel kalır

Her önemli iş bittiğinde (PR açıldı ya da birleşti, göç uygulandı, bayrak açıldı, cihaz testi yapıldı) aynı PR'da bu
belgenin ilgili satırı ve "Son güncelleme" başlığı güncellenir. Çalışma sırasındaki ayrıntılı notlar depoya girmez.
