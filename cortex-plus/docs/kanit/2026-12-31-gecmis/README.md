# Bilge ders geçmişi ve ortak cihaz · 31 Aralık

K082, K084, 9.5, 9.6 ve 10.8 için yerel kanıt. Başlangıç sürümü `cf73036c88f52968ac7cc42843e58c6b12487edc`. 117 örnek ölçüt, 59 kısmi ve 4 dış test sayımı değişmedi.

## Gerçek uygulamada ne değişti?

| Panel, 390 px | Silme sonrası açık kalan ilk cihaz |
|---|---|
| [Önce](before-stale.png) | İkinci cihazda izin kendiliğinden açıktı. Oradan silinen metin ilk cihazdaki açık panelden hâlâ indirilebildi. |
| [Sonra](after-stale.png) | Yeni oturumda kayıt kapalı. Açık panel eski onayla dosya veremedi. Gecikmiş eski izin değişikliği 409 döndü. |
| [Sohbet, silmeden önce](source.png) | Yazı, sesli tur, tahta özeti ve gönderilmemiş taslak aynı derste. |
| [Silme sonrası geri dönüş](restored.png) | Açık sayfanın bellekten dönüşünü taklit ederken ilk düzeltmede sesli tur yeniden göründü. Son sürümde sunucu doğrulamasından sonra yalnız yazılı tur ve taslak kaldı. Ağ yokken içerik örtüldü, öğrenci tekrar denediğinde taslak korundu. |

Yerel Next.js derlemesinde **Öğretmen → Konuş → Ses ayarları → Ders hafızası ve yazılı geçmiş**, **Ayarlar → Açık cihazlarım** ve **Profil → Çıkış yap** kullanıldı. İki yapay hesap, üç bağımsız Chromium profili ve birden çok sekme kullanıldı. Kimlik hizmeti ve ağ yanıtları yerel taklitti. PostgreSQL 17 üzerinde gerçek işlevler, kilitler ve satır erişimi sınandı. İstemciye geçersiz oturumun eski kimliği bilerek geri verildi. Gerçek kullanıcıya veya dış hizmete bağlanılmadı.

- A'nın ilk oturumunda kayıt kapalıyken geçmiş yazılmadı. Açık izinle bir tur aynı kimlikle iki kez gönderildi. İki mesaj, iki kaynak işareti ve bir tahta özeti oluştu. İzinli TXT 127 karakterdi. Yazılı sohbet, ham ses, teknik kimlikler ve diğer hesap yoktu. İkinci oturumun kendi kayıt tercihleri kapalı kaldı. Önceden izinle saklanmış içerik hesabın aktif oturumlarından görülebiliyor.
- Yalnız tahta izninde öğrencinin sözleri kaydedilmedi. B'nin yalnız metin izninde 100 karakterlik TXT içinde tahta yoktu. Hesapların okuma ve silme hakları ayrıldı. İzin kapatma ileriye etkili. Geçmişi silme bu hesaptaki oturumların kayıt izinlerini kapatıyor ve işaretli sesli geçmişi siliyor. Ayrı ders hafızası izniyle tutulmuş notlar ve yazılı konuşmalar bu komutla silinmiyor.
- Gerçek iki SQL bağlantısında önce yazma sonra silme ve önce silme sonra geç yazma sırasında kilitte bekleme görüldü. Her iki sırada sonuç 0 sesli satır, 0 eşleme, 2 yazılı mesaj. Silme öncesi alınan başarılı HTTP yanıtı sonradan teslim edildiğinde de görünmedi. Geri, yeniden yükleme ve yeni oturumda eski sesli içerik açılmadı. Yerel ve oturum deposunda ve Cache Storage'da örnek metin bulunmadı. Servis çalışanı kapalıydı. Daha önce kullanıcıya teslim edilmiş dosyalar geri alınamaz. Açık başka ekrandaki kopyanın anında silinmesi kanıtlanmadı.
- Yalnız ortak cihaz uzaktan kapatıldı. Eski kimlikle doğrudan sohbet okuması önce 3 satır, sonra 0 satır. Aktif oturumun 3, diğer hesabın 1 satırına dokunulmadı. Geçmiş, hafıza ve not erişimi kapandı. Ortak cihazda çıkış iki görünümü kapattı. Aynı profilde yeni hesap yalnız kendi metnini indirebildi. Dört çalışma konumu (iki tahta adımı ve iki podcast saniyesi), sürümleri ve iki yapay cüzdanın 100'er kredisi SQL karşılaştırmasında değişmedi. Bu iki oynatıcı tekrar çalıştırılmadı.
- Yerel 0,5 saniyelik konuşmasız WAV tarayıcıda oynatıldı. Transkript ve tahta girdileri yapay olarak kayıt işlevlerine verildi. Kaynak bağı yapay Oran 1.pdf kimliğine ait, PDF okuma kalitesi ölçülmedi. Gerçek ses tanıma, mikrofon, fiziksel cihaz, dış kimlik hizmeti, sağlayıcı saklaması, yedekten dönüş ve işletim sistemi önbelleği açık. Hesap silme veya gerçek bildirim gönderimi yapılmadı.

## Doğrulama ve yayın sınırı

32 dosyada 696 yerel test geçti. [SQL senaryoları](../../../tests/unit/voice-device-consent-db.test.ts), [geçmiş paneli](../../../tests/unit/bilge-history-retention.test.tsx) ve [sohbet dönüşü](../../../tests/unit/bilge-history-ui.test.tsx) sürümle birlikte. 360, 390 ve 430 px × açık ve koyu tarayıcı tercihi × 16 ve 32 px kök yazı boyutu ile 12 ölçümde yatay taşma 0, ölçülen hedefler en az 44 px. İndirme düğmesi tıklanabilirlik denemesinden geçti. Ortak ses paneli iki temada da koyu ve düğme yazısı sabit 14 px. [360 px](privacy-360-light-100.png) · [430 px, büyük yazı](privacy-430-dark-200.png). Tasarım referansları ve eşikler değişmedi.

[Yeni göç](../../../supabase/migrations/20261231034000_voice_device_consent.sql) yalnız izole PostgreSQL'de uygulandı. #945 üstüne adayda 23 yeni göç var. Kontrol 66 yerelde geçti. Eski hesap tercihi izin olarak taşınmaz. Geçiş öncesi açık dersleri kesmeden eski yazıcılar boşalmalı, oturum kimliği ve sürümlü onay taşıyan istemci ile sunucu birlikte doğrulanmalı. Eski yazıcı veya korumasız şemaya dönülmemeli. Gerçek kimlik hizmetiyle bu sıra kanıtlanmadı. Önceki iOS canlı adres açılış hatası ve #945'te kesinleşmiş 15 kredinin teslim belirsizliği ile yanlış başarı riski yayını durdurmaya devam ediyor.
