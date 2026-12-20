# Ders kanıtı ve 24 saatlik dönüş için yerel kabul

Yalnız inceleme taslağı. Kurulmuş bir Supabase projesi veya gerçek öğrenci verisi gerekmez. Bu aşamada yayına alma, kalıcı altyapı kurma, kredi veya özellik ayarı değişikliği yok.

İleri ve geri SQL taslağı yalnızca `docs/review/sql/` altında tutulur. Barındırılan bir veritabanında çalıştırma veya etkin göç dizinine alma ayrıca onay gerektirir.

## Karar

Mevcut `exam_prep_review_items` aynı soru ve cevap anahtarını gün bazında taşır. `prep_topic_state` ise hesaplanan bir konu özetidir. Yeni ve yardımsız bir soruya geçişi, aynı deneme içinde kesin saatle ve yeniden denemeye dayanıklı tutmak için ayrı bir kayıt gerekir.

`lesson_practice_turns` her adım için bir satır ekler. Yanıtın sonucu o satırın içindedir. Sıra ve kanıt iki ayrı işleme bölünmez. Bir deneme en çok altı satır üretir. Sonuç satırı ve her yanıt türü tekildir. Dersin ilk açık uygulaması, yanlış sonrası başka bir uygulama ve gecikmeli uygulama ayrı kalır. Bir konudaki sonuç planı tamamlamaz ve sınav tahminine girdi sağlamaz. İşlev kaynak tablolarına, genel tamamlamaya, kredilere veya ödemelere yazmaz.

- Mevcut oturum, hazırlık ve düğüm denetimleri ile korumalı `grade-check` yolu kullanılır. Değerlendirme mevcut sunucu ölçütlerinden çıkar. SQL'e ham yanıt, ders metni, gelecek soru veya yanıt anahtarı iletilmez. Yetkili sunucunun doğruluk kararı güven sınırının içindedir.
- Kaydı `lesson_practice_turn` işlevi okur ve ekler. RLS açık, istemci politikası yok. `PUBLIC`, `anon` ve `authenticated` için tablo ve işlev erişimi kaldırılır. İşlev çağıranın yetkisiyle çalışır, arama yolu boştur. `service_role` güvenilir sunucu rolüdür. Bu rolün doğrudan ekleme ve silme hakkı da vardır. Gerçek Supabase projesinde rol, tablo yetkileri ve Data API ayarları ayrıca sınanmalıdır.
- Profil, hazırlık, düğüm, etkin deneme ve üretim, konu, kaynak belge ve sayfa doğrulanır. Sayfa, ders gövdesi veya içerik sürümü değişirse mevcut kanıt devralınmaz. İlk kayıttan sonra sözleşme özeti de sabitlenir. Yeniden planlama eski düğümü silerse ona ait deneme ve kanıtlar silinir. Ders kapanışından sonra geri çağırma ayrı bir ürün kararıdır.
- Deneme satırı ilk yazımdan itibaren kilitlenir. Eşzamanlı farklı yanıtların yalnız biri kazanır. Aynı istek ve içerik aynı takvime döner. Eski sürüm, kimliği değiştirilmiş içerik veya bağlam çakışması yeni kayıt üretmez. İstek özeti, rastgele çalıştırma kimliğiyle anahtarlanmış HMAC kullanır. Bu geçici anahtar istemciye verilmez. Üretim öncesinde sunucu yeniden başlatma ve anahtar dönüşü boyunca tutarlı, sürümlenmiş bir sır yönetimi gerekecek.
- Vade `occurred_at + interval '24 hours'` ile PostgreSQL'de yazılır. Her iki alan `timestamptz` türündedir. İşlem başındaki veritabanı saati, milisaniyeye yuvarlanmamış vadeyle karşılaştırılır. Arayüz yalnız gösterim için milisaniye kullanır. İstemci zamanı ve eski dosya saati karar veremez.
- Saklama üst sınırı mevcut hazırlık, deneme, konu, sayfa, belge ve profil kayıtlarının ömrüdür. Silme zinciri, `src/lib/privacy/account-deletion.ts` içindeki isteğe bağlı kullanıcı temizliği ve `document-deletion.ts` ile uyumludur. Yumuşak silinen profil veya belge kullanılamaz. Dışa aktarma öğrenciye göre süzülmüş özet sütunlarıyla kısıtlıdır. Yeni bağımsız süre veya süresiz arşiv tanımlanmadı. Gerçek kullanım öncesinde saklama süresi, silme talepleri ve yedeklerdeki yaşam döngüsü onaylanmalı.

## Yalıtılmış prova

Node 24, uygulama bağımlılıkları, PostgreSQL araçları ve tarayıcı testi için Chromium gerekir. Temiz bir kopyanın `cortex-plus` dizininde çalıştır. Gerçek ortam dosyaları, gerçek bağlantı adresleri veya hizmet anahtarı kullanma. Aşağıdaki veritabanı sınaması var olan veritabanı adreslerini kabul etmez. `initdb`, `pg_ctl` ve `psql` aynı sürümden ve PATH üzerinde olmalı. Ayrıcalıksız kullanıcıyla çalıştır.

```sh
node tests/local/practice-db.test.mjs
```

PostgreSQL kurulu değilse Linux x86_64 üzerinde bu provada kullanılan yerel araçlar isteğe bağlı olarak depo dışında hazırlanabilir. Ağ yalnız herkese açık paketler için gerekir.

```sh
tools=$(mktemp -d)
python3 -m pip install --target "$tools/pg" --no-deps --only-binary=:all: pgserver==0.1.4
export PATH="$tools/pg/pgserver/pginstall/bin:$PATH"
node tests/local/practice-db.test.mjs
```

Test kendi geçici dizinini kullanır, yalnız 127.0.0.1 üzerinde rastgele bir port dinler. Tek kullanımlık SCRAM parolası komut satırına konmaz. Geçici sunucu, veri dizini ve yerel parola dosyası normal çıkışta kaldırılır. Dışarıdan PostgreSQL ayarları alınmaz. Temel tablo tanımları üç gerçek göçten okunur. Sonraki göçlerin gerekli sütunları ile Auth ve roller kısıtlı olarak taklit edilir. Tüm Supabase göçlerinin, kimlik sağlayıcısının ve PostgREST'in davranışı bu testten çıkarılamaz.

## Next ve Chromium

Uygulamanın kilitli bağımlılıkları eksikse önce `npm ci --ignore-scripts --no-audit --no-fund` çalıştır. Playwright Chromium ortamda mevcut değilse bu provadaki sürüm depo dışındaki geçici klasöre kurulabilir.

```sh
browser_dir=$(mktemp -d)
npm install --prefix "$browser_dir" --ignore-scripts --no-audit --no-fund --save-exact @sparticuz/chromium@158.0.1
export CHROMIUM_PATH=$(cd "$browser_dir" && node --input-type=module -e 'import binary from "@sparticuz/chromium";console.log(await binary.executablePath())')
```

3177 ve 3178 portlarını boş tut. Derlemenin yerel font ve boş veri yanıtları yalnız alt kabuktadır. Komutları sırayla çalıştır.

```sh
node_modules/.bin/vitest run --maxWorkers=1 practice-server lesson-practice node-route-contract lesson-retry-grading lesson-v3 fotosentez- tahta- scope-evidence final-yenilik verified-exam-scope paket-i-cevap-kaydi serbest-tekrar-29-kasim practice-postgres account-deletion document-deletion-db g7-telif-yas goc-surum-tekil g9-guvenlik-temizligi
NODE_OPTIONS=--max-old-space-size=5500 npm run typecheck
npm run lint
git diff --name-only --relative 7c8f38c..HEAD | grep -E '\.(tsx?|mjs)$' | xargs node_modules/.bin/eslint
(
  set -e
  node -e 'require("node:http").createServer((req,res)=>{res.writeHead(200,{"content-type":"application/json"});res.end("[]")}).listen(3177,"127.0.0.1")' &
  fixture=$!
  trap 'kill "$fixture"' EXIT
  export CIRCLE_NODE_TOTAL=2 NEXT_TELEMETRY_DISABLED=1
  export NEXT_PUBLIC_SUPABASE_URL=http://127.0.0.1:3177
  export NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY=local-test-only SUPABASE_SECRET_KEY=local-test-only
  export NEXT_FONT_GOOGLE_MOCKED_RESPONSES="$(mktemp -d)/fonts.cjs"
  echo 'module.exports = new Proxy({}, {get: () => "@font-face { font-family: Local; font-style: normal; font-weight: 400; src: local(Arial); }"})' > "$NEXT_FONT_GOOGLE_MOCKED_RESPONSES"
  npm run build
)
node tests/local/student-route.mjs --practice-db
node tests/local/student-route.mjs --closed
node tests/local/student-route.mjs --practice
```

- `--practice-db` çalışma kimliğini ve `CORTEX_LOCAL_PRACTICE_DB=postgres` değerini yalnız yalıtılmış Next işlemine verir. Yerel sunucu adresinin ve iki sahte anahtarın tam eşleşmesi gerekir. Vercel ve eski örnek modu kapıyı açamaz. İstemci parametresi yok. Kayıt için dosyaya ikinci yazım veya sorgu hatasında dosyaya geçiş yok.
- Gerçek öğrenci yolu `/ogretmen` üzerinden hazırlık ayrıntısına, oradan ders düğümüne gider. Önden hazırlanmış etkin V3 denemesi, sentetik oturum, onay ve üst çubuk yanıtı kullanılır. Yalnız yeni RPC yerel HTTP köprüsü üzerinden PostgreSQL'e geçer. Diğer PostgREST okumaları taklittir. Üç dersin günlük dönüşü için yalnız oluşturulan test satırları 24 saat yaşlandırılır. Tam zaman sınırını doğrudan SQL testi ayrıca ölçer.
- `--closed` normal akışın ve test adreslerinin kapalı kaldığını sınar. `--practice` önceki yerel dosya uyumluluğunu çalıştırır.

## İleri ve geri planı

1. Yayımdan önce Docker destekli bağımsız bir Supabase projesinde bütün göçleri `.github/workflows/goc-temiz.yml` sırasıyla çalıştır. Bilinen çift sürüm yüzünden mevcut dosyaları yeniden adlandırma. RLS, yetkiler, gerçek iki sentetik oturum, RPC parametre türleri, hesap silme, dışa aktarım ve Supabase Advisors kontrollerini tamamla. Tam geri yükleme provasını ve deneme kapanışı kararını kaydet.
2. Onaylanmış bir test ortamında, okuma ve yazmalar kapalıyken yalnız eklemeli göçü tek işlemde ve 5 saniye kilit zaman aşımıyla uygula. Bu dalda yeni kayıt yolu yalnız yerel test yapılandırmasını kabul eder. Gerçek kullanım ayrıca incelenmelidir. Örnek dosyaları veya sentetik yanıtları taşıma.
3. Sorunda önce yeni okumayı ve yazmayı durdur. Önceki uygulama ek tablo olmadan çalışabilir. Biriken kanıtı koru. `docs/review/sql/20261218203442_lesson_practice_turns_geri_al.sql` yalnız boş tabloyu kaldırır. Satır varsa hata vererek işlevi de geri getirir. Veri bulunan ortamlarda silme için ayrıca saklama ve yedek kararı gerekir.

## Bir sonraki kabul

- Ayrı, ücret üretmeyen test ortamı, iki sentetik kullanıcı ve izinli bir PDF. Anon, gerçek Auth ve PostgREST sınırlarını doğrula. Dosyayı yükle, ayrıştırılan sayfayı ve kaynak sürümünü karşılaştır, yeni denemeyi gerçek girişten aç. Kapanış ve yeniden planlamayı sınamadan kalıcılık iddiasını genişletme.
- Fiziksel Android ve iPhone üzerinde dar ekran, sanal klavye, arka plan, yeniden açma, çevrimdışı kayıt ve ikinci cihazdan çakışmayı sına. Mikrofon için ayrıca açık izin, güvenli test adresi, cihazda izin reddi ve geri alma, yerel veya taklit ses uçları ve kaydın silindiğine ilişkin kontrol gerekir. Kayıtlı ses oynatımı canlı konuşmayı doğrulamaz.

## Başvurular

- [Supabase değişiklik günlüğü](https://supabase.com/changelog.md) ve [CLI v3 hedef seçimi](https://supabase.com/changelog/supabase-cli-v3)
- [PostgreSQL alt sürüm değişiklikleri](https://supabase.com/changelog/postgres-15-19-17-11-breaking-changes)
- [Satır düzeyi güvenlik](https://supabase.com/docs/guides/database/postgres/row-level-security) ve [Data API yetkileri](https://supabase.com/docs/guides/api/securing-your-api)
- [Yerel test ve denetim](https://supabase.com/docs/guides/local-development/cli/testing-and-linting)
