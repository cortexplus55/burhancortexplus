-- K010. Taslak. K062 eğitim kotası ve bildirim tekillik dizininden sonra.
-- Önce eski işçileri boşalt. Geçmişteki veya ek kaynak satırlarını ilk hazırlık sayma.
BEGIN;
ALTER TABLE public.exam_prep_pending_materials
  ADD COLUMN IF NOT EXISTS initial_batch boolean NOT NULL DEFAULT false;

-- Öğrenci vazgeçtiğinde veya dosya silindiğinde kalan işler yine işlenir.
-- Ancak eksilen ilk grup bir sonraki turda tam bir grup gibi görünmemeli.
CREATE OR REPLACE FUNCTION public.withdraw_initial_material()
RETURNS trigger LANGUAGE plpgsql SET search_path = '' AS $$
BEGIN
  UPDATE public.exam_prep_pending_materials SET initial_batch=false
    WHERE prep_id=OLD.prep_id AND user_id=OLD.user_id AND initial_batch;
  RETURN NULL;
END $$;
REVOKE ALL ON FUNCTION public.withdraw_initial_material() FROM PUBLIC, anon, authenticated;
CREATE OR REPLACE TRIGGER withdraw_initial_material
  AFTER DELETE ON public.exam_prep_pending_materials
  FOR EACH ROW WHEN (OLD.initial_batch) EXECUTE FUNCTION public.withdraw_initial_material();

-- Yalnız sunucu. Hazırlık kilidi farklı işçilerin aynı anda son belgeyi
-- kapatmasını da sıraya koyar. Bildirim hatasında silme geri alınır.
CREATE OR REPLACE FUNCTION public.finish_pending_materials(p_prep uuid, p_user uuid, p_documents uuid[])
RETURNS boolean LANGUAGE plpgsql SECURITY INVOKER SET search_path = '' AS $$
DECLARE
  sources uuid[];
  job record;
  first_done boolean := false;
BEGIN
  SELECT CASE WHEN cardinality(source_document_ids)>0 THEN source_document_ids ELSE ARRAY[document_id] END
    INTO sources FROM public.exam_preps WHERE id=p_prep AND user_id=p_user FOR UPDATE;
  IF NOT FOUND THEN RETURN false; END IF;

  FOR job IN SELECT document_id,initial_batch FROM public.exam_prep_pending_materials
    WHERE prep_id=p_prep AND user_id=p_user AND document_id=ANY(p_documents)
    ORDER BY document_id FOR UPDATE
  LOOP
    IF job.initial_batch THEN
      -- Küçük belgede asıl kaynak, büyük belgede kesintisiz kaynak sayfaları.
      -- Sadece okunmuş olması veya hazırlıkta başka bir konunun bulunması yetmez.
      IF NOT EXISTS (
        SELECT 1 FROM public.documents d
        WHERE d.id=job.document_id AND d.user_id=p_user AND d.deleted_at IS NULL
          AND d.status='completed' AND d.page_count>0 AND (
            (d.id=ANY(sources) AND EXISTS (
              SELECT 1 FROM public.exam_prep_topics t WHERE t.exam_prep_id=p_prep
                AND t.source_refs @> jsonb_build_array(jsonb_build_object('documentId',d.id))
            )) OR d.page_count=(
              SELECT count(DISTINCT page.page_number)
              FROM public.documents part JOIN public.document_pages page ON page.document_id=part.id
              WHERE part.part_of=d.id AND part.id=ANY(sources) AND part.user_id=p_user
                AND part.status='completed' AND part.deleted_at IS NULL
                AND page.page_number BETWEEN 1 AND d.page_count
                AND EXISTS (SELECT 1 FROM public.exam_prep_topics t WHERE t.exam_prep_id=p_prep
                  AND t.source_refs @> jsonb_build_array(jsonb_build_object('documentId',part.id)))
            )
          )
      ) THEN RAISE EXCEPTION 'pending_attachment_unconfirmed'; END IF;
      -- Aynı işlemdeki başarılı silme bir vazgeçme değildir.
      UPDATE public.exam_prep_pending_materials SET initial_batch=false
        WHERE prep_id=p_prep AND user_id=p_user AND document_id=job.document_id;
      first_done := true;
    END IF;
    DELETE FROM public.exam_prep_pending_materials
      WHERE prep_id=p_prep AND user_id=p_user AND document_id=job.document_id;
  END LOOP;

  IF first_done AND NOT EXISTS (SELECT FROM public.exam_prep_pending_materials
       WHERE prep_id=p_prep AND user_id=p_user AND initial_batch)
     AND NOT EXISTS (SELECT FROM public.user_notification_preferences
       WHERE user_id=p_user AND NOT in_app_notifications) THEN
    BEGIN
      INSERT INTO public.in_app_notifications(user_id,kind,title,body,action_url,dedupe_key)
      VALUES (p_user,'study_reminder','Çalışma planın hazır',
        'Kalan sayfaların işlendi. Planını açıp kaldığın yerden devam edebilirsin.',
        '/deneme-sinavlari/'||p_prep,'first_materials_ready:'||p_prep)
      ON CONFLICT (user_id,dedupe_key) WHERE dedupe_key IS NOT NULL DO NOTHING;
    EXCEPTION WHEN SQLSTATE 'P0620' THEN
      -- K062 sessiz saat ve günlük sınır kararı kesinti değildir.
      NULL;
    END;
  END IF;
  RETURN true;
END $$;
REVOKE ALL ON FUNCTION public.finish_pending_materials(uuid,uuid,uuid[]) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.finish_pending_materials(uuid,uuid,uuid[]) TO service_role;
COMMIT;
