# Dil pratiğinde yardım, düzeltme ve konuşma hızı

[Önceki sürüm](https://github.com/cortexplus55/burhancortexplus/commit/981c883aae394b7a2fe451759bf720a58abfde93) · [Taslak 942](https://github.com/cortexplus55/burhancortexplus/pull/942) · 31 Aralık

K055 C ve K056 C için ana planın 77. sayfası, 7.2 A ve 7.3 A için 30–31. sayfalar esas alındı. Dört ölçüt kısmi. Gerçek mikrofon, konuşma tanıma, ses niteliği ve cihaz deneyimi açık.

## Öğrencinin gördüğü fark

Aynı 360 × 800 CSS pikselde, özgün ders görüşmesi bileşeninin maskesiz Chromium görüntüleri. “Let’s continue.” sabit test yanıtıdır. Bu metin, örneğin yerel öğretim yolunu geçip model katmanına ulaştığını gösterir. Gerçek bir modelin ne söyleyeceği ölçülmedi.

| İşlem | Önce | Aday |
|---|---|---|
| Dosyasız hazırlıkta havalimanı rolü | [Boş belge listesiyle karma kaynak](ders-once.png) | [Pasaport ve bilet sorusu](ders-aday.png) |
| Genel bağlamda bir ipucundan sonra düzeltmeleri ertele ve ikinci ipucunu iste | [Sıra başa döndü](ipucu-once.png) | [Cümle başlangıcı](ipucu-aday.png) |
| Aynı diyalogda “I’m boring, sıkıldım demek istedim” ve “I has a ticket” ardından kapat | [Yalnız küçük hata](ozet-once.png) | [İki doğrulanmış ifade](ozet-aday.png) |

Önceki sürümde dosyasız hazırlıktaki dokuz tur da model taklidine düşüyordu. Düzeltmeden sonra aynı dokuz tur hem genel hem dosyasız karma bağlamda yerel öğretim örnekleriyle tamamlandı. Kaynak seçiliyse, belgeye erişilemiyorsa, yalnız kaynaktan anlatım seçiliyse veya öğrenci bir satır işaretlediyse bu yol belge denetiminin yerini almıyor.

- **K055 ve 7.2.** Dersin öğretmeni sabit olduğunda genel ses ayarları açılmıyordu. Pratik şeridinde [mevcut hız seçenekleri](hiz-390.png) kullanılabiliyor. Havalimanında pasaport ve bilet, ardından “Here are my…” ve tam örnek geldi. Örneği tekrarlayan öğrenciye bağımsız puan verilmedi. Bilge bagajı sordu. Restoranda [“Could I have soup, please?”](restoran-430.png) kabul edilip içecek soruldu. Üçüncü yardımda örnekler 0,9 ve 1 hızında seslendirmeye gönderildi. Bu iki örnek dışındaki serbest öğretim sağlayıcıya bağlı.
- **K056 ve 7.3.** “I’m boring” tek başına bir hata sayılmadı. Sıkılmayı mı, sıkıcı olmayı mı kastettiği soruldu. Öğrenci sıkıldığını doğruladığında “I’m bored” örneği seçilen anda sunuldu. “Sıkıcıyım” cevabı, doğru alternatifler ve kesilen yanıt özete girmedi. Tek bir oturumdan [kapanış örneği](ozet-200.png) kaydedildi. “Ticket” sözcüğünün iki hızı yalnız öğrencinin açık tekrar bildiriminden geldi. Bir telaffuz teşhisi üretilmedi.
- **Geçmiş.** Önce, 24 satır sınırını aşan konuşmada iki eski düzeltme de kayboldu. Son 8 satır ile seçimler korunuyor. Kalan yere yakın tarihli, doğrulanmış söz ve eksiksiz yanıt çiftleri bağlamlarıyla alınıyor. 17 ek konuşma çiftinden sonra iki hata kaldı, yeni pratik bunları devralmadı. Sınırsız veya cihazlar arası bir hata arşivi yok.
- **Belirsizlik.** Sözcük seçilebiliyorsa “boring” onay bekliyor. Onay paneli olmayan akışın yerel taklidinde aynı belirsiz söz önce modele gidiyordu. Şimdi öğrenciye tekrar soruluyor. Doğrulanmış konuşma olmayan durumda başarı ya da başarısızlık puanı verilmiyor.

## Nasıl denendi

- Yalıtılmış Next.js ders sayfasında iki yapay öğrenci ile Öğretmenle konuş ve Konuşmaya başla kullanıldı. Gerçek PracticeSteps, RealtimeVoiceBar, konuşma paneli, yerel kartlar ve runVoiceTurn çalıştı. Kimlik, ders girdisi, bağlantı, mikrofon, ses dökümü, öğretmen servisi, seslendirme ve yetkilendirme taklit edildi. Yerel Flite ile oluşturulmuş 16 kHz “I am bored” ses dosyası yalnız taşıma örneğiydi. Tanıma fonksiyonu kontrollü metin döndürdü. Öğrenci verisi veya gerçek sağlayıcı kullanılmadı.
- 360, 390 ve 430 piksel genişlik, açık ve koyu sistem teması, %100 ve %200 kök yazı boyutunda 12 akış. Onaylı görüşme paneli iki temada da koyu. Her akışta 21 yerel tur, 44 piksel hız seçimi, sayfada yatay taşma denetimi, önce havalimanı sonra restoran ve serbest konuşma. İki kelimenin kesilmiş yanıtı kaydedilmedi. Kesin yanıt ve tekrarı yalnız birer “cloud” ile “rain” kartı bıraktı. Yenileme ve hesap değişiminde yalnız sahibi kartlara erişti. /flashcardlar yolunda yalnız gerçek PracticeVocabulary bölümü sınandı. Kartları tekrar açmada üretim veya ücret isteği yoktu. Saklama izni reddedildiğinde bileşen kayıt başarısızlığını gösterdi.
- [Gerçek mikrofon denetleyicisinin yerel testi](../../../tests/unit/sesli-ogretmen-pro-kalite.test.tsx) sentetik ses kareleri kullanır. Düğme bırakılmadan istek çıkmadı. Ağ hatasından sonra aynı içerik, geçmiş ve 1,15 hızıyla tek oturumda devam edildi. [Etkin dakika testi](../../../tests/unit/bilge-active-clock.test.tsx) uygulamadaki oturum sayacı ve bellek içi taklit defter kullandı. İlk etkin turda 60 krediden 45 kaldı. 120 saniye düşünme, hız değiştirme ve iki kartı tekrar işleme sonrasında yine 45 kredi, tek kesinti vardı. Sağlayıcı maliyeti ve gerçek bakiye ölçülmedi.
- [Rol ve düzeltme](../../../tests/unit/language-practice-voice.test.ts) ile [kelime ve izinler](../../../tests/unit/practice-definitions.test.tsx) dahil 17 dosyada 270 yerel test geçti. Değişen dosyalar ESLint ve TypeScript denetiminden geçti. Görsel referanslar ve eşikler değişmedi.

## Kaynaklar ve sınır

Cambridge English Grammar Today kaynaklarında [bored ile boring](https://dictionary.cambridge.org/us/grammar/british-grammar/bored-or-boring) ayrımı ve [have kullanımı](https://dictionary.cambridge.org/grammar/british-grammar/have) kontrol edildi. Cambridge sözlüğünde [cloud](https://dictionary.cambridge.org/dictionary/english-turkish/cloud) ve [rain](https://dictionary.cambridge.org/dictionary/english-turkish/rain) adlarının Türkçe karşılıkları doğrulandı. Tüm sözlüğün ve tüm dillerin bağımsız denetimi açık.

Önceki iOS canlı adres açılışı ve eski podcast tahsilatının teslimle eşleşmemesi yayını durduran koşullar olarak kaldı.
