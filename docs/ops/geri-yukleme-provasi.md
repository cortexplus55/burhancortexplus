# Geri yükleme provası

**Durum (17 Aralık 2026):** kodlandı, sentetik veriyle sınandı, gerçek yedekle **hiç çalıştırılmadı**. Çalıştırma kararı
Burhan'da; önce aşağıdaki "Gizlilik değerlendirmesi" okunmalı.

## Neden

Supabase ücretsiz planda sağlayıcı yedeği ve zamana dönüş yok. Tek kurtarma yolu gece yedeği
(`.github/workflows/veritabani-yedek.yml`). O iş yedeğin içeriğini ve şifresinin açıldığını her gece denetliyor, ama
yedek bugüne kadar **hiç bir veritabanına geri yüklenmedi**. Bekleyen 11 göç canlıya uygulanmadan önce iki şeyin kanıtı
gerekiyor: yedek gerçekten geri yüklenebiliyor mu, göçler gerçek veride de sorunsuz çalışıyor mu.

## Ne yapar

`.github/workflows/geri-yukleme-provasi.yml` (yalnız elle, `onay` kutusuna `PROVA` yazılınca):

1. Son başarılı gece yedeğini indirir, özetini (sha256) doğrular, şifresini açar.
2. Koşucuda geçici bir yerel Supabase veritabanı başlatır (canlıyla aynı Postgres ana sürümü).
3. `scripts/geri-yukleme-provasi.sh`:
   - eklentileri canlıdaki gibi `public` şemasına kurar, yedeği yükler (tek hata provayı düşürür);
   - son göç kaydını, temel tabloların dolu olduğunu ve (verilirse) canlı sayılarla uyumu denetler;
   - sayıyla yetinmez: sahipsiz profil, belgesiz parça, parçasız vektör, hazırlıksız adım, doğrulanmamış yabancı
     anahtar arar;
   - göçlerden **önce** her kimlik (ziyaretçi, en eski ve en yeni üçer hesap, bir yönetici) için satır güvenliği açık
     her tabloda görünen satır sayısını kaydeder;
   - bekleyen göçleri sırayla uygular (12. göç yalnız `u1` işaretlenirse);
   - göçlerden **sonra** aynı ölçümü yineler; tek fark provayı düşürür. Ayrıca: vektör sayısı ve kimlik özeti aynı mı,
     eklentiler `extensions` şemasında mı, belge araması sonuç veriyor mu, yol ekleme işlevi sırayı doğru kaydırıyor mu,
     Yanlışlar Defteri sayacı artıyor mu, ziyaretçi fiyatları okuyabiliyor mu;
   - `geri_al` açıksa geri alma dosyalarını sondan başa çalıştırır ve her şeyin baştaki duruma döndüğünü ölçer.
4. Her durumda (hata dahil) veritabanını, dökümü ve geçici dosyaları siler.

Aynı betik her PR'da **sentetik veriyle** de koşar (`goc-temiz.yml` → `prova-sentetik`): boş veritabanı canlının
bugünkü hâline getirilir, gece yedeğiyle aynı bayraklarla dökülür, şifrelenip çözülür, yeni bir veritabanına yüklenir.
Bu iş sır ve gerçek veri kullanmaz.

## Güvenlik tasarımı

| Konu | Karar |
|---|---|
| Tetikleme | Yalnız `workflow_dispatch`; `PROVA` yazılmadan hiçbir veri indirilmez |
| Canlıya bağlantı | Yok. İş akışı canlı veritabanı adresi, parolası ya da servis anahtarı **kullanmaz** (bekçi test tek sırrın `BACKUP_PASSPHRASE` olduğunu tutar) |
| Parola | Yalnız ortam değişkeniyle, `gpg --passphrase-fd 0`; komut satırına ve günlüğe yazılmaz |
| İzinler | `contents: read`, `actions: read` (yedeği indirmek için); depoya yazamaz |
| Üçüncü taraf action | İkisi de commit özetiyle sabit: `actions/checkout` (v4), `supabase/setup-cli` (v1.7.3) |
| Artifact | Yok. Döküm, açılmış veri ve veritabanı hiçbir yere yüklenmez |
| Günlük | Yalnız sayılar ve nesne adları. Betik satır içeriği, e-posta ya da kimlik yazdırmaz; kimlikler `ogrenci-1` gibi etiketlenir |
| Temizlik | `if: always()`: konteyner ve birimi silinir, dosyalar `shred` ile silinir |
| Yanlış hedef | Betik yalnız `127.0.0.1` / `localhost` adresine bağlanır ve `public` şeması boş değilse durur |
| Girdi | `son_goc`, `pg_major`, `beklenen`, `izinli_hata` biçim denetiminden geçer; hiçbiri kabuk komutuna ham girmez |

## Gizlilik değerlendirmesi (çalıştırmadan önce karar gerekir)

Prova çalışırsa **gerçek kullanıcı verisi** (hesap e-postaları, profil, belge metinleri, sohbet mesajları, ödeme
kayıtları) GitHub'ın barındırdığı koşucuda yaklaşık 10–20 dakika şifresiz durur.

| Risk | Değerlendirme |
|---|---|
| Yeni bir alıcı mı? | Hayır: şifreli yedek zaten her gece GitHub'da artifact olarak duruyor. Yeni olan, verinin koşucuda **şifresiz** açılması |
| Koşucu | Tek kullanımlık sanal makine; iş bitince yok edilir. Betik ayrıca kendi siler |
| Depo herkese açık | Günlükler herkese açık. Bu yüzden betik yalnız sayı ve nesne adı yazar. `pg_restore` hata satırı SQL komutu ve nesne adı taşır, satır verisi taşımaz; yine de ilk çalıştırmadan sonra günlük gözle okunmalı |
| Yurt dışı aktarım | Koşucular ABD'de (Microsoft Azure). Aydınlatma metninde (`kvkk-text.ts`) ne GitHub ne de yedekleme geçiyor; her gece GitHub'da duran şifreli yedek de aynı durumda. **Hukuki değerlendirme gerekir** (bkz. `HUKUKI-METIN-UYUMU-17-ARALIK.md`) |
| Zincir riski | İki action özetle sabit; Postgres istemcisi imzalı resmî depodan kurulur |

**Daha az riskli seçenek:** aynı betik Burhan'ın bilgisayarında, Docker ile çalışır; veri GitHub'a hiç açılmaz. Yedek
dosyası `gh run download` ile iner, parola yalnız o makinede girilir. İş akışı bunun otomatik hâlidir, zorunlu değil.

## Bilinen sınırlar

- **Yedekte erişim izinleri yok** (`--no-privileges`). Gerçek bir geri yüklemede tablolar hedef projenin varsayılan
  izinleriyle açılır: tarayıcı yazma kilidi (6 Kasım) ve işlevlerin kapatılmış çağrı izinleri geri gelmez. Prova bu
  izinleri yaklaşık kurar (okuma izni, ziyaretçiye kapalı `is_admin`). Kalıcı çözüm yedeği izinlerle almak; ayrı karar.
- **Yedekte eklentiler, depolama ve zamanlanmış işler yok.** Dosyalar (Supabase Storage), kova tanımları ve
  `storage.objects` politikaları yedekte değil. Belgeler geri gelmez; yalnız okunmuş metinleri gelir.
- Prova yerel Supabase imajında koşar; barındırılan projeyle aynı rol düzeni (`postgres` süper kullanıcı değil,
  eklentilerin sahibi `supabase_admin`) ama aynı makine değil. Kilit süreleri ve eşzamanlı trafik ölçülmez.
- Sayı karşılaştırması gece ile şimdi arasındaki farkı tolere eder (%10); sayı eşitliği bütünlük kanıtı sayılmaz.
- **Gerçek kurtarma talimatı da denenmedi.** `veritabani-yedek.md` yeni bir Supabase projesine tek `pg_restore` komutu
  tarif ediyor. Prova gösterdi ki `auth` şeması başka bir rolün malı ve barındırılan projede süper kullanıcı yok: o komut
  `auth` tablolarında hata verir. Prova bunu yerel süper kullanıcıyla aşıyor; gerçek kurtarmada `auth` verisi ayrı ele
  alınmalı. Yeni bir (boş) Supabase projesine deneme yüklemesi ayrı iş ve ayrı onay.

## Nasıl çalıştırılır (onaydan sonra)

1. Supabase SQL ekranında `scripts/kayit-sayilari.sql` çalıştırılır (salt okunur; yalnız sayılar). Aynı rapor her PR'da
   sentetik veritabanında koşar ve provaya "beklenen" olarak verilir; bozulursa CI düşer.
2. Actions → "Geri yükleme provası" → Run workflow: `onay = PROVA`, `son_goc` = rapordaki `son_goc`, `beklenen` =
   `profiles=…,documents=…,document_embeddings=…,exam_preps=…,credit_ledger=…`.
3. Yeşilse: yedek geri yüklenebiliyor ve 11 göç gerçek veride sorunsuz. Kırmızıysa günlüğün son adımı nedeni söyler;
   canlıya hiçbir şey uygulanmaz.

## Sentetik veriyle alınan sonuç (17 Aralık 2026, yerel, Postgres 17)

| Ölçüm | Sonuç |
|---|---|
| Yükleme | 1.975 nesne, 0 hata |
| Göçler | 11/11 uygulandı (toplam ~2 sn) |
| Erişim önce/sonra | Fark yok (5 kimlik × satır güvenliği açık bütün tablolar) |
| Ziyaretçinin gördüğü etkin plan | 5 → 5 |
| Belge araması (eklenti taşındıktan sonra) | 3 sonuç |
| Politika | 235 → 244 |
| Geri alma | 11 göç sondan başa geri alındı; erişim, politika sayısı, eklentiler, işlev gövdesi baştaki durumda |
| **Eski V2 göçüyle (main'deki hâli)** | Prova düşüyor: `ziyaretci · plans · önce 5 · sonra HATA:42501` |
