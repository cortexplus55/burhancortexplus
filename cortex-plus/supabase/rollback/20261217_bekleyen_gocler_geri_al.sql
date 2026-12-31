-- Bekleyen göçlerin geri alma bölümleri (17 Aralık 2026). GÖÇ DEĞİL. Yalnız gerekirse, SQL ekranında, yalnız ilgili
-- bölüm kopyalanarak ve yalnız Burhan'ın onayıyla çalıştırılır. Bütün dosyayı çalıştırmayı aşağıdaki satır durdurur.
-- Her bölümden ÖNCE ilgili özellik bayrağı kapatılır (bayrak açıkken tablo silinirse kod hata günlüğü yazar).
-- V2 erişim kuralları için ayrı dosya: 20261217_v2_rls_geri_al.sql.
-- Sıra: son uygulanandan ilke doğru (sürüm tarihine göre). Bağımlılıklar ilgili bölümde belirtilir.
DO $$ BEGIN RAISE EXCEPTION 'Bu dosya bütün olarak çalıştırılmaz; yalnız ilgili bölümü kopyalayın.'; END $$;

-- ── 20261231084000_private_duel_workspace
-- Yalnız uyumlu uygulama sürümüne dönün. Özel grup yazımlarını boşaltın.
-- Tabloyu, geri çekilen izin sürümlerini ve göç kaydını koruyun. Eski izni
-- yedekten açmayın. 67. kontrol ve iki üye ile dış hesap provası zorunlu.
DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_class c
      WHERE c.oid=to_regclass('public.duel_group_work') AND c.relrowsecurity
        AND NOT EXISTS (SELECT 1 FROM pg_policy WHERE polrelid=c.oid)
        AND NOT has_any_column_privilege('anon',c.oid,'SELECT,INSERT,UPDATE,REFERENCES')
        AND NOT has_any_column_privilege('authenticated',c.oid,'SELECT,INSERT,UPDATE,REFERENCES')
        AND NOT has_table_privilege('anon',c.oid,'DELETE,TRUNCATE,TRIGGER')
        AND NOT has_table_privilege('authenticated',c.oid,'DELETE,TRUNCATE,TRIGGER')
        AND has_table_privilege('service_role',c.oid,'SELECT')
        AND has_table_privilege('service_role',c.oid,'INSERT')
        AND has_table_privilege('service_role',c.oid,'UPDATE')) THEN
    RAISE EXCEPTION 'Özel çalışma grubu erişim koruması eksik. Geri dönüşü durdurun.';
  END IF;
END $$;

-- ── 20261231034000_voice_device_consent
-- Yalnız oturum iznini bilen sürüme dönün. Eski hesap iznini geri yüklemeyin.
-- Silinen geçmişi, izinleri veya kapanmış oturumları yedekten canlandırmayın.
-- 66. kontrol ve iki oturumla okuma/silme provası geçmeden ilerlemeyin.
DO $$ BEGIN
  IF to_regprocedure('public.voice_history_policy(uuid,uuid,text,uuid,jsonb)') IS NULL
     OR to_regprocedure('public.lesson_session_active()') IS NULL THEN
    RAISE EXCEPTION 'Ders gizliliği koruması eksik. Geri dönüşü durdurun.';
  END IF;
END $$;

-- ── 20261231021000_exam_first_start
-- Yalnız uygulamayı uyumlu yazıcıya döndürün. Göç kaydını, iki korumayı
-- ve devralınmış taslakları tutun. #945 hatalı kayda başarı döndürebilir.
-- Eski yazıcı trafiği sıfır olmalı. Salt okunur doğrulamada 65. adım ve
-- bu ön kontrol geçmeden sınav yazımını açmayın. 21. bölümle birleştirmeyin.
DO $$ BEGIN
  IF (SELECT count(*) FROM pg_trigger WHERE NOT tgisinternal AND tgenabled IN ('O','A')
       AND ((tgname='check_first_exam_start' AND tgrelid=to_regclass('public.practice_exams')
             AND tgfoid=to_regprocedure('public.guard_first_exam_start()'))
         OR (tgname='protect_exam_handoff' AND tgrelid=to_regclass('public.practice_exam_attempts')
             AND tgfoid=to_regprocedure('public.guard_legacy_exam_write()')))) <> 2 THEN
    RAISE EXCEPTION 'Sınav koruması eksik. Geri dönüşü durdurun.';
  END IF;
END $$;

-- ── 20261230183100_prep_podcast_position
-- Uygulama geri dönerse konumları koru. Yalnız boş provada
-- supabase/rollback/20261230183100_prep_podcast_position.sql uygulanır.
-- ── 20261230172000_study_position
-- Uygulama geri dönerken iki isteğe bağlı sütunu da koruyun. Boş prova kopyasında
-- supabase/rollback/20261230172000_study_position.sql çalışır. Öğrencinin açıkça
-- kaydettiği bir konum veya silme sürümü varsa işlem veri kaybını önlemek için durur.

-- ── 20261230121000_podcast_legacy_writer
-- Arayüz geri dönüşünde 62. koruma yerinde kalır. Eski yazıcıyı açmayın.
-- Yalnız yazıcısız prova kopyasında supabase/rollback/20261230121000_podcast_legacy_writer.sql kullanılır.

-- ── 20261230073000_podcast_closed_request
-- Önce tüm Stüdyo podcast yazımlarını durdurun ve geciken istekleri tüketin.
-- Uygulamayı geri alırken korumayı tutun. Tetikleyiciyi de kaldırmak zorunluysa
-- yalnız supabase/rollback/20261230073000_podcast_closed_request.sql dosyasını kullanın.
-- 61. kontrol yeniden geçmeden yazımları açmayın.

-- ── 20261230021500_board_retry_guard
-- Önce yeni tahta üretimini durdurun. Bu bölüm yalnız yeni ayırma işlevini kapatır.
-- Eski sürümlerin ikinci kesinti yapmasını önleyen denetimi ve geçmiş kayıtları koruyun.
-- Yeniden açmak için uyumlu sürümü yükleyip bu göçün yetki adımını ve doğrulamayı çalıştırın.
-- Hesap kapsamı geri alınmışsa o bölüm işlevi zaten kapatır. #945'e dönmek için
-- 20261230021500_board_retry_guard göçünü tekrar uygulayın ve 60. kontrolü sınayın.
DO $rollback_board$ BEGIN
  IF to_regprocedure('public.credit_reserve_board_v2(uuid,integer,text)') IS NOT NULL THEN
    REVOKE EXECUTE ON FUNCTION public.credit_reserve_board_v2(uuid, integer, text) FROM service_role;
  END IF;
END $rollback_board$;

-- ── 20261229103500_realtime_fallback_prices
-- Önceki uygulama da bu satırları okuyabilir. Gider geçmişi eksilmesin diye
-- fiyatları koru. Prova yalnız kendi eklediği ve bedeli değişmeyen satırları kaldırır.

-- ── 20261229094100_store_pending_amount
-- Uygulama geri alınırken tutar denetimini koruyun. Yalnız eşdeğer denetim hazırsa
-- 20261229094100_store_pending_amount.sql tetikleyici ve işlevi birlikte kaldırır.

-- ── 20261229094000_stale_board_refund
-- Açık ayırmaları uzlaştırmadan ve yeni çağıranları geri çekmeden kaldırmayın.
-- 20261229094000_stale_board_refund.sql yalnız işlevi kaldırır. İade geçmişi kalır.

-- ── 20261229032000_question_void
-- Önce uygulamayı geri döndürün. 20261229032000_question_void.sql yeni yetkiyi ve
-- tahsis tetikleyicisini kaldırır. İadeler, iptaller ve eski kanıtı engelleyen kontroller korunur.

-- ── 20261228235000_question_report_reward
-- Sunucuyu önceki sürüme döndürdükten sonra 20261228235000_question_report_reward.sql
-- yalnız yeni ödeme işlevini kaldırır. Ödenmiş ödüller ve önceki işlev korunur.

-- ── 20261228234000_daily_digest_claim
-- Önce eski özet göndericisine dönün. 20261228234000_daily_digest_claim.sql
-- günlük gönderim işlevini ve benzersiz dizini kaldırır. Denetim kayıtları korunur.

-- ── 20261228232000_weekly_daily_plan
-- Önce eski planlayıcıya dönün. 20261228232000_weekly_daily_plan.sql planı
-- güncelleyen işlevi ve çizelge tetikleyicisini kaldırır. Geçmiş korunur.

-- ── 20261228231000_education_notice_limit
-- Önce eğitim bildirimi gönderen işleri durdurun. 20261228231000_education_notice_limit.sql
-- günlük sınır tetikleyicisini kaldırır. İzinleri ve gönderilmiş bildirimleri korur.

-- ── 20261228220000_referral_payment_guard
-- Önce referral_v2 bayrağını kapatın. 20261228220000_referral_payment_guard.sql
-- önceki davet ödeme işlevini geri getirir, geçmiş hakları değiştirmez.

-- ── 24) 20261228210000_unique_exam_review
-- Önce denemeden plana yeni tekrar eklenmesini durdurun. Sonra ayrı dosyayı çalıştırın.
-- 20261228210000_unique_exam_review.sql yalnız exam_nodes_open_mock_review_key dizinini kaldırır.
-- Var olan planlar ve yanıtlar korunur. Dizin olmadan eşzamanlı istekler çift kayıt oluşturabilir.

-- ── 23) 20261228200000_credit_reservation_scope
-- Ayrı dosya 20261228200000_credit_reservation_scope.sql eski ayırma işlevini geri yükler.
-- Önce yeni ayırmaları durdurun. Bakiye ve açık işlemler korunur.
-- Eski işlevde farklı öğrencilerin aynı anahtarla işlem başlatması yeniden engellenebilir.

-- ── 22) 20261228193000_voice_history_write
-- Yeni kayıtları durdurur. Öğrenci geçmişini silmez ve indirme/silme yollarını kapatmaz.
-- İzin denetimi olmayan önceki yazma yolunu yeniden açmayın.
REVOKE EXECUTE ON FUNCTION public.store_voice_history(uuid,uuid,uuid,jsonb,text,jsonb) FROM service_role;

-- ── 21) 20261228183000_exam_handoff
-- Önce yeni sınavları durdurun. Kayıtlar ve doğrudan yazma yasağı korunur.
-- Kâğıttan okunan ve başarısız notlandırmadan sonra yeniden denenecek sınavlarda
-- işlem anahtarı bulunmayabilir. Teslim anı, yanıtların kilitlendiğini gösterir.
DO $$ BEGIN
  IF EXISTS (SELECT 1 FROM public.exam_handoffs WHERE submission IS NOT NULL OR submitted_at IS NOT NULL) THEN
    RAISE EXCEPTION 'Önce bekleyen notlandırmaları tamamlayın.';
  END IF;
END $$;
REVOKE EXECUTE ON FUNCTION public.exam_session_transition(uuid,uuid,text,jsonb),
    public.commit_exam_submission(uuid,uuid,uuid,jsonb,jsonb) FROM service_role;

-- ── 20) 20261228173000_topic_quotes
-- Önce uygulamada alıntı yazmayı kapatın. Öğrenci kayıtlarını koruyun.
REVOKE INSERT, DELETE ON TABLE public.topic_quotes FROM service_role;
REVOKE UPDATE(notebook_page) ON TABLE public.topic_quotes FROM service_role;

-- ── 20261228162000_payment_delivery
-- Önce mağaza bildirimlerini durdurup eski uygulamaya dönün. Açık işlemleri karşılaştırın.
-- Ayrı dosya 20261228162000_payment_delivery.sql eski ödeme işlevini geri yükler.
-- Satış, fiş ve kredi satırları korunur. Başarısız bildirimden sonra gelen başarılı ödemeleri izleyin.

-- ── 19) 20261228100000_student_devices
-- Kapatılan oturumlar yeniden açılmaz, ortak cihazın süre sınırı kaldırılmaz.
-- touch_device_session süresi dolan cihazları dışlamaya devam eder. Eski işleve dönmeyin.
ALTER TABLE public.user_device_sessions DISABLE TRIGGER student_device_notice_on_insert;
REVOKE EXECUTE ON FUNCTION public.student_devices(uuid,uuid),
  public.manage_student_device(uuid,uuid,uuid,text) FROM service_role;

-- ── 18) 20261228090000_document_trash
-- Veri korumalı geri alma. Yeni silme işlemlerini ve erken kalıcı silmeyi durdurur.
-- Önce çöp kutusunu boşaltmadan sahiplerine geri alma olanağı tanıyın.
-- Geri yükleme ve süre sonu görevi aynı işlevi kullandığı için aktif kayıt varsa
-- işlemi durdurun. Eski zincirleme silme işlevi kasıtlı olarak kapalı tutulur.
DO $$ BEGIN
  IF EXISTS (SELECT 1 FROM public.document_trash) THEN
    RAISE EXCEPTION 'Çöp kutusu boş değil. Geri yükleme erişimi korunmalıdır.';
  END IF;
END $$;
REVOKE EXECUTE ON FUNCTION public.document_trash_impact(uuid,uuid),
  public.trash_document(uuid,uuid,uuid[]), public.resolve_document_trash(uuid,uuid,uuid,text),
  public.queue_document_purge_admin(uuid,uuid) FROM service_role;

-- ── 17) 20261221150000_canli_yazi_maliyeti
-- Önceden bir fiyat tanımlıysa hiçbir işlem yapmayın. Yalnız bu göçün eklediği ve sonradan değişmemiş
-- fiyat için, önceki yokluğu yedekten kontrol edip onay aldıktan sonra aşağıdaki bölümü tek başına kullanın.
-- DELETE FROM public.ai_model_prices WHERE model = 'gpt-live-transcribe'
--   AND input_per_1k = 0.094444 AND output_per_1k = 0;

-- ── 16) 20261221143000_kredi_donem_anahtarlari
-- Önce free_daily_credits bayrağını kapatın. 20261221_kredi_donem_anahtarlari_geri_al.sql dosyasını
-- tek başına, 5. bölümden önce çalıştırın. Dönem kapatma ve günlük kredi işlevleri eski anahtarlarına döner.
-- Cüzdanlar ve defter korunur. Eski sürümde hesaplar arası çakışma ve aynı gün yeniden hak verme riski var.

-- ── 15) 20261220121000_veli_odeme_istegi
-- Ayrı işlem olarak 20261220_veli_odeme_istegi_geri_al.sql dosyasını çalıştırın.
-- Önceki işlev, öğrencinin tüm bekleyen veli taleplerini kapatabilir. Geçmiş talepler değişmez.

-- ── 14) 20261220120000_kismi_iade_kredi
-- Ayrı işlem olarak 20261220_kismi_iade_kredi_geri_al.sql dosyasını çalıştırın.
-- Önceki işlev her kısmi iadeyi ayrı yuvarlar. Geçmiş iadeler ve cüzdan hareketleri değişmez.

-- ── 13) 20261217200000_payments_net_amount ──────────────────────────────
-- Veri kaybı: mağaza satın almalarının net tutarı (liste fiyatı amount_try'da kalır). Kod sütunsuz çalışır.
ALTER TABLE public.payments DROP COLUMN IF EXISTS net_amount_try;

-- ── 12) 20261217190000_first_run_metric_web ─────────────────────────────────────────────────────────────────
-- Veri kaybı: web sayım satırları silinir (kimliksiz günlük sayaç). Önce: SELECT count(*) FROM public.first_run_metric_daily WHERE platform = 'web';
DELETE FROM public.first_run_metric_daily WHERE platform = 'web';
ALTER TABLE public.first_run_metric_daily DROP CONSTRAINT IF EXISTS first_run_metric_daily_platform_check;
ALTER TABLE public.first_run_metric_daily ADD CONSTRAINT first_run_metric_daily_platform_check CHECK (platform IN ('ios', 'android'));

-- ── 11) 20261217180000_prep_decisions ───────────────────────────────────────────────────────────────────────
-- Bayrak: prep_engine_decide kapalı. Veri kaybı: karar kayıtları (gölge mod; hiçbir ekran okumaz).
-- Yanlışlar Defteri işlevleri silinince kod eski güncellemeye düşer (yeni göçten önceki davranış).
DROP FUNCTION IF EXISTS public.record_mistake_review(uuid, uuid, boolean, integer, timestamptz);
DROP FUNCTION IF EXISTS public.bump_mistake_wrong_count(uuid, uuid);
DROP TABLE IF EXISTS public.prep_decisions;
-- Yol ekleme işlevinin göçten ÖNCEKİ gövdesi (17 Aralık 2026'da canlıdan salt okunarak alındı; hazırlık kilidi yok).
CREATE OR REPLACE FUNCTION public.exam_path_insert_after(
  p_prep_id uuid, p_after_sort integer, p_kind text, p_title text, p_day_index integer, p_session_meta jsonb
) RETURNS uuid
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $function$
DECLARE
  v_id uuid;
BEGIN
  UPDATE public.exam_prep_nodes
     SET sort_order = sort_order + 1
   WHERE exam_prep_id = p_prep_id
     AND sort_order > p_after_sort;

  INSERT INTO public.exam_prep_nodes (exam_prep_id, kind, title, day_index, sort_order, status, session_meta)
  VALUES (p_prep_id, p_kind, p_title, GREATEST(1, p_day_index), p_after_sort + 1, 'locked', COALESCE(p_session_meta, '{}'::jsonb))
  RETURNING id INTO v_id;

  RETURN v_id;
END;
$function$;

-- ── 10) 20261217170000_prep_topic_state ─────────────────────────────────────────────────────────────────────
-- Bayrak: prep_engine_state (ve ona bağlı prep_engine_decide) kapalı. Veri kaybı: ünite puanları (gölge mod).
DROP TABLE IF EXISTS public.prep_topic_state;

-- ── 9) 20261217161000_extensions_schema ─────────────────────────────────────────────────────────────────────
-- Veri kaybı yok. Belge araması düşerse önce bu bölüm, sonra uygulamada bir belge araması denenir.
ALTER EXTENSION vector SET SCHEMA public;
ALTER EXTENSION pg_trgm SET SCHEMA public;
DO $$
DECLARE fn regprocedure;
BEGIN
  FOR fn IN SELECT p.oid::regprocedure FROM pg_proc p JOIN pg_namespace n ON n.oid = p.pronamespace
             WHERE n.nspname = 'public' AND p.proname = 'match_document_chunks' LOOP
    EXECUTE format('ALTER FUNCTION %s SET search_path = public, pg_temp', fn);
  END LOOP;
END $$;
NOTIFY pgrst, 'reload schema';
-- pg_net (isteğe bağlı; kullanan yok): DROP EXTENSION pg_net; CREATE EXTENSION pg_net WITH SCHEMA public;

-- ── 8) 20261217160000_solve_question_starts ─────────────────────────────────────────────────────────────────
-- Veri kaybı: "çözümü başladı" işaretleri (kısa ömürlü). Tablo yokken kod eski yoldan çalışır.
DROP TABLE IF EXISTS public.solve_question_starts;

-- >>> 7) 20261217150000_v2_rls_hizlandirma: ayrı dosya 20261217_v2_rls_geri_al.sql; 6–1'den ÖNCE çalıştırılır <<<

-- ── 6) 20261217140000_referral_v2 ───────────────────────────────────────────────────────────────────────────
-- Bayrak: referral_v2 kapalı. Verilmiş ödül kredileri cüzdanda KALIR; yalnız ödül kaydı silinir (aynı çifte yeniden
-- ödül verilebilir hale gelir: bayrak yeniden açılmadan önce düşünülmeli).
DROP FUNCTION IF EXISTS public.revert_referral_v2_payment(text);
DROP FUNCTION IF EXISTS public.grant_referral_v2_payment(uuid, text, integer, integer);
DROP FUNCTION IF EXISTS public.grant_referral_v2_lesson(uuid, integer);
DROP FUNCTION IF EXISTS public.referral_v2_inviter(uuid);
DROP TABLE IF EXISTS public.referral_rewards_v2;

-- ── 5) 20261217130000_free_daily_credits ────────────────────────────────────────────────────────────────────
-- Bayrak: free_daily_credits kapalı. Verilmiş günlük krediler gece yarısı kendiliğinden biter; cüzdana dokunulmaz.
DROP FUNCTION IF EXISTS public.grant_free_daily_credits(uuid, text, integer, timestamptz);

-- ── 4) 20261217120000_device_rewards ────────────────────────────────────────────────────────────────────────
-- Önce 5 ve 6'nın bayrakları kapalı olmalı. Veri kaybı: cihaz özetleri (aynı cihaz yeniden hediye alabilir).
DROP FUNCTION IF EXISTS public.claim_device_reward(text, text, uuid);
DROP TABLE IF EXISTS public.device_rewards;

-- ── 3) 20261212140000_prep_spine ────────────────────────────────────────────────────────────────────────────
-- Bayrak: prep_spine_shadow ve prep_station_context kapalı. Veri kaybı: ders omurgası ve öğretim hafızası (gölge).
DROP TABLE IF EXISTS public.prep_teaching_memory;
DROP TABLE IF EXISTS public.prep_lesson_spine;

-- ── 2) 20261212130000_step_keys ─────────────────────────────────────────────────────────────────────────────
-- Bayrak: prep_engine_step_keys kapalı. Veri kaybı: arşivlenen adımlar ve adım anahtarları. Sütun silinirken tablo
-- kısa süre kilitlenir; az trafikli saatte.
DROP FUNCTION IF EXISTS public.upsert_exam_prep_schedule(uuid, uuid, jsonb, jsonb, uuid[], jsonb, jsonb, jsonb);
DROP TABLE IF EXISTS public.exam_prep_nodes_archive;
DROP INDEX IF EXISTS public.exam_prep_nodes_step_key_idx;
ALTER TABLE public.exam_prep_nodes DROP COLUMN IF EXISTS step_key;

-- ── 1) 20261212120000_prep_jobs ─────────────────────────────────────────────────────────────────────────────
-- Bayrak: prep_engine_jobs kapalı. Veri kaybı: kuyruktaki işler (kurulum bugünkü yola döner).
DROP FUNCTION IF EXISTS public.release_expired_prep_jobs();
DROP FUNCTION IF EXISTS public.finish_prep_job(uuid, boolean, text);
DROP FUNCTION IF EXISTS public.claim_prep_jobs(integer);
DROP FUNCTION IF EXISTS public.prep_job_backoff(integer);
DROP TABLE IF EXISTS public.prep_jobs;

-- Geri alınan her göç için kayıt satırı da silinir (yalnız o sürüm):
--   DELETE FROM supabase_migrations.schema_migrations WHERE version = '<sürüm>';
