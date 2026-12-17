# Bütünleşik ders akışı denetimi (17 Aralık 2026)

Soru: Cortex Plus ayrı ayrı çalışan araçlar mı, yoksa öğrencinin kaynağından başlayıp öğrenmesini ölçen ve eksiğini
tamamlayan tek bir öğrenme döngüsü mü? Bu belge kodu okuyarak ve canlıdaki gerçek bir hazırlığın kayıtlarını (yalnız
sayarak) ölçerek cevap verir. **Kod değiştirilmedi, canlıya yazılmadı.**

**Kısa cevap:** döngü var ve çalışıyor: kaynak → konu → ders → test → yanlış → hâkimiyet → uyarlanan yol → tekrar zinciri
aynı öğrenci, hazırlık ve konu kimliğine bağlı. Kritik (P0) kopukluk bulunmadı. Üç yerde bağ zayıf: sesli öğretmen
öğrencinin geçmişini görmüyor, Çalışma Stüdyosu'ndaki çalışma hazırlığın ölçümüne girmiyor, konu bazı tablolarda
kimlikle bazılarında adla bağlanıyor.

## 1. Özellikler: neyle beslenir, nereye yazar

Ortak anahtar tek bir "içerik kimliği" değil, üçlü: **öğrenci** (`user_id`) + **hazırlık** (`exam_prep_id`) + **konu**
(`exam_prep_topics.id`, belgeli hazırlıkta ayrıca `document_topic_node_id`; iki kimliği de tanıyan tek çözücü
`prep-topic-lookup.ts`).

| Özellik | Beslendiği kaynak | Yazdığı / okuduğu tablolar | Konuya bağ | Hata durumunda |
|---|---|---|---|---|
| Kaynak analizi | Yüklenen dosya (PDF, Word, sunu, fotoğraf, metin, bağlantı) | `documents`, `document_pages`, `document_chunks`, `document_embeddings`, `document_topic_nodes`, `document_teacher_analyses` | Konu haritası sayfaları konuya bağlar | Okunamayan sayfa atlanır ve söylenir; kredi iade |
| Ders | Konunun sayfaları (bölüme daraltılmış) + öğretmen analizinin "sınavda sorulur" maddeleri + notun kuralları | `exam_prep_lessons` (hazırlık, konu kimliği), `exam_prep_node_attempts.payload` | Kimlik | Parça düşer, ders yine yayımlanır; hiç çıkmazsa iade |
| Podcast | Konunun sayfaları + **konunun kayıtlı dersi** (`loadTopicLesson` → `lessonPodcastBrief`) | `exam_prep_podcasts` (hazırlık, öğrenci, konu **adı**) | Ad | Sorunlu satır çıkar, ikinci taslak; iade |
| Video | Konunun sayfaları + sınav maddeleri (dersi okumaz) | `prep_videos` (hazırlık, konu kimliği) | Kimlik | Kalıcı iş; düşerse iade |
| Kartlar | Konunun sayfaları + önceki etkinliklerin soruları (tekrar etmesin) + **ders içi yanlışlar** (açık yanılgılar) | deneme kaydı; `flashcard_reviews` (hazırlık, konu adı) | Kimlik (adım), ad (tekrar) | İkinci tur, eksik kadar yeniden |
| Test | Konunun sayfaları + **konunun dersi** (`lesson-quiz-context.ts`: dersin soruları ve terimleri) + önceki sorular | deneme kaydı | Kimlik | Kurtarma, ikinci geçiş; 2 sorunun altında test yok |
| Öğretmen sohbeti | Belge (anlam + kelime araması), **öğrenci dosyası**: açık yanlışlar, konu hâkimiyeti, öğrenme hafızası, öğretmen notları (`tutor/student-context.ts`) | `conversations`, `messages`, `tutor_conversation_preps`, `tutor_memory_notes` | Hazırlık kimliği | Denetimden geçmeyen cevap yeniden yazılır |
| Sesli öğretmen | Konuşma + hazırlığın **adı ve kalan gün** + konu başlıkları (yalnız yazım için) | Konuşma `messages`'a yazılır | Hazırlık kimliği (zayıf) | Tur 3 kez yeniden denenir |
| Yanlışlar Defteri | Test, doğru/yanlış, ders içi soru, deneme, dinleme kontrolü yanlışları | `mistake_entries` (öğrenci, kaynak, konu **adı**; hazırlık kimliği yok) | Ad | Yazım düşerse günlüğe |
| Performans | Her cevap | `exam_prep_answer_evidence`, `exam_prep_topic_mastery` (konu **anahtarı**), `exam_prep_misconceptions`, `student_learning_memory`; hazır müfredatta `item_responses`, `outcome_mastery` | Anahtar (addan) | Okuma düşerse "bilinmiyor" sayılır, iyimser yazılmaz |
| Kişisel plan | Sınav tarihi, günlük süre, konu sırası, aşinalık | `exam_prep_nodes`, `exam_preps.schedule_v2` | Kimlik | Yeniden planlama yeni iş yazmaz |
| Sıradaki adım | Yol sırası + **son sonuç** (`adaptive-path.ts`) | `exam_prep_nodes` (araya giren adım `session_meta.adaptive`) | Kimlik | Uyarlama düşerse yol aynen |
| Tekrar ve hatırlatma | Yanlışlar ve dersin sınav noktaları (1, 3, 7, 14 gün) | `exam_prep_review_items`, `exam_prep_review_answers`; akşam bildirimi günü gelen tekrarı sayar | Kimlik + ad | Kayıt düşerse 0 döner, etkinlik bitişi durmaz |
| Öğrenme geçmişi | Bütün deneme kayıtları | `exam_prep_node_attempts`, `user_activity_days`, `user_streaks` | Kimlik | Cevaplar cihazda da taslakta |

## 2. Doğrulanması istenen on soru

| | Soru | Cevap | Kanıt |
|---|---|---|---|
| A | Podcast işlenen dersten mi üretiliyor? | **Evet, ders varsa.** Yoldaki podcast konunun kayıtlı dersinin özetini ve aynı sayfaları alır; ders henüz yoksa yalnız sayfalardan yazılır. Çalışma Stüdyosu podcast'i hazırlığın dersini okumaz | `node/generation.ts` (`lessonContent: loadTopicLesson`), `node/podcast.ts` (`lessonText`) |
| B | Test dersle ve kaynakla tutarlı mı? | **Evet.** Konu testi dersin sorularını ve terimlerini görür, dersin sorusunu tekrar etmez; soru kaynağın sayısına ve anahtarına karşı kodla denetlenir | `lesson-quiz-context.ts`, `question-integrity.ts` |
| C | Kartlar testte yanlış yapılan kavramlarla bağlı mı? | **Kısmen.** Desteye **ders içi** sorularda kaçırılanlar eklenir. **Konu testinde** yanlış yapılan kavram karta dönmez; o yanlış tekrar listesine, Yanlışlar Defteri'ne ve odaklı pratiğe gider | `node/misconceptions.ts` (`loadLessonReviewCards`: yalnız `lesson_review`) |
| D | Öğretmen önceki yanlışları ve ilerlemeyi görüyor mu? | **Yazılı öğretmen evet** (açık yanlışlar yanlış cevabıyla, konu durumu, hata türleri). **Sesli öğretmen hayır.** Öğretmen dersin metnini okumaz; kaynağı ve ölçümü okur | `tutor/student-context.ts`; `tutor/realtime/persist.ts` (yalnız ad ve kalan gün) |
| E | Yanlış cevaplar performansa yazılıyor mu? | **Evet.** Canlı örnekte 150 cevap kanıtının 7'si yanlış; 7 yanılgı, 7 defter satırı, 15 tekrar sorusu | Bölüm 4 |
| F | Sıradaki adım gerçek performansla mı seçiliyor? | **Kısmen.** Yol sabit bir sıradır; sonuç onu değiştirir: %50 altı → konunun odaklı pratiği araya girer, %90 üstü → ek testler çıkar, deneme yanlışına telafi, final adımları en zayıf konuya yönelir. Kural tabanlı karar motoru (A7) yazıldı ama kapalı | `path-change.ts`, `adaptive-path.ts`, `prep-wide-target.ts`; `prep_decisions` (bayrak kapalı) |
| G | Geçmiş oturumlar arasında korunuyor mu? | **Evet.** Kayıtlar sunucuda; yarım etkinlik kaldığı sorudan açılır; cevap taslağı cihazda da durur | `node/actions/resume.ts`, `attempt-draft.ts` |
| H | Tablolar, şekiller, uyarılar, öğretmen notları korunuyor mu? | **Derste evet, ötekilerde kısmen.** Şekil okuma ve "Belgedeki Şema" kartı, notun işaretli satırları, kilit bilgi kapsamı ve kaynak sayı önceliği derste denetlenir. Sınav maddeleri bütün motorlara gider; şekil yalnız derste ve tahtada | `figure-pages.ts`, `note-emphasis.ts`, `lesson-key-facts.ts`, `exam-points.ts` |
| I | Kaynakta olmayan bilgi ve atlanan bilgi nasıl denetleniyor? | Yazım tek geçiş; ardından ikinci bir hızlı kontrol çağrısı (ders ve test) ve kod kapıları: anahtar tutarlılığı, soru bütünlüğü, kaynak ifadesi bekçisi, kapsam tamamlaması (omurga başlığı, kilit bilgi, formül), sohbette sayı ve alıntı denetimi. Kaynak dışı bilgi yalnız "Genel bilgi" etiketiyle | `lesson-sanity.ts`, `quiz-sanity.ts`, `answer-consistency.ts`, `lessonCoverageGaps`, `document-answer-verification.ts` |
| J | Mod değiştirince bağlam korunuyor mu? | **Hazırlığın içinde evet** (aynı konu kimliği; etkinlikler birbirinin sorusunu görür; test içi eğitmen aynı kaynağı okur). **Hazırlık ile Çalışma Stüdyosu arasında hayır**: Stüdyo'da çözülen test hazırlığın konu hâkimiyetine yazılmaz | `previous-items.ts`, `coach-sources.ts`; Stüdyo uçlarında hâkimiyet yazımı yok |

## 3. Uçtan uca senaryo (tek öğrenci, tek kaynak)

Elle yürütülür (test hesabıyla, gerçek model çağrılarıyla; ürün sahibinin onayı ve cihazı gerekir), ardından
`scripts/akis-baglanti-denetimi.sql` o hazırlığın kimliğiyle çalıştırılır. Betik salt okunurdur ve yalnız sayı döndürür.

| # | Adım | Beklenen veri | Betikteki satır |
|---|---|---|---|
| 1 | Biyoloji PDF'i yüklenir, hazırlık kurulur | Belge öğrencinin; sayfalar okunmuş; konular belge konularına bağlı | 1–5 |
| 2 | İlk ders açılır ve bitirilir | Ders satırı aynı hazırlık ve konuda; ders bitirme 1 | 6, 10 |
| 3 | Aynı konunun podcast'i dinlenir | Podcast aynı öğrenci ve konu adında | 7 |
| 4 | Kartlar çalışılır | Kart bitirme 1 | 12 |
| 5 | Konu testi çözülür, iki soru bilerek yanlış | Cevap kanıtı; yanlış 2; hâkimiyet satırı aynı konuda | 13–15 |
| 6 | Sonuç ekranı | Yanılgı 2; tekrar sorusu ≥ 2; defterde 2 satır | 16, 17, 19 |
| 7 | Öğretmene yanlış yapılan konu sorulur (hazırlık seçili) | Sohbet bu hazırlığa bağlı; cevap yanlışı anıyor (elle bakılır) | 20, 21 |
| 8 | Sonuç %50 altıysa yola odaklı pratik girer | Uyarlamayla eklenen adım 1 | 24 |
| 9 | Test yeniden çözülür | Yeniden çözülen adım 1; hâkimiyet düşmez | 22 |
| 10 | Uygulamadan çıkılır, ertesi gün dönülür | Kaldığı yer açılır; ayrı gün 2; günü gelen tekrar görünür | 23, 18 |

**Geçme ölçütü:** her satırda `bagsiz = 0` ve yukarıdaki sayılar beklenen değerde. Ekranların açılması tek başına
geçme sayılmaz.

## 4. Canlıdan ölçüm (17 Aralık 2026, salt okunur, yalnız sayım)

En çok etkinliği bitirilmiş gerçek hazırlıkta betiğin sonucu:

| Aşama | Adet | Bağsız |
|---|---|---|
| Kaynak belge / okunmuş sayfa / öğretmen analizi | 1 / 1 / 1 | 0 |
| Konu / yol adımı | 5 / 39 | 0 |
| Ders / podcast / video | 5 / 1 / 0 | 0 |
| Bitirilen etkinlik (ders 5, test 12, kart 6) | 26 | 0 |
| Cevap kanıtı (yanlış 7) | 150 | 0 |
| Konu hâkimiyeti satırı | 5 | 0 |
| Yanılgı / tekrar sorusu / tekrar cevabı | 7 / 15 / 0 | 0 |
| Yanlışlar Defteri (konu adıyla) | 7 | ölçülmez |
| Bu hazırlığa bağlı öğretmen sohbeti | 3 | 0 |
| Öğrenme hafızası | 1 | ölçülmez |
| Yeniden çözülen adım / çalışılan ayrı gün / uyarlamayla eklenen adım | 1 / 2 / 1 | ölçülmez |

Okuma: 26 etkinliğin her kaydı, 150 cevabın her kanıtı ve türeyen her kayıt aynı öğrenciye, aynı hazırlığa ve hazırlığın
konularına bağlı. Bu ölçüm **kimlik bağını** kanıtlar; içeriğin doğruluğunu ya da dersin kalitesini ölçmez. Senaryonun
7. ve 10. adımları (öğretmenin cevabı, günü gelen tekrarın cevaplanması) bu hazırlıkta denenmemiş (tekrar cevabı 0).

## 5. Eksikler

**P0 (akışı ya da veri bütünlüğünü bozan): bulunmadı.**

| Önem | Eksik | Etki |
|---|---|---|
| P1 | **Sesli öğretmen öğrenciyi tanımıyor**: yanlışları, zayıf konuyu, öğretmen notlarını görmüyor | Aynı öğretmen yazıda "geçen testte şunu karıştırmıştın" diyebiliyor, seste diyemiyor |
| P1 | **Çalışma Stüdyosu hazırlıktan kopuk**: Stüdyo'da (ya da sohbetten açılan Stüdyo kartıyla) çözülen test, kart, doğru/yanlış hazırlığın konu hâkimiyetine ve yoluna yazılmıyor | Öğrenci çalışıyor, "Hazırlık" yüzdesi ve sıradaki adım bunu görmüyor |
| P1 | **Karar motoru kapalı**: tek hazırlık puanı (A6) ve sıradaki adım kararı (A7) yazıldı, göçleri uygulanmadı, bayrakları kapalı | Sıradaki adım hâlâ "sabit yol + birkaç kural" |
| P2 | **Konu bazı tablolarda adla bağlı**: podcast, Yanlışlar Defteri, hâkimiyet anahtarı, kart tekrarı konu adını ya da addan türeyen anahtarı tutuyor; defter satırı hazırlık kimliği taşımıyor | Konu adı değişirse ya da iki hazırlıkta aynı ad varsa kayıtlar karışabilir; eşleştirme `topic-identity.ts`'e yaslanıyor |
| P2 | **Testteki yanlış karta dönmüyor** (yalnız ders içi yanlış dönüyor) | Kart destesi öğrencinin asıl zorlandığı soruları kaçırabiliyor |
| P2 | **Video dersi okumuyor** (aynı sayfalardan ayrıca yazılıyor) | Video ile dersin vurgusu ayrışabilir |
| P2 | **Öğretmen dersin metnini görmüyor** (kaynağı ve ölçümü görüyor) | "Derste şöyle anlatmıştık" bağlamı yok |
| P3 | Şekiller yalnız derste ve tahtada; podcast, kart ve test şekli bilmiyor | Şekle dayalı bilgi öbür modlarda eksik kalabilir |
| P3 | Günü gelen tekrarın cevabı konu hâkimiyetine yazılmıyor (bilinçli v1 kararı) | Tekrarla düzelen konu ölçümde geç görünür |

## 6. Uygulama planı (öneri; hiçbiri yapılmadı, motor baştan yazılmaz)

| Sıra | PR | Kapsam | Bağımlılık | Kabul ölçütü |
|---|---|---|---|---|
| 1 | Bekleyen göçler + A6 ve A7'yi gölge modda aç | Göç 10 ve 11; `prep_engine_state`, sonra `prep_engine_decide` (yalnız kayıt tutar, ekranı değiştirmez) | Geri yükleme provası, "uygula" onayı | Bir hafta gölge raporu: yeni puan ile ekrandaki yüzde farkı ve karar ile bugünkü yolun uyuşması |
| 2 | Sesli öğretmene öğrenci bağlamı | Yazılı öğretmenin bağlam bloğunun (`buildTutorStudentContext`) kısa hâli sesli yönergeye; en çok 3 satır; kapalı bayrak | Yok | Birim testi: yönergede açık yanlış ve zayıf konu satırı; bayrak kapalıyken yönerge bayt bayt aynı |
| 3 | Stüdyo sonucu hazırlığa | Stüdyo, bir hazırlığın konusuyla açıldıysa (sohbet kartı ya da "Ne hakkında olsun?" akışı) cevap kanıtını o konuya yaz; yol adımı tamamlanmaz; kapalı bayrak | Yok | Bölüm 3 betiğinde Stüdyo testi sonrası kanıt satırı artar, `bagsiz = 0` |
| 4 | Testteki yanlış karta | `loadLessonReviewCards` konu testi ve doğru/yanlış yanılgılarını da alsın (açık olanlar, en çok 4) | Yok | Birim testi: testte kaçırılan kavram bir sonraki destede |
| 5 | Konu kimliği birliği | Yeni yazımlarda podcast, defter ve kart tekrarı satırına konu kimliği (yalnız ekleyen göç; eski satırlar adla okunmaya devam) | Göç onayı | Betikte ada dayalı eşleşme yerine kimlikle; eski kayıt kaybı yok |
| 6 | Video ve öğretmen dersi okusun | Videoya `lessonPodcastBrief`; öğretmenin hazırlık bağlamına son dersin başlıkları | Yok | İstemde ders özeti; kaynak kuralları değişmez |

Her biri kapalı bayrakla, ayrı PR'da, ölçümle açılır. 1. madde olmadan 3 ve 5'in yazacağı yer eski tablolardır; sıra bu
yüzden böyle.

## Kabul ölçütleri (bu denetim için)

- [x] 14 özelliğin kaynağı, tabloları, konuya bağı ve hata davranışı koddan okundu.
- [x] A–J sorularının her biri dosya adıyla cevaplandı.
- [x] Uçtan uca senaryo ve onu ölçen salt okunur betik yazıldı; betik sentetik ve canlı veritabanında çalıştırıldı.
- [x] Canlıdaki gerçek bir hazırlıkta bütün aşamalarda bağsız kayıt 0.
- [ ] Senaryonun baştan sona elle yürütülmesi (model çağrısı ve cihaz gerektirir; ürün sahibinde).

## 7. Üç iş paketi (ayrı PR'lar; yeni motor yazılmaz, hiçbiri başlamadı)

### Paket 1: Sesli öğretmen öğrenciyi tanısın
- **Sorun:** sesli öğretmen yalnız hazırlığın adını ve kalan günü biliyor; yazılı öğretmenin gördüğü açık yanlışları,
  zayıf konuyu ve öğretmen notlarını görmüyor.
- **Kapsam:** `buildTutorStudentContext`'in çıktısından en çok üç satır (en zayıf konu, en son açık yanlış, bir öğretmen
  notu) sesli yönergenin sonuna. Yeni tablo, yeni sorgu türü ve göç yok. Konu serbestliği kuralı (`TOPIC_FREEDOM_RULE`)
  aynen: satırlar arka plan bilgisidir, öğrenci sormadıkça konu açılmaz.
- **Bayrak:** `voice_student_context`, kapalı.
- **Risk:** yönerge uzarsa ilk ses gecikir; ölçülerek açılır.
- **Kabul:** bayrak kapalıyken yönerge bayt bayt aynı; açıkken üç satır var; ilk ses ortancası en çok 150 ms artar.
- **Bağımlılık:** yok.

### Paket 2: Çalışma Stüdyosu ölçümü hazırlığa yazılsın
- **Sorun:** Stüdyo'da çözülen test, doğru/yanlış ve kart, hazırlığın konusundan açılmış olsa da konu hâkimiyetine yazılmıyor.
- **Kapsam:** yalnız hazırlık ve konu kimliğiyle açılan Stüdyo oturumu ("Ne hakkında olsun?" akışı ve sohbetteki üretim
  kartı kimliği zaten taşıyor). Sonuç `exam_prep_answer_evidence`'a kaynak türü `studio` ile yazılır; hâkimiyet aynı
  işlevden hesaplanır. Yol adımı tamamlanmaz, yol uyarlanmaz, yıldız kuralı değişmez. Serbest konuyla açılan Stüdyo
  oturumu bugünkü gibi kalır.
- **Bayrak:** `studio_prep_evidence`, kapalı.
- **Risk:** aynı sorunun iki kez sayılması; tekillik anahtarı deneme kimliği olmalı. Kaynak türü kısıtı varsa yalnız
  ekleyen göç gerekir.
- **Kabul:** `akis-baglanti-denetimi.sql`'de Stüdyo testinden sonra kanıt artar, bağsız 0; serbest Stüdyo oturumu hiçbir
  hazırlığa yazmaz.
- **Bağımlılık:** yok (göç gerekirse onay).

### Paket 3: Karar motorunu gölgede çalıştır
- **Sorun:** tek hazırlık puanı (A6) ve sıradaki adım kararı (A7) yazıldı ama göçleri uygulanmadı, bayrakları kapalı.
- **Kapsam:** yeni kod yok. Göç 10 ve 11 uygulanır; `prep_engine_state`, bir hafta sonra `prep_engine_decide` açılır.
  İkisi de gölge moddadır: kayıt tutar, ekranı ve yolu değiştirmez. Günlük turdaki iki gölge raporu izlenir.
- **Risk:** göç 11 yol ekleme işlevini bayraksız değiştirir (provada sınandı, geri alma hazır).
- **Kabul:** bir hafta boyunca yeni puan ile ekrandaki yüzde arasındaki fark ve kararın bugünkü yolla uyuşma oranı
  raporlanır; ekranda hiçbir değişiklik yok. Kararın ekranı yönetmesi ayrı PR ve ayrı onay.
- **Bağımlılık:** geri yükleme provası, "uygula" onayı, iki bayrak onayı.
