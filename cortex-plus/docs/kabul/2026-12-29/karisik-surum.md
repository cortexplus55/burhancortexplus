# K066 ve K069 · İki sürümde kesinti

**Yayın engeli açık.** #941 (`ec01b49d3ef32181836ab13213ee64fe0a4c5391`) ve #942 ayrı uygulama süreçlerinde tek sentetik PostgreSQL 17 veritabanını kullandı. Sunucu yönlendirmesini test koşucusu yaptı. Kimlik, model, depolama bağlantısı ve mağaza bildirimi taklit edildi. Gerçek ödeme, fiziksel cihaz ve Vercel yönlendirmesi ayrıca doğrulanmalı.

## 30 Aralık · Eski sunucunun tahta kesintisini durdurma

#944, #941 ile aynı ücretli tahta yolunu kullanıyor. Aşağıdaki 29 Aralık ölçümü
koruma eklenmeden önceki davranışı kaydeder. Yeni koruma yalnız #942 dalında.

- Henüz uygulanmamış [kredi göçü](../../../supabase/migrations/20261228200000_credit_reservation_scope.sql)
  eski sunucunun tahta isteğini ilk kesintiden önce reddeder. Yeni sunucu yalnız
  `credit_reserve_board_v2` çağırır. Bu işlev yoksa eski yola dönmez.
- Hesap ve işlem numarası birlikte doğrulanır. Kayıp yanıtın tekrarı aynı
  rezervasyona gider. İade edilen kimlik yeniden ücretlendirilemez. Yeni bir tahta
  için öğrencinin tekrar seçim yapması gerekir.
- Fotoğraf çözümü kapanışta kaybolursa aynı sorunun erken 404 yanıtı yeni bir
  ücretli işlem başlatmaz. Öğrenci ücretsiz durum kontrolü yapabilir. İlk isteğin
  300 saniyelik çalışma süresi dolduktan sonra başlayan yeni sorgu da kayıt
  bulamazsa öğrenci yeni bir işlem seçebilir. Soru ve çözüm cihazda saklanmaz.
- [Eşzamanlı prova](../../../scripts/cuzdan-eszamanli.py) eski ve yeni yolları ayrı
  bağlantılardan dener. [SQL testi](../../../tests/unit/merkezi-kredi-sql.test.ts)
  iade ve geri dönüşte ikinci kesintiyi denetler.

**Geçiş sırası** Yeni tahta isteklerini durdur, eski sunucularda başlamış işleri
bitir ve önceki kesintileri teslim kayıtlarıyla uzlaştır. Kredi göçünden sonra
[doğrulama sorgusunu](../../../scripts/goc-sonrasi-dogrulama.sql) çalıştır.
Uyumlu sunucu devreye girene kadar eski istemciler tahta üretemez. Uygulama geri
alınırsa korumayı yerinde bırak. Bu göçün geri alma dosyası da tahta ücretini
kapalı tutar. Daha eski bir veritabanı kopyası bu güvenceyi taşımaz.
Bu kontrol mağaza fişlerini, ödeme bildirimlerini veya eski kesintileri çözmez.

## 29 Aralık · Tahta isteklerini iki yönde koruma

[0c3b6d65 kaydı](https://github.com/cortexplus55/burhancortexplus/commit/0c3b6d65dbd5f588116835e0065f2fb22b59d61f) korunuyor. İlk başarılı yanıt tarayıcıya ulaşmadan kesildi. #941’in gerçek tahta düğmesi iade olmadan iade mesajı gösterdi, ardından yeni kimlikle ikinci istek gönderdi. Sunucuların ikisi de o adayken 10 kredi ve iki kayıt oluştu.

[cad003cc](https://github.com/cortexplus55/burhancortexplus/commit/cad003cc3c1dfb800f0f0d61024a092ff7e14535) sonrasındaki deneme, aynı soru ve aynı sentetik öğrenciyle yapıldı. Uygulama sürümlerine ait gerçek BoardLauncher bileşenleri ile POST işleyicileri kullanıldı. Tarayıcı ağı, oturum, model, mağaza ve sonuç gösterimi taklit edildi. Ücret, rezervasyon ve teslim kayıtları yerel PostgreSQL’de ölçüldü.

| İstemci | İlk sunucu → sonraki | Ölçüm |
| --- | --- | --- |
| #941 | aday → aday | İki farklı kimlikle de 409. Üretim, yeni kesinti ve iade yok. Eski ekran yalnız genel hata gösterebilir. |
| Aday | #941 → aday | Ücret öncesi 400. Yenilemeden sonra salt kontrol 404. Kesinti yok. |
| Aday | aday → #941 → aday | İlk yanıt kayıp. Eski kontrol 400, sonraki kontrol 200. Aynı tahta ve toplam 5 kredi. |
| #941 | #941 → aday | Eski sunucuda 5 kredi kesildi. İkinci istek reddedildi. Eski kaydın güvenli eşleştirmesi yok. |
| #941 | #941 → #941 | İki kesinti ve 10 kredi. Bu yol kapatılmadan geçiş yapılamaz. |

Yeni istek `boardQuestion`, öğrenci kapsamı ve işlem kimliğini birlikte gönderir. #941 sunucusu zorunlu `question` alanını bulamayınca üretime başlamaz. Güncel sunucu kimliği oturumdan belirler. Hesap kapsamı yetki vermez. Kayıt araması öğrenciye, denemeye, hazırlığa ve özgün içeriğe bağlıdır. İki ayrı tarayıcı bağlamında aynı işlemi tekrar okumak ücretsiz kaldı. Aynı kimliği başka soruda veya hesapta kullanmak reddedildi. Yeni kimlikle gerçekten farklı iki soru birer kez ücretlendirildi.

## Geçişte denetlenecek yollar

**29 Aralık · 65838106 yalnız ana ekranı değiştirdi.** #941 ile aynı ücretli yazma yollarını içerir. İleri şema ve yeni yazıcı devreye girdikten sonra bu iki sürüm de doğrudan geri dönüş hedefi olamaz. Ana ekranın %100 yayını çift kesinti riskinin çözüldüğünü göstermez.

[Yayın denetimi](../../../scripts/release-acceptance.mjs) aynı SHA için aşağıdaki beş kanıtı ayrı ayrı arar. Her biri `CP_RELEASE_ACCEPTANCE` içinde yalnız gerçek doğrulama sonrasında `true` olabilir. Betik yönlendirme yapmaz ve canlı kayıtları okumaz.

| Alan | Gerekli kanıt |
| --- | --- |
| `legacyPaidWritesBlocked` | Eski oturumlar ücretli yazamıyor. Eski mağaza istemcisi güncellenmeden yeni satın alma başlatamıyor. |
| `singleWriterVerified` | İki istemcide de tahta, ödeme, geri yükleme, bildirim, zamanlanmış işler ve işçi tekrarları aynı uyumlu sunucuya gidiyor. Hedef yoksa ücretli işlem kapalı. |
| `legacyWritesDrained` | Eski süreçlerin başlamış ücretli işleri bitti ve kuyruktan eski yazıcıya iş dönmüyor. |
| `priorChargesReconciled` | Geçmişte kesinti ile teslim veya özgün fiş arasına giren yarım işlemler kayıt üzerinden uzlaştırıldı. |
| `compatibleRollbackVerified` | İleri şemayı ve tek teslim korumasını koruyan geri dönüş hedefinde kayıp yanıt ve çift bildirim denendi. |

1. Ücretli yeni işleri durdur, açık sekmeleri ve uygulamaları güncellemeye yönlendir. Eski uygulamadaki doğrudan mağaza SDK çağrısı için ayrı engel gerekir. Adayın tahta denetimi SDK’yı kapatamaz.
2. Tahta oluşturma ve salt kurtarma, ödeme başlatma ve durum denetimi, ödeme sağlayıcısı bildirimleri, mağaza bildirimleri, abonelik yenileme ve hazırlık işçileri uyumlu sunucuda kalmalı. Uyumlu hedef yoksa yeni ücretli yazım durmalı. Alınmış bildirimleri kaybetme veya işlenmeden kabul edilmiş gösterme.
3. Eski süreçleri boşalt. Kesintisi kesinleşmiş ancak ilişkili kaydı bulunamayan tahtayı veya eksik fişi elle uzlaştır. Önceki hareketi metin ve saate göre yeni siparişle birleştirme. Özgün kayıt doğrulanmadan kredi veya iade verme.
4. İleri şemayı koruyarak yalnız iki yönlü yazım korumasını ve mutabakatı geçen bir sunucuya dön. Yüzde dağılımını bu önlem yerine kullanma. Yönlendirmenin yerel taklidi gerçek barındırma yapılandırmasını kanıtlamaz.

## Önceki provayı nasıl tekrarlamalı

1. Aynı öğrencinin fotosentez PDF’sinin ilk sayfasını iki sunucuda karşılaştır. #941’in ikinci adımını adayda sürdür, üçüncü adımı kaydet. Geciken eski yazım 409 dönmeli. İleri şema korunurken #941 üçüncü adımı okuyup dördüncü adımı yazabilmeli. Diğer öğrenciye belge ve yanıt dönmemeli.
2. Tahtada rezervasyon, kayıt ve kesinleştirme yanıtlarından hemen önce ayrı ayrı süreci durdur. Sonuçlanmamış ve en az 10 dakika hareketsiz işlemi yalnız aynı öğrenci, aynı deneme, aynı özgün kesinti ve iki havuzun toplamı birebir doğrulanınca iade et. Yalnız bekleyen işler taranır. Kesinleşmiş işin fişi eksikse otomatik iade yapılmaz. [Yerel PostgreSQL deneyi](../../../tests/local/board-wallet-db.mjs) yeni, başka hesaba ait, tutarı bozuk ve kesinleşmiş örnekleri de denetler.
3. Ödeme ile özgün fişi tek işlemde yaz. Fişten sonra ve teslim yanıtından önce süreci durdur. Aynı bildirimi iki sürümde tekrarla. Tek dönem, tek kredi kaydı ve tek hak beklenir. Başka hesaba, başka ürüne, doğrulanamayan tutara veya eksik fişe hak yazılmaz. Veritabanındaki bedel doğrulaması gerçek mağaza ekstresini doğrulamaz.
4. Eski sürümün yalnız ödeme satırı bıraktığı örnekte sipariş kodundan fiş üretme. Kod noktalama işaretlerini kaybettiğinden iki farklı işlemi temsil edebilir. Aday ilk 24 saat inceleme kaydıyla sağlayıcıya yeniden deneme yanıtı verir. Özgün kayıt ulaşmadıkça sipariş uzmana kalır. Uzman gerçek sağlayıcıdan tam işlem, ortam, satıcı, ürün, hak sahibi, bedel ve iade geçmişini eşleştirmeden hak veya iade vermemeli.

## Önceki 0c3b6d65 provasında geçiş ve geri dönüş koşulları

- **İlk engel eski sunucu.** #941’in istemcisi istek kimliği gönderir ve aday bunu okur. #941 sunucusu yeni salt kurtarma isteğine 400 döner. Tahtayı tahsilattan sonra kaydeder ve mağaza siparişi ile fişi iki ayrı çağrıda oluşturur. İleri şema tek başına bu aralıkları kapatmaz. Eski istemci aynı dokunuşun kimliğini cihaz kapanışında korumayabilir.
- Ayrı onaylardan sonra önce eklemeli şema ve uyumlu sunucular gerekir. Eski süreçlerin yeni tahta ve ödeme yazımı alamadığı, başlamış isteklerin bittiği ve bekleyenlerin uzlaştırıldığı kanıtlanmalı. Eski istemciden yeniden ödeme başlatma riski sürdüğü sürece o istemci satın almaya açılmamalı. Mağaza bildirimleri, tahta oluşturma ve kurtarma, ödeme durumu ve zamanlanmış mutabakat tek uyumlu sunucu sürümüne gitmeli. İstemci yüzdesi bu güvenceyi sağlamaz. Bu ayrım yapılamıyorsa geçiş durur.
- İki cihaz, kesinti, eski istemci ve yeni sunucu, gecikmiş bildirim ve işçi tekrarları aynı adayda geçtikten ve ayrı yayın onayı alındıktan sonra 5 → 25 → 100 aşamaları değerlendirilebilir. Teslimi olmayan kesinti, çift kayıt, belirsiz fiş veya yeni kurtarma hatasında ilerleme durur.
- **Geri dönüş** yalnız aynı korumaları taşıyan doğrulanmış bir sunucuya yapılabilir. İleri şema ve kayıtlar korunur. #941’e tüm trafiği döndürmek veya bekleyen işler varken işlevleri geri almak güvenli kabul edilmez. Mevcut sürümde kaydı eksik kesinleşmiş tahsilat için geçmiş kayıtlar saklanarak ayrı inceleme gerekir.
