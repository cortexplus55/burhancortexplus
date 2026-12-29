# Veritabanı yedeği, geri dönüş provası ve hata uyarıları

## Belirti
- Yanlışlıkla silinen ya da bozulan veri (bir göç, elle SQL, hatalı kod); öğrenci "belgelerim / hazırlığım
  kayboldu" diyor.
- Proje uzun süre duraklayıp kurtarılamıyor ya da bölge arızası.

## Bugünkü durum (17 Aralık 2026, G1)
- Supabase **Free**: Supabase'in kendi otomatik yedeği **yok**, PITR yok.
- **Gece yedeği GitHub Actions'ta** (ücretsiz): `.github/workflows/veritabani-yedek.yml`. Her gece 03:00
  (İstanbul) canlı veritabanının `public`, `auth` ve `supabase_migrations` şemalarının dökümünü alır, içeriğini
  doğrular, **açık anahtarla (age) şifreler**, açma provası yapar ve Supabase Storage'daki **özel `db-backups`
  kovasına** yükler. 14 günden eski yedekler aynı işte silinir.
- **Neden değişti:** repo herkese açık. 16 Aralık'a kadar yedek, Actions dosyası (artifact) olarak bırakılıyordu ve
  herkes indirebiliyordu (şifreliydi, ama simetrik parolayla). Artık artifact yok; koşucuda yalnız **açık anahtar**
  durur, yedeği açan **gizli anahtar yalnız ürün sahibinde**.
- **İş kendi kendini denetler; biri tutmazsa kırmızı düşer** (kırmızı iş GitHub'dan e-posta gönderir):
  - Sırlardan biri yoksa iş **kırmızı** düşer (11 Aralık 2026'ya kadar iş bu durumda "başarılı" bitip yedek almadan
    atlıyordu),
  - sunucu sürümü okunamazsa (bağlantı adresi ya da şifre yanlış),
  - döküm 100 KB'tan küçükse,
  - `pg_restore --list`'te `public.profiles`, `public.documents`, `public.credit_wallets`, `auth.users` ve
    `supabase_migrations.schema_migrations` tablolarının **verisi** yoksa,
  - açma provası tutmazsa: dosya ürün sahibinin anahtarına ve yalnız koşucuda yaşayan geçici bir anahtara şifrelenir;
    geçici anahtarla açılan dosya dökümün birebir aynısı olmalı (geçici anahtar iş bitince silinir),
  - kova özel değilse, yükleme düşerse ya da kovadaki dosyanın boyutu yereldekiyle aynı değilse.
- **Kapsam dışı:** Storage dosyaları (`lesson-audio` ses önbelleği, `video/` sahneleri, öğrencinin yüklediği
  belge asılları). Ses yeniden üretilebilir (ücretli); belge asılları için yedek yok.
- Bütün göçler eklemeli (`supabase/migrations/`); yıkıcı SQL ürün sahibinde.

## Kurulum (bir kez, ürün sahibi)

### 1. Gizli anahtarı sakla
G1'i hazırlayan oturum anahtar çiftini üretti ve gizli anahtarı `C:\Users\burha\cortex-yedek-age-anahtari.txt`
dosyasına yazdı. **Bu dosyanın içeriğini parola yöneticine taşı, sonra dosyayı sil.** Kaybolursa yedekler açılamaz.
Açık anahtar (gizli değil) iş akışının `BACKUP_AGE_RECIPIENT` satırında.

### 2. GitHub sırları
GitHub → `cortexplus55/burhancortexplus` → **Settings → Secrets and variables → Actions → New repository secret**.

| Ad | Değer |
|---|---|
| `SUPABASE_DB_URL` | (zaten var) Supabase → **Connect** → **Session pooler** → URI, şifreli. |
| `SUPABASE_BACKUP_KEY` | Supabase → proje `dgjfyewgrukglsehyntc` → **Project Settings → API Keys** → **secret key** (`sb_secret_…`). Yalnız yedeği özel kovaya yüklemek için. Ayrı bir secret key oluşturup adını "github-yedek" koymak, gerektiğinde tek başına iptal etmeyi kolaylaştırır. |

`BACKUP_PASSPHRASE` artık kullanılmıyor; silebilirsin.

### 3. İlk yedeği elle çalıştır
GitHub → **Actions** → **Veritabanı yedeği** → **Run workflow** → `main`. İş yeşil olmalı; Supabase → Storage →
`db-backups` kovasında `cortex-YYYYMMDD-HHMM.dump.age` ve `.sha256` görünür. Kova **Private** olmalı.

### 4. Sentry uyarıları
Sentry → proje → **Alerts → Create Alert → Issues**: "Yeni hata", "Ani artış" (saatte 50+), "Geri dönen hata";
eylem e-posta `cortexplus@cortexplus.app`, ortam `production`, Action interval 30 dakika.

## Yedeği indirip açmak (geri yükleme)
1. Supabase → Storage → `db-backups` → istediğin gecenin `.dump.age` ve `.sha256` dosyalarını indir.
2. Bütünlük: `sha256sum -c cortex-YYYYMMDD-HHMM.sha256` → `OK`.
3. Şifreyi çöz (age gerekir; Windows: `winget install FiloSottile.age`). Gizli anahtarı parola yöneticinden geçici
   bir dosyaya (`anahtar.txt`) koy:
   ```
   age -d -i anahtar.txt -o cortex.dump cortex-YYYYMMDD-HHMM.dump.age
   ```
4. İçine bak: `pg_restore --list cortex.dump | head` (PostgreSQL 15+ istemcisi gerekir).
5. İşin bitince şifresiz `cortex.dump` ve geçici `anahtar.txt` dosyalarını sil.

16 Aralık 2026'dan önceki yedekler Actions dosyasıydı ve simetrik parolayla (gpg) şifreliydi:
`gpg --decrypt --output cortex.dump cortex-YYYYMMDD-HHMM.dump.gpg`. Yeni yerde taze yedek oluşunca eski Actions
dosyaları silinir.

## Geri dönüş provası (ayda bir; ilki lansmandan önce)
1. Supabase'de **ayrı, boş** bir proje aç (aynı bölge, Frankfurt). Canlı projeye dokunma.
2. Yeni projenin Session pooler adresiyle geri yükle:
   ```
   pg_restore --no-owner --no-privileges --dbname "<yeni projenin bağlantı adresi>" cortex.dump
   ```
   `auth` şemasında "already exists" uyarıları normaldir (Supabase o tabloları kendisi kurar); `public`
   tablolarında hata olmamalı.
3. Doğrula: `select count(*)` ile `profiles`, `documents`, `exam_preps`, `subscriptions`, `credit_ledger`
   sayıları canlıyla aynı gün düzeyinde; bir öğrencinin hazırlığı ve dersleri okunuyor.
4. Süreyi yaz (hedef: 1 saat içinde okunabilir kopya). Prova projesini sil (silme ürün sahibinde).
5. Gerçek olayda: Vercel'deki `NEXT_PUBLIC_SUPABASE_URL` ve anahtarlar yeni projeye **çevrilmez**; kopya
   yalnız veriyi görmek ve tek tek satır kurtarmak içindir. Kurtarılan satırlar canlıya ürün sahibinin
   onayıyla, önce `select count(*)` ile aynı `where` denenerek yazılır.

## Yayın geri alma
Kod tarafı: [yayin-geri-alma.md](yayin-geri-alma.md) (Vercel → Instant Rollback; kalıcısı `git revert`).
Göçler geri alınmaz (eklemeli).

## Önleme
- Gece yedeğinin yeşil olduğunu haftada bir Actions sayfasından gör; kırmızı iş GitHub'dan e-posta gönderir.
- Supabase Pro (günlük yedek, PITR) ölçek büyüyünce; gece yedeği o zaman da ikinci kopya olarak kalabilir.
- Silme ve toplu güncelleme SQL'i yalnız ürün sahibi, önce `select count(*)` ile aynı `where`.
