# Model envanteri

Kodda ve ortamda kullanılan her OpenAI modeli, nerede kullanıldığı ve kapanış durumu. **Tek kaynak kodda:**
`cortex-plus/src/lib/ai/model-retirement.ts` (`RETIRED_MODELS`, `LIVE_MODELS`). Bu belge onun okunur hâlidir.

**Kural:** yeni bir model eklenince ya da OpenAI yeni bir kapanış ilan edince önce `model-retirement.ts`, sonra bu
tablo güncellenir. Kontrol yeri: https://developers.openai.com/api/docs/deprecations (son okuma 10 Aralık 2026).
Bekçi testi (`tests/unit/ses-modeli-gecisi.test.ts`) tablodaki her emekli modelin bu belgede adıyla geçmesini ister.

## Kullanımda olan modeller (10 Aralık 2026)

| Model | Kullanıldığı yer | Kapanış | Not |
|---|---|---|---|
| `gpt-6-luna` | Ders, test, podcast senaryosu, sohbet, notlama, konu haritası, görsel okuma (1. basamak), standart rol (`OPENAI_STANDARD_MODEL`), sesli öğretmenin web araması | İlan yok | Asıl model (`OPENAI_CONTENT_MODEL`) |
| `gpt-6.1-terra` | Güçlü rol (`OPENAI_ADVANCED_MODEL`): görsel okuma 2. basamak, uzun belge, harita yedeği, otomatik yedek model (`OPENAI_FAILOVER_MODEL`) | İlan yok | gpt-4.1'in yerine; 1M jeton $1/$5 (gpt-4.1 $2/$8). Düşünme düzeyi verilmezse "low" |
| `gpt-realtime-2.1-mini` | Bütün seslendirme (`OPENAI_TTS_MODEL`): sesli oku, podcast sesi, video anlatımı, sesli öğretmenin cümleleri; ayrıca canlı sesli öğretmenin dakika fiyat satırı | İlan yok | Yalnız Realtime (WebSocket). `src/lib/ai/realtime-speech.ts` |
| `gpt-realtime-2.1` | Seslendirme yedeği (`OPENAI_TTS_FALLBACK_MODEL`): yalnız asıl model "bulunamadı / kapatıldı" derse | İlan yok | Fiyat satırı yok (nadiren çalışır) |
| `gpt-transcribe` | Sesli öğretmen yazıya dökümü (`VOICE_STT_MODEL`), Sözlü Sınav yazıya dökümü (`OPENAI_STT_MODEL`) | İlan yok | Dosya ucunda çalışan tek yerine geçen; dil, ipucu ve kelime olasılıkları aynı |
| `gpt-image-2.6-flare` | Resimli video ders sahne resimleri (`OPENAI_IMAGE_MODEL`) | İlan yok | Yedek `gpt-image-2.6-sunburst` |
| `text-embedding-3-small` | Belge parçalarının gömmesi (RAG) | İlan yok | |

## Geçirilen (emekli) modeller

Ortamda (Vercel) bu adlardan biri yazılı kalsa da `env.ts` değeri yerine geçen modele çevirir; koda gömülü bir ad
kalırsa istek katmanı (`openai-client.ts` → `withLiveModel`) gövdedeki adı çevirir ve parametreleri uyarlar.
Yönetimde `/admin/sistem` → "Ses modeli" satırı ortamda kalmış emekli ayarları uyarı olarak gösterir.

| Model | Eski kullanım | Kapanış | Yerine geçen |
|---|---|---|---|
| `gpt-4o-mini-tts` | Bütün seslendirme | 6 Ocak 2027 | `gpt-realtime-2.1-mini` |
| `tts-1` | (kullanılmıyordu) | 6 Ocak 2027 | `gpt-realtime-2.1-mini` |
| `tts-1-hd` | (kullanılmıyordu) | 6 Ocak 2027 | `gpt-realtime-2.1-mini` |
| `gpt-4o-mini` | Standart rol (Vercel'de `OPENAI_STANDARD_MODEL=gpt-4o-mini` yazılı) | 14 Ocak 2027 | `gpt-6-luna` |
| `gpt-4.1-mini` | Harita yedeği, sesli öğretmen web araması, ücretsiz ders ayarı | 14 Ocak 2027 | `gpt-6-luna` |
| `gpt-4.1` | Güçlü rol (Vercel'de `OPENAI_ADVANCED_MODEL=gpt-4.1` yazılı), otomatik yedek model | 14 Ocak 2027 | `gpt-6.1-terra` |
| `gpt-4o` | Uyarlamalı motorun "gelişmiş" kademesi (etiket; gerçek model ortamdan) | 14 Ocak 2027 | `gpt-6.1-terra` |
| `gpt-4o-transcribe` | Sesli öğretmen yazıya dökümü | 26 Şubat 2027 | `gpt-transcribe` |
| `gpt-4o-mini-transcribe` | Sözlü Sınav yazıya dökümü, sesli öğretmen yedeği | 26 Şubat 2027 | `gpt-transcribe` |
| `whisper-1` | (kullanılmıyordu) | 26 Şubat 2027 | `gpt-transcribe` |
| `gpt-image-1.5` | Video sahne resmi | **1 Aralık 2026 (kapandı)** | `gpt-image-2.6-flare` |
| `gpt-image-1-mini` | Video resim merdiveni | **1 Aralık 2026 (kapandı)** | `gpt-image-2.6-flare` |
| `gpt-image-1` | (Ekim'de bırakılmıştı) | 23 Ekim 2026 (kapandı) | `gpt-image-2.6-flare` |
| `gpt-image-2` | Video resim merdiveni | 10 Şubat 2027 | `gpt-image-2.6-flare` |
| `gpt-realtime-mini` | (kullanılmıyordu) | 20 Ocak 2027 | `gpt-realtime-2.1-mini` |
| `gpt-realtime` | (kullanılmıyordu) | 20 Ocak 2027 | `gpt-realtime-2.1` |

## Ses modeli geçişinin bedeli (10 Aralık 2026 ölçümü)

Ölçüm: aynı 10 Türkçe cümle (formül, kök, kısaltma, kimya, Roma rakamı, soru, uzun cümle, övgü) üç öğretmen sesiyle
(Aras `cedar`, Bilge `marin`, Duru `coral`) ve iki podcast sesiyle (Ada, Kerem), eski ve yeni modelde: 50 çift, 0 hata.
Toplam harcama ~0,22 $.

| | gpt-4o-mini-tts (eski) | gpt-realtime-2.1-mini (yeni) |
|---|---|---|
| Ortanca süre (cümle tamamen hazır) | 1,50 sn | 1,58 sn |
| 900 karakter maliyeti | 0,015 $ (fiyat satırından tahmin) | 0,030 $ (gerçek jetonlardan) — **2,0 kat** |
| Dosya boyutu | mp3 | 16 kHz WAV, mp3'ün **1,76 katı** |
| Birebir okuma (modelin dökümü ↔ metin) | — | 50 cümlenin 49'u ≥ 0,95; en düşük 0,85 ("1 bölü 2" ↔ "bir bölü iki", gerçek hata değil; ölçü sonra rakamı okunuşa çevirecek şekilde düzeltildi) |

- **Kredi tarifesine dokunulmadı**: 900 karakter maliyeti 2 katına çıktı (iş emrindeki 1,5 kat eşiğinin üstünde);
  karar ürün sahibinde. Sesli oku yanıt başına 1 Kredi, podcast sesi podcast kredisine dahil.
- Ses 24 kHz geliyor (16 kHz istenince Realtime "integer below minimum value" ile reddediyor); sunucu 16 kHz WAV'a
  indirir (`resamplePcm16`, 6 sn'lik cümlede ~30 ms).
- Realtime bir sohbet modeli: ayar reddedilirse metni okumak yerine sohbet etmeye başlıyor (ölçüm sırasında görüldü).
  `speakWithRealtime` herhangi bir `error` olayında sesi kullanmaz; birebir okuma tutmazsa (`VERBATIM_MIN_SCORE` 0,8)
  bir kez daha okutulur.
- Podcast sesleri değişti: Ada `nova` → `shimmer`, Kerem `onyx` → `ash` (`nova` ve `onyx` Realtime ses listesinde
  yok). Ürün sahibi dinleyip başka bir ses seçebilir: `speech.ts` → `VOICE`.
- Video sahne resmi: gpt-image-2.6-flare 1024x1536 düşük kalite ölçülen 664 jeton ≈ 0,02 $ / resim (gpt-image-1.5
  0,013 $): **1,5 kat**. Kredi tarifesine dokunulmadı.
- Eski modelle seslendirilmiş ve ücreti ödenmiş bölümler depodaki mp3 dosyalarından ücretsiz çalmaya devam eder
  (`legacyAudioHash`); bir kısmı eksik bölüm baştan yeni modelle seslendirilir, eskiden ödenmiş satırların bedeli
  öğrenciye yansımaz (kullanım kodu `TTS_MIGRATION`).
