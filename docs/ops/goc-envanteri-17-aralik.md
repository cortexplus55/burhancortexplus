# Bekleyen göçler: envanter ve güvenlik denetimi (17 Aralık 2026)

Canlıda uygulanmış son göç: `20261211180000_tahta_kredi`. Depoda ondan sonra **12 göç** var: 11'i `main`'de, 12.'si
henüz birleşmemiş U1 dalında (#870). Hiçbiri canlıya uygulanmadı; uygulama yalnız Burhan "uygula" deyince.

Bu belgedeki her "canlıda" cümlesi 17 Aralık'ta **salt okunur** sorguyla ölçüldü; her "provada" cümlesi sentetik veriyle
yerel Postgres 17'de çalıştırılarak (`scripts/geri-yukleme-provasi.sh`).

## Denetimde çıkan bulgular

| # | Önem | Bulgu | Durum |
|---|---|---|---|
| 1 | **P0** | 7. göç (`v2_rls_hizlandirma`) `plans` tablosunun iki okuma kuralını tek kuralda birleştiriyordu. Birleşik kural `subscriptions` ve `payments` tablolarına bakıyor; onların kuralı `is_admin()` çağırıyor; ziyaretçinin o işlevi çağırma izni yok. Postgres bu izni sorgu başlarken denetlediği için **ziyaretçinin her fiyat okuması "izin yok" hatası verirdi**: ana sayfa, `/fiyatlandirma`, sınav açılış sayfaları, `/llms.txt` fiyatsız kalırdı (kod hatayı yutuyor, fiyat sessizce kayboluyor). Canlıda aynı sorgu denenerek doğrulandı | **Düzeltildi** (bu PR): kural rol başına ikiye ayrıldı. Testi canlının izinlerini taklit ediyor; eski göçle düşüyor. Prova da eski göçle düşüyor |
| 2 | P1 | Gece yedeği erişim izinlerini içermiyor (`--no-privileges`). Gerçek geri yüklemede tarayıcı yazma kilidi ve kapatılmış işlev izinleri geri gelmez | Açık. Öneri: yedeği izinlerle al (ayrı PR, ayrı onay) |
| 3 | P1 | Yedek hiç geri yüklenmedi; `veritabani-yedek.md`'deki kurtarma komutu `auth` şemasında hata verir (sahiplik) | Prova yazıldı (bu PR); gerçek veriyle çalıştırma onay bekliyor |
| 4 | P2 | Depolama (dosyalar, kova tanımı, `storage.objects` kuralları) yedekte yok | Açık; belgelendi |
| 5 | P3 | 10. ve 11. göçün iki yeni kuralı `auth.uid()`'i satır başına çağırıyordu (7. göçten sonra açıldıkları için sarılmıyorlardı) | **Düzeltildi** (bu PR) |
| 6 | P3 | 9. göçten sonra API katmanının şema belleği kendiliğinden tazelenir, ama beklemesin diye açık tazeleme eklendi | **Düzeltildi** (bu PR) |
| 7 | Bilgi | Temiz veritabanı ↔ canlı farkı: aşağıda "Temiz ve canlı arasındaki fark" | Bekleyen göçleri etkilemiyor |

## Envanter

Sütunlar: **Veri** = mevcut satırlara dokunur mu · **Kilit** = var olan tabloda kısa süreli tam kilit alır mı ·
**Geri alma** = `supabase/rollback/20261217_bekleyen_gocler_geri_al.sql` içindeki bölüm (7. göç için ayrı dosya).

| # | Göç | PR | Bayrak | Ne ekler / değiştirir | Veri | Kilit | Risk | Geri alma |
|---|---|---|---|---|---|---|---|---|
| 1 | `20261212120000_prep_jobs` | #831 | `prep_engine_jobs` | Yeni tablo `prep_jobs`, 4 işlev | Hayır | `exam_preps`'e yabancı anahtar için anlık | Düşük | Bölüm 1: tablo ve işlevler silinir (kuyruktaki işler gider) |
| 2 | `20261212130000_step_keys` | #833 | `prep_engine_step_keys` | `exam_prep_nodes.step_key` sütunu ve dizini, arşiv tablosu, `upsert_exam_prep_schedule` | Hayır (sütun boş açılır) | `exam_prep_nodes`: sütun ekleme anlık; dizin kurulurken yazma bekler (küçük tablo) | Düşük | Bölüm 2: sütun, dizin, arşiv, işlev silinir |
| 3 | `20261212140000_prep_spine` | #835 | `prep_spine_shadow`, `prep_station_context` | Yeni tablolar `prep_lesson_spine`, `prep_teaching_memory` (yalnız sahibi okur) | Hayır | Yok | Düşük | Bölüm 3 |
| 4 | `20261217120000_device_rewards` | #841 | (5 ve 6'nın bayrakları) | Yeni tablo `device_rewards`, `claim_device_reward` | Hayır | Yok | Düşük | Bölüm 4 (önce 5 ve 6'nın bayrakları kapalı) |
| 5 | `20261217130000_free_daily_credits` | #844 | `free_daily_credits` | İşlev `grant_free_daily_credits` | Hayır (bayrak açılınca cüzdana yazar) | Yok | Düşük; **bayrak açılınca kredi davranışı değişir** | Bölüm 5 |
| 6 | `20261217140000_referral_v2` | #852 | `referral_v2` | Yeni tablo `referral_rewards_v2`, 4 işlev | Hayır (bayrak açılınca ödül yazar) | Yok | Düşük; **bayrak açılınca kredi davranışı değişir** | Bölüm 6 (verilmiş krediler cüzdanda kalır) |
| 7 | `20261217150000_v2_rls_hizlandirma` | #848 | Yok (hemen etkili) | 112 erişim kuralında `auth.*` çağrıları sorgu başına bire iner; 4 tabloda kurallar birleşir; yinelenen dizin silinir; eski tanımlar `rls_policy_backup_v2`'de | Hayır | **102 tabloda** kural değişimi için anlık tam kilit; tek işlemde, provada ~1 sn | **Yüksek**: erişim kurallarına dokunur. Bulgu 1 burada çıktı | Ayrı dosya `20261217_v2_rls_geri_al.sql` (yedek tablodan geri yazar; PGlite ve provada sınandı) |
| 8 | `20261217160000_solve_question_starts` | #853 | Yok (tablo yoksa eski yol) | Yeni tablo | Hayır | Yok | Düşük | Bölüm 8 |
| 9 | `20261217161000_extensions_schema` | #853 | Yok (hemen etkili) | `vector`, `pg_trgm` `public` → `extensions`; `pg_net` silinip `extensions`'ta kurulur; `match_document_chunks` arama yolu | Hayır (544 vektör yerinde) | Eklenti kataloğunda anlık | **Orta**: belge araması bu işleve bağlı | Bölüm 9: eklentiler geri taşınır |
| 10 | `20261217170000_prep_topic_state` | #865 | `prep_engine_state` | Yeni tablo | Hayır | Yok | Düşük | Bölüm 10 |
| 11 | `20261217180000_prep_decisions` | #868 | `prep_engine_decide` | Yeni tablo; `exam_path_insert_after` hazırlığı kilitleyerek yeniden tanımlanır; `bump_mistake_wrong_count`, `record_mistake_review` | Hayır | Yok (işlev değişimi) | **Orta**: yol ekleme işlevi bayraksız değişir (uyarlamalı yol her %50 altı sonuçta çağırır) | Bölüm 11: eski gövde canlıdan alınıp dosyaya yazıldı |
| 12 | `20261217190000_first_run_metric_web` | #870 (birleşmedi) | `web_first_run_counting` | `first_run_metric_daily` kısıtına `web` eklenir | Hayır | Küçük tabloda anlık | Düşük | Bölüm 12 |

## Sıra ve bağımlılık

SQL düzeyinde göçler birbirine bağlı değil (yabancı anahtarlar yalnız var olan tablolara). Dosya adı sırası doğru sıradır.
Kod düzeyinde: 3, 1'den sonra; 4, 5 ve 6'nın bayraklarından önce; 10, 11'den önce. 12. göç #870 birleşip CI yeşil olmadan
uygulanmaz ve ötekilerden bağımsızdır.

**Önerilen uygulama** (onaydan sonra, az trafikli saatte): önce gerçek yedekle prova; sonra 1–6 ve 8, 10 (yeni nesneler,
risksiz); sonra 11; sonra 9 ve hemen ardından bir belge araması; en son 7 ve hemen ardından oturumsuz tarayıcıda
`/fiyatlandirma`. Her göçle birlikte kayıt satırı. Bayraklar göçlerden ayrı, tek tek ve ayrı onayla açılır.

## Göç sonrası doğrulama

Tek dosya: `cortex-plus/scripts/goc-sonrasi-dogrulama.sql`. Salt okunur; yalnız katalog ve sayım okur. Supabase SQL
ekranında **her göçten hemen sonra** bütünüyle çalıştırılır. Sonuç satırları `goc | kontrol | durum | deger`; o göçün
satırları `tamam` olmalı, henüz uygulanmamış göçünkiler `EKSIK` görünür.

| Göç | Dosyanın baktığı | Ayrıca elle |
|---|---|---|
| 1 | `prep_jobs` tablosu, satır güvenliği, dört işlev | |
| 2 | `step_key` sütunu, arşiv tablosu, takvim işlevi | |
| 3 | İki tablo, satır güvenliği | |
| 4 | Tablo ve `claim_device_reward` | |
| 5 | `grant_free_daily_credits` | |
| 6 | Tablo ve dört işlev | |
| **7** | Yedek tablosu; `plans_public_anon` yalnız ziyaretçiye; ziyaretçiye uygulanan hiçbir fiyat kuralı abonelik ya da ödeme tablosuna bakmıyor; sarılmamış `auth` çağrısı kalan kural sayısı 0 | Dosyanın sonundaki üç satırlık ziyaretçi okuması (etkin plan sayısı dönmeli) ve oturumsuz tarayıcıda fiyat sayfası |
| 8 | Tablo, satır güvenliği | |
| **9** | `vector` ve `pg_trgm` `extensions` şemasında, `public`'te eklenti yok; arama işlevinin arama yolu; vektör sayısı (öncekiyle aynı olmalı) | Uygulamada bir belgeyle sohbet |
| 10 | Tablo, satır güvenliği, sahip kuralı sarılı | |
| **11** | Tablo; yol ekleme işlevinin yeni gövdesi (hazırlığı kilitliyor); iki Yanlışlar Defteri işlevi | Bir testte %50 altı sonuçtan sonra yolun sırasına bakmak |
| 12 | Kısıtta `web` | |

Kanıt (sentetik veri, Postgres 17): göçlerden önce bütün göç satırları `EKSIK`, 11 göçten sonra hepsi `tamam`. Dosya
provanın bir adımıdır: bir satır `tamam` değilse prova ve CI düşer. 7. göçün main'deki (düzeltilmemiş) hâli uygulanırsa
"ziyaretçiye uygulanan fiyat kuralı" satırı `EKSIK` kalır.

## Özel inceleme

### 7 · `v2_rls_hizlandirma`

- Canlıda 234 kural var; 112'si değişecek (102 tabloda), 1'i zaten sarılı, 97'si kısıtlayıcı (`active_account_required`).
- Birleştirilen dört tabloda (`classrooms`, `parent_student_links`, `plans`, `user_apps`) canlıdaki kurallar göçün
  beklediğiyle birebir aynı.
- Düzeltilmiş göçte `plans`: ziyaretçi için ayrı kural (`plans_public_anon`, yalnız `active = true`), oturumlu öğrenci
  için birleşik kural. Geri alma dosyası ikisini de siler.
- Kanıt: `tests/unit/v2-rls-hizlandirma.test.ts` (canlının izinleriyle; her kimlik × her tablo için önce/sonra/geri
  alma), provada `Ziyaretçinin gördüğü etkin plan: 5 → 5`; eski göçle `ziyaretci · plans · önce 5 · sonra HATA:42501`.
- Kalan risk: 102 tabloda art arda kilit. Uzun süren bir sorgu varken göç onu bekler, arkasındaki istekler de göçü
  bekler. Az trafikli saatte ve `SET lock_timeout = '5s'` ile çalıştırılmalı (takılırsa hiçbir şey değişmeden düşer).

### 9 · `extensions_schema`

- Canlıda üç eklentinin sahibi `supabase_admin`, `postgres` süper kullanıcı değil. Taşıma yine de çalışıyor (Supabase'in
  yetkili eklenti katmanı); aynı rol düzenindeki yerel imajda sınandı.
- `vector` tipini kullanan sütun ve dizinler nesne kimliğiyle bağlı; taşınmadan etkilenmez. Operatörü adla arayan tek
  işlev `match_document_chunks`; arama yolu güncelleniyor. Provada taşımadan sonra arama sonuç döndürüyor.
- `pg_trgm`: uygulama işlevlerinde kullanım yok; dizin `schools_name_trgm` geçerli kalıyor.
- `pg_net`: kullanan tetikleyici ya da iş yok, istek kuyruğu boş (canlıda ölçüldü).
- Kalan risk: API katmanının bağlantı havuzundaki açık oturumlar eski planı tutabilir; ilk aramada hata görülürse
  yeniden denemek yeter. Geri alma tek bölüm.

### 11 · `prep_decisions`

- `exam_path_insert_after` bayraksız değişiyor: artık önce hazırlık satırını kilitliyor (aynı anda iki ekleme sırayı
  bozmasın diye). İmza aynı; provada ekleme sırayı doğru kaydırıyor.
- İki yeni Yanlışlar Defteri işlevi yoksa kod eski güncellemeye düşüyor; varken sayaçlar tek SQL'de artıyor.
- Geri alma: eski gövde 17 Aralık'ta canlıdan okunup dosyaya yazıldı; provada geri yazıldığı doğrulandı.

## Temiz ve canlı arasındaki fark

Göçlerle sıfırdan kurulan veritabanı ile canlı, 17 Aralık'ta ad ad karşılaştırıldı (tablolar, sütunlar ve tipleri,
kısıtlar, dizinler, işlev imzaları, kurallar):

| Alan | Fark |
|---|---|
| Tablolar (183), işlevler, dizinler, kısıtlar, sütunlar | **Fark yok** (aşağıdaki iki istisna dışında) |
| `flashcard_reviews` | Bilinen eski ayrışma (20 Kasım): depodaki ilk tanım canlıdakinden farklı (2 fazla sütun, 1 fazla kural). Bekleyen göçler bu tabloya dokunmuyor |
| Beş "hiç kimse" kuralının adı | Canlıda `*_deny`, temizde `*_service` (tanım aynı). Bekleyen göçler bunlara dokunmuyor |
| `pg_net` | Canlıda `public` şemasında kurulu; temizde hiç yok. 9. göç iki durumu da ele alıyor |
| İzinler | Temiz veritabanı göçlerdeki izinleri taşır; ziyaretçinin `is_admin` çağıramaması ikisinde de aynı. CI yalnız göçlerin **uygulanabildiğini** ölçüyordu, davranışı ölçmüyordu: 1. bulgu bu yüzden görünmedi. Sentetik prova artık davranışı da ölçüyor |
| Veri | Temizde satır yok. Kilit süresi, dizin kurma süresi ve gerçek satırlardaki beklenmeyen değerler yalnız gerçek yedekle provada görülür |

## Kabul ölçütleri

- [x] 12 göçün her biri için etki, risk ve geri alma yazılı.
- [x] Geri alma dosyası sentetik provada çalıştırıldı: 11 göç geri alındı, durum baştakiyle aynı.
- [x] 7. göçün bulgusu düzeltildi ve iki ayrı testle (PGlite, gerçek Postgres) tutuluyor.
- [ ] Gerçek yedekle prova (Burhan'ın onayı ve gizlilik kararı).
- [ ] Canlıya uygulama (Burhan "uygula" deyince, yukarıdaki sırayla).
