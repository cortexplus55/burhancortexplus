-- Bütünleşik akış: veri bağı denetimi (17 Aralık 2026). SALT OKUNUR. Tek bir hazırlığın (tek öğrenci, tek kaynak)
-- kaynaktan tekrara kadar bütün aşamalarında üretilen kayıtların aynı öğrenciye, aynı hazırlığa ve hazırlığın konularına
-- bağlı olup olmadığını sayar. Yalnız sayı döndürür: kimlik, ad, e-posta, soru ya da cevap metni döndürmez.
--
-- Hangi hazırlık: `SET cortex.prep = '<hazırlık kimliği>'` verilirse o; verilmezse en çok etkinliği bitirilmiş hazırlık.
-- Uçtan uca senaryodan sonra (docs/delivery/BUTUNLESIK-AKIS-DENETIMI.md → "Senaryo") o hazırlığın kimliğiyle çalıştırılır.
-- Okuma: `bagsiz` sütunu 0 olmalı (kayıt var ama öğrenciye, hazırlığa ya da konuya bağlanamıyor demektir).
BEGIN TRANSACTION READ ONLY;
WITH hedef AS (
  SELECT p.id, p.user_id, p.document_id
    FROM public.exam_preps p
   WHERE p.exam_type NOT IN ('deneme', 'hedef')
     AND (nullif(current_setting('cortex.prep', true), '') IS NULL OR p.id::text = current_setting('cortex.prep', true))
   ORDER BY (SELECT count(*) FROM public.exam_prep_node_attempts a WHERE a.exam_prep_id = p.id AND a.status = 'completed') DESC,
            p.created_at DESC
   LIMIT 1
),
konu AS (
  SELECT t.id, t.label, t.document_topic_node_id, t.source_refs
    FROM public.exam_prep_topics t JOIN hedef h ON t.exam_prep_id = h.id
),
konu_kimlik AS (
  SELECT id::text AS k FROM konu UNION SELECT document_topic_node_id::text FROM konu WHERE document_topic_node_id IS NOT NULL
),
konu_ad AS (SELECT lower(btrim(label)) AS ad FROM konu),
belge AS (
  SELECT d.id, d.user_id FROM public.documents d
   WHERE d.id IN (SELECT document_id FROM hedef WHERE document_id IS NOT NULL
                  UNION SELECT n.document_id FROM public.document_topic_nodes n WHERE n.id IN (SELECT document_topic_node_id FROM konu))
),
dugum AS (
  SELECT n.id, n.kind, n.status, n.session_meta->>'topicId' AS konu
    FROM public.exam_prep_nodes n JOIN hedef h ON n.exam_prep_id = h.id
),
deneme AS (
  SELECT a.id, a.node_id, a.user_id, a.status, a.score, a.total, a.created_at, d.kind
    FROM public.exam_prep_node_attempts a JOIN hedef h ON a.exam_prep_id = h.id LEFT JOIN dugum d ON d.id = a.node_id
),
satir(sira, asama, adet, bagsiz, aciklama) AS (
  SELECT 1, 'kaynak belge', (SELECT count(*) FROM belge),
         (SELECT count(*) FROM belge b, hedef h WHERE b.user_id <> h.user_id), 'belge başka öğrencinin'
  UNION ALL SELECT 2, 'okunmuş sayfa', (SELECT count(*) FROM public.document_pages p WHERE p.document_id IN (SELECT id FROM belge)), 0, ''
  UNION ALL SELECT 3, 'öğretmen analizi (sınav maddeleri)',
         (SELECT count(*) FROM public.document_teacher_analyses a WHERE a.document_id IN (SELECT id FROM belge)), 0, ''
  UNION ALL SELECT 4, 'konu', (SELECT count(*) FROM konu),
         (SELECT count(*) FROM konu WHERE document_topic_node_id IS NULL AND EXISTS (SELECT 1 FROM belge)), 'belgeli hazırlıkta belge konusuna bağlı olmayan konu'
  UNION ALL SELECT 5, 'yol adımı', (SELECT count(*) FROM dugum),
         (SELECT count(*) FROM dugum WHERE kind IN ('lesson', 'quiz', 'flashcards', 'true_false', 'podcast')
            AND konu IS NOT NULL AND konu NOT IN (SELECT k FROM konu_kimlik)), 'konu kimliği hazırlığın konularında yok'
  UNION ALL SELECT 6, 'ders', (SELECT count(*) FROM public.exam_prep_lessons l, hedef h WHERE l.exam_prep_id = h.id),
         (SELECT count(*) FROM public.exam_prep_lessons l, hedef h WHERE l.exam_prep_id = h.id
            AND l.topic_id IS NOT NULL AND l.topic_id::text NOT IN (SELECT k FROM konu_kimlik)), 'dersin konusu hazırlığın konularında yok'
  UNION ALL SELECT 7, 'podcast', (SELECT count(*) FROM public.exam_prep_podcasts p, hedef h WHERE p.exam_prep_id = h.id),
         (SELECT count(*) FROM public.exam_prep_podcasts p, hedef h WHERE p.exam_prep_id = h.id
            AND (p.user_id <> h.user_id OR lower(btrim(p.topic_label)) NOT IN (SELECT ad FROM konu_ad))), 'başka öğrenci ya da konu adı eşleşmiyor'
  UNION ALL SELECT 8, 'video', (SELECT count(*) FROM public.prep_videos v, hedef h WHERE v.exam_prep_id = h.id),
         (SELECT count(*) FROM public.prep_videos v, hedef h WHERE v.exam_prep_id = h.id
            AND (v.user_id <> h.user_id OR (v.topic_id IS NOT NULL AND v.topic_id::text NOT IN (SELECT k FROM konu_kimlik)))), 'başka öğrenci ya da konu yok'
  UNION ALL SELECT 9, 'bitirilen etkinlik', (SELECT count(*) FROM deneme WHERE status = 'completed'),
         (SELECT count(*) FROM deneme d, hedef h WHERE d.user_id <> h.user_id OR d.kind IS NULL), 'başka öğrenci ya da adımı olmayan kayıt'
  UNION ALL SELECT 10, '  ders bitirme', (SELECT count(*) FROM deneme WHERE status = 'completed' AND kind = 'lesson'), 0, ''
  UNION ALL SELECT 11, '  test bitirme', (SELECT count(*) FROM deneme WHERE status = 'completed' AND kind IN ('quiz', 'qa', 'true_false')), 0, ''
  UNION ALL SELECT 12, '  kart bitirme', (SELECT count(*) FROM deneme WHERE status = 'completed' AND kind IN ('flashcards', 'spaced')), 0, ''
  UNION ALL SELECT 13, 'cevap kanıtı', (SELECT count(*) FROM public.exam_prep_answer_evidence e, hedef h WHERE e.exam_prep_id = h.id),
         (SELECT count(*) FROM public.exam_prep_answer_evidence e, hedef h WHERE e.exam_prep_id = h.id
            AND (e.user_id <> h.user_id OR (e.attempt_id IS NOT NULL AND e.attempt_id NOT IN (SELECT id FROM deneme)))), 'başka öğrenci ya da bu hazırlığın kaydı değil'
  UNION ALL SELECT 14, '  yanlış cevap', (SELECT count(*) FROM public.exam_prep_answer_evidence e, hedef h WHERE e.exam_prep_id = h.id AND NOT e.correct), 0, ''
  UNION ALL SELECT 15, 'konu hâkimiyeti', (SELECT count(*) FROM public.exam_prep_topic_mastery m, hedef h WHERE m.exam_prep_id = h.id),
         (SELECT count(*) FROM public.exam_prep_answer_evidence e, hedef h WHERE e.exam_prep_id = h.id
            AND NOT EXISTS (SELECT 1 FROM public.exam_prep_topic_mastery m WHERE m.exam_prep_id = h.id AND m.user_id = h.user_id AND m.topic_key = e.topic_key)),
         'hâkimiyet satırı olmayan konuya yazılmış kanıt'
  UNION ALL SELECT 16, 'yanılgı (açık + çözülmüş)', (SELECT count(*) FROM public.exam_prep_misconceptions m, hedef h WHERE m.exam_prep_id = h.id),
         (SELECT count(*) FROM public.exam_prep_misconceptions m, hedef h WHERE m.exam_prep_id = h.id AND m.user_id <> h.user_id), 'başka öğrenci'
  UNION ALL SELECT 17, 'günü gelen tekrar sorusu', (SELECT count(*) FROM public.exam_prep_review_items r, hedef h WHERE r.exam_prep_id = h.id),
         (SELECT count(*) FROM public.exam_prep_review_items r, hedef h WHERE r.exam_prep_id = h.id
            AND (r.user_id <> h.user_id OR (r.attempt_id IS NOT NULL AND r.attempt_id NOT IN (SELECT id FROM deneme)))), 'başka öğrenci ya da bu hazırlığın kaydı değil'
  UNION ALL SELECT 18, 'tekrar cevabı', (SELECT count(*) FROM public.exam_prep_review_answers r, hedef h WHERE r.exam_prep_id = h.id), 0, ''
  UNION ALL SELECT 19, 'Yanlışlar Defteri (konu adıyla)',
         (SELECT count(*) FROM public.mistake_entries m, hedef h WHERE m.user_id = h.user_id AND lower(btrim(m.topic_label)) IN (SELECT ad FROM konu_ad)), 0,
         'defter satırı hazırlık kimliği taşımaz; yalnız konu adıyla eşlenir'
  UNION ALL SELECT 20, 'öğretmen sohbeti (bu hazırlıkta)', (SELECT count(*) FROM public.tutor_conversation_preps c, hedef h WHERE c.prep_id = h.id),
         (SELECT count(*) FROM public.tutor_conversation_preps c, hedef h WHERE c.prep_id = h.id AND c.user_id <> h.user_id), 'başka öğrenci'
  UNION ALL SELECT 21, 'öğrenme hafızası', (SELECT count(*) FROM public.student_learning_memory s, hedef h WHERE s.user_id = h.user_id), 0, ''
  UNION ALL SELECT 22, 'yeniden çözülen adım', (SELECT count(*) FROM (SELECT node_id FROM deneme WHERE status = 'completed' GROUP BY node_id HAVING count(*) > 1) x), 0, ''
  UNION ALL SELECT 23, 'çalışılan ayrı gün', (SELECT count(DISTINCT (created_at AT TIME ZONE 'Europe/Istanbul')::date) FROM deneme), 0, 'birden fazlaysa geçmiş oturumlar arasında korunmuş'
  UNION ALL SELECT 24, 'uyarlamayla eklenen adım', (SELECT count(*) FROM public.exam_prep_nodes n, hedef h WHERE n.exam_prep_id = h.id AND n.session_meta ? 'adaptive'), 0,
         'düşük sonuçtan sonra yola giren odaklı pratik'
)
SELECT sira, asama, adet, bagsiz, aciklama FROM satir ORDER BY sira;
ROLLBACK;
