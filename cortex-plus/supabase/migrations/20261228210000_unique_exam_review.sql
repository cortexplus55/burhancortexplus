-- K030. İki cihaz aynı anda "Planıma ekle" dediğinde yalnız bir açık tekrar olsun.
-- Anahtarsız eski pratiklere ve tamamlanmış sorulara dokunmaz. Çakışmada RPC'nin
-- sıra güncellemesi de aynı işlemle geri alınır. Yalnız onaylı geçişte uygulanır.
CREATE UNIQUE INDEX IF NOT EXISTS exam_nodes_open_mock_review_key
ON public.exam_prep_nodes (
  exam_prep_id,
  ((session_meta -> 'mockReview') ->> 'examId'),
  ((session_meta -> 'mockReview') ->> 'firstQuestionId')
)
WHERE kind = 'focused' AND status <> 'done'
  AND session_meta ->> 'adaptiveReason' = 'mock'
  AND (session_meta -> 'mockReview') ->> 'examId' IS NOT NULL
  AND (session_meta -> 'mockReview') ->> 'firstQuestionId' IS NOT NULL;
