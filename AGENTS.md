# Cortex Plus Platform

## Görsel kabul kuralı · 19 Aralık 2026

Burhan önceden açıkça onaylamadan yeni ekran dili, ayrı ders arayüzü veya alternatif tema eklenmez. Yeni öğrenme
davranışı mevcut rotalara ve onaylı bileşenlere bağlanır. Öğretmen yüzü, tahta, kartlar, gezinme, düğmeler,
tipografi, renkler ve yerleşim korunur. Referans, değişiklikler öncesindeki ana dal `1b7004196ab387bb660fe005e0de5dfbc12f40b4`
(#891, uygulama 0.1.0). Aynı koşullarda 360 ve 390 CSS pikselde gerçek öğrenci yolunu karşılaştırın. Eşi olmayan
adımı “en yakın ekran” olarak işaretleyin. Görsel farkları ve yeni referansları otomatik onaylamayın. Yeni referans
için Burhan’ın açık onayı gerekir. İşlev testi, görsel onay ve fiziksel cihaz kabulü ayrı değerlendirilir.


## TEK KAYNAK — başka hiçbir yer yok

| | Değer |
|---|---|
| **Repo** | `cortexplus55/burhancortexplus` — **tek repo** |
| **Yerel klasör** | `C:\Users\burha\OneDrive\Masaüstü\Cortex-Plus-Dev` |
| **Vercel** | scope `cortexplus55` → proje `burhancortexplus-app` → `cortexplus.app` (Root Directory: `cortex-plus/`) |
| **Supabase** | `dgjfyewgrukglsehyntc` (ücretsiz plan: 500 MB, **otomatik yedek yok**; 8 Kasım 2026'da 96 MB) |
| **Vercel planı** | **Pro** (Kasım 2026; Hobby'nin ticari kullanım yasağı kalktı). Aşağıdaki "Hobby" bölümleri tarihçedir |
| **GitHub hesabı** | `cortexplus55` (repoya `git config --local` ile sabitlendi) |

"Commit et" / "deploy et" denince gidilecek yer budur. Başka repo, başka klasör,
başka Supabase projesi **yok**. Bir tanesini gördüğünüzde bu dosyaya geri dönün.

**Kullanılmayacaklar:** `burhan55600-pixel/*` (GitHub'dan silindi),
`burhan55600-5553s-projects/*`, Supabase `gwqonggqzvavljguiryx` (emekli),
`nslhmgbicczkrcjwmdix` (duraklatılmış).

> Doğrulama sırası — bir daha yanlış hedefe çalışmamak için:
> 1. `cortexplus.app` istemci paketinden Supabase ref'ini oku
> 2. Vercel'de hangi projenin hangi repoyu deploy ettiğine bak
> 3. Ancak ondan sonra kod veya şema değiştir

---

- **App path:** `cortex-plus/` (Vercel Root Directory)
- **Bağlantı rehberi:** `docs/delivery/GREENFIELD-CONNECT.md`
- **CLI (Vercel / Supabase / gh):** `docs/delivery/CLI-CONNECT.md` — tek hedef; kurulum: `scripts/setup-cli.ps1`
  - ⚠️ **Yerel `vercel` CLI yanlış hesapta oturumlu** (`burhan55600-5553s-projects` / BrhnOndr — yukarıdaki
    "kullanılmayacaklar" listesinde). Deploy için CLI'ya güvenmeyin: `git push origin main` zaten
    production deploy'unu tetikliyor, doğrulama Chrome'daki panelden yapılır.
  - Panel URL'i: `https://vercel.com/cortexplus55/burhancortexplus-app/deployments`
    (`cortexplus55s-projects` diye bir scope **yok**, 404 verir).
- **Operasyon e-postası (tek):** **`cortexplus@cortexplus.app`** — panel, OAuth test, Squarespace, Gmail MCP, doküman; kişisel `@gmail.com` **yasak**. Ayrıntı: `docs/delivery/IDENTITY.md`, kural: `.cursor/rules/cortexplus-identity.mdc`
- **Bir şey bozulduğunda:** `docs/ops/README.md` — takılı ders, yanlış kredi, PayTR bildirimi, OpenAI kota, Supabase duraklama, yayın geri alma (belirti → bakılacak yer → işlem). Satışa hazırlık durumu: `docs/delivery/SATISA-HAZIRLIK-PLANI.md`

Kullanıcı **github hazır** dedikten sonra: Supabase proje oluştur, migration push, Vercel env, MCP `project_ref` güncelle.

---

## Ürün yönü — Astra paritesi kuzey yıldızı DEĞİL

**Karar tarihi: 2026-09-04.** Astra AI bir referans; "Astra'da var, bizde yok"
tek başına yapılacak iş gerekçesi **değil**. Bir özellik ancak Cortex Plus
öğrencisine bir şey öğrettiği için yazılır.

`docs/astra-parity/` ve `docs/astra-audit/` **arşivdir** — iş listesi değil.
İçlerindeki "bizde yok" ve "kapatıldı ✓" satırları bayat; kullanmadan önce
koddan doğrulayın. Gerekçe: `docs/astra-parity/README.md`.

**İçerik ev stili: `docs/delivery/ICERIK-EV-STILI.md`.** Konunun nasıl
bölüneceği, ders adımlarının ve podcast bölümlerinin nasıl adlandırılacağı,
eşik/sınıflandırma iddialarının kaynağa nasıl bağlanacağı orada. Kurallar
kodda doğrulayıcı olarak duruyor (`topic-title.ts`, `teaching-standards.ts`,
`CONTENT_STYLE`); belge nedeni anlatır. İkisi ayrışırsa **kod haklıdır**.
Ders/konu/podcast üretimine dokunmadan önce okuyun — buradaki her kural
canlıda çıkmış somut bir hatadan geliyor.

## Suspense sınırı bu projede sayfayı boşaltıyor

**4 Eylül 2026'da yayında yedi sayfa boştu.** Sunucu doğru HTML'i gönderiyordu;
sayfanın içeriği tarayıcıya ulaşıp gizli bir kutuda bekliyor, React'in onu
yerine koyan çağrısı ise sınırı bulamıyordu. Ekranda yalnızca menü ya da
sonsuza kadar duran bir iskelet kalıyordu.

Kural — bu projede bir sayfaya **Suspense sınırı eklemeyin**:

| Yapmayın | Yapın |
|---|---|
| Oturum gerektiren sayfaya `loading.tsx` koymak | Koymayın. Sayfa hazır olunca gelsin. |
| `useSearchParams()` kullanan istemci bileşenini `<Suspense>` ile sarmak | Sayfaya `export const dynamic = "force-dynamic"` ekleyin; sınır gereksizleşir. |

Bilinen üç istisna var, üçü de eşzamanlı istemci bileşeni ve oturum okumuyor (6 Kasım 2026'da kodla
doğrulandı):
- `/sohbetler/loading.tsx`: boş bir koyu kutu.
- `deneme-sinavlari/[prepId]/dugum/[nodeId]/loading.tsx` (3 Kasım 2026, #550): yol sayfasının bellekte
  bıraktığı ilk ekran varsa onu (`InstantLessonView`), yoksa ders biçimli iskelet çizer.
- `deneme-sinavlari/[prepId]/deneme/[examId]/loading.tsx` (3 Kasım 2026): kurulumdan bellekte havuz
  soruları varsa sınavı hemen açar, yoksa dönen simge.

Yeni bir tane eklerseniz, ekledikten sonra sayfanın **yayında gerçekten açıldığını gözle görün** — derleme ve
testler bunu yakalamıyor. Bekçi test: `tests/unit/loading-fallbacks.test.ts` (eşzamanlı olmalı, oturum okumamalı).

**4 Aralık 2026 (ürün sahibinin kararı, "ana sekmelerde anında iskelet"):** altı yeni `loading.tsx`, hepsi tek
bileşen `ShellSkeleton` (`components/parity/shell-skeleton.tsx`): `/ogretmen`, `/deneme-sinavlari`,
`/deneme-sinavlari/[prepId]`, `/araclar`, `/profil`, `/dokumanlar`. 4 Eylül'de bozulan altı yedek kabuğu (`AppShell`,
oturum ve profil sorgusu) çiziyordu; bu iskelet eşzamanlı, veri ve oturum okumaz, gerçek kabuğun üst ve alt çubuğunu
aynı sınıflarla çizer ve biçimini yalnız adresten seçer (`skeletonKind`; ders, test, video, tekrar tam ekran). Seri,
kredi ve profil halkası son görünen kabuktan (`shell-snapshot.ts`, yalnız sekme belleği; sunucuda ve hidrasyonda null).
Duman testi her sayfada iskeletin 15 sn'de kalktığını ölçer (`[data-shell-skeleton]`, `main[aria-busy]`); "üst çubuk
var" tek başına yetmez, çünkü iskelet de çubuk çizer.

---

## Her hazırlığın kendi yolu — belgeler tek programda birleşmez

**3 Ekim 2026, ürün sahibi çok net:** "öğrenciye bütün yüklediği belgeleri tek
bir yolda birleştirmiş … her yüklediği dökümanın yolu farklı". Astra'da her
sınav bir derse ve kendi materyaline bağlı, yolu yalnız kendi kartında.

| Yapmayın | Yapın |
|---|---|
| Birden çok hazırlığı/belgeyi tek ekranda "bugünkü program" diye toplamak (eski "Çalış" sekmesi, `ProgramHub`) | Öğrenci Sınavlar'dan hazırlığını seçer, o yolu yürür |
| Kurulumun materyal adımında öğrencinin bütün eski belgelerini seçtirmek | Ders → tarih → hedef → yalnız o dersin materyali (Astra sırası) |
| Aynı belge için ikinci hazırlık açtıran düğme | Belgenin yolu varsa "Yoluna devam et" |

Menü Astra sırasında: Ana Sayfa · Sınavlar · Araçlar · Profil; Belgelerim "Daha
fazla" menüsünde (#234). `/calisma-plani` kalıcı olarak Sınavlar'a yönleniyor. #232.
Bekçi test: `tests/unit/separate-paths.test.ts`.

**3 Ekim 2026 son Astra turu (#234–#240), aynı ekranlar yan yana bakılarak:**

| Ekran | Kural |
|---|---|
| Ders / test / podcast oturumu | Üst çubuk yok, tek çıkış × (`chrome="session"`) |
| Hazırlık sayfası | Simgeler üst çubukta; tanı bandı yok — "Seviye tespiti" yolun ilk düğümü |
| "Devam et" | Dersi doğrudan açar: etkin konu yoksa ilk konu, tanı zorunlu değil (açılınca ertelenir) |
| Hazırlık adı | Ana konulardan model yazar (`PREP_TITLE`); dosya adı yalnız yedek |
| Yol kartı, ders kurulumu | Kavram birimli derste dersin kendi adı |

3 Ekim'de eklenmeyenler (Yıldızlar, "Kağıtta çöz", video ders) **17 Ekim 2026'da ürün sahibinin kararıyla
eklendi** — aşağıdaki bölüm. Bekçi: `astra-final-ui.test.ts`, `continue-opens-lesson.test.ts`, `prep-title.test.ts`.

## Astra ile yan yana, 17 Ekim 2026 — eski "eklenmesin"ler geri alındı

Ürün sahibi: "geri kalanları tek tek en ince ayrıntısına kadar eksiksiz ekle". Bulgular ve sıra:
`docs/delivery/ASTRA-YAN-YANA-17-EKIM.md`. Simülasyon bölümü (/lab) **kapalı kalıyor**.

| Ne | Kural | Nerede |
|---|---|---|
| Yıldızlar | Kazanç tek satır (öğrenci, kaynak, ref) — aynı test iki kez saymaz; günlük hedef 50 (+25), haftalık seri (+100), davet (+100/+50), abone olan davetli (+300), okuldan katılım (+50), sohbet (günde bir, 3. mesajdan sonra 15), düello (Astra'nın okul maçının yeri). Sıralamada ad + soyadın baş harfi + okul; **Ayarlar'da gizleme** (ürün sahibinin kararı) | göç `20261017120000_stars.sql` (`award_stars`), `src/lib/stars/`, `stars-dialog.tsx` |
| Kâğıtta çöz | Yazılı denemede önce "Nasıl çözmek istiyorsun?"; kâğıt yalnız baskıda; Başla yazdırınca; fotoğraf en çok 10, cihazda küçültülür (4,5 MB gövde sınırı), saklanmaz; model yalnız işaret ve yazıyı okur, **çözmez**; not yine `/api/learning/exam/grade` | `paper-exam*.ts(x)`, `/api/learning/exam/paper-read` |
| Video ders | **Oynatıcıda birleşen video** (MP4 değil) ve **yalnız Plus** (ürün sahibinin kararları); senaryo öğretmen motoru kalıbında, sahne başına resim (`OPENAI_IMAGE_MODEL`) + ses; `VIDEO_GENERATE` 280 kredi. **1 dakika = 6-8 sahne, 85-115 kelime**: seslendirme saniyede ~1,64 kelime okuyor (178 kelime 1:48 çıktı); hedef kaçarsa düzeltme turu, yalnız sert sınır (70-140 kelime) videoyu düşürür | göç `20261017150000_prep_videos.sql`, `video-lesson.ts`, `video-run.ts` |
| Çok cevaplı soru | Yalnız hazırlığın konu testinde, tam bir soru, sonda; kısmi puan ekranda ("Kısmen doğru · %50"), kayıtlı puan tam sayı | `teacher-quiz.ts` (`multi`), `withOneMultiLast` |
| Kurulum | "Nasıl çalışmayı seversin?" çoklu seçim ve gerçekten kullanılıyor ("Önerilen" rozeti) | `learning_preferences.modalities`, `recommendedStudyTool` |
| Sınavlar / hazırlık sayfası | Astra düzeni: üç kutu ayrı sayfa, iki sütunlu ızgara, Yaklaşan/Geçmiş, Taslaklar; hazırlıkta sade üst çubuk (`minimalTop`), kahraman alanı, "Sıradaki" etiketi, hazırlık düzeyi beşgeni | `exam-prep.tsx`, `exam-prep-home.tsx` |
| Podcast | Diyalogda Kerem de anlatır (örnek, toparlama); soru-cevap türünde yine sorar | `podcast-formats.ts` |
| Yazılı deneme | Astra'nın kâğıdı gibi **çoktan seçmeli + açık uçlu** (%80 / %20; doğru/yanlış ve sayısal yer yok). Çoktan seçmeli test motorundan, açık uçlu sözlü motorundan (beklenen noktalar rubrik olur); **kod soruyu başka türe çevirmez** — şık silip doğru/yanlış yapınca "hangi grupta sınıflanır?" sorusuna Doğru/Yanlış şıkkı çıkmıştı. Açık uçlu cevabı tek model çağrısı ölçüt ölçüt, cevaptan **birebir alıntıyla** notlar; cevapta olmayan alıntı puan getirmez | `mock-exam/create.ts`, `mock-exam/open-grade.ts`, `grade-exam.ts` |

Canlı veritabanına göçler SQL ekranında uygulandı; panel `DROP POLICY` satırını "yıkıcı" sayıp onay
istiyor — yeni tabloda o satıra gerek yok, yazmayın.

### Tasarım: Astra'nın yazı ve renk sistemi birebir (17 Ekim 2026)

Ürün sahibinin kararı: yazı tipleri ve palet Astra'yla **birebir**; hazırlık sayfası iki sütun + 3B
düğüm; görseller **bize özgü** 3B set. Ölçümler ve 8 adım: `docs/delivery/TASARIM-ASTRA-17-EKIM.md`.

| Kural | Nerede |
|---|---|
| Dört yazı tipi: Figtree (metin), JetBrains Mono (etiket), Jersey 10 (karşılama, 404), Caveat ("hedef puan" ve 8 Kasım 2026'dan beri sohbetin "Ezber kodu" kutusu, ürün sahibinin kararı); `ui-monospace` ya da tırnaklı başlık yazmayın | `layout.tsx`, `tokens.css` (`--font-mono/pixel/hand`) |
| Koyu palet: zemin #0d0d0d, yüzey #141414 / #1f1f1f, çerçeve #242424 / #303030, mavi #4353f3; **durum renkleri altın değil** (seçili sekme gri cam, seçim mavi, ilerleme yeşil); sarı yalnız marka, Plus, yıldız, seri, "hedef puan" | `tokens.css` `.dark`, `--glass-bg` |
| Yazı ölçeği `--t-*` (başlık 600, -0.02em; etiket 500, +0.01em); yeni ara boyut (13.6, 16.8) uydurmayın | `tokens.css` |
| 3B simgeler `Icon3D` ile, ad listesi tek kaynak; yeni görsel aynı tarzda üretilir | `components/ui/icon-3d.tsx`, `public/illustrations/3d` |
| `.cp-exam-page` ders/test/hazırlık ekranlarında da var: liste genişliği yalnız `.cp-exam-page--list` | `parity-shell.css` |

Bekçi: `astra-design-system.test.ts`, `icon-3d.test.ts`, `node-result.test.ts`.

### Telefon denetimi (18 Ekim 2026) — 375 px'te her sayfa tek tek gezildi

Ürün sahibi: "kendi tarayıcında mobile uyumlu mu değil mi, her sayfayı tek tek kontrol et".
Yerleşik tarayıcıda 375×812, koyu tema, herkese açık 26 + giriş yapılmış ~90 sayfa (ders, test,
video, sohbet, stüdyo, yönetim dahil). Ölçüm her sayfada aynı betikle: belge genişliği, kırpılan
metin, 24 px'ten küçük dokunma alanı; sonra ekran görüntüsü. Dört gerçek hata çıktı, hepsi CSS:

| Hata | Neden | Düzeltme |
|---|---|---|
| "Geri"li üst çubuk 456 px (sohbet, podcast, düello, ara, müfredat, okulum, resmî, hazırlıklarım): sayfa yana kayıyor ya da avatar kırpılıyor | Daraltma yalnız `--focus` kabuğundaydı; `--exam` kabuğunda "Daha fazla" yazısı + 20 px boşluklar; kurucu çipi tek başına 79 px | `@media (max-width: 480px)` kuralı iki kabuğa; kurucu çipi telefonda gizli |
| Belgelerim 418 px | `.cp-docs` ızgara hücresi `min-width: auto` → tek satırlık dosya adı hücreyi büyütüyor | `.cp-docs { min-width: 0 }` |
| Kayıt sihirbazı 384 px | `.onboarding-ambient` ışık katmanı `inset` ile 1,5 rem yanlara taşıyor | yatay `inset: 0` |
| Video: kilit bilgi kutusu duraklatınca oynat düğmesine biniyor (223–313 / 299) | kutu %40'ta, orta düğmeler %50'de | kutu %24 (#303) |

Küçük: belge kartında "Sil" 13×16 ve "← Belgeler" 58×14 → 32 px; `/duello/KOD` büyük harf → küçük harfe
çevrilir. **Sorun çıkmayanlar:** ders ekranları (tablo kendi kutusunda yana kayar), test, sonuç,
podcast/düello kurulumu, stüdyo, araçlar, ödeme, profil/ayarlar, menüler ve yıldız/etkinlik pencereleri,
yönetim sayfaları (tablolar kendi kutusunda kayar; `/admin/adaptive` 622 px — hata ayıklama sayfası,
bırakıldı). Bekçi: `mobile-audit-guards.test.ts`; oturumlu e2e 390 px (`authenticated.spec.ts`, `E2E_USER_*` ister).

**Kurulum taslağı cihazlar arası (18 Ekim 2026, plan 2.3):** sihirbazın yarım taslağı tarayıcıda
(24 saat) **ve** sunucuda (`exam_wizard_drafts`, kullanıcı başına tek satır, yazma yalnız
`/api/learning/exam-prep/draft`). Açılışta ikisinden yeni olan alınır (`pickNewerDraft`); boş taslak
satırı siler; tablo ya da ağ yoksa tarayıcı kopyasıyla sessizce devam. Sınavlar sayfasındaki
"Taslaklar" kartı bu cihazda taslak yoksa sunucudakini gösterir. Bekçi: `exam-wizard-draft*.test.ts`.

### Paralel işler aynı ödeme anahtarını paylaşmaz

**2–17 Ekim 2026 yazılı deneme yalnız ilk konunun sorularıyla çıktı** (Pediatri'de 10 sorudan 1).
Deneme her konu için ayrı öğretmen üretimi başlatıyor, hepsine aynı `idempotencyKey`'i veriyordu;
kredi sistemi anahtarı ilk işe veriyor, ötekiler `operation_in_progress` / `operation_completed` alıp
**sessizce boş** dönüyordu. Ekranda yalnız "Planlanan 10 sorudan 1'i hazırlandı" görünüyordu.

| Yapmayın | Yapın |
|---|---|
| Bir işin parçalarına aynı anahtarla ayrı ayrı `reserveCredits` | Krediyi bir kez ayırın, parçalara `heldReservationId` verin (`runTeacherQuiz`, `runWithTeacherModel`); en az bir sonuç varsa kesinleştirin, yoksa iade |
| Parça başına yeni anahtar | Öğrenciden parça sayısı kadar ücret keser (16 konu × deneme ücreti) |

Bekçi: `mock-exam-charge.test.ts` (gerçek kredi davranışını taklit eder; eski kodla 16 sorudan 1'i üretir).

**Aynı içeriğe aynı anahtar doğru, ama anahtarı alamayan istek düşmez — bekler (19 Ekim 2026).**
Podcast sesi: oynatıcı aynı sese 5 sn arayla iki istek attı (kayıt tazelenince bölümler yeni diziyle
geldi, ses etkisi yeniden koştu). İlk istek 14 sn'de sesi üretip krediyi düştü; ikincisi
`credit_reserve`'den `operation_in_progress` alıp "Ses şu an üretilemedi" dedi — öğrenci ödediği sesi
duymadı. Şimdi `synthesizeCharged` bu cevapta öteki işin bitmesini bekleyip sesi önbellekten bedava
veriyor (`waitForInFlightAudio`); oynatıcı ses isteğini içerik anahtarına bağlıyor (`chaptersKey`),
kaldığı-yer anahtarı isteği yenilemiyor. Runbook: `docs/ops/podcast-ses.md`. Bekçi:
`audio-credits.test.ts`, `podcast-audio-once.test.tsx`.

---

## Ürün öğrenci-only — veli ve öğretmen paneli yok

**`3e666f6` (29 Ağustos 2026)** veli ve öğretmen arayüzünü tümüyle emekli
etti: `/ogretmen-paneli/*`, `/odevlerim/*`, `/onboarding/veli`,
`/onboarding/ogretmen` silindi, kayıt sihirbazından veli/öğretmen adımları
çıkarıldı, `/ogretmenler-ve-profesorler-icin` emekli rota oldu (middleware
`/ogretmen`'e gönderiyor; oturumsuz ziyaretçi `/giris`'e düşer — e2e
`auth.spec.ts`). "Veli tarafını düzeltelim" denince önce bu satır okunmalı.

Bugün geriye kalanlar (4 Eylül 2026 itibarıyla doğrulandı):

| Kalan | Durum |
|---|---|
| `/siniflar` | **Öğrenci** sayfası — öğrenci sınıf kurar ya da koda katılır. Öğretmen paneli değil. |
| `verified_teacher` rolü | Hâlâ iş görüyor (quiz üretiminde daha yüksek sınır). Yalnızca yönetim panelinden elle veriliyor. |
| `/admin/ogretmen-basvurulari` | Duruyor ama **yeni başvuru gelmiyor** — form ve API kaldırıldı. Bekleyen kayıt yok (20 Ekim 2026'da bakıldı: tek kayıt 28 Ağustos'ta onaylanmış). |
| `parent_payment_requests` | Yaşıyor ve öğrenci tarafı: "veliden ödeme iste". Astra'da bu yok, bizde çalışıyor — bilerek duruyor. |
| **Velime ödeme linki** (29 Ekim 2026, ürün sahibinin kararı) | Öğrenci-only kuralının tek istisnası: veli **hesap açmadan**, imzalı 3 günlük bağlantıyla öğrencinin planını öder (`/odeme/veli/[token]`). Veli paneli yok; veli hiçbir öğrenci verisini görmez (yalnız ad ve plan). Ayrıntı: "Paket F" bölümü. |
| `src/lib/parent/link-status.ts`, `profile.ts` | Canlı: veli bağlama ve veli profili kaydı hâlâ kullanılıyor. |

**Astra karşılaştırması (4 Eylül 2026, siteden doğrulandı):** Astra'da veli
paneli, öğretmen paneli, okul/kurum planı ve aile planı **yok**. Pazarlama
sitesinde yalnızca öğrenci sayfaları var; "ebeveyn" kelimesi tek bir yerde,
yorum başlığında geçiyor ("Ebeveynler ve öğrenciler ne düşünüyor?").
"Öğretmen" her yerde yapay zekâ öğretmeni anlamında. Ödeme sayfasında iki
ücretli kademe var (Plus, Sigma), veliyle ilgili hiçbir şey yok.

**Bu yüzden 4 Eylül'de temizlendi:** `coach-context`, `coach-quota`,
`constants`, `child-profile`, `child-summary`, `plus-children`,
`plus-href`, `study-days`, `teacher/ai-tools-catalog`,
`TeacherApplicationForm`, `/api/teacher/apply`,
`/api/teacher/bootstrap-class` — 567 satır ölü kod. Son ikisi arayüzden
erişilemeyen ama canlı POST uçlarıydı; `bootstrap-class` ayrıca
`/api/student/create-class`'ın hız sınırı olmayan bayat kopyasıydı.

Veritabanı tabloları bilerek duruyor — arayüz geri gelebilir, veri gelmez.

---

**Geri alınmış özellikler — yeniden yazmayın:** `13a175e` "Uygulamalar"
bölümünü tümüyle kaldırdı (34 simülasyon, 5 mini oyun, günün bulmacaları,
liderlik tablosu, AI uygulama üreteci). Yerine 12 araçlık `/araclar` geldi;
`/uygulamalar` kalıcı yönlendirme. Veritabanı tabloları (`lab_app_plays`,
`daily_puzzles`, `user_apps` …) bilerek duruyor — arayüz geri gelir, veri gelmez.

**11 Eylül 2026 — karar bir kez daha soruldu, aynı kaldı.** Astra paritesi
turunun sonunda "Astra'da `/lab` var, bizde yok" maddesi ürün sahibine açıkça
soruldu; cevap **geri getirilmesin** oldu. Gerekçe değişmedi: 34 simülasyonun
öğrenciye ne öğrettiği ölçülemiyordu, yerine gelen 12 araçlı `/araclar` ölçülebilir
iş yapıyor. Bu satır tartışmayı kapatmak için duruyor — bir sonraki parite
turunda bu maddeyi yeniden açmayın.

---

## Ödeme: otomatik yenileme bugün açılamıyor — mimari engel

**17 Eylül 2026'da PayTR'nin kendi dokümanından doğrulandı.** "Auto renew
açalım" istendiğinde bakılacak yer burası; cevap "yetki bekliyoruz" değil.

Kullandığımız **iFrame API'nin kart saklama parametresi yok** — `store_card`,
`utoken`, `ctoken` iFrame token isteğinin parametre listesinde geçmiyor. Kart
saklama tümüyle **Direkt API** başlığının altında ve Direkt API'de kart
numarası ile CVV **kendi sunucumuzdan** PayTR'ye gidiyor: PCI-DSS kapsamı.

Yani Non3D yetkisi alınsa bile saklanacak bir kart olmuyor. Engeller kodda
tek yerde: `src/lib/payments/paytr-capability.ts` → `RECURRING_BLOCKERS`,
`/admin/sistem` sayfasında tablo olarak görünüyor. Aynı dosyadaki
`AUTO_RENEW_SUPPORTED` **tek kaynak**: `false` durduğu sürece bir bekçi test
sözleşme metninin "otomatik olarak yenilenmez" demeye devam ettiğini tutuyor.

**Sıra önemli:** önce Direkt API + kart saklama + Non3D yetkisi, en son
sözleşme metni ve `AUTO_RENEW_SUPPORTED`. Tersi yapılırsa sözleşme
tutulamayan bir söz verir — abonelik sessizce biter, vaat edilen tahsilat hiç
olmaz. Ayrıntı: `cortex-plus/docs/delivery/PAYTR-ABONELIK.md`.

Mağazada yetkinin gerçekten olup olmadığı artık tahmin değil:
`probePaytrRecurring()` kart saklama servisine var olmayan bir kullanıcı için
liste soruyor (para hareketi yok) ve cevabı `/admin/sistem`'e yazıyor.

**Karar park edildi (17 Eylül 2026):** "Direkt API'ye geçip PCI'ı kabul
edelim mi" sorusu ürün sahibine soruldu; cevap **önce PayTR'ye soralım**
oldu. Talep **3 Ekim 2026'da gönderildi** (Mağaza Paneli → Destek, Teknik Destek /
Entegrasyon, mağaza 747272): `cortex-plus/docs/delivery/PAYTR-DESTEK-TALEBI.md`
— dört soru ve her cevabın ne değiştireceği yazılı. Cevap panelde "Destek
Talepleriniz" altında ve hesabın e-postasına gelir.

**PayTR cevap verdi (5 Ekim 2026):** abonelik yalnız **Direkt API + Non3D** ile;
hazır aylık çekim yok (zamanlayıcı bizde), ödeme sayfası ve taksitler de bizde;
geçiş PayTR onayına bağlı; 3D'siz itirazda ispat yükü bizde. **Ürün sahibi 8 Ekim'de
başvurmaya karar verdi**, talep gönderildi (Direkt API Talebi; ilk ödeme 3D, yalnız
yenilemeler Non3D; PCI seviyesi soruldu). **Onay gelene kadar hiçbir şey
değişmiyor:** iFrame, hatırlatmalı elle yenileme, "otomatik olarak yenilenmez",
`AUTO_RENEW_SUPPORTED = false`. Ayrıntı ve onay sonrası sıra aynı belgede.

**8 Kasım 2026, panel okundu:** PayTR 9 Ekim'de "inceleme için test giriş bilgisi" istedi; o günden beri
**hiçbir yazışma yok**, inceleme hesabı açılmamış, yetki verilmemiş (panel yalnız iFrame API gösteriyor).
"Otomatik yenileme + 3 günlük ek süre + kart silme + hukuki metin" paketi istendi; ürün sahibi **"önce PayTR'yi
aç"** dedi: kod yazılmadı, plan `PAYTR-ABONELIK.md` → "Onay sonrası uygulama planı", gönderilecek cevap ve
inceleme hesabı tarifi `PAYTR-DESTEK-TALEBI.md` → "Durum". `RECURRING_BLOCKERS`'ta dördüncü madde bu bekleyişi
`/admin/sistem`'de gösterir. İki tuzak: `cortexplus+paytr@` ile kayıt 409 verir (`+etiket` kutuya katlanır, kurucu
hesabı var) → ayrı yerel adlı takma ad; iFrame API'de `store_card` yok, ilk ödeme de Direkt API kart formuyla alınır.

**20 Kasım 2026, panel okundu:** 8 Kasım'da ürün sahibi test hesabı `cortextestt@gmail.com` ile girişi panelden gönderdi; PayTR
**9 Kasım'da "E-posta veya şifre hatalı"** diye döndü ve bu 11 gün fark edilmedi (hesap sağlam, şifre çalışıyor; muhtemelen cümle
sonundaki nokta karıştı). 20 Kasım 23:05'te bilgiler ayrı satırlarda yeniden gönderildi; PayTR'nin incelemesi bekleniyor. Tarihçe
ve sıradaki adım: `PAYTR-DESTEK-TALEBI.md` → "Durum (20 Kasım 2026)". Panel listesi açılışta yalnız son haftayı gösterir;
cevabı kaçırmamak için tarih aralığını geriye kaydırarak bakın.

## Ücretsiz katman (3 Ekim 2026) — günde bir ders, bir hazırlık, toplam 5 sayfa

> **Güncel (bu bölümün sayıları değişti):** 24 Ekim'den beri sayaçla (haftada 3 ders, günde 3 mesaj, günde 1 fotoğraf;
> "Kredi v3"), 31 Ekim'den beri belge sınırı **25 sayfa** ve her hazırlığın **1. konusu** açık ("Paket J1" #3).
> 11 Kasım 2026'dan beri ilk dersin adımları ders sayacından düşmez ve sınav sabahı kâğıdı Plus'ta
> ("Misafir ana sayfası ve süresiz ilk ders"). **Aynı akşam haftalık 3 ders hakkı kalktı: ücretsiz hesap = tek ders**
> ("Ücretsiz hesap = tek ders"). Bu dosyada "haftada 3 ders" yazan eski satırlar tarihçedir.

Ürün sahibinin kararı, aynı gün Astra'nın ücretsiz hesabı ölçülerek: Astra'da
**tek sohbet mesajı günlük hakkın %64'ünü** yedi; ikinci mesajla hak doldu,
üçüncüsünde cevap bulanık + geri sayımlı yükseltme kapısı çıktı. Sayaç %0'dayken
bile ücretsiz hesap yeni hazırlık kuramıyordu.

| Kural | Nerede |
|---|---|
| ~~Günlük hak 6 kredi~~ → **24 Ekim 2026'dan beri sayaç:** haftada 3 ders, günde 3 mesaj, günde 1 fotoğraf; günlük kredi 0 (aşağıdaki "Kredi v3") | `free-meters.ts`, göç `20261024121000` |
| **Bir** sınav hazırlığı ("Hedef puan" kaydı sayılmaz); ders seçilince kapı | `free-prep-limit.ts`, sihirbaz + sohbet + okul kopyası |
| Hesap başına **toplam 5 sayfa** (31 Ekim 2026'dan beri 25) belge işleme (silinenler dahil); fazlası işlenmez, "ilk N sayfa işlendi" yazar | `free-pages.ts`, `pdf-ingestion.ts`, `pipeline.ts`, `documents.source_page_count` |
| Resim sayfası hakkı dolunca belge **reddedilmez**; o sayfalar atlanır | `scan_pages_skipped` |
| Konu haritası, kurulum sohbeti ve ücretsizde belge işleme **ders hakkından yemez** | `generateJson({ chargeCredits: false })` |
| Kapıda geri sayım + "neden ücretsiz değil" | `upgrade-sheet.tsx` |

Sayılar tek yerde: `src/lib/billing/free-tier-copy.ts`. Kampanya bandı kurulmadı
(karar: şimdilik değil; `/admin/promosyonlar` hazır). Bekçi: `free-tier.test.ts`.

**Ücretsiz akışı denemek için test hesabı açmayın:** `/admin` → "Ücretsiz gibi gör"
(8 Ekim 2026). Kurucu hesabı o an ücretsiz öğrenci gibi sınırlanır: 24 Ekim 2026'dan beri ücretsiz
sayaçlarla (önizleme açılınca sıfırlanır; günlük kredi 0, cüzdana dokunmaz), belge ve hazırlık sınırı yalnız önizleme
başladıktan sonra eklenenleri sayar. Kapatma düğmesi öğrenci ekranlarının üstündeki
şeritte. Yeni bir yönetici muafiyeti eklerken `isAdminUser` değil `billingExempt`
kullanın, yoksa önizleme o noktada sınırı atlar. Bekçi: `free-preview.test.ts`.

## Kredi sistemi v2 (8 Ekim 2026) — 1 kredi = $0,001, Plus ayda 7.200

Ürün sahibinin kararı: tek sayaç, **Astra'dan fazla kullanım**, yoğun öğrencide
**%50 kâr**. Astra Plus canlıda ölçüldü (1 mesaj aylık hakkın %0,05'i → ≈2.000 mesaj;
1 ders %0,26–0,45 → 220–380 ders); bizde Plus ayda 2.400 mesaj ya da 1.200 ders.
Hesap, tablo ve kararlar: `docs/delivery/KREDI-SISTEMI.md`. **24 Ekim 2026: fiyatlar v3** (ders 30, test 10,
mesaj 3; Plus ayda 240 ders ya da 2.400 mesaj) — aşağıdaki "Kredi v3" bölümü.

| Kural | Nerede |
|---|---|
| Her işin kredisi ölçülen maliyetinden (mesaj 3, ders 6, test 4, podcast 12, sözlü 8, deneme 15) | göç `20261008120000`, `price-table.ts` |
| Podcast, sözlü, sesli sohbet kendi koduyla (eskiden ders ya da sohbet fiyatındaydı) | `PODCAST_GENERATE`, `ORAL_EXAM_GENERATE`, `VOICE_TURN` |
| Belge sayfa başına: metinli 2, taranmış +6; hak yetmezse yettiği kadar sayfa | `pdf-ingestion.ts`, `process/route.ts`, sihirbazda önceden "%X" |
| Büyük belgenin konu haritası luna (gpt-4.1'de 100 sayfa $0,30 idi) | `OPENAI_OUTLINE_LARGE_MODEL` (eski ad Vercel'de kalsa da okunmuyor) |
| Öğrenci kredi sayısı görmez; hak somut sayıyla anlatılır, "kat" yazılmaz | `allowanceWorkLine` |

Bir işin bedelini değiştirirken önce `ai_usage_events`'ten yeniden ölçün; göç ve
`price-table.ts` birlikte değişir. Bekçi: `credit-system-v2.test.ts` (göçü PGlite'ta
çalıştırır), `tutor-surface-credits.test.ts`.

## Satıcı bilgileri: bir alan bilerek yayınlanmıyor

Vergi levhasından girildi (`src/lib/legal/seller.ts`): **Mukadder Önder**,
şahıs işletmesi, Bafra / Samsun, vergi dairesi **Bafra**, iletişim
`cortexplus@cortexplus.app` ve telefon.

**Telefon yayınlanıyor (20 Eylül 2026'dan beri):** PayTR canlı onayı sitede
telefon istedi; o güne kadar "kişisel numara yayınlanmasın" kararı vardı,
onayla birlikte kalktı. `missingSellerFields()` telefonu zorunlu sayar.

**Yayınlanmayan — ürün sahibinin kararı, eksiklik değil:**

| Alan | Neden |
|---|---|
| Vergi kimlik numarası | Şahıs işletmesinde bu numara T.C. kimlik numarası; herkese açık olması gerçek bir gizlilik riski. Vergi dairesi gösteriliyor. |

`ACCEPTED_OMISSIONS` altında gerekçesiyle duruyor ve `missingSellerFields()`
bunu eksik saymıyor — saysaydı hukuki sayfaların başında sürekli kırmızı
uyarı dururdu ve uyarı anlamını yitirirdi. Kabul edilen risk: bir denetimde
eksik sayılabilir.

---

## Vercel Hobby: en fazla 2 cron, her biri günde 1 kez — aşarsan HİÇBİR deploy çıkmaz

> **Kasım 2026: Vercel Pro'ya geçildi.** Bu sınır Hobby içindi. Yine de yeni bir zamanlanmış iş açmadan önce Vercel
> panelinde Pro'nun cron sınırını doğrula; işi mevcut günlük cron'a bağlamak hâlâ en sade yol ve bekçi test
> (`uat-gate-guards.test.ts` "vercel.json cron kotası") 2 cron'u tutuyor — kuralı gevşetmek ürün sahibinin kararı.

**23 Eylül 2026'da dört commit main'e gitti, hiçbiri yayına çıkmadı.** Vercel'de
ne READY ne ERROR kaydı vardı; tek iz GitHub commit statüsündeki "Deployment
failed" ve `vercel.link` kısaltmasının açıldığı sayfaydı:
`vercel.com/docs/cron-jobs/usage-and-pricing`. Sebep: `vercel.json`'a üçüncü ve
**saatlik** bir cron (`/api/cron/data-deletion`, `30 * * * *`) eklenmişti.
Hobby plan 2 cron ve günde 1 çalışma ile sınırlı; kota aşımında Vercel
deploy'u **oluşturmadan** reddediyor. Build, typecheck, test ve e2e bunu
göremez — hepsi yeşildi.

| Yapmayın | Yapın |
|---|---|
| `vercel.json` `crons`'a üçüncü giriş eklemek | İşi mevcut günlük cron'un içine bağlayın (veri silme kuyruğu `subscription-renewal` içinde çalışıyor) |
| Saatlik/dakikalık cron (`*` dakika ya da saat alanında) | Dakika ve saat sabit rakam olsun (`0 6 * * *`) |
| Push sonrası "deploy oldu" varsaymak | `gh api repos/cortexplus55/burhancortexplus/commits/<sha>/status` — `Vercel` statüsü `failure` ise `target_url`'i takip edin |

Bekçi test: `tests/unit/uat-gate-guards.test.ts` → "vercel.json cron kotası".

## Tek geçiş (26 Ekim 2026) — bölüm ve soru silinmez

Yazar tek çağrıda yazar. Denetçi, avukat ve kavramı baştan yazma turu yok. JSON bozulursa o parça bir kez daha istenir; sayı eksikse yalnız eksik kadar bir çağrı daha yapılır. Ayrışan taslak öğrenciye gider: `missingConcepts` ve "Bu bölüm bu sefer yetişmedi" üretilmez. İnce notta `origin: "curriculum"` alt konu açılır; belge dışı sınav bilgisi "Sınav Müfredatı Tamamlaması" kutusundadır. Hazırlık yüzdesi çalışılmamış konuyu 0 sayan hâkimiyet ortalamasıdır. Sözlüde kesintiye yalnız hakem modeli karar verir; kod hakemin puanını düşürmez ("Paket H", 29 Ekim 2026). İstisna (30 Ekim): ders bitince `diagram_card` yoksa tek küçük tamamlama çağrısı yapılır; kapsam açığı (omurga başlığı, kilit bilgi, terim) kaldıysa yalnız eksikleri öğreten en çok iki ekran isteyen tek küçük çağrı yapılır ("Canlı tur (30 Ekim 2026)", kör öğrenci deneyi).

## Öğretmen ders motoru (2 Ekim 2026) — eski onarım zinciri silindi (3 Ekim 2026)

Belgeli sınav hazırlığı dersleri öğretmen motorundan geliyor: temiz sayfa metni (`document_pages.clean_text`) → tek öğretmen
istemi (`teacher-lesson.ts`) → kavram kavram model denetimi → yalnız sorunlu kavramın düzeltilmesi
(18 Ekim 2026'dan beri, aşağıdaki "Ders hızı" bölümü).
**Kod ders metnine hiçbir şey eklemez** — "Kaynak:" satırı, kalıp özet, dolgu
soru yok. Düzelmeyen kavram öğrenciye gitmez: bir kez baştan yazılır (18 Ekim 2026), o da geçmezse atılır ve
bitiş ekranında adıyla söylenir (`missingConcepts`); **19 Ekim 2026'dan beri ilk kavram için de aynı** — hiçbir kavram geçmezse ders bir kez baştan yazılır, o da olmazsa kredi iade (aşağıdaki "İçerik üretilemedi demez" bölümü).
Gerekçe ve altın deneme sonuçları: `docs/delivery/ICERIK-KALITE-YOL-HARITASI.md`.

| Yapmayın | Yapın |
|---|---|
| Kötü bir dersi kodla "onarmak" | İstemi ya da denetimi düzeltin, sonra altın denemeyi (`tests/unit/_tmp/golden-lesson.test.ts`, yerel) yeniden koşun |
| Kaynaktaki bozuk cümleyi kopyalatmak | Yazar kaynağın kendi örnekleriyle tutarlı anlamı sessizce yazar; denetçi bunu sorun saymaz |
| Yazar ve denetçiye farklı kural vermek | Bir kural eklenince ikisine de eklenir — çelişirse düzeltme turu hiçbir şey değiştirmez |

Belgesiz hazırlık dersleri de aynı motordan (`mode: "topic"`): aynı akış, kaynak
kuralı yerine doğruluk kuralı, denetçi doğruluğa bakar. Hazırlık sohbeti de öğretmen
yolunda (`teacher-tutor.ts`), öğrencinin seçtiği moda göre; **varsayılan mod 9 Ekim 2026'dan beri
"Belgem + genel bilgi"** (belgede olmayan bilgi "Genel bilgiden:" etiketiyle, Faz 5 kararı).

**2 Ekim 2026: bütün içerik öğretmen motorlarında** (ürün sahibinin kararı). Hepsi
aynı kalıp: temiz çekirdek sayfalar (dersle aynı sayfalar) → tek öğretmen istemi →
öğeyi **önce kendisi çözen/cevaplayan** model denetimi → sorunlu öğenin düzeltilmesi
ya da elenmesi → yetmezse içerik gösterilmez, kredi iade. Kod metne dokunmaz; yalnız
biçim (başlık yazımı, gösterim/seslendirme) ve sıra (şık karıştırma, zor kart önce).

| İçerik | Dosya |
|---|---|
| Ders (belgeli + belgesiz) | `teacher-lesson*.ts` |
| Hazırlık sohbeti (`TUTOR_ENGINE`) | `teacher-tutor*.ts` |
| Konu testi, tuzak, yazılı deneme, son kontrol, odaklı pratik, soru-cevap, deneme sınavı, düello, tanışma, tanı, test aracı | `teacher-quiz*.ts`, `exam-quiz-generate.ts` |
| Podcast (5 tür) | `teacher-podcast*.ts` |
| Kartlar, aralıklı tekrar | `teacher-cards.ts` |
| Doğru/yanlış, sözlü deneme | `teacher-practice.ts` |
| Kavram birimi (`TOPIC_UNITS_ENGINE`) | `concept-units*.ts` |

Ortak parçalar: `teacher-item-loop.ts` (yedekli taslak, öğe öğe denetim, düzeltme),
`teacher-engine-run.ts` (kredi kabuğu). Çoktan seçmeli şıklar soru metnine bağlı
sabit sırayla karışır — model doğru cevabı neredeyse hep ilk şıkka yazıyordu.

**Eski taslak + onarım zinciri 3 Ekim 2026'da silindi** (ürün sahibinin kararı;
~8.200 satır: `lesson-repair`, `lesson-teach`, `lesson-quality-pipeline`, eski
test zinciri, `/calis` oturumu, `LESSON/QUIZ/PODCAST/CARDS/PRACTICE_ENGINE`
anahtarları). Çekirdek sayfası bulunamayan belgeli içerik yazılmaz:
`source_unavailable`, kredi düşmez. Eski zincirin canlı hatalardan çıkmış
kuralları (aralık uçları, iki doğru kural yan yana şık) `teacher-quiz.ts`'in yazar
ve denetçi istemine taşındı. Kötü içerik için kod onarımı geri getirilmez — istem
ya da denetim düzeltilir.

**Araçlar da öğretmen motorunda (3 Ekim 2026, #242):** `/araclar` kartları, podcast,
sözlü deneme, sesli ders/sesli sözlü ve ders podcast'i aynı motorlardan;
kaynak `studio-teacher-source.ts` (belge seçiliyse konunun sayfaları, değilse konu
modu). Eski `generateJson` taslak yolu bu uçlardan kalktı.

**Sıradaki ders önceden yazılıyor (3 Ekim 2026, #243):** öğrenci bir dersi açınca
aynı konunun yolundaki sonraki ders (18 Ekim'den beri: yoksa sıradaki konunun ilki; hazırlık
kurulunca da ilk ders) arka planda yazılır, `exam_prep_prefetch`'te
bekler. **Kredi yalnız öğrenci açınca düşer**; açılmayan dersin model maliyeti
bizde (kullanım `LESSON_PREFETCH` koduyla). Arka plan isteği öğrencinin çerezini
taşımaz — Supabase yenileme anahtarını iki istekte kullanmak oturumu düşürebilir;
sunucu imzalı kısa ömürlü başlık (`lesson-prefetch.ts`) taşır. Öğrencinin aşinalık
cevabı başka kuşaktaysa (yeni/duymuştum · temel · iyi/güvenli) hazır ders atılır,
yeniden yazılır. Bekçi test: `lesson-prefetch.test.ts`.

**Ders biçimi LessonV3: Ders → Ekran → Blok dizisi (16 Ekim 2026, ürün sahibinin kararı).**
Yeni dersler `format: 3` yazılır (`lesson-v3.ts`): her ekran sıralı bloklar (`text`,
`formula`, `procedure`, `table`, `cards`, `note`, `diagram`, `example`, `check`); bir
kavram 2-3 ekrana yayılabilir (`concept` aynı kalır). Kayıtlı V2 dersler veritabanında
olduğu gibi durur, okunurken çevrilir.

| Kural | Neden |
|---|---|
| **Ekran i = bölüm i** ve **ekran başına bir soru** (ilk `check` bloğu) | Cevaplar (`lessonAnswers[i]`), `grade-check`'in `sectionIndex`'i, puanlama ve tekrar soruları değişmeden çalışsın |
| Ders okuyan her yer `readLessonV3` (ekran) ya da `readLessonV2` (metin/puan görünümü) ile okur; `lessonV2Schema.safeParse` ile değil | Kayıtta iki biçim var; doğrudan V2 ayrıştırma V3 dersi sessizce boş sayar (podcast dersi görmez, sohbet bağlamı kaybolur) |
| İstemci `lessonFormat: 3` gönderir; göndermeyen V2 paketi alır (`sealStoredLesson`) | Yayın sırasında açık kalan eski sekme V3'ü okuyamaz, ders boş açılmasın |
| V3 mühür/oynatma kodu `lesson-play-v3.ts`'te, `lesson-play.ts`'te değil | `teaching-standards → lesson-play → lesson-v3 → teaching-standards` döngüsü şemaları yarım yükler; bütün test dosyaları içe aktarmada düşer |
| Soru ilk bloksa "önce dene": sonraki bloklar cevaptan sonra açılır | Gövde sorunun altında cevabı veriyordu (#259) |

Bekçi testler: `lesson-v3.test.ts` (çeviri, gidiş-dönüş), `lesson-v3-zscore.test.tsx`
(Z-skoru / hedef boy örneği: iki ekranlı kavram, blok sırası, mühür, V3 yapı kuralları).

**Belgede olmayan bilgi: yalnız etiketli (16 Ekim 2026, ürün sahibinin kararı).** Astra
aynı PDF'te belgede olmayan sınav bilgisini "metinde belirtilmiştir" diye veriyordu. Bizde
kaynak kuralı kesin kalır; tek istisna etiketli ve denetlenmiş genel bilgi:

| Yüzey | Biçim | Denetim |
|---|---|---|
| Ders | `note` bloğu, tone `general`, başlık "Genel bilgi: …", en çok 2; soru/özet/doğrusu buna dayanmaz | Denetçi H (yüksek) |
| Podcast | Cümle "Belgende geçmiyor ama bilmen iyi olur:" ile başlar, en çok 2 | Denetçi F (yüksek) |
| Sohbet | "Belgem + genel bilgi" modunda "Genel bilgiden:" paragrafı | Öğretmen denetimi |

Etiketsiz dış bilgi hâlâ hata (A). Yalnız belgeli içerikte; belgesiz hazırlık zaten konu bilgisiyle yazılır.

### Ders hızı (18 Ekim 2026) — akışlı yazım, kavram kavram denetim, parça parça açılış

**17 Ekim'de canlı bir ders ~4 dk sürdü ve "oluşturulamadı" dedi:** her düzeltme turu dersin
tamamını baştan yazıyordu (tur başına ~60 sn) ve tek bir eşik itirazı bütün dersi attı. Ürün
sahibinin kararları: ders ~10 sn'de açılsın, kalite düşmesin; **hızlı işlem (Fast mode) öğrencibeklerken herkese** (önce yalnız Plus'tı; canlıda ücretsiz öğrencinin ilk ekranı 18 sn çıkınca aynı
gün herkese açıldı; önceden yazım normal işlemde); ders parça parça açılsın; önceden hazırlama genişlesin. Ölçümler ve altın kıyas:
`docs/delivery/DERS-HIZI-18-EKIM.md`.

| Yapmayın | Yapın |
|---|---|
| Düzeltme turunda dersin tamamını yeniden yazdırmak | Yalnız sorunlu kavramı (`fixPartUserPrompt`); dönmeyen ekran yerinde kalır (`mergePartScreens`) |
| Tek bir itiraz yüzünden bütün dersi atmak | Düzelmeyen kavram bir kez baştan yazılır (`rewritePartUserPrompt`; yama aynı yerde takılıyordu); o da geçmezse atılır ve öğrenciye söylenir; ilk kavram da dahil (19 Ekim 2026) — hiçbir kavram geçmezse ders bir kez baştan yazılır |
| Kavramı sessizce atıp "Dersin tamamı bu kadar" demek | `missingConcepts` → "Dersin hazır olan kısmı bu kadar · Bu bölüm hazırlanamadı: …"; yeniden yazım sürerken yayımlanan kısım 40 sn'de bir tazelenir (takıldı sayılmasın) |
| Yazarı her itirazı kabule zorlamak ("listedeki her alanı değiştir") | Yazar gerekçeyle itiraz eder (`disputes`), denetçi tartar; kod kuralları (`[yapı kuralı]`) itiraz edilemez |
| Eksik ayrıntıyı ("şunu belirtmiyor") ciddi saymak | `CALIBRATION`: eksiklik ifadeyi yanlış yapmıyorsa düşük önem |
| Açıklamada şıklara sırayla gönderme ("ilk seçenek …") | Şıklar karışık gösteriliyor: `OPTION_ORDER_RULE` yazar + denetçi + kod, ders ve testte |
| Yazarı varsayılan düşünmeyle çalıştırmak | Yazar akışla ve `reasoning_effort: "low"`; denetçi varsayılan; ilk kavramın düzeltmesi düşük, sonrakiler varsayılan |
| Ders bitmeden öğrenciye bir şey göstermemek | İlk denetlenmiş kavram `building: true` ile döner; kalanlar `after` ile aynı kayda, ekran `action: "progress"` sorar |
| Denetlenmemiş ekranı göstermek | Kavramlar sırayla ve yalnız denetimden geçince yayımlanır; giriş kartında gelecek kavramların yalnız adı |
| Önceden yazımı süren dersi açılışta ikinci kez yazdırmak | Devral (`peekBuildingPrefetch`, `adoptedPrefetch`); kredi yazım bitince kesinleşir |

**Hep bir adım önde (18 Ekim 2026, ürün sahibinin kararları):** hızlı işlem pahalı; öğrenci
beklemesin diye içerik önceden yazılır, hızlı işlem yalnız hazır içerik yoksa çalışır.

| Kural | Nerede |
|---|---|
| Her açılış yoldaki sıradaki hazırlanabilir etkinliği yazdırır (ders, test, doğru/yanlış, kartlar, podcast, sözlü; ~~yalnız yolun kesin penceresi: 2 adım, `PATH_LOOKAHEAD` — 20 Ekim 2026'ya kadar 3~~ **30 Ekim 2026'dan beri** penceredeki ilk adım + penceredeki podcast + sıradaki **iki ders**, aradaki adımlar sayılmadan — "Canlı tur (30 Ekim 2026)"). Zayıf nokta, odaklı pratik, son kontrol, aralıklı tekrar kayıtlardan anında kurulur — önceden yazılmaz | `PREFETCH_KINDS`, `requestNextPrefetch` (rotada tek tetik), `prefetchTargets` |
| Hazırlık kurulunca ve hazırlık sayfası her açıldığında "Sıradaki" hazır değilse yazılır | `requestPrepPrefetch` |
| Önceden yazım kredisiz (`charge: false`, kullanım `LESSON_PREFETCH` / `CONTENT_PREFETCH`); kredi açılınca düşer | ders, test, kart, podcast, sözlü kabukları |
| Hazır içerik yalnız seçim anahtarı tutarsa verilir (zorluk; podcast süresi; sözlü soru sayısı, konu, öğretmen tipi); tutmazsa atılır, yeniden yazılır | `prefetchVariant` |
| Aşinalık kurulumda bir kez sorulur, bütün konulara yazılır; açılışta sorulmaz ("Düzey: … · Değiştir"). Ruh hali **günde bir kez** sorulur (19 Ekim 2026; bugün verildiyse kart atlanır, `todayMood`), yalnız kaydedilir — içerik üretimine nötr gider (sözlüde öğretmen tipi kalır) | `exam-create-wizard`, `exam-create-chat`, `create/route.ts` |
| "Dersi tekrarla" aynı dersi yeni kayıtta açar (anında, kredisiz, şıklar başka sırayla); "Farklı anlat" yeniden yazdırır | `lesson-replay.ts`, `?tekrar=1` |
| Önceden yazılan podcast önbelleğe girmez (açılmadan ücretsiz dinlenmesin) | `writePodcastCache` koşulu |
| **Isınma (19 Ekim 2026):** öğrenci ders düğümünü açıp ruh hali / aşinalık ekranına gelince istemci bir kez `action: "warm"` ister; sunucu yazımı hemen ve kredisiz başlatır (**23 Ekim 2026'dan beri normal işlemde**, ürün sahibinin kararı: ısınma açılmayan derste de ödeniyordu, hızlı işlem iki kat fiyat) (bitmiş düğüm de — "Farklı anlat"; yalnız süren kayıt ya da hazır/taze yazım varsa atlar); "Ders oluştur" yazımı süren dersi devralır. Ölçüm: soğuk ilk ekran 13-15 sn'nin ~2,8 sn'si rota, 7,8 sn'si motor (ilk jeton 3,8), kalanı yanıt/çizim; kartlarda geçen 5-10 sn yazıma kazandırılır | `requestNodePrefetch(…, { warm: true })`, `nodeHasOpenAttempt`, `exam-node-session.tsx` ısınma etkisi |

Takılı yazım: 120 sn ilerlemezse ders olduğu kadarıyla kapanır, kredi iade (`lesson-build.ts`).
Hızlı işlem kullanımı `gpt-6-luna-fast` adıyla kayda geçer (göç `20261018120000`). Bekçi:
`lesson-stream-pipeline.test.ts`, `lesson-building-ui.test.tsx`, `lesson-prefetch.test.ts`.

**Astra ile yan yana, 18 Ekim 2026 (aynı Pediatri hazırlığında ölçüldü):** Astra'da soğuk ders
43,5 sn (tamamı birden), ders sonu testi 0,3 sn (dersle birlikte yazılıyor), podcast 43 sn; "Sıradaki"
ders önceden yazılmıyor. Bizde hazır ders 3 sn, hazır test 1,3 sn, soğuk dersin ilk ekranı 15-19 sn.
Ürün sahibi: "Astra'ya bakarak bütün düzeltmeleri ona göre yap".

| Kural | Nerede |
|---|---|
| **Öğrenci kendi düğümünü açar** (27 Ekim 2026): sıradaki adım öneridir. Kilitli düğüm "Bu Etkinliği Şimdi Başlat" ve konu seçiciyle açılır; giriş `locked` → `ready` yapar. `hidden` açılmaz. Önceden yazım durumu değiştirmez. Sırası gelmeden biten düğüm sonrakini kendiliğinden açmaz. Her derste en az bir parametrik `diagram_card` (sayı doğrusu, terazi, eğri, zaman çizgisi, süreç ağı); eksik kart orta önem, kavram düşmez | `studentMayStartNode`, `node/route.ts`, `diagram-card.tsx`, `PARAMETRIC_DIAGRAM_RULE` |
| Başka etkinlik "Başka birini seç" / "+" ile: seçim kilidi kaldırır (`action: "choose"`). Sözlüden sonraki önerilen pratik, konu seçimi ve tanı da seçili adımı açar. Yazılı deneme her zaman açık | `chooseStudyNode`, `study-tools-hub.tsx` |
| Sıradaki kartta türden başka başlık yoksa konunun adı; biten adımda yüzde ("%40 · Konu testi") | `nodeHeading`, `nodeScores` |
| Son iki puanlı sonuç %50 altı → "Bu hazırlık sana fazla zor gelebilir", ikisi %90+ → "kolay gelebilir"; seçim bütün konuların aşinalığını bir basamak kaydırır, hazır bekleyen içerik atılıp yeni düzeyde yazılır | `prep-level.ts`, `/api/learning/exam-prep/level` |
| **"+%X kazandın" kartı (19 Ekim 2026):** test, doğru/yanlış gibi kanıt üreten etkinlikte konu hâkimiyeti (`exam_prep_topic_mastery.confidence`) arttıysa sonuç ekranındaki "Devam et" önce bu kartı açar: "+%X kazandın · {konu} konusunda · Konu hâkimiyeti %Y", sonra sıradaki adım. Düşüş ya da aynı kalış kutlanmaz; ders, kart, podcast kanıt üretmez, kart çıkmaz | `topicMasteryGain`, `topic-gain-card.tsx` |
| Hazır içerik yokken test, kart, podcast, sözlü, doğru/yanlış da hızlı işlemde (soğuk podcast 85 sn idi); önceden yazım ve yazılı denemenin parçaları normal. Test taslağı ve düzeltmesi `reasoning_effort: low` (19 Ekim 2026; soğuk test 30 sn, Astra ~15), soruyu kendisi çözen denetçi varsayılan | `teacher-tier.ts` |
| **Öğretmen gözü**: belge yüklenince (ve hazırlık kurulunca eksikse) öğretmen analizi çalışır, her konuya 3-6 "Sınavda sorulur" maddesi çıkarır (belgenin SINAV İPUCU / AKILDA TUT / ALARM kutuları, tablolar, eşikler; her sayı kaynakta olmalı). Ders, test, podcast, kartlar, doğru/yanlış ve sözlü aynı maddeleri okur; ders denetçisi kavramına ait madde yanlış aktarıldıysa `high`, kısımda hiç geçmiyorsa `medium` yazar (24 Ekim 2026: eksik madde `high` iken tek ekranlık ilk kavram 4 tur dönüp derste ana üç kavram atıldı; eksik madde yanlış bilgi değildir). Analiz öğrenciden kredi düşmez. 7 Ekim'den (#146) beri yeni hazırlıklarda çalışmıyordu, motorlar 2-3 Ekim'den beri okumuyordu | `exam-points.ts`, `teacher-brain.ts` `examPoints`, `ensureTeacherAnalyses` |
| **Renkli vurgu ve ezber kodu**: sınavda soru olacak kesin bilgi `==…==` (turuncu işaret, ekran başına en çok 2; kod 3'ten fazlasını yapı kuralı sayar); terimler yine `**koyu**` (renksiz — paragraf alacalı olmasın). Belgenin kutuları derste kendi rengiyle: "Sınav ipucu" (`tone: exam`, turuncu), "Akılda tut" (`remember`, yeşil), "Alarm bulguları" (`warn`). Ezber kodu `tone: mnemonic` (mor), kavram başına en çok bir, yalnız kaynaktaki öğelerden; denetçi I maddesi. `==` içi boşlukla başlayamaz ("a == b" vurgu değil); düz metne çevrilirken `stripEmphasis`. **19 Ekim 2026:** yazar ve denetçi aynı kod örneklerini görür (`MNEMONIC_EXAMPLES`; Türkçe harf birebir, C≠Ç); kavramda kalan tek sorun ezber koduysa bir düzeltme turundan sonra kutu çıkar ve kavram yayımlanır (önce 5-7 tur dönüp kavram atılıyordu), fazla kod hemen çıkar | `EMPHASIS_RULE`, `stripMnemonics`, `lesson-board.ts`, `lesson-chrome.ts`, `exam-lesson-steps.css` |
| **Videoda kilit bilgi**: her sahnede `keyFact` (en çok 8 kelime, kaynaktaki sayı/terimle, "Sınavda sorulur" maddelerinden) resmin üstüne büyük ve turuncu; resim yazısız kalır (yazıyı oynatıcı çizer, resim modeli bozuyor). Anlatımdaki `**anahtar kelime**` alt yazıda turuncu, seslendirmede okunmaz (`speechText`). Astra'nın tahtasındaki eşikler belgede yoktu; bizde denetçi E maddesi kaynak dışı kilit bilgiyi `high` sayar | `video-lesson.ts`, `video-run.ts`, `video-lesson.tsx` |
| **Türkçe sıra sayısı liste numarası değil**: "2. ay / 6. ay / 9. ay" silinmez, 1-2-3 diye yeniden numaralanmaz (Astra'da tam bu oldu, bizde de tahta ve sohbet aynı hatayı yapıyordu). Liste ancak sırayla giderse liste; kendi numarasından başlar | `lesson-board.ts` `guardOrdinals`, `markdown.ts` `orderedListStart` |

Bekçi: `oral-exam-grade.test.ts` ("study path opens in order"), `exam-prep-home-path.test.tsx`,
`study-tools-hub.test.tsx`, `prep-level.test.tsx`, `lesson-board-numbers.test.ts`.

**Tüm test paketini `npx vitest run --exclude "tests/unit/_tmp/**"` ile koşun.**
`tests/unit/_tmp/` yerel altın denemeleri `.env.local` anahtarıyla canlı model
çağırıyor ve kapıları yok; düz `npx vitest run` onları da çalıştırır (3 Ekim'de
onaysız ~0,04 $).

## Konu haritası: ince harita kabul edilmez (18 Ekim 2026)

**20 sayfalık trigonometri notu tek konu olarak haritalandı; Astra aynı PDF'ten 7 konu çıkardı.**
Vercel `pipeline_timing`: `outline_stage first · gpt-4o-mini · 3,1 sn · topics 1 · dropped 0`. ≤30 sayfa
ucuz modele gidiyor (`OUTLINE_MINI_PAGE_LIMIT`), model tek konu önerdi, doğrulama hiçbir şey
düşürmedi ve `goodEnough` (tutulan ≥ önerilenin 2/3'ü) 1/1'i geçirdi — öneri ince olunca oran kör.

| Yapmayın | Yapın |
|---|---|
| Mini'nin haritasını yalnız tutulan/önerilen oranıyla kabul etmek | Sayfa tabanı: `minTopicsForPages` (≤3 sayfa 1, ≤8 sayfa 2, sonra sayfa/5, en çok 8); altındaysa `escalate` (güçlü model, bütün metin) |
| Güçlü modelin ince haritasını da reddedip döngüye sokmak | Kabul edin — tek konulu dosya olabilir, soracak daha iyi model yok |
| "Konu az çıktı" diye haritayı kodla bölmek | Model yeniden yazar; kod yalnız kapıyı tutar (`outline-oneshot.ts`) |
| 20–30 sayfalık notu ucuz modele vermek | **19 Ekim 2026:** `OUTLINE_MINI_PAGE_LIMIT` 30 → **12**. Mini'nin sayfa atıfları orta boy notta kayıyor (KPSS'te "Yürütme [15-18]" — bölüm 22–25'te — düştü, yoldan kayboldu); luna jeton başına mini'den **ucuz** ve aynı notu doğru atıflıyor; bedeli sihirbazda ~40 sn. Mini'nin tuttuğu haritada temellendirmeyle düşen konu varsa (≥11 metin sayfası) yine güçlü model okur (`outlineDroppedByGrounding`) |
| Bir birimin bütün konuları temellendirmede düşünce birimi atmak | **Birim kurtarma (19 Ekim 2026):** birimin kendi başlığı aynı sayfalarda temelleniyorsa bölüm, modelin verdiği birim adıyla **tek konu** olarak kalır (`unit_rescued`); kod başlık uydurmaz, sayfa eklemez. KPSS'te "Siyasi partiler"in iki konusu da düşmüş ("üyelik" kökü sayfada "üye"), bölüm yoldan kaybolmuştu |
| Konu sayısı tabanı geçti diye haritayı kabul etmek | **Kapsam da sayılır (19 Ekim 2026):** mini'nin tuttuğu konuların alıntıladığı sayfalar, metin hacmi ≥3 konuluk belgede sayfaların %60'ından azını kapsıyorsa `escalate` (`outlineCoverageTooLow`). KPSS notunda mini TOC'un 10 başlığını önerdi, 7'si kaldı ama hepsi 3–11. sayfadaydı: Yasama, Yürütme, Yargı (dosyanın üçte ikisi) yolda yoktu |

Bekçi: `outline-thin-map.test.ts`. Kıyas belgesi masaüstünde `trigonometri_20_sayfa_detayli.pdf`.

## Glif numaralı PDF metni — Calibri'nin bozuk metin katmanı (19 Ekim 2026)

**30 sayfalık KPSS Anayasa notu canlıda 2 konuya düştü; Astra aynı PDF'ten 6 konu çıkardı.** Kullanım
kaydı: mini 6 konu önerdi (2 tutuldu), luna 34 konu (6.810 jeton) ve onarım turu (7.212 jeton) —
ikisi de **tamamen** atıldı, kalan mini'nin 2 konusu. Neden kod değil metin: PDF'in metin katmanı
Calibri'nin glif numaralarıyla çıkmış ("Anayasacılık Tarihi" → `\u0004ŶĂǇĂƐĂĐŦůŦŬ\u0003dĂƌŝŚŝ`; her
sayfanın harflerinin %75–85'i). Model metni yine de anlıyor ve düzgün başlıklar yazıyor, ama
temellendirme başlığın kelimelerini sayfada arayınca 34 başlığın 34'ü `absent_word` ile düşüyor.
Kayıtta bu görünmüyordu: `outline_stage` yalnız `continue` yazıyordu.

| Yapmayın | Yapın |
|---|---|
| Böyle bir belgede temellendirmeyi gevşetmek ya da kapatmak | Metni çözün: `decodeGlyphIdText` (`glyph-id-text.ts`) çıkarmada (`extractText`), okumada (`cleanOcrPageText`) ve sayfa temizliğinde (`ensureCleanPages`) çalışır; yalnız sayfada ≥8 farklı, ≥30 adet, harflerin ≥%8'i tablo kodu olunca ve yalnız kod içeren parçalara uygulanır — düzgün yazı tipiyle basılmış satırlar ("DEVLET", "I. Devlet") dokunulmaz, çözüm Türkçeye benzemiyorsa (ünlü payı) metin olduğu gibi kalır |
| Tabloyu tahminle genişletmek | Tablo o belgenin ham metni ile modelin temizlediği metin satır satır hizalanarak çıkarıldı (Calibri glif sırası: küçük harf 258+, büyük harf ASCII/kontrol kodu, rakam 1004+, noktalama 842+, bitişik harfler `ti/tt/tti/ft/fl`); başka yazı tipi için aynı yöntem |
| Düşen başlığa bakmadan "model kötü" demek | `outline_stage` kaydında artık `draftModel · proposed · keptTopics · issues {"ungrounded:absent_word": 31} · next · callError` var; önce ona bakın |
| Çerçeve sözcüğü ("devletin **unsurları**", "TBMM'nin iç **yapısı**", "anayasa değişikliği **süreci**", "hakların **sınıflandırılması**", "ilk **belgeler**") sayfada yok diye başlığı düşürmek | Bu sözcükler temellendirmede kanıt sayılmaz (`STOPWORDS`); "sayısı"/"sayıları" gibi tampon harfli gövdeler çıplak biçimiyle de dizine girer |

Çözülmüş metinle aynı 34 başlığın 29'u tutuluyor (modelin temizlediği metinle 24, ham metinle 0).
Bekçi: `glyph-id-text.test.ts`, `outline-grounding.test.ts` (sahte başlık eşikleri aynen 9/10 ve
15/18). Denenip vazgeçilen: iki uzun gövdeyi ortak altı harflik kökten eşlemek — gerçek başlık
kurtarmadı, bir sahteyi ("Miras Paylaşımı" ← "paylaşılır") geçirdi.

## Fonksiyon bölgesi Frankfurt (`fra1`) — veritabanının yanı

**29 Eylül 2026'ya kadar fonksiyonlar `iad1`'de (Washington) çalışıyordu;
Supabase Frankfurt'ta.** Bir sayfa 5–15 sorguyu art arda yapıyor ve her biri
Atlantik'i gidip geliyordu. Kayıtlı bir dersi yalnızca geri getiren istek
1,8–6,6 saniye, tek sorguluk `/api/streak` 2,7 saniye sürüyordu. Yanıt
başlığındaki `x-vercel-id: fra1::iad1::…` bunu gösteriyordu: giriş Frankfurt,
çalışma Washington.

`vercel.json` → `"regions": ["fra1"]`. Tek bölge (Hobby zorunluydu; Pro'da da tek bölge doğru);
o bölge veritabanının yanı olmalı. Supabase bölgesi değişirse bu da değişir.
Bekçi test: `uat-gate-guards.test.ts` → "vercel.json fonksiyon bölgesi".

## `npm install` "up to date" derken lockfile bozuk olabilir

**17 Eylül 2026'da CI main'de kırmızıydı** ve üç işin hepsi aynı yerde
düşüyordu:

```
npm error Missing: @esbuild/linux-x64@0.28.2 from lock file
```

Sebep: `package-lock.json` **kendi içinde tutarsızdı**. `tsx@4.23.13` girişi
`"esbuild": "~0.28.0"` bağımlılığını bildiriyordu ama lockfile'da ne `esbuild`
ne `@esbuild/*` kaydı vardı. Önemli olan şu:

| Komut | Davranış |
|---|---|
| `npm ci` | Doğrular, tutarsızlığı görür, **reddeder** |
| `npm install` | Toleranslı, sessizce **"up to date" der** |

Bu yüzden sorun yerelde de vardı ve kimse görmedi: `tsx` ve `esbuild` hiç
kurulu değildi. Lockfile elle düzeltilmez — npm ile sıfırdan üretilir.

**Daha büyük ders — CI iş dallarında çalışmıyor.** Workflow yalnızca
`main` push'unda ve PR'da tetikleniyor (`.github/workflows/ci.yml`). Doğrudan
bir iş dalına çalışıp main'e geçmeden CI'a hiç girmiyorsunuz: bu sefer
**25 commit doğrulanmadan birikti** ve hata ancak main'e push edilince çıktı.
Uzun süren bir dalda ara ara `npm ci`'yi elle çalıştırın ya da PR açın.

**Bir şeyin yayında olduğunu varsaymayın.** Aynı gün dört hukuki sayfanın
(`/mesafeli-satis`, `/on-bilgilendirme`, `/iptal-iade`, `/teslimat`) canlıda
**404 döndüğü** görüldü: sayfalar yazılmış, test edilmiş, commit edilmişti —
ama dalda duruyordu. Yazılmış olmak yayında olmak değil; `curl` ile bakmak
on saniye sürüyor.

## İçerik "üretilemedi" demez (19 Ekim 2026)

**Ürün sahibi:** "Kullanıcı podcast istediyse üretilsin; 'üretilemedi / oluşturulamadı' gibi bir şey
olmasın. İstek karşılansın." Canlı kayıt (`/admin/ders-hatalari`, 18 Ekim): iki podcast **tek bir**
"bu konu sınavda ağırlıklı" cümlesi ve tutmayan bir eşitlik yüzünden tümden düşmüş, öğrenci
"Podcast şu anda oluşturulamadı" görmüştü. Kalite kapısı kalkmadı; kapıdan geçmeyen **parça** düşer,
**istek** düşmez.

| Katman | Kural | Nerede |
|---|---|---|
| Podcast | Düzeltme turlarından sonra kalan sorunlu satır çıkarılır (`salvagePodcast`: denetçinin `chapters[i].lines[j]`'si, satır içi tutmayan hesap, kaynak notu, tekrar; soru giderse cevabı da); satıra bağlanamayan sorun kaldıysa **ikinci taslak**; model çağrısı düşerse döngü bir kez baştan. Bölüm sayısı / şablon başlık gibi biçim sorunları yayını durdurmaz. Kayıt: `teacher_podcast` → `salvaged`, `unverified` | `teacher-podcast.ts`, `teacher-podcast-run.ts` |
| Ders | İlk kavram da düşerse ders yine yazılır (kavram atılır, bitişte adıyla söylenir); hiçbir kavram geçmezse ders bir kez baştan yazılır (`teacher_lesson_rewrite_all`) | `teacher-lesson-run.ts` yayıncı |
| Test | Asgari sorunun altında kalınca ikinci taslak, yeni sorular eklenir; iki geçişten sonra bile 2'nin altındaysa test yok (`MIN_DELIVERABLE_QUESTIONS`) | `teacher-quiz-run.ts` |
| Kartlar, doğru/yanlış, sözlü (ortak kabuk) | İlk geçiş düşerse (model hatası ya da geçen öğe yok) iş bir kez baştan koşar (`*_retry`) | `teacher-engine-run.ts` |
| Ses | Satır sesi 3 kez denenir (400 / 1200 ms), yükleme 2 kez; aynı ses başka istekte üretiliyorsa beklenir | `audio-cache.ts` |
| Oynatıcı | Ses isteği düşünce 2,5 ve 5 sn sonra kendiliğinden yeniden; sonra "Ses bu sefer gelmedi" + **Sesi yeniden dene** düğmesi | `exam-podcast-player.tsx` |
| Ekran | `generation_failed`, `content_verification_failed`, `invalid_ai_response`, `podcast_script_rejected` kodlarında hazırlanıyor ekranı kapanmadan bir kez kendiliğinden yeniden (`AUTO_RETRY_CODES`); mesaj ancak ikinci deneme de düşünce ("bu sefer tamamlanamadı; iki kez denedik") | `exam-node-session.tsx`, `generation-failure.ts` |
| Öbür içerik ekranları | Hazırlığın podcast sayfası (artık bekleme ekranıyla), Araçlar stüdyoları, video ders, yazılı deneme kurulumu, zor sorular: hepsi `postJsonWithRetry` ile bir kez kendiliğinden yeniden ister (her denemede yeni istek kimliği); kalan mesajlar "bu sefer tamamlanamadı" diye yazılır, "üretilemedi" yazılmaz | `generation-retry.ts` |

Hak, paket, kaynak-yok ve "üretim hâlâ sürüyor" kodları yeniden denenmez: yeniden denemek ya hiçbir
şeyi değiştirmez ya da ikinci bir üretim başlatır. Kod yine cümle yazmaz; yalnız siler ve yeniden
ister. Bekçi: `teacher-podcast.test.ts` ("kurtarma"), `teacher-quiz-second-pass.test.ts`,
`lesson-stream-pipeline.test.ts` ("hiçbir kavram geçmezse"), `audio-credits.test.ts` ("yeniden
denenir"), `podcast-audio-once.test.tsx` ("kendiliğinden yeniden").

## Astra ekran turu (19 Ekim 2026) — kapanan kararlar

Ürün sahibi: "sırayla hallet, belirlediğin ölçüleri koy". Bulgular ve ölçüler:
`docs/delivery/ASTRA-TUR-19-EKIM.md`. Yeniden açmayın:

| Konu | Karar |
|---|---|
| Okulum'da hazırlık paylaşımı | **İsteğe bağlı kalır** (Astra'da varsayılan açık); belgeden çıkan hazırlık okul listesine kendiliğinden düşmez |
| Konu sayısı (#247, "her sayfa tek konuya") | **Gevşetilmez.** KPSS 30 sayfa → 16 konu (Astra 6); bütün bölümler yolda, ilk ders Cortex 88 / Astra 78. **20 Kasım 2026: yeni hazırlıklarda değişti** (ana ünite modeli, ince konular alt başlık; "Ana ünite modeli" bölümü) |
| "Beceri ağacı" görünümü | **Eklenmez**: İlerleme'deki konu listesi aynı bilgiyi veriyor |
| Ruh hali kartı | Günde bir kez (#340) — derste art arda iki onay kartı da kalktı |

## Üretim yuvaları (19 Ekim 2026, Faz 3.2) — aynı anda en çok N üretim

Ders, test, podcast ve ortak motor kabuğu (`runTeacherLesson`, `runTeacherQuiz`, `runTeacherPodcast`,
`runWithTeacherModel`) bir üretim yuvasıyla çalışır (`src/lib/ai/generation-slots.ts`): Upstash'te süreli kira
kaydı, sınır `GENERATION_SLOTS` (varsayılan 40). Yuva **kredi ayrılmadan önce** alınır.

| Durum | Davranış |
|---|---|
| Öğrenci isteği, yuva dolu | Sunucu 25 sn yer bekler; yine doluysa `generation_busy` (503). Ekran hata göstermez: hazırlanıyor ekranında "Şu an yoğunluk var; sıradasın" ve ~3 dk kendiliğinden yeniden (`BUSY_*`, `postJsonWithRetry`) |
| Önceden yazım | Yuvaların yalnız %70'i; beklemez — öğrenciye yer kalsın |
| Redis'e ulaşılamıyor | Kapı kapanmaz (ders yarıda kalmasın); Redis hiç yoksa sayaç sunucu belleğinde |
| İşlev çöktü | Kira 6 dk sonra düşer |

Yeni bir model zinciri eklerken bu dört kabuktan birini kullanın ya da `withGenerationSlot` ile sarın. k6 yük testi
ürün sahibinin kararıyla lansmana kaldı. Bekçi: `generation-slots.test.ts`. Runbook: `docs/ops/openai-kota.md`.

## Maliyet kararları (19 Ekim 2026) — hızlı işlem yalnız Plus, ses 15 kredi

Ölçüm: `docs/delivery/MALIYET-MODELI.md` (17-19 Ekim, bugünkü motorlar). Ürün sahibinin kararları:

| Karar | Ayrıntı | Nerede |
|---|---|---|
| **Hızlı işlem yalnız Plus/Sigma ve kurucuya** | 18 Ekim'deki "öğrenci beklerken herkese" kararı daraldı: ders $0,016 tutuyordu, kredisi $0,006. Ücretsiz öğrencinin soğuk içeriği normal hızda; abonelik okunamazsa hızlı işlem yok | `fast-access.ts` (`fastAllowedFor`), dört motor kabuğu |
| **Seslendirme 15 kredi / 900 karakter** (önce 2) | Ölçülen maliyet ~$0,015 / 900 karakter; 5 dk podcast sesi ~60 kredi. Önbellekten gelen cümle yine bedava | göç `20261019130000`, `price-table.ts` |
| Test (4) ve mesaj (3) kredisi **kalır** (24 Ekim 2026: test 10'a çıktı, mesaj 3 kaldı — "Kredi v3") | Maliyetin ~1,5 katı eksik ama normal öğrencide marj ~%72; yoğun öğrenci azınlıkta varsayımı | — |

## Kapalı beta kodları (19 Ekim 2026) — tek kullanımlık, 14 gün Plus

Ürün sahibinin kararı: "2 hafta ücretsiz Plus kodu". Kodlar `/admin/promosyonlar` → "Beta kodları"
kartında toplu üretilir (`BETA-XXXX-XXXX`, karışan harf yok); kod ya da hazır bağlantı
(`/pay?kod=…`) olarak kopyalanır. Öğrenci kodu Abonelik sayfasındaki "Kodun var mı?" kutusuna girer.

| Kural | Nerede |
|---|---|
| Bütün kontrol ve yazım tek SQL fonksiyonunda: kod geçerli mi, kullanıldı mı, deneme daha önce alındı mı (hesap başına **bir** deneme), ücretli abonelik sürüyor mu; sonra abonelik, cüzdan, kayıt, bildirim | göç `20261019160000`, `redeem_promo_code` (yalnız `service_role`) |
| Deneme `plus-aylik` planıyla açılır, `trial_until = current_period_end`; hak gün sayısıyla orantılı (14 gün = 3.360), cüzdan dönemi denemeyle aynı gün biter → ertesi istekte ücretsiz günlük hak | aynı göç; `isTrialPeriod` |
| Deneme gelir değildir: ödeme kaydı yazılmaz, gelir raporları ödemelerden okunur | — |
| Hatırlatma ve kart "yenile" demez, "ücretsize dönersin, ücret alınmaz" der; öğrenci ödeme yaparsa PayTR dönemi uzatır, eşitlik bozulur, abonelik ücretli sayılır | `trialNotice`, `subscription-card.tsx`, `subscription-renewal` |
| Giriş yapmamış öğrencinin bağlantısı kodu kaybetmez: `next` sorguyu taşır. Kodlu bağlantı (`/pay?kod=…`) oturumsuz öğrenciyi **kayda** götürür (20 Ekim 2026; giriş "Tekrar hoş geldin" diyordu); kayıttaki "Giriş yap" ve girişteki "Kayıt ol" `next`i taşır | `middleware.ts`, `signup-premium-shell.tsx`, `giris-inner.tsx` |
| Uç sıkı sınırda (dakikada 5, günde 20): kodlar tahminle denenmesin | `/api/promo/redeem` |
| Eski kampanya kodları (hediye kredi) da aynı kutudan kullanılır; öğrenciye kredi sayısı değil iş söylenir | `promo-codes.ts` `redeemSuccessMessage` |

**Ortak kod (20 Ekim 2026, ürün sahibinin kararı):** beta öğrencisi sosyal medyadan gelir (Instagram,
WhatsApp / Telegram grubu); duyuruda **tek kod, tek bağlantı, ilk 50 kişi**. Aynı sayfada "Ortak beta kodu"
kartı (`createSharedBetaCode`; kod boşsa üretilir, 2–1.000 kişi, 1–90 gün). Aynı SQL fonksiyonu: kişi başına
bir kez; denemesini almış ya da ücretli abonesi olan reddedilir ve **kontenjandan yer yemez**; kod satırı
kilitlenerek sayılır (`FOR UPDATE`), aynı anda gelen 51. kişi taşmaz. Dolunca "Bu kodun kullanım hakkı doldu"
— eski "Her kod tek kişilik" ortak kodda yanlış söylüyordu.

Instagram'dan gelen öğrencinin iki engeli kapatıldı (aynı gün):

| Engel | Kural | Nerede |
|---|---|---|
| Google, uygulamanın kendi tarayıcısında girişi reddediyor ("disallowed_useragent"); öğrenci Google'ın hata sayfasını görüyordu | Instagram / Facebook / TikTok tarayıcısında Google düğmesi yerine "E-postanla devam et ya da sağ üstteki menüden sayfayı tarayıcıda aç" (giriş ve kayıt); WhatsApp ve Telegram gerçek tarayıcıda açar | `in-app-browser.ts`, `google-blocked-note.tsx` |
| Instagram'da kayıt olup onayı e-posta uygulamasından açınca onay başka tarayıcıda açılıyor; dönüş adresi (`/pay?kod=…`) yalnız ilk tarayıcının `localStorage`'ındaydı, kod kayboluyordu | Kayıt dönüş adresini hesaba da yazar (`signup_next`); tamamla sayfası yük bulamayınca kuruluma gönderir, kurulum sonunda oraya gidilir | `signup-wizard.tsx`, `onboarding/page.tsx` |

Bekçi: `beta-social-signup.test.tsx`, `beta-plus-codes.test.ts` (göçü PGlite'ta çalıştırır: açılış, tek kişilik kod, tek deneme,
ücretli Plus'ın ezilmemesi, deneme bitince günlük hakka dönüş, hediye kredi, ortak kodun kontenjanı).

## Haftalık kısa anket (19 Ekim 2026) — kapalı beta geri bildirimi

Ürün sahibinin kararı: "Uygulama içi haftalık kısa anket". Sınavlar sayfasında, listenin üstünde
kart; dört soru: yardım (1-5), önerme (0-10), en çok kullanılan, tek cümle öneri (isteğe bağlı).
Sonuçlar `/admin/anket`: hafta hafta cevap, "Şimdi değil", yardım ortalaması, tavsiye puanı
(9-10 eksi 0-6), en çok kullanılan; altta son öneriler, satır öğrencinin destek görünümüne gider.

| Kural | Nerede |
|---|---|
| Kime: o hafta en az bir etkinlik açan, hesabı iki günden eski öğrenci; haftada en çok bir kez (İstanbul saatiyle ISO hafta). Karar sunucuda; okuma düşerse kart görünmez | `weekly-survey-server.ts` `surveyEligibility` |
| "Şimdi değil" (ya da ×) da haftanın satırını yazar: aynı hafta yeniden sorulmaz | göç `20261019170000`, `UNIQUE (user_id, week_key)` |
| Hafta anahtarı istemciden alınmaz; cevabın yanına anlık plan yazılır (ücretsiz / Plus / Sigma / **beta**) | `/api/feedback/weekly` |
| Kapatma: Özellik anahtarları → `weekly_survey` (göç açık ekler) | `feature_flags` |
| Hesap silinince satırlar gider (aynı turda eksik bulunan `star_events`, `exam_wizard_drafts` da listeye girdi) | `account-deletion.ts` |

Destek görünümleri artık ham kod göstermiyor ("inactive", "basics", "lesson", "slow_generation"):
adlar öğrencinin gördüğü kaynaklardan (`support-labels.ts`). Bekçi: `weekly-survey.test.tsx`.

## Beta çıkış ölçütleri ve destek kutusu (19 Ekim 2026) — plan Faz 5.3

`/admin/beta` altı ölçütü son 7 ve 30 gün için gösterir: atılan kavram 0, soğuk ders ilk ekran
p95 < 20 sn, hazır ders p95 < 3 sn, ödeme başarısı > %95, destek cevabı < 24 saat, Sentry kritik 0
(bu satır elle: anahtar ürün sahibinde). Hedefler ve ölçüm tek yerde: `beta-metrics.ts`.

| Kural | Nerede |
|---|---|
| Ders açılış süresi yalnız 3 günlük Vercel günlüğündeydi; artık her açılış `open_timings`e yazılır (`ready` önceden yazılmış, `adopted` yazımı süren devralındı, `cold` ilk ekran yazımdan). Süre sunucunun (istek başından yanıta), ağ hariç; yazım `after()` içinde, yanıtı beklemez | `node/route.ts` (üç günlük satırının yanı), göç `20261019180000` |
| Destek talebini görecek ya da kapatacak ekran yoktu; günlük özetin "24 saati geçti" sayısı yalnız büyüyebilirdi. `/admin/destek` talepleri listeler; cevap e-postayla gittikten sonra "Cevaplandı" `answered_at` yazar (bir kez), öğrenci `/destek`te "Cevaplandı · e-postana bak" görür | `support-actions.ts`, `support_requests.answered_at` |
| Ödeme başarısı: başarılı (iade edilen dahil) / (başarılı + başarısız); bekleyen sayılmaz | `collectBetaMetrics` |

Bekçi: `beta-exit-metrics.test.ts`.

## Misafire gösterilen her söz bugün çalışıyor (19 Ekim 2026)

Ürün sahibi: "misafire sistemimizde olmayan bir şey gösteriyor muyuz, yalan vaat var mı?" Vardı ve
kaldırıldı: saatli günlük plan ("09:00 Matematik"), "Net 28.4" deneme analizi, Plus'ta "gelişmiş
model" ve "öncelikli destek", okul lisansı ve okul raporları (`/yaratici-program` → `/iletisim`),
veliden ödeme isteği (alıcısı emekli veli paneliydi), "her işlem öncesi kredi gösterilir", Limitler'de
hiç verilmeyen "zor soruda güçlü model", ücretsiz zor soruda "Plus'ta güçlü model" satışı.

| Kural | Nerede |
|---|---|
| Ana sayfanın bütün cümleleri tek dosyada; ders sahnesi gerçek bir dersten (Çocuk Sağlığı). Rakip adı geçmez | `src/lib/marketing/landing-content.ts`, `components/landing/landing-page.tsx` |
| **Her plan aynı modeli kullanır** (`model-router.ts`). Planların gerçek farkı: hak, günlük haktan büyük işler, video ders, hazır içerik yokken hızlı yazım. "Gelişmiş/güçlü model" yazmayın | `tier-presentation.ts` (model satırı yok, hız satırı var) |
| Ücretsiz hesap (24 Ekim 2026'dan beri sayaçla): haftada 3 ders (testleri ve kartlarıyla), günde 3 mesaj, günde 1 fotoğraftan çözüm; **podcast, sözlü, yazılı deneme, video Plus'ta** — pazarlamada bunlar "Plus" etiketli (açık liste `PLUS_ONLY_ACTIONS`) | `FEATURES.plusOnly`, `FREE_TIER_SENTENCE` |
| Pazarlama başlıkları da Figtree (tırnaklı DM Serif kalktı); birincil eylem mavi, altın yalnız marka ve Plus | `cinematic-home.css`, `landing.css` |
| Fiyatlar veritabanından okunur | `src/app/page.tsx` |

Bekçi: `marketing-claims.test.ts` (yasak cümleler, Plus etiketi ↔ kredi tablosu, hak sayıları).

## Araçlar ve belgeyle sohbet: özellik özellik denetim (19 Ekim 2026)

Ürün sahibi: "her özelliği farklı belgeyle tek tek dene; istediği sayıda ve dakikada üretebiliyor mu".
Bulgular, neden ve düzeltme: `docs/delivery/OZELLIK-DENETIMI-19-EKIM.md`; belgeler `tests/fixtures/feature-audit/`.

| Kural | Nerede |
|---|---|
| "Genel sohbet" katı mod göndermez; sunucu "yalnızca belgem"i ancak belge modu açıkken uygular. PDF eklenince mod belgeli sohbete geçer, belge hemen işlenir | `chat-panel.tsx`, `api/ai/chat/route.ts` |
| Ders etiketi ("[Matematik]") varsayılan boş; belgeyle konuşurken hiç eklenmez | `chat-panel.tsx` |
| Cevap kontrolünde alıntı **kelime kelime** aranır (Markdown ve PDF boşlukları yok sayılır; %85 ve bütün sayılar birebir). Birebir arama doğru cevapları reddediyordu; gevşetirken sayı kuralını kaldırmayın | `looselyContains` |
| "Belgenin tamamı" serbest yazımla tanınır; konu belgede yoksa istek düşmez, tamama genişler; tamamı her konudan sayfa (en çok 14) — bitişik 6 sayfaya kesmeyin | `isWholeDocumentRequest`, `wholeDocumentPages`, `studio-teacher-source.ts` |
| Her araçta belge seçici + yükleme + belgenin konuları + sayı/süre seçimi; ortak bileşen tek yerde | `studio-setup.tsx` |
| Doğru/Yanlış ve sözlü öğretmen motorunda ve belgeden; eksik kalan kart/önerme ikinci geçişle tamamlanır | `true-false/generate`, `oral/generate`, `flashcards/generate` |
| Podcast kelime aralığı ölçülen hızla: iki ses ~88, tek ses ~95 kelime/dk | `podcast-formats.ts`, `estimatedPodcastMinutes` |
| Yazılı deneme aracının geçici hazırlığı (`exam_type = 'deneme'`) listede, ücretsiz hakta, sayımlarda, kurulumun ders listesinde, rozetlerde ve sınıf paylaşımında yok; hazırlığa `document_id` **yazılmaz** (belge listesi onu belgenin yolu sanar), belge konuların `source_refs`'inde | `studio-exam.ts`, `studio-exam-topics.ts` |
| Yazılı deneme aracı belgeden; açık uçluya yazı alanı, çok cevaplıya çoklu işaret (yalnız şık çizen ekran açık uçlu soruda kilitleniyordu) | `written-studio.tsx` |
| Deneme konu üretimi tek iyi soruyla yetinir; eksik tamamlama hiç soru vermeyen konuyu yine dener, kısmen dolan zor konuyu baştan denemez (eksik, payını tam veren konulardan), 150 sn'den sonra başlamaz — 10 soruluk yazılı 280 sn sürmüştü | `mock-exam/create.ts` `topUpTargets` |
| Podcast: yazar ve düzeltme düşük düşünme, denetçi varsayılan; ilk düzeltmeden sonra kalan sorun ≤3 satırsa ikinci tur yerine satır çıkar (özet 126 sn → 5 dk diyalog 37 sn). Araçlar'da ses akışla gelir, ilk satırda oynatıcı açılır | `teacher-podcast-run.ts`, `podcast-studio.tsx` |
| Denetçiye giden bağlam **talimat değil betimleme**; denetim isteğinin önünde "görevi sen yapma, yalnız karar döndür" çerçevesi. Fotoğraftan çözümde denetçi "görseldeki soruyu çöz"ü görüp soruyu kendisi çözüyordu (`ai_review_unreadable` cevabın şeklini yazar) | `quality-gate.ts` `REVIEW_NOTE`, `solve-run.ts` `VERIFY_SYSTEM` |
| Belgeyle sohbette genel soru ("özetle", "hangi konular var"): alıntı ve iddia geniş pencereyle, atıf geçerli kaynağı göstermeli; yine düşerse belgenin konu listesi verilir | `isOverviewQuestion`, `documentOutlineAnswer` |
| Genel sohbette de eski "(1) takıldığı yer (2) ipucu (3) kontrol sorusu" kalıbı yok (`tutorStylePrompt` kullanılmaz) | `CHAT_NATURAL_VOICE` |

Bekçi: `feature-audit-studios.test.tsx`, `document-answer-verification.test.ts`, `quality-gate.test.ts`,
`teacher-podcast.test.ts`, `mock-exam-charge.test.ts`.

## Logo: sinir ağı, hareketli (19 Ekim 2026)

Ürün sahibi beş fütüristik adaydan **B, sinir ağı**nı seçti (eski "C + yıldız" ve ilk altı sade aday
beğenilmedi). C, birbirine bağlı düğümlerden; ağın ucunda artı. Geometri tek dosyada.

| Kural | Nerede |
|---|---|
| 40 pikselin altında küçük çizim (altı düğüm + artı), üstünde ağın tamamı; ikisi de `CortexMark` | `components/brand/cortex-geometry.ts`, `cortex-mark.tsx` |
| Hareket: açılışta düğümler yerine oturur, sonra 3,2 sn'de bir sinyal ağda akıp artıda parlar; yükleniyor ekranında sürekli ve hızlı (`mode="loop"`). Menü, sekme, sohbet gibi küçük yerlerde hareket yok; hareket azaltma açıksa her yerde durur | `cortex-logo-motion.tsx`, `brand-motion.css` |
| Sayfanın aşağısındaki logo açılışı kaçırmasın: ekrana girince bir kez yeniden oynar, hiçbir an gizli beklemez | `cortex-logo-reveal.tsx` |
| Sekme, telefon simgesi ve paylaşım görseli düz altın (satori'de gradyan yok), aynı geometriden | `cortex-icon-svg.tsx`, `icon.tsx`, `apple-icon.tsx`, `opengraph-image.tsx` |
| Pazarlama menüsünde kilit: işaret + geniş aralıklı "CORTEX PLUS" (metin büyük harfle yazılmaz, CSS ile; ekran okuyucu harf harf okumasın) | `parity-site-header.tsx` |

Ana sayfa aynı gün sinematik hale geldi (ürün sahibi: "fütüristik ama dozu kararında"): kahramanda ışık ve
ufka akan ızgara, nottan ders ekranına uzanan sahne (not sayfası → ders → yol + "+%X kazandın"), tek
çizgili adım akışı, özellik ızgarası, kenarında dönen altın ışıklı Plus kartı, ufuk çizgisiyle son çağrı.
Sahnedeki her ekran üründe var. Bekçi: `brand-neural-mark.test.tsx`, `marketing-claims.test.ts`.

## Öğrenci gibi kurulum turu (19 Ekim 2026) — bulunan ve kapanan hatalar

Ürün sahibi: "kullanıcıya sunduğumuz hizmetleri tek tek kontrol et". Canlıda kurucu hesabıyla, öğrenci
gibi uçtan uca kuruldu ("YKS biyoloji: hücre bölünmeleri", "YKS kimya: mol kavramı", belgesiz).

| Bulgu | Kural | Nerede |
|---|---|---|
| Belgesiz hazırlığın yolu kalıp şablondan çıkıyordu: beş konu için konusuz tek "Giriş Dersi" | Belgesiz hazırlık da konu konu kurulur (ders → test → tekrar, sonda deneme); geçici kimlik `topic:i` kayıttan sonra gerçek konu kimliğine çevrilir | `topic-only-schedule.ts`, `create/route.ts`, `intake/route.ts` |
| "Belgem yok" sohbeti sihirbazın ders, tarih, hedefini kaybediyor, tarihi yeniden soruyor, eski belgeleri listeliyordu | Seçimler sohbete taşınır; belgesiz kurulumda belge seçici yok; seçilen ders sunucunun taslağıyla ezilmez; kurulum bitince sihirbaz taslağı silinir | `exam-create-entry.tsx`, `exam-create-chat.tsx` |
| Ücretsiz öğrenci podcast/sözlü/deneme/fotoğrafta "hakkın doldu" + geri sayım görüyordu (iş günlük haktan büyük, beklemek çözmez) | Kapı iş kodunu alır: ücretsiz hakkı aşan işte "Plus'ta açık" der, geri sayım göstermez; araç seçici ve Araçlar'da ücretsizde "Plus" rozeti | `free-reach.ts`, `CreditGate action=`, `study-tools-hub.tsx`, `tools-hub.tsx` |
| Kayıttan sonra asıl değer (notundan yol) yalnız Sınavlar'daydı | Hazırlığı olmayan öğrenciye ana sayfada "İlk hazırlığını kur" kartı | `first-prep-card.tsx` |
| Araçlar'da test/kartlar belge seçemeyen eski sayfalara gidiyordu; Yanlışlarım menüde yoktu | Kartlar stüdyolara gider (`/studio/quiz`, `/studio/flashcard`, `/studio/dogru-yanlis`); "Daha fazla"da Yanlışlarım | `tools.ts`, `sor-shell.tsx` |

Bekçi: `topic-only-schedule.test.ts`, `topic-setup-handoff.test.tsx`, `free-reach.test.tsx`,
`home-first-prep.test.tsx`, `tools-studios.test.ts`.

## Sınav seti (19–20 Ekim 2026) — 7 dosya, 25 gün, Astra ile son karşılaştırma

Ürün sahibi: "5 fotoğraf, 65 sayfa PDF, 6 sayfa Word; 25 gün sonraki sınav; tam olarak Astra gibi kur,
karşılaştır, eksikleri tamamen hallet." Set `cortex-plus/tests/fixtures/sinav-seti/`, karşılaştırma
geçici karşılaştırma raporundaydı (5 Kasım 2026'da depodan kaldırıldı; kalıcı sonuçlar bu tablodadır). Yeniden açmayın:

| Kural | Nerede |
|---|---|
| Kurulum konuları **sihirbazın gösterdiği kurs haritasından** okur (`loadOneshotIntakeTopics`), eski birleştirmeden değil; sıra öğrencinin listesi. Eski yol 29 konunun 9'unu sayfasız bırakıp yanlış sayfa veriyordu | `prep-schedule-topics.ts`, `create/route.ts` |
| Sınav ağırlığı, ölçülen zayıflık ve "zorlandığım" seçimi **sırayı değiştirmez** (süre ve ek test verir). `orderTopicsByPrerequisites` yalnız ön koşul + belge sırası; `buildExamScheduleV2` gelen sırayı hiç değiştirmez (çağıran sıralar). Eski `canPromoteForWeight` / `weaknessRank` / `keepOrder` silindi | `exam-schedule-v2.ts`, `topic-order.ts` |
| Çalışma günü sorulmadıysa **her gün**, günlük süre 45 dk: tek kaynak `DEFAULT_STUDY_DAYS` / `prepStudyDays` / `prepDailyMinutes`; boş kayıt da "her gün". Eski `[1, 2, 3, 4, 5]` ve "60 dk" varsayılanları (yeniden planlama, ayarlar, uyarlamalı plan, sohbetle kurulum) kalktı. Uyarlamalı oturumda Pazar hiç tanınmıyordu (`getDay()` 0) | `exam-schedule-v2.ts`, `session-engine.ts` |
| **Yeniden planlama** (tarih/ayar değişince, kaçırılan gün, uyarlamalı plan) konuları tek yükleyiciden alır: `loadPrepScheduleTopics` — sıra `exam_prep_topics.sort_order`, kaynaklar, dosya etiketi, kavram birimleri, sınav ağırlığı ve ölçülen seviye kayıttan; kimlik eski oturumlarla eşlenir. Dört yer konuları eski oturumlardan kendi kuruyordu: etiket ve çok dersli konular kayboluyor, "zorlandığım" konu başa sıçrıyordu | `prep-schedule-topics.ts`, `reschedule`, `settings`, `missed-day-reschedule.ts`, `adaptive/replan` |
| Takvim iki geçiş: önce her konunun dersi + ilk testi döneme yayılır (konu gün sayısını geçince kısalır), ek testler ve tekrarlar kalan süreye; her konunun en az bir testi olur. Sıra numarası konu konu yeniden verilir | `buildExamScheduleV2` |
| Kurs haritası konuyu tek dosyaya bağlar; **yardımcı kaynaklar** modelsiz eşlenir: küçük dosyanın (≤ 8 sayfa) yetim sayfası açık ara en yakın konuya, çok konulu sayfa (test) parça parça, ince kaynaklı konuya (< 900 karakter) başka dosyadan en yakın iki sayfa. Kayıt yazılmaz, her üretimde hesaplanır; motorlara "Ek kaynak · …" etiketiyle, yazar ve denetçiye aynı notla gider | `topic-support-pages.ts`, `topic-support-load.ts`, `teacher-lesson.ts` `sourceText` |
| "N kaynak" konuya bağlı etkinlikte konunun dosyalarını ve sayfalarını (ve yardımcıları "ek: parça 2") gösterir | `dugum/[nodeId]/page.tsx`, `node-sources.tsx` |
| Başlık büyütmede "pH", "mRNA", "DNA" korunur | `outline-clean.ts` `keepsOwnCasing` |
| "Kaldığın yer açılıyor" yalnız açık oturum varsa; yoksa sorgu ve ekran atlanır (yeni derste ~5 sn bekletiyordu) | `openAttempt`, `exam-node-session.tsx` |
| Çok dosyalı yükleme: ücretli hesapta en çok 3 dosya aynı anda (kredi ve taranmış sayfa hakkı atomik), ücretsizde sırayla (5 sayfalık sınır belge kaydından sayılıyor, atomik değil); bitince seçim sırası geri kurulur (ilk belge kursun belgesi). Bekleyen belge kaydı belge başına; temizleme belgeye/yüzeye göre (tek kayıt bir sekmenin temizliğiyle öbürünün kaydını da siliyordu) | `upload-batch.ts`, `pending-doc-process.ts`, `exam-create-wizard.tsx` |
| Kurulumun konu listesinde birden çok dosyadan beslenen konuya "N kaynak" (yardımcı dosyalar dahil, adları üzerine gelince); tek dosyalıda yazılmaz. Tek konulu ünitenin başlığı konunun adıyla aynıysa yazılmaz | `supportFilesForTopics`, `topicSourcesChip`, `redundantUnitHeader` |

Vercel Hobby'de günlük yayın sınırı vardı (Kasım 2026'dan beri Pro): önizlemeler de sayılıyordu; sınıra takılan yayın
kendiliğinden yeniden denenmez, sonraki push ya da paneldeki "Redeploy" gerekir.

Bekçi: `exam-set-plan.test.ts`, `topic-support-pages.test.ts`, `node-open-no-resume-wait.test.tsx`,
`office-documents.test.ts`, `outline-grounding.test.ts`, `prep-schedule-reload.test.ts`, `upload-batch.test.ts`,
`wizard-topic-sources.test.ts`.

## Fotoğraf okuma: şık kendi harfiyle, işaret yazılır (20 Ekim 2026)

**Sınav setinin işaretli test fotoğrafı (Test-14) canlıda üç kez okundu, üçünde de harfler kaydı.**
Okuyucu (gpt-4o-mini) iki sütunlu şıkları sütun sütun okuyup A, B, C… diye yeniden harflendirdi, son
şıkları düşürdü ve bir şıkkın sözünü değiştirdi. Kâğıttaki "doğrusu C (~%70)" bikarbonat yerine
karbaminohemoglobine bağlandı: derse giden bilgi yanlışlandı. Öğrencinin işaretlediği şık hiç yazılmıyordu.
Bedel de tersmiş: mini yüksek ayrıntılı bir fotoğrafı ~25.500 girdi jetonu sayıyor (~$0,0038); luna'da
fotoğraflı istek ~1.050 jeton (~$0,0003, çıktı dahil).

| Yapmayın | Yapın |
|---|---|
| Fotoğrafı ya da taranmış sayfayı gpt-4o-mini ile okumak ("önce ucuz model") | Önce asıl model (luna, `reasoning_effort: "low"`), okuyamazsa gpt-4.1 (`imageReadLadder`) |
| Şıkları okuma sırasına göre yeniden harflendirmek, şık atlamak, kelime düzeltmek | Her şık kâğıttaki kendi harfiyle, harf sırasıyla; metin olduğu gibi (temizlik sonra) |
| Öğrencinin işaretini atlamak | İşaretli şıkkın sonuna `(işaretli)`, el yazısı düzeltme yerinde; yazar notu (`SUPPORT_SOURCE_NOTE`) aynı adı tanır ve yanılgıyı derste ele aldırır |
| Okumanın jetonunu tek modele yazmak | Her deneme kendi modeliyle kayda geçer (`usage`, `mergeUsage`); taranmış sayfanın ikinci denemesi de |

Kayıtlı eski okumalar kendiliğinden düzelmez; dosya yeniden yüklenince yeni kuralla okunur. Bekçi:
`photo-documents.test.ts`, `scanned-pdf.test.ts`.

## Denetim (20 Ekim 2026) — canlı kayıtlardan ve sayfa taramasından

Ürün sahibi: "gerçek sorunlar, kodlama hataları, çalışmayan özellikler". Kanıt: `/admin/beta`,
`/admin/ders-hatalari`, 14 günlük belge/kredi/önceden yazım kayıtları, 11 sayfada konsol ve ağ isteği.
Tümden çalışmayan özellik çıkmadı; bunlar çıktı:

| Bulgu | Kural | Nerede |
|---|---|---|
| Sohbetler sayfası React #418: "Bugün / Dün" sunucuda UTC gününe, tarayıcıda Türkiye gününe göre | Sunucuda da çizilen istemci bileşeninde gün `istanbul-day.ts` ile, "şimdi" sunucudan prop; `setHours` / `getDate` ile gün hesaplanmaz | `sohbetler-list.tsx` |
| Hazır ders p95 tek açılış yüzünden düşüyordu: sunucu süren yazımın bitmesini 10,7 sn bekledi, kayıt "hazır" dedi | Beklenen hazır içerik "devralınan" kaydedilir (`servedOpenPath`, ≥ 1 sn) | `beta-metrics.ts`, `node/route.ts` |
| Araçlar fotoğraf, sohbet Word/PowerPoint seçtirmiyordu; sohbet API'si Word'e "desteklenmiyor" diyordu | Seçiciler tek kaynaktan (`DOCUMENT_UPLOAD_ACCEPT`; sohbette `CHAT_UPLOAD_ACCEPT`, HEIC yok — görüntü modeli okumuyor); sohbet işlenmemiş Word/PowerPoint'i `extractOfficeText` ile modelsiz okur | `upload-accept.ts`, `api/ai/chat/route.ts` |
| Her sayfa açılışında 2-4 CSP raporu: PostHog'un `eu-assets` adresi listede yoktu, anket betiği boşuna yükleniyordu | `eu-assets.i.posthog.com` betik ve bağlantı listesinde; PostHog anketi kapalı (anket bizde, `/api/feedback/weekly`) | `csp.ts`, `analytics.tsx` |
| Fotoğraf okuma CO₂'yi LaTeX'e çeviriyordu | Kimyasal formül ve birim olduğu gibi yazılır | `extract-image-text.ts` |
| `/okulum` 404 | Kalıcı yönlendirme `/deneme-sinavlari/okulum` | `next.config.ts` |
| Odaklı pratik / tekrar sorusunda kök bozuluyordu: "katkısı nedir?" → "katkısı hangi addır?" (canlıda görüldü) | "nedir?" bir ad sormaz: "hangi addır?" ve "ne ile bilinir?" eşlemeleri kalktı; "ne denir?" → "hangi adla anılır?" kalır; kök değişmezse genel kök ("… için geçerli ifade hangisidir?") | `teacher-brain.ts` (`rephraseMultipleChoice`, `meaningfulRetryStem`) |
| Tablolu kaynakta ders tur dönüyordu: kavramlar aynı anda denetlenirken önceki kavramın tablo düzeltmesi derse işlenmeden sonraki kavram aynı tablo için geri çevriliyordu (İdrar dersi: aynı tablo üç kavramda, 3 tur / 11 çağrı / 54 sn; Nefroloji 18 Ekim'de hiç çıkmadı) | Tablo onu ilk anan kavramındır: önceki ekranlar tablonun satırlarını anıyorsa sonraki kavram aynı tablo için istenmez; tablo hiç verilmezse kapanıştaki ders düzeyi kural yakalar | `teacher-lesson.ts` `partStructureIssues` |

**Göç kayıt tablosu.** Göçler SQL ekranından (ve bir dönem panelin/MCP'nin uygulama anındaki zamanıyla)
uygulandığı için `supabase_migrations.schema_migrations` repoyla ayrışmıştı: 70 dosya kayıtta yoktu,
kayıtta hiçbir dosyaya karşılık gelmeyen 33 satır var. 20 Ekim'de 70 eksik sürüm yalnız eklenerek
yazıldı (şema değişmedi; uygulanmışlığın kanıtı `/admin/sistem` şema kontrolü). Yetim 33 satır silinmedi
(ürün sahibinin kararı, 20 Ekim: bırak):
`supabase db push` bu yüzden "remote versions not found" diyerek durur — bu bir emniyettir.
**`supabase db push` kullanmayın; yeni göçü SQL ekranında uygulayıp aynı anda kayıt satırını yazın**
(`insert into supabase_migrations.schema_migrations (version, name) values ('<dosya zamanı>', '<ad>')`).

Kendiliğinden düzelen: bir belgenin konu haritası "bekliyor"da kalmıştı; Belgelerim açılınca tamamlanıyor.
Bekçi: `audit-20-ekim.test.tsx`, `lesson-v3-zscore.test.tsx` ("akışlı derste aynı tablo"), `retry-stem-nedir.test.ts`.

## 2 adım ileri — yol (20 Ekim 2026, Aşama 1)

Ürün sahibi: "Astra mantığına geçelim: yolda ve derste bir sonraki 2'yi aça aça ilerleyelim; maliyeti
kısarız, kullanıcının durumuna göre ilerleriz." Kararlar ve Aşama 2 (ders tek parça kalır; ölçümle karar değişti, ders sonu uyarlaması zaten var):
`cortex-plus/docs/delivery/IKI-ADIM-ILERI-20-EKIM.md`. Yeniden açmayın:

| Kural | Nerede |
|---|---|
| Yolun tamamı görünür; şu anki + 2 adımdan sonrası **soluk**, ilkinde "Plan sonuçlarına göre değişebilir". Pencere kilidin açıldığı sırayla (sort_order) sayılır — yol aşamaya göre çiziliyor, çizim sırası sıradaki adımı göstermez | `study-path-window.ts`, `exam-prep-home.tsx` |
| ~~Önceden yazım yalnız pencere içi (sıradaki 2 adım; hazırlık sayfasında şu anki + 2)~~ **30 Ekim 2026 (ürün sahibi: "Podcast uzun sürüyorsa ve kısaltamıyorsak yolda 2 dersi önceden kuralım ki kullanıcı beklemesin")**: pencere içi (penceredeki ilk adım ve penceredeki podcast) **artı sıradaki iki ders**; dersler aradaki test/kart adımları sayılmadan bulunur (yolda bir konu ~6 adım: 2 adımlık pencere bir sonraki dersi ancak önceki konunun son adımında görüyordu) | `lesson-prefetch.ts` `PATH_LOOKAHEAD`, `LESSON_LOOKAHEAD`, `SLOW_PREFETCH_KINDS`, `prefetchTargets` |
| Sonuca göre yol, **kendiliğinden**: puanlı adımda (konu testi, doğru/yanlış, sözlü, soru-cevap; en az 3 soru) %50 altı → konunun odaklı pratiği bu adımın hemen arkasına girer (bekleyen varsa ikincisi eklenmez); %90 ve üstü → konunun kalan, denemesiz ek testleri yoldan çıkar (konunun en az bir testi bitmiş olmalı). Odaklı pratiğin kendisi tetiklemez | `path-change.ts`, `adaptive-path.ts` |
| Uyarlama tamamlama RPC'sinden **önce**: eklenen düğümü RPC sıradaki olarak açar. Kaydırma + ekleme tek SQL işleminde (`exam_path_insert_after`, yalnız `service_role`); düğüm başına güncelleme 90 düğümlük yolda saniyeler sürerdi | göç `20261020120000`, `node/route.ts` |
| Uyarlamalı odaklı pratik yalnız o konudan kurulur (kayıtlı yanlışlar ve ders soruları; yoksa o konu için üretim). ~~Hazırlık geneli odaklı pratik eskisi gibi bütün zayıf konulardan~~ **30 Ekim 2026 (Paket I #8): hazırlık geneli odaklı pratik de tek konuya** (`rankFinalStepTopics`) | `adaptiveFocusTopic`, `exam-local-session.ts` `focusTopic` |
| Öğrenciye sonuç ekranında tek satır ("Bu konuda zorlandın: sıradaki adım … için odaklı pratik." / "Bu konuyu iyi biliyorsun: … için N ek testi yoldan çıkardık.") | `pathChangeLine`, `exam-node-session.tsx` |

Takvim (Takvimim, hatırlatmalar, sınav günü tahmini) arka planda tam plan olarak kalır. `/admin/sistem` "Sonuca göre
yol" satırı fonksiyonu sorar. Bekçi: `study-path-window.test.tsx`, `adaptive-path.test.ts` (fonksiyonu PGlite'ta çalıştırır).

## Plus'ın bir ayı — misafire ve ücretsiz öğrenciye (20 Ekim 2026)

Ürün sahibi: "plus alan biri bütün bir plus hesabıyla neler yapabilir, kaç adet kullanabilir; misafir
ekranına ve kayıtlı ücretsiz kullanıcı ekranına dikkat çekici, en önemli nokta buymuş gibi; sinematik
ve fütüristik". Yeniden açmayın:

| Kural | Nerede |
|---|---|
| Her sayı **kredi tablosundan hesaplanır**, elle yazılmaz: Plus ayda (kredi v3, 24 Ekim 2026) 240 ders, 720 konu testi, 1.800 kart seti, 100 podcast (5 dk, **sesiyle**: senaryo + seslendirme), 1.200 sözlü deneme, 480 yazılı deneme, 1.800 fotoğraftan çözüm, 25 video ders, 2.400 soru; 1.440 sayfa not, ayda 300 fotoğraf/taranmış sayfa. "Her biri tek başına; hepsi aynı aylık haktan" her yüzeyde yazılı | `src/lib/billing/plan-value.ts` |
| "Ücretsizde kapalı" = `PLUS_ONLY_ACTIONS`: podcast, sözlü, yazılı deneme, video. Ücretsizde ders ayda ~12 (haftada 3), test ve kartlar "Derse dahil", mesaj 90, fotoğraf 30 (`free`, 24 Ekim 2026) | `PLAN_WORK[].plusOnly`, `free` |
| "Kendi ayını kur": öğrenci temposunu (günde ders/test/soru, haftada podcast/deneme, ayda video) seçer; hakkın yüzdesi, kalan pay ve aynı tempo ücretsizle kaç gün sürerdi görünür. Hazır tempolar Plus'a sığar (kredi v3: düzenli %45, sınav ayı %67, son sprint %72; en yoğunu %75'in altında). Öğrenci **kredi sayısı görmez**, yüzde görür | `TEMPO_PRESETS`, `tempoMix`, `mixShare`, `freeDaysFor` |
| Fiyat satırı: aylık fiyatın günlük karşılığı (yıllık plan 24 Ekim 2026'da kalktı), "Otomatik yenileme yok", "Kart bilgisi bize gelmez" — üçü de bugün doğru (`AUTO_RENEW_SUPPORTED = false`, PayTR iFrame). Sahte aciliyet, sahte yorum, indirim sayacı yok | `TrustLine` |
| Misafir: ana sayfada ikinci bölüm (güven çubuğunun hemen ardından). Ücretsiz öğrenci (`showsUpgradeChrome`): ~~ana ekranda kart~~ **8 Kasım 2026'dan beri ana ekranda (öğretmen sohbeti) Plus kartı yok** (ürün sahibi: "orası öğretmenle konuşma alanı"); ödeme sayfasında planların altında tam bölüm; yükseltme kapısında dört sayı. Plus/Sigma ve kurucu görmez | `landing-page.tsx`, `ogretmen/page.tsx`, `pay/page.tsx`, `upgrade-sheet.tsx` |
| Tasarım: koyu zemin, yavaş mavi-altın ışık, ufka uzanan ızgara, tarama ışığı, dönen altın kenarlı kart; altın yalnız Plus. `overflow: clip` (hidden değil): hidden kaydırılabilir kutu kuruyor, #plus-ay bağlantısıyla gelince içerik telefonda 461 px sola kaçıyordu. Sayılar sunucuda son değerle yazılır, ekrana girince sayar; hareket azaltmada durur | `plus-month.tsx`, `plus-month.css` |

Fiyatlar tek okuyucudan (`loadPlusPrices`). Bekçi: `plus-month.test.tsx`, `marketing-claims.test.ts`.

## Öğretim kalitesi (20 Ekim 2026) — kör kıyas ve beş düzeltme

Ürün sahibi: "en önemli nokta: belgedeki bilgiyi öğrenciye nasıl aktarıyoruz; bir öğrenci Cortex Astra'dan
iyi öğretiyor diyebilir mi?" Aynı belgelerden (KPSS anayasa, trigonometri, Pediatri) iki ürünün dersleri,
testleri ve podcast'i **kör** yan yana puanlandı (dört gözle: öğrenme bilimi, sınav koçu, öğrenci, kaynağa
sadakat; artı yalnız materyali okuyan "öğrenci" ajanlarına bağımsız sınav). Sonuç: **doğrulukta öndeyiz,
öğretmede değil.** Astra her derste daha çok soru soruyor, yanlışa hedefli ikinci soru veriyordu; bizim
podcast robotik ve çelişkiliydi; testimiz tablo satırlarını aynı kalıpla soruyordu. Yeniden ölçüm (3'er
örnek, aynı konuda podcast) yeni kurallarla **henüz koşulmadı** — "daha iyi öğretiyor" ancak o ölçümde her
çiftte kazanınca söylenir.

**Kör kıyasta bulunan ciddi hata — ikinci sorunun anahtarı.** Yanlıştan sonra sorulan ikinci soru yalnız
kök yazılıyor, kod ona ana sorunun anahtarını veriyordu; kök çoğu zaman başka şıkkı soruyordu. İncelenen üç
tekrarın üçünde öğrencinin **doğru** ikinci cevabı **yanlış** sayıldı ve yanlış anahtar yanılgı kayıtlarına
ve tekrar kartlarına da yazıldı.

### Ders motoru

| Yapmayın | Yapın |
|---|---|
| İkinci soruya yalnız kök yazdırmak ("şıklar aynı kalır") ya da yalnız kökü kabul etmek | Tam öğe: kendi şıkları, anahtarı, açıklaması (doğru/yanlışta `corrected`); çoktan seçmelide doğru şık ana sorununkiyle aynı metin. Yapı denetimi ve çalışma anı aynı listeye bakar (`reviewItemProblems`); yalnız-kök reddedilir, yedek zincir çalışır |
| Ders içi ikinci soruda kaynağın başka cümlesini sormak | `sameFactOnly`: `reviewGateQuestion` ve `lessonMissDrafts` aynı bayrakla; odaklı pratik bayraksız (20 Ekim "nedir" düzeltmesi orada) |
| Kaydırılan ya da yeni şıklı tekrarda ana sorunun `optionWhy`'ını bırakmak | `shiftOptions` gerekçeyi de kaydırır; yeni şık dizisinde gerekçe yok, ekran açıklamaya düşer |
| Her 3+ öğeli listede ezber kodu zorunlu tutmak (18 Ekim kararı **değişti**) | Kod yalnız sınavın sorduğu **ayrımı** kodlarsa (kategori ↔ ipucu: "Soyda Mon, zümrede Oli, din adamında Teo, toplumda Cum") ya da sınav bütün listeyi soruyorsa; yoksa kutu yok, "kod yok" sorun değil; ilk kavramda kötü kod tur açmadan çıkar |
| "Günlük hayattan" kutusu | "Örnek vaka: …": sonucu kavramın belirlediği somut durum; kaynakta olmayan sayı/kural/sonuç yok (eski başlık kabul edilmez) |

| Kural | Nerede |
|---|---|
| Her ekran tek soruyla biter (yalnız ilk ekranın sorusu başta); ara ekran sorusuzsa yüksek | `conceptStructureIssues` |
| 5+ satırlı tablo aynı kavramın 2-3 ekranına bölünür; kural yalnız kavramın kendi tablo bloklarına bakar ("aynı tablo" döngüsü kurulmasın); ilk kavramda düşük | `denseTableIssues` |
| İlk kavram tek ekran (önce dene + kısa anlatım); bölünen tablo/hesap ikinci kavramdan (soğuk ilk ekran p95 < 20 sn) | `TEACHER_SYSTEM` AKIŞ 2 |
| En fazla 9 ekran (önce 7) ve 5 kavram; ikisi de **düşük** — kapanışta denetlenen sınırı son kavram düzeltemiyor, baştan yazılıp atılıyordu | `lessonLevelStructureIssues` |
| Öğretim ölçütü (ekranlar arası tekrar yok, kaynağın kısaltması açıklanır, terim ilk geçtiğinde açıklanır, boş cümle yok, döngüsel tanım yok, soru üstündeki cümleyi geri sormaz) yazar + düzeltici + denetçide **aynı metin** | `teaching-rubric.ts` `TEACHING_RUBRIC` |
| Yeni önem `medium`: ilk kavramda tur açmaz; sonraki kavramda en çok bir kavram içi tur, gerilerse önceki ekranlar kalır; asla atma ya da baştan yazma. Yalnız ders denetimi okur; kayıtta `[öğretim]` | `teacher-lesson-run.ts`, `TEACHING_TAG` |
| Kaynak kuralının dar istisnası: kaynaktaki iki bilgiyi bağlayan neden cümlesi ve yabancı terimin birebir Türkçe karşılığı yeni bilgi değil; dışarıdan tanım yine yalnız "Genel bilgi" kutusunda | `SOURCE_LINK_EXEMPTION` (yazar + denetçi A) |
| Şık sırası dedektörü büyük "İ"yi, "ilk iki ifade"yi, "sırayla"yı yakalar; "madde" şık değil ("Anayasanın ilk üç maddesi"), "ışık" şık değil; ders **ve test** denetçisi kuralı yazarla aynı cümleyle okur | `option-reference.ts` |
| Şemadan kopyalanan yer tutucu başlık ("X ile Y farkı", "<karıştırılan kavram>", "…", "kardeş kavram") yüksek; "Hepatit A ile B farkı" gerçek ad | `placeholderTitle` |

Kayıtlı derslerdeki yalnız-kök ikinci sorular yayından sonra kod yedeğine düşer (doğru anahtarla aynı olgu).
Bekçi: `lesson-teaching-quality.test.ts`, `retry-key.test.ts`, `option-order-detector.test.ts`,
`lesson-stream-pipeline.test.ts` ("öğretim ölçütü turu"), `lesson-v3-zscore.test.tsx`.

### Konu testi (yalnız yoldaki konu testi, `scope: "topic_test"`)

Pediatri solunum testimiz kaynak tablosunun dört satırını "En olası tanı hangisidir?" kalıbıyla sordu; uyarı
ve tedavi cümlelerini hiç sormadı; KPSS testinde 5 sorudan 4'ü aynı bloktandı. Denetçi soruları tek tek
doğru buldu; teste bütün olarak bakan yoktu. Motoru paylaşan öbür yüzeyler (zayıf nokta, test aracı,
soru-cevap, odaklı pratik, son kontrol, yazılı deneme, düello, tanı, tanışma) bugünkü istemi alır.

| Kural | Nerede |
|---|---|
| Yazar, düzeltici ve denetçi aynı `TOPIC_TEST_RULE` metnini okur: her soru bir SINAVDA SORULUR maddesi (`point` alanı, maddeler numaralı); sorulmamış madde varken tekrar yok; aynı tablodan en çok 2, aynı kök kalıbı en çok 2 soruda; tablo satırı soru değildir; en az bir soru uyarı/yasak/yönetim cümlesini yoklar; dersin sorusu tekrar edilmez, dersin terimi kullanılır | `teacher-quiz.ts` |
| **Vaka** = kaynaktaki bilginin somut hâli (kaynak "küçük bebek" → "5 aylık bebek"); tablo satırını kopyalamak vaka değil; vakaya kaynakta olmayan bulgu/eşik/sayı eklenmez. Tanım yalnız bu kuralda, öbür yüzeyler değişmedi | `TOPIC_TEST_RULE`, `topicTestVerify` |
| Denetçi aynası H (tablo/cümle tekrarı), I (kalıp ya da madde tekrarı), J (kapsam), K (dersle tekrar), harfli `code`; kod da teste bütün bakar ve yalnız işaretler (`stemFrame`, `quizSetIssues`). Tablo satırı tekrarı kodda kapı değil, yalnız ölçüm (`lookupLike`) | `parseQuizIssues`, `quizSetIssues` |
| **H-K yumuşak**: düzeltilir ya da yedekle değişir (3 yedek); düzelmeyen soru sayıyı tamamlamak için **geri konur**; A-G / yapı / harfsiz sorunlu soru asla geri konmaz; düzeltme düşse de test düşmez. Teslim edilen sayı bugünkünden düşmez. J bir tur açar (yalnız öğrenciye gidecek sorularda) | `teacherQuizLoop`, `deliveryWindow` |
| Kapsam sırası: önce dersin işlediği maddeler ("(derste işlendi)"), sonra konunun öbürleri; ders yoksa hepsi | `topicTestPoints`, `pointTaught` |
| Test konunun kaydedilmiş dersini bilir (en çok 4 ders; sorular ≤12, koyu terimler ≤25, kaynaktan önce) | `lesson-quiz-context.ts` |
| Çok cevaplı soruda yanlış şıklar aynı bağlamdan; başka hastalığın tipik bulgusu çeldirici değil (yazar + denetçi G) | `MULTI_DISTRACTOR_RULE` |
| **Önceden yazılan test dersin parmak iziyle anahtarlanır** (`quiz:orta:L…`); dersten önce yazılan test açılışta verilmez; ders kaydedilince (devralınan, hazır, soğuk) sıradaki bu konunun testiyse eski silinir, yenisi derse göre istenir. Yazım sahiplendiği satıra anahtarını yazar; satır başkasınınsa ya da ders değiştiyse saklamaz | `prefetchVariant`, `topic-test-prefetch.ts` |
| Bedel: soğuk/devralınan ders yolunda konu testi iki kez önceden yazılır (ikisi de `CONTENT_PREFETCH`) | — |
| Ölçüm: `teacher_quiz` günlüğü `scope`, `softKept`, `forced`, `codes`, `lessonAware`, `lookupLike`; geri konan soru `/admin/ders-hatalari`'nda `pedagogy_salvaged` | `teacher-quiz-run.ts` |

Bekçi: `topic-test-rules.test.ts`, `topic-test-loop.test.ts` (P4 soruları birebir), `lesson-quiz-context.test.ts`,
`topic-test-prefetch.test.ts`.

### Podcast — kaynağa gönderme yok, konuşma kuralı, dinleme kontrolü

Podcast'imiz robot gibiydi: Kerem doğru cevabı verip "yanlış sanmışım" dedi; sorular cevapsız kaldı;
"Notlarındaki örnekte" dört kez geçti — **kodun kendi talimatıydı** (`podcastGroundingBrief` yazara
`"notlarındaki örnek" de` diyordu); 21 hücrelik tablo satır satır okundu; sonda soru yoktu.

| Yapmayın | Yapın |
|---|---|
| Yazara kaynağı andıran kalıp söyletmek | Örnek "kaynağı anmadan" anlatılır; YAZMA listesinde `notlarında/notlarındaki/belgende yazan`; etiketli genel bilgi yasağın dışında. Kod tek **satırsız** sorun yazar ("Kaynağa gönderme var"): düzeltme turuna gider, cümle silinmez |
| Yazara ve denetçiye ayrı kural | `DUO_TURN_RULE` (soru sonraki sırada cevaplanır; itiraf yalnız doğru söylenmeden önce; kimse kendisiyle çelişmez), `TABLE_RULE` (sıra başına ≤3 öğe, tablo 2-3 karşılaştırmaya), `REPEAT_RULE` (aynı nokta en çok iki kez) ikisinde **aynen**; `CHAPTER_RULE` yalnız yazarda |
| Denetçinin G/H/I'sını A-F gibi işlemek | `rule` harfi (`parsePodcastIssues`); kurtarmada G/H satırı çıkar, I (tablo okuma) **silinmez**; satırsız G/H bölüm düşürmez; G/H/I asla ikinci taslak sebebi değil |

**Dinleme kontrolü** (ürün sahibinin kararı): senaryo denetimden geçince test motoru (`teacherQuizLoop`,
kip "document", kaynak senaryonun kendisi) üç soru yazar; aynı `ask` ve aynı kredi (PODCAST_GENERATE 12
kalır; soğuk podcast'e +20-35 sn kabul). Kontrol podcast'i **hiçbir zaman düşürmez**; 1 dakikalık özette
yok. Oynatıcı bitince gösterilir, "Şimdi değil" ile atlanır (o zaman 1/1, puansız, kanıtsız). Cevaplanınca
"2/3" ve **kanıt** (`source_kind 'podcast'`); yol uyarlanmaz; düzey önerisi podcast'i saymaz; **yıldız sabit
20**; önbellekten yeniden dinlenen (`reused`) podcast aynı kontrolü yeniden kanıt yazmaz. Yalnız hazırlığın
podcast'inde (stüdyo ve ders podcast'i kontrolsüz). Denetçi de kontrolün kurallarını görür (`İSTEK`).
Önceden yazılmış podcast **açılıp ücreti alındıktan sonra** önbelleğe girer (önce girmiyordu, "Yeniden dinle"
ikinci kez 12 kredi alıyordu). Göç `20261020150000` (`listening_check jsonb`); okuma `select("*")`, yazma
sütun yoksa bir kez sütunsuz dener — kod göçten önce yayına çıkabilir.
Bekçi: `teacher-podcast.test.ts`, `podcast-check.test.ts`, `podcast-listening-check.test.tsx`, `podcast-episode.test.ts`.

### Günü gelen tekrar — yolun dışında, tarihe bağlı

Ürün sahibinin kararı: yanlışlar ve dersin sınav noktaları 1-3-7-14 gün sonra (sınavdan önceye sınırlı)
kendiliğinden yeniden sorulur; hazırlık sayfasında "Bugün N tekrar"; **yolu kilitlemez**. Yoldaki "Kartlarla
tekrar" düğümü (eski adı "Aralıklı tekrar") aynı oturumdaki kart destesi olarak kalır.

| Kural | Nerede |
|---|---|
| Öğe, yazarın yazıp denetçinin geçirdiği sorunun **kopyası**; model çağrısı yok, metin yeniden yazılmaz, kök kodla kurulmaz; sunarken yalnız şık sırası karışır. Yazarın tam ikinci sorusu varyant olur (çift soruluşta), yalnız-kök olmaz; varyant kendi açıklamasını gösterir | `review-items.ts` |
| Anahtar yalnız özet (`prompt_key` 16 hex): okunur kök öneki `.in()` süzgecinde tırnak/ters bölü/parantezle bozuluyor, yeniden kaçan soru 1. güne dönmüyordu | `reviewPromptKey` |
| Merdiven İstanbul günüyle 1/3/7/14; yanlış 1. güne döner, 14. günde doğru → öğrenildi; yanlış 1 günden, doğru cevaplanmış sınav noktası 3 günden başlar | `reviewDueOn`, `nextReviewStep` |
| Kaynaklar: ders sorusu (mcq/doğru-yanlış, **ilk cevap** sayılır), test/odaklı/boşluk (`reused` hariç), doğru/yanlış, sözlü, kartta "Hayır"; doğru cevaplanan `==…==` / Sınav ipucu ekranı → sınav noktası (ders başına ≤3); etkinlik başına ≤20. Yazılı deneme yanlışları v1'de girmez | `reviewDraftsFromAttempt` |
| Düğüm değil: yol sırası, `PATH_LOOKAHEAD`, önceden yazım, `complete_exam_prep_node` değişmez; kayıt yalnız bitirilen etkinlikten, RPC'den sonra, hata 0 döner | `scheduleReviewsAfterComplete`, node rotası |
| "Bugün N tekrar" yalnız o hazırlığın sayfasında; oturum `/deneme-sinavlari/[prepId]/tekrar` (tek çıkış ×, bir seferde bir soru, en çok 12 — bitişte "Bu tur bitti"; hepsi bitince "Bugünkü tekrar bitti"); `force-dynamic`, Suspense yok | `prep-review-session.tsx` |
| Not **sunucuda** (anahtar istemciye gitmez); aynı gün ikinci tıklama yazmaz; kredi, model, yıldız yok; cevap hâkimiyete yazılmaz (v1); Yanlışlarım ile ayrı | `/api/learning/exam-prep/review`, `answerReviewItem` |
| Hatırlatma: yeni cron yok; 19:00'daki tek bildirim "N tekrar bekliyor" (sıra: sınav yaklaşması > tekrar > seri > boş gün) | `study-reminder.ts` |
| Tablo `exam_prep_review_items`: satır güvenliği açık, **politika yok** (yalnız service_role); hesap silinince `purgeUserData` siler; kapatma `spaced_review` anahtarı; ölçü `/admin/beta` "Aralıklı tekrar" kartı (7 günde yeniden sorulma payı, hedef ≥ %80) | göç `20261020160000`, `review-metrics.ts` |

**Canlıya geçiş sırası: önce göç, sonra kod.** `account-deletion.ts` tabloyu siler; tablo yoksa her hesap
silme isteği `purge_exam_prep_review_items` adımında düşer.
Bekçi: `prep-review-items.test.ts` (göçü PGlite'ta), `prep-review-answer.test.ts`, `prep-review-session.test.tsx`,
`study-reminder.test.ts`, `review-metrics.test.ts`.

### Öğrenme döngüsü — yanılgı kapanır, deneme yolu bitirir, "Hazırsın" ulaşılabilir

Yanılgı satırı yazılıyor ama hiç kapanmıyordu; eğitmenle çözülen soru bağımsız doğru sayılıyordu;
notlanan yazılı deneme yoldaki düğümü hiç bitirmiyordu (sonraki "Kartlarla son tekrar", "Son kontrol",
"Hazırsın" sırayla hiç açılmıyordu); hazırlık geneli düğümler 1. konunun sayfalarından yazılıyordu; tek bir
eski yanlış "Hazırsın"ı ömür boyu kapatıyordu.

| Kural | Nerede |
|---|---|
| **Yanılgı çözülür**: aynı konu, yanılgıdan sonra, iki ayrı Türkiye gününde yardımsız doğru → `resolved_at`; eşleşme konu anahtarıyla; yanılgıyı yazan denemenin doğruları sayılmaz. Konuya bağlanmayan yanılgı (sohbet) herhangi bir konunun iki günlük doğrusuyla çözülür | `misconception-resolution.ts` |
| Her okuyucu **yalnız açık** yanılgıyı okur; çözülmüş satır yeniden yazımı engellemez. Göçsüz yayın güvenli: süzgeçli sorgu düşerse süzgeçsiz koşar, **hepsi açık** sayılır — asla "0 açık" sanılmaz | `misconception-store.ts` |
| **"Hazırsın"** = her planlı konu ölçülmüş ve sağlam (%85+, ≥3 öğe), açık yanılgı 0, yazılı deneme hedefte ya da üstünde (**zorunlu**), kapsam %100. `!anyWrong` ve `measuredSuccessPct >= 100` kalktı: düzelmiş hata kapatmaz. Yüzde dürüst kalır, iddia yoksa en çok 99 | `computeExamReadiness`, `readiness-screen.ts` |
| Eğitmen yardımı cevap **kilitlenmeden önce** gelirse soru ipuçlu (bağımsız başarı sayılmaz); kilit testte "Kontrol et" | `hintsUsedRef`, `markHint`, `onUsed`, `onReveal` |
| Ek testlerin adı dürüst: "İkinci test" / "Üçüncü test" (karışık/zor test **kurulmaz**); yoldaki adım "Kartlarla tekrar" | `practiceActivity`, `PLAN_NODE_META.spaced`, göç `20261020171000` (yalnız UPDATE) |
| **Notlanan tam deneme** yoldaki "Yazılı deneme" düğümünü tamamlar (`mock:<kayıt>` ile tek kayıt), her soru kendi konusuna kanıt; **30 Ekim 2026 (Paket I #8): yalnız düğüm açıksa** (sırası gelmiş ya da öğrenci seçip açmış); kilitli düğümde çözülen deneme adımı bitirmez, kanıt yine yazılır; takvim yeniden kurulmadan önce; bitmiş deneme varken ikinci deneme konmaz; sonucu soru incelemesine gider | `prep-writeback.ts`, `grade-exam.ts`, `sonuc/page.tsx` |
| "Devam et" yalnız yolun penceresinde; sınav günü türleri sırası gelince | `preferNextNodeForTracking` |
| Hazırlık geneli düğüm **en zayıf konuya** yönelir (içerik `testedTopic` taşır); `?konu=` o konunun kaydını okur; son kart destesi konu değişince yeniden yazılır; sırası gelen "Bilgi boşlukları" boşluk yokken kilitli dönmez | `prep-wide-target.ts`, `isPathTurn` |

Göçler: `20261020170000` (`resolved_at`) ve `20261020171000` (başlıklar). Bekçi: `misconception-resolution.test.ts`,
`learning-loop-store.test.ts`, `learning-loop-readiness.test.ts`, `learning-loop-path.test.ts`, `exam-node-hints.test.tsx`,
`mock-exam-prep-writeback.test.ts`, `prep-wide-target.test.ts`.

### Dört göç, kod yayınından önce, SQL ekranında (sırayla)

| Göç | Ne | Kod göçsüz? |
|---|---|---|
| `20261020150000_podcast_listening_check` | `exam_prep_podcasts.listening_check jsonb` | Güvenli (önbellekteki podcast kontrolsüz) |
| `20261020160000_prep_review_items` | yeni tablo + `spaced_review` anahtarı | **Değil**: hesap silme düşer |
| `20261020170000_misconception_resolution` | `exam_prep_misconceptions.resolved_at` + dizin | Güvenli (hepsi açık sayılır) |
| `20261020171000_path_labels` | yalnız `UPDATE` (başlıklar) | Güvenli (eski adlar kalır) |

Her biri için aynı oturumda `insert into supabase_migrations.schema_migrations (version, name) values ('<zaman>', '<ad>')`.
`DROP POLICY` yok, `supabase db push` yok. Doğrulama: `/admin/sistem` → "Dinleme kontrolü önbelleği",
"Aralıklı tekrar kaydı", "Yanılgı çözümü" yeşil.

### İnceleme 22 Ekim 2026 — beş boyut, kapanan bulgular

Öğretim kalitesi dalı (PR #387) beş ayrı inceleyiciyle (ikinci soru notlandırma, ders döngüsü, deneme yazımı,
hedefleme/ipucu/yanılgı, test-podcast-tekrar kuralları) yeniden okundu. Anahtar hatası yok; kapananlar:

| Bulgu | Kural | Nerede |
|---|---|---|
| **Aynı deneme ikinci kez notlanıyordu** (sonuçtan "geri" + "Bitir", zaman aşımı sonrası ikinci gönderim): yol düğümü iki kez bitiyor, kanıt ve hâkimiyet iki kez yazılıyordu | Notlanmış kayıt varsa aynı sonuç döner, hiçbir şey yeniden yazılmaz; düğüm kaydının anahtarı denemenin kimliği (`mock:<examId>`) | `grade-exam.ts`, `prep-node-link.ts` |
| Erken çözülen deneme + zorunlu yeniden planlama → sıradaki adım bitince "sonraki düğüm" bitmiş deneme çıkıyor, yol kilitli kalıyordu; deneme sonrakini ("Kartlarla son tekrar") sırası gelmeden açıyordu | Sıradaki = ilk **kilitli** düğüm (bitmiş atlanır); önünde bitmemiş adım varken biten düğüm sonrakini açmaz; dönen nextId bitmişi atlar | göç `20261022120000_complete_node_in_order.sql` (yalnız fonksiyon gövdesi) |
| Değerlendirme düğümü deneme puanını son 40 etkinlikte arıyordu | Bitmiş written_exam düğümünün son kaydından; açık yanılgı toplamı bütün satırlardan (/degerlendirme ile aynı) | `exam-local-session.ts` |
| Açık yanılgı sayısı iki okumada da düşünce 0 sayılıyordu; boşluk/değerlendirme okuma hatasında "boşluk yok" diye adım bitiyordu | `countOpenMisconceptions` → `null` (bilinmiyor) → "Hazırsın" kapalı, tavan %85; gaps/readiness okuma hatasında istek düşer (ekran bir kez yeniden dener) | `misconception-store.ts`, `openMisconceptionsKnown` |
| İpucuyla doğru cevaplanan ilk deneme konuyu "sağlam" yapıyordu (bağımsız kanıt yokken ilk deneme oranına düşüyordu) | İpuculu cevap ilk denemenin toplamında, doğrusunda değil | `foldTopicMastery` |
| Hazır sorularla açılan odaklı pratik/son kontrol yanılgıyı düğümün devraldığı 1. konuya yazıyordu; tekrar satırı `testedTopic`'i okumuyordu | Yanılgı sorunun kendi konusuna (`question.topic`); tekrar satırı `testedTopic` | `extractMisconceptions`, `reviewDraftsFromAttempt` |
| "En zayıf konu" satır sırasıydı; `?konu=` hazır soru varken yok sayılıyordu | Zayıflar güvene göre sıralı; seçilen konu önce hazır sorulardan (`focusTopic`) | `collectWeakTopics`, node rotası |
| Önbellekten gelen podcast ilk dinleyişte de `reused` taşıyor, kontrolün ilk cevabı kanıtsız kalıyordu | Kanıt: `reused` değilse **ya da** düğümün ilk kaydıysa | `extractAnswerEvidence` |
| Yazarın tam ikinci sorusu yeni şıklarla gelince ana sorunun whyWrong/hint'i gösteriliyordu; "ne olur / ne sağlar / kim" kökleri bozuk sayılıyordu; aynı doğruyu taşıyan tam öğenin "Doğrusu"su gizleniyordu | Şık kümesi aynıysa ana metinler kalır, değilse tekrarın açıklaması; yalın "ne" ve "kim" soru sözcüğü; rota `corrected`'ı olduğu gibi verir | `resolveCheckForGrade`, `asksQuestion`, grade-check |
| Ders denetçisi aynı belirtiyi hem C (high) hem J (medium) diye okuyordu; ilk kavrama "2-3 ekrana böl" yapı kuralı gidiyordu; iki küçük tablonun satırları toplanıyordu; her "…" ve "a<b" yer tutucu sayılıyordu; öğretim turuna düşük yapı kuralları gidiyor, ekran düşüren düzeltme yayımlanıyordu | Kavramı bilmeden çözülen soru yalnız J; bölme cümlesi ilk kavramda yok; en büyük tablo sayılır; "…" yalnız ≤3 kelimelik değerde, `<…>` harfe yapışık değilse; öğretim turuna yalnız medium (+ yapı dışı low), ekran düşerse önceki hâl | `teacher-lesson.ts`, `teacher-lesson-run.ts` |
| Hedef puan girilmemişse karar %70'e göreydi ama ekran söylemiyordu; inceleme sayfası notlanmamış taslağı açabiliyordu | `DEFAULT_TARGET_SCORE` ekranda da; yalnız `completed_at` dolu kayıt | `readiness-screen.ts`, `incele/page.tsx` |

Düzeltilmeyen (kozmetik, kabul): "Yanlış yaptığın N soru yarın yeniden sorulacak" sayısı eş zamanlı çift
tamamlamada fazla sayabilir. Bekçi: `complete-node-in-order.test.ts` (PGlite), `retry-key.test.ts`,
`lesson-teaching-quality.test.ts`, `lesson-stream-pipeline.test.ts` ("ekran düşürmez"), `learning-tracking.test.ts`,
`learning-loop-readiness.test.ts`, `focused-practice.test.ts`, `mock-exam-prep-writeback.test.ts`.

### İkinci kör ölçüm (22–23 Ekim 2026) — doğrulukta öndeyiz, öğrencinin gözünde değil

Ayrıntı ve sayılar geçici ölçüm raporundaydı (5 Kasım 2026'da depodan kaldırıldı). 80 yargının (10 çift × 2 sıra × 4 göz)
sadakatte 20'si, sınav gözünde 18'i bizden yana; öğrenci gözünde 12'si, podcast'te üç göz Astra'dan yana. Ortak
eleştiri: "kaynağın tekrarı gibi okunuyor". Yeniden açmayın:

| Yapmayın | Yapın |
|---|---|
| Aynı paragrafı ya da tabloyu ikinci ekranda yeniden vermek | Kod işaretler (öğretim önemi, `repetitionIssues`); ölçütün 1. maddesi |
| Kuralı "Bir kişi …" diye yeniden söyleyen "Örnek vaka" | Kim, ne oldu, kavram yüzünden sonuç; kod sözcüklerin %80'i anlatılmışsa işaretler; ölçütün 10. maddesi |
| "Genel oy için verilen bilgi 1934 yılıdır", "Notlarda … belirtiliyor" | Bilgiyi doğrudan söyle (`sourceFrameIssue`, ölçütün 9. maddesi); genel bilgi kutusu hariç |
| İkinci soruda ana sorunun kökünü ya da "Doğrusu" cümlesini yeniden sormak | `nearSameQuestion` (sayılar aynı + içerik sözcüklerinin %85'i): yapı denetimi ve çalışma anı reddeder. Sayıları değişen hesap sorusu yeni sorudur |
| Podcast'te "Evet;/Hayır;" açılışı, yalnız soru soran Kerem, bağlamsız "Bu konu sınavda ağırlıklı." | `DUO_TURN_RULE` (yazar + denetçi); kod 3+ evet/hayır satırını ve diyalogda Kerem'in %60+ soru sırasını işaretler (yayını durdurmaz); sınav ağırlığı "hangi noktası soruluyor"la söylenir |

Bekçi: `teaching-quality-round2.test.ts`. Sıradaki: yayından sonra aynı on çiftle üçüncü tur.

### Üçüncü–altıncı kör ölçüm (23 Ekim 2026) — "Neden böyle?", öğrenci ölçüleri, podcast

Ayrıntı geçici ölçüm ve karşılaştırma raporlarındaydı (5 Kasım 2026'da depodan kaldırıldı; kalıcı kararlar
aşağıdaki tablodadır). Derslerde öğrenci gözü 4/18'den 13-15/18'e çıktı;
öğrenme, sınav ve sadakat gözü 18/18 bizde; yalnız materyali okuyan öğrenci ajanının sınavı Cortex 61/75,
Astra 31/75. Podcast'te Astra hâlâ önde (aşağıda). Yeniden açmayın:

| Konu | Kural | Nerede |
|---|---|---|
| Kapanış kısmı olmayan kavram (#389) | Denetçi "Bu kısım dersin son kısmı DEĞİL" notunu görür; ders düzeyi kuralı (özet, tekrar) ara kavramda istenmez. Düzleşmiş tablo ilk kavramda düşük; yalnız ikinci soru sorunu kaldıysa ikinci sorular çıkar, kavram yayımlanır (`stripReviews`) | `teacher-lesson.ts`, `teacher-lesson-run.ts` |
| "Neden böyle?" kutusu (#390, ürün sahibinin kararı) | Belgeli derste en az bir tane: `note`, tone `general`, başlık "Neden böyle…"; kaynaktaki iki bilgiyi bağlayan neden ya da etiketli ders kitabı nedeni (`WHY_NOTE_RULE`, yazar + denetçi H). Döngüsel kutu ("çünkü farklıdır") denetçide medium, **çıkarılır ve yenisi istenmez** (`whyDropped`) | `teaching-rubric.ts`, `isWhyNote`, `isCircularWhyIssue` |
| Öğretim puanı (#390) | Denetçi her kavrama `teaching:{score,reason}` (1-5) yazar; **3'ün altı** ilk kavram dışında bir öğretim turu açar (≤3 denendi: yazım yavaşladı, kazanç yok) | `TEACHING_SCORE_RULE`, `parseTeachingScore` |
| Kapanışta tablo kuralı son kavramı düşürüyordu | Düzleşmiş/yoğun tablo sorunu bir turdan sonra kabul edilir (`isLayoutIssue`) | `teacher-lesson-run.ts` |
| Gerçek öğrenci ölçüleri (#391) | Üç kart `/admin/beta`'da: tekrar cevaplarının basamağa göre doğruluğu (`exam_prep_review_answers`), ders sonu puanı, günlük kalite örneği (`lesson_quality_samples`: her ders açılışında denetçinin puanı; günlük cron'da 3 dersi bağımsız yargıç 0-100 puanlar). Yeni cron yok: örnek `subscription-renewal` içinde, özetten sonra (`maxDuration=300`). Satırlara belge metni yazılmaz | göç `20261023120000_learning_signals.sql` (canlıda), `learning-signals.ts`, `lesson-quality-judge.ts` |
| Podcast (ürün sahibinin kararı: "konuşma önce, denetim yalnız doğruluk") | Yazar bölüm planını (sahne, neden, benzetme) satırlardan önce yazar. Akış kuralları (tekrar, cevapsız soru, ikinci itiraf, evet/hayır, bağlamsız sınav satırı) **satır sildirmez, düzeltme turu açmaz**, yalnız kayda geçer (`podcastFlowNotes`); denetçide A-F yüksek, G-J düşük. Etiketli genel bilgi en çok üç yerde | `teacher-podcast.ts` |
| Dinleme kontrolü | 5 soru, sonuncusu çok cevaplı (önce 3). Test motoruna **kontrolün kendi saati** verilir (en çok 120 sn geri): podcast'in saatiyle 150 sn'yi geçen podcast'te düzeltme turu kalmıyor, 5 sorudan 2'si geliyordu | `podcast-check.ts`, `teacher-podcast-run.ts` `CHECK_LOOP_HEADROOM_MS` |
| Kök cevabı ele veriyor | Tek rakam da sayılır ("6 aylıkken … hangi yaş?" → "6 ay") | `teacher-quiz.ts` `answerOnlyWordInStem` |

**Podcast: ders kitabı nedeni (ürün sahibinin kararı, 23 Ekim 2026: "Astra seviyesine taşımak için ne gerekiyorsa").**
Sayı, eşik, yaş, tanı, tedavi ve sınıflandırma yine yalnız kaynaktan. Kaynak nedeni vermiyorsa ders kitabının nedeni üç
açılıştan biriyle (en çok 5 cümle); açılış ekranda kalır, seste okunmaz. **Aynı gece etiket tümden kalktı (aşağıda).**
Kaynaktaki kuralın tipik vakası etiketsiz örnek olabilir; denetçi F ikisinin de doğruluğuna bakar. Kapsam kalır,
derinlik seçilir (`FOCUS_RULE`). 21. ölçüm (Cortex / Astra): öğrenme 57 / 58, sınav 73 / 65, öğrenci 58 / 73,
sadakat 84 / 63 (6. ölçümde 44 / 62 / 48 / 78).

| Yeniden denemeyin | Ölçülen sonuç |
|---|---|
| "3-5 nokta seç, gerisini sayma" | Gelişim tablosu ve alarm bulguları atıldı; sınav gözü 62 → 45-49 |
| Daha büyük yazar (gpt-6-sol) ya da "orta" düşünme | Öğrenci gözü değişmedi (50-57); sol podcast başına ~$0,07-0,12, kredisi $0,012 |
| Yazımdan önce ayrı "öğretmen notu" çağrısı | Puan aynı; podcast 20-30 sn uzadı, dinleme kontrolü 170 sn sınırına takılıp çıkmadı |
| Başka konudan biçim örneği, "basamakları tek tek sordur" | Podcast kısaldı; öğrenci ve öğrenme gözü düştü |

**23 Ekim 2026 gecesi, ürün sahibinin kararı: podcast'te ders kitabı bilgisi etiketsiz.** Neden, mekanizma, tipik
vaka, benzetme ve terim açıklaması etiket koymadan; sayı, eşik, yaş sınırı, doz, tanı ölçütü ve sınıflandırma yine
yalnız kaynaktan, kaynakla çelişen ya da aciliyeti yükselten cümle yok (`RULE_DOCUMENT`, denetçi A/B/F). Yalnız
podcast; ders, test, sohbet değişmedi. Eski etiketler kayıtlı podcast'lerde duruyor, `podcast-textbook.ts` onları
tanır (kontrol sormaz, ses okumaz). 22. ölçüm: öğrenme 54 / 55, sınav 70 / 63, öğrenci 60 / 74, sadakat 85 / 60.
Ana sayfa ve güven kartı buna göre ("notuna dayanır", "podcast ders kitabı bilgisiyle açar"). Dinleme kontrolü 210.
sn'ye kadar başlar, düzeltme turları 255. sn'de biter (`checkLoopClock`; önce 170. sn'den sonra hiç başlamıyordu).

**Senarist yazar (23 Ekim 2026 gecesi; ürün sahibi: "öğrenci en az 70 olacak, ne varsa yap").** İki sesli türler
(diyalog, soru-cevap) kısa bir senarist istemiyle **düz senaryo** yazar (`## Bölüm`, `Ada: …`, `Kerem: …`); kod bölümlere
ayırır (`podcast-script-writer.ts`, `scriptToDraft`). Neden: 8.000 karakterlik kural listesi ve satır satır JSON şeması
yazarı "tablo okuyan" bir forma itiyordu (22 turda öğrenci gözü 60'ı geçmedi). Senarist luna ile, orta düşünmeyle.
**Yalnız luna (ürün sahibinin kararı, 23 Ekim 2026):** gpt-6-sol denendi (28-29. tur öğrenci 64,6 / 69, podcast başına
~$0,07, kredi $0,012) ve bırakıldı; başka model kullanılmaz. Luna ile 25. tur öğrenci 65 / 72. Düzeltme turu 150. sn'den
sonra açılmaz. **70 hedefi tutmadı.**

| Yeniden denemeyin | Ölçülen sonuç |
|---|---|
| Taslaktan sonra "kulak düzeltmesi" (uzun sıraları bölen ikinci çağrı) | Öğrenci 49, sadakat 72: "Peki 9 ayda?" dolguları konuşmayı kopardı |
| "Her satırdan yalnız ayırt edici bilgi" | Model uymadı; öğrenci 63 |
| Senarist luna "düşük" | Öğrenci 62-63,5; "orta" 65 |

Kalan açık (öğrenci gözü): Astra basamakların bir kısmını atlayıp kaynakta olmayan iddialarla rahat bir sohbet
kuruyor; bizimki bütün satırları doğru taşıyor. (Ölçüm raporu 5 Kasım 2026'da depodan kaldırıldı.) Ölçüm betiği notu: yargıca giden
döküm oynatıcının yaptığını gösterir (aynı konuşmacının cümleleri tek sıra, "Dur ve düşün" rozet + 4 sn ara,
ders kitabı açılışı okunmaz).

Bekçi: `teaching-quality-round2.test.ts`, `learning-signals.test.ts` (göçü PGlite'ta), `podcast-check.test.ts`,
`teacher-podcast.test.ts`, `teacher-quiz.test.ts` ("tek rakamlı cevap"), `podcast-textbook.test.ts`, `marketing-claims.test.ts`, `podcast-script-writer.test.ts`.

## Soru çözücü (23 Ekim 2026) — fotoğraf ya da yazılı soru, her ders, ≤15 sn

Ürün sahibi: "Astra'da en çok kullanılan özellik … yüzde 100 doğruluk … maksimum 15 sn … en basit dille … kendi
belgesinde olmayan soru da olabilir … kendi tasarım dilimizi kullan". Astra'da 10 dersten 10 soru çözüldü (10/10;
sözel 3–10 sn, işlemli 17–27 sn). Ayrıntı ve ölçümler: `cortex-plus/docs/delivery/SORU-COZUCU-23-EKIM.md`.

| Kural | Nerede |
|---|---|
| İki **bağımsız** luna çağrısı aynı anda (tam çözüm + yalnız cevap); kod cevabı şıklarla eşler ve her adımın eşitlik zincirini yeniden hesaplar (`eval` yok; sayıya bitişik tek harf değişkendir: "2x" birim sayılmaz); uyuşmazsa uzlaştırma, emin değilse "Emin değiliz" | `src/lib/solve/question-solver.ts`, `step-arithmetic.ts`, `solve-run.ts` |
| İlk çözüm ekranda, gpt-4.1 denetimi arkada; "doğrulandı" yalnız denetçi **açıkça** onaylayınca (`verified.confirmed`); itiraz + farklı cevap → çözüm değişir ve söylenir | `solve-run.ts`, `solve-client.ts` |
| Ücretsizde fotoğraf günde **1** (24 Ekim 2026'dan beri SQL sayacı; önce Redis'te günde 3), yazılı soru günde 3 mesajdan; Plus `IMAGE_SOLUTION` (4); okunmayan fotoğraf iade, hak geri döner | `solve-run.ts`, `credit_reserve_metered` |
| Sohbetteki fotoğraf da bu motora gider, aynı kart sohbette çizilir; çözüm sohbete metin olarak **ilk çözümle** kaydedilir (denetimi beklemez, düzeltilirse metin de düzelir). Görsel **yalnız eklendiği mesajla** gider: eskiden `activeDocumentId`'de kalıp sonraki her mesajı fotoğraf fiyatından ücretliyordu | `chat-panel.tsx` `solvePhoto`, `api/ai/solve/route.ts`, `solve-chat-save.ts` |
| Hazırlık sayfası üst çubuğunda kamera → `/soru-coz?hazirlik=…`; şıklı soru "Tekrar listeme ekle" ile o hazırlığın günü gelen tekrarına girer ("Çözdüğün soru"). Soru ve cevap **imzalı belirteçten** (HMAC, 6 saat), tarayıcıdan değil | `solve-review.ts`, `/api/learning/exam-prep/review/solved` |
| Eski `/api/ai/solve-image` ve `image-solver.tsx` silindi; "yüzde 100" ya da "her zaman doğru" yazılmaz | — |

Ölçüm (tam motor, 10 ders): Plus ilk çözüm 2,9–5,1 sn, onay ≤7,2 sn; ücretsiz ilk çözüm 5,6–9,5 sn, onay ≤10,7 sn;
iki turda 10/10 doğru ve hepsi denetçi onaylı; soru başına ~0,003 $. Bekçi: `question-solver.test.ts`.

## Sohbette tek model çağrısı (24 Ekim 2026) — denetim yalnız belgeye dayanan cevapta

Ürün sahibinin kararı, maliyet ölçümünden sonra (`cortex-plus/docs/delivery/MALIYET-VERGI-24-EKIM.md`): normal bir
öğrencinin model giderinin %56'sı sohbet mesajıydı ve her mesaj en az iki çağrı yapıyordu (cevap + denetim).
"Bütün içerik model denetiminden geçer" kuralının **tek istisnası** sohbetteki genel bilgi cevabıdır.

| Cevap | Denetim |
|---|---|
| Genel sohbet; belge modunda kanıt bulunamadı; "belgede yok" diye etiketlenmiş dış cevap; hazırlık sohbetinde soru belgede yok (`decision` "out"/"unknown") ya da mod "Genel sohbet" | Yok, tek çağrı |
| Belgeye dayanan cevap (kanıt var / `decision` "in"), "Yalnızca belgem" modu, görsel ekli soru, sesli ders | Bugünkü gibi (denetim + belge denetimi) |

Ders, test, podcast, kartlar ve öteki içerik motorları değişmedi. Ana sayfa "Dersler notuna karşı denetlenir" der,
"her içerik" demez. Bekçi: `chat-single-call.test.ts` (`chatAnswerNeedsReview`, `runTeacherTutor({ verify })`).

Sohbet denetimi de 24 Ekim 2026'dan beri **luna** (ürün sahibinin kararı: "Denetimi luna'ya al, mesaj 3 kredi
kalsın"): `verifyEducationalContent` ve `verifyDocumentAnswer` `model` alır; görselli soruda gören model (gpt-4.1)
kalır. Belge ekli eski sohbet mesajı gpt-4.1 denetimiyle ~$0,026 tutuyordu.

## Kredi v3 ve sayaçlı ücretsiz katman (24 Ekim 2026) — haftada 3 ders, günde 3 mesaj, 1 fotoğraf

Ürün sahibinin kararları, maliyet ve vergi hesabından sonra (`cortex-plus/docs/delivery/MALIYET-VERGI-24-EKIM.md`;
gerekçe ve tablo `docs/delivery/KREDI-SISTEMI.md` başı). v2'de ders, test ve mesaj ölçülen maliyetin 2-5 katı
altındaydı; Plus'ın tamamını kullanan öğrenci ve ücretsiz katman zarar ettiriyordu. Yukarıdaki v2 bölümünün
fiyatları, "Ücretsiz katman (3 Ekim)" bölümünün günlük hakkı ve "Plus'ın bir ayı" sayıları bununla değişti.

| Kural | Nerede |
|---|---|
| Fiyat v3 (1 kredi ≈ $0,001 gerçek maliyet): ders **30**, test **10**, kart **4**, sayfa **5**, fotoğraf **4**, sözlü **6**; mesaj **3 kalır**; Plus ayda 7.200 / haftada 2.700 aynı → ayda 240 ders ya da 2.400 mesaj | göç `20261024120000`, `price-table.ts` |
| Ücretsiz hesabın günlük kredisi **0** (yeni cüzdanın varsayılanı da 0); ders haftada 3 (Pazartesi 00:00 İstanbul, `2026-W43`), mesaj günde 3, fotoğraf günde 1 — sayaç `free_usage`, tek giriş `credit_reserve_metered` | sayaçlar göç `20261024121000`, günlük 0 göç `20261024123000`, `free-meters.ts` |
| **Derse dahil olanlar sayılmaz, Araçlar dersten düşer:** ders içi yardım (koç, açıklama, geri bildirim, tanışma, tanı) ve yolda dersi açılmış konunun test/kartları `included` (günde 40, görünmez); Araçlar'daki test/kart/doğru-yanlış ve dersi açılmamış konunun testi ders hakkından; "Farklı anlat" yeni ders | `node-free-meter.ts` `nodeMeterFor`, çağıranlarda `freeMeter` |
| Plus'ta (ücretsizde açılmaz): podcast, sözlü, yazılı deneme, video, sesli tur, **ses** — açık liste, fiyattan türetilmez (fiyat değişince kapı ters dönüyordu) | `PLUS_ONLY_ACTIONS` = SQL `plus_only_action`, `PLUS_ONLY_NODE_KINDS` |
| Ret kodları 402: `free_lesson_limit`, `free_chat_limit`, `free_photo_limit`, `free_included_limit`, `premium_required`; kapı sayacın saatini gösterir, Plus işinde "doldu" ve geri sayım yok | `refusalCode`, `credit-gate.tsx`, `guards.ts` |
| Sayaç dolunca hediye bakiyesi yetiyorsa iş onunla; iade aynı dönemde sayacı geri verir | `credit_reserve_metered`, `credit_refund` |
| Davet: doğrulanmış davetli ilk işinde (ücretsiz, Plus ya da denemede) **iki tarafa bir kez 90 kredi** (3 ders), davet eden en çok 3 davetten; iki cüzdan ilk hediyeden önce kimlik sırasıyla birlikte kilitlenir (sınır aşılmaz, karşılıklı davet birbirini kilitlemez); çarpan kalktı | `grant_referral_gift`, `referral.ts` |
| Yıllık planlar satıştan kalktı (`active = false`); elinde olan dönem sonuna kadar Plus, planını okur (`plans_held_by_user`). `20260906130000_subscription_billing.sql` yeniden uygulanmaz | göç `20261024122000`, `plan-prices.ts` |
| **Yayın sırası** (hiçbir ara durum ücretsizi düşürmez): (a) `20261024121000` **koddan önce** (yalnız ekleme; eski kod v2 gibi çalışır, `free_usage` silme için hazır), **push'tan önce** `select to_regprocedure('public.credit_reserve_metered(uuid,text,text,integer,text)') is not null` `true` dönmeli (ya da `node cortex-plus/scripts/acilis-kapisi.mjs --db`); (b) kod yayına; (c) **tek SQL çalıştırmasında** `20261024120000` + `20261024123000` ve iki kayıt satırı; (d) `20261024122000` kod yayındayken herhangi bir an; (e) `/admin/sistem` yeşil (ders 30, `free_usage` ve `unverified_allowance()` 0 birlikte), sonra "Ücretsiz gibi gör". (c) ayrı ayrı çalıştırılmaz: yalnız fiyat göçüyle ders (30) v2 günlük hakkına (6) sığmaz. Kayıt satırları her yerde `on conflict (version) do nothing` ile (geri almadan sonra v3'e dönerken satırlar zaten var; düz insert duplicate key ile düşer, iki göç de uygulanmaz). PGRST202 düşüşü (`credit/service.ts`) yalnız emniyet: (a) atlanırsa ücretsiz fotoğraf v2 günlük hakkına sığmaz, tek iz `console.warn` | `KREDI-SISTEMI.md` "Canlıya geçiş" (kayıt satırları SQL olarak orada) |
| **Kodu geri almak (c)'den sonra önce SQL ister:** `supabase/rollback/20261024_kredi_v3_geri_al.sql` (göç değil; v2 fiyatları, v2 `credit_reserve`, günlük 6, eski varsayılanlar; hiçbir şey silmez, sonuç (a)+(b) durumu), sonra Instant Rollback. Dosyasız geri alma ücretsiz katmanı kapatır: eski kod `credit_reserve`'ü doğrudan çağırır. **Kabul edilen boşluk:** (c) ile geri alma arasında yenilenen abone dönemi davet çarpansız kalır (davetli Plus 21.600 yerine 7.200), çarpan sonraki yenilemede döner; tamamlama bilerek yok — 24 Ekim 2026'da etkin ücretli abonelik ve artı bakiyeli cüzdan yoktu | `docs/ops/yayin-geri-alma.md` C |
| "Ücretsiz gibi gör" ücretsiz sayaçlarla çalışır (açılınca sıfırlanır), önizlemeye abonelikten önce bakılır (aboneliği olan kurucu da sayaca girer), sayaç dolunca kurucunun cüzdanına düşmez; (c)'den önce açılmaz | `free-preview-actions.ts`, `credit_reserve_metered` |

Eski `image-quota.ts` (Redis'te günde 3 fotoğraf) silindi; fotoğraf sayacı SQL'de. Öğrenci kredi sayısı görmez,
sayaç "Bu haftaki ders 2/3" diye `/krediler`'de görünür. Bekçi: `free-tier-counts.test.ts` (göçleri yayın sırasıyla ve
geri alma dosyasını PGlite'ta çalıştırır), `free-meters.test.ts`, `free-reach.test.tsx`, `plus-month.test.tsx`, `marketing-claims.test.ts`,
`schema-probe.test.ts` ("Kredi v3 ve ücretsiz sayaçlar" kritik).

## Lansman testi (24 Ekim 2026) — ücretsiz yol, tek test yazımı, ders denetçisi

Ürün sahibi: "yarın lansman; fotoğraf, 4-5 belgeden yol, her özellik tek tek tam çalışıyor mu". Canlıda ücretsiz
önizleme ve Plus ile (5 $ bütçe) gezildi; bulgular ve düzeltmeler PR #398. Yeniden açmayın:

| Bulgu | Kural | Nerede |
|---|---|---|
| **Ücretsiz öğrencinin yolu 2. adımda kilitleniyordu**: şablon ilk dersin arkasına podcast ve sözlü koyuyor, ikisi Plus'ta; "önünde bitmemiş adım" kuralı gerisini açmıyordu (beta denemesi bitince de aynı) | Ücretsiz hesapta (`credit_reserve_metered` ile aynı karar: önizlemedeki kurucu ücretsiz) Plus adımı bitmemiş sayılmaz, açılırsa arkasındaki adım da açılır, `nextId` onu atlar. "Sıradaki", "Devam et" ve önceden yazım penceresi Plus adımını saymaz (`pathSkipKinds`). Düzeltmeden önce takılan yol hazırlık sayfasında bir kez açılır (`freePathUnblockIds`) | göç `20261024130000` (canlıda), `node-free-meter.ts`, `learning-tracking.ts` |
| Konu testi üç kez yazılıyordu (dersten önce, ders kaydından sonra, soğuk istek): 150-230 sn | İstek aynı seçimle süren önceden yazımı 100 sn'ye kadar bekler; öğrenci beklerken yalnız pedagojik tur açılmaz (`urgent`); konunun dersi yazılırken test önceden yazılmaz | `waitForPrefetchReady`, `teacherQuizLoop`, `topicLessonInFlight` |
| Ders 257 sn sürdü, ana üç kavram atıldı: ilk kavramın adı konunun kendisiydi, denetçi bütün "Sınavda sorulur" maddelerini tek ekranlık ilk kavramda eksik saydı | Eksik madde `medium`, yanlış aktarılan madde `high`; doğru/yanlışın ikinci sorusunun cevabı ana sorudan farklı olabilir; `….check.check.review` de ikinci soru sorunu | `exam-points.ts`, `teacher-lesson.ts` |
| Çok sorulu fotoğraf ~90 sn sonra "tamamlanamadı" | Tek soru çözülür (nottaki numara, yoksa ilk soru); öbürleri adıyla söylenir | `ONE_QUESTION_RULE`, `otherQuestionsLine` |
| Hazırlık adı ilk üç sistemden ("Sinir, Endokrin ve Duyu Sistemleri"): istem 32 konunun ilk 15'ini taşıyordu | Ünite adları + listeye yayılan 15 konu | `spreadTopics`, `prepTitleUserPrompt` |
| Ünitesiz ilk konu kurulum listesinde "Diğer" altında en sonda | Liste yolun sırasıyla (`listSegments`) | `exam-wizard-copy.ts` |
| Fotoğraflar notun konularını "…Eşleştirme Kartı", "…Şeması" diye ikinci kez açtı | Başlık içeriği adlandırır; tekrar eden dosya ayrı konu açmaz (yardımcı kaynak olarak bağlanır) | `outline-oneshot.ts` |

Bekçi: `free-path-plus-skip.test.ts`, `complete-node-in-order.test.ts` (PGlite: ücretsiz, Plus, kurucu, önizleme),
`launch-latency.test.ts`, `lesson-exam-point-severity.test.ts`, `lesson-prefetch.test.ts`, `prep-title.test.ts`.

**İkinci tur (aynı gün, #398 yayındayken; PR #399):**

| Bulgu | Kural | Nerede |
|---|---|---|
| **Video ders canlıda hiç çalışmıyordu**: `400 The model 'gpt-image-1' does not exist` (canlı anahtarın projesi bu modeli görmüyor, yerel anahtar görüyor) | Resim adımı yalnız "model yok" hatasında sıradakini dener (ayarlı model → `gpt-image-1.5` → `gpt-image-1-mini` → `gpt-image-2`), çalışanı hatırlar, kullanımı gerçek modelle yazar. Yedek modellerin fiyat satırı yok: `/admin/maliyetler` onları saymaz | `video-run.ts` `imageModelLadder` |
| Ders açılışı süren ısınmayı 20 sn bekleyip **aynı dersi ikinci kez** yazıyordu (ilk ekran 52 sn) | 55 sn'den yeni başlamış yazımın ilk kavramı beklenir (tavan 45 sn) | `peekBuildingPrefetch` |
| Konunun sınav maddeleri başka belgenin analizinden geldi; ders PDF'in 1. sayfasından yazılırken denetçi "kaynakta yok" diye tur açtı | Belgeli derse yalnız kendi sayfalarında geçen maddeler | `examPointsInSource` |
| Kodun ikinci soru kuralı başka sorunla birlikte her turda geri geliyordu | Yapı kuralına takılan ikinci soru hemen çıkar, yedek doğru anahtarla kurulur | `teacher-lesson-run.ts` |
| Ücretsiz yolda dersin arkasındaki Soru-Cevap önceden yazılmıyordu (48 sn); 5 sorunun 5'i aynı kalıp | Soru-cevap da önceden yazılır (kredisiz); istem kalıbı en çok iki soruda | `PREFETCH_KINDS`, `QA_TEACHER_PROMPT` |
| Araçlar: 10 soru istendi 9 geldi; yazılı denemede 5 soruda açık uçlu/çok cevaplı yok, sonuçta soru incelemesi yok; "Anlatarak öğren" belgeden çalışmıyordu | Yedek soru sayıyla orantılı; tür yerleri seçilen sayıya göre; "Cevaplarını incele"; anlatım belgeye göre değerlendirilir | `quizSpareCount`, `mock-exam/create.ts`, `written-studio.tsx`, `explain/route.ts` |
| Çok sorulu fotoğrafta iki çözücü farklı soruyu seçti; kart "aynı sonucu verdi" derken altında "ikinci çözümdeki C yanlış" yazıyordu | Notta numara yoksa her zaman 1. soru; uzlaştırılan çözüm "karşılaştırıldı" der; uzlaştırıcı iç süreci yazmaz | `ONE_QUESTION_RULE`, `agreed` |

Canlıda doğrulanan (#398 sonrası): ücretsiz yolda dersten sonra sıradaki Soru-Cevap (podcast atlandı), %20 sonuçta odaklı pratik
eklendi, konu testi önceden yazılmış olarak 2 sn'de açıldı (önce 150-230 sn), aynı derste atılan kavram 3 → 0. Açık kalan:
konuya yalnız kapak/özet sayfası bağlanınca (Homeostazi, PDF s.1) konu testi 5 yerine 3 soru çıkıyor.

**Üçüncü tur (aynı gün akşam; PR #400):**

| Bulgu | Kural | Nerede |
|---|---|---|
| Kursta ünite her dosyaya ayrı yazılıyor; konuları başka dosyada olan ünitenin kopyası çocuksuz ve sayfasız. Okuma onu **sayfasız bir konu** saydı: listenin başına ("Diğer") düştü, dersi PDF'in 1. sayfasından kaynaksız yazıldı, konu testi 3 soru kaldı | Kurs okumasında sayfası olmayan üst düğüm konu değildir | `intake-outline.ts` `loadOneshotIntakeTopics` |
| Canlı anahtar `gpt-image-1` görmüyor | Varsayılan `gpt-image-1.5` (merdiven duruyor); fiyat satırı 13/1.000 resim (göç `20261024140000`, canlıda) | `env.ts`, `ai_model_prices` |
| Isınmayı uzun beklemek Plus açılışını yavaşlattı (35 sn bekleyip yine soğuk yazdı; hızlı soğuk yazım ilk kavramı 14 sn'de yayımlıyor) | Uzun bekleme yalnız hızlı işlemi olmayan öğrenciye; hızlı işlemli açılış 8 sn bakar, sonra soğuk | `peekBuildingPrefetch` `extendForBuild`, `fastAllowedFor` |
| Ödeme tablosunda "günde 1 fotoğraf" ile "Fotoğraf / taranmış sayfa (ayda): 2" çelişir gibi okunuyordu | Satır belgeye yüklenen resim sayfalarını anlatır | `tier-presentation.ts` |

Ölçülen (canlı): normal hızda ilk kavramın denetimi ~44 sn, hızlı işlemde ~4 sn. Ücretsiz öğrenci sıra dışı bir konu seçip
hazır ders yokken açarsa ilk ekran ~50 sn; yolda sıradaki ders önceden yazılmış olduğu için normalde 2-3 sn. Ücretsizde
ilk kavrama hızlı işlem verilmez (ürün sahibinin kararı, 24 Ekim 2026: "böyle kalsın"; 19 Ekim kararı aynen). Ücretsiz hesapta
"Hazırsın" yazılı deneme (Plus) şartı yüzünden çıkmaz, en çok %99 — bu da bilerek böyle kalır (aynı gün, ürün sahibinin kararı).

## Ders-bağımsız beş P0 (25 Ekim 2026)

Ürün sahibi: "çözümler ders-bağımsız olmalı; tek derse özel sabit kelime yok". Beşi de yalnız ölçüyle karar verir.

| Konu | Kural | Nerede |
|---|---|---|
| Geniş ünite tek konuya sıkışıyor | Dosyanın %15'inden fazlasını (≥8 sayfa) tutan, aralığında ≥2 yabancı bölüm başlığı ya da ≥4 alt bölüm olan ya da kardeşlerinin ortancasının 2 katından geniş konu kabul edilmez; **kod bölmez**, modelden 2-4 konuya ayıran onarım ister | `outline-oversize.ts`, `outline-oneshot.ts` |
| Ders alt başlıkları atlıyor, test anlatılmayanı soruyor | Omurga = konunun kendi sayfalarındaki başlık satırları; yazara "her biri en az bir ekranda", kapanışta kapsanmayan başlık öğretim turu; ders içi soru tekrarı yok | `lesson-backbone.ts`, `teacher-lesson*.ts`, `lesson-quiz-context.ts` |
| `/ilerleme` canlıda çöküyordu | Sebep: sunucu sayfası `"use client"` dosyasından fonksiyon çağırıyordu (yayında digest'li hata). Kopya metin `streak-freeze-copy.ts`'te; sayfanın 10 veri kaynağı `settle()` ile ayrı ayrı düşer; grafikler NaN çizmez. `/fiyatlar` → `/fiyatlandirma`. **Sunucu sayfasında istemci modülünden fonksiyon çağırmayın** — bekçi tarar | `ilerleme/page.tsx`, `chart-safe.ts`, `ilerleme-resilience.test.ts` |
| "Hazırsın" deneme hedefi geçtiği hâlde çıkmıyordu | Tek kural `readyForTarget`: deneme ≥ hedef **ya da** (bütün konular ölçülmüşse) genel skor ≥ hedef. Konu ≥ hedef "✅ Sağlam", altı "Çalışılacak"; Hazırsın ekranı görülünce düğüm tamamlanır | `learning-tracking.ts`, `readiness-screen.ts`, `exam-node-session.tsx` |
| Sözlüde ilk cevaptaki yanlış, takipte düzeltilince tam puan alıyordu; ekran ve yol farklı yüzde | İlk cevap `ilk:<i>` anahtarında ayrıca saklanır ve hakem **ilk cevabı** notlar (takipte düzeltme noktayı geri kazandırmaz). ~~Kodun %50 tavanı ve "İlk yanıtta «X» yanlış" satırı~~ **29 Ekim 2026'da kaldırıldı** — canlıda 8 doğru cevaba 6,5/8 verdi; bkz. "Paket H". Kayıt `oralAttemptScore` (= raporun yüzdesi, x/100); yol kararı soru sayısıyla | `oral-first-answer.ts`, `oral-exam.ts`, `oral-review.ts`, node rotası |

Bekçi: `outline-oversize.test.ts`, `lesson-coverage.test.ts`, `ilerleme-resilience.test.ts`, `ready-for-target.test.tsx`,
`oral-first-answer.test.tsx`.

## Paket A (28 Ekim 2026) — sınav, podcast ve doğruluk kusurları

Canlıda beş kusur: lise/YKS/Tıp öğrencisine 4 şık; deneme kurulumu 3+3+3+3+2+2+2+2 deyip K1'e 5, K2'ye 1 soru
verdi; çok cevaplı soruda yalnız ilk doğru etiketli; Diyalog podcast'i düzeltmede 0:50'ye çöktü, ses 7 dk'da zaman
aşımına düştü; notun "8-12 mm"si genel bilgiyle "düzeltildi", OCR köşe notunu attı. Yeniden açmayın:

| Kural | Nerede |
|---|---|
| **Şık sayısı sınavın biçimi**: 5-8. sınıf ve LGS 4 (A-D); lise, YKS, KPSS, ALES, TUS, üniversite ve bilgi yoksa 5 (A-E). Hazırlığın adı bir sınav söylüyorsa o geçerli. Yazar "tam N şık", kod tam N ister; motor kabuğu öğrencinin sayısını okur (`studentOptionCount`), dinleme kontrolü de | `student-pedagogy.ts` `resolveOptionCount`, `teacher-quiz.ts` `optionCountIssue`, `teacher-podcast-run.ts` |
| **Denemenin sözü = teslim**: dağılım yalnız sınav ağırlığından (yoksa eşit); konu metninin uzunluğu girmez. ~~Konu sayısı seçilen sayıyı aşarsa her konu 1 soru, toplam büyür~~ **30 Ekim 2026 (Paket I #4): toplam her zaman seçilen sayı**, konu fazlaysa ağırlıklı konular önce, kalanlar yayılarak seçilir ve kurulum bunu söyler. Üretim konu başına sabit: başka konunun sorusu boşluğu doldurmaz (`sameTopic` önce `topicId`), eksik konuya kendi gevşek isteği | `mock-exam/allocate.ts` `promisedAllocation`, `deliverable.ts`, `mock-exam/create.ts` (`EXAM_BUILD_VERSION = 3`) |
| **Çok cevaplı inceleme**: bütün doğrular `correct_answers`'tan, her biri "Doğru Yanıt"; öğrencinin işaretlediği doğru kırmızı olmaz | `exam-question-review-client.tsx` `correctOptionSet` |
| **Eşdeğer şık yasağı** (resesif = çekinik; tersi fonksiyon = birebir ve örten): yazar ve denetçi aynı metni okur, kod çifti yakalar | `EQUIVALENT_OPTIONS_RULE`, `option-equivalence.ts` |
| **Podcast uzunluğu konuya göre** (ürün sahibi: "illa şu kadar olacak diye bir şey yok; konu çok detaysa 10 dk bile olur"): her türde taban (~4 dk, özet 1 dk) ve tavan (~10 dk), sabit bant yok. "Metin kısa" düzeltme turu açmaz; tabanın altına inip metnin %15'inden fazlasını atan düzeltme reddedilir; kısa metni **tamamlama turu** kapatır (yalnız ek bölüm, son tekrar bölümünden önce, aynı denetçi) | `podcast-formats.ts`, `teacher-podcast-run.ts` (`FIX_SHRINK_LIMIT`, `completePodcast`) |
| **Roller karışmaz**: Kerem payı yalnız **bütün konuşma sırası** taşınarak dengelenir (bağlaçla başlayan, soru/cevap, adıyla seslenen sıra taşınmaz); ayraçsız övgü kuyruğu silinmez (yarım cümle kalmasın) | `podcast-episode.ts` `balanceKerem`, `podcast-formats.ts` `spokenSentence` |
| **Ses bölüm bölüm**: oynatıcı her bölümü ayrı ister (önce ilki, sonra 2'şer), yarım akış bölüm başına yeniden denenir; gelmeyen bölüm atlanır ve "Sesi yeniden dene" kalır. TTS satırı 30 sn zaman aşımı, SDK yeniden denemesi kapalı, eşzamanlılık 10 | `exam-podcast-player.tsx`, `speech.ts`, `PODCAST_TTS_CONCURRENCY` |
| **Kaynak sayı önceliği**: `SOURCE_NUMBER_PRIORITY` ders, test, deneme, doğru/yanlış ve sözlüde yazar ve denetçide **aynı metin**; OCR ve sayfa temizliği kısa başlık, yer adı ve köşe notunu ("Amfi 2", "Taksi: 40 TL + 25 TL/km") atmaz | `teaching-rubric.ts`, `teacher-lesson.ts`, `teacher-quiz.ts`, `teacher-practice.ts`, `extract-image-text.ts`, `clean-pages.ts` |

Bekçi: `paket-a-exam-podcast.test.ts`, `p2-mock-exam.test.ts`, `deneme-publish-cap.test.ts`, `p1-podcast.test.ts`,
`teacher-podcast.test.ts`, `podcast-audio-once.test.tsx`.

## Paket B (28 Ekim 2026) — hız, sayaç, doğru/yanlış, takvim, telefona kurulum

Ölçülerek karar verildi. Yeniden açmayın:

| Kural | Nerede |
|---|---|
| **Taranmış sayfa: OCR zaten paralel** (havuz 12'den başlar, 24'e çıkar, 429'da yarıya iner). Darboğaz tek çekirdekte sayfa çizimi: 20 sayfalık taramada sırayla 12,4 sn, 4 ya da 8 eşzamanlı çizimle 12,2 sn (yerel ölçüm; Hobby işlevi 1 vCPU). "Sayfaları 8'li gruplarla çiz" kazandırmaz, yazmayın. Kazanç OCR görüntüsünde: **JPEG** (q 88) — kodlama sayfa başına 89 ms → 16 ms, dosya 620 KB → 170 KB. PNG yalnız boş sayfa sınaması gerekince çizilir | `render-pdf-pages.ts` `OCR_JPEG_QUALITY`, `pdf-ingestion.ts`, `rag/pipeline.ts` |
| **100+ sayfa: konu haritası sayfa dizini okur**, ham metni değil: her sayfa için yoğunluk (karakter), başlıklar, ilk ve son cümle (`SAYFA DİZİNİ` başlığıyla). Temellendirme yine sayfaların **tam metnine** bakar; onarım turu alıntılanan sayfaların tam metni 280 bin karakteri geçince dizini okur. Kayıtta `indexed` | `outline-page-index.ts`, `outline-oneshot.ts` `prepareOutlineMaterial`, `pdf-learning-v2.ts` |
| **Ders sayacı sıçramaz** — **29 Ekim 2026'da yeniden** (canlıda 1/6→2/7 ve 3/7→4/9 zıpladı: plan "sık yapılan hata" adımını saymıyor, yazar planı aşıyor): yazım sürerken payda **hiç gösterilmez** ("Adım N", çubuk belirsiz, "~N dk" yok); ders mühürlenince payda yazılan adımdır ve oturum boyunca **kilitlenir** (sonradan onarım/tazeleme ekran ekleyse de "/ N" sabit). `plannedScreens` yalnız kayıt amaçlı taşınır, sayaç okumaz | `lessonStepCounter` (`activity-duration.ts`), `exam-lesson-steps.tsx` `lockedTotal` |
| **Deneme süresi gerçek**: canlıda başlangıç doğruydu (son 15 deneme 70–140 sn), kusur dakikaya yuvarlamaydı (82 sn "1 dk") ve süre hiç kaydedilmiyordu. Notlandırma `duration_seconds = gönderim − practice_exams.started_at` yazar (sunucu saati; başlangıç yoksa istemcinin ölçümü, 12 saat tavan). Ekran "6 dk 24 sn"; sonuç ve inceleme sayfası önce kayıtlı saniyeyi okur. Geçersiz istemci ölçümü notlandırmayı durdurmaz | `time-limit.ts`, `grade-exam.ts`, `exam/grade/route.ts`, `exam-runner.tsx`, `sonuc`, `incele` |
| **Doğru/yanlışta çift yok**: aynı alt bilgiyi ya da yanılgıyı yoklayan ikinci önerme (olumsuzlukla ters çevrilmiş aynı cümle, yanlışın doğru hâli olan doğru önerme, en az üç sözcüklü aynı yanılgı etiketi) kabul edilmez; motor eksik kadar yenisini ister, ek turlar da aynı denetimle birleşir. Kod önermeyi yeniden yazmaz | `true-false-quality.ts` `sameTrueFalseFact`, `teacherTrueFalseLoop`, node rotası, `true-false/generate` |
| Yanlış önermenin açıklaması **"✏️ Doğrusu: …"** ile başlar (**ekranda 3 Aralık 2026'dan beri "✏️ Doğru ifade:"**; üstünde "Doğrusu: Doğru/Yanlış" satırı, "Mimari kalite ve bütünlük") (yazarın `correctedStatement`'ı; biçim, yeni bilgi değil); eski kayıtlar ekranda aynı biçimle gösterilir | `trueFalseExplanation` |
| Hazırlık yolunda doğru/yanlış **odak kartı**: geniş önerme, tek dokunuşla cevap; klavyede ← / D Doğru, → / Y Yanlış, cevaptan sonra Enter sonraki. Araçlar'daki stüdyo aynı tuşlarla | `true-false-focus-card.tsx`, `true-false-focus.css` |
| **Resmî tatil esnek gündür**: o günün bütçesi yarıya iner (yük komşu günlere kayar), son gün (deneme) tam kalır; oturum `holiday` taşır, yolda ve Takvimim'de "🇹🇷 Resmî Tatil (Esnek Gün)". Sabit tatiller her yıl; dinî bayramlar Diyanet takviminden **2027 sonuna kadar** (sonraki yıl açıklanınca tabloya eklenir) | `tr-calendar.ts`, `studyDayBudgets`, `exam-prep-home.tsx`, `calendar-view.tsx` |
| **Ara sınavdan bir gün önce "Ara Deneme / Kontrol"**: vize, ara sınav, quiz, kısa sınav tarihi belgenin aynı satırında ya da öğrencinin Takvimim etkinliğinde (başlıkta) geçerse. Adım bir odaklı pratik (`session_meta.checkpoint`), o güne kadar dersi işlenen son konunun ardında; Sınav Finali'ne taşınmaz, şablonun finaldeki odaklı pratiğinin yerini tutmaz. Kontrol noktaları takvim kaydında durur, yeniden planlama korur (bitirileni yeniden koymaz) | `tr-calendar.ts` `detectCheckpointDates`, `schedule-checkpoints.ts`, `exam-schedule-v2.ts`, `final-block.ts`, `exam-prep-plan.ts` |
| **Telefona kurulum**: manifest (`standalone`, 192/512 + maskeli), `apple-icon`, `appleWebApp` + `apple-mobile-web-app-capable`. `/mobil-uygulama` Android/Chrome'da "Uygulamayı kur" (`beforeinstallprompt`), iOS'ta Safari'nin "Ana Ekrana Ekle" adımları, Instagram tarayıcısında "önce tarayıcıda aç". Bildirim ve çevrimdışı çalışma sözü verilmez; servis çalışanı yok | `manifest.ts`, `layout.tsx`, `install-platform.ts`, `install-app.tsx`, `mobil-uygulama/page.tsx` |
| **"📱 Telefonuna Uygulama Gibi Ekle" kartı** (20 Kasım 2026, Faz 8): `short_name` "Cortex Plus". Kurulum olayı ortak depoda, öğrenci kabuğunda yakalanır (sayfa geçişinde kaybolmaz; `/mobil-uygulama` aynı olayı okur). Kart yalnız: ilk adım atılmış (sahibinin hazırlık sayfası ya da ders sonucu), telefon (Android/iPhone + dokunmatik ya da dar pencere), ana ekrandan açılmamış ve kurulum görülmemiş, uygulama tarayıcısı değil (Instagram/Facebook/TikTok/WhatsApp), son 30 günde gösterilmemiş (`cp:install-card`, depo yazılamazsa bellekte). Android'de olay yoksa kart yok (kurulu olabilir); tek dokunuş `prompt()`, kurulunca kalıcı kapalı. iPhone'da iki adım (Paylaş → Ana Ekrana Ekle), resim yok. Hazırlık sayfasında sabit, alt çubuğun ve "Devam et" kartının üstünde (ölçülür, çentik payı); ders sonucunda akışta. Öğretmen ana ekranında yok; tek marka düğme sayfanınki | `install-card.ts` (`installCardMode`), `install-prompt.ts`, `install-app-card.tsx`, `install-prompt-capture.tsx`, `sor-shell.tsx`, bekçi `telefona-ekle-karti.test.tsx`, e2e `uygulama-kur.spec.ts` |

Bekçi: `paket-b-speed-schedule-tf.test.ts`, `paket-b-true-false-card.test.tsx`, `scanned-pdf.test.ts`, `outline-oneshot.test.ts`, `lesson-building-ui.test.tsx`,
`p1-counters.test.ts`, `teacher-practice.test.ts`.

## Paket C (29 Ekim 2026) — ölçme ve ders: tek süzgeç, tek yüzde, şema etiketleri, sonuç kartı

29 Ekim'de gelen "10 mimari sütun" istemi ürün sahibine soruldu; cevaplar: **simülasyon laboratuvarı kapalı kalır**
(üçüncü kez), **palet Astra'yla birebir kalır** (yalnız kusurlar düzeltilir), **velime ödeme linki yapılacak**
(öğrenci-only kuralının tek istisnası; ayrı PR), sıra ölçme → genişlik → bot düello → veli ödeme. Zaten yayında
olduğu için yeniden yapılmayanlar: çizimli video 25 kredi, takvim tatil/ara sınav, D/Y odak kartı, sabit adım,
deneme süresi, eşdeğer şık, vaat = teslim, çoklu doğru rozeti, açık uçluda kısmi puan, bileşke/ters fonksiyon
denetimi, soru soru sözlü notu, veri silme (günlük cron'un içinde; **üçüncü cron asla**).

| Kural | Nerede |
|---|---|
| **Öğrenci metninin tek süzgeci**: `studentOutputText` / `studentOutputPayload`; eski `studentSafeText`, `sanitizeStudentCopy`, `studentSafePayload` adları buraya yönlendirir. Düğüm kaydı (node rotası), ders metni (`RichBody`), podcast satırı, sohbet cevabı (`studentFacing`) ve Araçlar çıktısı (`postStudio`) aynı yerden geçer. Yeni kurallar: satır başındaki konuşmacı adı ("Ada:", "Ece:", "ÖĞRETMEN:"), uydurma anı cümlesi ("geçen gün denemede…"); "İpucu:" ham öneki metnin ortasında da düşer (26 Ekim bekçisi) | `student-output-firewall.ts` |
| **Ders içi sorunun şık sayısı testle aynı kuraldan**: ortaokul/LGS 4, lise/YKS/KPSS/TUS/üniversite 5 (`resolveOptionCount`). Yazar `ŞIK SAYISI` satırını okur (düzeltme istemi de aynı satırı taşır), yapı denetimi o sayıyı ister; sayı yoksa 4 | `TeacherLessonInput.optionCount`, `lessonOptionCountLine`, node rotası `teacherLessonPayload` |
| **Çözüm adımı ↔ doğru şık**: son adımın (eşittirden sonraki) sayısı doğru şıkta yoksa ve BAŞKA bir şıkta varsa yapı sorunu; birim/ölçek farkı (başka şıkka düşmeyen) işaretlenmez | `stepsAnswerMismatch`, `quizStructureIssues` |
| **Şema etiketleri HTML'de**: çizgi, ok, eğri SVG; etiket yüzdeyle yerleşen rozet, kendi yazı boyutunda, satır sarar; yakın komşular `labelTiers` ile ayrı katlara. Genişlik tahmini telefon ölçüsünden (`CHAR_W` 12 birim/harf). `data-diagram` SVG'de durur (bekçi) | `diagram-card.tsx`, `exam-lesson-steps.css` `.als-diagram-stage` |
| **Belgedeki şema derse gömülü**: şekil okunmuş sayfa (`text_content` içinde `Şekilde işaretli değerler:`) adımın kaynağıysa "📌 Belgedeki Şema — Sayfa N" kartı ders içinde açılır (PDF sayfası canvas'ta, öbür türlerde metin); "Kaynak Sayfayı Gör" büyütür | `SourceDocRef.figurePages`, `isFigurePage`, `SourceFigureCard`, `dugum/[nodeId]/page.tsx` |
| **Tek yüzde kaynağı**: `topicMasteryView` → yüzde (`topicMasteryPercent`), durum (`ready` / `needs_work` / `unmeasured`), "Sağlam / Çalışılacak" etiketi, çözülen sayı. İlerleme satırı rozeti bundan; değerlendirme sayfasının ayrı `%70` eşiği kalktı (`go = claimFullyReady`) | `learning-tracking.ts`, `prep-progress-view.ts` `state`, `exam-prep-assessment.tsx` |
| **Asılı yazım 3 dk'da ölü**: `STALE_CREATING_MS` 10 dk → 3 dk. Ölçü: soğuk test tek yazımla ~100 sn, dersin ilk kavramı 55 sn'de yayımlanır ve her yayım `updated_at` tazeler. Ölü satır beklenmez (istek soğuk yazıma geçer; önceden yazım kredisizdi), sıradaki önceden yazım devralır. 90 sn istenmişti: normal işlemdeki testi öldürürdü | `lesson-prefetch.ts` |
| **Dört aşamalı sonuç**: (1) yıldız `prepStars` ile ödül kuralından + seri, (2) "+%X" tamamlama kaydındaki `topicGain`'den (rota kayda yazar), (3) açık yanılgı + çalışılacak/sağlam konu, (4) "⏭️ Sıradaki etkinliğe geç" / "📖 Tekrar incele". Okunamayan veri "okunamadı" yazar, sayfa düşmez. Sunucu sayfası istemci modülünden fonksiyon almaz | `result-stages.ts`, `sonuc/page.tsx`, `node-result.css` |

Bulunamayanlar (istemdeki örnekler bu kod tabanında yok): "YanlışÖğrenci" bitişik etiket, "[−3: | 5]" aralık; test
inceleme ekranı şık harfini zaten ✓ ile birlikte gösteriyor; `sonner` sabit konumlu, sayfayı kaydırmıyor; başlat/bitir
düğmeleri `finally` ile açılıyor (3 sn'lik zorla açma yazılmadı: 20 sn'lik üretim sürerken çift gönderime yol açar).

Bekçi: `paket-c-olcme-ders.test.tsx`.

## Paket D (29 Ekim 2026) — genişlik: metin yapıştır, bağlantı ekle, hazır müfredat

Öğrencinin elinde dosya yoksa da kurulum başlar. Üçü de sihirbazın materyal adımında; hiçbiri yeni bir işleme
yolu açmaz, bildiğimiz belge yolundan geçer (kota, sayfa sınırı, konu haritası aynı).

| Kural | Nerede |
|---|---|
| **Metin / konu listesi yapıştır**: metin istemcide `.txt` dosyası olur (`text/plain` zaten yükleniyor ve okunuyor), aynı `takeFiles` yolundan yüklenir. En az 80 karakter | `paste-text-panel.tsx` `pastedTextFile` |
| **Web / ders bağlantısı**: `POST /api/documents/from-url` sayfayı sunucuda okur, metni `.txt` (başlık + "Kaynak: URL" satırıyla) ya da bağlantının PDF'ini `storeUserDocument` ile yüklenmiş dosya gibi kaydeder; işleme telefon yüklemesiyle aynı (`processAndRemember`). **Dışarıya istek atan tek uç**: yalnız http(s), kimlik bilgisiz, 80/443; `localhost`, `.internal`, `.local`, bulut üst veri adresi ve özel ağa çözülen her ad reddedilir (IPv4 özel/ayrılmış bloklar, ::1, fc00::/7, fe80::/10, IPv4'e eşlenmiş IPv6); yönlendirme en çok 3 ve her adım yeniden denetlenir; gövde 15 MB, süre 20 sn; 401/403 "site kapatmış", 200 karakterden az metin "okunacak metin yok" (ikisi de "Metin yapıştır"a yönlendirir). Dakikada 4, günde 30. Sayfa metni `htmlToText`: `<article>`/`<main>` varsa yalnız o; script, style, nav, footer, header, aside, form düşer | `url-import.ts`, `from-url/route.ts`, `url-import-panel.tsx` |
| **Hazır müfredattan seç**: düzey (5–12. sınıf, LGS, TYT, AYT, KPSS, ALES, DGS, YDS, TUS, DUS, Üniversite) + ders → sohbetli kurulum dolu istemle açılır ve istem **kendiliğinden gönderilir** (`autoStart`); konu listesini kurulum çıkarır, öğrenci onaylar. **Kodda konu/ünite listesi yok** (İÇERİK EV STİLİ: konu listesi iddiası kaynağa bağlanır); yalnız sınav/düzey adları ve dersler | `exam-catalog.ts` `CURRICULUM_LEVELS`, `curriculumPick`; `curriculum-pick-panel.tsx`; `exam-create-chat.tsx` `autoStart` |

Yapılmayan: 15 ve 284 sayfalık belgelerde "ince başlık ayrı konu" istemi — konu haritası kuralları ölçümle değişir
(18, 19, 25 Ekim turları); canlı model çağrısına onay yok, istem körlemesine değiştirilmedi. Office içi resimler ve
PDF şekilleri zaten okunuyor; kota dolunca atlanan resim Belgelerim'de yazıyor ("N resim sayfası okunmadı").

Bekçi: `paket-d-genislik.test.tsx`.

## Paket E (29 Ekim 2026) — bot rakipli düello

Düello yalnız eşzamansızdı: arkadaş gelene kadar öğrenci tek başına oynuyordu. Şimdi aynı 7 soru, aynı
kurallar, karşıda bir bot.

| Kural | Nerede |
|---|---|
| **Botun turu sunucuda üretilir** (`POST /api/duels/[code]/bot` {level}); doğru cevaplar bilinerek, tohum rastgele (her başlatma yeni bot). İstemciye soru başına yalnız süre ve doğru/yanlış gider — hangi şık olduğu değil. **Kayıt yok**: bot sıralama tablosuna yazılmaz, yıldız almaz | `duel-bot.ts` `botRun`, `botTimeline`; `bot/route.ts` |
| Üç zorluk: Sınıf arkadaşı (%60, 6–15 sn), Derece öğrencisi (%80, 4–11 sn), Şampiyon (%93, 2,5–7,5 sn). Yanlışta botun seçimi doğru şıktan başka bir şık; puan kuralı öğrencininkiyle aynı (`questionPoints`) | `BOT_LEVELS` |
| Oyun sırasında üst çubuk: botun adı, o ana kadarki puanı, soru başına nokta (yeşil/kırmızı/yanıp sönen), "✓ bildi · 4,2 sn", seri ≥2'de "🔥 x3". Görünürlük kuralı: önceki sorular + bu soruda süresi geçtiyse | `botScoreUntil`, `botComboUntil`, `duel-play.tsx` |
| Sonuçta kafa kafaya: puan, doğru, ortalama süre, soru soru ✓/✗; "Kazandın! 🏆 / Berabere / Bu sefer bot önde"; "Botla yeniden" yeni bot getirir | `headToHead` |
| Hazırlıktaki Düellolar sayfasında ikinci düğme "🤖 AI rakiple hemen başla": düelloyu kurar, sayfayı `?bot=derece` ile açar; oturumlu öğrencide bot kendiliğinden başlar, misafir önce adını yazar | `new-duel-button.tsx`, `duello/[code]/page.tsx` `initialBot` |

Bekçi: `paket-e-duello-bot.test.tsx` (tohum, doğruluk aralığı 150 tohumda ±%8, sızıntı yok, canlı puan/seri, kafa kafaya, ekran akışı).

## Paket F (29 Ekim 2026) — velime ödeme linki

Ürün sahibi 29 Ekim'de "yapılsın" dedi (19 Ekim'de "alıcısı yok" diye siteden kaldırılan sözün karşılığı). Öğrenci-only
kuralının **tek istisnası**: veli hesap açmaz, panel görmez; yalnız öğrencinin adını ve seçilen planı görüp öder.

| Kural | Nerede |
|---|---|
| Öğrenci Abonelik sayfasında "👨‍👩‍👧 Kartım yanımda değil — velime ödeme linki gönder": `POST /api/payments/parent-link` {planId} → imzalı bağlantı (`veli.<öğrenci>.<plan>.<bitiş>.<nonce>.<HMAC>`, `APP_SECRET`, **3 gün**), WhatsApp metni ve kopyala. Dakikada 5, günde 20. Kayıt `parent_payment_requests` (student, plan, "link") | `parent-link.ts`, `parent-link/route.ts`, `parent-pay-link-button.tsx` |
| `/odeme/veli/[token]` **herkese açık**: imza ve süre doğrulanır; e-posta (yalnız PayTR makbuzu, bizde saklanmaz), ad (isteğe bağlı), sözleşme onayı (sunucu `legalAccepted` zorunlu tutar) → `POST /api/payments/parent-link/checkout` → PayTR iFrame aynı sayfada. Süresi dolan bağlantı 410 | `odeme/veli/[token]/page.tsx`, `parent-pay-form.tsx`, `parent-link/checkout/route.ts` |
| Ödeme satırı **öğrencinin adına** (`payments.user_id` = `beneficiary_user_id` = öğrenci); geri çağrı (`finalize_paytr_payment`) değişmedi, planı öğrencinin hesabına yazar. Veli yıldız almaz, hesap açılmaz. Dönüş sayfaları `/odeme/veli/tesekkurler` ve `/odeme/veli/basarisiz` (öğrenci sayfalarına yönlendirmez) | `checkout.ts` |
| PayTR oturumu ortak kabukta (`createPaytrCheckout`): ödeme satırı, token isteği, düşüşte `failed`, `payment.token.created` + `legal_consent` denetim kaydı (`via`: self / parent_account / parent_link). `create-token` rotası da bunu kullanır | `src/lib/payments/checkout.ts` |
| Sözleşme: "Taraflar"a alıcının başka bir kullanıcının (öğrencinin) hesabı için satın alabileceği, "İfa"ya hakkın o öğrencinin hesabına tanımlandığı eklendi | `legal/texts.ts` |

Yapılmayan: otomatik yenileme yine yok (`AUTO_RENEW_SUPPORTED = false`); bağlantı tek kullanımlık değil (3 gün içinde
ikinci ödeme ikinci dönem açar, bu bilinçli: aynı veli iki kez ödemez, öderse dönem uzar). Bekçi: `paket-f-veli-odeme.test.ts`.

## Paket G (29 Ekim 2026) — son cila: yutulan alt başlık, kısa doğru çözüm, çizimli video

Grok v6 raporunun kalan üç maddesi; ürün sahibi onayladı. Canlı model çağrısı yok, yalnız birim testleri.

| Kural | Nerede |
|---|---|
| **Yutulan alt başlık**: 15 sayfalık 10. sınıf matematik notunda "Parçalı Fonksiyon" iki sayfalık kendi bölümüyle dururken harita onu "Fonksiyonlar"ın içinde eritti ("Düşey Atış", "Taban Fiyat" aynı); geniş konu kapısı 8+ sayfa ya da 4+ alt bölüm arıyordu. Yeni sebep `subsection`, ölçü ders bağımsız: aralıktaki numaralı başlığın kendi gövdesi ≥ 450 karakter ve kendi sayfasında ≥ 120 (sayfa sonuna düşmüş etiket, adım listesi sayılmaz); gövde ya tam sayfa (≥ 1.200) ya da tanım/kural/formül/örnek/soru gibi **belge yapısı** işareti taşır; başlık haritada hiçbir konunun adı değil; aralığın **ilk** içerik başlığı üst adla kök paylaşıyorsa konunun kendisidir ("Fonksiyon" ~ "Fonksiyonlar ve Grafikleri"), sonraki "Parçalı Fonksiyon" aynı kökü taşısa da alt bölümdür; son sayfadaki BÖLÜM başlığı modelin sınır taşmasıdır (alt bölüm son sayfada da sayılır); yutulanlar dışında konunun ≥ 450 karakter kendi metni olmalı (yoksa model başlığı başka adla yazmıştır). Kod bölmez; onarım satırı "her birini AYRI konu olarak yaz (1-2 sayfa bile olsa)" der; yazar istemi aynı kuralı okur (`KISA ALT BÖLÜM DE KONUDUR`) | `outline-oversize.ts` `swallowedSubsections`, `oversizeRepairLines`, `OUTLINE_GRANULARITY_RULE` |
| **Kısa ama doğru çözüm tam puan** (Selin'in 18. sorusu: doğru sonuç + doğru bağıntı, 5/10 almıştı): sonuç doğru ve bağıntı/gerekçe var (örnek cevabın yöntem işareti tutuyor, "=" ya da işlem yazılmış ya da denetçi en az bir ölçütü alıntıyla karşılamış) → tam puan, not "Sonuç ve bağıntı doğru; çözümün kısa olması puan düşürmez". Kesinti yalnız: sonuç yanlış; hesap zinciri tutmuyor (`arithmeticSlips`, `step-arithmetic`); denetçi ölçütü **açıkça yanlış** işaretledi (`wrong: true` → `contradicted`; eksik bırakmak wrong değil); çıplak sayı (6/10 tavanı kalır); tarih çelişkisi. **Sonuç, örnek cevabın sonuç değişkeninin zinciridir** (`finalResults`: "Pmax = … = 10 W" sonuç, "Rth = 12 Ω" ara değer; "x = 3/2" 1,5; cümle ve bağlaç — çünkü, ise, ve — ayrı zincir). Eski kod cevaptaki **son sayıyı** okuyordu: parantezdeki kenar uzunluğu sonuç sanılıyor, kesir bölen olarak okunuyordu. Tam puanda eksik ölçüt listesi boşalır; puan notu inceleme sayfasında görünür | `mock-exam/grade.ts`, `open-grade.ts` (`OPEN_GRADE_SYSTEM` aynı kuralı söyler), `grade-exam.ts`, `incele/page.tsx` |
| **Çizimli 1 dk video 25 kredi**: 28 Ekim'den beri böyle (`SKETCH_VIDEO_GENERATE: 25`, göç `20261027193000`); tam video 280 kalır. Paket G'de yalnız doğrulandı | `price-table.ts`, `video-run.ts` |

Bekçi: `paket-g-son-cila.test.ts` (onarım turunu sahte modelle uçtan uca koşar; Zeynep/Selin notları).

## Paket H (29–30 Ekim 2026) — v7 canlı testinin altı sistemsel kusuru

`5b2cac22` canlıya çıktıktan sonra 12 sayfalık PDF + 5 slaytlık PPTX + 2 taranmış el notuyla sıfırdan hazırlık kurulup
yol baştan sona yürüdü (rapor yerelde, depoda değil). Ürün sahibinin şartı: **çözümler ders-bağımsız, sabit kelime/sayı yok.**
Her alan kendi worktree'inde yazıldı; kararların çoğu önceki bölümlerin kurallarını **bilerek** değiştiriyor — geri almayın.

| Kusur | Kural | Nerede |
|---|---|---|
| **Çizimli video canlıda 409 `invalid_action`**: `SKETCH_VIDEO_GENERATE` göçü (`20261027193000`) canlıya hiç uygulanmamıştı; bütün bekçiler göç DOSYASINI okuyordu | Göç 29 Ekim'de SQL ekranında uygulandı + kayıt satırı. Kod tarafı: `reserveCredits` / `getActionCost` `invalid_action` alınca kod `CREDIT_PRICE_TABLE`'daysa `credit_rules`'a **yalnız ekler** (`upsert … ignoreDuplicates`, var olan satır asla ezilmez; `description` "Koddan eklendi…"), `console.warn('credit_rule_seeded_from_code')`, RPC'yi **bir kez** yeniden dener. `/admin/sistem`: "Kredi kuralı satırları" (eksik/kapalı kod → **kritik**, `/api/health` kırmızı), bedel farkı / koddan eklenmiş satır / `plus_only_action` ayrışması → uyarı. Göç yine değişikliğin tek kaynağı: fiyat değişikliği kodla yapılmaz | `price-table.ts` (`ACTION_CODES`, `creditRuleSeed`), `credits/service.ts`, `schema-probe.ts` `probeCreditRules` |
| **Sözlü: 8 doğru cevaba 6,5/8** — `contradictsExpected` iki cümlede sayı kümesi farklıysa "çelişki" sayıyor, `oral-fact-check` kaynaktan alakasız cümleyi "doğrusu" diye basıyordu | **Kod hakemin puanını hiçbir koşulda düşürmez, "İlk yanıtta «X» yanlış" satırını üretmez.** `contradictsExpected`, `validFirstAnswerErrors`, `ORAL_FIRST_ERROR_CAP`, hollow tavanı, yedek yoldaki sayı tavanları ve `oral-fact-check.ts` tümüyle silindi (#405 ve 25 Ekim P0 tavanı geri alındı). Hakem soru başına **kapalı blok** (soru / beklenen noktalar / rubrik / örnek çözüm / ilk cevap / takip sorusu+cevabı; "Kaynak özeti" yok) ve tek kural sabiti `ORAL_JUDGE_RULES` (node rotası + Araçlar stüdyosu aynı metin): not **ilk cevaba**, çelişki varsa `firstAnswerIssue {wrong: ilk cevaptan birebir, correct}`; takipte düzeltme noktayı geri kazandırmaz. Kalanlar: hakemin alıntısının cevapta bulunması şartı (kanıt şartı) ve yükseltmeler. Takip sorusu `takip:<i>` anahtarında saklanır | `oral-first-answer.ts`, `oral-exam.ts`, `oral-review.ts`, node rotası, `oral/grade/route.ts`, `oral-exam-flow.tsx` |
| **Cevap anahtarı ↔ açıklama**: ders içi soruda açıklama 140 derken anahtar 160'taydı; çok cevaplıda açıklamanın çürüttüğü şık "doğru"ydu; deneme sorusu ekranda olmayan diyagrama atıf yapıyordu | `answer-consistency.ts`: `explanationFinalValue` (steps → optionWhy[anahtar] → whyRight → açıklamanın ilk sonuç cümlesi → hint; iki şık değeri taşıyan cümle ve olumsuzluk çevresi okunmaz) → `explanationAnswerMismatch`; `refutedCorrectOptions` / `affirmedWrongOptions` (şık hakkında yargı eki); `unresolvedVisualReference` (şekil/grafik/harita/tablo/şema atfı + kökte veri taşıyıcı yok + ekranda table/diagram/formula bloğu yok). **Derste** yayım kancası `settleCheckKeys`: tek eşleşmede `answerIndex` **hizalanır** (`lesson_check_key_realigned`; "kod metne dokunmaz"ın ürün sahibi kararıyla istisnası), görsel atıflı check çıkar; `gradeSectionCheck` kayıtlı eski dersleri de hizalı notlar. **Testte/denemede** soru düşer, anahtar değişmez. Yazar ve denetçi aynı üç kuralı okur (`SELF_CONTAINED_STEM_RULE`, `KEY_CONSISTENCY_RULE`, `MULTI_POLARITY_RULE`) | `answer-consistency.ts`, `result-values.ts` (grade.ts'in sayı okuyucuları taşındı), `teaching-rubric.ts`, `teacher-quiz.ts`, `item-validity.ts`, `teacher-lesson*.ts`, `lesson-play.ts`, `teacher-brain.ts` |
| Aynı derste 6. ve 7. ekranda aynı soru | `questionSignature` (sayı çok kümesi + sembolik atom + içerik kökü); `sameLessonQuestion` kısa-soru yolu: sayı VE atom kümesi eşitse tekrar, sayısı değişen hesap ("f(6)"→"f(3)") yeni soru; çözümlü örneğin sorusu da sayılır | `teacher-brain.ts`, `teacher-lesson.ts` |
| İki derste de `diagram_card` yoktu (27 Ekim "orta önem" denetçisiz kalmıştı) | Bütün kavramlar bitince kart yoksa **tek küçük tamamlama çağrısı** (`completeLessonDiagram`: dersin metni + kaynağın ilk 2.500 kr; tek `diagram_card` JSON; etiket/sayı yalnız derste ya da kaynakta geçenden; ilk kavrama konmaz; 25 sn tavan; düşerse ders aynen yayımlanır; `teacher_lesson_diagram {verdict}`). "Tek geçiş" kuralının bilinçli istisnası — eksik kart artık dört parça yeniden yazımını tetiklemez. Tür seçimi istemde **örnek** (kronoloji → timeline, süreç → process_network, büyüklük ilişkisi → function_curve, sayısal karşılaştırma → number_line/balance_scale), kural değil | `teacher-lesson.ts` `DIAGRAM_COMPLETION_SYSTEM`, `teacher-lesson-run.ts` |
| "📌 Belgedeki Şema — Sayfa 1" kartı şekli olmayan sayfada çıktı, şekilli 3. sayfada çıkmadı; PPTX slaydının resmi derse bağlanmadı | "Şekil sayfası" bilgisi görselden değil **ekin içeriğinden**: `figureTranscript(raw, {textLayer})` metin katmanını tekrar eden satırları düşürür (şekil istemi "sayfanın düz metnini tekrar yazma" der); sayfa ancak ekte **metinde geçmeyen ve veri taşıyan** (rakam, →, =, ≤, koordinat çifti, tablo ayracı) satır varsa şekil sayfasıdır (`figureHintsFromRows`; eski sahte ekler de elenir). Kart **ipucuyu anan ekranda** (`planFigureSources`: adımın `source`'u → ipucu parçası ekran metninde geçen ilk ekran → açılış dışındaki ilk boş ekran; sayfa başına bir kart); PDF önizleme, PPTX/DOCX/görselde ipucu satırları + "Kaynak Sayfayı Gör" (yeni resim ucu yok). Konuya bağlı düğümde yalnız konunun + yardımcı kaynağın sayfaları; anahtar `document_id`. Göç yok (`images_detected` eklenmedi); gerçek şekli olup eki hep metin tekrarı olan eski sayfa yeniden yüklenince düzelir | `figure-pages.ts`, `extract-image-text.ts`, `office-figures.ts`, `dugum/[nodeId]/page.tsx`, `source-preview.ts`, `source-page-drawer.tsx` |
| Adım sayacı 1/6→2/7, 3/7→4/9 | Yazım sürerken payda yok ("Adım N", `indeterminate`, `aria-busy`, "~N dk" yok); mühürde ilk toplam `lockedTotal` ile kilitli — bkz. Paket B satırının güncel hâli | `activity-duration.ts`, `exam-lesson-steps.tsx` |
| Yazılı deneme ekranı 5 dk+ "Hazırlanıyor…"da kaldı (üretim POST'u askıda; sunucu kâğıdı yazmıştı) | Salt okuyan `GET /api/learning/exam-prep/mock-exam/status?prepId&since[&resumeId|jobId]` (model/kira/ücret yok; `{state: published|running|failed|unknown, examId, leaseAlive…}`; `since` sunucuda 2 dk geri alınır). İstemci üretim POST'una **paralel** 4 sn'de bir yoklar; `published` gelince POST iptal, sınav ekranına geçer; `running && !leaseAlive` → kayıtlı gövdeyle **bir** devralma POST'u; `resumeId/jobId/startedAt/body` `sessionStorage`'da (`cp:mock-exam:<prepId>`, 15 dk) — sayfa yenilenince yoklama sürer. Kira/bütçe sistemi değişmedi (ölü kira yine 330 sn) | `mock-exam/status/route.ts`, `mock-exam/progress.ts` `pollMockExamStatus`, `mock-exam-setup.tsx` |
| Uydurma "kaynaklar çelişiyor": «f(x) = ax + b (a ≠ 0)» ile «f(x) = ax + b, a ≠ 0» | `mathNormalize` (Unicode işleçler **NFKC'den önce** ASCII'ye — `≠` NFKD'de `=`'e düşüyordu; ondalık virgül, `\frac`, üst simge, koşul ayracı) + `mathSegments`; `relateClaims` sırası: kutupluluk → aynı sol tarafta küme ne alt ne üst küme ise çelişki (d=m/V vs d=m/V·2 kalır) → kısa taraf uzunun içindeyse tamamlayıcı (`same`: birim, koşul notu, özel vaka) → parça ∧ sayı kümeleri eşit ∧ kök örtüşmesi ≥ %80 → `same`. Farklı sol taraflı formül ("F = m·a" / "a = F/m") artık otomatik çelişki değil, model adayı | `source-contradictions.ts` |
| Sayfa geçişlerinde `_rsc` 503 (kök neden Vercel günlüğünde ölçülemedi — oturum yok) | Middleware ve `requireUser`'daki hesap-aktif kontrolü hata verirse 300 ms sonra bir kez daha; yine hata → **geçir** (`console.warn('account_status_unavailable')`, başlık `x-account-check: skipped`); askı/silinme (`false`) aynen engeller; `profiles` okunamazsa kuruluma yönlendirmez. Çerez önbelleği yok | `active-account.ts` `accountActiveOrUnknown`, `supabase/middleware.ts`, `auth/session.ts` |
| Tahtada "A = {1, 2, 3}" → `A = {1` / `2:` / `3}` | Bütün bölücüler ayraç içine bakmaz: `bracket-spans.ts` (`()`, `[]`, `{}`, `⟨⟩`, `⌊⌋`, `⌈⌉`, `$…$`; `|` izlenmez; `[−1, 2)` için `()`/`[]` birbirini kapatır; 240 karakterden uzun çift opak sayılmaz). Virgül bölmesi yalnız iki yanı da bağıntı taşıyorsa ("1 kPa = 1000 Pa, 1 MPa = 1000 kPa" iki satır; "1 → a, 1 → b" tek); `\d:\d` oran/saat bölünmez; 1–3 harf + nokta + rakam kısaltması ("m. 27") cümle sonu değil; harfsiz parçaya ":" eklenmez | `src/lib/text/bracket-spans.ts`, `lesson-board.ts`, `math-text.ts` (`MATH_SPAN_RE` tek kaynak) |

Bekçi: `paket-h-kredi.test.ts`, `schema-probe.test.ts`, `paket-h-sozlu.test.ts`, `paket-h-anahtar.test.ts`,
`paket-h-tekrar-sema.test.ts`, `bracket-spans.test.ts`, `lesson-board-brackets.test.ts`, `paket-h-ders-tahtasi.test.ts`,
`paket-h-sema-sayac.test.tsx`, `paket-h-deneme-celiski.test.ts`. Canlı test kayıtları (hazırlık `c82cad3e…`, düello
`fjcfgjaq`, veli bağlantısı) silinmedi — kullanıcı "Daha fazla → Hazırlığı sil" ile siler.

## Paket I (30 Ekim 2026) — v7 stres testinin 12 kök nedeni

İki öğrenci (2 gün sonra Muhasebe vizesi; 7,5 ay sonra Veri Yapıları finali) sıfırdan kuruldu; Grok raporu 12 kök
neden çıkardı. Ürün sahibi: "genel çaplı, tüm derslere göre; Astra kalitesini geçelim". Her çözüm ders-bağımsız; bekçi
testlerin örnekleri farklı derslerden. Yeniden açmayın:

| Kusur | Kural | Nerede |
|---|---|---|
| **#1 Sözlü/test bitişi takıldı, cevaplar kayboldu** (kayıt isteğinde zaman aşımı ve yeniden deneme yoktu, cevap yalnız bellekte, sözlü notu yanıtı bekletiyordu) | Her kayıt denemesinde zaman aşımı; ağ hatası, zaman aşımı ve 5xx'te 1-3-8 sn arayla üç yeniden deneme (4xx denenmez); aynı anda tek istek, arada gelen cevaplar bekleyen işe katlanır. Cevaplar tarayıcı taslağında (`cp:attempt:<id>`), sunucu onaylayınca silinir; açılışta yeni olan birleşir. Bitirme 60 sn tavan, gelmezse "Değerlendiriliyor…" ve yoklama (`resume` + `attemptId`, salt okuma); × ve "Sınavı bitir" hiç kilitlenmez. Bitirme kaydı `complete_request_id` ile sahiplenir: ikinci bitirme notlamaz (`grading:true`), ölü sahiplik 6 dk sonra devralınır. Sözlü notu `gradingAsync: true` gelince `after()` içinde; eski sekme eskisi gibi yanıtta alır. Göç yok | `retry-fetch.ts`, `attempt-draft.ts`, `exam-node-session.tsx`, node rotası (`completedAttemptBody`) |
| **#2 Harita konu yutuyor ve kararsız** (Muhasebe'de Mizan / Tekdüzen Hesap Planı ayrı konu değildi; Veri Yapıları aynı belgelerden 14 ya da 22 konu; "finalde yok" denen konu girdi) | Kodda doğrulanan: sayfa kapsamı (`MIN_MINI_COVERAGE`) yalnız mini yolunda bakılıyordu, 27 Ekim'den beri her belge güçlü modelle haritalandığı için **hiç** ölçülmüyordu; `extractTocUnits` "3.2 Mizan" gibi alt bölümleri okumuyordu. **Belge iskeleti** (`outline-skeleton.ts`, modelsiz): içindekiler (alt bölümler dahil, `extractTocEntries`), numaralı / Markdown / kalın / büyük harf başlıklar, slayt ve bölüm sayfaları; koşan başlık, "Soru 3" / "Şekil 2", ön/arka madde ve alt başlığı olan üst başlık ölçülmez. Kendi öğretimi olan (`carriesOwnTeaching`) başlık haritada ayrı konu, bir konu/ünite adı ya da `sourceTitles` birleştirmesi değilse **yutulmuş**: `runOutlineStep` `patch` aşaması modelden yalnız o bölümlerin sayfalarını okutur (en çok 12 başlık), dönen konular `mergeOutlinePatch` ile eklenir, haritanın kalanı değişmez; çağrı düşerse doğrulanmış harita kalır. Kod konu bölmez, başlık uydurmaz. `outline_stage.headings` kaydı (ölçülen, temsil edilen, yutulan, kapsam dışı). **Kapsam dışı** ("finalde yok", "vizede sorulmayacak") tek okuyucu `exclusionPhrases`: konu belge haritasında kalır, hazırlık listesine girmez, kurulumda "kapsam dışı" notuyla görünür (`topic-scope.ts`), yutulmuş sayılmaz. **Kararlılık**: kurs sırası koddan (`orderOutlineByPosition`: dosya içinde belge sırası, önkoşul önce; dosyalar arası haritanınki); ortak kurs etiketi (`sharedCourseTag`) sayesinde **hangi belge** çıkarılırsa çıkarılsın kalanların haritası kullanılır (önce yalnız ilk belge çıkınca sıfırdan üretiliyordu). Eşikler canlıda ölçülmedi: `outline_stage.headings` izlenmeli | `outline-skeleton.ts`, `outline-oneshot.ts`, `outline-oversize.ts`, `intake-outline.ts`, `cross-material-topics.ts`, `topic-scope.ts`, `scope-exclusion-read.ts` |
| **#10 Belge sürümü ve konu dışı belge fark edilmiyordu** (%18 yazan eski kopya işaretlenmedi; alakasız bitki rehberi uyarısız haritayı 14'ten 22 konuya çıkardı) | `material-similarity.ts` (modelsiz): kelime 5'li dizilerinde Jaccard ≥ 0,45 ya da sayfaların ≥ %60'ı eşleşiyorsa "aynı belgenin iki sürümü", ≥ 0,97 "aynı belge iki kez yüklenmiş"; güncel olan önce metindeki dönem/tarihle (2025-2026, Güz 2025, "güncelleme: 2026"), yoksa yükleme zamanıyla. İlgisiz belge: sözcüklerinin %25'ten azı öbür belgelerde, ders adı belgede yok, en az 60 içerik sözcüğü; iki belgede hangisinin ilgisiz olduğuna yalnız ders adı karar verir; tek belgede denetim yok. Sihirbazın materyal adımında "Devam" `POST /api/learning/exam-prep/material-check` sorar; kart (`material-notes-card.tsx`): sürümde Yalnız A / Yalnız B / İkisini de kullan, ilgisiz belge varsayılan alınmaz ("Yine de dahil et"); karar yalnız bu kurulumun listesini değiştirir, dosya Belgelerim'de kalır. Sürüm çiftinden gelen çelişki "eski sürüm" diye anlatılır (`formatContradictions(..., { versions })`); Paket H'nin %20/%20 düzeltmesi doğrulandı. Açık: sohbet ve hazırlık sayfası sürümü bilmiyor (göçsüz kayıt yeri yok), sonradan belge ekleme (add-source) denetimsiz, not sayfa yenilenince yeniden sorulur | `material-similarity.ts`, `material-check-read.ts`, `material-check/route.ts`, `material-notes-card.tsx`, `source-contradictions.ts`, `exam-create-wizard.tsx` |
| **#3 Takvim**: 7,5 aylık planda konular ilk 120 güne yığıldı, son 15 hafta boştu, 23 Nisan / 1 Mayıs / Kurban Bayramı planda yoktu, 228 gün kalmışken "hedefe ~7 günde"; 2 günlük planda 8 konudan 7'si "Bugün"de ve "1. Hafta" yazıyordu; sınav saati yoktu; bitmiş adım "Yarın" etiketliydi | 120 gün sınırı kalktı (`buildExamScheduleV2`; eski `buildExamPlan` `pdf_learning_v2` kapalı yolda aynen). **Uzun plan (45+ gün)**: yeni konular dönemin ilk ~%55-63'ünde; her konu dersinden 21/45/90/150 gün sonra "Kartlarla tekrar", aylık "Aylık kontrol", boş haftaya bakım tekrarı; tarihli adımlar o güne kadar öğrenilen son konunun ardında, "🔁 Aralıklı Tekrar ve Kontrol" bölümünde (ara sınav kontrolü de bu gruba geçti). Günü gelen soru tekrarı (`review-items.ts` 1/3/7/14) **değişmedi**; yol tekrarı onun bittiği yerden başlar. Tatil yine **esnek gün** (Paket B kararı); bölüm başlığı kendi aralığındaki tatilleri yazar (adım düşmese de). "Hedefe ~N günde" planın tarihli derslerinden (yetmiyorsa gün yazılmaz; günde birin altındaysa "haftada N"). **Kısa plan (<7 gün)**: konular günlere süre ve bütçeyle paylaştırılır, sıra değişmez; 1-2 çalışma gününde son gün de ders alır; etiket "Bugün / Yarın / Cum 30 Eki", hafta yok. Bitmiş adım "Tamamlandı · 29 Eki". Sınav saati ve yeri sihirbazda isteğe bağlı, **göçsüz** `learning_preferences.examTime/examPlace` (`parseLearningPreferences` korur); yolun sonunda, seçenekler kartında ve Takvimim'de. Kurulum ara sınav tarihlerini artık `schedule_v2`'ye yazar (yeniden planlama kontrol adımını düşürüyordu). Var olan hazırlıklar ilk yeniden planlamaya kadar eski adımlarla kalır; görünüm düzeltmeleri hemen geçerli | `exam-schedule-v2.ts`, `path-dates.ts`, `path-sections.ts`, `day-label.ts`, `exam-time.ts`, `prep-progress-view.ts`, `tr-calendar.ts`, `exam-prep-home.tsx`, `calendar-view.tsx`, `exam-create-wizard.tsx` |
| **#4 Deneme soru sayısı ve dağılımı sınavı yansıtmıyordu** (22 konulu hazırlıkta Kısa da Standart da 22 soru; gerçek sınav 25 soru / 60 dk iken seçenek 10 ve 20; tahtadaki "Yevmiye %35" denemeye %15 girdi) | **Toplam her zaman seçilen sayı** (28 Ekim Paket A "konu fazlaysa toplam büyür" kuralı bilerek değişti): konu fazlaysa `pickTopicsForCount` — `examHeavy`, sonra `weightPercent` büyükten küçüğe, kalan yerler ağırlıksız konulara baştan sona eşit aralıkla; kurulum "22 konudan 10 tanesi soruluyor …" der (`skippedTopics`). "Kendi sınavım": 5–40 soru (`MOCK_CUSTOM_MIN/MAX`), süre önerisi soru başı 2 dk, uç `questionCount` alır. Kayıtta ağırlık yoksa belgedeki yüzde konuya eşlenir (`topicWeightsFromText`): satırda ya da üstündeki üç satırda sınav/ağırlık/soru/vize/final ipucu şart ("KDV oranı %20" eşlenmez), adı tümüyle geçen konu önce, eşitlikte hiçbiri, toplam %120'yi aşarsa hiçbiri. Sözlü "Tüm sınav" aynı seçim işlevini kullanır (ağırlıksızda eski eşit aralık aynen). Yapılmadı: belgeden çıkmış soru bankası ve soru türü oranı ("klasik %40") | `mock-exam/allocate.ts`, `weights-from-text.ts`, `create.ts` `loadMockExamSetup`, `mock-exam/route.ts`, `mock-exam-setup.tsx`, `oral-scope.ts` |
| **#5 Öğrenciye istem dili sızdı** ("Turuncu işaretli yerler sınavda çıkar", "… bu anlatımda ele alınmıyor", "(Alıştırma 11.5)", "Dönem: 2026–2027", uydurma kişi adları) | Kaynak kapandı: yazar istemi ekranın renk anahtarını söylemez (`EMPHASIS_RULE`); `STUDENT_LEAK_BAN` renk, kapsam notu, uydurma ad ve alıştırma numarasını da sayar (podcast senarist istemi kısa kalsın diye kısa yazıldı; sınır 5.500). Süzgeç (yalnız siler): renk anahtarı cümlesi (yalnız "turuncu işaret/vurgu"; "turuncu renk" kalır), olumsuz kapsam meta cümlesi (`işlen-` ve geniş zaman yok: "Bu bölümdeki suçlar taksirle işlenmez" hukuk kuralıdır), kaynak alıştırma numarası, tek başına dönem satırı, "Şekilde işaretli değerler:" / "SINAVDA SORULUR" etiketleri. Video alt yazısı ve kilit bilgi de süzgeçten geçer | `teaching-rubric.ts`, `teacher-lesson.ts`, `student-output-firewall.ts`, `video-lesson.tsx` |
| **#6 Soru doğrulaması eksikti** (ders içi soruda iki şık aynı ve hiçbir şık doğru değil; denemede kök "hangisidir", anahtarda iki doğru; "dört işlev" deyip beş öğe) | Tek modül `question-integrity.ts`: yazım farkını yok sayan aynı şık (`optionKey`: ok, boşluk, büyük harf, son nokta), hesapla çelişen anahtar, **hiçbir şıkkın tutmaması** (`mathNoOptionMatches`), iki şıkkın aynı değeri, eşdeğer şık, "N öğe diyor M sayıyor" (iki noktadan sonraki kısa liste ya da kökteki I-II-III maddeleri; parantez içi atlanır). Kök ile doğru sayısı: çok doğrulu soruda kök tek cevap istiyorsa ("hangisidir", "nedir", "kaçtır") ya da "hangi ikisi" deyip başka sayı varsa sorun; "Hangileri doğrudur? A) I ve II" tek doğrulu Türkçe kalıp, sorun değil. Ders içi soru testle **aynı** listeyi alır (sayı tutarsızlığı derste düşük önem). Yeni üretimde model soruyu açıkça tek cevaplı bildirip iki doğru işaretlerse soru sessizce çok cevaplıya dönmez (`normalizeGeneratedQuizQuestion`); kayıtlı soruları okuyan `normalizeQuizQuestion` tek argümanlı ve eski davranışta (`.map(normalizeQuizQuestion)` dizini ikinci argüman geçirir) | `question-integrity.ts`, `math-key.ts`, `exam-quiz.ts`, `teacher-quiz.ts`, `teacher-lesson.ts` `checkIssues` |
| **#7 (sayım) Yanlış sayısı sonuçta 13, incelemede 14-15** (notlandırma kısmen doğruyu, inceleme boşu yanlışa katıyordu) | Doğru / kısmen / yanlış / boş tek işlevden (`verdictCounts`, `rowVerdict`, `rowVerdictCounts`); dördünün toplamı soru sayısı. Notlandırma (`scoreFromItems`, kayıtlı sonuç), sonuç sayfası ve inceleme ekranı aynı sayıyı gösterir; inceleme boşu ayrı yazar, süzgeç düğmesi "Doğru olmayanlar (N)" | `mock-exam/verdict-counts.ts`, `grade.ts`, `grade-exam.ts`, `sonuc/page.tsx`, `exam-question-review-client.tsx` |
| **#7 Rakamlar birbirini tutmuyordu** (hazırlık yüzdesi emek verdikçe düşüyordu, aynı ekranda "45 ders" / "20 ders", 1/22 konu ölçülmüşken "Konu hâkimiyeti %78", hiç çalışılmamış konu %33, kart puanı 6.6/8, Hazırsın en zayıf konuyu önermiyordu) | Tek kaynak `prep-metrics.ts`: "Hazırlık" (başarı, düşebilir), "N ders tamamlandı", "Tamamlama %X" ayrı adla; Hazırsın ekranı düğümü tamamlar ama ders/adım sayısına girmez; değerlendirmedeki "Program ilerlemesi" artık "Tamamlama", `readinessScore` ekranlarda okunmuyor. Konu **en az 3 cevapla ölçülmüş** sayılır (`isMeasuredTopic`), altında "Ölçülmedi" yazar, %33 öncülü kalktı; hâkimiyet "x/N konu ölçüldü" kapsamıyla. Doğru / kısmen / yanlış / boş her etkinlikte `answer-tally.ts`'ten (deneme için `verdict-counts.ts`). **Kart puanı tam sayı** (Bildim / kart; "Zorlandım" ayrı satırda; eski 0,6 kısmi kredi kalktı: 5 Bildim + 3 Zorlandım %85 → 5/8). Son kontrolde sunucu kırpılmış şıklarla notluyordu, istemci ham şıkları görüyordu: karşılaştırma boşluğu yok sayar, istemciye notlandırmanın okuduğu biçim gider (kök neden hipotezi, canlıda doğrulanmadı). Hazırsın önerisi en düşük ölçülen başarılı konu (`?konu=`). Boş cevap yanılgı açmaz; tek başına şık olan cevap ("Doğru", "(boş)", "B") önizleme olmaz; kaçırılan sorunun konusu önce sorunun kendisinden | `prep-metrics.ts`, `answer-tally.ts`, `learning-tracking.ts`, `readiness-screen.ts`, `exam-prep-home.tsx`, `exam-prep-progress.tsx`, `exam-prep-assessment.tsx`, `exam-quiz.ts` |
| **#8 Final adımları etiketteki konuyu hedeflemiyordu** (zayıf nokta "konu 1" etiketli ama sorular konu 5-6'dan, son kontrolün 5 sorusu iki konudan, sözlü sonuç başlığı soru olmayan "Diziler", erken çözülen deneme final adımını bitirdi, aynı 3-4 bilgi beş etkinlikte soruldu) | Tek seçici `rankFinalStepTopics`: önce en düşük ölçülen başarı, sonra en çok açık yanlış; ölçülmemiş ve yanlışı olmayan konu zayıf sayılmaz. Zayıf nokta, odaklı pratik ve son kartlar tek konuya; etiket, sorular, yol kartı, oturum, sonuç başlığı ve kanıt aynı konu. Son kontrol "Tüm konular": hazır sorular her konuyu kapsamıyorsa eksik konulara konu başına bir soru yazılır (model çağrısı artık daha sık). Sözlü "Tüm sınav" başlığı "Tüm konular", tek konuya kanıt yazmaz. Yazılı deneme adımı yalnız açık düğümde biter. **Etkinlikler arası tekrar dışı** (`collectAskedItems`): test, doğru/yanlış, kart, sözlü ve dinleme kontrolü aynı konunun önceki köklerini, yoklanan bölümleri, önermeleri ve kartları görür; doğru/yanlış ve sözlü yazarına da yasak listesi | `prep-wide-target.ts`, `previous-items.ts`, `prep-writeback.ts`, `exam-local-session.ts`, node rotası, `exam-node-session.tsx`, `oral-exam-flow.tsx`, `teacher-practice.ts` |
| **#9 Ders sonu "Şimdi dinle" 9 denemede 0** (ayrı hat: kaynak sayfasız, önbelleksiz, hata yalnız konsolda; aynı konunun hazırlık podcast'i çalışıyordu) | `lesson-podcast` artık hazırlık podcast ucunu aynı çerezle çağırır: aynı konu sayfaları + ders, aynı önbellek (varsa anında), `maxDuration = 300`. Ders sonu yolu `listeningCheck: false` gönderir (20 Ekim kararı korunur); **kontrolsüz bölüm önbelleğe yazılmaz** (yoldaki podcast adımı kontrolünü kaybetmesin). Hazırlık podcast düşüşü `lesson_generation_failures`'a yazılır. Ekran `postJsonWithRetry` ile bir kez kendiliğinden yeniden ister, beklerken ne olduğunu söyler | `lesson-podcast/route.ts`, `podcast/route.ts`, `exam-node-session.tsx` |
| **#11 Öğretmen el notundaki ve şekildeki bilgiyi bulamadı** ("AVL 15, 10, 5, 20, 25", "T(n)=3T(n/4)+n", "SMMM 95.000" için "notlarda yok"; kök araması 4 harften kısa kelimeyi ve sayıyı aramıyordu, bağlam sabit 4 parçaydı) | Kesin belirteçler (`exactSearchTokens`): kısaltma (2-6 büyük harf, kelime içinde aranmaz), binlik ayraçlı/3+ basamaklı sayı (ayraçsız biçim de), sayı dizisi (sırayla, ayraç esnek), rakam taşıyan parantezli formül ("T(n)" gibi her sayfadaki yazım aranmaz). `lexicalPageHit` kök yoksa da bu belirteçlerle sayfa bulur. Bağlam karakter bütçesiyle (`CHAT_PASSAGE_BUDGET` 7.200; anlam araması %60, kelime araması %30 en çok 4 sayfa). Soru şekil/tablo/el notu/grafik/harita soruyorsa (`asksAboutFigure`) şekil eki taşıyan sayfaların ve fotoğraf belgelerinin **tamamı** (en çok 3, sayfa başına 2.400 kr) bağlama girer. Yapılmadı: şekli ikinci kez okuyup sayıları karşılaştırmak (sayfa başına ek model çağrısı; ölçümsüz açılmadı) | `prep-corpus.ts`, `prep-chat-grounding.ts` |
| **#12 Kurulum 400 "Gönderilen bilgiler geçersiz."** (43 karakterlik ders adı, sunucu `max(40)`), "Ders oluştur"da "Bu konuda yok", "Deneme sınavı oluştur" pencere açıyordu, okula bağlı olmayan hazırlıkta okul adı | Serbest metin sunucuda **kırpılır, reddedilmez** (`lenientText`, istemcide aynı `clampText`); gerçek doğrulama hatası alanın adını söyler (`invalidInputResponse`, `fields`). Pencerede düğümü olmayan etkinlik "Başka Bir Konu veya Etkinlik Seç" ile **aynı uçtan** kurulur (`activityCreatable` = uç kabul listesi; kuramadığı araç "Bu hazırlığın yolunda yok"); yazılı deneme ve "Deneme sınavı oluştur" doğrudan `mockExamSetupHref`. Okul adı yalnız okulla paylaşılan ya da okuldan katılınan hazırlıkta | `input-fields.ts`, `clamp-text.ts`, `create/route.ts`, `study-tools-hub.tsx`, `study-tools.ts`, `exam-prep-home.tsx`, hazırlık sayfası |

Bekçi: `paket-i-cevap-kaydi.test.tsx`, `paket-i-olcu.test.tsx`, `paket-i-final-hedef.test.ts`, `paket-i-harita.test.ts`, `paket-i-belge-surum.test.ts`, `paket-i-takvim.test.ts`, `paket-i-takvim-ui.test.tsx`, `paket-i-deneme-dagilim.test.ts`, `paket-i-sayim.test.ts`, `paket-i-sizinti.test.ts`, `paket-i-soru-dogrulama.test.ts`, `paket-i-sesli-tekrar.test.ts`,
`paket-i-sekil-arama.test.ts`, `paket-i-hata-yolu.test.tsx`.

## Canlı tur (30 Ekim 2026) — öğrenci gibi baştan sona, Astra'yı geçmek için

Ürün sahibi: "Astra'yı geç; yamalayarak değil, bütün özelliklerimizi bilerek; kullanıcı beklemesin, sıkılıp gitmesin".
Paket I yayına çıktıktan sonra Makroekonomi notuyla sıfırdan hazırlık kuruldu, yol, ders, test, podcast, video,
sohbet, soru çözücü, düello ve Araçlar tek tek denendi (iki tur: ben ve bir ajan; notlar yerel). Yeniden açmayın:

| Kusur | Kural | Nerede |
|---|---|---|
| **Ders sonu "Şimdi dinle" 9 denemede 0** (Paket I #9'dan sonra da): belgeli hazırlıkta düğümün `session_meta.topicId`'si belge konu düğümünün kimliği (`document_topic_nodes.id`), `exam_prep_topics.id` değil; canlıda konulu 1.851 adımın 1.830'u böyle. Uçlar `.eq("id", topicId)` ile konu satırını bulamıyordu | Konu kimliği alan her yer **iki kimliği de tanıyan** tek çözücüden geçer: `resolvePrepTopicRow` (`id` ya da `document_topic_node_id`); güncelleme bulunan satırın kendi `id`'siyle. Ders ekranı istemciye konunun gerçek kimliğini verir. Bekçi kaynak taraması: `exam_prep_topics`'te `.eq("id", <istekten gelen konu>)` yazılmaz | `prep-topic-lookup.ts`, podcast / topic / video uçları, `select-prep-topic.ts`, `lesson-source-resolver.ts`, `prep-topic-source.ts`, `dugum/[nodeId]/page.tsx` |
| Yeni hazırlığın ilk dersi soğuk açılıyordu (Plus öğrenci kurulumdan sonra 40+ sn bekledi) | Kurulumun ilk ders önceden yazımı **Plus'ta hızlı işlemle** (`firstLesson: true`, `fastAllowedFor` aynı karar); öteki önceden yazımlar 23 Ekim kararıyla normal işlemde kalır | `create/route.ts`, `lesson-prefetch.ts` `requestPrepPrefetch`, node rotası |
| Ders açılışında art arda iki kart (ruh hali, sonra öneri) | Ruh halinden sonra doğrudan kurulum (`stepAfterMood` → `setup`); ısınma isteği kurulum dışındaki her aşamada | `lesson-open.ts`, `exam-node-session.tsx` |
| "TÜFE ve Yİ-ÜFE" başlığı "Tüfe ve Yi̇-Üfe" oldu | Bağırma (tümü büyük harf) denetimi metinde tümü küçük bir kelime varsa atlanır: kısaltmalı başlık kısaltma kalır | `teacher-lesson.ts` `shouting`, `topic-title.ts`, `outline-clean.ts` |
| Ders altındaki renk anahtarı "Turuncu: sınavda çıkar" diye söz veriyordu | "Turuncu: sınavda sık sorulan kilit bilgi" | `exam-lesson-steps.tsx` |
| "Makroekonomi" dersinde Hukuk notu uyarısız kaldı (ders adı belgede tümüyle geçmiyor, "ekonomi" geçiyor) | Bileşik ders adı: 8+ harfli kelimenin 3. harften sonraki 5 harflik penceresi belgede en az iki kez geçerse ders adı belgede sayılır ("makroekonomi" → "ekono") | `material-similarity.ts` `compoundPartInDocument` |
| Hazırlığın podcast sayfası, yoldaki aynı konunun hazır podcast'ini görmeyip 90 sn'de baştan yazdı | Kontrollü podcast isteğinde yolda aynı konunun bitmemiş podcast adımı aynı süreyle hazırsa uç `openNode` döner, sayfa o adıma gider; hazır içerik ve ücret tek yerde (düğüm açılışı). Ders sonu "Şimdi dinle" yönlendirilmez | `path-podcast-ready.ts`, `podcast/route.ts`, `prep-podcast-session.tsx` |
| Kurulumda "Sınavda sık çıkar" rozeti bütün konularda | Rozet yalnız konuların azınlığını (en çok yarısını) ayırıyorsa görünür | `exam-wizard-copy.ts` `examHeavyBadgeVisible` |
| Sohbette "#### Genel bilgiden — kaynak gösterilmez" düz metin; aynı cevabın altında belge sayfa çipleri | Başlık her zaman kendi satırında (`isolateHeadings`); yalnız genel bilgiyle verilen cevapta (`generalOnlyAnswer`) belge çipi yok | `source-sections.ts`, `tutor-reply-view.tsx` |
| Deneme incelemesi "7 yanlışın deftere düştü" (1 yanlış + 6 boş) | Sayım `rowVerdictCounts`'tan: "7 soru tekrar defterine düştü (1 yanlış, 6 boş)" | `incele/page.tsx` |
| Bot düellosunda 1. sorunun süresi sorular gelir gelmez başlıyordu | Oyundan önce 3-2-1 geri sayım (`DUEL_COUNTDOWN_SECONDS`) | `duel-play.tsx`, `duel.css` |
| **Çizimli video**: formülde Türkçe yazı bozuk ("Genelfiyatdu¨zeyi"), süreç ağının kutuları boş ve etiketler altta bitişik ("DeflasyonDezenflasyonFiyatlar"), kilit bilgi "Dersi tamamla"ya ve sahne başlığına biniyor, ikinci formül alt yazının arkasında | TeX sözdizimi (`\`, `^`, `_`, `{}`) taşımayan adım **düz yazı** (`formulaStepHtml`); TeX'li adımdaki kelimeler `\text{}` (`textifyFormulaWords`; tek harfli değişken, iki harfli çarpım, komut ve sin/log dokunulmaz). Şema kuralları **bileşenin kendi dosyasında** (`diagram-card.css`): ders CSS'inde durunca videoda etiket katmanı konumsuz kalıyordu. Tahta bir ölçü kabı (`container-type: size`); içerik üst çubuğun **ölçülen** yüksekliğinden başlar (`--cp-top-h`, ResizeObserver; konu satırı iki satıra sarınca çubuk 137 px) ve alt yazının üstünde biter; çizimli sahnede alt yazı çerçevenin dibinde (`is-sketch`), şema kalan yüksekliğe göre daralır, formül satırları hiç esnemez (639 px yüksek pencerede 0 yüksekliğe eziliyordu); kilit bilgi çizimli sahnede tahtanın akışında, resimli sahnede üst kenarından yerleşir (`top: max(22%, 7.6rem)`); yatayda şema solda, metin sağda. Yazarın kelime hedefi 92-110 (denetim aralığı 72-110 aynı: alt sınır yükselirse düzeltme turu açılırdı); bekleme sözü "yaklaşık yarım dakika" (ölçülen 28-30 sn) | `math-text.ts`, `video-lesson.tsx`, `diagram-card.tsx`, `diagram-card.css`, `video-lesson.css`, `video-lesson.ts` `SKETCH_TARGET_WORDS` |
| Araçlar'da örnek konuya dokunmak üretimi hemen başlatıyordu (sayı/belge seçilmeden hak gidiyordu) | Dokunuş konuyu kutuya yazar ve düğmeye odaklanır; üretimi düğme başlatır | `studio-shared.tsx` `StudioEntry` |
| Tek sesli podcast özetinde "ADA / KEREM" | Yalnız konuşan sesler; tek seste satırlarda konuşmacı adı yok | `podcast-studio.tsx` |
| Yazılı denemede tanım sorusunun altında "Adım adım yaz; ara sonuçlarını göster"; "Klasik · 10 puan … 10 puan" | Yönerge kökten (`openAnswerHint`: sayı ya da hesap fiili varsa adım, yoksa "Kendi cümlelerinle, ana noktaları sırayla yaz"); puan bir kez | `mock-exam/labels.ts`, `exam-runner.tsx` |
| Doğru/yanlış: kurulum "Testi oluştur", stüdyo sonucu yalnız sayı | "Önermeleri hazırla"; sonuçta kaçırılan önermeler "Doğrusu" açıklamasıyla | `feedback-copy.ts`, `true-false-studio.tsx` |
| Kart adımının kurulum başlığı "Tekrar" (yolda "Kartlarla tekrar") | Aynı ad | `exam-prep-plan.ts`, `free-reach.ts` |
| **Sözlü seçilen konudan saptı ve başka adıma yazıldı** ("Enflasyon Türleri" seçildi; sorular üç konudan, kayıt ve odaklı pratik Para Politikası'nın adımına): pencere konunun kendi düğümü yoksa türün ilk bitmemiş düğümünü `?konu=` ile açıyordu; ad düğümün konusuyla tutmayınca kaynak hazırlık adıyla "genişletiliyordu"; içerik bir konuyu, bitirme düğümün konusunu okuyordu | **Tek konu eşleştiricisi** `topic-identity.ts`: kimlik önce (iki kimliği de tanır), ad yalnız kimlik bir tarafta yoksa; uzantı eşleşmesi tek satıra düşerse. Ders, test, D/Y, kartlar ve sözlüde pencere yalnız konunun **kendi** düğümünü açar, yoksa "Başka Bir Konu" ile aynı uçla kurar. İstemci seçilen konuları kimlikle gönderir (`oralTopicIds`): tek konu → o konunun kaydı ve sayfaları; birden çok → `scope: "topics"`, tek konuya kanıt yok. **Bitirme sorulan konuyu okur** (`testedTopicRow`): önerilen pratik, yol uyarlaması, tekrar, yanılgı ve Yanlışlar Defteri o konuya; kayıt açılan düğümde kalır. "Tüm sınav" ve çoklu konu tek konunun yolunu değiştirmez | `topic-identity.ts`, node rotası, `study-tools.ts`, `study-tools-hub.tsx`, `exam-node-session.tsx` |
| "Bilgi eksikleri" %88 alan sözlü cevabı eksik saydı, boş cevabı "Bilmiyorum" yazdı, öğrencinin ham cevabını başlık yaptı | Tek eşik `oral-sufficiency.ts` (%80 = sonuç ekranının "güçlü yanlar"ı); yanılgı, günü gelen tekrar ve kanıt aynı eşiği okur (kanıt önce yalnız %99+ doğru sayıyordu). Cevapsız soru yanılgı açmaz. Yeni satırın iddiası sorunun öğrenme hedefi; eski sözlü satırı ekranda soruyla başlık alır (`readableGap`) | `oral-sufficiency.ts`, `oral-exam.ts`, `learning-tracking.ts` |
| Kart sonucu oturumda "8/10 · %80", sonuç sayfasında "6/8 · %75" | Dersin kaçırılan soruları yalnız ekrana giden kopyaya ekleniyordu; not 8 kartlık listeyle. Not ve ekran aynı listeyi okur (`cardsAsShown`), liste kayda yazılınca donar (`freezeShownCards`); sunucu ekranla aynı sayımı kullanır (`answer-tally`); sonuçta "Bildiğin kartlar" | node rotası, `teaching-standards.ts`, `sonuc/page.tsx` |
| İlerleme ölçümle tutmuyordu ("Para Politikası 3 çözüldü" sözlü yanlış adımdaydı; Miktar Teorisi denemede çözülmüşken 0; "2 ders" yalnız 1 ders varken) | "N çözüldü", yüzde ve durum **kanıttan** (`masteryByPlannedTopic`; ad varyantları aynı konuya); etkinliğin konusu önce içeriğin sorduğu konudan, sonra kaydın konu satırından, en son düğümden. "x/N konu ölçüldü" İlerleme sekmesinde de. **"Ders" yalnız ders düğümü** (kartlarla tekrar, odaklı pratik, zayıf nokta sayılmaz; tempo ve "N ders daha" da) | `prep-progress-view.ts`, `prep-insights-load.ts`, `learning-tracking-persist.ts`, `exam-prep-progress.tsx` |
| Bitmiş dersin düz adresi "Ders oluştur" gösterip uyarısız yeni ders yazdırdı (ısınma da arkada yazım başlatıyordu) | Bitmiş dersin düz adresi kayıtlı dersi kredisiz açar (`opensSavedLesson`); yeni anlatım yalnız `?farkli=1` ("Farklı anlat", sonuç sayfası ve "kayıt bulunamadı" kartı) | `exam-prep-hrefs.ts`, `dugum/[nodeId]/page.tsx` |
| **"Tekrar incele" sonunda ders sonuç ekranı yerine 1. adımdan yeniden açıldı** ("Dersi tekrarla"da da aynı) | Ders bitince `router.refresh()` sunucu özelliklerini yeniliyor; `openAttempt` ve (bitmiş dersin düz adresinde) `reviewSaved` değişince açılış etkisi yeniden koşup `start({ review: true })` diyordu. **Açılış düğüm başına bir kez** (`openedForRef`); yarıda kesilen açılış yeniden koşabilir, tamamlanan koşmaz; özellik kapalı yol da aynı korumada. Yeni ders bitince sonuç ekranı kayıtlı derse dönmez | `exam-node-session.tsx` |
| **Yazılı deneme S4 kökü cevabı veriyordu** ("tarımsal verimsizlik sürerken …" → doğru şık "Tarımsal verimsizliğin … sürmesi"). Yapı kapısı soruyu yakalamıştı (tek sözcük 'ekonomideki'), ama `runTeacherQuiz` sayı eksik kalınca elenen soruları geri koyuyordu; geri konmayan tek sorun eşdeğer/aynı şıktı. Asıl ele verme çok sözcüklü öncüldü: tek sözcük denetimi "Tarımsal verimsizliğin azalması" çeldiricisi iki sözcüğü taşıdığı için susuyor, "sürerken"/"sürmesi" beş harflik kökte ayrı düşüyordu | Öncül ölçüsü `stemPhraseInAnswer`: kökte art arda üç içerik sözcüğü doğru şıkta aynı sırayla ve aynı kökle geçiyor, hiçbir çeldirici üçünü birden taşımıyor (tek genel sözcük dayanak değil; sıra şart). Kök `sameRoot`: ortak önek 5 harf, ya da kısa sözcük öneki, ya da 4 harf + uzun sözcük, ya da 3 harf + en çok 4 harflik ek. Kurtarma `salvageRejected`: cevabı kökte, anahtarı yanlış (hesap / açıklama / adımlar başka şıkka) ya da iki cevaplı (eşdeğer, aynı, ikiz eşik) soru **geri konmaz** (`UNSALVAGEABLE_PROBLEM`); tek sözcüklük ipucu eskisi gibi geri konabilir. **Son çare** (istek düşmez, 19 Ekim kararı): temiz adaylar ve ikinci geçiş sayıyı doldurmadıysa yalnız öncülü kökte olan soru geri konur (`lastResort`, günlükte `teacher_quiz.lastResort`); anahtarı yanlış, iki doğrulu ya da kökü doğru şıkkın kendisini içeren soru yine konmaz. Yazar ve denetçi E aynı `STEM_ECHO_RULE` | `lexical-overlap.ts`, `teacher-quiz.ts`, `teacher-quiz-run.ts` |
| Araçlar testinde S5'in cevabı S2/S4'ün doğru şıkkındaydı, S1 ile S3 aynı kalıpla aynı şeyi soruyordu: testin bütününe bakan kod (`quizSetIssues`) yalnız konu testinde (`scope: "topic_test"`) çalışıyordu | Bütün testlerde (Araçlar, düello, deneme, odaklı pratik …) `questionConflict`: neredeyse aynı kök; aynı kalıp + aynı konu (Jaccard ≥ 0,5); aynı doğru cevap **ve** aynı konu (aynı sınıfın iki ayrı durumu serbest); birinin doğru şıkkı (≥ 4 sözcük) öbürünün kök + cevabının %75'ini taşıyor. Konu testinde yumuşak, öbürlerinde elenir; ikinci geçiş ve kurtarma çakışanı almaz (`appendWithoutConflicts`). Yazar + denetçi `TEST_SET_RULE` | `teacher-quiz.ts`, `teacher-quiz-run.ts`, `teaching-rubric.ts` |
| Düelloda "aylık %50'yi aşması" kökünde "Aylık %50" ve "Aylık %50'nin üzeri" iki şıktı; "aralık uçları" kuralı yalnız tek aralığı söylüyordu, kod bakmıyordu | `thresholdTwinOptions`: aynı sayılar, aynı kalan sözcükler, biri yalın öbürü yönlü (ya da iki farklı yönlü söz: "en az" / "üzeri"); zıt yön ("üzeri"/"altı", "önce"/"sonra") ve simgeli eşitsizlik (`x > 5` / `x ≥ 5`) serbest. Ders içi soru ve testte aynı liste, geri konmaz. Yazar + denetçi `THRESHOLD_OPTIONS_RULE` | `question-integrity.ts`, `teaching-rubric.ts` |
| Ders içi soru endeks sorarken şıklarda "Dezenflasyon", "Stagflasyon": "sorulan kategoriden" kuralı yalnız test yazarında, `MULTI_DISTRACTOR_RULE` yalnız çok cevaplıda | `SAME_KIND_DISTRACTOR_RULE` ders ve test yazarında, iki denetçide aynı metin. Modelsiz işaret `offKindDistractors`: kökün sorduğu tür ("hangi X", "X hangisidir") ve şıkkın türü kaynağın tanım cümlesinden ("TÜFE, … bir endekstir"; virgüllü tanım, sıfat yüklem sayılmaz); yalnız doğru cevabın türü tutunca konuşur. Testte (belgeli) soru elenir, kurtarılabilir; derste 'medium' | `distractor-kind.ts`, `teacher-quiz.ts`, `teacher-lesson.ts` |
| Derste aynı bilgi bir ekranda beş biçimde (metin, tuzak kartı, çivi, tablo, kaydırma), soru üstteki cümlenin aynısı, aynı tanım iki kez: `repetitionIssues` yalnız ekranlar arasına bakıyordu. Ayrıca **tek geçişten (26 Ekim) beri canlı ders yolu yapı denetimini hiç çağırmıyor** (`partStructureIssues` yalnız testte; canlıda yalnız `dropRepeated*` ve `settleCheckKeys` iş görüyor) | Ekran içi ölçü (`screenEcho`, `screenTwinSentence`, `echoedCheck`): cümlenin içerik sözcüklerinin %85'i aynı kökle; bir cümle kendi bloğu dışında **iki** blokta daha (görsel kart tek tekrarı tasarım gereği serbest). 'medium' ve canlıda `teacher_lesson_teaching_flags` günlüğü (sayı; metne dokunulmaz). Ölçütün 1. maddesi: "bir bilgi ekranda en çok iki biçimde". Düşürme ya da yeniden isteme ürün sahibinin kararı | `teacher-lesson.ts`, `teacher-lesson-run.ts`, `teaching-rubric.ts` |
| Kartlarda 1, 2, 6 ve 3, 4 aynı bilgi; "MV = PY"nin her harfi ayrı kart: kart motorunda deste düzeyinde denetim yoktu, sondaki %70 süzgeci sayı eksilince kopyayı geri koyuyordu, ek tur yalnız ön yüz birebir aynıysa eliyordu | `sameCardFact` (ön + arka yüz sözcüklerinin %75'i aynı kökle — ters çevrilmiş kart dahil; ya da kısa cevap aynı ve ön yüzler aynı şeyden söz ediyor; sayısı farklı kart ayrı), `formulaLetterCard` (aynı formülün ikinci harf kartı). Döngüde eksik sayılır, ikinci taslak desteyi görür; ek tur `mergeDistinctCards`. Yazar + denetçi F `CARD_DISTINCT_RULE` | `teacher-cards.ts`, node rotası, `flashcards/generate` |
| D/Y'de "Deflasyon … düşmesidir" (D) ile "Deflasyon, enflasyon oranının düşmesidir" (Y) aynı sette: `sameTrueFalseFact` bütün cümlenin anahtarına bakıyordu (2/4 = 0,5; doğru hâli "Enflasyon oranının düşmesi dezenflasyondur" 1/4; eşik 0,75) | Aynı öznenin iki tanımı çifttir (`sameDefinedSubject`): virgülden önceki sözcükler (yoksa ilk sözcük; "normal", "ilk" gibi niteleyici özne değil), ikisinin yüklemi de tanım (eylem adı + ek-fiil "-mesidir/-masıdır/-medir/-ışıdır" ya da "bir … -dir"). İkinci taslak seti görür. Yazar + denetçi F `TRUE_FALSE_PAIR_RULE` | `true-false-quality.ts`, `teacher-practice.ts` |
| "Tekrar incele" ve "Dersi tekrarla" her bitişte yeni yıldız veriyordu (yıldız deneme kimliğiyle; tekrar her seferinde yeni deneme açıyor) | Kayıtlı içeriğin tekrarı (`reviewed` / `replayed`) düğüm başına **günde bir kez** yıldız (`prepStarRef`: `review:<düğüm>:<İstanbul günü>`); yeni yazılan içerik eskisi gibi deneme başına | `stars/rules.ts`, node rotası |
| #424 yayındayken canlı Araçlar testinde yine başka türden çeldirici: "hangi enflasyon maliyetidir?" şıklarında reeskont oranı, politika faizi; "Bu enflasyon hangi türdendir?" şıklarında deflasyon, dezenflasyon. Kod türü yalnız kaynağın tanım cümlesinden okuyordu ve kökün türünü ad öbeğinin İLK sözcüğünden alıyordu (test denetçisi 26 Ekim'den beri yok; kural yalnız yazarda) | Türkçede türü **son sözcük** söyler (`askedKind`: "hangi enflasyon maliyetidir" → maliyet; "Bu X hangi türdendir" → X). **Tür adı şıkta** yazıyorsa kaynak gerekmez: doğru cevap ve en az bir kardeşi tür adını taşıyorsa ("Menü maliyeti", "Ayakkabı eskitme maliyeti") taşımayan çeldirici işaretlenir; belgesiz testte de. Doğru cevap taşımıyorsa ya da kardeş yoksa susar | `distractor-kind.ts`, `teacher-quiz.ts` |
| #426 yayındayken yeniden üretilen Araçlar testinde yazar türden olmayan şıkları atınca kardeş **uydurdu**: "Açık piyasa maliyeti", "Reeskont maliyeti", "Politika faizi maliyeti" (kaynakta yalnız iki enflasyon maliyeti vardı) | Belgeli testte tür adını taşıyan ama bütün öbeği kaynakta geçmeyen çeldirici işaretlenir (`inventedKindSiblings`, sözcük kökleriyle; doğru cevap kaynakta geçmiyorsa susar); kurtarılabilir, A-G gibi kesin değil. `SAME_KIND_DISTRACTOR_RULE`: "Kardeş TERİM UYDURMA … kaynakta yeterli gerçek kardeş yoksa soruyu başka bir ayrım üzerine kur". "örneğidir" gibi yumuşamış genel sözcükler tür sayılmaz | `distractor-kind.ts`, `teacher-quiz.ts`, `teaching-rubric.ts` |
| **Soğuk podcast ~90 sn** (Astra 43). Ölçüm (canlı model, hızlı işlem, dört konu: makroekonomi, muhasebe, algoritmalar, kardiyoloji; kayıtlar `ai_usage_events`'le aynı biçim): hat tamamen sıralı — senarist taslağı 11-17 sn, denetim 21-38 sn, varsa düzeltme 6-12 sn + ikinci **tam** denetim 24-29 sn, dinleme kontrolü 13-15 sn; yayım 37-93 sn, kontrolle 50-107 sn | **Kontrol yayımdan sonra** (öğrenci beklerken): podcast `checkPending: true` ile yayımlanır, kontrol yanıttan sonra normal işlemde yazılır, açık kayda ve önbelleğe girer (`fillPodcastCheckLater`); oynatıcı bitince `progress` ile alır (en çok 4 × 2,5 sn), gelmezse podcast kontrolsüz biter. Önceden yazımda kontrol bugünkü gibi birlikte; kontrolsüz bölüm önbelleğe yazılmaz kuralı korunur. **Düzeltmeden sonraki denetim yalnız değişen satırlara** (`podcastFocusNote`; aynı sistem istemi, bütün podcast bağlam): A/B'de enjekte hata 4/4 ikisinde de yakalandı, süre 17-29 sn → 2,7-10,4 sn. Yalnız öğrenci beklerken (`urgent`); önceden yazımda bütün podcast yeniden denetlenir (tam denetim değişmemiş satırlarda da yeni bulgu çıkarabiliyor: bilinçli bedel). **Bandın 5 puan içindeki konuşma payı** ("Kerem %51") tek başına tur açmaz, `balanceKerem` dengeler (ölçümde böyle bir tur 10 + 12 sn sürdü, düzeltici satırların çoğunu yeniden yazdı); uzak sapma ve doğruluk sorunu yine açar. Sonrası aynı dört konu, iki koşu: yayım 32-66 sn (önce 37-93 + kontrol), ilk ses buna ek ilk bölümün sesi (~3-5 sn). Asıl çözüm önceden yazım (aşağıdaki satır) | `teacher-podcast-run.ts` (`deferListeningCheck`, `focusedReviewLines`, `roundOpeningProblems`), `podcast-check-later.ts`, `podcast-check.ts` `awaitPodcastCheck`, node rotası `schedulePodcastCheck`, `podcast/route.ts` |
| Bir sonraki ders ancak önceki konunun son adımında, yoldaki podcast öğrenci ona varınca önceden yazılmaya başlıyordu (2 adımlık pencerede yalnız ilk hazırlanabilir adım yazılıyordu; podcast hep ikinci sırada) | Ürün sahibinin kararı: yolda **iki ders önceden**. `prefetchTargets`: penceredeki ilk adım + penceredeki podcast (`SLOW_PREFETCH_KINDS`) + sıradaki iki ders (aradaki adımlar sayılmadan); istekler aynı anda. Ücretsizde Plus adımı seçilmez, ücretsiz haftalık ders hakkı biterse rota ders yazmaz; kuşak/aşinalık ve konu testinin ders anahtarı kuralları değişmedi. Bedel kayıtlardan (27-30 Ekim, normal işlem): önceden yazılan ders ~$0,007-0,008, podcast senaryosu ~$0,010; hiç açılmayan iki ders terk edilen hazırlık başına en çok ~$0,016. Bugün bekleyen ve 2 günden eski açılmamış önceden yazım: 12 podcast, 7 ders, 16 test | `lesson-prefetch.ts` (`LESSON_LOOKAHEAD`, `requestNextPrefetch`, `requestPrepPrefetch`) |
| **Roller karışıyordu**: Kerem "Neden …?" diye sorup ardından "Çünkü …" diye kendisi cevaplıyordu; podcast tanımla açılıyordu ("Enflasyon, … artmasıdır"). Senarist `DUO_TURN_RULE`'u okumuyordu (kısa bir özeti vardı); açılış kancası eski yazarda tek satırdı, senaristte hiç yoktu; "Kerem bir merakla açar" ile "konuşmayı Ada açar" çelişiyordu. `balanceKerem` ve `scriptToDraft` suçsuz (soru biten sırayı taşımıyor, satırları yeniden atamıyor) | `DUO_TURN_RULE` senaristte **aynen** (+ "Soru, sıranın son cümlesidir; ardından 'Çünkü …' gelmez"); `OPENING_HOOK_RULE` senarist + eski yazar + denetçi J. Kod ölçer, metne dokunmaz, tur açmaz: `turnShapeProblems` (kendi sorusunu cevaplayan, bir sırada iki soru), `definitionOpening`; `teacher_podcast` günlüğünde `flow` sayıları. Canlıdaki 31 podcast'te: 2 kendi-cevap, 2 tanımla açılış, 1 çift soru. Senarist istemi 5.400 → 6.460 karakter (bekçi tavanı 6.600) | `podcast-formats.ts`, `podcast-script-writer.ts`, `teacher-podcast.ts` |
| "4 büyük kare" ekranda "4 büyük²" oldu (EKG podcast'i): gösterim çevirici tek harf tabanı sözcüğün son harfinden alıyordu; denetçi bozuk yazım (E) dedi, düzeltme reddedilince kurtarma beş satırı sildi | Taban bütün sözcük; sayıdan sonra tek "kare/küp" yalnız işlem içindeyse üs ("3 kare artı 4 kare"), "64 kare vardır" ad kalır; "x kare", "10 kare küp" yine simge | `speech-normalizer.ts` `recoverSmashedPowers` |
| Araçlar "Enflasyon Türleri" özetinin üç bölümünden ikisi aynı sayfadaki "kimler kazanır" ve "maliyetler" kısmıydı: sayfa doğru seçiliyordu (konu haritası sayfanın bir kısmını konuya bağlıyor), yazar sayfanın tamamını anlatıyordu. Ayrıca dosya adı isteği içerince ("Ekonomi-Enflasyon-ve-Para-Politikasi.pdf" + "Para Politikası") belgede aynı adlı konu varken belgenin tamamı gidiyordu | Konu istendiyse yazara kapsam satırı (`topicScopeLine`, `KAPSAM:`): başka başlıklar bölüm olmaz, kapsama kuralı yalnız konunun kısımları için. Dosya adı ancak istek belgenin bir konusuna uymuyorsa "tamamı" | `generation-context.ts`, `studio-teacher-source.ts`, `podcast/generate/route.ts` |
| **Akan testte cevap başka soruya notlanıyordu** (#429 yayındayken canlı "İkinci test": ekran 0/5, sunucu 1/5): ekran yeni kökleri kendi listesinin sonuna ekliyor, cevaplar soru numarasıyla kaydediliyor; sunucunun son listesi ise taslak sırasıyla, çok cevaplı sonda, bazı sorular elenmiş | Son liste öğrenciye **gösterilen sırayla ve gösterilen hâliyle** başlar (`alignToPublished`); gösterilen soru sonradan elense de yerinde kalır, kalanlar son listenin sırasıyla arkadan. Test motoru gönderdiklerini kaydeder (`published`) | `quiz-delivery.ts`, `teacher-quiz-run.ts` |
| Aynı canlı testte 5 sorudan 4'ünün doğru cevabı "Enflasyon": çift çift bakan denetim "aynı sınıfın iki ayrı durumu" diye geçiriyordu (yazar kuralı "iki soru aynı cevaba çıkmaz" diyordu) | Aynı doğru cevap bir testte **en çok iki soruda** (`MAX_SAME_ANSWER`; `quizSetIssues` I, ikinci geçiş ve kurtarma `appendWithoutConflicts`); son çarede sınır yok (istek düşmez). Yazar kuralı cevabı dağıtmayı söyler (ölçüsü, nedeni, sonucu, karıştırılan kardeşi) | `teacher-quiz.ts`, `teaching-rubric.ts` |
| #428 yayındayken soğuk yol podcast'i "Miktar Teorisi" konusunda aynı sayfadaki tahvil işlemleri, reel faiz ve Phillips eğrisini de bölüm yaptı: kapsam satırı yalnız Araçlar podcast'indeydi | Yoldaki ve hazırlık sayfasındaki **belgeli** podcast de kapsam satırını alır (`prepTopicScopeLine`; "Tüm konular" adımı hariç) | `generation-context.ts`, `node/podcast.ts`, `exam-prep/podcast/route.ts` |
| **Testte kalıp kovalamak bitmiyordu** (uydurma terim, başka türden şık; her yamadan sonra model kuralı kandırdı) | Ürün sahibinin kararı: **hafif doğrulayıcı**, "Tek geçiş"in (26 Ekim) testteki tek istisnası. Taslaktan hemen sonra, kod denetimlerinden ve öğrenciye gösterimden ÖNCE tek hızlı JSON çağrısı (düşük düşünme, rol `fix`): uydurma terimi gerçek terimle, kökün sorduğu türle uymayan şıkkı aynı türden çeldiriciyle değiştirir, soruyu kendisi çözüp kesinse anahtarı düzeltir. **Soru silmez**, kökü değiştirmez, şık sayısı ve sırası aynı. Model yalnız değiştirdiği sorunun bütün alanlarını verir (şıklar, anahtar, şık açıklamaları, açıklama); eksik/tutarsız yama alınmaz, soru taslaktaki hâliyle kalır; anahtar değişince eski çözüm adımları düşer. 9 sn tavan: aşılır ya da çağrı düşerse taslak aynen devam eder. Bütün test yüzeylerinde (yol, Araçlar, deneme parçaları, düello, dinleme kontrolü); günlük `quiz_sanity` (`patched`, `keyChanged`, `rejected`, `timedOut`, `ms`). Kod işaretleri (`offKindDistractors`, `inventedKindSiblings` …) arkasında aynen durur. Döngünün yapısını sayan testler `sanity: false` verir | `quiz-sanity.ts`, `teacher-quiz-run.ts` `teacherQuizLoop` |
| **Konu testinde 5 sorudan 4'ü aynı bilgi** (Astra ile yan yana tur, Makroekonomi notu: dördü Cagan'ın hiperenflasyon eşiği, cevabı "Hiperenflasyon"; #430'daki "Enflasyon ×4" vakası da büyük olasılıkla bu). Öğrenci beklerken açılan konu testi 5 paralel parçaya bölünüyor (#409, `runShardedTopicQuiz`); parçalar birbirinin sorusunu görmüyordu, yalnız "ayrı bir noktayı sor" satırı vardı; birleştirme düz `parts.flat()`. "Aynı cevap en çok iki" (#430) ve "neredeyse aynı kök" kuralları her parçanın kendi tek sorusuna bakıyordu | Her parçaya **ayrı hedef** (`shardTargets`: "Sınavda sorulur" maddeleri sırayla, yoksa dersin terimleri; madde azsa aynı maddeyi alan parça başka yönünü sorar). Hedef **öncelik, yasak değil**: ilk sürüm "YALNIZ şunu sor" diyordu, ikinci konu testinde önceki kökler ve kapsam bloğuyla çakışıp beş parçanın beşi de boş döndü (ilk soru 30 sn); satır "çelişirse sorulmamış başka bir noktayı sor; boş liste döndürme" der. Birleşirken ve öğrenciye **akarken** testin bütünü `appendWithoutConflicts`'ten geçer (gösterilen soru sonradan elenmez); elenen yerine ikinci geçiş öbür soruları görerek (`avoid`) yazar. Çakışma ölçüsü gevşetilmedi: kökü fazladan sözcük taşıyan benzer soru yine geçebilir, asıl çare hedef | `teacher-quiz-run.ts` (`shardTargets`, `shardBrief`, `publish`) |
| Yol/hazırlık podcast'inin kapsam satırı (#431) sayfadaki **bütün** öbür başlıkları dışarıda bırakıyordu. Aynı turda harita 4. konuya "Miktar Teorisi ve Fisher'in Değişim Denklemi" adını verdi; aynı sayfadaki reel faiz ve Phillips eğrisi başka hiçbir konunun değildi, podcast'te hiç anlatılmayacaktı | Hazırlıkta yalnız **öbür konuların** kısımları bölüm olmaz (`prepTopicScopeLine(topic, siblings)`, `prepTopicLabels`); sayfada kalan her şey konunundur; öbür konu yoksa satır yok. Araçlar satırı (`topicScopeLine`) dar kalır: orada konuyu öğrenci kendisi yazdı | `generation-context.ts`, `node/podcast.ts`, `exam-prep/podcast/route.ts` |
| Ders sonu kartı "Kendini test et · Bu dersi hızlı bir bilgi kontrolüyle tamamla · Sınavla bitir" Eylül'den beri **bütün hazırlığın yazılı deneme kurulumuna** gidiyordu (Astra'da aynı kart o dersin testini 1 sn'de açıyor) | Düğme dersin konusunun ilk bitmemiş konu testini açar (salt okuyan `GET /api/learning/exam-prep/topic-test`, iki konu kimliği de tanınır, `nodeForTopic`); konunun testi yoksa ya da uç düşerse yazılı deneme kurulumu | `exam-finish-button.tsx`, `topic-test/route.ts`, `exam-node/result.tsx` |
| **Derste öğrenci gözü Astra'nın gerisinde** (yan yana tur, kör yargı 55/63): "hangi endeks ölçer?" sorusunun beş şıkkından üçü endeks değildi; aynı ekranda "%60'tan %40'a" örneği yedi kez geçiyordu. Ders yolunda canlıda yapı denetimi yok (tek geçiş), kod işaretleri yalnız günlüğe yazıyordu | Ürün sahibinin kararları: **hafif doğrulayıcı derste bütün kavramlara** (ilk kavram dahil) ve **ekranda üçüncü kez tekrar eden süs kutusunu çıkarır** — "tek geçiş"in dersteki bilinçli istisnası. Her kavram yayımlanmadan önce (`reviewPart`) tek hızlı çağrı: çoktan seçmeli soruda uydurma/türü uymayan şıkkı aynı türden gerçek çeldiriciyle değiştirir, çözüp kesinse anahtarı düzeltir (kök, şık sayısı ve sırası aynı; bütün alanlar modelden; şıklar değişince eski şıklı ikinci soru düşer, çalışma anı yeniden kurar). Çıkarılabilir yalnız not (bilgi/birim tonu), kart ızgarası, karşılaştırma kaydırması, akılda tutma ve sınav tuzağı kartı; metin, tablo, soru, formül, adım, şema, çözümlü örnek ile sınav ipucu / akılda tut / ezber kodu / uyarı / "Neden böyle" / "Genel bilgi" notları **asla**; ekran başına en çok 3. 9 sn tavan, düşerse kavram aynen. Sonraki kavramların çağrısı yazar akarken koşar; ilk ekran ~2-3 sn gecikir (kabul). Günlük `lesson_sanity` (`patched`, `keyChanged`, `dropped`, `rejected`, `timedOut`, `ms`). Yapı testleri `sanity: false` | `lesson-sanity.ts`, `teacher-lesson-run.ts` `reviewPart` |
| **Kör öğrenci deneyi** (ön sınav → öğrenme → son sınav, 20 soruluk bağımsız sınav, ikiz öğrenci yalnız ürünün içeriğiyle defter tutar): ön sınav 35; Cortex 100 (+65), Astra 95 (+60), altı yanılgının altısını da ikisi düzeltti. Ama aynı konunun **"Farklı anlat" dersiyle** Cortex de 95: ders kaynağın "TÜİK / TÜFE (…) / Yİ-ÜFE (…) ölçer" satırını hiç işlemedi, öğrenci endeks sorusunu boş bıraktı. Kapsam ölçüsü bunu görmüyordu (kilit bilgi yalnız sayı, oran, kısa hücreli tablo …), görse de tek geçişte açık yalnız günlüğe yazılıyordu | **Terim de kilit bilgidir**: açılımıyla verilen kısaltma (iki yönde: "TÜFE (Tüketici Fiyat Endeksi)", "… Merkez Bankası (TCMB)"; açılım ≥2 sözcük, küçük harfli, rakamsız, bir sözcüğü kısaltmanın ilk harfiyle başlar; Roma rakamı ve tek sözcüklü ek sayılmaz) ve "Kavram \| Anlamı" sözlük tablosunun satırları (ilk hücre ≤5 sözcük, yanındaki ≥8 karakter; kısa hücreli çapraz tablo eski kuralla). Yazara giden KİLİT BİLGİLER listesine de girer. **Kapsam tamamlaması** — "tek geçiş"in üçüncü dersteki istisnası: ders bitince omurga başlığı ya da kilit bilgi açıkta kaldıysa aynı yazar istemiyle tek küçük çağrı yalnız eksikleri öğreten en çok 2 yeni ekran ister (mevcut ekranlar yeniden yazılmaz), ekranlar tekrar süzgecinden, anahtar kapısından ve hafif doğrulayıcıdan geçip sona eklenir; açık azalmazsa, çağrı düşerse ya da 30 sn'yi aşarsa ders aynen. Belgesiz derste yok. Günlük `teacher_lesson_coverage` (`verdict`, `before`, `after`, `added`, `missing`, `ms`). Yolun dört dersi yeni ölçüden de "tam" geçti; işaretlenen yalnız "Farklı anlat" dersi (tam olarak eksik üç terim) | `lesson-key-facts.ts` (`abbreviationTerms`, `glossaryRows`), `teacher-lesson.ts` (`lessonCoverageGaps`), `teacher-lesson-run.ts` (`completeLessonCoverage`), deney raporu 5 Kasım 2026'da depodan kaldırıldı; sayılar bu satırda |
| **Ekran içi tekrar** (canlı "Farklı anlat" dersi, kör öğrenci deneyinin ardından): kaynağın sınav ipucundaki sayısal örnek bir ekranda metin, sınav ipucu ve örnek vakada, derste ayrıca sık yapılan hata ve özette aynı sayılarla beş kez geçti. Ölçü (`screenEcho`) örnek vakayı saymıyor, tek geçişte yalnız günlüğe yazıyordu | Ürün sahibinin kararı, iki katman. **Blok rolleri** (`BLOCK_ROLE_RULE`; ders yazarı, belgesiz yazar ve hafif doğrulayıcı aynı metni okur): metin kavramı ve sayısal örneği verir; tablo karşılaştırır; örnek vaka kuralı BAŞKA bir durumda uygular (metnin sayıları vakada aynen geçmez; kaynakta başka sayı yoksa vaka nitel kurulur, sayı uydurulmaz); sınav tuzağı yalnız yanlış inancı ve doğrusunu 1-2 kısa cümleyle gösterir; sık yapılan hata ve özet örneği aynı sayılarla tekrar etmez (özet kuralı taşır; kuralın kendisi olan eşik, oran, formül kalır; ölçütün 1. maddesi buna göre). **Süzgeç** `dedupWithinScreen` (yayımdan önce, modelsiz; kavram yayımı, dört parça ve kapsam tamamlaması): aynı örnek (iki birimin birer cümlesi en az iki sayıyı ortak taşır; tek sayı/eşik örnek değil) ya da aynı cümle (`echoes`) ekranda üçüncü kez geçiyorsa süs kutusu gider: önce akılda tutma kartı, sonra not ve örnek vaka, en son kart ızgarası ve kaydırma (öğelerinin en az yarısı tekrarsa bütünüyle; tek kart sökülüp aile eksik bırakılmaz); aynı türde sondaki önce; ekran başına en çok 3. Metin, tablo, soru, formül, adım, şema, çözümlü örnek, korunan notlar ve **sınav tuzağı** silinmez ama sayılır (tuzak yanlış inancı gösteren tek kutu). Kayıtlı altı canlı derste 8 kutu siler (örnek vakalar, tabloyu tekrarlayan kaydırma, akılda tutma); tuzak ve aile ızgarası kalır. Günlük `teacher_lesson_teaching_flags.deduped`. Hafif doğrulayıcının (model) üçüncü tekrar olan tuzağı çıkarma izni (30 Ekim kararı) değişmedi | `teaching-rubric.ts` (`BLOCK_ROLE_RULE`), `teacher-lesson.ts` (`dedupWithinScreen`, `dedupScreens`), `teacher-lesson-run.ts`, `lesson-sanity.ts` |

Değişmeyen (bilerek): Araçlar'daki "İnteraktif Simülasyonlar" sekmesi onaylı 12 araçtan üçü (birim çember, parabol,
hücre); kapalı tutulan /lab ile çelişmez.

Bekçi: `konu-kimligi.test.ts`, `canli-tur-30-ekim.test.ts`, `podcast-hazir-yol.test.ts`, `duello-geri-sayim.test.tsx`,
`video-tahta-30-ekim.test.tsx`, `arayuz-30-ekim.test.tsx`, `olcum-konu-bagi.test.tsx`, `acilis-bir-kez.test.tsx`,
`uydurma-kardes.test.ts`, `podcast-hiz-30-ekim.test.ts`, `akan-test-sirasi.test.ts`, `ayni-cevap-siniri.test.ts`, `yol-podcast-kapsam.test.ts`,
`quiz-sanity.test.ts`, `parcali-konu-testi.test.ts`, `ders-sonu-testi.test.tsx`, `kapsam-tamamlama.test.ts`, `ekran-ici-tekrar.test.ts`,
`ders-hafif-dogrulayici.test.ts`.

Açık (göçsüz): eski sözlü yanılgı satırları eski konu adıyla duruyor; hazırlık yüzdesi (`buildLearningIndicators`) ad varyantlı eski kanıtı birleştirmiyor (yeni kanıt doğru adla yazılır).

## Sınırsız ve hızlı yükleme (31 Ekim 2026) — belge sayısında ürün sınırı yok

Ürün sahibi telefondan 100 fotoğraf seçti: 8'i alındı, 8'i sırayla ~4 dk sürdü. "Kullanıcı bir derse kaç tane döküman
yüklemek isterse yükleyebilir, limitimizi kullanana kadar; sonradan da ekleyebilir. Her ihtimali düşünüp kur." Canlı
kayıt: fotoğraflar 25-50 sn arayla tek tek (kurucu tek şeritteydi), her biri 3,5 MB tam boy. Yeniden açmayın:

| Kusur | Kural | Nerede |
|---|---|---|
| Hazırlık başına 8 belge: sihirbaz, sonradan ekle, kurulum, giriş, kurs haritası, malzeme denetimi, konu temellendirme uçları; öğretmen analizi yalnız ilk 6 belgeye ve sırayla | **Belge sayısında ürün sınırı yok.** Belgeyi sayfa, fotoğraf, kredi ve depolama hakkı sınırlar. `PREP_DOCUMENT_REQUEST_MAX` (1000) yalnız tek istekteki kimlik sayısının teknik tavanı, öğrenciye gösterilmez. Öğretmen analizi bütün belgelere, en çok 4'ü aynı anda | `prep-topic-list.ts`, uçların şemaları, `teacher-analysis-run.ts` |
| Yükleme hazırlığı dakikada 6, günde 40, aynı anda en çok 3 bekleyen yükleme (kurucuda 10 kat çarpan; Plus öğrencisi takılırdı) | Dakikada 60, günde 1.500, bekleyen en çok şerit × 2; istemci "yoğun" (429) cevabında `retry-after` kadar bekleyip 5 kez yeniden dener | `upload-limits.ts`, `upload/prepare`, `upload-client.ts` |
| Paralel yükleme yalnız Plus/Sigma'da ve 3 şerit; bir dosya düşünce toplu yüklemenin geri kalanı duruyordu | **6 şerit**, kurucu da (önizlemede değil: `isAdmin` false). `runPool`: `true` hazır, `false` bu dosya düştü (öbürleri sürer), `"stop"` hak doldu (yenisi başlamaz). Düşen dosyalar tek bildirimde (`batchUploadFailedLine`). Ücretsiz hesap sırayla (toplam 5 sayfa sayımı atomik değil) | `upload-batch.ts`, `exam-create-wizard.tsx` |
| Fotoğraf okuması: 3,5 MB tam boy, normal işlemde 18-20 sn | Yüklemeden önce cihazda küçültülür; 20 Kasım 2026'dan beri tek küçültücü `@/lib/upload/compress-image` (uzun kenar 1600, JPEG %82; önce 2048 / %85); çözemeyen tarayıcıda dosya olduğu gibi. Fotoğraf ve taranmış sayfa okuması Plus/Sigma/kurucuda **hızlı işlem** (`fastAllowedFor`, ölçüm: 8-9 sn), kullanım `<model>-fast`. Güvenlik denetimi okumadan ÖNCE biter: paralel çalıştırmak ~1,5-2 sn kazandırırdı, reddedilecek görsel modele gitmesin diye **bilerek yapılmadı** | `upload/compress-image.ts`, `extract-image-text.ts`, `rag/pipeline.ts`, `pdf-ingestion.ts` |
| Sonradan ekleme tek dosya seçtiriyor, her dosya ayrı konu haritası ve ayrı istek (dakikada 12) | Çoklu seçim → dosyalar paralel okunur (`deferMap`) → yeni dosyaların hepsine hazırlığın konu adlarıyla yönlendirilen TEK kurs haritası → tek `add-source` isteği (`documentIds`, seçim sırasıyla; eski tek `documentId` de çalışır). Okunmuş ama eklenemeyen dosyalar için "Tekrar dene" yalnız haritayı ve eklemeyi yineler | `prep-add-material.tsx`, `add-source/route.ts`, `planAddedMaterial` (`newDocumentIds`) |
| Telefon QR kodu tek dosyadan sonra "kullanıldı" | Kod süresi dolana kadar dosya alır: göç `20261031120000_phone_upload_many.sql` (`document_ids`, `file_names`, `append_phone_upload` yalnız `service_role`). Telefon sayfası çoklu seçer, göndermeden küçültür (Vercel gövde sınırı 4,5 MB), 3 şeritle gönderir; masaüstü paneli her yeni dosyayı bildirir, pencere açık kalır; sihirbaz onları şerit sınırıyla işler (`createLimiter`), sonradan eklemede 2,5 sn sessizlikten sonra toplu ekler. Göç yoksa eski tek dosyalı davranış | `phone-session.ts`, `uploads/phone*`, `phone-upload-client.tsx`, `phone-upload-panel.tsx` |

Bekçi: `sinirsiz-hizli-yukleme.test.ts`, `upload-batch.test.ts`, `photo-documents.test.ts`, `upload-mime.test.ts`.

## Fotoğraf seti ve hızlı başlatma (31 Ekim 2026) — tek belge, hazır olanla başla, kalanı arkada

Ürün sahibi: "100 fotoğraf = 100 ayrı dosya çöplüğü olmasın; öğrenci 25-30 sn'de hazırlığa girsin, kalan sayfalar arkada
işlensin; sadece fotoğraf değil bütün dökümanlar." #438'den sonra canlı ölçüm (30 fotoğraf, 30 ayrı belge, kurucu): okuma
43 sn, **konu haritası ~150 sn** (tek çağrı 22 bin jeton girdi, 9.500 jeton çıktı, normal işlemde ~90 sn + onarım 30 sn).
Darboğaz okuma değil haritaydı. Yeniden açmayın:

| Kural | Nerede |
|---|---|
| Tek seçimde **2+ fotoğraf** tek taranmış PDF olur: "Ders Notu Fotoğrafları (N Sayfa)", seçim sırasıyla; cihazda 1600 piksel, JPEG %82 (20 Kasım 2026'dan beri tek küçültücüden; %80 ölçümü: okunan metin 2048 pikselle aynı, ~285 KB). Yazıcı bağımlılıksız (her sayfa tek DCTDecode resim, `/CortexPage n`, üretici damgası). 45 MB'ı aşan set aralıklı adla bölünür. Tarayıcının çözemediği fotoğraf (HEIC'i çözemeyen tarayıcı) sete girmez, tek dosya gider; sete iki sayfa giremiyorsa set kurulmaz | `photo-set-pdf.ts`, `photo-set-client.ts` |
| Sunucu fotoğraf setini **çizmez**: gömülü JPEG doğrudan okumaya gider (taranmış sayfada en yavaş adım çizimdi), havuz tavandan (24) başlar. Biçim tutmazsa (başka PDF, kesik JPEG) sayfa eskisi gibi çizilir. Kredi ve fotoğraf hakkı taranmış PDF'le aynı (sayfa 5 + okuma 6 = tek fotoğrafla aynı) | `photo-set-read.ts`, `pdf-ingestion.ts` `readPdfBatch` |
| **Hızlı başlatma** (yalnız ücretli hesapta ve kurucuda; ücretsizin 5 sayfası bölünmeye değmez): 15+ fotoğrafta ilk 10 sayfa ayrı küçük parça ("Sayfa 1–10") hemen yüklenip okunur, kalanı ("Sayfa 11–N") küçültülürken arkada gider. Belgeler sihirbazda: okunmuş materyal varken "Devam et" yüklemeyi beklemez ("Hazır olanlarla devam et"). Konu haritası **yalnız harita anındaki belgelerle** (`mappedIdsRef`); kurulum yolda olanların kimliğini en çok 45 sn bekler (okumasını değil) ve `pendingDocumentIds` ile gönderir | `exam-create-wizard.tsx`, `create/route.ts` |
| Bekleyen belgeler hazırlığa bağlı tabloda (`exam_prep_pending_materials`, göç `20261031130000`, satır güvenliği açık, politika yok; hazırlık silinince CASCADE). Hazırlık sayfası şeridi yalnız bekleyen varken bağlanır (sunucu sayar): "⚡ İlk konuların hazır! Kalan sayfalar arka planda işleniyor (34/90)…" → okutur (sekme kapandıysa kaldığı yerden), hazırlığın konu adlarıyla tek harita, **materyal ekle ile aynı** `add-source` → "✓ Kalan sayfalar yoluna eklendi"; eklenen satır silinir. Okunamayan belge söylenir, "Okunamayanları kaldır". Aynı tarayıcıda iki sekme aynı anda eklemesin diye kısa kilit | `pending-materials.ts`, `pending-materials/route.ts`, `pending-materials-banner.tsx`, `prep-attach-client.ts` |
| "Hazır olanlarla başla" **her belge türü** için: PDF, Word, slayt, metin de okunurken öğrenci okunmuş olanla ilerleyebilir; kalanı aynı bekleyen yolla eklenir. Tek büyük belge bölünmez (dosyayı biz bölemeyiz); onun için kazanç hızlı okuma ve hızlı harita | aynı |
| **Konu haritası kurulumda Plus/Sigma/kurucuda hızlı işlem** (öğrenci bekliyor; 18-19 Ekim kararıyla aynı kural). Sonradan eklenen materyalin haritası (`prepId`) normal işlem. `generateJson` `fast` seçeneği, kullanım `<model>-fast` | `generate.ts`, `outline-oneshot.ts`, `pdf-learning-v2.ts`, `process/route.ts` |
| Telefon: hazırlık amacında fotoğraflar telefonda sete girer (hızlı başlatma dahil); set PDF'i 4,5 MB gövde sınırını aştığı için **imzalı yüklemeyle** depoya gider (`/api/uploads/phone/[token]/prepare` + `/complete`, masaüstüyle aynı doğrulama `completeDocumentUpload`). Ödev (sohbet) amacında görseller eskisi gibi tek tek. Eski tek dosyalı kodda set tek PDF | `phone-upload-client.tsx`, `phone-session-guard.ts`, `complete-upload.ts` |
| Sayaç: "📸 Fotoğraflar sıkıştırılıyor ve yükleniyor: 42 / 100 • Sayfalar okunuyor: 10 / 100" | `photoSetProgressLine` |

**Göç sırası:** `20261031130000_prep_pending_materials.sql` yalnız ekleme; kod onsuz da çalışır (bekleyen kaydı yazılmaz, şerit
görünmez, belge Belgelerim'de kalır) ama hızlı başlatmanın kalanı hazırlığa eklenmez — kod yayınından önce SQL ekranında
uygulanır, aynı anda `schema_migrations` satırı (`on conflict do nothing`).

Bekçi: `foto-seti-hizli-baslatma.test.ts` (pdf.js açılışı, doğrudan JPEG, bölme, göç PGlite'ta), `bekleyen-materyal-seridi.test.tsx`.

## Evrensel yükleme ve büyük tek belge (31 Ekim 2026) — her kapı aynı motorda

Ürün sahibi: "dar düşünme; bütün yükleme kapıları, bütün dosya türleri (tek dev PDF, PPTX, DOCX, HEIC, çoklu
fotoğraf), bütün uç senaryolar tek mimaride; tek büyük PDF'te de 20 sn'de başlat; harita 15 sn". Yeniden açmayın:

| Kural | Nerede |
|---|---|
| **Tek motor** (`runUploadPipeline`, React'siz) + kanca (`useUniversalDocumentUpload`): fotoğraf seti (2+ fotoğraf tek PDF, hızlı başlatmada ilk parça önce), şeritler, bir dosyanın düşmesi öbürlerini durdurmaz, "stop" (hak doldu / telefon kodu kapandı) yenisini başlatmaz. Kurulum sihirbazı, telefon sayfası, materyal ekle ve stüdyolar (tek belge kipi: fotoğraflar set, değilse ilk dosya) motoru kullanır; sohbet yeniden denemeyi ve ekran kilidini kullanır (sohbet fotoğrafı soru çözücüye gider, set olmaz). Yüzey yalnız `process`'i (okut, haritala, bağla) verir. **Belgelerim'de yükleme formu yok** (3 Ekim kararı: belge hazırlık kurulurken yüklenir) | `upload-engine.ts`, `use-universal-upload.ts` |
| **Dosya başına 3 yeniden deneme** (1, 3, 8 sn): ağ kopması, zaman aşımı, 5xx, 429. Doğrulama reddi (4xx) ve kapanan hedef (`UploadError.stop`) denenmez | `UploadError`, `uploadWithRetry` |
| **Tek küçültücü** (20 Kasım 2026): belge yüklemesi, fotoğraf seti, soru çözücü (Soru Çöz ve sohbet) ve kâğıtta çöz aynı koddan: uzun kenar 1600, JPEG %82, yön düzeltilir (`createImageBitmap` `from-image`, olmazsa `<img>`), saydamlık beyaza; çözülemeyen ya da kazandırmayan dosya olduğu gibi. Çözücü HEIC almaz: çözülebiliyorsa JPEG'e. Tuvalden JPEG üreten ikinci bir kod yazılmaz (bekçi tarar) | `src/lib/upload/compress-image.ts` (`image-compress.ts` yalnız eski yol) |
| **Sayfa tepsisi** (20 Kasım 2026): kurulumun materyal adımında ve telefondan yüklemede (hazırlık) yalnız fotoğraftan oluşan seçim ve kamerayla (`capture="environment"`) çekilen her sayfa önce tepside: küçük önizleme (320 px JPEG, adres sayfa silinince / yüklenince / kapanınca bırakılır), numara, önceye / sonraya, sil, "📷 Bir sayfa daha ekle". "Sayfaları yükle" tepsiyi sırasıyla aynı motora verir (set → tek PDF, bulanık foto sorusu, hızlı başlatma); tepside sayfa varken "Devam et" ve otomatik devam yok. PDF / Word / sunu, karışık seçim ve sürükle-bırak bugünkü gibi hemen | `photo-page-tray.tsx`, `use-photo-tray.ts`, `photo-tray.ts` |
| **Ekran uyanık** (`navigator.wakeLock`): yükleme, okuma ve hazırlık şeridinin eklemesi sürerken; sekme geri gelince kilit yeniden istenir; desteklenmiyorsa sessiz | `useScreenAwake` |
| Telefondan 4 MB'tan büyük dosya (set PDF'i ya da büyük PDF) **imzalı yüklemeyle**; küçük olan gövdeyle (eskiden 4,5 MB üstü PDF sessizce düşüyordu) | `phone-upload-client.tsx` |
| **Büyük tek PDF (24+ sayfa) hızlı başlatma — baş kopyası**: kurulumda ilk okuma adımı 12 sayfa; biter bitmez bu sayfalar (sayfa, parça, gömme) gizli bir baş kopyasına (`documents.part_of`) kopyalanır ve sihirbaza döner, öğrenci onunla haritayı kurup başlar; ana belge `after()` ile arkada okunmaya devam eder (istemciyi beklemez), sonra hazırlığa bekleyen olarak bağlanır ve **materyal ekle yoluyla** eklenir; add-source baş kopyasının sayfalarındaki konuları eklemez (`topicPastHead`, çoğunluk kuralı). Ana belge hiç değişmez: kendi tam haritası ve içeriği (sohbet, stüdyo) hep tam. Baş kopyası listelerde görünmez (Belgelerim, stüdyo/sohbet seçicileri), dosyayı ana belgeyle paylaşır (silmede depoya dokunulmaz, ana belge silinince CASCADE), hazırlıkta ana belge varken bir kez görünür. Neden kopya: kullanılan bir haritaya sonradan konu eklemek in-use korumasını ve harita kodunu derinden değiştirirdi. Fotoğraf seti parçası baş kopyası almaz (istemci zaten böldü). Göç `20261031140000_document_head.sql` (canlıda) | `document-head.ts`, `process/route.ts`, `pdf-ingestion.ts` (`firstStepPages`, `busy`), `exam-create-wizard.tsx` (`takeHead`) |
| Aynı belgeyi iki istek okurken (kira dolu) işleme zinciri 250 sn boyunca boşa dönüyordu (her turda yalnız kira sorusu). `busy` gelince zincir hemen döner, istemci 2 sn sonra yeniden sorar | `PdfIngestionResult.busy` |
| **Kısa konu haritası**: canlıda tek çağrı 9.500 jeton çıktı yazıyordu (her konuya `whyLearn`'ün kopyası `description` + 2-4 uzun madde). Şema `description` istemez, `likelyAsked` en çok 2 kısa madde, `whyLearn` ≤14 kelime, istemde `OUTLINE_BREVITY_RULE` ("konunun içeriğini yazma, öğretim derste"). Kayıtlı eski taslaklar aynen okunur | `outline-oneshot.ts` |
| **PPTX/DOCX resimleri paralel** (12 aynı anda) ve ücretli hesapta hızlı işlemle; eskiden sırayla okunuyordu (40 resimli sunu ~10 dk, 300 sn sınırını aşıp düşerdi). Ekler sayfaya belgedeki sırayla girer | `office-figures.ts`, `rag/pipeline.ts` |
| Sayfa kaydında gömme çağrıları 3 şeritte (ilk hatada öbür şeritler yeni parça yazmaz) | `pdf-ingestion.ts` `saveBatch` |
| **Okunamayan sayfanın ücreti alınmaz**: belge bitince okunamayan sayfa varsa sayfa ücretinin ayrılan kısmı iade edilir, yalnız okunan sayfa kadar kesilir (`document_pages_read_<belge>`); taranmış sayfa ücreti zaten yalnız okunandan. Sekme kapanırsa ayrılan ücret beklemede kalır (iş sürünce kesinleşir, sürmezse takılı ayırma temizliği iade eder) | `process/route.ts` `commitDocumentCredits` |

**Depolama anahtarı ASCII (31 Ekim 2026, canlı ölçümde bulundu):** Supabase Storage "ğ, ı, ş, ü, –" taşıyan anahtarı
"Invalid key" ile reddediyor (doğrudan denendi). Yol dosya adından kurulduğu için adında Türkçe harf olan **her** dosya
imzalı yüklemenin son adımında düşüyor, belge "boyutu doğrulanamadı" ile siliniyordu: canlıda son 400 belgenin hiçbirinin
yolunda Türkçe harf yoktu. `safeDocumentName` yolu ASCII'ye çevirir (Türkçe harf karşılığıyla, tire, geri kalan "_");
öğrencinin gördüğü ad (`file_name`) aynen kalır.

Bekçi: `evrensel-yukleme.test.tsx` (yeniden deneme, motor, ekran kilidi, baş kopyası, kısa harita, Office paralel, ücret, kapılar, depo anahtarı), `foto-kucultme-sayfa-tepsisi.test.tsx`, e2e `foto-tepsisi.spec.ts`.

**Harita hızı (31 Ekim 2026, canlı ölçüm + aynı belgelerle yerel teşhis).** #440'tan sonra canlıda 65 sayfalık metin
PDF'inin haritası ~110 sn (43 sn taslak + 66 sn **tam onarım**), 30 fotoğrafınki ~60 sn (taslak + **yama**) sürdü. İkinci
çağrı her seferinde açılıyordu; kısa şema tek başına yetmedi. Düzeltmeden sonra aynı belgeler: **18 sn** ve **16 sn**, tek
çağrı. Yeniden açmayın:

| Kusur | Kural | Nerede |
|---|---|---|
| Geniş konu kapısı her sayfadaki üst bilgiyi (64/65 sayfa), "SINAV İPUCU" (40) ve "AKILDA TUT" (17) kutularını "bağımsız bölüm" saydı; 9 doğru konu "böl" diye geri çevrildi | Dosyanın yarısında duran satır koşan başlık, beşte birinde **dağınık** duran satır kutu etiketidir (art arda sayfalarda süren slayt başlığı bölüm kalır); numarası geri giden numaralı satır ("8. Üriner Sistem"den sonra "1. Süzülme") liste adımıdır. Ölçü yalnız sıklık ve numara, kalıp listesi yok | `outline-oversize.ts` `nonChapterHeadings` |
| Numaralı liste cümlesi ("2. Sinaptik keseciklerdeki … salınır.") bölüm sayıldı | Noktayla biten, dört+ kelimelik numaralı satır ve oklu satır cümledir | `topic-title.ts` `looksLikeQuestionOrSentence` |
| 66 alt bölümlü belgede "her alt bölüm ayrı konu" (Paket G) 40 konu sınırında sağlanamazken her seferinde tam onarım açtı | Alt bölüm kuralı yalnız ölçülen başlıklar sınıra sığıyor ve haritada yer varken istenir; öteki sebepler aynen | `outline-oneshot.ts` `outlineSplitNeeds` |
| Kapsam haritadan **sonra** ölçülüp yutulan her başlık ikinci çağrı açıyordu | İlk istemde belgenin kendi başlıkları (`skeletonPromptBlock`, en çok 70): sınıra sığarsa her biri ayrı konu, sığmazsa komşular **kısa ve doğal** adla birleşir (en çok 8 kelime, noktalı virgül yok — uç uca eklenen adlar 120 karakterde kesiliyordu). Kapsam ölçüsü değişmedi; büyük kitabın parçalarına liste gitmez | `outline-skeleton.ts`, `outline-oneshot.ts` |
| Taslak varsayılan düşünmeyle yazılıyordu (9.488 çıktı jetonunun çoğu düşünme) | Öğrenci kurulumda beklerken (`urgent`: kurs isteği, `prepId` yok; her hesap) harita çağrıları `reasoning_effort: "low"`; sonradan eklenen materyal varsayılan. `generateJson` `reasoningEffort` yalnız akıl yürüten modele gider | `generate.ts`, `pdf-learning-v2.ts`, `process/route.ts` |

Canlıda okuma (aynı gün): 30 fotoğraf seçimden 20,5 sn sonra "Hazır olanlarla devam et"; 65 sayfalık metin PDF'inin ilk 12
sayfası 17 sn, tamamı 35 sn. #442 yayında: 12 sayfalık baş kopyasının haritası tek çağrı, 1.566 çıktı jetonu, ~9 sn.

**"Materyal ekle" 27 Eylül'den beri hiç çalışmıyordu (31 Ekim 2026, aynı canlı ölçümde bulundu).** Hızlı başlatmanın kalan
sayfaları eklenirken `add-source` 91 sn sonra 500 döndü, öğrenci "Dosyalar hazırlığa eklenemedi" gördü. Sebep: rota
`loadScheduleTopics`'i kullanıcı kimliği olmadan çağırıyordu; kimlik varsayılanı boştu ve belge sorgusu #134'ten beri
kullanıcıya göre süzülüyor → boş kimlik hiçbir belge bulamayıp `documents_unavailable` fırlatıyordu. Birim testleri bu
fonksiyonu sahteyle değiştirdiği için görmedi. Kimlik artık **zorunlu parametre** (tip denetimi yakalar); öğretmen analizi
arkada (`after()`) sürer, ekleme onu beklemez (65 sayfanın analizi 90 sn'ydi; ilk ders analizi zaten bekler); rota `maxDuration = 300`. Aynı belgeyle
yerel kuru koşu: ana belgenin 38 konusundan baş kopyasının sayfalarındakiler hariç 27'si eklenir, 1'i birleşir.
Aynı turda: konu listesi hazırlık adını bekliyor; 413 jetonluk ad çağrısı varsayılan düşünmeyle 11 sn sürdü (harita 11 sn'de
bitmişti). Ad çağrısı düşük düşünmeyle, Plus/Sigma/kurucuda hızlı işlemle (`prep-title-run.ts`).
Bekçi: `harita-hizi.test.ts` (örnekler tarih, iktisat, elektrik; "kalan sayfalar ve materyal ekle").

### İlk izlenim (31 Ekim 2026, ikinci tur) — belge yükleme ve kurulum bekletmez

Ürün sahibi: "1 saniye bile gereksiz bekleyen, ne yapacağını anlamayan ya da dosyası reddedilen kullanıcı rakibe gider."
Yeniden açmayın:

| Kusur | Kural | Nerede |
|---|---|---|
| Kalan sayfaların (ve "Materyal ekle"nin, stüdyo/sohbet belgesinin) haritası normal işlem + varsayılan düşünmeyle 40-90 sn | Belge işleme ucundaki her harita öğrenciyi bekletiyor: düşük düşünme herkese, hızlı işlem Plus/Sigma/kurucuya (`urgent: true`) | `process/route.ts` |
| "✓ eklendi" bildirimi hiç görünmüyordu: ekleme bitince sayfa yenileniyor, bekleyen 0 olunca şerit kaldırılıyordu | Şerit her zaman bağlı (`initialPending` 0 ise istek atmaz, çizmez); bitince "✓ Kalan tüm sayfalar ve X yeni konu çalışma yoluna eklendi!" 10 sn görünür, yol `router.refresh()` ile canlı güncellenir | `pending-materials-banner.tsx`, `exam-prep-home.tsx`, `pending-materials-copy.ts` |
| Taranmış belgenin 40. sayfasından sonrası doğrudan gpt-4.1'e gidiyordu ("tek hızlı model" sanılmış; luna'dan yavaş ve jeton başına 20 kat pahalı): 65 sayfada 25 sayfa | Sayfa sınırı yok; her sayfa önce luna, gpt-4.1 yalnız luna okuyamazsa | `extract-image-text.ts` |
| `gpt-4.1-fast` fiyat satırı yoktu, maliyet sayfası saymıyordu | Göç `20261031150000` (gpt-4.1-fast, gpt-4.1-mini-fast); "-fast" satırı yoksa normalin iki katı sayılır | `model-price.ts`, `/admin/maliyetler` |
| Büyük sunu/Word'de bütün gömülü resimler beklerken okunuyordu | 13+ resimde ilk 12 slaytın ve yazısı az (<200 kr) slaytların resimleri beklerken; yazılı geç slaytların resimleri belge kaydedildikten sonra `after()` ile okunur, sayfanın sonuna eklenir, o sayfanın parçaları ve gömmeleri yenilenir (`clean_text` silinir). Kotası baştan alınır, ücreti okunduğu kadar ayrı anahtarla (`document_scan_late_<belge>`) | `office-head-start.ts`, `rag/pipeline.ts` |
| Bozuk PDF'te öğrenci pdf.js'in İngilizce iletisini görüyordu ("Invalid PDF structure."); ön kontrol şifreli/bozuk PDF'te 500'e düşüyordu; bozuk Word/sunu listede genel "işlenemedi" | `pdfOpenFailure` → `corrupt_pdf` / `encrypted_pdf`, Türkçe ileti ve eylem; ön kontrol 422; yalnız ASCII serbest metin listede genel iletiye düşer; `office_unreadable` etiketi | `extract-text.ts`, `preflight/route.ts`, `error-labels.ts`, `process-user-message.ts`, `ingestion-errors.ts` |
| Sihirbazda "Hazır olanlarla devam et"e basmak gerekiyordu; harita ancak dil adımından sonra başlıyordu, dosyalar okunurken öğrenci boş ekrana bakıyordu | ~~Yeni seçilen dosyalardan ilki hazır olunca 2 sn geri sayımla kendiliğinden devam~~ **29 Kasım 2026'dan beri kendiliğinden devam yok** (5 konulu canlı test: öğrenci birden çok dosya yüklerken 5/10'a atlanıyordu); öğrenci "Devam et"e kendisi basar. Adım sırası: materyal → dil → çalışma tarzı → aşinalık → konular → odak → plan; harita dil adımına girilince arkada başlar, aşinalıktan sonra hazırsa konular açılır, değilse bekleme ekranı. Belge kümesi değişirse eski çalıştırmanın sonucu yazılmaz | `exam-create-wizard.tsx` (`runIntake({ background })`, `openTopics`), `exam-wizard-copy.ts` |

Doğrulanan (değişiklik gerekmedi): iPhone fotoğraflarında EXIF yönü istemcide korunuyor (`createImageBitmap(…, { imageOrientation: "from-image" })`);
tarayıcı HEIC çözemezse fotoğraf tek dosya gider, sunucu `heic-convert` ile JPEG'e çevirip okur. Bütün yükleme yüzeyleri
(sihirbaz, telefon, materyal ekle, stüdyo, sohbet) aynı motoru ve aynı depo yolunu (`safeDocumentName`) kullanır.
Bekçi: `ilk-izlenim.test.ts`, `bekleyen-materyal-seridi.test.tsx`, `exam-wizard-post-pdf.test.ts`.

### Pencereli işleme (31 Ekim 2026, üçüncü tur) — 5 sayfa da 1.000 sayfa da aynı yoldan

Ürün sahibi: "400, 600, 1.000 sayfalık kitap (ya da 250 fotoğraf) yüklenirse? Kalan sayfaları tek arka plan işinde
okumaya ve tek haritayla çıkarmaya kalkarsan fonksiyon zaman aşımına, harita jeton sınırına çarpar." Önceki tasarım
"ilk 12 sayfa + kalan bütün sayfalar tek seferde"ydi. Yeniden açmayın:

| Kural | Nerede |
|---|---|
| **Pencere**: baş kopyasından (1-12) sonra 40'ar sayfa; son ≤10 sayfa son pencereye katılır (pencere 40-50 sayfa). ≤50 sayfalık belge bölünmez, kendisiyle eklenir | `document-windows.ts` (`nextWindow`, `usesWindows`) |
| Her pencere okunur okunmaz **gizli kopyası** çıkar (`ensureDocumentPart`, baş kopyasının genellemesi; sayfa numaraları ana belgeninki, dosya paylaşılır), hazırlığın konu adlarıyla **küçük harita** (40 sayfa: ~12 sn, ~2.000 jeton, düşük düşünme, ücretli hesapta hızlı işlem) çıkar ve **materyal ekle yoluyla** (`attachDocumentsToPrep`) yola eklenir. Bu sırada sonraki pencere okunur. Hiçbir okuma adımı 40 sayfayı, hiçbir harita bir pencereyi aşmaz | `document-head.ts`, `pending-windows.ts`, `prep-attach.ts` |
| **Pencere işçisi** sunucuda: hazırlığın bekleyen belgelerini sırayla işler; bir çağrı en çok ~4 dk (fonksiyon 300 sn), iş bitmediyse kendini **imzalı iç istekle** sürdürür (`requestPendingAdvance`, en çok 60 halka). Aynı hazırlıkta aynı anda tek işçi (Redis kilidi; okuma ve harita kiraları ayrıca). Kurulum (`create`) ve "Materyal ekle" işçiyi hemen başlatır; öğrenci sekmeyi kapatsa da kitap yola girer | `pending-materials/advance/route.ts` |
| Kurulumun arka plan okuması ve sihirbazın yoklaması baş kopyası + iki pencerede (92. sayfa) durur (`untilPage`, `HEAD_READ_AHEAD_PAGES`); sihirbaz belgeyi "devredildi" (`windowed`) diye bırakır, hazırlığa bekleyen olarak bağlar. Okuma adımı `untilPage`'den öteye okumaz, ayırma da açmaz | `process/route.ts`, `pdf-ingestion.ts`, `exam-create-wizard.tsx` (`windowedRef`) |
| "Materyal ekle"de tek pencereyi aşan belge sayfa sayısı belli olur olmaz işçiye devredilir (`stopWhen`, bekleyen olarak yazılır, şerit olayla uyanır) | `prep-add-material.tsx`, `pending-materials` POST |
| **Şerit**: işçiyi dürter, ilerlemeyi okur ("⚡ Kitabın işleniyor · 110 / 500 sayfa yoluna eklendi"), her pencerede yolu yeniler ve "✓ 93–132. sayfalar yoluna eklendi (+6 konu)" der; 45 sn ilerleme olmazsa yeniden dürter | `pending-materials-banner.tsx`, `pendingWindowProgress` |
| **Taranmış kitap öğrenci ilerledikçe okunur**: yolda bitmemiş 12 ders varken sonraki taranmış pencere okunmaz (görüntü okuması dakikalar sürer ve haktan düşer); duraklarken sayfa ücreti ayırması bırakılır, yalnız okunan sayfa kesilir; öğrenci dersleri bitirdikçe (hazırlık sayfasına döndüğünde) sonraki pencere okunur, "Hepsini şimdi oku" beklemeden okutur. Metinli belge duraklamaz | `shouldPauseReading`, `settleDocumentHold`, `document-credits.ts` |
| Kaldığı yerden süren okuma kalan sayfalar için kendi ayırmasını açar (`document_process_<belge>_p<sayfa>`); takılı ayırma temizliği ve kesinleştirme anahtarı ayrıştırır | `document-reservation-key.ts`, `credits/service.ts`, `pdf-ingestion.ts` |
| **Tavanlar**: belge başına 1.000 sayfa tavanı kalktı (hak sınırlar). Depolamanın tek dosya tavanı Supabase ücretsiz planda **sabit 50 MB** (panelden doğrulandı; Pro'da ayarlanır): 50 MB üstü PDF tarayıcıda sayfa sınırından **bölünür** (pdf-lib, metin katmanı korunur, "Kitap (s. 1–150).pdf"), yalnız ilk parça baş kopyası alır, öbürleri bekleyen olur. Word/sunu 15 → 50 MB (bölünemez). Depolama kotası parçaları bir kez sayar (önce 50 MB'lık kitap her parça için yeniden sayılıyordu) | `pdf-split-client.ts`, `upload-engine.ts`, `upload-accept.ts` (`uploadSizeProblem`), `store-upload.ts`, `storage-quota.ts` |
| Hazırlığın "Kaynaklar" listesinde kitabın parçaları tek kaynak; ana belge bütün pencereleri eklenince bekleyen listeden çıkar, ücreti kesinleşir, Belgelerim'de "bitti" (kendi haritası Belgelerim/stüdyo isterse çıkar) | `[prepId]/page.tsx`, `finalizeDocument` |

**Devam sayfası ayrı konu değildir** (aynı gün, canlı 320 sayfalık ölçümde bulundu: her sayfa "Hücre Zarı (devam 2)" diye ayrı konu oldu, 320 sayfa → 320 konu; pencereye özgü değil, baş kopyasının haritasında da): `continuationBase` "(devam)", "(devamı)", "(devam 2)", "– devam", "(cont.)" ekini tanır; iskelet bu başlıkları ana başlığa bağlar, yazar kuralı (`OUTLINE_GRANULARITY_RULE`) aynısını söyler, doğrulama devam konusunun sayfalarını aynı ünitedeki ana konuya katar (`validateOneShotOutline`).

Açık: büyük sunu/Word'ün arkada okunan geç resimleri, işçi o pencerenin kopyasını resimler okunmadan çıkarırsa kopyada
yer almaz (kopya o anki metinle); taranmış kitapta "öğrenci bir konuya tıklayınca o sayfaları oku" yapılmadı — okuma
sıradaki pencereden, öğrencinin ilerleyişine göre sürer. Bekçi: `pencereli-isleme.test.ts` (320 ve 1.000 sayfa
benzetimi: her çağrı 300 sn altında, her harita bir pencere, sıra ve kapsam; taranmışta duraklama; tek işçi),
`pencereli-yukleme.test.ts` (pdf-lib bölme, tavanlar), `bekleyen-materyal-seridi.test.tsx`.

## Lansman zırhı (31 Ekim 2026) — 1.000 eşzamanlı öğrenci, kötüye kullanım, sessiz arızalar

Ürün sahibi "kullanıcı psikolojisi, 1.000 eşzamanlı kullanıcı, kârlılık ve suistimal" diye üç kulvar sordu; iki ajan
kodu, ben canlı veritabanını taradım. Ürün kararı gerektirmeyen her şey kodlandı (PR'da); dört göç canlıda
(`20261031160000`–`163000`, kayıt satırlarıyla). Yeniden açmayın:

| Bulgu | Kural | Nerede |
|---|---|---|
| **Veritabanı ücretsiz planın 500 MB'ının %31'iydi** (15 kullanıcı, 198 belge: 154 MB, gömmeler 85 MB); pencere kopyaları gömmeleri ikinci kez yazıyordu (722 satır) ve hiçbir ekran boyutu göstermiyordu | Parça (`part_of`) **gömme kopyalamaz**: arama ana belgenin gömmelerini parçanın sayfa aralığında kullanır, sonucu parçanın kimliğiyle döndürür; bütün belgelerde arama parçaları atlar. Metin (sayfa, parça) yine kopyalanır. Eski 722 satır `supabase/manual/20261031_part_embeddings_cleanup.sql` ile silinir (yalnız ürün sahibi). `/admin/sistem` ve günlük özet boyutu yazar (%70 uyarı, %85 kritik; Pro'da `SUPABASE_DB_LIMIT_MB`) | `match_document_chunks` (göç `160000`), `document-head.ts`, `ops-gauges.ts` (`database_size_report`, göç `161000`) |
| Okul ya da yurt ağında herkes aynı IP: düello IP başına dakikada 10'du (50 kişilik sınıf düellosunda ~40 kişi 429), telefon yüklemesi IP başına 60/120 (bilgisayar laboratuvarı) | Düello: oturumlu öğrenci **kendi sayacıyla** (10/dk), misafir IP'den 60/dk (`duelLimit`). Telefon yüklemesi bağlantının **koduyla** sayılır, IP'de yalnız 1.200/dk tavan (`phoneUploadLimit`). `guestLimit`'in `subject` seçeneği sayacı IP'den ayırır | `guards.ts`, `duels/[code]/run|bot`, `uploads/phone/[token]/*` |
| Çıkış **bütün cihazlardan** çıkarıyordu (supabase-js varsayılanı `global`) | Çıkış ucu `scope: "local"`; hesap silmede bütün oturumlar kapanır | `api/auth/signout/route.ts` |
| OpenAI kredisi bitince (429 `insufficient_quota`) her üretim düşüyor, kurucu ancak öğrenciden öğreniyordu; kod bunu geçici sayıp boşuna yeniden deniyordu; `Retry-After` okunmuyordu | Bütün istemciler `openaiClient` fabrikasından (kaynak bekçisi: `new OpenAI(` yalnız orada). 429 gövdesinde kota bitti görülünce `/admin/sistem` uyarır ve kurucuya **saatte en çok bir** e-posta gider. Kota bitti geçici değildir (yeniden denenmez, OCR da beklemez); geçici 429'da `retry-after(-ms)` dinlenir (en çok 20 sn). Günlük özet OpenAI giderini yazar, `ADMIN_AI_DAILY_ALERT_USD` (20 $) aşılınca "Dikkat" | `openai-client.ts`, `provider-quota.ts`, `transient-retry.ts`, `ai_usage_totals` (göç `161000`) |
| Tek Gmail kutusu (nokta, "+etiket", googlemail) sınırsız hesap ve hesap başına 90 kredilik davet hediyesi demekti; `normalizeEmail` yalnız testlerdeydi | Kayıttan önce aynı kutunun başka yazımı varsa uyarı (`checkSignupEmail`; düşerse kayıt sürer). Davet hediyesi kutunun **ilk** hesabına; davetli davet edenin kutusuysa yok. Kayıt engellenmez (`auth.users` tetiği yok: Google'ın yazımı farklı olabilir, öğrenci dışarıda kalırdı); ücretsiz sayaçlar hesap başına kalır | `normalize_email`, `email_alias_taken`, `grant_referral_gift` (göç `162000`), `kayit/email-check.ts` |
| Davet kodu, e-posta onayı başka tarayıcıda açılınca kayboluyordu (yalnız tarayıcıdaki yükteydi) | Kod hesaba da yazılır (`referral_code`); tamamlamada ya da kurulumda (`applySignupReferral`) bağlanır | `signup-wizard.tsx`, `kayit/actions.ts`, `onboarding/page.tsx` |
| Kayıtta Google düğmesi formun altında ikincildi (girişte en üstte) | Onay kutusu → beyaz "Google ile tek dokunuşla devam et" → "ya da e-postanla" formu. Google'la kayıt şifre ve doğrulama e-postası beklemez (Supabase e-posta sınırına da takılmaz) | `signup-wizard.tsx` |
| Düello yalnız "Bağlantıyı kopyala"; misafirin kayıt bağlantısı davetsizdi | "WhatsApp'ta gönder" (girişte çağrı, sonuçta "6/7 yaptım, geçebilir misin?"); misafirin kayıt bağlantısı düelloyu kuranın davet koduyla. Davet kartında da WhatsApp | `duel-share.ts`, `duel-play.tsx`, `referral-reward-card.tsx` |
| Hatırlatma: tarihsiz hazırlık hiç hatırlatılmıyordu; birkaç yüz kullanıcıda sessizce kırılacaktı (tek sorgu 1.000 satır, `.in()` ile yüzlerce kimlik URL'de, düğümler satır satır, e-postalar sırayla — 300 sn'yi aşar) | 100'erli sayfa, sayılar SQL'den (`reminder_*`, göç `163000`; yoksa eski sorgular), tarihsiz hazırlık son 21 günde kurulmuş/çalışılmışsa, e-posta 4 eşzamanlı ve 200 sn içinde (kalanlar uygulama içi bildirimi alır) | `reminder-facts.ts`, `cron/study-reminders` |

**Ürün sahibinde kalanlar (kod değil):** Supabase Pro (500 MB, yedek, tek dosya 50 MB), ~~Vercel Pro~~ (Kasım 2026'da geçildi), OpenAI kullanım katmanı ve aylık bütçe, Supabase kimlik ayarları (e-posta gönderimi saatte 30 / Gmail SMTP →
Resend gibi işlem e-postası sağlayıcısı; kayıt+giriş 5 dakikada IP başına 30; captcha; sızdırılmış şifre koruması) —
güvenlik ayarlarını değiştirmek bize yasak. Ürün kararı bekleyenler (kodlanmadı): ücretsiz katmanda "ilk doz", 2 cihaz
sınırı, e-posta onayı politikası, kayıt sihirbazının 5 kişiselleştirme adımı.

Bekçi: `lansman-zirhi.test.ts`, `lansman-parca-arama.test.ts` (göçü PGlite'ta; pgvector yerine float8[] alanı),
`lansman-eposta-ve-hatirlatma.test.ts` (göçleri PGlite'ta).

## Paket J1 (31 Ekim 2026) — ürün sahibinin dört kararı + ödeme, oturum, mobil korumaları

Ürün sahibi dört kararın dördünü de onayladı ve 14 maddeyi üç sıralı PR'da istedi (J1 → J2 → J3). J1 göçleri canlıda
(`20261031170000`, `180000`). Yeniden açmayın:

| Madde | Kural | Nerede |
|---|---|---|
| **1. Hemen gir, içeride onayla** | E-posta + şifre kaydı sunucuda açılır (yönetici ucu, `email_confirm: true`, `app_metadata.email_unverified = true`); öğrenci şifresiyle hemen girer, doğrulama ekranı yok. Doğrulama bağlantısı **bizim posta hattımızdan** (Supabase'in saatte 30 sınırına takılmaz), imzalı, 7 gün; içeride mavi şerit "📩 … e-postanı doğrula (Tekrar gönder)" (saatte 3). SQL `account_verified` bayrağı görür: **davet hediyesi yalnız doğrulanınca**. Kapı sunucuda: zayıf şifre, tek kullanımlık adres (tablo + yedek liste), aynı Gmail kutusu (409), IP başına 10 dk'da 30 / günde 200. Uç 5xx dönerse istemci eski yola (Supabase kaydı + doğrulama ekranı) düşer. **Supabase "Confirm email" ayarı açık kalır** (güvenlik ayarı; kapatılsaydı her hesap "doğrulanmış" sayılırdı). Doğrulanmamış hesaba Google ile girilince bayrak kalkar ve şifre rastgele değişir (başkasının adresiyle açılmış hesabın şifresi ölür) | `api/auth/signup`, `email-verification.ts`, `api/auth/eposta-dogrula(+/gonder)`, `email-verify-banner.tsx`, `auth/callback`, göç `180000` |
| **2. Kayıt 3 adım** | Sınıf + hedef sınav tek ekranda → anlatım tarzı → hesap (Google üstte). Odak ders ve avatar adımı kalktı (avatar varsayılan, profilden değişir) | `STUDENT_SIGNUP_STEPS`, `signup-wizard.tsx` |
| **3. İlk doz bedava** | Ücretsiz hesapta ilk hazırlığın **1. konusu** (`exam_prep_topics` ilk sıra) tam açık: ders, test, D/Y, kartlar, tekrar. Öbür konular ve hazırlık geneli final adımları 402 `free_topic_limit` + kazanımlı ekran ("🚀 1. Konuyu Başarıyla Tamamladın!" ya da "🔒 Kalan konular Plus'ta"); önceden yazım kilitli konuya harcanmaz; daha önce açılmış adım açılmaya devam eder. Haftalık 3 ders sayacı 1. konunun içinde geçerli. Belge ve fotoğraf/taranmış sayfa sınırı **5 → 25** (parça kopyaları bir kez sayılır). `FREE_TIER_SENTENCE` ve pazarlama metinleri buna göre | `free-topic-gate.ts`, `node/start.ts`, `exam-node/gates.ts`, `upgrade-sheet.tsx`, `free-tier-copy.ts`, `entitlements.ts` |
| **4. En fazla 2 cihaz** | Oturum kimliği (JWT `session_id`) `user_device_sessions`'ta; 3. cihaz girince en eski düşer (`auth.sessions` satırı silinir, yenileme jetonu ölür); düşen cihaz `/giris?oturum=baska-cihaz` notunu görür. Denetim imzalı çerezle 5 dk'da bir, hata olursa geçirir; kurucu muaf; çıkış yapılmış oturum sayılmaz | göç `170000` (`touch_device_session`), `device-sessions.ts`, `supabase/middleware.ts` |
| **5. Ödeme bekleme ekranı** | `/odeme/basarili` 20 sn boyunca 1,5 sn'de bir sorar ("🎉 Ödemen alındı, Plus paketin tanımlanıyor…"); asıl kanıt son 2 saatteki ödeme satırının `paid` olması (yalnız Plus bayrağı yenileyen öğrenciyi erken "hazır" sayardı); konfeti ve `/ogretmen`; 20 sn'de sakin "banka onayı biraz uzadı" + Tekrar kontrol et; "başarısız" asla denmez | `payment-activation.tsx`, `activation.ts`, `GET /api/payments/status` |
| **6. Deneme koruması + mobil** | Yazılı deneme: cevap, bayrak, soru ve süre tarayıcıda (`cp:exam-draft:<id>`) ve sunucuda (`__meta`), yenilenince aynı soruda ve aynı saniyede; konu testi Paket I taslağıyla; `beforeunload` yalnız çözülürken. `100dvh` (+`100vh` yedeği) sohbet/sözlü/deneme; görünüm alanı `interactiveWidget: "resizes-content"` (Android klavyesi düğmeleri örtmesin). Instagram/Facebook/TikTok/WhatsApp tarayıcısında üstte "🌐 … Tarayıcıda Aç" şeridi | `exam-draft.ts`, `exam-runner.tsx`, `in-app-browser-banner.tsx`, `layout.tsx` |

Bekçi: `paket-j1-kayit-ucretsiz.test.ts`, `paket-j1-cihaz.test.ts`, `paket-j1-odeme-bekleme.test.tsx`, `paket-j1-deneme-koruma.test.tsx`.

## Paket J2 (31 Ekim 2026) — büyük belge, sınav gecesi koruması, çift sekme, soruda hata bildir

J1'in ardından ikinci sıralı PR. Göçler canlıda (`20261031190000`, `191000`). Yeniden açmayın:

| Madde | Kural | Nerede |
|---|---|---|
| **7. 15 sayfadan büyük belge** | Hızlı başlatma (baş kopyası: ilk 12 sayfa hemen, kalanı 40-50 sayfalık pencerelerle) **16 sayfadan** itibaren (önce 24). 16-23 sayfalık not da beklemeden başlar | `FAST_START_MIN_PAGES`, `document-windows.ts` |
| **8. Yedek model** | Metin uçlarında (chat/completions, responses) asıl model 429 (hız sınırı), 500, 502, 503, 504 ya da ağ kopmasıyla düşerse aynı istek **bir kez** `OPENAI_FAILOVER_MODEL` (varsayılan gpt-4.1) ile yinelenir; akıl yürütme alanları çıkarılır. Kota bitti 429'u geçmez (aynı hesap; kurucuya uyarı). SDK zaman aşımıyla kesilen istek geçmez. Kapatma `OPENAI_FAILOVER=off`; günlük `openai_failover`. Kullanım kaydı çağıranın modeliyle yazılır (geçişte maliyet sayfası yanılabilir). **Yarım JSON** (jeton sınırı, kopma) son aday olarak onarılır: yalnız sona dokunur, ortayı tahmin etmez; onarılmış nesne yine şemadan geçer | `openai-client.ts` (`failoverInit`), `json-repair.ts`, `parseModelJson` |
| **9. Çift sekme** | Veritabanı bir adım için tek "hazırlanıyor" kaydına izin verir (kısmi tekil dizin). İkinci sekme `23505` alınca öbür kayıt tazeyse 409 `shared: true` (istemci "hazırlanıyor"da 3 sn'de bir, en çok 3 dk sorar ve `twin: true` gönderir; öbür sekme bitince **aynı kaydı** açar), bayatsa öbür kayıt "failed" olur. Kredi anahtarı kaydın yuvasından (`exam_node_slot_<öğrenci>_<adım>_<kayıt>`); istek kimliği girmez. Normal açılışta ek sorgu yok. Hazırlığın podcast'i ve video ders kendi uçlarından: `shareInFlight` (Redis kilidi; öğrenci + hazırlık + konu + seçim) tek üretim, ikinci istek bekler ve sonucu okur (podcast önbellekten, video son kayıttan) | göç `190000`, `reserve.ts`, `start.ts`, `attempt-lifecycle.ts`, `inflight-share.ts` |
| **10. Soruda hata bildir** | Yoldaki testte (açıklama açılınca) ve yazılı deneme incelemesinde "🚩 Soruda hata bildir": neden + isteğe bağlı not. Soru **sunucudaki kayıttan** okunur; tek luna çağrısı (orta düşünme) soruyu kendisi çözer, yalnız kesin hatayı kabul eder. Anahtar kesinse ve şıklardan birebir seçildiyse **düzeltilir**, değilse soru **geçersiz** sayılır; ikisinde de soru o öğrenciye **tam puan** (`voided`), kanıt yazmaz, tekrar listesi "expired", defter düzeltilir ya da "mastered" (satır silinmez); bitmiş test/denemenin puanı yeniden hesaplanır. Ödül **günde 3 bildirim** için (SQL, yarışsız): +15 hediye kredi (`credit_gift`, anahtar `question-report:<id>`) ve +20 yıldız (`prep`, `report:<id>`); metin ürün sahibinin isteğiyle kredi sayısını yazar (kredi sayısı gösterilmez kuralının bilinçli istisnası). Aynı soru aynı öğrenciden bir kez; saatte 10, günde 30 bildirim; test yazılırken bildirim alınmaz | göç `191000` (`question_reports`, `claim_question_report_reward`), `question-report/*`, `api/learning/question-report`, `question-report-button.tsx` |

Bekçi: `paket-j2.test.ts` (pencere, onarım, yedek model, tekil dizin ve ödül tavanı PGlite'ta), `paket-j2-bildir.test.tsx`.

## Paket J3 (31 Ekim 2026) — sınav kazandıran araçlar ve sınıf paylaşımı

J1 ve J2'nin ardından üçüncü sıralı PR (14 maddenin 11-14'ü). Göç yok. Yeniden açmayın:

| Madde | Kural | Nerede |
|---|---|---|
| **11a. Çıkmış sorulardan İkiz Sınav** | Belgelerde numaralı soru kökü (şıklı ya da "açıklayınız / hesaplayınız" kalıplı) **en az 4** tanesi varsa yazılı deneme kurulumunda "🎯 Çıkmış Sorulara Göre İkiz Sınav" seçeneği. Modelsiz: kod soruları tanır, konulara sözcük köküyle eşler; soruların yarısından azı bir konuya bağlanırsa dağılım uydurulmaz. Konu payı yalnız kayıtta/belgede ağırlığı olmayan konulara (`applyPastWeights`); kurulum önizlemesi ve üretim aynı işlevi okur (Paket A: gösterilen dağılım teslim edilir). Yazara konu başına en çok 3 örnek kök gider ("KOPYALAMA, aynı soruyu sorma"); seçenek iş kaydına (`spec.twin`) ve kâğıt anahtarına girer (eski anahtarlar değişmez); kâğıdın adı "… · 🎯 Çıkmış Sorulara Göre İkiz Sınav" | `past-questions.ts`, `mock-exam/create.ts` (`loadPastQuestions`, `blueprint.pastStyle`), `mock-exam-durable.ts`, `fallback-exam.ts`, `kurulum/page.tsx`, `mock-exam-setup.tsx` |
| **11b. Puan getiren terimler** | Açık uçlu deneme sorusunun incelemesinde "🎯 Sınavda Hocanın Puan Verdiği Anahtar Terimler & Birimler" şeridi (en çok 4). Modelsiz, yalnız sorunun ölçütlerinden ve örnek cevaptan; her ölçüt bir puan, her ölçütten o puanı getiren en güvenilir parça (örnek cevapta da geçmeli): işlem zinciri ("500 TL − 35 TL = 465 TL"), formül ("IA = IB > i"), oran ("1 AA : 2 Aa : 1 aa"), sayı + birim (soruda verilen sayı değil; tek harfli birim yalnız hesap sonucunda), kısaltma ("VSD, ASD, PDA"), koyu terim, iki sözcüklü teknik terim ("aort koarktasyonu"; fiil, niteleyici ve durum ekli sözcük değil, ilki soruda yok). **31 Ekim canlı denemesi:** ilk sürüm ölçütle cevabın en uzun ortak dizisini alıp "ayrılır ve her gamet", genetikte "3 A" (amper) gösterdi; 11 gerçek soru `tests/fixtures/key-terms-live-31-ekim.json` bekçide. Güvenilir parça yoksa şerit yok; kod terim uydurmaz | `mock-exam/key-terms.ts`, `incele/page.tsx`, `exam-question-review-client.tsx` |
| **12a. İkiz soru** | Yoldaki testte yanlış cevabın açıklamasının altında "🔥 Anladığını Kanıtla: Şimdi İkiz Soruyu Çöz (+5 ⭐)": aynı kavram, aynı kalıp, sayıları/öncülleri değişmiş tek soru (luna, düşük düşünme; kredi düşmez, kullanım `CONTENT_PREFETCH`). Soru sunucudaki kayıttan okunur; kod şık sayısını, tek doğruyu, aynı/eşdeğer şıkkı, hesapla çelişen anahtarı ve ana sorunun aynısını denetler, geçmezse bir kez daha ister. **Anahtar tarayıcıya gitmez**: soruyla birlikte AES-GCM belirteçte (6 saat), cevap sunucuda notlanır; belirteç başına tek cevap (Redis), yıldız `twin:<deneme>:<soru>` ile soru başına bir kez. Saatte 20 Model şıklara "A) …" yazarsa harf düşer (31 Ekim canlı denemesi) | `twin-question*.ts`, `api/learning/twin-question`, `twin-question-card.tsx` |
| **12b. İki şık arasında kaldım** | Cevap kilitlenmeden önce şıkların altında "🤔 İki şık arasında kaldım" çipi: iki şık seçilince iki kavram arasındaki farkı hatırlatan **tek cümle**, hangisinin doğru olduğu söylenmez (kod "doğru cevap", "cevabı", yalnız doğru şıkkı anan cümleyi geri çevirir; yerine sabit yönlendirme). Soru **ipuçlu** sayılır (`markHint`: bağımsız başarı değil). Saatte 30 | `api/learning/two-option-hint`, `two-option-hint.tsx`, `exam-quiz-play.tsx` |
| **13a. Akıllı hoca uyarısı** | Notta evrensel formül açıkça yanlış yazılmışsa ("E = mc³", "F = m/a", "(a+b)² = a² + b²") dersin ilk ekranında sarı kutu: "⚠️ Notunda Dikkat Çeken Nokta: Notunda «X» geçiyor ancak standart kural «Y»'dir, yazım hatası olabilir." Model çağrısı yok; katalog yalnız evrensel matematik/fizik/kimya formülü (Einstein, Pisagor, Newton, ideal gaz, Ohm, dalga, trig temel özdeşlik, diskriminant, iki kare, yoğunluk, kinetik enerji). **Kaynak sayı önceliğinin (`SOURCE_NUMBER_PRIORITY`) bilinçli, katalogla sınırlı istisnası** (ürün sahibinin kararı, 31 Ekim 2026): eşik, aralık, sınıflandırma, tıbbi değer, tarih, hukuk kuralı katalogda yok, eklenmez. Bir taraf birebir, öbürü aynı değişkenlerle tek karakter / ters kesir / bilinen klasik hatayla ayrılmalı; yarım ifade (alt satıra düşen üs), "yanlış/hata/değil/tuzak" geçen satır, soru, şık ve "denklemini çözünüz" işaretlenmez; en çok 3. Uyarı ders metni değil, gövdenin `noteWarnings` alanı; yazara ve hafif doğrulayıcıya yalnız "standart kuralla anlat, anahtarı nota çevirme" satırı gider, yanlış formül kilit bilgi sayılmaz. Uyarı yoksa hiçbir istem ve gövde değişmez | `formula-typos.ts`, `node/lesson.ts`, `teacher-lesson.ts` (`noteWarningsPromptLine`, `lessonFacts`), `lesson-sanity.ts`, `exam-lesson-steps.tsx` (`NoteWarnings`) |
| **13b. Bulanık / karanlık fotoğraf** | Yüklemeden önce cihazda, 512 piksellik görüntüde parlaklık, kontrast ve netlik (Laplace varyansı + en güçlü kenarlar); yalnız **açıkça** okunamayan işaretlenir (soluk ama keskin kurşun kalem geçer). 4 şerit, 1,8 sn bütçe, en çok 40 fotoğraf; çözülemeyen (HEIC) ve bütçeyi aşan uyarısız gider. Soru: "🔍 Bu fotoğraf çok bulanık/karanlık görünüyor, sayılar yanlış okunabilir — daha net çekmek ister misin?" (birden çoksa "Bu N fotoğraf"); "Yeniden çek" yalnız işaretlileri bu seçimden çıkarır, "Yine de kullan" olduğu gibi yükler — yükleme engellenmez. Soruyu çizen yüzey açar: kurulum, telefon, materyal ekle (`{ photoQuality: true }`); stüdyo ve sohbet sormaz | `photo-quality.ts`, `upload-engine.ts` (`screenPhotoQuality`), `use-universal-upload.ts`, `photo-quality-prompt.tsx` |
| **⚡ Sınav sabahı kâğıdı** | `/deneme-sinavlari/[prepId]/sinav-sabahi`, **model çağrısı yok, kredi yok**: kayıtlı derslerin (`readLessonV3`) formül, adım, "Sınav ipucu / Akılda tut / Ezber kodu / Dikkat" notları, sınav tuzağı, hafıza çivisi ve "sık yapılan hata"sı, öğretmen analizinin "Sınavda sorulur" maddeleri; üstte "En çok yanıldığın noktalar" (aktif tekrar yanlışları, bu hazırlığın konularına düşen defter satırları, **yalnız açık** yanılgılar) ve en zayıf konular (`rankFinalStepTopics`). Konular yolun sırasıyla, tekrar atılır, konu başına 2-6, toplam 36, kırpma yarım `$`/`**` bırakmaz; genel bilgi kutusu girmez. "Yazdır / PDF olarak kaydet" = `window.print()`; baskı kuralları **yalnız `.cp-cram-sheet` varken** (`body:has(...)`; CSS hazırlık sayfasında da yükleniyor, kapsamsız kural başka sayfayı boş bastırırdı) | `cram-sheet.ts` (saf), `cram-sheet-load.ts`, `sinav-sabahi/page.tsx`, `cram-sheet.css` |
| **📲 Sınıf grubuyla paylaş** | Okul ağı katılımıyla aynı fork modeli (başlık, tür, tarih, hedef, sınav saati/yeri, konu başlıkları sırasıyla; ilerleme, cevap, puan, belge kopyalanmaz), erişim aynı okul yerine **imzalı bağlantı** (`APP_SECRET` HMAC, 30 gün, saate yuvarlı; davet edenin kimliği bağlantıda yok). Bağlantı hazırlık sayfasında **sunucuda** imzalanır, `appOrigin()` ile mutlak; WhatsApp + kopyala. `/hazirlik-davet/[token]` herkese açık: misafir `/kayit?ref=<davet edenin kodu>&next=…`, sahibi kendi hazırlığına, ikinci katılım eski kopyaya; ücretsiz tek hazırlık kapısı; davet edene `prep_joined` +50 (okul katılımıyla aynı anahtar) | `prep-invite.ts`, `prep-share.ts`, `prep-invite-store.ts`, `api/learning/exam-prep/invite/join`, `hazirlik-davet/[token]/page.tsx` |
| **🎓 Sınav sonrası kartı** | Sınav günü (İstanbul) geçince "Sınavın nasıl geçti? Notunu yaz" (0-100); "Notum henüz açıklanmadı" 3 gün erteler. Not **göçsüz** `learning_preferences.examResult` (`parseLearningPreferences` korur; ayar kaydı silmez), başlangıç kayıt anında donar: önce seviye tespiti, yoksa yolda ilk puanlı adım (`ADAPTIVE_KINDS`, ≥3 soru), yoksa yalnız not. "🎓 Başlangıç: %42 → Sınav Notu: 88 (+46 Puan Artış!)"; eşitte "korudun", düşüşte eksi ve "Artış" yazılmaz, paylaşım önerilmez. Paylaşım tanıtım sayfasının mutlak adresiyle | `exam-result.ts` (saf), `exam-result-load.ts`, `api/learning/exam-prep/exam-result`, `exam-result-card.tsx` |

Bekçi: `paket-j3-ikiz.test.tsx`, `paket-j3-uyari-foto.test.tsx`, `paket-j3-sabah-paylas.test.tsx`.

## Yol etkinliği hattının düzeni (30 Ekim 2026) — etkinlik başına modül, tek yaşam döngüsü

Ürün sahibi: "yamalayarak değil; bir yeri yapıyoruz öbür yer bozuluyor". Rota (`exam-prep/node/route.ts`, 4.833 satır)
ve oturum ekranı (`exam-node-session.tsx`, 2.901 satır) her paketin yamasını taşıyordu. Davranış değiştirmeden bölündü:
rota 46, ekran 53 satır. **Kurallar bundan sonra modülde durur; ana dosyaya geri yazmayın.**

| Yer | Ne | Dosya |
|---|---|---|
| Rota | Yalnız `POST` (imzalı önceden yazım isteği `after` ile) + `maxDuration = 300` | `route.ts` |
| Ortak kabuk | Gövde, hazırlık ve düğüm okuma, kilit, `choose`, konu, seçimler; dönen bağlam her eyleme | `node/context.ts` |
| Yönlendirici | Eyleme göre tek modül (`switch`); yeni eylem = yeni `case` + yeni modül | `node/handler.ts` |
| Eylemler | warm, review, grade-check, progress, resume, save | `node/actions/*.ts` |
| Bitirme | Notlandırma → yol → RPC → yanılgı → iz → defter → tekrar → yıldız; sahiplik ve saklı sonuç ayrı | `node/complete.ts`, `node/completion.ts` |
| Açılış | Sıra `start.ts`'te; aşamalar: yerel oturum → tekrarla/incele → süren ders → hazır içerik → kaynak → kayıt+kredi → üretim | `node/start.ts`, `local-session`, `replay`, `lesson-adopt`, `prefetched`, `source`, `reserve`, `generation` |
| Türün üretimi | `generateNodePayload` türe göre motora | `node/generate.ts` → `lesson`, `quiz`, `cards`, `true-false`, `podcast`, `oral` |
| Ortak | kredi kodu, hata sınıfı, `after` sarmalayıcıları; öğrenciye giden gövde; puan | `node/shared.ts`, `payload.ts`, `score.ts` |
| Ekran | Yaşam döngüsü tek kancada; her tür kendi çizim bileşeninde, eski kardeş sırasıyla | `exam-node/use-node-lifecycle.ts`, `exam-node/*.tsx` |

**Bir etkinliğe dokunurken:** ders → `node/lesson.ts`, `lesson-adopt.ts`, `actions/grade-check.ts`, `exam-node/lesson.tsx`;
test → `node/quiz.ts`, `exam-node/quiz.tsx`; kartlar → `node/cards.ts`, `exam-node/cards.tsx`; doğru/yanlış →
`node/true-false.ts`, `exam-node/true-false.tsx`; podcast → `node/podcast.ts`, `exam-node/podcast.tsx`; sözlü →
`node/oral.ts` (+ hakem `complete.ts`'te), `exam-node/oral.tsx`; odaklı pratik / son kontrol / hazır olma / boşluk →
`node/local-session.ts`, `exam-node/local-session.tsx`; yazılı deneme → `node/written-review.ts`, `actions/review.ts`.

| Kural | Neden |
|---|---|
| Aşama, kayıt kimlikleri, cevap kuyruğu ve **bütün istekler** kancada; çizim bileşeni durum tutmaz, istek atmaz | Açılış etkisi `router.refresh()` sonrası yeniden koşup "Tekrar incele"yi başa sarıyordu: açılışın tek yeri olsun (`openedForRef`, düğüm başına bir kez) |
| Açılış aşaması erken yanıt için `Response`, yoksa ürettiği değerleri döndürür; sıralayıcı aynı yerel değişkenlere yazar | Aşamalar arası değer akışı tek yerde okunur; bir aşama öbürünün yerelini değiştiremez |
| Rota dosyası yalnız `POST`, `maxDuration` dışa aktarır; `NODE_MAX_DURATION_SECONDS` aynı 300 | Next.js başka adı reddeder; bitirme sahipliği bu süreden bayatlar |

Sözleşme testleri: `node-route-contract.test.ts` (eylem × tür: yanıt, veritabanı çağrılarının sırası ve alanları, RPC,
motor girdileri, `after` işleri, günlük satırları — anlık görüntü; değişirse sözleşme değişmiştir, `-u` ancak bilerek),
`node-session-lifecycle.test.tsx` (açılış bir kez, yenilemede aşama, bitir → sonuç, bekleme ve yoklama, tekrarla),
`node-modules-layout.test.ts` (düzen). Kaynak okuyan bekçiler `tests/unit/helpers/node-sources.ts` → `readSource` ile
okur: `route.ts` ya da `exam-node-session.tsx` istenince dosya ve modül klasörü birlikte döner.

## Paket J denetimi (31 Ekim 2026) — 14 maddenin kodla karşılaştırılması, eksiklerin tamamlanması

- **#7 başlık:** pencereli kitap şeridi başlığı `pendingWindowTitle(attached,total)` → "⚡ Kitabın işleniyor: X / N sayfa yoluna eklendi…".
- **#8 zaman aşımı yedeği:** `guardedFetch` yedeğe geçebilen (sohbet/içerik) istekte birincil modele yanıt başlığı için süre tanır, başlık gelmezse yedeğe "timeout" ile geçer. Akışlı istek: `OPENAI_FAILOVER_AFTER_MS` (varsayılan **30000**, generate.ts `STREAM_STALL_MS` ile aynı "30 sn ses yoksa ölü" eşiği; akışta başlık iş başlarken gelir, uzun gövde kesilmez). Akışsız istek: başlık = üretimin sonu, bu yüzden çağrının kendi zaman aşımının %60'ı (`X-Stainless-Timeout`, en az 10 sn; 25 sn → 15 sn, 90 sn → 54 sn); süresi bilinmeyen akışsız istekte süre yok. `off`/`0` ikisini de kapatır. Bu, J2 #8'deki "SDK zaman aşımıyla kesilen istek geçmez" kuralını bilerek değiştirir: yedek SDK süresi dolmadan devreye girer. Süre başlıklar gelince biter; çağıranın iptali gövdeyi kesmeye devam eder ve yedeğe geçirmez. Model JSON'u `parseModelOutput` ile (önce JSON.parse, sonra `repairTruncatedJson`) okunur; taslak tamlık denetimi yapan `validation-pipeline`/`generate.ts` bilerek dışarıda.
- **#9 çift sekme:** podcast ve video kredi anahtarı rastgele değil `deterministicCreditKey` (`lib/credits/slot-key.ts`): aynı istek aynı `…:slotN` anahtarını alır; kesinleşen her üretim sırayı bir ilerletir.
- **#13 not denetimi:** katalog (`formula-typos`) konuya özgü kaldı; üstüne genel model katmanı `note-rule-check(-run).ts` (`NOTE_RULE_CHECK=off` kapatır, 15 sn, asla fırlatmaz, en çok 3 uyarı, `found` notta birebir geçmeli).
- **E2E fikstürleri:** `/e2e/paket-j` (şerit `EmailVerifyBanner preview`, duvar, hata bildir, ikiz soru, `CramSheetView`), `/e2e/odeme` (ödeme yoklaması); `tests/e2e/paket-j.spec.ts` (8 test, ağ `page.route`).

## Faz 1 (5 Kasım 2026) — #453–#562 denetimi, kaldırılan kuralın genel karşılığı, depo temizliği

Ürün sahibi: "test geçsin diye üretim koduna sabit kelime gömülmesini kabul etmiyorum; #560'ta silinirken boşa
düşen kuralları genel algoritmayla kur". 110 PR satır satır okundu (`git diff 1835eefe..903d836d`); #560/#561'in
dokunduğu 117 dosyada tek gerçek kural kaybı vardı, geri kalanı yorum/örnek metni değişikliğiydi. Yeniden açmayın:

| Bulgu | Kural | Nerede |
|---|---|---|
| #560 `logic-terms.ts`'i "özel kapı" diye sildi: koşullu önerme dönüşüm adları (karşıtı / tersi / karşıt tersi) hiçbir yerde denetlenmiyordu; havuz kapısı, ders kapısı ve soru bütünlüğü sessiz kalmıştı | **Atomlardan bağımsız cebir**: herhangi harf çifti (p/q, r/s, a/b), değilleme (¬, ′, '), açık temel ("¬p ⇒ q önermesinin"), cümlede ilk etiketten önceki koşullu (yoksa bir önceki cümle; hiçbiri yoksa karar yok), bileşik dönüşüm ("tersinin karşıtı"), sözel biçim ("A ise B"; yüklem sözcüğü atomdur, "değilse" → "değil ise"), denklik iddiası ("karşıtına denktir" yanlış). Kapı (`gateItem`, yalnız kök + açıklama; çeldirici şıklar bakılmaz), ders kapısı (`lessonGateIssues`, kartlar dahil), üretim ve denetim istemine kural yalnız önerme/mantık içeren içerikte; `singleAnswerIntegrityIssues` (ders içi soru + test). `GATE_VERSION` 15 | `conditional-logic.ts`, `gate.ts`, `generate.ts`, `question-integrity.ts` |
| #559 kapatılıp birleşmedi: B8 işlem gösteren kısa cevap çıplak sayılıyordu, B9 akan testte sayaç "1/4 → 2/5" zıplıyordu, B15 tek sesli özette iki ses görseli çiziliyordu | Üçü de yeniden uygulandı: `partialWorkCredit` sayılar arası işlem gören cevabı çıplak saymaz; `ExamQuizPlay.plannedTotal` (yazım sürerken `payload.promised`); oynatıcı yalnız konuşan sesleri çizer (`visibleSpeakers`, tek kaynak `podcast-speakers.ts`) | `mock-exam/grade.ts`, `exam-quiz-play.tsx`, `exam-node/quiz.tsx`, `exam-podcast-player.tsx` |
| `src/` içinde iki test dosyası duruyordu ve vitest onları hiç koşmuyordu (`include: tests/unit/**`) | `tests/unit/reinforce-new-step.test.ts`, `tests/unit/mock-exam-timing.test.ts`; bekçi `src` içinde `.test.ts*` olmadığını tarar | `src-senaryo-sabitleri.test.ts` |
| Yorum ve istemlerde 79 yerde canlı denemenin konu/kişi/sayı örneği kalmıştı (ders adları, belge adları, "140 TL", "8-12 mm" gibi) | Hepsi genel ifadeye çevrildi; istemler biçimi anlatır, örnek taşımaz (`SOURCE_NUMBER_PRIORITY`, OCR köşe notu, konu haritası örnekleri). Bekçi kaldırılan sabitlerin listesini `src/`'de arar (e2e fikstürleri ve TTS ses adları hariç). Sınav ağaçlarındaki gerçek alan adları (TUS dalları) veri sayılır, kalır | `src-senaryo-sabitleri.test.ts` |
| Firewall ve podcast kodu eski senaryoların kişi adlarını ("Ece", "Deniz") özel listeyle siliyordu | Kişi adı listesi yok: konuşmacı öneki ürün sesleri (`PODCAST_SPEAKERS`) + rol adları (`SPEAKER_ROLE_WORDS`) tek kaynaktan türetilir; içerik etiketi ("Tanı:") dokunulmaz. Yabancı persona koruması üretimde yasak (`STUDENT_LEAK_BAN`) ve podcast ayrıştırıcısında (`speakerIdOf`) | `podcast-speakers.ts`, `student-output-firewall.ts`, `podcast-formats.ts` |
| Geçici karşılaştırma/ölçüm raporları ve mockup kalıntıları depodaydı | Silindi: `cortex-plus/docs/delivery/{ASTRA-KARSILASTIRMA-23/24, ASTRA-YAN-YANA-30, KOR-OGRENCI-DENEYI-30, OGRETIM-KALITESI-OLCUM-2/3, PODCAST-OLCUM-23, SINAV-SETI-KARSILASTIRMA-20, redeploy-553}.md`, `cortex-plus/design-mockups/`. Kalıcı kararlar bu dosyadaki tablolarda; bu dosyadaki bağlantılar "kaldırıldı" notuyla güncellendi | — |
| Canlı veritabanında e2e/probe hesapları ve kurucu test hesabının deneme hazırlıkları duruyor | Silme ürün sahibinin işi (yıkıcı SQL yalnız o çalıştırır; nested `cortex-plus/AGENTS.md` §6 "test verisi silinmez" der — ürün sahibi 5 Kasım'da temizlik istedi, karar onun). Hazır liste ve SQL depoya konmaz (e-posta adresleri taşır); ürün sahibine oturumda dosya olarak iletildi | — |

#560/#561'in **zayıflatmadığı**, yerinde doğrulanan kurallar: binlik sayı koruması (`list-marker.ts`, `step-repair.ts`,
`result-values.ts`), birim/yuvarlama tutarlılığı (`unit-inversions.ts`, `tutor-quant.ts`, `quantitative-audit.ts`,
`example-completeness.ts`), şekil değeri okuma (`figure-pages.ts`, `extract-image-text.ts`), kilit bilgi kapsamı
(`lesson-key-facts.ts`, `lessonCoverageGaps`). Bekçi: `kosullu-onerme-donusumu.test.ts`, `akan-sayac-kisa-cozum-tek-ses.test.tsx`,
`src-senaryo-sabitleri.test.ts`, `gate-v14.test.ts` (sürüm 15).

## Kurucu kokpiti (5 Kasım 2026) — `/admin` tek ekranda büyüme, dönüşüm, kâr/zarar, karantina

Ürün sahibi: "kurucunun tek bakışta bütün işi yönetebileceği gerçek bir kokpit". Eski Özet sayfası dört kutu ve son
ödemelerdi. Yeniden açmayın:

| Kural | Nerede |
|---|---|
| Üç pencere (Bugün / Son 7 gün / Son 30 gün) **Türkiye günüyle** (sabit UTC+3) ve tek sorgudan: son 30 günün satırları çekilir, sayım kodda. Kaynaklar birbirinden bağımsız okunur; düşen kaynak sarı notta "okunamadı" yazar, sayfa düşmez (`settle`) | `cockpit-math.ts` (saf), `cockpit.ts` (yükleyici) |
| **Büyüme & dönüşüm:** yeni kayıt (`profiles.created_at`), aktif öğrenci (etkinlik kaydı açan farklı kullanıcı), başarılı ödeme, **ilk kez ödeyen** = ücretsiz → ücretli (penceredeki en erken başarılı ödeme; pencereden önce ödemişse sayılmaz — ödeyenler için ikinci sorgu), plan başına dağılım (`plus-aylik` "Plus (aylık)", `plus-haftalik` "Sınav Haftası (haftalık Plus)"; etiket yoksa plan adı), **velime ödeme linki** = ödeyen ≠ yararlanan (`beneficiary_user_id`), gelir (kuruş → `formatTry`) | `conversionStats` |
| **Birim ekonomisi:** OpenAI gideri `readAiSpend` (günlük özetle aynı: `ai_usage_totals` × `ai_model_prices`; fiyatsız çağrı sayısı ayrıca yazılır), gelir başarılı ödemelerden; **kur kurucudan** — `feature_flags.admin_usd_try` `metadata.rate` (1–1000), formla kaydedilir; girilmemişse **varsayılan 1 USD = 36 TL** (`DEFAULT_USD_TRY`, 5 Kasım 2026 ürün sahibinin isteği: ilk açılışta marj boş kalmasın; ekran "varsayılan" der, kutu onu gösterir). Marj = (gelir − gider×kur) / gelir | `marginPct`, `effectiveUsdTry`, `FxRateForm`, `saveUsdTryRate` |
| **Karantina kuyruğu:** `item_bank.status = 'stale'` ve `qa.quarantine` dolu (saatlik `quarantine_pool_items`); kart soru, şıklar (anahtar işaretli), açıklama, yanıt/oran/bildirim sayısı ve gerekçe etiketi. Üç tek tıklık karar: **Onayla** (status `verified`), **Reddet** (`rejected`), **Reddet ve yeniden ürettir** (reddeder, aynı kazanım için `createReinforceItems` — pekiştirme motoru, aynı kapı ve kör çözüm; tek model çağrısı, kurucunun tıklamasıyla; sayfa `maxDuration = 60`). Her karar `qa.admin_review` ve denetim kaydına yazılır; satır silinmez | `cockpit-quarantine.tsx`, `cockpit-actions.ts` |
| **Eski sürüm soruları (5 Kasım 2026):** ünite yeniden yazılınca `retire()` eski içeriğin sorularını `stale` yapar (`qa.quarantine` yok — karantina değil, içerik emekliliği). Kokpit bunları ünite başına listeler; "Eski sürümleri arşivle" içeriği yayında olmayanları (`topic_content` `verified` değil) `rejected` + `qa.admin_review {decision: superseded, reason: content_retired}` yapar; satır silinmez, karantinalı soruya ve yayındaki içeriğin sorusuna (anomali, sayılır) dokunulmaz. İlk kullanım: ALES Sözel #7'nin 24 sorusu (ders #525 yeniden kuyruğa alınınca kalmıştı) | `supersededRow`, `supersededArchivable`, `archiveSupersededItems`, `cockpit-superseded.tsx` |
| **🚩 Bildirimler:** son 30 `question_reports` (karar, sebep, not, açıklama, soru anlık görüntüsü); karar modelden gelir, kokpit okur — elle karar düğmesi yok (karar zaten öğrenciye uygulanmış) | `reportRow` |
| Yönetici kimlik denetimi (`requireAdminActor`) tek dosyada; iki eylem dosyasındaki kopyalar silindi | `src/lib/auth/admin-actor.ts` |
| **Büyüme hunisi (20 Kasım 2026, `#huni`):** Bugün / Son 7 gün (kokpitin pencereleri). Ana görünüm **kohort hunisi**: pencerede kayıt olanlar; her adım bir öncekini geçenlerden, yüzde bir önceki adıma göre (huni genişlemez). Adımlar: yeni kayıt → ilk hazırlığını kuran (`exam_type` `deneme` ve `hedef` sayılmaz, silinen sayılmaz) → 1. üniteyi tamamlayan (hazırlığın 1. konusunun — `sort_order` ilk, belge konusu kimliği de — **konu anlatımı** düğümünde `status = 'completed'` kayıt; adım kümesi `firstTopicOwnNodes`; konu testi sayılmaz) → ödemeyi başlatan (**PayTR ekranı açıldı**: satırda PayTR oturumu var ya da ödendi/iade; sunucuda `/pay` ziyaret kaydı **yok**, sayfayı açıp çıkan sayılamaz) → başarılı satış (`paid`, iade sayılmaz). Ödemede kişi = hakkın sahibi (`beneficiary_user_id`). 1. üniteyi bitirmeden ödeyen kohort üyesi ayrı satırda. Yan tablo **penceredeki satışlar** (kohorttan bağımsız): başlatan kişi, satış, paket türü (`saleKind` = e-postanın `purchaseKindFor`'u; bekçi karşılaştırır), veli ödemesi. Kaynak başına bağımsız okuma ("okunamadı"), 150'lik kimlik dilimi, satır sınırı ekranda söylenir; yalnız okur; PayTR oturumu ve denetim kaydının IP/onay alanları okunmaz | `funnel-math.ts` (saf), `funnel.ts`, `growth-funnel-card.tsx` |
| **Veli ödemesi iki yoldan tanınır (20 Kasım 2026):** hesapsız velime ödeme bağlantısında ödeme satırı öğrencinin adınadır (`user_id` = `beneficiary_user_id`), "ödeyen ≠ yararlanan" onu görmüyordu; kokpitin satırı artık denetim kaydını da okur (`payment.token.created`, `metadata->>via` ∈ `PARENT_PAYMENT_VIAS`, sipariş numarası `entity_id`). Denetim kaydı okunamazsa satır eksik sayar, sarı not "veli ödemesi kaydı" der | `conversionStats(…, parentOids)`, `cockpit.ts` |

Bekçi: `kurucu-kokpiti.test.ts` (pencereler, sayımlar, dönüşüm, marj, kuyruk satırları, tek kaynak kimlik, sayfa/eylem sözleşmesi), `buyume-hunisi.test.tsx` (huni, satış ayrımı, kaynak başına düşüş, sorgu sınırları, kart).

## Öğrenci öğrenme hafızası (5 Kasım 2026) — modelsiz, kayıtlardan, öğretmen ve derse üç satır

Ürün sahibi: "Öğrencinin farklı oturumlardaki hatalarını, zorlandığı kazanımları, yanılgı türlerini ve öğrenme stilini özetleyen
hafif, otomatik güncellenen kişisel hafıza; AI öğretmen ve 'Farklı anlat' bunu okusun." PR #563. Yeniden açmayın:

| Kural | Nerede |
|---|---|
| **Yanlış türü yapısaldır, modelsizdir:** seçilen ↔ doğru şıkkın sayısal ilişkisi (`sign`, `magnitude` 10ⁿ, `unit_factor` genel dönüşüm çarpanları, `reciprocal`, `rounding`, `arithmetic`), olumsuz kök (`polarity`: "değildir / yanlıştır / -maz"), öncül kümesi (`premise_subset`), çok cevaplıda eksik/fazla seçim, süre (`hurried` < 4 sn). Ders, konu ya da kişi adı yok; sayı okuma `result-values` + `gate-v14`'ten | `student-memory/error-kinds.ts` |
| Özet (`StudentMemory`): hata türleri, en zayıf 8 kazanım (`outcome_mastery`, n ≥ 3), açık yanılgılar, tekrar eden yanlış konuları, tercih (`learning_preferences`), tempo (`item_responses.time_ms`); son 90 gün, en çok 300 tamamlanmış test/D-Y kaydı. Bir kaynak düşerse özet **yazılmaz** (eksik veriyle iyi özetin üstüne binmesin); tablo yoksa okuma null, yazma uyarıyla atlanır | `summary.ts`, `store.ts`, göç `20261105120000` (canlıda) |
| Yenileme yalnız yanıttan sonra: etkinlik tamamlanınca (`node/complete.ts`, `deferTask`) ve deneme notlanınca (`grade-exam.ts`, `afterResponse`); öğrenciyi bekletmez | — |
| **İsteme en çok 3 satır** + başlık ("yalnız bu satırlar gerçek; 'geçen gün' deme"); konu etiketiyle eşleşen yanlış/yanılgı satırı öne; firewall `FABRICATED_MEMORY` satırları silmez (bekçi). Sohbet (`chat/route.ts` learnerLines), sesli (`voice/route.ts`), ders ve "Farklı anlat" (`node/lesson.ts` learnerLine). **Ortak havuz içeriğine girmez** (bütün öğrencilere ortak) | `prompt.ts` |
| Öğrenci kartı `/ilerleme` "🧬 Öğrenme DNA'n": en sık 3 hata türü + zayıf kazanım sayısı; veri yoksa "Henüz yeterli veri yok" | `learning-dna-card.tsx` |

Canlı (5 Kasım): kurucu test hesabında 1.500 cevaptan 17 eksik seçim, 15 olumsuz kök, 15 işlem hatası; sohbette öğretmen bunları okuyup
"çok cevaplı soruda her şıkkı tek tek değerlendir; 'değildir / yanlıştır' sözcüklerini yeniden oku" dedi. Bekçi: `ogrenme-hafizasi.test.ts`.

## El yazısı çözümde ara işlem satırları (5 Kasım 2026) — satır satır okuma, adil kısmi puan, hatalı satır

Ürün sahibi: "model yalnız son sayıyı okumasın; ara işlem satırlarını ayrıştırsın, doğru kurduğu adımlara kısmi puan versin ve kaçıncı
satırda ne hata yaptığını söylesin." PR #566. Model çağrısı sayısı değişmedi (kâğıt okuma 1, açık uçlu notlama 1). Yeniden açmayın:

| Kural | Nerede |
|---|---|
| Kâğıt okuma yazılı cevabı **satır satır, kâğıttaki sırayla, orijinal gösterimle** aktarır (`lines`; okunamayan satır yerinde "[okunamadı]"); `paperAnswers` satırları `\n` ile birleştirir, notlama ucu ve istemci değişmez | `paper-exam.ts` |
| **Modelsiz çekirdek:** satır bölme (satır sonu; tek satırsa `;` ve `⇒/→`); işlem (hesap zinciri; birim değişen yerde zincir kesilir), işaret (terim karşıya aynı işaretle geçmiş; çarpan/bölen ters çevrilmemiş), birim (SI ön ekleri, ²/³, s/min/h dönüşüm çarpanı tutmuyorsa), kopuk zincir yalnız not; sayısız cevapta (tarih, hukuk) satırlar `unknown`, kesinti yok | `mock-exam/work-steps.ts`, `step-arithmetic.ts` |
| Model ayağı: cevap numaralı satırlarla gider, `steps` (n, ok, kind: islem/isaret/birim/kavram/eksik, ≤15 kelime not) döner; birleştirmede işlem/işaret/birimde **kod kazanır**, kavram/eksikte model | `open-grade.ts`, `mergeStepVerdicts` |
| Puan: sonuç yanlış ama ilk hata k. satırdaysa ve öncesinde doğru satır varsa `max(mevcut, puan × clamp(0,3 + 0,5·(k−1)/n, 0,3, 0,8))`; yalnız yükseltir; sonuç doğruysa kesinti yok; adım bilgisi yokken eski davranış birebir | `grade.ts` `stepPartialCredit`, `grade-exam.ts` |
| Ekran: "Senin cevabın" altında numaralı satırlar ✓ / ✗ / ·, ilk hatalı satır vurgulu ve tek cümle ("{k−1}. satıra kadar kurulumun doğru; {k}. satırda {tür}: …"); eski kayıtta liste yok | `exam-question-review-client.tsx`, `incele/page.tsx` |

Bekçi: `el-yazisi-adimlar.test.ts` (22), `el-yazisi-adimlar-ekran.test.tsx`.

## Kapanış (5 Kasım 2026) — kararsız test yok, havuzda stale yok, dört yüzey canlıda

Ürün sahibi: "'canlıda tıklanmadı', 'bekliyor', 'yük altında kararsız' denilen tek bir nokta kalmasın." PR #569, #570.

| Konu | Kural | Nerede |
|---|---|---|
| **Kararsız test sınıfı = yük altında 5 sn'lik varsayılan süre.** Tam paket (637 dosya, 16 işçi) koşarken vite dönüşüm sunucusu tektir; tek başına 0,4 sn süren pdf-lib testi bile 5 sn'yi aşıp düşüyordu (`pencereli-yukleme`, `generate-stream-deadline`, `paket-j2 #7`) | Zamanlamayı denetleyen test **sahte zamanlayıcı** kullanır (`callGuard`: hangi sayacın önce ateşlediği yükten bağımsız); uçtan uca test yalnız **sonucu** denetler (neden, iade, istek sayısı — "yeniden denenmedi" sunucuya gelen istek sayısıyla kanıtlanır), duvar saati eşiği yazmaz; modül yükü `beforeAll`'da ya da dosya düzeyi import. Global tavan `testTimeout 30 sn / hookTimeout 60 sn` yalnız takılı testi yakalar. Düzeltmeden sonra tam paket iki kez 637/637 | `vitest.config.ts`, `generate-stream-deadline.test.ts`, `paket-j2.test.ts` |
| **Havuzda `stale` üç kaynaktan gelir:** saatlik karantina (`qa.quarantine.rule`), elle karantina (`by: manual_review`), **içerik emekliliği** (`retire()` — `qa.quarantine` yok). Üçüncüsü karantina kuyruğunda görünmüyordu: 24 ALES Sözel #7 sorusu 3 gün `stale` kaldı | Kokpit "Eski sürüm soruları": içeriği yayında olmayanlar tek tıkla `rejected · superseded`. İlk kullanım 5 Kasım: 24/24 arşivlendi; 2 KPSS Tarih sorusu "Reddet ve yeniden ürettir" ile yenilendi (kazanım başına 5 yeni doğrulanmış soru). Sonuç: 13.1xx doğrulanmış soru, `stale` 0, 864/864 ünite doğrulanmış ders + soru | `cockpit-superseded.tsx`, `archiveSupersededItems`, `regenerateQuarantinedItem` |
| Havuza soru yazan her yer kapı sürümünü `GATE_VERSION`'dan okur; sayı yalnız `gate.ts`'te. `reinforce-new.ts` sabit 14 yazıyordu: kokpitten yeniden üretilen ilk 5 soru v15 kurallarıyla doğrulandığı hâlde 14 etiketi aldı | Bekçi `kapi-surumu-tek-kaynak.test.ts` (`src` altında `gate_version: <sayı>` yasak) | `reinforce-new.ts` |
| Kokpit eylemi sayfayı yenileyince biten kart ve sonuç satırı düşüyordu | Sonuç sonner bildirimiyle de verilir | `cockpit-quarantine.tsx`, `cockpit-superseded.tsx` |
| **Dört yüzey canlıda (kurucu test hesabı, 5 Kasım):** 3 fotoğraf → tek "Ders Notu Fotoğrafları (3 Sayfa).pdf" (369 KB), 3 sayfa 17 sn'de okundu, harita 3 konu; podcast diyalog ~40 sn (29 satır, 3:58, kelime vurgusu), yoldaki podcast düğümünde "Dinledim, devam" → node 200, +20 yıldız; çizimli video ~35 sn (`SKETCH_VIDEO_GENERATE` 25, kredi anahtarı `…:sketch_reel:slot0`), 9:16 ↔ 16:9, SVG şema, formül; bot düello `/duel` → `/bot` → `/run` 200, canlı bot çubuğu, sonuç tablosu | Tek pürüz: podcast sayfasına geçişte bir `_rsc` isteği **bir kez** 503 döndü (sonraki 7'si 200; Next sert yönlendirmeyle kurtardı). Kök neden Vercel günlüğünde — panelde 2FA kurulum penceresi çıkıyor, **güvenlik ayarıdır, kod dokunmaz** | — |
| `npm run build` Windows'ta npm script üzerinden `NODE_OPTIONS` tanımaz ("not recognized") | Bash'ten `NODE_OPTIONS=--max-old-space-size=6144 npx next build` | `package.json` |

Canlı temizlik (7 sonda hesabı, kurucu test hesabının 54 hazırlığı + 200 belgesi, 722 parça gömmesi) ürün sahibinin SQL ekranında; dosya ona teslim edildi, depoda yok.

## Lansman zırhı, son paket (5 Kasım 2026) — harcama sigortası, SHA-256 tekilleştirme, soğuk bellek, telif sınırı

Ürün sahibi: "cüzdan boşaltma / bot saldırısı, veritabanı-vektör şişmesi ve telif/suistimal risklerine karşı".
Göç `20261105160000_lansman_zirhi.sql` canlıda (yalnız ekleme). Yeniden açmayın:

| Kural | Nerede |
|---|---|
| **Küresel günlük harcama sigortası:** Türkiye gününün OpenAI gideri (`ai_usage_totals` × `ai_model_prices`, kokpit ve günlük özetle aynı hesap) tavana ulaşınca ÜCRETSİZ hesabın maliyetli işi 402 `spend_cap_free` ile durur ve öğrenci hazır müfredat havuzuna (`/mufredat`) yönlendirilir; Plus/Sigma ve kurucu sürer; derse dahil ucuz yardım (`included` sayacı) sürer. Kapı tek yerde: `reserveCredits` RPC'den ÖNCE sorar (cüzdana dokunulmaz); önceden yazım da bakar (`node/route.ts` imzalı dal). Tavan sırası: kokpit bayrağı `admin_ai_daily_cap` (`metadata.cap_usd`) → ortam `AI_DAILY_SPEND_CAP_USD` → **25 $**. Anahtar `AI_SPEND_BREAKER` on/off; verilmemişse yalnız Vercel'de açık (yerelde ve testte kapalı, canlı gider okunmaz). 60 sn önbellek, süreç başına; gider okunamazsa sigorta **atmaz** (öğrenci kapıda kalmasın). Kokpit "Birim ekonomisi" kartı durumu ve tavan formunu gösterir | `spend-breaker.ts`, `spend-breaker-copy.ts`, `credits/service.ts`, `cockpit-actions.ts` `saveDailySpendCap`, `spend-cap-form.tsx` |
| **Okunamayan fotoğraf döngüsü:** iade dürüst kalır, ama ücretsiz hesapta aynı gün 3 okunamayan fotoğraftan sonra yeni fotoğraf denemesi durur (402 `free_photo_abuse_limit`); sayaç Redis günlük anahtarı (bellek yedeği). Çözücü (`solve-run.ts`) ve belge boru hattı (`pipeline.ts` görüntü dalı) okunamayanı sayar; `reserveCredits` yalnız `IMAGE_SOLUTION`'da sorar | `photo-abuse-guard.ts` |
| **Aynı belgeyi tekrar okumama:** yüklenen baytların SHA-256'sı (SUNUCUDA; istemcinin söylediği özete güvenilmez) daha önce bitmiş bir belgeyle aynıysa — önce aynı öğrenci, sonra herkes — OCR ve gömme çağrısı yapılmaz: `clone_document_content` sayfa, parça ve gömmeleri tek SQL'de kopyalar; kaynağın gömmeleri tahliyeliyse yalnız eksik gömmeler üretilir. Sayfa ücreti ve ücretsizin 25 sayfa sınırı aynen; taranmış sayfa ücreti alınmaz (okunmadı). Hak kopyanın tamamına yetmiyorsa eski yol. Kopya öğrencinin kendi belgesidir; kaynak ve sahibi yalnız günlükte (`pipeline_timing stage dedup_clone`). Göç yoksa sessizce atlanır | `document-dedup.ts`, `pdf-ingestion.ts` (ilk adım), `rag/pipeline.ts` |
| **Soğuk bellek:** günlük bakımda (`subscription-renewal`, üçüncü cron yok) sınavı 45+ gün geçmiş ve 30 gündür etkinlik kaydı güncellenmemiş hazırlıkların belgelerinin YALNIZ `document_embeddings` satırları silinir (sayfa, parça, ders kalır; belge `embeddings_evicted_at`); belge aktif başka hazırlıkta da duruyorsa dokunulmaz; en çok 20 belge / 60 sn. Hazırlık sayfası açılınca `after()` ile yeniden indekslenir (yalnız gömme çağrısı). Anahtar `vector_eviction`. Yetim yüklemeler zaten `cleanupExpiredUploads` (3 saat) ile temizleniyordu | `vector-lifecycle.ts`, cron rotası, `[prepId]/page.tsx` |
| **Telif güvenli paylaşım (doğrulandı, değişiklik gerekmedi):** sınıf grubu ve okul ağı çatalları yalnız başlık/tür/tarih/hedef/konu adı+sıra kopyalar (belge kimliği, kaynak listesi, depolama yolu yok); belge uçları (`page-preview`, `dokumanlar/[id]`, sohbet görseli, `process`) sahipliği denetler; hazırlık/düğüm sayfaları yalnız sahibine; RLS `docs_own`/`doc_pages_own`/`doc_chunks_own`/`doc_embeddings_own`, kova özel. Bekçi bu sınırı tutar. **Tek istisna (20 Kasım 2026, ürün sahibinin kararı):** "📲 Sınıfla Paylaş" klonu ayrıca 1. konunun önceden üretilmiş ders gövdesini kopyalar (aşağıda "Sınıfla Paylaş ve klonlama"); belge, kaynak, cevap ve sonuç yine kopyalanmaz | `telif-guvenli-paylasim.test.ts` |

Bekçi: `harcama-sigortasi.test.ts`, `belge-tekillestirme.test.ts` (göç ve klon PGlite'ta), `soguk-bellek.test.ts`, `telif-guvenli-paylasim.test.ts`.

## Güvenlik paketi 1 (6 Kasım 2026) — tarayıcı veritabanına yazamaz, sahiplik her okumada

360° denetim canlıda iki kök açık buldu. Birincisi: Supabase anon ve authenticated rollerine her tabloda yazma izni veriyordu. Politikalar "sahibi = ben" diyordu ama sütun sınırı yoktu; açık anahtar tarayıcıda olduğundan öğrenci API'yi atlayıp kendi satırlarını değiştirebiliyordu. İkincisi: sohbet, sahibine bakmadan verilen hazırlığın belgelerini modele veriyordu. Yeniden açmayın:

| Kural | Nerede |
|---|---|
| **Tarayıcı yazımı varsayılan kapalı.** Bütün `public` tablolarında anon'un hiçbir yazma izni yok; authenticated yalnız izin listesindeki 11 tabloya yazar: `profiles`, `conversations`, `messages`, `notifications`, `daily_drills`, `data_deletion_requests`, `learning_goals`, `mistake_entries`, `parent_payment_requests`, `parent_student_links`, `study_plan_tasks`. Yeni tablolar da kapalı doğar (`ALTER DEFAULT PRIVILEGES`). Öğrenci oturumuyla yazması gereken yeni tablo göçte açıkça `GRANT` ister ve izin listesine eklenir; yoksa yazımı sunucu anahtarıyla yapın | göç `20261106120000_tarayici_yazma_kapat.sql` |
| **Profil tetikleyicisi:** öğrenci ad, sınıf, okul, tercihler ve avatarı değiştirir. Oluşturma tarihi, hesap durumu (askı/silinme), roller ve davet kodu dondurulur. Davet eden ve kendi davet kodu yalnız boştan bir kez yazılır; kendini davet edemez. Sunucu ve SECURITY DEFINER fonksiyonları etkilenmez (`current_user` farklı) | `profiles_guard_client_write` |
| **"Eski hesap" kararı `auth.users.created_at`'ten**; öğrencinin yazabildiği `profiles.created_at`'ten değil (tarihi geri çekip e-posta doğrulamasını ve davet kredisini atlıyordu). Yalnız `service_role` çağırır | `account_grandfathered` |
| **Veli bağı:** tarayıcıdan yalnız bekleyen istek açılır, bağın tarafları sonradan değişmez, yalnız öğrenci kendi bağını etkinleştirir. Profil yalnız **etkin** bağla görünür (bekleyen sahte bağla başka öğrencinin profili okunuyordu) | `parent_links_guard_client_write`, `profile_link_exists` |
| **Hazırlığın belge listesi yalnız hazırlık sahibinin belgeleri.** Sohbet, ders, podcast, video, deneme aynı listeyi servis anahtarıyla okur; liste hazırlık satırından ve konu düğümlerinden kurulduğu için sahibe göre süzülür (150'şerlik dilim). Sahibi okunamazsa boş liste | `loadPrepDocumentIds` → `ownedByPrepOwner` |
| **Sohbet, `prepId` sahibine ait değilse 404** (bağlam okumalarından önce). Kimlik sınıf davet bağlantısında ve okul akışında görünür; artık işe yaramaz | `api/ai/chat/route.ts` |
| **Öğrenci oturumlu yardımcılar yazmaz.** Hazırlık sayfası yol adımlarını tamamlayan `ensurePrepNodes` / `ensurePathSkeletonNodes`'u ve etkin konu yazımını sunucu anahtarıyla yapar (hazırlık önce sahibine göre okunur); konu listesi doldurma (`loadOrBackfillTopics`) eklemeyi sunucu anahtarıyla yapar; sınıfa katılım kodu doğruladıktan sonra sunucu anahtarıyla yazar | `[prepId]/page.tsx`, `exam-prep-topics.ts`, `join-class/route.ts` |
| **Depolama yolu her sunucu çağrısından önce sahibine göre denetlenir.** Parça kopyası (`part_of`) ana belgenin klasörünü kullanır; okuma kontrolü bunu kabul eder, silme ve yükleme kabul etmez. Uyuşmazlık `storage_path_mismatch` günlüğü ve 404 | `isOwnedDocumentStoragePath` (`storage-path.ts`), önizleme, iptal, işleme, tamamlama, temizlik, hesap silme |
| **Kaydedilemeyen içerik ücretlendirilmez.** Kayıt düşerse (500) ya da yarış kaybedilirse (409) ayırma iade olur; kesinleşmişse bir kez sahiplenilip hediye kredisiyle geri döner. **İstisna:** satır aynı istek kimliğiyle başka bir üretimce devralındıysa ücret kazananındır, iade yok | `refundUnsavedGeneration` (`node/generation.ts`) |
| **E-posta şablonları her dinamik değeri kaçışla basar**; kişi adından nokta, iki nokta, eğik çizgi ve rakam düşer (posta uygulaması düz metindeki alan adını bağlantıya çeviriyordu). Hatırlatma e-postası hazırlık başlığını da kaçışla basar | `src/lib/email/escape.ts`, `mailer.ts`, `cron/study-reminders` |
| **Analitik:** PostHog'da otomatik yakalama ve oturum kaydı kapalı. Adreslerdeki belirteçler (`/odeme/veli/…`, `/yukle/…`, `/hazirlik-davet/…`), kimlikler ve sorgu (`?kod=`, `?ref=`) `before_send` içinde silinir | `src/lib/analytics/scrub.ts`, `analytics.tsx` |
| Girişte sahiplenme ve şifre sıfırlamadan sonra öbür oturumlar kapanır; ara katmandaki her yönlendirme yenilenen oturum çerezini taşır; SMTP zaman aşımları (8/5/10 sn); gömme 30 sn, yazıya çevirme 45 sn; gömme maliyeti `ai_usage_events`'e; Redis 3 hatadan sonra 30 sn atlanır; PayTR tutar uyuşmazlığı günlüğe ve denetim kaydına (ödemeyi durdurmaz); veli ödeme bağlantısı yalnız `APP_SECRET` (canlıda tanımlı); `/api/content/unit` yalnız yönetici; URL içe aktarma gömülü IPv4'lü IPv6'yı da reddeder; Markdown bağlantısında `\` reddedilir; düelloda misafire cevap anahtarı gitmez; Sentry adresteki belirteçleri siler | `auth/callback`, `sifre-yenile`, `middleware.ts`, `smtp.ts`, `rag/pipeline.ts`, `speech.ts`, `rate-limit.ts`, `paytr/callback`, `parent-link.ts`, `url-import.ts`, `markdown.ts`, `duels/[code]/run`, `sentry-shared.ts` |

**Yayın sırası:** önce kod, sonra göç (kod iki durumda da çalışır; göç önce gelirse hazırlık sayfası eski kodla yol adımı yazamaz). Bekçi: `tarayici-yazma-kapat.test.ts` (göçü PGlite'ta çalıştırır ve öğrenci oturumuyla izin listesi dışına yazan kodu yakalar), `paket1-cekirdek.test.ts`, `paket1-depo-yol.test.ts`, `paket1-depo-iade.test.ts`, `paket1-guvenlik-ag.test.ts`, `paket1-guvenlik-akis.test.ts`.

## Görsel ve akış paketi 2 (6 Kasım 2026) — okunur yazı, tek marka, satın alma önde

360° denetimin görünüm ve akış satırları. Yeniden açmayın:

| Kural | Nerede |
|---|---|
| **Tırnaklı başlık yazısı (DM Serif Display) yok.** `layout.tsx` onu `--font-display` değişkenine bağlayıp tokens.css'teki Figtree'yi eziyordu; `/ornek`, kayıt ve sohbet başlıkları tırnaklıydı. `--font-display` = `--font-ui`; eskiden 400 kalınlıkla çizilen başlıklar 600 | `layout.tsx`, `tokens.css`, `paket2-sayfa.test.ts` |
| **Yazı tabanı:** gövde, öğretim geri bildirimi, ipucu ve boş durum metni en az 14 px (ana açıklama 15 px); etiket, rozet ve sekme en az 12 px. `--t-label-11` 12 px, `--t-mono-xs` 11 px; başlık satır aralığı 1,15. Sabit kutu içindeki glifler (periyodik tablo numarası, SVG grafik etiketi) bilerek küçük. Soluk metin rengi token'dan, koyu zeminde en az 4,5:1 | `tokens.css`, `parity-shell.css`, `exam-lesson-steps.css` …, `paket2-tipografi.test.ts` |
| **Dokunma alanı en az 44 px.** Görünüşü değiştirmemek için simge düğmelerinde ortalanmış 44×44 `::after` | aynı dosyalar |
| **`/ornek` ortak pazarlama kabuğunda** (`ParityMarketingPage`: logo, menü, alt bilgi); birincil düğme mavi. Ana sayfanın ikinci düğmesinin hedefi ayrı bir marka gibi duruyordu | `ornek/page.tsx`, `demo.css` |
| **Fiyat ve abonelik sayfasında satın alma önce.** Karşılaştırma tablosu plan kartlarının altında ve "Planların tüm farklarını gör" ile açılır (önce kartların üstündeydi; telefonda satın alma üçüncü ekranın sonundaydı) | `subscription-cards.tsx` |
| **Pazarlama menüsü tam hâliyle 1024 px'te**; altında hamburger. 768 px'te öğeler iki satıra kırılıyordu | `parity-site-header.tsx` |
| **Çıkmazsız akış:** uyarlamalı oturumun bitiş ekranı hazırlığa döner; istekler hata yakalar ve "Tekrar dene" gösterir; yanlış defteri kayıt hatasını söyler; sohbet yeniden adlandırma ve silme sayfa içinde (uygulama içi tarayıcıda `window.prompt/confirm` açılmıyordu); tanışma testi istekleri 60 sn'de keser; Araçlar testi sonuç kaydedilemezse puanı yerelden sayar | `adaptive-study-session.tsx`, `mistake-runner.tsx`, `sohbetler-list.tsx`, `exam-intro-quiz.tsx`, `quiz-studio.tsx` |
| **Açılır pencereler** Escape ile kapanır ve odağı geri verir (ortak kanca) | `src/lib/ui/use-dismiss.ts` |
| **Yönlendirme atlaması yok:** bağlantılar `/ogretmen` ve `/pay`'e doğrudan gider; `/dashboard` ve `/paketler` yalnız eski adresler için yönlendirme. E-posta doğrulama dönüşü `?eposta=` notunu artık kaybetmiyor | `paket2-akis-kaynak.test.ts` |
| Her sayfanın kendi sekme başlığı var (şifre, doğrulama, kurulum, ödeme hatası, giriş hatası); `/soru-coz`'da başlık bir kez | ilgili `layout.tsx` / `page.tsx` |

Bekçi: `paket2-sayfa.test.ts`, `paket2-tipografi.test.ts`, `paket2-akis.test.tsx`, `paket2-akis-kaynak.test.ts`, `paket2-akis-zaman.test.tsx`, `mobile-chrome.test.tsx`.

## SEO, ifade ve hız paketi 3 (6 Kasım 2026)

360° denetimin kalan satırları. Yeniden açmayın:

| Kural | Nerede |
|---|---|
| **Kazanım sayfaları havuzdan zengin:** ünite dersinin bu kazanıma ait bölümü (anlatım, kilit noktalar, çözümlü örnek, sık yapılan hatalar), bölümde geçen kavramlar, örnek soru, ünite özeti ve aynı ünitenin öbür kazanımları; yapılandırılmış veri `LearningResource`. Model çağrısı yok. Örnek sorunun **yalnız kökü ve şıkları**: doğru cevap ve açıklama sayfaya girmez (soru bankası anahtarıyla kapalı). Havuz bölümü yoksa sayfa `noindex`. Bölümün adımları ve temel/orta/ileri anlatımı ile ünite özeti de görünür. Ölçüm (canlı havuz): 4.227 bölüm, ortanca 238 kelime yalnız bölümde; yerelde canlı veriyle rastgele 20 sayfa en az 333, tipik 500-700 kelime, hepsinde ön izleme. Kısa dersli 152 sayfa (%3,6) için ünitenin tekrar kartları eklenir (en çok 6; soru bankası değil): 300 altında kalan 2 sayfa, en kısa ölçülen 372 | `src/lib/curriculum/outcome-preview.ts`, `mufredat/[programId]/[unitId]/[outcomeId]/page.tsx` |
| **Reklam ifadeleri:** "%100 Uyum", "ÖSYM Formatı", "Kanıtlanmış Öğrenme Kazanımı", "Anında İntikam" yazılmaz. Kaynak gerçeği "MEB Kazanımları ve ÖSYM Kılavuzlarına Dayalı" (ÖSYM kazanım tablosu yayımlamaz); kör deney "Örnek Senaryo Deneyinde 35 → 100 Puan Gelişimi" ve öğrencinin yapay zekâyla canlandırıldığı gövdede de yazılı | `advantage-content.ts`, `paket3-mufredat.test.ts` |
| **Hazırlık sayfası dört paralel sorgu dalgasında;** üç ayrı `exam_preps` okuması tek okuma (sütun hatasında eski okumalara düşer); konu adları tek listeden. Yol adımı yazımları yine sunucu anahtarıyla | `[prepId]/page.tsx`, `paket3-hiz-hazirlik-sayfasi.test.ts` |
| **Özellik bayrakları 30 sn süreç önbelleğinde;** okuma düşerse son bilinen değer, hiç bilinmiyorsa kapalı + dakikada bir `feature_flag_unknown` uyarısı. Testte önbellek kapalı (`VITEST`) | `feature-flags.ts` |
| **Kazanım hâkimiyeti atomik:** bir tamamlamanın bütün kanıtı tek `add_outcome_evidence` çağrısında (aynı anda iki tamamlama artışı kaybetmez); fonksiyon yoksa eski satır satır yol | göç `20261106140000`, `exam-evidence.ts` |
| **25 eksik indeks** (en önemlisi `ai_usage_events(created_at)`: harcama sigortası her kontrolde tabloyu tarıyordu); her biri tablo/sütun yoksa ya da aynı sütunla başlayan indeks varsa atlanır | göç `20261106141000` |
| Sohbette belge analizi tek sorgu (belge başına iki sorgu yoktu); deneme durumu yoklaması tek sayım; düzey değişikliği hedef değer başına tek güncelleme ve kısmen düşerse 500 | `prep-chat-grounding.ts`, `mock-exam/status`, `exam-prep/level` |
| **Yazım hataları sessizce yutulmaz:** adım tamamlama, deneme notlama ve üretim yolundaki yazımlar düşerse kodlu `console.error` (`node_complete_*`, `mock_exam_*`, `node_credit_settle_failed` …); okuma yedekleri olduğu gibi | `node/shared.ts` (`awaitLoggedWrite`, `onNodeFailure`) |
| **KaTeX CSS'i kökte değil,** yalnız formül çizen bileşenlerde (pazarlama sayfaları yüklemez). KaTeX JS'i tembel yükleme **denendi ve geri alındı:** sunucuda çizilen formül (örnek ders formül kartı, sınav sabahı kâğıdı) hidrasyondan sonra bir an ham TeX gösteriyordu. Bileşenler KaTeX'i tek kapıdan alır (`useMathRenderer`), KaTeX'siz yardımcılar `math-split.ts`'te | `use-math-renderer.ts`, `paket3-kalite-katex.test.tsx` |
| **Yalnız yönlendiren sayfalar `next.config` yönlendirmesi:** `/calisma-plani`, `/uygulamalar`, `/paketler`, `/dashboard`, `/sinav-hazirligi/app`, `/limitler` (308, sorgu taşınır) | `next.config.ts` |
| Kullanılmayan paketler kalktı (`isomorphic-dompurify`, `rehype-katex`, `remark-gfm`, `remark-math`, `next-intl`, `tw-animate-css`, `shadcn`); ölü dosyalar silindi; yeni yüksek açıklar (`brace-expansion`, `js-yaml`, `vite`) kırıcı olmayan güncellemeyle kapandı. Kalan tek yüksek açık `postcss` (Next 16 ister) | `package.json` |

Bekçi: `paket3-mufredat.test.ts`, `paket3-hiz-*.test.ts`, `paket3-kalite-*.test.ts(x)`.

## Kalite sınavı ve dört paket (6 Kasım 2026) — #580–#584

Ürün sahibinin "gerçek öğrenci & başöğretmen" canlı sınavı: çok belgeli belgeli hazırlık + belgesiz hazır müfredat
hazırlığı uçtan uca yüründü; kör öğrenci ürün notlarıyla %40 → 20/20 ve %42 → 10/10. Bulunan kusurlar dört pakette
kapandı. Kural: çözüm ders-bağımsız; senaryonun kelimeleri üretim koduna ve istemlere yazılmaz (bekçi tarar).

| Konu | Kural | Nerede |
|---|---|---|
| İkiz Sınav belge listesi (#580) | Çıkmış soru okuyucusu ve deneme müfredat özeti hazırlığın tek belge listesini okur (`loadPrepDocumentIds`: ana + ek belge + konu düğümleri, yalnız sahibinin). Canlıda olmayan `exam_prep_source_documents` tablosu okunmaz (bekçi) | `mock-exam/create.ts`, `ikiz-sinav-belgeler.test.ts` |
| Örneğin sınıflandırması (#584) | Her somut/günlük örnek, benzetme, vaka ve hafıza çivisi ders kitabının sınıfına birebir uyar; yazar (belgeli, belgesiz, Farklı anlat, hızlı giriş ekranı), iki denetçi (A, high) ve hafif doğrulayıcı (yanlış sınıflı çıkarılabilir kutu düşer) aynı metni okur. Belgesiz derste konunun doğrulanmış havuz anlatımı `ONAYLI BİLGİLER` olarak gider | `teaching-rubric.ts` `EXAMPLE_CLASSIFICATION_RULE`, `rewrite-lead.ts`, `lesson-sanity.ts`, `node/lesson.ts` |
| Sadeleştirme isteği (#584) | "anlamadım / daha basit / basitçe / çocuğa anlatır gibi / N yaşındaki / formülsüz" modelsiz tanınır; sohbete `SADELEŞTİR` satırı (gündelik dil, önce sezgi + doğru benzetme, terime tek cümle, formül en sonda en çok bir). Tek başına "basit/kolay" sayılmaz | `ai/simplify-request.ts`, `teacher-tutor-run.ts`, `api/ai/chat/route.ts` |
| Konu yalıtımı (#584) | Ders ve konu testi sayfayı aktif konunun bölümüne daraltır; kapsam satırı `prepTopicScopeLine`; omurga kardeş başlık taşımaz. Elle eklenen konunun `added:` kimliği kurulumda gerçek kimliğe çevrilir; tutmayan kimlik ilk konuya değil adıyla konusuna düşer. Haritada kendi adlı kısa bölümü olan konu sonraki numaralı bölümü konumla sahiplenmez (yutulmuş sayılır, yama ister) | `topic-section.ts`, `node/context.ts`, `apply-prep-topics.ts`, `outline-skeleton.ts` `skeletonCoverage` |
| Havuz dersinde soru (#584, #583) | Doğrulanmış `item_bank` soruları oynatma anında serpiştirilir: en az 3, sorusuz en çok 2 ekran art arda, ekran başına bir; kod soru yazmaz; harf önekleri temizlenir ve şıklar dengelenir | `content-pool/lesson-checks.ts`, `serve.ts`, `node/outcome-start.ts` |
| Şıklar sınav düzeyinde dengelenir (#583) | Canlı havuz denemesinde 10/10 A-B, havuzda doğru cevap %56 A. Sıra soru kimliğine bağlı ve deterministik; harf sayıları en çok 1 farklı, art arda 3 aynı harf yok; 4/5 şık, çok cevaplı ve `optionWhy` desteklenir; öncül kümesi, "Hepsi" ve harf atıflı açıklama karıştırılmaz. Sıra kayda (deneme), deneme gövdesine (test) ya da imzalı belirtece (`ord`, seviye kontrolü) yazılır; eski kayıtlar değişmez | `option-balance.ts`, `pool-exam.ts`, `mockQuestionRows`, `teacher-quiz-run.ts`, `mapPoolRows`, `level-check/*` |
| Konu testinin şekli (#583) | Aynı kaynak tablosundan en çok 2 soru **kod kapısı** (20 Ekim'de yalnız ölçümdü; ürün sahibi 6 Kasım'da engellenmesini istedi); tek istisna "istek düşmez": sayı dolmazsa çıkarılan soru en son çare döner (`tableOverflow` günlüğü). 1. soru çekirdek kural (ders formülü → konu adındaki yasa/ilke → kaynak formül satırı → ilk madde; `ÇEKİRDEK KURAL` satırı yazar ve denetçide); her soru ayrı alt başlık (`ALT BAŞLIKLAR`) | `topic-test-shape.ts`, `topicCoreRule`, `quizSetIssues({ subheadings })` |
| Yazılı denemede aynı büyüklük (#583) | Aynı durumda (kökte ≥2 ortak sayı) aynı istenen büyüklük kopya sayılır, konular arasında da. `SOURCE_NUMBER_PRIORITY` eki: kaynak sabite değer verdiyse soru ve çözüm harf değil değer kullanır | `asked-quantity.ts`, `semanticDuplicate`, `teaching-rubric.ts` |
| Sınav sabahı zayıf konu (#582) | "Zayıf · %X" yalnız ölçülmüş ve %75 altında; açık yanlış/yanılgı varsa "Dikkat · N açık yanlış"; ikisi yoksa "Önce bunlara bak" yok. Formül satırı bağıntılarına bölünüp `formulaRelationKeys` ile normalleşir, kâğıtta olan bağıntı tekrar yazılmaz | `cram-sheet.ts`, `src/lib/text/math-normalize.ts` |
| İki şık ipucu (#582) | İstem iki şık metnini ve ayırt edici sözcüklerini taşır; kod ipucunun bunlardan birini ya da iki şıkkı birden andığını ister, ele veren cümle geri çevrilir; bir kez yeniden, sonra iki şıkkı eşit anan kod cümlesi | `twin-question.ts` `twoOptionHintVerdict` |
| Resmî kurulumda tarama (#582) | Tarama yanıtları `prep_id = null` yazılır; kurulum imzalı oturum belirtecini gönderir (`levelScanTokens`), uç yalnız o oturumun `quick_scan` satırlarını yeni hazırlığa bağlar; tahmini net bunları sayar | `level-check/link-scan.ts`, `create/route.ts` |
| /ilerleme yüzdeleri (#582) | "Eksik konular" = konudaki son test/denemenin yanlış oranı, kaynağıyla yazılır; sohbet satırı yüzdesiz; konu bir kez. DNA kartı yalnız hakimiyeti %75 altı kazanımı "zorlandığın" sayar | `weak-topic-rows.ts`, `learning-dna-card.tsx` |
| Sözlüde düğüm içi konu seçimi (#582) | Seçilen konu üretim kaydında düğümü bağlar (`topicId`, `topicTitle`, `sourcePages`, başlık "Sözlü · <konu>"); yalnız sözlü | `node-topic-binding.ts`, `node/generation.ts` |
| Podcast soru-cevap sırası (#582) | Soru satırının ardından aynı konuşmacının işaretsiz cevap satırları öbür sese geçer (metin aynı); dinleyene soru, ikinci soru, adıyla seslenme taşınmaz; tek seste yok; `balanceKerem`'in ilk adımı | `podcast-episode.ts` `handOffSelfAnswers` |
| Video başlığı (#581) | Başlık ve alt başlık `.cp-video-heading` koyu cam şeridinde (`--cp-video-scrim` + `blur(8px)`, `-webkit-` önekli); şerit üst çubuğun içinde, `--cp-top-h` onu sayar | `video-lesson.tsx`, `video-lesson.css` |
| Yeni sekme bağlantısı (#581) | Her `target="_blank"` bağlantı `ExternalAnchor`: Türkçe `sr-only` "(yeni sekmede açılır)", simge `aria-hidden`; çıplak `target="_blank"` yazılmaz (bekçi). Resmî kurulumdaki belge notu kredi değil sayfa hakkı yazar | `external-anchor.tsx`, `own-document-copy.ts` |
| Akışta payda yok (#581) | #553'teki "Adım 1 / ~N" kalktı: ders `building` iken (`writingDone` olsa da) payda ve giriş satırındaki "N adım" yok; mühürde payda kilitli | `activity-duration.ts`, `exam-lesson-steps.tsx` |
| Farklı anlat giriş ekranında biçim etiketi (#586) | Hızlı giriş yazarı istemdeki biçim tarifini ("ilk fikrin kısa adı") başlığa kopyalayınca etiket ayraçla birlikte düşer; ayraçsız gerçek başlık bozulmaz | `rewrite-lead.ts` `dropFormatLabel` |

Bekçi: `paket1-dogruluk-konu.test.ts`, `paket2-sik-dagilimi.test.ts`, `paket2-konu-testi-deneme.test.ts`,
`paket3-yardimci-araclar.test.tsx`, `paket4-gorsel-cila.test.tsx`, `ikiz-sinav-belgeler.test.ts`, `giris-ekrani-etiket.test.ts`.

## Kurucu & Yönetim Merkezi (6 Kasım 2026) — #587–#592

Ürün sahibi: "/admin %100 Türkçe, yalnız kurucuya tam yetkili, alt yönetici atama/kaldırma destekli". Göçler canlıda
(`20261106150000_founder_role`, `20261106163000_yonetim_kullanicilar`, `20261106170000_storage_size_report`).

| Kural | Nerede |
|---|---|
| Rol iki kademe: `founder` (Kurucu) ve `admin` (Yönetici); tek kaynak SQL `is_admin` (founder dahil) ve `is_founder`. Göç yoksa kimse kurucu sayılmaz | `admin-role.ts` (`getAdminRole`) |
| Misafir, öğrenci, askıdaki hesap `/admin*` için 404 (girişe yönlenmez). Her sayfa `requireAdminPage()` ya da `requireFounderPage()` çağırır; düzendeki kontrol tek başına koruma sayılmaz | `admin-guard.ts`, `supabase/middleware.ts` |
| Yalnız kurucu: fiyat, kredi kuralı, özellik anahtarı ve pilot listesi, kur, harcama tavanı, yönetici ekleme/çıkarma, hazırlık/belge kalıcı silme, elle bakım. Eylem `checkFounderActor()` ister. Yönetici bir yöneticinin ya da kurucunun hesabına dokunamaz | `admin-actor.ts`, `user-manage-copy.ts` (`targetAccountProblem`) |
| `/admin/yoneticiler`: e-postayla var olan hesaba yetki; geri alma `revoked_at` (satır silinmez); kurucu çıkarılamaz; her işlem `audit_logs`'a | `admin-team.ts` |
| PIN kapısı: `ADMIN_GATE_PIN_HASH` (scrypt, `scripts/admin-pin-hash.mjs`); HttpOnly, Secure, SameSite=Strict, kullanıcıya bağlı, `APP_SECRET` imzalı 12 saatlik çerez; 10 dakikada 5 yanlış. Tanımsızsa kapı kapalı ve sarı uyarı. PIN'i kurucu kendisi tanımlar | `admin-gate*.ts`, `/admin/kapi` |
| Kullanıcı yönetimi: panelden paket ödeme değildir (ödeme kaydı yok, `trial_until = bitiş`); yıldız düzeltmesi `admin_adjust_stars`, cihaz sıfırlama `admin_reset_device_sessions`; silme öğrencinin kendi silme yolundan (`delete_exam_prep`, `soft_delete_document` + `purgeDeletedDocument`), "SİL" onayı ve sunucuda sahiplik okuması. Yönetici iptalinin kayıt adı `subscription.cancelled_by_admin` (öğrencinin kendi iptali `subscription.cancelled`) | `user-manage.ts`, `kullanicilar/actions.ts` |
| Gelir: `/admin/maliyetler` üç pencere (Türkiye günü); tahsilat = ödendi + sonradan iade edilen, net = tahsilat − iade; gider `readAiSpend`, kur `effectiveUsdTry`; PayTR komisyonu düşülmez. Promosyon kodu yöneticiye açık: tek tür hak (1–90 gün Plus ya da 1–10.000 kredi), 1–1000 kullanım, son gün Türkiye günü sonu | `finance-math.ts`, `promo-actions.ts`, `promo-form.ts` |
| Sistem Sağlığı: DB, depo (`storage_size_report()`), Redis PING, OpenAI `models.list()` (üretim çağrısı yok); "Ölçülemedi" asla "Çalışıyor" sayılmaz. İçerik havuzu aile eşlemesi tek yerde (`content-families.ts`). Elle bakım günlük turun iki işlevini aynı sınırlarla çağırır | `system-health.ts`, `system-probes.ts` |
| Ekranda ham kod yok: işlem adı `labels.ts` (her yazılan eylemin Türkçe adı olmalı), durum kodu `status-labels.ts`, ödeme `PAYMENT_STATUS`. Panelde shadcn `Button` değil `adm-btn`; kenarlık tokenı `--adm-line` | `lib/admin/*` |
| Türkçe bekçisi `yonetim-turkce.test.ts` bütün `src/app/admin` ve `src/components/admin` ağacını tarar (hariç liste boş); İngilizce terim listesi tek yerde `tests/unit/helpers/admin-english-terms.ts` | — |

## Test içi eğitmen ve numaralı kardeş bölümler (6 Kasım 2026)

Telefon denetiminden iki içerik bulgusu çıktı. Birincisi: ders, notun bir sabit için verdiği değeri kullandı; aynı konunun testindeki eğitmen ise genel bilgideki yaklaşık değeri söyledi. İkincisi: özet notta açıkça 1., 2., 3., 4. diye numaralanmış dört bölüm haritada iki konuya eridi. Yeniden açmayın:

| Kural | Nerede |
|---|---|
| **Notun özel kuralları modelsiz çıkar:** sayı ve belirleme sözü ("… alınacak / alınız / kabul edilir / olarak kullanılır / yuvarlanır") aynı satırdaysa kural sayılır; satın alma kullanımı sayılmaz; en çok 6 kural. Sayfa süzgeci veritabanında çalışır (`imatch`: rakam ile söz arasında en çok 120 karakter). Düzenli ifade reddedilirse kaba `ilike` süzgecine geçer, o da düşerse boş liste döner | `source-rules.ts` |
| **Ana hazırlık sohbeti** kuralları her cevapta istemde taşır ("NOTUN ÖZEL KURALLARI", `loadPrepChatGrounding` → `sourceRules`). `SOURCE_NUMBER_PRIORITY` sistem isteminin sabit kısmında durur (belgesiz müfredat modunda yok). Denetçi kuralları kaynak sayar (`tutorVerifyPassages`) | `teacher-tutor.ts`, `teacher-tutor-run.ts`, `chat/route.ts` |
| **Test içi eğitmen** (`/api/learning/exam-prep/coach`) ana sohbetle aynı okuyucudan pasajları (4.000 karakter) ve kuralları alır. Kaynak sayı önceliği sistem iletisinde (`generateJson` `systemAddendum`) ve denetçide (`reviewerAddendum`) durur. Okuma düşerse eğitmen kaynaksız da cevap verir. Rota dosyası yalnız `POST` dışa aktarır; yardımcılar `coach-sources.ts` dosyasındadır | `coach/route.ts`, `coach-sources.ts`, `generate.ts` |
| **Numaralı kardeş bölüm 450 karakteri beklemez:** dosyanın en üst numaralama düzeyinde, aynı önekle ardışık artan en az 3 başlığın her biri, gövdesi en az 80 karakterse ayrı bölümdür (`numberedSibling`). İskelet bu bölümleri ölçer ve ilk harita isteminde listeler; yutulmuşlarsa onarım ister. Liste adımları bölüm sayılmaz: gövdesiz madde ayrılır, bölüm numaralaması ilerlemişken yeniden 1'den başlayan dizi de ayrılır. **Canlı notun bölümleri başlık satırı değil cümleydi** ("2. <konu> … cümlesi."): belgede başka bölüm başlığı yoksa (en çok bir başlık, o da ilk maddeden önce: belgenin adı) ardışık en az 3 numaralı madde de bölümdür (`itemChars`, satır + altı en az 30 karakter); konu adı maddenin öznesini (ilk ayırt edici kelimesini) taşıyorsa maddeyi anmış sayılır (`topicNamesHeading`). Başlıklı belgedeki numaralı olgu listesi bu yoldan geçmez | `outline-skeleton.ts` `markNumberedSiblings`, `numberedItemSections` |
| Birden çok numaralı kardeşi tek adda toplayan konu ya da ünite ("A, B ve C") hiçbirini temsil etmez. Kodun kaydettiği birleştirme (`sourceTitles`'ta konunun kendi adı dışındaki adlar) temsil eder. Aynı sayfayı paylaşan kardeşlerden birini başka adlı bir konu konumla sahiplenemez. Onarım her bölümü ayrı yazınca şemsiye konu çıkar; biri eksik kalırsa şemsiye durur. Yazar kuralı: `NUMARALI KARDEŞ BÖLÜMLER AYRI KONUDUR` | `skeletonCoverage`, `mergeOutlinePatch` (`removed`), `OUTLINE_GRANULARITY_RULE` |
| **Aynı sayfadaki ayrı bölümler kayıtta düşmez** (canlı denemede asıl kök neden buydu): harita tek sayfalık notta 7 konu çıkardı; kayıt her sayfayı tek konuya verdiği için (`exclusivePageRanges`, #247) altısı kopya sayılıp birleşti, sihirbaz tek konu gösterdi. Sayfasız kalan konunun o sayfalarda **kendi başlığı** (iskeletteki numaralı başlık ya da madde; `headingBelongsTo`) varsa ve o başlık kalan hiçbir konunun değilse konu düşmez, sayfayı paylaşır. Başlığı olmayan alt fikir ve gerçek kopya eskisi gibi birleşir. Yalnız 60 sayfaya kadar dosyada (iskelet bütün dosyadan kurulur); okuma düşerse tekil dağıtım aynen kalır; günlük `topic_map_shared_sections`. Ders ve test paylaşılan sayfayı konunun bölümüne daraltır (`topic-section.ts`, başlık satırlarıyla); çok kısa maddede daraltma yapılmaz, kapsam satırı (`prepTopicScopeLine`) yazara öbür konuları bölüm yapmamasını söyler | `shared-page-sections.ts`, `pdf-learning-v2.ts` `persistCourseOutline` |

Bekçi: `test-ici-ogretmen-kaynak.test.ts`, `numarali-kardes-bolum.test.ts`, `ayni-sayfa-bolumleri.test.ts` (örnekler başka derslerden).

## Uyum paketi (7 Kasım 2026) — okumadan onay yok, onay saklanır, aynı sürüm bir daha sorulmaz

Ürün sahibi: "KVKK'yı görünür yap; içine girmeden kutucuğu işaretleyemesin, mecbur içeriği okumak için açsın; bunları
bir yerde saklayalım; önceden okuyup onayladıysa bir daha sormasın; profesyonel sitelerin mantığıyla." Göç
`20261107120000_uyum_paketi.sql` (yalnız ekleme). Yeniden açmayın:

| Kural | Nerede |
|---|---|
| **Okumalı kutu** (`ReadGate`): kutuya ya da metnin adına dokunmak metni pencerede açar; "Okudum, onaylıyorum" metnin sonu görünene kadar kapalı (kaydırma alanında görünmez işaret, `IntersectionObserver`; yoksa kaydırma hesabı); onaylanınca kutu işaretlenir, kanıt döner: `{version, openedAt, confirmedAt, scrolledToEnd}`. Okuduktan sonra kaldırıp yeniden işaretlemek metni bir daha açtırmaz. Sayfa (`/kvkk`, `/kullanim-kosullari`) ve pencere aynı metni çizer: metin `kvkk-text.ts`, `terms-text.ts`, satış metinleri `texts.ts`, kayıt `legal-docs.ts` | `read-gate.tsx`, `legal-doc-body.tsx` |
| **Kayıtta iki ayrı kutu ve yaş**: aydınlatma bir onay değil bilgilendirmedir ("KVKK Aydınlatma Metni'ni okudum ve anladım"), koşullar kabul edilir ("Kullanım Koşulları'nı okudum ve kabul ediyorum"); ikisi bağlanmaz. Yaş beyanı önceden seçilmez (sınıftan tahmin edilmez); 18 altıysa "Velim bu metinleri okudu ve hesap açmama izin verdi" zorunlu. Google ve e-posta yolu aynı kural (`consentIssue`) | `signup-wizard.tsx`, `age-declaration.tsx` |
| **Saklama**: `consent_records` satırı + `evidence jsonb`; yaş beyanı tür `yas_beyani`, ödeme sözleşmesi okuması `satis_sozlesmeleri`. Kayıt ucu hesapla aynı anda yazar (profil satırını auth tetikleyicisi açar), tamamlama ve kurulum hesap verisinden (`legal_consent_evidence`, `age_declaration`) tamamlar. **Kanıtı olmayan onay bugünkü sürüm adına yazılmaz** (eski sekme, eski hesap verisi): öğrenci o metni görmedi. Sunucu kanıtı yeniden doğrular (`validReadEvidence`: bugünkü sürüm, sonuna kadar kaydırıldı, açılış ≤ onay ≤ şimdi, son 7 gün). Sütun yoksa satır kanıtsız yazılır. IP tek yönlü özet | `record-consent.ts`, `consent-evidence.ts`, `api/auth/signup`, `kayit/actions.ts` |
| **Bir daha sorma, değişince sor**: sürüm `LEGAL_VERSIONS` (metnin değiştiği gün). Girişten sonra onay kapısı (`ConsentGate`, kökte) yalnız oturum çerezi olan tarayıcıda `/api/consent/status` sorar (oturum parmak izi + `sessionStorage` 30 dk önbellek); bugünkü sürüm onaylıysa hiçbir şey göstermez. Eksikse kapatılamaz pencere: ne değiştiği (`LEGAL_CHANGE_NOTES`), okumalı kutular, gerekirse yaş; "Şimdi değil, çıkış yap". Metin sayfaları, giriş/kayıt, ödeme dönüşü ve `/e2e` muaf. Okunamazsa kapı açılmaz (öğrenci sunucu hatasıyla kilitlenmez). **Metni değiştiren sürümü de değiştirir**: bekçi metnin özetini sürümle tutar. **Tek istisna, aydınlatma metni** (15 Kasım 2026, Burhan): yeni veri, amaç, alıcı ya da hukuki sebep eklemeyen, var olan bir işlemeyi açıkça yazan değişiklik onay sürümünü değiştirmez (yeniden onay yok); metin tarihi `KVKK_TEXT_DATE` ilerler, gerekçe `KVKK_NON_MATERIAL_REVISIONS`'ta, bekçi özeti metin tarihiyle tutar. İlk kullanım: kişiye özel anlatım ve eksik analizi amacı (m.5/2-c) | `consent-gate.tsx`, `api/consent/status`, `api/consent/accept`, `versions.ts` |
| **18 altı**: beyan edilince ad sıralamada kapalı başlar (`stars_hidden = true`, öğrenci yıldızlar penceresinden açabilir); analitik zaten izinsiz çalışmaz | `hideMinorFromLeaderboard` |
| **Çerez bandı** (Kurul'un çerez rehberi): çerez duvarı yok; "Reddet / Tercihler / Kabul et" aynı boyutta; analitik varsayılan kapalı; tercih `cp_consent` (12 ay, politika sürümüyle), giriş yapmışsa hesaba da yazılır (`cookie_consent_events`) ve başka cihazda yeniden sorulmaz; 12 ay ya da politika değişince yeniden sorulur. Değiştirme her sayfanın altbilgisinden ve Ayarlar'dan. Kategoriler yalnız **Zorunlu** ve **Analitik** (reklam çerezi yok; eklenirse önce politika ve sürüm) | `cookie-banner.tsx`, `cookie-consent.ts`, `api/consent/cookies` |
| **PostHog yalnız izinle**: izin yokken betik hiç yüklenmez; izin geri alınınca `opt_out_capturing` + `reset` + `ph_*` çerez/depolama silinir. Yeni bir analitik araç ya da çerez eklenirse önce `cookie-text.ts` tablosu ve `COOKIE_POLICY_VERSION` | `analytics.tsx`, `cookie-text.ts`, `/cerez-politikasi` |
| **Aydınlatma metni v2**: "Kısaca" (çocuk diliyle 6 madde), Tebliğ'in beş unsuru, sağlayıcılar ve ülkeleri (Supabase, Vercel, OpenAI, Google/Resend, Upstash, Sentry, PostHog yalnız izinle, PayTR), saklama süreleri, 18 altı, m.11 (a–ğ), başvuru (Destek "Kişisel veri başvurusu", `/destek?konu=kvkk`), 30 gün. Yurt dışı aktarım cümlesi `CROSS_BORDER_SCC_NOTIFIED`'a bağlı: standart sözleşme imzalanıp Kurul'a bildirilmeden metin bunu iddia etmez (ürün sahibinin işi; bitince anahtar `true` + yeni sürüm) | `kvkk-text.ts`, `compliance-flags.ts` |
| **Ödemede iki kutu**: (1) Ön Bilgilendirme + Mesafeli Satış okumalı kutu (bu sürümü daha önce okumuşsa metin zorla açılmaz, kutu yine her satın almada işaretlenir); (2) **ayrı** "Hizmetin hemen başlamasını istiyorum… cayma hakkımın bulunmadığını biliyorum" (`PERFORMANCE_CONSENT_TEXT`, m.15/1-ğ ve **h**). Sunucu ikisini de zorunlu tutar (`performanceConsent: z.literal(true)`, `performance_consent_required`), denetim kaydı kanıt ve kutu metniyle | `subscription-cards.tsx`, `parent-pay-form.tsx`, `create-token`, `parent-link/checkout`, `checkout.ts` |
| **Sözleşme örneği**: ödeme kesinleşince (`completed`) satın alma bilgileri + iki metin hesabın e-postasına; hesapsız veli ödemesinde ödemeye geçerken velinin adresine (adres saklanmaz); Ödemelerim'de "Sözleşme örneği" (`/odemeler/sozlesme/[siparis]`, yalnız ödeyen ya da hakkın sahibi) | `purchase-contract.ts`, `paytr/callback`, `mailer.ts` |
| **İade**: uygulama içi bildirimin yanında e-posta; iptal-iade sayfasında "İade talebi nasıl işler". Destek formunda konu türü (Genel, Ödeme ve iade, Hesap ve giriş, Teknik sorun, KVKK başvurusu); tür konunun önüne yazılır (`[Ödeme ve iade] …`, göç yok) | `refund.ts` `emailRefund`, `support/categories.ts`, `support-form.tsx` |

**IP adresi üç biçimde tutulur ve metin bunu söyler (8 Kasım 2026'da düzeltildi; önce "hep özet" yazıyordu):** kötüye kullanım, metin onayı ve çerez tercihi kayıtlarında tek yönlü özet; hız sınırında Upstash anahtarında olduğu gibi (TTL dakikalar-günler); ödemede PayTR'ye ve `audit_logs` ödeme onayı kaydına olduğu gibi (PayTR zorunlu kılıyor, itirazda kanıt). Yeni bir yerde IP saklanırsa önce `kvkk-text.ts`, sonra sürüm.

14 günlük gönüllü iade sözü **verilmedi**: karar ürün sahibinde (bugünkü metin yalnız hatalı ve yetkisiz işlemde iade der). Bekçi: `uyum-paketi.test.ts`,
`uyum-paketi-ui.test.tsx`, `consent-records.test.ts`, e2e `uyum.spec.ts` (bant temiz tarayıcıyla; öbür e2e testleri
`consent-cookie.ts` ile tercihi verilmiş başlar, oturumlu kurulum test hesabının onayını kanıtla verir).

## E-posta ağı (7 Kasım 2026) — yönetimden gönderim, akşam geri sayımı, davet hediyesi

Ürün sahibi: "Resend tarafını sen kur; yönetim panelinden toplu ya da tek kişiye mesaj; sınavı olana her akşam kaç gün
kaldığını yazan e-posta; kayıttan sonra arkadaş davet e-postası; kredi kazanma oradan patlamasın." Göç
`20261107150000_eposta_agi.sql` (yalnız ekleme; **önce göç, sonra kod**: göçsüz kodda yönetim sayfası "okunamadı" der,
cron eski yolda kalır, hiçbir şey düşmez). Yeni cron yok (o gün Hobby'de en çok ikiydi; bugün Pro): her şey `study-reminders` içinde.

| Kural | Nerede |
|---|---|
| **Üç e-posta türü, üç hukuki zemin.** *Hizmet* (bakım, güvenlik, ödeme, hediye yazıldı): hesabı doğrulanmış herkese, izin istemez, çıkış bağlantısı yok. *Hatırlatma* (akşam geri sayımı): hizmet bildirimi sayılır, yalnız **e-postası doğrulanmış** hesaba, her e-postada tek tıkla çıkış (RFC 8058). *Kampanya* (duyuru, yeni özellik, davet çağrısı): yalnız **ayrı ve isteğe bağlı izin** verene, `marketing_email` anahtarı **açıkken**, her e-postada çıkış bağlantısı + gönderen adresi. Anahtar varsayılan **kapalı**: İYS kaydı ve ürün sahibinin onayı olmadan kampanya gitmez | `templates.ts`, `campaign.ts`, `daily-mails.ts`, `feature-flags.ts` `MARKETING_EMAIL_FLAG` |
| **İzin kayıtta işaretli gelmez**, hizmetin kullanımı ona bağlı değil, metin ve sürüm saklanır (`email_preferences.marketing_text_version`); Ayarlar'da tek tıkla açılır/kapanır. Hatırlatma tercihi `profiles.study_reminder_email`'de kalır. Metin değişince `MARKETING_CONSENT_VERSION` değişir | `marketing-consent.ts`, `preferences.ts`, `email-preferences-card.tsx`, `signup-wizard.tsx` |
| **Çıkış bağlantısı imzalı** (`APP_SECRET`, HMAC; oturum gerekmez; süresi dolmaz). **GET hiçbir şeyi değiştirmez** (posta tarayıcıları bağlantıları ön yükler): sayfada onay düğmesi, POST çıkarır. Anahtar yoksa bağlantı üretilemez ve **çıkış sunulamayan hiçbir ileti gönderilmez** | `unsubscribe.ts`, `/eposta/abonelik`, `/api/email/abonelik` |
| **Akşam geri sayımı** `pickReminder` içinde `countdown` türü: son 30 gün **her akşam**, sonrasında **haftada bir** (120 güne kadar), son 3 gün eski `exam_soon` (daha sert). Yalnız yolunda bitmemiş adım olan ve **bugün çalışmamış** öğrenciye (`studiedToday` yoksa son 12 saatteki etkinlikten türer). E-posta büyük gün sayısı + konu + tek cümle + "Çalışmaya devam et"; Resend `Idempotency-Key` `reminder-<kullanıcı>-<gün>`: iki cron çalışması çift e-posta üretmez | `study-reminder.ts` (`countdownDue`), `cron/study-reminders`, `renderReminderMail` |
| **Yönetimden gönderim** (`/admin/eposta`, yalnız kurucu, PIN kapısı): tek kişi (adres), toplu *hizmet duyurusu* ya da *kampanya*; hedef kitle plan (hepsi/ücretsiz/ücretli), kayıt tarihi, sınavına en çok N gün kalanlar; yer tutucular `{ad}` ve `{gün}` (`{gün}` yalnız sınav tarihi olan hedef kitlede). Önizleme sayıyı ve maskeli örnek adresleri gösterir; **onaylanan sayı gönderim anında yeniden sayılır, arada değiştiyse gönderilmez**. "Kendime deneme gönder" önce. Hizmet duyurusu kampanya gibi okunuyorsa yumuşak uyarı | `eposta-actions.ts`, `campaign.ts`, `email-composer.tsx` |
| **Kuyruk**: alıcılar SQL'de satır satır sahiplenilir (`FOR UPDATE SKIP LOCKED`), 100'erli Resend paketiyle gider (`/emails/batch`, permissive: bozuk adres yalnız kendi satırını düşürür), her tur ≤ ~45 sn; yarıda kalan gönderim kaldığı yerden sürer (sahiplenip 15 dk dönmeyen satır geri alınır); iki istek aynı alıcıyı almaz. **Kota dolarsa gönderim durur, bekleyenler kuyruğa döner, kimse kaybolmaz** (ücretsiz Resend: günde 100, ayda 3.000; büyüyünce plan yükseltilir). Her gönderim `audit_logs`'a | `send-batch.ts`, `email_campaign_*` işlevleri |
| **Davet e-postası** kayıttan en az 6 saat sonra, **yalnız kampanya izni verene** ve anahtar açıkken, bir kez (`email_events` `once:referral_invite`: önce satır, sonra gönderim; düşerse satır silinir, ertesi akşam yeniden). İzni olmayana gitmez; onlara uygulamadaki davet kartı yeter. **Hediye bildirimi** (davet edene "arkadaşın ilk çalışmasını yaptı") hesap bilgisidir, izin istemez, içinde yeni davet çağrısı yok | `daily-mails.ts`, `renderReferralInviteMail`, `renderReferralGiftMail` |
| **Davet hediyesi patlamasın**: (1) `referral_gifts` anahtarı kapatılırsa yeni hediye yazılmaz (bekleyenler sonraki harcamada yazılır); (2) **küresel günlük tavan** `referral_gift_days` (varsayılan 150 çift, `metadata.daily_cap`): sayaç `INSERT … ON CONFLICT … WHERE gifts < tavan` ile **yarışsız** artar, cüzdan kilidinden sonra alınır; tavan dolunca davetli sonraki çalışmasında yeniden denenir, kimse hakkını kaybetmez; (3) hediye fonksiyonu **öğrencinin harcamasını asla düşürmez**; (4) eski korumalar duruyor: doğrulanmış hesap, takma ad (Gmail nokta/+etiket) koruması, davet eden en çok 3 hediye, iki cüzdan ilk hediyeden önce birlikte kilitlenir. En kötü günlük bedel = tavan × 90 kredi × 2 taraf. Kokpit: `/admin/eposta` "Davet programı" kartı (davetle gelen, hediyesi yazılan, bugün/tavan, en çok davet edenler) ve **tavan formu** (`saveReferralGiftCap`, 1–2000, yalnız kurucu; anahtarın açık/kapalısı Özellik Anahtarları'nda) | göç `20261107150000` `grant_referral_gift`, `referral_admin_stats`, `referral-cap-form.tsx` |
| Hesap silinince `email_preferences` ve `email_campaign_recipients` satırları da gider; `/eposta/*` onay kapısından muaf (çıkış bağlantısı oturumsuz çalışmalı); `/admin/sistem` "E-posta ağı" ve "Davet hediyesi günlük tavanı" satırları | `account-deletion.ts`, `consent-gate.tsx`, `schema-probe.ts` |

**Ürün sahibinde kalanlar (kod değil):** Resend planı (ücretsiz günde 100; öğrenci sayısı artınca Pro), kampanya e-postası
açılmadan **İYS kaydı** ve `marketing_email` anahtarının açılması (Özellik Anahtarları), isteğe bağlı Resend webhook'u
(teslim/geri dönme izleme; sırrı Vercel'e yapıştırmak ürün sahibinin işi). Bekçi: `eposta-agi.test.ts`, `eposta-agi-sql.test.ts`
(göçü PGlite'ta koşar: hedef kitle, kuyruk, tavan, kapatma anahtarı).

## Dönüşüm paketi (7 Kasım 2026) — hedef kitle sekmeleri, kayıtsız vitrin, ilk adım başlatıcısı, koç katmanı

Ürün sahibi: "Ziyaretçiden kayıta, ilk 60 saniyede derse, içeride kalmaya giden omurga; ana sayfada sıfır model maliyeti;
sabit senaryo kelimesi yok; 375 ve 360 px'te taşma yok; %100 Türkçe." Tek PR. Yeniden açmayın:

| Kural | Nerede |
|---|---|
| **Dört hedef kitle sekmesi** (`lise`, `yks-lgs`, `universite`, `akademik`): kahramanın rozetini, alt cümlesini ve birincil düğmenin hedefini (`/kayit?hedef=…`) değiştirir; `?hedef=` ya da `utm_campaign/utm_content/utm_term` içindeki anahtar kelime (tyt, lgs, kpss, vize, lise…) sekmeyi açar. Adres `replaceState` ile güncellenir; sayfa önbellekten gelmeye devam eder (`page.tsx` `searchParams` okumaz, O12). Başlık (H1) sekmeye göre değişmez (`public.spec` "Notunu yükle"). Her cümle bugün üründe çalışan bir şey: YDT yok (üründe yok), video "Plus'ta" etiketli, rakip adı yok (**Faz 9, 20 Kasım 2026:** sekmeler ve turun branş şeridi tek seçicide birleşti; aşağıdaki Faz 9 bölümü) | `landing-showcase.ts`, `audience-hero.tsx`, `audience-picker.tsx` |
| **Kayıtsız canlı vitrin** (`#lp-showcase`): seçili profilin ders önizlemesi (formül kartı, sınav tuzağı, hafıza çivisi — ürünün `exam_trap_card` / `memory_hook_card` alanlarıyla aynı), ardından aynı konunun 5 şıklı sorusu; şıklar tıklanır, "🤔 İki şık arasında kaldım" **üründeki gibi** iki şıkkı işaretleyip farkı hatırlatır (cevabı söylemez, şık elemez), cevaptan sonra koç cümlesi + çözüm adımları, sonra kayıt köprüsü. **Hiç ağ isteği yok**; dört örnek evrensel matematik/istatistik kuralı (mutlak değer, ardışık yüzde, aykırı değer–medyan, işçi problemi), uydurma istatistik ("öğrencilerin %78'i") yok | `interactive-showcase.tsx`, `landing-showcase.css`, bekçi `landing-showcase.test.ts` (ipucu cevabı içermez, çift ⊂ şıklar, `fetch(` yok) |
| **Kayıt ön seçimi**: `/kayit?hedef=` yalnız boş alanları doldurur (lise → "Okul sınavları" + 9-12 kesikli çerçeve; yks-lgs → "YKS hazırlık", 8. sınıf seçilince LGS'ye döner; universite → "Üniversite" + "Üniversite vize ve final"; akademik → "Mezun" + "KPSS hazırlık"). Yeni sınıf seçeneği **"Üniversite"** (`curriculumFor` → ders listesi boş, Müfredatım "Dersinin adını yazarak kur") ve yeni hedef **"Üniversite vize ve final"**; sınıf ızgarası `grid-cols-3 sm:grid-cols-5` (e2e `.grid-cols-3 button` ilk çipe tıklamaya devam eder) | `signup-preset.ts`, `signup-wizard.tsx`, `signup.ts`, `exam-catalog.ts` |
| **İlk adım başlatıcısı** (`/ogretmen`, yalnız hiç hazırlığı yokken; 19 Ekim'deki tek "İlk hazırlığını kur" kartının yerine): "Hoş geldin {ad}! 🎯 {hedef} hedefin için ilk adımı 30 saniyede atalım" + üç kapı: notunu yükle (`/deneme-sinavlari/olustur`), hazır müfredat (resmî kurulum `resmi/kurulum?sinav=…` ya da `curriculumPick` ile dolu istemli kurulum; düzeye göre en çok 4 ders çipi, üniversitede çip yok), soru çöz (`/soru-coz`). "Şimdilik gizle" yalnız sekme oturumu (`sessionStorage`). Konu listesi yok, yalnız sınav/düzey adı ve dersler | `first-step.ts`, `first-step-launcher.tsx`, `first-step-launcher.css`, fikstür `/e2e/ilk-adim` |
| **Koç katmanı** (modelsiz, deterministik): testte ve doğru/yanlışta canlı seri rozeti (2'den başlar: "⚡ 2'de 2!", 3-4 "🔥 N'te N seri!", 5+ "🚀 … kusursuz seri"; sayıya ek Türkçe okunuşa göre `locativeSuffix`), cevaptan sonra koç cümlesi (ipucuyla doğru → ipucuyu över; seri ≥3 → seriyi; ilk denemede → "Nokta atışı"; yanlış → "Moral bozmak yok…", azar yok; kısmen doğru ayrı), derste adım kıvılcımı (tuzak/formül içeren adım bitince, son adıma girince; adımın başında kendi yerinde, 28 Kasım 2026'dan beri o adım boyunca). Seri yalnız **kilitlenmiş** cevaplardan sayılır; zamanlı denemede yok. Sarı yalnız seride (tasarım kuralı); hareket azaltmada animasyon yok. "+N net" gibi tutulamayan söz yok (bekçi) | `coach-reactions.ts`, `coach-chrome.tsx`, `coach.css`, `exam-quiz-play.tsx`, `exam-node/quiz.tsx`, `true-false-focus-card.tsx`, `exam-lesson-steps.tsx` |

Bekçi: `landing-showcase.test.ts`, `coach-reactions.test.ts`, `first-step-launcher.test.tsx`, `signup-preset.test.ts`,
`marketing-claims.test.ts` (yeni yüzeyler listede), e2e `donusum.spec.ts` (375 ve 360 px taşma 0, dokunma ≥ 36 px, vitrin uçtan
uca ağ isteği olmadan, kayıt ön seçimi, başlatıcı).

## Kurulum ve test ekranları (8 Kasım 2026) — eğitmen, zorluk, tarih adımı, resmî müfredat

Ürün sahibi dört ekranı fotoğrafla gösterdi: "eğitmen gösterişsiz, başka soruya geçince eski konuşma duruyor, kısa ve
öğretici değil; zorluk sürgüsü sona gelmiyor ve İleri seçsem de sorular basit; müfredat seçimi özensiz ve karışık;
günlük çalışma süresiyle sınav tarihi birbirine karışmış". Yeniden açmayın:

| Kural | Nerede |
|---|---|
| **Eğitmen her soruda kendi sohbetini görür**: mesaj `q` (soru sırası) taşır; sonraki soruda önceki konuşma ekrandan kalkar, geri dönülünce görünür; modele yalnız o sorunun konuşması gider (`threadFor`). Eski "📌 Soru N için soruluyor" ayracı ve "sohbet silinmez" kararı **değişti** | `exam-node-coach.tsx` |
| **Eğitmen öğretir**: `COACH_TEACHING_RULE` (tanım → neden → FARKLI küçük örnek → bu sorudaki ipucu → tek kontrol sorusu; ipucu isteğinde tek ipucu; doğru şık söylenmez), cevap 5-12 cümle, `- ` maddeleri, **kalın** terim; sınır 800 → 2200 karakter; cevap Markdown'la çizilir. Hızlı istekler: "Bilmiyorum, sen anlat" (adı testlerde), "Bir ipucu ver", "Örnekle anlat". Route dosyası yalnız `POST` dışa aktarır: kural `coach-sources.ts`'te | `coach-sources.ts`, `coach/route.ts`, `node-coach.css` |
| **Zorluk gerçekten uygulanır**: hazır müfredat testi (havuz) önceden zorluğa hiç bakmıyordu; havuzda her ünitede kolay/orta/zor ~eşit (canlı: 4.389 / 4.395 / 4.393). `pickByDifficulty`: ileri → zor, orta, kolay; kolay → kolay, orta, zor; orta → orta, zor, kolay; kazanım dengesi katman içinde. Model yazan testte zorluk zaten istemdeydi (`DIFFICULTY_LINE`) | `content-pool/serve.ts`, `node/pool-start.ts` |
| **Zorluk seçimi sürgü değil üç kart** (ad + anlam + seviye çubukları, radyo grubu, ok tuşları). Sürgü `.cp-field input` dolgusunu alıp sona ulaşmıyordu | `difficulty-picker.tsx` |
| **Tarih adımı kartlara ayrıldı**: tarih kartı (seçili tarih + "N gün kaldı", beş hızlı seçim ızgarada, her zaman açık takvim; bugün çerçeveli, resmî günler noktalı; geçmiş aya gidilmez), resmî sınav tarihleri ayrı açılır bölüm (sınav türü seçilmediyse kapalı), günlük süre ayrı kart, saat/yer ayrı kart. `DateStep` dışa aktarılır (fikstür `/e2e/kurulum`) | `exam-create-wizard.tsx`, `exam-create-wizard.css` |
| **Resmî müfredat paneli**: numaralı adımlar (sınıf/sınav → ders → yazılı → [YKS bölümü] → senaryo) bağlantı çizgisiyle, konu haritası ayrı kartta, sayılar üç kutuda, birincil "Bu konularla devam et". Radyo adları ve `official-summary` metni e2e'nin dayandığı adlar: değişmedi | `official-curriculum-panel.tsx`, `official-curriculum.css` |

Bekçi: `kurulum-ve-egitmen-8-kasim.test.tsx`, `paket1-tutor-scratchpad.test.tsx`, e2e `kurulum-gorsel.spec.ts` (375/360 px taşma 0,
dokunma ≥ 40 px, tarih özeti, eğitmen sohbeti soruya bağlı), `mufredat.spec.ts`. Telefonda kök düzendeki 36 px tabanı
(`mobile-tap-targets.css`, `:root` + sınıf) eğitmen çiplerini eziyordu: kural `.cp-exam-coach .cp-coach-asks` ile daha özgül.

## Ana ekran ve Çalışma Stüdyosu (8 Kasım 2026) — sohbet alanında satış yok, stüdyolar kendi sekmesinde

Ürün sahibi iki turda: (1) "Plus kartı altta kalıyor, mod düğmeleri ortalanmıyor, yükselt bandı düğmelerin arkasında;
kabul edilemez" (#604). (2) "Plus ile bu ay kartını oradan tamamen kaldır; orası öğretmenle konuşma alanı. Araçlar
sekmesinin adı Çalışma Stüdyosu olsun, doğrudan özelliklerimizi kullanacak şekilde, daha iyi kartlarla." Stüdyo
kartları ana ekrandan da kalktı (ürün sahibinin seçimi). Yeniden açmayın:

| Kural | Nerede |
|---|---|
| **Ana ekran yalnız öğretmenle sohbet** (**13 Kasım 2026'da değişti:** hazırlığı olan öğrencinin boş ana ekranı beş parça — sınav şeridi, konu halkası, metin bloğu, ince yazma çubuğu, yeni üst çubuk; ayrıntı `cortex-plus/docs/design-system.md` "Ana ekran" ve skill'in "Depo kararları" madde 8. Aşağıdaki satır hazırlığı olmayan hesabın boş durumu için geçerli kalır): selam, Başla ve hiç hazırlığı olmayan öğrenciye ilk adım kartları. Plus kartı, stüdyo kartları, yazma alanının yanındaki kart (`UpgradeAside`, silindi), sohbet sonundaki bant ya da satır **yok**. Plus yalnız üst çubuktaki düğmede; kota dolunca kredi kapısı | `ogretmen/page.tsx`, `chat-panel.tsx` |
| **"Araçlar" sekmesinin adı "Çalışma Stüdyosu"** (adres `/araclar` aynı); telefonun alt menüsünde `shortLabel` "Stüdyo". Sayfa sekmesiz ve aramasız: başta 8 stüdyo (`StudioGallery`), sonra interaktif laboratuvarlar, hesap araçları, kısayollar | `student-shell-nav.ts`, `tools-hub.tsx` |
| **Stüdyolar tek kaynak** `STUDIOS`: her biri kendi vurgu rengiyle (sarı yok), büyük 3B simge, iki kısa bilgi (bugün çalışan özellik, söz yok), "Başla"; ücretsizde yalnız `PLUS_ONLY_ACTIONS` işleri "Plus" rozeti ve "İncele". Masaüstünde 3 sütun ve ilk kart geniş; 900 px altında 2 sütun, öne çıkan iki kart tam satır; 560 px altında tek sütun, simge solda | `lib/parity/studios.ts`, `studio-gallery.tsx`, `studio-gallery.css` |
| **Sabit besteci arkasını örter** (`::before` geçişi + zemin); mod düğmeleri `safe center`; sohbet sütunu 48rem ortada; kartlı ana ekran sabit yükseklikte kabuk (`.cp-sor-root:has(.cp-sor-hero--rich)`, önce vh sonra dvh), kayan yalnız kart kutusu; ölçülen boşluğa geçiş payı (+2.5rem) ve `scroll-padding-bottom` | `parity-shell.css` sonu |
| Öğrencinin mesaj balonu okunur (yazı rengi zemin rengiydi); "Geri / Yeni sohbet" satırı sütun hizasında, 44 px | `parity-shell.css` |
| **Üst menü tablette (768–1179 px) yalnız simge** (yazılar simgelerle çakışıyordu; ad `title` ve ekran okuyucuda); telefonda yandaki "Daha fazla" yalnız simge | `sor-shell.tsx` `.cp-sor-topnav-label` |

Fikstürler `/e2e/ana-ekran` (`?durum=sohbet`, `?plan=plus`, `?hazirlik=1`) ve `/e2e/studyo` (`?plan=plus`). Bekçi:
`ana-ekran-8-kasim.test.tsx`, e2e `ana-ekran.spec.ts` (375, 360, 768, 1024, 1280 px: taşma 0, ana ekranda Plus ve
stüdyo kartı yok, son içerik geçişin üstünde, mod düğmeleri ortada ve kırpılmıyor; stüdyo sayfasında 8 kart, her
birinin ortası tıklanınca kartın kendisi). E2E'yi tam birim paketiyle aynı anda koşmayın: yük altında sayfa açılışları
zaman aşımına düşüyor.

### İç ekranlar turu (8 Kasım 2026) — canlıda gezilip bulunan beş kusur

| Kusur | Kural | Nerede |
|---|---|---|
| Kayıtlı sohbet açılınca son satır (devam önerileri) yazma alanının arkasında kalıyordu: son satıra `scrollIntoView({ block: "end" })` deniyordu, satır yazma alanının altına oturuyordu; telefonda formül yazısı sonradan yüklenip içeriği uzatıyordu | Açık sohbette kabuk sabit yükseklikte, kayan mesaj kutusu; sona kaydırma kutunun kendisinde; öğrenci yukarı kaydırmadıkça içerik büyüdükçe (Mutation/ResizeObserver) sona yapışık kalır; yazma alanının ilk ölçümünde yeniden sona iner | `chat-panel.tsx` (`scrollThreadToEnd`, `stickToEndRef`) |
| İlerleme'nin beşgeninde "Tempo & Düzen" solda kesiliyordu | Yan etiketler dışa hizalı (`start`/`end`), çizim kutusu iki yana 104 birim genişler, etiket 13 SVG birimi | `prep-radar-chart.tsx` |
| Stüdyo sayfalarında altın ışık ve boş kutu gibi CSS çizimi (`ls-world`); renkler kartlarla uyuşmuyordu; kullanılmayan tırnaklı yazı yükleniyordu | Başta kartın 3B simgesi, adı ve cümlesi (`StudioHero`, `STUDIOS`'tan); `--ls-accent` kart rengiyle aynı; birincil düğmeler ve ilerleme çubukları stüdyonun renginde (altın yok); geri bağlantısı "Çalışma Stüdyosu" | `studio-shared.tsx`, `learning-studio.css` |
| Yanlışlar Defteri'nde altın birincil düğme ve "quiz" | Mavi düğme, "İlk testini çöz" | `mistake-notebook-view.tsx` |
| Son soruya cevap gelmemiş sohbette tekrar sorma yolu yoktu | Son mesaj öğrencinin sorusuysa "Bu soruya cevap gelmedi · Tekrar sor" (`regenerateLast`) | `chat-panel.tsx` `.cp-sor-unanswered` |

Fikstür `/e2e/ic-ekran` (`?ekran=radar|test|defter`), `/e2e/ana-ekran?durum=cevapsiz`. Bekçi: `ic-ekran-duzeltmeler.test.tsx`,
e2e `ana-ekran.spec.ts` (sohbet elle kaydırılmadan sona iner; beşgen etiketleri kesilmez).

## Sohbet öğretim dili ve genel tekrar destesi (8 Kasım 2026)

Ürün sahibi: "AI öğretmenle konuşurken balonlar çok sade; önemli yerler farklı renk ve yazı tipiyle akılda kalıcı
olsun." Dersin işaretleri sohbete taşındı; ek model çağrısı yok. Ürün sahibinin kararları: canlı ölçüm (1 $ onayı;
harcanan ~0,015 $), ezber kodunda el yazısı, sohbetten "Tekrarıma ekle" ile **genel tekrar destesi**. Yeniden açmayın:

| Kural | Nerede |
|---|---|
| Öğretmen yazarken işaretler: `==kilit bilgi==` (cümlenin İÇİNDE 1-6 kelime, asla bütün cümle; cevapta en çok 2), `**terim**`, alıntı satırıyla başlayan kutular (`> 📌 Sınav ipucu:`, `> ⚠️ Sık hata:`, `> 💡 Benzetme:`, `> 🤔 Neden böyle?`, `> 🧠 Ezber kodu:`), `$$formül$$`, numaralı adımlar. Kavram anlatan cevapta en az 1, en çok 2 kutu; selamlaşma ve kısa cevapta hiç işaret yok. Ana sohbet ve hazırlık sohbeti aynı metni okur; JSON'lu hazırlık yolu okumaz | `teacher-tutor.ts` `CHAT_TEACHING_MARKUP`, `chat/route.ts` |
| Çizici: `==…==` → `<mark class="cp-key">` (iç kısım boşlukla başlayıp bitmez, "=" taşımaz: "a == b" vurgu değil); `>` blokları etiketiyle kutu, etiketsiz alıntı sade alıntı; kutunun içi yeniden çizilir; ardışık numaralı bloklar tek liste (`start`'lı Türkçe sıra sayısı listesi olduğu gibi); çıktı kaçışlı. Akış sürerken eşleşmemiş `==` gizlenir | `markdown-core.ts`, `stream-markdown-mask.ts` |
| Görünüm: balonun solunda öğretmen çizgisi, terim mavi, kilit bilgi turuncu fosfor (çizilerek gelir), kutular renkli (sınav ipucu turuncu, sık hata kırmızı, benzetme mavi, neden turkuaz, ezber kodu mor ve el yazısı), formül kartı, adımlar bağlı dairelerle | `chat-teaching.css` |
| **Akılda kalsın:** cevabın sonundaki `> ✅ Akılda kalsın:` kutusu (1-3 madde, her maddede bir kilit bilgi) cevaptan ayrılır, yeşil kartta çizilir; "Tekrarıma ekle" maddeyi boşluk doldurma kartına çevirir (ilk `==…==` boşluk, cevap odur; kilit bilgisi olmayan madde kart olmaz, uydurulmaz) | `remember-facts.ts`, `remember-card.tsx`, `TutorReplyView` |
| **Genel tekrar destesi:** tablo `general_review_cards` (göç `20261108120000`, canlıda; satır güvenliği açık, politika yok, yalnız sunucu); aynı kart ikinci kez eklenmez (`card_key`); 1-3-7-14 gün, Bildim bir basamak, 14. günde bilinen öğrenildi, Bilemedim 1. güne; aynı gün ikinci yanıt basamağı yeniden oynatmaz. Uç `/api/review/deck` (POST ekle, PATCH yanıt), sayfa `/tekrar` (Suspense yok), Çalışma Stüdyosu'nun başında "Tekrar destem" kartı (destede kart varsa). Hesap silinince `purgeUserData` siler | `general-review.ts`, `review-deck-session.tsx` |
| Alıntı eşleştirme (`normalizeForMatch`) ve seslendirme (`plainForSpeech`) `==` ve kutu simgelerini yok sayar | `document-answer-verification.ts`, `chat-panel.tsx` |

Ölçüm (yerel, `tests/unit/_tmp/sohbet-dili-olcum.test.ts`, gpt-6-luna, 16 soru, 3 tur): ilk turda model kilit bilgiyi bütün
cümleye koyuyordu (20 maddeden 3'ü karta dönüşüyordu); kurala "Doğru/Yanlış" örneği eklenince 18 maddeden 15'i. Kutu
kuralı "değer kattığında" iken kutu çıkmıyordu; "en az 1" ile kavram anlatan her cevapta bir kutu. Fikstür
`/e2e/ana-ekran?durum=ogretim` (ölçümden iki gerçek cevap). Bekçi: `sohbet-ogretim-dili.test.ts`,
`genel-tekrar-destesi.test.tsx` (göçü PGlite'ta), e2e `ana-ekran.spec.ts` ("öğretim dili").

### Soru Çöz, hazırlık yolu ve hazırlık kartı (8 Kasım 2026, aynı tur)

| Kural | Nerede |
|---|---|
| Çözücünün "akılda kalacak kısa kuralı" (`tip`) üretiliyordu ama ekranda hiç gösterilmiyordu: artık "Akılda kalsın" kartında; sınav tuzağı sohbetin "Sık hata" kutusu görünümünde. Sohbete kaydedilen çözüm de aynı biçimde (`> ⚠️ Sık hata:`, en sonda `> ✅ Akılda kalsın:`) | `question-solver.tsx`, `solution-markdown.ts` |
| Çözücünün istemi **değişmedi**: kuralın kilit kısmını `==…==` ile işaretletmek denendi (canlı, 4 soru, ~0,002 $): 4 kuralın 3'ü ya bütünüyle işaretlendi ya da kısaltılıp bozuldu ("Kökler toplamı"). Kural tam yazılır; kart düğmesi yalnız kilit bilgisi işaretli maddede çıkar | `question-solver.ts` |
| Yol adımları türünün rengini taşır (Çalışma Stüdyosu renkleri, `data-kind`); kilitli adımda tür simgesi soluk ve köşede küçük kilit (önce bütün kilitliler aynı gri kilitti) | `exam-prep-home.tsx` `NodeGlyph`, `parity-shell.css` |
| Sıradaki adım kartında "Devam et" üstte tam genişlik, iki seçim düğmesi altta (önce "Başka Bir Konu veya Etkinlik Seç" üç satıra sıkışıyordu) | `.cp-path-next--focus` |
| Sınavlar kartında sınav tarihi varsa kalan süre çipi; mavi ışıklı yüzey | `exam-prep.tsx` `PrepCard`, `prep-cards.ts` `dated` |

Fikstür `/e2e/ic-ekran?ekran=cozum|yol`. Bekçi: `genel-tekrar-destesi.test.tsx`, e2e `ana-ekran.spec.ts`.

### Kurucu hesabıyla tur (8 Kasım 2026) — sekiz onaylı öneri, altı kusur

Ürün sahibi yerleşik tarayıcıda kurucu hesabıyla baktı ("premium hesapta değişmemiş"): sekme eski kodu taşıyordu,
yenileyince yeni sürüm geldi (kod hesaba göre değişmiyor). Aynı hesapla bütün sayfalar gezildi; sekiz öneri onaylandı.
Yeniden açmayın:

| Kural | Nerede |
|---|---|
| **Sohbet altı tek satır:** kaynak seçimi tek hap (🔒 Yalnızca belgem / 📄 Belgem + genel bilgi / 🌐 Genel sohbet; dokununca açıklamalı menü, Escape kapatır), mod düğmeleri ve "Ders seç" aynı satırda; telefonda en çok iki satır. Açık sohbette sınav geri sayım şeridi gizli. Telefonda okuma alanı 212 → 349 px. Sınav sohbeti (`examChrome`) eski düzende | `source-mode-pill.tsx`, `chat-panel.tsx` `.cp-sor-controls`, `chat-teaching.css` |
| **Öğretmen imzası ve balon:** öğretmen cevabı "Cortex öğretmen" imzasıyla başlar; öğrencinin balonu açık mavi geçiş; öneri çipleri simgeli ve türüne göre renkli (🧩 basit, 🔁 örnek, ✅ test — "Beni test et" belirgin) | `chat-panel.tsx` `FOLLOW_UPS`, `chat-teaching.css` |
| **Soru Çöz stüdyo dilinde:** Çalışma Stüdyosu kartıyla aynı 3B simge, ad ve renk; "← Çalışma Stüdyosu"; büyük fotoğraf alanları ve "Çöz" stüdyonun renginde; günlük fotoğraf hakkı yalnız ücretsiz hesapta | `solver-hero.tsx`, `soru-coz/page.tsx`, `question-solver.css` |
| **Yol önce:** hazırlık sayfasında sınav sabahı kâğıdı ve paylaşım yolun ve deneme kartının altında (telefonda yol ikinci ekranda başlıyordu) | `exam-prep-home.tsx` `PrepShareTools` |
| **Haftalık anket şerit:** "📝 Haftalık 1 dakikalık soru · Yanıtla"; dört soru basınca açılır, × "Şimdi değil" | `weekly-survey-card.tsx` `expanded` |
| **Stüdyo seçimleri kendi renginde** (`--ls-accent`; altın yok); podcast'te "🎧 Örnek bölümü dinle" başlığın altında küçük hap (`StudioEntry` `belowHero`) | `learning-studio.css` `.ls-seg`, `podcast-studio.tsx` |
| **Sınavlar kartında sıradaki adım:** türün renginde nokta, "Sıradaki · Tür", adım adı (iki satır), "~N dk"; "Devam et" doğrudan o adıma. İlk `ready` düğüm sıra numarasıyla; ücretsiz hesapta Plus adımı atlanır (`pathSkipKinds`, hazırlık sayfasıyla aynı karar); sınavı geçmiş kartta yok. Adım adı tek kaynaktan (`nodeHeading`) | `prep-cards.ts` `nextPrepStep`, `node-heading.ts`, `exam-prep.tsx` `PrepCard` |
| Gezide bulunan: tablette (768–1179 px) kurucu çipi "Daha fazla"nın üstüne biniyordu (çip kısa adıyla, menü ortada); kamp teklifi kurucuya ve Plus'a "Plus Haftalık'a bak" diyordu (`shell.account.showsUpgradeChrome` de şart); İlerleme beşgeninde ortadaki yüzde noktayla karışıyordu (zemin rengi çevre, etiket 14 px); Krediler sekmesi "Limitler" diyordu (sayfa ve sekme "Kullanım limitleri"); Yanlışlar Defteri'nde altın düğmeler (mavi) | `parity-shell.css`, `[prepId]/page.tsx`, `krediler/page.tsx`, `mistake-notebook-view.tsx` |

Fikstür `/e2e/ic-ekran?ekran=soru|sinavlar|podcast`, `/e2e/ana-ekran?durum=ogretim`. Bekçi: `premium-ic-ekranlar-8-kasim.test.tsx`,
`weekly-survey.test.tsx`, e2e `ana-ekran.spec.ts`.

**İkinci tur (aynı gün, ürün sahibi: "kendini kullanıcı yerine koy; fazlalık, düzeltilecek ve eklenecek yerleri hallet").**
Menüdeki bütün sayfalar ve hazırlığın alt sayfaları kurucu hesabıyla, telefonda, koyu ve açık temada gezildi:

| Kural | Nerede |
|---|---|
| **Açık tema:** yeni parçalar koyu tema için beyazla karıştırılmış yazı kullanıyordu (Soru Çöz çipleri, kartın "Sıradaki" etiketi, gün çipi okunmuyordu; kaynak menüsünde koyu zeminde koyu yazı). Renkler token'dan; açık tema düzeltmeleri `:root:not(.dark)` altında | `parity-shell.css`, `question-solver.css`, `chat-teaching.css` |
| **İlerleme beşgeni:** her eksenin adı ve yüzdesi altta okunur listede; telefonda çizimde ad yerine numara ve çizim boş yan payı kadar büyür (ad 8 px'e iniyordu). "Uydurma yükseliş yok" cümlesi kalktı | `prep-radar-chart.tsx` `.cp-radar-legend`, `.cp-radar-num` |
| **Ayarlar penceresi** telefonda tam genişlik (solda bulanık başlık paneli 283 px'e sıkıştırıyordu) | `.cp-profile-scrim` |
| **Profil:** listede "Ayarlar" ikinci kez durmuyor (kartın düğmesi kalır); menü adları sayfa adlarıyla aynı ("Kullanım limitleri", "Abonelik") | `profile-panel.tsx`, `sor-shell.tsx`, `student-shell-nav.ts` |
| **Boş durum düğmesi** mavi birincil (`cp-empty-action`); altın sınıf öğrenci kabuğunda yüklenmiyor, "Plus planları" düz yazı kalıyordu | `empty-state.tsx` |
| **Müfredat ve resmî sınavlar:** kart dersin simgesi ve renginde (yalnız görünüm, addan; konu listesi değil), "Başla →" hapı | `exam-catalog-pages.tsx` `SUBJECT_LOOK` |
| **Çalışma Stüdyosu:** laboratuvarlar "Laboratuvar" etiketli (önce "Hesap"); kısayollar dört büyük kart yerine tek satır hap (menüyü tekrar ediyordu) | `tools-hub.tsx` |
| Küçükler: Belgelerim'de ikincil işler simgeli hap; Sınıflar emekli öğretmen paneline gönderme yapmıyor ("arkadaşının paylaştığı kodla"); katılım kodu ipucu küçük harf; Düello'da tek robot simgesi | `dokumanlar/page.tsx`, `siniflar/page.tsx`, `join-class-form.tsx`, `new-duel-button.tsx` |

Bekçi: `premium-ic-ekranlar-8-kasim.test.tsx` ("ikinci tur"), e2e `ana-ekran.spec.ts` (beşgen: gizli ad sayılmaz).

**Üçüncü tur (aynı gün, ürün sahibi: "hangisi mantıklı ve daha premium ise").** Yeniden açmayın:

| Kural | Nerede |
|---|---|
| **Ayarlar tek merkez:** bütün ayarların adresi `/ayarlar` (profil özeti; "Profil ve öğrenme", "Plan ve kullanım", "Görünüm", "Bildirimler ve e-posta", "Giriş ve güvenlik", "Gizlilik ve yasal", "Hesap verisi" grupları). Önce üç yer vardı (profil, pencere, sayfa) ve tema üçünde ayrıydı. Profildeki "Ayarlar", üst çubuğun ayar bağlantısı ve sohbetin "Tüm ayarlar"ı (sınav sohbeti hariç: orada pencere açılır) buraya gider | `ayarlar/page.tsx`, `profile-panel.tsx`, `sor-shell.tsx`, `chat-panel.tsx` |
| **Düzenleme penceresi** ad, avatar, rol, okul ve öğrenme tercihleri için kalır; `/ayarlar` satırlarından doğru sekmeyle açılır (`?dialog=profile&sekme=hesap|okul|tercihler`). Tema seçimi ve "Kullanımım / Aboneliğim" bağlantıları pencereden kalktı; `/ayarlar`'da pencerede "Bütün ayarlar" bağlantısı yok | `profile-dialog.tsx` `initialTab`, `showAllSettingsLink`; `parity-dialog-host.tsx` `PROFILE_TABS` |
| **Tema yalnız Ayarlar'da** (yazılı Açık / Koyu / Sistem; önce profil menüsünde de vardı, Ayarlar'da yalnız simgeydi) | `AppearanceRow` |
| **Abonelik sayfası kurucuya satış göstermez:** "Bütün özellikler açık" kartı, "Plus'ın bir ayı" bölümü gizli; planlar öğrencinin gördüğü hâliyle altta. Plus abonesi zaten "Aboneliğin aktif" görüyor | `pay/page.tsx` |

Bekçi: `premium-ic-ekranlar-8-kasim.test.tsx` ("ayarlar tek merkez"), `profile-dialog.test.tsx` ("ayarlar tek yerde"), `profile-appearance.test.tsx`.
| **Pencere anında açılır ve kapanır:** Ayarlar satırları `?dialog=…` adresini sunucuya gitmeden yazar (`DialogLink`, `history.pushState`; Next.js `useSearchParams` ile eşler); kapanış `history.replaceState`, yalnız profil penceresinde arkadan `router.refresh()`. Düz `<Link>` / `router.replace` bütün sayfayı sunucuda çizip pencereyi 2-3 sn geç açıp kapatıyordu. Telefonda kurucu rozeti yalnız üst çubukta gizli; Ayarlar ve Abonelik sayfasında görünür | `dialog-link.tsx`, `parity-dialog-host.tsx` |

**Dördüncü tur (aynı gün, ürün sahibiyle birlikte seçildi).** Yeniden açmayın:

| Kural | Nerede |
|---|---|
| **Başla genel soruyla açılır:** ilk mesaj kayıtta seçilen ders ve hedeften kurulmuyor (öğretmen aylar önce seçilmiş dersle açıyordu); öğrenci "henüz karar vermedim, önce aklımda ne olduğunu sor" der | `first-prompts.ts` `START_PROMPT` |
| **Kurulumun ilk ekranı** "Hangi sınava, hangi derse?": sınav türü küçük haplar, ders kutusu aynı ekranda (başlık "Hangi ders?" diyordu, ilk sorulan sınav türüydü) | `exam-create-wizard.tsx` `.apw-tracks` |
| **Haftalık anket ekibe çıkmaz** (kurucu/yönetici cevapları öğrenci sonuçlarına karışıyordu); karar API'de (`isAdminUser`), okuma düşerse ekip sayılmaz | `api/feedback/weekly` |
| **Tek ad:** sayfa, menü, Stüdyo kısayolu, profil kartı "İlerleme" (önce "Aktivitelerim" / "İlerleme Analizi" / "İlerleme"); "Sınıflar" → "Çalışma grupları" (öğretmen sınıfı gibi okunuyordu) | `ilerleme/page.tsx`, `sor-shell.tsx`, `tools.ts`, `siniflar/page.tsx` |
| **Rol seviyeden:** ayrı "Rolüm: Öğrenci/Mezun" seçimi kalktı (seviyeyle çelişebiliyordu); seviye kaydedilince `learning_role` ondan yazılır (`roleForGrade`) | `profile-dialog.tsx` |
| Beşgen her genişlikte numaralı, ad ve yüzde alttaki listede (çizim ≤ 30rem, ortalı); Belgelerim "Sil" okunur hap | `parity-shell.css`, `document-delete-button.tsx` |
| Bilerek dokunulmayan: Yanlışlarım'da alt menüde "Stüdyo" seçili — Yanlışlar Defteri Stüdyo kısayolu | `student-shell-nav.ts` |
| **Açık tema tamamlandı:** canlıda her sayfa açık temada tarandı (koyu zemin ölçümü). Hazırlık yolu, takvim, yazma alanı, mod düğmeleri, ruh hali seçimi, Okulum düğmesi koyu zeminde koyu yazıydı; stüdyoların başlığı ve seçili düğmesi beyaz zeminde beyazdı. Açık tema kuralları yalnız `:root:not(.dark)` altında (koyu tema değişmez); stüdyo yazı değişkenleri temadan. **Yeni bileşende renk değişkenden alınır, sabit koyu renk yazılmaz** | `parity-shell.css` "Açık tema tamamlaması", `learning-studio.css`, bekçi `acik-tema-8-kasim.test.ts` |
| **Kazanım kodu öğrenciye gösterilmez:** hazır müfredattan kurulan hazırlıkta yol başlıkları, "Sıradaki" ve Sınavlar kartı "T.O.5.5 Metinde geçen …" diye başlıyordu (ücretsiz hesap turunda bulundu). Kod yalnız görünümde atılır (`withoutOutcomeCode`; "9. Sınıf", "T.C.", "M.Ö. 3000" dokunulmaz) | `path-labels.ts`, `node-heading.ts`, bekçi `kazanim-kodu-etiket.test.ts` |

### Plus yaşam döngüsü (8 Kasım 2026, son kontrol)

Ürün sahibi: "Plus alıp iptal eden ücretsize geçiyor mu, süresi biten sorun yaşıyor mu, Plus'tayken yaptıklarını tekrar
edebiliyor mu?" Kodda baştan sona okundu. Yeniden açmayın:

| Kural | Nerede |
|---|---|
| **İptal = yenilemeyeceğim:** dönem sonuna kadar Plus açık kalır, sonra ücretsize döner (`cancel_at_period_end`); otomatik yenileme olmadığı için ekranda "Yenilemeyeceğim" | `api/payments/subscription`, `subscription-card.tsx` |
| **Süre bitişi:** günlük işte `inactive`; hak hesabı `current_period_end`'e bakar, cron gecikse de bitiş anında ücretsiz | `subscription-renewal`, `entitlements.ts` |
| **Kendi içeriği açık kalır:** "Tekrar incele" / "Dersi tekrarla" kayıtlı adımı Plus ve hak kapılarından ÖNCE açar (kredisiz, modelsiz). Plus'tan dönen öğrenci Plus'tayken ürettiği podcast ve sözlüyü açamıyordu. Yeni üretim yine kapıdan geçer | `node/start.ts` (`reopenedEarly`) |
| **Podcast sesi:** ücretsiz hesapta yalnız önbellekteki ses çalar (bize maliyetsiz); tek satır yeni ses gerekiyorsa 402 `premium_required`. Önce her istekte kayıt okunmadan 402 dönüyordu | `api/learning/podcast/audio` (`countNewAudioChars`) |
| **Videolar, deneme sonuçları, defter** zaten Plus'a bakmıyor; ücretsiz kuralları (hazırlık başına 1. konu, haftada 3 ders) daha önce açılmış adımı kilitlemez | `free-topic-gate.ts` |
| **Bitiş hatırlatması e-postayla da** (3 gün önce ve bitiş günü; hizmet e-postası, izin istemez, tekillik anahtarı `plan-<tür>-<abonelik>`); uygulama içi bildirim aynen. Gönderim düşerse tur düşmez | `plan-notice-mails.ts`, `renderPlanNoticeMail` |

Bekçi: `plus-yasam-dongusu.test.ts`, `plus-yasam-dongusu-davranis.test.ts` (uçları gerçek koduyla çağırır), `node-route-contract.test.ts` (tekrar açılışında abonelik sorgusu yok).
Gerçek hesapla dönem bitişi henüz denenmedi: 1 günlük beta kodu ile yapılacak (ürün sahibinin kararı, 8 Kasım 2026).


### Kullanıcı Etkinlikleri ve son içe sinmeyenler (8 Kasım 2026)

Ürün sahibi: "kullanıcıların ne zaman girip ne işlem yaptıklarını görebileceğim kapsamlı bir ekran". Yeniden açmayın:

| Kural | Nerede |
|---|---|
| **`/admin/etkinlik`** (yönetici): kim, ne zaman, ne yaptı tek akışta; Türkiye günüyle gün gün. Kaynaklar: giriş oturumu (cihaz ve tarayıcı adı, ham imza yok), yol etkinliği (açtı / bitirdi ve puanı), hazırlık, belge (parça kopyası değil), sohbet ve araçlar (`ai_usage_events`; önceden yazım, havuz, kalite örneği gibi arka plan işleri sayılmaz), deneme sınavı, ödeme ve abonelik (iptal / sürdürme denetim kaydından), destek, hata bildirimi, anket. Süzgeçler: 24 saat / 7 / 30 gün, işlem türü, kişi (kimlik, ad ya da e-posta; birden çok eşleşmede seçim listesi). Kaynak başına en çok 400, akışta 600 olay; düşen kaynak sarı notta adıyla, sayfa düşmez. **İçerik gösterilmez** (mesaj, belge metni, cevap). Kullanıcı sayfasında "📋 Etkinlikleri" | `activity-feed.ts` (saf), `activity-load.ts`, `admin/etkinlik/page.tsx` |
| **Başla öğrenci adına yazmaz:** öğrencinin ağzından gönderilen yönerge balonu kalktı; öğretmen ilk sözü kendisi söyler ("Merhaba {ad}! Bugün ne çalışmak istersin? …"), yazma alanına odaklanır. Bu selam yalnız ekranda (`local`): modele gitmez, kaydedilmez, model çağrısı yok | `chat-panel.tsx` (`startGreeting`), `first-prompts.ts` `startGreetingFor` |
| **Açık tema ders, test, sözlü, düello ve tekrar ekranlarında da:** koyu temaya göre yazılmış açık yazılar `:root:not(.dark)` altında koyu tonlara çevrildi (etiketler, doğru/yanlış, açıklama, koç cümlesi, düello yüzeyleri, kart arka yüzü). Fikstürlerde koyu zemin ve düşük karşıtlık taraması temiz | `exam-lesson-steps.css`, `coach.css`, `oral-exam-chrome.css`, `duel.css`, `review-deck.css`, `prep-review.css` |
| **Beşgen e2e'si yanlış alarm veriyordu:** gizli (`display: none`) öğe 0×0 kutu döndürür ve "kırpılmış" sayılıyordu; asıl düzeltme hiç kaydedilmemişti, çünkü betikteki değiştirme hedefini bulamayınca sessizce hiçbir şey yapmamıştı. **Kural: dosya düzenleyen betik hedefini bulamazsa hata versin** | `tests/e2e/ana-ekran.spec.ts` |
| Kritik bekçiler kod metnine değil davranışa bakar: podcast sesi kapısı ve anketin ekibe çıkmaması uçlar gerçek koduyla çağrılarak sınanır | `plus-yasam-dongusu-davranis.test.ts` |

Ürün sahibinde: Supabase Pro (otomatik yedek; ücretsiz planda yedek yok).

Bekçi: `admin-etkinlik.test.ts`, `premium-ic-ekranlar-8-kasim.test.tsx`, e2e `ana-ekran.spec.ts` ("Başla").

### Zor kullanıcı turu (8 Kasım 2026) — eski bir Astra kullanıcısı gözüyle canlıda gezildi

Ürün sahibi: "çok zor beğenen bir kullanıcı gibi gez; nerelerden şikâyet ederdin". Kurucu hesabıyla telefonda ve
masaüstünde. Yeniden açmayın:

| Şikâyet | Kural | Nerede |
|---|---|---|
| Bağlantıya basınca hiçbir şey olmuyor (hazırlık sayfası 1,4 sn, boş sayfa yasağı yüzünden yükleniyor işareti yok) | Üstte 2 px geçiş çizgisi: uygulama içi bağlantıda 120 ms sonra belirir (anında açılan sayfada görünmez), yeni adreste tamamlanır, 15 sn'de kendiliğinden kapanır. Tıklama **yakalama aşamasında** dinlenir: Next'in `<Link>`'i tıklamayı kendi işleyicisinde iptal ediyor, bubble'da her bağlantı "iptal edilmiş" görünür. Sayfa içeriğine dokunmaz, Suspense değildir | `navigation-progress.tsx`, `tokens.css` `.cp-nav-progress` |
| Geri dönen öğrenci kaldığı yeri görmüyor | Ana ekranda hazırlığı olana tek satır "Kaldığın yerden devam": en son çalışılan hazırlığın (yoksa en yeninin) sıradaki adımı; ücretsizde Plus adımı atlanır (`pathSkipKinds`); sınavı geçmiş hazırlıkta yok. Satış değil, Sınavlar kartının "Sıradaki" görünümü | `continue-line.tsx`, `prep-cards.ts` `loadContinueStep` |
| "Sınavına 5 gün kaldı — Bugünkü hedefin hazır" şeridi tıklanmıyor | Şerit o hazırlığa gider (`countdown.href`); hedef tarihinde bağlantı yok | `exam-countdown*.ts`, `exam-countdown-badge.tsx` |
| "burhan, iyi akşamlar!"; ad yoksa e-posta adresi selamda | Adın baş harfi Türkçe kuralla büyür (gerisine dokunulmaz); e-posta ad sayılmaz ("Merhaba") | `app-utils.ts` `parityGreetingName` |
| "Sıradaki · 6 Kas" (bugün 8 Kas): plan bayat görünüyor | Bitmemiş adımın günü geçtiyse "Bugün" yazılır; hazırlık sayfası açılınca kaçırılan günler `after()` ile yeniden dağıtılır (`maybeRescheduleMissedDays` yalnız deneme notlanınca çağrılıyordu; `prepId` ile tek hazırlık, yoksa en yeni iki) | `path-dates.ts`, `missed-day-reschedule.ts`, `[prepId]/page.tsx` |
| Hazırlık yolunda video hapının üstüne sıradaki düğümün simgesi biniyor; "Sıradaki" etiketi 375 px'te kartın 14 px dışına taşıyor | Açık bölümde hap düğümlerin üstünde, altında 2,4 rem boşluk; telefonda etiket `min(8.5rem, 50vw − 5.4rem)` | `parity-shell.css` |
| Masaüstünde (1280 px) "Kurucu · Sınırsız" rozeti "Daha fazla"nın 41 px üstüne biniyor | 1180 px üstünde de sekme grubu akışta, boşlukta ortalı (mutlak ortalama kalktı) | `parity-shell.css` |
| Ders açılış kartında genel "Konuyu öğretmeninle keşfet" büyük, asıl konu küçük gri; süre tek başına satır | Başlık konunun adı; "ÖNERİLEN DERS · ~N dk" üst etiket | `lesson-open-chrome.tsx` |
| Her ders adımının üstünde iki satır kaynak ("1 kaynak" + tam genişlik "Kaynak Sayfayı Gör (Sayfa 1)") | Tek satır: "N kaynak" hapının yanında "Sayfa N" hapı (`SourcePageButton compact`); şekil kartı eskisi gibi | `exam-lesson-steps.tsx`, `source-page-drawer.tsx` |
| Doğru cevaptan sonra "Doğrusu" açıklamanın ilk cümlesini yineliyor | Kısa cümlenin köklerinin %75'i açıklamada geçiyorsa "Doğrusu" gizli (`sentenceCoveredBy`) | `turkish.ts`, `exam-lesson-steps.tsx` |
| İlerleme'de "Konu Kapsamı %100" ama kartta "0/5 konu" | Eksen adı "Ölçülen Konular" (en az 3 cevapla ölçülen konu; biten ders değil) | `prep-radar.ts` |
| Öğrenciye "Quiz", "Flashcard" | "Test" / "Konu Testi", "Kartlar" (Çalışma Stüdyosu kartlarıyla aynı) | `ilerleme/page.tsx`, `student-shell-nav.ts`, `mistake-runner.tsx`, `studio-share-card.ts` |
| Sentry bağlı mı bilinmiyordu | **Bağlı** (canlı istemci paketinde DSN var). Eksik olan uyarı kuralları (Sentry panelinde, ürün sahibinin hesabı) | — |
| Giriş yapılmış gerçek akış hiçbir otomatik testte koşmuyordu (GitHub'da sır yok) | **Canlı duman testi**: her üretim yayınından sonra (`deployment_status`, ya da elle) test hesabıyla cortexplus.app'e girip öğrenci sayfalarını gezer (durum < 400, üst çubuk var, 390 px'te taşma yok). Yalnız okur, kredi harcamaz. Sırlar `E2E_USER_EMAIL`, `E2E_USER_PASSWORD` ürün sahibinde; yoksa iş atlanır. `E2E_BASE_URL` verilince Playwright yerel sunucu kaldırmaz | `.github/workflows/canli-duman.yml`, `playwright.config.ts`, `authenticated.spec.ts` |

Açık bırakılanlar (ürün kararı ya da ölçüm ister): ruh hali ekranı derse hiçbir şey katmıyor ama her gün soruluyor;
"hedefe ~N günde" ilk dersten sonra gösteriliyor (19 Ekim kararı) ve test doğruluğu %0 iken bile iyimser; yoldaki
"Hücre Zarının Yapısı…" adımından açılan ders organelleri de anlatıyor (konu yalıtımı); ders ekranları telefonda
uzun (metin + iki genel bilgi + sınav tuzağı tek ekranda).

Bekçi: `zor-kullanici-turu.test.tsx`, `acik-tema-8-kasim.test.ts` (açık tema bölümü "sonu" işaretinde biter).

## Dost katmanı (8 Kasım 2026) — ruh hali tonu değiştirir, tahmin gerçek veriden, öğrenci geri çağrılır

Ürün sahibi: "ruh hali kalsın ve gerçekten kullanıcıyı içeri çeksin; duygu durumuna göre konuşma tarzımız değişsin.
Spora birlikte yazılan iki arkadaştan biri gitmek istemeyince öbürü onu ikna eder ya — o arkadaş biz olalım. Her
ekranda samimiyet. Tahmin saçma sapan kurgu olmasın." **18-19 Ekim'in "ruh hali yalnız kaydedilir, içeriğe nötr gider"
kararı bilerek değişti:** içerik (önceden yazılan ders) yine ruh haline göre değişmez, ama içeriğin ÇEVRESİNDEKİ
her ses değişir. Hepsi modelsiz ve deterministik; cümle yalnız elimizdeki gerçek sinyalden kurulur (uydurma anı,
tutulamayan söz, azar yok). Yeniden açmayın:

| Kural | Nerede |
|---|---|
| **Günün ruh hali tek kaynak:** `study_session_moods` (dersteki kart ve sohbetteki hap aynı tabloya yazar; sohbet hapı `POST /api/student/mood`). Ana ekran, sohbet ucu (tarayıcı göndermediyse) ve ders aynı günün kaydını okur | `companion/today-mood.ts`, `api/student/mood` |
| **Ses tek yerde:** `companion/voice.ts`. Ana ekranda selamın altında tek satır (`homeLine`; öncelik: sınav günü > yarın sınav > 3+ gün ara > sınava ≤3 gün > dün kaçtı > ruh hali > bugün çalıştı/seri > saate göre); öğretmenin ilk sözü (`startGreeting`: uzun aradan dönene "bir süredir yoktun, sorun değil", stresliye "en kolay yerden başlayalım"); ders açılış kartında ruh hali cümlesi (`moodAcknowledgement`); yanlış cevapta koç cümlesi (`wrongAnswerLine`: stresliye "nefes al, bu yanlış burada çıktı", düşük enerjiye "olsun"; ruh hali yoksa eski cümle). Seçim güne bağlı ve kararlı (`pickBySeed`): sunucu ve tarayıcı aynı cümleyi çizer, ertesi gün değişir | `voice.ts`, `ogretmen/page.tsx`, `lesson-open-chrome.tsx`, `coach-reactions.ts` (`CoachInput.mood`) |
| **Sonuç ekranı** günün ruh halini anar (`resultMood(score,total,mood)`: "Stresli başladın, harika bitirdin", "Yorgun günde bitirdin; bugünkü payın tamam"); ruh hali yoksa eski cümleler | `result-mood.ts`, `exam-node/result.tsx` |
| **Öğretmen istemi** ruh halini arkadaş gibi okur (`moodPrompt`: stresliye önce bir cümle sakinleştirme, tek küçük adım, "yetişemezsin" yok; düşük enerjiye kısa cümleler, "bu kadarı bugün için yeter"). Yalnız sohbet ve sözlü; ders/test/podcast içeriği nötr kalır (önceden yazım) | `session-signals.ts` |
| **Hatırlatma:** 3+ gün ara "N gündür görüşmedik · Dert değil; kaldığın yer hâlâ burada. Beş dakika, tek adım, gerisi yarın"; seri kırılıyor "seriyi birlikte koruyalım". Sayı gerçek (son etkinlikten) | `study-reminder.ts` |
| **Tahmin kapısı:** "Sınav günü için tahmin" ve tempo kartı ancak ölçülmüş hazırlık + en az iki ayrı çalışma günü + puanlı etkinliklerde en az bir doğru varsa; yoksa nedenini söyler ("Tek günden eğilim çıkmaz", "Ölçülen doğruluk henüz %0"), eğri düz (`forecastSeries.pending`), "~N günde" yok. 19 Ekim'in "ilk dersten hemen sonra göster" kararı bilerek değişti: tek dersten "+%2 → 37 ders → ~13 günde" türetiliyordu | `prep-progress-view.ts`, `prep-forecast-chart.tsx`, `exam-prep-progress.tsx` |
| **Genel bilgi kutusu kapalı başlar** (başlık ve etiket özet satırında, dokununca açılır): telefonda bir ekranda metin + iki genel bilgi + sınav tuzağı üst üste geliyordu. Belgede olmayan destek bilgisi olduğu için gizlenebilir; sınav ipucu, akılda tut, uyarı, ezber kodu, "Neden böyle" açık kalır | `exam-lesson-steps.tsx` (`als-note--fold`) |
| 30 Eylül'ün "ana ekranda yalnız selam ve Başla" kuralı şu kadar esnedi: selamın altında tek dost satırı (`greetingSubline`); satış, kısayol, günün turu yine yok | `home-simple.test.ts` |

Canlı tarama (8 Kasım, kurucu, 375 / 768 / 1280 px, ~40 sayfa; betik: yana taşan öğe, sayfa sonunda sabit alt menünün
altında kalan yazı, kesişen blok yazılar): gerçek taşma ve binme yok. Satır sonu sarmasıyla kesişen satır içi öğeler
ve kartın köşesindeki mutlak rozetler yanlış alarmdır; ölçüde satır içi öğeler dışlanır.

Bekçi: `dost-katmani.test.tsx` (satır öncelikleri, kararlı seçim, ilk söz, ders kartı, koç, hatırlatma, tahmin kapısı, ruh hali ucu).

### Şifre sıfırlama bizim hattımızdan, canlı duman testi (8 Kasım 2026)

| Kural | Nerede |
|---|---|
| **Şifre sıfırlama e-postası bizim posta hattımızdan** (Resend, yoksa SMTP): Supabase'in kendi gönderimi (saatte 30, Gmail SMTP) gelmiyordu. Bağlantı sunucuda `auth.admin.generateLink({type:"recovery"})` ile üretilir (e-posta göndermez), `/auth/confirm?token_hash=…&type=recovery&next=/sifre-yenile` olarak gider; tarayıcıya bağlı değil. Uç her durumda `{ok:true}` (kayıtlı adres sınanamaz); IP başına 10 dk'da 5, adres başına saatte 3. Uç düşerse sayfa eski Supabase yoluna döner. Google ile açılmış hesaba şifre eklemenin yolu da bu | `password-reset.ts`, `api/auth/sifre-sifirla`, `sifremi-unuttum/page.tsx`, `mailer.ts` `sendPasswordResetEmail` |
| **Canlı duman testi** (`.github/workflows/canli-duman.yml`) her üretim yayınından sonra test hesabıyla girer. Giriş artık yolun kendisini bekler (`/giris?next=/ogretmen` "girdi" sayılmıyordu); düşerse ekrandaki uyarı hata iletisine yazılır. **Hata kaydı (artifact) yüklenmez:** Playwright sayfa görüntüsü giriş kutularının içeriğini, yani şifreyi düz yazıyla taşıyordu (8 Kasım'da bir kayıt bu yüzden silindi). Test hesabı e-posta + şifreyle girebilmeli (Google'la açılmış hesabın şifresi yoktur) | `auth.setup.ts` |

Bekçi: `sifre-sifirla.test.ts`.

### Bütün e-postalar tek hatta: Resend (8 Kasım 2026)

Ürün sahibi: "doğrulama maili gelmedi; bütün e-posta işlemlerini Resend'e taşı, yönetici toplu maili de oradan atsın."
**Supabase'in kendi e-postası (saatte 30, Gmail SMTP) gelmiyordu; kodda onu tetikleyen üç yedek yol vardı, kaldırıldı.**
Yeniden açmayın:

| Kural | Nerede |
|---|---|
| **Supabase'in e-posta gönderen çağrısı kodda yok:** `auth.signUp(`, `auth.resend(`, `resetPasswordForEmail(`, `signInWithOtp(`, `inviteUserByEmail(` yasak (bekçi `src` altını tarar). Kayıt yalnız `/api/auth/signup` (düşerse aynı uca bir kez daha; Supabase'e düşülmez), şifre sıfırlama `/api/auth/sifre-sifirla` (`generateLink` + Resend), doğrulamayı yeniden gönderme `/api/auth/eposta-dogrula/gonder` (oturumlu). Yeni bir e-posta gerekirse `sendEmail` kullanılır, Supabase'e e-posta yaptırılmaz | `eposta-tek-hat.test.ts` |
| **Gönderim sırası** `deliveryOrder`: Resend tanımlıysa önce Resend, düşerse Workspace SMTP **yalnız acil yedek**. Sonuç artık `via` ("resend" / "smtp") ve düşünce `tried` taşır. **Resend düşünce sebebi `email_resend_failed` diye işlev günlüğüne yazılır** (alıcı adresi yazılmaz); önce sessizce yedeğe geçiliyordu ve sorun görünmüyordu | `mailer.ts` |
| **Yönetimde "Gönderim yolu" kartı** (`/admin/eposta`): Resend'in alan adı listesi okunur ve EMAIL_FROM'un alan adı eşlenir (hazır / eklenmemiş / doğrulanmamış / anahtar reddedildi / yalnız-gönderim anahtarı) — e-posta göndermez. "Resend ile kendime deneme gönder" YALNIZ Resend'den gönderir (yedeğe düşmez) ve Resend'in gerçek cevabını yazar. Tek kişi ve deneme gönderimlerinin hata iletisi artık sebebi söyler | `resend-status.ts`, `eposta-actions.ts` `testResendDelivery`, `resend-status-card.tsx` |
| **Toplu gönderim** (hizmet duyurusu, kampanya, tek kişi) zaten yalnız Resend'in toplu ucundan (`/emails/batch`) çalışıyor ve kota dolunca durup sürdürülüyor; yeni bir şey gerekmedi. Kampanya (pazarlama) anahtarı İYS kaydı olana kadar kapalı | `send-batch.ts`, `campaign.ts` |
| **Giriş ipucu:** e-posta + şifreyle giriş reddedilince `/api/auth/giris-ipucu` yalnız "hesap Google ile açılmış, şifresi yok" ise yol gösterir; başka her durumda cevap aynı (`{hint:null}`). Bedel: kayıtlı bir adresin Google'la açıldığı dışarıdan öğrenilebilir (Notion/Canva gibi); sınır IP 10/10 dk, adres 5/saat. Kullanıcı arama `listUsers` taraması (en çok 2.000 hesap); hesap sayısı birkaç bini geçerse SQL işleviyle değişmeli | `find-user.ts`, `giris-ipucu/route.ts`, `giris-inner.tsx` |
| `/email-dogrula` artık yalnız oturumlu öğrencinin bağlantıyı yeniden istediği sayfa (Resend); girişi olmayana "önce giriş yap". Canlıda e-postası doğrulanmamış (giriş engelli) hesap 0 idi | `email-dogrula/page.tsx` |

**Ürün sahibinde (kod değil):** Resend panelinde `cortexplus.app` alan adının DNS kayıtlarıyla **doğrulanmış** olması (yönetimdeki "Gönderim yolu" kartı durumu söyler) ve anahtarın tam yetkili olması (yalnız-gönderim anahtarı e-posta gönderir ama alan adı durumunu okutmaz). İsteğe bağlı: Supabase → Authentication → SMTP'yi Resend'e yönlendirmek (kodda Supabase e-postası kalmadığı için gerekmiyor).

Bekçi: `eposta-tek-hat.test.ts`, `eposta-resend-oncelik.test.ts`, `sifre-sifirla.test.ts`.

### Otomatik karşılama e-postaları (8 Kasım 2026) — hoş geldin, pakete göre satın alma, deneme

Ürün sahibi: "siteye yeni kaydolana bizim ismimizle bir mail; premium alana okkalı ve samimi bir mail, hangi paketi aldığına
göre değişsin; Google ile kaydolsa bile; profesyonellik için çok önemli." Yeniden açmayın:

| Kural | Nerede |
|---|---|
| **Hoş geldin:** kayıt ve kurulum bitince bir kez (`once:welcome`). İki tetik: `completeSignup` (e-posta ve Google aynı yoldan) ve `/onboarding` (başka cihazda açılan doğrulama; profil tarayıcıdan yazılır) → `triggerWelcomeEmail`. İçerik: ilk 10 dakika (not yükle / hazır müfredat, ilk ders, soru çöz), ücretsiz hesabın sınırları (sabitlerden), varsa sınava kalan gün ve kaldığı yer, şifreyle açılıp doğrulanmamışsa doğrulama notu | `lifecycle.ts` `sendWelcomeOnce`, `lifecycle-templates.ts` `renderWelcomeMail`, `kayit/actions.ts`, `onboarding/page.tsx` |
| **Satın alma:** PayTR geri çağrısı `completed` dönünce, yararlanıcıya (veli ödemesinde öğrenciye, "velinin ödemesiyle" notuyla), sipariş başına bir kez (`once:purchase:<sipariş>`). Tür paket satırından (`purchaseKindFor`): **Plus aylık** (her şey açık), **Sınav Haftası** (7 günlük yol önerisi, Sınav Sabahı kâğıdı), **Plus yıllık**, **Sigma** (`sigmaBenefitLines`), **ek paket** (`allowanceInWork`). Sayılar kredi tablosundan (`workCount`), "her biri tek başına; aynı haktan düşer" notuyla; bitiş tarihi abonelikten; "otomatik yenileme yok, 3 gün önce haber veririz" (gerçek); sözleşme örneği ayrı e-postada | `sendPurchaseMail`, `renderPurchaseMail`, `paytr/callback` |
| **Beta kodu denemesi:** Plus günü açılınca bir kez (`once:trial`): kart istenmez, ücret alınmaz, süre bitince ücretsize döner; hak gün sayısıyla orantılı | `sendTrialMail`, `api/promo/redeem` |
| **Telafi:** günlük tur (`study-reminders`, yeni cron yok) kurulumu son 3 günde biten ama hoş geldin e-postası gitmemiş hesapları yeniden dener (son 20 dk hariç). Gönderim düşerse `once:` satırı silinir | `sendWelcomeCatchUp` |
| Hepsi **hizmet e-postası** (hesapla ilgili bilgilendirme; izin istemez, çıkış bağlantısı yok), hepsi `sendEmail` (Resend). Satış dili, indirim, aciliyet yok; uydurma söz yok; ad baş harfi büyük (`properName`). İmza "Cortex Plus ekibi"; "bu e-postayı yanıtla" (yanıt adresi `cortexplus@cortexplus.app`) | `lifecycle-templates.ts` |
| **Yönetim:** `/admin/eposta` "Otomatik e-postalar" kartı: her türün ne zaman gittiği, gönderim sayısı (`email_events`), örnek verilerle önizleme (kimseye gitmez) ve "Kendime gönder" | `lifecycle-mails-card.tsx`, `eposta-actions.ts` `previewLifecycleMail` / `sendLifecycleTest` |

"Bir kez" yardımcıları tek yerde: `email/once.ts` (`claimOnce` / `settleOnce`). Bekçi: `yasam-dongusu-epostalari.test.ts`.

## Kurulum sihirbazı yeniden tasarım (8 Kasım 2026) — "Hazırlığın" kartı, dört aşama, öğretmenin sesi

Ürün sahibi: "bu ekranı ve devamındaki ekranları daha premium, profesyonel, samimi ve üstünde düşünülmüş tasarla".
`/deneme-sinavlari/olustur`'un on adımı tek sistemde. Akış, adım sırası, API ve taslak değişmedi; yalnız görünüm ve metin.
Yeniden açmayın:

| Kural | Nerede |
|---|---|
| **Üst çubuk:** solda "Geri" (ilk adımda "Yeni sınav hazırlığı"), sağda "3 / 10"; altında dört aşama (Sınav · Materyal · Sen · Plan), genişliği adım sayısıyla orantılı, biten aşama yeşil ve tikli. Eski 3 px çubuk ve sayfanın ortasındaki "Geri" kalktı | `exam-wizard-chrome.tsx` `WizardHeader`, `WIZARD_PHASES` |
| **"Hazırlığın" kartı** (imza öge): cevaplar geldikçe satır satır dolar (sınav, ders, tarih + kalan gün, günlük süre, hedef, materyal, düzey, konu sayısı). Varsayılan değer (30 gün sonrası, %75) adım geçilmeden yazılmaz. Masaüstünde (≥1100 px) sağda yapışkan, üst kenarı dersin renginde, bilet delikli; telefonda adım çubuğunun altında yalnız dolu satırlardan yatay şerit. Geçilmiş satıra dokunmak o adıma döner (hazırlanıyor ekranlarında dönülmez). DOM'da ana içerikten sonra (ekran okuyucu önce adımı okur; bir test kartın "Sınav: TYT" düğmesini sayfadaki ilk TYT sanmıştı) | `PrepTicket`, `exam-create-wizard.tsx` `ticketRows`, `jumpTo` |
| **Öğretmenin sesi:** her adımın açıklaması küçük marka işaretiyle öğretmenin ağzından (`TeacherSay`); başlıklar (h1) testlerin dayandığı metinlerle aynı | `TeacherSay` |
| **Ders kutuları** dersin simgesi ve renginde; simge/renk listesi tek kaynak (müfredat kartları da buradan). Eşleşme `toLocaleLowerCase("tr")` ile ("İngilizce" düz `/i` ile eşleşmiyordu). Renk yalnız simgede: **seçim mavi kalır** | `src/lib/ui/subject-look.ts` |
| **Seçim mavi, tamam yeşil:** yeni katmanda mor (`--c-ai`) ve mavi-mor geçişli düğme yok; büyük harfli izli etiket yok (cümle düzeni); bağlantı metninde "→" yok (yön simgeyle) | `exam-create-wizard.css` "Kurulum 2.0" |
| **Tek mavi düğme yapışkan:** telefonda alt menünün üstünde (`4.4rem + safe-area`), masaüstünde ekranın altında. Devre dışı hâli **dolu gri** (yarı saydam düğme altındaki takvimi içinden gösteriyordu) | `.apw .apw-step > .apw-cta` |
| Telefonda yan boşluk `clamp(1rem, 4vw, 1.5rem)`: kabuğun ana alanı boşluk vermiyor, sihirbaz eskiden kenardan kenara yapışıktı. Şeritte gizli etiketin kapsayıcısı satır (`position: relative`), yoksa sayfa 560 px'e taşıyordu | aynı dosya |
| Adımlar: hedefte büyük yüzde + dolan sürgü + %50–%100 hazır seçimler; materyalde büyük bırakma alanı, "Ya da" altında simgeli seçenekler, resmî müfredat kartı; dilde TR/EN rozetli kutular; aşinalıkta basamak çizgisiyle bağlı sıralı düzeyler; konular numaralı; hazırlanıyor ekranlarında hareketli marka (`CortexLogoMotion loop`); planda düğmeden sonra olanlar sırayla (yol kurulur → ilk ders arka planda yazılmaya başlar → her gün sıradaki adım) — sayılar zaten kartta | `exam-create-wizard.tsx` |
| Metinler emojisiz: "Metin ya da konu listesi yapıştır", "Web ya da ders bağlantısı ekle", "Dosyam yok — resmî MEB / ÖSYM müfredatından seç", dil başlığı "Hangi dilde çalışalım?" | `exam-wizard-copy.ts` |

Fikstür `/e2e/sihirbaz?adim=<adım>` (taslağı tarayıcı kopyasına yazıp o adımda açar; veritabanısız). Bekçi:
`kurulum-tasarim-8-kasim.test.tsx`, `wizard-tyt-onsecim.test.tsx`, `mobil-denetim-6-kasim.test.ts` (konu düğmeleri telefonda 44 px).

### "Kaldığın yerden devam" kartı (8 Kasım 2026, aynı gün ikinci tur)

Ürün sahibi: "çok özensiz ve gösterişsiz; kullanıcı girdiğinde çok özel bir görünüm görsün". Ana ekrandaki tek satır karta dönüştü.
Yeniden açmayın:

| Kural | Nerede |
|---|---|
| Kart üç katlı: hazırlığın kimliği (dersin simgesi ve rengi, adı, "Sınava N gün" / "yarın" / "bugün"; geçmiş tarih yazılmaz), sıradaki adım (türün renginde halka içinde tür simgesi, "Sıradaki: <tür>", adım adı, süre), alt satırda "%X tamamlandı · N / M adım" ve mavi "Devam et". Hiç adım bitmemişse "Yeni hazırlığın", "İlk adım seni bekliyor", "Başla". Bütün kart tek bağlantı, doğrudan sıradaki adıma | `continue-line.tsx` (`ContinueLine`) |
| Halka = yolun **Tamamlama**'sı (İlerleme ile aynı hesap, `pathCompletion`; ücretsizde Plus adımları sayılmaz, `pathSkipKinds`). Yükleyici artık bütün adımları okur (yalnız açık olanları değil) | `prep-cards.ts` `loadContinueStep` (`progress`, `daysLeft`, `subject`) |
| Tek hareket anı: açılışta kart yükselir, halka biten kısma kadar dolar, düğmenin üstünden bir kez ışık geçer; hareket azaltmada hiçbiri | `parity-shell.css` `.cp-resume` |
| Tür renkleri Sınavlar kartının "Sıradaki" satırıyla tek listeden (`:is(.cp-prep-card-next, .cp-resume)[data-kind=…]`); ders simgesi `subject-look.ts` | aynı |
| Telefonda (≤480 px) düğme adımın yanında yuvarlak oynat düğmesi (yazı ekran okuyucuda), "Sınava" sözcüğü gizli: kart kısa kalsın, alttaki mod düğmelerinin arkasına düşmesin. Kart `flex: none` (ana ekranın kart kutusu sütun; kart küçülüp içeriğini kesiyordu). Halkanın kuralı yalnız halkanın `svg`'sine (`.cp-resume-ring-svg`): genel `svg` seçicisi içteki tür simgesini de döndürüp geriyordu | aynı |

Fikstür `/e2e/ana-ekran?hazirlik=1` (başlanmış) ve `?hazirlik=yeni`. Bekçi: `zor-kullanici-turu.test.tsx` ("Kaldığın yerden devam").

### Kararsız e2e: sunucu yenilemesini süreyle değil olayla bekle (8 Kasım 2026)

`hakimiyet.spec.ts` ("Canlı senaryo") CI'da bir kez düştü (run 42527442582): seviye kontrolünün sonucu anında çizilir, harita
ise `router.refresh()`ün getirdiği sunucu verisiyle güncellenir; yüklü geliştirme sunucusunda yenileme 5 sn'lik `expect`
süresini aştı. Ürün hatası değil. Kural: `router.refresh()` sonrası değişen veriyi sınayan e2e, süreyi uzatmaz; yenileme
cevabını (`rsc: 1`, `next-router-prefetch` yok) eylemden **önce** `page.waitForResponse` ile beklemeye başlar, cevap gelince
bakar. Kanıt: yenilemeye yapay 8 sn gecikmeyle eski test CI'daki hatanın aynısıyla düştü, yenisi geçti; 10 tekrarda 30/30.

### Canlı duman testi yeşile döndü (10 Kasım 2026)

Test hesabı girebildiği hâlde duman testi her yayında kırmızıydı; üründe hata yoktu, üçü de testin kendi kusuruydu:

| Kusur | Kural | Nerede |
|---|---|---|
| Canlı turda 18 sayfa tek testin 30 sn'sine sığmıyordu (17. sayfada "Test timeout") | Süre gezilen sayfa sayısına bağlı (30 sn + sayfa başına 10 sn); tek sayfa 20 sn'de açılmazsa o sayfanın adıyla düşer | `authenticated.spec.ts` |
| `/sohbetler`'de "üst çubuk yok": sayfanın yükleme iskeleti var, test iskelet ekrandayken bakıyordu | Üst çubuk olayla beklenir (`toBeAttached`, 15 sn); gelmezse sayfa gerçekten boş kalmıştır (Suspense hatası) | aynı |
| Dala her push'un önizleme yayını iş akışını tetikleyip atlanıyor, ama atlanmadan önce koşan üretim (ya da elle) testini iptal ediyordu | Eşzamanlılık grubu yayın ortamına göre (`canli-duman-<ortam ya da olay>`); yeni üretim yayını eskisinin testini yine iptal eder | `.github/workflows/canli-duman.yml` |

Doğrulama: dalda elle koşu (`gh workflow run canli-duman.yml --ref <dal>`) canlı siteye karşı 3/3.

### "Kaldığın yerden devam" ilk ekranda (10 Kasım 2026, canlı ölçüm)

Kart Başla'nın altındaydı; canlıda sınav şeridi, selam ve dost satırı da üstte yer kaplıyor (fikstürde yoktu). Telefonda
(375×667) kart ilk ekranda **hiç** görünmüyordu, dizüstünde (1366×768) alt yarısı yazma alanının arkasındaydı. Yeniden açmayın:

| Kural | Nerede |
|---|---|
| Kart selamla Başla'nın arasında (`heroLead`); ilk adım kartı Başla'nın altında kalır (`heroFooter`). Dost satırı aynı adımı anıyorsa kartın hemen üstündedir, ikisi birlikte okunur. Kısa telefonda Başla kartın altında, kaydırınca görünür (yazma alanı zaten aynı işi yapar) | `chat-panel.tsx` `heroLead`, `ogretmen/page.tsx` |
| **Kompakt hâl yalnız kısa ekranda** (`max-height: 760px`, telefonda `max-height: 820px`; canlıda iki satırlık adım adıyla kart 267 px): tek blok, halka + üç kısa satır (sıradaki adım ve süresi, adımın adı, hazırlığın adı · kalan gün · yüzde) + yuvarlak oynat; kimlik ve alt satır gizli. Eşik ölçüldü: tam kart ~243 px ve selamın altında ~280. px'ten başlar; mod düğmeleri masaüstünde ekranın ~200 px, telefonda ~287 px yukarısında | `parity-shell.css` `.cp-resume-ctx`, `.cp-resume-kind-min` |
| Ölçüm (fikstür canlıdaki gibi: sınav şeridi + dost satırı): 375×667, 360×740, 1280×720 kompakt; 390×844, 1366×768, 768×1024 tam; hepsinde kart mod düğmelerinin üstünde, taşma 0 | `/e2e/ana-ekran?hazirlik=1` |

Bekçi: `devam-karti-gorunur.test.tsx`, `ana-ekran-8-kasim.test.tsx`, e2e `ana-ekran.spec.ts`.

## Güven paketi (10–11 Kasım 2026) — puanlama, ilerleme, sözlü, ders ve arayüzde 12 kök neden

Canlı denetimden (misafir, ücretsiz hesap, kurucu yolu) gelen 12 kusur. Ürün sahibinin şartı: çözüm ders-bağımsız,
`src/` ve istemlerde denetimin örnek sayısı, terimi, adı yok. Kod dondurmanın (6 Kasım) ürün sahibince açılan istisnası.
Aşağıdaki kararların bir kısmı eski kuralları **bilerek** değiştirir; geri almayın.

| Kusur | Kök neden | Kural | Nerede |
|---|---|---|---|
| Yazılı denemede doğru oranı kesirle ve ondalıkla yazan cevap "Sonuç beklenen değerle çelişiyor" diye 0 aldı | Çelişki kararı cevabın tek "son" sayısına bakıyordu; beklenen değer verilmemişse örnek cevabın SON sayısı (sonuçtan sonraki yorum cümlesinin sayısı) "beklenen" sayılıyordu | Cevaptaki sayılardan (verilenler, ara işlem, `a/b` kesri, eşitlik kuyruğu) **en az biri** beklenen değeri tutuyorsa çelişki yok; denetçi cevabın en az yarısını karşılanmış saydıysa sonuç doğru sayılır (kısa çözüm tam puan kuralı çalışır). Beklenen değer örnek cevabın son eşitlik zincirinden (`modelResult`). Tolerans: %1 bağıl ya da beklenenin öğrencinin yazdığı basamağa (en az iki ondalık) yuvarlanmışı; düz ±0,01 kullanılmaz (küçük sayıda büyük hata geçirir). Hiçbir sayı tutmuyorsa eski çelişki kuralı aynen | `result-values.ts` (`allValuesIn`, `matchesExpected`, `modelResult`), `mock-exam/grade.ts` (`answerReachesExpected`) |
| Çözülen yazılı deneme İlerleme'de yok: "Henüz deneme çözmedin", Deneme Performansı %0 | Denemeler yalnız yol adımının kayıtlarından okunuyordu; kurulumdan çözülen deneme kendi tablosunda (`practice_exam_attempts`) kalır ve yol adımını ancak adım açıksa bitirir (Paket I #8) | Notlanmış denemeler kendi kaydından (`loadPrepMockResults`: deneme başına en son notlanan çözüm, soru sayısı, inceleme bağlantısı); yol adımının yazılı deneme kaydı aynı denemenin kopyasıdır, listeye ikinci kez girmez. Hazırlık sayfası ve genel İlerleme aynı okuyucu; deneme puanı yol adımı bitmese de sayılır. Okuma düşerse boş liste (sayfa düşmez) | `prep-mock-results.ts`, `prep-progress-view.ts` (`mockResults`), `[prepId]/page.tsx`, `prep-insights-load.ts`, `exam-prep-progress.tsx` |
| "Tahmin için biraz daha veri gerekiyor" (deneme çözülmüşken) | Tahmin kapısı (8 Kasım) eğilim için iki ayrı gün istiyor; ölçüm olsa da kart boş kalıyordu | Yeni `estimate` hâli: eğilim için veri yetmiyor ama ölçüm var (en az bir notlanmış deneme ya da puanlı **test** etkinliği; ders içi sorular ölçüm sayılmaz) → kart ölçümün aralığını ve güven düzeyini yazar ("İlk ölçüm" ±15, "Orta" ±10, "Yüksek" ±5; soru sayısı ve ayrı gün sayısından). **8 Kasım kuralı duruyor:** "bu tempoyla N günde" eğilimi, tempo kartı ve eğri yine iki ayrı gün ister; doğruluk %0 iken tahmin yok | `forecastConfidence`, `PrepProgressView["forecast"]` |
| Sözlüde tek konu seçildi, sorular öbür konulardan | Ders, konu testi ve podcast kaynağı konunun bölümüne daraltıp kapsam satırı veriyordu (6 Kasım); sözlü sayfanın tamamını kapsamsız okuyordu (kısa notta bütün konular aynı sayfada) | Tek konulu sözlüde (`oralSingleTopic`: planı olmayan sözlü) kaynak `narrowPagesToTopic` ile konunun bölümüne iner ve yazar `oralTopicScopeLine`'ı okur ("YALNIZ «konu»… şu konular DIŞINDA"). "Tüm sınav" ve çok konulu sözlü değişmez | `node/oral.ts`, `topic-section.ts`, `node/generation.ts` |
| Sözlüde tam doğru ilk cevaba %67; doğru yazılan şey yeniden soruldu | Hakemin alıntısı boşluk/noktalama farkıyla "cevapta yok" sayılıp nokta düşüyordu ("a = b / c" ↔ "a=b/c"); 80 karakterden kısa her cevaba "Neden?" / "Biraz açar mısın?" deniyordu | Alıntı eşleşmesi boşluk ve noktalama farkını yok sayar; alıntının sözcüklerinin beşte dördü (sayıların tamamı) cevapta geçiyorsa da alıntıdır (cevapta olmayan alıntı yine sayılmaz). `ORAL_JUDGE_RULES` "TAM CEVAP TAM PUAN" (temel kavram, sıralama ya da bağıntı ilk cevaptaysa bütün noktalar covered; kısa/simgeli yazım eksik değil). Kod **yalnız yükseltir**: cevap beklenen noktaların hepsini (ya da örnek çözümü) taşıyor ve hakem çelişki işaretlemediyse tam puan (Paket H "kod hakemin puanını düşürmez" aynen). Bağıntı, sıralama (=, <, >, →) ya da gerekçe bağlacı taşıyan kısa cevap yeniden sorulmaz (`answerShowsWork`) | `oral-exam.ts` (`quoteInAnswer`, `gradeOralAnswer`, `visibleProbe`) |
| Doğrulanmış e-postanın şeridi öbür sayfalarda yeniden çıkıyor | Bayrak oturum belirtecinde (`app_metadata`) durur ve doğrulamadan sonra bir saate kadar bayat kalır; `/ogretmen` taze kullanıcıyı (`getUser`) okuyor, kabuk yükleyicisini kullanan bütün sayfalar bayat belirteci (`getSession`) okuyordu | Kabuk yükleyicisi belirteçte bayrak varsa (az sayıda hesap) taze kullanıcıyla teyit eder; şerit bayat belirteci bir kez tazeler. Bayrağı olmayan hesapta ek istek yok | `parity-shell-props.ts`, `email-verify-banner.tsx` |
| Ücretsiz hesapta Doğru/Yanlış "hazırlanıyor"da kalırken haftalık hak düştü | Ek turlar süre sınırsızdı (ücretsizde her tur normal hızda); işlev platform tavanında kesilince iade hiç çalışmıyordu | Motor kabuğunda **sert tavan** (`HARD_DEADLINE_MS` 270 sn): iş aşarsa beklenmez, ayırma iade edilir (hak yerinde). D/Y ek turu 75 sn bütçeli; sayı dolmazsa eldeki karışık set teslim edilir (en az yarısı ve dört önerme; ekran "N önermeden M tanesi hazırlandı" der). Stüdyo üretim uçlarında `maxDuration = 300` açık yazılı. Ekrandaki "her biri ikinci kez denetleniyor" sözü kalktı (26 Ekim'den beri tek geçiş; olmayan denetim vaat edilmez) | `teacher-engine-run.ts`, `true-false/generate/route.ts`, stüdyo ekranları |
| Derste adımı "Farklı anlat" yok | Düğme yalnız ders sonunda vardı ve bütün dersi yeniden yazdırıyordu (yeni ders hakkı) | Her anlatım adımının altında "🔄 Farklı anlat": aynı bilgi başka bir yoldan (benzetme ya da daha sade), **yeni olgu/sayı/formül eklenmez**, adımın sayıları aynen; önceki farklı anlatımlar isteğe eklenir (tekrar etmesin). Ders içi yardım: eğitmenle aynı ücret ve ücretsizde "derse dahil" sayacı. Önce dene ekranında cevaptan önce görünmez. İstek yaşam döngüsü kancasında; ders metni değişmez. Ders sonundaki "Farklı anlat" (yeni ders) yerinde | `step-reexplain.ts`, `api/learning/exam-prep/reexplain`, `exam-lesson-steps.tsx` (`StepReexplain`), `use-node-lifecycle.ts` |
| Kısa notun açık formülü derste yalnız sözle tarif edildi | Formül "kilit bilgi" olarak derste geçmesi yetiyordu; formül kartı istenmiyordu | Kaynaktaki açık denklem (iki yanında harf, sağ yanı işlem taşıyan eşitlik; atama satırı değil) bir `formula` bloğunda gösterilir: yazara `KAYNAKTAKİ FORMÜLLER` listesi, kartsız denklem kapsam açığıdır ve 30 Ekim'deki tek küçük tamamlama çağrısı formül bloğunu ister (yeni çağrı türü yok). Eşleşme yazımdan bağımsız (LaTeX de sayılır) | `lesson-key-facts.ts` (`sourceEquations`, `equationsWithoutCard`), `teacher-lesson.ts` |
| Kartlar hazırlanırken konuyla ilgisiz "Refleks" işlem sorusu | Isınma sekmesi konu adından bağımsız sabit sorular gösteriyordu | Sabit sorular kaldırıldı; refleks sekmesi yalnız çağıran yer hazırlığın kendi sorusunu verirse çizilir (bugün veren yok: sekme görünmez, kartlar doğrudan açılır) | `generation-warmup.ts(x)` |
| Destede sınav tarihi/kapsamı birden çok kartta | Deste denetimi yalnız aynı bilgiye bakıyordu | `CARD_META_RULE` (yazar + denetçi G) ve kod (`logisticsCard`): sınavın tarihi, saati, yeri, süresi, kapsamı, soru sayısı, puan ağırlığı ve dersin hocası/dönemi kart olmaz | `teacher-cards.ts` |
| Ana sayfa maketi her sekmede aynı (tıp) notu | Sahne sabitti | Sahne (`HeroStage`) seçili sekmenin vitrin örneğinden kurulur: dosya adı, konu, "önce dene" önermesi (örneğin sınav tuzağı), yol. Makette "gerçek bir ders" denmez ("Ders ekranı örneği"). Gerçek ders (`LESSON_SCENE`) özellik ızgarasında kalır | `hero-stage.tsx`, `landing-showcase.ts` (`heroStageFor`) |
| Vitrinde "İki şık arasında kaldım" hangi şıkları kastettiğini söylemiyor | — | Kutu "Bu soruda en çok karıştırılan iki şık A (…) ve C (…) şıklarıdır — aralarındaki fark:" diye başlar; cevabı söylemez | `twoOptionHeading` |
| Etiketler | — | Etkinliği kapatan ×: "Etkinliği kapat" (hesaptan çıkış gibi okunuyordu). Sunu dosyasında "N slayt" (`pageCountLabel`). Çoktan seçmeli soru-cevap adımı "Soru-Cevap Turu" (yolda "AI öğretmenle Soru-Cevap", araç seçicide "AI öğretmen" diyordu; sohbetle karışıyordu); eski kayıttaki ad ekranda yeni adla okunur (`LEGACY_NODE_TITLES`) | `exam-node/chrome.tsx`, `page-count-label.ts`, `exam-prep-plan.ts`, `node-heading.ts` |

Bekçi: `yazili-sayi-esdegerligi.test.ts`, `deneme-ilerlemeye-yansir.test.tsx`, `sozlu-konu-kilidi-tam-puan.test.ts`,
`uretim-tavani-iade.test.ts`, `adimi-farkli-anlat-formul-karti.test.tsx`, `ana-sayfa-maket-sekme.test.tsx`,
`etiket-duzeltmeleri-10-kasim.test.tsx`, `teacher-cards.test.ts`, `generation-warmup.test.ts`.

### Sohbet: anlatım stilleri, Türkçe aritmetik, duygu (aynı paket)

| Kusur | Kök neden | Kural | Nerede |
|---|---|---|---|
| "Adım Adım" ilk mesajda sonucu ve bütün adımları döküyordu | `wantsDirectAnswer` bu stilde her mesaj için doğrudan cevap istiyordu ("İLK CÜMLE TAM CEVAP"); mod satırı yalnız biçimi söylüyordu; eşitlik taşıyan her soru öğrencinin çözümü sayılıyordu | Adım Adım ve Sokratik modda çözülecek problemde cevap saklanır. Adım Adım'da tura özel satır (`stepTurnLine`): yalnız sıradaki tek adım, nihai cevap yok, "Devam et" daveti; çözüm içeride tam yapılır ve sağlanır. Yanıtın altında çipler: "N. adıma geç", "Cevabı ve tüm adımları göster". Selamlaşma ve kavram sorusunda zorlama yok; "eksiksiz çöz / tam çözüm" açık istektir. **25 Ekim'in "Adım adım tarzında her soru doğrudan cevaplanır" kuralı bilerek değişti** | `tutor-answer.ts`, `teacher-tutor.ts`, `chat-turn-lines.ts`, `tutor-reply-view.tsx` |
| Üç modun ne yaptığı yazmıyordu | — | Moda dokununca altında tek cümle (metinler tek kaynakta, `tutorStyleDescription`); seçili moda yeniden dokununca ve mesaj gönderilince kapanır (okuma alanı dar kalmasın) | `tutor-style.ts`, `tutor-mode-switcher.tsx` |
| "devam et" / "cevap kaç?" deyince yeni sayılarla yeni soru uyduruluyordu | Takip mesajını tanıyan bir şey yoktu | **Aktif soru kilidi**: takip ifadesi modelsiz tanınır (`tutor-turn.ts`), o turda satır eklenir (yeni soru uydurma; sayılar konuşmadaki sorudan birebir; öğrencinin son sorusu alıntıyla). Sunucudaki konuşma kaydından çalışır. Yeni alıştırma yalnız açıkça istenirse | `tutor-turn.ts`, `chat-turn-lines.ts` `activeQuestionLine` |
| Binlik noktalı sayı ondalık sanılıp sonuç bin kat küçük yazılıyordu | **Bizim kodumuz bozuyordu**: sohbetin sayısal sağlaması (`auditQuantitative` / `repairQuantitative`) noktayı ondalık okuyup doğru sonucu "düzeltiyordu" | Sohbet sağlaması Türkçe okur (`thousandsDots`; seçenek yalnız sohbette açık, yazılı deneme, sözlü ve soru çözücü eski davranışta). Ayrıca `verifyAndFixTurkishMathExpressions`: açık çarpma/bölme eşitliğinde yazılan sonuç gerçek sonuçtan **yalnız** 10^(3k) (k ≠ 0) kadar sapıyorsa sonuç düzeltilir; yuvarlama, birim dönüşümü, yaklaşık eşitlik, gerçek hesap hatası, tarih, kod bloğu dokunulmaz. "Kod metne dokunmaz"ın dar istisnası (yalnız sayıyı değiştirir, cümle yazmaz); günlük `chat_math_separator_fixed` | `turkish-math-fix.ts`, `chat-solve-check.ts`, `tutor-quant.ts`, `step-arithmetic.ts` |
| İlk mesajdaki duygu (sıkılma, sinir, kaygı) görmezden geliniyordu | Ruh hali yalnız haptan/günün kaydından geliyordu; mesaj metni okunmuyordu, üç kural ilk cümleyi cevaba zorluyordu | Duygu mesajdan modelsiz okunur (`message-feelings.ts`; genel Türkçe sözcükler, ders terimi sayılmaz) ve var olan ruh hali altyapısına eşlenir (ikinci sistem yok; kayda yazılmaz). Soru + duygu varsa tura özel satır ilk cümleyi duyguya göre açtırır: sıkılmada kolay geldiğini kabul + daha zor soru **teklifi**, sinirde tempo yavaşlar ve tek adım, kaygıda güvence ve en kolay parça | `message-feelings.ts`, `chat-turn-lines.ts` `emotionTurnLine` |
| Nötr sohbette "hâlâ aynı şekilde hissediyorum" kriz sorusu getirdi | O cümle depoda yok: modelin kendi refleksi; onu daraltan kural yoktu | Genel duygu ifadesi + kriz izi yok → kriz sorusu ve yardım hattı yok, doğal öğretmen karşılığı. **Güvenlik zayıflamaz:** açık kendine zarar / intihar / akut tehlike ifadesi (mesajda ya da geçmişte) → güvenlik satırı tek başına gider (ALO 183, 112). Denetimin destek yanıtı sohbete kaydedilmediği için karar `abuse_events`'e `chat-support` kapsamıyla yazılır; son 24 saatte kayıt varsa **ya da okunamazsa** daraltma yazılmaz. İçerik denetimi kapısı değişmedi | `chat-safety-context.ts`, `chat-turn-lines.ts`, `api/ai/chat/route.ts` |

Canlıda görülmesi gerekenler (model davranışı; birim testi istemin sözleşmesini tutar, modelin uymasını değil): Adım Adım'ın yalnız
1. adımı yazması ve çiplerin çıkması (çip yanıtta 'Devam et' davetini arar), takipte yeni soru uydurulmaması, soru + duyguda ilk
cümle, genel duygu ifadesinde kriz sorusunun gelmemesi. Bekçi: `guven-sohbet-turu.test.tsx`, `guven-duygu-kriz.test.ts`,
`guven-turkce-aritmetik.test.ts`.

**Kazanım kodu İlerleme'de de gizli (11 Kasım 2026):** hazır müfredat hazırlığının İlerleme sekmesinde (konu listesi, "ders oluştur" düğmesi, haftalık tablo, bilgi eksikleri) ve genel İlerleme'nin "Eksik konular" satırında konu adı `withoutOutcomeCode` ile yazılır; veri ve eşleştirme kodlu adla kalır. Bekçi: `ilerleme-kazanim-kodu.test.tsx`.

## Misafir ana sayfası ve süresiz ilk ders (11 Kasım 2026) — 7 adımlı tur, logo çekirdeği, sınav sabahı kâğıdı Plus'ta

Ürün sahibi: "misafir ilk giriş ekranı kalabalık olmasın, kısa ve net anlatsın; logoyu daha öne çıkar; klasik tasarımın
dışına çık, yenilikçi ve fütüristik olsun" ve aynı istekte: ücretsiz hesabın ilk dersi süreye ve haftalık hakka
takılmasın. Aşağıdaki kararların bir kısmı eski kuralları **bilerek** değiştirir; geri almayın. **Aynı gün ikinci turda renkler ve bölüm sayısı değişti:** bir sonraki bölüm ("Sinematik ana sayfa") geçerlidir; buradaki "üç bölüm" ve `#4f46e5` satırları tarihçedir.

| Kural | Nerede |
|---|---|
| **Ana sayfa üç bölüm:** (1) kahraman + dört hedef kitle sekmesi + 7 adımlı tanıtım turu, (2) Ücretsiz / Plus ikilisi, üç güven cümlesi ve Sigma şeridi, (3) sık sorulanlar + son çağrı. Kör deney kanıt kartı, "6 özel silah" ve tam karşılaştırma tablosu (1 Kasım vitrin farkları) **Özellikler sayfasına taşındı** (`/ozellikler#farklar`; `/ornek`teki kısa sürümün bağlantısı oraya gider). Kalkanlar: kanıt şeridi, dört adım, özellik ızgarası, plan karşılaştırma tablosu, kayıtsız vitrin (7 Kasım `InteractiveShowcase`), kahraman maketi (10 Kasım `HeroStage`) ve ana sayfadaki "Plus'ın bir ayı" (ödeme sayfasında ve yükseltme kapısında duruyor; 20 Ekim'in "misafir ana sayfasında ikinci bölüm" kararı değişti). Verileri de silindi (PROOF, STEPS, FEATURES, LESSON_SCENE, TRUST, SHOWCASE): gösterilmeyen söz depoda durmaz | `landing-page.tsx`, `audience-hero.tsx`, `landing-content.ts`, `landing-showcase.ts`, `ozellikler/page.tsx`, `advantage-sections.tsx` |
| **Tanıtım turu** (`FuturisticGuidedJourney`, `#nasil`): not → yol → ders → soru → kart → doğru/yanlış → Plus. Bütün metin ve saf yardımcılar `landing-journey.ts`te; **hiç ağ isteği yok**, dosya yüklenmez (örnek not hazır ve ekran bunu söyler). Yedi durak tıklanır (`aria-current="step"`), çözülmemiş soruda "Bu adımı geç", sonda "Turu baştan oyna". Adım değişince yeni adımın başı sabit menünün ve ilerleme çizgisinin altında değilse başa hizalanır (`.lj-stage` `scroll-margin-top`; "nearest" ekrandan uzun adımda hiç kaydırmıyordu). Sonuç halkası ziyaretçinin **gerçek** cevaplarından (`journeyScore`); sabit yüzde yazılmaz. "İki şık arasında kaldım" üründeki gibi cevabı söylemez ve hesabı vermez; karıştırılan çift doğru şık ile en yakın çeldiricidir. Koç cümleleri üründen (`coachReaction`). Örnek tek ve evrensel matematik (kök dışına çıkarma); uydurma istatistik yok. Son adımın kayıt bağlantısı seçili sekmeden (`journeySignupHref`). Plus adımında yalnız ücretsizde kapalı olanlar: podcast, çizimli video, sözlü, yazılı deneme ve sınav sabahı kâğıdı (bot düello Plus değil, listede yok) | `futuristic-guided-journey.tsx`, `landing-journey.ts`, `landing-journey.css` |
| **Kahraman kısa:** başlık değişmedi; seçili sekmenin tek cümlesi; iki düğme; üç gerçek (`HERO_FACTS`: kart istemiyoruz, ilk ders süresiz ücretsiz, otomatik yenileme yok); kabul edilen kaynaklar ve "Notun yok mu? Hazır müfredattan başla" (`HERO_INPUTS`). Sekme cümlesinde Plus'a özel iş anılmaz (bekçi) | `audience-hero.tsx`, `landing-showcase.ts` |
| **Üst menü** (bütün pazarlama sayfaları): logo çubuğun içinde küçük simge değil, çubuktan taşan "çekirdek" (3B işaret, logonun renklerinde yavaş dönen halkanın içinde); sayfa kaydırılınca çubuğa toplanır. Çubuğun alt çizgisi logonun şerididir (kehribar → macenta → indigo → camgöbeği), üstünde logodan kayıt düğmesine akan ışık; "Plus" yazısı aynı şeridin renginde. Aynı şerit turun ilerleme çizgisinde ve son çağrının kenarında. Menü kaydırmada **sabit** ve "Ücretsiz dene" telefonda da görünür. Hareket yalnız CSS'te, hareket azaltmada durur | `parity-site-header.tsx`, `parity-marketing.css` (`.mkh-*`) |
| **CSS tuzakları:** `.cs-marketing header { … }` sayfadaki her `<header>` öğesini boyar (tur ve plan kartlarında `<div>` kullanın). `:is(.cinematic-home, .cinematic-marketing) > * { position: relative }` Tailwind `sticky`'yi eziyordu: menü o güne kadar hiç sabit değildi; düzeltme `> header.mkh` kuralı. Seçici stilleri `audience-picker.tsx`in kendi CSS içe aktarımıyla gelir (Faz 9'a kadar `audience-tabs.tsx`). Dolu düğme zemini `#4f46e5` (beyaz yazıyla 4,5:1'in üstünde; `#6366f1` altında kalıyor). Menü sabit olduğu için pazarlama sayfalarında `section[id]` hedefleri `scroll-margin-top: 5.5rem` taşır | `parity-marketing.css`, `landing.css` |
| **Süresiz ilk ders (ücretsiz hesap):** ilk hazırlığın 1. konusunda adımın **ilk açılışı** (konu anlatımı, konu testi, doğru/yanlış, kartlarla tekrar, soru-cevap) haftalık ders sayacından düşmez ve sayaç dolu diye reddedilmez; SQL'in "derse dahil" sayacıyla ayrılır (günde 40, kötüye kullanım sınırı; **göç yok**). Haftalık 3 ders artık Çalışma Stüdyosu, "Farklı anlat", verilmiş adımın yeniden yazımı ve ilk olmayan hazırlık için. "İlk hazırlık": hesabın daha önce ücretsiz yol adımı ayırmadığı anda kurulmuş hazırlık (silip yeniden kurmak bedava döngü vermez; kanıt `credit_reservations`ta kalır). Önceden yazım haftalık hak doluyken de bu adımı yazar. Harcama sigortası bu adımda açıkça sorulur ve yol adımı `spend_cap_free`i kendi iletisiyle gösterir. Okuma düşerse eski davranış (haftalık sayaç). **31 Ekim'in "haftalık sayaç 1. konunun içinde de geçerli" kuralı değişti** | `first-lesson-cycle.ts`, `free-topic-rule.ts` `firstLessonCycleNode`, `node/start.ts`, `exam-node/gates.ts` |
| **Sınav sabahı kâğıdı Plus'ta** (31 Ekim Paket J3'te herkese açıktı; değişti). Kredi işi olmadığı için kapı sayfada: `plusOnlyLocked` (= `pathSkipKinds`: abone, Plus denemesi ve önizlemesi kapalı kurucu açık; "ücretsiz gibi gör"deki kurucu kilitli; okuma düşerse kilit yok). Ücretsizde kâğıt hiç yüklenmez, yükseltme ekranı açılır; hazırlık sayfasındaki bağlantı "Plus" rozetli; ana ekranın sınav günü cümlesi ücretsize kâğıdı önermez. `PLUS_ONLY_ACTIONS` ve SQL `plus_only_action` değişmedi; ücretsizde hiç açılmayanların açık listesi `PLUS_ONLY_FEATURES` | `sinav-sabahi/page.tsx`, `plus-only-gate.tsx`, `node-free-meter.ts`, `prep-share-tools.tsx` |
| **Metinler tek kaynaktan:** `FREE_FIRST_LESSON_SENTENCE`, `PLUS_ONLY_SENTENCE`, `FREE_TIER_SENTENCE` (yeniden yazıldı); fiyat tablosunda "İlk hazırlıkta ilk ders" ve "Sınav sabahı kâğıdı" satırları. "Sınırsız" yazılmaz: süre sınırı yok, günlük kötüye kullanım sınırı var | `free-tier-copy.ts`, `free-meters.ts`, `tier-presentation.ts` |

Yapıştırılan görev metninden bilerek sapılanlar (doğruluk ve "misafire gösterilen her söz bugün çalışıyor" kuralı için): iki
şık çifti metindeki harfler değil, doğru şık ile en yakın çeldirici; ipucu hesabı vermez; sonuç halkası sabit %100
değil; bot düello Plus kilidi diye gösterilmez; tur verisi `src/lib/marketing/`te.

Açık (ürün kararı bekler): "ilk hazırlık" tanımı dar tutuldu (öbür seçenek: her hazırlığın ilk konusu). Var olan ve
dokunulmayan davranış: `final_check` ve `readiness` adımı ilk konunun kimliğini taşıyorsa `freeTopicGate` onu kilitlemez
(ilk ders döngüsüne dahil değildir, haftalık sayaçtan düşer).

Bekçi: `misafir-turu.test.tsx`, `landing-showcase.test.ts`, `marketing-claims.test.ts`, `ilk-ders-dongusu.test.ts`,
`sinav-sabahi-plus.test.tsx`, `free-tier-counts.test.ts` (PGlite), e2e `vitrin.spec.ts`, `donusum.spec.ts` (375 ve 360 px: tur baştan sona,
taşma 0, dokunma ≥ 44 px, ağ isteği yok; menü sabit).

## Sinematik ana sayfa (11 Kasım 2026, ikinci tur) — mavi yok: sıcak siyah, kâğıt beyazı ışık, logonun şeridi

Ürün sahibi sabahki tasarımı görünce: "mavi arka ton, mavi düğmeler çok basit kaldı; klasik bir yapay zekâ sitesi gibi
oldu. Yenilikçi, sinematik ve fütüristik olsun. Ana ekran çok boş olmuş; karşılaştırmalarımız da olsun. Her giren
'vay be' desin." Mantık (tur, sekmeler, süresiz ilk ders) aynen kaldı; görünüm baştan kuruldu. Bu bölüm sabahki
"Misafir ana sayfası" bölümünün **renk ve bölüm sayısı** satırlarını ve 19 Ekim'in "pazarlamada birincil eylem mavi"
kuralını değiştirir. Yeniden açmayın:

| Kural | Nerede |
|---|---|
| **Palet (yalnız pazarlama sayfaları):** zemin sıcak siyah `#0b0907`, yüzeyler `#15110d` / `#1e1813`, metin `#f7f1e8`, soluk `#b9ada0`. **Birincil eylem kâğıt beyazı** `#f6ecd9`, üstündeki yazı mürekkep `#1b140d` (`--lp-action`, `--lp-on-action`, `.mk-btn-primary`, turda `--lj-paper`). Tek renk kaynağı **logonun şeridi**: kehribar `#ffb224` → gül `#ff4d8d` → mor `#8b5cf6` → camgöbeği `#22d3ee`. Mavi zemin, mavi düğme, çivit ve camgöbeği vurgu yok (bekçi stil dosyalarını tarar). Altın yine yalnız marka ve Plus. **Uygulamanın içi (öğrenci kabuğu) mavide kalır** (`tokens.css` değişmedi); `/ornek`teki ders ekranı ürünün kendi rengini gösterir | `landing.css` (belirteçler), `home-cinema.css`, `landing-journey.css`, `cinematic-home.css`, `parity-marketing.css`, `advantage.css` |
| **Şerit sayfanın anlatıcısıdır:** kahramanda ders notundan çıkıp çalışma yoluna dönüşür, başlığın altını çizer, bölüm başlıklarının altındaki kısa çizgidir, karşılaştırmada iki tarafı ayıran omurgadır, birincil düğmenin ışığıdır, üst menüde sayfa kaydıkça açılan ilerleme çizgisidir (`animation-timeline: scroll()`; tanımayan tarayıcıda ve hareket azaltmada tamamı açık). Yeni bir süs rengi eklemeyin; renk gerekiyorsa şeritten alın | `home-cinema.css` (`--hm-ribbon`), `parity-marketing.css` (`.mkh-rail::before`) |
| **Sahneler (sırayla):** (1) kahraman: söz + sahne, dört sekme; (2) 7 adımlı tur; (3) karşılaştırma düellosu, başında kör deney kartı (`#farklar`); (4) film şeridi; (5) Ücretsiz / Plus ve güven satırı; (6) sık sorulanlar, son çağrı. Her sahnede tek başlık ve en çok tek cümle; gerisini görsel söyler. Sabahki "üç bölüm" düzeni bununla değişti | `landing-page.tsx` |
| **Kahramandaki sahne** (`HeroScene`): bir ders notu (kâğıt, el yazısı `--font-hand`, fosforlu satır) ve ondan çıkan ışık şeridi; şerit dört duraktan geçer ve "Sınava hazır" halkasında biter. Duraklar **ücretsiz ilk dersin adımlarıdır** (`FIRST_LESSON_STEPS` ile aynı sıra; bekçi karşılaştırır), simgeler ürünün 3B seti. Şeridin yolu ile durakların yeri aynı düzlemde (500 × 600) elle verilir, birlikte değişir. Ölçüler kabın genişliğine bağlı (`cqw`): telefonda da aynı kompozisyon. İmleç sahneyi birkaç derece eğer (yalnız fare, hareket azaltma kapalıyken). Ekran okuyucuya tek cümle (`role="img"`). Notta "sınavda çıkar" gibi söz yazılmaz | `hero-scene.tsx`, `landing-content.ts` `HERO_SCENE` |
| **Karşılaştırma düellosu** (`LandingDuel`): metin `advantage-content.ts`ten (kanıtlı satırlar, rakip adı yok); yalnız sunum değişti. Ortada şerit omurga, satırın simgesi onun üstünde; sağda Cortex Plus ışıkta (çerçevesi şerit), solda genel botlar sönük ve kesik çizgili. Telefonda tek sütun, şerit solda. Tablo hâli `/ozellikler`de de duruyor | `landing-duel.tsx`, `HOME_COPY.duel` |
| **Film şeridi** (`FeatureReel`): on iki etkinlik tek satırda, yana kayar (dokunma, tekerlek, klavye, iki düğme); sayfa uzamaz. Kareler koleksiyon, numara yok. Plus kareleri etiketli ve gerçek kilitlerle aynı (podcast, çizimli video, sözlü, yazılı deneme, sınav sabahı kâğıdı); ilk dersin adımları etiketsiz | `feature-reel.tsx`, `REEL_FRAMES` |
| **Tuzaklar:** film greni sabit katmanda **karışım kipi olmadan** (hareketli öğelerin çevresinde dikdörtgen iz bırakıyordu). Projeksiyon ışını `conic-gradient` + `blur` değil, döndürülmüş radyal leke (kutunun kenarı görünüyordu). Kâğıt zeminde `color: #fff` kalmasın (`--lp-on-action`). Git Bash'te `node -e` içine ters eğik çizgili düzenli ifade yazmayın: MSYS yol çevirisi dizgeyi bozuyor; dosyayı Edit ile değiştirin | `home-cinema.css` |

Bekçi: `sinematik-ana-sayfa.test.tsx` (palet, sahne durakları ↔ ilk ders adımları, düello satırları, film şeridi Plus etiketleri,
sahne sırası, yazı tabanı), `misafir-turu.test.tsx`, `marketing-claims.test.ts`, e2e `vitrin.spec.ts` (ana sayfada sahne, kör deney,
düello, film şeridi ve planlar 375 ve 1280 px'te görünür ve taşmaz), `donusum.spec.ts`, `responsive-a11y.spec.ts`.

## Turda ürünün kendi ekranları (11 Kasım 2026, üçüncü tur) — çizim değil, gerçek bileşen

Ürün sahibi: "Şu an örnek olarak köklü sayıları veriyoruz. Sistemde nasıl bir ekranla karşılaşacaklar, onu
göstermemiz lazım. Bunun kodlama kurgusunu iyi yap; görsel olarak da sisteme uysun." O güne kadar turun ders, soru,
kart ve doğru/yanlış adımları tura özel çizimlerdi (`lj-formula`, `lj-option`…): ürüne benziyordu ama ürün değildi.
Yeniden açmayın:

| Kural | Nerede |
|---|---|
| **Tur ekran çizmez; ürünün bileşenlerini çalıştırır.** Ders → `ExamLessonSteps`, konu testi → `ExamQuizPlay` + `TwoOptionHint`, kartlar → `FlashCard` + `CardGradeButtons`, doğru/yanlış → `TrueFalseFocusCard`. Ziyaretçinin gördüğü ekran kayıt olunca göreceği ekrandır; üründe bir ekran değişince tur kendiliğinden değişir. Tura özel bir ders/soru/kart çizimi yeniden yazmayın | `components/landing/tour/product-screens.tsx` |
| **Örnek veri ürünün veri biçimindedir:** `TOUR_LESSON` bir `LessonV3` (bekçi `lessonV3Schema`dan geçirir), soru `PublicQuizQuestion`, önermeler ürünün önerme biçimi (`correctedStatement`). Konu değişecekse yalnız bu dosya değişir. İçerik evrensel matematik; uydurma istatistik yok | `lib/demo/guest-tour.ts` |
| **Notlandırma ürünle aynı işlevden:** ders paketi turda da mühürlü gider (`sealLessonV3ForPlay`), cevap `gradeLessonSectionCheck` ile notlanır; sunucu eylemi (`grade-check`) de aynı işlevi çağırır. "İki şık arasında kaldım" aynı bileşendir; ipucu `resolve` ile örnek veriden gelir (üründe `resolve` verilmez, sunucuya gider). İpucu hangi iki şık seçilirse seçilsin cevabı ve hesabı söylemez | `lesson-play.ts`, `node/actions/grade-check.ts`, `two-option-hint.tsx` |
| **Uygulama çerçevesi:** ekranlar pencere çubuklu bir çerçevede, uygulamanın kendi kabuk sınıflarıyla çizilir (`dark cp-sor-root cp-sor-root--session` → `cp-exam-page cp-exam-node`): renk ve ölçü ürünün stil dosyalarından gelir (çerçevenin içi bilerek ürünün rengindedir: mavi eylem). `tour-product.css` çerçevenin içinde **renk, yazı tipi, kenar yazmaz**; yalnız yerleşimi sığdırır (kabuk sayfa boyu olmaz, dersin üst çubuğu yapışmaz, düğmeler en az 44 px). Bekçi bunu tarar | `styles/tour-product.css` |
| **İlk yükte yok:** ürün ekranları ayrı parçadır (uygulamanın stil dosyası ~370 KB). Tur ekrana 600 px yaklaşınca ya da ilk dokunuşta **düz `import()`** ile yüklenir; `next/dynamic`, `React.lazy`, Suspense yok (bu projede sayfayı boşaltıyor). Yüklenirken çerçevenin yeri belli; yükleme düşerse "Tekrar dene" | `futuristic-guided-journey.tsx` `loadScreens` |
| **Tur yalnız sırayı tutar:** ilerleme rayı, adım geçişi, "Bu adımı geç" ve sonuç halkası. Sonuç gerçek cevaplardan (konu testi sorusunun ilk kilitlenen cevabı + iki önerme). Hiç ağ isteği yok (e2e sayar) | `landing-journey.ts` (`JOURNEY_PRODUCT_STEPS`, `journeyScore`) |
| Henüz çizim olan iki adım: "Not" (tarama benzetmesi) ve "Yol" (yol haritası listesi). Gerçek hazırlık sayfasını (`ExamPrepHome`) gömmek ayrı iş: bileşen büyük ve kendi isteklerini atıyor | — |

Tuzaklar: formül kartının ifadesi `RichBody`den geçer, TeX `$…$` içinde yazılmazsa ham görünür. Ürünün bazı kaynak
bekçileri yorumdaki cümleyi arar (`lesson-prompt2-gates`: `Tekrarın "doğrusu" (22 Ekim 2026 inceleme)`); yorumu
taşırken cümleyi koruyun.

Bekçi: `misafir-turu.test.tsx` (şema, hesap, notlandırma, ipucu, gerçek bileşenlerle ekranlar, parça yükleme, çerçeve
kuralları), e2e `donusum.spec.ts` (375 ve 360 px: tur gerçek ekranlarla baştan sona, taşma 0, dokunma ≥ 44 px, ağ isteği yok).

## Ücretsiz hesap = tek ders (11 Kasım 2026 akşamı) — haftalık 3 ders hakkı kalktı

Ürün sahibi: "Yeni kayıt olan denemesi için kayıtlı kullanıcıya sadece 1 ders ücretsiz vereceğiz. Ama doküman olarak
da bir sınır verelim. Daha fazlası için Plus'a yönlendireceğiz." İki soru soruldu; cevaplar: haftalık 3 ders
**kalksın**, belge sınırı **toplam 25 sayfa kalsın** (kod değişmedi; kapıda ve fiyat tablosunda görünür). 24 Ekim'in
"haftada 3 ders" ve sabahki "haftalık 3 ders Stüdyo ve Farklı anlat için" kuralları **bilerek** değişti. Yeniden açmayın:

| Kural | Nerede |
|---|---|
| **Ücretsiz hesapta açık olan:** ilk hazırlığın 1. konusunun ders döngüsü (konu anlatımı, konu testi, doğru/yanlış, kartlar, soru-cevap; "derse dahil" sayacı, günde 40), günde 3 sohbet mesajı, günde 1 fotoğraftan çözüm, 1 hazırlık, toplam 25 sayfa belge. Ders sayacının (`lesson`) hakkı **0** (`FREE_LIMITS.lesson`; `FREE_LESSONS_PER_WEEK` silindi) | `free-meters.ts`, `first-lesson-cycle.ts` |
| **Ders sayacına düşen her iş ücretsizde Plus'a yönlenir:** Çalışma Stüdyosu'nda test, kart, doğru/yanlış ve çalışma planı üretimi; "Farklı anlat" (yeni ders); verilmiş adımın yeniden yazımı; ilk olmayan hazırlığın dersi; dersi açılmamış konunun testi; **düello kurma** ve **zor soru** üretimi (paylaşılan bir düelloyu oynamak açık; "AI rakiple hemen başla" da yeni düello kurduğu için Plus'ta). Kapı tek işlev: `freeLessonGate` → `open` (abone, Plus denemesi, önizlemesi kapalı kurucu) / `gift` (cüzdan bakiyesi işi karşılıyor: davet hediyesi, eski ek paket) / `plus` (402 `free_lesson_limit`). Kaynak okuma, kayıt, kredi ayırma ve model çağrısından ÖNCE; `reserveCredits`, yol adımı açılışı ve Stüdyo uçları aynı işlevi çağırır. Önceden yazım açılamayacak içeriği yazmaz. Okuma düşerse ücretsiz iş verilmez (plan okunamazsa karar SQL'de, cüzdan okunamazsa ayırma bakiyeden denenir) | `free-lesson-gate.ts`, `credits/service.ts`, `node/start.ts`, Stüdyo üretim uçları |
| **Kayıtlı içerik açık kalır:** "Tekrar incele" ve "Dersi tekrarla" kapıdan önce döner (kredisiz, modelsiz); dersi açılmış konunun testi ve kartları "derse dahil" sayacıyla çalışmaya devam eder | `node/start.ts` |
| **Kapı beklemeyi önermez:** haftalık geri sayım yok; "İlk dersini kullandın" + Plus (`FREE_LESSON_GATE_LINE`, `FREE_LESSON_REFUSAL_MESSAGE`). Stüdyo kartlarında Konu Testi, Kartlar ve Doğru/Yanlış ücretsizde "Plus" rozetli (bakiyesi olan ücretsiz hesapta da rozet görünür; iş yine bakiyeden açılır) | `credit-gate.tsx`, `upgrade-sheet.tsx`, `free-reach.ts`, `studios.ts` |
| **`/krediler`** haftalık ders sayacı yerine ilk dersin durumunu yazar: "Hazırlığını kurunca açılır / Açık / Tamamlandı" (`firstLessonStatus`; okunamazsa yalnız kural) | `free-topic-gate.ts`, `krediler/page.tsx` |
| **Metinler tek kaynaktan:** `FREE_TIER_SENTENCE` (ilk ders + günde 3 mesaj + günde 1 fotoğraf), `FREE_DOCUMENT_SENTENCE` (toplam 25 sayfa); fiyat tablosunda "Öbür konular ve yeni anlatım" ile "Stüdyoda test, kart ve doğru/yanlış üretimi" satırları ücretsizde "Plus'ta"; "Plus'ın bir ayı"nda ücretsiz sütunu "İlk ders"; ana sayfa SSS'si ve film şeridi buna göre ("Kendi düellonu kurmak Plus'ta"). Hoş geldin e-postası haftalık ders saymaz | `free-tier-copy.ts`, `tier-presentation.ts`, `plan-value.ts`, `landing-content.ts`, `lifecycle-templates.ts` |
| **SQL ikinci hat:** göç `20261111180000_free_lesson_trial.sql` (`free_meter_limit('lesson')` 3 → 0; `credit_reserve_metered` sınırı 0 olan sayacı `free_usage`'a yazmadan "dolu" sayar; yalnız aynı imzayla yeniden tanımlama). **Yayın sırası: önce kod, sonra göç** (kod kapısı tek başına yeter; göç önce gelirse de bozulmaz). Geri almak: iki fonksiyon `20261024121000`'deki gövdeleriyle **ve** kod birlikte. `/admin/sistem` satırı "Ücretsiz hesap: tek ders (SQL sınırı)" | göç, `schema-probe.ts` |

Davet hediyesi (90 kredi) artık "3 ders" değil, bakiye: Stüdyo üretimi ve "Farklı anlat" onunla açılır, ama 2. konuyu
açmaz (konu kilidi `free_topic_limit` ayrı kapı). Hazır müfredat havuzundan gelen ders sayaçlara hiç girmez (model
çağrısı yok); konu kilidi yine geçerli.

**Ürün sahibinde açık:** hukuki metinler (`legal/terms-text.ts`, `legal/texts.ts`) hâlâ "haftalık ders … sayısı
sınırlıdır" diyor; cümle yanlış değil ama eski. Değiştirmek sürüm değişikliği ve herkese yeniden onay demek.

Bekçi: `ucretsiz-tek-ders.test.ts` (kapı kararları, uçlar, metinler, göç PGlite'ta), `free-tier-counts.test.ts`,
`free-meters.test.ts`, `free-reach.test.tsx`, `marketing-claims.test.ts`, `node-route-contract.test.ts`, `schema-probe.test.ts`.

## Misafir kokpiti (11–12 Kasım 2026 gecesi) — kahraman ve tur tek ekranda, gerçek dosya kapısı, canlı Plus önizlemeleri

Canlı ana sayfa gerçek bir öğrenci gözüyle denetlendi; altı kusur çıktı: ilk ekranda tıklanamayan bir şema ve hemen
altında aynı akışın turu; "yapay zekâyla canlandırılan öğrenci" sözü güveni kırıyor; turun başında "hiçbir dosya
yüklenmez" uyarısı ve gerçek bir dosya kapısının olmayışı; Plus adımında yalnız metin kutuları; soluk sekmeler ve
sekmeyle değişmeyen tur; aynı beş özelliğin üç kez anlatıldığı ~5.000 px'lik sayfa ve içeriği kapatan çerez kutusu.
Bu bölüm aynı günün "Sinematik ana sayfa" ve "Misafir ana sayfası" bölümlerinin **sahne sayısı, kahraman sahnesi ve
film şeridi** satırlarını değiştirir; palet, başlık ve "turda ürünün kendi ekranları" kuralları aynen geçerlidir.
Yeniden açmayın:

| Kural | Nerede |
|---|---|
| **Ana sayfa dört bölüm:** (1) kahraman + dört sekme + 7 adımlı kokpit, (2) "Aynı not, iki ayrı sonuç", (3) planlar ve güvenceler, (4) sık sorulanlar + son çağrı. Durağan kahraman sahnesi (`HeroScene`) ve film şeridi (`FeatureReel`, "Bir nottan çıkan her şey") **silindi**: anlattıklarını kokpit canlı gösteriyor; verileri de gitti (`HERO_SCENE`, `REEL_FRAMES`). Aynı özellik sayfada üç kez anlatılmaz | `landing-page.tsx`, `landing-content.ts` |
| **Kokpit kahramanın içinde ve ilk ekranda.** Üstte söz kısa: başlık (geniş ekranda tek satır), sekmenin cümlesi, tek satırda dört sekme + kayıt düğmesi; hemen altında tur konsolu (`section#nasil.lj`, `.hm-hero-cockpit`). Kısa gerçekler ve "notun yok mu" bağlantıları konsolun ALTINDA. Ölçüm (gerçek tarayıcı): 1366×768'de konsol 304. px'te, örnek not kartı 521. px'te başlar (dizüstünde görünen alan ~650 px); 375×812'de konsol 397, ilerleme rayı 495, örnek not kartı 675. px. Kahramana yeni satır eklerken bu ölçüyü bozmayın | `audience-hero.tsx`, `home-cinema.css` (`.hm-hero-grid`) |
| Ürün ekranları ve Plus önizlemeleri ilk yükte yok. Kokpit ilk ekranda olduğu için parça "ekrana yaklaşınca" değil (`IntersectionObserver` kalktı), ziyaretçi kokpite **dokununca** (`pointerenter` / `pointerdown` / odak) ya da adıma gelince istenir; önizlemeler Plus adımından iki adım önce. Düz `import()`; `next/dynamic`, `React.lazy`, Suspense yok | `futuristic-guided-journey.tsx` |
| **Stil taşıyan parça geçişin içinde istenir** (12 Kasım 2026, önizleme yayınında ölçüldü). Next, sonradan yüklenen parçanın stil dosyalarını kökteki bir bileşenle (`RuntimeStyles`, `<link precedence>`) çizer; React o dosyalar inene kadar o güncellemeyi ekrana işlemez. `import()` olağan bir olayın içinde çağrılınca bu bekleyiş acil güncellemelerle aynı kümeye girer (React 19'da Sync, InputContinuous ve Default şeritleri birlikte işlenir): stil dosyaları inene kadar **sayfadaki hiçbir tıklama ekrana yansımaz**. Kokpitte fare konsola girince ya da ilk dokunuşta sekme 1,8 sn geç değişiyor, tarama animasyonu hiç görünmeden yol haritası açılıyordu. Ölçüm (stil dosyaları 3 sn bekletilerek, üretim derlemesi): sekme 3.423 ms → 54 ms; tarama görünmüyordu → 71 ms'de başlıyor; ürün ekranı stilsiz açılmıyor. Kural: stil taşıyan parçanın `import()`'u `startTransition` içinde çağrılır (kökteki bileşenin güncellemesi geçiş şeridine düşer, tıklamaları bekletmez) ve hazır ekran da geçişle yazılır (stil dosyalarıyla aynı kümede işlenir). "Yükleniyor" durumu geçişin dışında, hemen yazılır | `futuristic-guided-journey.tsx` `loadScreens` / `loadPreviews` |
| **Sekme turun bağlamını değiştirir:** örnek not tek (matematik); `tourContext` (≤ 90 karakter, "Örnek not matematik; …") ve yol haritasının ilk çipi (`examWord`: "Yazılına / Sınavına / Vizene 7 gün var") seçili sekmeden. Dört ayrı örnek ders yazılmadı (dört içerik seti doğrulama ister); gerekirse yalnız `guest-tour.ts` büyür | `landing-showcase.ts`, `journeyGoals` |
| **Sekmeler yüksek kontrastlı, mavi değil.** Seçili olmayan sekme dolu koyu yüzey (#1e1813), belirgin çerçeve ve tam açık yazı (≈15:1); seçili sekme birincil eylemle aynı dilde: kâğıt beyazı zemin, mürekkep yazı, şeridin renklerinden hale. Görev metnindeki çivit/camgöbeği sınıfları (`bg-indigo-600` …) **bilerek uygulanmadı**: ürün sahibi aynı gün maviyi reddetti; bekçi mavi eylem rengini tarar | `landing-showcase.css` |
| **Birinci adım iki kapı.** A: hazır örnek not ("Örnek not" diye etiketli); kart çekirdeğe sürüklenir ya da dokunulur, 1,2 sn tarama, yol açılır. B: misafirin **kendi dosyası** (seçici ya da çekirdeğe bırakma; ürünün okuduğu türler, kurulumla aynı boyut sınırı, en çok 10 dosya / 100 MB). "Hiçbir dosya yüklenmez" uyarısı kalktı; yerinde doğru ve olumlu söz var: dosya "bu cihazda bekliyor; hiçbir yere gönderilmedi" | `futuristic-guided-journey.tsx`, `JOURNEY_OWN` |
| **Dosya köprüsü (söz gerçek olsun diye):** misafirin dosyası sunucuya GİTMEZ. Dosya IndexedDB'de (`cp-guest-doc`), işareti sekme oturumunda (`sessionStorage` `cp:guest-doc`); süre 2 saat. Kayıt bağlantısı `?kaynak=belge&next=/deneme-sinavlari/olustur` taşır; kayıt ekranı dosyanın beklediğini söyler; kurulumun materyal adımında "Ana sayfada seçtiğin … burada · **Bu dosyayı ekle**" kartı çıkar ve dosya bildiğimiz yükleme yoluna (`takeFiles`) verilir, sonra silinir. **Öğrencinin dokunuşu olmadan yüklenmez** ve işareti olmayan sekme kaydı göremez (ortak bilgisayarda başkasının dosyası hesaba girmesin). Tarayıcı saklayamazsa (gizli sekme, kota) kart bunu söyler ve dosya yeniden seçilir. Süresi geçen kayıt ana sayfa açılırken silinir; süresi geçmemiş kayda başka sekme dokunmaz | `lib/documents/guest-handoff.ts`, `guest-document-offer.tsx`, `exam-create-wizard.tsx`, `kayit/signup-wizard.tsx` |
| **Her adım bir sonrakine davet eder:** yol haritasında "Şimdi 1. dersi aç"; her ürün ekranının altında şeritten çerçeveli, parlayan "sıradaki adım" düğmesi (`JOURNEY_NEXT_LABEL`; eski "Bu adımı geç" bağlantısının yerine). Dolu değil: çerçevedeki ürün düğmeleriyle yarışmaz; adım oynanmadan da ilerlenir | `landing-journey.ts`, `.lj-next` |
| **Kart 3B döner, üründe de.** Dönüş tura özel bir çizim değil, ürünün `FlashCard`ında: her dokunuşta tam bir `rotateY` dönüşü; içerik hemen değişir (ekran okuyucu ve çağıran beklemez), dönüşün ilk yarısında yazı gizlidir. `data-turn` düğmenin kendisinde dokunuş anında değişir: **çizim bileşeni durum tutmaz** (bekçi `node-modules-layout.test.ts`; `useState` eklemeyin). Kartın altındaki düğmeler ürünün kendi değerlendirme düğmeleri; görev metnindeki "Tekrar sor / Öğrendim" düğmeleri yazılmadı (tur ekran çizmez) | `exam-node/cards.tsx`, `parity-shell.css` |
| **Plus adımı: üç canlı önizleme, ürünün kendi parçalarıyla** (`tour/plus-previews.tsx`, ayrı parça). *Podcast*: gerçek bir bölümün sesinden ~15 sn (`public/ornek/podcast-ornek.mp3`: `/ornek` sayfasındaki hazır bölümün ilk iki satırı, ürünün kendi sesleri; süreler dosyanın ölçülen süreleri), ses dalgası ve ürünün karaoke bileşeni. **Tarayıcının robot sesi (Web Speech) kullanılmaz** ve uydurma diyalog "bölüm" diye gösterilmez; bu yüzden kesitin konusu turdaki not değil (fotosentez) ve kart bunu yazar. Ses yüklenemezse kelimeler sessiz akar ve ekran söyler. *Çizimli video*: ürünün çizim tahtası (`SketchBoard`, dışa aktarıldı) ve alt yazı parçalayıcısı; ses yerine sayaç ("sessiz önizleme" diye yazılı); çerçeve doğal ölçüsünde çizilip küçültülür. *Sınav sabahı kâğıdı*: ürünün derleyicisi (`buildCramSheet`) turdaki örnek dersten çıkarır, ürünün görünümü çizer (`CramSheetView preview`: h3, yazdırma düğmesi yok, baskı sınıfı yok). Geniş ekranda (≥1024 px) üçü yan yana, darda seçiciyle tek tek. Önizlemesi olmayan Plus işleri tek satırda (`JOURNEY_PLUS_ALSO`) | `plus-previews.tsx`, `tour-previews.css`, `guest-tour.ts` (`TOUR_PODCAST_SAMPLE`, `TOUR_SKETCH`) |
| **Kör deney kartı ana sayfada yok** ("yapay zekâyla canlandırılan öğrenci" sözü "kendi kendilerine 100 vermişler" diye okunuyordu); Özellikler sayfasında dipnotuyla duruyor. Yerinde **"aynı not" kartı** (`SAME_NOTE_CASE`): ortak girdi (aynı ders notu), solda genel bot, sağda Cortex Plus. Cortex tarafındaki her satırın kodda kanıtı var. "Çift kontrollü yazım" bugün gerçekten çalışan iki şeydir: yazardan sonraki hafif doğrulayıcı çağrısı (ders ve test) ve kodun anahtar denetimi. **Yazılmayanlar:** "sembolik matematik çözücü" (yok), "birebir korur" (mutlak söz), "4 şık yabancı format" (LGS dört şıklıdır), "%100", "10 saniyede". Öbür sütun fark tablosundaki satırların yumuşatılmış hâli; rakip adı yok | `advantage-content.ts`, `landing-duel.tsx` |
| **Fark satırları açılır ve beş tane.** Kartın zaten anlattığı iki fark (şekil okuma, şık sayısı) altta ikinci kez yazılmaz (`HOME_DUEL_ROW_IDS`); satırlar `<details>`: kapalıyken başlık ve hüküm, açılınca iki cevap; ilki açık gelir; tam tablo `/ozellikler#farklar` | `landing-duel.tsx`, `home-cinema.css` |
| **Planlar üç kart:** Ücretsiz ("İlk ders süresiz açık" rozeti), Plus, Sınav Haftası; güven satırı ve Sigma şeridi. Fiyat elle yazılmaz (`loadPlusPrices`). SSS'nin "İçerik yanlış olursa" cevabı bugünkü motoru anlatır (yazar + ikinci kontrol çağrısı + kod); eski "kavram kavram denetleniyor, düzelmeyen gösterilmiyor" cümlesi 26 Ekim'den beri doğru değildi | `landing-page.tsx`, `landing-content.ts` |
| **Çerez bandı ince bir alt şerit** (bütün sayfalarda): masaüstünde tek satır (metin solda, üç düğme sağda, ~60 px), telefonda kısa metin + üç eşit düğme (~105 px). Uyum kuralları aynen: üç düğme eşit ve 44 px, analitik varsayılan kapalı, politika bağlantısı; başlık satırı kalktı. Bant açıkken pazarlama sayfasının sonu şeridin arkasında kalmaz (`body:has([data-cookie-banner])`) | `cookie-banner.tsx`, `legal-consent.css` |

Sayfa boyu (gerçek tarayıcı, 1366 px): ~5.000 → **4.021 px**; telefonda (375 px) 6.909 px. Görev metnindeki ~2.800 px
tutmadı: kalan dört bölümün her biri istenen içerik (kokpit, karşılaştırma, üç plan, dokuz soru, son çağrı, altbilgi).
Daha da kısaltmak içerik kararıdır (ör. fark satırlarını ya da son sahneyi kaldırmak).

Tuzaklar: (1) Yerleşik tarayıcı bölmesi arka planda geçişleri ve animasyonları ilerletmiyor; seçili sekme ya da
bağlam satırı bayat görünür. DOM'dan ya da Playwright görüntüsünden doğrulayın. (2) Playwright "sabit" olmayan öğeye
tıklamaz: sürekli yüzen örnek not kartı (`.lj-file`) yerine çekirdeğe (`button.lj-zone`) tıklatın. (3) Tam sayfa
görüntüsü kaydırma ile açılan bölümleri (`data-cinematic-reveal`) boş çeker; bölüm bölüm kaydırıp çekin. (4) Git
Bash heredoc'u betiği CRLF yazıyor, depodaki dosyaların bir kısmı da CRLF: çok satırlı metin arayan düzenleme betiği
iki tarafı da LF'e çevirip aramalı, yoksa "bulunamadı" der ve hiçbir şey yapmaz. (5) `ucretsiz-tek-ders.test.ts`
kurulumu gerçek saatle, testleri sabit sahte saatle koşuyordu; gerçek saat sahte saati geçince (11 Kasım 18:00 UTC)
kalıcı olarak düşmeye başladı. Sahte saat kullanan dosyada veritabanı kurulumuna `now()` yazmayın, sabit tarih yazın.
(6) Yukarıdaki donma yerelde görünmez: geliştirme sunucusunda ve yerel üretim sunucusunda stil dosyaları anında gelir.
Yayından önce önizleme yayınına (Vercel) karşı gerçek tarayıcıyla ölçün ya da yerelde stil dosyalarını bekletin
(Playwright `page.route` ile `/_next/static/**.css`). Yerel üretim sunucusu: `next build`, sonra başlatma ayarı
`cortex-plus-uretim` (`next start -p 3010`). Ölçüm betiği `page.waitForTimeout` sonrası tek okuma yapıyorsa gecikmeyi
"sekme çalışmıyor" diye gösterir; öznitelik değişimini zaman damgasıyla izleyin.

Bekçi: `misafir-turu.test.tsx`, `misafir-dosya-koprusu.test.tsx`, `sinematik-ana-sayfa.test.tsx`,
`landing-showcase.test.ts`, `marketing-claims.test.ts`, `node-modules-layout.test.ts`; e2e `donusum.spec.ts` (375 ve
360 px: yedi adım + üç önizleme, taşma 0, dokunma ≥ 44 px, ağ isteği yok; misafirin dosyası sunucuya gitmeden
kuruluma taşınır; 1366 px'te kokpit ilk ekranda; stil dosyaları bekletilirken sekme ve tarama hemen işlenir, ürün
ekranı stilsiz açılmaz), `vitrin.spec.ts`, `uyum.spec.ts` (şerit yüksekliği).

## Tam ekran kaydırmasız tur stüdyosu (13 Kasım 2026) — ana sayfada iç kaydırma yok, sayfa 60 FPS

Ürün sahibi önizlemeyi telefonda denedi: 4. adımda yalnız A ve B şıkkı görünüyordu (C-E için iç kutuda kaydırmak
gerekiyordu), ana sayfa kayarken takılıyordu. Bu bölüm "Misafir kokpiti" bölümünün "kokpit kahramanın içinde" ve
"geniş ekranda üç önizleme yan yana" satırlarını **bilerek** değiştirir. Yeniden açmayın:

| Kural | Nerede |
|---|---|
| **Ana sayfada yalnız birinci adım** (`.lj-door`): örnek not, tarama çekirdeği, "Kendi notunu seç"; konsol başı ve ilerleme rayı (orientasyon). İç kaydırmalı kutu yok, yükseklik içeriği kadar. Kendi dosya kapısı (B) ana sayfada kalır | `futuristic-guided-journey.tsx` |
| **Örnek nota dokununca tam ekran stüdyo** (`.lj-studio`, `document.body`'ye portal, `role="dialog"`): üstte 1-7 ray, kalıcı "Hoca uyarısı" (A4), ✕; ortada adım; altta tek ilerleme düğmesi (A3). Sayfa arkada kilitli (`overflow: hidden`), ana sayfa `inert` + `aria-hidden`. Escape ve ✕ kapatır, odak açan öğeye döner; tarama anı sürerken Escape yalnız anı atlatır. Raydaki 1. durak stüdyoyu kapatır | aynı |
| **Hiçbir adımda kaydırma yok** (`FitStage`): sahne `overflow: clip` (ürünün `scrollIntoView`'u da kaydıramaz); içerik sığmazsa orantılı küçülür ve aynı oranda genişletilerek yeniden dizilir (`width: 100% / ölçek`, en büyük sığan ölçek birkaç ölçümde aranır, taban 0,5). Kullanılabilir yükseklik `--lj-avail` | aynı, `landing-journey.css` |
| Ölçüm (yerel, 13 Kasım): 1280×800'de her adım ≥ 0,81 (soru, kart, D/Y, Plus 0,97-1,0); 375×812'de ders 0,71-0,81, Plus 0,81, öbürleri 0,9-1,0. Telefonda bundan büyük ölçek için ders ekranının içeriği bölünmeli (ürün kuralı: her ekran bir soruyla biter; soru eklemeden bölme yapılmaz) | e2e `anlar.spec.ts` A1 (ölçek ≥ 0,6) |
| **Ürün dersinde görsel kartlar sarmalayıcıda** (`.als-cardrow`: art arda ≥ 2 formül, sınav tuzağı, hafıza çivisi, çözümlü örnek). Üründe `display: contents` (görünüm aynı). Stüdyoda geniş ekranda yan yana (bento), telefonda yana kaydırılan şerit (yatay; dikey kaydırma değil) | `exam-lesson-steps.tsx` `CARD_BLOCKS`, `exam-lesson-steps.css`, `tour-product.css` |
| Stüdyoda yalnız yerleşim (renk/yazı ürünün dosyalarından): geniş ekranda ders 100 % genişlik, önce dene sorusu ile anlatım yan yana, ekranın sonundaki soru anlatımın sağında; konu testinde şıklar iki sütun, açıklama sağ sütunda; telefonda açıklama `--lj-avail`'ın %36'sıyla sınırlı kart (kendi içinde kayar), "önce dene" cevaplanınca açıklaması yerine anlatım (doğrusu tuzak kartında da yazılı) | `tour-product.css` |
| **Plus önizlemeleri stüdyoda her genişlikte seçiciyle tek tek**; geniş ekranda son blok önizlemenin sağında (üçü yan yana 0,64 ölçekle sığıyordu) | `futuristic-guided-journey.tsx`, `landing-journey.css` |
| **Sayfa hızı:** A1'deki pencere hizalaması (`scrollBy`, 0,7 sn düzeltme) ve iç kaydırma kalktı. Bulanıklaştırma (`backdrop-filter`) üç yerden kalktı: tur konsolu (24 px; arkasında sürekli salınan ışık olduğu için her karede yeniden hesaplanıyordu), üst menü (16 px), plan kartları (18 px); zeminler sabit ve koyu. Ölçüm (yerel, 1280 px, tekerlek): kare p90 33,4 → 16,7 ms, p99 50 → 16,8 ms, 33 ms'yi aşan kare 3 → 0 | `landing-journey.css`, `parity-marketing.css`, `landing.css` |
| **Podcast kesiti ürünün motorundan**: `teacherPodcastLoop` turdaki dersten (`lessonText`, ders sonu "Şimdi dinle" yolu) iki sesli "diyalog" bölümü yazdı (gpt-6-luna, 5 bölüm, 37 satır); hoca uyarısını karşılayan ardışık iki satır ("√(x²) … −x") ürünün sesleriyle seslendirildi, 15,7 sn. Bölümün tamamı ve ölçülen süreler `tour-podcast.json`ta; `TOUR_PODCAST_SAMPLE` onun kopyası, bekçi eşitliği tutar. Fotosentez kesiti (`podcast-ornek.mp3`) artık kullanılmıyor | `guest-tour.ts`, `public/ornek/podcast-koklu-sayilar.mp3` |
| **Turdan kayda süreklilik (C3)**: stüdyoda ulaşılan adım (2. adımdan itibaren) ve sekme `cp:guest-tour` (sessionStorage, 24 saat) — sunucuya gitmez, cevaplar ölçüm sayılmaz | `guest-tour-progress.ts` |

Bekçi: `anlar-tur.test.tsx` ("tam ekran stüdyo", "C3 … tur yazar"), `misafir-turu.test.tsx`, e2e `anlar.spec.ts` (A1: ana
sayfada iç kaydırıcı 0; 2-7. adımlarda stüdyo ve sahne kaymaz, içerik sahnede, alt düğme ekranda, ölçek ≥ 0,6; 4. adımda
beş şık cevaptan önce ve sonra ekranda; ✕ kilidi açar), `donusum.spec.ts` (tur stüdyoda baştan sona; stüdyoda çubuk
düğmeleri ekranda 44 px, sığdırılan ürün düğmeleri kendi ölçüsünde 44 px).

## Ortak sayfa iskeleti (13 Kasım 2026, Faz 1) — tek PageShell, kenarsız kart, tek brand

Ürün sahibi canlı siteyi ölçtü: başlıklar 16–36 px, genişlikler 544–1056 px, kartlarda 1 px kenarlık, bir ekranda 7–11
mavi düğme. Yalnız görünüm; metin, iş mantığı ve ödeme akışı aynı. Yeniden açmayın:

| Kural | Nerede |
|---|---|
| Girişli öğrenci sayfaları tek iskeletten: başlık `heading-xl` (40/600, telefonda 32), liste 816 px, okuma/form 768 px, yan boşluk 24 (telefonda 16). Başlığın açıklaması ve eylemleri sayfanın kendi metni (`lead`, `actions`). `AppShell`'e `title` ya da `width` verilince iskelet gelir; fiyat ve stüdyolar kendi düzeninde | `components/parity/page-shell.tsx`, `cx-shell.css` (`.cx-page*`, `.cx-page-btn`) |
| Sayfa kuralları `main.cx-app-main` altında (kabuğun "app" görünümü; ders, test, fiyat gibi odak görünümleri almaz): kartlarda kenarlık ve çerçeve gölgesi yok (basamak rengi), altın yalnız Plus rozeti, seri, başarı ve "Plus'a geç"te, dokunma hedefi 40 px (telefonda 44), en küçük yazı 11 px | `styles/cx-pages.css` |
| Ekranda tek brand: Belgelerim'de hazır olan ilk belgenin birincil düğmesi, Sınavlar'da ilk kartın "Devam et"i, Çalışma grupları'nda "Gruba katıl"; öbürleri glass ya da weak. Stüdyo kartlarının "Başla"sı glass | `dokumanlar/page.tsx` (`brandDocumentId`), `exam-prep.tsx` (`is-glass`), `create-class-form.tsx` |
| Üst çubuk: "Daha fazla" panelinin sayfalarında (`MORE_PATHS`: Belgelerim, Yanlışlarım, Çalışma grupları, İlerleme, Takvimim, Kullanım limitleri, Davet, Geçmiş konuşmalar) "Daha fazla" etkin; `/sohbetler` Ana Sayfa değil; Yanlışlarım artık Stüdyo sayılmaz (8 Kasım'ın "Yanlışlarım'da Stüdyo seçili" kararı değişti). Telefonda Profil sekmesi kendi sayfalarında etkin | `student-shell-nav.ts` (`isMorePath`), `sor-shell.tsx` |
| Caveat kalktı (17 Ekim ve 8 Kasım kararları değişti): "hedef puan" mono `meta-s`, sohbetin "Ezber kodu" metin yazı tipinde 20 px / 600. Ağırlıklar 600 ve 700'e indi (650, 800, 900 yok; yönetim, pazarlama ve e-posta kapsam dışı) | `layout.tsx`, `tokens.css`, `chat-teaching.css` |

Bekçi: `parity-design-system.test.ts` (Caveat ve `--font-hand` yok), `activity-labels.test.tsx`, `paket2-akis-kaynak.test.ts`.

## Profil kimliği ve Kütüphane (13 Kasım 2026, Faz 2) — kapsül, yan panel, beş öğeli alt çubuk

Ürün sahibinin tasarım tahtası (beş tahta: üst çubuk dört durumda, logo, kapsül, panel, telefon). Yalnız görünüm ve
gezinme; iş mantığı, ödeme akışı ve metinler aynı (yeni metin yalnız ürün sahibinin verdiği: "Kütüphane", plan
etiketleri, "Plus'a geç"). Ayrıntılı ölçüler skill'in depo kararı 13'te. Yeniden açmayın:

| Kural | Nerede |
|---|---|
| "Daha fazla" → **Kütüphane**: yalnız Belgelerim, Yanlışlarım, Çalışma grupları, Geçmiş konuşmalar (+ son konuşmalar), yöneticiye simgeli "Yönetim Paneli" (emoji kalktı). İlerleme, Takvimim, Kullanım limitleri, Davet ve Yıldızlar profil paneline; Çıkış yap yalnız profilde. 13 Kasım'ın Faz 1 satırındaki `MORE_PATHS` kalktı: `LIBRARY_PATHS` (Kütüphane etkin), `PROFILE_PATHS` (telefonda Profil etkin) | `student-shell-nav.ts`, `sor-shell.tsx` |
| Emoji avatar yerine **profil kapsülü**: halkalı baş harf, ad, plan etiketi; `aria-label` planı söyler ("Profil, Plus, 5 gün kaldı"). Plan tek kaynaktan (`planIdentity`): kurucu → Sigma görünümü "Kurucu"; Sigma; `plus-haftalik` → "Plus · N gün" (dönem sonundan, okunamazsa düz Plus); Plus; ücretsiz. Önizlemedeki kurucu ücretsiz görünür. Sigma tonları yalnız plan kimliğinde, hata kırmızısı değil | `plan-identity.ts`, `profile-identity.tsx`, `cx-profile.css` |
| Kapsül **yan paneli** açar (480 px, Esc ve dışarıya dokunuş kapatır, odak kapsüle döner); veri açılınca yalnız okuyan uçtan (`GET /api/student/profile-panel`: `loadProfileDashboard` + `my_stars`). "Mevcut seri" kabuğun seri penceresini açar (`OPEN_STREAK_EVENT`), "Yıldızlar" `?dialog=stars`. **`/profil` aynı kartı tam sayfa çizer**; eski profil paneli ve sayfadaki davet kartı kullanılmıyor ("Davet et" listede tek satır) | `api/student/profile-panel`, `profil/page.tsx` |
| **Logo** 76×49 (telefonda 56×36), düz `<img>` + iki maskeli katman, hareket azaltmada durur; "Cortex" beyaz, "Plus" gradyan. Logo dosyası değişmez | `cx-shell.css` |
| **Telefon alt çubuğu** ~~beş öğe (Ana Sayfa, Sınavlar, Stüdyo, Kütüphane, Profil)~~ **10 Aralık 2026'dan beri dört öğe ve ayrı "+" (PR-4B bölümü)**, 64 px tepsi, 56 px öğe, Profil'de 28 px planlı halka; üst çubukta kapsül ve eski ızgara düğmesi yok. Tablette ızgara `auto 1fr auto`, kapsül yalnız halka, Plus hapı kısa | `cx-shell.css` |
| **/yardim ve /mobil-uygulama**: oturum açık öğrenciye uygulama kabuğu (aynı içerik, `cx-mk-body` mk-* sınıflarını kabuğun diline çevirir; misafir kayıt çağrısı yok), misafire bugünkü pazarlama sayfası. Oturum okuması düşerse misafir görünümü | `optional-shell.ts`, `cx-pages.css` |
| **/davet**: büyük altın kart sade (bg-1, 3B görsel ve altın rozet yok; metinler aynı) | `cx-pages.css` |

Fikstürler: `/e2e/ana-ekran?plan=plus|hafta|sigma|kurucu`, `/e2e/profil?plan=…`. Bekçi: `profil-kutuphane.test.tsx`, e2e
`kabuk.spec.ts` (5 öğe ≥56 px, logo 76×49, Kütüphane satırları 60 px, kapsül 52 px, panel 480 px, odak dönüşü).

## Sınav sabahı kâğıdı paketi (15 Kasım 2026)

Canlı kâğıtta maddeler kelime ortasında kesiliyordu, şekle bağlı test sorusu kökleri "kural" diye basılıyordu, aynı
tuzak iki kez geçiyordu, 32 maddenin 29'u "Sınavda sorulur" etiketindeydi; kâğıda yalnız öğretmen sohbetinin menüsünden
ulaşılıyordu. Model çağrısı yok; kod cümle yazmaz, yalnız seçer, keser, atar. Yeniden açmayın:

| Kural | Nerede |
|---|---|
| **Her satır tam biter** (`fitCramText`): kayıtta kesilmiş metin (öğretmen analizinin maddesi `textList`'te 220 karakterde kesiliyor; sonu "…/...") son tam cümlesine çekilir, tam cümle yoksa basılmaz; sınırı (220, tuzakta 320) aşan satır cümle ya da yan cümle sınırında biter, yoksa basılmaz. "…" ile kırpma (`clipCramText`) yalnız başlıkta | `cram-sheet.ts` |
| **Soru kökü kural değildir:** "Yanıldığın noktalar" satırı yanlıştan çıkan kavramsal derstir (`missLesson`): sorunun açıklamasındaki ilk bağımsız cümle, doğru/yanlışta önermenin doğru hâli, kartta kavram. Şekle, öncül numarasına ("III numaralı"), harfli noktaya ("K, L ve M noktaları"), boşluğa ("…") ya da şıkka bağlı satır basılmaz (`questionBound`; şekil gönderimi `unresolvedVisualReference`) | `cram-sheet.ts`, `cram-sheet-load.ts` (`mistake_entries.explanation` okunur) |
| Aynı bilgi bir kez: birebir anahtar ve formül bağıntısının yanında kök kümesi benzerliği (Jaccard ≥ 0,75, sayılar aynı); tek sözcükle ayrılan iki madde ikisi de kalır | `makeDeduper` |
| **Etiketler biçimden:** madde eşitlik taşıyorsa Formül, uyarı sözcüğü varsa Dikkat, tanım kalıbıysa Tanım, değilse Sınavda sorulur (`classifyPoint`). Notun kendi kuralları ("… alınız", "… kabul edilir"; `loadSourceRules`, yalnız hazırlık sahibinin belgeleri) kâğıdın başında **Hoca uyarısı** | `cram-sheet.ts`, `cram-sheet-load.ts` |
| Ekran: süzgeç çipleri (Tümü · Formüller · Sınav Tuzakları · Yanıldığım Noktalar), başta **Formül Özeti** (bütün formüller, TeX `$…$` ile çizilir) ve Hoca Uyarıları, **Koyu Görünüm / A4 Kağıt Önizlemesi**. Yazdırmadan önce süzgeç Tümü'ne döner (`beforeprint`); baskıda süzgeç ve düğmeler gizli, imza basılır | `cram-sheet-view.tsx`, `cram-sheet.css` |
| **Paylaşım:** "WhatsApp'ta Paylaş" ve "Bağlantıyı Kopyala". Bağlantı kâğıdın adresi değil (yalnız sahibine açık), hazırlığın **imzalı davetidir** (`prep-invite.ts`): arkadaş aynı konu sırasıyla kendi kopyasını alır, belge içeriği ve sonuç gitmez. Alt imza "Cortex Plus · cortexplus.app" ve davetin QR'ı (sunucuda üretilir, `qr.ts`). İmza sırrı yoksa paylaşım yok | `sinav-sabahi/page.tsx` |
| **Bulunabilirlik:** hazırlık sayfasının üst eylemlerinde "Sabah kâğıdı", "Daha fazla" menüsünde "Sınav Sabahı Kağıdı" (ücretsizde Plus rozeti; kapı sayfada), Çalışma Stüdyosu'nda son hazırlığın kâğıdına kart (`loadLatestPrep`; tek marka düğme kalsın diye kartın düğmesi zayıf dolgu) | `exam-prep-home.tsx`, `tools-hub.tsx`, `araclar/page.tsx`, `prep-cards.ts` |

Fikstür `/e2e/sinav-sabahi`. Bekçi: `sinav-sabahi-kagidi-paketi.test.tsx`, e2e `sinav-sabahi.spec.ts` (375, 360, 1280 px taşma
0, süzgeç, A4 beyaz kâğıt, dokunma ≥ 40/44 px, baskıda süzgeç gizli).

## Öğretmen sohbeti hızı ve etiketleri (15 Kasım 2026)

Canlı kayıt (`ai_usage_events`, kurucu): belgeye bağlanan bir cevapta yazım ~16 sn, eğitim denetimi ~6 sn, belge-kaynak
denetimi tek başına 16-27 sn; toplam 45-58 sn ve öğrenci bu sürede hiçbir şey görmüyordu (ana yol akışsızdı). Ürün sahibi:
"60-80 sn kabul edilemez; 8-15 sn". Yeniden açmayın:

| Kural | Nerede |
|---|---|
| Ana sohbetin cevabı ilk denemede **akışla** yazılır (öğretmen sohbetiyle aynı canlı kanal, `chat-live.ts`); "Yalnızca belgem" modunda denetlenmemiş taslak ekrana düşmez. Yazım `reasoning_effort: "low"` | `chat-draft.ts`, `api/ai/chat/route.ts` |
| Eğitim denetimi tek ve hızlı geçiş (`reasoningEffort: "low"`). Belge-kaynak denetimi "Yalnızca belgem" dışında **kodla**: belge bölümündeki sayılar kaynakta (ya da soruda) mı, atıf gerçek bir kaynağı mı gösteriyor, genel bilgi belgeye mal edilmiş mi; atıf yoksa en çok örtüşen kaynak seçilir. Model denetimi yalnız kaynakta olmayan bir sayı görülünce (düşük düşünmeyle). "Yalnızca belgem" modunda model denetimi aynen | `localDocumentCheck` (`document-answer-verification.ts`) |
| Bağımsız sayısal sağlama soruya bakar, cevaba değil: ana yazımla **aynı anda** başlar, sonda beklenir | `independentEarly` |
| "Materyal dışı / Genel bilgiden" etiketi yalnız BİLGİ içindir. Benzetme kutusu, soru ve yönlendirmeden ibaret bölümün etiketi kalkar; stüdyo yönlendirmesi turunda (test, kart, deneme isteği) "kaynakta yok" satırı da düşer. Sistemin bulduğu not (`linkedEvidence`) ve araç turu otomatik "Bu, belgede yok" damgası almaz. Kaynak bloğu istemi de aynı kuralı söyler | `chat-answer-settle.ts` `settlePedagogicalLabels`, `chat-source-block.ts` |
| Sahipsiz atıf: metindeki `[n]` ancak n numaralı kaynak listelenirse kalır (sunucuda kayıttan önce; ekranda eski mesajlarda da). Kaynak listesi numaralı (`- [n] belge · s.N`) | `stripOrphanCitations` |

Bekçi: `ogretmen-hiz-etiket.test.tsx`. Canlıda ölçülecek: ilk metnin ekrana düşmesi ve toplam süre (`lesson_timings` kind `chat`).

## Düello 9B (15 Kasım 2026) — kurma bedeli 20 kredi, günlük sınır, set istemi, paylaşım uyarısı

Burhan onayı: "20 kredi ücreti ve günlük sınırı ONAYLIYORUM"; aynı gün "bayrakla birleştir". Hepsi `duel.v2` arkasında
(varsayılan kapalı, kişi bazlı: panelde "Yalnız bende aç (pilot)", 30 sn önbellek). **Bayrak kapalıyken bugünkü düello
birebir** (`QUIZ_GENERATE` 10 kredi, günlük sınır yok, istem aynı). Yeniden açmayın:

| Kural | Nerede |
|---|---|
| Düello kurmak kendi kodu `DUEL_GENERATE` (20 kredi; önce `QUIZ_GENERATE` 10). Ücretsizde ders sayacı: bakiye yoksa Plus, hediye bakiyesi 20'yi karşılıyorsa bakiyeden. Oynamak, bot ve rövanş ücretsiz | `price-table.ts`, göç `20261115140000`, `free-meters.ts` |
| Günlük kurma sınırı (İstanbul günü, bugün kurulan düello): ücretsiz 1, Plus / Sınav Haftası 10, Sigma 30, kurucu sınırsız. Kapıdan sonra, kaynak ve üretimden önce; 429 `duel_daily_limit`; okuma düşerse engellemez | `DUEL_V2_DAILY_LIMIT`, `duel-daily.ts` |
| Set istemi `DUEL_SET_RULE`: kolaydan zora, en az iki sınav tuzağı (uydurma yanılgı yok), kaynakta sayı varsa bir kısa hesap, tekrar yok; sonunda `SOURCE_NUMBER_PRIORITY`. Yalnız tek doğrulu çoktan seçmeli (ekran öbür türleri oynatmıyor) | `duel-prompt.ts` |
| Kurucunun belgeli hazırlığından yazılan düelloda yalnız kurucuya paylaşım uyarısı (`DUEL_NOTE_SHARE_WARNING`) | `duello/[code]/page.tsx`, `duel-play.tsx` |
| `duel.enabled` adı yeni düello sunucusuna ayrılmış, kullanılmaz. Statik kapı (`ACTION_CODE["duel.start"]`) bayrak kapalı davranışını taşır. Geri alma: önce bayrak; kod da dönerse `supabase/rollback/20261115_duello_9b_geri_al.sql` satırı kapatır (silmez). Tür karışımı, şablon imzası ve `prep_duels` eklemeli sütunları 9C ile | `docs/design-migration/duello-9b-oneri.md` §8 |

Bekçi: `duello-9b.test.tsx` (bayrak kapalı regresyonu; göç ve geri alma PGlite'ta), `ucretsiz-tek-ders.test.ts`.

## Cevap anahtarı okuma kapalı, evrensel seviye, görsel motor (20 Kasım 2026, #707 + #708)

Göç `20261119150000` canlıda (#707 yayınından sonra): yedi tabloda (`practice_exam_questions`, `quiz_questions`,
`exam_prep_node_attempts`, `exam_prep_intro_attempts`, `exam_prep_lessons`, `exam_prep_podcasts`, `prep_duels`) tarayıcı
rolleri cevap anahtarı sütunlarını okuyamaz. Yeniden açmayın:

| Kural | Nerede |
|---|---|
| **Anahtar sütunu yalnız sunucu anahtarıyla ve sahiplik süzgeciyle okunur.** Listeye sütun eklenirse göç ve kod listesi birlikte değişir; yeni sütun kendiliğinden kapalı doğar. Öğrenci oturumuyla bu tablolarda `select("*")` yazılmaz (sütun izni olmayan yıldız okuması düşer) | `security/answer-key-columns.ts`, bekçi `cevap-anahtari-okuma.test.ts` |
| **Seviye kalibrasyonu tek kaynak:** `resolvePedagogicalProfile` → 4 seviye (Ortaokul/LGS 4 şık, Lise/YKS 5, Üniversite, Uzmanlık: TUS, DUS, KPSS, ALES, DGS, YDS, Hâkimlik/Kaymakamlık) ve branş. Sınav önce hazırlığın adından, sonra kayıttaki hedeften; sınıf kayıttan ("Üniversite" tanınır). Ders, test, podcast, sözlü, kart, D/Y, çizimli video, öğretmen sohbeti ve "Farklı anlat" aynı bloğu okur. Profil ve hazırlık adı seviye söylemiyorsa istem bayt bayt aynı (önek önbelleği). Seviye yalnız dili, örneği ve derinliği değiştirir; kaynak ve doğruluk kuralları seviyeden bağımsız | `pedagogical-profile.ts`, `student-pedagogy.ts`, `teacher-engine-run.ts` (`prepTitle`) |
| **Görsel sahne veri güdümlü:** mimarlık `viewType` / `layers[]` / `calloutPins[]`, hukuk en çok 3 kademeli `nodes[]` + barometre, yeni `CONCEPT_STRUCTURE_VISUALIZER` (süreç, matris, piramit, zaman çizgisi, neden-sonuç, arz-talep). Sahnenin `pedagogicalLevel`'ı modelden değil öğrencinin profilinden yazılır (`stampSceneLevel`); seviye etiket bütçesini ve yazı ölçeğini belirler. Yazı tabanı ekranda en az 11 px (viewBox 11,6). **Dikey (9:16) videoda taban 13,5** (`VIDEO_PORTRAIT_FONT_FLOOR`; ders kartı ve 16:9 11,6'da): rozet, pin, aks balonu, adım numarası dahil her yazı. Sığmayan ikincil ayrıntı kesilmez, düşer (tıp açıklaması, mimarlık lejant rolü, mekanikte çeldirici/fazla sürücü satırı, hukukta var olan sığdırma basamakları); saran yazı yedek yazı tipi payıyla kırılır (`VIDEO_PORTRAIT_WIDTH_SAFETY`, normal 1,05 / kalın 1,18: Verdana, Arial, Tahoma'da taşma yok). **Bilinen açık:** 390 px telefonda üst çubuk 135 px'e uzayınca ölçek 0,78, 13,5 birim ~10,6 px | `visual-scenes/*`, `layout.ts`, `teacher-lesson-run.ts` |
| Yığılan yazılar (rol / etiket / açıklama) arasında sabit 2 birim boşluk bırakılmaz: CI tarayıcısında yazı birkaç piksel uzun çizildi ve çakıştı. Boşluk yazı boyuyla | `MedicalPathwayScene.tsx` `stackGap` |
| **Kaynak düzeltme bekçisi canlı ders yolunda:** notun bilimsel yanlışını öğreten cümle, kutu, soru, özet maddesi ve kapanış alanı yayımdan önce düşer (modelsiz, yalnız siler; sınav tuzağı kartı kalır). Ön yayım, kavram yayımı, kapanış, geç gelen düzeltme ve kayıtlı dersin okunuşu (`lessonV3Schema`) aynı bekçiden geçer; kayıtlı/yayımlanmış derste ekran sayısı değişmez | `lesson-correction-guard.ts` |
| **Kart tekrar kaydı iki kart türünde** (`flashcards` ve "Kartlarla tekrar" `spaced`; canlıda destelerin çoğu ikincisi). Göç `20261120100000` depodaki eski `flashcard_reviews` tanımını canlıyla eşitler (yalnız ekler, canlıda no-op) | `node/complete.ts`, bekçi `kart-tekrar-kaydi.test.ts` (PGlite) |
| Sonuç kartı konuları planlı adda birleştirip **Öğrendin / Gelişiyor / Zayıf / Ölçülmedi** diye sayar (eski "çalışılacak / sağlam" kalktı) | `result-stages.ts`, düğüm sonuç sayfası |
| **"İki şık arasında kaldım" soru başına bir kez** (öğrenci + deneme + soru; Redis, bellek yedeği, 7 gün); ikinci istek ilk cevabı alır, düğme "İpucu kullanıldı" ile kilitlenir. Misafir "Soruda hata bildir" IP başına saatte 6, günde 10 | `two-option-once.ts`, `question-report/demo` |
| Yeni e-posta kaydında üç onay sunucuda zorunlu; onay anları (`terms_accepted_at`, `kvkk_accepted_at`, `age_confirmed_at`) profilde boşsa yazılır (tetikleyicinin yazdığı ilk an ezilmez). Giriş akışına dokunulmadı | `record-consent.ts` `stampSignupAcceptance` |
| **Faz 3:** Belgelerim / Sınav hazırlıklarım arama ve süzgeç (Türkçe harf duyarsız, `search-fold.ts`), silme onayı odak tuzaklı pencerede (`ConfirmDialog`); "İçeriğe atla" + tek `main#icerik`; `/ogretmen` yazma alanı kendiliğinden uzar, çift gönderim kilitli (`send-lock.ts`); sınav sabahı baskısı; sayfaya özel kanonik adres ve OG (`pageMetadata`) ve JSON-LD (EducationalOrganization, WebSite, FAQPage, BreadcrumbList; fiyat, puan, yorum yok) | `components/ui/*`, `lib/seo/*` |

Bekçi: `pedagogical-profile.test.ts`, `kaynak-duzeltme-bekcisi.test.ts`, `visual-scenes-veri.test.tsx`,
`visual-scenes-siniflandirici.test.ts`, `iki-sik-bir-kez.test.ts`, `misafir-bildirim-gunluk.test.ts`, `sonuc-rozetleri.test.ts`,
`faz3-*.test.ts(x)`, e2e `gorsel-sahne.spec.ts`, `liste-suzgec.spec.ts`, `faz3-seo.spec.ts`.

## Bildirim merkezi ve yaşam döngüsü e-postaları (20 Kasım 2026, Faz 6)

Ürün sahibinin istediği: uygulama içi bildirim çanı, sekiz e-posta şablonu ve zamanlama. Üç karar sorulup verildi: **yeni tablolar,
eski kayıtlar kopyalanır** (eski tablolar silinmez), **tek uç eski hatırlatma cron'unun yerine** (cron sayısı 2 kalır), **satış
e-postası yalnız kampanya izni verene**. Göç `20261120120000_faz6_bildirim_eposta.sql` yalnız ekler; kod onsuz da çalışır.
Yeniden açmayın:

| Kural | Nerede |
|---|---|
| **Üç yeni tablo** (satır güvenliği açık, tarayıcıya hiç izin yok; yazma ve okuma yalnız sunucu anahtarıyla): `user_notification_preferences` (dört anahtar, çalışma saati 18/19/20/21 = 18:30/19:00/20:00/21:00, tekil `unsubscribe_token`), `in_app_notifications` (kullanıcı + `dedupe_key` tekil), `email_dispatch_log` (`dedupe_key` tekil, kategori `transactional` / `lifecycle`). Göç eski satırları kopyalar: hatırlatmayı kapatanlar, eski bildirimler (aynı kimlikle, `kind` `legacy`), gönderilmiş "bir kez" e-postaları | göç, `src/lib/notifications/*` |
| **Göçsüz yayın güvenli:** her okuyucu ve yazıcı tablo yoksa (`missingRelation`) eski yere düşer: tercihte `profiles.study_reminder_email`, bildirimde `notifications`, gönderim kaydında `email_events` (`once:` anahtarı). PayTR'nin ve promosyonun SQL fonksiyonları hâlâ `notifications`'a yazar (ödeme mantığına dokunulmadı); liste iki tabloyu kimlikle birleştirir, okundu işareti ikisine de yazılır | `preferences.ts`, `in-app.ts`, `dispatch-guard.ts` |
| **Gönderim kilidi** (`claimDispatch`, göndermeden ÖNCE): yaşam döngüsü e-postası Türkiye saatiyle **22:00–08:00 gitmez**; aynı kişiye son yaşam döngüsü e-postasından **24 saat** geçmeden ikincisi gitmez (yarım saatlik dilim payıyla 23,5 saat); işlem e-postası (hoş geldin, ödeme, deneme, hediye) bu iki kuraldan muaf. Tekillik `dedupe_key`'le veritabanında: `welcome:<kullanıcı>`, `purchase:<sipariş>`, `expiry_3d:<abonelik>` / `expiry_24h:<abonelik>`, `exam_eve_48h:<hazırlık>` / `exam_eve_24h:<hazırlık>`, `smart_trap:<kullanıcı>:<ISO hafta>`, `weekly:<kullanıcı>:<ISO hafta>`, `study_reminder:<kullanıcı>:<gün>`. Gönderim düşerse kayıt silinir, sonraki dilim yeniden dener | `dispatch-guard.ts` (`dedupeKeys`), `send.ts` |
| **Abonelikten çıkma:** yaşam döngüsü ve kampanya e-postasında RFC 8058 tek tık başlıkları (`List-Unsubscribe` + `List-Unsubscribe-Post`) ve alt bilgide `/bildirim-tercihleri?token=…`. Anahtar 64 onaltılık karakter, oturum gerekmez; biçimi tutmayan anahtar veritabanına sorulmaz. Tablo yoksa eski imzalı bağlantı (`/eposta/abonelik`). **Çıkış sunulamayan e-posta gönderilmez.** İşlem e-postasında çıkış bağlantısı yok | `unsubscribe-links.ts`, `send.ts` |
| **Tek cron:** `/api/cron/lifecycle-notifications`, her 30 dakikada (`*/30 * * * *`; Vercel belgesinden 20 Kasım 2026'da doğrulandı: Pro'da proje başına 100 cron, en sık dakikada bir — Hobby'de bu satır yayını düşürürdü), `CRON_SECRET` (`timingSafeEqual`). Dilim planı `jobsForSlot`: 18:30 paket bitiyor + sınava 48/24 saat; 19:00 ilk gün hatırlatması (+ Pazar haftalık özet); 19:30 ilk ders bitti; her çalışma saatinde sınav tuzağı ve günlük hatırlatma (19:00'da davet ve telafi e-postaları). Sessiz saatte hiç iş koşmaz. Eski `/api/cron/study-reminders` elle tetikleme için duruyor, aynı işi çağırır. `subscription-renewal` artık yalnız "bitti" ve deneme e-postasını gönderir; 3 gün kala e-postası yeni motorda | `vercel.json`, `jobs/plan.ts`, `jobs/lifecycle.ts`, `jobs/daily-reminders.ts` |
| **Sekiz şablon** ortak kabukta (koyu gece mavisi bant, beyaz kart, tek ana düğme, telefonda tablo): hoş geldin, ödeme onayı (tutar KDV dahil, "otomatik çekim yapılmaz"), ilk gün, ilk ders bitti (satış: yalnız `marketing_email` anahtarı açık ve kampanya izni verilmişse), sınav tuzağı (72 saat boşluk, haftada bir; konu satırındaki "tekrarların 0 kredi" ürün sahibinin isteği, 20 Kasım 2026: "kredi sayısı gösterilmez" kuralının bu e-posta ve %80 bildirimi için bilinçli istisnası), sınav sabahı kâğıdı (Plus kilidi `plusOnlyLocked` ile aynı karar), paket bitiyor (deneme ve "yenilemeyeceğim" denmişse gitmez), haftalık özet. Yönetimdeki "Otomatik e-postalar" kartı sekizini örnek verilerle önizler, sayıları `email_dispatch_log`'dan okur | `src/lib/email/templates/*`, `lifecycle.ts`, `/admin/eposta` |
| **Uygulama içi olaylar** (`notifyInApp`, asla fırlatmaz; tercihte kapatılabilir, ödeme / iade / hesap / plan bildirimi kapatılamaz): video hazır, podcast hazır, konu öğrenildi (sonuç kartının "Öğrendin" rozetiyle aynı karar), sınav tuzağı bulundu (deneme başına bir kez), çalışma hakkının %80'i (dönem başına bir kez, yalnız 100+ kredilik dönemde; kredi servisine dokunulmadı: 30 dakikalık cron cüzdanları yalnız okur, gece de koşar, göçten önce yazmaz). Bağlantı yalnız site içi yol (`safeActionUrl`); video/podcast bildirimi yanıttan sonra (`notifyAfterResponse`) | `events.ts`, `quota-alert.ts` (`sweepQuotaAlerts`), `defer.ts`, `node/complete.ts` |
| **Çan ve tercih ekranları:** öğrenci üst çubuğunda kapsülün solunda çan (40 px, telefonda 44; 768–1279 px'te sağ taraf sıkı: Başla ve kapsül yalnız simge/halka, Plus kısa adıyla — 768 px'te CI yazı tipiyle 3 px, 1100–1236 px'te kapsül ekran dışına taşıyordu, ana dalda da 1100–1188 arası taşıyordu; kabuk e2e 1180 px'i de ölçer; okunmamış rozeti 9+, 360 px pencere, telefonda alttan tam genişlik; Esc ve dışarı dokunuş kapatır, odak çana döner). Sayı açılışta, odakta ve görünürken en çok dakikada bir (`GET /api/notifications?limit=0`). `/ayarlar` "Bildirim ve E-Posta Tercihleri": dört anahtar + 18:30/19:00/20:00/21:00 + gece notu; kampanya izni kartı aynen. `/bildirim-tercihleri?token=` oturumsuz, onay kapısından muaf; tek tık uç `POST /api/bildirim-tercihleri/abonelik` (GET yalnız yönlendirir). Hatırlatma anahtarı değişince eski sütun `profiles.study_reminder_email` de eşlenir (eski yollar oradan okuyor). Göçten önce hatırlatma dışındaki tercih kaydı 503 döner, panel geri alır | `notification-bell.tsx`, `notification-preferences-panel.tsx`, `preference-api.ts`, `/api/notification*`, `/api/bildirim-tercihleri*` |
| **Anahtarlı bildirim yazımı `upsert(onConflict)` kullanmaz** (29 Kasım 2026, canlı hata): tekilleştirme dizini kısmi (`WHERE dedupe_key IS NOT NULL`); Postgres kısmi dizini koşulsuz `ON CONFLICT` hedefi saymıyor, PostgREST de koşul yazamıyor. 20–28 Kasım arasında anahtarlı her bildirim düştü (7 günde 346 kez: hakkın %80'i, konu öğrenildi, video/podcast hazır, çalışma hatırlatması, davet ödülü). Şimdi var olan anahtarlar okunur, yalnız yeniler eklenir; yarışta (23505) satırlar tek tek eklenir, çakışan atlanır. Göç gerekmedi. Kısmi tekil dizine `upsert` yazmayın; bekçi gerçek Postgres'te (PGlite) dener | `in-app.ts` (`insertKeyed`), `bildirim-tekillestirme.test.ts` |

Bekçi: `lifecycle-notifications.test.ts` (23:30 engeli, 24 saat, tekillik, abonelikten çıkma anahtarı, dilim planı, şablonlar, göç PGlite'ta),
`eposta-sablonlari-faz6.test.ts`, `yasam-dongusu-epostalari.test.ts`, `uat-gate-guards.test.ts` (cron kuralı), `bildirim-cani.test.tsx`,
`bildirim-tercihleri-api.test.ts`, e2e `bildirim-cani.spec.ts` (360, 375, 1280 px; açık ve koyu tema karşıtlığı).

## Sınıfla Paylaş ve klonlama (20 Kasım 2026, Faz 7)

Ürün sahibinin kararları: klon konu haritasını **ve 1. ünitenin (1. konu) hazır dersini** taşır; arkadaş 1. ünitenin konu testini
bitirince paylaşana **+50 kredi**, ekranda sayıyla ("+50 Bonus Kredi"; "öğrenci kredi sayısı görmez" kuralının bu ödüldeki bilinçli
istisnası). Göç `20261120140000_faz7_sinif_klonlama.sql` **kod yayınından sonra** uygulanır; kod onsuz çalışır. Yeniden açmayın:

| Kural | Nerede |
|---|---|
| **Tek paylaşım girişi** hazırlık sayfasının üst simgelerinde "📲 Sınıfla Paylaş" (yolun altındaki eski WhatsApp düğmesi kalktı; okul ağı "Paylaş"ı ayrı iş). Pencere hemen açılır, bağlantıyı uç verir: kodu açar ya da aynısını döndürür (sahiplik, dakikada 10 / günde 60), mutlak `/davet/<kod>`. Göç yoksa ya da kod yazılamazsa bugünkü imzalı davet (`/hazirlik-davet`, ödülsüz) | `class-share-button.tsx`, `api/learning/exam-prep/share-code`, `prep-share-code.ts` |
| **`/davet/<kod>` herkese açık** (middleware `publicUnderProtected`; `/davet` korumalı kalır): misafir önizleme + kayıt (`ref` ve `next=/davet/<kod>?otomatik=1`), oturum açık öğrenci uygulama kabuğunda; sahibi kendi hazırlığına, daha önce klonlayan kendi kopyasına gider; kayıttan dönüşte kopya tek istekle kendiliğinden kurulur. Ücretsiz tek hazırlık kuralı geçerli (402 + Plus yolu). Bilinmeyen, geçersiz ya da paylaşımı kapalı kod 404 değil dostça kart ("artık etkin değil"); ana sayfanın örnek QR'ı `/davet/ORNEK` "örnek bağlantı" der; ikisinde de "Ücretsiz başla" (`/kayit`) ve "Örnek dersi gör" (`/ornek`) | `davet/[shareCode]/page.tsx`, `clone-prep-button.tsx`, `api/learning/exam-prep/clone` |
| **Klon modelsiz ve kredisiz** (`cloneSharedPrepForUser`): çatal modeliyle hazırlık kabuğu ve konu adları/sırası, `cloned_from_prep_id`; 1. konunun son `exam_prep_lessons` gövdesi arkadaşın konusunun kayıtlı dersi olur ve ilk ders düğümüne **açık ders kaydı** yazılır: düğüm sayfası onu `resume` ile salt okuyarak açar (model, kredi, sayaç yok). Önceden yazım tablosu bilerek kullanılmadı (açılışta kredi ayırır, aşinalık tutmazsa atar). Aynı kişi + aynı kaynak bir kez (`exam_preps_clone_once`) | `viral-clone.ts` |
| **Ödül tek SQL işlevinde, kilit altında** (`claim_clone_referral_reward`, yalnız service_role; tutar ve tavan SQL'de sabit): `credit_gift` hediye yolu, arkadaş başına tek satır (`referral_credit_rewards`), paylaşan başına İstanbul ayında 5 (+250); kendini davet, aynı posta kutusu (`normalize_email`), doğrulanmamış e-posta ödül almaz. **Aynı IP (Faz 8, 20 Kasım 2026, ürün sahibinin kararı):** katı aynı IP engeli kalktı (aynı yurt/okul Wi-Fi'ındaki gerçek sınıf arkadaşlarını engelliyordu); yerine aynı IP'den (klonun `share_ip_hash`'i, ödül satırında `referred_ip_hash`) İstanbul gününde en çok 3 ödül, IP'nin kendi danışma kilidi altında (göç `20261120160000_faz8_davet_ip_gunluk.sql`, sabit `CLONE_REWARD_IP_DAILY_CAP`). **Çift başına tek ödül:** 90'lık davet hediyesi bu arkadaş için yazıldıysa ya da davet programı çifti hâlâ kapsıyorsa (arkadaş paylaşanın koduyla gelmiş, 3 davet hakkı dolmamış) +50 yok; `grant_referral_gift` değişmedi. Tetik tamamlamada yanıttan sonra, yalnız klonun 1. konusunun konu testinde; asla atmaz. Bildirim `referral_reward` (hesap bildirimi, kapatılamaz) | göç, `viral-clone-reward.ts`, `node/complete.ts` |
| **Sınav sabahı kâğıdının QR'ı** `/davet/<kod>`'a gider (kod açılamazsa imzalı davet), yerel üreticiyle (`qr-svg.ts`, ağ isteği yok); imzada marka işareti, not ve QR baskıda tek parça (`break-inside: avoid`) | `sinav-sabahi/page.tsx`, `cram-sheet-view.tsx`, `cram-sheet.css` |

Bekçi: `viral-clone.test.ts` (0 model/kredi çağrısı, kopya sınırı, idempotent, uçlar, göçsüz düşüş, ödül işlevi PGlite'ta),
`viral-clone-sayfa.test.tsx`, `telif-guvenli-paylasim.test.ts`, `node-route-contract.test.ts` (tamamlamanın yeni `after` işi).

## Faz 7 (20 Kasım 2026) — branşa göre misafir demosu, fark vitrini, Sınav Radyosu, Kırmızı Kalem, Başarı Karnesi

Ürün sahibinin Faz 7 istemi; sınıf klonlama yukarıdaki bölümde. Ürün sahibinin kararları: üç yeni branşın podcast kesiti
ürünün motoruyla **bir kez** üretildi (~0,1 $), "0 kredi" ifadesi radyo ve sınav tuzağı e-postasında kalır. Göç
`20261120141000_faz7_basari_karnesi.sql` **kod yayınından sonra**; kod onsuz çalışır. Yeniden açmayın:

| Kural | Nerede |
|---|---|
| **Misafir turu branşa göre** (4 branş: `lise` Köklü Sayılar 6 s., `muhendislik` Akışkanlar 14 s., `tus` Antiaritmikler 18 s., `hukuk` Anayasa/Yasama 12 s.): yedi adımın hepsi branşın verisiyle (dosya, yol, ders + hoca uyarısı/TUS spotu/sınav tuzağı, 5 şıklı soru + "İki şık" ipucu, kart, D/Y, Plus adımında podcast + branşın görsel sahnesi + sınav sabahı kâğıdı). Kahraman sekmesi ile turun üstündeki branş şeridi tek durum (`lise`/`yks-lgs` → lise, `universite` → mühendislik, `akademik` → hukuk; şeritte `tus` → `akademik`); branş değişince tur 1. adıma döner. Branş verisi ürünün biçiminde (`lessonV3Schema`, `PublicQuizQuestion`, D/Y `correctedStatement`); sayılar testte yeniden hesaplanır. İpucu rakam ve doğru şık adı taşımaz. Çalışma anında model, ses, ağ isteği yok | `guest-demo-tracks.ts`, `guest-tour-tracks.ts`, `guest-tracks/*`, `brans-demo.spec.ts` |
| **Plus adımındaki çizimli video "Büyüt"**: tur sahnesi yuvada ve sığdırma katmanında küçüldüğü için telefonda yazı ~7 px kalıyordu; "Büyüt" çerçeveyi sığdırma katmanının dışında (portal, `role=dialog`) ekrana sığan en büyük 9:16 boyutta açar (en küçük yazı 390 px telefonda 13,5 px). Esc yalnız bu pencereyi kapatır (tur açık kalır), odak düğmeye döner, zemine dokunmak kapatır. Sahne pencerede çizilirken yuva boş kalır (iki kez çizilmez) | `plus-previews.tsx` (`EnlargeOverlay`), `tour-previews.css`, `brans-demo.spec.ts` |
| **Demo podcast kesitleri** (`DEMO_PODCASTS`): her biri branşın tur dersinden `teacherPodcastLoop` ile yazılan bölümün iki ardışık satırı, ürünün sesleriyle; satırlar `brans-podcast-<id>.json` → `sample`'ın birebir kopyası (bekçi). Bekçinin yasak kelimesini (`src-senaryo-sabitleri`) taşıyan satır seçilmez. Kesiti olmayan branşta podcast kutusu hiç çizilmez | `demo-podcasts.ts`, `public/ornek/podcast-*.mp3`, `demo-podcasts.test.ts` |
| **Fark vitrini** (`#farklar` içinde, aynı not kartından sonra): radyo kartı (`demoRadioPlaylist()` sırasıyla, `preload="none"`, ses yalnız tıklamayla, `ended`da sıradaki; zümrüt `0 KREDİ · KAYITLI PODCAST` rozeti `--fv-success`), kırmızı kalem kartı (örnek çözüm kâğıdı, web yazı tipi yok), sınıfla paylaş kartı (yerel QR → `/davet/ORNEK`, "+50 Bonus Kredi"). Dürüstlük için yumuşatılanlar: radyo "kilit ekranından ve kulaklıktan yönetilir" (kilitliyken çalmayı tarayıcı belirler), kâğıt fotoğrafı Plus yazılı denemenin "Kâğıtta çöz"ü. Sınav sabahı kâğıdı ana sayfada üç kez anlatılmasın diye fark satırından çıktı (`HOME_DUEL_ROW_IDS` 4 satır). `/ornek` sonunda "Kayıtlı Hesapta Açılan Süper Güçler", `/ozellikler`'de beş yeni satır (kanıtı özellik dosyaları) | `fark-vitrini*.tsx`, `fark-vitrini.ts`, `advantage-content.ts`, `fark-vitrini.spec.ts` |
| **Sınav Radyosu**: hazırlıkta sesi **tamamen önbellekte** en az bir podcast varsa "🎧 Sınav Radyosu (Ücretsiz Dinle)"; sabit çubuk (güvenli alan, telefonda alt çubuğun üstünde), konu/yol sırası (`orderRadioPlaylist`), 1–2× hız, ±15 sn, önceki/sonraki, `mediaSession`. Uç `POST /api/learning/exam-prep/radio` bölümü kayıttan okur ve **yalnız önbellekten** imzalı ses verir (`cachedAudioOnly`): hiçbir planda seslendirme, kredi ayırma ya da kullanım kaydı yok; tek satır eksikse 409 `not_cached`, radyo atlar. Ses okunuşu ses ucuyla ortak (`podcastLineSpeech`; önbellek anahtarı aynı kalsın) | `prep-radio*.ts(x)`, `radio-media-session.ts`, `audio-cache.ts`, `sinav-radyosu*.test.ts(x)` |
| **Kırmızı Kalemli Hoca**: açık uçlu notun yeşil (`earnedStepNotes`) ve kırmızı (`deductionAlerts {step, lostPoints, teacherNote}`) satırları **modelsiz**, notlandırmanın kendi verisinden (ölçüt puanları, çelişen ölçüt, `work-steps` ilk hatası, tavanlar); kırmızı toplam = en yüksek − verilen (binde bir hassasiyet), uydurma kesinti yok. İki notlandırma yolu da `feedback`e yazar; eski kayıtlarda blok çizilmez; hata bildirimiyle tam puana çıkan soruda gizlenir. İnceleme sayfasında iki temada açık "kâğıt" | `mock-exam/red-pen.ts`, `red-pen-sheet.tsx`, `kirmizi-kalem.test.tsx` |
| **Başarı Karnesi**: sınav gününün ertesi (İstanbul) "🎓 Sınavın Nasıl Geçti?" kartı mevcut sınav sonrası kartının yerine: gerçek not (metin), yorum, isteğe bağlı ad, **varsayılan kapalı** herkese açık gösterim izni (bugün gösterim yüzeyi yok). Hazırlık yüzdesi sunucuda imzalı anlık görüntüden (`readiness-snapshot.ts`), tarayıcıdan alınmaz. Tablo `exam_feedback_testimonials` (hazırlık başına tek, tarayıcıya izin yok, hesap silmede). Göçten önce: sayısal not eski yere (`learning_preferences.examResult`), yorum kaydedilmez ve söylenir | `exam-feedback.ts`, `exam-result-card.tsx`, `/api/learning/exam-prep/exam-feedback`, `basari-karnesi.test.tsx` |
| **Yerel QR üreticisi** (`qr-svg.ts`): `qrcode` paketinin kodlayıcısıyla modül matrisi, SVG'yi biz çizeriz (tek path); ağ isteği yok, aynı veri aynı çizim; sunucuda ve istemcide çalışır | `src/lib/utils/qr-svg.ts`, `qr-svg.test.ts` |
| Üst çubukta (Faz 6) çan + Faz 7 paylaşım ve radyo düğmeleri hazırlık sayfasının kendi araç satırında; pazarlama üst menüsüne ve logoya dokunulmadı | `exam-prep-home.tsx` |

Bekçi: `guest-demo-tracks*.test.ts(x)`, `demo-podcasts.test.ts`, `fark-vitrini.test.tsx`, `sinav-radyosu*.test.ts(x)`,
`kirmizi-kalem.test.tsx`, `basari-karnesi.test.tsx`, `qr-svg.test.ts`; e2e `brans-demo.spec.ts`, `fark-vitrini.spec.ts`,
`faz7-radyo-kalem.spec.ts`, `sinif-paylas.spec.ts`.

## Lansman öncesi final paketi (20 Kasım 2026, Faz 8)

Ürün sahibinin Faz 8 istemi ve iki ayarı. Kod satırları ilgili bölümlerde: tek küçültücü ve sayfa tepsisi "Evrensel yükleme",
uygulama kartı Paket B "Telefona kurulum", büyüme hunisi "Kurucu kokpiti", aynı IP günlük ödül sınırı "Sınıfla Paylaş". Göç
`20261120160000_faz8_davet_ip_gunluk.sql` **kod yayınından sonra** uygulanır (yalnız ekler; eski işlev aynı IP'yi engellemeye devam eder,
kod iki durumda da çalışır). Yeniden açmayın:

| Kural | Nerede |
|---|---|
| **Kırmızı kalem misafir örneği** gerçekten puan kıran bir hata gösterir: ara basamakta işaret / mutlak değer (√((2 − x)²) = 2 − x yazıp −4 bulmak); "birim yazılmamış" gibi her zaman puan kırmayan örnek yazılmaz. Sayılar testte yeniden hesaplanır | `fark-vitrini.ts` `RED_PEN_SHOWCASE`, `fark-vitrini.test.tsx` |
| **Velime ödeme linki düğmesi misafiri kayda götürür** (`/kayit?next=/pay?veli=1`), öbür misafir satın alma düğmeleri gibi; giriş ekranı yeni gelen öğrenciye "Tekrar hoş geldin" diyordu (canlı bağlantı taramasında bulundu) | `parent-whatsapp-copy.ts` `PARENT_WHATSAPP_GUEST_HREF`, bekçi `veli-misafir-kayit.test.ts` |
| **Canlı denetim (20 Kasım 2026):** PayTR çerçevesi kurucu hesabıyla açıldı, canlı güvenli ödeme sayfası (`www.paytr.com/odeme/guvenli`) normal kart formunu gösterdi ("Sistem Bakımda" yok; kart girilmedi). Misafir sayfaları 390 ve 1280 px'te konsol hatasız ve taşmasız. Canlıda Sentry yalnız oturum sayacı (`session`) gönderir, hata kaydı yok: misafir e2e testlerinin "üçüncü taraf istek yok" denetimi canlıya karşı bu yüzden düşer (yerelde DSN yok), ürün hatası değildir | — |
| Uygulamada `DATABASE_URL` / Postgres bağlantı dizesi kullanılmaz; veritabanına yalnız Supabase HTTPS API'siyle gidilir (6543 / 5432 sorusu bu ürün için geçerli değil) | — |

## Ana sayfa sadeleştirme (20 Kasım 2026, Faz 9) — tek seçici, tek kart, tek akordiyon

Ürün sahibi: "öğrenci nereye tıklayacağını 1 saniyede anlamalı; kutu içinde kutu, çift sekme satırı, dört kez tekrar eden
cümle olmasın". Ana sayfa artık: kahraman (tek seçici) + Akıllı Not Stüdyosu (turun 1. adımı) → "Aynı not, iki ayrı sonuç"
akordiyonu → planlar ve tek güven satırı → 5 soruluk SSS → son çağrı. Palet, başlık ve "turda ürünün kendi ekranları"
kuralları aynen. Bu bölüm "Misafir kokpiti", "Sinematik ana sayfa", "Dönüşüm paketi" ve Faz 7 bölümlerinin sekme, birinci
adım, fark vitrini ve SSS satırlarını **bilerek** değiştirir. Yeniden açmayın:

| Kural | Nerede |
|---|---|
| **Kahramanda TEK seçici** (dört seçenek = dört branş): Lise & YKS · Matematik, Üniversite · Mühendislik, TUS / Tıp · Farmakoloji, KPSS / Hukuk · Anayasa. Turun kendi branş şeridi yok. Seçim kahramanın cümlesini, birincil düğmeyi, `?hedef=` (`replaceState`) ve turu birlikte değiştirir. Eski `?hedef=` bağlantıları çalışır (lise ve yks-lgs → Lise & YKS, yks-lgs kayıt bağlantısında kendini korur; universite → Üniversite; akademik → KPSS / Hukuk). Seçili seçenek kâğıt beyazı üstünde mürekkep (15,5:1), seçili olmayan 16,7:1; telefonda iki sütun, ≥56 px | `audience-picker.tsx`, `guest-demo-tracks.ts` (`HERO_PICKS`, `segmentForTrack`), `landing-showcase.ts` |
| **TUS ayrı profil**: `/kayit?hedef=tus` → Mezun + "TUS hazırlık"; utm tus/dus → tus, kpss/ales/dgs/yds → akademik. TUS cümlesi hazır müfredat sözü vermez (TUS konu ağacı yok) | `landing-showcase.ts`, `signup-preset.ts` |
| ~~**Birinci adım tek kart**~~ (**Faz 9.1'de geri çevrildi, aşağıdaki "Çekirdeğe bırak" satırı geçerli**) ("Akıllı Not Stüdyosu", başlığı görünmez): 7 adımlı ray (her durak tıklanır) + bırakma alanı (seçili branşın PDF rozeti, "PDF, slayt, Word ya da defter fotoğrafını bırak; 7 adımda sınava hazır yolun çıksın."; bırakılan dosya yalnız misafirin kendi dosyası, sunucuya gitmez) + iki düğme: "✨ Örnek Notla 7 Adımı İzle →" (`[data-sample-start]`, kayıtsız tarama → 2. adım) ve "📎 Kendi Notunu Seç" (`[data-own-pick]`). "Canlı" rozeti, bağlam satırı ve branş şeridi kalktı. 1366×768'de iki düğme ilk ekranda | `futuristic-guided-journey.tsx`, `landing-journey.css` |
| **Birinci adım "Çekirdeğe bırak" (Faz 9.1, 20 Kasım 2026; ürün sahibi Faz 9'un tek kartını "kullanıcıyı harekete geçiren işlem silsilesi kayboldu" diye geri çevirdi, dört etkileşimli taslaktan bunu seçti):** örnek not kâğıt kart (`data-sample-start`, "Tut ve sürükle"), kesikli "Kendi notunu bırak" yuvası (`data-own-pick`, kabul edilen türler ikinci satırda), ortasında Cortex Plus logosu olan ders çekirdeği (`data-core`, şerit renginde iki halka yavaş döner), arada kesikli yay. İşaretçiyle sürükleme (fare ve dokunma); `touch-action: none` yalnız kartta (bekçi); ~60 px mıknatıs ("Bırak"); dokunmak, Enter ve Space bırakmakla aynı; gerçek dosya çekirdeğe ya da yuvaya → `takeOwn`. Bırakınca tek ışık dalgası, bulgular (1,2 sn) ve aynı anda "Sınavın ne zaman?" 3 · 7 · 14 · 30 gün; gün seçilince doğuş: üç kart **sayısız** ("Ders · Hazır · örnek bölüm", "Konu testi · Hazır", "Kartlar · Hazır"; ürün sahibinin kararı: demo dilimi 2 bölüm / 1 soru / 2 kart küçük görünüyordu, gerçek notta çıkacak sayı da iddia edilmez), seçilen güne göre küçük yol (`journeyDayPlan`, yalnız ücretsiz adımlar; sınav sabahı kâğıdı yok) ve "İlk ekranı aç" (stüdyo ders adımında açılır). Gün çipleri doğuşta kalır. Hareket 2-3 sn, hareket azaltmada yok. Telefonda not üstte, çekirdek altta | `lesson-core.tsx`, `landing-journey.ts` (`JOURNEY_DATE`, `JOURNEY_OUTPUTS`, `journeyDayPlan`), `landing-journey.css` |
| Seçilen gün stüdyonun hedef çipine (`journeyGoals(examWord, days)`) ve `cp:guest-tour` `days`'ine (yalnız lise branşı yazar); kurulum sihirbazı taslak yoksa tarihi bugün + o gün açar | `guest-tour-progress.ts` (`TOUR_EXAM_DAYS`), `exam-create-wizard.tsx` |
| Süzülen not kartı Playwright'ın "stable" beklemesini geçmez: e2e'de `click({ force: true })`. CDP ile taklit edilen dokunuşta sürüklemeden sonraki ilk tap tıklama üretmez (boş sayfada da), önce boş yere dokun | `tests/e2e/ders-cekirdegi.spec.ts` |
| **Kahramanın altında tek satır** (`HERO_FOOT`): "Kart istemiyoruz · İlk dersin süresiz ücretsiz · Notun yoksa hazır müfredattan başla → · Örnek dersi incele". Kabul edilen dosya türleri birinci adımda (`JOURNEY_FILE.dropLine`) | `landing-content.ts`, `home-cinema.css` |
| **KaTeX yazı tipleri önden istenir**: KaTeX `font-display: block` kullanır; tarayıcı yazı tipini formül ilk görünene kadar istemez, o arada yalnız SVG olan √ görünüyordu (lise turu "ÇİFT DERECELİ KÖK" kartı). Tur ürün ekranları hazır olunca ve `ExamLessonSteps` açılınca `warmMathFonts` | `math-fonts.ts` |
| **Tur stüdyosu ilk kareden opak**, z-index 100 (üst menü 50, çerez bandı 70); yalnız içerik solar (kaydırma alanı büyümesin diye çocuklar kaymaz). `backdrop-filter` yok (13 Kasım kaydırma kararı; zemin zaten opak) | `landing-journey.css` `.lj-studio` |
| **"Aynı not, iki ayrı sonuç" tek akordiyon** (eski karşılaştırma kartı + 3 fark vitrini kartı + 4 fark satırı yerine): 6 öğe, aynı anda yalnız biri açık, ilki açık gelir (sunucu çiziminde de). ≥960 px'te başlıklar solda (5/12), açık öğenin sahnesi sağda (7/12, yapışkan); altında sahne açık öğenin içinde. Tek DOM ağacı: öğe sarmalayıcısı `display: contents`, `grid-template-rows: repeat(7, auto) 1fr` = 6 başlık + 1 panel (öğe sayısı değişirse bu sayı da değişir). Sahneler sunucuda çizilip prop olarak gelir (QR istemci paketine girmez). ↑ ↓ Home End; açık başlık `aria-disabled` (tıklayınca kapanmaz) | `fark-accordion.tsx`, `fark-scenes.tsx`, `fark-twin-scene.tsx`, `home-farklar.css`, `landing-duel.tsx` |
| Her öğede en çok 2 cümle + "Genel botlar / Cortex Plus" satırı; sayılar sabitlerden (`PAST_MIN_QUESTIONS`, `TWIN_EXAM_QUESTION_COUNT`, `CLONE_REWARD_*`, `PARENT_LINK_TTL_HOURS`). Plus etiketi: radyo, kırmızı kalem, ikiz sınav + sözlü. İkiz soru ve iki şık ipucu Plus değil. Radyo cümlesi "kilit ekranından yönet" der, "kilitliyken bile çalar" demez (Faz 7 dürüstlük kararı). Faz 7 kartlarının akordiyon için `compact` kipi var; `/ornek` tam kartları kullanır. "Tüm özellikleri karşılaştır →" `/ozellikler#farklar` | `fark-accordion.ts`, `fark-vitrini-radio.tsx`, `fark-vitrini-red-pen.tsx` |
| Veli bağlantısının süresi saf modülde (`parent-link-ttl.ts`); pazarlama metni `parent-link.ts`'i içe aktarmaz (`node:crypto` ve `env` kullanır) | `src/lib/payments/parent-link-ttl.ts` |
| Durum ("doğru cevap", "elendi") düğmenin `aria-label`'ı ya da `role="img"` simge etiketiyle verilir, `sr-only` span'la değil: gizli metin Verdana çakışma e2e'sinde üst üste binen yazı sayılıyor | `fark-twin-scene.tsx`, `fark-scenes.tsx` |
| **Plan kartlarının altında tek güven satırı** (`TRUST_LINE`, üç simge: Notuna sadık · Otomatik yenileme yok · PayTR ile güvenli ödeme). **SSS 5 soru** (ne yapıyor, ücretsiz neler, notum yoksa, velim nasıl öder, abonelik yenilenir mi); aynı dizi FAQPage JSON-LD'ye gider; cevaptaki `link` JSON-LD'ye gitmez; altında "Tüm sorular için Yardım Merkezi →" (`/yardim`). Ücretsiz hak cümlesi `FREE_TIER_SENTENCE`'tan (fotoğraf ayda 7) | `landing-content.ts`, `landing-page.tsx` |
| **Hukuk sahnesi biçimi veriden**: her soruda en çok bir alt soru varsa (`lawSpine`) ağaç merdiven çizilir (sorular tam genişlikte, öbür dallar hizalı sonuç kartlarına, ok başlı); eşiklerin hepsi aynı toplamda ve gerçekleşen tek sayıysa (`sharedMajority`) barometre tek sandalye ölçeğinde (en çok 60 blok, gerçekleşen kadar dolu, çentikler onay/çarpı); sığmazsa satırlı barometre. Kırmızı yazı `noText` (`#f87171`, renkli kartta da AA) | `LawDecisionScene.tsx` |
| **Misafir hukuk demosu**: teklif 1/3 = 200 → gizli oyla 3/5 = 360 → 360–399 oy "Halkoyuna sunulur", 400 ve üstü "Yayım ya da halkoyu". Barometre 600 üye, örnek oylama 380. Sayılar ders, konu testi ve doğru/yanlışla aynı | `guest-tracks/hukuk.ts` |
| **Büyüt / Küçült çerçeveyi yeniden kurar**: taşınan sahne `animate="none"` (tam çizili) açılır; yoksa duraklatılmış önizlemede çizim ilk karede (opaklık 0) donup sahne boş kalıyordu (dört branşta da). Pencerenin Esc işlevi ref'ten (odak titremez) | `plus-previews.tsx` |
| **Çerez bandı son kartları örtmesin** (/mufredat'ta her sınav bölümünün son kartı, DGS dahil; kök neden opak sabit bant, başka katman yoktu): bant açıkken pazarlama sayfasında kök kaydırıcıya bant kadar kaydırma payı (telefonda 8,5 rem, 768 px+ 4,5 rem); telefonda sayfa sonu boşluğu 8,5 rem (360 px'te bant 124 px); /mufredat içerik alt boşluğu `pb-24` | `legal-consent.css`, `mufredat/page.tsx`, `marketing-page.tsx` (`contentClassName`) |
| **CI e2e üretim derlemesine karşı** (`next build` + `next start`; yerelde geliştirme sunucusu). #714'ten sonra 12 GB'a izin verilen geliştirme sunucusu 16 GB'lık makineyi boğdu, üç koşu "runner lost communication" ile düştü. Fikstür sayfaları `E2E_FIXTURE`'ı okuduğu için derleme webServer ortamıyla yapılır. Yerelde CI kipi: `CI=1 npx playwright test` (Supabase anahtarına "placeholder" geçen değer vermeyin: kayıt formu bekçisi durur) | `playwright.config.ts`, bekçi `e2e-uretim-sunucusu.test.ts` |

Bekçi: `ders-cekirdegi.test.ts`, `faz9-kahraman-formul.test.tsx`, `landing-showcase.test.ts`, `guest-demo-tracks-ui.test.tsx`, `fark-akordeon.test.tsx`, `hukuk-sahne-faz9.test.tsx`,
`sinematik-ana-sayfa.test.tsx`, `marketing-claims.test.ts`; e2e `ders-cekirdegi.spec.ts`, `faz9-kahraman.spec.ts`, `ana-sayfa-akordeon.spec.ts`, `brans-demo.spec.ts`, `donusum.spec.ts`, `mufredat.spec.ts`.

## Ana ünite modeli ve derin ünite dersi (20–21 Kasım 2026, Faz 10)

Ürün sahibinin kararları (20 Kasım 2026): **ana ünite modeli** (yeni hazırlığın yolu az sayıda tam ünite; konu haritasının
ince konuları ünitenin alt başlığı), ücretsiz hesapta **1. ünite açık**, sıra **belge sırası + önkoşul**, canlı ölçüm en çok
3 $. **19 Ekim'in "konu sayısı gevşetilmez" (#247) kararı YENİ hazırlıklar için bilerek değişti**; eski hazırlıkların satırları
(alt başlıksız) bugünkü gibi çalışır ve rota sözleşme anlık görüntüleri değişmedi. Göç `20261121120000_faz10_unite_alt_baslik.sql`
**kod yayınından sonra** (yalnız ekler; kod onsuz çalışır, alt başlıklar düğümün `session_meta.lessonSubtopics` alanında durur);
21 Kasım 2026'da #720 yayınından sonra uygulandı (`docs/operasyon/goc-kayitlari.md`). Canlı ölçüm (yerel, üretim veritabanına
yazmadan, ~0,12 $): sınav seti (65 s PDF + Word + 5 foto okuması, 76 etkin sayfa) → 8–9 ünite (bant 8–12), 9 alt başlıklı ünite
11 ekran, 3 alt başlıklı 6 ekran, işlenmeyen alt başlık 0; sayfa altlığı ("Sayfa 53 / 65") kilit bilgi sayılıyordu, düzeltildi.
Yeniden açmayın:

| Kural | Nerede |
|---|---|
| **Gürültü sayfası ünite açmaz ve etkin sayfaya sayılmaz:** kapak, boş, içindekiler, cevap anahtarı (başlıksız "1-A 2-C …" ızgarası da), kaynakça (başlığı sayfanın başında ya da satırların ≥%60'ı künye), yalnız başlık taşıyan slayt. Yeni türler veritabanının `page_kind` CHECK listesine çevrilerek yazılır (`storedPageKind`: kaynakça → `answer_key`, yalnız başlık → `uncertain`); göç gerekmez | `page-analysis.ts` (`noisePageKind`, `classifyPageKind`, `pageUsableForLesson`) |
| **Ünite bandı etkin sayfadan:** 1–6 sayfa 1–3 ünite, 7–15 → 3–5, 16–35 → 5–8, 36–80 → 8–12, 81+ → 10–15, **sert tavan 15** (`MAX_MAIN_UNITS`). Ölçülmemiş sayfa 1.000 karakter sayılır | `topic-consolidation.ts` (`unitCountBand`, `effectivePageCount`) |
| **Birleştirme saf ve belirlenimci** (`consolidateFragmentedTopics`, model yok, kod başlık yazmaz): (1) bütün sayfaları gürültü konu düşer, (2) modelin üniteleri, (3) aynı tema (farklı dosyalarda aynı ad, biri öbürünün konusu, konuların yarısı ortak), (4) aynı üst başlığın numaralı parçaları, (5) mikro ünite (< 600 karakter tek sayfa/slayt) en yakın üniteye, (6) tavanın üstünde en küçük + en ilgili iki ünite, (7) tabanın altında en büyük çok konulu ünite ikiye, (8) fotoğraf seti ya da çok belgeli kursta öğrenme basamağı 1–4 (kararlı; basamağı eksik ünite varsa sıra kalır). Birleşmede büyüğün adı kalır, küçüğün adı alt başlık olur; hiçbir kaynak, sayfa ya da alt başlık kaybolmaz | `topic-consolidation.ts` |
| **Ünite satırı:** `exam_prep_topics.subtopics` (jsonb, en çok 24 ad), `source_refs` yaprak başına, `document_topic_node_id` = ilk yaprak. 12 öğretilebilir sayfayı geçen ünite alt başlık gruplarıyla ardışık derslere bölünür (`unitLessonGroups`, `UNIT_LESSON_MAX_PAGES`); ders düğümü kendi kısmını taşır (`session_meta.lessonSubtopics`, `unitSources`, `lessonPart/lessonParts`). Sihirbaz ünite + alt başlıkları gösterir | `unit-topic-row.ts`, `exam-schedule-v2.ts`, `intake-outline.ts` (`loadIntakeMainUnits`), `exam-wizard-copy.ts` (`unitSubtopicsToShow`) |
| **Derin ünite dersi:** yazar ve kapsam denetçisi aynı `SUBTOPIC_COVERAGE_CONTRACT`'ı okur (her alt başlık en az bir odaklı ekran, alt başlıklar arasında kontrol sorusu, kaynaktaki formül/istisna/eşik düşmez). Derinlik alt başlık sayısından: 1–2 → 4–5 ekran, 3–4 → 6–8, 5+ → 8–11 (`lessonDepthForSubtopics`). Kapanışta işlenmemiş alt başlık (`uncoveredSubtopics`, omurgayla aynı kök ölçüsü) yalnız eksikler için tek tamamlama çağrısı açar (`completeLessonCoverage`; ders en çok 16 ekran). Bölünmüş ünitenin öbür derslerinin ve öbür ünitelerin alt başlıkları bu derste bölüm olmaz (`excludedSubtopics`, `EXCLUDED_SIBLING` sınırı). Alt başlıksız derste (eski hazırlık) hiçbir istem değişmez | `lesson-subtopics.ts`, `subtopic-list.ts`, `teacher-lesson.ts`, `teacher-lesson-run.ts` |
| **Ünite dersi bütün sayfalarını okur:** "en uzun 6 ardışık sayfa" kırpması (`corePageRun`) yalnız tek konulu derste; ünite dersi ve ders podcast'i `unitLessonPages` (sıralı, en çok 12) | `core-pages.ts`, `node/lesson.ts`, `prep-topic-source.ts` |
| **Sonradan materyal eklemede ünite tutarlılığı:** gelen ünite var olan üniteyle aynı temadaysa (`sameUnitTheme`) ona katılır, yeni küçük ünite açılmaz. **Tavan 15 burada da:** tavanı aşacak ünite en ilgili üniteye (`unitRelatedness`, ad + alt başlık sözcük örtüşmesi; örtüşme yoksa yolun son ünitesi) ya da aynı eklemenin yeni ünitesine katılır. Katılan içerik ünitenin **açık son dersine** ancak o dersin kaynağı 12 sayfayı geçmeyecekse eklenir; geçecekse ya da ünitenin bütün dersleri bitmişse ünitenin son dersinden ve son bitmiş adımından sonra **yeni ders adımları** açılır ("Ünite · Ders N: alt başlıklar"; bitmemiş test arkada kalır). Bitmiş adım, puan, hâkimiyet ve hazırlık skoru değişmez; hiçbir sayfa düşmez. Yeni ders düğümleri ünitenin satır kimliğini (`session_meta.topicId`) taşır; kimliği olmayan eski "Materyal ekle" düğümü adıyla eşlenir | `prep-add-material.ts`, `prep-attach.ts` (`unitNodeRefreshes`, `nodeOfTopic`) |
| Sınıf klonu (Faz 7) ünitenin alt başlık adlarını da kopyalar (sütun yoksa alt başlıksız; belge, kaynak, cevap yine kopyalanmaz) | `prep-invite-store.ts` |

Bilinen açıklar (ürün kararı ya da ayrı iş): belgesi olmayan klon hazırlığın konu modlu dersi alt başlıkları okumaz (kaynak
çözücüsü koşmaz; rota sözleşmesini değiştirirdi); önceden yazılmış ders, ünitenin alt başlıkları sonradan değişirse
atılmaz; materyal eklemenin yeni ders düğümleri `schedule_v2` takvim kaydına yazılmaz (yeniden planlama eskiden de
yalnız takvimdeki oturumlardan kurulur).

Bekçi: `multi-source-topic-consolidation.test.ts` (sentetik karma kaynak: bant, birleştirme adımları, gürültü, basamak sırası,
materyal ekleme tavanı ve sayfa kaybı), `unite-alt-konu-dersi.test.ts`, `node-route-contract.test.ts`, e2e `unite-alt-baslik.spec.ts`.

## Hazırlığı sil ve Kullanım Koşulları güncellemesi (21 Kasım 2026)

Ürün sahibi: "sınav hazırlığı başlatabiliyor ama çalışmayacaksa veya süresi bittiyse silmek isterse silme tuşu yok; silme kritik,
emin misin diye sorulsun". Silme vardı ama yalnız hazırlık sayfasında Seçenekler → Ayarlar sekmesinin dibindeydi. Yeniden açmayın:

| Kural | Nerede |
|---|---|
| **Tek bileşen, üç yer:** Sınavlar ve "Sınav hazırlıklarım" kartının köşesinde çöp kutusu (40 px, telefonda 44; tarihsiz ve sınavı geçmiş kartta da), hazırlık sayfasında Seçenekler listesinin sonunda "Hazırlığı sil" (tehlike satırı), Ayarlar'da aynı düğme. Her yerde aynı onay penceresi (`ConfirmDialog`): hazırlığın adı, neyin kalıcı silindiği, "geri alınamaz", belgelerin Belgelerim'de kaldığı; odak "Vazgeç"te açılır, Escape kapatır, sürerken kapanmaz. Silme sunucuda `delete_exam_prep` (sahiplik orada; hazırlığa bağlı bütün tablolarda silme kuralı tanımlı) | `prep-delete-button.tsx` (`PREP_DELETE_COPY`), `exam-prep.tsx`, `exam-prep-home.tsx`, `prep-basics-panel.tsx` |
| **Ücretsiz hesap uyarısı:** ilk dersini kullanmış ücretsiz öğrenci silip yeniden kurarsa yeni hazırlıkta dersler Plus ister (`first-lesson-cycle.ts` "ilk hazırlık" kanıtı). Pencere bunu söyler. Bilgi sayfa açılışında değil, **pencere açılınca** salt okunur uçtan (`GET /api/learning/exam-prep/delete-note`) okunur: sayfada okununca hazırlık sayfası sorgu bütçesini aştı (`page-query-budget.test.ts`, 22 → 26). Okuma düşerse uyarı çıkmaz | `freeFirstLessonUsed`, `delete-note/route.ts` |
| **Kullanım Koşulları 2026-11-21:** "Ücretsiz ve ücretli kullanım" maddesi eski "haftalık ders sınırlıdır" yerine satış sözleşmeleriyle aynı merkezi cümleyi okur (`PLAN_MARKETING_COPY.legalUsage`). Sürüm değişti; öğrenci bir sonraki girişte değişiklik notuyla bir kez yeniden onaylar (ürün sahibinin kararı: "Güncelle, yeni sürüm"). Plan sayıları değişirse metnin özeti de değişir ve bekçi yeni sürüm ister | `terms-text.ts`, `versions.ts` (`LEGAL_CHANGE_NOTES`), `uyum-paketi.test.ts` |

Bekçi: `hazirlik-sil.test.tsx`, `prep-basics.test.tsx`, `uyum-paketi.test.ts`, `page-query-budget.test.ts`.

## Öğretmen sohbeti özel ders motoru (21 Kasım 2026, Faz 11)

Ürün sahibinin istemi: `/ogretmen` sıradan bir bot gibi değil, sabırlı bir birebir özel ders hocası gibi davransın; öğrenciyi
hatırlasın, telefondan tek dokunuşla ilerletsin. Kararları: Öğretmen v2'nin üstüne, **`teacher.v2` bayrağı arkasında, önce
ürün sahibinde pilot**; anlatım **iki mod**; oturum sonunda **kısa model notu** (yeni tablo); fotoğrafta **kendiliğinden + düğme**.
Bayrak kapalıyken sohbet bugünküyle aynı (testlerle sabit). Yeniden açmayın:

| Kural | Nerede |
|---|---|
| **İki mod:** "Adım Adım Öğret" (varsayılan; 2-3 kısa cümle, tek odak, tek sıcak soru; tam çözüm tek seferde dökülmez; doğruda abartısız onay, yanlışta yargısız ipucu; aynı adımda iki-üç takılma ya da "cevabı göster" isteğinde adım açılır) ve "Hızlı Özet" (doğrudan, kısa, eksiksiz). İstekte `tutorStyle: tutor_steps \| quick_summary`; profile en yakın eski değer yazılır (`profileStyleForTeachMode`, profil sütununa göç yok); eski seçimler eşlenir. Robotik açılış/kapanış kalıpları iki modda da yasak. Kural metinleri ve modelsiz tanıyıcılar (`wantsReveal`) tek dosyada; seviye kalibrasyonu ve matematik/kaynak kuralları aynen geçerli | `tutor-style.ts` (`TEACH_MODE_V2_OPTIONS`), `tutor-pacing.ts`, `teacher-v2-session.ts`, `teach-mode-switch.tsx` |
| **Öğrenci bağlamı** (`buildTutorStudentContext`): Öğrenci Dosyası (10 dk önbellek) + öğrenme hafızası + çözülmemiş son yanlışlar + ölçülen konu durumu (Zayıf / Gelişiyor / bildiğini sanıp çeldiricide yanılma) + yaklaşan sınavlar + öğretmen notları tek blok; dosya bloğunun yerine geçer. Dosyanın üstüne yalnız üç sorgu, hepsi `user_id` süzgeçli; bir kaynak düşerse o satır yok. İç tablo/sistem adı yazılmaz, anı uydurulmaz | `src/lib/tutor/student-context.ts`, `chat/route.ts` |
| **Öğretmen notları:** bir önceki öğretmen mesajından 30 dk sonra (oturum bitti) ya da her 8. öğretmen mesajında, yanıttan sonra tek küçük çağrı en çok 3 not yazar (≤12 kelime, ≤160 karakter; tür `stuck` / `preference` / `strength`). Kişisel ve hassas bilgi yazılmaz, kod da süzer. Öğrenciden kredi düşmez, kullanım `TUTOR_MEMORY_NOTE`. Bağlam son 5 notu okur. Tablo yoksa sessizce atlanır | `src/lib/tutor/memory-notes.ts`, tablo `tutor_memory_notes` |
| **Karşılama kartları:** konuşmada yalnız öğretmenin ilk sözü varken en çok 4 kart (zayıf konu, yaklaşan sınav, fotoğraf, benzetmeyle anlat), öğrencinin kendi kayıtlarından, **modelsiz**; istemci `GET /api/teacher/start-cards`'tan ister (sayfanın sorgu bütçesine girmez); 404/hata → hiçbir şey. Hazırlığa bağlı kart önce ana ekranın hazırlık seçimini getirir, mesaj `contextPrepId` ile gider; fotoğraf kartı seçiciyi açar | `start-cards/route.ts`, `teacher-start-cards.tsx` |
| **Tepki çipleri:** yalnız son öğretmen yanıtında, akış bitince, **tek sıra** (en çok `ONE_MOVE_MAX_CHIPS` = 3): önce `replyChips` (soruyla biten yanıtta ipucu / deftere ekle / mini test; anlatımda anladım / örnek ver / biraz aç), sonra sunucunun `[[chip:…]]` önerileri, tekrar yazılmaz. v2'de `LADDER_CHIPS` ve genel devam önerileri çizilmez. Mini test `/studio/quiz?topic=` (konu: konuşma başlığı → seçili hazırlık konusu → son soru) | `reply-chips.ts`, `reply-actions.ts`, `chat-panel.tsx` |
| **"Bunu Yanlışlar Defterime ekle":** `POST /api/teacher/mistake` (sahiplik sunucuda: konuşma ve mesaj öğrencinin, mesaj öğretmenin; aynı mesaj bir kez). Satır **var olan kaynak değeriyle** (`lesson_check`) yazılır, öğretmen sohbetinden geldiği `source_ref` önekinden (`chat:<mesaj>`) anlaşılır: defterin kaynak kısıtı **değişmedi** (göç yalnız ekler). Sohbette anahtar olmadığı için defter onu kendini yoklama kartı olarak sorar ("Artık çözebiliyorum" doğru sayılır). `source_ref` sütunu yoksa okuma sütunsuz bir kez daha denenir | `chat-mistake.ts`, `mistake-notebook.ts` (`isChatMistakeRef`, `storedMistakeSource`) |
| **Canlı kara tahta:** yanıtta en çok bir mini yoklama (`> ❓ Yoklama: …` + `> A) …` 2-4 şık); kart olarak çizilir, şıkka dokunmak `Cevabım: B) …` mesajını gönderir, kart kilitlenir, seçim sonraki öğrenci mesajından okunur (yenilemede de görünür); yalnız son yanıtın kartı etkileşimli. Formül kartı ve "Sık hata" kutusu var olan öğretim işaretleriyle; 390 px'te formül, tablo ve kod kendi kutusunda kayar | `quick-check.ts`, `teacher-quick-check.tsx`, `teacher-v2-sohbet.css` |
| **Düşünme satırı:** ilk parça gelene kadar yanıtın kendi balonunda tek cümle (`thinkingStatus`: fotoğraf / not / örnek / cevap / adım / konu; modelsiz, deterministik); akan yanıt yalnız CSS ile belirir, hareket azaltmada animasyonsuz | `thinking-status.ts`, `teacher-thinking.tsx` |
| **Fotoğrafla el yazısı çözüm kontrolü:** fotoğrafta öğrencinin kendi çözümü varsa cevap söylenmez: doğru satırlar onaylanır, ilk hatalı satır nazikçe işaret edilir, tek yönlendirici soru; doğru çözüm "Doğrusunu göster" ile açılır. **Ek model çağrısı yok** (çözücünün analitik çağrısı satırları ayrı okur; satırlar yazılı denemenin modelsiz adım denetiminden geçer). İstek `intent`: `auto` (varsayılan, el yazısı görürse kontrole geçer) / `solve` / `check`; sohbet ve Soru Çöz'de fotoğraf eklenince "Soruyu çöz" / "Çözümümü kontrol et"; bayrak kapalıyken `check` 409 `check_unavailable`, istemler bayt bayt bugünkü | `src/lib/solve/student-work.ts`, `api/ai/solve/route.ts`, `student-work-check.tsx` |
| **Hazırlığa göre sohbet geçmişi:** ana sohbet bir hazırlığın bağlamında yürüyünce (`contextPrepId`, sahiplik sohbet ucunun materyal okumasından: `ownedContextPrepId`) konuşma `tutor_conversation_preps`'e bağlanır (konuşma başına tek satır, yanıttan sonra; görselli tur bağ yazmaz). `/sohbetler` gruplu (hazırlık adı + sınav tarihi, daraltılabilir; "Genel sohbetler" sonda); `/ogretmen`'de ≥1200 px açık sohbette solda daraltılabilir yan panel (sütun 48rem'in altına inmez, tercih tarayıcıda), öbür durumlarda "Geçmiş" düğmesi çekmece açar (odak tuzağı, Esc). Veri `GET /api/teacher/conversations`'tan, panel görününce. Tablo yoksa bugünkü düz liste | `src/lib/tutor/conversation-groups.ts`, `tutor-history-panel.tsx`, `conversation-history.css` |
| **Bütün kiplerde düzelen üç hata** (arayüz turunda bulundu): akış sırasında yukarı kaydıran öğrenci zorla sona çekiliyordu (program kutuyu yalnız aşağı kaydırır; yukarı kaydırma öğrencinindir); "Yeniden üret" ders etiketini ikinci kez ekliyordu ("[Ders] [Ders] …"); açık temada seçili anlatım hapı 3,3:1 idi (token çifti) | `chat-panel.tsx`, `parity-shell.css` |

**Göç `20261121150000_tutor_memory_notes.sql`** yalnız ekler: iki yeni tablo (`tutor_memory_notes`, `tutor_conversation_preps`),
satır güvenliği açık, tarayıcıya izin yok, hesap silmede ikisi de silinir. Var olan hiçbir tablo, sütun ya da kısıt değişmez (bekçi
kısıtları göçten önce ve sonra karşılaştırır). Kod onsuz çalışır; **kod yayınından sonra** uygulanır.

Bekçi: `ai-tutor-pedagogy.test.ts` (bağlam, ritim istemi, çipler, defter köprüsü sahipliği, notlar, göç PGlite'ta),
`ogretmen-faz11-arayuz.test.tsx`, `foto-el-yazisi-kontrol*.test.ts(x)`, `sohbet-gecmisi-hazirlik*.test.ts(x)`, e2e
`ogretmen-faz11.spec.ts`, `ogretmen-v2.spec.ts`, `foto-el-yazisi-kontrol.spec.ts`, `sohbet-gecmisi.spec.ts`.

## Öğretmen v3: canlı özel ders hocası (21 Kasım 2026)

Ürün sahibinin istemi: "/ogretmen'i bir daha kalitesiz demeyeceğim bir canlı özel ders hocasına çevir". Hepsi **`teacher.v2`
bayrağının arkasında**, yalnız ana sohbette (hazırlık sohbeti ve sınav kabuğu değil: `v3 = v2Main && !examChrome`).
Bayrak kapalıyken ekran, istemler ve yanıtlar bugünkü gibi (bekçiler bayt bayt tutar). Ürün sahibinin kararları: sesli
model `gpt-realtime-2.1-mini`, dakikası **60 kredi** (önce 40 seçildi; dört canlı oturumda dakika ortalama 0,044 $, aralık
0,035–0,062 $ ölçülünce 60), ~~ücretsiz hesapta tek seferlik 1 dakikalık deneme~~, ses `marin`. Faz 11'in "iki mod"
satırı bu ekranda değişti: seçici yok, anlatım hep Adım Adım Öğret.

**27 Kasım 2026 (Burhan): yeni öğretmen ekranı herkese açıldı** (`teacher.v2` `enabled = true`; önce yalnız kurucu
pilottaydı). Canlı sesli öğretmen **Sınav Haftası, Plus ve Sigma'da** (ve kurucuda); **ücretsiz hesapta deneme yok**: "Konuş"
görünür, dokununca mikrofon istenmeden ve uca gidilmeden Plus yükseltme penceresi açılır (`startLiveTalk`, `audioLocked`,
`LIVE_VOICE_GATE_NAME`), sunucu da 402 `plus_required` verir (`resolveRealtimeAccess`). Eski deneme kodu
`REALTIME_FREE_TRIAL_ENABLED = false` anahtarının arkasında duruyor; açmak ürün sahibinin kararı. Dakika 60 kredide kaldı
(75 soruldu, Burhan: "60'ta kalsın"). Kurucu Kokpiti'nin koruma modu kapalı kaldı (Burhan: "durmasın, yalnız haber
gelsin"): bütçe aşılınca sesli ders durmaz, %80 ve %100 bütçe e-postası koruma modundan bağımsız gider; koruma modu açılırsa
yeni sesli oturum 503 `ai_budget_protection` alır (kod bağlı). Yeniden açmayın:

| Kural | Nerede |
|---|---|
| **Ekran:** açık sohbet tam ekran katman; üstte 48 px şerit (geri, geçmiş saati, "Yeni sohbet"), uygulamanın üst menüsü, alt sekme çubuğu ve şeritler gizli (`:has(.cx-v3-thread)`). Mod çubuğu, ders seçici, "CORTEX ÖĞRETMEN" imzası, "Belgeden" başlığı, `[n]` atıfları, "Kaynaklar:" bloğu ve sabit çipler yok; belge dışı bilgi tek soluk satır "Notunda geçmiyor · genel bilgi". Yanıt çerçevesiz, 16 px / 1,68; altında 👍 👎 🔊 📋 (kopyala temizlenmiş metni kopyalar) ve 26 Kasım 2026'dan beri 🚩 Bildir ("Mağaza uyumluluğu" bölümü). Kapsam raporu (`/dokumanlar/[id]`) yalnız yöneticiye | `components/chat/teacher-v3/*`, `teacher-v3.css`, `chat-panel.tsx` (v3 dalı), `v3-reply.ts` |
| **Karşılama:** "Selam {Ad}!" + aktif hazırlık (ana ekran seçimi, yoksa en son çalışılan; sayfada zaten okunan değer) + sağa yaslı üç ↳ hap; hap `welcomeAnswer: true` ile gider. Kayıt varsa en üstte "↳ Kaldığımız yerden devam edelim" (`resume`, aşağıda) | `teacher-v3-welcome.tsx`, `welcome.ts` |
| **Kapsül:** yuvarlak, yazısı sabit "Sor, konuş veya dosya gönder"; "⋮ Daha fazla" (altı komut + ayrı "Yanıtları sesli oku" anahtarı), +, 📷, 🎙️ (dikte); tek eylem düğmesi yazı boşken "Konuş", yazınca Gönder'e döner (aynı öğe). Telefonda dokunma ≥ 44 px | `teacher-v3-composer.tsx`, `teacher-v3-more.tsx` |
| **"Daha fazla" komutları tek kaynakta:** menünün metni öğrencinin mesajı olarak gider, sunucu aynı metni `moreCommandFromMessage` ile tanıyıp o tura kuralını ekler (elle değişen metin komut sayılmaz). Eksik noktalar yalnız kayıttaki zayıf konulardan ve açık yanlışlardan; kayıt yoksa dürüst teşhis sorusu, uydurma yok | `lib/teacher/more-commands.ts`, `live-tutor.ts` |
| **Hoca dili:** 2-3 kısa paragraf, en çok 170 kelime, tek soruyla biter; ad yalnız ilk temasta bir kez; "bilmiyorum"da yargısız benzetme ve daha kolay basamak; tahminde nazik düzeltme; robotik açılış kalıpları ("Elbette! İşte cevabınız", "Belgenize göre" …) yasak. Aktif hazırlık dışı bir soruda bir tur sonra **bir kez** hazırlığa davet (ret ise yeniden önerilmez) | `live-tutor.ts` (`LIVE_TUTOR_MARKUP`), `tutor-pacing.ts`, `active-prep.ts`, `teacher-v2-session.ts` |
| **Takip soruları:** model yanıtın sonuna tek `[[sorular:a?\|b?\|c?]]` yazar; sunucu denetimlerden ÖNCE ayırır (denetimler işareti görmez), temizler (`settleFollowUps`: biçim, süzgeç, yanıtın kendi sorusunu tekrar eden düşer) ve kayıttan önce tek normal işaret olarak sona koyar. Ekran sağa yaslı ↳ hap (en çok 3); akarken yarım işaret görünmez. Kod soru yazmaz; model yazmadıysa hap yok. Karşılama, test ve kriz/duygu turunda yok | `lib/teacher/follow-ups.ts`, `chat/route.ts` |
| **Düşünme ve akış:** ilk parça gelene kadar "Bilgileri birleştiriyor → Verileri analiz ediyor → Yanıtı yazıyor", sonra "💡 N sn düşündü" (gerçek süre); yeni kelimeler yumuşak açılır (hareket azaltmada yok). Markdown nesnesi metin değişmedikçe aynı kalır (eski yanıtlar her parçada yeniden çizilmez) | `thinking-phase.ts`, `smooth-reveal.ts`, `markdown.tsx` |
| **Ders sonu özeti:** geri ya da "Yeni sohbet"te öğretici yanıt varsa "Bugün öğrendiklerin" (en çok 3 madde, modelsiz: "Akılda kalsın" maddeleri ve `==kilit==` cümleleri) + "Tekrar desteme ekle" (`/api/review/deck`); madde yoksa doğrudan çıkış; pencere çıkışı engellemez | `lesson-recap.ts`, `teacher-v3-recap.tsx` |
| **Öğretmenin doğal sesi (ince ayar, aynı gün):** 🔊 ve "Yanıtları sesli oku" tarayıcının robot sesini (`speechSynthesis`) **kullanmaz**; `POST /api/tutor/tts` metni akademik seslendirme motorundan geçirip OpenAI TTS ile öğretmen üslubunda (`style: "tutor"`, ses `marin`, sıcak öğretmen tonu, tıbbi/bilimsel terimlerin doğal okunuşu) seslendirir. Bedel ses uçlarının ortak kuralı (`synthesizeCharged`, 900 karakter 15 kredi, yalnız yeni cümle); aynı cümle önbellekten bedava, aynı yanıt sayfada bellekten istek atmadan çalar. Üslup önbellek anahtarına girer, üslupsuz (podcast) anahtar değişmedi. İlk cümleler ayrı istenir (ses hemen başlar). Ücretsizde ses Plus'ta: 🔊 ve anahtar yükseltme penceresi açar | `api/tutor/tts`, `tutor-voice.ts`, `tutor-speech-lines.ts`, `speech.ts` (`SpeechStyle`) |
| **"Sesli yanıt" anahtarı üst çubukta** (geçmiş simgesinin yanında; "Daha fazla" menüsünde artık yok): açıkken yeni yanıt öğrenci hiçbir yere basmadan okunur, tek dokunuşla susar; tercih tarayıcıda (`cp:ogretmen:sesli-oku`, profil PATCH'inde alan yok), varsayılan kapalı; ücretsizde küçük altın nokta. iOS için ses öğesi anahtara ve gönderime dokunuşta sessizce açılır (`primeTutorVoice`) | `teacher-v3-bar.tsx`, `auto-speak.ts` |
| **Akademik seslendirme motoru** (`verbalizeAcademicTextForTurkishSpeech`, modelsiz, yalnız SESE giden metin): LaTeX (`\sqrt`, `\frac`, `^`, `_`, `\times`, Yunan komutları, `\mathrm{H_2O}`) ve Unicode → Türkçe okunuş; kök/küp kök, kare/küp/üs, ≠ ≤ ≥ ≈ ∞ ∫ ∑ ∂ π, mutlak değer, Yunan harfleri (Ω sayının ardında "ohm", μ birimde "mikro"), birimler (yalnız sayının ardında: m/s², kg/m³, kPa, mmHg, mg/dL, mEq/L, °C …), iyon ve formül (Na⁺ "sodyum artı", Ca²⁺, β₁ "beta bir", H₂O "haş iki o", CO₂ "karbondioksit", pH "pe haş", CD4⁺ "pozitif"), oklar (tepkimede "oluşturur", değilse "sonucunda"; ↑ artar, ↓ azalır), hukuk/tarih kısaltmaları (md., f., yy., vb., bkz., s. N), Roma rakamı ("II. Mahmut" → "İkinci Mahmut") ve sıra sayısı ("116. madde" → "yüz on altıncı madde"). Belirsizde dokunmaz: "2-3 gün" aralık, tarih bölme değil, kelime içi harf birim değil, kelimeler arasındaki orta nokta ayraç. Önce özgün metin cümlelere bölünür, sonra her cümle çevrilir | `src/lib/speech/academic-to-turkish-speech.ts` |
| **Gerçek KaTeX:** öğretmen istemi formülü LaTeX ile yazdırır (`FORMULA_LATEX_RULE`); model düz yazarsa ekranın ön işleyicisi `√45 = √9 × √5`, `4 × 5 = 20`, `x² + 2x − 3 = 0`, `3√5` gibi ifadeleri `$…$` TeX'e çevirir (yalnız ekranda; kopya ve ses özgün metni okur). Tetik dar: kök ya da × ÷ · ya da üs + = + −; aralık, birim, tek üs, formül, kod, `[[…]]`, bağlantı dokunulmaz; Türkçe ek dışarıda ("$\sqrt{9}$'un"). Çizici `==$…$==` ve `**$…$**` içindeki formülü vurgu/kalın olarak çizer (önce çıplak "==" kalıyordu; bütün Markdown kullanımları) | `unicode-math-to-tex.ts`, `markdown-core.ts` (`renderInline`), `teacher-v3-reply.tsx` |
| **Duygusal ton:** takdir zorluğa orantılı ve içten (zor adımda gerçekten sevinen hoca; tek başına kuru "Doğru." yok, aynı övgü üst üste yok), girişler akışa göre çeşitli, "az önce … demiştin / … ayırmıştık" kalıbı her turda tekrar edilmez, "bilmiyorum / kafam karıştı"da ton hemen yumuşar. Kurallar tek kaynakta (`WARM_PRAISE_RULE`, `WARM_OPENING_RULE`, `GENTLE_SUPPORT_RULE`); yazılı öğretmen (merdiven, tahmin, bilmiyorum, süreklilik) ve canlı sesli öğretmen aynı metni okur; sesli öğretmen ayrıca simgeleri Türkçe okur | `tutor-pacing.ts`, `teacher-v2-session.ts`, `realtime-instructions.ts` |
| **Devam satırı** (`GET /api/teacher/start-cards` → `resume`): son 7 günün en yeni konuşma başlığı (varsayılan başlık, emoji, ders etiketi, kazanım kodu atılır), yoksa en yeni `stuck` öğretmen notu; İstanbul günüyle "Dün «Konu» konusunda kalmıştık…"; kayıt yoksa `null`, uydurma yok. Hap aynı konuşmaya bağlanır | `lib/tutor/resume-line.ts` |
| **"Öğretmenin seni nasıl tanıyor"** (Ayarlar, "Profil ve öğrenme" altında): son 20 not, tek tek ve "Hepsini sil" (`ConfirmDialog`); `GET/DELETE /api/teacher/memory-notes` yalnız `user_id` süzgeciyle, bayrak kapalıyken 404 ve kart hiç çizilmez (Ayarlar sayfası bayrağı okumaz, sorgu bütçesi değişmez) | `memory-notes/route.ts`, `tutor-memory-card.tsx`, `memory-notes-view.ts` |
| **Canlı sesli öğretmen ("Konuş"):** SDP sunucu üzerinden (`POST /api/tutor/realtime-session` → OpenAI `/v1/realtime/calls`, sunucu anahtarıyla); istemciye anahtar gitmez, CSP değişmedi. Kapı: Plus, Sınav Haftası, Sigma, kurucu açık; ücretsiz hesap 27 Kasım 2026'dan beri 402 `plus_required` (istemci uca hiç gitmez, Plus penceresi; eski 60 sn deneme `REALTIME_FREE_TRIAL_ENABLED` anahtarının arkasında, kapalı: açılırsa kanıt `ai_usage_events` `REALTIME_VOICE_TRIAL`, bağlantı kurulmazsa geri verilir, sonrası 402 `trial_used`). Dakikanın kredisi dakika başında ayrılır; ilk 5 sn geçtiyse ödenir, geçmeden biterse iade; `/tick` her dakika bitmeden 5 sn önce, hak yoksa çağrı kapanır (402 `quota`); bekçi (`after`) süre uzamadıysa çağrıyı `hangup` eder; en çok 30 dk, yeni oturum eskisini kapatır | `lib/tutor/realtime/*`, `api/tutor/realtime-session/{,tick,end}` |
| **Sohbetin içinde:** "Konuş" ses çubuğunu kapsülün yerine koyar; söylenenler ve **tahta kartları** (`tahtaya_yaz` aracı, oturumda en çok 6, formül TeX ile) akışa canlı düşer; bitince `/end` konuşmayı sohbete yazar (sahiplik denetlenir, ses saklanmaz) ve aynı satırlar ekranda mesaja döner (`liveEntriesToMessages` = sunucunun `composeSavedTurns`'ü). Geri basılınca oturum kapanır ve kaydedilir, söylenenler ders sonu özetine girer. Geliştirme modundaki çift kurulumda başlatma sırası (`runRef`) eski başlatmayı çeker | `live-entries.ts`, `realtime-voice-bar.tsx`, `use-realtime-tutor.ts` |
| **Türkçe algılama (21 Kasım 2026, Burhan):** canlıda bir kısaltmanın son sesi düşerek yazıldı ve öğretmen bağlamdan belli olduğu hâlde "… derken … mi?" diye dersi böldü | Yazıya döküm `gpt-4o-transcribe`, dil açıkça `tr`, ipucu metni evrensel sınav ve ders terimleri + **öğrencinin hazırlığının konu başlıkları ve alt başlıkları** (sohbetin hazırlığı, yoksa öğrencinin en yeni hazırlığı; başkasının hazırlığı okunmaz; okuma düşerse ipucu evrensel terimlerle kalır). Gürültü süzgeci herkes için yakın alan (istemci artık mikrofon türü göndermez). Dönüş algılama `server_vad`, sessizlik 700 ms, baş payı 350 ms (önceki anlamsal algılama kalktı; bedeli: cümle ortasında 0,7 sn'den uzun susan öğrencinin sözü bitmiş sayılır). Talimat: eski "duyduğunu tekrar edip doğrulat" kuralı kalktı; bağlamdan belliyse doğru terimle doğrudan devam, yalnız gerçek belirsizlikte tek kısa soru (`VOICE_HEARING_RULE`); konular talimata da kısa listeyle girer. Gider: yazıya döküm dakikada ~0,006 $ (iki katı); fiyat satırı göç `20261121230000` (yalnız ekler; uygulanana kadar maliyet sayfası bu satırı saymaz) | `stt-prompt.ts`, `openai-call.ts`, `persist.ts` (`sttTerms`), `realtime-instructions.ts`, bekçi `canli-ses-turkce-stt.test.ts` |
| **Kokpit:** `/admin` "Canlı sesli öğretmen" kartı: Bugün / 7 / 30 gün sesli dakika, oturum, gerçek maliyet, denemeyi kullanan ve denemeden sonra Plus'a geçen öğrenci; yalnız okur, kaynak başına "okunamadı" | `voice-cockpit*.ts`, `voice-tutor-card.tsx` |

**Göç `20261121170000_realtime_voice_minute.sql`** yalnız ekler (`credit_rules` `REALTIME_VOICE_MINUTE` = 60, altı
`ai_model_prices` satırı; fiyatlar OpenAI model sayfasından). **Kod yayınından ÖNCE** uygulanır (ürün sahibinin kararı):
`/admin/sistem` bütün eylem kodlarını kritik sayar, kod önce çıkarsa sağlık kırmızı görünür; yeni satırlar eski kodu
etkilemez. Modelin Türkçesi sınırlı (canlı denemede bir adı yanlış duydu); talimat adları doğrulatır.

Bekçi: `ogretmen-v3-ekran.test.tsx`, `ogretmen-v3-hoca.test.ts`, `ogretmen-v3-hafiza.test.tsx`, `ogretmen-v3-konus.test.ts`,
`academic-to-turkish-speech.test.ts`, `ogretmen-sesi-tts.test.ts`, `unicode-math-katex.test.ts`,
`takip-sorulari.test.ts`, `canli-ses-ogretmen-{sunucu,parcalar,uclar,istemci}.test.ts(x)`, `canli-ses-kokpit.test.tsx`; e2e
`ogretmen-v3.spec.ts`, `ogretmen-v3-konus.spec.ts`, `canli-ses.spec.ts`.

## Mobil uygulama, Aşama 1 (26 Kasım 2026) — Capacitor kabuğu, açılış akışı, bildirim

Ürün sahibinin kararları: mağazada **otomatik yenilenen** abonelik (hukuki metinler Aşama 2'de yeni sürüm; web'de
PayTR "otomatik yenilenmez" kalır), alt çubuk **bugünkü beşli**, mağaza hesapları birlikte açılacak, iş **iki aşamada**
(önce ödemeye dokunmayan kısım). Plan, hesap listesi ve Aşama 2: `cortex-plus/docs/delivery/MOBIL-UYGULAMA.md`.
Yeniden açmayın:

| Kural | Nerede |
|---|---|
| Uygulama canlı siteyi açar (`server.url`), yalnız kendi alan adımız içeride; `appId` `app.cortexplus.mobile`, zemin #05070E. Tarayıcı kimliğine `CortexPlusApp/1 (ios|android)` eklenir: sunucu ve sayfa uygulamada olduğunu buradan da bilir | `cortex-plus/capacitor.config.ts`, `src/lib/platform/native-ua.ts` |
| Uygulamaya özel her davranış `isNativeApp()` arkasında; eklentiler yalnız uygulamada `import()` ile yüklenir; web'de davranış değişmez (bekçi `native.test.ts`, e2e `mobil-uygulama.spec.ts` web hâlini de sınar) | `src/lib/platform/native.ts` |
| İlk betik `<html>`e `cx-native` yazar; iOS'ta `viewport-fit=cover` (durum çubuğu web görünümünün üstüne binmez, alt güvenli alan `env()` ile). Android'de web görünümü sistem çubuklarının arasında (`SystemBars.insetsHandling: "native"`) | `src/app/layout.tsx`, `capacitor.config.ts` |
| İlk açılış akışı yalnız uygulamada, cihaz başına bir kez, ders/test ekranında açılmaz. Seviye seçimi kayıttaki `GRADE_OPTIONS` / `GOAL_OPTIONS` değerlerine yazılır (yeni alan yok). Çekilen sayfalar sunucuya gitmeden misafir dosya köprüsüyle (`guest-handoff.ts`) kurulumun materyal adımına taşınır | `native-onboarding.tsx`, `native-onboarding.ts`, `/api/app/onboarding` |
| Anlık bildirim: yalnız **yeni yazılan** uygulama içi bildirim telefona gider; gece 22:00–08:00 hatırlatma yok (hesap bildirimleri muaf); "Uygulama içi bildirimler" kapalıysa gitmez. iOS doğrudan APNs (ES256), Android FCM v1. Kimlik bilgisi yoksa veritabanına hiç sorulmaz. Geçersiz anahtar silinir; çıkış formu bu cihazın anahtarını siler | `src/lib/notifications/push*.ts`, `in-app.ts`, `/api/push/token`, `/api/auth/signout` |
| Uygulamada Google girişi yok (Google web görünümünü reddediyor): e-posta + şifre, Google'la açılmış hesap "Şifremi unuttum" ile şifre belirler. "Tarayıcıda aç" şeridi ve kurulum kartı uygulamada çıkmaz | `in-app-browser.ts`, `install-platform.ts` (`"app"`) |
| Göç `20261126120000_user_push_tokens.sql` **canlıda** (26 Kasım 2026, #728 yayınından sonra, Burhan'ın onayıyla; yalnız ekler) | `docs/operasyon/goc-kayitlari.md` |
| Yerelde Android: proje yolu ASCII dışı ("Masaüstü") olduğu için `subst` ile geçici sürücü harfinden derlenir; projeye `overridePathCheck` yazılmaz | `MOBIL-UYGULAMA.md` |

Bekçi: `native.test.ts`, `native-acilis-akisi.test.tsx`, `push-bildirim.test.ts` (göçü PGlite'ta), e2e `mobil-uygulama.spec.ts`;
CI `.github/workflows/mobile-build.yml` (Android .apk/.aab, iOS simülatör).

## Kurucu Kokpiti (26 Kasım 2026, Faz 13) — sağlık, OpenAI bütçesi, kasa/vergi, vergi takvimi

`/admin/kokpit`, yalnız kurucu (PIN kapısıyla). Ürün sahibinin kararları: şirket türü varsayılanı **Şahıs**; sağlık
kontrolü **Vercel'de 15 dakikada bir** (Pro plan); dolar kuru **tek kaynak**. Göç `20261126150000_founder_cockpit.sql`
yalnız ekler; **26 Kasım 2026'da Burhan'ın onayıyla canlıya uygulandı** (`goc-kayitlari.md`). Ayar satırı ilk kez yazılırken
kurucunun eski kokpitte kaydettiği kuru okur (`feature_flags.admin_usd_try`, canlıda 51); ikinci çalıştırma kokpitten değişen
kuru ezmez. Yeniden açmayın:

| Kural | Nerede |
|---|---|
| Sayfa açılışı dış servis yoklamaz: sağlık kartları son kayıttan (`founder_health_snapshots`), bugünkü OpenAI harcaması ve ayın finansı veritabanından canlı. "Şimdi kontrol et" yoklamayı elle çalıştırır (dakikada 4) | `src/app/admin/kokpit/page.tsx`, `health-run.ts` |
| Yedi servis: veritabanı (800 ms yavaş, 2000 ms ve hata kritik → "Sistem çalışmıyor"), OpenAI bütçesi (%80 uyarı, %100 kritik; kota bitti ve anahtar reddi kritik), koruma modu, e-posta (Resend; 24 saatte 3+ ya da %20 başarısız uyarı), ödeme (24 saatte 3+ başarısız ve 0 başarılı uyarı), hız sınırı (Upstash), hata takibi (Sentry; bağlı değilse "bilinmiyor", genel durumu bozmaz; 25+ açık hata kritik). Yoklamalar ücretsiz: OpenAI'ye yalnız model listesi | `health.ts`, `probes.ts` |
| **Koruma modu** (varsayılan kapalı): kurucu açtıysa ve günlük bütçe aşıldıysa o Türkiye günü canlı sesli öğretmen oturumu ve video üretimi 503 `ai_budget_protection` döner; ders, test, sohbet etkilenmez; gece yarısı kendiliğinden kalkar, "Korumayı kaldır" hemen kaldırır. Ayar okunamazsa koruma yok. Ücretsiz hesapların 25 $ tavanı (`spend-breaker.ts`) bundan ayrı | `breaker.ts`, `realtime-session/route.ts`, `exam-prep/video/route.ts` |
| **Finans** (kuruş, saf): fiyatlar KDV dahil; PayTR komisyonu brüt × oran (KDV hariç), komisyon KDV'si indirilir; yurt dışı faturanın KDV'si 2 No.lu KDV olarak ödenir ve 1 No.lu KDV'de indirilir (TL girilmediyse dolar × kur); 1 No.lu KDV eksiye düşmez, fark devreder; tahmini vergi o ayın kârı üzerinden (Limited kurumlar oranı, şahıs gelir oranı, genç girişimci istisnasında 0, zararda 0). Vergi kasası = KDV 1 + KDV 2 + tahmini vergi; harcanabilir net = net tahsilat − komisyon (KDV dahil) − yurt dışı − vergi kasası | `finance.ts`, `finance-load.ts` |
| **Vergi takvimi**: izleyen ayın 20'si faturaları topla (iç hatırlatma, kaymaz), 25'i 2 No.lu KDV, 26'sı Muhtasar ve Damga, 28'i 1 No.lu KDV; geçici vergi 17 Şubat (önceki yılın 4. dönemi, 7566 sayılı Kanun) / Mayıs / Ağustos / Kasım. Hafta sonu ve tam gün resmî tatil ilk iş gününe kaydırır (VUK 18), arife kaydırmaz; mali tatil uzatması uygulanmaz | `tax-calendar.ts` (tatiller `tr-calendar.ts`) |
| **Alarmlar** alarm adresine Resend'den: sağlık alarmı aynı anahtar için en çok saatte bir, bütçe alarmı gün ve eşik (%80/%100) başına bir kez, vergi hatırlatması son gün ve eşik (5 gün / 1 gün) başına bir kez, deneme her zaman. Kilit `founder_alert_logs`; tablo yoksa yalnız deneme gider. Gönderilemeyen alarm kilit tutmaz. Düzelen kartın açık alarmı "Çözüldü" | `alerts.ts`, `alert-dispatch.ts`, `alert-email.ts` |
| **Zamanlayıcı**: tek yeni cron `/api/cron/founder-health-check` (`*/15`); vergi hatırlatması ayrı cron değil, günlük turun (`subscription-renewal`) sonunda. İki uç da `Authorization: Bearer $CRON_SECRET` ister (yoksa 401); dış izleme servisi aynı uçları çağırabilir, kilit tekrarı önler. Cron listesi bekçilerde adıyla sabit (3) | `vercel.json`, bekçi `uat-gate-guards.test.ts` |
| **Mali müşavir paketi** (CSV): UTF-8 BOM, noktalı virgül, ondalık virgül, CRLF; özet + satışlar (tarih, sipariş no, paket, tutar; kişisel veri yok) + yurt dışı faturalar; "=", "+", "@", "-" ile başlayan metin tek tırnakla. Dolar kuru kokpit ayarında; Ana Kokpit ve Birim Ekonomisi de oradan okur (yoksa eski bayrak, yoksa 36) | `export-csv.ts`, `cockpit-math.ts` `effectiveUsdTry` |

Bekçi: `tax-calendar.test.ts`, `finance.test.ts`, `alerts.test.ts`, `kurucu-kokpiti-faz13.test.ts` (göçü PGlite'ta, yetki,
cron), `yonetim-turkce.test.ts`.

## Mağaza uyumluluğu (26 Kasım 2026) — uygulamada web ödemesi yok, kalıcı silme, Bildir, yapay zekâ notu

Ürün sahibinin istemi: KVKK, mesafeli satış, 18 yaş altı, App Store ve Google Play açısından baştan sona denetim; eksikleri
tamamla. Denetim tablosu, Apple App Privacy ve Google Play Data Safety beyanları, inceleme notu ve kurucu aksiyonları:
`cortex-plus/docs/delivery/MAGAZA-UYUMLULUK-KONTROL.md`. Göç yok. Yeniden açmayın:

| Kural | Nerede |
|---|---|
| **Uygulamada web ödemesi yok** (App Store 3.1.1, Google Play ödeme politikası). Karar tek yerde, middleware'de, tarayıcı kimliğinden (`CortexPlusApp`): `/fiyatlandirma`, `/odeme/*`, `/veli-odeme/*` → `/pay`; `/ozellikler`, `/ornek`, `/sinav-hazirligi` → `/`; oturumsuz `/` → `/kayit`; PayTR, veli bağlantısı ve kampanya kodu uçları (`create-token`, `parent-link`, `billing/parent-link`, `promo/redeem`) 403 `native_store_only`. Okuyan uçlar (`payments/status`, `payments/subscription`) ve `/odemeler` açık (çok platformlu hizmet, 3.1.3(b)). Tarayıcıda karar her zaman null | `native-payment-policy.ts`, `supabase/middleware.ts` |
| `/pay` uygulamada yalnız **mağaza abonelik ekranı**: plan adı, gün sayısı ve dönem, fiyat, otomatik yenileme ve 24 saat kuralı, mağazadan iptal (platforma göre yönetim bağlantısı), "Satın Alımları Geri Yükle" (hesabın planını sunucudan okur), Gizlilik Politikası ve Kullanım Şartları. PayTR kartları, kod kutusu, veli bağlantısı ve "Plus'ın bir ayı" o dalda yok. Ürün kimlikleri `sinav_haftasi`, `plus_monthly`, `sigma_monthly` tek tabloda; fiyat `plans` satırından | `native-subscription-screen.tsx`, `store-products.ts` |
| **`STORE_BILLING_LIVE = false`**: satın alma düğmesi kapalı ve nedeni yazılı. Mağaza ücret alıp planı açmayan durum olmasın diye ancak RevenueCat + `/api/webhooks/revenuecat` (Aşama 2, ayrı PR) canlıda doğrulanınca açılır | `store-billing.ts` |
| Kalan cümleler için güvenlik ağı: `data-web-only` uygulamada, `data-app-only` tarayıcıda gizli; uygulamada `/veli-odeme`, `/odeme/veli`, `paytr.com`, `/fiyatlandirma` bağlantıları gizli. Asıl kapı sunucuda; CSS ilk betik `cx-native`'i gövdeden önce yazdığı için bir an bile görünmez. Yardım'daki yenileme cümlesi bu yolla iki hâlde | `native-app.css`, `yardim/page.tsx` |
| **Kalıcı hesap silme**: Ayarlar → "Hesabı sil" (`#hesabi-sil`, "Gizlilik ve yasal" satırından da) → "Hesabımı kalıcı olarak sil" → onay penceresi. Silinen ve mevzuat gereği kalan veriler listeli; mağaza aboneliğinin hesap silinince iptal olmadığı uyarısı. Silme işçisi aynı (`purgeUserData`). Bütün cümleler tek kaynakta (Ayarlar, `/hesap-silme`, Gizlilik Politikası, e-posta) | `account-deletion-panel.tsx`, `account-deletion-copy.ts` |
| **Giriş yapmadan silme** `/hesap-silme` (Google Play): oturumsuz 200, onay kapısından muaf, alt bilgide ve site haritasında. E-posta → hesap varsa imzalı onay bağlantısı (`APP_SECRET`, 24 saat, `sil.<hesap>.<bitiş>.<ek>.<imza>`) → `/hesap-silme/onay` yalnız okur, silme yalnız "Kalıcı olarak sil" POST'uyla. Talep ucu her zaman `{ok:true}` (adres ele verilmez), IP 5/10 dk, adres 3/saat; onay IP 10/10 dk. Denetim kaydı `privacy.account_deleted_by_email` | `deletion-link.ts`, `public-deletion.ts`, `/api/hesap-silme/*` |
| **Öğretmen yanıtını "Bildir"** (Google Play yapay zekâ içerik politikası): her yanıtın altında, iki görünümde; Yanlış bilgi / Uygunsuz ya da zararlı / Başka bir sorun. Kayıtlı yanıtın metni öğrencinin kendi istemcisiyle okunur ve olumsuz oy yazılır; bildirim destek listesine `[Yapay zekâ yanıtı bildirimi]` önekiyle düşer (`/admin/destek`, yeni tablo yok); kaydedilmemiş yanıtta ekrandaki metin gider. Dakikada 6, günde 40 | `message-actions.tsx`, `reply-report.ts`, `/api/ai/chat/report` |
| **Yapay zekâ notu**: öğretmen sohbetinin başında (iki görünüm) ve dersin giriş ekranında tek cümle; resmî sınav kılavuzunun, tıbbi ya da hukuki tavsiyenin yerine geçmez. Kullanım Koşulları'nın "Yapay zekâ içerikleri" maddesiyle aynı kural | `ai-notice.ts`, `ai-notice.tsx` |
| **Hukuki metinler yeni sürüm (2026-11-26)**: Kullanım Koşulları web satışı (PayTR, "otomatik olarak yenilenmez" aynen) ile "Mobil uygulamada mağaza aboneliği"ni ayırır (24 saat, mağazadan iptal ve iade, silme aboneliği iptal etmez); KVKK metnine bildirim anahtarı, canlı sesli öğretmen, Apple/Google ve RevenueCat (yeni alıcı: esaslı değişiklik) ve giriş yapmadan silme eklendi; `KVKK_NON_MATERIAL_REVISIONS` boşaldı. Herkes bir sonraki girişte bir kez onaylar. Gizlilik Politikası mağaza formlarına göre açık liste | `terms-text.ts`, `kvkk-text.ts`, `versions.ts`, `gizlilik/page.tsx` |
| iPhone izin metinleri neden istendiğini söyler; galeriye ekleme izni artık uygulamanın yapmadığı işi anlatmıyor (anahtar kalır: kamera eklentisi bağlı, anahtarsız yükleme reddedilir). Android'de yalnız dört izin | `ios/App/App/Info.plist`, `AndroidManifest.xml` |

Bekçi: `magaza-uyumluluk.test.ts` (karar tablosu, middleware, bağlantı imzası, metinler, izinler), `magaza-uyumluluk-ekran.test.tsx`
(abonelik ekranı, silme paneli, Bildir), `uyum-paketi.test.ts` (yeni parmak izleri), e2e `magaza-uyumluluk.spec.ts` (hukuki
sayfalar oturumsuz 200 ve 375/360 px; uygulama kimliğiyle yönlendirme, 403 ve sayfalarda PayTR/veli sızıntısı yok; fikstür `/e2e/magaza`).

## Mobil 1. adım (26 Kasım 2026) — bugünkü kabukta mağaza işleri; ayrı yerel arayüz yok

Ürün sahibinin kararı (aynı gün): **ayrı yerel arayüz ve çevrimdışı mod yapılmayacak**, tek kod tabanı (uygulama canlı
siteyi açar) kalır. 4.2 riski yerel yeteneklerle azaltılır. Yeniden açmayın:

| Kural | Nerede |
|---|---|
| **iOS gizlilik bildirimi** `PrivacyInfo.xcprivacy`: takip yok, gerekçeli API yalnız UserDefaults (CA92.1), toplanan veri türleri App Privacy tablosuyla (uyumluluk belgesi bölüm 2) aynı; biri değişirse öbürü de (bekçi karşılaştırır). Xcode projesinde kaynak olarak bağlı | `ios/App/App/PrivacyInfo.xcprivacy`, `project.pbxproj` |
| **Uygulamanın kendi eklentisi** `CortexDevice` (paket değil): kilit, mağaza değerlendirmesi, ders sesi denetimleri. iOS'ta `CortexBridgeViewController.capacitorDidLoad` kaydeder (sahne ve film şeridi bu denetleyiciyi kullanır), Android'de `MainActivity`. Sayfa `cortexDevice()` ile ister; eklentiyi taşımayan eski sürümde `null` = "özellik yok". Yeni yerel yetenek bu eklentiye eklenir, yeni paket önce sorulur | `CortexDevicePlugin.swift`, `CortexDevicePlugin.java`, `src/lib/platform/native-device.ts` |
| **Arka plan sesi:** iOS `UIBackgroundModes` audio, ses oturumu açılışta `.playback/.spokenAudio` (etkinleştirilmez); kilit ekranını web görünümünün Media Session'ı çizer. Android'de web görünümü bildirim çizmez: `CortexMediaService` (ön plan, `mediaPlayback`, dışa kapalı) başlık ve 5 düğme; yalnız ses **ön planda** başlayınca açılır (Android 12+ arka plandan başlatmayı reddeder), duraklatılmışsa 10 dk'da kapanır. Radyo ve podcast `useNativeMediaControls` (durum yalnız anlamlı değişimde gönderilir) | `AppDelegate.swift`, `CortexMediaService.java`, `native-media.ts` |
| **Yerel çalışma hatırlatması:** plan sunucuda (`/api/app/reminders`, saf kural `local-reminders.ts`: öğrencinin saati, 14 gün, sınava kalan gün, sınav günü ve sonrası yok, bugün çalıştıysa yarından), telefonda `@capacitor/local-notifications` ile kurulur; **izin istenmez**, kimlik aralığı 61000–61099 (yalnız onlar silinir), oturum yoksa ve çıkışta silinir, tercih kaydedilince yeniden kurulur. **`isExactNotification: false` zorunlu** (yoksa Android 12+ öğrenciye "Alarmlar" ayar ekranını açar) ve `SCHEDULE_EXACT_ALARM` bildirimde `tools:node="remove"` (Google Play kısıtlı izin) | `native-reminders.ts`, `AndroidManifest.xml` |
| **Çift bildirim yok:** son `LOCAL_REMINDER_WINDOW_DAYS` (14) günde uygulamayı açmış cihaza (`user_push_tokens.updated_at`) sunucunun `study_reminder` anlık bildirimi gitmez; zil ve e-posta aynen | `push.ts` `pushTargetRows`, `in-app.ts` (`kind`) |
| **Zorunlu güncelleme:** `/api/app/version` (oturumsuz) + `NativeUpdateGate` (açılışta ve 6 saatte bir öne gelişte). En düşük sürümün altı kapatılamayan ekran, son sürümün altı şerit; sürüm okunamazsa hiçbir şey. Değerler `APP_VERSION_POLICY` + Vercel `MOBILE_MIN_VERSION_*`, `MOBILE_LATEST_VERSION_*`; App Store bağlantısı `APPLE_APP_STORE_ID` ile | `app-version.ts`, `native-update-gate.tsx` |
| **Uygulama kilidi:** Ayarlar → Giriş ve güvenlik (`AppLockSetting`, yalnız uygulamada ve eklenti varken; açmak için bir doğrulama). Soğuk açılışta ve 60 sn'den uzun arka plandan sonra `deviceOwnerAuthentication` / `BIOMETRIC_WEAK \| DEVICE_CREDENTIAL`. Ayar cihazda (Preferences + `localStorage` yansısı); ilk betik `cx-locked` yazar, içerik çizilmeden gizlenir. Eklenti yoksa ya da ekran kilidi kalmadıysa kilit kalkar (öğrenci dışarıda kalmaz); "Çıkış yap" her zaman açık | `native-lock.ts`, `native-lock-gate.tsx`, `native-ua.ts`, `native-app.css` |
| **Mağaza değerlendirmesi:** yalnız mağazanın penceresi, kendi ekranımız ve ödül yok. Puanlı etkinlik %80+ bitince sayılır (yaşam döngüsü kancasında; çizim bileşenleri durum tutmaz); 3 başarı, 3 gün, 120 gün ara | `native-review.ts`, `use-node-lifecycle.ts` |
| **Düelloda kullanıcı içeriği (App Store 1.2):** görünen tek içerik oyuncu adı. Ad süzgeci (`display-name-filter.ts`; uzun kökler boşluksuz adda, kısa kökler yalnız tek sözcükken, "ı" ≠ "i", sahte pozitifleri bekçi tutar) kayıtta misafir adını "Misafir oyuncu" yapar, sayfa da ad yazılırken uyarır. Sıralama tek okuyucudan (`loadDuelBoard`): süzgece takılan, yöneticinin gizlediği ya da iki ayrı kişinin "uygunsuz ad" dediği tur "Oyuncu" görünür (puan yerinde), görüntüleyenin ve düelloyu kuranın engellediği oyuncu görünmez, kendi turu her zaman görünür | `duel-board.ts`, `duello/[code]/page.tsx`, `duels/[code]/run` |
| "Bildir" herkese (misafir IP özetiyle, 10 dk'da 8), "Engelle" oturumla (hesaplı oyuncu kişi olarak, misafir turuyla); engel Ayarlar → Gizlilik ve yasal'dan kaldırılır. Yönetici kuyruğu `/admin/duello-bildirimleri` (adı gizle / bildirimi kapat, kayda geçer). Hesap silmede engeller ve bildirdikleri silinir, bildirilen kimliği boşalır | `duel-moderation.ts`, `duel-player-actions.tsx`, `/api/student/duel-blocks`, `account-deletion.ts` |
| Göç `20261126180000_duel_reports_blocks.sql` **canlıda** (26 Kasım 2026, Burhan'ın onayıyla, #732 birleşmeden önce; yalnız ekler: iki tablo, tarayıcıya izin yok). Kod tablolar yokken de çalışır: bildir/engelle 503 "şu an alınamıyor", sıralama yalnız ad süzgeciyle | `docs/operasyon/goc-kayitlari.md` |

Bekçi: `mobil-adim-1.test.ts` (yerel dosyalar, kurallar, uçlar, göç PGlite'ta), `mobil-adim-1-ekran.test.tsx`, `magaza-uyumluluk.test.ts` (izin listesi).

## Mobil mağaza hazırlığı (4 Aralık 2026) — RevenueCat tek cüzdan, Apple/Google girişi, derin bağlantılar

Google Play (önce) ve App Store için. Kurucunun panel işleri ve ortam değişkenleri: `cortex-plus/docs/delivery/MOBIL-MAGAZA-TESLIMAT.md`.
Tek kod tabanı kararı (26 Kasım) aynen; yeni göç yok. Yeniden açmayın:

| Kural | Nerede |
|---|---|
| **Mağaza satın alması PayTR ile aynı SQL yolundan:** RevenueCat bildirimi (`/api/webhooks/revenuecat`, `Authorization` = `REVENUECAT_WEBHOOK_SECRET`, sabit zamanlı karşılaştırma; sır yoksa 503) her mağaza işlemi için `payments` satırı açar (sipariş `RC` + işlem kimliğinin harf/rakamları, `merchant_oid` tekil → bir kez) ve `finalize_paytr_payment`'ı çağırır (abonelik → `grant_period_credits`, Ek Kredi → `grant_topup_credits`); aynı bildirim ikinci kez işlenmez (`payload_hash` = sha256(`revenuecat:<olay>`)). İade (`CANCELLATION` + `CUSTOMER_SUPPORT` ya da `REFUND`) `apply_payment_refund(…, 'rc:<olay>', 'revenuecat')`. Yenilemeyi kapatma → `cancel_at_period_end`; `EXPIRATION` dönem sonunu öne çeker; `BILLING_ISSUE` yalnız denetim kaydı. Geçici hata 500 (RevenueCat yeniden gönderir), bilinmeyen kullanıcı/ürün/anonim kimlik 200 + günlük. Saklanan kopyada kişisel alan yok. Mağaza satın almasına PayTR sözleşme ve satın alma e-postası gitmez | `revenuecat-webhook.ts` (saf), `revenuecat-apply.ts`, `api/webhooks/revenuecat` |
| Ürün kimlikleri `STORE_PRODUCTS` / `STORE_CONSUMABLES` (#767): `sinav_haftasi`, `plus_monthly`, `sigma_monthly`, `ek_kredi_200`, `ek_kredi_600`; Google'ın `:temelplan` eki atılır | `store-products.ts` |
| **Satın alma açma kararı ortamda:** `MOBILE_STORE_BILLING=on` + `REVENUECAT_WEBHOOK_SECRET` + platformun genel SDK anahtarı (`REVENUECAT_IOS_API_KEY` / `_ANDROID_`); biri eksikse düğme kapalı ve nedeni yazılı. `STORE_BILLING_LIVE = false` kod varsayılanı. Ekran RevenueCat'i öğrencinin Supabase kimliğiyle kurar, ürünü kendi kimliğiyle alır, planın açıldığını sunucudan yoklar; plan kartında Paket Kredisi (`PLAN_CREDIT_GRANTS`); "Satın Alımları Geri Yükle" önce mağazayı, sonra sunucuyu sorar. Çıkışta RevenueCat oturumu kapanır | `store-billing-config.ts`, `native-purchases.ts`, `native-subscription-screen.tsx`, `native-push-token-field.tsx` |
| **`/api/mobile/config`** (oturumsuz, yalnız okur): sürüm (`app-version.ts`), `storeBillingLive`, `revenueCatApiKey` (yalnız açıkken), `maintenanceMode` (`MOBILE_MAINTENANCE_MODE=on` → kapatılamayan "Kısa bir bakım" + "Tekrar dene"), `nativeOAuth`. Güncelleme kapısı bu uçtan okur; `/api/app/version` eski çağıranlar için duruyor | `mobile-config.ts`, `mobile-config-client.ts`, `native-update-gate.tsx` |
| **Uygulamada Apple ve Google ile giriş** (`MOBILE_NATIVE_OAUTH=on`): `signInWithOAuth(skipBrowserRedirect)` → sistemin güvenli penceresi (iOS `ASWebAuthenticationSession`, Android telefonun tarayıcısı; `CortexDevice.startAuthSession`) → `app.cortexplus.mobile://auth/callback?code=…` → sitenin `/auth/callback`'i (PKCE doğrulayıcısı web görünümünün çerezinde; profil, hoş geldin kredisi, onaylar web'le aynı). Önce Apple (4.8). Anahtar kapalıyken bugünkü not (e-posta ile giriş). Kayıtta onay kutuları başlamadan denetlenir. Supabase'de Apple sağlayıcısı ve yönlendirme izni ürün sahibinin işi | `native-auth.ts`, `native-social-sign-in.tsx`, `CortexDevicePlugin.swift/.java` |
| **Derin bağlantılar:** `/.well-known/apple-app-site-association` (`APPLE_TEAM_ID` yoksa 404; ödeme, veli ödeme, tanıtım, yönetim, API ve `/auth/callback` dışarıda, önce dışarıda bırakılanlar) ve `assetlinks.json` (paket varsayılanı `app.cortexplus.mobile`, parmak izi `ANDROID_CERT_FINGERPRINTS`); ikisi `next.config.ts` yönlendirmesiyle (noktalı klasör App Router'da yol olmaz). Android `autoVerify` önek listesi `ANDROID_APP_LINK_PREFIXES` ile aynı (bekçi); iOS `applinks` + `webcredentials` yetkisi. Uygulamada oturumsuz `/?ref=…` kayda kodla gider (`nativeGuestHomeSearch`: yalnız `ref`, `hedef`) | `universal-links.ts`, `api/apple-app-site-association`, `api/assetlinks`, `middleware.ts` |
| `/ornek` uygulamada açık (misafir "Giriş yapmadan örnek dersi incele"); veli ödeme satırı `data-web-only` | `native-payment-policy.ts`, `advantage-sections.tsx` |
| **Misafir karşılaması:** ~~üç ekran (not yükle → kişisel yol → hediye kredi)~~ **6 Aralık 2026'da ilk açılış akışı v2 ile değişti** (18 adım; 10 Aralık 2026'dan beri 12 adım; aşağıdaki "Mobil ilk açılış akışı v2" bölümü). Girişten sonraki seviye/bildirim akışı ayrı | `native-first-run-gate.tsx` |
| **Android geri tuşu:** geçmiş varsa geri; kökte ilk basış "Çıkmak için tekrar bas", 2 sn içinde ikinci basış çıkış (`decideBack`). Klavye açıkken alt sekme çubuğu gizli (`cx-keyboard-open`, `@capacitor/keyboard`). Sekme geçişi ve "Aç / Atla"da hafif titreşim. Çekerek yenileme yalnız listelerde ve hazırlık sayfasında (`pullRefreshAllowed`; ders, test, sohbet değil) | `native-back.ts`, `native-bootstrap.tsx`, `native-pull-refresh.tsx`, `native-app.css` |
| **Soru fotoğrafı kırpma** (uygulamada `/soru-coz`): seçilen fotoğraf yüklenmeden önce çerçevelenir (sürükle, köşeden daralt, en küçük %12; "Tamamını kullan"); kırpma telefonda, JPEG %90. Çözemeyen tarayıcıda dosya olduğu gibi | `photo-crop.ts` (saf), `photo-cropper.tsx`, `question-solver.tsx` |
| Bildirim izni bağlamsal: soğuk açılışta değil; arka planda video ya da podcast ilk kez başlatılınca bir kez (`askPushInContext`). Mağaza değerlendirmesi: bir %80+ puanlı etkinlik ya da ikinci ders, ilk açılıştan 3 gün sonra, en çok 90 günde bir (önce 3 başarı / 120 gün) | `native-push.ts`, `native-review.ts`, `use-node-lifecycle.ts` |
| Android dikey kilit (`screenOrientation="portrait"`; iPhone zaten dikey, iPad dört yön). Reklam/takip SDK'sı yok (bekçi `package.json` ve `NSUserTrackingUsageDescription`'ı tarar) | `AndroidManifest.xml`, `Info.plist` |

Bilerek yapılmayan: alt sekme çubuğu **beşli kalır** (Ana Sayfa, Sınavlar, Stüdyo, Kütüphane, Profil; 26 Kasım kararı — Profil hesap silme ve ayarların App Review'da bulunduğu yer). **10 Aralık 2026'da değişti:** dört öğe (Ana Sayfa, Sınavlar, Kütüphane, Profil) ve ayrı "+"; Profil sekmesi duruyor (PR-4B bölümü). Varsayılan tema zaten koyu (`providers.tsx`).

Bekçi: `mobil-magaza-hazirlik.test.ts` (olay eşlemesi, kimlik, tek cüzdan çağrıları, uç, ayar, derin bağlantılar, yerel dosyalar, kırpma, geri tuşu), `mobil-magaza-hazirlik-ekran.test.tsx`; e2e `mobil-uygulama.spec.ts` (ilk açılış akışı v2, `/ornek`, davet kodu).

## Canlı cila (26 Kasım 2026) — misafir sayfalarında dört küçük düzeltme

| Kural | Nerede |
|---|---|
| Fiyat kartları koyu temada pazarlama sayfasının sıcak yüzeyinde (`--cx-bg-1`) ve ince sıcak kenarlıkta (`--cx-border`); uygulamanın nötr siyahı (#141414) sıcak zeminden kopuk duruyordu. Kartın içindeki `--cs-border` da aynı. Yalnız `.cinematic-marketing` altında; `/pay` değişmedi | `parity-marketing.css` |
| `/ozellikler` ve `/sinav-hazirligi`'nin dönüşümlü bölümü (`lp-section--alt`) soğuk nötr #0e0e10 değil, `--lp-surface` + `--lp-border` | `landing.css` |
| Sayfa geçiş çizgisi misafir sayfalarında (`.cinematic-marketing`, ana sayfa `.lp`) **tıklama anında** başlar (önceden yüklenmiş bağlantıda geçiş 40 ms sürüyor, 120 ms eşiği hiç dolmuyordu), rengi logonun şeridi, 3 px. Uygulamanın içinde 8 Kasım'ın 120 ms gecikmesi aynen | `navigation-progress.tsx` (`progressShowDelay`), `parity-marketing.css` |
| `/kullanim-sartlari` ayrı sayfa değil, `next.config.ts`'te kalıcı yönlendirme (308) → `/kullanim-kosullari`; site haritasında yok | `next.config.ts` |
| `sitemap.xml` ve `robots.txt` girişsiz 200; harita `/`, `/fiyatlandirma`, `/ozellikler`, `/mufredat`, `/ornek`, `/gizlilik`, `/kullanim-kosullari`, `/kvkk`, `/hesap-silme`'yi kapsar (canlıda doğrulandı); robots kuralları aşağıdaki "Arama motoru" bölümünde | `src/app/sitemap.ts`, `robots.ts` |

Bekçi: `canli-cila-26-kasim.test.tsx`, e2e `magaza-uyumluluk.spec.ts` (yönlendirme).

## Arama motoru ve Search Console (26 Kasım 2026)

Search Console mülkü **alan adı mülkü** (`cortexplus.app`, http/https ve bütün alt alan adları) ve **yalnız `cortexplus@cortexplus.app` hesabında**; kişisel hesaptaki eski mülklerle bağı yok (ürün sahibinin kararı). Doğrulama DNS TXT kaydıyla (alan adı Squarespace Domains'te, Cloudflare değil). Yeniden açmayın:

| Kural | Nerede |
|---|---|
| Her kamu sayfası başlığını, açıklamasını, kanonik adresini ve paylaşım bilgisini (og ve Twitter kartı, görsel dahil) `pageMetadata` ile yazar. Düz `export const metadata = { title, description }` yazılmaz: kanonik yok kalır ve paylaşım adresi kök düzenden gelip **ana sayfayı** gösterir (canlıda 9 sayfa böyleydi: gizlilik, kvkk, kullanım koşulları, iletişim, hakkımızda, çerez, mobil uygulama, giriş, kayıt). İstemci sayfasında (`/giris`) metadata düzen dosyasında | `page-metadata.ts`, `giris/layout.tsx` |
| robots: `Allow: /`; `/admin`, `/api/`, `/auth/`, `/pay`, `/ayarlar` kapalı (27 Kasım 2026'dan beri `/ogretmen`, `/giris`, `/kayit` de; aşağıdaki GEO bölümü). Kapatılan hiçbir yol site haritasında olmaz | `lib/seo/crawl-rules.ts` (`ROBOTS_DISALLOW`), `app/robots.ts` |
| Site haritası: tanıtım/hukuk sayfaları + müfredatın 158 programı, bütün ünite ve kazanım sayfaları (26 Kasım 2026: toplam 5.234 adres, hepsi 200, hiçbiri `noindex` değil; canlıda tek tek ölçüldü, kanonik adresi olmayan 9 sayfa bu turda düzeldi; 27 Kasım'da giriş ve kayıt çıktı: 5.232). Yönlenen (`/kullanim-sartlari`) ve oturum isteyen adres yok. Son değişiklik: sürümlü hukuki metinler kendi sürüm gününü (`KVKK_TEXT_DATE`, `LEGAL_VERSIONS`, `COOKIE_POLICY_VERSION`), müfredat sayfaları kayıt defterinin `version`ını, öbürleri yayın anını verir. Yeni bir kazanım sayfası `noindex` olursa haritadan da çıkmalı | `app/sitemap.ts`, `lib/seo/public-pages.ts` |
| Yapılandırılmış veri: ana sayfada `Organization` (ad, adres, logo, destek e-postası) + `WebSite` + `FAQPage`; fiyat sayfasında `WebPage` + `BreadcrumbList`; müfredat dizininde `CollectionPage` (programlar `ItemList`) + `BreadcrumbList`; program, ünite ve kazanım sayfalarında gezinme yolu. **Puan ve yorum yazılmaz.** ~~`SoftwareApplication` bilerek yok, fiyat yazılmaz~~ **27 Kasım 2026'da değişti** (ürün sahibinin isteği): tek `@graph`, `SoftwareApplication` canlı fiyatlı tekliflerle; aşağıdaki GEO bölümü | `lib/seo/structured-data.ts` |
| Google HTML doğrulama etiketi `NEXT_PUBLIC_GOOGLE_SITE_VERIFICATION` ya da `GOOGLE_SITE_VERIFICATION` verilirse yazılır; asıl doğrulama DNS TXT | `app/layout.tsx` |
| Canlıda denetim betiği: Next.js dinamik sayfada metadatayı gövdeye akıtır (Googlebot için de); kanonik ararken yalnız `<head>`e bakan betik yanlış "yok" der, sayfanın tamamını okuyun | — |

Bekçi: `seo-search-console.test.tsx`, `faz3-seo.test.tsx`, e2e `faz3-seo.spec.ts`.

## Yapay zekâ aramaları (GEO, 27 Kasım 2026)

Ürün sahibinin istemi: site Google, Google'ın yapay zekâ özetleri, ChatGPT Search, Perplexity ve Claude tarafından hatasız
taransın, doğru sınıflandırılsın ve kaynak gösterilsin; sahte istatistik, uydurma yorum, abartı, rakip adı yok. Yeniden açmayın:

| Kural | Nerede |
|---|---|
| **robots iki grup, aynı kurallar:** `OAI-SearchBot`, `ChatGPT-User`, `GPTBot`, `PerplexityBot`, `ClaudeBot`, `Claude-SearchBot`, `Googlebot`, `Google-Extended`, `Applebot` kendi gruplarında (adıyla anılan tarayıcı `*` grubunu okumaz), öbürleri `*`. İkisinde de `Allow: /` ve kapalı yollar `/admin`, `/api/`, `/auth/`, `/pay`, `/ayarlar`, `/ogretmen`, `/giris`, `/kayit` (son üçü bu turda, ürün sahibinin isteği; önek eşler: `/kayit?hedef=…` ve emekli `/ogretmenler-…` de kapalı). Giriş ve kayıt site haritasından çıktı. Bilinen bedel: kayıt bağlantıları sitede çok yerde geçtiği için Search Console `/kayit`'i "robots.txt tarafından engellenmesine rağmen dizine eklendi" diye uyarabilir (uyarı, hata değil) | `lib/seo/crawl-rules.ts` (`AI_SEARCH_CRAWLERS`, `isCrawlBlocked`), `app/robots.ts` |
| **Ürünün tek tanımı** (iki cümle: ne olduğu ve kimler için) beş sayfanın ilk sunucu HTML'inde, ilk 100 kelimenin içinde ve görünür: ana sayfada HTML'de başlığın hemen ardında ama ekranda turun altında (`grid-area: define`; 1366×768'de ilk ekran ölçüsü değişmez), `/ozellikler`, `/fiyatlandirma`, `/mufredat`, `/ornek` girişlerinde. Gizli metin yazılmaz (`sr-only` ya da `hidden` yok). Sınav adları `CURRICULUM_LEVELS` ile aynı; yeni sınav eklenince cümle de değişir | `lib/marketing/product-definition.ts`, `data-product-definition` |
| **"Cevap önce" SSS** `/ozellikler` (4 soru) ve `/fiyatlandirma` (4 soru + ana sayfanın yenileme sorusu): ilk cümle doğrudan cevap, en çok üç cümle, cevap `<details>` içinde ilk HTML'de; aynı dizi FAQPage verisine gider. Sayılar sabitlerden (`FREE_TIER_SENTENCE`, `PARENT_LINK_TTL_HOURS`, `PARENT_WHATSAPP_BUTTON`); görünüm ana sayfanın SSS'si (kurallar `landing.css`'e taşındı, `.lp-faq--answer`) | `lib/marketing/answer-faq.ts`, `components/marketing/answer-faq-section.tsx` |
| **Canlı sesli öğretmen yalnız ücretli planlarda yazılır:** aynı gün yeni öğretmen ekranı herkese açıldı (`teacher.v2`). SSS ("Canlı sesli öğretmen ve çift kontrollü soru üretimi nasıl çalışır?") ve `/llms.txt` "Sınav Haftası, Plus ve Sigma'da" der; ücretsiz hesapta canlı ses yok. Bekçi bu cümleyi kodun kuralına bağlar (`REALTIME_FREE_TRIAL_ENABLED`, `REFUSAL_MESSAGE.plus_required`); kural değişirse metin de değişir | `answer-faq.ts`, `llms-txt.ts` |
| **Tek `@graph`:** `JsonLd` her sayfanın düğümlerini tek betikte, `@context` bir kez kökte yazar; düğümler `@id` ile bağlı (`/#kurum`, `/#site`, `/#uygulama`, `<adres>#sayfa`, `#sss`, `#yol`). Beş ana sayfa grafiği `Organization` + `WebSite` ile başlar. `Organization.sameAs` yalnız `SOCIAL_PROFILE_URLS` ortam değişkeni verilirse (geçerli https adresleri) | `lib/seo/structured-data.ts`, `components/seo/json-ld.tsx` |
| **`SoftwareApplication`** (ana sayfa ve fiyat sayfası; 26 Kasım'daki "bilerek yok" kararı ürün sahibinin isteğiyle değişti): `EducationalApplication`, `Web, iOS, Android` (telefonda tarayıcıdan ve ana ekrana eklenerek çalışır; mağaza uygulaması henüz yayında değil), `tr-TR`; teklifler Ücretsiz + Sınav Haftası, Plus, Sigma ve fiyatları **her istekte `plans` tablosundan** (`loadPublicPlanOffers` / kartların satırları, `storeOffersFromPlans`); okunamayan plan teklif listesine girmez, sabit fiyat yazılmaz. **Puan ve yorum yok**: Google bu yüzden "Yazılım uygulamaları" zengin sonucu için öğeyi geçersiz sayabilir (dizine eklemeyi etkilemez); uydurma puan yazılmaz | `softwareApplicationJsonLd`, `lib/billing/public-plan-offers.ts` |
| **`/llms.txt`** girişsiz 200, `text/plain; charset=utf-8`, 5 dakika tazelik: tanım ve kitle, kimler için, 6 temel özellik (Plus'a özeller `PLUS_ONLY_FEATURES`), paketler (adlar `STORE_PRODUCTS`, fiyatlar `plans`; okunamazsa fiyat yazılmaz, fiyat sayfasına gönderilir), herkese açık sayfaların tam adres listesi, destek adresi | `app/llms.txt/route.ts`, `lib/seo/llms-txt.ts` |
| **Herkese açık sayfa listesi tek kaynak:** site haritası ve `/llms.txt` aynı listeyi okur; başlık sayfanın kendi `pageMetadata` başlığı. Listede yönlenen, oturum isteyen ya da robots'un kapattığı adres olmaz | `lib/seo/public-pages.ts` |

Bekçi: `geo-ai-search.test.tsx`, `seo-search-console.test.tsx`, `faz3-seo.test.tsx`, `sinematik-ana-sayfa.test.tsx` (kahraman
düzeni), e2e `geo-ai-search.spec.ts` (tarayıcı açmadan ilk sunucu HTML'i: `JSON.parse`, kanonik, ilk 100 kelimede tanım,
SSS cevapları, `/robots.txt`, `/llms.txt`).

## Sınav açılış sayfaları (27 Kasım 2026) — `/yks-hazirlik`, `/lgs-hazirlik`, `/kpss-hazirlik`, `/tus-hazirlik`

Ürün sahibinin istemi: yüksek niyetli sınav aramalarında (Google ve yapay zekâ aramaları) dört herkese açık, tamamı
sunucuda çizilen açılış sayfası ve iç bağlantı ağı. Ana sayfa, PayTR, logo, `parity-site-header.tsx` ve `/admin`'e
dokunulmadı; veritabanı değişikliği yok. Yeniden açmayın:

| Kural | Nerede |
|---|---|
| **Metinler tek dosyada**, sayfa bileşeni ortak: iki cümlelik tanım (ilk 100 görünür kelimede biter, üst menü dahil), sınava özel dört "cevap önce" SSS (≤3 cümle, `<details>` içinde ilk HTML'de), özellik kartları, müfredat programları, `/ornek` ve kayıt bağlantısı (`/kayit?hedef=` ön seçimi), öbür sınavlar. İstemci kodu ve Suspense yok; fiyatlar `plans` tablosundan (`revalidate = 300`), okunamazsa fiyat yazılmaz | `lib/marketing/exam-landings.ts`, `components/marketing/exam-landing-page.tsx`, `styles/exam-landing.css` (`.xl-*`) |
| **Misafire söz yalnız koddan:** canlı ses erişimi `REFUSAL_MESSAGE.plus_required` (`resolveRealtimeAccess` ile aynı), ücretsiz hak `FREE_TIER_SENTENCE`, Plus'a özeller `PLUS_ONLY_SENTENCE`, veli bağlantısı süresi `PARENT_LINK_TTL_HOURS`, sessiz saat `QUIET_START_HOUR`–`QUIET_END_HOUR`, hatırlatma saatleri `STUDY_SLOTS`, tekrar günleri `REVIEW_LADDER_DAYS`, sayfa aralığı eşiği `DEFAULT_RANGE_SPAN`. İstemdeki kelimelerden bilerek sapılanlar: "şifresiz veli linki" → "hesap açmadan ve şifre oluşturmadan"; "otobüste 0 kredi radyo" → radyo yalnız sesi hazır podcast'leri çalar, yeni ses üretmez (podcast Plus'ta); "vaka kartları" → vaka soruları orta/ileri zorlukta konu testinde, kartlar kavram; "MEB'e uyumlu" → "MEB kazanımlarına dayalı" (%100 yazılmaz); KPSS/TUS/DUS/ALES listeleri "resmî ÖSYM listesi değildir" | aynı |
| **Tek `@graph`**: Organization, WebSite, WebPage (`about` → `#uygulama`, `breadcrumb` → `#yol`), BreadcrumbList (Cortex Plus → Sınav hazırlığı → sınav; sayfada görünen gezinme yoluyla aynı), FAQPage (sayfadaki SSS'nin aynısı). Puan ve yorum yok | `examLandingJsonLd`, `examLandingCrumbs` |
| Başlık, açıklama, kanonik ve paylaşım bilgisi `pageMetadata` ile; paylaşım görseli kökteki `opengraph-image.png` (200). Sınava özel görsel yok | `app/*-hazirlik/page.tsx` |
| **İç bağlantılar:** altbilgide "Sınava göre hazırlık" sütunu (her pazarlama sayfasından, ana sayfa dahil, tek tıkta), `/sinav-hazirligi`'de "Hangi sınava hazırlanıyorsun?" bölümü; adresler ve adlar tek küçük listeden. Site haritası ve `/llms.txt` sayfaları `PUBLIC_PAGES`'ten alır; `/llms.txt`'de ayrıca "Sınavlara göre hazırlık" bölümü | `lib/marketing/exam-landing-links.ts`, `components/parity/marketing.tsx`, `lib/seo/public-pages.ts`, `lib/seo/llms-txt.ts` |
| **Mobil uygulamada** (web fiyatı ve veli ödeme bağlantısı anlatılır) dört sayfa ana sayfaya yönlenir, öbür tanıtım sayfaları gibi | `NATIVE_MARKETING_PAGES` |
| `SOCIAL_PROFILE_URLS` (virgülle ayrılmış https adresleri) verilirse `Organization.sameAs`'a yazılır; 27 Kasım 2026'da canlıda tanımlı değildi (ana sayfada `sameAs` yok) | `structured-data.ts` `socialProfileUrls` |

Bekçi: `sinav-acilis-sayfalari.test.tsx`, `geo-ai-search.test.tsx`; e2e `sinav-acilis-sayfalari.spec.ts` (tarayıcı açmadan ilk
sunucu HTML'i: 200, `JSON.parse`, kanonik, paylaşım görseli 200, tanım ilk 100 kelimede, SSS; site haritası, `/llms.txt`,
ana sayfa altbilgisi; 375 ve 1280 px'te taşma yok, dokunma ≥ 44 px).

## Ders ve rehber sayfaları, /llms-full.txt (27 Kasım 2026)

Ürün sahibinin istemi: yapay zekâ aramalarında alıntılanmak ve yüksek niyetli aramalarda öne çıkmak için sekiz ders
sayfası, altı rehber, tam sürüm `/llms-full.txt` ve `/mufredat` ince içerik denetimi. Sınav açılış sayfalarının standardı
(sunucuda tanım, tek `@graph`, kanonik, canlı veri) aynen korunur. Yeniden açmayın:

| Kural | Nerede |
|---|---|
| **Ders sayfaları** `/ders/<ders>` (matematik, kimya, fizik, biyoloji, turkce, tarih, cografya, ingilizce) ve `/ders` dizini: iki cümlelik tanım (ders notundan kişisel program, adım adım çözüm, yazılı ve canlı sesli öğretmen) üst menü dahil ilk 100 kelimede; sınavlara göre kapsam; beş "cevap önce" soru; tek `@graph` (Organization, WebSite, WebPage, **LearningResource**, BreadcrumbList, FAQPage). Course değil: Google'ın kurs zengin sonucu teklif ve kurs örneği ister, eksik Course uyarı üretir | `lib/marketing/subject-hubs.ts`, `components/marketing/subject-hub-page.tsx`, `app/ders/[ders]/page.tsx` (`dynamicParams = false`) |
| **Sayılar kayıt defterinden:** soru sayıları `examStructures` (MEB ve ÖSYM 2026), sınıf kapsamı `examGradeScopes`, ünite adları ve sırası programlardan. KPSS'nin ders ders dağılımı ÖSYM tarafından yayımlanmaz, sayı yazılmaz (`KPSS-TAHMINI` satırları kullanılmaz). YDT ürünümüzde yok; yalnız "sunmaz" diye anılır | `structureCount`, `programUnitsForGrades` |
| **Rehberler** `/rehber/<konu>` (6) ve `/rehber` dizini: doğrudan cevap ilk 100 kelimede, numaralı adımlar, veri bloğu (TYT matematik 9-10, AYT kimya 11-12 üniteleri kayıt defterinden) ya da tarafsız ölçüt tablosu (telefonda etiketli kart), üç SSS; tek `@graph` (… **Article** + BreadcrumbList + FAQPage; yayın tarihi `GUIDE_PUBLISHED`). Seçim rehberinde rakip adı yok; "Cortex Plus'ta" sütunu bugün çalışan iş | `lib/marketing/guides.ts`, `components/marketing/guide-page.tsx`, `app/rehber/[konu]/page.tsx` |
| **Ürün sözleri koddan:** canlı ses erişimi (`REFUSAL_MESSAGE.plus_required`, `LIVE_VOICE_PLANS` bekçide eşit), ücretsiz hak, fotoğraf ve mesaj sayıları, tekrar günleri, sayfa aralığı eşiği, günlük süre varsayılanı, veli bağlantısı süresi, sessiz saat. Sabit fiyat yok (bekçi `₺` ve fiyat rakamlarını tarar) | aynı |
| **İç bağlantı:** sınav sayfalarında "Dersler ve rehberler" bölümü (`ExamLanding.subjects`, `guides`), ders sayfalarında kapsam satırları `/mufredat` programlarına ve sınav sayfalarına, altbilgide "Dersler" ve "Rehber". Bağlantı listesi bağımlılıksız tek dosyada | `lib/marketing/content-hub-links.ts` |
| **`/llms-full.txt`:** sınavlar, dersler, rehberler, özellikler, canlı fiyatlar, sık sorulanlar ve 158 müfredat programı tek düz metinde (sayfadaki metnin aynısı); `/llms.txt` başta ona bağlanır. Site haritası ve `/llms.txt` yeni 16 sayfayı `PUBLIC_PAGES`'ten alır | `lib/seo/llms-full.ts`, `app/llms-full.txt/route.ts` |
| Mobil uygulamada `/ders` ve `/rehber` ana sayfaya yönlenir | `NATIVE_MARKETING_PAGES` |
| **`/mufredat` denetimi (yalnız rapor, noindex basılmadı):** 5.236 adresin 5.217'si müfredat; kazanım sayfaları sağlıklı (ortanca 736 kelime), 864 ünite sayfası ince (ortanca 53 kelime), 38 eski `*-tree-*` programı 632 adres ve derin karşılıklarıyla %55–72 örtüşüyor. Öneriler ürün sahibinin kararında | `docs/seo/mufredat-ince-icerik-denetimi.md` |

Bekçi: `ders-rehber-sayfalari.test.tsx`, `geo-ai-search.test.tsx`, `sinav-acilis-sayfalari.test.tsx`; e2e `ders-rehber-sayfalari.spec.ts`
(ilk sunucu HTML'i, 404, `/llms-full.txt`, site haritası; 375 ve 1280 px'te 16 sayfa taşma ve 44 px).

## /mufredat ince içerik temizliği (27 Kasım 2026)

Ürün sahibinin kararı, denetim raporundan (`cortex-plus/docs/seo/mufredat-ince-icerik-denetimi.md`) sonra: ünite sayfaları
havuzla zenginleşir, derin eşi olan eski konu ağaçları dizinden çıkar. Veritabanına yazılmaz, model çağrısı yok. Yeniden açmayın:

| Kural | Nerede |
|---|---|
| **Ünite sayfası havuzdan:** doğrulanmış, güncel ünite dersinin genel bakışı, her kazanımın bölüm başlığı + anlatımın ilk cümlesi + ilk iki kilit noktası (1-2 kazanımlı ünitede dört), en çok 8 kavram, ünite özeti; `LearningResource` verisi. Üç durum ayrı: `ok` (zengin, dizinde), `missing` (bu ünitenin güncel dersi gerçekten yok → `noindex, follow`), `error` (okuma düştü ya da 3,5 sn aşıldı → eski liste, **dizinde kalır**; geçici hata bir gün önbellekte kalacak noindex'e dönmez). Yerel ölçüm (canlı havuz, 40 rastgele ünite): ortanca 483 kelime (önce 53), hiçbiri noindex | `src/lib/curriculum/unit-preview.ts`, `mufredat/[programId]/[unitId]/page.tsx` |
| **Eski konu ağacı:** `*-2026-tree-*` programının `*-2026-deep-*` eşi kayıt defterinde varsa (37 program, 616 adres) program, ünite ve kazanım sayfaları açık (200; eski hazırlıklar çalışır), `noindex, follow`, kanonik kendisi, "güncel hâli" bağlantısı derin programa; site haritasında ve `/llms-full.txt`'de yok. Derin eşi olmayan `kpss-2026-tree-guncel` değişmez. Kural tek: `supersededBy`; robots değeri tek: `NOINDEX_FOLLOW`. Yeni kurulum ekranı aynı kuralla eski ağacı zaten göstermiyordu | `src/lib/curriculum/seo.ts`, `superseded-notice.tsx`, `official-curriculum-panel.tsx` |
| **`/mufredat` dizini** derin sürümü olan 37 eski ağacı listelemez (ürün sahibinin kararı, aynı gün; önce aynı adla 30 çift kart vardı): 121 kart, başlıktaki sayı ve `ItemList` gösterilen kartlardan. Yalnız liste süzülür: `listProgramSummaries` ve `/api/curriculum` 158 programı vermeye devam eder (eski hazırlıklar ve kurulum), doğrudan adresler açık | `src/app/mufredat/page.tsx` |

Bekçi: `mufredat-ince-icerik.test.tsx`, `seo-search-console.test.tsx` (harita 121 program), `paket3-mufredat.test.ts`, `faz3-seo.test.tsx`;
e2e `mufredat-seo.spec.ts` (eski ağaç 200 + noindex + bağlantı, derin eşi dizinde).

## Testte şık seçimi (28 Kasım 2026, P0) — dokunulan şık, kilitlenen ve renklenen şıktır

Canlıda telefondan: "B'yi işaretledim; A kırmızı, B yeşil, açıklama 'Yanlış'". **Canlı kayıt (yalnız okuma, ürün
sahibinin onayıyla):** havuz testi, tek doğrulu soru (`multi: false`); deneme **16 Kasım'da** açılmış, 1. soru A ile
kilitlenmiş ve "Devam et"e basılmadan çıkılmış (imleç 1. soruda kalmış; o dakikalarda testteki eğitmen üç kez
kullanılmış); **27 Kasım'da** test kaldığı yerden, 1. sorudan açılmış. Soru eski sonucuyla kilitli geldi, ekran bunun
önceki bir cevap olduğunu söylemiyordu; kilitli şıkka dokunmak bir şey yapmıyordu. Cevap başına zaman kaydı tutulmadığı
için A'nın hangi gün seçildiği veriden kesin okunamıyor; kayıttaki iz bu senaryoya uyuyor. Aynı tabloyu üretebilen öbür
yollar da gerçek bileşenlerle yeniden üretildi ve kapandı. Yeniden açmayın:

**Kesin kök neden (aynı gün, #741 yayındayken canlıda bulundu):** kilitli cevaplı bir testi yenileyince kayıtta
kilitli 2. soru AÇIK ve eski şık seçili açıldı. Açılış (`applyStartPayload`) kilitli soruları yazıp deneme kimliğini
null'dan kimliğe çeviriyordu; "yeni deneme" etkisi (`[attemptId]`) hemen ardından kilit listesini boşaltıyordu. İlk
çizim kilitli görünüyor, kilitli soruların anahtarı ağdan gelince ekran yeniden çiziliyor ve soru açılıyordu. Öğrenci
B'ye dokunup "Kontrol et" deyince sunucu kayıttaki kilidi (A) döndürüyor, eski ekran seçimi A'ya çevirip "A kırmızı,
B yeşil, Yanlış" gösteriyordu. Şimdi kilit listesi ait olduğu denemeyi bilir (`locksForRef`); yalnız gerçekten başka
bir denemeye geçilince boşalır. Birim testleri anahtarlar hemen geldiği için bunu görmüyordu: bekçi test anahtarı
geciktirir (birimde 15 ms, e2e'de `?gec=1` 600 ms). **Ders: açılışta yazılan bir ref'i silen etki, açılışın kendi
değiştirdiği bir duruma bağlıysa açılışın yazdığını siler.**

| Kusur | Kural | Nerede |
|---|---|---|
| Kaldığı yerden açılışta kilitler siliniyordu (yukarıdaki kök neden) | Kilit listeleri (`revealedRef`, `restoredLocksRef`) yalnız başka bir denemeye geçilince boşalır | `use-node-lifecycle.ts` (`locksForRef`) |
| **Kaldığı yerden açılan testte önceki çalışmada kilitlenmiş soru** eski sonucuyla, "az önce cevapladın" gibi geliyordu | Şıkların üstünde not: "Bu soruyu daha önceki bir çalışmanda cevapladın; kilitli cevabın A şıkkı. Kilitli cevap değiştirilemez." Açılışta kayıttan kilitli gelen soruda ve "Kontrol et"te sunucu bu sekmenin bilmediği önceki bir kilidi döndürünce (`restoredLocksRef`); bu oturumda kilitlenen soruda not yok | `use-node-lifecycle.ts`, `exam-quiz-play.tsx` (`answeredBefore`) |
| Kayıtta "çok cevaplı" işaretli ama **tek anahtarlı** soru (kurtarma yolu "Çok cevaplı soruda 1 doğru var" sorununu geri koyabiliyor, "Yolu yeniden çalış" soru sırasını karıştırıyor) ekranda onay kutusu gibi davranıyordu: A'ya dokunup B'ye geçen öğrencinin seçimi A+B, sonuç tam olarak "A kırmızı, B yeşil, Yanlış" | Kayıt okunurken (`normalizeQuizQuestion`) soru ancak **birden çok doğrusu** varsa çok cevaplıdır; yeni üretimde (`normalizeGeneratedQuizQuestion`) modelin beyanı korunur, yapı denetimi yakalar | `exam-quiz.ts` (`stored`) |
| "Kontrol et" cevabı sorunun kökünü, şıklarını ve **sırasını** ekrandakinin üstüne yazıyor, sunucunun kilitli cevabını seçimin yerine koyuyordu; sunucu hangi sorunun notlandığını ve cevabın o sorunun şıkkı olup olmadığını denetlemiyordu | Ekran gördüğü kökü gönderir (`questionText`); sunucu kök o sıradaki soru değilse kayıtta arar, yoksa 409 `question_mismatch`; cevap şıklardan birine denk gelmezse 400 `invalid_answer` ve kilide **şıkkın kendi metni** yazılır; dönen soru oturum paketiyle aynı süzgeçten geçer. İstemci anahtarı ekrandaki soruya yerleştirir (`placeKeyOnShown`: kök, metin, sıra değişmez; gerekçeler ekran sırasına dizilir); seçim yalnız sunucunun kilidi gerçekten **başka bir şıksa** değişir | `answer-check-core.ts`, `node/actions/answer-check.ts`, `use-node-lifecycle.ts` |
| Ekran seçimi ve doğru şıkkı birebir metinle (`includes`) karşılaştırıyordu; süzülmüş/ham metin, boşluk ya da Unicode farkı rengi kaydırıyordu | Tek şık kimliği `optionMatchKey` (öğrenci süzgeci + `answerKey`); renk, sonuç, seri, eleme ve "Hata bildir" düzeltmesi buna bakar | `option-match.ts`, `exam-quiz-play.tsx`, `exam-node/quiz.tsx` |
| Harfle yazılmış eski anahtarda ASCII dışı harfler silinip tek harf kalınca şık harfi sayılıyordu ("Eş" → E, "Aşı" → A) | Yalnız gerçekten harf olan değer: "B", "c)", "(D)", "Cevap: E", "A şıkkı" (`CHOICE_LETTER`) | `exam-quiz.ts` |
| Anahtarı sunucuda tutulan testte cevaptan önce düğme "Sonraki soru / Testi bitir" yazıyor, basınca yalnız kontrol ediyordu | Düğme "Kontrol et" | `exam-quiz-play.tsx` |

Aynı ekranda telefon (390×844): açıklama kartı açılınca kendisi görünür alana gelir (`scroll-margin`; sığıyorsa altı
"Devam et"in en az 28 px üstünde, sığmıyorsa başı ekranda); yanlış / kısmen doğru koç cümlesi tek satır
(`COACH_WRONG_MAX` 40 karakter); "İşlem Tahtası" ikincil düğme (zayıf dolgu, 44 px, sayaçtan 12 px ayrık, parlama yok —
ekrandaki tek ana vurgu "Kontrol et").

Bekçi: `sik-secimi-p0.test.tsx` (doğru şık A–E, düz ve karışık sıra; eski kodda 7 test düşer), e2e `sik-secimi.spec.ts`
(gerçek oturum ekranı, gerçek sunucu işlevleriyle kurulan paket, 390×844 dokunmatik; fikstür `/e2e/sik-secimi`
`?sira=duz|karisik`, `?ters=1`, `?uzun=1`, `?coklu=1`, `?onceki=1|2`, `?gec=1`).

## Konu başı ve konu sonu (28 Kasım 2026) — dersin önsözü ve "Aklında Kalsın" kartı

Ürün sahibi: "Sınav Sabahı Kağıdı genel tekrarın işini görüyor; ona rakip ikinci bir özet sayfası açma. Konu adımının
başına ve sonuna akılda kalacak iki blok ekle." İkinci bir ekran açılmadı: yol dersinin mevcut **giriş kartı** önsöze,
**özet adımı** kapanış kartına dönüştü. Yeniden açmayın:

| Kural | Nerede |
|---|---|
| Veri dersin kendisinden, **modelsiz** (`lessonBrief`): hedefler = dersin kavramları (ekran kavramı/başlığı, en çok 4, fazlası "ve N bölüm daha"), altında kavramın `lead` satırı; kilit kavramlar = havuz dersinin "Temel kavramlar" kutusu, yoksa anlatımda koyu yazılan terimler (tek, küçük harfli, çekimli sözcük ancak başka kavram yoksa); sınavda dikkat = ilk sınav tuzağının doğrusu, yoksa "Sınav ipucu", yoksa "Sık yapılan hata"; aklında kalsın = dersin özeti, eksikse "Akılda tut" kutuları ve kavramların ilk satırları (3-5). Satırlar sınav sabahı kâğıdıyla aynı kuralla tam biter (`fitCramText`) | `src/lib/learning/lesson-brief.ts` |
| Hazır müfredat dersi de aynı işlevden geçer (`poolLessonV3`'ün biçimi: ekran = kazanım bölümü, "Temel kavramlar", özet); sunucuya ek alan ya da model çağrısı yok | — |
| **Yalnız yol dersinde açık** (`brief` seçeneği, `exam-node/lesson.tsx`); tur, ders sayfası ve fikstürler eski giriş kartı ve özetle kalır | `exam-lesson-steps.tsx` |
| Önsöz: üst şerit (konu adı, süre, "Anlatım: Başlangıç / Temel / İleri" — aşinalık kuşağından), "Bu derste ne öğreneceksin?" amber numaralı hedefler (01, 02…), "Kilit kavramlar" indigo kutucuklar, en çok bir "Sınavda dikkat" kutusu (kırmızı sol şerit), yapay zekâ notu; tek ana düğme **"Derse başla"**. Veri yetmezse (2'den az hedef ve 2'den az kavram) önsöz yok, ders doğrudan başlar | `LessonPreface` |
| Önsöz **yalnız ilk açılışta** kendiliğinden; kaldığı yerden açılış, "Tekrar incele" ve "Dersi tekrarla" başlanmış sayılır (`startedBefore`), ders ilk bölümle başlar. Önsöz her an üst satırdaki ikincil **"Ders özeti"** düğmesiyle pencerede açılır (Esc ve "Derse dön" kapatır, odak düğmeye döner, pencere başından açılır). "Farklı anlat" yeni derstir | `use-node-lifecycle.ts`, `exam-lesson-steps.tsx` |
| Kapanış: başlık **"Bu Konudan Aklında Kalsın"**, zümrüt onaylı maddeler, altta ikincil bağlantı "Bütün hazırlığı tek sayfada tekrar etmek için: Sınav Sabahı Kağıdı" — **yeni sekmede** (ders bitmeden çıkılmasın), ücretsiz hesapta "Plus" rozeti (kapı kâğıdın kendi sayfasında). Ders yazılırken kart yalnız özet gelince | `LessonClosing` |
| **"Ders özeti" penceresi:** kayan alan (`.als-dialog-body`) ile "Derse dön" şeridi (`.als-dialog-foot`) ayrı kutular; düğme kayan alanın içinde yapışkan **değil** (önce yapay zekâ notu düğmenin altından ve arkasından görünüyordu). Arka plan `--cx-dim` + bulanık; telefonda (≤640 px) pencere tam ekran, arkadaki ders hiçbir kenardan görünmez | `exam-lesson-steps.css` `.als-dialog--brief` |
| **Adım kıvılcımı akışın içinde:** girilen adımın başında, düğme satırıyla başlığın arasında kendi yeri var ve o adım boyunca kalır (`spark.forIndex`). Önce üst çubuğun altında 2,6 sn süzülüyor, "Ders özeti" düğmesinin ya da başlığın üstüne biniyordu; kendiliğinden kalksaydı içerik kayardı. `SPARK_MS` kalktı | `coach-chrome.tsx` `LessonSpark`, `coach.css` |
| Renkler `--cx-*` belirteçlerinden (iki tema); kenarlıksız katmanlar, ikonlar SVG (lucide), emoji yok. Telefonda dokunma ≥ 44 px, taşma yok | `exam-lesson-steps.css` "Konu başı ve sonu" |

Bu iş sırasında bulunan ayrı hata ayrı PR'da düzeltildi ([#744](https://github.com/cortexplus55/burhancortexplus/pull/744)):
`hasFalseArithmetic` kök işaretini görmüyor, "√(9 + 16) = 5" satırını yanlış işlem sayıp kâğıttan ve önsözden
düşürüyordu. Artık √ ∛ ∜ hesaplanıyor; katsayılı kök ("2√3") yarım okunmuyor (bekçi `faz1a-anahtar-tutarliligi.test.ts`
"kök işareti").

Bekçi: `ders-onsoz-kapanis.test.tsx` (havuz ve not dersi, sınırlar, önsöz/pencere/kapanış, eski kullanım değişmez),
e2e `ders-onsoz.spec.ts` (390×844 ve 1280 px: taşma yok, dokunma, ilk açılış, başlanmış ders, kapanış, hazır müfredat;
"Ders özeti" penceresinde not düğmenin üstünde biter, telefonda pencere tam ekran; kıvılcım düğmeyle başlığın arasında ve 3 sn sonra da yerinde; ders/model ucuna istek yok; fikstür `/e2e/ders-onsoz` `?kaynak=havuz`, `?durum=baslanmis`, `?plan=ucretsiz`).

## Canlı Defter Modu (28 Kasım 2026) — anlatım ve kapanış kelime kelime, fosforlu kalem, Gece / Defter

Ürün sahibinin istemi: ders ve özet ekranı öğrencinin aklında kalacak kadar şık, ekran kaydında ilk bakışta pürüzsüz olsun;
sıfır model/API çağrısı, veritabanı değişikliği yok, rastgele görsel/SVG çizimi yok. Yalnız yol dersinde (`live` seçeneği,
`exam-node/lesson.tsx`); tur, ders sayfası ve fikstürler bugünkü gibi. Yeniden açmayın:

| Kural | Nerede |
|---|---|
| **Ham metin kelimeye bölünmez.** `RichBody` önce kendi ayrıştırıcısıyla (`splitMath` → formül, `studentTextParts` → kalın ve "==kilit==") parçalar; `LiveWords` bağlamı açıksa yalnız düz metin parçası kelimelere ayrılır (`.lw`, boşluk kelimenin sonunda). Formül (`.lw-atom`), kalın terim ve kilit bilgi (`.lw-hl`) tek parça; ham "$" hiçbir an görünmez. Bağlam kapalıyken çıktı bugünkü DOM'un aynısı | `lesson-rich-text.tsx`, `live-words.tsx`, `live-writing.ts` (`splitLiveWords`) |
| Kelime bağlamı yalnız anlatım metninde (`BoardBody` metin blokları) ve kapanış/özet maddelerinde. Kutular (formül kartı, not, tuzak, çivi, tablo, soru) tek parça açılır | `LessonBlocks live`, `LessonClosing live` |
| **Motor React'e dokunmaz:** adımın kapsamını (`.als-step-content`) DOM sırasıyla tarar (`collectLiveUnits`), kelimesi olmayan kutuyu `lw lw-block` yapar, açılan parçaya `is-in` ekler. Başlık ve etiketler (`.als-heading`, `.als-kicker`, `.als-part`) birim değil, hep görünür; `display: contents` sarmalayıcının (kart satırı) içine girilir. Açılmamış parça `visibility: hidden` ama yerini kaplar: sayfa yazım boyunca kaymaz | `live-engine.ts` |
| Bedel: kelime 1, formül/vurgu 2, kutu 4. Hız saniyede en az 14 birim; uzun adım en çok 10 sn (`liveRate`), 2× iki katı (yazım sürerken de geçer) | `live-writing.ts` |
| **Kendiliğinden yazım yalnız ilk girişte:** yazılabilir adım (anlatım ya da kapanış), dersin ilk açılışı (`autoplay: !startedBefore`; kaldığı yer, Tekrar incele, Dersi tekrarla tam açık), adıma bu oturumda ilk giriş, hareket azaltma kapalı (`liveAutoplay`). Geri dönülen adım tam açık + "Tekrar oynat" | `use-live-writing.ts` |
| Kapsama yeni içerik gelirse (önce dene sorusu cevaplanınca açılan anlatım) yazım kaldığı yerden sürer (MutationObserver); "Hepsini göster" sonrası her şey tam açık kalır | `live-engine.ts` |
| **Akıllı kaydırma:** kalem görünür alanın %78'inin altına inince sayfa yumuşakça aşağı kayar (yukarı hiç); tekerlek, parmak ya da kaydırma tuşu gelirse izleme o an durur, kaydırma kilitlenmez | `followPen` |
| Kalem ucu: kapsamın SON çocuğu (adımın ilk-çocuk kuralları bozulmasın), `data-lw-skip`, ekran okuyucuya kapalı; gecede elektrik mavisi + amber uç ve ışıltı, defterde lacivert + amber mürekkep | `LivePen`, `live-notebook.css` |
| **Fosforlu kalem:** kilit bilgi tam satır (gece yarı saydam amber, defter pastel sarı), terim satırın alt yarısında ince şerit (gece elektrik mavisi, defter açık mavi; 18 Ekim'in "terim renksiz" kuralı yol dersinde bilerek değişti, paragraf alacalı olmasın diye şerit ince), kapanışta zümrüt / nane yeşili. Açılırken soldan sağa geçiş (`background-size`) | `live-notebook.css` |
| **Kontrol şeridi** akışın içinde: "Ders özeti" satırının altında, "Son adım!" kıvılcımının üstünde; hız (1×/2×), "Hepsini göster" → yazım bitince "Tekrar oynat" simgesi, Gece / Defter (`aria-pressed`). Bütün düğmeler 44 px; telefonda Gece/Defter yalnız simge (ad ekran okuyucuda) ve şerit tek satır. Hareket azaltmada yalnız Gece / Defter | `live-controls.tsx` |
| **Kareli Defter:** `.als[data-gorunum="defter"]` kâğıt (#FAF6EE), 24 px kareli ızgara (yalnız CSS), koyu mürekkep (#1B2238); ders alanının renk belirteçleri (`--cx-*`, `--c-*`, `--cp-*`, `--als-*`) kâğıt tonlarına çevrilir, açık temanın ders kuralları kâğıda uyarlanır; anlatım kartı kalkar (metin doğrudan kâğıda). Telefonda kâğıt sayfa boşluğuna taşar (metin daralmaz), ≥768 px solda kenar çizgisi. Varsayılan Gece | `live-notebook.css` |
| Tercihler (`cp:ders:gorunum`, `cp:ders:hiz`) bu tarayıcıda; depolama kapalıysa bellekte. `useSyncExternalStore`: sunucu varsayılanı çizer, istemci kayıtlıyı okur (hidrasyon uyuşmazlığı yok) | `live-prefs.ts` |
| Kapanış maddesinin metni tek hücrede (`.als-closing-text`): satır iki sütunlu ızgara; kelime ya da kalın parçalar ayrı hücrelere dağılıyordu | `LessonClosing` |

Bekçi: `canli-defter.test.tsx` (kelime bölme, formül tek parça ve canlı/canlı olmayan aynı metin, 1×→2× ilerleme, "Hepsini göster",
"Tekrar oynat", yazım sonu, geri dönülen adım, başlanmış ders, Gece/Defter kalıcı, `live` yokken bugünkü DOM; kareler elle
ilerletilir), `canli-defter-hareket.test.tsx` (hareket azaltma; hareket azaltma kapalıyken test düşer), e2e `canli-defter.spec.ts`
(390×844 ve 1280 px: yazım sürerken Gece ve Defter ekran görüntüleri, kalem, ham "$" yok, taşma ve üst üste binme yok, şerit
düğmeleri 44 px ve telefonda tek satır, kapanış, Defter kâğıt rengi ve mürekkep karşıtlığı, pencere, geri dönülen adım, başlanmış
ders, hareket azaltma; `/api/` isteği yok; fikstür `/e2e/canli-defter`, `?durum=baslanmis`).

### Soru çözüm kartında kalem (30 Kasım 2026)

Ürün sahibi öğretmen sohbetindeki fotoğraf çözümü için: "diğer ekranda kalemle yazıyormuş hissi verdik, burada direkt
açılıyor; burada da aynı mantığı istiyorum". Aynı motor, aynı kurallar; model çağrısı yok. Yeniden açmayın:

| Kural | Nerede |
|---|---|
| Yeni çözümde ipucu satırı, adım başlıkları ve "Mantığı" kelime kelime, formül tek parça (`lw-atom`), adım numarası, doğru cevap kartı ve "Akılda kalsın" tek kutu olarak sırayla yazılır; cevap adımlardan sonra açılır. Okunan soru ("Soruyu böyle okudum"), mod anahtarı ve eylem düğmeleri hemen görünür. Sohbet, `/soru-coz` ve kontrol kartındaki "Doğrusunu göster" aynı kart (`SolutionView`) | `question-solver.tsx` (`.cp-solver-flow`, `Words`) |
| Yazım yalnız çözüm bu sayfada ilk kez çizilirken ve hareket azaltma kapalıyken (`shouldWriteSolution`, sayfa ömrünce `writtenSolutions`); yeniden çizilen kart tam açık ve düz metin (bugünkü DOM). Yazılırken "Hepsini göster", bitince aynı yerde "Tekrar oynat"; telefonda mod anahtarının altında sağa yaslı | aynı |
| İpucu modunda öğrencinin açtığı adım da yazılır; "Çözüm Adımlarını Göster" / "Sonraki adım" hiç gizlenmez (`data-lw-skip`). Yeni içerik yazılmış cevap kartının ÖNÜNE girdiği için motor yazıma ilk açılmamış parçadan devam eder (önce anında açılıyordu; derste yeni içerik hep sona geldiği için ders etkilenmez) | `live-engine.ts` (gözlemci) |
| Kalem izleme `follow: "nearest"`: sohbetin kendi kayan mesaj kutusu bulunur (yoksa pencere), alt kaydırma payı (yazma kapsülü) görünür sayılmaz, kalem görünür bandın üstünde kalırsa yukarı da kaydırılır; sohbet yeni mesajda kutuyu sona indirdiği için ilk izleme ~1 sn sonra. Ders `follow` vermez, bugünkü gibi yalnız pencereyi aşağı kaydırır | `live-engine.ts` (`nearestScroller`, `visibleBand`), `use-live-writing.ts` |
| Boş "Mantığı" kutusu ve adımları bağlayan çizgi yazım oraya gelene kadar görünmez (`:has(.lw.is-in)`); kalem renkleri iki temada `.cp-solver-live` üstünde | `question-solver.css` |
| Geliştirme sunucusunda (React StrictMode) efekt iki kez koştuğu için yazım hemen tam açılır (ders de öyle); doğrulama üretim derlemesiyle (`next build` + `cortex-plus-test-guvenli`) | — |

Bekçi: `cozum-canli-kalem.test.tsx` (kelimeler, tek parça formül, sıra, "Hepsini göster"/"Tekrar oynat", yeniden çizim, hareket
azaltma, ipucu modunda açılan adım, kayan kutu), e2e `cozum-canli-kalem.spec.ts` (390 ve 1280 px sohbette fotoğraf çözümü: yazım
başlar, kalem kapsülün üstünde görünür, cevap adımlardan sonra; çözüm sayfasında "Hepsini göster").

### Sor ekranı stres testi (30 Kasım 2026) — fotoğraf akışı, yazma alanı, Soru Çöz

/ogretmen ("Sor" çubuğu) ve /soru-coz stres testi. Canlıda ölçüldü: bilgisayardan seçilen 3,8 MB fotoğraf iki ekranda da
çözülüyordu (Soru Çöz 29 sn, sohbet 14 sn, cevap doğru); bozuk olan telefondan (QR) gelen fotoğraftı. Yeniden açmayın:

| Kural | Nerede |
|---|---|
| **Telefondan (QR) gelen fotoğraf soru çözücüye gider**: önce belge sohbetine "Yüklediğim dosyayı özetle" istemiyle gidiyordu, "Soruyu çöz" seçimi hiç çıkmıyordu. İstek dosya değil `documentId` taşır; sunucu belgeyi yalnız sahibine açar (`user_id`, silinmemiş, depo yolu sahibinin klasöründe), yalnız görüntü türü, ham boy 15 MB, HEIC JPEG'e çevrilir; bulunamazsa 400 `image_missing`. Telefondan gelen PDF/Word eskisi gibi sohbete. Görsel eklenince (bilgisayar ya da telefon) "Soruyu çöz / Çözümümü kontrol et" | `solve-document-image.ts`, `api/ai/solve/route.ts`, `chat-panel.tsx` (`pendingIsImage`, `solvePhoto(source)`) |
| **Küçültme güvencesi**: tek küçültücüden sonra hâlâ 4 MB'ı aşan fotoğraf 1400 px %75, sonra 1024 px %70 denenir (`encodeImage`); hiçbiri olmazsa istek atılmaz, öğrenci "fotoğraf çok büyük" görür. Sunucunun 400'ü kendi cümlesiyle (`image_too_large`, `image_unsupported`, `image_missing`); genel 400'de eski "fotoğraf seç ya da soruyu yaz". HEIC'i çözemeyen tarayıcıda dosya olduğu gibi gider, sunucu çevirir. Sınırlar ve cümleler tek dosyada | `solve-image.ts`, `solve-client.ts` (`solveUploadFile`, `SolveImageError`) |
| **Yazılı eksik soru** ("x kaçtır?") fotoğraf uyarısı almaz: `incomplete_text`, "Sorun eksik görünüyor; bilinenleri veya denklemi biraz daha net yazar mısın?"; fotoğraf sayacına yazılmaz | `solve-run.ts` |
| **Yazma alanı menüleri** ("Yanıt modu", "Ruh hali ve ayarlar") araç kutusunun DIŞINDA, araç çubuğuna bağlı: araç kutusu yana kaydığı için (`overflow-x: auto`) içindeki menüyü kırpıyordu, iki düğme hiçbir şey açmıyor gibiydi. Esc ve dışarı dokunuş kapatır (Esc yakalama aşamasında, geniş kutuyu kapatmaz), odak düğmeye döner. Seçili yanıt modu düğmede (`aria-pressed`, ad "Yanıt modu: Öneriler"); seçili moda yeniden dokunmak kapatır. Altı aracın hepsinde Türkçe `title` ipucu | `chat-panel.tsx`, `parity-shell.css` |
| Boş ya da yalnız boşluk + Enter hiçbir şey açmaz ve göndermez (önce "Bugün ne çalışıyoruz?" açılıyordu; pencere "Başla"da duruyor). Ek gelince geniş yazma kutusu açılır (ince çubukta ek görünmeden bekliyordu) | `chat-panel.tsx` (`sendComposerNow`, `attachPending`) |
| Öğretmen v3 eylem düğmesi yalnız o anki kipin içeriğini çizer: iki içerik saydamlıkla değişirken yanıt başlayınca "Konuş" yazısı ■'nin üstünde görünüyordu | `teacher-v3-composer.tsx`, `teacher-v3.css` |
| **Yükleme penceresi**: QR yuvası her durumda 10,5 rem kare (iskelet / kod / hata), kopyala düğmesi baştan yerinde ve hazır olana kadar kapalı (pencere 186 px zıplıyordu). Açık temada panel temanın yüzeyinde (koyu panelde lacivert yazıydı). Pencere açıkken ana ekranın davet şeridi gizli (`body:has([aria-modal="true"]) .cx-growth`): aynı adlı "Bağlantıyı kopyala ×" pencerenin parçası sanılıyordu | `upload-modal.tsx`, `parity-shell.css` |
| **Soru Çöz**: görünüm ("Adım Adım Çözüm" / "Kendim Deneyeyim") gönderim formunda da seçilir ve bu tarayıcıda kalır (`cp:soru-coz:mod`, yoksa profilin anlatım tarzı). Ekrandaki çözüm sekmenin oturum deposunda (`cp:soru-coz:cozum`, 6 saat, fotoğrafın 720 px kopyası, hazırlık eşleşmeli): F5'te boyamadan önce geri gelir ve kalemle yeniden yazılmaz (`markSolutionWritten`); "Yeni Soru Yükle" siler. Çözüm gelince tanıtım başlığı ve rozetleri gizlenir (yalnız boş başlangıç ekranında) | `solve-mode-pref.ts`, `solve-session.ts`, `question-solver.tsx`, `question-solver.css` |
| Kısa "Mantığı" (≤ 140 karakter) başlığın altında düz satır; uzun olan ince sol çizgiyle; kutu ve ampul yok. Kapalı "Çöz" dolu gri ve okunur (yarı saydam değil). Rozet "Çift Kontrollü Çözüm" ("Çift AI Sağlaması Yapıldı" değil) | `question-solver.tsx`, `question-solver.css` |

Bekçi: `sor-ekrani-stres-testi.test.ts` (sınırlar, küçültme güvencesi, belge kimliğiyle istek, uç: sahiplik, HEIC, 400 cümleleri;
yazılı eksik soru), `sor-ekrani-stres-testi-ui.test.tsx` (araç ipuçları, menüler kutunun dışında, boşluk Enter, telefon fotoğrafı
çözücüye, v3 tek içerik, QR yuvası, Soru Çöz kalıcı görünüm ve F5), e2e `sor-ekrani.spec.ts` (390 ve 1280 px, iki tema).

## Hazırlık sayfası sekmeleri (29 Kasım 2026) — ilk ekran yol, analiz ve program kendi sekmesinde

Ürün sahibi: "İlk ekranda yalnız başlık, özet ve çalışma yolu; seviye kontrolü, net getirecek konular, pekiştirme
önerisi ve kişisel program sekmelere; ham kazanım kodu hiçbir yerde görünmesin". Yalnız görünüm; veritabanı, uç ve
kural değişmedi. Yeniden açmayın:

| Kural | Nerede |
|---|---|
| Hazır müfredat hazırlığında dört sekme: **Çalışma Yolu** (varsayılan), Kişisel Program, Analiz & Pekiştirme, İlerleme; belgeli hazırlıkta (harita verisi yok) eskisi gibi iki. Sekme içinden yola dönüş olayla (`requestPrepView`, `cp:prep-view`); sayfa sekmeyi yeniden çizerken sunucuya gitmez | `prep-view.ts`, `exam-prep-home.tsx` (`analysis`, `program`, `pathFooter`) |
| Hazırlık sayfası yolun üstüne blok koymaz: Ünite Seviye Kontrolü önerisi analiz sekmesinin başında, kamp teklifi yolun sonunda (`pathFooter`) | `[prepId]/page.tsx` |
| **Kazanım kodu ekranda yazılmaz** (`withoutOutcomeCode`; "KPSS.GC.TR.1.a" gibi çok parçalı kodlar da): öneri satırı, haritanın kazanım listesi, pekiştirme kutusu, ünite kontrolü sonucu. Kod yalnız `data-code`da | `path-labels.ts`, `mastery-map.tsx`, `reinforce-box.tsx`, `unit-level-check.tsx` |
| Pekiştirme önerisi: en düşük ustalık önce, ilk **5** satır (`REINFORCE_VISIBLE`), kalanı "Tüm önerileri gör (N)"; satırda tek küçük ikincil "Çalış" düğmesi (etiketi yeni pekiştirme testini adıyla söyler) | `weakSuggestions`, `MasteryAnalysis` |
| Hiç yanıt yokken boş ünite ızgarası yerine tek kart ve tek "Seviyeyi ölç": ünite kontrolü önerisi varsa onu başlatır (`autoStart`), yoksa Çalışma Yolu sekmesine döner | `MasteryAnalysis` (`analysis-empty`) |
| Kişisel Program: dört kutulu özet şeridi (toplam plan, senin zamanın, kalan hedef, ünite) + hizalı satırlar; cümle (`plan-totals`) aynen | `PersonalPlanPanel` |
| ~~Telefonda sabit "Devam et" kartının ölçülen yüksekliği kadar alt boşluk~~ **29 Kasım 2026 (P0) değişti:** kart telefonda da akışta, yolun başında; ölçülen yükseklik ve alt pay kalktı | `prep-home-cx.css` |

Bekçi: `hazirlik-sekmeler.test.tsx`, `mastery-map/*.test.tsx`; e2e `hazirlik-sekmeler.spec.ts` (390×844 ve 1280 px: sekmeler,
kodsuz metin, 5 satır sınırı, boş durum, alt boşluk, üç sekmenin ekran görüntüsü; fikstür `/e2e/hazirlik-sekmeler`, `?veri=yok`,
`?kontrol=1`), `hakimiyet.spec.ts`.

## "Eğitmene Sor" çekmecesi (29 Kasım 2026) — sabit eğitmen kartı kalktı

Ürün sahibi: "test, doğru/yanlış, kart ve pratik ekranının altındaki sabit Eğitmen kartını kaldır; İşlem Tahtası'nın
yanında 'Eğitmene Sor' düğmesi; telefonda alttan sayfa, masaüstünde sağda panel; sohbet soruya özel kalsın". İstek, ücret,
ipucu sayımı ve hızlı istekler değişmedi. Yeniden açmayın:

| Kural | Nerede |
|---|---|
| Eğitmen yalnız çekmecede (`CoachDrawer` + `ExamNodeCoach embedded`); sayfanın altında kart yok. Düğme "Eğitmene Sor" (kep simgesi, 44 px, ince çivit/mor çerçeve, ikincil): testte ve doğru/yanlışta İşlem Tahtası'nın yanında (`ScratchPad aside`), kartta, sözlüde ve eski dersde araç satırında (`SessionTools`). Bu soruda konuşma varsa düğmede nokta; ad hep "Eğitmene Sor", sohbet bilgisi açıklama (`aria-describedby`) | `coach-drawer.tsx`, `exam-node/chrome.tsx` |
| Açık/kapalı yaşam döngüsü kancasında (`coachOpen`); çizim bileşenleri durum tutmaz kuralı aynen. Eğitmen o aşamada yoksa (sonuç, süreli deneme) çekmece kapanır | `use-node-lifecycle.ts` |
| **1024 px altı alttan sayfa** (tutamak, karartma, dışarı dokunuş ve Escape kapatır, odak içeride döner, arka sayfa kaymaz, yazma alanı klavyenin üstünde: `visualViewport`); **üstü sağda yan panel** (soru solda açık ve tıklanabilir, karartma yok, Escape kapatır). İkisinde de kapanınca odak düğmeye döner | `coach-drawer.tsx`, `coach-drawer.css` |
| Çekmece kapalıyken de DOM'da (`hidden`): yazılan mesaj, bekleyen cevap ve sohbet kaybolmaz. Başlık "Eğitmen • Soru N" (kartta "Kart N"); sonraki soruda o sorunun konuşması | aynı |
| Oturumun × çıkışı yazı karakteri değil çizim, 44 px kutunun tam ortasında (`cp-session-close`) | `exam-node/chrome.tsx` |
| Doğru/yanlışın klavye ipucu ("Dokun ya da klavyede ← Doğru · → Yanlış") telefonda ve dokunmatikte gizli | `true-false-focus.css` |

Bekçi: `egitmene-sor.test.tsx`, `exam-node-hints.test.tsx`; e2e `egitmene-sor.spec.ts` (390×844 dokunmatik ve 1280 px: düğme yeri,
açma/kapama, sohbetin kalması, sonraki soru, ortalı ×, D/Y ipucu, kapalı ve açık ekran görüntüleri; fikstür `/e2e/egitmene-sor`,
`?tur=dy`).

## Sadeleştirme (29 Kasım 2026) — ekranda tek baskın eylem, yardımcı araçlar tek menüde

Ürün sahibinin canlı kullanıcı testinden: "Duolingo/Apple sadeliğinde; özellik silme, yalnız grupla; çıplak simge yok".
Yalnız görünüm ve sıra; istek, ücret, kural ve veritabanı değişmedi. Yeniden açmayın:

| Kural | Nerede |
|---|---|
| **Hazırlık sayfasında tek ilerleme** ("Tamamlama %X · N ders tamamlandı", bir çubuk); "Hazırlık" ile "Tamamlama" yan yana iki yüzde yok. Başarı yüzdesi İlerleme sekmesinde | `exam-prep-home.tsx` (`cp-prep-progress`) |
| **Üst çubukta tek düğme: "Araçlar"** (etiketli, simge + yazı). Pencerede iki grup: "Çalışma araçları" (Ders oluştur, öğretmene sor, Soru çöz, Düello, İkiz Sınav, 1 Dk Çizimli Video Özeti, Sınav Radyosu, yeniden çalış bağlantıları, Sınıfla Paylaş, okul paylaşımı) ve "Hazırlık" (kaynaklar, konu, sınav sabahı kâğıdı, ayarlar, sil). Kahraman alanındaki eylem düğmeleri, ikiz sınav kartı, radyo girişi, yeniden çalış kartı ve yolun altındaki paylaşım araçları buraya taşındı; hiçbiri silinmedi. Pencere alt menünün üstünde (`z-index: 90`) | `exam-prep-home.tsx`, `prep-view.ts` (`PREP_TOOLS_LABEL`), `prep-home-cx.css` |
| Sınav Radyosu girişsiz de çalışır (`hideEntry`, `open`, `onOpenChange`); kapanınca odak "Araçlar"a döner. Sınıfla Paylaş menü satırı biçiminde de çizilir (`variant="row"`) | `prep-radio.tsx`, `class-share-button.tsx` |
| **Sıradaki kartı:** masaüstünde (≥768 px) akışta, yolun en başında (`order: -1`, `position: static`) — bölüm başlıklarının ("Aralıklı Tekrar ve Kontrol" dahil) üstüne binmez; telefonda da (29 Kasım 2026 P0, aşağıdaki bölüm) akışta, sekmelerin hemen altında. Tek ana düğme "Devam et"; ikinci düğme "Diğer" yazılı (`NEXT_MORE_LABEL` "Diğer seçenekler"), seçimler açılır liste. Üst çubuk her sayfada aynı (`kabuk.spec`): "Başla" cam ikincil düğme olarak durur | aynı |
| **Yolda her adımın adı görünür:** bitmemiş ve sırası gelmemiş düğümün altında Türkçe başlık (`path-node-title`; seviye tespitinde "Seviye tespiti", Plus adımında "· Plus"). Bitmiş adım ve şu anki adım başlıksız (kart zaten söylüyor) | `exam-prep-home.tsx` |
| **Ders bitiş kartı 1 + 2:** tek ana düğme "Sıradaki adıma geç" (yeniden çalış bağlantısı ya da kazanç kartı varsa onlar), ikincil "Dersi tekrarla" ve "Diğer seçenekler" açılır listesi (`<details>`: Sınavla bitir, Farklı anlat, Eğitmeninden geri bildirim, Şimdi dinle, yeni deste, Arkadaşına meydan oku). Çizim bileşeni durum tutmaz kuralı için yerli `<details>` | `exam-node/result.tsx`, `session-simplify.css` |
| **Kurulum 4/10: aynı anda tek ekleme paneli** (`importPanel`: telefon / yapıştır / bağlantı / müfredat; birini açmak öbürünü kapatır). Panel açıkken "Devam et" yapışkan değil (`data-panel-open` → `position: static`): "Belge olarak ekle"nin üstüne binmez. "Materyalin hazır." bildirim balonu değil, adımın içinde 6 sn duran satır (`MATERIAL_READY`): üst menüyü örtmez | `exam-create-wizard.tsx`, `exam-create-wizard.css` |
| **Kurulum 9/10: tek konuda odak adımı yok** (`focusStepNeeded`: konu sayısı > 1). Konulardan doğrudan plana; plandan geri konulara; taslak odak adımında açılsa da plana geçer. Eşit odak seçiliyken hiçbir konu işaretli görünmez | `exam-wizard-copy.ts`, `exam-create-wizard.tsx` |
| **Kurulum 10/10: tek tıkla yola.** Başarıda yalnız `router.push` (ardından `refresh` yok); düğme sayfa değişene kadar "Kuruluyor…" ve kapalı (ikinci tıklama ikinci hazırlığı kurmaz); 4 sn'de yol açılmadıysa tam sayfa geçişi (`START_NAVIGATION_FALLBACK_MS`) | `exam-create-wizard.tsx` (`startPlan`) |
| **Ders:** "Harika! Devam et" çubuğu "Farklı anlat"ın üstüne binmez (çubuk ondan sonra gelir, kaydırma hedefi `.als-reexplain`); bekleme noktaları ile "Okuduklarımla bitir" alt alta, düğme 44 px | `exam-lesson-steps.tsx`, `exam-lesson-steps.css` |
| **Test:** "Kontrol et" "İki Şık Arasında Kaldım"ın üstüne binmez (çip ile eylem çubuğu arasında pay); "Devam et" ile yeni soruya geçince sayfa en üste (`scrollToQuestionTop`, `behavior: "auto"` — yumuşak kaydırma yarıda kesiliyordu) | `exam-node/quiz.tsx`, `session-simplify.css` |

Fikstürler: `/e2e/sadelestirme?ekran=bitis|ders`, `/e2e/sihirbaz?adim=…&konu=N`. Bekçi: `sadelestirme.test.tsx`; e2e `sadelestirme.spec.ts`
(390×844 dokunmatik ve 1280 px: 9/10 atlama, tek açık panel, tek tıkla yol, tek "Araçlar" ve tek ana düğme, sıradaki kartı ile bölüm
başlıkları kesişmez, adım adları, bitiş kartı 1+2, ders ve test çakışmaları, soru geçişinde `scrollY` 0; ekran görüntüleri).

## P0 canlı test düzeltmeleri (29 Kasım 2026) — yüzdeler, ders sayacı, tekrar sayacı, ham HTML, konu çıkarımı

Ürün sahibinin canlı uçtan uca testinden. Hepsi ders bağımsız; senaryonun kelimesi kodda yok. Yeniden açmayın:

| Kusur | Kök neden | Kural | Nerede |
|---|---|---|---|
| 8 adımlık ünitede 1. adım bitince "Hazırlık" %0 → %99; bitiş kartında "+%100 kazandın · Konu hâkimiyeti %100" | Konu yüzdesi yalnız doğruluktu: 3 cevap ölçüm eşiğiydi, 3/3 = %100; tek konulu hazırlığın ortalaması %100 → 99 tavanı | **İki katmanlı formül (ürün sahibinin kararı):** **Konu Hâkimiyeti** = (konuda biten adım / konudaki erişilebilir adım) × ipucusuz doğruluk (`policy.pct`). 8 adımlık konunun 1. adımında 3/3 doğru %13; bütün adımlar yüksek doğrulukla bitmeden %100 olmaz; soru taşımayan adım (okuma, dinleme) kapsamı artırır, doğruluğu değiştirmez. Konunun adımı yolda o konunun kartında sayılan adımdır (`path-sections.ts` ile aynı kural): hazırlık geneli final adımları, tarihli tekrar / ara kontrol ve "Hazırsın" sayılmaz; ücretsiz hesapta açılamayan Plus adımı (bitmemişse) erişilebilir değil; düğüm konuya kimlikle (konu ya da belge konu düğümü), yoksa adla. Adım sayısı her bitişte kararın yanına yazılır (`policy.steps`, göç yok); yolu okuyan sayfa taze sayıyı verir (`withStepCoverage`). Adımı bilinmeyen eski kayıtta yedek: doğruluk × kanıt payı (ipucusuz cevap / 10). **Genel Hazırlık** = konu hâkimiyetlerinin toplamı / konu sayısı (çalışılmamış ve ölçülmemiş konu 0): 20 konudan 1. konu %60 iken %3, %100 iken %5. "Öğrendin" Faz 4 kanıt şartları + ekrandaki hâkimiyet hedefte; Gelişiyor / Zayıf doğruluktan; zayıf konu seçimi doğruluğa bakar (`topicAccuracyPercent`). Kayıtlı göstergede formül sürümü (`MASTERY_FORMULA_VERSION`): "başarılı adım yüzdeyi düşürmez" tutması yalnız aynı formülle yazılmış kayda uygulanır (eski %99 yeni %13'ü ezmez) | `mastery-policy.ts` (`policyDisplayPct`, `stepCoverage`), `topic-step-coverage.ts` (`topicStepCounts`), `learning-tracking.ts` (`topicCoverage`, `withStepCoverage`, `holdTrackingOnSuccess`), `learning-tracking-persist.ts`, `prep-insights-load.ts`, `prep-wide-target.ts` |
| "Tamamlama" 8 adımda %6, %13 | Payda yolun bütün bölümleri (ünite + aralıklı tekrar + sınav finali = 16); ekranda yalnız açık bölüm görünüyordu | Yüzdenin yanında iki sayı: "1 / 16 adım". Ücretsiz hesapta açılamayan Plus adımı (bitmemişse) paydaya girmez (`pathCompletion(nodes, skipKinds)`) | `prep-metrics.ts`, `prep-progress-view.ts`, `exam-prep-home.tsx` |
| 3/3 doğru derste "DOĞRU CEVAPLAR 3/6 · %50 · 3 soru ilk denemede yanlıştı" | Sunucu puanı kayıttaki dersin bütün soru ekranlarından sayıyordu; cevaplanmamış (hiç gösterilmemiş) soru yanlış sayılıyordu. Yazım bitip ekler sürerken 120 sn'de "takıldı" sayılan ders istemcide 5 ekranda kesiliyor, yazım sonra soru taşıyan ek ekranlarla tam dersi kayda yazıyordu | Puan yalnız cevaplanan sorulardan (öğrenci gördüğü soruyu cevaplamadan geçemez); hiç soru gösterilmeden biten ders ölçümsüz (1/1; **3 Aralık 2026'dan beri 0/0, "Mimari kalite ve bütünlük"**). Ana yazım bittikten sonra (`writingDone`) takılma sınırı 330 sn | `lesson-play.ts` (`scoreLessonFromAnswers`), `lesson-build.ts` (`BUILD_STALE_AFTER_WRITING_MS`) |
| 2. adım bitince "1 bitmiş adımı yeniden çöz" güncellenmiyor | (1) Soru-Cevap Turu (`qa`, kayıtlı çoktan seçmeli test) yeniden çözülebilir türlerde yoktu; (2) telefonun geri hareketi sayfayı istemci önbelleğinden eski verisiyle getiriyordu | `qa` `FREE_RESTUDY_KINDS`'te (sözlü değil: hakem modeli ister). Sayfa sunucu çiziminin kimliğini taşır (`renderId`); aynı kimlik ikinci kez takılırsa `router.refresh()` (`useFreshOnRestore`) | `free-restudy.ts`, `exam-prep-home.tsx`, `[prepId]/page.tsx` |
| Ders metninde düz yazı `<span …>…</span>` | Model anlatıma HTML yazdı; React kaçışla bastı | Öğrenci metninin tek süzgeci (`studentOutputText`) önce bilinen biçim etiketlerini söker (içerik kalır; `<br>` ve blok kapanışı satır sonu; `&amp;` gibi varlıklar çözülür). Matematik bozulmaz ("x<5", "a < b", "2<x<7", "a<b>c"); `$…$` ve kod atlanır; tek harfli etiket yalnız kapanışı da varsa; HTML'yi anlatan metin dokunulmaz | `src/lib/text/html-tags.ts`, `student-output-firewall.ts` |
| 5 bölümlü uzun not (yapıştırılan metin ya da PDF) → yalnız 1. bölümden tek konu | (1) Kayıt her sayfayı tek konuya verir; aynı sayfadaki kardeş bölüm, ortak kelimeli başlık kalan konuyu da "anıyor" diye kopya sayılıp düşüyordu; (2) Markdown `#` başlıkları iskeletten önce siliniyordu; "Bölüm 2: …", "ÜNİTE III – …", "1.X" başlık sayılmıyordu; (3) uzun notta iki soru cümlesi ya da dağınık "A. …" başlıkları bütün sayfayı soru sayfası yapıyor, ilk sorudan sonraki başlıklar atılıyordu; (4) yapıştırılan metin tek sayfa sayılıyor, bant 1–3 üniteye iniyordu; (5) model istemi "sayfa aralıkları ayrıktır" diyordu | (1) Başlığa kalan konu en az bu konu kadar iyi uymalı (`headingMatchScore`); (2) sayfa metni okunurken `## X` → `**X**` (`markdownHeadingsToBold`); iskelet "Bölüm/Ünite/Kısım/Konu/Chapter N: X" ve "1.X" satırlarını numaralı başlığa çevirir (`normalizeSectionHeadings`, Türkçe büyük İ/I güvenli); (3) soru sayfası kararı oranlı: şıklar art arda ve sayfanın ≥%20'si, soru kökleri ≥ satırların 1/6'sı; (4) metin ve Word belgesinin sayfası metin hacmiyle (`TEXT_PAGE_EQUIVALENT_CHARS` 2.500); (5) aynı sayfada birden çok bölüm başlığı varsa istem sayfa paylaşımına izin verir | `shared-page-sections.ts`, `outline-skeleton.ts`, `outline-clean.ts`, `pdf-learning-v2.ts`, `topic-consolidation.ts` |
| Mobilde "Sıradaki adım / Devam et" kartı alt menünün üstünde ikinci sabit katman | — | Kart her genişlikte akışta, yolun başında ("Çalışma Yolu / İlerleme" sekmelerinin hemen altında); ölçülen yükseklik ve alt pay kalktı; "Diğer" listesi kartın altına açılır. Uygulama kurulum kartı yalnız sabit parçaların üstüne yerleşir | `prep-home-cx.css`, `exam-prep-home.tsx`, `install-app-card.tsx` |
| "Araçlar" başlığı içeride; İkiz Sınav ve Sınıfla Paylaş satırlarında simge + emoji | Ana menüde boş yer tutucu başlığı itiyordu | Başlık kartla aynı sol kenarda (`cp-prep-sheet-bar[data-pane="menu"]`); her satırda tek SVG simge, emoji yok (`TWIN_EXAM_PLAIN_LABEL`, `CLASS_SHARE_PLAIN_LABEL`; emojili adlar başka yerlerde aynen) | `exam-prep-home.tsx`, `class-share-button.tsx` |

Bekçi: `p0-sayac-konu.test.tsx` (adım kapsamı × doğruluk, 20 konulu hazırlık ortalaması, formül sürümü, Tamamlama paydası, ders sayacı, takılma sınırı, `qa` ve önbellek yenilemesi,
HTML süzgeci, beş bölümlü not), güncellenen: `v6-mechanical-defects`, `paket-i-olcu`, `paket-c-olcme-ders`, `node-route-contract` (yalnız
`document_topic_node_id` sütunu), `sadelestirme`, `hazirlik-sekmeler`; e2e `sadelestirme.spec.ts`, `hazirlik-sayfasi.spec.ts`,
`hazirlik-sekmeler.spec.ts`, `uygulama-kur.spec.ts`.

## Canlı denetim PR A (29 Kasım 2026) — bölüm kapsamı, kaynak dilimi, deneme sonrası yüzde, D/Y, Son Kontrol, serbest tekrar, profil

6 bölümlü bir notla 0'dan "Hazırsın"a uçtan uca canlı denetimin bulguları. Hepsi ders bağımsız; senaryonun kelimesi kodda
yok. Bazı kararlar eski kuralları **bilerek** değiştirir; geri almayın:

| Kusur | Kök neden | Kural | Nerede |
|---|---|---|---|
| 6 "Bölüm N:" başlıklı yapıştırılan not sihirbazda tek konu | Konu haritası altı konuyu tek ünitenin altına koydu; tek sayfalık belgenin bandı (1–3) altı üniteyi tavana sıkıştırırdı; kapsam ölçüsü yalnız konulara bakıyordu; "## Bölüm N" okunurken "**Bölüm N: X**" oluyor, bölüm satırı sayılmıyordu | **Açık ana bölüm** = dosyanın en üst düzeyinde ardışık numaralı kardeş bölüm (`explicitMainSections`; sunuda yalnız başlık taşıyan "Bölüm N" slaytı bir sonrakine kadar olan slaytları kapsar). Konular bölümüne bağlanır (`leafSectionKeys`, ad önce, yoksa sayfa); en az 3 bölüm varsa her bölüm ayrı ünite: bölümleri aşan model ünitesi bölünür, ayrı bölümler birleşmez (aynı tema, numaralı parça, mikro, tavan), bant bölüm sayısına genişler (en çok 15). Bölüm tespiti başlık slaytını da okur (ders sayfası sayılmasa da). Başlık satırındaki `#` ve `**` sarmalı çıkarılır | `topic-sections.ts`, `topic-consolidation.ts` (`SECTION_UNIT_MIN`), `section-headings.ts`, `intake-outline.ts` |
| Son bölümün dersi/testi/D-Y/kartı notun başından yazılıyordu | (1) "Bölüm 6: <ad>" düz satırı ders başlık tanıyıcısında başlık değildi: konu daraltması hiç çalışmıyordu ("## Bölüm 6" ya da "6. …" yazılınca çalışıyordu); (2) Doğru/Yanlış ve kartlar hiç daraltmıyordu; (3) geniş kaynak aralığında çekirdek pencere aralığın başından (ilk 6 sayfa) seçiliyordu; (4) sayfa temizliği sonu kesik çıktıyı (ham metnin %60'ı) kabul ediyordu | `headingOfLine` bölüm satırını tanır (`normalizeSectionHeadings`, iskeletle aynı ölçü). Ders, konu testi, podcast, D/Y ve kartlar aynı pencereden: konunun kendi başlığının geçtiği ilk sayfadan (`topicCorePages` / `topicPageWindow`; ≤6 sayfada sorgu yok, sonuç eskisiyle aynı). D/Y ve kartlar da `narrowPagesToTopic`'ten geçer. Bölüm sayfanın ortasında başlıyorsa kendi başlığından önceki metin önceki bölümündür. Temizlik ham metnin son içerik satırını aynı sırayla (%80) ve bölüm başlıklarını korumazsa reddedilir (ham metin kalır) | `lesson-backbone.ts`, `topic-section.ts`, `node/teacher-pages.ts`, `clean-text.ts` (`keepsTail`, `keepsSectionHeadings`) |
| Konu haritası girişinde kırpma | **Yok** (doğrulandı): tek çağrı 2,5 milyon karaktere kadar bütün metin; 100+ sayfada sayfa dizini; Word ~2.200 karakterlik sayfalara, sunu slayt başına bölünür; sayfa metni 200 bin karakterde. Yapıştırılan metin tek sayfadır (sayfa ücreti değişmesin diye bölünmedi): kapsam bölüm başlıklarıyla korunur | — |
| 92/100 yazılı denemeden sonra Konu Hâkimiyeti 98 → 69, Genel Hazırlık 85 → 69 | Notlanan deneme takvimi zorla yeniden kuruyor; araya giren uyarlamalı odaklı pratik düğüm sırasını kaydırdığı için bitmiş adımlar sıra eşleşmesini (gün + sıra + tür) tutturamıyor, "kalan iş" sayılıp yeni adım olarak geri geliyordu; sonradan eklenen telafi adımı bitmeden konunun paydasına giriyordu | Bitmiş düğüm **kimliğiyle** de tanınır (`nodeSessionIdentity` = konu + rol + tür + ders parçası + test varyantı, tarihli adımda gün); uyarlamalı ya da öğrencinin eklediği düğüm takvim oturumu sayılmaz. Sonradan eklenen adım (`adaptive`, `studentPicked`) **yalnız bitince** sayılır (`isBonusStep`): eklenmesi yüzdeyi düşürmez, bitirilmesi yükseltir. Aynı anda yazılan deneme kanıtı soru sırasıyla okunur (`question_index`), "son 5 cevap" penceresi rastgele değil | `exam-schedule-v2.ts` (`sessionIdentityKey`), `exam-prep-reschedule-apply.ts`, `topic-step-coverage.ts`, `learning-tracking-persist.ts` |
| D/Y'de "✏️ Doğrusu:" iki kez | Yazar açıklamayı "✏️ Doğrusu:" ile başlatıyor; model kalemi FE0F'siz, kalın ("**Doğrusu:**") ya da "Doğrusu şu:" yazınca giriş tanınmıyor, kod önüne bir tane daha koyuyordu | Modelin her "Doğrusu" girişi (cümle başında) tanınır; tek giriş kalır, eski çift kayıt ekranda teklenir; idempotent | `true-false-quality.ts` (`CORRECTION_LEAD`) |
| D/Y öğretmiyordu | Tablo satırları kopya önerme, başa yığılma, iki sözcüğün yerini değiştirip "Yanlış", açıklama önermeyi tekrarlıyor | `TRUE_FALSE_QUALITY_RULE` yazar ve denetçide aynen (kalıp en çok 2 önermede, başı-ortası-sonu dengeli, ucuz ters çevirme yok, açıklama 1 cümlelik "neden"). Kod reddeder: aynı sözcüklerin yalnız sırası değişmiş yanlış önerme (`wordOrderSwap`), döngüsel açıklama (`tautologicalExplanation`), üçüncü aynı kalıp (`sameStatementFrame`, `TF_MAX_SAME_FRAME`) | `teacher-practice.ts`, `true-false-quality.ts` |
| Konu testi düz tanım, kart çıplak sonuç | — | Konu testinde 5 sorudan en az 2'si (tercihen 3'ü) mini uygulama / koşul analizi / karşılaştırma (`TOPIC_TEST_RULE` DÜZEY; yalnız kaynaktan). Sayısal/kurallı kartın arka yüzü 1 satırlık formül ya da neden (+ kritik istisna) (`CARD_REASON_RULE`, yazar, düzeltici, denetçi H) | `teacher-quiz.ts`, `teacher-cards.ts` |
| Son Kontrol tek soru | Konu başına bir soru kuralı: tek konulu hazırlıkta 1 soru | Set en az `FINAL_CHECK_MIN` (5): konular sırayla ikinci, üçüncü soruyu alır, havuz yetmezse eksik kadar üretilir (`finalCheckPerTopic`). Dolum her konu en az bir soru aldıysa tamamdır (önce bir sorunun eksikliği bütün üretimi düşürüp iade ediyordu) | `final-block.ts`, `exam-local-session.ts`, `prep-topic-fill.ts` |
| Derste "4n+2" → "4%"; "kaynakta … belirtilmemiştir" | Kodun 43 gösterim/temizlik işlevinin hiçbiri "%" üretmiyor (tek tek denendi): bozulma modelden. İç yorum cümlesine süzgeç yoktu | `SOURCE_NUMBER_PRIORITY` (yazar + denetçi): kaynaktaki cebirsel ifade harfi sayıya ya da '%'ye çevrilmeden aynen. Yayımdan önce modelsiz son kapı: derste "N%"/"%N" var, kaynakta N için yüzde yok, kaynakta N ile başlayan tek cebirsel ifade var → kaynağın yazımı (`restoreSourceExpressionsDeep`; her yayın ve kapanış). Süzgeç üçüncü kişili "kaynakta / metinde … belirtilmemiş/yer almıyor" cümlesini siler (öğrenciye dönük "belgende/notunda geçmiyor" etiketine dokunmaz); `STUDENT_LEAK_BAN` ve kart kuralı aynı yasağı söyler | `source-expression-guard.ts`, `teacher-lesson-run.ts`, `student-output-firewall.ts` (`SOURCE_ABSENCE_SENTENCE`) |
| Serbest tekrarda F5 → "Kontrol ediliyor…" + "Devam et" | Tarayıcı taslağı kilidi getiriyor ama kontrol isteği sunucuya ulaşmadan kesildiği için sunucuda kilit yok; sunucu yalnız kendi kilitlediği sorunun anahtarını veriyor | Açılışta anahtarı gelmeyen kilitli soru taslaktaki aynı cevapla sunucuda kilitlenir ve anahtar gelir; kilitlenemezse soru yeniden cevaplanabilir olur | `use-node-lifecycle.ts` (`revealCheckedAnswers`, `unlockQuestion`) |
| Serbest tekrar başarıyı düşürüyordu; sonuç kartı yanlış söz veriyordu | Tekrar normal bitiş gibi yazılıyordu (yanlış kanıt, yol uyarlaması, yeni yanılgı); adımın ve denemenin puanı son bitişten | Tekrar (`payload.reviewed`) başarıyı **yalnız yükseltir**: yol değişmez, yeni yanılgı açılmaz, kanıt ve kazanım kanıtına yalnız doğrular; yanlışlar Yanlışlar Defteri'ne ve günü gelen tekrara yine düşer. Adım ve deneme puanı en yüksek bitişten (`bestAttemptPct`). Eski "skor tamamlamadan ve hazırlık tahmininden ayrıdır" cümlesi kalktı; yalnız tekrarda `RESTUDY_RESULT_NOTE` | `node/complete.ts`, `learning-tracking-persist.ts`, `best-attempt.ts`, `[prepId]/page.tsx`, `exam-node/result.tsx`, `free-restudy.ts` |
| Profil panelinde "MEVCUT SERİ: —", "YILDIZLAR: —" | Canlıda uç doğru cevap veriyor (ölçüldü); panel tek deneme düşünce hiç yeniden denemiyor, "—" kalıyordu; seri de üst çubuktan ayrı (dondurmasız) hesaplanıyordu | Panel ve /profil seriyi kabuğun canlı sayısından gösterir (üst çubukla aynı); düşen istek 0,8 ve 2 sn sonra yeniden denenir; uç profil okuması düşse de yıldızları döndürür | `profile-identity.tsx` (`PROFILE_PANEL_RETRY_MS`), `sor-shell.tsx`, `profil/page.tsx`, `api/student/profile-panel` |

Bekçi: `acik-bolum-uniteleri.test.ts`, `bolum-kapsami-kaynak-dilimi.test.ts` (30 sayfa PDF, sunu, Word, yapıştırılan not, temizlik kırpması),
`deneme-sonrasi-hakimiyet.test.ts`, `dogru-yanlis-kalite-29-kasim.test.ts`, `icerik-kalite-29-kasim.test.ts`, `serbest-tekrar-29-kasim.test.tsx`;
güncellenen: `p0-sayac-konu` (bitmemiş uyarlamalı adım paydada yok), `p1-final` (en az 5 soru), `teacher-practice` (ayrı kalıplar),
`node-route-contract` (kanıt okumasında `question_index` sırası).

## Son cila PR B (29 Kasım 2026) — "Hazırsın" ekranı, sınav sabahı kâğıdı, üç arayüz pürüzü

PR A'nın ardından ürün sahibinin aynı canlı denetiminden kalan görsel ve metin pürüzleri. Model çağrısı, veritabanı ve
istem değişikliği yok. Yeniden açmayın:

| Kusur | Kural | Nerede |
|---|---|---|
| "Hazırsın" ekranında "Yazılı denemede %92 aldın; hedefin %75." ile "Yazılı deneme skoru %92. Hedef %75." alt alta | Giriş cümlesi deneme puanını söylüyorsa (`leadHasMock`) deneme satırı çizilmez | `readiness-screen.ts`, `exam-readiness-screen.tsx` |
| Konu listesi iki kez (üstte çip haritası, altta gruplar) | Konular yalnız gruplarda, satır başına rozetiyle; çip haritası kalktı | `exam-readiness-screen.tsx` |
| Altta yarışan düğmeler (öneriler + çubuk + soluk "Adımı tamamla") | #751 standardı: tek ana düğme "Devam et" (adımı bitirir; bağlantı yoksa ilk öneri, ör. "Çalışma yoluna dön"), en çok 2 sakin ikincil (`REPORT_SECONDARY_MAX`), kalanı yerleşik `<details>` "Diğer seçenekler"; hiçbir seçenek silinmez. Ana düğme `--c-action`, ikinciller `--cx-bg-2` (koyu temada beyaz düğme ana düğmeden parlaktı) | `reportActionPlan`, `report-card.css` |
| Koyu temada "Öğrendin · %100" rozeti ≈ 2:1 okunuyordu | Genel `.cp-readiness li span` kuralı soluk rengi açık rozet zeminine basıyordu; rozet metni kendi tonunda | `report-card.css` |
| Sınav sabahı kâğıdı yalnız işlenen konulardan derlendiğini söylemiyordu | Başlığın altında "X / Y konudan derlendi · Diğer konuları işledikçe özetin otomatik genişler" (planlı konulardan satırı girenler; tamsa yalnız sayı) | `cramCoverageLine`, `CramSheet.coverage` |
| Tek formül kartı ve tek konu bölümü yarım genişlikte (boş sağ sütun) | Formül ızgarası `auto-fit`; tek bölümde sütun 1 (koyu görünüm, A4 ve baskı) | `cram-sheet.css` |
| Formül özetteki formül konu bölümünde ikinci kez | "Tümü" görünümünde özette duran formül bölümden düşer, boşalan bölüm çizilmez | `cram-sheet-view.tsx` |
| Tuzak satırı "Sık yapılan hata: Sakın: Öğrenci … düşünür" (çift ön ek, üçüncü şahıs) | Tek ön ek, ikinci şahıs: inanç fiili "Sakın … sanma", bilinen hata fiili olumsuz emir ("karıştırma", "unutma"), tanınmayan biçim tırnak içinde aynen; kod bilgi yazmaz, yalnız çerçeveyi değiştirir. Sınav tuzağı kartı da aynı işlevden | `cramTrapLine` |
| QR notu "sesli podcastini ve 1 dk çizimli videosunu … ücretsiz" diyordu (bağlantı yalnız hazırlığın kopyasını açar; podcast ve video Plus'ta) | "Bu özetin interaktif testlerini ve çalışma yolunu telefonunda açmak için QR kodu okut." | `CRAM_QR_NOTE` |
| Araçlar kartında "0 / 1 konu" | "0 / 1 konu tamamlandı" | `exam-prep-home.tsx` |
| Kurulum 4/10: yukarı kaydırırken kartın üst kenarı yüzen "Devam et"in halkasında yarım kesik görünüyordu | Yapışkan düğmenin arkasında sayfa renginde opak taban (`--apw-dock`, gölge yayılımı), sayfanın yan boşluğuna kadar kırpılır (`clip-path`, yatay kayma yok); içerik düz bir çizgiyle girer | `exam-create-wizard.css` |
| Canlı Defter: "1× / Hepsini göster / Gece-Defter" şeridi üst ilerleme çubuğuna değiyor, kaydırınca yarı saydam çubuğun içinden görünüyordu | Çubuk opak (`--cp-bg`; Defter'de kâğıt rengi), altında 0,75 rem yumuşak geçiş, ilk satırla arasında en az 8 px; şeridin `scroll-margin-top` payı | `live-notebook.css` |

Fikstürler: `/e2e/hazirsin` (gerçek ekran derleyicisi, altı öğrenilmiş bölüm, deneme %92), `/e2e/sinav-sabahi?tek=1` (altı konudan
biri işlenmiş), `/e2e/sihirbaz?adim=material&belge=1`. Bekçi: `cila-pr-b.test.tsx`, e2e `cila-pr-b.spec.ts` (390×844 dokunmatik ve
1280 px; düğmenin üstündeki şerit piksel piksel sayfa renginde, çubuk opak ve kaydırınca şeridin üstünde); güncellenen:
`faz4-ucretli-gorunum` (çip haritası yok), `paket-j3-sabah-paylas` (tuzak satırı), `exam-wizard-post-pdf` ("konu tamamlandı"),
`misafir-turu` (formüller özette).

## Özel Ders Hocası Yükseltmesi (29 Kasım 2026) — canlı hoca sesi, ritim, karma belge sırası, kaynak notu

Ürün sahibi: "kuru ansiklopedi/özet dili değil; karışık PDF, slayt ve el yazısını mantıklı öğrenme sırasına dizen, somut
örnekli, sıcak ama net bir hoca sesi". Kaynağa sadakat, Canlı Defter ve iki katmanlı yüzde hesabı aynen. Model çağrısı
sayısı değişmedi (koçluk yazım anında yazılır, kaynak önizlemesi öğrencinin kendi dosyası). Yeniden açmayın:

| Konu | Kural | Nerede |
|---|---|---|
| Canlı hoca sesi | Ölçütün 11. maddesi: doğrudan "sen"; '…mektedir / …maktadır', 'gözlenir', 'değerlendirilir', 'belirtilir', 'ifade edilir', 'söz konusudur', 'dikkat edilmelidir' yok; yapmacık genç dili, emoji, abartılı övgü, kendinden ya da yapay zekâdan söz yok. Tanım kalıbı ("X'e Y denir") serbest. Yazar, denetçi (J, 'medium') ve düzeltici aynı metni okur; adımı "Farklı anlat" ve test içi eğitmen kısa hâlini (`TUTOR_VOICE_LINE`) | `teaching-rubric.ts`, `step-reexplain.ts`, `coach-sources.ts` |
| Özel ders ritmi | `TUTOR_RHYTHM_RULE` (yazar + denetçi aynen): (a) dersin en soyut bir-iki kavramı "Şöyle düşün:" ile 2-3 cümlelik somut çapayla açılır (yeni bilgi yok, örneğin sınıflandırması kuralı); (b) tahtada çözümlü örnek: `example.steps` ile aynı sırada `reasons` (her adımın "neden"i); kaynakta değer yoksa yalnız kuralı göstermeye yarayan girdi değeri seçilebilir, sonuç kaynağın kuralından çıkar, yeni kural/eşik/sabit yok (denetçi A); (c) `exam_trap_card` hocanın fısıldadığı uyarı (`tell` "sen"e konuşur). Ekran: adımın altında "Neden?" satırı, tuzak kartı "Sınav tuzağı · Çoğu kişi burada düşer" (erişilebilir ad "Sınav tuzağı") | `teaching-rubric.ts`, `teacher-lesson.ts` (şema `reasons`), `teaching-standards.ts` (`lessonExampleSchema.reasons`), `exam-lesson-steps.tsx` (`ExampleBlock`), `lesson-visual-cards.tsx` |
| Yanlış şıkta koçluk | `WRONG_OPTION_COACHING_RULE`: yanlış şıkkın `optionWhy`'ı o şıkkı seçen öğrenciye 1-2 cümlelik koçluk (neden mantıklı göründüğü + ayıran fark), her şıkta aynı kalıp değil, suçlama yok; doğru/yanlışta `explanation` yanlış cevaplayana da okunur. Ders yazarı/denetçisi ve test yazarı okur; test denetçisinde 'low' (tur açmaz). Ekran: seçilen yanlış şıkkın satırı açıklamanın başında "Senin seçimin · B" (ders ve test); test listesinde ikinci kez yazılmaz. Ders `optionWhy` sınırı 200 → 400 karakter (testle aynı; tek uzun satır bütün diziyi düşürüyordu) | `teaching-rubric.ts`, `teacher-quiz.ts`, `exam-quiz-play.tsx`, `tutor-rhythm.ts` (`wrongPickCoaching`), `lesson-play.ts` |
| Ölçü | `lessonRhythm` (çapa, tahta örneği, gerekçeli adım, tuzak, koçluk, soğuk ve argo cümle sayısı) ders bitince `teacher_lesson_rhythm` günlüğüne; metne dokunmaz | `tutor-rhythm.ts`, `teacher-lesson-run.ts` |
| Karma belge sırası | Çok belgeli kursta / fotoğraf setinde basamağı yazılmamış ünite 2 sayılır (`DEFAULT_UNIT_STAGE`, haritanın "emin değilsen 2"si). **Faz 10'un "basamağı eksik ünite varsa sıra kalır" kuralı bilerek değişti**; hiçbir ünite basamak taşımıyorsa (eski harita) sıra yine kalır. Ardından önkoşul: bir ünitenin konusu başka ünitedeki konuyu önkoşul sayıyorsa o ünite önce (`orderByPrerequisites`, kararlı topolojik sıra, döngüde mevcut sıra). Aynı konu PDF + slayt + fotoğrafta tek ünite olur ve bütün kaynakları bağlanır (var olan birleştirme, testle kanıtlı) | `topic-consolidation.ts`, `intake-outline.ts` (`prerequisites`) |
| Notta işaretli yerler | Yıldız simgesi, "!!", satır başındaki "Önemli: / Dikkat: / Unutma: / Akılda tut:", büyük harfle "ÖNEMLİ!/DİKKAT:", "sınavda çıkar / sorulur" kalıbı (modelsiz; "dikkat eksikliği", "önemli bir rol", büyük harfli bölüm başlığı sayılmaz). Satır işaretsiz alınır; işaret tek başınaysa bilgi sonraki satırdan; en çok 6. Yazar `exam_trap_card` ya da "Sınav ipucu" notuna öncelikle taşır; denetçi aynı listeyle eksik satırı 'medium', yanlış aktarımı 'high' yazar. Belgesiz derste yok | `note-emphasis.ts`, `teacher-lesson.ts` (`teacherUserPrompt`, `verifyPartUserPrompt`) |
| "Kaynak notu gör" | Ders araç satırında sade ikincil düğme; konunun bütün kaynak sayfaları (`SourceDocRef.pageList`: kendi sayfaları, sonra yardımcı; belge başına 12, toplam `SOURCE_NOTE_TARGETS_MAX` 12). Pencere gövdeye taşınır (portal: sabit "Devam et" çubuğunun altında kalıyordu), telefonda alttan sayfa, masaüstünde ortada, kısa büyüme (hareket azaltmada yok); birden çok sayfada sayfa düğmeleri; Esc kapatır, odak düğmeye döner. Önizleme ucu tek fotoğraf belgesinde öğrencinin kendi resmini verir (`kind: "image"`; HEIC, slayt, Word okunan metinle). Belgesiz ve hazır müfredat dersinde düğme yok. Önceki "Sayfa N" hapı yalnız tek belgede çıkıyordu (V3 ekranı `source` taşımıyor) | `source-page-drawer.tsx` (`SourceNotesButton`), `source-preview.ts`, `page-preview/route.ts`, `dugum/[nodeId]/page.tsx` |

Bekçi: `ozel-ders-hocasi.test.tsx` (istem sözleşmeleri, ritim ölçüsü, koçluk ve "Neden?" ekranı, kaynak notu), `ozel-ders-karma-belge.test.ts`
(PDF + slayt + el yazısı: tek konu, öğrenme sırası, son bölüm ve sayfa kaybı yok; önkoşul; işaretli satırlar), güncellenen
`multi-source-topic-consolidation.test.ts` (eksik basamak 2); e2e `ozel-ders.spec.ts` (390×844 dokunmatik ve 1280 px; fikstür
`/e2e/ozel-ders`, `?kaynak=yok`). Örnek ders fikstürü elle yazıldı (`src/app/e2e/ozel-ders/lesson.ts`); gerçek motordan örnek üretmek
için yerel `tests/unit/_tmp/ozel-ders-ornek.test.ts` (git dışı, model çağırır).

## 5 konulu canlı test paketi (29 Kasım 2026) — deneme sonrası yüzde, karma belge sızıntısı, deneme çeşitliliği, hoca vuruşları

5 konulu Makroekonomi hazırlığı (3 karma belge) baştan sona Yazılı Deneme ve Sınav Sabahı Kağıdı'na kadar canlıda denendi.
Hepsi ders bağımsız; senaryonun kelimesi `src/`'de yok. Bazı kararlar eski kuralları **bilerek** değiştirir; geri almayın:

| Kusur | Kök neden | Kural | Nerede |
|---|---|---|---|
| **P0** Yazılı denemeden 92/100 gelince yol 28 → 43 adım, beş öğrenilmiş konu %100 → %57–59, Genel Hazırlık %85 → %53, yeni adımlar Son Kontrol'ün önüne kilitlendi | %90+ sonuçta uyarlamalı yol konunun ek testlerini **düğümlerden** siliyor, `schedule_v2` onları tutuyordu; notlanan deneme takvimi zorla yeniden kurunca bu oturumlar "kalan iş" sayılıp yeni düğüm olarak geri geliyor, kurulum kalan süreyi yeni işle de dolduruyordu (konu hâkimiyeti = biten adım / adım × doğruluk: payda şişti). Eski kodla aynı senaryo (`bes-konu-deneme-sonrasi.test.ts`): 31 → 41 adım, 94 → 67 | Yeniden kurulum iki kipli (`ScheduleGrowth`): **`redistribute`** (kaçırılan gün, notlanan deneme, uyarlamalı yeniden plan, `/reschedule`) **yeni iş yazmaz**, yalnız yolda hâlâ bekleyen işi (`pendingWork`, tarihten bağımsız `sessionWorkKey`/`nodeWorkKey`) yeniden dağıtır; taşınacak iş yoksa RPC hiç çağrılmaz (bekleyen final adımları silinmez). **`replan`** (yalnız `/settings`: tarih, süre, gün değişti) yeni iş ekleyebilir; ikisinde de yolda düğümü kalmamış (uyarlamalı yolun sildiği) iş geri gelmez. Takvim dışı bekleyen düğüm (uyarlamalı telafi, öğrencinin eklediği, "Materyal ekle" dersi) yeniden kurulumda **korunur** (eskiden siliniyordu). Kimliksiz eski hazırlık eski davranışta. Konunun etkileşim türü (podcast/soru-cevap/sözlü) yoldaki asıl sırasından (`pathIndex`): alt kümeyle yeniden kurulunca bekleyen adımın türü değişiyordu | `exam-schedule-v2.ts`, `exam-prep-reschedule-apply.ts` (`pendingWorkPlan`), `settings/route.ts` |
| Telafi | — | Notlanan denemede **gerçekten yanlış ya da boş** bırakılan konuya konu başına tek odaklı pratik, en çok 2 konu (en çok yanlış önce); doğru yapılan ve kısmen doğru konuya adım yok; bekleyen uyarlamalı pratiği olan konu atlanır. Denemenin hemen arkasına, tamamlama RPC'sinden **önce** (sıradaki o olur); `adaptive: "low"`, `adaptiveReason: "mock"`: paydaya yalnız bitince girer, eklenmesi hiçbir yüzdeyi düşürmez | `path-change.ts` (`mockRemediationTargets`, `MOCK_REMEDIATION_MAX`), `mock-exam/prep-writeback.ts` |
| **P0** Tek sayfalık karma özet notunun 1. bölüm satırları 3. ve 5. konunun giriş dersine girdi | Ünite dersinde öbür belgelerin sayfaları ve yardımcı sayfalar etiketli gidiyor, `narrowPagesToTopic` etiketli sayfaya hiç dokunmuyordu (`if (page.label) return page`) | Etiketli sayfa da konunun bölümüne iner (`scopeSupportText`): başlık sahipliği (her sayfada sıfırlanır), başlıksız kısım satır satır (liste ya da kısa not satırı) / paragraf paragraf: öbür bir konunun **adının ve alt başlıklarının** sözcükleri (`prepTopicVocabulary`; ölçü 5 harflik kök) bu konunun adından ve kendi sayfalarından ağır basıyorsa çıkar; başlık gibi duran kısa satırın sahipliği işaretsiz sonraki satırlara geçer; konuya bir şey kalmayan sayfa gitmez. Kod yazmaz, yalnız keser. Yazar ve denetçi aynı kaynak notunu okur (`SUPPORT_SOURCE_NOTE`: "yalnız BU dersin konusuna ait satırları kullan"). 6 Kasım'ın "yardımcı sayfaya dokunulmaz" kuralı değişti | `topic-section.ts`, `generation-context.ts`, `node/lesson.ts`, `node/quiz.ts`, `node/teacher-pages.ts`, `teacher-lesson.ts` |
| Karşılaştırma tablosunda hücre komşu sütuna kaydı, asıl sütun "—" kaldı | Çizim kaydırmıyor; model satırı eksik/kaydırarak yazdı, canlı ders yolunda yapı denetimi yok | `TABLE_ALIGNMENT_RULE` yazar ve ders denetçisinde aynen (ihlal `high`); hafif doğrulayıcının 4. işi: tabloyu sütun adlarıyla görür (`tableLine`, eksik hücre işaretli) ve kayan satırı **yeniden sıralar**: satır adı aynı, hücreler yalnız aynı satırın kendi hücreleri, boş sütuna "—" (`validRowRealignment`); yeni metin alınmaz | `teaching-rubric.ts`, `lesson-sanity.ts`, `teacher-lesson-run.ts` (`realigned` günlüğü) |
| **P1** 10 soruluk denemede 2.–5. soru aynı sabiti sordu | Konular aynı sayfayı paylaşıyor, paralel yazılan konular birbirinin sorusunu görmüyor, tekrar ölçüsü farklı kökle sorulan aynı kavramı yakalamıyordu | Aynı kavram/formül denemede bir kez (`sameExamConcept`: kökteki aynı bağıntı ya da aynı indisli sembol; sağ yanı yalnız sayı olan bağıntı veri sayılır). Deneme öğeleri `oneConcept` taşır, `semanticDuplicate` ikinciyi kabul etmez, yeri sonraki dalgada dolar; dalganın kaçınma listesi öbür konuların kabul edilmiş sorularını da taşır. Konunun kaynak bloğu başlık sınırından konunun bölümüne iner (`scopeTopicBlock`); yazar kâğıdın öbür konularını bilir (`mockTopicScopeLine`) | `exam-concept.ts`, `deliverable.ts`, `fill-until-delivered.ts`, `mock-exam/create.ts` |
| **P1** Giriş derslerinde "Şöyle düşün:" 0/5, çözümlü örnekte "Neden?" 1/5 | Kural istemde yumuşaktı, yazar atladı | Ders bitince eksik vuruş varsa (metinde "Şöyle düşün:" yok, adımlı örnekte gerekçe eksik) **tek küçük tamamlama çağrısı**, şema ve görsel sahneyle paralel; "tek geçiş"in bilinçli istisnası. Kod sıkı denetler: çapa "Şöyle düşün:" ile başlar, 2–4 cümle, ders ve kaynakta olmayan sayı yok; gerekçe sayısı adım sayısına eşit. Geçmeyen alınmaz, düşerse ders aynen. `rhythm: false` kapatır (çağrı sayan testler). Günlük `teacher_lesson_rhythm_completion` | `tutor-rhythm-completion.ts`, `teacher-lesson-run.ts` (`completeLessonRhythm`) |
| Kurulum 4/10'da ilk belge işlenince "2 sn içinde devam ediyoruz" | — | Kendiliğinden ilerleme yok; öğrenci "Devam et"e kendisi basar | `exam-create-wizard.tsx` |
| Sınav sabahı formül özetinde aynı formül hem birleşik hem tekil kartta ya da iki konuda | Tekilleştirme yalnız "bütün bağıntılar daha önce görüldü mü"ya bakıyordu | `dedupeFormulaCards`: bağıntıları başka kartın alt kümesi olan kart düşer (birleşik kart onun yerinde kalır), aynı (genel olmayan) başlıklı iki karttan çok bağıntılı olan kalır; düşen kart konu bölümünde de basılmaz | `cram-sheet.ts` |
| D/Y başlığında kutu (▯); odaklı pratik kökünde "?" yok; derste süre rozeti "Hazırlanıyor"da takılı | "✓/✕" bazı yazı tiplerinde yok; kökü yeniden yazılamayan tekrar sorusunda `meaningfulRetryStem` sondaki "?"yi siliyordu; rozet yazım boyunca hep "Hazırlanıyor" diyordu | Başlık simgesi SVG; gösterilen odaklı pratik kökü `withQuestionMark` ile biter (seçim kuralı değişmedi); yazım sürerken planlanan süre (oturumun süresi) gösterilir, bilinmiyorsa rozet çizilmez | `true-false-focus-card.tsx`, `question-mark.ts`, `focused-practice.ts`, `exam-lesson-steps.tsx` |

Bekçi: `bes-konu-deneme-sonrasi.test.ts` (5 konulu plan + 92/100: eski kurulum adım geri getirir, yeni kurulum tek yeni adım yazmaz,
konu payları 1, Genel Hazırlık 94 → 94, telafi yalnız yanlış konuya ve yüzdeyi düşürmez), `karma-belge-kaynak-tablo.test.ts`,
`deneme-kavram-ritim-cila.test.ts`, `ritim-tamamlama-hat.test.ts`; e2e `bes-konu-cila.spec.ts` (390×844 ve 1280 px; fikstür
`/e2e/sinav-sabahi?tekrar=1`, `/e2e/ders-onsoz?durum=yaziliyor`). Güncellenen: `node-route-contract` (konu okuması `label, subtopics`),
`paket1-dogruluk-konu` (yardımcı sayfa da daralır), `paket3-yardimci-araclar` (birleşik kart tekili kapsar), `ilk-izlenim`,
`devam-404`, `faz1a-kardes-unite`, `kapsam-tamamlama`, `paket-h-tekrar-sema`, `unite-alt-konu-dersi` (`rhythm: false`).

## Sor ekranı: günlük ruh hali, sadeleştirme, orkestrasyon (30 Kasım 2026)

Ürün sahibinin istemi: `/ogretmen` üç eksende. Kararları: ruh hali **günde yalnız bir kez, ilk girişte** sorulur (derste
artık sorulmaz); çok sorulu sayfada **her soru ayrı çözüm hakkı** sayılır ve öğrenciye önceden söylenir; dosyadan ders yolu
**onay kartı → hazır kurulum** (dosya yeniden yüklenmez). Göç yok. Bazı satırlar eski kuralları **bilerek** değiştirir
(8 Kasım "Dost katmanı"nın derste ruh hali sorusu, 21 Kasım v3'ün "anlatım seçici yok" ve "N sn düşündü" satırları,
13 Kasım'ın ana ekrandaki ince çubuk ve araç satırı); geri almayın.

| Kural | Nerede |
|---|---|
| **Günlük ruh hali baloncuğu:** "Merhaba {Ad}, bugün nasıl hissediyorsun?" + dört seçenek (Stresli / Kafam karışık, Yorgun / Enerjim düşük, Normal / Hazırım, Çok iyi / Motiveyim) + "Şimdi değil". Ekranı kilitlemez; seçimden sonra 1 sn sıcak onay. Günde bir kez: sunucu bugün kayıt gördüyse (`dailyMoodAskedToday`) ya da bu tarayıcı bugün cevapladıysa (`cp:gunluk-ruh-hali`, İstanbul günüyle) çıkmaz; "Şimdi değil" de normal olarak yazılır (başka cihazda yeniden çıkmasın). Gün içinde değiştirmek profil panelindeki "Bugünkü ruh hali · Değiştir" satırından (açık sohbete `DAILY_MOOD_EVENT`). Göçsüz: dört değer `study_session_moods`'un bugünkü değerlerine eşlenir. Yalnız öğretmen v3'te | `companion/daily-mood.ts`, `daily-mood-bubble.tsx`, `daily-mood-pill.tsx`, `GET/POST /api/student/mood` |
| **Ruh hali üç yüzeyde gerçek davranış:** `getDailyMoodPromptDirective` tek kaynak (stresli: sakinleştirici açılış, ekstra küçük adım; yorgun: mikro anlatım, tek istek; çok iyi: tempolu, bir tık zor meydan okuma; normal: satır yok). Öğretmen sohbeti (`moodPrompt` artık bunu okur), ders içi "Eğitmene Sor" (`coach/route.ts`), canlı sesli öğretmen (`buildRealtimeInstructions` `mood`). Ders açılışı ruh hali sormaz (`openingStage` "mood" döndürmez); içerik ruh haline göre yeniden yazılmaz | `session-signals.ts`, `realtime-instructions.ts`, `realtime/persist.ts`, `lesson-open.ts` |
| **Tek kapsül, ilk mesajdan önce ve sonra aynı:** solda tek "+" (Fotoğraf, PDF veya ders notu yükle · Fotoğraf çek · Sesle yaz · Periyodik tablo · Matematik klavyesi · Çizim tahtası · Anlatım tarzı · Hızlı komutlar ikinci sayfada), ortada "Sorunu yaz, fotoğraf veya PDF ekle...", sağda tek eylem (Konuş / Gönder / Durdur / dikte sürerken Kaydı bitir). "⋮ Daha fazla", ayrı kamera ve mikrofon simgesi, ruh hali ve yanıt modu simgeleri, ders seçici v3'te yok. Ana ekranda ince çubuk ve geniş kutu yalnız bayrak kapalıyken | `teacher-v3-composer.tsx`, `teacher-v3-plus.tsx`, `chat-panel.tsx` (`v3Plus`, `slimComposer && !v3`) |
| **Anlatım tarzı** "+" menüsünde (Adım Adım Öğret / Hızlı Özet; varsayılan Adım Adım). Seçim yalnız bu tarayıcıda (`cp:ogretmen:anlatim`), profile yazılmaz (hazırlık sohbetinin stili değişmesin) | `chat-panel.tsx` (`teachMode`) |
| **Sade şerit ve yanıt:** geçmiş paneli her açılışta kapalı (tercih saklanmaz), saat simgesi yok: yazılı "Geçmiş" ve "Yeni soru". "💡 N sn düşündü" yok (ölçüm tutulur, gösterilmez). Yanıt altında görünür yalnız "Sesli oku" ve "Kopyala"; Faydalı / Faydalı değil / Bildir "···" menüsünde (Bildir mağaza politikası için kalır). Soruyla biten yanıtta takip soruları yerine üç eylem: Adımı göster · Daha basit anlat · Tam çözümü ver (yoklama kartında çip yok). Yanıtların sonuna "vadesi gelen tekrar" önerisi eklenmez (`FOCUS_NO_SIDE_SUGGESTION_RULE`) | `teacher-v3-bar.tsx`, `tutor-history-panel.tsx`, `teacher-v3-turn.tsx`, `message-actions.tsx`, `reply-chips.ts` (`v3ChipMode`), `live-tutor.ts` |
| **Ek yüklenince üç niyet:** fotoğrafta Soruları sırayla çöz · Çözümümü kontrol et · Ders yoluna dönüştür; belgede Soruları sırayla çöz · Ders yoluna dönüştür · Özetle ve test et. Düz "Gönder" bugünkü gibi. Yükleme penceresinin başlığı "Fotoğraf, PDF veya ders notu yükle". Yazılan istek de yönlendirir ("ders yoluna dönüştür", "soruları sırayla çöz") | `chat-panel.tsx` (`intentChips`, `sendComposerNow`), `upload-modal.tsx` |
| **Çok sorulu sayfa, her soru ayrı:** fotoğrafta ilk çözüm öbür soruların numaralarını verir (ek model çağrısı yok); teklif kartı "Bu sayfada N soru var. Kalan K soru için K çözüm hakkı kullanılır" + "Hepsini sırayla çöz (K)" / "Yalnız n. soruyu çöz"; kalanlar aynı fotoğraftan "n. soruyu çöz" notuyla, her kart "Soru k/N · n. soru". Yazılan iki ya da daha çok numaralı soru (soru gibi duruyorsa) ve soru PDF'i (`POST /api/ai/solve/questions`: modelsiz, kredisiz, yalnız sahibine; okunması en çok 90 sn beklenir) çözülmeden önce teklif kartı açar; ayrılamazsa belge sohbete gider. Hata ya da hak kapısında sıra durur, yeni teklif açılmaz | `solve/multi-question.ts`, `teacher-v3-cards.tsx`, `chat-panel.tsx` (`solveOne`, `runSequence`) |
| **Ders yolu kartı:** dosya bir kez yüklenir (fotoğraf da belge olarak işlenir) ve "🧭 Bu Dosyadan Ders Yolu Oluştur ve Aç" kurulum sihirbazını `?documentId=` ile açar; model çağrısı yok. Konu yazılırsa sunucu `?istem=` kartını ekler | `teacher/lesson-path.ts`, `chat/route.ts` |
| **Bağlam sızıntısı:** araç isteğinde açıkça istenen konu öğrencinin hazırlıklarına uymuyorsa seçili hazırlığa düşülmez (`foreignTopic`), her araç kendi kartıyla o konu için Stüdyo'da açılır, hiçbiri düşmez; "bu konudan" sohbetin konusunu okur. Araç adları ad sayılmaz (`withoutToolPhrases`: "doğru yanlış"taki "doğru" bir "Doğru orantı" konusuna bağlanıyordu); konu adı verilmişse yalnız onun sözcükleri eşlenir | `ai/chat-material-link.ts`, `chat-material-load.ts` |
| **Yanlışlar defteri sohbette:** "Yanlışlar defterimdeki soruları çalıştır ve ilerlememi göster" → öğretmen 1-2 cümleyle başlar, defterin ilk çözülmemiş sorusunu sunucu **birebir** yoklama kartı olarak ekler (A-E; doğru şık modele ve öğrenciye gitmez), altında "Yanlışlar Defterini Aç" ve "İlerleme Raporunu Gör". Şıkka dokunuş defterin kendi notlamasıyla (`reviewMistake`) modelsiz notlanır. Öğretmen bağlamı son 10 çözülmemiş kaydı yanlış cevabıyla okur | `teacher/mistake-run.ts`, `mistake-run-load.ts`, `tutor/student-context.ts`, `quick-check.ts` (A-E) |

Fikstür `/e2e/ana-ekran?ogretmen=v2&ruh=1` (baloncuk). Bekçi: `sor-orkestrasyon.test.ts`, `sor-orkestrasyon-ui.test.tsx`; e2e
`sor-orkestrasyon.spec.ts` (390 ve 1280 px, iki tema: baloncuk, kapsül, "+" menüsü, kapalı geçmiş, üst üste binme yok).
Güncellenen: `ogretmen-v3-ekran`, `ogretmen-faz11-arayuz`, `magaza-uyumluluk-ekran`, `sor-ekrani-stres-testi-ui`,
`sohbet-gecmisi-hazirlik-ui`, `ogretmen-materyal-baglantisi`, `ai-tutor-pedagogy`, `guven-duygu-kriz`, `mood-once-a-day`,
`ogretmen-v2-pr1`, `ogretmen-v2-13a`; e2e `ogretmen-v3`, `ogretmen-faz11`, `ogretmen-v2`, `ogretmen-v3-konus`,
`cozum-canli-kalem`, `sohbet-gecmisi`.

**Canlı doğrulamadan sonra (30 Kasım 2026, #760 ve son cilalar).** Yeniden açmayın:

| Kural | Nerede |
|---|---|
| Dosyayla açılan kurulum (`?documentId=`) yalnız AYNI dosyanın yarım taslağını sürdürür; başka dosyanın taslağına dönmez (önce eski "Çalışma planın hazır!" ekranı açılıyordu) | `exam-create-wizard.tsx` (`forThisFile`) |
| Karşılama ekranında yazılan iş isteği (stüdyo aracı, özet, ders yolu, yanlışlar defteri, sırayla çözüm, "Daha fazla" komutu) ya da soru karşılama cevabı sayılmaz ("anlattığın için teşekkürler" demez) | `teacher/welcome-turn.ts`, `chat/route.ts` |
| Profil panelindeki "Bugünkü ruh hali" ilk çizimde doğru: sekme belleği (ana ekranın sunucu değeri, baloncuk, seçim) ya da bu tarayıcının günlük kaydı; ikisi de yoksa "Seçilmedi" değil sessiz yer tutucu, sunucu cevabıyla yerleşir. Sunucu ve hidrasyon anlık görüntüsü "unknown" | `companion/daily-mood-store.ts` (`useSyncExternalStore`), `daily-mood-pill.tsx` |
| Soru kartı (mini yoklama, yanlışlar defteri) ham alıntı olarak kelime kelime yazılmaz: akışta yoklama taslağı kesilir (`withoutQuickCheckDraft`), kesin yanıtta yalnız kartın öncesi açılır, kart tek parça çizilir; arada "Yanlışlar defterinden soru hazırlanıyor…" (defter turu) ya da "Soru hazırlanıyor…" | `teacher-v3-reply.tsx`, `quick-check.ts`, `mistake-run.ts` (`MISTAKE_PENDING_LABEL`) |
| "Bu Konudan Ders Yolu Oluştur ve Aç" (`?istem=`) sohbetli kurulumu konuyu kendiliğinden gönderir; öğrenci ikinci kez "Gönder"e basmaz | `exam-create-entry.tsx` |
| Sohbetle kurulumda "8. sınıf" (8.sınıf, 8 sınıf, sekizinci sınıf) yazılınca modelin genel seçimi (Okul, Serbest) LGS olur; öbür sınıflar, açık seçim (TYT …) ve "yazılı" geçen istek değişmez | `learning/grade-exam-type.ts`, `exam-prep/intake/route.ts` |

Bekçi: `sor-orkestrasyon-canli.test.tsx`, `sor-ekrani-son-cilalar.test.tsx`.

## Çalışma Stüdyosu stres testi (1 Aralık 2026) — kör bekleme, video düşüşü, radyo, envanter

2 sayfalık bir fizik notuyla `/araclar` ve hazırlık araçları canlıda denendi. Yeniden açmayın:

| Kusur | Kök neden | Kural | Nerede |
|---|---|---|---|
| Kartlar, Doğru/Yanlış, Konu Testi "kör halkada takıldı" | Sunucu dördünde de başarıyla bitmişti (kayıt: kart 18,6 sn, D/Y 12,8 sn, test 31,5 / 42,5 sn). Ekranda yalnız dönen halka vardı, istemcide zaman sınırı yoktu; cevap gelmezse halka sonsuza kadar dönüyordu, 18-42 sn'lik bekleme de "takıldı" diye okunuyordu | Ortak bekleme ekranı: aşamalı durum ("Belge okunuyor → İçerik hazırlanıyor → Son kontrol yapılıyor"; son aşama cevap gelene kadar etkin), "Zihin Isıtma" (`GenerationWarmup`), 45 sn'de net uyarı + "Tekrar dene" (istek sürer, cevap gelirse yine açılır), 120 sn'de istek kesilir (Konu Testi 180 sn) ve hata ekranı + "Tekrar dene" / "Başa dön". Sunucu hatası da aynı ekranda; toast'la girişe atma yok. İstek `AbortSignal` taşır (`postStudio`, `postJsonWithRetry`); yeniden denenen ya da bırakılan eski isteğin cevabı ekranı değiştirmez (`isCurrent`) | `studio-waiting.tsx`, `studio-waiting.css`, üç stüdyo |
| 1 Dk Çizimli Video "Video birleştiriliyor…"da 55+ sn, çıkıp dönünce sıfırdan | (1) Çizimli videonun denetçisine sahne JSON'u gidiyordu; içindeki çizim ölçüsü `magnitude: 3` (okun boyu, 1-5) "kaynakta olmayan sayı" sayılıp high işaretlendi, düzeltmeden sonra da kaldı, video baştan yazılıp yine düştü (8 çağrı, 67-80 sn), istemci kendiliğinden bir kez daha denedi. (2) Ekrandaki aşamalar 5 sn'de bir ilerleyen tahmindi. (3) Üretim tek uzun isteğe bağlıydı | Denetçi çizim ölçülerini görmez (`sketchScriptForReview`: `magnitude`, `pedagogicalLevel` atılır; kural D "çizim bilgisi sayı iddiası değildir"). **Kalıcı iş:** yeni istemci `async: true` gönderir; uç işi yazar (Redis, yoksa sunucu belleği; `video-job.ts`), üretim `after()` ile yanıttan sonra sürer, gerçek aşamayı yazar (sıraya alındı → senaryo → ses → kayıt), bitince "done" + çan bildirimi, düşünce "failed" (hak iade). `GET` salt okur. Aynı öğrenci + hazırlık + konu + tarz için çalışan iş varsa yenisi başlamaz. Ekran önce sorar, çalışan işe bağlanır, 2,5 sn'de bir izler; hata ekranında "Tekrar dene". Eşzamanlı yol eski istemciler için aynen | `video-lesson.ts`, `video-run.ts` (`onStage`), `video-job.ts`, `video-job-view.ts`, `exam-prep/video/route.ts`, `video-lesson.tsx` |
| Radyo ve çizimli video Çalışma Stüdyosu'nda yoktu | Yalnız hazırlığın "Araçlar" penceresindeydi | `STUDIOS`'a "Sınav Radyosu" (`/sinav-radyosu`, açık) ve "1 Dk Çizimli Video" (Plus; bağlantı son çalışılan hazırlığın video sayfası, `studioHrefs`); hazırlık "Araçlar"ında Podcast satırı ve konu yokken de video satırı | `studios.ts`, `studio-gallery.tsx`, `araclar/page.tsx`, `exam-prep-home.tsx` |
| Sınav Sabahı kartı hangi hazırlığın olduğunu söylemiyordu | — | "Hazırlık: **ad** · son çalıştığın" | `tools-hub.tsx` |
| Anlatarak Öğren kısa doğru özetleri reddediyordu; açılışta geri çubuğu yoktu | `MIN_WORDS` 15 | 6 kelime (ekran ve uç aynı sabitten), açılış ekranı `StudioFrame` içinde | `explain-review.ts`, `explain-studio.tsx` |
| Sözlü Sınav'da 45 sn soru ekrana gelir gelmez başlıyordu; ad iki türlüydü | — | 5 sn "Soruyu oku" + "Cevaba başla" (mikrofon ya da yazmaya başlamak da başlatır); ad her yerde "Sözlü Sınav" | `oral-studio.tsx`, `oral-studio-turn.ts`, `studio-next.ts` |
| Sınav Sabahı Kağıdı'nda "Formüller 0" gibi boş süzgeçler | — | 0 öğeli süzgeç gizli, "Tümü" kalır; yalnız Tümü kalırsa satır gizli | `cram-sheet-view.tsx` |
| "Ses hazırlanıyor…" yazısı transkriptin üstüne biniyor; tam transkriptte metin alt çubuğun arkasından görünüyor | Alt çubuğun zemini üstte saydama inen bir geçişti; yazı o saydam şeritte duruyordu, üst geri oku kaymıyordu | Alt çubuk iki temada opak (ince üst çizgi), durum yazısı kendi satırında (`role="status"`); üst çubuk yapışkan; transkriptin alt payı çubuğun ölçülen yüksekliğinden (`--cp-pod-dock-h`) | `podcast-player.css`, `exam-podcast-player.tsx` |
| Kerem anlatırken rozet "Kerem soruyor" | Rol konuşmacının adından çıkarılıyordu | Rol veriden (`speakerRole`): satır yalnız `beat: "ask"` ya da soru işaretiyle bitiyorsa "soruyor", öbürleri "anlatıyor" | `podcast-script.ts` |
| Stüdyo ve hazırlık podcast oynatıcısında hız ve ±15 sn farklı, düğmeler 36-40 px | — | Ortak `PodcastSeekButton` / `PodcastSpeedButton` (1× → 1,25× → 1,5× → 2×), en az 44×44 px; üç oynatıcıda (stüdyo, hazırlık, radyo) | `podcast-transport.tsx` |
| "Kaynak notu gör"de "Sonraki" sayacı s.2 yapıyor ama görüntü s.1'de kalıyor | Her sayfa değişiminde PDF baştan indiriliyor, eski çizim iptal edilmiyordu (geç biten eski sayfa yenisinin üstüne çiziliyordu); sayfa numarası önizlemenin içindeydi, başlık onu görmüyordu | PDF imzalı adres başına bir kez açılır; sayfa çağıranda, başlık, sayaç ve çizim aynı değeri okur; sayfa değişince çizim iptal edilir, bayat çizim yazmaz; yeni sayfa çizilene kadar "Sayfa N açılıyor…". 1 Aralık 2026'dan beri Belgelerim'deki önizleme (`document-pdf-preview.tsx`) de aynı görüntüleyicide (sayfa orada tutulur, `?page=` ilk sayfayı belirler) | `source-pdf-viewer.tsx`, `source-page-drawer.tsx` |
| Sınav Radyosu hiçbir yerde görünmüyordu | Yalnız hazırlığın "Araçlar" penceresindeydi | `/sinav-radyosu` (oturumlu, `force-dynamic`, Suspense yok): öğrencinin sesi hazır podcast'i olan hazırlıkları, son çalışılan önce, aynı anda tek radyo, `?hazirlik=` o radyoyu açar; boşsa ne olduğunu anlatır. Girişler: Çalışma Stüdyosu kartı, `/studio/podcast`, podcast oynatıcıları, Kütüphane | `prep-radio-stations.ts`, `radio-stations.tsx`, `sor-shell.tsx`, `student-shell-nav.ts`, `middleware.ts` |
| Canlı doğrulamada çizimli video yine düştü (89 sn, 8 çağrı): şemada bir enzim "Reseptör", bir DNA bölgesi "Tetikleyici" diye etiketlenmişti | Biyoloji yolağı arketipinin yalnız sinyal zinciri rolleri vardı (tetikleyici → reseptör → ikincil haberci → hedef → bulgu); rol ekranda düğümün üstüne yazıldığı için her süreç (sentez, döngü, evre) yanlış biyolojik rolle çiziliyordu, denetçi haklı olarak düşürdü | Yeni rol `step`: ekranda "1. Adım", "2. Adım"; yazar sinyal rollerini yalnız adım gerçekten o rolse yazar, süreçte ve emin değilse `step`. Tanınmayan rol artık "Enzim / Hedef" değil `step` olur (yanlış rol uydurulmaz). Denetçi rolü görmeye devam eder (ekranda yazılı) | `visual-scenes/schema.ts` (`pathwayRoleText`), `MedicalPathwayScene.tsx`, `visual-scenes/prompt.ts` |

Bekçi: `studyo-uretim-video.test.tsx`, `yolak-rol-adim.test.tsx`, `studyo-pedagoji-cilalari.test.tsx`, `podcast-oynatici-radyo.test.tsx`.

## Mimari kalite ve bütünlük (3 Aralık 2026) — sekiz kök sorun ortak katmanda

Ürün sahibi: "tüm derslerde, tüm sınav türlerinde ve tüm dokümanlarda kalıcı; tekil konu yaması yok, ortak bileşen, parser,
derleyici ve doğrulayıcı katmanında çöz". Hepsi ders bağımsız; göç yok. Bazı satırlar eski kuralları **bilerek** değiştirir
(Paket B'nin "✏️ Doğrusu:" ekran girişi, 29 Kasım'ın "hiç soru gösterilmeden biten ders ölçümsüz (1/1)" kuralı); geri almayın.

| Konu | Kural | Nerede |
|---|---|---|
| **Ortak simge katmanı** | Akademik metin tek normalleştiriciden (`academicSegments`: öğrenci süzgeci → değişken adları → `splitMath` + sınırlayıcısız `v_0`, `F_{net}`, `H_2SO_4`, `x^2`, `\frac{a}{b}`, `Ca(OH)_2`, `SO_4^{2-}` yükseltmesi) ve tek bileşenden geçer (`RichBody`; başlık, şık, `<p>`/`<button>` içinde `inline`; formül kartında `UnicodeFormulaText`). Ders, test, kart, Yanlışlar Defteri, yazılı deneme, kırmızı kalem, sınav sabahı kâğıdı (koyu + A4), stüdyolar, sözlü, düello, seviye kontrolü: ham `_`, `^`, ters bölü, `$` ekrana düşmez. KaTeX hata verirse okunur yedek (Unicode / `sub`/`sup`), kırmızı ham TeX yok. Kod, URL, e-posta, snake_case, Windows yolu, `5_000`, `C++` dokunulmaz; programlama bağlamında yükseltme yok; öğrencinin kendi yazdığı cevap olduğu gibi kalır. Sohbet (`MathText`, Markdown) aynı `splitMath` çekirdeğinden yükseltmeyi alır. Yeni yüzey alanı `{alan}` diye düz basılmaz (bekçi 28 dosyayı tarar) | `src/lib/text/bare-math.ts`, `tex-readable.ts`, `src/lib/learning/academic-text.ts`, `math-split.ts`, `math-text.ts`, `lesson-rich-text.tsx` |
| **Sınav sabahı kâğıdı tek defter** | Tekilleştirme derleyicide, tek sırada: Hoca uyarıları → Formül Özeti → konu bölümleri → yanıldığın noktalar (`makeCramLedger`). Formül anahtarı çevredeki cümleden ve yazım biçiminden bağımsız (`formulaCore`: LaTeX ↔ düz, `×·*`, alt/üst simge, sondaki birim notu; sağ yanı yalnız sayı olan bağıntı "değer"); kavram kimliği kök kümesi (Jaccard ≥ 0,75, sayılar aynı). Özetteki formül bölümde çıkmaz; adı aynı ama formülü başka kart birleşmez. Görünüm süzme yapmaz: koyu, A4, baskı, süzgeç ve sayaç aynı veriyi okur | `math-normalize.ts`, `cram-sheet.ts` (`makeCramLedger`, `dedupeFormulaCards`), `cram-sheet-view.tsx` |
| **Sohbette başlık her zaman kendi bloğunda** | 1–6. düzey başlık blok ortasında, `#`'den sonra boşluksuz ya da cümle sonuna yapışık da olsa ayrılır ve gerçek `<h1>`…`<h6>` (`cp-md-h`) basılır. "C#", "#3 numaralı", cümle ortası etiket, kod ve formül dokunulmaz. Kopyala ve sesli okuma düz metni `plainMarkdownHeadings`'ten geçer | `markdown-core.ts` (`headingOf`, `separateHeadingLines`), `tutor-reply.ts`, `v3-reply.ts` |
| **Kaynak ayracı rozet** | "Belgeden", "Genel bilgiden — kaynak gösterilmez", "Materyal dışı" ve "Kaynaklar:" her sohbet yüzeyinde (öğretmen sohbeti, v3, Eğitmene Sor) `cx-source-badge` rozeti (`data-kind` document/general/sources), renkler belirteçten. `source-sections.ts` artık `####` yazmaz | `source-badge.tsx`, `chat-markdown.css`, `sourceLabelOf` |
| **Çözülen soru 0 = ölçülmedi** | Zaman aşımı ya da erken bitişte ders puanı 1/1 (%100) değil 0/0: kayda `0/1` + `scoreMeasured: false` (`complete_exam_prep_node` en az 1 ister), yanıt `total: 0`, ekran "Soru çözülmedi". Adım tamamlanmış sayılır, doğruluğa girmez. Ders bitişi boş cevap listesini de gönderir (istemci liste göndermeyince bütün sorular doğru sayılıyordu). Kaydı okuyan her yer (sonuç sayfası, hazırlık sayfası, İlerleme, en iyi deneme, yönetim etkinlik akışı) `measuredAttemptScore` / `measuredAttemptFields` / `measuredPct` ile okur; `total < 1` hiçbir yerde %100 sayılmaz | `src/lib/learning/measured-score.ts`, `lesson-play.ts`, `node/complete.ts`, `exam-node/result.tsx` |
| **Düğme oku tek kaynak** | Düğme ve bağlantı metninde ham ok (→ ← › ‹ ↵) yazılmaz; yön `CtaArrow` bileşeninden (`forward`/`back`/`next`/`prev`/`enter`, `aria-hidden`); veriden gelen etiket `ctaLabel` ile temizlenir. `ui-v2-ders.css`'teki `::after { content: "↵" }` kalktı (simgenin yanına ikinci ok basıyordu). İçerikteki ok (süreç "A → B", formül, klavye tuşu) serbest | `components/ui/cta-arrow.tsx`, `lib/ui/cta-arrow.ts` |
| **Kart ön yüzü tek başına anlaşılır** | Kartta olmayan içeriğe gönderen ön yüz ("verilen formül", "bu koşulda", "yukarıdaki ifade", "şekildeki", "önceki soru") modelsiz reddedilir (`danglingFrontReference`), motor eksik kadar yenisini ister. Formül, tablo ya da koşul ön yüzde yazılıysa kart geçer; şekil ve "önceki soru" hiçbir zaman. Yazar, düzeltici ve denetçi I aynı `CARD_STANDALONE_RULE` metnini okur | `card-standalone.ts`, `teacher-cards.ts` |
| **D/Y'de "Doğrusu" satırı** | Yanlış cevaptan sonra açıklamanın hemen üstünde "Doğrusu: Doğru" ya da "Doğrusu: Yanlış" (`TrueFalseTruthLine`; odak kartı, stüdyo ve kaçırılanlar listesi, ders içi D/Y, günü gelen tekrar). Karışmasın diye önermenin doğru hâli ekranda **"✏️ Doğru ifade:"** ile başlar (`trueFalseExplanationForDisplay`; Paket B'nin ekrandaki "✏️ Doğrusu:" girişi değişti, kayıt ve üretim aynı) | `true-false-truth-line.tsx`, `true-false-quality.ts` |
| **Yolun tür etiketi tek kaynaktan** | Aynı konu bloğunda ilk test "Konu testi", sonrakiler "Pekiştirme testi", "Pekiştirme testi 2"; öbür türler sıra numarası ("Doğru/Yanlış 2"); bölünmüş ünite dersi "Ders 2/3"; final ve tarihli adımlar türün adı. Yol, "Sıradaki", Sınavlar kartı ve adım sayfası aynı işlevi okur | `path-step-labels.ts` |
| **Her konu bloğunda video kısayolu** | "1 Dk Çizimli Video" bölüm kapalıyken de her konu bloğunda; konu iki kimlikle (konu ya da belge konu düğümü), sonra adla bulunur, bulunamazsa konu seçimli video sayfası. Final ve tarihli tekrar bölümünde yok | `path-section-media.ts` |
| **Tek sayaç** | Üst sayaç (`pathCompletion`) ve bölümlerin "N adım"ı tek işlevden (`countPathSteps`): "Hazırsın" ve ücretsizde açılamayan Plus adımı sayılmaz; yalnız kilometre taşı olan bölüm "0 adım" yazmaz | `prep-metrics.ts`, `path-sections.ts` |
| **Başlık boşlukları** | Otomatik başlıklar ortak temizleyiciden (`tidyTitleSpacing`): noktalama öncesi ve çift boşluk yok (konu adı, hazırlık adı, yol etiketi, adım başlığı, kurulum ucu) | `src/lib/text/title-spacing.ts` |
| **"Karışık sırayla çöz"** | Yazılı deneme ve kayıtlı içeriği olmayan (atlanmış) adım tura girmez; karışık tur tohumlu sıranın ilk doğrudan çözülebilir test/soru adımından başlar (adım eksilmez, aynı tohum aynı sıra); yönlendirici, düğüm sayfası ve hazırlık sayfasındaki sayaç aynı listeyi okur (`loadRestudyNodes`, `user_id` süzgeçli) | `free-restudy.ts`, `restudy-nodes.ts` |
| **Ortak Sözlü Sınav oturumu** | Stüdyo (`/studio/sozlu`) ve hazırlık içi sözlü deneme aynı kancayı ve okuma payı bileşenini kullanır: her soruda 5 sn "Soruyu oku", süre işlemez; "Cevaba başla", mikrofon ya da yazmak payı bitirir. Stüdyoda soru başına 45 sn (`scope: "question"`), hazırlıkta sınavın tek süresi paylarda durur (`scope: "session"`). İstekler ve notlama her yüzeyin kendisinde | `components/learning/oral/oral-question-session.tsx`, `oral-studio.tsx`, `oral-answer-desk.tsx` |
| **Bağlantı rengi tarayıcı mavisi değil** | `@layer base` içinde `:where(a, a:visited) { color: inherit }` (özgüllüğü sıfır, stilli bağlantıyı ezmez); Markdown bağlantıları `cp-md-link` → `var(--cx-text-brand)` (iki tema). Stil dosyasında `#0000ee`, `LinkText`, `revert`, `initial` yazılmaz. Uygulamada somut bir #0000ee örneği bulunmadı; bu güvenlik ağıdır. Bilinen tek istisna: kurucu uyarı e-postasındaki bağlantı (`provider-quota.ts`; e-posta, uygulama ekranı değil) | `globals.css` |
| **İlerleme önbelleği anında tazelenir** | Her tamamlama (yol adımı, atlanan adım, yazılı deneme, stüdyo testi ve sözlüsü, Yanlışlar Defteri) sunucuda `revalidatePrepProgress` (hazırlık sayfası, `/deneme-sinavlari`, `/ilerleme`; asla atmaz) ve istemcide `markProgressStale` çağırır. Hazırlık sayfası, liste ve /ilerleme açılışta, `pageshow`'da ve sekme görünür olunca işareti okur; çizim işaretten eskiyse bir kez `router.refresh()` (işaret okunurken silinir, döngü yok; saat farkı payı 5 dk) | `progress-revalidate.ts`, `progress-freshness.ts(x)` |

Bekçi: `ortak-simge-katmani.test.ts`, `ortak-simge-katmani-ekran.test.tsx`, `sinav-sabahi-tekillestirme.test.tsx`, `sohbet-markdown-baslik-rozet.test.tsx`,
`olcumsuz-ders-sonucu.test.ts`, `cta-ok-tek-kaynak.test.tsx`, `kart-dy-dogrulama.test.tsx`, `yol-tutarliligi-onbellek.test.tsx`, `ortak-sozlu-oturum.test.tsx`.

## Merkezi Kredi Sistemi (3 Aralık 2026) — iki havuz, tek tarife, talep anında üretim, sıralı yol

Ürün sahibinin istemi: dağınık kullanım sınırları, paket kilitleri ("Plus'a özel"), adet vaatleri ("7.200 ders") ve yolun
ilk adımlarını önceden üretme kalksın; yerine tek merkezden yönetilen, atomik, çift kesinti yapmayan iki havuzlu kredi,
talep anında üretim ve sıralı ders yolu gelsin. Kararlar (Burhan, 3 Aralık 2026): var olan tablolar genişler; eski
süresiz bakiyeler **sıfırlanır** (taşınmaz); resimli video ders 20 Kredi kalır; davet ödülü 25 Ek Kredi; kurucu ve
yönetici sınırsız. Bu bölüm eski kuralları **bilerek** değiştirir: Kredi v3 (24 Ekim) fiyatları ve ücretsiz sayaçlar,
"Ücretsiz hesap = tek ders" (11 Kasım), Faz 4 paket hakları, `PLUS_ONLY_ACTIONS` kilitleri, 18 ve 30 Ekim'in önceden
yazım kuralları, 27 Ekim'in "öğrenci kendi düğümünü açar" kuralı. Geri almayın.

### Kredi çekirdeği

| Kural | Nerede |
|---|---|
| **İki havuz:** Paket Kredisi (`credit_wallets.period_credits`, dönem sonunda sıfırlanır) ve süresiz Ek Kredi (`bonus_topup_credits`). Harcama önce Paket Kredisi'nden, yetmezse Ek Kredi'den. Eski sütunlar (`balance`, `free_allowance_remaining`, `period_*`) yalnız geçmiş; yeni kod okumaz | göç `20261203120000_merkezi_kredi_sistemi.sql` |
| **Fiyatın tek kaynağı `config.ts`** (`CREDIT_COSTS`, `actionCreditCost`, `documentUploadCost`, `PLAN_CREDIT_GRANTS`, `TOPUP_PACKS`, `REWARD_CREDITS`, `LIVE_VOICE_BILLING`, `creditCostTable`). `price-table.ts` yalnız ondan türeyen uyumluluk katmanı; `credit_rules` tablosu yönetim görünümü için ayna (kod okumaz, bekçi karşılaştırır). Yeni fiyat = `config.ts` + göçte ayna satırı | `src/lib/credits/config.ts` |
| **Tarife:** sohbet / Eğitmene Sor / adımı farklı anlat 1; soru çözümü soru başına 2 (ipucu modu 0, takip mesajı 1); belgesiz ders yolu 2; belge 1–10 sayfa 2, 11–50 sayfa 5, 51–150 sayfa 10, 150'yi aşan belge kredi düşmeden reddedilir; Belgelerim'den yeniden kullanım 0; kartlar, doğru/yanlış, Sınav Sabahı kâğıdı, kartlarla tekrar 3; konu testi, sözlü / Anlatarak Öğren, düello, Soru-Cevap, odaklı pratik, son kontrol, zayıf nokta, tanı 4; ders + Canlı Defter 5; 1 Dk Çizimli Video 8; yazılı deneme 12; podcast 15; resimli video ders 20; canlı sesli öğretmen dakikası 15. **0 Kredi:** Sınav Radyosu, ruh hali, Yanlışlar Defteri, açılmış içeriği yeniden açma, Atla, iki şık ipucu, ikiz soru | `CREDIT_COSTS` |
| **Atomik ve tek kesinti:** `deduct_user_credits` cüzdanı `FOR UPDATE` kilitler, aynı defter anahtarı ikinci kez kesmez, yetmezse hiçbir satır yazmadan `insufficient_credits:<gereken>:<mevcut>` fırlatır. Defter satırı hangi havuzdan ne kadar düştüğünü taşır (`deducted_from_period`, `deducted_from_bonus`); anahtar öneki `mk:` | göç bölüm 6 |
| **İade havuzuna birebir:** `refund_user_credits` kesintinin havuzlarına geri yazar; Paket kısmı, kesildiği dönem hâlâ sürüyorsa Paket Kredisi'ne, dönem dolduysa ya da yeni paket geldiyse Ek Kredi'ye (süresi geçmiş hak yeni döneme taşınmaz, öğrenci de kaybetmez). Üretim düşer ya da zaman aşımına uğrarsa kesinti iade edilir | göç bölüm 7 |
| **Rezervasyon yaşam döngüsü aynen:** `credit_reserve_amount` → `credit_claim_operation` → `credit_commit` / `credit_refund`; kesinti ayırma anında yeni havuzlardan. Kodda tek kalıp `withCreditCharge` (içerik varsa 0 Kredi ve hiç çağrı yok → ayır → üret → kesinleştir; hata → iade ve yeniden fırlat; yetmezse 402 `INSUFFICIENT_CREDITS` gereken / mevcut / eksik; 150 sayfayı aşan belge 422) | `src/lib/credits/service.ts` |
| **Kurucu ve yönetici sınırsız:** SQL'de `is_admin` ve "ücretsiz gibi gör" önizlemesi yoksa defter satırı 0 tutarla yazılır (iz kalır, bakiye düşmez) | göç bölüm 6, 12 |
| **Hoş geldin 25 Kredi Hediye** (Ek Kredi'ye): yalnız doğrulanmış hesaba (Google girişi ya da onaylı e-posta), hesap başına bir kez (`welcome_credits_granted_at`). Tetikler: e-posta doğrulama ucu, Google dönüşü, kayıt tamamlama, kurulum, cüzdan ucunun tembel denemesi (süreç başına 10 dk'da bir); hepsi `grantWelcomeWithNotice`, bildirim bir kez | `grant_welcome_credits`, `src/lib/credits/welcome.ts` |
| **Paketler:** Sınav Haftası ₺349 / 7 gün 350, Plus ₺599 / ay 600, Sigma ₺1.999 / ay 2.200 Paket Kredisi; abonelik açılınca ya da yenilenince havuz **yenilenir** (eklenmez), Ek Kredi'ye dokunulmaz (`grant_period_credits`). Ek Kredi 200 = ₺199, 600 = ₺599, süresiz (`grant_topup_credits`; eski 50/150/400 satıştan kalktı). PayTR'de ürün kimliği yok: `plans` satırları `ek-kredi-200`, `ek-kredi-600`; mağaza tüketilebilir ürünleri `ek_kredi_200`, `ek_kredi_600` (`STORE_BILLING_LIVE` açılana kadar satılmaz) | göç bölüm 9, 10, 13, 15; `store-products.ts` |
| **Ödüller Ek Kredi'ye:** davet iki tarafa 25, sınıf klonu 10, soru bildirimi 2 (`REWARD_CREDITS`); deneme kodu Paket Kredisi (600 × gün / 30) | göç bölüm 11, 16–18 |
| **Mevcut kullanıcılar** (idempotent): etkin abonelik planın Paket Kredisi'ni aboneliğin bitişiyle alır; aboneliği olmayan doğrulanmış hesap bir kez 25 Ek Kredi. Eski süresiz bakiye taşınmaz | göç bölüm 19 |
| **Tarayıcı yalnız okur:** bütün yeni fonksiyonlar `SECURITY DEFINER`, yalnız `service_role`; cüzdan ve defter satır güvenliği yalnız sahibine okuma | göç |
| **Kesim noktaları:** her iş `config.ts` kodundan; 402 gövdesi her uçta aynı: `{error, code: "INSUFFICIENT_CREDITS", required, available, deficit}`. Paket kilidi, ücretsiz sayaç, ilk ders, konu kilidi, ücretsiz hazırlık sınırı, düello günlük sınırı ve sınav sabahı kilidi yok. Harcama sigortası (`spend-breaker`) ve okunamayan fotoğraf koruması maliyet sigortası olarak kalır. Model çağırmadan açılan adım (hazır müfredat, kayıtlardan kurulan pratik seti) `chargeNodeOpen` ile | `guards.ts` `creditRefusalResponse`, `entitlements/gate.ts`, `node/open-charge.ts` |
| **Belge:** belge başına bir `DOCUMENT_UPLOAD` kesintisi (kademe `documentUploadCost`, anahtar `doc:<id>`); pencere, baş ve parça kopyaları ikinci kez ücretlenmez; kendi kayıtlı belgesi 0; hata olursa iade; ön kontrol kademe ve 150 sayfa uyarısını döner. Konu haritası ayrıca ücretlenmez (`chargeCredits: false`) | `document-credits.ts`, `pdf-ingestion.ts`, `process/route.ts`, `preflight/route.ts` |
| **Sınav Sabahı Kağıdı:** ilk açılış 3 Kredi (`cram:<prepId>`), sonrası 0 | `cram-sheet-unlock.ts`, `api/learning/exam-prep/cram-sheet` |
| **Ödeme iadesi** ödemenin yazdığı krediyi kendi havuzundan geri alır (`paytr:<sipariş>` hak satırının türü: Paket Kredisi süresi dolmamışsa ondan, Ek Kredi kendi havuzundan; harcanmış kısım `unrecovered`, eksiye düşmez); tam abonelik iadesinde paketin süresi dolar. Eski gövde yeni hak satırlarını görmediği için iadede hiç kredi geri almıyordu. Ön izleme (`refund.ts`) aynı kuralla okur | göç bölüm 18b `apply_payment_refund`, `src/lib/payments/refund.ts` |
| **Yönetim:** kullanıcı ve cüzdan ekranları iki havuzu gösterir ("Paket Kredisi · Ek Kredi"); kredi düzeltme `adminCreditMove` (eklenen Ek Kredi'ye, düşülen kesinti sırasıyla); `/admin/kredi-kurallari` config'ten salt okunur | `credits/admin-adjust.ts`, `wallet-view.ts` `walletPools` |
| **Ses ve sesli mod kilitsiz:** öğretmen sohbetinde "Yanıtları sesli oku", 🔊 ve derste sesli mod ücretsiz hesapta da açık; her iş kredi ister, kredi yetmezse panelin kendi kapısı "Yetersiz Kredi" der | `chat-panel.tsx`, `teacher-v3-bar.tsx`, `use-node-lifecycle.ts` |

### Arayüz ve metin

| Kural | Nerede |
|---|---|
| Üst çubukta **⚡ kredi göstergesi** (Paket + Ek Kredi toplamı; kurucuda "Sınırsız"), dokununca **Kredi & Kullanım** penceresi: iki havuz ayrı, paketin bitişi, "Hangi özellik kaç kredi?" tablosu (`creditCostTable`), son hareketler. `/krediler` aynı içerik | `credit-meter.tsx`, `credit-usage-*.tsx`, `/api/credits/wallet` |
| **Tek "Yetersiz Kredi" penceresi:** sunucu 402 `INSUFFICIENT_CREDITS` dönünce istek gözlemcisi (`wallet-store.ts`) ya da bir bileşen kapısı (`cp:insufficient-credits`) açar: bakiye, gereken, eksik; tek tıkla 200 / 600 Ek Kredi ya da paketler; ödemeden sonra aynı sayfaya dönülür. Paket kilidi, geri sayım, "Plus'ta açık" dili yok (`gateReason` eski paket cümlesini süzer) | `insufficient-credits-dialog.tsx`, `credit-events.ts` |
| **Metinler tek kaynaktan:** `WELCOME_CTA` "25 Kredi Hediye · Hemen Başla", `WELCOME_GIFT_SENTENCE`, `NO_FEATURE_LOCK_SENTENCE`, `DOCUMENT_CREDIT_SENTENCE`, `REOPEN_AND_REFUND_SENTENCE`, `planOfferLabel`, `TOPUP_OFFER_LINE`. Yazılmayanlar (bekçi `src`'yi tarar, izin listesi boş): "İlk ders ücretsiz", "Kart gerekmez", "7.200", "~200 ders", "310 test", "4.350 sohbet", "Plus'a özel", "Sigma'ya özel", "Sadece Plus/Sigma", kilit anlamında "Plus'ta"; yeni öğrenci metninde "yapay zeka" ve "AI" yok. Plus listeleri (`PLUS_ONLY_ACTIONS`, `PLUS_ONLY_NODE_KINDS`, `isPlusOnlyAction`, `needsPlusOutsideFirstLesson`) ve adet yardımcıları (`allowanceInWork`, `remainingCapacity`) silindi; yasak ifade listesi `RETIRED_QUOTA_PHRASES` teste taşındı (`faz5-vitrin.test.ts`) | `free-tier-copy.ts`, `merkezi-kredi-metin-temizligi.test.ts` |
| **Ayarlar "Kredin" kartı** iki havuzu kredi olarak yazar (Paket Kredisi · bitiş, Ek Kredi · süresiz) ve tarifeye bağlanır; eski "Kalan Çalışma Kapasiten" ("N ders / N test / N sohbet") kalktı | `work-capacity-card.tsx`, `ayarlar/page.tsx` |
| `/ornek` girişsiz ve 0 Kredi kalır | — |
| **Hukuki metinler 2026-12-03:** Kullanım Koşulları ve satış metinleri iki havuzu, kademeli belge ücretini, iadeyi ve süresiz Ek Kredi'yi anlatır; herkes bir sonraki girişte bir kez yeniden onaylar | `terms-text.ts`, `texts.ts`, `versions.ts` |
| **Satın alma e-postası** adet değil kredi satırı yazar ("600 Paket Kredisi hesabında; dönem sonunda sıfırlanır. Ek Kredi süresizdir.") | `lifecycle-templates.ts` |
| **İstemci kapısı cüzdandan okur** (4 Aralık 2026, E2E turunda bulundu): `snapshotFromAccount` önce `account.credits`'i okur (Paket Kredisi + Ek Kredi; eski `balance` / `freeAllowanceRemaining` yalnız cüzdan yoksa). Önce eski alanları okuyordu: 25 Kredi Hediye'si olan ücretsiz hesap her kartta kilitli görünüyordu | `entitlements/gate.ts` |
| **Kredi yetmeyen kapı "Yetersiz Kredi" açar:** `<Gate>` kilidi `insufficient_credits` ise tıklama sayfayı değiştirmez, `openInsufficientCredits({required, available, returnPath})` çağırır (`aria-haspopup="dialog"`, ekran okuyucuda "Kredi yetmiyor"); paket penceresi ve "PLUS" yazısı yok. Kurucuda kilit hiç yok | `components/entitlements/gate.tsx` (`creditShortfall`) |
| **%90 penceresi kalan krediyi yazar** ("Paket Kredin 12 Aralık'ta sıfırlanır · 60 Kredi kaldı"); önce işin kaç kez yapılabileceğini (`remaining`) kredi diye yazıyordu. `Gate` artık `credits`, `required`, `usedPercent` taşır | `entitlements/sheet-copy.ts`, `types.ts` |
| Yolun sıradaki kartında "Aç (X Kredi)" ile "Atla (0 Kredi)" ana düğmenin yerinde tek satır (`.cp-step-actions`, ana düğme 52 px, telefonda ikisi 44 px, satır kaymaz); fiyat sayfasında Ek Kredi "Satın al" 46 px. Kahramanın alt satırı "25 Kredi Hediye · Her özellik kredinle açık" (820 px'te iki satıra sığar) | `path-step-access.css`, `ui-v2-pay.css`, `landing-content.ts` (`HERO_FOOT`) |

### Özellik kuralları

| Kural | Nerede |
|---|---|
| **Çok sorulu soru çözümü önce sorar:** sayfadaki sorular modelsiz bulunur ("2 soru bulundu · Toplam 4 Kredi"), onaydan sonra tek istekte her soru kendi anahtarıyla düşer (`solve:<öğrenci>:<toplu>:q:<n>`, ya hepsi ya hiçbiri); çözülemeyen sorunun kredisi iade, iade edilen soru aynı anahtarla yeniden çözülmez (409) | `src/lib/solve/solve-batch.ts`, `/api/ai/solve/{detect,confirm,release}` |
| **Canlı sesli öğretmen:** dakika ancak mikrofon izni verilip WebRTC bağlandıktan sonra düşer (`/connected`); mikrofon reddi 0 Kredi; bağlantıdan sonraki ilk 5 sn içinde teknik hatayla biten görüşmenin ilk dakikası iade; her dakika `live_voice:<oturum>:min:<n>` anahtarıyla, 60 sn'de bir; sonraki dakikaya kredi yetmiyorsa son 15 sn'de uyarı ve temiz bitiş (eksi bakiye yok) | `src/lib/tutor/realtime/billing.ts`, `/api/tutor/realtime-session/{connected,tick,end}` |
| **Yeniden açma 0 Kredi** ("Açıldı · 0 Kredi"); **"Yeni Sorularla Üret · X Kredi"** önceki setlerin sorularını isteme verir ve kopya yasağını (`ANTI_CLONE_RULE`, birebir metin) yazar ve denetçiye ekler; eski setler silinmez, "Önceki setler" ile açılır | `anti-clone.ts`, `regenerate-copy.ts`, `regeneration-items.ts` |
| **Önceden üretim yok:** hiçbir içerik önceden yazılmaz. Kurulum yalnız iskeleti kaydeder (arka planda yalnız belgenin öğretmen analizi); ısınma, "sıradaki ders" ve "iki ders önceden" kalktı. **TEK istisna (10 Aralık 2026, T-2):** hesabın ilk hazırlığının ilk ders adımı kurulumdan sonra önden yazılır ve `exam_prep_prefetch`'te bekler; açılınca 5 Kredi (aşağıdaki "Bekleme ekranı ve ilk dersin önden yazımı" bölümü). Başka hiçbir yer bu tabloya yazmaz | `create/route.ts`, `node/*`, `first-lesson-prefetch.ts` |
| **Talep anında bekleme:** her üretim tek karttan (`GenerationWaitCard`): süre tahmini (`estimateLabel`, "Ort. ~10–15 sn"), aşama satırı, Zihin Isıtma, 45 sn uyarısı, hata ve "Kredin iade edildi". Uzun işler (podcast, video, yazılı deneme) kalıcı arka plan işi; köşe göstergesi `running-jobs`, podcast iş kaydı `podcast-job.ts`, bitince çanda "Hazır · Aç (0 Kredi)" | `generation-wait-card.tsx`, `running-jobs-indicator.tsx` |
| **Sıralı yol:** yalnız etkin adım açılır (`Aç ({X} Kredi)`) ya da atlanır (`Atla (0 Kredi)`, `skip_exam_prep_node`); ilerideki adım kilitli ama kredisi görünür; atlanan adım "Atlandı" rozetiyle durur, tamamlanmış sayılmaz ve sonradan açılabilir. Sırası gelmeyen adım uçta 403 `node_locked`. Yazılı deneme kurulumdan her zaman açık. Karar tek yerde | `path-step-access.ts`, göç `20261203121000_ders_yolu_atla.sql` |

### Göçler (sırayla, **kod yayınından ÖNCE**, SQL ekranında)

| Göç | Ne | Kod göçsüz? |
|---|---|---|
| `20261203120000_merkezi_kredi_sistemi` | iki havuz, ilkel RPC'ler, rezervasyon, planlar, PayTR, davet/klon/kod, mevcut kullanıcılar | **Değil**: yeni kod yalnız yeni fonksiyonları çağırır |
| `20261203121000_ders_yolu_atla` | `skipped` durumu, `skip_exam_prep_node`, `complete_exam_prep_node` yeni gövde | **Değil**: Atla düşer |
| `20261203130000_oturum_baglami_kredi` | `get_session_user_context` cüzdan alanları (göstergenin ilk değeri ek sorgusuz) | Güvenli: gösterge `/api/credits/wallet?ozet=1`'den okur |

Eski kod bu göçlerden sonra da çalışır (eski fonksiyonlar tanımlı kalır). Her biri için aynı çalıştırmada kayıt satırı
(`on conflict (version) do nothing`). `supabase db push` yok. Birleştirmede bir ajanın aynı sürüm numaralı ikinci göçü
(`20261203130000_yol_plus_atlamasi_kalkar`) çıkarıldı: Plus atlamasını `20261203121000` zaten kaldırıyor ve o göç "Atla"
mantığını taşımayan eski bir tamamlama gövdesi yazıyordu. Aynı sürüm numarasıyla iki göç yazmayın.

Eski fiyatları sınayan testler (Faz 4, Kredi v3 göç zincirleri) o zincirlerin **tarihî** sayılarına sabitlendi; bugünkü
tarifeyi `config.ts` ve merkezi kredi göçü söyler. Eski sayaç SQL'ini karakterize eden `hak-sistemi-karakterizasyon`
yerine kapı ile SQL ayırmasının her eylem × cüzdanda aynı kararı verdiğini sınayan eşlik testi var.

Bekçi: `merkezi-kredi-sql.test.ts` (göçü PGlite'ta: harcama sırası, tekillik, havuza iade, yetersiz bakiye, hoş geldin,
kurucu muafiyeti, PayTR, ödeme iadesi, kapı–SQL eşliği, sabitler), `merkezi-kredi-servis.test.ts`, `merkezi-kredi-cuzdan.test.ts`,
`merkezi-kredi-arayuz.test.tsx`, `merkezi-kredi-soru-coz.test.ts`, `merkezi-kredi-kesim-noktalari.test.ts`, `kredi-kapisi.test.ts`,
`merkezi-kredi-metin-temizligi.test.ts`, `yeni-sorularla-uret*.test.ts(x)`, `anti-clone-kurali.test.ts`, `ders-yolu-atla.test.ts` (PGlite),
`on-uretim-yok-sirali-yol.test.tsx`, `admin-refund-action.test.ts`, `hak-arayuzu.test.tsx` (kredi kapısı ve %90 penceresi); e2e
`hak-arayuzu.spec.ts` (⚡ 25 Kredi, kredisi biten hesapta "Yetersiz Kredi", sohbette 402), `faz8.spec.ts` (stüdyo kartı kilitsiz;
fikstür `/e2e/studyo?kredi=yok`), kayıt düğmesi `[data-hero-cta]` ile (metin `WELCOME_CTA`).

## Canlı sesli öğretmen ve arayüz cilası (3 Aralık 2026)

Ürün sahibi: canlı sesli derste ekran elle kaydırılıyordu; konuşmanın tamamı ses başlamadan ekrana basılıyordu; "1 gün"
"7 gün" anlaşılıyordu; sözü kesmek doğal değildi; kapsülün içinde dikdörtgen odak çerçevesi ve statik yazıda yanıp sönen
imleç vardı; davet bandı eski "ders hediye" ödülünü yazıyordu. Göç yok. Yeniden açmayın:

| Kural | Nerede |
|---|---|
| **Akıllı otomatik kaydırma:** sohbetin sonuna `AUTO_SCROLL_THRESHOLD_PX` (80) kadar yakınken yeni söz gelince kutu her karede yumuşakça sona iner (`requestAnimationFrame`, karede kalan yolun ~%35'i; hareket azaltmada tek adım). Yukarı tekerlek ve her parmak hareketi öğrencinindir (600 ms program çekilir); eşiğin dışına çıkınca durur, sağ altta "En alta in" (kapsülün ölçülen yüksekliğinin üstünde, `--cx-v3-dock-h`), basınca ya da sona dönünce yeniden başlar. Kök neden: kaydırma `liveOn`'u saymıyordu, ana ekrandan açılan sesli derste hiç bağlanmıyordu | `chat-panel.tsx` (`threadOpen`, `JUMP_TO_END_LABEL`), `teacher-v3.css` |
| **Sesle eşzamanlı söz:** WebRTC'de öğretmenin dökümü sesten önce gelir; `onTranscript`'e doğrudan değil `SpeechPacer` üzerinden gider. Kelime, ses o kelimenin başına gelince görünür (konuşma hızı × `output_audio_buffer.started`'tan geçen süre; başlangıç 14 karakter/sn, her tamamlanan sözde ölçülerek ayarlanır, 8–24). Ses kendiliğinden bitince (`stopped`) kalanı görünür; ses olayı hiç gelmezse söz kesinleştikten 2,5 sn sonra aynı hızla açılır. "Konuşuyor" yalnız ses çalınca (döküm parçası artık durumu değiştirmez) | `speech-pacer.ts`, `use-realtime-tutor.ts` (`pump`, `requestFrame`), `engine.ts` (`audio` etkisi) |
| **Doğal araya girme:** öğretmen konuşurken ya da cevabını hazırlarken öğrenci konuşmaya başlayınca (`input_audio_buffer.speech_started`) önce `response.cancel` (cevap sürüyorsa), sonra `output_audio_buffer.clear` (ses çalıyorsa) gider, durum hemen "dinliyor"; söz o an görünen kelimede donar (`interrupt`), makine yalnız duyulanı saklar (`truncate`) ve sonradan gelen tam döküm yok sayılır. Durdur, sayfa kapanışı ve kredi bitimi de aynı donmayla kapanır: okunmamış kısım ne ekrana ne sohbete gider | `engine.ts`, `use-realtime-tutor.ts` (`freezeSpeech`) |
| **Türkçe konuşma tanıma:** mikrofon `MIC_CONSTRAINTS` (yankı giderme, gürültü bastırma, otomatik kazanç, tek kanal; yankı giderme öğretmenin hoparlör sesinin araya girme saymamasının ilk koruması). Dil `"tr"` (otomatik algılama yok). Ses algılama baş payı 450 ms (ilk hece yutulmasın), sessizlik 750 ms, eşik 0,55 (`REALTIME_VAD_*`). İpucu metni: aktif ders ("Aktif ders: …", hazırlığın adı) + `STT_NUMBER_GUIDE` (1 gün, 3 gün, 7 gün …) + öğrencinin konuları + evrensel terimler; toplam 1.500 karakter | `config.ts`, `openai-call.ts` (`sttTopic`), `stt-prompt.ts`, `persist.ts` |
| **Üst bilgi şeridi:** geçen süre ("01:24"), kalan süre, durum rozeti (Bağlanıyor / Dinliyor / Düşünüyor / Konuşuyor). Kalan süre bağlanmadan cüzdandan `Math.floor(kredi / 15)`, bağlandıktan sonra `/connected` ve `/tick`'in döndüğü bakiyeyle (ödenen dakikanın kalanı + bakiyenin yettiği tam dakikalar); kurucuda "Sınırsız". Faturalamaya dokunulmadı (dakika 15 Kredi, bağlantıda ilk dakika, 5 sn koruması, son 15 sn uyarısı, tek kesinti). Şerit sohbetin üstündeki yuvaya taşınır (`infoTarget`, portal), yuva yoksa çubuğun içinde; bakiye kredi göstergesine de yazılır (`setCreditTotal`) | `session-info.ts`, `realtime-voice-bar.tsx`, `realtime-voice.css` (`.cx-rv-info`) |
| **Geçmişe kayıt:** sesli görüşmeden açılan sohbetin başlığı "Sesli görüşme · {öğrencinin ilk cümlesi}" (`VOICE_CONVERSATION_LABEL`); var olan sohbete eklenen sesli konuşma o sohbetin başlığını değiştirmez. Okumak 0 Kredi | `transcript.ts` |
| **Kapsül odağı:** genel `:root :focus-visible` ve `.cx-v3 :focus-visible` kapsülün içindeki yazı alanına dikdörtgen çiziyordu. İçteki alan çerçevesiz (`:root :is(.cx-v3-capsule, .cx-slim-bar, .cp-exam-coach-form, .cs-sor-composer) :is(input, textarea)`, 0,3,1); odak kapsülde köşeye uyan hafif halka (metin renginin %15'i, kenar %25'i). Kapsülün düğmeleri kendi odak çerçevesini korur | `globals.css`, `teacher-v3.css` |
| **İmleç:** `body { caret-color: transparent }`, yazı alanlarında (`input`, `textarea`, `select`, `contenteditable`) `auto`. Düğme, sekme, gezinme bağlantısı ve rozetler seçilemez; ders metni, formül, çözüm ve sohbet yanıtı seçilebilir kalır. Uygulamada `contenteditable` yok (bekçi tarar) | `globals.css` |
| **Davet bandı:** "Arkadaşını getir · İkinize de 25 Kredi hediye" (`INVITE_STRIP_TEXT`, sayı `REWARD_CREDITS.referral`); SQL `grant_referral_gift` 25'i `credit_gift` → `grant_topup_credits` ile Ek Kredi'ye, tekil anahtarla yazar. Eski cümle depoda yok (7 Kasım göçündeki bildirim metni de değişti; o işlevi #767 göçü zaten yeniden tanımlıyor) | `free-tier-copy.ts`, `invite-strip.tsx` |

Bekçi: `sesli-ogretmen-ui-cila.test.tsx` (hız ayarlayıcı, araya girme, Durdur, mikrofon ve konuşma tanıma ayarları, üst bilgi
şeridi ve kurucu, geçmiş etiketi, odak, imleç, davet metni ve SQL bağı), `ogretmen-faz11-arayuz.test.tsx` ("akıllı otomatik
kaydırma"), `canli-ses-*.test.ts(x)`, `canli-ses-turkce-stt.test.ts`.

## Canlı sesli öğretmen pro kalite (4 Aralık 2026)

Ürün sahibinin istemi: canlı testte yakalanan konu kilidi hatası (öğretmen öğrencinin başka dersten sorusunu bırakıp seçili
hazırlığın konusuna dönüyordu) ve "gerçek özel ders kalitesi". Kararları: görüşmede fotoğraf **dakika ücretine dahil, ek kredi
yok, görüşme başına en çok 10**; ses değişikliği **sonraki görüşmede** geçerli. Faturalama (dakika 15 Kredi, ilk dakika
bağlantıda, 5 sn koruması, kurucu sınırsız) değişmedi; göç yok. Bazı satırlar eski kuralları **bilerek** değiştirir (3 Aralık'ın
750 ms sessizliği, 21 Kasım'ın "bir kez kendi sınav konularına dönmeyi teklif et" daveti, STT ipucunun "Aktif ders" satırı).
Yeniden açmayın:

| Kural | Nerede |
|---|---|
| **Konu kilidi yok:** ürün sahibinin cümlesi (`TOPIC_FREEDOM_RULE`, birebir) sesli öğretmenin talimatının ve ana öğretmen sohbetinin sistem isteminin **en başında** (hazırlık sohbetinde değil). Seçili hazırlık "yalnız arka plan bilgisi": soru onunla ilgiliyse örnekler o alandan, değilse satır yok sayılır. Yazılı sohbetin "bir tur sonra kendi sınav konularına dön" daveti ve sesli öğretmenin `VOICE_OFF_TOPIC_RULE`'u kalktı; açılış hazırlıktan konu önermez | `teacher/topic-freedom.ts`, `realtime-instructions.ts`, `active-prep.ts`, `api/ai/chat/route.ts` |
| **Yazıya döküm ipucu tarafsız:** "Öğrenci sınav konularını soruyor. Aktif ders: …" kalktı; çerçeve "her dersten ve gündelik konulardan soru sorabilir; başka bir konuya benzetme" der. Öğrencinin konuları yalnız terim yazımı için liste. Talimattaki konu listesi de "yalnız belirsiz duyduğun terimi çözmek için" | `stt-prompt.ts`, `openai-call.ts` |
| **Ardışık sözler:** öğrenci yeniden konuşunca süren cevap iptal (`response.cancel`), çalan ses temizlenir (`output_audio_buffer.clear`). Öğretmen hiç konuşmaya başlamadan kesilen cevabın satırı konuşmadan **silinir** (`conversation.item.delete`, kayda da girmez); öğrencinin cümleleri hiç silinmez. Talimat: son sözden bu yana söylenen BÜTÜN cümlelere tek, bütün cevap | `engine.ts` (`interruptResponse`, `discard`), `VOICE_SUCCESSIVE_TURNS_RULE` |
| **Hoca ritmi:** 2-4 kısa cümle + doğal pas (örnek "Buraya kadar oturdu mu, bir örnekle pekiştirelim mi?", kalıp olarak tekrar edilmez), "detaylı anlat"ta derinleşir; formül konuşur gibi ("x kare", "ikide bir", "kök içinde a"); numaralandırma ve robotik açılış ("Harika bir soru!", "Tabii ki memnuniyetle!") yok; kavram sorusu doğrudan, problemde önce TEK ipucu, istenirse ya da takılınca adım adım | `VOICE_RHYTHM_RULE`, `VOICE_MIXED_TEACHING_RULE`, `VOICE_OPENER_BAN` |
| **Ses algılama:** sessizlik **1100 ms** (önce 750), baş payı 450, eşik 0,55, dil "tr"; tek ayar nesnesi `REALTIME_TURN_DETECTION` (oturum açılışı ve bas-konuş kapanınca aynı). Mikrofon yankı giderme, gürültü bastırma, otomatik kazanç aynen | `config.ts`, `openai-call.ts` |
| **Görüşmede fotoğraf:** var olan 📷 / + düğmeleri; görüşme başına `REALTIME_IMAGE_MAX` (10), sınırda nazik not, düğmenin adı kalan hakkı söyler. Ek kredi ucu yok (dakikaya dahil); kanal yeniden bağlanırken gönderilen görsel hak düşürmez | `use-realtime-tutor.ts` (`sendImage` → "sent" / "limit" / "failed") |
| **Formül / Özet kartı:** tahta aracına üçüncü tür `summary` (en çok üç madde). Kart ortak akademik katmanla çizilir: formül `UnicodeFormulaText`, başlık ve gövde `RichBody` (#766; ham `_ ^ $` yok). Sohbete kayıtta özet başlık + madde listesi | `board-cards.ts`, `realtime-board-card.tsx` |
| **Ses ayarları** (üst bilgi şeridinde dişli, `Ses ayarları`): Kadın Hoca `marin` / Erkek Hoca `cedar` (sunucu yalnız bu ikisini kabul eder; ses Realtime'da ilk sözden sonra değişmez → "Sonraki görüşmede geçerli"), Yavaş 0.9 / Normal 1.0 / Hızlı 1.15 (hemen: iki cevap arasında `session.update` `audio.output.speed`; cevap sürerken istenirse cevap bitince), Bas-Konuş anahtarı. Tercih bu tarayıcıda (`cp:sesli-ogretmen:ayarlar`), profil sütunu yok. Esc ve dışarı dokunuş kapatır, odak düğmeye döner | `realtime-voice-settings.tsx`, `voice-prefs.ts` |
| **Bas-Konuş:** açılınca `turn_detection: null` ve mikrofon izi kapalı; "Basılı tut ve konuş" basılıyken iz açık, süren cevap kesilir, tampon sıfırlanır; bırakınca (≥ 300 ms) `input_audio_buffer.commit` + `response.create`. Klavye: Space / Enter basılı tut | `engine.ts` (`pressStart`, `pressEnd`), `realtime-voice-bar.tsx` |
| **Sessiz yeniden bağlanma:** bağlantı kurulduktan sonra kopan WebRTC (ICE "failed" ya da 4 sn "disconnected") mikrofonu kapatmadan **aynı oturuma** en çok 3 kez (1, 2, 4 sn) yeniden bağlanır: `POST /api/tutor/realtime-session` `resumeSessionId` ile yeni OpenAI çağrısı, oturum durumunda `callId` değişir, eski çağrı kapatılır, oturumun sesi korunur, talimat "selam verme, kaldığın yerden" (`VOICE_RESUME_RULE`). **Ek dakika ya da kredi yok**: dakikalar bağlantı anından saymayı sürdürür, `/connected` yeniden çağrılmaz. Konuşmanın son 24 satırı (600 karakter) yeni bağlantıya metin olarak yüklenir; son söz öğrencininse öğretmen cevaplar. Ekranda "Yeniden bağlanılıyor...". Bağlanmamış, kapanmış, başkasının ya da 10 kez yeniden bağlanmış oturum açılmaz; hepsi düşerse "bağlantı koptu" ile kapanır, konuşma kaydedilir | `session.ts` (`resumeRealtimeSession`, `REALTIME_RESUME_MAX`), `use-realtime-tutor.ts` (`openPeer`, `lostConnection`) |
| **Sessizlik:** ne öğrenci ne öğretmen konuşmadan (cevap hazırlanırken, bas-konuş basılıyken ve yeniden bağlanırken sayılmaz) **45 sn** → "Hâlâ orada mısın? 15 sn içinde kredini korumak için görüşme kapanacak." + "Devam et"; **60 sn** → yeni bitiş sebebi `idle`: temiz kapanış (hata değil), kredi durur, konuşma kaydedilir; teknik kopma sayılmaz (ilk dakika iade yok) | `idleDecision`, `REALTIME_IDLE_*`, `END_REASONS` |
| **Görüşme sonu kısayolları:** görüşme bitince sohbet akışında (yeni mesaja kadar) ve Geçmiş konuşmalar'da "Sesli görüşme · …" kaydının altında "Bu konuşmadan Kartlar üret · 3 Kredi" ve "Konu Testi çıkar · 4 Kredi" (sayılar `actionCreditCost`). Tıklanana kadar 0 Kredi; bağlantı `/studio/flashcard` ya da `/studio/quiz` `?sohbet=<kimlik>&baslat=1`: stüdyo sohbet kaynağıyla açılır ve üretimi bir kez başlatır (`baslat` adresten hemen silinir, yenilemede ikinci kredi yok). Uçlar `conversationId` alır: konuşma metni sahiplik denetimiyle okunur (öğrencinin, silinmemiş; "Öğrenci: / Öğretmen:" satırları, en çok 14.000 karakter); öğretmen satırları 120 karakterden kısaysa 409 `conversation_not_ready` (kredi ayrılmadan). Kredi, bekleme kartı ve "Yetersiz Kredi" bugünkü stüdyo akışı | `voice-recap.ts`, `voice-recap-chips.tsx`, `conversation-source.ts`, `studio-conversation.ts`, `studio-setup.tsx` (`StudioConversationLine`, `consumeAutoStartParam`) |

Bekçi: `sesli-ogretmen-pro-kalite.test.tsx` (konu kilidi, ardışık sözler, ritim, 1100 ms, kart, ayarlar ve sunucu doğrulaması,
yeniden bağlanmada tek kesinti, bas-konuş, sessizlik, 10 fotoğraf, kısayollar), güncellenen: `ogretmen-v3-hoca.test.ts` (davet
yerine arka plan satırı), `canli-ses-*.test.ts(x)`, `sesli-ogretmen-ui-cila.test.tsx` (saat atlanırken öğrenci konuşuyor sayılır).

## Canlı sesli öğretmen: yazı tabanlı ses motoru (4 Aralık 2026)

Ürün sahibinin istemi: sesten-sese (Realtime, `gpt-realtime-2.1-mini`) cevap motoru kalksın; öğrenci ne sorarsa onun
cevabını alsın, açık ders ya da hazırlık yalnız öğrenci o bağlamdan söz ederse devreye girsin. Motor üç aşamalı ve akışlı:
**yazıya döküm → metin modeli → cümle cümle seslendirme**. Yukarıdaki "pro kalite" tablosundaki davranışlar (ardışık sözler,
bas-konuş, sessizlik, 10 fotoğraf, kartlar, ses ayarları, kısayollar) yeni motorda aynen; o tablodaki `engine.ts`,
`openai-call.ts`, `response.cancel`, `session.update` gibi Realtime adları artık yok. Faturalama değişmedi (dakika 15 Kredi,
ilk dakika bağlantıda, 5 sn koruması, kurucu sınırsız; söz başına kredi yok). Göç yok. Yeniden açmayın:

| Kural | Nerede |
|---|---|
| **Aktif sesli öğretmen yolunda Realtime yok:** WebRTC, veri kanalı, `/v1/realtime`, SDP, `gpt-realtime` yazılmaz (bekçi tarar). Oturum `POST /api/tutor/realtime-session` (SDP'siz), her söz `POST /api/tutor/realtime-session/turn` (çok parçalı form → NDJSON akışı: `stt`, `status`, `filler`, `sentence`, `audio`, `card`, `timing`, `done`, `error`). Tur ancak ilk dakika ödendikten sonra ve ödenen süre içinde işlenir (`turnWindowOpen`) | `voice-turn.ts`, `voice-turn-response.ts`, `voice-turn-request.ts`, `turn/route.ts`, `session.ts` |
| **Yazıya döküm:** `gpt-4o-transcribe`, dil `tr`; yalnız hata olursa `gpt-4o-mini-transcribe` (günlükte). İpucu ders, konu, hazırlık adı ya da örnek terim taşımaz: evrensel terim listesi, 1.500 karakter. Olasılığı düşük kelime `[belirsiz: …]` olarak modele gider (en çok 3). 1,5 sn içinde gelen sözler tek mesaj | `voice-stt.ts`, `stt-prompt.ts`, `VOICE_MERGE_GAP_MS` |
| **Cevap:** amiral gemisi metin modeli (`contentModel()`), akışla, düşünme kademesi **`none`**: gpt-6-luna "minimal" değerini tanımıyor ve sohbet ucunda araç tanımıyla yalnız "none" kabul ediyor (canlı ölçümde araçlı her tur bu yüzden düşüyordu; bekçi `sesli-ogretmen-llm-kademe.test.ts`). Reddedilirse merdivende yukarı, araçla hiçbiri olmazsa araçsız. Yönerge sırası: `TOPIC_FREEDOM_RULE` birebir en başta, sonra `LISTENING_REPAIR_RULE` (ana öğretmen sohbetinin sistem isteminde de), en çok 12 satırlık ana yönerge + `VOICE_HEARING_RULE`, en sonda seçili hazırlık **pasif bilgi** satırı | `voice-llm.ts`, `realtime-instructions.ts`, `teacher/listening-repair.ts` |
| **Araştırma yalnız gerektiğinde:** belirsiz kelime ya da doğrulama isteği → OpenAI web araması (`gpt-4.1-mini` + `web_search`, `OPENAI_VOICE_SEARCH_MODEL`); notuna/belgesine gönderme → öğrencinin belgelerinde arama; ikisi paralel, toplam **4 sn**. Başlarken "Araştırıyor" durumu ve tek bekleme cümlesi ("Bir bakayım.", yalnız ses, geçmişe girmez). Süre dolarsa öğretmen doğrulayamadığını söyler. Model tanımadığı terim için `arastir` aracını da çağırabilir. **Arama ders bağlamıyla sınırlı ve yaşayan kişinin adını/kişisel bilgisini yazmaz** (ölçümde bozuk duyulmuş bir terim aramada gerçek bir kişinin adı ve iş yeriyle eşleşti, öğretmen söyledi): sorgu ders terimi olarak çerçevelenir, kişi/rehber/firma sayfaları kaynak alınmaz, öğretmene giden blok da söylememesini hatırlatır | `voice-grounding.ts` (`webQueryFor`), `voice-speech.ts` (`WEB_SEARCH_INSTRUCTION`) |
| **Seslendirme:** cümle tamamlanınca hemen (`gpt-4o-mini-tts`, aynı anda en çok 3, sıra istemcide), ses ve hız (0.9 / 1 / 1.15) her istekte (ölçüldü: aynı cümle 7,0 / 6,05 / 5,4 sn); üç denemede gelmeyen cümle sessiz kalır, yazısı görünür. Kelimeler cümlenin ses süresiyle eşzamanlı açılır. **Turun ilk parçası** cümle sonu gelmeden 25 karakteri geçmiş ilk virgül / ";" / ":" işaretinde kesilir: ilk sesin süresi cümle uzunluğuyla artıyor (42 karakter ~1,1 sn, 110 ~1,6 sn, 170 ~2,2 sn) | `voice-speech.ts`, `voice-playback.ts`, `speech-pacer.ts`, `spoken-text.ts` (`VOICE_LEAD_CLAUSE_MIN_CHARS`) |
| **Araya girme ve Durdur:** model, arama ve seslendirme tek `AbortController` ile kesilir, kuyruk boşalır, söz okunan kelimede donar; okunmamış metin ne ekrana ne kayda girer. Bas-konuşta mikrofon basılmadıkça kapalı, bırakınca 150 ms kuyruk. Hoparlör sesi yazıya dökülmez (yankı varken ses eşiği yükselir) | `voice-conversation.ts`, `voice-capture.ts`, `voice-vad.ts` |
| **Sessiz başarısızlık yok:** tur en çok 3 kez kredisiz yeniden denenir ("Bağlantı yeniden deneniyor..."), sonra temiz hata cümlesi. Her turda süre noktaları günlükte (`voice_turn_timing`: yazıya döküm, ilk jeton, ilk cümle, ilk ses). Gider satırı `REALTIME_VOICE` (kredi düşmez) | `voice-turn.ts`, `voice-turn-deps.ts` |
| **Tarayıcı:** sessiz ses dosyası `data:` değil `blob:` (CSP `media-src`'de `data:` yok); ses öğesi ilk dokunuşta açılır (iOS) | `voice-playback.ts` |

**Ölçüm (4 Aralık 2026, yerel, canlı anahtar, 38 nadir terim, sentetik soru sesi):** araştırmasız turda sunucuda ilk ses
ortanca ~3,4 sn (yazıya döküm 0,55–1,1 sn, ilk jeton +0,7, ilk parça sesi ~1,4); araştırmalı turda ~6,4 sn. Öğrencinin
sözü bittikten sonra buna istemcinin 1,1 sn sessizlik penceresi eklenir: **2,5 sn hedefi tutmadı.** Bir sonraki kazanç
seslendirmeyi akışla çalmak (ilk baytlar gelince başlatmak). Dakika gideri ~0,012 $ (araştırmasız) – ~0,034 $ (turların
üçte biri web araması), eski Realtime ortalaması 0,044 $; web araması çağrı başına 0,025 $ ile en büyük kalem.

**Dokunulmayan Realtime adları** (yalnız ad, motor değil): kredi kodu `REALTIME_VOICE_MINUTE`, gider kodu `REALTIME_VOICE`,
kokpitteki sesli dakika kartı, eski deneme anahtarı `REALTIME_FREE_TRIAL_ENABLED`. Sözlü Sınav ve sınav içi sesli öğretmen
kendi yazıya döküm ucunu (`/api/learning/oral/transcribe`) kullanır, bu işe dahil değil.

Bekçi: `sesli-ogretmen-yazi-motoru-sunucu.test.ts`, `sesli-ogretmen-yazi-motoru-istemci.test.ts` (konu tarafsızlığı, söz
birleştirme, araştırma açık/kapalı/zaman aşımı, seslendirme kuyruğu, araya girme, bas-konuş yalıtımı, statik tarama, süre
noktaları, faturalama, hata dayanıklılığı), güncellenen `canli-ses-*.test.ts(x)`, `sesli-ogretmen-pro-kalite.test.tsx`,
`sesli-ogretmen-ui-cila.test.tsx`; e2e `canli-ses.spec.ts`, `ogretmen-v3-konus.spec.ts` (sahte mikrofon ve ses, CSP konsolu).


## Canlı sesli öğretmen: dinleme sağlamlığı (10 Aralık 2026) — beklet, dinle, karar ver

Burhan: "söylediğimi algılayamıyor; kesin çözüm bul, gerekirse API'yi değiştirelim". Canlı kayıt (4 ve 8 Aralık, dört
görüşme): öğretmenin sorusundan hemen sonra o sorunun bozuk bir tekrarı, ipucu listesindeki bir dönem adı ve iki harflik
bir kırıntı öğrenci sözü olarak yazılmış ve cevaplanmış; nadir bir kelime beş ayrı biçimde yazılmış. Dört ayrı zayıflık:
yankı, ipucundan uydurma, sözün parçalanması, nadir kelime. Bu bölüm ilk üçünün sağlayıcıdan bağımsız kısmını kapatır;
akışlı yazıya döküm ve anlamdan söz sonu algılama (sağlayıcı kararı Burhan'da) ayrı iştir. Faturalama, uçlar ve
"yazı tabanlı ses motoru" bölümünün öbür kuralları aynen. Göç yok. Yeniden açmayın:

| Kural | Nerede |
|---|---|
| **Öğretmen konuşurken ses algılanınca cevap KESİLMEZ, bekletilir.** Ses durur (`SentenceAudioQueue.hold`, çalıcıda `pause`), gelen cümleler sırada birikir, kelimeler olduğu yerde bekler (`SpeechPacer.pause`). Söz bitince **yoklama turu** gider (aynı tur ucu; öğretmenin az önceki sözü `teacherRecent` ve sesin bekletmeden sonra ne kadar sürdüğü `afterHoldMs` ile). Yankı ya da gürültüyse öğretmen kaldığı yerden sürer, satır hiç görünmez, uyarı çıkmaz. Gerçek sözse araya girme o an kesinleşir (eski cevabın istekleri iptal, kuyruk boşalır, söz bekletildiği kelimede donar) ve yoklama turu aynı istekle cevaba dönüşür (ikinci istek yok). 4 Aralık'ın "ses algılanır algılanmaz kes" kuralı bilerek değişti. Karar beklerken öğrenci yeniden konuşursa yoklama bırakılır, parçalar tek yoklamada birleşir. Yarım söz atılırsa (sessize alma, kip değişimi, kısa bas-konuş) bekletme bırakılır | `voice-conversation.ts` (`hold`, `releaseHold`, `promoteProbe`, `resumeAfterProbe`), `voice-playback.ts`, `speech-pacer.ts`, `use-realtime-tutor.ts` |
| **Dinleme bekçisi** (saf, modelsiz; her yazıya dökülen parça cevaplanmadan önce): "speech" / "echo" / "noise". Yankı yalnız öğretmen o sırada konuşuyorsa aranır: duyulan kelimelerin öğretmenin sözünde aynı sırayla bulunma payı (bulanık kelime eşitliği) ≥ 0,6 ise yankı; ≥ 0,34 ise ancak ses öğretmen susturulduktan sonra en çok 250 ms sürdüyse. Araya girme sözleri ("dur", "bir dakika", "anlamadım" …) öğretmenin metninde geçse de sözdür. Gürültü: boş döküm, tek kelimelik bir-iki harfli kırıntı (şık harfi, kısa sayı ve "ne / bu / şu" gibi cevaplar hariç), ortalama belirteç olasılığı 0,3'ün altındaki en çok iki kelimelik döküm. **Şüphede söz kazanır** (yanlış "yankı" öğrenciyi duymamak demektir; yanlış "söz" yalnız eski davranıştır). Eşikler canlıda ölçülmedi: `voice_heard` günlüğü (karar, pay, güven, süre; söz metni yazılmaz) izlenmeli | `listen-guard.ts` |
| **Söz değilse model ve seslendirme çağrılmaz:** tur `stt` olayını `ignored: "echo" \| "noise"` ile gönderip biter (`voice_turn_ignored`). Birleşen sözde önceki parçanın metni varsa tur o metinle sürer (gerçek söz cevapsız kalmaz). Öğretmen konuşmuyorken gelen gürültü de sessizce düşer (eski "Sesini net duyamadım" uyarısı yalnız gerçekten boş dökümde) | `voice-turn.ts`, `config.ts` (`VoiceTurnEvent`) |
| **Yankı koruması:** öğretmen boşuna bekletildiyse öğretmen konuşurkenki ses eşiği her seferinde 1,5 kat yükselir, en çok 2,25 kat (`raiseEchoGuard`; görüşme boyunca kalır). Normal eşik değişmez | `voice-vad.ts`, `voice-capture.ts` |
| **Yazıya döküm ipucunda yalnız kısaltma** (YKS, KOAH, TBMM …). Sıradan kelimeler (dönem adı, organ, matematik terimi) çıkarıldı: model onları ipucusuz da doğru yazar, kısa ya da gürültülü seste ise ipucundaki kelimeyi "duymuş gibi" yazabiliyor. Listeye sıradan kelime eklenmez (bekçi) | `stt-prompt.ts` |
| Yazıya döküm sonucu ortalama belirteç olasılığını taşır (`confidence`); bekleyen cümlenin üstüne sessiz ses yazılmaz (`heldClip`) | `voice-stt.ts`, `voice-playback.ts` |

Bilinen sınırlar (bu işle kapanmadı): ağır bozulmuş yankı metinden tanınmaz (yalnız zaman kuralı ve yükselen eşik);
sözün yarıda bölünmesi (1,1 sn sessizlik kuralı) ve nadir kelimenin yanlış duyulması akışlı döküm + anlamdan söz sonu
algılama ister; yoklama kararı toplu dökümle ~1-2 sn sürer (akışlı dökümde ilk kelimelerle verilebilir).

Bekçi: `sesli-ogretmen-dinleme-bekcisi.test.ts` (bekçi kararları, sunucu turu, istemci bekletme / sürdürme / kesinleşme,
kuyruk ve hız ayarlayıcısı, yankı koruması, ipucu listesi), güncellenen `sesli-ogretmen-yazi-motoru-istemci.test.ts`,
`sesli-ogretmen-ui-cila.test.tsx` (araya girme artık yoklamayla kesinleşir).

## Güvenlik denetimi (4 Aralık 2026) — 27 madde, sabit süreli sır, köken denetimi, zorunlu CSP

Ürün sahibinin 27 maddelik denetimi. Ödeme (PayTR, RevenueCat), giriş (Supabase, Google/Apple), canlı ses (WebRTC),
Capacitor ve KaTeX akışları korunarak. Göç dosyası **4 Aralık 2026'da canlıya uygulandı** (`cortex-plus/docs/operasyon/goc-kayitlari.md`). Yeniden açmayın:

| Kural | Nerede |
|---|---|
| **Sır karşılaştırması sabit sürede:** `CRON_SECRET` tek yardımcıdan (`cronAuthorized`, `timingSafeEqual`); `=== \`Bearer ${…}\`` yazılmaz (bekçi tarar). PayTR (HMAC) ve RevenueCat zaten sabit süreli | `notifications/cron-auth.ts`, `content-pool/fill-auth.ts` |
| **Şüpheli hareket kaydı:** geçersiz PayTR/RevenueCat imzası, yetkisiz yönetim erişimi (oturumlu ama yönetici değil), anahtarsız cron çağrısı `logSecurityEvent` ile yapısal günlüğe (`security_event`) ve `abuse_events`'e (yeni sinyaller `invalid_signature`, `admin_denied`, `cron_denied`; göç gerekmez, sütun serbest metin). Hız sınırı aşımı zaten kayıtlı. Anahtar, belirteç, imza, çerez, gövde ve ham IP yazılmaz (`sanitizeMeta`, IP özeti, yol sorgusuz). Başka siteden gelen istek edge'de yalnız günlüğe | `security/security-event.ts`, `abuse/record.ts`, `admin/abuse-labels.ts` |
| **Yönetici eylemleri PIN kapısı ister:** `currentAdminActor` / `requireAdminActor` rol + kapı; kapısız rol denetimi (`currentAdminActorForGate`) yalnız kapı sayfasının kendi eylemlerinde. İçerik havuzu yönetim uçları (`adminUserId`) da kapı ister. Kapı çerezi `SameSite=Strict`: başka siteden tetiklenen eylem geçemez | `auth/admin-actor.ts`, `admin/kapi/actions.ts` |
| **CSRF ikinci katı:** ara katman yazma isteğinin (`POST/PUT/PATCH/DELETE`) `Origin`'ini denetler; izinli: isteğin kendi kökeni, `NEXT_PUBLIC_APP_URL`, cortexplus.app, www, `capacitor://localhost`, `https://localhost` (yerelde localhost ↔ 127.0.0.1 aynı port). Başka köken 403 `cross_origin_blocked`, Supabase'e gitmeden. `Origin` yoksa ya da "null" ise karar `SameSite=Lax`'e kalır. Muaf: PayTR geri çağrısı, `/api/webhooks/`, `/api/cron/`, `/api/jobs/`, `/api/csp-report`, e-posta tek tık abonelikten çıkma. Yeni sunucudan sunucuya uç eklenirse muaf listesine gerekçesiyle | `security/csrf.ts`, `supabase/middleware.ts` |
| **CSP zorunlu kipte** (`REPORT_ONLY = false`; 14 Eylül'den beri rapor kipindeydi, son 3 günde kendi akışımızdan ihlal yok, tek rapor Instagram tarayıcısının eklediği Facebook betiği). `report-uri` açık. Önizlemede Vercel araç çubuğu (`vercel.live`) izinli. **Yeni bir dış kaynak (betik, font, iframe, API) eklenirse önce `csp.ts`** — yoksa sayfada sessizce engellenir. Geri almak tek satır | `next.config.ts`, `security/csp.ts` |
| **HSTS açıkça:** `max-age=63072000; includeSubDomains` (alt alan adlarından yalnız `www` web sunuyor; `preload` yok) | `next.config.ts` |
| **Supabase çerezleri** HTTPS'te `Secure`, her zaman `SameSite=Lax`. `HttpOnly` bilerek yok: tarayıcıdaki Supabase istemcisi oturumu çerezden okur (@supabase/ssr tasarımı). Sunucu Vercel'de (`VERCEL=1`), ara katman isteğin protokolünden, tarayıcı `location`'dan karar verir | `supabase/cookie-options.ts` |
| **Yüklemede içerik imzası:** tür bildirilen türden/uzantıdan seçiliyordu; artık içerik de o türün imzasını taşımalı (`contentMatchesMime`: PDF `%PDF-` ilk 1024 bayt, JPEG, PNG, WebP, HEIC `ftyp`, Word/sunu ZIP, düz metinde NUL yok; UTF-16 BOM serbest). Doğrudan yükleme depoya yazmadan, imzalı yükleme ilk okunduğu yerde (`pipeline.ts`, `pdf-ingestion.ts`) `unsupported_type` ile düşer; model ve kredi hattına gitmez. SVG, HTML, EXE, JS zaten izin listesinde yok | `documents/store-upload.ts`, `ingestion-errors.ts` |
| **Seviye kontrolü hız sınırı:** misafire açık ve sınırsızdı. Başlat: kişi 20/dk, misafir IP 40/dk; cevap: kişi 120/dk, misafir 240/dk | `api/level-check/*` |
| **`env.ts` `server-only`:** istemci paketine girerse derleme düşer (yalnız `import type` serbest). Sır taşıyan hiçbir değişken `NEXT_PUBLIC_` değil (bekçi) | `lib/env.ts` |
| **Göç `20261204120000_guvenlik_denetimi.sql` (4 Aralık 2026'da canlıya uygulandı):** 7 eski SECURITY DEFINER işlevinde `search_path = public, pg_temp`; başka kullanıcının kimliğini alan `account_verified`, `referral_counted`, `referral_multiplier`, `increment_prep_view` ve emekli özellik işlevleri istemciye kapalı (yalnız `service_role`); `school_feed`, `school_summary`, `referral_summary` anon'a kapalı. Yalnız yetki/ayar; çağıran her SQL işlevi SECURITY DEFINER, hiçbir RLS politikası kullanmıyor. Kod onsuz çalışır | `supabase/migrations/` |
| **Bağımlılık:** `npm audit fix` (kırıcı değil): cross-spawn (kritik), DOMPurify (tarayıcı paketi) kapandı. Kalan yüksekler: `postcss` (Next 16 major ister), `tar` (yalnız Capacitor CLI, derleme aracı); orta: Sentry/glob (derleme, Sentry major ister). Kullanılmayan `@upstash/ratelimit`, `@upstash/redis` (hız sınırı doğrudan REST), `@testing-library/jest-dom` kaldırıldı | `package.json` |
| **Doğrulanıp sağlam bulunanlar:** her API ucu `getUser()` tabanlı korumadan ya da imzadan geçer (oturumsuz uçlar gerekçeli listede); fiyat her zaman `plans`'tan; Markdown/KaTeX (`trust: false`)/JSON-LD kaçışlı; filtrelere giden kimlikler biçim denetimli, ham SQL yok; hata yanıtları iç ayrıntı taşımaz; bütün tablolarda RLS; git geçmişinde gerçek sır yok (yerel `.env.local` değerleriyle de tarandı); `public/` ve depoda `.env`/yedek/anahtar dosyası yok | `tests/unit/guvenlik-denetimi*.test.ts` |

Bekçi: `guvenlik-denetimi.test.ts` (köken kararı, içerik imzası, başlıklar, çerezler, sabit süreli karşılaştırma, uç kimlik
kapsamı, yönetim koruması, istemci sızıntısı, SECURITY DEFINER durumu, fiyat kaynağı), `guvenlik-denetimi-uclar.test.ts`
(gerçek rota işleyicileri: cron 401 ve kayıt, RevenueCat/PayTR geçersiz imza, yönetim 404/403, PIN kapısı, fiyat
manipülasyonu, seviye kontrolü 429, ara katman 403, zararlı dosya).

## Lansman öncesi iki düzeltme (4 Aralık 2026) — kaynakta olmayan sayı etiketlenir, sağlayıcı kesintisi açık söylenir

Canlı kayıtlardan (7 gün, Vercel çalışma zamanı hataları) ve ürün sahibinin iki kararından. Yeniden açmayın:

| Konu | Kural | Nerede |
|---|---|---|
| **Kaynakta olmayan sayı "Genel bilgiden:" etiketi alır** (ürün sahibinin kararı). Belgeli sohbette (öğrencinin "Yalnızca belgem" demediği mod) hiç bölüm etiketi taşımayan cevapta kaynakta ve soruda geçmeyen sayı, `verifyDocumentAnswer`ın `mixed_mode_missing_sections` kısa devresiyle modele gitmeden reddediliyordu; sistemin bağladığı notta cevap sayfa atfı düşürülerek **etiketsiz** kabul ediliyor, belge bağlanmamış sohbette ise yeniden yazım turu (yavaşlık ve ek maliyet) açılıyordu. Şimdi şüpheli sayıyı taşıyan paragraf kendi satırındaki `Genel bilgiden:` etiketiyle ayrılır, ardındaki belge paragrafı `Belgeden:` etiketiyle yeniden açılır (v3 ekranı genel bölümü ancak o işaretle kapatır), paragraftaki `[n]` atfı kalkar. Kod cümle yazmaz, sayı silmez, atıf eklemez | `document-number-label.ts` (`labelUnsupportedNumberParagraphs`), `chat/route.ts` şüpheli sayı dalı |
| **Hepsi ya da hiçbiri, dar:** yalnız **hiç bölüm etiketi** olmayan cevap; hesap/formül taşıyan paragraf (`=`, `× ÷ · √`, sayılar arası işlem, `$`), tablo, alıntı kutusu, kod ve formül bloğu, belgeyi ya da notu anan paragraf ("belgede 101 yazıyor") varsa **etiketlenmez**, eski sıkı yol aynen sürer (model denetimi / yeniden yazım). Sebep: hesaplanmış sayı kaynakta olmaz ama "Genel bilgi" demek yanlış olur. "Yalnızca belgem" modu ve hazırlık sohbeti değişmedi. Kabul sonucu etiketleyiciden gelir: `localDocumentCheck` etiketli cevabı yeniden okursa ilk etiketten sonrasını genel bölüm sayıp `citation_in_general_part` der (testte sabit) | aynı, `kaynakta-olmayan-sayi-etiketi.test.ts` |
| **Ölçüm:** `document_number_labeled` bilgi kaydı (`console.info`; `logOpsEvent` her şeyi `console.error`a yazar ve Vercel'de hata kümesi gibi görünür). Eski `document_answer_rejected` satırı etiketlenen durumda artık yazılmaz; kalan satırlar gerçek reddi gösterir | `chat/route.ts` |
| **Sağlayıcı kesintisi açık söylenir, boşa yeniden deneme yok** (ürün sahibinin kararı). 30 Kasım'da model hesabının kredisi ~1,5 dk bitti; öğrenci "hazırlık sürüyor, yeniden dene" gördü (sohbette "soruyu biraz daha açar mısın" bile yazılabilirdi) ve ekran aynı işi bir kez daha denedi (kota bitince boşuna). Kota cevabı (429 `insufficient_quota`) görüldüğü **an** `markProviderQuotaSeen()` bu sunucu örneğinde iki dakika hatırlanır (senkron, Redis'e gitmez: kota bitince her örnek kendi düşen isteğinde cevabı zaten görür). `errorResponse` iki dakika içinde `generation_failed` üretirse bunu 503 `ai_provider_unavailable`a çevirir (`generation_failed` kodunu üreten onlarca uç tek yerden: yol etkinliği, stüdyolar, Araçlar); sohbet ve soru çözücü kendi catch'inde `isQuotaExhaustedError(err) \|\| providerQuotaLive()` ile aynı cümleyi söyler | `openai-client.ts`, `guards.ts`, `chat/route.ts`, `solve-run.ts`, `provider-unavailable.ts` |
| **Ekran:** `ai_provider_unavailable` `AUTO_RETRY_CODES`'ta **yok** → `postJsonWithRetry` ve yol etkinliği ekranı kendiliğinden ikinci istek atmaz; "Tekrar dene" açık kalır. Cümle: "Sistem şu an geçici olarak yanıt veremiyor. Birkaç dakika sonra yeniden dene; kredin düşmedi ya da iade edildi." Yeni öğrenci metninde "yapay zekâ", "AI", "OpenAI", "kota" yok (bekçi) | `generation-failure.ts`, `generation-retry.ts` |
| **Dokunulmayan:** kurucuya e-posta (saatte bir) ve `/admin/sistem` satırı olduğu gibi; hız sınırı (geçici 429) kesinti sayılmaz, yedek modele geçilir; belge işleme zaten "Sunucu şu an yoğun… Devam et" der (`ingestion-errors.ts`) | — |

Canlıda 7 günlük kayıttan **ölçülen, düzeltilmeyen**: konu testinde aynı madde iki kez soruluyor (`pedagogy_salvaged`, 3 ayda 14 olay / 7 öğrenci; düşük öncelik); çalışma planı üretimi 23–34 sn örnekleri **ispat değil**: `STUDY_PLAN_GENERATE` ders, podcast senaryosu, konu haritası ve öğretmen analizinin ortak kodu, gerçek yavaşlık `/admin/beta`dan okunur.

Bekçi: `kaynakta-olmayan-sayi-etiketi.test.ts`, `saglayici-kesintisi.test.ts`.

## Yük testi (4 Aralık 2026) — 50 eşzamanlı öğrencide canlı site çöküyor; kök neden büyük olasılıkla veritabanı

Ürün sahibinin kararı: canlı site, ücretsiz hesaplar, gerçek model, bütçe ≤ 5 $. Araç `scripts/yuk-testi.mjs`; koşu hesapları `@yuktesti.cortexplus.test` (ulaşılamaz `.test` adresi, e-posta tetikleyicileri "gönderildi" işaretli; `seed-e2e-users.mjs` ile aynı sessiz hesap kalıbı), 40 Ek Kredi ile açılır, bitince `--remove=<koşu>` siler. Tekrar koşmak: `YUK_TESTI_ONAY=evet node scripts/yuk-testi.mjs --users=50 --ramp=30 --budget=4` (onay değişkeni olmadan koşmaz; Supabase projesi `dgjfyewgrukglsehyntc` değilse durur; maliyet `ai_usage_events`ten 15 sn'de bir okunur, bütçenin %90'ında yeni adım başlamaz).

| Ölçüm | 2 öğrenci (yüksüz) | 50 öğrenci, 30 sn açılış |
|---|---|---|
| Sayfa `/ogretmen` | 4,4 sn, hepsi 200 | p50 18 sn, 23/50 başarısız (18× **504 `MIDDLEWARE_INVOCATION_TIMEOUT`**, 5× istemci 60 sn) |
| Hazırlık sayfası | 1,2 sn | 42/49 başarısız |
| Hazırlık kur | 1,8 sn | p50 84 sn, 1 başarısız |
| Ders ilk ekran / tamamı | 12,8 sn / 99,7 sn | p50 165 sn / 201 sn; 43 dersten yalnız 9'u tamamlandı; 6'sı `generation_busy` sırasında bekledi (503) |
| Konu testi (Araçlar) | 45,8 sn | 45/50 başarısız (çoğu 300 sn'de 504) |
| Kartlar | 22,9 sn | 32/50 başarısız |
| Sohbet ilk söz | 2,5–3,8 sn | ilk mesaj p50 75 sn; ikinci mesaj 24/50 başarısız |
| Gerçek maliyet | 0,043 $ | 0,621 $ (3,27 milyon birim; çoğu istek düştüğü için eksik sayılır) |

**Kanıtlanan:** koşu sırasında Vercel çalışma zamanı kayıtlarında ara katmanın 25 sn'de yanıt vermediği (`/middleware`, 162 olay, çoğu bugün), `canceling statement due to statement timeout`, `upstream request timeout` (`lesson_publish_failed`) ve `Timed out acquiring connection from connection pool` (`exam-prep/create`) var; `openai_failover` hiç yok. Yani tıkanan taraf modelin kendisi değil, **veritabanı ve onu bekleyen ara katman/işlevler**. Sayfa açılışlarının modelden bağımsız düşmesi (modelsiz `/ogretmen`, `/deneme-sinavlari`) bunu tutar.

**Büyük olasılıkla (kanıtlanmadı, panel okunamadı):** Supabase ücretsiz planın küçük hesaplama gücü ve bağlantı havuzu 50 öğrencinin eşzamanlı yazımlarını (ders yazımının kalp atışı, ilerleme yoklaması 4 sn'de bir, kredi ve kayıt yazımları) taşıyamadı. Doğrulama: Supabase paneli → Reports (CPU, bağlantı sayısı) koşu saatinde (12:43–13:00 UTC).

**Açık ve açıklanamayan:** `teacher_quiz_failed … 400 Unrecognized request argument supplied: reasoning_effort` aynı Vercel isteğinde saniyenin altında aralıklarla tekrar edip 300 sn işlev süresini bitiriyor (yüksüz 2 kişilik denemede aynı uç 200 verdi; 29 Kasım'da da 6 kez görülmüştü). `teacher-quiz-run.ts` `ask` işlevi `reasoning_effort`ı `isReasoningModel` denetimi olmadan ekliyor ve çağıran yazılı deneme döngüsü deterministik 400'de sınırsız dönüyor. Neden model bazen bu alanı reddediyor bilinmiyor.

**Açıklandı (aynı gün):** "neden model bazen reddediyor" sorusunun cevabı model merdiveni. Yazılı deneme bir konuda soru alamayınca o konuyu bir sonraki modele geçirir (`model-ladder.ts`: luna → `OPENAI_ADVANCED_MODEL` gpt-4.1 → `OPENAI_STANDARD_MODEL` gpt-4o-mini). gpt-4.1 ve gpt-4o-mini düşünme alanını tanımıyor; yükte luna'nın ilk taslağı düşünce merdiven ikinci basamağa geçti ve her çağrı 400 aldı (400 yedek modele de geçmez). Yüksüz denemede luna ilk seferde yazdığı için hiç görülmedi.

**Sıradaki işler:** (1) Supabase Pro ve hesaplama gücü yükseltmesi, sonra aynı koşuyu 50 kişiyle yeniden (ürün sahibinin kararı: lansmandan hemen önce); (2) ders ilerleme yoklamasını seyreltmek (4 sn → yük arttıkça uzayan). Kod tarafındaki üç iş aşağıdaki bölümde yapıldı.

### Yük dayanıklılığı (4 Aralık 2026) — düşünme alanı, ara katman tavanı, tekrarlı sorgular

Ürün sahibi: "Pro geçişi lansmandan hemen önce; şimdi üç kod düzeltmesi: konu testi döngüsünü kökünden, ara katmana 3–4 sn
tavan, istek başına tekrarlı sorguları temizle; 50 kişilik koşuyu yeniden yapma." Göç yok. Yeniden açmayın:

| Kural | Nerede |
|---|---|
| **Düşünme alanı (`reasoning_effort`) yalnız akıl yürüten modele.** Alanı yazan her çağrı `reasoningEffortFor(model, düzey)` ile yazar (test, ders, podcast, düzeltme ve ek motorlar, soru çözücü); koşulsuz `reasoning_effort:` yazılmaz (bekçi `src`'yi tarar: aynı satırda ya da hemen öncesinde `isReasoningModel(` olmalı). Son kapı istemcide: metin üretimi isteğinde model akıl yürütmüyorsa `reasoning_effort`, `reasoning`, `verbosity` gövdeden çıkar, model başına bir kez `openai_reasoning_field_dropped` günlüğü (yeni bir çağrı yerinin unuttuğunu gösterir) | `model-params.ts`, `openai-client.ts` (`withoutUnsupportedReasoning`) |
| **Ara katman zaman tavanı:** oturum, hesap durumu, profil ve cihaz sorguları en çok **3,5 sn** beklenir; erişim belirteci bitmiş ya da 2 dakikadan az kalmışsa (oturum yenileme, saatte bir) **8 sn**: yenileme yarıda bırakılırsa tarayıcı eski belirteçle kalır, birkaç saniye sonra "zaten kullanılmış" sayılıp öğrenci çıkış yapmış olabilir. Süre dolunca istek **geçirilir** (yönlendirme yok): `x-session-check: skipped` ya da `x-account-check: skipped`, günlükte `middleware_check_timeout` (`step`: user, user_refresh, user_error, gate, device). Geçirmek güvenli: her korumalı sayfa (`requireUser`), her API ucu (`withUser`) ve RLS oturumu kendisi denetler. Bütçe bitmişse yeni sorgu hiç başlatılmaz. Askı/silinmede çıkış isteği takılırsa (en az 0,5 sn tanınır) oturum çerezleri yanıtta silinir. Durum ağa gitmeden çerezden okunur (`sessionCookieState`, yalnız bu projenin `sb-<ref>-auth-token` çerezi) | `middleware-budget.ts`, `supabase/middleware.ts` |
| **API isteğinde ara katman oturum sormaz.** Ara katman API'de hiçbir isteği engellemiyordu, yalnız oturumu yeniliyordu; rota zaten `createClient` + `getUser` ile yeniliyor ve çerezi kendi yanıtına yazıyor. Her API isteği doğrulama sunucusuna iki kez gidiyordu. CSRF ve mağaza ödeme kapısı yine API'den önce çalışır | `isApiPath` |
| **API kapısında (`withUser`) önbellek:** ara katmanın 45 sn'lik oturum kaydı (`sessionGateKey`: etkin, silinmemiş, kurulumu bitmiş; askı, silinme ve profil değişikliği siler) hesap satırı okumasının yerine geçer; "yönetici değil" cevabı 45 sn tutulur (`sessionNotAdminKey`). İkisi tek Redis turunda (`sharedCacheGetMany`); önbellek yoksa eski iki sorgu. **Olumlu yönetici cevabı tutulmaz** (geri alınan yetki gecikmesin); yetki verilince kayıt silinir (`invalidateSessionUserContext`, `grantAdminRow`). Bilinen cevap istemcinin önbelleğine yazılır (`primeNotAdmin`): rotanın sonraki `isAdminUser` çağrısı da RPC'ye gitmez | `guards.ts`, `roles.ts`, `session-keys.ts`, `shared-ttl-cache.ts` |
| **Yol etkinliğinde konunun belge kaydı yalnız açılışta:** kaynak seçimi yalnız açılışta yapılır; kaydetme, notlama, bitirme ve ders yazılırken 4 sn'de bir gelen ilerleme yoklaması bu sorguyu artık yapmaz. Liste (`NODE_NON_START_ACTIONS`) yönlendiricinin `case`leriyle aynı (bekçi) | `node/context.ts` |

Bekçi: `yuk-dayanikliligi.test.ts` (yardımcı, istemci kapısı, kaynak taraması, bütçe, çerez durumu, asılı oturum/hesap sorgusunda tavan, askıda çerez silme, API'de oturum sorulmaması, eylem listesi), `api-kapisi-onbellek.test.ts`, `teacher-quiz-second-pass.test.ts` (gpt-4.1 ve gpt-4o-mini ile test üretilir; eski kodda tam yük testindeki 400 ile düşer), `node-route-contract.test.ts` (açılış dışı eylemlerde `document_topic_nodes` yok).

### Sayfa geçişleri (4 Aralık 2026) — anında eskisi, arkada tazele; anında iskelet

Ürün sahibinin "kendi uygulaman olsa" turundaki kararları (hız → oyunlaştırma → sinematik sırasının ilk PR'ı). Ölçüm
(Burhan'ın Chrome'u, kurucu hesabı): daha önce açılmış ekrana dönmek 1,1–1,9 sn, hazırlık sayfası 1,9–2,2 sn; anında
açılan iki yer iskeleti olan ders sayfası (0,04 sn) ve geri tuşuydu (0,05 sn). Yeniden açmayın:

| Kural | Nerede |
|---|---|
| Açılan ekranlar 5 dakika istemci önbelleğinde (`experimental.staleTimes.dynamic: 300`): dönüş sunucuya gitmeden anında | `next.config.ts` |
| Önbellekten gelen çizim arkada tazelenir: her sunucu çizimi benzersiz `renderId` taşır; bu sekmede daha önce görülmüş kimlik yeniden takılırsa `router.refresh()` (ekranı boşaltmaz). Saat karşılaştırması yok; aynı geçişte kabuk ve sayfa isterse tek yenileme. Kimliği öğrenci kabuğu yükleyicisi (`loadParityShellProps`), ana sayfa, hazırlık sohbeti ve yönetim paneli (`RenderFreshness`) verir. **Yeni bir sunucu sayfası kabuksuzsa ve verisi değişebiliyorsa `RenderFreshness` ekleyin**, yoksa 5 dakika eski görünebilir | `route-freshness.ts`, `sor-shell.tsx`, `render-freshness.tsx` |
| Ana sekmelerde ve hazırlık sayfasında anında iskelet: bkz. "Suspense sınırı" bölümünün 4 Aralık notu | `shell-skeleton.tsx`, altı `loading.tsx` |

Canlı duman testi elle istenen adrese karşı koşabilir (`workflow_dispatch` → `base_url`; PR önizlemesini yayından önce
sınamak için) ve sekme geçişinde tepki/sayfa süresini günlüğe yazar (`sayfa_gecisi`). Bekçi: `ekran-onbellek.test.tsx`,
`authenticated.spec.ts`. Canlıda (#777, test hesabı): daha önce açılan ekrana dönüş 0,11 sn (önce 1,1–1,9), yeni sekmede
ilk tepki ~0,1 sn.

### İlk açılış ağırlığı (4 Aralık 2026) — paket ölçümü ve üç ayıklama

Ölçüm `node scripts/paket-olcumu.mjs` (derlemeden sonra sayfa başına CSS/JS, gzip tahmini). **Yerelde hata takibi adresi
boş olduğu için Sentry ayarı yerel derlemede devreye girmez;** canlıya benzer ölçü için `NEXT_PUBLIC_SENTRY_DSN` sahte
bir adresle ve `SENTRY_AUTH_TOKEN=` boş derleyin (kaynak haritası yüklenmesin). Yeniden açmayın:

| Kural | Nerede |
|---|---|
| Zod'un tarayıcı ayarı zod içe aktarılmadan (`globalThis.__zod_globalConfig.jitless`); zod yalnız onu kullanan sayfanın paketinde. Kök dosyaya (`instrumentation-client.ts`) yeni kütüphane içe aktarmayın: her sayfanın paketine girer | `zod-browser.ts` |
| Sentry'nin performans izleme kodu derlemede ayıklanır (`treeshake.removeTracing`); her yerde `tracesSampleRate: 0`. İzleme açılacaksa önce bu bayrak kapanır | `next.config.ts` |
| Sesli öğretmenin çubuğu ve tahta kartı tembel: tek giriş `realtime-parts.ts`, yükleyici `realtime-lazy.ts` (düz `import()`, Suspense yok); sayfa boşa çıkınca ve "Konuş"a basınca istenir, gelmeden dokunulursa "Sesli öğretmen hazırlanıyor…" satırı. Ders stilleri bu yüzden ana ekrana gelmiyor | `chat-panel.tsx` |

Sonuç (gzip): gerçek Vercel önizlemesinde tanıtım ana sayfası 342 → 310 KB (−%9). Girişli sayfalar önizlemede ölçülemedi;
yerel sahte-adresli derleme (ana ekran ~742 → 686, Stüdyo ~412 → 367 …) iyimser çıktı: aynı yöntem tanıtım sayfası için
268 dedi, gerçek 310. Ana ekran CSS 27 → 26 dosya, 125 → 118 KB. Kalan büyük kalemler: KaTeX (~430 KB çıplak) sohbetin
Markdown'ı yüzünden ana ekranda; zod ana ekrana `message-actions → tutor-reply → check-question → tutor-quant → lesson-claims →
lesson-play` zinciriyle giriyor. **İkisine de dokunulmaz** (Burhan, 4 Aralık 2026: formül sıçraması ve regresyon riski).

### Ders açılışı: "önce dene" kalktı (5 Aralık 2026)

Ölçüm (Vercel `teacher_lesson` günlüğü, yüksüz, normal işlem): öğrencinin ilk kez açtığı (o an yazılan) dersin ilk ekranı
12–29 sn (hızlı işlemde 7–9); ilk jeton ~2,6 sn. Sebep: ilk ekranın ilk bloğu "önce dene" sorusuydu, yazar onu ikinci
sorusu, gerekçeleri ve açıklamasıyla bitirmeden anlatıma geçmiyordu; ayrıca anlatım ön yayımla gösterilip denetlenmiş soru
gelince sorunun arkasına saklanabiliyordu. Ürün sahibinin kararı: **"önce dene" kalksın**. Yeniden açmayın:

| Kural | Nerede |
|---|---|
| Ders kısa anlatımla açılır (ilk ekranın İLK bloğu 'text', 40-90 kelime); ilk ekranın sorusu da öbür ekranlar gibi SON blok, tercihen yaygın yanılgıyı yoklayan doğru/yanlış; soru anlatımın cümlesini geri sormaz, kuralı yeni bir sayıya ya da duruma uygulatır. Şema örneğinin ilk ekranı metin → soru. 1 Ekim'in "ders önce dene ile açılır" kuralı bilerek değişti | `teacher-lesson.ts` (`TEACHER_SYSTEM` AKIŞ 3-4, `SCHEMA`) |
| Yazar soruyu yine başa yazarsa yayın yolu ilk ekranın sorusunu sona alır (`openerCheckLast`; metne dokunmaz, yalnız bloğun yeri). Yapı denetiminde soruyla açılan ilk ekran düşük önem; "her ekran soruyla biter" kuralı ilk ekranı da kapsar ve üstteki cümleyi geri soran ilk soru öbür ekranlar gibi orta önemle işaretlenir | `headerStructureIssues`, `teacher-lesson-run.ts` (`addScreen`) |
| **Ön yayım ekran bitmeden:** okuyucu yazılmakta olan ekranın biten bloklarını verir (`LessonStreamReader.openScreen`); ilk ekranın anlatımı soru yazılırken yayımlanır ve biten her blokla büyür (yalnız büyüyünce yeniden yazılır, sırayla kayda düşer). Büyüme düzeltme sayılmaz (`previewMatches`: gösterilen bloklar denetlenmiş ekranın başıysa eşleşir). Denetlenmemiş soru yine gösterilmez | `lesson-stream.ts`, `teacher-lesson-run.ts` (`previewOpenScreen`, `sendPreview`) |
| Ön yayım `previewPending` taşır: ders ekranında o ekranda "Devam et" yerine "Bu ekranın sorusu hazırlanıyor; sen anlatımı oku." (`QUESTION_PENDING_LINE`); denetlenmiş ilk ekran gelince bayrak düşer, soru ekranın sonunda açılır. Kayıtlı eski derslerin "önce dene" ekranı (`checkFirst`) eskisi gibi çizilir | `node/lesson.ts`, `exam-node/lesson.tsx`, `exam-lesson-steps.tsx` |
| Tanıtım metinleri "önce dene soruları" demez (`/ozellikler`, `/sinav-hazirligi`, "Plus'ın bir ayı", `/llms.txt`). Misafir turunun dört örnek dersi de aynı düzende (5 Aralık 2026): ilk ekran anlatım + formül/kutu ile açılır, sorusu ekranın son bloğu ve anlatımdaki örneği değil kuralı yeni bir sayıya/duruma uygulatır (lise: −5 anlatımda, −7 soruda). Bekçi: `guest-demo-tracks.test.ts` (her ekranın ilk bloğu check değil, son bloğu check). `/e2e/ozel-ders` fikstürünün elle yazılmış dersi bilerek eski düzende kaldı | `guest-tour.ts`, `guest-tracks/*` |

Canlı ölçüm (yerel, onaylı ~0,08 $; eski ve yeni istem aynı anda, normal işlem + düşük düşünme, akış ilk ekranda kesildi): ilk ekranın gösterilebildiği an eski ortanca ~7,5 sn, yeni ~5,3 sn (8 eşli denemenin 8'inde yeni önde). Canlıda bu süreye rota hazırlığı (1–3 sn) ve daha uzun kaynak eklenir. İlk sürümde 8 denemenin birinde yazar ilk ekranı yalnız soruyla açtı, ikisinde soru anlatımın cevabını geri sordu; kural sıkılaştırılınca 8 denemenin 8'i anlatımla açıldı, geri soran soru yok. Ölçüm betiği `tests/unit/_tmp/ilk-ekran-olcum.test.ts` (yerel, git dışı).

Bekçi: `ilk-ekran-erken.test.tsx` (okuyucu, sona alma, istem, yayın sırası, bekleme satırı), güncellenen `lesson-stream-pipeline`, `teacher-lesson`, `lesson-v3-zscore`, `ekran-ici-tekrar`, `paket-h-tekrar-sema`, `lesson-teaching-quality`.

### Bekleme oyunu (5 Aralık 2026) — beklerken kayıtlı tekrar soruları

Ürün sahibinin kararı: "beklemeyi kısalt + oyuna çevir" (ek model maliyeti yok, önceden üretim yok). Hiçbir içerik önceden
yazılmadığı için (3 Aralık) öğrenci `Aç` deyince 10–90 sn bekler; o sürede bekleme kartında bu hazırlığın kayıtlı tekrar
soruları oynar. Yeniden açmayın:

| Kural | Nerede |
|---|---|
| **Yalnız hazırlığa bağlı beklemelerde** (`reviewPrepId`): yol adımı (ders, test, kartlar, doğru/yanlış, soru-cevap …), sözlü kurulumu ve hazırlığın podcast'i. Çalışma Stüdyosu beklemesi hazırlığa bağlı değil: oyun yok, ısıtma kartları eskisi gibi. Kayıtlı içerik açılırken (`reviewSaved`) ve hata ekranında yok | `generation-wait-card.tsx`, `node-generation-progress.tsx`, `open-screens.tsx`, `oral.tsx`, `prep-podcast-session.tsx` |
| **Bekleme 3 sn'yi aşarsa** açılır (`WAIT_REVIEW_DELAY_MS`): anında açılan içerikte hiçbir istek atılmaz, hiçbir şey çizilmez. En çok 3 soru (`WAIT_REVIEW_COUNT`); içerik gelince kart ve oyun birlikte kalkar, yarım soru kaybolur, cevaplanan çoktan kayıtlı | `wait-review-game.tsx` |
| **Sorular:** günü gelenler önce (cevap tekrar takvimini ilerletir), eksik kalırsa hazırlığın günü gelmemiş kayıtlı soruları (yalnız notlanır, takvim değişmez); istemci hepsini `practice: true` ile gönderir, sunucu günü gelmiş olanı yine gerçek cevap sayar. Sınav geçtiyse, kayıt yoksa, özellik anahtarı (`spaced_review`) kapalıysa ya da okuma düşerse boş liste: kart ısıtma kartlarıyla kalır. **Model yok, kredi yok**; notlama sunucuda, cevap anahtarı soruyla birlikte gitmez | `GET /api/learning/exam-prep/review?prepId=&limit=` (salt okuma, `no-store`, en çok `WAIT_REVIEW_MAX` = 5), `review-items-store.ts` `loadWaitReviewItems` |
| Oyun görününce **ısıtma kartları kapanır** (öğrenci yeniden açabilir); oyun hazırlıktaki "Bugünkü tekrar" oynatıcısıyla aynı bileşen (`PrepReviewSession embedded`): kapatma bağlantısı, sayfa başlığı (h1) ve "kalan tekrar" yenilemesi yok, bitince tek satır ("Tekrar tamam · N sorudan M doğru") | `prep-review-session.tsx`, `generation-warmup.tsx` `collapsed`, `prep-review.css` `.cp-review--embedded` |
| **XP yok:** oyunlaştırma (XP = yıldızlar) ayrı PR; bu işte puan, kutlama ve ses eklenmedi | — |

Bekçi: `bekleme-oyunu.test.tsx` (3 sn kapısı, istek, cevap `practice` ile, bitiş satırı, Stüdyo'da istek yok, ısıtmanın kapanması, sunucu seçimi),
`bekleme-oyunu-uc.test.ts` (uç: kimlik, limit, sahiplik, anahtar kapalı, cevap anahtarı yok), e2e `bekleme-oyunu.spec.ts` (375 ve 1280 px, fikstür `/e2e/bekleme`).

### Oyunlaştırma (5 Aralık 2026) — seviye, kutlama, ses, titreşim

Ürün sahibinin kararları (4–5 Aralık): yıldızlar XP olur (tek puan, eski yıldızlar korunur; **ekranda "Yıldız" ve "Seviye N"
adı kalır, "XP" yazılmaz**, Burhan 5 Aralık 2026), kutlama + ses + titreşim,
ses ve titreşim varsayılan açık ve Ayarlar'dan kapatılır (kütüphane, sessiz ortam), abartısız ve şık; haftalık lig yok,
kredi yok. Göç yok. Yeniden açmayın:

| Kural | Nerede |
|---|---|
| **Seviye yıldızlardan:** ayrı puan ya da tablo yok; tüm zamanların yıldız toplamından saf hesap. 1 → 2 için 100 yıldız, her seviye 50 fazla (2 → 3: 150 …); düzenli öğrenci bir ayda ~8. seviye. Ekranda "Yıldız" adı kalır, yanında "Seviye N" | `src/lib/stars/level.ts`, `level-bar.tsx` (Yıldızlar penceresi), profil panelindeki yıldız kutusu |
| **Kazanç olayı tek giriş:** `announceStarsEarned(earned)` (`detail.earned`, bonuslar dahil); sonuç ekranı, video ve günlük tekrar bildirir. Üst çubuk düğmesi ve kutlama katmanı aynı olayda `/api/stars?only=me`'yi tek istekle okur (`fetchMyStars`, 1,5 sn) | `src/lib/stars/events.ts`, `my-stars-client.ts` |
| **Kutlama katmanı** kabuğun her görünümünde (oturum ekranı dahil). Sıradan kazanç: yalnız kısa ton. Seviye atlandı ya da günlük hedef (50) ilk kez geçildi: üstte tek küçük kart (2,8 sn, dokununca kalkar, konfeti ve perde yok). Öncelik seviye > hedef; aynı seviye ve aynı günün hedefi cihazda bir kez (`cp:kutlama`). Hedef geçişi "bugün − kazanç" ile tahmin edilir (bugün sayacı bonusu saymaz, kazanç sayar) | `gamification-host.tsx`, `src/lib/stars/celebration.ts` |
| **Ses ve titreşim tek giriş:** `feedback(kind)` (correct, wrong, complete, goal, levelUp). Sesler tarayıcıda üretilen kısa yumuşak tonlar (dosya ve ağ yok), düşük düzey (`MASTER_GAIN` 0,07) ve süzgeçli, en uzunu < 1 sn; yanlışta tek alçak nota. Titreşim uygulamada telefonun motoru (doğruda "success", yanlışta "warning": 26 Kasım davranışı), web'de destekleyen tarayıcıda çok kısa. Sekme görünmüyorsa çalmaz, aynı tür 200 ms içinde bir kez | `src/lib/feedback/feedback.ts` |
| **Tercih** `cp:ses-titresim` (bu cihaz), varsayılan ikisi de açık; Ayarlar → "Ses ve titreşim" iki anahtar, ses açılınca örnek ton bir kez. Faz 4A'nın `components/arena/feedback-prefs.ts`i (varsayılan kapalı) yalnız geliştirici galerisinde, ürün okumaz | `src/lib/feedback/prefs.ts`, `feedback-settings.tsx`, `ayarlar/page.tsx` |
| **Ses çalan anlar:** test (bu oturumda "Kontrol et"e basılan soru, sonuç belli olunca bir kez; kayıttan kilitli açılan soru çalmaz), ders içi soru (kısmen doğruda ses yok), doğru/yanlış kartı, günü gelen tekrar ve bekleme oyunu (yalnız seçmeli soruda), Çalışma Stüdyosu testi ve D/Y, etkinlik sonu. Stüdyodaki eski "yalnız Plus'a ses" (`studio-sound.ts`) kalktı: ses herkese | `exam-quiz-play.tsx`, `exam-lesson-steps.tsx`, `true-false-focus-card.tsx`, `prep-review-session.tsx`, `studio/*` |
| **"+N yıldız" sayar:** sonuç ekranında 0,6 sn'de yükselir, bitince bir kez hafifçe büyür; ekran okuyucu yalnız son değeri duyar; hareket azaltmada doğrudan son değer. Durum ayrı bileşende (çizim bileşeni durum tutmaz) | `stars-count-up.tsx`, `exam-node/result.tsx` |
| **Biten günlük tekrar yıldızı** (XP yalnız öğrenmeye): o günün son günü gelmiş sorusu cevaplanınca hazırlık başına günde bir kez +10 (`REVIEW_DAY_STARS`; kaynak `prep`, anahtar `review-day:<hazırlık>:<gün>`, yeni kaynak türü ve göç yok). Soru başına yıldız yok; hedefli tekrar (`practice`) sayılmaz. 20 Ekim'in "tekrarda yıldız yok" kuralı bilerek değişti | `review/route.ts` (POST), `rules.ts` |

Bekçi: `oyunlastirma.test.tsx` (seviye eğrisi, kutlama kararı, tercih ve kapılar, ton süreleri, Ayarlar, kutlama katmanı, sayaç, D/Y kartı,
stüdyo, günlük tekrar yıldızı), `stars.test.tsx` (kural listesi), e2e `oyunlastirma.spec.ts` (375 ve 1280 px, iki tema; fikstür `/e2e/oyunlastirma`).

### Günlük görevler ve seri ateşi (5 Aralık 2026)

Oyunlaştırmanın ikinci PR'ı (ürün sahibinin kararları: "günlük görev + seri ateşi", ödül "XP ve seri, kredi yok", "XP
yalnız öğrenmeye", düzen sade). Yeni tablo ve göç yok. Yeniden açmayın:

| Kural | Nerede |
|---|---|
| **Üç görev, hepsi öğrenme adımı:** (1) "Bir etkinlik bitir" (bugün `prep` yıldızı, anahtar `attempt:` / `review:` / `video:`; soru bildirimi, ikiz soru ve tekrar bonusu sayılmaz), (2) bugün günü gelen tekrar varsa "Günü gelen tekrarını bitir" (bitti = `review-day:` yıldızı; bağlantı en çok soru bekleyen hazırlığın `/tekrar`ı), yoksa "Öğretmenle konuş" (bugünkü sohbet yıldızı, 3 mesajdan sonra), (3) "Günlük 50 yıldız" (bonussuz bugün sayacı ya da hedef bonusu yazılmış). Ekran açmak görev değil | `src/lib/gamification/daily-quest.ts` (saf) |
| **Veri öğrencinin kendi kayıtlarından:** bugünkü `star_events` + sınavı geçmemiş hazırlıklardaki günü gelmiş `exam_prep_review_items`. Yıldızlar okunamazsa kart hiç çizilmez; tekrar okunamazsa 0 sayılır | `load-daily-quest.ts` |
| **Ödül:** üçü bitince tek ana düğme "Ödülü al · +20 yıldız" (`DAILY_QUEST_STARS`); kaynak `daily_goal`, anahtar `quest:<gün>` (`award_stars` aynı anahtarı ikinci kez yazmaz). Bitmeden 409 `quest_incomplete`; alınmışsa `stars: 0`; yazım düşerse 503. Kredi yok. Ödül bonus sayılır: "bugün" sayacına ve 50 hedefine girmez | `GET/POST /api/gunluk-gorev` |
| **Kart Seri penceresinin başında** (üst çubuktaki alev düğmesi açar), pencerenin öbür kartlarıyla aynı yüzey (`.cp-jr-week`). Biten görev yeşil işaretli, bitmeyenin yanında gideceği yer (44 px); ödül düğmesi 48 px | `daily-quest-card.tsx`, `journey-dialog.tsx`, `styles/daily-quest.css` |
| **Kazanç olayı bonusu ayırır:** `announceStarsEarned(earned, { todayEarned })`; görev ödülü `todayEarned: 0` verir, kutlama katmanı hedefi yeni geçilmiş sanmaz (seviye atlaması yine kutlanır). Verilmezse hepsi "bugün"e sayılır (eski çağıranlar değişmedi) | `stars/events.ts`, `celebration.ts`, `gamification-host.tsx` |
| **Seri ateşi:** `/api/streak` `activeToday` döner (son etkinlik günü = bugün). Bugün çalışılmadıysa alev sönük (`data-lit="false"`, ekran okuyucu "bugün henüz çalışmadın" duyar); yıldız olayında seri yeniden okunur, sönükken yanarsa alev bir kez parlar (`data-ignite`, 0,7 sn; hareket azaltmada yok) | `sor-shell.tsx`, `record-activity.ts`, `streak/route.ts` |

Bekçi: `gunluk-gorev.test.tsx` (görev kararları, veri okuyucu, uç: 409 / günde bir / 503, kart, ödülün kutlamayı yanıltmaması, seri ateşi),
e2e `gunluk-gorev.spec.ts` (375 ve 1280 px, iki tema: yarım gün, ödül, alev; fikstür `/e2e/ana-ekran?hazirlik=1`, API cevapları test içinde).

### Sinematik geçişler (5 Aralık 2026)

Oyunlaştırmadan sonraki adım (ürün sahibinin kararı: "oyunlaştırılmış + sinematik ama düzen sade"; hareket beklemeye
dönüşmez, önce tepki sonra animasyon). Göç ve yeni paket yok. Yeniden açmayın:

| Kural | Nerede |
|---|---|
| **Sekme geçişi tarayıcının görünüm geçişiyle** (View Transitions): yalnız kabuğun sekmeleri (üst tepsi, telefonun alt çubuğu, Profil) ve "Geri" bağlantısı. Yön sekme sırasından (`tabDirection`: sağdaki sekme ileri = sağdan, soldaki geri = soldan, aynı sekmenin alt sayfasından sekmeye dönüş geri, öbürleri yerinde belirir). Gezinme geçişin içinde `router.push` ile; Next'in `Link`i `preventDefault` edilmiş tıklamada kendi gezinmesini yapmaz | `src/lib/ui/view-transition-nav.ts`, `sor-shell.tsx` |
| **Destek yoksa, "hareketi azalt" açıksa, değiştirici tuş / orta tık varsa, hedef aynı sayfaysa ya da başka siteyse hiçbir şey yapılmaz** (bağlantı bugünkü gibi). Geçiş başlatılamazsa gezinme yine olur | `navigateWithTransition` |
| **Geçiş yeni ekranı en çok 450 ms bekler** (`VIEW_TRANSITION_WAIT_MS`): kabuk ve anında iskelet yeni adresi ekrana işlenir işlenmez bildirir (`usePathCommitted`); ana sekmelerin iskeleti olduğu için yeni ekran hemen gelir. Gelmezse beklenmez | `shell-skeleton.tsx` |
| **Görünüm:** adlar yalnız geçiş sürerken (`html[data-vt]`). Üst çubuk ve alt çubuk yerinde (eski görüntü gizli, yenisi hemen); aktif sekme hapı eski yerinden yenisine süzülür (360 ms, hafif yaylı; tasarım sistemi "aktif cam hap sekmeler arasında kayar"); içerik: eski ekran opak ve yerinde, yeni ekran üstüne 320 ms'de kayarak gelir (28 px). İkisi birlikte kaymadığı için kenarda boşluk açılmaz, `mix-blend-mode: normal` ile parlama yok | `styles/view-transitions.css` |
| **Ders adımı ve test sorusu yalnız girişte kayar** (`useStepEnter`, Web Animations): ileri sağdan, geri soldan, 24 px, 300 ms, opaklık 0,35'ten (yeni adım hemen okunur ve dokunulur). Eski adım beklenmez, durum sıfırlanmaz (yeniden takma yok). Testte kök ve şıklar kayar; sayaç, ilerleme çubuğu ve "Kontrol et" çubuğu yerinde. İlk çizimde ve hareket azaltmada yok | `src/lib/ui/use-step-enter.ts` |
| **Yalnız yol dersinde ve süresiz yol testinde açık** (`stepMotion`; süreli denemede kapalı). Tur, ders sayfası ve fikstürler bugünkü gibi; fikstür `/e2e/canli-defter?gecis=1` açar | `exam-node/lesson.tsx`, `exam-node/quiz.tsx` |

Bekçi: `sinematik-gecisler.test.tsx` (yön, destek/hareket azaltma/değiştirici tuş, bekleme ve üst sınır, adım girişi, bağlantılar, CSS),
e2e `sinematik-gecisler.spec.ts` (375 ve 1280 px, iki tema: geçiş ortada durdurulup görüntülenir, yön ve süzülen hap, çubuklar
yerinde, hareket azaltmada geçiş yok, ders adımı yönü ve yana taşma; fikstür `/e2e/gecis/[sayfa]`).

## Mobil ilk açılış akışı v2 (6 Aralık 2026) — kurdele sahnesi, ~~18 adım~~ 12 adım (10 Aralık 2026), kayda ön dolum

> **10 Aralık 2026'dan beri 12 adım** ve "İlk adım" hesap doğrulanınca başlar: bölümün sonundaki "12 adım ve doğrulanınca
> başlayan ilk adım" tablosu geçerlidir. Aşağıdaki "Adımlar" satırı ve 18 ekrana dair cümleler tarihçedir.

Ürün sahibi rakibin ilk açılış kaydını gösterip "aynı kalitede, kendi çizgimizle, hatta üstüne çık" dedi; ilk tasarımı reddetti
("çok basit, renkler kötü, geçişler vasat altı"), ikinci tasarımı (logonun kurdelesi) onayladı ve "aynı görüntüler ve geçişlerle
kodla" dedi. 4 Aralık'ın üç ekranlı misafir karşılamasının (`native-guest-intro.tsx`, silindi) yerini aldı. Yalnız uygulamada
(`isNativeApp()`), `/kayit` ve `/giris` üstünde, cihaz başına bir kez; web'de hiçbir şey inmez. Göç yok.

**Tasarım tek kaynaktır (ürün sahibi, 6 Aralık 2026: "bu tasarımın aynısı olacak; italik vurgular, her akış buradakiyle aynı;
kurallar site içindi, bu mobil için").** İlk kodlamada site kuralları yüzünden yapılan sapmalar (Figtree, metin yumuşatmaları,
kayıt sayfasında Apple/Google'ın olmaması, Plus etiketinin çıkarılması) geri alındı. Bu akışta sitenin yazı tipi ve metin
kuralları ("Plus'ta" yazılmaz, hatırlatma saati sözü, "tırnaklı başlık yok") **uygulanmaz**; metin, seçenek, ölçü ve geçişler
onaylanan tasarım dosyasından birebir alınır. Uygulamanın geri kalanında o kurallar aynen geçerlidir. Yeniden açmayın:

| Kural | Nerede |
|---|---|
| **Kapı:** akış yalnız uygulamada, yol `FIRST_RUN_PATHS` içindeyse ve görülmediyse (`cp.native.first-run.v2`; eski `cp.native.guest-intro.v1` anahtarı da "görüldü" sayılır) açılır. Bileşen düz `import()` ile yüklenir (Suspense yok). Bitiş: kayıt sayfasının düğmeleri → `/kayit`, giriş sayfasında "E-posta ile devam et" → `/giris`, "Kaydetmeden önce ilk dersi dene" → `/ornek`, Apple / Google ile giriş; hepsi "görüldü" yazar | `native-first-run-gate.tsx`, `first-run-storage.ts` |
| **Adımlar** (`STEP`): karşılama → ad → tanışma → hedef → ayrıntı → sınav tarihi → dersler → zorlanılan yer → 20 sn demo → günlük süre (kadran, 5–120 dk) → kaydırarak kilitle → çalışma saati (gün şeridi, 3 saatlik pencere) → nasıl öğrenirsin → anlatım tarzı → ilk kaynak → ara ekran → plan hazırlanıyor → plan hazır + kayıt sayfası. Atlanabilenler `SKIPPABLE`. Metin, seçenek ve kuralların tamamı saf dosyada; bileşen yalnız çizer | `src/lib/platform/first-run.ts`, `first-run/native-first-run.tsx` |
| **Görünüm bu akışa özel ve kapalı kutu:** bütün kurallar `.cpfr` altında (`first-run.css`), animasyon adları `cpfr-*`. Nötr siyah `#050506`, logonun kurdele paleti (`#FFA45C → #F0508A → #8B5CF6 → #3B82F6 → #22D3EE`), beyaz hap birincil düğme, "an" düğmesi gradyan. Uygulamanın `--cx-*` belirteçleri ve mavi eylem rengi burada kullanılmaz (pazarlama sayfalarındaki gibi ayrı sahne); akış dışına sızmaz | `src/styles/first-run.css`, `first-run/ribbon.tsx` |
| **Dört yazı tipi yalnız bu akışta** (tasarımın kendisi): metin Plus Jakarta Sans (400–700), etiket IBM Plex Mono 500, başlıktaki vurgu kelimesi Newsreader italik 500 (`.h1 .s`, 1,09 em), not kartı ve el yazısı Caveat 600 (`.hw`). Dosyalar depoda (`next/font/local`, 10 Aralık 2026'dan beri; bkz. "Canlı yayın düzeltmeleri"), değişkenler `--font-fr-sans/mono/serif/hand`, kökte `FIRST_RUN_FONT_CLASS`. `layout.tsx` bunları yüklemez; uygulamanın geri kalanı Figtree + JetBrains Mono'da kalır (bekçi `parity-design-system.test.ts`). Kök `line-height: normal` (tasarım tarayıcı varsayılanıyla çizildi; uygulamanın 1,5'i her satırı uzatıyordu) | `first-run/first-run-fonts.ts`, `first-run.css` |
| **Geçişler tasarımın sayılarıyla:** kurdele her sahnede yer/ölçek değiştirir (1,2 sn `cubic-bezier(.22,1,.36,1)`); soru → soru: çıkış 210 ms, başlık kelimeleri 750 ms / 55 ms arayla bulanıklıktan gelir, öğeler 650 ms; kurdele silmesi 950 ms (`WIPE_INTO` adımlarına girerken, içerik 440. ms'de değişir); kilit anında dairesel açılma 800 ms giriş / 650 ms çıkış; daktilo 26 ms/harf. Hareket azaltmada hepsi anında (`reducedMotion()`), akış aynı sırayla çalışır | `native-first-run.tsx` (`LEAVE_MS`, `WIPE_SWAP_MS`, `WIPE_END_MS`, `TYPE_MS`), `first-run.css` |
| **Kök kaymaz:** kurdele katmanı kökten geniş; kök `overflow: clip` (yedek: `onScroll` kökü (0, 0)'a sabitler). `hidden` iken animasyon sürerken dokunulan seçenek odakla kökü 20 px yana kaydırıyordu (gerçek tarayıcı turunda bulundu) | `first-run.css`, `pinRoot` |
| **Metin ve seçenekler tasarımdan birebir** (`COPY`, `SUBS`, `GOALS`, `DETAILS`, `subjectsFor`, `SOURCES`, `DEMO`): "Lise & Yazılı" → 9–12. sınıf; "YKS & LGS Kampı" → TYT, AYT Sayısal / Eşit Ağırlık / Sözel, YDT, LGS; çalışma saati adımı "Hatırlatmayı o saate koyarız"; plan hazırlanırken "Sınav sabahı kağıdı" kartında "Plus" etiketi; "Kaydetmeden önce ilk dersi dene". Tek bilinçli fark: hazırlık satırı "Öğretmeninin anlatım stili ayarlanıyor" (tasarımdaki "Öğretmenin anlatım stilin" dil bilgisi hatası). Bilinen gerçeklik farkları (ürün sahibine bildirildi): hatırlatma yalnız `STUDY_SLOTS` saatlerinden birine yazılır (`reminderHourFor`), sınav sabahı kâğıdı kilitli değil kredilidir, TYT/AYT/YDT seçiminde sınıf bilinmediği için kayıt sihirbazı sınıfı bir kez sorar, YDT ürünümüzde yok | `first-run.ts` |
| **Kayıt ve giriş sayfaları tasarımdaki gibi:** kayıt (`save`): "Çalışma planını *kaydet.*", profil satırı, Apple (yalnız iOS, beyaz) / Google (iOS'ta koyu, Android'de beyaz) / E-posta, hukuki satır; giriş (`login`, karşılamadaki "Giriş yap"): "Tekrar *hoş geldin.*"; çıkış (`exit`). Apple ve Google düğmeleri yalnız `MOBILE_NATIVE_OAUTH` açıkken çizilir (`loadMobileConfig().nativeOAuth`; kapalıyken ölü düğme olmasın). ~~**Kayıt sayfasındaki üç düğme hesabı doğrudan açmaz:**~~ **10 Aralık 2026'dan beri (PR-2) kayıt sayfanın içinde biter**: yaş ve okumalı onaylar sayfada, Apple / Google `/kayit/tamamla` dönüşüyle, e-posta sayfanın ikinci görünümünde ("Mobil doğrudan kayıt" bölümü); giriş sayfasında e-posta da sayfanın içinde (PR-1). Eski kural: cevapları cihaza yazar (`cp.native.first-run.answers.v2`) ve kayıt sihirbazının **hesap adımına** götürür; yaş beyanı ile KVKK / Kullanım Koşulları okuma onayı orada verilir (hukuki zorunluluk, sunucuda da denetlenir; tasarım kuralı değil). Giriş sayfasında Apple / Google `startNativeOAuth` ile doğrudan girer, e-posta `/giris`'e gider. Sihirbaz yalnız boş alanları doldurur; ayrıntılar `GRADE_OPTIONS` / `GOAL_OPTIONS` değerine eşlenir (`DETAILS`, `signupPresetFrom`) | `native-first-run.tsx` (`signIn`, `Sheet`), `signup-wizard.tsx`, `first-run-storage.ts` |
| **Çalışma saati girişten sonra yazılır:** seçilen pencere bir hatırlatma saatini kapsıyorsa ilk girişte bir kez `preferredStudyHour` olarak kaydedilir (`/api/notification-preferences`), yerel hatırlatmalar yeniden kurulur | `first-run-sync.ts`, `native-onboarding.tsx` |
| **Geri:** Android geri tuşu akışın bir önceki adımına döner, ilk adımda çıkış sayfasını açar (`setNativeBackHandler`; kök dinleyici önce onu sorar). iOS kenar kaydırması yok (katmanın geçmişi yok); her adımda sol üstte geri düğmesi | `native-back-intercept.ts`, `native-bootstrap.tsx` |
| **Erişilebilirlik ve dokunma:** kök `role="dialog"`, başlık her adımda odaklanır (`preventScroll`; çerçevesi çizilmez), başlık kelimeleri arasında gerçek boşluk; kadran ve gün şeridi ok tuşlarıyla, "kaydırarak kilitle" klavye / ekran okuyucuda tek basışla çalışır; dokunma hedefleri ≥ 44 px (hazırlık ekranındaki "Atla" tasarımdaki gibi 36 px görünür, dokunma alanı 44 px); titreşim seçimde hafif, kilitte güçlü + başarı | `native-first-run.tsx` |
| **Kenar boşlukları tasarımın ölçüsüyle:** iPhone'da üst = güvenli alan + 11 px (tasarımda 58), alt = ana ekran çizgisi (34; çizgisiz cihazda 14); Android'de web görünümü sistem çubuklarının arasında olduğu için üst ve alt 12 px | `first-run.css` (`--fr-top`, `--fr-bot`) |

Tasarımın 28 ekranı (iOS 390×844: 18 adım, kilit anı, kayıt / çıkış / giriş sayfaları; Android 360×800: 6 ekran) ve kodlanan akış aynı yazı tipleriyle yan yana çizilip karşılaştırıldı; kalan farklar yalnız animasyon anı (kurdele, gradyan kayması, imleç). Yana taşma 0. **Gerçek cihazda denenmedi:**
titreşim, klavye, güvenli alanlar, sistem geri hareketi ve bulanıklık performansı ilk cihaz derlemesinde bakılmalı.
Yerel geliştirme sunucusunda sol alttaki Next göstergesi "Atla" düğmesinin üstüne biner; e2e onu gizler (üretimde yok).

**"Tasarım tek kaynak" kuralının tek istisnası: ürünün gerçekliği (6 Aralık 2026, mağaza incelemesi öncesi, ürün sahibinin isteği).**
Akış üründe olmayan bir şeyi göstermez ya da vaat etmez. Yeniden açmayın:

| Kural | Nerede |
|---|---|
| "Plus" paket etiketi yok (merkezi kredi, 3 Aralık): sınav sabahı kartında `COPY.examSheetCost` (`CREDIT_COSTS.cram_sheet` Kredi), nötr renk. Ders sonundaki "Sınav Sabahı Kağıdı" bağlantısında da "Plus" yerine "İlk açılış 3 Kredi" (`cramCost`; eski `cramLocked` kalktı) | `first-run.ts`, `exam-lesson-steps.tsx`, `exam-node/lesson.tsx` |
| YDT seçeneği yok: YDT için kazanım listesi ve ayrı yol yok. İlk açılışın YKS ayrıntısından ve resmî kurulumun alanlarından ("Dil (TYT + YDT)", yalnız TYT kuruyordu) kalktı; sınav düğmesi "YKS (TYT · AYT)". `YksAlan` türü ve kurulum ucu eski kayıtlar için "dil"i tanır; listede olmadığı için `?alan=dil` yok sayılır, saklı ilk açılış cevabındaki "dil" boş sayılır | `first-run.ts`, `yks-alan.ts`, `official-setup-flow.tsx` |
| Saat ekranı hatırlatma vaat etmez ("Şeridi sürükle, çalışma saatini seç."). Altındaki satır (`reminderLine`) yalnız gerçekten kurulan yerel hatırlatmayı söyler: pencere 18:30 / 19:00 / 20:00 / 21:00'dan birini kapsıyorsa "Hatırlatma 19:00 · bildirimlere izin verirsen gelir.", kapsamıyorsa "Bu saatlerde hatırlatma gelmez…" | `first-run.ts`, `native-first-run.tsx` |

Bekçi: `magaza-gerceklik-farklari.test.ts`.

Bekçi: `mobil-ilk-acilis-v2.test.tsx` (metin ve seçeneklerin tasarımla birebirliği, eşlemeler, mutlu yol sahte saatle, demo kilidi, geri tuşu,
kayıt / giriş / çıkış sayfaları ve düğme sırası, OAuth kapalıyken yalnız e-posta, kapı koşulları, dört yazı tipi, CSS süreleri), e2e `mobil-uygulama.spec.ts`
(akış baştan sona → kayıt sayfası → hesap adımı ve ön dolum; hareket azaltmada → örnek ders; "Giriş yap" sayfası; ikinci açılışta yok).

### 12 adım ve doğrulanınca başlayan ilk adım (10 Aralık 2026)

Ürün sahibinin beş maddelik istemi: eski sözler temizlensin, hesap açılmadan yükleme / üretim başlamasın, saat ekranı gerçek
hatırlatmayla birebir olsun, 18 ekran 10–12 adıma insin, karşılamadaki gri satır okunur olsun. Çekirdek ekranlar (karşılama, ad,
hedef, sınıf/sınav, hocanın kuralı, günlük süre, hedefi kilitle, çalışma zamanı, plan hazır, planı kaydet), kurdele geçişleri ve
titreşimler aynen. Göç yok. Yeniden açmayın:

| Kural | Nerede |
|---|---|
| **12 adım** (`STEP`, `STEP_COUNT`): karşılama → ad → hedef → sınıf/sınav → sınav & dersler → hocanın kuralı → günlük süre → hedefi kilitle → çalışma zamanı → öğretmen stili → ilk adım → plan. Tanışma ve "hepsi bu kadar" ara ekranları kalktı: selam ad ekranındaki baloncukta, ad yazılınca "Merhaba Elif, tanıştığımıza sevindim…" (`teacherGreeting`). "Sınava kalan" ile "zorlandığın dersler" tek ekranda (`focus`; tarih zorunlu, dersler isteğe bağlı, düğme "Devam · N ders", hap 44 px, kısa adlı tarih hapları `EXAM_DATES.short`). "Zorluklar" ve "Öğrenme biçimi" anketleri kalktı (veri hiçbir yerde kullanılmıyordu; eski kayıttaki değerler atılır). Plan adımı önce kurulur (halka ~6 sn, "Atla"), halka dolunca kurdele perdesiyle plan kartı açılır (`ui.phase` `build` → `plan`, kökte `data-phase`); plan kurulurken geri yok | `first-run.ts`, `native-first-run.tsx` |
| **Metinler:** karşılama çağrısı `WELCOME_CTA` ("25 Kredi Hediye · Hemen Başla"); plan hazırda "Kaydetmeden önce örnek dersi incele" → `/ornek` (0 Kredi); denemedeki etiket "Sıradan çözümler · 49 N"; kayıt sayfası "Hesabın doğrulanınca 25 Kredi Hediye yüklenir." Mobil açılış ve kayıt dosyalarında (`src/app/kayit`, `src/components/native`, `first-run*.ts`, `first-run.css`) kartsız giriş, bedava ilk ders, "ilk dersi dene", "hesap açmadan dene" ve teknoloji etiketi yazılmaz; kayıt sihirbazının "AI öğretmenin…" başlıkları "Öğretmenin…" oldu | `first-run.ts`, `signup-wizard.tsx` |
| **Hesap açılmadan hiçbir şey yüklenmez ya da üretilmez.** "İlk adım" ekranı (Fotoğraf çek / Dosya yükle / Hazır müfredattan seç) yalnız seçtirir: "Seçimini saklarız. Hesabın açılıp doğrulanınca ilk dersin bununla başlar." Seçim yalnız "Planımı kaydet"te saklanır (`cp.native.first-run.start.v1`, 7 gün; `saveFirstRunStart`) ve plan kartında "İlk adım · Hesabın doğrulanınca başlar" diye görünür | `first-run-start.ts`, `first-run-storage.ts` |
| **Doğrulanınca kendiliğinden başlar** (giriş sonrası açılış, `native-onboarding.tsx` adım 3): seviye ve "İlk adımı şimdi at" sorulmaz. `/api/app/onboarding` artık `verified` (`app_metadata.email_unverified` yok; kullanıcı okunamazsa false) ve `createdAt` döner. Doğrulanmamışsa "Önce e-postanı doğrula" kartı (Doğruladım / E-postayı yeniden gönder / Sonra); ekran görünürken 5 sn'de bir ve uygulamaya dönülünce yeniden bakılır, doğrulanınca oturum belirteci tazelenir. Doğrulanınca: fotoğrafta kamera bir kez kendiliğinden açılır, hazır müfredatta kurulum açılır (`firstStepPlan(...).curriculumHref`; bildirim izni sorulmadıysa önce o), dosyada seçici tek dokunuşla (tarayıcı dokunuşsuz açtırmaz) ve seçilince hemen geçer. Seçilen sayfa/dosya sunucuya burada gitmez: `holdGuestDocuments` → kurulumun materyal adımı (orada kendiliğinden eklenir, belge kredisi orada düşer). "Sonra" denirse açılış bitmiş sayılır ama seçim bekler; sonraki açılışta yalnız bu adım açılır (`startOnly`) | `native-onboarding.tsx`, `api/app/onboarding/route.ts` |
| **Seçim yalnız yeni hesaba uygulanır:** hesap, seçimin saklandığı andan (10 dk saat payıyla) sonra açılmış olmalı (`startBelongsToAccount`); aynı telefonda var olan hesabıyla giren başkası görmez, kayıt silinir | `first-run-start.ts` |
| **Karşılamadaki gri satır** ("Notunu yükle.") kurdelenin üstünde `#cbd5e1` + koyu hale; altındaki beyaz satırla sıra korunur. Öbür ekranların gri satırı aynen `#85858f` | `first-run.css` (`.cpfr.a-hero .h1 .g`) |
| **Kısa ekranlı telefon (≤ 700 px yükseklik):** plan kartının hafta çubukları gizlenir, aralıklar daralır; kart 375 × 667'de kaydırmadan sığar (haftalık toplam kartta yazılı) | `first-run.css` (`.pc`, `.wk`) |

Bekçi: `mobil-acilis-5-duzeltme.test.tsx` (yasaklı ifadeler dosya taramasıyla, kredi modeli metinleri, ilk adımın saklanması ve süresi,
doğrulama kartı → kendiliğinden başlama: hazır müfredat / kamera / dosya, eski hesap, "Sonra" ve yalnız ilk adım, uç gerçek koduyla),
`mobil-ilk-acilis-v2.test.tsx` (12 adımın sırası, odak ekranı, plan kurulurken geri yok, "Atla" perdesi), e2e `mobil-acilis-12-adim.spec.ts`
(375 × 667 ve 390 × 844: her adımda yana taşma yok, ana düğme ekranda, düğmeler ≥ 44 px, ilk adım yalnız "Planımı kaydet"te saklanır).

## Mobil açılış ve giriş kırıkları (10 Aralık 2026, PR-1)

Burhan'ın Android telefonundaki 118 saniyelik ekran kaydından: ilk 2 sn simsiyah, karşılamanın ana düğmesi 11. saniyede,
"Giriş yap" sayfası ekranın sağında yarım ve arkadaki yazı üstüne çiziliyor, uygulamada web giriş sayfası ve çerez bandı,
hesabı olan öğrenciye eski karşılama, bildirim izninden sonra ekran kilitli. Mobil kalite paketinin ilk PR'ı (6 sıralı PR).
Yeniden açmayın:

| Kırık | Kök neden | Kural | Nerede |
|---|---|---|---|
| İlk 2 sn simsiyah, içerik parça parça | Kabuk hidrate olur olmaz yerel açılış ekranını kapatıyordu; ilk açılış akışı (ayrı parça, sonra iner) ve giriş sonrası karşılama henüz çizilmemişti | Açılış ekranı ilk anlamlı boyamada kalkar: kabuk iki kare sonra `splashBootReady`, ekranı tutmak isteyen parça (`holdSplash`: ilk açılış akışı, giriş sonrası karşılama) ilk karesi boyanınca bırakır. Üst sınır 4 sn (yerel `launchShowDuration: 4000` + sayfada aynı sınır): sayfa hiç gelmese de ekran kalkar, çevrimdışı ekranı görünür. `launchAutoHide: false` yerine bilerek `true`: üst sınır yerel tarafta dursun. Zemin #050506 (akışla aynı; ikonlar ve açılış görselleri `scripts/mobile-assets.mjs` ile yeniden üretildi). **Yeni yerel derleme ister** | `native-splash.ts`, `native-bootstrap.tsx`, `capacitor.config.ts` |
| Ana düğme 11. saniyede; sayfa sağda yarım, arkadaki yazı üstüne çiziliyor, kapanınca karartma kalıyor | Ekran kartı yükü (ölçüldü: 360×800, DPR 2,75): 34 katman, ~151 MB; 3 sn'de 173 yeniden çizim (her karede: düğmenin arka plan konumu animasyonu, ışık atımlarının `stroke-dashoffset`'i), iplik başına ayrı animasyon 11 katman (~50 MB), akışın altındaki kayıt sayfası ~42 MB. Zayıf GPU'da döşemeler yetişmeyince parçalar eksik ya da bayat çiziliyor | Karşılama her karede yeniden çizdirmez: düğmenin gradyanı kayan sözde öğe (`transform`), iplikler tek katman dalgalanır, atımlar `offset-path` ile kayan küçük katmanlar; akış açıkken gövdenin öbür çocukları `visibility: hidden; content-visibility: hidden`. Sonra: 19 katman, ~65 MB, 3 sn'de 0 yeniden çizim. Yeni bir sürekli animasyon eklerken yalnız `transform`/`opacity`; arka plan konumu, SVG çizgi kesiği ve büyük filtre animasyonu yazılmaz | `first-run.css`, `ribbon.tsx`, `native-app.css` |
| Sayfa (sheet) | — | Tek konum (alt), tek hareket: aşağıdan yukarı 380 ms, aynı yoldan iniş 360 ms (`sheetOut`), sonra kalkar. Açıkken `.top`/`.st`/`.bot` `inert`, karartma ve sayfa her şeyin üstünde (z 20/21). Android geri tuşu ve Esc kapatır; odak açan öğeye, kilit kalktıktan sonra döner (dokunuşla açılınca açan öğe olaydan gelir). Klavye açılınca sayfa görünür alanın üstünde (`--fr-kb`, `visualViewport`) | `native-first-run.tsx` (`openSheet`, `closeSheet`) |
| Uygulamada e-posta girişi web sayfasına düşüyordu | — | "Giriş yap" sayfasında "E-posta ile devam et" sayfanın ikinci görünümünü açar (e-posta, şifre göster/gizle, "Şifremi unuttum", "Giriş yap"; hata alanın altında Türkçe; basınca aynı karede "Giriş yapılıyor…"). Giriş mantığı tek kancada (`usePasswordSignIn`: şifreyle giriş, doğrulanmamış hesap, Google ile açılmış hesap ipucu); web `/giris` de onu kullanır. Uygulamada `/giris`, `/kayit`, `/sifremi-unuttum`, `/sifre-yenile` açılırsa pazarlama kabuğu çizilmez: yan panel, "Ücretsiz dene" ve ana sayfa bağlantıları `data-web-only`; görünüm koyu zemin ve beyaz hap düğme (`native-app.css`) | `use-password-sign-in.ts`, `premium-auth-shell.tsx`, `signup-premium-shell.tsx` |
| Çerez bandı klavyenin üstünü ve ana ekranı örtüyordu | — | Uygulamada bant hiç çizilmez; hesaptaki tercih de uygulamada geri yüklenmez, analitik izin verilmedikçe kapalı (PostHog yüklenmez); tercih Ayarlar'dan bugünkü pencereyle değişir. Çerez metinleri bandın her yerde gösterileceğini söylemiyor (hukuki metin değişmedi). Bant için ayrılan sayfa alt payı uygulamada yok | `cookie-banner.tsx`, `legal-consent.css`, `native-app.css` |
| Hazırlıkları olan öğrenciye "Hangi sınava hazırlanıyorsun?" | Karar yalnız cihazdaki işarete bakıyordu (yeni telefon, yeniden kurulum) | `onboardingSteps` (saf): hazırlığı varsa (`/api/app/onboarding` `hasPrep`; deneme ve hedef kaydı sayılmaz), profilinde sınıf ve hedef birlikte doluysa ya da ilk açılış cevapları bu cihazdaysa seviye ve ilk adım sorulmaz, yalnız bildirim adımı kalabilir (izin sorulabiliyorsa). Profil ya da hazırlık sayısı okunamazsa seviye açılmaz. Karar ana ekran çizilmeden: soğuk açılışta açılış ekranı tutulur, sayfa içi geçişte karar beklenirken opak örtü (`.cx-nob-cover`; senkron yansı `cp.native.onboarding.done`). Kalan ekranlar ilk açılışın dilinde (zemin #050506, beyaz hap düğme) | `native-onboarding.ts`, `native-onboarding.tsx`, `api/app/onboarding` |
| "İzin ver"den sonra iki düğme de kapalı, geri tuşu çalışmıyor | `finish()` `try/finally`'sızdı, izin isteği ve `register()` süresiz bekleniyordu; açılış katmanı geri tuşunu dinlemiyordu | İzin en çok 3 sn, kayıt en çok 2 sn beklenir (`withTimeout`); süre dolunca akış kapanır, istek ve kayıt arkada sürer (izin sonradan gelirse cihaz kaydedilir). "Şimdi değil" ve Android geri tuşu her an kapatır (izin beklenirken de); ilk kapanış kazanır. Düğmeler `finally` ile açılır; cihaz işareti beklenmez | `native-push.ts`, `with-timeout.ts`, `native-onboarding.tsx` |

Bekçi: `android-ilk-acilis-kiriklari.test.tsx` (açılış ekranı tutma/bırakma/üst sınır, ekran kartı kuralları, sayfa hareketi, çerez bandı,
karar tablosu, izin süreleri), `native-acilis-akisi.test.tsx` (hesabı olan öğrenci, örtü, asılı izinde "Şimdi değil" ve geri tuşu),
`mobil-ilk-acilis-v2.test.tsx` (e-posta görünümü, Esc ve odak dönüşü, geri tuşu), e2e `mobil-uygulama.spec.ts` (360×800 ve 390×844: düğme
600 ms içinde, sayfanın konumu ve kilidi, klavyede düğme görünür, bant ve PostHog yok, hazırlığı olana karşılama yok, köprü taklidiyle asılı
izin; web'de pazarlama kabuğu ve bant bugünkü gibi). Ölçüm betiği yerel (`LayerTree` + `Tracing`, depoda değil).

## Mobil doğrudan kayıt (10 Aralık 2026, PR-2) — 12. adımın sonunda kayıt sayfanın içinde biter

Mobil kalite paketinin ikinci PR'ı. 6 Aralık'ın "Kayıt sayfasındaki üç düğme hesabı doğrudan açmaz, sihirbazın hesap
adımına götürür" kuralı **bilerek değişti**: öğrenci 12 adımdan sonra ikinci bir formla karşılaşmaz. Göç yok, hukuki
metin değişmedi (onay kuralı ve metinler aynı). Yeniden açmayın:

| Kural | Nerede |
|---|---|
| **Onay kuralı tek yerde:** yaş beyanı (önceden seçilmez; 18 altıysa veli izni), KVKK "okudum ve anladım", Kullanım Koşulları "okudum ve kabul ediyorum"; ikisi ayrı ve okumalı (`ReadGate`). Sıra yaş → KVKK → Koşullar, iletiler sihirbazdakiyle aynı. Web kayıt sihirbazı ve uygulama aynı işlevleri okur (`signupConsentIssue`, `signupConsentEvidence`, `signupAcceptance`) | `src/lib/legal/signup-consent.ts` |
| **"Planını kaydet" sayfası** (yalnız uygulamada): profil satırı, gerekirse tek soru (aşağıda), yaş ve iki okumalı onay, sonra düğmeler (iOS Apple / Google / E-posta, Android Google / E-posta; Apple ve Google yalnız `MOBILE_NATIVE_OAUTH` açıkken). "Devam ederek kabul etmiş olursun" satırı kayıtta yok (onay açık), girişte kalır. Eksik varsa düğme çalışır ama iş başlamaz: eksik satır kırmızı çerçeveyle vurgulanır, oraya kaydırılır, altında ileti; öğrenci düzelttikçe vurgu bir sonrakine geçer | `native-first-run.tsx` (`signupGapFor`, `requireSignupReady`), `first-run.css` (`.cs`, `.cr`) |
| **Tek soru:** ayrıntı sınıfı söylemiyorsa (YKS'de TYT ve AYT) sayfada "Kaçıncı sınıftasın?" (11. sınıf · 12. sınıf · Mezun; kayıttaki `GRADE_OPTIONS` değerleri). Cevap `answers.grade`'e yazılır; soru seçimden sonra da görünür kalır (öğrenci seçtiğini görür, değiştirebilir; `signupAsksGrade`); ayrıntının sınıfı varsa (lise, LGS, üniversite, KPSS…) soru yok ve cevap ayrıntıyı ezmez | `first-run.ts` (`SIGNUP_GRADE_CHOICES`, `missingSignupField`, `signupAsksGrade`) |
| **Yük web sihirbazının biçiminde:** cevaplar + onaylar `SignupPayload`'a çevrilir (avatar varsayılan, davet kodu sekmeden ya da adresten); cevaplar ve ilk adım düğmeye basılınca saklanır (giriş sonrası açılış okur) | `first-run-signup.ts` |
| **Apple / Google ile kayıt:** yük web'deki Google kaydıyla aynı yere bırakılır (`cortex-signup-payload`), sistemin güvenli penceresi `/kayit/tamamla` dönüşüyle açılır (`startNativeOAuth(provider, "/kayit/tamamla")`); dönüşte bugünkü tamamlama sayfası profili ve onay kayıtlarını yazar | `native-first-run.tsx` (`signUpWith`) |
| **E-postayla kayıt sayfanın içinde:** "E-posta ile devam et" onaylar tamsa sayfanın ikinci görünümünü açar (e-posta, şifre + göster/gizle, kurallar). Zayıf şifre ve tek kullanımlık adres istek atmadan alanın altında söylenir. Hesap `/api/auth/signup` ile açılır, öğrenci şifresiyle girer, kayıt `completeSignupWithRetry` ile tamamlanır, akış kapanır ve ana ekran (`redirectTo`) açılır; sihirbaz açılmaz. Hesap açılıp giriş olmazsa giriş görünümü e-postayla dolu açılır; profil yazılamazsa `/kayit/tamamla` bırakılan yükle yeniden dener | `native-first-run.tsx` (`emailSignUp`) |
| **Ortak hesap açma ve tamamlama:** `createEmailAccount` (5xx ve ağ kopmasında bir kez daha; 4xx sunucunun iletisi; "signed-in" / "created" / "error") ve `completeSignupWithRetry` ("Oturum bulunamadı." en çok 6 kez, 400 ms). Web sihirbazı ve `/kayit/tamamla` da bunları kullanır (kopya yok) | `src/lib/auth/email-signup.ts`, `finish-signup.ts` |
| **Okuma penceresi akışın üstünde:** uygulamada akış açıkken arkadaki sayfa gizlenir (PR-1); okuma penceresinin taşıyıcısı bu kuraldan muaf ve z-index 140/141. Pencere açıkken Esc ve Android geri tuşu yalnız pencereyi kapatır, kayıt sayfası yerinde kalır | `native-app.css`, `native-first-run.tsx` (`back`) |
| Şifre alanının etiketi yalnız alana bağlı (`htmlFor`): göz düğmesi etiketin içinde olunca alanın adı "Şifre Şifreyi göster" oluyordu (giriş görünümünde de) | `native-first-run.tsx` |

**Kurucunun işi (kod değil):** Apple ve Google ile kayıt, giriş gibi `MOBILE_NATIVE_OAUTH=on` ister; önce Supabase'de
yönlendirme izni ve Apple sağlayıcısı (`cortex-plus/docs/delivery/MOBIL-MAGAZA-TESLIMAT.md` §5). Anahtar kapalıyken
uygulamada yalnız e-postayla kayıt görünür.

Bekçi: `mobil-dogrudan-kayit.test.ts` (onay kuralı ve iletiler, ortak hesap açma ve tamamlama, cevap → yük, tek soru),
`mobil-ilk-acilis-v2.test.tsx` (eksik onayda iş başlamaz ve vurgu; Apple yükü bırakıp `/kayit/tamamla` ile açılır; e-postayla
kayıt sayfanın içinde biter ve ana ekran açılır; TYT'de sınıf sorusu; okuma penceresi açıkken geri tuşu), e2e `mobil-uygulama.spec.ts`
(390×844 baştan sona: eksik vurgusu, onaylar, istek gövdesi ve sunucu hatası sayfada; 360×800 ve 390×844: okuma penceresi
görünür, eksik satır ekranda, dokunma ≥ 44 px, klavyede "Hesabımı aç" görünür).

## Öğretmen karakterleri (10 Aralık 2026, PR-3) — Aras, Bilge, Duru: üslup ve ses birlikte

Mobil kalite paketinin üçüncü PR'ı (Burhan'ın kararı: öğrenci sesin cinsiyetini değil öğretmenin **kim olduğunu** seçer).
4 Aralık'ın canlı sesli öğretmendeki "Kadın Hoca / Erkek Hoca" seçimi ve 6 Aralık'ın ilk açılış 10. adımındaki "Öğretmenin
nasıl anlatsın?" (anlatım stili) seçimi **bilerek değişti**. Göç yok. Yeniden açmayın:

| Kural | Nerede |
|---|---|
| **Tek kaynak:** üç karakter (Aras net ve öz, Bilge sakin ve sabırlı, Duru canlı ve neşeli), her birinde ad, etiket, tarif, üslup satırı (≤400), kısa hâli (≤160), ses, ton, örnek cevap (≤2 cümle) ve örnek sesi. Üslup satırı yalnız üslubu söyler (cümle uzunluğu, tempo, benzetme, takdirin biçimi); doğruluk, kaynak, sayı, kredi, sınav sözü geçmez (bekçi tarar). Robotik açılış yasağı ve sıcak takdir kuralları her karakterde geçerli | `src/lib/teacher/characters.ts` |
| **Varsayılan Bilge = bugünkü davranış:** üslup satırı boş, ses `marin`, ton `TUTOR_SPEECH_STYLE` (metin bayt bayt aynı, artık `characters.ts`'te; `speech.ts` yeniden dışa verir). Seçimi olmayan öğrencinin sohbet istemi, sesli öğretmen yönergesi, Eğitmene Sor ve Farklı anlat istemi ve ses önbelleği anahtarı (`<model>|marin|tutor|metin`) birebir aynı. Aras ve Duru üstüne satır ekler; seslendirme üslubu `tutor:aras` / `tutor:duru` (kendi anahtarları) | `speech.ts` (`tutorSpeechStyle`, `SpeechStyle`) |
| **Saklama:** hesap düzeyinde tercih sütunu yok (`learning_preferences` hazırlığa ait); göç yazmamak için seçim oturum kaydının kullanıcı bilgisinde (`user_metadata.teacher_character`, `PATCH /api/teacher/character`, öğrencinin kendi oturumuyla). API kapısı kullanıcı bilgisini zaten okuduğu kullanıcıdan verir (`ApiContext.userMetadata`; ek istek yok). Değer güvenlik ya da ödeme kararına girmez. Bu cihazda yansısı: canlı sesli öğretmenin ses ayarı (her karakterin tek sesi) | `api/teacher/character`, `guards.ts`, `character-client.ts` |
| **Bağlandığı yerler:** ana ve hazırlık sohbeti (üslup satırı `TOPIC_FREEDOM_RULE`, korkuluk ve `CHAT_NATURAL_VOICE`'tan SONRA; hazırlık sohbetinde öğrenci satırlarına), Eğitmene Sor ve adımı Farklı anlat (kısa hâli), "Sesli oku" (`/api/tutor/tts`: ses ve ton hesaptaki seçimden), canlı sesli öğretmen (yönergeye üslup satırı, cümle seslendirmesine karakterin tonu; ses listesi karakterlerden) | `chat/route.ts`, `coach/route.ts`, `reexplain/route.ts`, `tutor/tts`, `realtime-instructions.ts`, `voice-speech.ts`, `session.ts` |
| **Girmediği yerler:** ders, test, kart, doğru/yanlış, podcast, video ve deneme motorları (ortak, denetimli içerik; bekçi bu dosyalarda karakter satırı arar) | — |
| **Canlı sesli öğretmen:** `REALTIME_VOICE_OPTIONS` karakterlerden türer; sunucu yalnız karakter seslerini kabul eder (`marin`, `cedar`, `coral`). Eski kayıtlı tercih kaybolmaz: `marin` Bilge'nin, `cedar` Aras'ın sesi. Ses ayarları penceresinde "Öğretmenin sesi" yerine karakter seçici (ad, etiket, "Dinle"); hız ve Bas-Konuş aynen; seçim sonraki görüşmede ve hesaba da yazılır | `config.ts`, `realtime-voice-settings.tsx`, `realtime-voice-bar.tsx` |
| **İlk açılışın 10. adımı:** adım sayısı 12 kalır; `STEP.style` karakter seçer ("~Öğretmenin/nasıl biri *olsun?*", "Sesini dinle, sana uyanı seç. İstediğin an değiştirirsin."). Yatay şeritte üç kart (kaydırma, dokunma, ok tuşları; radyo grubu), varsayılan Bilge ortada; görsel kurdeleden türeyen soyut biçim (Aras düz ve keskin, Duru sık dalga, Bilge geniş dalga; maskot ve insan yok); altta örnek cevap daktiloyla ve "Sesini dinle". Ses kendiliğinden çalmaz; kaydırınca, başka karaktere geçince ve adımdan çıkınca durur; hareket azaltmada geçiş ve yazı anında. Anlatım yöntemi (`style`) varsayılanla kalır, alan korunur; `FirstRunAnswers.character`. Plan kartı ve kayıt sayfasının profil satırı karakteri yazar. Girişten sonra seçim hesaba yazılır (varsayılan yazılmaz) | `native-first-run.tsx`, `first-run.ts`, `ribbon.tsx` (`CharacterRibbon`), `first-run-sync.ts` |
| **Ayarlar → Profil ve öğrenme → "Öğretmenin"** (web'de de): satır seçili karakteri yazar, pencerede aynı seçici; seçim anında hesaba ve bu cihazın ses ayarına. Sayfa ek sorgu yapmaz (seçim oturumdaki kullanıcıdan). Eski "Öğretmen sesi" (cihazın kendi sesi, öğrenme tercihleri penceresi) ayrı ayardır, dokunulmadı | `teacher-character-setting.tsx`, `teacher-character-picker.tsx` |
| **Ses örnekleri:** tek seferlik yerel betik (`npx tsx scripts/ogretmen-ses-ornekleri.mjs`): karakter başına 1-3 aday (OpenAI belgesindeki 13 sesten), her aday Türkçe yazıya döktürülüp metinle karşılaştırılır (en az tanıma hatası), en çok 8 sn / 150 KB. Seçilen: Aras `cedar`, Bilge `marin`, Duru `coral` (üçü de %0 hata). Çıktı `public/ornek/ogretmen-*.mp3` ve `ogretmen-ornekleri.json`; adaylar ve ölçüm `docs/delivery/ses-adaylari/`. Çalışma anında model çağrısı yok. Son söz Burhan'da (dinleyip değiştirebilir) | `scripts/ogretmen-ses-ornekleri.mjs` |

**Not (kurucu):** OpenAI belgesine göre seslendirme modeli `gpt-4o-mini-tts` **6 Ocak 2027'de kapanıyor** (belge Realtime
API'ye geçişi öneriyor; o model `/v1/audio/speech` ucunda yok). "Sesli oku", podcast sesi, canlı sesli öğretmenin cümle
seslendirmesi ve bu örnekler o modeli kullanıyor; kapanmadan önce ayrı bir iş gerekir.

Bekçi: `ogretmen-karakterleri.test.tsx` (varsayılanda istem ve anahtar bayt bayt, ton metni, üslup sınırı ve yasak sözcük,
eski ses eşlemesi, sunucu bilinmeyen sesi reddeder, içerik motorlarında karakter yok, "Sesli oku" üslubu, karakter ucu, ses
örnekleri, seçici ve Ayarlar satırı, girişten sonra yazım), `mobil-ilk-acilis-v2.test.tsx` (10. adım), e2e
`ogretmen-karakterleri.spec.ts` (360×800 ve 390×844: şerit, ortalama, seçim, dinle, kaydırma, hareket azaltma; Ayarlar
satırı web 1280 ve uygulama 390), `canli-ses.spec.ts` (ses ayarları penceresi).

## Mobil tema ve galeri (10 Aralık 2026, PR-4A) — ilk açılışın dili uygulamanın ekranlarına, yalnız uygulamada

Mobil kalite paketinin dördüncü PR'ının ilk yarısı (onay kapısı). Gerçek sayfalar bu PR'da değişmez; yeni parçalar ve
tema katmanı yalnız galeri fikstüründe yüklenir, 4B'de bağlanır. Göç yok. Yeniden açmayın:

| Kural | Nerede |
|---|---|
| **Tema katmanı yalnız uygulamada:** bütün kurallar `html.cx-native` (ve koyu tema `.dark`) altında; web'de tek satır değişmez (bekçi her seçiciyi tarar). Değerler ilk açılıştan: zemin #050506, basamaklı nötr yüzeyler (#0f0f12 → #2c2c33), metin #fff / #9a9aa4. Açık tema seçen öğrencinin uygulaması bugünkü açık paletle kalır | `src/styles/native-theme.css` |
| **Birincil eylem beyaz hap, koyu yazı:** `--cx-gradient-brand`, `--cx-brand-strong`, `--c-action` beyaz, `--c-on-action` #050506, `--glow-action` yok. Yazısını sabit beyaz yazan eski ana düğme kuralları (CSS taraması: 17 kural ve iki Tailwind `text-white` düğmesi) uygulamada koyu yazıya çevrilir. **Yeni bir ana düğme yazarken yazı rengi `var(--c-on-action)`**, sabit beyaz yazılmaz; yoksa uygulamada beyaz zemine beyaz yazı kalır. Kurdele gradyanı (`--cx-ribbon`) yalnız ilerleme, rozet ve kutlama anında (`--cx-gradient-signature`) | `native-theme.css` |
| **Yazı tipi:** metin Plus Jakarta Sans, etiket IBM Plex Mono (ilk açılışın `next/font` değişkenleri `--font-fr-*`); değişken yoksa bugünkü yazı tipine düşer. Kök düzen bu dosyayı ve ilk açılışın yazı tiplerini yüklemez (bekçi) | `native-theme.css`, `first-run-fonts.ts` |
| **Yeni parçalar** (yalnız çizer, veri ve kural saf dosyada): dört sekme + ayrı 56 px "+" alt çubuğu (`MobileTabBar`), "+" eylem sayfası (`PlusSheet`: Öğretmenine gönder · Çalışma planı · Ders ve tekrar · Kendini dene · Tüm araçlar; alttan sayfa, odak tuzağı, Esc / dışarı / Android geri kapatır, odak "+"ya döner), ana ekran (`MobileHome`: çipler, dosya sekmeli hazırlık kartı, iki hazırlıkta yatay kaydırma ve noktalar, tek birincil "Devam et", "Öğretmenine sor" çubuğu) ve iskeleti (`MobileHomeSkeleton`). Kartlar kenarlıksız, dokunma ≥ 44 px, yazı ≥ 11 px | `src/components/mobile/*`, `src/styles/mobile.css` |
| **Kural ve metin tek yerde:** gruplar ve sıra (`plusGroups`), stüdyo bedeli `config.ts`'ten (`studioCost`: soru çözümü soru başına, radyo 0 Kredi, Anlatarak Öğren sözlüyle aynı), "+" sayfasının tek satırlık açıklamaları (`PLUS_SHORT_BLURBS`, ≤ 38 karakter), kalan gün rozeti, dosya sekmesi, sor çubuğu cümlesi. Oyun, simülasyon, paket kilidi yok | `src/lib/mobile/home.ts` |
| **Galeri** `/e2e/mobil/[ekran]`: `ana-ekran` (`?durum=hazirlik|iki|bos`), `arti`, `sinavlar`, `profil`, `ogretmen`, `iskelet`; sabit örnek veri, veritabanısız; uygulama kimliğiyle açılınca tema uygulanır | `src/app/e2e/mobil/[ekran]/` |

Bekçi: `mobil-tema-galeri.test.tsx` (gruplar ve bedeller, kısa açıklamalar, tema seçicileri, web kökü, bileşenler), e2e
`mobil-tema-galeri.spec.ts` (360×800 ve 390×844: her ekranda zemin #050506, yana taşma 0, yazı ≥ 11 px, dokunma ≥ 44 px,
yazı/zemin karşıtlığı ≥ 3; "+" 56 px, Esc ve odak dönüşü, dışarı dokunuş; web'de tema yok).

## Mobil ana ekran ve gezinme (10 Aralık 2026, PR-4B) — dört sekme ve "+", uygulamada yeni ana ekran

Mobil kalite paketinin dördüncü PR'ının ikinci yarısı. 4A'nın tema katmanı ve parçaları gerçek sayfalara bağlandı. Göç
yok. 13 Kasım'ın beşli alt çubuğu ve 26 Kasım / 4 Aralık'ın "alt çubuk beşli kalır" kararı **bilerek değişti**; masaüstü
"Başla"nın öğretmeni açması da değişti. Yeniden açmayın:

| Kural | Nerede |
|---|---|
| **Gezinme her yerde (web ve uygulama):** `studentBottomTabs` Ana Sayfa, Sınavlar, Profil; Stüdyo sekmesi yok. Telefonda hap tepside dört öğe (Kütüphane düğmesi dahil) ve ayrı 56 px "+"; masaüstü tepsisinde iki sekme ve Kütüphane. Kabuk ve anında iskelet aynı parçayı çizer (`StudentBottomNav`; `nav.cp-sor-bottomnav` sınıfı yerinde, ona bağlı sayfa kuralları değişmedi). `/araclar` yerinde, "+" sayfasının "Tüm araçlar" satırından açılır | `student-bottom-nav.tsx`, `student-shell-nav.ts`, `cx-shell.css` |
| **"+" bölgesi:** `/araclar`, `/studio/*`, `/soru-coz`, `/quizler`, `/flashcardlar`, `/gunluk` (`isPlusPath`): hiçbir sekme etkin değil; telefonda "+" (halka, `aria-current`), masaüstünde "Başla" etkin. Sekme yönü görünür sıradan: Ana Sayfa, Sınavlar, Kütüphane, Profil; "+" bölgesi sekme değil (`tabDirection` yerinde belirir) | `isPlusPath`, `view-transition-nav.ts` |
| **Masaüstü "Başla"** aynı eylem listesini açar (≥768 px sağ üstte açılır pencere, 440 px; Esc ve dışarı kapatır, odak "Başla"ya döner). Öğretmenle konuşma listenin "Soru yaz" satırında; ana ekranın ortasındaki "Başla" yerinde | `sor-shell.tsx`, `mobile.css` |
| **Öğretmenine gönder:** sohbet bu sayfadaysa (`HOME_SEND_EVENT`, iptal edilebilir) Kamera ve Fotoğraflar aynı dokunuşta dosya seçiciyi açar (seçici dokunuş ister), Dosyalar yükleme penceresini, Soru yaz öğretmenin ilk sözünü açar; değilse satır `/ogretmen?gonder=<tür>` adresine gider ve oraya varınca yükleme penceresi açılır (dokunuş yok). Ek seçilince ana ekran kalkar, yazma alanı ve üç niyet görünür. Kamera girişi ana ekranda her görünümde (önce yalnız öğretmen v3'te) | `home-events.ts`, `chat-panel.tsx`, `sor-shell.tsx` |
| **Mobil ana ekran yalnız uygulamada** (sunucu tarayıcı kimliğinden karar verir; `readNativeRequest`), sohbet açık değilken: üst çubukta logonun yerinde "Merhaba {Ad}" (seri, kredi, çan yerinde), hızlı çipler, hazırlık kartları (son çalışılan önce, sonra ana ekranın sırası, sınavı geçmişler en sonda; sıradaki iki adım türü ve süresiyle; tek birincil "Devam et"), hazırlığı yoksa bugünkü ilk adım başlatıcısı, altta "Öğretmenine sor" (son 7 günün konuşma konusu; dokununca öğretmenin ilk sözü). Web'de ana ekran bugünkü gibi (gösterge ya da selam). Satış kartı yok | `ogretmen/page.tsx`, `chat-panel.tsx` (`mobileHome`), `mobile-home.tsx` |
| **Yeni sorgu yok, bir istisna:** kartlar ana ekranın gösterge verisinden (`loadHomeCockpit` artık sıradaki iki adımı da verir, `nextPrepSteps`; aynı satırlar); son çalışılan hazırlık yalnız uygulamada ve hazırlık varken, göstergeyle aynı turda tek sorguyla (`loadLastStudiedPrepId`; düşerse ana ekranın sırası). Sayfa sorgu bütçesi aşılmadı | `home-cockpit.ts`, `prep-cards.ts`, `home.ts` (`homePrepsFromCockpit`), `home-server.ts` |
| **Tema ve yazı tipi bütün uygulama ekranlarında:** kök düzen `native-theme.css`'i ve ilk açılışın yazı tipi değişkenlerini yükler; yazı tipleri `preload: false` (web hiçbir yazıda kullanmadığı için dosyaları **hiç indirmez**; ölçüldü: tanıtım sayfasında ve web ana ekranında bu ailelerin hiçbir dosyası istenmiyor). Uygulamada `--font-ui` / `--font-mono` Plus Jakarta Sans / IBM Plex Mono'ya çevrilir. Yazı tipi ölçümü üretim derlemesiyle (`CI=1 npx playwright test`) | `layout.tsx`, `first-run-fonts.ts`, `native-theme.css` |
| **Anında iskelet:** uygulamada ana ekranın blokları (`MobileHomeSkeleton`, CSS seçer), web'de bugünkü iskelet; ana ekranın açılışında düzen kayması ≤ 0,02 (üretim derlemesinde ölçüldü) | `shell-skeleton.tsx`, `mobile.css` |

Değiştirilen eski testler (eski kararı kodluyorlardı): `ana-ekran-8-kasim` (Stüdyo sekmesi), `kabuk-aktif-sekme` (/araclar'da sekme),
`profil-kutuphane` (beş öğe), `separate-paths` (sekme adları), `sor-shell-founder-exam` (Başla), `sinematik-gecisler` (yön sırası ve
geçiş çağrıları), `mobil-denetim-6-kasim` (alt çubuğun yeri), `ekran-onbellek` (iskelette seçili sekme), `mobil-tema-galeri` (kök
düzen ve sor çubuğu); e2e `kabuk.spec.ts` (dört öğe + 56 px "+"), `authenticated.spec.ts` (iki sekme, Başla → Tüm araçlar),
`ana-ekran.spec.ts` (Stüdyo sekmesi), `ana-ekran-kokpit.spec.ts` (Başla → Soru yaz). Bekçi: `mobil-ana-ekran-gezinme.test.tsx`, e2e `mobil-ana-ekran.spec.ts` (360, 375, 390 px
iki temada uygulama; 390 web; 1280 masaüstü; yazı tipi indirme ve kayma ölçümü).

### Canlı yayın düzeltmeleri (10 Aralık 2026) — yazı tipleri depoda, eklenti bekleyişi

PR-1..4 canlıya çıkarken üretim yayını derlemede düştü: `next/font/google` ilk açılışın dört yazı tipini kurulum
sırasında Google'dan indiriyordu; Google CI ve Vercel sunucularına zaman zaman uzantısız dosya adresi verdi, yükleyici
`TypeError: Cannot read properties of null (reading '1')` ile durdu (aynı gün beş kez, hep Plus Jakarta Sans'ta; yerelde
hiç görülmedi). Yeniden açmayın:

| Kural | Nerede |
|---|---|
| Dört yazı tipinin dosyaları depoda (Google Fonts'un latin ve latin-ext woff2 kesitleri, değiştirilmeden; OFL lisans metinleri yanında). `next/font/local`; kurulum dışarıya bağlanmaz. Yeni bir yazı tipi eklenirse aynı yoldan: önce dosya depoya, sonra `localFont` | `first-run/fonts/`, `first-run-fonts.ts` |
| Türkçe harfler iki kesite dağılır (ı latin'de; İ ğ ş latin-ext'te). Her yazı tipi kesit başına ayrı aile, `unicode-range` Google'ınkiyle aynı; değişken ikisini zincirler (`--font-fr-sans: var(--font-fr-sans-l), var(--font-fr-sans-x)`, sınıf `cx-fr-fonts`). Latin ailesinde `adjustFontFallback: false`: yoksa latin'de olmayan harf yedek yazı tipiyle çizilirdi | `first-run-fonts.css` |
| `preload: false` sekiz ailede: web bu dosyaları hiç indirmez (e2e ölçer). Yükleyici yalnız açık yazılmış değer kabul eder: `unicode-range` her tanımda tekrar yazılı (sabit adı derlemeyi düşürür) | `first-run-fonts.ts` |
| **Eklenti sözden geçmez:** Capacitor eklenti nesnesi her ada (`then` dahil) yöntem döndürür; bir söz eklentiyle çözülürken JavaScript `then`'i çağırır, telefonda bu yöntem yoktur ve söz **hiç çözülmez** (canlı denetimde bulundu: `cortexDevice()` — kilit, değerlendirme, kilit ekranı ses denetimleri, uygulama içi Apple/Google girişi, Android bildirim kaydı kontrolü — ve yerel hatırlatmalar telefonda sonsuza kadar bekliyordu). Eklentiyi `async` işlevden döndüren ya da `.then` içinde veren her yer önce `withoutThen` ile sarar; `const { X } = await import(...)` biçimi (modül nesnesi) güvenli | `native-device.ts` (`withoutThen`), `native-reminders.ts` |

Bekçi: `ilk-acilis-yazi-tipleri-yerel.test.ts` (Google içe aktarımı yok, sekiz dosya geçerli woff2, harf aralıkları, zincir,
lisans), `mobil-tema-galeri.test.tsx` (sekiz `preload: false`), e2e `mobil-ana-ekran.spec.ts` (uygulamada Jakarta yüklü, web'de hiç istenmiyor),
`eklenti-then-bekleyisi.test.ts` (telefondaki gibi davranan sahte eklentiyle; eski kodda `cortexDevice()` asılı kalır).

## Mobil Sınavlar ve profil (10 Aralık 2026, PR-5) — tarih sütunu, haftalık gruplar, sekmesiz profil

Mobil kalite paketinin beşinci PR'ı. Hepsi **yalnız uygulamada** (sunucu tarayıcı kimliğinden karar verir,
`readNativeRequest`); web'deki liste ve profil değişmez (e2e ölçer). Göç yok, yeni tablo yok. Yeniden açmayın:

| Kural | Nerede |
|---|---|
| **Sınavlar listesi:** sayılı sekmeler (Yaklaşanlar N · Taslaklar N · Geçmiş N); solda tarih sütunu (gün, ay kısaltması, altında "Bugün"/"Yarın"/"N gün sonra"; geçmişte "Dün"/"N gün önce"), sağda kenarlıksız kart. Gruplar İstanbul günüyle, hafta pazartesi başlar: "Bu hafta", "Gelecek hafta", "Daha sonra", tarihsizler sonda "Tarih belli değil". Tarihliler en yakın önce, tarihsizler gelen sırayla. Saf mantık tek dosyada, "bugün" sunucudan gelir (sunucu ve tarayıcı aynı grubu çizer) | `src/lib/mobile/exam-list.ts`, `mobile-exam-list.tsx`, `deneme-sinavlari/page.tsx` |
| Kart: ders etiketi (mono), başlık, ilerleme çubuğu, "%X tamamlandı · Hedef %Y" (hedef 1–100 değilse yazılmaz), "Sıradaki" satırı, silme düğmesi (21 Kasım kuralı) ve "Devam et". **Ekranda tek birincil düğme:** yalnız ilk kartın "Devam et"i; öbürleri sakin. Geçmiş kartında "Aç" | aynı |
| **Durum rozeti ("Yolunda"/"Geride") çizilmez:** liste gerçek bir tahmin taşımıyor (tahmin hazırlık sayfasında, `buildPrepProgressView`, 24 hazırlık için ağır). Rozet ancak listeye ölçülmüş tahmin gelirse eklenir; uydurma gösterge yok | — |
| Taslak sekmesi: bugünkü yarım kurulum taslağı (bu cihaz, yoksa sunucu; tek kaynak `useWizardDraft`). "Konuları gör" kurulumu kaldığı yerden açar, "Sil" onay penceresiyle (`ConfirmDialog`) | `use-wizard-draft.ts` |
| Listenin altında "Yeni hazırlık başlat": Notunu yükle · Hazır müfredat · Resmî sınav (bugünkü yollar). Üstteki Okulum/Müfredat/Resmî kutuları, arama ve haftalık anket kalır | `NEW_PREP_OPTIONS` |
| **Profil (/profil, uygulamada):** üstte kimlik (baş harfli halka, ad, kredi satırı → `/krediler`), **Günlük hedef** (öğrencinin son hazırlığında seçtiği dakika, `exam_preps.daily_minutes`; hiçbir hazırlıkta yoksa blok çizilmez) ve bu haftanın yedi günü (`user_activity_days`, profil panelinin haftası), **Seviye ve yıldız** (`level.ts`) + "Günlük görevler"/seri kısayolu (Seri penceresi), **Bu hafta** (son 7 günde biten farklı ders adımları ve günlük çubuklar, `exam_prep_node_attempts` bitmiş kayıtlar; veri yoksa dürüst boş durum) ve "Tüm istatistikler" → `/ilerleme`. Altında bugünkü profil listesi aynen; kartın başı ve sayaçları ikinci kez çizilmez (`ProfileCard hideSummary`). Ek iki okuma yalnız uygulamada; cevap anahtarı sütunu (`payload`) okunmaz | `mobile-profile.tsx`, `profile-week.ts` (saf), `profile-week-load.ts`, `profil/page.tsx` |
| Ders programı fotoğrafı ve özel hatırlatıcı **yapılmadı** (iş emrinin kapsamı dışında) | — |
| **İskeletler:** uygulamada Sınavlar ve profilin blok ölçülerinde (`MobileExamsSkeleton`, `MobileProfileSkeleton`; ayrı hafif dosya, anında iskelet sayfanın bileşenlerini yüklemesin); web iskeleti uygulamada gizlenir (`cx-skel--web`). `skeletonKind` değişmedi; liste iskeleti yolu da okur | `mobile-skeletons.tsx`, `shell-skeleton.tsx`, `mobile.css` |
| Uygulama tanıma ortak yardımcıda (ana ekran, Sınavlar, profil) | `src/lib/platform/native-request.ts` |

Galeri: `/e2e/mobil/sinavlar-liste` (`?durum=bos`), `/e2e/mobil/profil-mobil` (`?durum=bos`), `/e2e/mobil/iskelet-pr5`; "bugün" sabit
(2026-12-10). Bekçi: `mobil-sinavlar-profil.test.tsx` (gruplar ve hafta sınırı, yıl sonu, göreli günler, sekme sayıları, tek birincil düğme,
haftalık özet, bağlantılar), e2e `mobil-sinavlar-profil.spec.ts` (360, 390, 1280 px, iki tema: taşma, yazı ≥ 11 px, dokunma ≥ 44 px,
karşıtlık, açılış kayması ≤ 0,02; sekmeler, gruplar, silme ve taslak onayı, profil blokları; web hâli). Güncellenen eski testler:
`mobil-ana-ekran-gezinme.test.tsx` (uygulama tanıma ortak yardımcıya taşındı), `kredi-kapisi.test.ts` (plan okuyan dosya listesine galerinin profil
fikstürü). Kartın silme düğmesi uygulamada her genişlikte 44 px (masaüstü listede 40).

## Materyal seçimli üretim ve öğretmen ekranı (10 Aralık 2026, PR-6)

Mobil kalite paketinin altıncı PR'ı. Hepsi **yalnız uygulamada** (`useNativeApp()` / sunucuda uygulama kimliği); web'deki
"+" satırları, çipler, sohbet bağlantıları ve öğretmen karşılaması değişmez (birim testi iki hâli de sınar). Göç ve yeni uç
yok. Yeniden açmayın:

| Kural | Nerede |
|---|---|
| **"Ne hakkında olsun?" akışı** (`/uret/<iş>`; iş: podcast, kartlar, test, dogru-yanlis, video; korumalı yol): uygulamada "+" sayfasının ve ana ekran çiplerinin bu beş satırı akışı açar (`plusGroups(…, { flow })`, `homeChipHref(…, { flow })`). Üç ekran: Kaynak (Fotoğraf çek · Dosya · Konuyu yaz; altında hazırlıklar, kalan gün ve yüzde, ilk üçü, "Tüm hazırlıklar"), Konular (süzgeç çipleri yalnız ölçülmüş konu varsa: Tümü · Öğrenilmemiş · Zayıf; durum `exam_prep_topic_mastery`'den, `topicMasteryView`), Materyal özeti (numaralı kart, çıkar, "Materyal ekle", tek birincil "{İş} oluştur · X Kredi"). Android geri tuşu her ekranda bir geri; ilk ekranda sayfanın geri hareketi | `material-flow.ts` (saf), `material-flow-load.ts`, `material-flow.tsx`, `app/uret/[is]/page.tsx` |
| **Aynı uçlar, aynı kredi yolu, yeni üretim yolu yok:** son düğme bugünkü stüdyo sayfasını seçimle açar (`?topic=&documentId=&baslat=1`; birden çok konuda ayrıca `&topics=A&topics=B`); video hazırlığın video sayfasını konu ve çizimli kiple (`?topicId=&mode=sketch_reel`, sayfa üretimi kendisi başlatır). Bedel `actionCreditCost`'tan. **Konular çoklu seçilir** (ürün sahibinin kararı, aynı gün): onay kutulu satırlar, en çok 6 konu, düğme "Seçilenleri kullan (N)", hiç seçim yokken "Hazırlığın tamamını kullan". Video tek konudan (1 dakikalık özet; uç `topicId` ister) | `flowLaunchHref`, `materialAllowed`, `topicsButtonLabel` |
| **Stüdyoların kendiliğinden başlatması:** `?baslat=1` (önce yalnız sesli görüşme kısayolunda, sohbet kaynağıyla) artık konu ve belgeyle de: dört stüdyo (podcast, test, kartlar, doğru/yanlış) ortak `useStudioAutoStart` ile bir kez başlatır, parametre hemen silinir (yenilemede ikinci kredi yok). Kaynak hazır değilse (belge listede yok) ya da konu boşsa başlamaz, öğrenci sayfayı görür. Konu modunda "Belgenin tamamı" konu değildir | `studio-setup.tsx` (`useStudioAutoStart`, `autoStartReady`) |
| Akışta yüklenen fotoğraf ya da dosya bugünkü yükleme motorundan geçer (`useUniversalDocumentUpload`, fotoğraf seti tek belge, `requestDocumentProcessing`); belge kredisi orada düşer | `material-flow.tsx` |
| **Öğretmen ekranı, boş durum (uygulamada):** ortada yalnız selam ("Selam {Ad}!"); adın harfleri bir kez kurdele renkleriyle boyanır (kurdele adın tamamına yayılır, harfler sırayla beyazdan ona geçer; yalnız renk), hareket azaltmada düz beyaz. Haplar, gövde cümlesi ve devam isteği uygulamada yok; web'de karşılama bugünkü gibi | `teacher-v3-welcome.tsx` (`minimal`), `mobile.css` (`.cxm-hello-*`) |
| **Bağlam şeridi:** kapsülün üstünde seçili hazırlık ya da "Genel"; dokununca seçici sayfası (Genel + ana ekranın hazırlıkları, işaretli seçim; Esc, dışarı dokunuş ve Android geri kapatır, odak şeride döner). "Genel" seçilince mesaj hiçbir hazırlığın bağlamında gitmez; hazırlık seçilince ana ekranın seçimi o hazırlığa gelir. Bağlam kuralı tek işlevde (`resolveContextPrepId`: elle verilen bağlam önce, sonra şerit, şerit değişmediyse bugünkü kural). Konu kilidi yok, `TOPIC_FREEDOM_RULE` aynen | `teacher-context.ts`, `teacher-context-strip.tsx`, `chat-panel.tsx` |
| **Sohbette üretim isteği kartı (uygulamada):** öğretmenin bugünkü araç bağlantısı konulu podcast ya da çizimli video sayfasını gösteriyorsa (`productionTarget`) bağlantı yerine kart: iş, hazırlık · konu, "1 konu", "Oluştur · X Kredi". Bugünkü uçlar: podcast arka plan işi (`background: true`, `statusId`), video kalıcı işi (`async: true`). **Aşama satırı yalnız iş kaydından** (podcast `podcast_generation_status` adımı, video `video-job.ts` aşaması; kayıt yoksa satır "Başlatılıyor…"); bitince "Hazır · Aç (0 Kredi)" (aynı istek önbellekten / kayıttan açılır). 402 → tek "Yetersiz Kredi" penceresi; düşerse "Kredin iade edildi" + "Yeniden dene". Köşedeki gösterge aynı işi izler. Konusuz bağlantı ve resimli video bugünkü bağlantı kalır | `chat-production.ts`, `chat-production-card.tsx`, `teacher-v3-reply.tsx` (`V3StudioActions`) |
| İstemci "uygulamada mı" kararı tek kancada: `useNativeApp` (`useSyncExternalStore`; sunucu ve hidrasyon web, sonra gerçek değer) | `src/lib/platform/use-native-app.ts` |

Galeri: `/e2e/mobil/uret-<iş>` (`?durum=bos`), `/e2e/mobil/ogretmen-bos`, `/e2e/mobil/uretim-podcast`, `/e2e/mobil/uretim-video` (uçlar testte
yakalanır). Bekçi: `mobil-materyal-akisi.test.tsx` (seçim → uç adresi, bedel, süzgeç, "+" ve çiplerin iki hâli, üretim kartının hedefi ve
aşamaları, bağlam kuralı, üç ekran ve geri tuşu, sade selam, seçici, kart uçları ve Yetersiz Kredi, kendiliğinden başlatma), e2e
`mobil-materyal-akisi.spec.ts` (360 ve 390 px: üç ekran, geri tuşu, taşma, dokunma ≥ 44 px; üretim kartı ve Yetersiz Kredi; web hâli).

### Stüdyoda birden çok konu (10 Aralık 2026, aynı gün; ürün sahibi: "çoklu konuyu da hallet")

Stüdyo uçları (kartlar, podcast, doğru/yanlış, konu testi) önce yalnız tek konu (`topic`) alıyordu. Göç yok. Yeniden açmayın:

| Kural | Nerede |
|---|---|
| Uçlar isteğe bağlı `topics` listesi alır (2–6 konu, `studioTopicsSchema`; şema ayrı dosyada, istemci paketine zod girmesin). Liste gelince motora giden ad listeden kurulur ("A, B ve C"); `topic` alanı eski istemciler ve kutuda görünen ad için durur (300 harfe sığması için `topicsDisplayLabel`: sığmayanlar "ve N konu daha") | `studio-topics.ts`, `studio-topics-schema.ts`, dört `generate` ucu |
| **Belgeyle:** her konunun sayfaları ayrı bulunur (tek konudaki sırayla: konu haritası bağı, yoksa başlık eşleşmesi), konu başına pay (`14 / konu sayısı`, en az 2), birleşir; toplam sayfa `WHOLE_DOCUMENT_PAGES` (14) sınırını geçmez, yani **işin kredisi tek konuyla aynı** (belgenin tamamı da bu kadar sayfa okuyor). Bitişik çekirdeğe kesilmez. Belgede bulunmayan konu atlanır; hiçbiri yoksa tek konudaki gibi belgenin tamamına genişler. Yazara kapsam satırı: yalnız bu konular, her birine yer, sayfadaki başka başlıklar bölüm olmaz (`topicsScopeLine`; podcast `syllabusLine`, konu testi isteme ek) | `generation-context.ts` (`topics` seçeneği, `topicTitles`), `studio-teacher-source.ts` |
| **Belgesiz:** yazara konuların adları ve aynı kapsam satırı gider | `studioTeacherSource` |
| Akışın özetinde her konu ayrı numaralı kart, tek tek çıkarılır (iki konudan biri çıkınca tek konu, son kart çıkınca "Materyal ekle") | `materialCards`, `withoutMaterialCard` |
| Stüdyo sayfaları `?topics=`i okur (`readStudioTopics`), kutuda listenin adı görünür; öğrenci kutudaki adı değiştirmezse liste uca gider, değiştirirse (yeni konu yazdı) liste düşer, tek konu yolu (`studioTopicsForRequest`) | dört stüdyo ve sayfası |
| Tek konuda (liste yokken) davranış birebir aynı | — |

Bekçi: `mobil-coklu-konu.test.tsx` (liste kuralları, şema, görünen ad sınırı, seçim → adres, çoklu ve tek seçim ekranı, sayfa birleşimi ve 14 sayfa sınırı, bulunmayan konu, tek konu aynı); güncellenen `mobil-materyal-akisi.test.tsx` ve e2e `mobil-materyal-akisi.spec.ts` (tek seçim yerine onay kutuları; iki konunun isteği).

**Kalan dört yer (10 Aralık 2026, aynı gün, ürün sahibinin onayı):** Sözlü Sınav, Anlatarak Öğren, Yazılı deneme ve sohbetteki üretim isteği de birden çok konu alır. Göç yok. Yeniden açmayın:

| Kural | Nerede |
|---|---|
| Sözlü (`oral/generate`) ve Anlatarak Öğren (`explain`) uçları aynı `topics` listesini alır; kaynak `studioTeacherSource`'tan (belgeyle konuların sayfaları birleşir, bedel aynı) | `oral/generate/route.ts`, `explain/route.ts` |
| **Yazılı deneme:** belgeyle her konu belgenin kendi konusuyla eşlenir (`studioExamTopics(…, topics)`; bulunmayan atlanır, hiçbiri yoksa belgenin tamamı); belgesiz her konu kâğıtta ayrı bölüm olur ve deneme konu adıyla süzülmez (`topicLabel` boş). Sorular konulara deneme motorunun bugünkü dağılımıyla yayılır | `exam/generate/route.ts`, `studio-exam-topics.ts` |
| Üç stüdyo sayfası `?topics=`i okur; kutudaki ad değişmediyse liste uca gider (`studioTopicsForRequest`). Sözlü ve Yazılı `?baslat=1` ile kendiliğinden başlar (`useStudioAutoStart`); **Anlatarak Öğren başlamaz**: önce öğrenci yazar, ücret anlatım değerlendirilince düşer | üç stüdyo ve sayfası |
| "Ne hakkında olsun?" akışı üç işi de açar (`FLOW_JOBS`: sozlu, yazili, anlat; uygulamada "+" ve çipler akışa gider). Anlatarak Öğren'in adresinde `baslat` yok (`FLOW_JOB_INFO.anlat.autoStart: false`) | `material-flow.ts` |
| **Sohbet:** araç isteği konu sayıyorsa ("mitoz ve mayoz için podcast", "A, B ve C konularında test"; `requestedTopicList`, modelsiz, virgül / "ve" / "ile") her parça hazırlığın bir konusuyla eşlenir. **Hepsi eşleşmezse çoklu yol açılmaz** (konu sessizce düşmesin), tek konu yolu çalışır. Hepsi eşleşince podcast, test, kartlar, doğru/yanlış, sözlü ve yazılı bağlantısı Çalışma Stüdyosu'nu konu listesi ve hazırlığın belgesiyle açar (bağlam "Hazırlık · N konu"); video ve sınav sabahı kâğıdı tek konu kalır. Tek konuda bağlantılar birebir aynı | `chat-material-link.ts` (`MatchedPrep.topics`, `prepAction`), `chat-material-load.ts` (`documentId`) |
| **Uygulamada çoklu konulu podcast kartı:** stüdyo bağlantısı konu listesiyle gelince kart olur: konular, "Oluştur · 15 Kredi", stüdyo ucu (`/api/learning/podcast/generate`, bugünkü kredi yolu). Uç eşzamanlı ve iş kaydı tutmadığı için aşama uydurulmaz: "Hazırlanıyor · Ort. ~45–60 sn". Bitince kayıtlı podcast 0 Kredi ile açılır (`/studio/podcast?podcastId=`); 402'de tek "Yetersiz Kredi" penceresi; düşerse "Kredin iade edildi" + "Yeniden dene". Konulu tek podcast ve video kartı (PR-6) değişmedi | `chat-production.ts` (`studioProductionTarget`), `chat-studio-production-card.tsx` |

Bekçi: `coklu-konu-kalanlar.test.tsx` (uçlar, sayfalar, yazılı denemede eşleme ve belgenin tamamına genişleme, akış adresleri, sohbetin konu listesi ve kısmi eşleşme, kart: 15 Kredi, hazır bağlantı, Yetersiz Kredi, iade); güncellenen `mobil-materyal-akisi.test.tsx` ve e2e (Sözlü artık akışta), `feature-audit-studios.test.tsx` ve `launch-latency.test.ts` (uç satırı `topics`'i de geçiriyor).

## Google ve Apple ile giriş (10 Aralık 2026, G-1) — her yüzeyde iki düğme, tek dönüş yolu

Ürün sahibinin iş emri: öğrenci iPhone'da, Android'de ve web'de; hem girişte hem kayıtta "Apple ile devam et" ve
"Google ile devam et"i görür ve ikisi ilk denemede çalışır. Ölü düğme, yarım oturum, çift hesap, kaybolan onay ya da
hediye yok. Sıra G-1 (bu bölüm) → G-2 (iPhone'da yerel Apple sayfası) → G-3 (hesap silmede Apple iptali, giriş
yöntemleri, gizli anahtar hatırlatması, belge). Supabase / Apple Developer / Google Cloud / Vercel paneli ürün
sahibinin işi; göç yok. Bazı satırlar eski kuralları **bilerek** değiştirir (iptal artık sessiz; Android'de de Apple;
ilk açılış akışı tarayıcı açılınca "görüldü" sayılmaz). Yeniden açmayın:

| Kural | Nerede |
|---|---|
| **Sağlayıcı açık mı, tek kaynak:** Supabase Auth'un herkese açık ayar ucu (`GET <SUPABASE_URL>/auth/v1/settings`, genel anahtarla; `external.google`, `external.apple`). 5 dk süreç belleği + Next veri önbelleği (`no-store` yazılmaz: durağan giriş sayfası dinamiğe dönerdi); okuma düşerse son bilinen, hiç bilinmiyorsa `null`. 10 Aralık 2026 canlı: Google açık, Apple kapalı. Ürün sahibi Supabase'de Apple'ı açınca düğmeler kendiliğinden görünür | `src/lib/auth/provider-settings.ts` |
| **Karar tablosu saf** (`signInProviders`): sıra iPhone'da Apple, Google; Android'de ve web'de Google, Apple; e-posta en sonda (çağıranın işi). Düğme ancak çalışacaksa çizilir: sağlayıcı açık olmalı, uygulamada ayrıca `MOBILE_NATIVE_OAUTH` açık olmalı. iPhone'da Google ancak Apple da çiziliyorsa (App Store 4.8). Instagram / Facebook / TikTok tarayıcısında Google yok (not), Apple var. Ayar bilinmiyorsa Google bugünkü gibi, Apple yok | `sign-in-providers.ts` |
| Giriş ve kayıt sayfası durağan kalır: ayar sunucuda okunup prop olarak gider (`socialSignInConfig`), platforma göre seçim tarayıcıda (`useSocialProviders`: uygulama, uygulama tarayıcısı). Uygulamanın ilk açılış akışı aynı kararı `/api/mobile/config` → `providers` + `nativeOAuth` ile verir | `sign-in-surface.ts`, `use-social-providers.ts`, `mobile-config.ts` |
| **Tek bileşen** `SocialSignInButtons`: giriş sayfası, kayıt sihirbazının hesap adımı, ilk açılışın kayıt ve giriş sayfaları (`variant="first-run"`, tasarımın `.sb` düğmeleri: ilk beyaz, sonrakiler koyu). Eski `NativeSocialSignIn`, `GoogleSignInButton`, `google-oauth.ts` silindi; ikinci düğme kodu yazılmaz. Metin "Apple ile devam et" / "Google ile devam et"; logolar değiştirilmeden (Apple tek renk, Google "G" dört rengiyle — ilk açılışta da); web düğmeleri en az 48 px | `src/components/auth/social-sign-in-buttons.tsx` |
| Tek seferde tek akış: basılınca hepsi kilitlenir (`onBusyChange` ile çağıranın e-posta düğmesi de), basılanda ilerleme halkası. **Vazgeçme hata değil**: iPhone'un güvenli penceresinde "İptal" sessiz; Android'de tarayıcıdan giriş yapmadan dönülünce (uygulama öne gelince) düğmeler 1,5 sn sonra açılır. Hata tek cümle + "Tekrar dene". Uygulamanın eski sürümü güvenli pencereyi taşımıyorsa düğme çizilmez (`nativePluginHasMethod`: eklenti nesnesi her ada işlev döndürdüğü için gerçek liste `window.Capacitor.PluginHeaders`) | aynı, `native-device.ts` |
| **Dönüş:** web `/auth/callback?next=…&p=google|apple`, uygulama `app.cortexplus.mobile://auth/callback?next=…&p=…`. `p` yalnız işarettir (hata sayfasını seçer). Sağlayıcıdan `error=access_denied` / `user_cancelled_*` (e-posta bağlantısı kodu değilse) sessizce geldiği yüzeye: kayıttan geldiyse `/kayit`, değilse `/giris` (+ `next`). İşaretli girişte kod oturuma çevrilemezse (anahtar kayboldu) `/auth/auth-code-error?neden=giris-yarim`: "Giriş tamamlanamadı · Tekrar dene". İşaretsiz (e-posta) yol bugünkü gibi | `link-failure.ts`, `auth/callback/route.ts`, `auth-code-error/page.tsx`, `oauth-start.ts` |
| **Tek dönüş işlevi** `afterProviderSignIn(user, next, deps)`: doğrulanmamış hesabı sahiplen → hoş geldin kredisi → onay ekranı → `next`; hiçbir adım girişi durdurmaz. Sahiplenme artık Google **ve Apple** ile, ama yalnız sağlayıcı kimliği hesabın adresini **doğrulanmış** veriyorsa (`identity_data.email` = hesap adresi ve `email_verified` true / "true"); başka adresli kimlik (Apple'ın gizli adresi) kutunun sahibini kanıtlamaz. G-2'nin yerel Apple girişi aynı işlevi kendi ucundan çağıracak | `after-provider-sign-in.ts` |
| **Girişte yeni hesap:** giriş yüzeyinden gelip yeni hesap açan öğrenci (hesap 15 dakikadan yeni, Google / Apple ile açılmış, onay satırı yok) `/onay`'da "{Sağlayıcı} hesabınla yeni bir Cortex Plus hesabı açılıyor." + yarı gizli adres ve "Daha önce başka yöntemle kayıt oldum" görür (`ConsentGateDialog`'un `lead` yuvası). O düğme `POST /api/auth/new-account/discard`: oturumu her durumda kapatır; boş hesabı YALNIZ şu koşulların hepsi tutuyorsa siler (`purgeUserData`): 15 dakikadan yeni, sağlayıcıyla açılmış, onay satırı yok, hazırlık yok, ödeme yok, kredi hareketi yalnız hoş geldin. Bir koşul okunamazsa silme yok, yalnız çıkış. Denetim kaydı `auth.new_account_discarded` hesaba bağlanmaz (profil FK'si silmeyi bozardı) | `new-account.ts`, `onay-client.tsx`, `api/auth/new-account/discard` |
| **Şifresiz hesap ipucu:** giriş ipucu ve "Şifremi unuttum" yalnız Apple ile açılmış hesabı da söyler ("Bu hesap Apple ile açılmış; «Apple ile devam et» ile gir") | `find-user.ts` (`oauthOnlyNote`), `giris-ipucu`, `sifremi-unuttum/page.tsx` |
| **Apple'ın gizli e-postası** (`@privaterelay.appleid.com`): tek kullanımlık adres sayılmaz (kodda ve tabloda olsa da); ekranda ham gösterilmez ("Apple ile gizlenen e-posta": Ayarlar, e-posta kartı, `/onay`); Apple ile açılan hesapta e-postanın harfleri ad yapılmaz (ad yoksa boş, hesap adsız açılır, selam "Merhaba"); `/hesap-silme`'de "Apple ile kayıt olduysan ve e-postanı gizlediysen: uygulamada Ayarlar → Hesabı sil." | `apple-relay.ts`, `email-policy.ts`, `resolve-full-name.ts`, `kayit/actions.ts` |
| **Uygulamada dönüşün sağlamlığı:** ilk açılış akışı ancak oturum gerçekten açılınca "görüldü" (öğrenci kabuğunda `NativeOnboardingGate`); güvenli pencerenin açılması yetmez. Uygulama arka planda kapatılmışken gelen dönüş soğuk açılışta da işlenir (`App.getLaunchUrl()`); aynı dönüş iki kez işlenmez (`consumeAuthReturn`, `sessionStorage`). Android'de özel sekme (Custom Tabs) yok: bağımlılık yok, bugünkü tarayıcı yolu | `native-auth.ts`, `native-bootstrap.tsx`, `native-onboarding.tsx` |

Fikstür `/e2e/giris?saglayici=google,apple` (açık sağlayıcılar; verilmezse bilinmiyor) ve `&uygulama=1` (`MOBILE_NATIVE_OAUTH`),
`&sayfa=kayit`. Bekçi: `giris-saglayicilari.test.ts` (karar tablosu, ayar ucu, dönüş yolları, gizli e-posta, tek dönüş
işlevi, yeni hesap koşulları), `giris-saglayicilari-ekran.test.tsx` (kilit, sessiz iptal, Android dönüşü, eski sürüm,
logolar, `/onay`), `giris-saglayicilari-uc.test.ts` (silme ucu); e2e `giris-saglayicilari.spec.ts` (360, 390, 1280 px web;
Instagram; uygulama ilk açılışı Android ve iOS). Gerçek Google / Apple sayfaları e2e'de açılmaz: cihaz listesi G-3'te
`docs/delivery/GIRIS-SAGLAYICILARI.md`.

### iPhone'da yerel Apple girişi (10 Aralık 2026, G-2)

"Apple ile devam et" iPhone'da tarayıcı penceresi açmaz, sistemin kendi Apple sayfasını açar (Face ID ile tek dokunuş).
Göç yok; yeni npm paketi yok (uygulamanın kendi eklentisi). Yeniden açmayın:

| Kural | Nerede |
|---|---|
| **Eklenti yöntemi** `CortexDevice.signInWithApple({ nonce, scopes })` (ASAuthorization): `{ identityToken, authorizationCode, givenName?, familyName?, email? }` ya da `{ cancelled: true }`; aynı anda tek istek. Yetki dosyasında `com.apple.developer.applesignin` (Default). Yalnız iPhone; Android'de güvenli pencere sürer | `ios/App/App/CortexDevicePlugin.swift`, `App.entitlements` |
| **Nonce (Supabase belgesi, "Sign in with Apple"):** sayfa 32 rastgele bayt üretir; Apple'a ham nonce'un SHA-256 özeti (küçük harfli onaltılık), Supabase'e (`signInWithIdToken({ provider: "apple", token, nonce })`) ham hâli | `src/lib/auth/apple-native.ts` (`createAppleNonce`, `startNativeApple`) |
| **Girişten sonrası tek işlevde:** oturum tarayıcıda açılınca `POST /api/auth/provider-session` `{ provider, next, authorizationCode?, givenName?, familyName? }` → `afterProviderSignIn` (sahiplenme, hoş geldin kredisi, onay ekranı, `next`) → `{ redirect }`. Uç yalnız izinli kökenden (`Origin` yoksa ya da yabancıysa 403), IP başına dakikada 10, oturum o sağlayıcıdan değilse 403. Sunucu adımı düşerse oturum açıktır, öğrenci `next`e gider; sunucunun yolu da `safeNextPath`'ten geçer | `src/app/api/auth/provider-session/route.ts` |
| **Apple'ın adı bir kez:** Apple adı yalnız ilk yetkilendirmede ve yalnız yerel yanıtta verir; hesapta ad yoksa oturum bilgisine (`updateUser`: `full_name`, `given_name`, `family_name`) ve boş profile yazılır, varsa dokunulmaz. Kontrol karakteri temizlenir, parça en çok 60 karakter | `src/lib/auth/apple-name.ts` |
| **Açılma koşulu** `MOBILE_APPLE_NATIVE=on` (varsayılan kapalı; `/api/mobile/config` → `appleNative`, giriş ve kayıt sayfasında `socialSignInConfig`). Supabase'de Apple sağlayıcısının "Client IDs" listesine paket kimliği (`app.cortexplus.mobile`) eklenmeden yerel giriş hep reddedilir ve bu koddan sezilemez: anahtar o ayardan, Apple Developer'da App ID'ye "Sign in with Apple" eklenmesinden ve yeni iOS derlemesinden sonra açılır. Kapalıyken, Android'de ve yöntemi taşımayan eski sürümde bugünkü güvenli pencere (`startNativeOAuth`) | `mobile-config.ts`, `sign-in-surface.ts`, `social-sign-in-buttons.tsx` (`appleNative`) |
| Vazgeçmek sessiz (düğmeler açılır); belirteç yok, eklenti hatası ya da Supabase reddi tek cümle + "Tekrar dene" | `social-sign-in-buttons.tsx` |
| `authorizationCode` bu sürümde yalnız alınır: saklanmaz, günlüğe yazılmaz. Hesap silinirken Apple belirtecinin geri alınması G-3'te | — |

Bekçi: `apple-yerel-giris.test.ts` (uç: köken, oturum, sağlayıcı, ad bir kez, yönlenme, kod günlüğe yazılmaz; ayar anahtarı;
Swift ve yetki dosyası), `apple-yerel-giris-ekran.test.tsx` (nonce özeti, akış, sessiz vazgeçme, eski sürüme düşüş, ortak
düğmenin yolu seçmesi). Gerçek Apple sayfası testte açılmaz: cihazda denenmesi gerekir.

## Ses modeli ve model geçişi (10 Aralık 2026, L-0)

OpenAI'nin kullanımdan kaldırma sayfası (10 Aralık 2026'da okundu): `gpt-4o-mini-tts` 6 Ocak 2027'de, `gpt-4.1` /
`gpt-4o` / `gpt-4o-mini` / `gpt-4.1-mini` 14 Ocak'ta, `gpt-4o-transcribe` ve mini 26 Şubat'ta kapanıyor; video resim
modeli `gpt-image-1.5` 1 Aralık'ta zaten kapanmıştı. Ürün sahibinin kararları: ses "Realtime, sunucu üstünden";
90 gün içinde kapananların hepsi L-0'da geçer. Envanter: `docs/ops/model-envanteri.md`. Yeniden açmayın:

| Kural | Nerede |
|---|---|
| **Emeklilik haritası tek kaynak** (`RETIRED_MODELS`, `LIVE_MODELS`): rol korur — standart (gpt-4o-mini, gpt-4.1-mini) → `gpt-6-luna`, güçlü (gpt-4.1, gpt-4o) → `gpt-6.1-terra`, ses → `gpt-realtime-2.1-mini`, yazıya döküm → `gpt-transcribe`, görsel → `gpt-image-2.6-flare`. Tarihli anlık görüntüler ana ada düşer. **Yeni model ya da yeni kapanış: önce bu tablo, sonra envanter belgesi** (bekçi belgeyi tarar) | `src/lib/ai/model-retirement.ts` |
| **Ortamdaki eski ad isteğe gitmez:** Vercel'de `OPENAI_STANDARD_MODEL=gpt-4o-mini` ve `OPENAI_ADVANCED_MODEL=gpt-4.1` yazılı; `env.ts` her model ayarını `liveModel` ile çevirir (`modelSetting`). Koda gömülü kalan ad için istek katmanı (`withLiveModel`) JSON gövdesindeki adı çevirir ve parametreleri uyarlar (`max_tokens` → `max_completion_tokens` ×8 en az 2.000, örnekleme alanları çıkar, düşünme "low"; araçlı sohbette luna yalnız "none"). Terra düşünme düzeyi verilmeden çağrılırsa "low" alır (eski gpt-4.1 çağrı yerleri hızlı bir model için yazıldı). `/admin/sistem` → "Ses modeli" satırı ortamda kalmış emekli ayarları uyarı olarak gösterir | `env.ts`, `openai-client.ts` |
| **Yedek model** `gpt-6.1-terra` (asıl luna'dan farklı olsun diye; gpt-4.1'den ucuz). Yedek akıl yürüten modelse düşünme düzeyi korunur; terra Chat Completions'ta araç çağıramadığı için araçlı sohbet isteği yedeğe geçmez | `failoverInit` |
| **Bütün seslendirme `speech.ts`'ten** (bekçi: başka dosyada tırnak içinde ses modeli adı ya da `audio.speech.create` yok). `gpt-realtime-2.1-mini` yalnız Realtime (WebSocket) ucunda çalışıyor: sunucu cümle başına kısa bir oturum açar (Node 22'nin yerleşik WebSocket'i, `Authorization` başlığıyla), `session.update` + metin + `response.create` aynı anda gönderilir, 24 kHz PCM toplanır, sunucuda **16 kHz WAV**'a indirilir (Realtime 16 kHz'i reddediyor). Herhangi bir `error` olayında ses kullanılmaz (ayar reddedilince model metni okumak yerine sohbet ediyor; ölçümde görüldü). Modelin dökümü metinle karşılaştırılır (`verbatimScore`, rakam okunuşa çevrilir); 0,8'in altındaysa bir kez daha okutulur | `realtime-speech.ts`, `speech.ts` |
| Model "bulunamadı / kapatıldı" derse aynı istek bir kez **yedek ses modeliyle** (`OPENAI_TTS_FALLBACK_MODEL`, varsayılan `gpt-realtime-2.1`) yinelenir, kurucuya saatte en çok bir e-posta (`ADMIN_DIGEST_EMAIL=off` kapatır); son başarılı seslendirme ve "bulunamadı" anı Redis'te | `speech-health.ts` |
| **Eski sesler ücretsiz çalar, karışmaz:** önbellek anahtarı modeli içerdiği için yeni model yeni anahtar üretir. Bir bölümün bütün satırları eski anahtarla (`legacyAudioHash`: `gpt-4o-mini-tts` + eski sesler, formül eskisiyle birebir) depodaysa mp3'ler ücretsiz ve yeniden seslendirilmeden çalar (radyo dahil). Bir kısmı eksikse bölümün tamamı yeni modelle seslendirilir; eskiden ödenmiş satırın ücreti öğrenciden alınmaz, maliyeti `TTS_MIGRATION` koduyla yazılır | `audio-cache.ts` (`planAudio`), `prep-radio-server.ts` |
| **Podcast sesleri değişti:** Ada `nova` → `shimmer`, Kerem `onyx` → `ash` (Realtime ses listesinde nova ve onyx yok). Öğretmen karakterlerinin sesleri (`marin`, `cedar`, `coral`) aynı | `speech.ts` → `VOICE` |
| "Bölümü indir" WAV satırlarını tek başlık altında birleştirir (WAV başlıkları uç uca eklenince dosya bozulur); mp3 bölüm eskisi gibi; karışık biçim birleştirilmez, transkript iner | `concat-audio.ts`, `exam-podcast-player.tsx` |
| Sesli öğretmen: cümle sesi WAV (`VOICE_TTS_FORMAT`), MIME olaydan; yazıya döküm `gpt-transcribe` (aynı ses örneğinde jetonlar ve olasılık dağılımı eski modelle eşit ölçüldü; dinleme bekçisinin güven eşikleri değişmedi), hata olursa aynı modelle bir kez daha; web araması luna + düşük düzey | `tutor/realtime/*` |
| Kullanım kaydı gerçek birimlerle: seslendirme iki satır (`<model>` metin girdi/çıktı jetonu, `<model>-audio` ses çıktı jetonu; fiyat satırları 21 Kasım göçünde var) | `realtimeUsageRows` (`speech.ts`), `audio-cache.ts`, `video-run.ts`, `voice-turn.ts` |

Ölçüm (10 Aralık 2026, aynı 10 cümle × 5 ses, eski ve yeni model, ~0,22 $): ortanca süre 1,50 → 1,58 sn; 900 karakter
0,015 $ → **0,030 $ (2 kat; kredi tarifesine dokunulmadı, karar ürün sahibinde)**; dosya 1,76 kat büyük; görsel resim
başı 0,013 $ → 0,02 $ (1,5 kat). Göç `20261210125000_model_gecisi_fiyatlari.sql` yalnız fiyat satırı ekler; kod onsuz
çalışır (gider görünümü eksik kalır).

Bekçi: `ses-modeli-gecisi.test.ts` (harita, ortam, istek yakalayıcısı, Realtime istemcisi sahte soketle, yedek ses
modeli, birebir okuma, eski önbellek planı, birleştirme, panel satırı, bekçiler), güncellenen `ai-model-prices`,
`audio-credits`, `canli-ses-turkce-stt`, `image-model-price`, `ogretmen-karakterleri`, `paket-j2`, `paket-j-denetim`,
`photo-documents`, `sesli-ogretmen-yazi-motoru-sunucu`.

### Hesap silmede Apple iptali, giriş yöntemleri, gizli anahtar hatırlatması (10 Aralık 2026, G-3)

App Store 5.1.1(v): Apple ile açılmış hesap silinince Apple'daki yetkilendirme de iptal edilmeli. Kurulum ve cihaz listesi:
`cortex-plus/docs/delivery/GIRIS-SAGLAYICILARI.md`. Göç `20261210120000_apple_sign_in_tokens.sql` yalnız ekler; **kod
yayınından sonra** uygulanır (kod onsuz çalışır: saklama ve iptal atlanır). Yeniden açmayın:

| Kural | Nerede |
|---|---|
| **Belirteç saklama:** iPhone yerel girişinde `authorizationCode` yanıttan sonra Apple'ın belirteç ucunda (`/auth/token`, `client_id` = paket kimliği) yenileme belirtecine çevrilir; web ve Android'de Supabase oturumunun `provider_refresh_token`'ı (`client_id` = Services ID) `/auth/callback`'te alınır. Supabase belgesi bu alanı Apple için garanti etmez: gelmezse yalnız iPhone yerel girişinin belirteci saklanır. Belirteç AES-256-GCM ile şifreli (anahtar `APP_SECRET`'ten HKDF, amaç `apple-refresh-token`); düz metin, kod ve belirteç günlüğe ve denetim kaydına yazılmaz | `apple-server.ts`, `token-crypto.ts`, `provider-session/route.ts`, `auth/callback/route.ts`, `after-response.ts` |
| **Silmede iptal:** `purgeUserData`'nın en başında (uygulama içi, e-postayla ve yeni hesap silme aynı yoldan) Apple'ın iptal ucu (`/auth/revoke`). Başarıda satır silinir; başarısızsa silme DURMAZ: satır "bekliyor", denetim kaydı (`auth.apple_revoke_failed`), günlük tur (`subscription-renewal` → `runAppleDailyTasks`) bir kez daha dener ve sonuç ne olursa olsun satırı siler. Tabloda hesaba yabancı anahtar yok (satır o tek deneme için hesaptan sonra yaşar) | `revokeStoredAppleToken`, `retryPendingAppleRevokes`, `account-deletion.ts` |
| **İstemci sırrı** her istekte 5 dakikalık ES256 JWT (`kid`, `iss` Team ID, `aud` Apple, `sub` istemci kimliği; Apple sınırı 15.777.000 sn). Sırlar ortamdan: `APPLE_TEAM_ID`, `APPLE_KEY_ID`, `APPLE_PRIVATE_KEY` (.p8, `\n`'li tek satır olabilir), `APPLE_SERVICES_ID`, `APP_SECRET`. Biri eksik ya da anahtar P-256 değilse saklama ve iptal atlanır, `/admin/sistem` "Apple ile giriş" satırı **kırmızı** ("Apple iptali kurulmadı; mağazaya gönderme") | `appleConfigProblems`, `appleSignInHealth` |
| **Apple bildirimleri** `/api/webhooks/apple-signin` (köken denetiminden `/api/webhooks/` önekiyle muaf; kimlik imzadan): JWS Apple'ın açık anahtarlarıyla (`/auth/keys`, 1 saat önbellek, bilinmeyen `kid`'de bir kez tazelenir) doğrulanır, `iss` Apple, `aud` paket kimliği ya da Services ID; `events` nesne ya da JSON dizgesi. `consent-revoked` → saklı belirteç silinir + `admin_reset_device_sessions` (bütün oturumlar); `account-deleted` → YALNIZ denetim kaydı ve kurucuya bildirim (hesap kendiliğinden silinmez); `email-disabled/enabled` → denetim kaydı. Hesap önce belirteç tablosundan, yoksa `user_id_for_apple_sub` (auth.identities) ile bulunur; bulunamazsa 200. Geçersiz imza 400 + güvenlik kaydı | `apple-notifications.ts`, `webhooks/apple-signin/route.ts` |
| **Ayarlar → Giriş yöntemleri:** E-posta ve şifre, Google, Apple; "Bağlı" ya da "Bağla"; Apple'ın gizli adresi "Apple ile gizlenen e-posta". "Bağla" ve "Kaldır" yalnız `AUTH_MANUAL_LINKING=on` iken (Supabase'de elle bağlama açılınca; ayar herkese açık uçta görünmüyor). Bağlama girişle aynı dönüş yolundan (`linkIdentity`; web yönlendirme, uygulamada güvenli pencere, iPhone'da Apple için kimlik belirteciyle). "Kaldır" yalnız Google ve Apple için ve onay penceresiyle; son yöntem kaldırılamaz (istemci ve sunucu aynı kural, `canRemoveIdentity`); Apple kaldırılınca saklı belirteç iptal edilir. E-posta ve şifre bağlı değilse "Şifre belirle" (`/sifremi-unuttum`); kapalı sağlayıcı satırı çizilmez | `sign-in-methods.ts`, `sign-in-methods-card.tsx`, `api/auth/identity/unlink` |
| **Gizli anahtarın süresi** (web ve Android girişi; 6 ayda bir): `scripts/apple-client-secret.mjs` (ağsız, dosya yazmaz) JWT'yi ve bitiş tarihini basar; `APPLE_OAUTH_SECRET_EXPIRES_AT` (YYYY-MM-DD). Günlük tur 30 ve 7 gün kala ve süresi geçince birer kez kurucuya e-posta (uyarı türü `credential`, anahtar `apple-oauth-secret:<tarih>:<eşik>`; vergi hatırlatması kalıbı). `/admin/sistem` kalan günü yazar; iPhone yerel girişi bu anahtara bağlı değildir | `apple-secret-expiry.ts`, `apple-daily.ts`, `alerts.ts` (`credential`, `account` bir kez) |
| **Hukuki metin 2026-12-10** (yeni onay sürümü; açık başka hukuki değişiklik yoktu): KVKK aydınlatma metni Apple'ı kimlik sağlayıcı (ad, e-posta, gizli yönlendirme adresi, hesap kimliği), alıcı ve veri kaynağı (Apple hesap bildirimleri) olarak anar; giriş belirtecinin şifreli saklanması ve silmede iptali "Ne kadar saklıyoruz"da. Gizlilik Politikası aynı liste. Herkes bir sonraki girişte bir kez onaylar | `kvkk-text.ts`, `versions.ts`, `gizlilik/page.tsx` |

Bekçi: `giris-saglayicilari-tamam.test.ts` (şifreleme, istemci sırrı imzası, sahte Apple uçlarıyla takas ve iptal, silmede
başarısız iptalin silmeyi durdurmaması ve günlük tekrar, bildirim imzası, süre hatırlatması, giriş yöntemi kuralı, betik,
göç PGlite'ta), `giris-saglayicilari-tamam-uclar.test.ts` (bildirim ucu, kaldırma ucu), `giris-yontemleri-kart.test.tsx`.
Gerçek Apple uçları testte çağrılmaz: belirteç takası, iptal ve bildirim cihazda / canlıda denenmeli.

## Lansman sağlamlığı (10 Aralık 2026, L-1) — güvenlik göçü, bildirim ve e-posta sınaması, kimliksiz huni, yalnız iPhone

Lansman paketinin ikinci PR'ı. İki göç **dosyası** (canlıya uygulanmadı; ikisi de kod yayınından önce ya da sonra
uygulanabilir, kod onsuz çalışır). Yeniden açmayın:

| Kural | Nerede |
|---|---|
| **Güvenlik göçü** `20261210130000_guvenlik_search_path.sql`: dokuz saf fonksiyonda (`stars_today`, `stars_week_start`, `star_display_name`, `plus_only_action`, `free_meter_limit`, `free_period_key`, `normalize_email`, `unverified_allowance`, `welcome_credit_amount`) `SET search_path = public, pg_temp`; iki tetikleyici fonksiyonda (`consent_records_stamp_profile`, `profiles_canonical_email_guard`) EXECUTE PUBLIC / anon / authenticated'dan geri alınır. Tetikleyici olarak çalışmak EXECUTE izni istemez (Postgres izni tetikleyici kurulurken denetler). Yalnız yetki ve ayar; fonksiyon yoksa atlanır, iki kez çalışınca aynı sonuç | göç, bekçi `faz2-migrations.test.ts` (PGlite: dokuz sonucun önce/sonra aynılığı, gerçek `SET ROLE authenticated` yazımında iki tetikleyicinin çalışması) |
| **Telefon bildirimi sınaması** (Kurucu Kokpiti, yalnız kurucu): kayıtlı anahtar sayısı iOS / Android (bütün hesaplar), APNs ve FCM kimlik bilgisi **tanımlı mı** (değer gösterilmez), "Kendime deneme bildirimi gönder" `POST /api/admin/kokpit/test-push` (kurucu değilse 404, 30 sn'de bir, denetim kaydı `founder_cockpit.push.test`): yalnız kurucunun kendi cihazlarına, sessiz saat ve tercih kapısı olmadan, **sağlayıcının gerçek cevabıyla** (`DeliveryResult.reasons`: APNs "400 BadDeviceToken", FCM "404 NOT_FOUND …", zaman aşımı, bağlantı). Geçersiz anahtar normal gönderimdeki gibi silinir. Satır metni tek yerde | `push-diagnostics.ts`, `push-test-copy.ts`, `push-apns.ts`, `push-fcm.ts`, `kokpit-controls.tsx` |
| **E-posta yedeği**: `/admin/eposta` "Gönderim yolu" kartında "Yedek SMTP ile kendime deneme gönder" (`sendSmtpProbe`: yalnız SMTP, Resend'e uğramaz; hata nedeni parolası silinmiş, 240 karakter; kayıt `email.smtp_probe`). SMTP gönderimi tek yardımcıda (`sendViaSmtp`); `sendEmail` aynı sırayla (Resend → SMTP) | `mailer.ts`, `eposta-actions.ts`, `resend-status-card.tsx` |
| **İlk açılış hunisi, kimliksiz**: `POST /api/app/first-run-metric` {step, platform, appVersion}, oturumsuz. Tablo `first_run_metric_daily` (gün, platform, adım, sayı; kimlik, cihaz, IP, çerez ve sürüm sütunu **yok**; satır güvenliği açık, tarayıcıya izin yok), tek SQL işlevi `bump_first_run_metric` (yalnız service_role). Adım listesi `FIRST_RUN_METRIC_STEPS` (STEP'in on iki adı + "save" kayıt sayfası); bilinmeyen adım ya da platform 400; sürüm biçim olarak denetlenir, saklanmaz. Hız sınırı yalnız taşkına (IP başına dakikada 120; Redis anahtarı süreli). `FIRST_RUN_METRIC=off` yazımı kapatır. İstemci yalnız uygulamada, her adıma bu açılışta ilk girişte bir kez (bellekteki küme; çerez ve cihaz deposu yok), `credentials: "omit"`, beklemez ve atmaz. Kokpitte son 30 günün hunisi (karşılamaya göre pay, iOS/Android) | `first-run.ts`, `first-run-metric.ts`, `first-run-metric-input.ts`, `api/app/first-run-metric`, `first-run-funnel.ts`, göç `20261210140000_first_run_metric.sql` |
| Çerez metni ("izin vermezsen … ölçüm yapılmaz") **analitik çerezler** bölümündedir; huni çerez, cihaz deposu ve kişisel veri kullanmadığı için çelişki sayılmadı (ürün sahibine raporlandı; katılmazsa `FIRST_RUN_METRIC=off`) | `cookie-text.ts` |
| **Yalnız iPhone (1.0)**: `TARGETED_DEVICE_FAMILY = 1`, Info.plist'te iPad yönleri yok. 4 Aralık'ın "iPad çoklu görev: dört yön" kuralı bilerek kalktı | `project.pbxproj`, `Info.plist`, bekçi `lansman-saglamlik.test.ts` |
| **Mağaza inceleme hesabı**: `REVIEW_SEED_ONAY=evet node scripts/seed-review-account.mjs` (`--dry-run`, `--remove`). Yalnız `dgjfyewgrukglsehyntc`; e-posta ve parola ortamdan (`REVIEW_ACCOUNT_EMAIL`, `REVIEW_ACCOUNT_PASSWORD`); yalnız `app_metadata.review` işaretli hesaba yazar. 30 günlük Plus (`plus-aylik`), hazır müfredattan "YKS TYT Temel Matematik Hazırlığı" kurulumun **kendi ucuyla** (oturum çerezleri `@supabase/ssr`'nin kendi biçiminde; model yok); kurulumun 2 Kredisi paket kredisi 600'e yeniden yazılınca sıfırlanır (`grant_period_credits` havuzu yeniler). İnceleme notu taslağı uyumluluk belgesinde | `seed-review-account.mjs`, `MAGAZA-UYUMLULUK-KONTROL.md` bölüm 4 |

Bekçi: `lansman-saglamlik.test.ts` (Resend 429'da doğrulama e-postası SMTP'den, SMTP denemesi, bildirim satırı ve yalnız kurucunun
cihazları, huni ucunun yazdığı alanlar ve 400'ler, istemcinin çerezsiz tek gönderimi, göç PGlite'ta, iPhone, betik kuralları),
`faz2-migrations.test.ts` (güvenlik göçü), `mobil-magaza-hazirlik.test.ts` (iPad yönü yok).

## Mobil kabuğun son hâli (10 Aralık 2026, T-1) — simge alt çubuk, soru çubuğu, sınav şeridi ve halka, ilk ekran, tek ikon dili

Lansman paketinin üçüncü PR'ı; onaylı tasarım. Göç yok. PR-4B'nin yazılı sekmeleri, ana ekran kartı ve "Öğretmenine sor"
çubuğu **bilerek değişti**. Yeniden açmayın:

| Kural | Nerede |
|---|---|
| **Alt çubuk yalnız simge** (telefonda, web ve uygulama): cam tepside Ana Sayfa, Sınavlar, Kütüphane, Profil; ad ekranda yok, erişilebilir adda (`aria-label`). Etkin sekmede cam hap (üstten beyaz ışık, iç kenar parlaması) ve simgenin altında 16×3 px kurdele çizgi; hap görünüm geçişiyle kayar (`aria-current`). "+" 62 px: 2,5 px konik kurdele halka içinde beyaz daire, koyu artı, hafif gül ışığı; `aria-label="Yeni"`. Profil'deki planlı halka kalktı (tek ikon dili) | `student-bottom-nav.tsx`, `cx-shell.css` |
| **Soru çubuğu** (yalnız uygulamanın ana ekranında): alt çubuğun 12 px üstünde, 54 px, aynı cam tepsi; solda 32 px kurdele halka, metin "{Karakter}'{ek} sor ya da konuş" (ad beyaz 600; ek Türkçe ünlü uyumu ve kaynaştırmayla koddan, `turkishDative`), sağda 40 px beyaz daire mikrofon (dokunma alanı 44, `aria-label="Sesli konuş"`). Çubuk yazılı sohbeti açar (`HOME_START_EVENT`; kimse dinlemezse `/ogretmen?basla=1`), mikrofon sesli görüşmeyi (`HOME_VOICE_EVENT`; öğretmen v3 dinler, dinlemiyorsa yazılı sohbet). Karakterin adı hesaptaki seçimden (`teacherCharacter`) | `mobile-home.tsx` (`AskBar`), `home.ts` (`askBarParts`), `chat-panel.tsx` |
| **Ana ekran, hazırlığı olan öğrenci:** üst satır "Merhaba {Ad}" 22/700, seri/kredi/çan 40 px yüzey-1; **sınav şeridi** 78×76 kutular (mono tarih "22 ARA", kalan gün 22/700 tabular, "gün"); sınavı geçmiş hazırlık yok, en yakın sınav önce, tarihsizde dersin kısa adı (en çok 8 harf; sığmazsa üç harflik kısaltma "Mat."), sonda kesik çizgili "+" (`aria-label="Yeni sınav hazırlığı"`). Seçim ana ekranın hazırlığını değiştirir ve `cp_focus_prep` çerezinde hatırlanır (sunucu açılışta okur). **Halka** 212 px (360×800'de 184, 700 px'ten kısa ekranda 156), dolgu kurdele, ortada yüzde ve "HAZIRLIK"; yüzde kayıtlı **Genel Hazırlık**'tan (`storedReadinessPct`: `learning_tracking.examReadinessPct`, yalnız güncel formül sürümüyle; yoksa %0, uydurma yok); açılışta bir kez dolar. Altında mono kehribar ders etiketi, **iki tonlu başlık** (ilk kelime üçüncül), sıradaki adımın satırı ("{adım} · {dk} · {X} Kredi", bedel `stepCreditCost`), tek birincil **"Devam et"** (54 px beyaz hap), dört çip (Soru çöz · Konu testi · Kartlar · Doğru/Yanlış). "Bugün" kartı, günlük görev ve haftalık noktalar bu ekranda yok. İçerik soru çubuğunun üstünde biter | `mobile-home.tsx`, `home.ts` (`examStripItems`, `initialHomePrepId`, `twoToneTitle`, `ringPercent`, `homeStepMeta`, `MOBILE_HOME_CHIPS`), `home-cockpit.ts` (`readinessPct`), `ogretmen/page.tsx` |
| **Yeni öğrencinin ilk ekranı** (hiç hazırlık yok): H1 "İlk dersini *birlikte* kuralım." (vurgu italik), ilk açılış cevaplarından tek satır ("Hedefin TYT, sınavına 1–3 ay var. Notunu ver, çalışma yolun çıksın."; süre ilk açılışın **aralığıyla** yazılır, gün sayısı uydurulmaz; hedef ya da süre yoksa yalnız ikinci cümle), "Notunu yükle" kartı ("Not seç" / "Fotoğraf çek": dosya sunucuya gitmeden misafir köprüsüyle kurulumun materyal adımına), iki satır kart (hazır müfredat `firstStepPlan.curriculumHref`, tek soru çöz), kredi satırı (sayılar `config.ts`'ten; hediye yazılmadıysa doğrulama cümlesi). Emoji ve "Şimdilik gizle" yok; eski başlatıcı mobilde kullanılmaz | `mobile-first-screen.tsx`, `first-screen.ts` |
| **Kayıttan sonra kurulum (D8):** ilk açılışta seçilen kaynak doğrulanınca kendiliğinden başlar (10 Aralık 12 adım bölümü). Kurulum sihirbazı taslak yoksa sınav tarihini ilk açılışın aralığının gün sayısıyla ön doldurur (`firstRunExamLeadDays`: 7 / 21 / 60 / 90; "belli değil"de varsayılan 30); hedef zaten kayıttan gelir (`examTrackForGoal`) | `first-run.ts`, `exam-create-wizard.tsx` |
| **Tek ikon dili** (yalnız uygulamada, `html.cx-native`): 3B simge (`Icon3D`) ve etiket başındaki emoji (`EmojiLabel`, tek başına `EmojiIcon`) aynı HTML'de çizgi ikon ikiziyle çizilir; uygulamada emoji/3B gizli, ikiz görünür (24 px, çizgi 1,7, renk metinden); web'de ikiz `!important` ile gizli (`globals.css`), görünüm değişmez. İki hâl CSS ile seçildiği için açılışta titreme yok; etiket metni aynı. Eşlemeler tek dosyada (`ICON_3D_LINE`, `EMOJI_LINE`); yeni 3B simge ya da etiket başına yeni emoji eklenirse oraya da. "+" sayfası doğrudan çizgi ikon. Masaüstü web, e-posta, öğrencinin/modelin yazdığı içerik kapsam dışı | `components/ui/emoji-label.tsx`, `components/ui/line-icon-map.ts`, `lib/ui/emoji-label.ts`, `icon-3d.tsx`, `native-theme.css` |
| **iPhone'da kenardan geri:** `allowsBackForwardNavigationGestures` (geçmişte geri; geçmiş boşsa hiçbir şey). Ders ve test cevapları sunucuda ve cihazda (taslaklar) kayıtlı, sesli görüşme sayfadan çıkınca kapanır ve kaydedilir; ek çıkış onayı gerekmedi. **Cihazda denenmedi** | `CortexBridgeViewController.swift` |

Fikstürler: `/e2e/ana-ekran?mobil=1&hazirlik=1` (uygulama kimliğiyle), `/e2e/ana-ekran?mobil=1` (ilk ekran), `/e2e/mobil/*`. Bekçi:
`mobil-kabuk-son.test.tsx` (yönelme eki, şerit, açılış seçimi, halka, ilk ekran cümleleri, ön dolu tarih, emoji ayırma, ikon eşlemeleri,
mobil kabukta emoji taraması, ders/test/çözüm ekranlarında düz emoji etiketi yok), `mobil-tema-galeri.test.tsx`, `mobil-ana-ekran-gezinme.test.tsx`;
e2e `mobil-ana-ekran.spec.ts` (360×800, 375×667, 390×844, iki tema: taşma, bloklar üst üste binmez, çipler soru çubuğunun üstünde, dokunma ≥ 44 px,
halka ölçüsü), `mobil-tema-galeri.spec.ts`, `kabuk.spec.ts`.

## Bekleme ekranı ve ilk dersin önden yazımı (10 Aralık 2026, T-2)

Lansman paketinin dördüncü PR'ı. İki iş: yol adımının bekleme ekranı gerçek aşamalarla, ve "önceden üretim yok" kuralının
(3 Aralık 2026) **tek istisnası**: hesabın ilk hazırlığının ilk dersi. Göç yok (`exam_prep_prefetch` tablosu 3 Ekim'den
beri duruyor). Yeniden açmayın:

| Kural | Nerede |
|---|---|
| **Bekleme ekranı (yol adımı):** mobilde (≤767 px ve uygulamada) tam ekran, masaüstünde bugünkü kart, aynı metinler. Üstte 44 px kapat ve mono "{TÜR} · {X} KREDİ" (bedel `stepCreditCost`), H1 "Dersin *hazırlanıyor.*" (türe göre: Testin, Kartların, Podcast'in…; vurgu italik, uygulamada Newsreader), alt satır "{adım adı} · notunun N sayfasından" (belgesizde "hazır müfredattan"), 92 px kurdele halka (hareket azaltmada durur) ve üç aşama, dipte "Ders açılmazsa kredin kendiliğinden iade edilir." 45 sn uyarısı, hata ve "Tekrar dene" aynen. Çalışma Stüdyosu'nun bekleme kartı değişmedi (düğüm kimliği verilmezse bugünkü görünüm) | `generation-wait-card.tsx` (`stageView`), `node-generation-progress.tsx`, `node-stage-copy.ts`, `generation-wait.css` |
| **Aşamalar gerçek:** 0 istek geldi (açılış), 1 yazım başladı (motor çağrısı; kaynak sayfa sayısı ve belgesizlik), 2 ilk ekran açılıyor (dersin ilk jetonu, öbür türlerde motor cevabı döndü). Kayıt Redis'te (yoksa sunucu belleği), anahtar kullanıcı + düğüm, 10 dk; yalnız ileri gider, yeni açılış (0) sıfırlar; üretimi asla durdurmaz. Ekran `GET /api/learning/exam-prep/wait-stage` ile 1,2 sn'de bir yoklar (yalnız kendi kaydı); zamanla ilerleyen çubuk yok. Uç adı bilerek `/exam-prep/node` ile başlamaz (yol ucunun istek sayan testleri) | `node-stage.ts`, `wait-stage/route.ts`, `node/start.ts`, `node/generation.ts`, `teacher-lesson-run.ts` (`onFirstToken`) |
| Bekleme oyununun başlığı "BEKLERKEN · DÜNKÜ TEKRARIN"; sayaç ("1 / 3") oyunun kendi üst satırında (ikinci sayaç yazılmaz); kuralları aynen (3 sn kapısı, en çok 3 soru, sunucuda notlama, model ve kredi yok); kayıtlı tekrar yoksa ısıtma kartları. **Çağırana her çizimde yeni işlevle durum bildiren etki yazılmaz:** ilk sürümde sayaç bildirimi (`onProgress`) sonsuz çizim döngüsü kurdu, test işçisi bellek yetersizliğiyle çöktü | `wait-review-game.tsx` |
| **İlk dersin önden yazımı — uygunluk** (saf karar `decideFirstLessonPrefetch`): hesabın bu hazırlık dışında hazırlığı yok (`deneme` ve `hedef` kaydı sayılmaz), hesapta daha önce önden yazım olmadı (`LESSON_PREFETCH` kullanımı ya da tablo satırı: silip yeniden kurmak ikinci önden yazım vermez), yolun ilk `lesson` düğümü (sıra numarasıyla) açılmamış ve kapalı değil, ders hazır müfredat havuzundan açılmıyor (`poolSliceForTopic`), harcanabilir kredi ≥ 5 (kurucu sınırsız), harcama sigortası atmamış, koruma modu kapalı, `APP_SECRET` var. Okumalardan biri düşerse önden yazım yok | `first-lesson-prefetch.ts` |
| **Tetik:** kurulum ucu yanıttan sonra (`after`) öğretmen analizini en çok 45 sn bekler, uygunsa düğüme `session_meta.firstLessonPrefetch = true` yazar ve yol ucuna **imzalı iç istek** gönderir (`x-cp-first-lesson-prefetch`: kullanıcı.düğüm.bitiş.HMAC, `APP_SECRET`, 2 dk; öğrencinin çerezi taşınmaz). Uç imzayı ve gövdedeki düğümün imzadakiyle aynı olduğunu denetler, 202 döner, yazım yanıttan sonra kendi 300 sn'siyle koşar | `create/route.ts`, `exam-prep/node/route.ts` |
| **Yazım:** yalnız işaretli `lesson` düğümünde ve öğrenci açmamışsa; kilitli düğüm açılmaz (durumu değişmez); `exam_prep_prefetch` satırı sahiplenilir (ölü "creating" 3 dk sonra devralınır); motor kredisiz (`charge: false`, kullanım `LESSON_PREFETCH`, üretim yuvasında önceden yazım payı) ve hızlı işlem kuralı aynen (`fastAllowedFor`); kavram kavram yayımlar; öğrencinin bekleme aşamasını yazmaz. Bitince öğrenci bu arada devraldıysa ders onun kaydına düşer, kredisi kesinleşir; değilse hazır diye bekler; öğrenci soğuk açtıysa atılır. Düşerse devralan kayıt olduğu kadarıyla kapanır, kredi iade | `node/first-lesson.ts` (`runFirstLessonPrefetch`), `node/generation.ts` (`prefetch` kolu, `settleAdoptedFirstLesson`) |
| **Öğrencinin açılışı:** yalnız işaretli düğümde tabloya bakılır (öbür açılışların sorgu sırası değişmez; sözleşme testleri aynı). Hazırsa 5 Kredi ayrılır, kayıt açılır, kredi kesinleşir, motor çağrılmaz; kredi yetmezse 402 ve hazır ders yerinde kalır. Yazım sürüyorsa (parça parça açılan istemcide) yayımlanmış kısımla kayıt açılır (`adoptedPrefetch`), kalanı yazıldıkça düşer, kredi yazım bitince kesinleşir; yazım yeni başladıysa ilk ekran 20 sn'ye kadar beklenir, yoksa soğuk yazım. Yarış (yazım tam o an bittiyse) hazır ders hemen o kayda geçer. Kredi anahtarı `…_prefetched` (ilerleme yoklamasının takılı yazım iadesi aynı anahtarı tanır) | `node/first-lesson.ts` (`serveFirstLessonPrefetch`), `node/start.ts` |
| **Temizlik:** 14 gün açılmayan önden yazım günlük bakımda silinir (yeni cron yok) | `cleanupFirstLessonPrefetch`, `cron/subscription-renewal` |

Bekçi: `ilk-ders-onden.test.ts` (uygunluk kararı, imza, kurulum tetiği: ikinci hazırlık / kredi 4 / sigorta / koruma / daha önce
önden yazım / dersi olmayan yol; imzalı iç istek: kredisiz yazım ve kayıt açılmaması; işaretsiz ders, test, kart, podcast ve
açılmış düğüm yazılmaz; devralınan yazımın kredisi kesinleşir; öğrencinin açılışında hazır ders 5 Kredi ile, 402'de ders yerinde,
yazım sürerken devralma; işaretsiz düğümde tabloya bakılmaz; gerçek aşamalar), `bekleme-ekrani.test.tsx`, `on-uretim-yok-sirali-yol.test.tsx`
(istisna dışında önceden yazım yok), `node-route-contract.test.ts` (motor girdisine yalnız `onFirstToken` eklendi); e2e `bekleme-ekrani.spec.ts`
(uygulamada 360×800 ve 390×844 tam ekran, masaüstünde kart), `bekleme-oyunu.spec.ts`.

### Güvenli elle bağlama (11 Aralık 2026, G-4) — kimlik doğrulama, haber, 24 saatlik kilit, günlük sınır

Ürün sahibi: "güvenlik kontrollü bir şekilde; iyi yönlendirmeli; kullanıcılarım hata ile karşılaşmayacak". Ayarlar →
Giriş yöntemleri'ndeki "Bağla" ve "Kaldır" (G-3) dört korumayla. Göç `20261211120000_guvenli_elle_baglama.sql` yalnız ekler
(üç tablo, `auth.identities` üzerinde bir tetikleyici, dört işlev); **kod yayınından sonra**, Supabase'de "Allow manual
linking" ve Vercel'de `AUTH_MANUAL_LINKING=on` göçten SONRA açılır. Yeniden açmayın:

| Kural | Nerede |
|---|---|
| **Asıl kapı veritabanında:** `guard_identity_link` (BEFORE INSERT, `auth.identities`): var olan hesaba farklı e-postalı (ya da e-postasız) Google / Apple kimliği ancak geçerli bağlama izniyle (`identity_link_permits`, 10 dakika, bağlamada tüketilir) eklenir; yoksa `identity_link_not_permitted`. Etkilenmeyenler: yeni kayıt (hesabın ilk kimliği), aynı e-postanın kendiliğinden birleşmesi, e-posta kimliği. Tetikleyicinin kendi hatası girişi durdurmaz (iç blok "izin ver"e düşer); yalnız bilinçli ret atar. Açık oturumu olan biri Supabase'e doğrudan `linkIdentity` atsa da izinsiz farklı hesap bağlayamaz | göç |
| **Taze kimlik:** bağlamadan (`/api/auth/identity/link-start` izni yazmadan) ve kaldırmadan önce son 10 dakikada gerçek doğrulama: jetonun `amr` iddiası (jeton yenileme sayılmaz) ya da `/api/auth/reauth` (hesabın şifresi; yoksa e-postaya 6 haneli kod, 10 dk geçerli, kod başına 5 deneme veritabanında karşılaştırmadan ÖNCE sayılır, 30 sn arayla, 15 dk'da en çok 3 kod; kodun kendisi saklanmaz). Başarıda aynı oturuma bağlı, imzalı (`APP_SECRET`), httpOnly, SameSite=Strict `cp_reauth` çerezi, yol `/api/auth`, 10 dakika. Şifre ayrı, oturum yazmayan istemciyle doğrulanır; açılan geçici oturum yalnız kendisi (`scope: "local"`) kapanır | `account-security.ts`, `account-reauth.ts` |
| **Haber:** her bağlama ve kaldırmada kayıt (`account_security_events`, kimlik başına tek satır: aynı dönüş iki kez haber üretmez), işlem e-postası (gece sessizliği yok) ve hesap bildirimi (`account`, kapatılamaz). İkisinde de imzalı "Bu ben değilim" bağlantısı (7 gün). Gönderen adres ve cihaz bilgisi yazılmaz. Google / Apple ile girişte kimlik **yeni** eklendiyse (son 10 dakika, hesapta başka yöntem var; aynı e-postanın kendiliğinden birleşmesi dahil) de haber verilir | `account-security-server.ts`, `templates/account-security.ts`, `auth/callback`, `provider-session` |
| **24 saatlik kilit ve günlük sınır:** son 24 saatte bağlanan (geri alınmamış) yöntem varsa başka yöntem kaldırılamaz (409 `recent_link_lock`, bitiş anıyla; yeni yöntemin kendisi kaldırılabilir); son 24 saatte en çok 3 değişiklik (429 `daily_limit`). Okuma düşerse işlem durur (503), güvenlik gevşemez | `recentLinkLock`, `changeLimitReached` |
| **"Bu ben değilim"** `/hesap-guvenligi?t=` (herkese açık, noindex, robots'ta kapalı, onay kapısı ve kurulum yönlendirmesinden muaf): GET yalnız okur, işlem düğmeyle (`POST /api/auth/hesap-guvenligi`, IP başına 10 dk'da 10). Olay bir kez sahiplenilir; bağlama olayında yeni kimlik silinir (`undo_identity_link`, hesapta başka yöntem kalıyorsa; sağlayıcı listesi kalan kimliklerden), Apple'da saklı belirteç iptal, hesap bütün cihazlardan çıkar (`admin_reset_device_sessions`), destek talebi açılır, denetim kaydı `auth.identity_change_reported`. Silme düşerse olay geri açılır, yarım iş kalmaz | `account-security-undo.ts`, `app/hesap-guvenligi` |
| **Ekran:** Bağla ve Kaldır tek pencerede adım adım: ne olacağı → (gerekirse) kimlik doğrulama (şifre, göster/gizle; "Şifremi hatırlamıyorum, e-postama kod gönder"; kod alanı tek kullanımlık kod otomatik doldurmayla, yeniden gönderme geri sayımlı) → doğrulanınca işlem kendiliğinden sürer → sağlayıcının sayfası. Kilit bitiş saatiyle (Türkiye saati) anlatılır; yeniden denemenin işe yaramadığı hatalarda yalnız "Tamam". Dönüş Ayarlar'da tek satır (`?baglama=tamam|olmadi|baska-hesap|kapali|sinir`), adres temizlenir. Vazgeçmek sessiz. Pencere dışarı dokunuşla kapanmaz (yazılan kaybolmasın), Escape ve "Vazgeç" kapatır, odak açan düğmeye döner. Bütün cümleler tek dosyada | `sign-in-methods-card.tsx`, `account-security-dialog.tsx`, `account-security-copy.ts` |
| **Bağlamada eski oturum kapanır:** bağlama yeni oturum açar; bu cihazın önceki oturumu (`retire_auth_session`, yalnız aynı hesabın oturumu) yanıttan sonra kapanır, 2 cihaz sınırında öğrencinin öbür cihazı düşmesin. Eski ve yeni oturum kimliği aynıysa dokunulmaz | `retireOldSession` |
| Hesap silinince üç tablo da silinir (göç yoksa atlanır) | `account-deletion.ts` |
| **KVKK aydınlatma metni 2026-12-11** (Burhan'ın kararı: "KVKK'ya ekle ve herkes tekrar onaylasın"): hesap güvenliği verisi (giriş yöntemi değişikliklerinin kaydı, doğrulama kodunun geri çevrilemez özeti; IP ve cihaz bilgisi yazılmaz), amacı (hesabın ele geçirilmesini önlemek, "Bu ben değilim"), hukuki sebebi (meşru menfaat m.5/2-f) ve saklama süresi. Onay sürümü yükseldi: herkes bir sonraki girişte değişiklik notuyla bir kez yeniden onaylar | `kvkk-text.ts`, `versions.ts` |

Bilinen sınırlar: şifre doğrulaması Supabase'in giriş ucunu sunucudan çağırır (Supabase'in IP başına giriş sınırına sayılır; seyrek iş). Eski
oturumun kapanması Supabase'in bağlamada yeni oturum açtığı varsayımına dayanır; aynı oturumu sürdürürse hiçbir şey kapanmaz.

Bekçi: `guvenli-elle-baglama-sql.test.ts` (göç PGlite'ta: kayıt, aynı e-posta, izinsiz ret, izin tüketimi ve süresi, geri alma, deneme sayacı,
oturum kapatma, erişim), `guvenli-elle-baglama.test.ts` (saf kurallar, dönüş yolları, metinler, e-postalar), `guvenli-elle-baglama-uclar.test.ts`
(uçlar ve dönüş), `giris-yontemleri-kart.test.tsx`, e2e `giris-yontemleri.spec.ts` (360, 390, 1280 px).

## Tam ekran sesli görüşme ve ilk 2 dakika hediye (11 Aralık 2026, T-3)

Lansman paketinin T-3'ü; onaylı tasarım. Göç `20261211130000_voice_gift.sql` yalnız ekler, **kod yayınından sonra**
uygulanır (göç yokken hediye hiç verilmez, kredili görüşme bugünkü gibi). Faturalama değişmedi (dakika 15 Kredi, ilk
dakika bağlantıda, 5 sn koruması, kurucu sınırsız). Yeniden açmayın:

| Kural | Nerede |
|---|---|
| **Tam ekran yalnız uygulamada ve ≤ 768 px web'de** (`CALL_FULLSCREEN_MAX_WIDTH`); masaüstünde bugünkü ince çubuk. Kök `role="dialog"`, odak içeride döner, alt çubuk gizli (`html.cx-call-open`). "Sohbete küçült" (aşağı ok, Esc) ekranı kapatır ama görüşme **sürer**; çubuktaki "Tam ekrana dön" geri getirir. Durum ses çubuğunun kancasında; ekran çizim bileşeni | `realtime-call-screen.tsx`, `realtime-call.css`, `realtime-voice-bar.tsx` |
| **Üç durum:** dinliyor (208 px kurdele halka, gerçek mikrofon düzeyi, öğrencinin son iki sözü, "ÖĞRETMEN KONUŞURKEN ARAYA GİREBİLİRSİN"), düşünüyor (yavaş nabız; arama sürerken "Araştırıyor"), anlatıyor (halka 380 ms'de 72 px'e küçülüp sol üste geçer; okunan kelimeler beyaz, gelmiş ama okunmamışlar soluk; tahta kartı "TAHTA · ÖZET" en çok 3 madde; çipler "Daha basit anlat" · "Örnek ver" · "Beni yokla"). Alt satır Fotoğraf 56 · Mikrofon 64 beyaz · Yazı 56 · Bitir 56 kırmızı. Üst satır "01:24 · KALAN 3 DK", kurucuda "SINIRSIZ", hediyede "HEDİYE · 1:12" | `call-screen.ts` (`CALL_COPY`, `callClockLine`, `applyCallUpdate`) |
| **Beta tek sabit** `VOICE_BETA` (ad yanında mono "BETA"; "Konuş" düğmesinde de) | `call-screen.ts` |
| **Halkaya dokun = sözünü kes, yoklamasız:** yalnız öğretmen konuşurken ya da düşünürken; Space / Enter; titreşim. `interruptNow` eski cevabın isteklerini iptal eder, kuyruğu boşaltır, sözü görünen kelimede dondurur; yoklama turu gitmez (10 Aralık'ın bekletme/yoklama kuralı sesle gelen araya girmede aynen) | `voice-conversation.ts` (`interruptNow`), `use-realtime-tutor.ts` (`interrupt`) |
| **Çipler ve "Yazı" öğrencinin sözüdür** (`sendText`: süren cevap kesilir, ses yok, yazıya döküm yerine metin) | `voice-conversation.ts` |
| **Söz bitince ≤ 150 ms'de "düşünüyor" + tek yumuşak ton** (`feedback("thinking")`, ses tercihine bağlı) | `feedback.ts`, `use-realtime-tutor.ts` |
| **Akışlı ilk cümle:** çalıcı Web Audio akışını destekliyorsa istek `stream=1` taşır; turun YALNIZ ilk cümlesi Realtime'ın 24 kHz PCM parçalarıyla gelir (`audio_chunk`), bitişte `audio` `streamed: true`. Akışta birebir okuma yeniden denemesi yok (parçalar çalmaya başladı). Akış çalıcısı ayrı `AudioContext` (bekletme mikrofonu durdurmasın). Desteklemeyen tarayıcıda bugünkü bütün ses. Ölçüm (11 Aralık 2026, 6 cümle × 2, gerçek model): ilk ses ortanca 1.354 → 797 ms, en kötü 2.187 → 1.878 ms | `realtime-speech.ts` (`onAudioDelta`), `speech.ts` (`onAudioChunk`), `voice-turn.ts`, `voice-playback.ts` (`PcmStream`, `playPcmStream`) |
| **İlk 2 dakika hediye:** doğrulanmış hesap başına bir kez, aynı posta kutusunun öbür yazımı alamaz (`normalize_email`; silinen hesabın kaydı tutulmaz), İstanbul gününde en çok 200 (kokpitten 1–5000; bayrak `voice_gift`, `metadata.daily_cap`), harcama sigortası ya da koruma modu açıkken yok. Hak **bağlantıda** alınır (`claim_voice_gift`, danışma kilidi + gün sayacı yarışsız); iki hediye dakikası 0 Kredi (`settle: "gift"`, anahtar `live_voice_gift:<oturum>:min:<n>`); bağlantıdan sonraki ilk 5 sn'de teknik kopmada hak geri verilir (`release_voice_gift`). Hediye süresinde kredi düşmez ve üçüncü dakika **onaysız başlamaz**: süre dolunca görüşme temizce biter (sebep `gift`), konuşma kaydedilir, pencere "Devam et · dakikası 15 Kredi" (yeni kredili oturum, aynı sohbet) ya da kredi yoksa "Kredi al". Hediyeyle başlamak istenip hak yoksa 409 `gift_unavailable` (kredili açılmaz). Kurucuda hediye yok | `voice-gift-rules.ts`, `voice-gift.ts`, `session.ts`, göç |
| "Konuş" altında rozet "İlk 2 dakika hediye" yalnız hak varsa (`GET /api/tutor/voice-gift`, salt okuma) | `voice-gift-client.ts`, `teacher-v3-composer.tsx` |
| **Kokpit** (canlı sesli öğretmen kartı): bugünkü hediye / tavan, hediyeyi kullanan, hediyeden SONRA kredi harcayan, hediyeden sonra paket alan; tavan formu yalnız kurucu (`voice.gift_cap.saved`) | `voice-cockpit*.ts`, `voice-gift-actions.ts`, `voice-gift-cap-form.tsx` |
| Hesap silmede `voice_gift_claims` satırı gider. KVKK aydınlatma metnine hediye notu L-2'de (hukuki sürümle birlikte) | `account-deletion.ts` |

Fikstür `/e2e/sesli-gorusme` (`?hediye=1`, `?baslat=0`); `/e2e/sesli-ders` bilerek ince çubukta kaldı. Bekçi: `sesli-gorusme-hediye.test.ts`
(oturum: bakiyesiz açılış, hak bağlantıda, kredi düşmez, üçüncü dakika 409, bekçi, ilk saniyede geri verme; göç PGlite'ta: bir kez, posta
kutusu, doğrulanmamış, tavan, geri verme, yetkiler; kokpit; akışlı ses sunucu), `sesli-gorusme-ekran.test.tsx` (halkaya dokunma, Space/Enter,
pasif halka, Esc, çip, `interruptNow`, `sendText`, akış), e2e `sesli-gorusme.spec.ts` (360×800 ve 390×844 uygulama kimliğiyle: üç durum, halka
208/72, taşma, dokunma ≥ 44 px, küçült ve geri dön `/end` göndermez, Bitir; hediye bitişi ve "Devam et"; 1280 px'te tam ekran yok).
**Cihazda denenmedi:** iPhone ve Android'de Web Audio akışı, titreşim, kilit ekranı.

## Her tuş kalite kapısı (11 Aralık 2026, L-9A) — otomatik tarama, dokunma alanı 44 px

"Her düğme bir şey yapıyor mu" sorusunun makine cevabı. Ayrı CI işi `her-tus` (ana `e2e` işi `--grep-invert @her-tus`
ile onu atlar). Göç yok. 6 Kasım'ın telefon dokunma tabanı (36 px) bilerek 44 px'e çıktı. Yeniden açmayın:

| Kural | Nerede |
|---|---|
| **Taranan sayfalar tek listede:** bütün örnek ekranlar (`/e2e/*`, parametreliler örnekleriyle) ve mobil galerinin her ekranı (`uret-<iş>`: `FLOW_JOBS`). Yeni fikstür listeye girmeden bekçi düşer | `tests/e2e/her-tus-pages.ts`, bekçi `her-tus-liste.test.ts` |
| **Dört tur:** uygulama kimliğiyle ve kimliksiz, 390×844 ve 360×800. 390'da her görünür ve etkin düğme, bağlantı, sekme, anahtar, onay kutusu ve seçim öğesi tıklanır; etki aranır: adres · DOM (sayfa açılınca 0,9 sn kendiliğinden değişen düğümler sayılmaz) · ağ isteği (önceden yükleme ve statik dosya değil) · pencere / dosya seçici / yeni sekme / indirme / yazdırma · odak · denetimin değeri. Hiçbiri yoksa "ölü düğme". 360'ta aynı öğeler yalnız ölçülür (davranış genişlikle değişmez) | `her-tus.spec.ts`, `her-tus-scan.ts` |
| Aynı turda: konsol ve sayfa hatası 0, yatay taşma 0, erişilebilir ad, **dokunma alanı ≥ 44 px** (görünen kutu küçükse ortadan ±21 px'teki noktalar hâlâ öğeye ya da etiketine düşmeli: görünmez `::after` genişletmesi geçerlidir; cümlenin içindeki bağlantı hariç), öğenin ortasının üstüne başka öğe binmiyor, **görünmez yazı yok** (öğenin yazısı ardındaki düz zeminle karşıtlığı < 1,5; gradyan ya da resim zemin ölçülmez) | aynı, `invisibleText` |
| **Uygulama temasının koyu yazı listesi `:where()` içinde** (özgüllük 0,2,1): yalnız sınıfın temel kuralını (beyaz yazı + eylem zemini) ezer, aynı sınıfın ikincil hâlleri (kapalı düğme, sonuç kartının ikincil düğmesi, "Atla", "Diğer seçenekler") daha özgül kurallarıyla kendi yazı rengini korur. Önce `:is()` idi ve tarama 15 görünmez yazı buldu (hepsi uygulama kimliğinde): ikincil düğmeler koyu zeminde koyu yazı; seviye kontrolünün "Kontrolü başlat"ı, kurulumun seçili hızlı sınav düğmesi ve `ui.v2.ders` sarmalayıcısı olmayan ders düğmesi (`.als-cta`: ders önsözü, eski ders sayfası) beyaz zeminde beyaz yazı. `.als-cta` yazısı zeminine göre `--als-on-action`'dan (Kareli Defter çivit zemin, beyaz yazı), yoksa koyu. **Yeni ana düğme `color: var(--c-on-action)` yazar**; sabit beyaz yazılırsa tarama düşer | `native-theme.css`, `live-notebook.css`, bekçi `her-tus-duzeltmeler.test.tsx` |
| **Tıklanmayanlar** (yıkıcı ya da harcatan; varlık ve etkinlik yine denetlenir): sil / kaldır, çıkış yap, satın al / öde / kredi al, bitir, 0'dan büyük Kredi yazan eylem. Bağlantılar tıklanmaz (adresleri bağlantı taramasında). Zaten seçili sekme, filtre, radyo ve sayfa (`aria-selected/pressed/checked/current`) ve `pointer-events: none` öğe tıklanmaz | `NO_CLICK_PATTERNS` (en çok 6, gerekçeli) |
| **Ağ sahte:** `/api/e2e/*` fikstür uçları dışındaki her `/api` isteği 404 alır; ürün, uç düşünce çökmemeli (çökme kusurdur). Tarayıcının bu 404 için yazdığı satır sayılmaz. Uygulamanın açılış karşılaması ve günün seri kutlaması cihazda görülmüş sayılır (kendi testleri var) | aynı |
| **Örnek ekranın kendi iskelesi** (fikstürü süren düğme, örnek gezinme) `data-her-tus="iskele"` taşır ve taranmaz; işaret yalnız `src/app/e2e` içinde (bekçi). Ürün bileşeninin üst bileşene bildirdiği olay (`onFinish`, `onClose` …) örnek ekranda boş işlev değil `fixtureCallback(ad)`: görünüm değişmez, tarama bunu etki sayar | `src/app/e2e/fixture-callback.ts` |
| **Bağlantı taraması:** kaynaktaki sabit iç adresler (`href`, `router.push/replace/prefetch`, `redirect`, `permanentRedirect`; `${…}` parçalı yol hariç) yerel üretim derlemesinde 404 ve 5xx vermez | `her-tus-baglanti.spec.ts` |
| **Dokunma alanı 44 px telefonda (≤ 480 px), tek dosyada:** hap, sekme, çip, satır ve metin düğmeleri `min-height: 44px`; simge düğmeleri 44×44 kare; yol düğümü saydam düğme 44 (görünen nokta kendi ölçüsünde); sözleşme onay kutusu görünür 20 px, dokunma alanı ortalanmış 44×44 `::after`; tek başına duran metin bağlantısı `cp-tap-link`. Kurulumun takvimi 7 sütunda 44 px'e ancak kartın iç payına taşarak sığar: telefonda takvim kutusu çerçevesiz ve kartın kenarına kadar. Kendi dosyasında daha özgül seçiciyle sabitlenmiş öğe aynı seçicinin bir basamak özgülüyle yazılır; `!important` yazılmaz (daha büyük tabanı küçültürdü). Yeni küçük düğme önce bu dosyadaki sınıflardan birini dener | `src/styles/mobile-tap-targets.css`, bekçi `mobil-denetim-6-kasim.test.ts` |
| **Canlı duman testine uygulama kimliğiyle ikinci tur:** aynı oturumla ana sayfalar `CortexPlusApp` kimliğiyle açılır (durum kodu, `html.cx-native`, alt çubuk, iskeletin kalkması, yana taşma); yalnız okur | `authenticated.spec.ts` |

İlk tam taramanın kapattığı öbür kusurlar: dokunma alanı 36 → 44 px (yüzlerce öğe; tek dosyada), kurucunun üst çubuğu 360 px'te
6–11 px taşıyordu ("Sınırsız" 380 px altında yalnız ekran okuyucuda), yolda etkin adıma dokunmak ekrandaki kartta hiçbir şey
yapmıyordu (odak "Aç"a geçer, kart kısa vurgu alır), altbilgi ve giriş sayfası bağlantıları, sözleşme onay kutusu. Örnek ekranlardan
ikisi (`/e2e/deneme`, `/e2e/quiz-kilit`) üründe kabuğun içinde çizilen ekranı kabuksuz çiziyordu: kabuğun stilleri yükleniyor.

Yerel koşu: üretim derlemesi (`E2E_FIXTURE=1`) + `next start -p 3005`, sonra `npx playwright test -c playwright.local.config.ts tests/e2e/her-tus.spec.ts`;
tek sayfa `HER_TUS_PAGE=/e2e/ana-ekran`, tıklamasız keşif ve çağrılan uçların günlüğü `HER_TUS_NO_CLICK=1`.

## Mağaza aboneliğinde 3 günlük ücretsiz deneme (11 Aralık 2026, L-2)

Önce: RevenueCat'in deneme başlangıcı (`INITIAL_PURCHASE`, `period_type = TRIAL`) tam fiyatlı ödeme satırı açıp planın bütün
Paket Kredisini (600) yazıyordu. Alan adları RevenueCat belgesinden doğrulandı (`period_type`: TRIAL, INTRO, NORMAL, PROMOTIONAL,
PREPAID; `is_trial_conversion` yalnız `RENEWAL`'da). Göç `20261211140000_store_trial.sql` yalnız ekler; **mağaza satışı açılmadan
ÖNCE** uygulanır (kod onsuz düşmez: satış kapalıyken deneme bildirimi gelmez; işlev yoksa uç 500 döner, RevenueCat yeniden
gönderir). `STORE_BILLING_LIVE` ve `MOBILE_STORE_BILLING`'e dokunulmadı. Yeniden açmayın:

| Kural | Nerede |
|---|---|
| **Sayılar tek kaynak:** `STORE_TRIAL_DAYS = 3`, yalnız `plus-aylik`, deneme kredisi `storeTrialCredits()` = planın Paket Kredisi × gün / planın günü (600 × 3 / 30 = 60) | `src/lib/credits/config.ts` |
| **Olay planı:** `INITIAL_PURCHASE` + `TRIAL` (Plus aylık) → `trial_start` {kullanıcı, plan, sipariş `RC…`, mağazanın bitişi}; başka üründe deneme ve `INITIAL_PURCHASE` dışındaki deneme dönemi yok sayılır (ödeme satırı **asla** açılmaz). Denemeden ücretliye geçiş (`RENEWAL`, `is_trial_conversion`) bugünkü satın alma yolu: ödeme satırı + `finalize_paytr_payment` + 600 Paket Kredisi (havuz **yenilenir**, 60'ın üstüne eklenmez). Denemede iptal → `cancel_at_period_end`; `EXPIRATION` → dönem biter | `revenuecat-webhook.ts` (`planRevenueCatEvent`) |
| **Tek SQL işlevi** `start_store_trial` (yalnız service_role, `redeem_promo_code`'un deneme dalı örnek): abonelik deneme (`trial_until = current_period_end = bitiş`), `grant_period_credits` ile deneme kredisi, bildirim. Aynı mağaza işlemi bir kez (`store_trials.order_id`), deneme kredisi hesap başına bir kez (`credit_ledger` anahtarı `store-trial:<hesap>`), ücretli Plus/Sigma'sı süren hesabın dönemi ezilmez ve kredi yazılmaz. Kokpit için `converted_at` / `cancelled_at` koddan (asıl iş bundan bağımsız) | göç, `revenuecat-apply.ts` |
| **"Ücretsiz" yalnız sunulan denemede:** Google Play varsayılan teklifinin ücretsiz evresi (Play yalnız uygun teklifleri döndürür), App Store'da tanıtım fiyatı 0 ve RevenueCat uygunluğu ELIGIBLE (bilinmiyorsa sunulmuyor sayılır). Mağazadaki süre `STORE_TRIAL_DAYS`'ten farklıysa da sunulmuyor sayılır (yanlış süre vaat edilmez). Satış kapalıyken, kurucuda ve planı olan hesapta hiç yazılmaz | `native-purchases.ts` (`storeTrialDays`), `store-trial.ts` |
| **Abonelik ekranı:** Plus kartında "3 gün ücretsiz dene" ve hemen altında aynı okunurlukta "Sonra {fiyat} / ay. Deneme bitmeden en az 24 saat önce mağazadan iptal edersen ücret alınmaz."; satın alma düğmesi aynı söz | `native-subscription-screen.tsx` |
| **Deneme teklifi ekranı** (onaylı tasarım; yalnız uygulamada, satış açıkken ve mağaza deneme sunuyorken): 44 px kapat, H1 31/700 "3 gün ücretsiz Plus. *Sürpriz yok.*", üç duraklı zaman çizgisi (BUGÜN · 2. GÜN · 3. GÜN, yanlarında gerçek tarih; ilk nokta kurdele), fiyat kartı (yüzey-1, köşe 20), "3 gün ücretsiz dene" beyaz hap 54 px, "{bakiye} Kredi ile devam et" 48 px beyaz 600 düz metin (bakiye bilinmiyorsa "Şimdi değil"; sayı uydurulmaz), üç 44 px bağlantı. Geri sayım, aciliyet, önceden seçili kutu yok | `trial-offer-screen.tsx`, `trial-offer.css` |
| **Ne zaman açılır:** sunucu (`/api/app/trial-offer`: satış açık, kurucu değil, süren Plus/Sigma yok, fiyat `plans`'tan) ve mağaza evet derse teklif "var"; hesap 7 günden yeniyse ve daha önce mağaza denemesi almamışsa, açılış akışı bittiyse, ana sekmelerden birinde (`/ogretmen`, `/deneme-sinavlari`, `/profil`, `/dokumanlar`, `/araclar`; ders, test ve görüşme alt yollarda) ve açık bir pencere yokken **bir kez** kendiliğinden açılır; gösterilince bu cihazda işaret yazılır (reddedene bir daha kendiliğinden çıkmaz). "Yetersiz Kredi" penceresinde de "3 gün ücretsiz dene" düğmesi (yalnız teklif varken) | `trial-offer-host.tsx`, `trial-offer-store.ts`, `insufficient-credits-dialog.tsx` |
| **Bitiş hatırlatması:** her gündüz turunda (08:00–21:30; gece cron iş koşmaz) bitişine 18–30 saat kalan, ücretliye geçmemiş ve iptal edilmemiş deneme: uygulama içi + telefon (hesap bildirimi, kapatılamaz) ve hizmet e-postası, tekillik `trial_end_24h:<abonelik>`. 12 saatlik pencere 10 saatlik geceden uzun: her bitiş saatine bir gündüz turu düşer | `jobs/store-trial.ts`, `jobs/plan.ts`, şablon `store-trial-ending.ts` |
| **Yenileme turu mağaza denemesine "ücretsize dönersin, ücret alınmaz" demez** (kodla açılan denemenin cümlesi; mağaza ücret alır). İptal edilmemiş deneme bitişten sonra 24 saat kapanmaz (ücretliye geçiş bildirimi gecikebilir); iptal edilende "ücret alınmadı", öbüründe ücret iddiası yok | `subscription-renewal`, `store-trial-server.ts` (`loadStoreTrialMarks`) |
| **Hukuki metin tek yeni sürüm (2026-12-11):** Kullanım Koşulları'nın "Mobil uygulamada mağaza aboneliği" kısmına deneme cümlesi ve T-3'ün hediye görüşme cümlesi; web'de "otomatik olarak yenilenmez" aynen. Aydınlatma metni değişmedi: hediyenin "aynı e-posta kutusu" denetimi var olan "kötüye kullanımın önlenmesi" amacının içinde | `terms-text.ts`, `versions.ts`, bekçi `uyum-paketi.test.ts` |
| `/admin/sistem` "Mağaza denemesi" (tablo ve işlev; satış anahtarı açıkken eksikse kritik); kokpitte "Mağaza denemesi" kartı (deneme başlatan / ücretliye geçen / denemede iptal eden). Mağaza işlemlerinin Türkçe adları | `schema-probe.ts`, `store-trial-cockpit.ts`, `store-trial-card.tsx`, `labels.ts` |
| Hesap silmede `store_trials` satırları gider | `account-deletion.ts` |

Teslimat belgesine "Sandbox doğrulama listesi" (12 satır; hepsi cihazda yeşil olmadan satış anahtarı açılmaz): `docs/delivery/MOBIL-MAGAZA-TESLIMAT.md` §7a.
Fikstürler `/e2e/deneme-teklifi` (`?bakiye=`), `/e2e/magaza?deneme=1|0`. Bekçi: `magaza-deneme.test.ts` (olay planı, uygulama, göç PGlite'ta,
"ücretsiz" kuralı, hatırlatma, kokpit, hukuki metin), `magaza-deneme-ekran.test.tsx`, e2e `deneme-teklifi.spec.ts`. **Cihazda denenmedi:**
mağaza satın alma penceresi, deneme uygunluğu, RevenueCat olayları (Sandbox listesi).

## Paylaşım kartları (11 Aralık 2026, L-3)

Onaylı görünüm; kart cihazda tuvalle çizilir, ağ ve model yok. Yeni paket yalnız onaylı `@capacitor/filesystem` (8.1.6).
Göç yok. Yeniden açmayın:

| Kural | Nerede |
|---|---|
| **Kart yalnız öğrencinin kendi kaydındaki sayıdan; veri yoksa ya da anlamsızsa kart sunulmaz** (`shareCardFor` null, düğme hiç çizilmez): seri en az 2 gün ("üst üste" anlamı), seviye en az 2 ve yıldız ≥ 1, sınav sonucu yalnız not başlangıçtan yükseldiyse (0–100, tam sayı), etkinlik sonucu ölçülmüş ve en az bir doğru (puansız tür, ör. podcast ve yazılı deneme, kart almaz). Kod sayı uydurmaz, yalnız biçimlendirir | `src/lib/share/share-card.ts` |
| **İki biçim:** hikâye 1080×1920, gönderi 1080×1350. Görünüm: nötr siyah zemin, ortanın altında kurdele renklerinde yumuşak ışık (radyal lekeler; tuval `filter` iPhone web görünümünde yok), sol üstte `public/logo-mark-trim.png` + "Cortex Plus", ortada içerik (büyük sayı kurdele gradyanıyla, mono satır, italik serif vurgu), altta solda "Sen de başla" ve mono "CORTEXPLUS.APP · {WELCOME_CREDITS} KREDİ HEDİYE", sağda beyaz köşeli kutuda davet QR'ı (`qrMatrix`, modüller doğrudan tuvale) | `paint-share-card.ts` |
| **Yazı tipleri çizmeden önce yüklenir** (`document.fonts.load`, 2,5 sn): ilk açılışın depodaki aileleri (`--font-fr-sans/mono/serif`); yüklenemeyen ya da `document.fonts.check` geçmeyen aile yerine sistem yazı tipi (bozuk kart üretilmez). Logo yüklenemezse yalnız yazı | `share-card-render.ts` |
| **QR davet bağlantısı** `/?ref=<kod>` (`shareInviteUrl`; kod `ensureReferralCode`, geçersizse kodsuz ana sayfa). Uygulamada ara katman kodu kayda taşıyordu; **web'de tanıtım sayfası** kodu sekme belleğine yazar (`ReferralCapture`, `REFERRAL_SESSION_KEY`), kayıt sihirbazı ve ilk açılış kaydı aynı anahtarı okur. Çerez yok | `referral-capture.ts`, `landing-page.tsx` |
| **Ad varsayılan kapalı** ("Adımı göster", önizlemede); yalnız ilk ad ve yalnız 18 yaşından büyük olduğunu beyan eden öğrenciye (`consent_records` `yas_beyani` `evidence.minor === false`; beyan yoksa, 18 altıysa ya da okunamazsa anahtar hiç çizilmez). Okul adı ve e-posta hiçbir zaman | `GET /api/share/profile` (yalnız okur; davet kodu yoksa üretir) |
| **Paylaşım:** uygulamada PNG önbellek klasörüne yazılır (`Directory.Cache`; Android'de izin istemez, Share önbellekten paylaşır), telefonun paylaşım ekranı açılır; dosya bir sonraki paylaşımda ya da iki dakika sonra silinir (Android'de alıcı uygulama dosyayı seçiciden sonra okuyabilir). Eklentiyi taşımayan eski sürümde (`nativePluginHasMethod`) görsel değil davet bağlantısı. Web'de tarayıcı dosya paylaşabiliyorsa paylaşım, yoksa PNG iner | `share-image.ts` |
| **Girişler:** Seri penceresi ("Seriyi paylaş"), seviye kutlaması (kartın yanında "Paylaş"; önizleme kutlama katmanının dışında durur, kart 2,8 sn'de kalksa da açık kalır), etkinlik sonucu ("Diğer seçenekler" → "Sonucunu paylaş"), sınav sonrası kartı ("Kartı paylaş", yalnız not yükseldiyse), profil (web'de istatistiklerin altında, uygulamada seviye kartında; ikisi de yoksa satır yok). Önizleme penceresi ilk tıklamada düz `import()` ile yüklenir; Suspense yok | `share-card-button.tsx` (`useShareCard`), `share-card-dialog.tsx` |
| **Önizleme:** telefonda alttan sayfa, geniş ekranda ortada; biçim seçimi (radyo, 44 px), "Adımı göster", tek ana düğme "Paylaş" (54 px); Esc yalnız bu pencereyi kapatır (yakalama aşamasında; alttaki seri penceresi Esc'i pencerede dinliyor), odak açan düğmeye döner. 360×800 ve 390×844'te ekrana sığar | `share-card.css` |
| **Yerel:** `@capacitor/filesystem` Android (`capacitor.settings.gradle`, `capacitor.build.gradle`) ve iOS (`CapApp-SPM/Package.swift`) kayıtlarında; eklentinin Android bildiriminde izin yok. iOS gizlilik bildirimine eklentinin belgesinin istediği tek gerekçe: FileTimestamp C617.1. Mağaza veri tabloları değişmedi (kart sunucuya gitmez; öğrencinin başlattığı paylaşım "paylaşma" sayılmaz), not uyumluluk belgesinde. **Yeni yerel derleme ister; cihazda denenmedi** | `PrivacyInfo.xcprivacy`, `MAGAZA-UYUMLULUK-KONTROL.md` |

Fikstür `/e2e/paylasim` (`?veri=yok`, `?ad=yok`; ağ isteği yok). Bekçi: `paylasim-kartlari.test.tsx` (veri yokken kart yok, çizim,
davet kodu, girişler, eklenti kayıtları), `paylasim-profil-ucu.test.ts` (yaş kuralı), e2e `paylasim.spec.ts` (360×800 ve
390×844 uygulama kimliğiyle; web'de indirme).

## Öğrenci yorumları (11 Aralık 2026, L-4) — izinli, onaylı, en az üç

Ürün sahibinin iş emri: yorum isteğe bağlı toplanır, yönetim onaylamadan hiçbir yerde görünmez, ana sayfada ancak en az
üç onaylı ve izni süren yorum varken. Göç `20261211150000_ogrenci_yorumlari.sql` yalnız ekler; kod onsuz çalışır (kart
açılmaz, kuyruk "tablo yok" der, bölüm çizilmez), kod yayınından önce ya da sonra uygulanabilir. Yeniden açmayın:

| Kural | Nerede |
|---|---|
| **Toplama iki yerden, asla ders/test sırasında değil:** Başarı Karnesi (Faz 7 kartı; izin verildiyse yorum kuyruğa girer, yeniden gönderim günceller ve yeniden onay bekler, izin kaldırılınca kuyruktaki izni kapanır) ve Sınavlar'daki **"Bir cümleyle anlat"** kartı: en az 5 biten etkinlik (`exam_prep_node_attempts` `completed`), hesap 7 günden eski, öğrenci başına bir kez (tekil dizin), ekip görmez. Önce tek satırlık şerit, "Yaz"a basınca alan. "Şimdi değil" de kartı kalıcı kapatır | `testimonial-prompt-card.tsx`, `testimonials-server.ts` (`testimonialPromptState`, `savePromptAnswer`, `syncKarneTestimonial`), `exam-feedback.ts` |
| **Haftalık anketle aynı hafta sorulmaz:** kart bu hafta açılıyor ya da bu hafta cevaplandı/kapatıldıysa (`prompt_week`) anket o hafta çıkmaz (`testimonial_week`); anket bu hafta cevaplandıysa kart sonraki haftaya kalır | `weekly-survey-server.ts` |
| **İzin ayrı ve işaretsiz gelir:** "Yorumum Cortex Plus'ın sitesinde ve mağaza sayfasında gösterilebilir." Metin ve sürüm (`TESTIMONIAL_CONSENT_VERSION`) yorumla saklanır; Başarı Karnesi aynı metni okur. Metin değişirse sürüm de değişir (bekçi parmak izi tutar) | `testimonials.ts` |
| **Ad yalnız 18 yaşından büyük beyanında sorulur ve saklanır** (`declaredAdult`: son `yas_beyani` kaydında `minor: false`; beyan yoksa küçük sayılır). Küçüğün adı yazımda saklanmaz, veritabanı kısıtı da yazdırmaz (`NOT minor OR display_name IS NULL`), herkese açık işlev de döndürmez. Altta yetişkinde "Ad · Sınav", küçükte yalnız "11. sınıf öğrencisi" | `age-status.ts` (L-3 ile ortak), `testimonialAttribution` |
| **Onay kuyruğu** `/admin/yorumlar` (yönetici): "Onayla" ya da "Gizle"; **metin düzenlenemez** (sayfada yazı alanı yok, eylem yalnız durumu yazar), satır silinmez, her karar denetim kaydına (`testimonial.approved` / `testimonial.hidden`) ve ana sayfayı tazeler | `testimonial-actions.ts`, `testimonial-decision.tsx`, `nav.ts`, `labels.ts` |
| **Gösterim:** ana sayfada planlardan sonra "Öğrenciler ne diyor"; veri herkese açık tek SQL işlevinden (`public_testimonials`: yalnız `approved` + izinli + gövdeli, en az 3 yoksa hiçbir satır; tarayıcı rolleri tabloyu okuyamaz). Yıldız puanı, yorum sayısı, yer tutucu yok; yapılandırılmış veride puan/yorum yok (yorumlar JSON-LD'ye verilmez). Mağaza metninde yorum kullanılmaz | `testimonials-section.tsx`, `home-testimonials.css`, `src/app/page.tsx`, göç |
| **Geri çekme:** Ayarlar → Gizlilik ve yasal → **"Yorum iznim"** (yalnız yorumu olana görünür; sayfa açılışında sorgu yok, kart kendisi sorar). Kapatınca bütün yorumlarında ve Başarı Karnesi'nde izin kapanır, ana sayfa tazelenir: yorum hemen kalkar | `testimonial-consent-card.tsx`, `/api/student/testimonial-consent` |
| Hesap silinince yorumlar gider | `account-deletion.ts` |

Fikstür `/e2e/yorumlar` (`?sayi=2`, `?ekran=ogrenci`). Bekçi: `ogrenci-yorumlari.test.ts` (kurallar, anket haftası, yazım, göç PGlite'ta:
küçüğün adı kısıtı, 2 onaylıyla boş / 3 ile dolu, onaysız/izinsiz yok, tarayıcı rolü okuyamaz; JSON-LD'de puan yok), `ogrenci-yorumlari-ekran.test.tsx`,
e2e `ogrenci-yorumlari.spec.ts` (360×800 ve 390×844 uygulama kimliğiyle, 1280).

## Ders programı ve özel hatırlatıcılar (11 Aralık 2026, L-5)

Ürün sahibinin iş emri: Takvimim'de "Ders programımı ekle" (fotoğraf ya da elle), onaylanan haftalık program, eşleşen
derste önceki akşam hatırlatma; uygulamada en çok 10 özel hatırlatıcı. Ana ekrana satır eklenmedi. Yeniden açmayın:

| Kural | Nerede |
|---|---|
| **Saklama göçsüz:** iş emri `learning_preferences.weeklySchedule` dedi; hesap düzeyinde `learning_preferences` sütunu yok (hazırlığınki hazırlığa ait), bu yüzden hesabın oturum bilgisinde `user_metadata.learning_preferences.weeklySchedule` (öğretmen karakteriyle aynı yol). Oturum belirtecine girdiği için **sıkıştırılmış**: ders adları bir kez (`n`), girişler `gün|HHMM|HHMM|adSırası` (`e`); 60 girişte ~1,5 KB. Kullanıcı bilgisi tarayıcıdan da yazılabildiği için her okumada yeniden doğrulanır (`scheduleFromMetadata`). Öteki tercih anahtarları korunur | `src/lib/schedule/weekly-schedule.ts`, `GET/PUT /api/schedule` |
| **Giriş:** gün (1 Pazartesi … 7 Pazar), 06:00–23:59 içinde başlangıç < bitiş, ders adı en çok 32 harf; en çok 60 giriş, aynı gün-saat-ders tek. **Kişisel ayrıntı saklanmaz:** parantez içi, öğretmen unvanı ("Hoca", "Öğretmen", "Bey", "Hanım", "Hn."; ondan önceki ad da düşer), "Dr./Prof." ve sonrası, şube/sınıf kodu ("9-A", "10/B", "11 C"), derslik/salon/lab numarası atılır. Eşleşme Türkçe küçük harfle ve Unicode sınırlarıyla (`\b` Türkçe harfi sözcük saymaz) | `cleanSubjectName` |
| **Fotoğraf:** cihazda tek küçültücüden (soru çözücüyle aynı, `solveUploadFile`), gövdede gelir, hiçbir yere yazılmaz; **tek** görsel model çağrısı (düşük düşünme; model yalnız gün, saat aralığı ve ders adı okur, öğretmen/sınıf yazmaz), yeni eylem kodu `SCHEDULE_PHOTO_READ` = **2 Kredi** (`config.ts` `schedule_photo` + göçte ayna satırı), `withCreditCharge`; okunamazsa (`readable:false`, boş okuma) ya da çağrı düşerse kredi iade (422 `schedule_unreadable` / 503, `refunded: true`). Telefondan (QR) belge kimliğiyle gelen fotoğraf kabul edilmez | `schedule-reader.ts`, `POST /api/schedule/read` |
| **Onaysız kayıt yok:** okunan tablo önce "Programını kontrol et" ekranında; satırlar düzenlenir/silinir/eklenir, hatalı satır kırmızı çerçeve + ileti; kayıt yalnız "Kaydet"le (PUT). "Vazgeç" hiçbir şey kaydetmez. Takvimim'de ayın altında günlere göre haftalık görünüm, "Düzenle", "Programı sil" (onay penceresi) | `weekly-schedule-section.tsx`, `weekly-schedule.css`, `calendar-view.tsx` (`extra`) |
| **Ders akşamı hatırlatması (uygulamada, yerel):** ders adı bitmemiş yolu olan bir hazırlığın adıyla eşleşirse (4+ harfli sözcüğün ilk beş harfi; deneme ve hedef kaydı sayılmaz; birden çoksa sınavı en yakın) ders gününden önceki akşam, öğrencinin çalışma saatinde, o akşamın çalışma hatırlatmasının YERİNE "Yarın {ders} dersin var" kurulur ve hazırlığın sıradaki adımına gider (yol sırasıyla ilk geçilmemiş adım; okunamazsa hazırlık sayfası). Bugün çalışmış olsa da kurulur. Hazırlığın sınavı geçtiyse yok. **Eşleşme yoksa hatırlatma yok.** Kimlikler çalışma hatırlatmasının aralığında (61000–61099). Web'de yok (yerel bildirim) | `local-reminders.ts` (`ClassEve`, `classEveMessage`), `class-eves.ts`, `/api/app/reminders` |
| **Özel hatırlatıcılar (yalnız uygulamada):** en çok 10; ad, saat, günler; seçilen her gün haftalık tekrar. Liste yalnız bu cihazda (sunucuya gitmez). Kimlikler **62000–62099** (hatırlatıcı i, gün d → 62000 + 7i + d − 1); 61000–61099'a dokunulmaz (bekçi çakışmayı tutar). `isExactNotification: false`; izin ilk hatırlatıcı kurulurken (öğrencinin dokunuşuyla) istenir, verilmezse kaydedilmez. **Gece 22:00–08:00'e kurulamaz.** Çıkışta ve oturum düşünce (401) liste ve bildirimler silinir; dokununca Takvimim açılır | `custom-reminders.ts`, `native-custom-reminders.ts`, `custom-reminders-section.tsx`, `native-push-token-field.tsx`, `native-reminders.ts` |

Göç `20261211160000_ders_programi_kredi.sql` yalnız `credit_rules` aynasına tek satır ekler; koddan önce ya da sonra
(kod onsuz çalışır, kesinti tutarı koddan). Fikstür `/e2e/ders-programi` (`?durum=dolu`). Bekçi: `ders-programi.test.ts`
(temizleme, sıkıştırma, eşleşme, ders akşamı planı, kimlik aralıkları, sessiz saat, okuyucu), `ders-programi-uclar.test.ts`
(2 Kredi, iade, kayıt yok, PUT), `ders-programi-ekran.test.tsx`, e2e `ders-programi.spec.ts` (360×800 ve 390×844 uygulama
kimliğiyle, 1280). **Cihazda denenmedi:** yerel bildirimlerin gerçek telefonda gelmesi, izin penceresi, Android/iOS
haftalık tekrar zamanlaması.

## Ana ekran widget'ı, Android (11 Aralık 2026, L-6A)

Ürün sahibinin iş emri: sınava kalan gün, seri ve sıradaki adımı gösteren iki widget (küçük, orta); widget ağa çıkmaz,
yeni izin yok. Yerel koddur; gerçek cihazda tam sınanır (PR'daki adım listesiyle kurucu). Yeniden açmayın:

| Kural | Nerede |
|---|---|
| **Veri** `GET /api/app/widget` (oturumlu, yalnız okur, her sorgu öğrencinin kendi kimliğiyle): `prepId`, `prepTitle`, `examDate`, `streak`, `lastActiveDay`, `nextStepTitle`, `nextStepMeta` ("{tür} · {süre}"), `weekDots[7]` (pazartesiden; kalkan günü dolmaz) ve noktaların haftası `weekStart` (hafta dönünce widget noktaları boş çizsin diye iş emrine eklendi). Hazırlık: son çalışılan (sınavı geçmediyse), yoksa sınavı en yakın, yoksa en yeni; hedef kaydı ve stüdyo denemesi sayılmaz. Seri `liveStreak` ile okunur: dondurma hakkını harcayan `getUserStreakState` burada çağrılmaz | `src/lib/mobile/widget.ts` (saf), `widget-load.ts`, `api/app/widget/route.ts` |
| **Eşitleme yalnız uygulamada:** açılışta (zorla), öne gelişte ve arka plana geçerken (dakikada bir), bir etkinlik bitince (`STARS_CHANGED_EVENT`, zorla; eşitleme sürerken gelirse bitince bir kez daha). 401'de ve çıkışta yerel veri silinir. Eklenti yöntemi yoksa (`nativePluginHasMethod("setWidgetData")`) çağrı sessizce atlanır. Hiç atmaz | `native-widget.ts`, `native-bootstrap.tsx`, `native-push-token-field.tsx` |
| **Widget kendi gününü hesaplar** (telefonun İstanbul günü): kalan gün `examDate`'ten, "bugün çalıştın" `lastActiveDay`'den, seri yalnız bugün ya da dün çalışıldıysa; sınav geçtiyse yalnız seri. Karar tablosu TypeScript'te (`widgetView`) ve Java'da aynı (bekçi kalıpları karşılaştırır). Ağa çıkmaz; yarım saatte bir yalnız yerel veriden yeniden çizilir (`updatePeriodMillis` 1800000; gün dönünce doğru kalsın) | `CortexWidgetData.java` |
| **Görünüm (onaylı):** nötr siyah zemin, köşe yuvarlak (Android 12+ sistem yarıçapı), sistem yazı tipi. Küçük: mono hazırlık adı, kurdele gradyanlı büyük sayı (bit eşlem; çizilemezse beyaz sayı + 3 dp kurdele çizgi) + "gün", kehribar alev + "{N} günlük seri". Bugün çalışılmadıysa küçük: kurdele logo + "Bugün *başla.*" + "Serin seni bekliyor". Orta: "SINAVA" + sayı + alev ve seri (bugün çalışılmadıysa alev sönük), ince dikey çizgi, "SIRADAKİ" + adım 17/700 + "{tür} · {süre}" + haftanın yedi noktası (çalışılan gün kurdele dolgulu, bugün boş halka). Sınav yoksa sol taraf "SERİ"; veri yoksa logo + "Cortex Plus'ı aç". Metinler `WIDGET_COPY` ile birebir | `CortexWidgetView.java`, `res/layout/cortex_widget_*.xml`, `res/drawable*/cx_widget_*` |
| **Dokununca** o hazırlık: `https://cortexplus.app/deneme-sinavlari/<id>` açık bileşenle `MainActivity`'ye (`FLAG_IMMUTABLE`); uygulama bağlantıyı `appUrlOpen` olayıyla açar (soğuk açılışta Capacitor olayı dinleyici gelene kadar tutar). Hazırlık yoksa `/ogretmen`, veri yoksa uygulama yalnız açılır | `CortexWidgetView.openIntent` |
| **İzin listesi aynı:** iki `AppWidgetProvider` alıcısı `exported="false"`, yalnız `APPWIDGET_UPDATE` | `AndroidManifest.xml` |

Yerelde denetim: `android.jar` (platform 36) ile `javac` ve `aapt2 compile/link` temiz; asıl yeşil ölçüt CI'daki Android
derlemesi. Bekçi: `widget-android.test.ts` (seçim, hafta, karar tablosu, sunucu verisinin süzgeci, uç, Android sözleşmesi),
`widget-sync.test.ts`. **Cihazda denenmedi:** widget'ın ana ekranda görünümü, gradyan sayının çizimi, dokununca hazırlığın
açılması, gün dönünce kalan günün güncellenmesi.

## Ana ekran widget'ı, iOS (11 Aralık 2026, L-6B)

L-6A'nın iPhone karşılığı; aynı veri ucu, aynı karar tablosu, aynı metinler. Yeniden açmayın:

| Kural | Nerede |
|---|---|
| **WidgetKit uzantısı** `CortexWidgetExtension` (paket kimliği `app.cortexplus.mobile.widget`, iPhone, iOS 15+), uygulamaya gömülü (Embed Foundation Extensions, hedef bağımlılığı). Sürüm uygulamayla aynı derleme ayarlarından. Küçük ve orta widget (`systemSmall`, `systemMedium`), SwiftUI, sistem yazı tipi; iOS 17'de `containerBackground`, öncesinde dolgu + zemin | `ios/App/CortexWidget/*`, `project.pbxproj` |
| **Veri App Group'ta:** eklenti `setWidgetData` gelen nesneyi JSON olarak `group.app.cortexplus.mobile` ortak ayarına (`cortex_widget_data`) yazar ve `WidgetCenter.shared.reloadAllTimelines()` çağırır; hafta başı olmayan veri yazılmaz. `clearWidgetData` siler. Widget yalnız okur, ağa çıkmaz; zaman çizelgesi şimdi ve İstanbul gece yarısı, sonra yeniden | `CortexDevicePlugin.swift`, `CortexWidget.swift` |
| **Karar ve metin TypeScript'le aynı** (`widgetView`, `WIDGET_COPY`; bekçi kalıpları karşılaştırır). Kalan gün telefonun İstanbul gününe göre; bugün çalışılmadıysa küçük widget kurdele logo + "Bugün *başla.*"; veri yoksa "Cortex Plus'ı aç". Kurdele gradyanlı sayı `foregroundStyle(LinearGradient)`; alev SF Symbols `flame.fill` (bugün çalışılmadıysa sönük) | `CortexWidget.swift` |
| **Dokununca** `app.cortexplus.mobile://deneme-sinavlari/<id>` (uygulamanın şeması; `appUrlPath` aynı yolu okur), hazırlık yoksa `…://ogretmen` | `CortexWidgetState.url` |
| **Gizlilik:** uzantının kendi bildirimi (takip yok, veri toplanmaz) ve uygulamanınkine eklenen gerekçe **1C8F.1** (UserDefaults, "yalnız aynı App Group'taki uygulama, uzantı ve App Clip'lerin okuyup yazabildiği bilgi"; Apple'ın `NSPrivacyAccessedAPITypeReasons` belgesinden 11 Aralık 2026'da doğrulandı). App Privacy beyanı değişmez: widget veri toplamaz | `PrivacyInfo.xcprivacy` (iki dosya) |
| **İmza:** TestFlight arşivi otomatik imzayla uzantıyı da imzalar; iş akışı arşivde uzantının varlığını, imzasını ve App Group yetkisini denetler, eksikse yüklemez. Mobil derleme (simülatör) `.appex`'in gömüldüğünü denetler | `ios-testflight.yml`, `mobile-build.yml` |

Bekçi: `widget-ios.test.ts`. **Cihazda denenmedi:** widget galerisi, ana ekranda görünüm, gece yarısı güncellemesi, dokununca
hazırlığın açılması, App Group'un TestFlight imzasında oluşması (oluşmazsa Apple Developer'da grup elle açılır).

## Mağaza sayfası (11 Aralık 2026, L-7) — metinler, sekiz kare, önizleme videosu senaryosu

Mağaza metni ve görselleri ürünün bugün yaptığı işten yazılır. Göç ve yeni uç yok. Yeniden açmayın:

| Kural | Nerede |
|---|---|
| **Metinlerin tek kaynağı** `docs/delivery/MAGAZA-METINLERI.md`: her alan `<!-- magaza:ANAHTAR -->…<!-- /magaza -->` bloğunda (iOS ad, alt başlık, tanıtım metni, anahtar kelime A/B; Play başlık, kısa açıklama; ortak açıklama, yenilikler, abonelik). Mağaza paneline buradan kopyalanır, panelde metin değiştirilirse önce bu dosya | `MAGAZA-METINLERI.md` |
| **Söz yalnız çalışan özellikten:** kredi dışında adet yok; yorum, puan, kullanıcı sayısı, sıralama, "%100", "1 numara", rakip adı yok; görünen metinde "yapay zekâ / yapay zeka / AI" yok. Sesli öğretmen her yerde "Beta". Fiyat, Paket Kredisi, deneme günü ve hoş geldin kredisi metinde sayıyla yazılıdır ve bekçi onları `PLAN_CREDIT_GRANTS`, `STORE_TRIAL_DAYS`, `storeTrialCredits()`, `WELCOME_CREDITS` ile karşılaştırır: tarife değişirse metin de değişmeli | `tests/unit/magaza-metinleri.test.ts` |
| **iOS anahtar kelime alanı iki seçenek:** A "yapay zeka" içermez, B içerir (alan görünmez; arama için). Seçim ürün sahibinde | `ios-anahtar-a`, `ios-anahtar-b` |
| **Görseller** `scripts/magaza-gorselleri.mjs` ile örnek ekranlardan (`/e2e/*`, `E2E_FIXTURE=1` sunucu): sekiz kare (ana ekran, Canlı Defter, test ve öğretmene sor, sesli görüşme, soru çöz, çalışma yolu, podcast, sınav sabahı), her biri tek cümlelik başlık + uygulama kimliğiyle çekilen ekran; ölçüler iOS 1320×2868 ve 1284×2778, Android 1080×1920, Play öne çıkan görsel 1024×500 (App Store Connect ve Play Console yardım sayfalarından 11 Aralık 2026'da doğrulandı). Çıktı JPEG (alfa yok), depoya girmez (`store-assets/`). Ağ isteği yok: sesli görüşme karesinde mikrofon ve uç örnek veriyle taklit edilir. `--video` her sahnenin ham çekimini verir; kurgu senaryoya göre elle | `scripts/magaza-gorselleri.mjs` |
| **Vitrin örnek ekranları** (yer tutucu konu adı karede görünmesin): `/e2e/podcast-oynatici?ekran=vitrin` ürünün kendi motoruyla yazılmış misafir turu bölümü (`tour-podcast.json`); `/e2e/sinav-sabahi?ekran=vitrin` turun örnek dersinden (`TOUR_LESSON`) aynı derleyiciyle. Varsayılan fikstürler değişmedi; ikisi de her-tuş listesinde | `src/app/e2e/podcast-oynatici/fixture.tsx`, `src/app/e2e/sinav-sabahi/page.tsx` |
| **Uyumluluk:** App Privacy ve Data safety yanıtları L-2…L-6'nın yeni yüzeyleriyle (deneme, widget, paylaşım kartı, ilk açılış sayacı, hediye sesli görüşme, ders programı fotoğrafı), yaş 13+ önerisi (5–7. sınıf 13 yaş altında olabilir; karar ürün sahibinde), inceleme notu | `MAGAZA-UYUMLULUK-KONTROL.md` |

Bekçi: `magaza-metinleri.test.ts` (uzunluk sınırları, yasak ifadeler, Beta, sayıların koddan, sekiz kare ve ölçüler).
**Cihazda ve panelde denenmedi:** metinlerin panelin karakter sayacıyla eşleşmesi, görsellerin panelce kabulü.

## Lansman provası (11 Aralık 2026, L-8) — kapalı test, lansman günü, açılış kapısı

Belgeler ve tek betik; uygulama kodu değişmedi, göç yok. Yeniden açmayın:

| Kural | Nerede |
|---|---|
| **Play kapalı testi** Google'ın kendi sayfasından (makale 14151465, 11 Aralık 2026'da okundu): 13 Kasım 2023 sonrası kişisel hesapta en az 12 test kullanıcısı, başvurudan önceki 14 gün aralıksız; çıkıp yeniden kaydolanın süresi baştan. 15–20 kişi çağrılır; 14 günlük görev listesi bugün çalışan özelliklerden; ortak beta kodu web'de kullanılır (uygulamada kod kutusu yok); üretim erişimi başvurusunun taslağında sayılar **test bitince** doldurulur, uydurulmaz | `cortex-plus/docs/delivery/KAPALI-TEST-12-KISI.md` |
| **Lansman günü** T-14 kapalı test → T-3 Supabase Pro + hesaplama gücü, yük provası 50 sonra 100 öğrenci (geçmezse lansman ertelenir), Resend ücretli plan, model sağlayıcısında otomatik yükleme ve bütçe, sızdırılmış şifre koruması, test hesaplarının temizliği (SQL ürün sahibinde) → T-1 açılış kapısı → satın almayı açma sırası (`MOBILE_STORE_BILLING=on` en son) → izlenen dört ekran → geri dönüş tablosu | `docs/ops/lansman-gunu.md` |
| **Açılış kapısına lansman maddeleri** (yalnız okur): son 24 saatte yedek (Supabase günlük yedeği `SUPABASE_ACCESS_TOKEN` ile **ya da** GitHub gece yedeği; iş başarılı **ve** yedek dosyası var — sırlar yokken iş "başarılı" biter ama dosya bırakmaz), `/api/mobile/config` iki platformda (sürüm politikası, bakım kipi kapalı, satın alma açıksa anahtar o platformun), hukuki metin canlıda depodaki sürümde (site haritasındaki gün = `versions.ts`), ses modeli emekli değil, `/api/health` şema ↔ kod. Kararlar saf modülde | `scripts/acilis-kapisi.mjs`, `scripts/acilis-kapisi-kurallari.mjs` |
| Vercel'in bot denetimi isteği durdurursa betik ilk istekte söyleyip durur; her istek 20 sn'de kesilir. Bulut ortamında Node `fetch`'i vekil sunucuyu kendiliğinden kullanmaz (`NODE_USE_ENV_PROXY=1`) | `acilis-kapisi.mjs` |
| PostHog maddesi "ölçülemedi"ye döndü: 7 Kasım'dan beri analitik yalnız çerez izniyle sonradan yüklenen parçada; ilk paketlerde aramak hep kırmızı veriyordu | `acilis-kapisi.mjs` |

**11 Aralık 2026 canlı ölçüm** (kısaltılmış site haritası taramasıyla): yeni maddelerin hepsi yeşil, **yedek kırmızı**: GitHub
gece yedeği işi (#747) hiç çalışmamış. Salt okuma sorgusuyla: altı göç canlıda yok (`20261210130000`, `20261210140000`,
`20261211130000`, `20261211140000`, `20261211150000`, `20261211160000`); kapının `--db` bölümü tablolarını ve kuralı sorar.
Bekçi: `acilis-kapisi-lansman.test.ts`.

## Cihaz kontrol listesi ve son tur (11 Aralık 2026, L-9B)

Lansman paketinin son PR'ı; belge, bekçi ve tarama. Uygulama kodu ve göç yok. Yeniden açmayın:

| Kural | Nerede |
|---|---|
| **Cihaz kontrol listesi** ekran ekran ve tuş tuş, iPhone ve Android sütunlu, kurucu işaretler: ilk açılış (12 adım; iş emri 18 diyordu, akış 10 Aralık'tan beri 12), kayıt (Apple / Google / e-posta), hediye kredi, ilk kurulum, ilk dersin anında açılması, test, kart, doğru/yanlış, bekleme ekranı, sesli görüşme (izin reddi, araya girme, halkaya dokunma, küçültme, arka plan, hediye 2 dakika), sesli oku ve podcast, bildirim izni ve deneme bildirimi, yerel hatırlatma, uygulama kilidi, Android geri tuşu, iPhone kenardan geri, klavye, widget, paylaşım kartı, satın alma (sandbox), hesap silme, çevrimdışı ekranı, zorunlu güncelleme ve bakım ekranı. Her satırın "beklenen"i kodun bugünkü kuralı | `cortex-plus/docs/delivery/CIHAZ-KONTROL-LISTESI.md` |
| **Son durum tablosu** açık işleri üç durumla toplar: otomatik sınandı / cihazda sınanacak / açık (kurucunun ya da bir kararın elinde) | aynı belge, "Son durum" |
| **Her-tuş taraması yeniden** (lansman paketinin bütün yeni ekranlarıyla): 85 örnek ekran × 4 kip + bağlantı taraması = 341 test, hepsi geçti (yerel üretim derlemesi, 14,1 dk). Yeni örnek ekranların hepsi listede | `tests/e2e/her-tus-pages.ts`, `her-tus-liste.test.ts` |

Bekçi: `cihaz-kontrol-listesi.test.ts` (iş emrinin saydığı her konu listede, her satırda iki telefon sütunu, numaralar
tekrarsız, son bölümde üç durum).

## Gece veritabanı yedeği sessiz kalmaz (11 Aralık 2026)

Teşhis: `veritabani-yedek.yml` sırlar yokken "başarılı" bitip yedek almadan atlıyordu; ilk zamanlanmış çalışma
(11 Aralık 14:35 UTC) tam böyle geçti ve hiç dosya bırakmadı. Yeniden açmayın:

| Kural | Nerede |
|---|---|
| Sır eksikse iş **kırmızı** (GitHub e-postası gelir); hiçbir adım sırrın varlığına göre sessizce atlanmaz | `.github/workflows/veritabani-yedek.yml` |
| Döküm `public`, `auth` ve `supabase_migrations` şemalarını alır (göç kaydı da yedekte) | aynı |
| İş kendi kendini doğrular: `pg_restore --list`'te `public.profiles`, `public.documents`, `public.credit_wallets`, `auth.users`, `supabase_migrations.schema_migrations` **verisi**; şifreli dosya aynı parolayla açılıp dökümün birebir aynısını vermeli (açma provası). Biri tutmazsa kırmızı | aynı |
| Döküm kabı koşucunun kullanıcısıyla (`--user`): kök olarak yazılan dosyayı `shred -u` silemezdi (iş hiç çalışmadığı için görülmemişti) | aynı |

Bekçi: `gece-yedegi.test.ts`. Rehber: `docs/ops/veritabani-yedek.md`. Sırları (`SUPABASE_DB_URL`, `BACKUP_PASSPHRASE`)
ürün sahibi ekler; bu oturumun GitHub erişimi sır listesini okuyamıyor.

## Sor çubuğu kaydırmaya duyarlı (11 Aralık 2026)

Ürün sahibinin istemi: uygulamanın soru çubuğu aşağı kaydırınca küçülsün, yukarı kaydırınca açılsın; ikinci turda
"Sor çubuğu tüm sekmelerde olsun". Yalnız görünüm ve etkileşim; metin (yuvarlağın adı "Öğretmenine sor" dışında), veri ve
uç değişmedi, göç yok. Yeniden açmayın:

| Kural | Nerede |
|---|---|
| **Karar saf ve tek yerde:** eşik kaydırılabilir yükseklikle ölçeklenir: min(80, kaydırılabilir × 0,5); eşiğin altında hep açık. Açıkken son en yüksek noktadan 12 px aşağı inince küçülür, kapalıyken son en derin noktadan 12 px yukarı çıkınca açılır (titreme yok). Kaydırılabilir yükseklik 24 px'in altındaysa (iki histerezis) hiç küçülmez. Konum 0 ile en büyük kaydırma arasına çekilir: iOS'un lastik bant esnemesi ve momentumun sondaki geri sekmesi ters tetiklemez. Sabit 80 px'lik ilk eşik kısa ana ekranda (390×844'te 39 px kayar) çubuğu hiç küçültmüyordu | `src/lib/ui/scroll-collapse.ts` (`collapseThreshold`) |
| **Tek kanca** `useScrollCollapse({ target?, holdRef?, enabled?, media? })`: kayan kap verilmezse pencere, iç liste ise ref ile o kap; karede bir okur (pasif dinleyici + `requestAnimationFrame`), React'e yalnız durum değişince yazar. Yalnız telefon genişliğinde (<768 px) ve uygulamada. **Donma** (durum değişmez, çapa taşınır): klavye açık (`html.cx-keyboard-open` ya da yazı alanı odakta) ve odak çubukta ama parmakla gelmemiş (klavye, TalkBack, VoiceOver; parmak dokunuşunun getirdiği odak küçülmeyi engellemez) | `src/lib/ui/use-scroll-collapse.ts` |
| **Paylaşılan parça** `AskBar` (`placement`: `home` ana ekran, `shell` kabuk). Kapalıyken tek düğme `aria-label` "Öğretmenine sor" (`ASK_BAR_COLLAPSED_LABEL`), mikrofon `inert`. Yuvarlağa dokunmak çubuğu açar ve yazılı sohbeti açar (`HOME_START_EVENT`, yoksa `/ogretmen?basla=1`) ve yalnız bu anda hafif titreşim; küçülürken titreşim yok. Mikrofon **her sekmede sesli görüşmeyi açar** (ürün sahibinin kararı, 11 Aralık 2026): ses motoru dokunuş anında uyanır (`primeVoiceEngine`, iOS); sohbet bu sayfadaysa `HOME_VOICE_EVENT` (sesli görüşme yoksa, öğretmen v3 kapalı: yazılı sohbet burada), değilse öğretmen ekranı `HOME_VOICE_HREF` (`/ogretmen?konus=1`) ile açılır; kabuk varınca adresi temizler ve sesli görüşmeyi başlatır (dinleyen yoksa yazılı sohbet). İstemci içi geçiş aynı belgede kaldığı için uyanan ses motoru kalır. Durum kökte `data-askbar-state` (open/collapsed), yalnız uygulamada, parça kalkınca silinir | `src/components/mobile/ask-bar.tsx`, `src/lib/ui/home-events.ts`, `sor-shell.tsx` |
| **Hangi sekmede:** ana ekran (`mobile-home.tsx`) ve kabukta Sınavlar (`/deneme-sinavlari`, `/hazirliklarim`, hazırlık sayfası), Stüdyo (`/araclar`), Kütüphane (`LIBRARY_PATHS`). Kabuk çubuğu yalnız üst çubuklu görünümde (oturum ve `closeHref` yok); karakter adı kabuk yükleyicisinden (`teacherCharacterName`). Profil sekmesi listede yok. Kabuk çubuğu web'de ve ≥768 px'te gizli; uygulamada telefonda içeriğin sonuna 54 + 12 px boşluk (`.cxm-askbar-spacer`): sayfanın sonu açık çubuğun altında kalmaz | `src/lib/mobile/ask-bar-routes.ts`, `sor-shell.tsx` |
| **Çubuk kabuğun köküne taşınır** (ana ekranda `.cp-sor-root`'a portal; kabukta zaten kökte): içerik alanı `.cp-sor-main` kendi yığın bağlamında (z 1) ve alt çubuk (z 40) onun üstünde; çubuk içerikte kalınca alt çubuk onun üstüne çiziliyor ve yuvarlağa dokunuşu yutuyordu. e2e koordinatla gerçek dokunuş (`touchscreen.tap`) ve dairenin beş noktasında `elementFromPoint` ile tutar (çubuk eski yerine taşınınca dokunuş `cp-sor-bottomnav`'a düşüyor: denetim yakalar) | aynı |
| **Morph:** yuvarlak 54×54, sol 12, alt çubuğun dikey merkezinde (alt 16 + güvenli alan; açık çubuk 86 + güvenli alan, fark 70 px `transform`), içinde yalnız öğretmen halkası tam ortada. Alt çubuk soldan 54 + 10 px dolgu alır. Genişlik, sağ dolgu ve dikey kayma birlikte 280 ms `--cx-ease-spring`; metin ve mikrofon önce söner (110 ms, daralma 66 ms bekler), açılırken tersi. Bulanıklık yok. Hareket azaltmada `transition: none` (genel `150ms !important` kuralı süreyi yazar ama geçiş özelliği "none") | `src/styles/mobile.css` "Soru çubuğu" |
| **360 px'ten dar ekran:** alt çubuk kaymaz (dolguyla sekmeler 36 px'e düşerdi); yuvarlak açık çubuğun yerinde, alt çubuğun 12 px üstünde küçülür (`--cxm-ask-drop: 0`); sekmeler ve yuvarlak 44 px'ten büyük | aynı |
| **Sınav Radyosu çubuğu** (sabit, alt çubuğun üstünde) açık soru çubuğunun üstüne kayar (`transform`), yuvarlakken yerine döner; 360 px altında hep yukarıda. Uygulama kurulum kartı yerleşirken çubuğu da sayar (`DOCK_ABOVE`; kart uygulamada zaten çıkmaz) | `mobile.css`, `install-app-card.tsx` |
| **Alt çubuğun dolgu geçişi ölçüldü, `transform`'a çevrilmedi:** dolgu her karede yalnız alt çubuğu yeniden dizer. Masaüstü Chromium'da CPU kısıtlamasıyla (ekran kartı kısıtlanmaz; gerçek düşük seviye Android değil), aynı sayfada üç düzen sırayla 12'şer morph: 4 kat 60 kare/sn ve kaçan kare 0; 6 kat 59,5–59,9 kare/sn, morph başına 0,08–0,33 kaçan kare, alt çubuk geçişsiz ve hiç değişmeyen düzenlerde de aynı aralık (kaçan kareler durum değişiminin ilk karesinde). Yeniden dizme morph başına toplam ~7–10 ms (6 kat). Kesin söz için cihaz satırı: `CIHAZ-KONTROL-LISTESI.md` 8.16 | — |

Bekçi: `sor-cubugu-kaydirma.test.tsx` (karar, eşik, kanca, parça, stil kuralları), `sor-cubugu-sekmeler.test.tsx` (yollar,
kabuk), e2e `sor-cubugu-kaydirma.spec.ts` (360, 390, 430 px: aşağı → yuvarlak ve alt çubuk hizalı, 12 px histerezis, yukarı ve
sayfa başı açar; açık tema; 390×844'te gerçek kısa ana ekran; 320 px; gerçek dokunuş; Sınavlar ve hazırlık sekmesi, sayfanın
sonu; Sınavlar sekmesinde mikrofon sesli görüşmenin adresini ister; radyo çubuğu; morph süreli; klavye odağında küçülmez; hareket azaltma; iPhone güvenli alanı `env()` 34 px'e çevrilerek).
Uzun sayfayı taklit eden testler içeriğin sonuna stil kuralıyla boş blok ekler. "Her tuş" taraması iki örneği de tarar
(`/e2e/hazirlik-sekmeler?sor=1`, `/e2e/mobil/sinavlar-liste?sor=1`); tarayıcı, kaydırınca gizlenen (görünmez ya da `inert`)
öğeyi ölçüm anında atlar.

**Kara e2e görüntülerinin sebebi:** uygulama kimliğiyle açılan sayfada açılış kararının senkron yansısı
(`cp.native.onboarding.done`) yoksa `NativeOnboardingGate` hidrasyondan sonra karar verilene kadar ana ekranın üstüne opak
örtü (#050506) çizer; testler yalnız `CapacitorStorage.cp.native.onboarding.v1`'i yazıyordu, "örtü yok" denetimi örtü
gelmeden geçiyor, görüntü kara çıkıyordu. Uygulama kimliğiyle açan e2e'ler iki anahtarı da yazar.

## Tahtada anlat (11 Aralık 2026) — öğretmen canlı tahtada çizerek, sesli anlatır

Ürün sahibinin iş emri. Öğretmen soruyu tam ekran, koyu, noktalı bir tahtada çizerek anlatır. Kurşun kalem yazının
ucunda, altında öğretmen karakterinin adı mavi etikette. Altyazı sesle eşzamanlı akar, ortada "Sıra sende" sorusu
tahtayı durdurur. Görünüm ürün sahibinin gösterdiği ekran görüntüsüne göre (aynı gün): başlık solda, çarpı sağda,
altında sağa yaslı beş kontrol, altta her zaman bir yazı alanı. İki göç, ikisi de yalnız ekler ve kod onsuz çalışır:
`20261211170000_tahta_dersleri.sql` (yoksa yalnız "Tahta notu" kaydı 503 der) ve `20261211180000_tahta_kredi.sql`
(kredi tarifesinin aynasına tek satır). Yeniden açmayın:

| Kural | Nerede |
|---|---|
| **Model SVG yazmaz**, doğrulanmış bir adım listesi yazar (zod): `write`, `draw` (ilkel şekil ya da kitaplık şeması + parametre), `label`, `highlight`, `formula`, `say`, `ask`, `strike`, `check`, `clear_region`, `figure`. Koordinat 0–1000 × 0–1400 (dikey telefon); üstte soru (küçük, eğik, ≤ 2 satır) ve büyük başlık (≤ 2 satır) sistemce yazılır, bant onların satır sayısına göre uzar. Bozuk adım tek tek düşer (`parseBoardScript`). Model "amber" yazarsa indigo olur | `src/lib/board/script.ts`, `prompt.ts` |
| **Yerleşim doğrulayıcısı** (modelsiz, belirlenimci): taşanı içeri alır, çakışanı aşağı iter, tahtanın altı dolunca otomatik silgi ekler. Silgi sahibinin yan öğelerini de siler (şemanın kendi yazıları, etiketin kılavuz çizgisi): önce taşmada şemanın "x", "y" harfleri ve kılavuz çizgileri tahtada kalıyordu. Etiketli şema ortalanır (en çok 440), etiketler sol/sağ boşluğa kılavuz çizgiyle yayılır; vurgu ve üstü çizme hedefine bağlanır. Ağır sorun (konuşma, çizim ya da soru yok; adımların %30'undan fazlası düştü) → senaryo sorunlarıyla bir kez BAŞTAN yazılır; yine bozuksa düz anlatım (Canlı Defter kalemiyle, `BoardNotebook`). Doğru cevabı söyleyen ipucu silinir (`hintRevealsAnswer`) | `layout.ts`, `generate.ts` |
| **Şema kitaplığı** elle çizilmiş, parametreli: hücre (hayvan/bitki; gövde yarı saydam dolgu, organeller renkli), atom, yaprak/fotosentez, kuvvet bloğu, devre, koordinat düzlemi (eğri, teğet), zincir/akış, Türkiye haritası (iklim bölgeleri). Dolgu tonu `tint` (0–1). Her şema ad verilmiş bağlantı noktaları taşır ("nucleus"); hedef kitle sekmesine (lise, yks-lgs, universite, akademik) göre etiketli. Yeni şema: bir `BoardAsset` yaz, `assets/index.ts`'e koy; bozuk parametre varsayılana düşer | `src/lib/board/assets/*` |
| **Renk:** tebeşir, soluk, indigo, kırmızı (vurgu, üstü çizili), yeşil (doğru), camgöbeği (ikinci vurgu). **Kehribar tahtada yok** (ürün sahibinin kararı: kehribar yalnız seri, Plus ve başarı rengi); ipucu indigo. Bekçi tahtanın stil ve çizim dosyalarında kehribar tonunu tarar | `script.ts`, `board.css`, `paint.ts` |
| **Okunurluk: ekranda hiçbir yazı 11 px'in altına inmez.** Yerleşim her tahta yazısına en küçük el yazısı boyu (`s` = 44 birim) kadar taban verir (şemanın kendi yazıları, "Genel bilgi" etiketi, şema başlığı dahil); formülün tabanı betik boyunu (KaTeX ~0,7) da tutar (`BOARD_MIN_FORMULA`). Oynatıcının ölçeği 11 / 44'ün altına inmez (`boardFitScale`): tahta okunur ölçekte sığmazsa genişliği doldurur, alan dikey kayar ve yazılan yeri (kalemin ucu, hareket azaltmada en son açılan öğe) izler; öğrenci kendisi kaydırırsa izleme 4 sn durur. Yazı hiçbir zaman çalışma anında büyütülmez (kırpma bozulmasın). "Genel bilgi" etiketine yerleşim yer ayırır (yazının sağında ya da çizimin üstünde) | `readability.ts`, `layout.ts`, `board-player.tsx` |
| **Çizici** SVG + `stroke-dashoffset` (yol `pathLength=1`), yazı satır satır soldan sağa kırpılarak açılır. Kalem kurşun kalem simgesi, ucu yazının değdiği nokta; öğretmenin adı altında mavi etikette. DOM'a doğrudan yazılır, React yalnız altyazı/kart/düğmeleri çizer. Formül ortak akademik katmandan (`UnicodeFormulaText`): ekranda ham `_ ^ $ \` yok. Yazı süzgeci yalnız LaTeX grup ayracını siler; kümenin ayracı kalır (`A = {1, 2, 3}`) | `board-engine.ts`, `board-stage.tsx`, `text.ts` |
| **El yazısı Caveat yalnız tahtada** (13 Kasım'da tasarım sisteminden kalktı): depodaki dosya, tahtanın kendi `next/font/local` yükleyicisiyle (`preload: false`), sınıf yalnız tahtanın kök öğesinde. Kök düzen içe aktarmaz; ilk açılışın değişkeni (`--font-fr-hand`) kullanılmaz. Yedek Figtree (`--font-ui`); el yazısı taklidi (Comic Sans vb.) yok. PNG ve hikâye kartı aynı zinciri okur | `board-fonts.ts`, `board.css`, `export.ts` |
| **Ses eşzamanı:** her `say` öğretmen karakterinin sesiyle mevcut TTS hattından (`synthesizeIncluded`; akademik okunuş). İlk satır tek başına, kalanı üçerli önden yüklenir. Vuruşun çizimi sesin ~%90'ına yayılır; ses hızlandırılmaz (hız yalnız öğrenci seçerse: 1× / 1,25× / 1,5×); ses gelmeden tahta tahmini süreyle başlar, ses gelince kalan çizim uyarlanır (geri gitmez); ses kapalıysa altyazının okunma süresi. Durum makinesi saf, sahte saatle test edilir | `playback.ts`, `audio-loader.ts` |
| **Ses ayrıca ücretlenmez:** tahtanın kredisine dahil. Bu yüzden ses ucu yalnız imzalı belirteçteki satırları seslendirir: belirteç kullanıcıya, tahtaya ve satır metninin sha256 özetine bağlı (`APP_SECRET`, 12 saat), en çok 80 satır; metin değiştirilirse ses üretilmez. **Ders başına sınır:** bir tahta için en çok belirteçteki satırların iki katı + 6 satır seslendirilir (sayaç Redis'te, yoksa bellekte; `rateLimitBy`), aşılırsa 429 `board_audio_limit` ve tahta altyazıyla sürer | `token.ts`, `api/learning/board/audio`, `rate-limit.ts` |
| **Sıra sende** (Cortex farkı): tahta durur, alttaki alan "Yukarıdan bir cevap seç" olur, soru kartta (altyazı aynı cümleyi ikinci kez yazmaz; tepki cümlesi görünür). Doğru → şık yeşil + ✓, açıklama. İlk yanlış → şık yazılır, üstü kırmızıyla çizilir, ipucu (en güçlü iki şık arasındaki fark, doğruyu söylemeden) indigo yazılır, ikinci hak; ikinci yanlış → doğrusu yeşil + ✓. Tepki öğeleri sorunun yerleşimde ayrılan satırlarına kurulur | `ask.ts`, `ask-copy.ts` |
| **Kaynağa sadakat:** hazırlıktan açıldıysa (`?hazirlik=`, yalnız sahibinin; başkasınınki 404 ve kredi ayrılmaz) öğrencinin notundan parçalar, notun kuralları ve belgedeki şema sayfaları yazara gider; `SOURCE_NUMBER_PRIORITY` geçerli, notta olmayan bilgi tahtada "Genel bilgi" etiketiyle. **Şema sayfası yalnız öğrencinin kendi, silinmemiş belgesinden**: sunucu kredi ayrılmadan önce `documents`'ta sahipliği denetler (`ownedFigures`); geçmeyen sayfa yazara sunulmaz, modelin yazdığı başka belge kimliği de düşer. Tahtada "📌 Belgedeki Şema — Sayfa N" (PDF gezinmesi tahtada gizli), üstüne etiket konabilir | `api/learning/board/route.ts`, `board-figure.tsx` |
| **Kredi: kendi anahtarı** `BOARD_LESSON_GENERATE` → `board_lesson`, 5 Kredi (ürün sahibinin kararı; dersin kodunu paylaşmaz). "Hangi özellik kaç kredi?" tablosunda dersten sonra ayrı satır ("Tahtada anlat"); yönetim aynası göç `20261211180000`. Motor kabuğunda bir kez; tahta da düz anlatım da çıkmazsa iade. Paket kilidi yok (Merkezi Kredi); kredi yetmezse genel "Yetersiz Kredi" penceresi ve "Tahta demosunu izle · 0 Kredi" (`/tahta/ornek`, elle yazılmış beş örnek, model ve ses yok) | `config.ts`, `copy.ts`, `board-launcher.tsx` |
| **Tahta notu:** hazırlıktan açılan tahta bitince son hâli ve 2–4 maddelik özeti hazırlığa kaydedilir (`board_lessons`); "…" menüsünden PNG, hikâye kartı (1080×1920, logo belirgin; paylaşım kartı altyapısı) ve "Sınav Sabahı Kağıdı'na ekle" (kâğıtta "Tahta notu · {başlık}" bölümü, maddeler "Akılda tut"; aynı bilgi kâğıtta bir kez). Hesap silinince satırlar gider | `store.ts`, `paint.ts`, `export.ts`, `cram-sheet.ts` |
| **Girişler:** öğretmen sohbetinde yazı alanında soru varken "Tahtada anlat" çipi ve "+" menüsünde satır (seçili hazırlıkla); "+" sayfasında "Ders ve tekrar"ın başında (5 Kredi); soru çözüm kartının altında (çözüm sekme belleğiyle tahtaya taşınır). **Mobil ana ekranın soru çubuğunda düğme yok** (ürün sahibinin kararı: o çubuk başka bir işte yeniden yazılıyor, dördüncü öğe daralma hareketini bozar). Sayfa `/tahta` (korumalı, tam ekran oturum görünümü, Suspense yok); başlayınca soru adresten silinir (yenilemede ikinci ücret yok) | `chat-panel.tsx`, `home.ts`, `plus-sheet.tsx`, `question-solver.tsx`, `app/tahta` |
| **Ekran:** üstte başlık solda, çarpı sağda; altında sağa yaslı oynat/duraklat (boşluk tuşu), ses, hız, altyazı, "…" (Baştan oynat, Hepsini göster, PNG, hikâye kartı, kâğıda ekle); kontroller 44 px yuvarlak. Altyazı büyük ve ortalı. Altta her zaman bir yazı alanı: öğretmen anlatırken "Öğretmen anlatıyor…" (kapalı), soruda "Yukarıdan bir cevap seç", bitişte takip sorusu (yeni tahta, düğmede 5 Kredi); solundaki ok "Anlatımın metni"ni açar (söylenen satırlar sırayla). Hareket azaltmada çizim anında, kalem gizli. Dokunma ≥ 44 px; 360–430 px'te taşma yok. Rakip adı hiçbir yerde yok | `board-player.tsx`, `board.css` |

Fikstür `/e2e/tahta?konu=hucre|newton|fotosentez|turev|iklim` (veritabanısız, sessiz). Bekçi: `tahta-yerlesim.test.ts`
(beş örnekte sınır, çakışma, ham simge, silginin yan öğeleri, küme ayracı, kehribar yok; bütün şemalar bozuk
parametreyle), `tahta-okunurluk.test.ts` (ölçek kuralı, yazı tabanı, "Genel bilgi" yeri, yazı tipi kuralları),
`tahta-kredi.test.ts` (kendi anahtarı, tablo satırı, göç PGlite'ta), `tahta-oynatma.test.ts`, `tahta-oynatici.test.tsx`,
`tahta-baslatici.test.tsx`, `tahta-sunucu.test.ts` (ses yükleyici, belirteç ve satır bütçesi, belge sahipliği, yazar
akışı, üç uç); e2e `tahta.spec.ts` (360 / 390 / 430 px; 360×640'ta en küçük yazı ≥ 11 px).
