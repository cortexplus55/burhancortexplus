# Sesli öğretmen için çevrimdışı kabul

## Ne değişti

Mevcut Aras (cedar), Bilge (marin) ve Duru (coral) korunur. Kullanıcının geçerli hesap seçimi eski cihaz tercihinden önce gelir. Eski, yalnız ses seçmiş hesap için mevcut ses tercihi korunur. Hesap kayıtları sıraya girer. Geç gelen bir okuma, yeni seçimi ezemez. Sunucudan gelen oturum sesi görüşmenin adını belirler. Hız aynı turun yeniden denemeleri boyunca korunur. Yeni seçim bir sonraki görüşme içindir.

Hem yazılı yanıt hem sesli ders aynı kısa öğretim kuralını kullanır. Genel bilgi, öğretim, yanlıştan dönüş ve duyulamayan söz ayrı ele alınır. Yalnız karşılaştırma veya kimlik isteğinde sunucu öğretmenin adını ve CortexPlus kimliğini söyler. Altyapı sorulduğunda yalnız istemcinin doğrulanabilen resmi uç noktasına dayanır. Genel model soruları ve karma sorudaki öğretim kısmı korunur. Sadece hakaret içeren sınırlı kalıplar ve tekrarlanan anlamsız istekler kısaca yönlendirilir. Güvenlik denetimi önce çalışır. Mevcut ödeme ve erişim kuralları korunur.

Yanlış öz tanıtım denetimi modeli eğitmez. Türkçe kalıplara dayanan bir sunucu denetimidir. Şüpheli ses parçaları yanıt sonuna kadar tutulabilir. Diğer cümleler ilk hazır olduklarında seslendirilir. Yazılı taslakta risk görülünce doğrulanan son metin beklenir. Öğrencinin kendi sözü değiştirilmez. Geçmiş, kart, döküm ve sesli okuma ayrıca denetlenir. Yeni bir ifade veya alıntıda yanlış eşleşme hâlâ mümkündür. Gerçek sağlayıcının talimatlara uyumu, tınısı ve doğruluğu çevrimdışı testle kanıtlanamaz.

Ders kaydı yalnız önceden yetkilendirilmiş yerel çalışma ortamında okunur. Tek eşleşen hazırlık, hazır düğüm, konu, kaynak belge ve sayfa, etkin deneme ve üretim kimliği kontrol edilir. Yazılı istekte ve sesli oturum açılışında aynı son adım okunur. Cevap anahtarı ve gelecek soru aktarılmaz. Serbest konuşmada hazırlık zorlanmaz. Açık bir görüşmede başka cihazda ilerleyen ders anlık eşitlenmez. Üretimde bu yerel kapı kapalıdır.

## Önceki durum

Aras, Bilge ve Duru için depodaki Türkçe ses örneklerinin ilk 3,4 saniyesi dinlendi. Aras kısa ve doğrudan, Bilge aralıklı, Duru benzetmeyle başlıyor. Bu örnekler önceden oluşturulmuştur. Yeni sentez kalitesi veya kesintisiz konuşmacı kimliği için kanıt değildir.

İki bağımsız karşılaştırmada aynı Duru kaydının ilk 1,8 saniyesi kullanıldı. Chromium içinde ilk PCM parçası Web Audio, sonraki tam WAV medya öğesi yolundan geçti. Web Audio paralel olarak, medya öğesi birim kazançlı MediaElementSource ile izlendi. Tamamen sıfır bloklar dışarıda bırakıldı. FFmpeg astats ve ebur128 ile aygıt karıştırıcısı öncesi ölçüm yapıldı. Örnek hizası ve baştaki/sondaki sessizlik küçük farklar yaratır. Bu ölçüm Android veya iOS çıkış düzeyi değildir.

| Tur | Giriş | Selam | İlk yanıt cümlesi | İkinci cümle |
|---|---|---|---|---|
| İlk ölçüm RMS dBFS | −25,25 | −25,44 | −25,32 | −25,45 |
| İlk ölçüm LUFS-I | −24,8 | −25,1 | −25,2 | −25,5 |
| İlk ölçüm tepe dBFS | −9,84 | −9,85 | −9,85 | −9,81 |
| Tekrar RMS dBFS | −25,25 | −25,44 | −25,38 | −25,61 |
| Tekrar LUFS-I | −24,8 | −25,1 | −25,1 | −25,5 |
| Tekrar tepe dBFS | −9,84 | −9,85 | −9,85 | −9,81 |

Burada ilk cümlenin kısılması tekrarlanmadı. Kazanç artırılmadı. İki farklı oynatıcıya geçişi azaltmak için sunucunun ürettiği tam 16 kHz tek kanallı PCM16 WAV da ilk 24 kHz PCM akışının çalıştığı Web Audio bağlamına gider. Kaynak örnek hızı korunur. Başlığı farklı olan sesler, farklı oynatma oranları veya uygun olmayan bağlamda mevcut medya öğesi yolu kalır. Sessiz başlangıç, yankı giderme, Bluetooth, WebView çıkışı ve işletim sisteminin konuşma/medya yönlendirmesi gerçek cihazda ayrıştırılmalıdır.

Yerel olarak ayrıca iki başarısız test üretildi. İlk ses baytından sonra model erişim hatasında yedek model parçayı ikinci kez başlattı. Son paket kaybolduğunda açık PCM kuyruğu kapanmadı. Düzeltmeden sonra aynı testler geçti. İlk bayttan önce yedek model aynı sesi, tonu ve hızı alır. Kısmi sesten sonra ikinci okuma başlatılmaz. Geçersiz ses başka karaktere düşmez. Eksik seste metin ve bildirim korunur. Bekleme sesi önbelleğinin anahtarı model, karaktere özgü ses, hız ve sabit bekleme metnini içerir. Genel sesli okuma önbelleğinde model, ses ve stil yer alır.

390 pikselde kararlı durumda halka ile metin arası 22 pikselken geçişte en kötü açıklık −114 piksel oldu. Yanıt dinleme ekranına dönünce kayboldu. Çözüm yalnız konuşma başında boyut geçişini kaldırır ve son yanıtı dinleme ekranında kaydırılabilir tutar. Hemen “Dinliyorum” gözlemi bu tarayıcıda tekrarlanmadı. Selam başlamadan dinleme durumunu ayrıca yazan satır kaldırıldı. Görsel değişiklikler ayrı aşamadadır.

## Yeniden çalıştırma

Node 24, mevcut bağımlılıklar, FFmpeg ve Chromium gerekir. Gerçek .env dosyaları veya hizmet anahtarları bulunmayan yalıtılmış kopyada cortex-plus dizininde çalıştırın. Betik 3177 ve 3178 üzerinde yalnız yerel sunucuları açar. Derleme için sentetik veritabanı ve yazı tipi yanıtları kullanılır. Şema sondası bu yüzden eksik cüzdan alanları bildirebilir.

```sh
node_modules/.bin/vitest run --maxWorkers=1 tests/unit/{voice-replay,ses-modeli-gecisi,sesli-*,canli-ses-*,voice-transcript,ogretmen-karakterleri,practice-server,chat-voice-mode,exam-voice-*,ogretmen-sesi-tts,teacher-tutor,chat-single-call}.*
NODE_OPTIONS=--max-old-space-size=5500 npm run typecheck
(
  node -e 'require("node:http").createServer((req,res)=>{res.writeHead(200,{"content-type":"application/json"});res.end("[]")}).listen(3177,"127.0.0.1")' &
  mock=$!
  temp=$(mktemp -d)
  trap 'kill "$mock"' EXIT
  echo 'module.exports=new Proxy({}, {get:()=> "@font-face { font-family: Local; font-style: normal; font-weight: 400; src: local(Arial); }"})' > "$temp/fonts.cjs"
  export CIRCLE_NODE_TOTAL=2 NEXT_TELEMETRY_DISABLED=1
  export NEXT_PUBLIC_SUPABASE_URL=http://127.0.0.1:3177
  export NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY=local-test-only SUPABASE_SECRET_KEY=local-test-only
  export NEXT_FONT_GOOGLE_MOCKED_RESPONSES="$temp/fonts.cjs"
  NODE_OPTIONS=--max-old-space-size=4800 node_modules/.bin/next build
)
node --conditions=react-server tests/local/student-route.mjs --voice
```

Varsayılan Playwright tarayıcısı kurulu değilse CHROMIUM_PATH ile yerel Chromium yolunu belirtin. Tarayıcı gerçek /ogretmen rotasını ve Konuş düğmesini kullanır. 360 pikselde izin reddi, sıfır oturum ve yazıya dönüş kontrol edilir. 390 pikselde yalnız depodaki Türkçe kayıt sentetik mikrofona verilir. Gerçek VAD, multipart ayrıştırıcı, runVoiceTurn ve oynatma kuyruğu kullanılır. Giriş, hesap, oturum, tahsilat, STT, dil modeli, TTS ve kayıt HTTP yanıtları sentetiktir. STT, denetlenecek karma soruyu döndürür. Çalınan sabit kayıt ile sentetik metnin anlam uyumu test edilmez.

Sanal saat her 15 saniyede bir söz denemesi üretir. Her öğretmen için 5 ve 15 dakika, toplam 240 deneme ve altı selam. Yankı, sessizlik, hakaret, kışkırtma, dersle karışık kaba söz, araya girme, düşük güven, kimlik, destek, yeniden deneme ve iptal senaryoları vardır. Çocuk müdahalesi metin senaryosudur. Yaş tanıma yapılmaz. Bu tekrarlar cihazın ısınmasını, gerçek paket kaybını veya 60 dakikalık gerçek sesi ölçmez.

## Düzeltme sonrası ölçüm

Erken ölçümde ikinci cümle ile ham kayıt arasında 1,0 LUFS fark görüldü. Sabit 1,8 saniyelik pencerede AudioWorklet ile de farklı örnek hızlarında 1,1 LUFS ölçüldü. Bu fark bütünüyle atlanan bloklara bağlanamaz. 48 kHz ortak analiz hızında ham kayıt −24,9 LUFS, sunucudaki süzgeçten geçmiş WAV −25,7 LUFS. Esas kontrol üç çıkışı kendi kodlanmış girişleriyle ve iki cümleyi doğrudan birbiriyle karşılaştırır. Eşik her biri için 1,0 değerinin kesin olarak altıdır. Ham kayıt ile ikinci çıkış arasındaki fark 1,0 LUFS olarak kalır.

| Web Audio çıkışı | RMS dBFS | LUFS-I | Tepe dBFS |
|---|---|---|---|
| Selam | −25,46 | −25,4 | −9,84 |
| İlk cümle | −25,46 | −25,4 | −9,84 |
| İkinci cümle | −25,68 | −25,9 | −9,89 |

İlk ve ikinci çıkış farkı 0,22 dB ve 0,5 LUFS. En düşük metin açıklığı 22 piksel. İzin reddinde oturum sayısı sıfır. Başarılı örnekte tek açılış, tek bağlantı ve tek kapanış görüldü. Bu değerler arayüz değişiminden önceki yerel düzeltmenin kaydıdır.

## Sonraki kabul

Gerçek öğrenci olmadan, ayrıca izinli bir ortamda üç öğretmeni aynı Türkçe metin ve gerçek sorularla Android WebView ve iPhone Safari/WKWebView üzerinde deneyin. Hoparlör, ahize ve Bluetooth rotasını, sessiz açılışı, mikrofon öncesi ve sonrası düzeyi ayrı kaydedin. Selam ve ilk iki cümleyi aynı ses ayarında ve kesintiden sonra ölçün. Yalnız izinli sentetik metinle kör dinleme yapın. Ses kimliği ve hız sabitken başka kişi duyuluyorsa kesinti anını belirleyin. İzin reddinde ve kesintiden sonra tahsilatı ayrı doğrulayın. Ham konuşmaları finansal izlemeye aktarmayın.
