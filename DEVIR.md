# Cortex Plus: proje devir belgesi

**Son güncelleme:** 18 Aralık 2026 (P9–P14, K5 ve M1 birleştikten sonra) · **main:** `e13dc357`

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

| PR | Ne | Durum |
|---|---|---|
| #837 | Gece yedeğinin güvenliği (açık anahtarla şifreleme, özel kova) | **Birleşmez**: yedekleme mimarisi kararını bekliyor (Supabase Pro + Supabase ve GitHub dışında bağımsız depo önerildi). Şifreleme kısmı kalır, hedef değişir |
| #880 | A8 + U4: tahta çapaları (bayrak kapalı), 0,75 hız, şema yedeği | CI yeşil; **en son birleşir**: gerçek telefonda tahta testi bekliyor |
| Bu PR | Titanyum ana düğme (bayrak `ui.v2.titanyum`, kapalı) | Ürün sahibinin seçimi "Fırçalanmış titanyum" |
| #854–#861 | Bağımlılık güncellemeleri (otomatik) | Tek tek değerlendirilecek; büyük sürüm atlamaları ayrı iş |

**17 Aralık akşamı birleşenler** (ürün sahibinin "listeyi bitir ve canlıya al" kararıyla): canlı duman testi düzeltmesi
(#878), davet sözü (#872), soru çubuğu (#873), göç denetimi + yerel prova + göç sonrası doğrulama + dosya yedeği
(#874, #876, #877 tek birleştirme), kısa ilk deneyim (#870, bayrak kapalı), bu belge (#875).

## 3. Birleşenler (hepsi kapalı bayrakla ya da belge)

**18 Aralık:** #879 M1 mağaza ödemesinden önce · #881 P9 Çalışma Stüdyosu (`ui.v2.studyoTek`) · #882 + #887 P10 cevap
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
`ui.v2.kullanim`, `ui.v2.ilkdeneyim`, `ui.v2.studyoTek`, `ui.v2.sik`, `ui.v2.deneme`, `ui.v2.sakin`, `ui.v2.odeme`,
`ui.v2.tanitim`, `ui.v2.titanyum`, `express_mode`, `web_first_run_counting`, `duel.v2`, `marketing_email`, `content_pool_fill`,
`content_pool_refresh`, uyarlamalı öğrenme bayrakları.

Çoğu kapalı bayrak bir göçe bağlı: göç uygulanmadan bayrak açılmaz. `privacy_v2` kapalıyken hukuki metnin andığı üç şey
çalışmıyor; ayrıntı `cortex-plus/docs/delivery/HUKUKI-METIN-UYUMU-17-ARALIK.md`.

## 7. Bekleyen cihaz testleri

Gerçek telefonda denenmedi (kod ve otomatik testler tamam): öğretmenin yüzü (P5), Sınavlar satır kartları (P6), sonuç
ekranı (P7), paket adları (P8), kredi ve kullanım ekranı (K2), kısa ilk deneyim (U1), soru çubuğu hareketi (#873),
Çalışma Stüdyosu (P9), cevap şıkları (P10), deneme sınavı ekranları (P11), sakin hareket (P12), ödeme ekranı (P13),
tanıtım sayfaları (P14), Ekspres mod (K5), titanyum ana düğme, tahta (A8 + U4, #880).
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

**Yetki (17 Aralık 19:46, ürün sahibi):** 17 Aralık listesinin tamamı sırayla bitirilip canlıya alınır; tek tek sorulmaz.
Emniyet sırası değişmez:

1. **Gerçek yedekle yerel prova.** Parola yalnız ürün sahibinde; `cortex-plus/scripts/prova-yerel.sh` onun
   bilgisayarında çalışır. "PROVA GEÇTİ" görülmeden göç başlamaz.
2. **12 göç tek tek**, `docs/ops/goc-envanteri-17-aralik.md` sırasıyla; her birinden sonra
   `cortex-plus/scripts/goc-sonrasi-dogrulama.sql` satırları `tamam`. Tutmazsa durulur, o göç geri alınır.
3. **Bayraklar sırayla**, her birinden sonra canlı kontrol. Kapalı kalanlar: 13 yaş kapısı; ödeme koruması (PayTR test
   modu kapalı olduğu doğrulanana kadar); karar bayrağı `prep_engine_decide` (puan bayrağından en az üç gün sonra).
   Cihaz testi gerekenler "ürün sahibinin cihaz testini bekliyor" diye işaretlenir.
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
