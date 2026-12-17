-- G9 (17 Aralık 2026): vector, pg_trgm ve pg_net public şemasından extensions şemasına (Supabase güvenlik önerisi:
-- extension_in_public). Canlıya yalnız Burhan "uygula" deyince.
--
-- Bağımlılıklar 17 Aralık 2026'da canlıda salt okuma sorgusuyla kontrol edildi:
-- - vector: sütun tipleri ve indeks operatör sınıfları nesne kimliğiyle bağlı, taşınmadan etkilenmez. Operatörü (<=>)
--   adla arayan tek işlev match_document_chunks; arama yolu `public, pg_temp` olduğu için aşağıda extensions eklenir.
--   Supabase'in API rolleri ve veritabanının varsayılan arama yolu extensions'ı zaten içerir.
-- - pg_trgm: uygulama işlevlerinde kullanımı yok (yalnız eklentinin kendi işlevleri, onlar da taşınır).
-- - pg_net: taşınabilir değil (extrelocatable = false); kullanan tetikleyici, işlev ya da zamanlanmış iş yok, istek
--   kuyruğu boş. Bu yüzden silinip extensions şemasında yeniden kurulur (pg_net'in kendi `net` şeması yeniden oluşur).
-- Her adım koşullu: eklenti zaten extensions'taysa ya da yoksa dokunulmaz; iki kez çalışınca aynı sonuç.

CREATE SCHEMA IF NOT EXISTS extensions;
GRANT USAGE ON SCHEMA extensions TO anon, authenticated, service_role;

DO $$
BEGIN
  IF EXISTS (
    SELECT 1 FROM pg_extension e JOIN pg_namespace n ON n.oid = e.extnamespace
    WHERE e.extname = 'vector' AND n.nspname = 'public'
  ) THEN
    ALTER EXTENSION vector SET SCHEMA extensions;
  END IF;

  IF EXISTS (
    SELECT 1 FROM pg_extension e JOIN pg_namespace n ON n.oid = e.extnamespace
    WHERE e.extname = 'pg_trgm' AND n.nspname = 'public'
  ) THEN
    ALTER EXTENSION pg_trgm SET SCHEMA extensions;
  END IF;

  IF EXISTS (
    SELECT 1 FROM pg_extension e JOIN pg_namespace n ON n.oid = e.extnamespace
    WHERE e.extname = 'pg_net' AND n.nspname = 'public'
  ) THEN
    DROP EXTENSION pg_net;
    CREATE EXTENSION pg_net WITH SCHEMA extensions;
  END IF;
END
$$;

-- vector operatörünü adla arayan işlev(ler): arama yoluna extensions eklenir (bütün imzalar).
DO $$
DECLARE
  fn regprocedure;
BEGIN
  FOR fn IN
    SELECT p.oid::regprocedure FROM pg_proc p JOIN pg_namespace n ON n.oid = p.pronamespace
    WHERE n.nspname = 'public' AND p.proname = 'match_document_chunks'
  LOOP
    EXECUTE format('ALTER FUNCTION %s SET search_path = public, extensions, pg_temp', fn);
  END LOOP;
END
$$;

-- API katmanı işlev imzalarını (vector tipi artık extensions şemasında) yeniden okusun. Supabase DDL'de kendiliğinden
-- tazeler; bu satır bekleme olmasın diye (17 Aralık 2026 denetimi). Dinleyen yoksa etkisizdir.
NOTIFY pgrst, 'reload schema';
