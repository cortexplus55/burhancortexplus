# K010 · Son belge işlenirken kesinti

**Kısmi kabul.** İlk hazırlığın son kaydıyla uygulama içindeki “Çalışma planın hazır” bildirimi artık aynı veritabanı işleminde tamamlanabiliyor. Bu güvence [taslak SQL](../../review/sql/20261231151000_first_materials_ready.sql) ile birlikte sınandı. Canlı sisteme uygulanmadı. Kapalı telefona bildirim teslimi açık.

## Aynı hata noktasında önce ve sonra

[d53c23aa işçisi](https://github.com/cortexplus55/burhancortexplus/blob/d53c23aa20e40f53d84562f5150de2df27f522af/cortex-plus/src/lib/learning/pending-windows.ts#L263-L305) ilk koşuda son satırı siler, ardından kalan sayıyı okur ve çana yazardı. Bu iki adım arasında durdurulan yerel işçi yeniden başladığında 80 sayfalık test verisinde **0 bekleyen, 0 bildirim** vardı. Boş liste ilk hazırlığı kanıtlamıyordu.

[İşçi](../../../src/lib/learning/pending-windows.ts), [kuyruk](../../../src/lib/learning/pending-materials.ts) ve [ekleme veya vazgeçme yolu](../../../src/app/api/learning/exam-prep/pending-materials/route.ts) ilk hazırlığı sonradan eklenen dosyalardan ayırıyor. Sunucu hazırlık sahibini, tamamlanmış belgeyi, plana eklenmiş kaynakları ve konu bağlantısını kontrol ediyor. Parçalı belgede ekli parçaların asıl sayfaları eksiksiz olmalı. Öğrencinin çıkardığı satır kalan grubun bildirim hakkını kaldırıyor. Boş kuyruktan geçmişe dönük bir sonuç çıkarılmıyor.

| Yalıtılmış deney | Gözlem |
|---|---|
| İlk iki belgeden biri bitti. Ayrıca bir ek kaynak var. | İki bekleyen, sıfır bildirim. |
| Son ilk belge silindi, çan yazılmadan SQL tetikleyicisi hata verdi. PostgreSQL yeniden başladı. | Silme geri alındı. Son ilk belge ve ek kaynak hâlâ bekliyor. Bildirim yok. |
| İki ayrı sunucu bağlantısı aynı son belgeyi tamamladı. İkincinin kilitte beklediği ölçüldü. | İlk grubun tek bildirimi oluştu. Yalnız ek kaynak bekliyor. |
| Yeniden başlatma, aynı isteğin tekrarı, ek kaynağın bitmesi ve aynı belgenin tekrar sıraya alınması | Sıfır bekleyen, aynı hazırlığa giden tek bildirim. |
| Bir oturum kaldırırken diğeri bitirdi. Boş, göç öncesi veya yalnız sonradan eklenmiş satırlar da ayrı denendi. | Yeni bildirim yok. |
| Yanlış hesap, başarısız veya silinmiş belge, eksik konu veya kaynak bağı, eksik sayfa | Tamamlanma kanıtlanamadı. Eksik ikinci sayfa bağlandığında tek bildirim oluştu. |
| Uygulama içi izin kapalı, İstanbul’da gece veya günlük iki eğitim bildirimi dolu | K062 koruması yeni bildirim çıkarmadı. Hazırlık bunun için beklemedi. |

[Veritabanı testi](../../../tests/unit/ilk-materyal-db.test.ts) aynı kontrolleri PGlite ve yerel PostgreSQL 17.12 ile çalıştırıyor. Gerçek kilit yarışı ve veritabanı yeniden başlatma PostgreSQL koşusuna ait. Kesinti, silmeden sonraki yazımda zorlanan SQL hatasıdır. Fiziksel güç kaybı denenmedi. Anonim ve öğrenci rolleri tamamlama işlevini doğrudan çağıramıyor.

## Belge, ilerleme ve kredi

[İşçi testi](../../../tests/unit/ilk-materyal-isci.test.ts) tek sayfalık [Fotosentez ders notu](../../../public/ornek/fotosentez-ders-notu.pdf) metnini PDF.js ile okudu. Uygulamanın kişisel veri içermeyen örnek PDF’inde birinci sayfadaki “kloroplastlarda” sözcüğü ve ilgili konunun belge ve sayfa bağı doğrulandı. Haritalama, kimlik ve kredi servisi yerel taklitti.

- Plan kaydedildikten sonra bildirim işlemi başarısız olduğunda satır korundu. Yeniden denemede belge tekrar haritalanmadı. Veritabanı işlemi bittiği hâlde yalnız yanıt kaybolduğunda işçi aynı hesap ve hazırlığın kuyruğunu yeniden okudu.
- İki kesinti türünün her birinde bir haritalama, bir konu bağlantısı ve tek 2 kredilik örnek rezervasyon vardı. Tekrarın ek kesintisi 0, diğer hesabın toplam kesintisi 0. Önceki hazırlık puanı 46 ve tamamlanan ders korundu.
- Başarısız bir belgenin kimliği planda kaldığında eski sıralama 2 kredilik örnek rezervasyonu kesinleştiriyordu. Artık hata kontrolü önce geliyor. Bu örnekte kesinti ve bildirim sıfır.

## Öğrenci ekranından geri dönüş

[Kesinti sonrası ilk açılış](once.png) · [Hazırlık tamamlanınca tek bildirim](donus.png) · [Aç düğmesinden aynı plana dönüş](plan.png)

- Gerçek Next.js sayfası, Chromium, 390 × 844. İkinci hesap 360 × 800. Yalnız yerel adreslere izin verildi. PostgreSQL kuyruk, sayfa, belge ve çan kaydını tutuyordu. Yerel HTTP taklidi kimlik, önceden bağlı plan ve hizmet sınırını sağladı. Test, belgenin konuya bağlandığı son adımdan başladı. Öğrenci yüklemesi ve ücretli okuma bu tarayıcı deneyinde yok.
- İlk hesabın hazırlık ekranı bekleyen materyali okudu ve ilerletme isteğini başlattı. SQL işleminde son silme sonrasında, çana yazmadan önce hata üretildi. Geri alma ardından yerel Next süreci zorla durduruldu. Tarayıcı bağlantıyı kaybetti. PostgreSQL ve yeni sunucu süreci açıldığında bir bekleyen ve sıfır bildirim vardı.
- İkinci açılışta aynı öğrenci planı yeniden açtı. Son işlem kaydedildi, PostgreSQL yeniden başlatıldı ve sunucuya başarılı işlem yanıtı yerine bağlantı hatası verildi. İşçi bekleyen kaydı tekrar kontrol etti. Öğrenci isteği HTTP 200 döndü. Yeni profilde /bildirimler sayfasında tek bağlantı vardı. Tekrarlanan ilerletme isteği yeni konu veya sayfa aralığı eklemedi. Sayfa yenilendikten sonra da bağlantı sayısı birdi.
- Öğrenci “Aç”a dokundu. Bağlantı, gidilen URL ve görünen ana başlık denetlendi. Sonuç /deneme-sinavlari/10000000-0000-4000-8000-000000000003 ve “Fotosentez”. Veritabanında tek okundu kaydı vardı. Ekran görüntüsü alındığı anda üstteki rozet hâlâ 1 gösteriyordu. Görüntüdeki “4 saat önce” ifadesi, sessiz saat sınaması için sabitlenen örnek bildirim saatinden kaynaklanıyor. Teslim süresini ölçmüyor.
- İkinci hesap çanda hiçbir kayıt görmedi. İlk hesabın hazırlığını ilerletme isteği HTTP 404 döndü. İki profilde ek kredi işlemi yoktu. Örnek bakiye 100 kaldı. Bu deney yükleme rezervasyonu ölçümünden ayrıdır.
- Soğuk başlatma sırasında 5 saniyelik hazır olma kontrolü iki defa başarısız oldu. Son denemede kesinti ve yeni sunucunun açılışı iki ayrı tarayıcı oturumunda ölçüldü. Yeniden başlatma süresi veya kesintisiz canlı hizmet kabulü verilmedi.

## Tekrarlama ve sınırlar

```sh
npx vitest run tests/unit/ilk-materyal- --maxWorkers=1
CP_LOCAL_PG=1 npx vitest run tests/unit/ilk-materyal- --maxWorkers=1
```

İkinci komut PostgreSQL 17 araçlarını ve ayrı geçici küme kurabilen yetkisiz bir yerel kullanıcıyı gerektirir. Dış veritabanı adresi kullanmaz. Yerel 14 dosyada 148 test geçti. Bunların 5’i yerel PostgreSQL seçeneğiyle ayrıca tekrarlandı. İki tarayıcı adımı uygulamanın yerel derlemesinde çalıştı. Ekranlar görsel referans olarak atanmadı.

**Geçiş koşulu.** Eski işçiler ve bekleyen ilk hazırlıklar boşaltılmalı. K062 sınırı ve mevcut tekil bildirim dizini korunmalı. Şema önbelleği ve sunucu işlevi birlikte doğrulanmalı. Ek sütun ve işlem yoksa önceki sürümün ayrı yazımı devam eder ve kesinti güvencesi yoktur. Geçmişte kaybolmuş bildirimler tahminle doldurulmaz. Bu çalışmada SQL yalnız geçici test veritabanlarına uygulandı.

Uygulama içi kayıt ve aynı hazırlık planına yönlendirme ölçüldü. Dış push sağlayıcısının bildirimi kabul etmesi ve kapalı gerçek telefonun kilit ekranında göstermesi ayrı ayrı açık.
