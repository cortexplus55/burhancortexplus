# Geri yükleme provası

**Durum (17 Aralık 2026):** kodlandı, sentetik veriyle sınandı (yerelde iki yedek biçimiyle ve her PR'da CI'da). Gerçek
yedekle **henüz çalıştırılmadı**.

**Karar (ürün sahibi, 17 Aralık 2026):** prova **yalnız ürün sahibinin bilgisayarında** çalışır. Gerçek kullanıcı verisi
GitHub koşucusuna gitmez; bunun için bir iş akışı yoktur ve yazılmaz (bekçi test tutar).

## Neden

Supabase ücretsiz planda sağlayıcı yedeği ve zamana dönüş yok. Tek kurtarma yolu gece yedeği. O iş yedeğin içeriğini ve
şifresinin açıldığını her gece denetliyor, ama yedek bugüne kadar **hiç bir veritabanına geri yüklenmedi**. Bekleyen
göçler canlıya uygulanmadan önce iki şeyin kanıtı gerekiyor: yedek gerçekten geri yüklenebiliyor mu, göçler gerçek
veride de sorunsuz çalışıyor mu.

## Yedek biçimleri

| Biçim | Nerede | Nasıl açılır | Prova |
|---|---|---|---|
| `cortex-…​.dump.gpg` | 16 Aralık 2026'ya kadar: GitHub Actions dosyası (14 gün) | Parola (`BACKUP_PASSPHRASE`; ürün sahibi bilir) | Destekler: parola ekrana yazılmadan sorulur |
| `cortex-…​.dump.age` | G1 (#837) birleşince: Supabase Storage'daki özel `db-backups` kovası | Gizli anahtar dosyası (yalnız ürün sahibinde; CI'da yalnız açık anahtar var) | Destekler: `--anahtar` |
| `cortex-…​.dump` | Elle açılmış döküm | Açık | Destekler |

İçerik üçünde de aynı (`pg_dump` özel biçim, `public`, `auth`, `supabase_migrations`). Biçim dosya uzantısından anlaşılır.
**#837'nin yedeğini GitHub'daki hiçbir iş açamaz** (gizli anahtar orada yok); bu, provanın yerelde yapılmasının teknik
nedeni de.

## Nasıl çalıştırılır

Gerekenler: Docker Desktop (açık), Node.js, Git Bash. Yeni yedek için `age` (`winget install FiloSottile.age`; kurulu
değilse betik Docker içindeki age'i kullanır).

1. Supabase SQL ekranında `cortex-plus/scripts/kayit-sayilari.sql` çalıştırılır (salt okunur; yalnız sayılar). Aynı
   rapor her PR'da sentetik veritabanında koşar; bozulursa CI düşer.
2. Yedek indirilir: eski biçim GitHub → Actions → "Veritabanı yedeği" → son başarılı çalışma → dosya; yeni biçim
   Supabase → Storage → `db-backups` (`.dump.age` ve `.sha256`).
3. Git Bash'te, `cortex-plus` klasöründe:

   ```bash
   bash scripts/prova-yerel.sh --yedek <yedek dosyası> --anahtar <gizli anahtar dosyası> \
     --beklenen "profiles=…,documents=…,document_embeddings=…,exam_preps=…,credit_ledger=…"
   ```

   Eski (`.gpg`) yedekte `--anahtar` yazılmaz; parola sorulur.
4. Son satır `PROVA GEÇTİ` ise yedek geri yüklenebiliyor ve göçler gerçek veride sorunsuz. Değilse son adım nedeni söyler;
   canlıya hiçbir şey uygulanmaz.

Betik (`scripts/prova-yerel.sh` → `scripts/geri-yukleme-provasi.sh`) sırasıyla:

- yedeğin özetini doğrular (yanında `.sha256` varsa), şifresini açar;
- Docker'da geçici bir Supabase veritabanı başlatır (ayrı port ve ad; başka projelere dokunmaz);
- eklentileri canlıdaki gibi `public` şemasına kurar, yedeği yükler (tek hata provayı düşürür);
- son göç kaydını, temel tabloların dolu olduğunu ve verilen canlı sayılarla uyumu denetler;
- sayıyla yetinmez: sahipsiz profil, belgesiz parça, parçasız vektör, hazırlıksız adım, doğrulanmamış yabancı anahtar arar;
- göçlerden **önce** her kimlik (ziyaretçi, en eski ve en yeni üçer hesap, bir yönetici) için satır güvenliği açık her
  tabloda görünen satır sayısını kaydeder;
- bekleyen göçleri sırayla uygular (12. göç yalnız `--u1` ile);
- göçlerden **sonra** aynı ölçümü yineler; tek fark provayı düşürür. Ayrıca: vektör sayısı ve kimlik özeti, eklentilerin
  şeması, belge araması, yol ekleme işlevi, Yanlışlar Defteri sayacı, ziyaretçinin fiyat okuması;
- geri alma dosyalarını sondan başa çalıştırır ve her şeyin baştaki duruma döndüğünü ölçer;
- her durumda (hata dahil) veritabanını ve şifresiz dökümü siler.

## Güvenlik

| Konu | Karar |
|---|---|
| Veri nerede açılır | Yalnız ürün sahibinin bilgisayarında. GitHub'da gerçek veriyi açan iş akışı yok |
| Canlıya bağlantı | Yok. Betik yalnız `127.0.0.1` adresine bağlanır ve `public` şeması boş değilse durur |
| Gizli anahtar ve parola | Bilgisayardan çıkmaz; parola ekrana ve günlüğe yazılmaz |
| Ekran çıktısı | Yalnız sayılar ve nesne adları; kimlikler `ogrenci-1` gibi etiketlenir |
| Temizlik | Çıkışta (hata dahil) konteyner, birimi ve şifresiz döküm silinir |
| CI | `goc-temiz.yml` → `prova-sentetik`: aynı betik, sentetik veri, sır yok |

## Bilinen sınırlar

- **Yedekte erişim izinleri yok** (`--no-privileges`). Gerçek bir geri yüklemede tablolar hedef projenin varsayılan
  izinleriyle açılır: tarayıcı yazma kilidi (6 Kasım) ve işlevlerin kapatılmış çağrı izinleri geri gelmez. Prova bu
  izinleri yaklaşık kurar (okuma izni, ziyaretçiye kapalı `is_admin`). Kalıcı çözüm yedeği izinlerle almak; ayrı karar.
- **Yedekte eklentiler, depolama ve zamanlanmış işler yok.** Dosyalar (Supabase Storage), kova tanımları ve
  `storage.objects` politikaları yedekte değil. Belgeler geri gelmez; yalnız okunmuş metinleri gelir.
- **Gerçek kurtarma talimatı da denenmedi.** `veritabani-yedek.md` yeni bir Supabase projesine tek `pg_restore` komutu
  tarif ediyor. Prova gösterdi ki `auth` şeması başka bir rolün malı ve barındırılan projede süper kullanıcı yok: o komut
  `auth` tablolarında hata verir. Prova bunu yerel süper kullanıcıyla aşıyor; gerçek kurtarmada `auth` verisi ayrı ele
  alınmalı. Yeni bir (boş) Supabase projesine deneme yüklemesi ayrı iş ve ayrı onay.
- Prova yerel Supabase imajında koşar; barındırılan projeyle aynı rol düzeni ama aynı makine değil. Kilit süreleri ve
  eşzamanlı trafik ölçülmez.
- Sayı karşılaştırması gece ile şimdi arasındaki farkı tolere eder (%10); sayı eşitliği bütünlük kanıtı sayılmaz.

## Sentetik veriyle alınan sonuç (17 Aralık 2026, Postgres 17)

| Ölçüm | Sonuç |
|---|---|
| Yerel betik, `.dump.age` (özet doğrulamasıyla) | Geçti |
| Yerel betik, `.dump.gpg` | Geçti |
| CI (`prova-sentetik`) | Geçti |
| Yükleme | 1.975 nesne, 0 hata |
| Göçler | 11/11 |
| Erişim önce/sonra | Fark yok |
| Ziyaretçinin gördüğü etkin plan | 5 → 5 |
| Geri alma | 11 göç geri alındı; durum baştakiyle aynı |
| Eski 7. göçle (main'deki hâli) | Prova düşüyor: `ziyaretci · plans · önce 5 · sonra HATA:42501` |
