#!/usr/bin/env bash
# Geri yükleme provası (17 Aralık 2026). Şifresi açılmış gece yedeğini YEREL bir Supabase veritabanına yükler, temel
# sayımları ve tutarlılığı ölçer, bekleyen göçleri sırayla uygular ve davranışı doğrular. Canlıya bağlanmaz, canlı
# parola ya da servis anahtarı almaz. Satır içeriği, e-posta ve kimlik günlüğe yazılmaz; yalnız sayılar ve nesne adları.
#
# Girdi (ortam):
#   PROVA_DB_URL   yerel veritabanı (örn. postgresql://postgres:postgres@127.0.0.1:54322/postgres)
#   PROVA_DUMP     şifresi açılmış pg_dump (custom biçim) dosyası
#   PROVA_SON_GOC  canlıda uygulanmış son göç sürümü (örn. 20261211180000); bundan sonrakiler uygulanır
#   PROVA_BEKLENEN isteğe bağlı: "tablo=sayı,tablo=sayı" (scripts/kayit-sayilari.sql çıktısından)
#   PROVA_PAY      isteğe bağlı: beklenen sayıya göre izin verilen eksik yüzdesi (varsayılan 10)
#   PROVA_SUPER_URL    isteğe bağlı: yerel süper kullanıcı adresi (varsayılan: aynı adres, supabase_admin rolü)
#   PROVA_IZINLI_HATA  isteğe bağlı: hoş görülen yükleme hatası sayısı (varsayılan 0)
#   PROVA_GERI_AL  "1" ise göçlerden sonra geri alma dosyaları da sondan başa çalıştırılır ve eski duruma dönüş ölçülür
#   PROVA_U1       eski seçenek; 17 Aralık 2026'da U1 birleşti, 12. göç artık her zaman uygulanır (değer yok sayılır)
#
# Bilinen sınır: gece yedeği --no-owner --no-privileges ile alınıyor ve eklentileri içermiyor. Bu yüzden prova,
# eklentileri canlıdaki gibi public şemasına kurar ve erişim izinlerini YAKLAŞIK kurar (aşağıda "izinler"). Erişim
# karşılaştırması bu yaklaşık izinlerle yapılır; gerçek geri yüklemede izinlerin ayrıca kurulması gerekir.
set -euo pipefail

: "${PROVA_DB_URL:?PROVA_DB_URL gerekli}"
: "${PROVA_DUMP:?PROVA_DUMP gerekli}"
: "${PROVA_SON_GOC:?PROVA_SON_GOC gerekli}"
PAY="${PROVA_PAY:-10}"
case "$PROVA_DB_URL" in
  *127.0.0.1*|*localhost*) ;;
  *) echo "::error::Prova yalnız yerel veritabanına bağlanır; verilen adres yerel değil."; exit 1 ;;
esac

sql() { psql "$PROVA_DB_URL" -v ON_ERROR_STOP=1 -q -X "$@"; }
say() { psql "$PROVA_DB_URL" -v ON_ERROR_STOP=1 -q -X -At -c "$1"; }
adim() { echo; echo "== $1"; }

adim "1/7 Eklentiler canlıdaki gibi public şemasında"
sql <<'SQL'
CREATE EXTENSION IF NOT EXISTS vector WITH SCHEMA public;
CREATE EXTENSION IF NOT EXISTS pg_trgm WITH SCHEMA public;
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_extension e JOIN pg_namespace n ON n.oid = e.extnamespace WHERE e.extname = 'pg_net' AND n.nspname <> 'public') THEN
    DROP EXTENSION pg_net;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_extension WHERE extname = 'pg_net') THEN
    CREATE EXTENSION pg_net WITH SCHEMA public;
  END IF;
EXCEPTION WHEN OTHERS THEN
  RAISE NOTICE 'pg_net public şemasına kurulamadı (%); göç 9''un pg_net adımı bu provada sınanamaz', SQLERRM;
END $$;
SQL

adim "2/7 Yedeği yükle"
# Yedek --no-owner ile alındı; auth şeması yerel veritabanında başka bir rolün malı. Bu yüzden üç geçiş:
#  (a) auth ve göç kaydı, yalnız yerel konteynerde bulunan süper kullanıcıyla;
#  (b) public şeması canlıdaki gibi postgres rolüyle (nesnelerin sahibi postgres olur, göçler onunla çalışır);
#  (c) auth tablolarındaki, public işlevlerine bağlı tetikleyiciler.
SUPER_URL="${PROVA_SUPER_URL:-${PROVA_DB_URL/\/\/postgres:/\/\/supabase_admin:}}"
IZINLI_HATA="${PROVA_IZINLI_HATA:-0}"
[ "$(say "SELECT count(*) FROM pg_tables WHERE schemaname = 'public'")" = "0" ] || {
  echo "::error::Hedef veritabanının public şeması boş değil; prova yalnız yeni açılmış veritabanına yükler."; exit 1; }
liste="$(mktemp)"; hata_dosyasi="$(mktemp)"
pg_restore --list "$PROVA_DUMP" | grep -E '^[0-9]+; ' > "$liste"
on='^[0-9]+; [0-9]+ [0-9]+ '
grep -E "${on}([A-Z ]+ (auth|supabase_migrations) |SCHEMA - supabase_migrations )" "$liste" | grep -v -E "${on}TRIGGER auth " > "$liste.auth" || true
grep -E "${on}TRIGGER auth " "$liste" > "$liste.tetik" || true
grep -E "${on}[A-Z ]+ public " "$liste" > "$liste.public" || true
toplam="$(wc -l < "$liste")"
disarida=$(( toplam - $(wc -l < "$liste.auth") - $(wc -l < "$liste.tetik") - $(wc -l < "$liste.public") ))
echo "Dökümdeki nesne: $toplam (auth ve göç kaydı $(wc -l < "$liste.auth"), public $(wc -l < "$liste.public"), tetikleyici $(wc -l < "$liste.tetik"), yüklenmeyen $disarida)"
# Yüklenmeyenler yalnız şema girdileri ve şema açıklamaları olmalı; adları gösterilir (satır verisi değildir).
grep -v -E "${on}([A-Z ]+ (auth|supabase_migrations|public) |SCHEMA - supabase_migrations )" "$liste" | cut -d' ' -f4- | cut -c1-120 | head -10 || true
set +e
pg_restore --dbname "$SUPER_URL" --clean --if-exists --no-owner --no-privileges -L "$liste.auth" "$PROVA_DUMP" 2>> "$hata_dosyasi"
psql "$SUPER_URL" -v ON_ERROR_STOP=1 -q -X 2>> "$hata_dosyasi" <<'SQL'
GRANT USAGE ON SCHEMA auth TO postgres, anon, authenticated, service_role;
GRANT ALL ON ALL TABLES IN SCHEMA auth TO postgres;
GRANT EXECUTE ON ALL FUNCTIONS IN SCHEMA auth TO postgres, anon, authenticated, service_role;
SQL
pg_restore --dbname "$PROVA_DB_URL" --no-owner --no-privileges -L "$liste.public" "$PROVA_DUMP" 2>> "$hata_dosyasi"
if [ -s "$liste.tetik" ]; then
  pg_restore --dbname "$SUPER_URL" --no-owner --no-privileges -L "$liste.tetik" "$PROVA_DUMP" 2>> "$hata_dosyasi"
fi
set -e
hata_sayisi="$(grep -c -E '^(pg_restore: error|ERROR)' "$hata_dosyasi" || true)"
echo "Yükleme hatası: $hata_sayisi (izin verilen: $IZINLI_HATA)"
# Hata satırları nesne adı ve SQL komutu taşır, satır verisi taşımaz; ilk 20'si gösterilir.
grep -E '^(pg_restore: error|ERROR)' "$hata_dosyasi" | cut -c1-240 | head -20 || true
rm -f "$liste" "$liste.auth" "$liste.tetik" "$liste.public" "$hata_dosyasi"
[ "$hata_sayisi" -le "$IZINLI_HATA" ] || { echo "::error::Yedek hatasız yüklenemedi ($hata_sayisi hata)."; exit 1; }

adim "3/7 Sayımlar ve tutarlılık"
son_goc="$(say "SELECT max(version) FROM supabase_migrations.schema_migrations")"
echo "Yedekteki son göç: $son_goc (beklenen: $PROVA_SON_GOC)"
[ "$son_goc" = "$PROVA_SON_GOC" ] || { echo "::error::Yedekteki son göç beklenenle aynı değil; prova durdu."; exit 1; }
for tablo in auth.users public.profiles public.documents public.document_pages public.document_embeddings \
  public.exam_preps public.exam_prep_nodes public.credit_wallets public.credit_ledger public.plans public.consent_records; do
  n="$(say "SELECT count(*) FROM $tablo")"
  echo "$tablo = $n"
  [ "$n" -gt 0 ] || { echo "::error::$tablo boş; yedek eksik sayıldı."; exit 1; }
done
if [ -n "${PROVA_BEKLENEN:-}" ]; then
  IFS=',' read -ra ciftler <<< "$PROVA_BEKLENEN"
  for cift in "${ciftler[@]}"; do
    ad="$(echo "${cift%%=*}" | tr -d ' ')"; beklenen="$(echo "${cift##*=}" | tr -d ' ')"
    [[ "$ad" =~ ^[a-z_.]+$ && "$beklenen" =~ ^[0-9]+$ ]] || { echo "::error::Beklenen girdisi okunamadı: $cift"; exit 1; }
    case "$ad" in *.*) hedef="$ad" ;; *) hedef="public.$ad" ;; esac
    var="$(say "SELECT count(*) FROM $hedef")"
    alt=$(( beklenen * (100 - PAY) / 100 ))
    echo "$hedef: yedek $var, canlı $beklenen"
    if [ "$var" -gt "$beklenen" ] || [ "$var" -lt "$alt" ]; then
      echo "::error::$hedef sayısı beklenen aralıkta değil (yedek $var, canlı $beklenen, pay %$PAY)."; exit 1
    fi
  done
fi
# Sayı eşitliği bütünlük kanıtı değildir: yabancı anahtar ve sahiplik tutarlılığı ayrıca ölçülür.
sql <<'SQL'
DO $$
DECLARE n bigint;
BEGIN
  SELECT count(*) INTO n FROM public.profiles p WHERE NOT EXISTS (SELECT 1 FROM auth.users u WHERE u.id = p.id);
  IF n > 0 THEN RAISE EXCEPTION 'hesabı olmayan % profil', n; END IF;
  SELECT count(*) INTO n FROM public.documents d WHERE NOT EXISTS (SELECT 1 FROM public.profiles p WHERE p.id = d.user_id);
  IF n > 0 THEN RAISE EXCEPTION 'sahibi olmayan % belge', n; END IF;
  SELECT count(*) INTO n FROM public.document_embeddings e WHERE NOT EXISTS (SELECT 1 FROM public.document_chunks c WHERE c.id = e.chunk_id);
  IF n > 0 THEN RAISE EXCEPTION 'parçası olmayan % vektör', n; END IF;
  SELECT count(*) INTO n FROM public.document_chunks c WHERE NOT EXISTS (SELECT 1 FROM public.documents d WHERE d.id = c.document_id);
  IF n > 0 THEN RAISE EXCEPTION 'belgesi olmayan % parça', n; END IF;
  SELECT count(*) INTO n FROM public.exam_prep_nodes x WHERE NOT EXISTS (SELECT 1 FROM public.exam_preps p WHERE p.id = x.exam_prep_id);
  IF n > 0 THEN RAISE EXCEPTION 'hazırlığı olmayan % adım', n; END IF;
  SELECT count(*) INTO n FROM pg_constraint c WHERE c.contype = 'f' AND NOT c.convalidated AND c.connamespace = 'public'::regnamespace;
  IF n > 0 THEN RAISE EXCEPTION 'doğrulanmamış % yabancı anahtar', n; END IF;
  SELECT count(*) INTO n FROM public.document_embeddings WHERE embedding IS NULL;
  RAISE NOTICE 'boş vektör: %', n;
END $$;
SQL

adim "4/7 İzinler (yaklaşık) ve göç öncesi ölçüm"
sql <<'SQL'
-- Yedekte GRANT/REVOKE yok. Canlıdaki duruma yaklaşık: API rolleri okur; ziyaretçi is_admin'i çağıramaz.
-- (Eklenti işlevlerinin sahibi başka rol; onlar için çıkan "izin verilmedi" uyarıları gizlenir.)
SET client_min_messages = error;
GRANT USAGE ON SCHEMA public TO anon, authenticated, service_role;
GRANT SELECT ON ALL TABLES IN SCHEMA public TO anon, authenticated;
-- --no-privileges kaynağın bu istisnasını taşımaz. 20261211170000_tahta_dersleri
-- uyarınca kişisel tahta ve defter satırlarına yalnız sunucu erişebilir.
REVOKE ALL ON public.board_lessons FROM PUBLIC, anon, authenticated;
GRANT ALL ON ALL TABLES IN SCHEMA public TO service_role;
GRANT EXECUTE ON ALL FUNCTIONS IN SCHEMA public TO authenticated, service_role;
REVOKE ALL ON FUNCTION public.is_admin(uuid) FROM PUBLIC, anon;
RESET client_min_messages;

CREATE SCHEMA IF NOT EXISTS prova;
CREATE TABLE IF NOT EXISTS prova.olcum (asama text, kim text, tablo text, sonuc text);
CREATE TABLE IF NOT EXISTS prova.sabit (ad text PRIMARY KEY, deger text);
-- Özel fiyat varsa aynen korunmalı. Geri almada yalnız provanın kendi eklediği kayıt silinir.
INSERT INTO prova.sabit VALUES ('canli_yazi_once',
  (SELECT to_jsonb(p)::text FROM public.ai_model_prices p WHERE model = 'gpt-live-transcribe'))
ON CONFLICT (ad) DO UPDATE SET deger = EXCLUDED.deger;
-- Her aday fiyatı ayrı ayrı sakla. Eski bir özel fiyatın korunması da sınanır.
INSERT INTO prova.sabit (ad, deger)
SELECT m.model, (SELECT to_jsonb(p)::text FROM public.ai_model_prices p WHERE p.model=m.model)
FROM (VALUES ('gpt-realtime-2.1'),('gpt-realtime-2.1-audio')) m(model)
ON CONFLICT (ad) DO UPDATE SET deger = EXCLUDED.deger;
-- Her kimlik × satır güvenliği açık her tablo: görünen satır sayısı ya da hata kodu. Kimlik etiketi kişisel veri taşımaz.
CREATE OR REPLACE FUNCTION prova.cek(p_asama text) RETURNS void LANGUAGE plpgsql AS $fn$
DECLARE u record; t record; n text; oturum uuid;
  yeni_ses text[] := ARRAY(SELECT ad FROM prova.sabit WHERE deger IS NULL
    AND ad IN ('gpt-realtime-2.1','gpt-realtime-2.1-audio') AND p_asama = 'sonra');
  yeni_fiyat boolean := p_asama = 'sonra' AND EXISTS
    (SELECT 1 FROM prova.sabit WHERE ad = 'canli_yazi_once' AND deger IS NULL);
BEGIN
  FOR u IN
    SELECT 'ziyaretci' AS kim, NULL::uuid AS id, 'anon' AS rol
    UNION ALL
    SELECT 'ogrenci-' || row_number() OVER (ORDER BY x.created_at, x.id), x.id, 'authenticated'
      FROM ((SELECT id, created_at FROM auth.users ORDER BY created_at, id LIMIT 3)
            UNION
            (SELECT id, created_at FROM auth.users ORDER BY created_at DESC, id DESC LIMIT 3)
            UNION
            (SELECT au.id, au.created_at FROM auth.users au JOIN public.user_roles ur ON ur.user_id = au.id
              WHERE ur.role IN ('admin', 'founder') AND ur.revoked_at IS NULL ORDER BY au.created_at LIMIT 1)) x
  LOOP
    -- Yalnız yerel provada, bu işlem bitmeden silinen ve belirteç üretmeyen
    -- oturum. Yedekteki gerçek oturum veya anahtarlar kullanılmaz.
    oturum := NULL;
    IF u.rol = 'authenticated' THEN
      IF p_asama IN ('sonra','geri') THEN
        PERFORM set_config('request.jwt.claims', json_build_object('sub', u.id, 'role', u.rol)::text, true);
        PERFORM set_config('request.jwt.claim.sub', u.id::text, true);
        SET LOCAL ROLE authenticated;
        IF EXISTS (SELECT 1 FROM public.conversations) OR EXISTS (SELECT 1 FROM public.messages) THEN
          RAISE EXCEPTION 'Oturumsuz kimliğe sohbet açıldı';
        END IF;
        RESET ROLE;
      END IF;
      INSERT INTO auth.sessions(id,user_id) VALUES (gen_random_uuid(),u.id) RETURNING id INTO oturum;
    END IF;
    FOR t IN
      SELECT c.relname FROM pg_class c JOIN pg_namespace ns ON ns.oid = c.relnamespace
       WHERE ns.nspname = 'public' AND c.relkind = 'r' AND c.relrowsecurity ORDER BY 1
    LOOP
      BEGIN
        PERFORM set_config('request.jwt.claims', json_build_object('sub', u.id, 'role', u.rol, 'session_id', oturum)::text, true);
        PERFORM set_config('request.jwt.claim.sub', coalesce(u.id::text, ''), true);
        EXECUTE format('SET LOCAL ROLE %I', u.rol);
        EXECUTE format('SELECT count(*)::text FROM public.%I', t.relname) INTO n;
        -- Eski satırlara erişimi aynı ölçmek için yalnız doğrulanan yeni satırı sayımdan ayır.
        IF t.relname = 'ai_model_prices' AND yeni_fiyat THEN
          IF NOT EXISTS (SELECT 1 FROM public.ai_model_prices
                          WHERE model = 'gpt-live-transcribe' AND input_per_1k = 0.094444 AND output_per_1k = 0)
          THEN RAISE EXCEPTION 'Yeni model fiyatı görünmüyor'; END IF;
          n := (n::bigint - 1)::text;
        END IF;
        IF t.relname = 'ai_model_prices' AND cardinality(yeni_ses) > 0 THEN
          IF (SELECT count(*) FROM public.ai_model_prices WHERE model=ANY(yeni_ses)
               AND (model,input_per_1k,output_per_1k) IN (('gpt-realtime-2.1',0.004,0.024),
                                                         ('gpt-realtime-2.1-audio',0.032,0.064))) <> cardinality(yeni_ses)
          THEN RAISE EXCEPTION 'Yedek ses modeli için yeni fiyat görünmüyor'; END IF;
          n := (n::bigint - cardinality(yeni_ses))::text;
        END IF;
        RESET ROLE;
      EXCEPTION WHEN OTHERS THEN
        RESET ROLE;
        n := 'HATA:' || SQLSTATE;
      END;
      INSERT INTO prova.olcum VALUES (p_asama, u.kim, t.relname, n);
    END LOOP;
    IF oturum IS NOT NULL THEN
      DELETE FROM auth.sessions WHERE id=oturum AND user_id=u.id;
      IF NOT FOUND THEN RAISE EXCEPTION 'Geçici prova oturumu kayıp'; END IF;
    END IF;
  END LOOP;
END $fn$;
DO $$ BEGIN PERFORM prova.cek('once'); END $$;
INSERT INTO prova.sabit VALUES
  ('vektor', (SELECT count(*)::text FROM public.document_embeddings)),
  ('vektor_ozet', (SELECT md5(string_agg(id::text, ',' ORDER BY id)) FROM public.document_embeddings)),
  ('ders_politika', (SELECT count(*)::text FROM pg_policies WHERE schemaname='public'
    AND tablename IN ('messages','conversations') AND policyname='active_lesson_reader')),
  ('politika', (SELECT count(*)::text FROM pg_policies WHERE schemaname = 'public'))
ON CONFLICT (ad) DO UPDATE SET deger = EXCLUDED.deger;
SQL
ziyaretci_once="$(say "BEGIN; SET LOCAL ROLE anon; SELECT count(*) FROM public.plans WHERE active = true; ROLLBACK;" | head -1)"
echo "Ziyaretçinin gördüğü etkin plan (göçten önce): $ziyaretci_once"

adim "5/7 Bekleyen göçleri sırayla uygula"
# Ayrı tahta düzeltmesi, daha eski tarihli aday göçlerden önce yayımlandı.
# Yalnız tam olarak tanınan bu başlangıçta 17 ara göçü gözden kaçırma.
esik="$PROVA_SON_GOC"
tahta_korumasi="$(say "SELECT count(*) FROM supabase_migrations.schema_migrations m WHERE to_jsonb(m)->>'name' = 'board_retry_guard'")"
if [ "$tahta_korumasi" = "1" ]; then
  # Farklı başlangıçlarda veya kısmi yayınlarda dosyaları körlemesine tekrar uygulama.
  onceki="$(say "SELECT max(version) FROM supabase_migrations.schema_migrations m WHERE coalesce(to_jsonb(m)->>'name','') <> 'board_retry_guard'")"
  [ "$onceki" = "20261221150421" ] || { echo "::error::Tahta koruması öncesi sürüm farklı. Ara göçleri doğrulayın."; exit 1; }
  esik="$onceki"
fi
uygulanan=0
for dosya in $(ls supabase/migrations/*.sql | sort); do
  surum="$(basename "$dosya" | cut -d_ -f1)"
  [ "$surum" \> "$esik" ] || continue
  if [ "$tahta_korumasi" = "1" ] && [ "$surum" = "20261230021500" ]; then continue; fi
  if [ "$surum" = "20261221143000" ] && [ "${PROVA_GERI_AL:-0}" = "1" ]; then
    # Günlük kredi işlevi 5. göçte oluştu. İki işlevi de değişmeden hemen önce kaydet.
    sql <<'SQL'
INSERT INTO prova.sabit VALUES
  ('credit_expire_period', pg_get_functiondef('public.credit_expire_period(uuid)'::regprocedure)),
  ('grant_free_daily_credits', pg_get_functiondef('public.grant_free_daily_credits(uuid,text,integer,timestamptz)'::regprocedure));
SQL
  fi
  baslangic=$(date +%s)
  if ! psql "$PROVA_DB_URL" -v ON_ERROR_STOP=1 -q -X -f "$dosya" > /tmp/prova-goc.log 2>&1; then
    echo "::error::Göç düştü: $(basename "$dosya")"; tail -15 /tmp/prova-goc.log; exit 1
  fi
  echo "uygulandı ($(( $(date +%s) - baslangic )) sn): $(basename "$dosya")"
  uygulanan=$((uygulanan + 1))
done
echo "Uygulanan göç: $uygulanan"
[ "$uygulanan" -ge 17 ] || { echo "::error::Beklenen en az 17 göç uygulanmadı."; exit 1; }

adim "6/7 Göç sonrası doğrulama"
sql <<'SQL'
DO $$ BEGIN PERFORM prova.cek('sonra'); END $$;
DO $$
DECLARE n bigint; v text; r record; pid uuid; sonra_sira integer; yeni uuid; m record; onceki integer;
BEGIN
  IF EXISTS (SELECT 1 FROM prova.sabit WHERE ad = 'canli_yazi_once' AND deger IS NOT NULL
             AND deger IS DISTINCT FROM (SELECT to_jsonb(p)::text FROM public.ai_model_prices p
                                         WHERE model = 'gpt-live-transcribe')) THEN
    RAISE EXCEPTION 'Önceden kayıtlı canlı yazı fiyatı değişti';
  END IF;
  IF EXISTS (SELECT 1 FROM prova.sabit s WHERE ad IN ('gpt-realtime-2.1','gpt-realtime-2.1-audio')
             AND deger IS NOT NULL AND deger IS DISTINCT FROM
             (SELECT to_jsonb(p)::text FROM public.ai_model_prices p WHERE p.model=s.ad))
  THEN RAISE EXCEPTION 'Önceden kayıtlı yedek model fiyatı değişti'; END IF;
  -- a) Erişim: göçten önce var olan her tablo × kimlik için görünen satır sayısı aynı.
  SELECT count(*) INTO n FROM prova.olcum a JOIN prova.olcum b ON b.kim = a.kim AND b.tablo = a.tablo
   WHERE a.asama = 'once' AND b.asama = 'sonra' AND a.sonuc IS DISTINCT FROM b.sonuc;
  IF n > 0 THEN
    FOR r IN SELECT a.kim, a.tablo, a.sonuc AS once, b.sonuc AS sonra FROM prova.olcum a JOIN prova.olcum b ON b.kim = a.kim AND b.tablo = a.tablo
              WHERE a.asama = 'once' AND b.asama = 'sonra' AND a.sonuc IS DISTINCT FROM b.sonuc LIMIT 30 LOOP
      RAISE NOTICE 'erişim farkı: % · % · önce % · sonra %', r.kim, r.tablo, r.once, r.sonra;
    END LOOP;
    RAISE EXCEPTION 'göçten sonra % tablo × kimlik için görünen satır sayısı değişti', n;
  END IF;
  -- b) Vektörler: sayı ve kimlik özeti aynı; eklentiler extensions şemasında; arama işlevi çalışıyor.
  SELECT count(*)::text INTO v FROM public.document_embeddings;
  IF v IS DISTINCT FROM (SELECT deger FROM prova.sabit WHERE ad = 'vektor') THEN RAISE EXCEPTION 'vektör sayısı değişti'; END IF;
  SELECT md5(string_agg(id::text, ',' ORDER BY id)) INTO v FROM public.document_embeddings;
  IF v IS DISTINCT FROM (SELECT deger FROM prova.sabit WHERE ad = 'vektor_ozet') THEN RAISE EXCEPTION 'vektör kimlikleri değişti'; END IF;
  SELECT count(*) INTO n FROM pg_extension e JOIN pg_namespace ns ON ns.oid = e.extnamespace
   WHERE e.extname IN ('vector', 'pg_trgm') AND ns.nspname <> 'extensions';
  IF n > 0 THEN RAISE EXCEPTION 'vector ya da pg_trgm extensions şemasında değil'; END IF;
  SELECT d.user_id, d.id AS document_id, e.embedding INTO r
    FROM public.document_embeddings e
    JOIN public.document_chunks c ON c.id = e.chunk_id
    JOIN public.documents d ON d.id = c.document_id
   WHERE d.deleted_at IS NULL AND d.part_of IS NULL
   ORDER BY e.id LIMIT 1;
  IF r.document_id IS NULL THEN
    RAISE EXCEPTION 'belge araması sınanamadı: vektörü olan belge yok';
  END IF;
  SELECT count(*) INTO n FROM public.match_document_chunks(r.user_id, r.embedding, 5, 0::double precision, r.document_id);
  IF n < 1 THEN RAISE EXCEPTION 'belge araması sonuç döndürmedi'; END IF;
  RAISE NOTICE 'belge araması: % sonuç', n;
  SELECT count(*) INTO n FROM pg_index i JOIN pg_class c ON c.oid = i.indexrelid WHERE c.relname IN ('document_embeddings_embedding_idx', 'schools_name_trgm') AND i.indisvalid;
  RAISE NOTICE 'geçerli eklenti dizini: %', n;
  -- c) Yol ekleme: araya giren adım sırayı bir kaydırır (geri alınır).
  SELECT exam_prep_id INTO pid FROM public.exam_prep_nodes GROUP BY 1 HAVING count(*) > 3 LIMIT 1;
  IF pid IS NOT NULL THEN
    SELECT min(sort_order) INTO sonra_sira FROM public.exam_prep_nodes WHERE exam_prep_id = pid;
    SELECT count(*) INTO n FROM public.exam_prep_nodes WHERE exam_prep_id = pid;
    yeni := public.exam_path_insert_after(pid, sonra_sira, 'focused_practice', 'Prova adımı', 1, '{}'::jsonb);
    IF (SELECT count(*) FROM public.exam_prep_nodes WHERE exam_prep_id = pid) <> n + 1 THEN RAISE EXCEPTION 'yol ekleme adım eklemedi'; END IF;
    IF (SELECT sort_order FROM public.exam_prep_nodes WHERE id = yeni) <> sonra_sira + 1 THEN RAISE EXCEPTION 'yol ekleme sırası yanlış'; END IF;
    DELETE FROM public.exam_prep_nodes WHERE id = yeni;
    UPDATE public.exam_prep_nodes SET sort_order = sort_order - 1 WHERE exam_prep_id = pid AND sort_order > sonra_sira + 1;
  ELSE
    RAISE NOTICE 'yol ekleme sınanamadı: dört adımdan uzun hazırlık yok';
  END IF;
  -- d) Yanlışlar Defteri sayaçları (değer eski hâline döndürülür).
  SELECT id, user_id, wrong_count, correct_streak, mastered_at INTO m FROM public.mistake_entries LIMIT 1;
  IF m.id IS NOT NULL THEN
    onceki := m.wrong_count;
    PERFORM public.bump_mistake_wrong_count(m.id, m.user_id);
    IF (SELECT wrong_count FROM public.mistake_entries WHERE id = m.id) <> onceki + 1 THEN RAISE EXCEPTION 'yanlış sayacı artmadı'; END IF;
    UPDATE public.mistake_entries SET wrong_count = m.wrong_count, correct_streak = m.correct_streak, mastered_at = m.mastered_at WHERE id = m.id;
  ELSE
    RAISE NOTICE 'yanlış sayacı sınanamadı: defterde kayıt yok';
  END IF;
  -- e) Yeni tablolar tarayıcıya kapalı ya da yalnız sahibine açık.
  SELECT count(*) INTO n FROM pg_class c JOIN pg_namespace ns ON ns.oid = c.relnamespace
   WHERE ns.nspname = 'public' AND c.relkind = 'r' AND NOT c.relrowsecurity
     AND c.relname IN ('prep_jobs','exam_prep_nodes_archive','prep_lesson_spine','prep_teaching_memory','device_rewards','referral_rewards_v2','solve_question_starts','prep_topic_state','prep_decisions','rls_policy_backup_v2');
  IF n > 0 THEN RAISE EXCEPTION 'satır güvenliği kapalı % yeni tablo', n; END IF;
END $$;
SQL
ziyaretci_sonra="$(say "BEGIN; SET LOCAL ROLE anon; SELECT count(*) FROM public.plans WHERE active = true; ROLLBACK;" | head -1)"
echo "Ziyaretçinin gördüğü etkin plan (göçten sonra): $ziyaretci_sonra"
[ "$ziyaretci_once" = "$ziyaretci_sonra" ] && [ "$ziyaretci_sonra" -gt 0 ] || { echo "::error::Ziyaretçinin plan okuması göçten sonra değişti."; exit 1; }
say "SELECT 'politika: ' || (SELECT deger FROM prova.sabit WHERE ad = 'politika') || ' → ' || (SELECT count(*) FROM pg_policies WHERE schemaname = 'public')"
say "SELECT 'sarılmamış auth çağrısı kalan politika: ' || count(*) FROM pg_policies WHERE schemaname = 'public' AND (coalesce(qual,'') || ' ' || coalesce(with_check,'')) ~ '(?<!SELECT )auth\.(uid|jwt|role)\(\)'"

# Canlıda her göçten sonra çalıştırılacak doğrulama dosyası burada da koşar: bütün satırlar "tamam" olmalı.
dogrulama="scripts/goc-sonrasi-dogrulama.sql"
[ -f "$dogrulama" ] || { echo "::error::$dogrulama bulunamadı."; exit 1; }
sonuc="$(psql "$PROVA_DB_URL" -v ON_ERROR_STOP=1 -q -X -At -F ' · ' -f "$dogrulama")" || { echo "::error::Göç sonrası doğrulama sorgusu çalışmadı."; exit 1; }
[ -n "$sonuc" ] || { echo "::error::Göç sonrası doğrulama boş döndü."; exit 1; }
eksik="$(printf '%s\n' "$sonuc" | grep ' · EKSIK' || true)"
if [ -n "$eksik" ]; then echo "::error::Göç sonrası doğrulama tutmadı:"; echo "$eksik"; exit 1; fi
echo "Göç sonrası doğrulama dosyası: bütün satırlar tamam."

if [ "${PROVA_GERI_AL:-0}" = "1" ]; then
  adim "Geri alma provası (bekleyen göçler sondan başa)"
  sql -f supabase/rollback/20261230183100_prep_podcast_position.sql
  sql -f supabase/rollback/20261230172000_study_position.sql
  sql -f supabase/rollback/20261230121000_podcast_legacy_writer.sql
  if [ "$(say "SELECT to_regprocedure('public.reject_legacy_studio_podcast()') IS NULL")" != "t" ]; then
    echo "::error::Eski podcast yazıcı koruması prova kopyasında geri alınamadı."; exit 1
  fi
  sql -f supabase/rollback/20261230073000_podcast_closed_request.sql
  sql -f supabase/rollback/20261229094100_store_pending_amount.sql
  sql -f supabase/rollback/20261229094000_stale_board_refund.sql
  sql -f supabase/rollback/20261228235000_question_report_reward.sql
  sql -f supabase/rollback/20261228234000_daily_digest_claim.sql
  sql -f supabase/rollback/20261228232000_weekly_daily_plan.sql
  sql -f supabase/rollback/20261228231000_education_notice_limit.sql
  sql <<'SQL'
DO $$ BEGIN
  IF to_regprocedure('public.refund_stale_board_reservation(uuid,uuid)') IS NOT NULL
    OR to_regprocedure('public.check_pending_store_amount()') IS NOT NULL
    OR EXISTS (SELECT 1 FROM pg_trigger WHERE tgrelid='public.payments'::regclass
      AND tgname='check_pending_store_amount' AND NOT tgisinternal) THEN
    RAISE EXCEPTION 'Tahta iadesi veya mağaza tutarı denetimi geri alınamadı.';
  END IF;
  IF to_regprocedure('public.settle_question_report_reward(uuid,uuid,integer,integer,integer)') IS NOT NULL
    OR to_regprocedure('public.claim_question_report_reward(uuid,text,integer)') IS NULL THEN
    RAISE EXCEPTION 'İtiraz ödülünün önceki işlevi geri yüklenemedi.';
  END IF;
  IF to_regprocedure('public.claim_daily_digest(date)') IS NOT NULL
    OR to_regclass('public.audit_daily_digest_claim_day') IS NOT NULL THEN
    RAISE EXCEPTION 'Günlük özet gönderim sınırı geri alınamadı.';
  END IF;
  IF to_regprocedure('public.refresh_study_day(uuid,uuid,uuid,date,jsonb,integer,text,jsonb)') IS NOT NULL
    OR to_regprocedure('public.invalidate_study_day()') IS NOT NULL
    OR to_regprocedure('public.guard_education_notice()') IS NOT NULL THEN
    RAISE EXCEPTION 'Günlük plan veya bildirim sınırı geri alınamadı.';
  END IF;
END $$;
SQL
  sql -f supabase/rollback/20261228220000_referral_payment_guard.sql
  sql -f supabase/rollback/20261228210000_unique_exam_review.sql
  sql -f supabase/rollback/20261228200000_credit_reservation_scope.sql
  sql <<'SQL'
DO $$ BEGIN
  IF to_regprocedure('public.credit_reserve_board_v2(uuid,integer,text)') IS NOT NULL
    OR NOT EXISTS (SELECT 1 FROM pg_proc
    WHERE oid = 'public.credit_reserve_amount(uuid,text,integer,text,jsonb)'::regprocedure
      AND strpos(prosrc, 'board_update_required') > 0
      AND strpos(prosrc, '''mk:'' || p_idempotency_key') > 0
      AND strpos(prosrc, 'mk2:') = 0) THEN
    RAISE EXCEPTION 'Önceki kredi ayırma işlevi geri yüklenmedi.';
  END IF;
END $$;
SQL
  sql -f supabase/rollback/20261228162000_payment_delivery.sql
  sql <<'SQL'
DO $$ BEGIN
  IF to_regprocedure('public.reserve_store_purchase(uuid,uuid,text,text,jsonb)') IS NOT NULL
     OR NOT EXISTS (SELECT 1 FROM pg_proc WHERE oid='public.finalize_paytr_payment(text,text,text,jsonb)'::regprocedure
        AND strpos(prosrc, 'r.parent_id = v_payment.user_id') > 0 AND strpos(prosrc, 'payment_grant_unconfirmed') = 0)
  THEN RAISE EXCEPTION 'Önceki ödeme işlevi geri yüklenmedi.'; END IF;
END $$;
SQL
  sql <<'SQL'
DELETE FROM public.ai_model_prices p USING prova.sabit s
 WHERE s.ad=p.model AND s.deger IS NULL AND (p.model,p.input_per_1k,p.output_per_1k)
   IN (('gpt-realtime-2.1',0.004,0.024),('gpt-realtime-2.1-audio',0.032,0.064));
DO $$ BEGIN
  IF EXISTS (SELECT 1 FROM prova.sabit s WHERE ad IN ('gpt-realtime-2.1','gpt-realtime-2.1-audio')
             AND deger IS DISTINCT FROM (SELECT to_jsonb(p)::text FROM public.ai_model_prices p WHERE p.model=s.ad))
  THEN RAISE EXCEPTION 'Yedek ses modeli fiyatları eski durumuna dönmedi'; END IF;
END $$;
DELETE FROM public.ai_model_prices
 WHERE model = 'gpt-live-transcribe' AND input_per_1k = 0.094444 AND output_per_1k = 0
   AND EXISTS (SELECT 1 FROM prova.sabit WHERE ad = 'canli_yazi_once' AND deger IS NULL);
DO $$ BEGIN
  IF (SELECT deger FROM prova.sabit WHERE ad = 'canli_yazi_once') IS DISTINCT FROM
     (SELECT to_jsonb(p)::text FROM public.ai_model_prices p WHERE model = 'gpt-live-transcribe')
  THEN RAISE EXCEPTION 'Canlı yazı fiyatı eski durumuna dönmedi'; END IF;
END $$;
SQL
  birlesik="supabase/rollback/20261217_bekleyen_gocler_geri_al.sql"
  grep -q '^-- >>> 7) ' "$birlesik" || { echo "::error::Geri alma dosyasında 7. göçün işareti yok."; exit 1; }
  # Dosyanın "bütün olarak çalıştırma" kilidi yalnız bu geçici kopyada kaldırılır.
  grep -v 'Bu dosya bütün olarak çalıştırılmaz' "$birlesik" > /tmp/prova-geri.sql
  sed -n '1,/^-- >>> 7) /p' /tmp/prova-geri.sql > /tmp/prova-geri-a.sql
  sed -n '/^-- >>> 7) /,$p' /tmp/prova-geri.sql > /tmp/prova-geri-b.sql
  # Önce ikisini birlikte doğrula. 5. göç geri alınınca günlük kredi işlevi kaldırılacak.
  sql -f supabase/rollback/20261221_kredi_donem_anahtarlari_geri_al.sql
  sql <<'SQL'
DO $$
BEGIN
  IF pg_get_functiondef('public.credit_expire_period(uuid)'::regprocedure)
       IS DISTINCT FROM (SELECT deger FROM prova.sabit WHERE ad = 'credit_expire_period')
     OR pg_get_functiondef('public.grant_free_daily_credits(uuid,text,integer,timestamptz)'::regprocedure)
       IS DISTINCT FROM (SELECT deger FROM prova.sabit WHERE ad = 'grant_free_daily_credits') THEN
    RAISE EXCEPTION 'Dönem kapatma veya günlük kredi işlevi eski gövdesine dönmedi';
  END IF;
END $$;
SQL
  for parca in supabase/rollback/20261220_veli_odeme_istegi_geri_al.sql \
    supabase/rollback/20261220_kismi_iade_kredi_geri_al.sql \
    /tmp/prova-geri-a.sql supabase/rollback/20261217_v2_rls_geri_al.sql /tmp/prova-geri-b.sql; do
    if ! psql "$PROVA_DB_URL" -v ON_ERROR_STOP=1 -q -X -f "$parca" > /tmp/prova-goc.log 2>&1; then
      echo "::error::Geri alma düştü: $(basename "$parca")"; tail -15 /tmp/prova-goc.log; exit 1
    fi
  done
  rm -f /tmp/prova-geri.sql /tmp/prova-geri-a.sql /tmp/prova-geri-b.sql
  sql <<'SQL'
DO $$ BEGIN PERFORM prova.cek('geri'); END $$;
DO $$
DECLARE n bigint; r record;
BEGIN
  SELECT count(*) INTO n FROM prova.olcum a JOIN prova.olcum b ON b.kim = a.kim AND b.tablo = a.tablo
   WHERE a.asama = 'once' AND b.asama = 'geri' AND a.sonuc IS DISTINCT FROM b.sonuc;
  IF n > 0 THEN
    FOR r IN SELECT a.kim, a.tablo, a.sonuc AS once, b.sonuc AS geri FROM prova.olcum a JOIN prova.olcum b ON b.kim = a.kim AND b.tablo = a.tablo
              WHERE a.asama = 'once' AND b.asama = 'geri' AND a.sonuc IS DISTINCT FROM b.sonuc LIMIT 30 LOOP
      RAISE NOTICE 'geri almadan sonra erişim farkı: % · % · önce % · sonra %', r.kim, r.tablo, r.once, r.geri;
    END LOOP;
    RAISE EXCEPTION 'geri almadan sonra % tablo × kimlik için görünen satır sayısı baştakinden farklı', n;
  END IF;
  -- İki zorunlu kısıt geri dönüşte yerinde kalır. Diğer politikaların
  -- sayısı ve bütün kimliklerin gördüğü kayıtlar eskisiyle aynı olmalı.
  IF (SELECT count(*) FROM pg_policies WHERE schemaname='public'
      AND tablename IN ('messages','conversations') AND policyname='active_lesson_reader'
      AND permissive='RESTRICTIVE' AND roles=ARRAY['authenticated']::name[] AND cmd='SELECT'
      AND qual LIKE '%lesson_session_active()%') <> 2 THEN
    RAISE EXCEPTION 'Geri dönüşte ders gizliliği koruması eksik';
  END IF;
  SELECT count(*) INTO n FROM pg_policies WHERE schemaname = 'public';
  IF n - 2 IS DISTINCT FROM (SELECT deger::bigint FROM prova.sabit WHERE ad = 'politika')
                          - (SELECT deger::bigint FROM prova.sabit WHERE ad = 'ders_politika') THEN
    RAISE EXCEPTION 'Geri dönüşte diğer politikaların sayısı değişti';
  END IF;
  SELECT count(*) INTO n FROM pg_class c JOIN pg_namespace ns ON ns.oid = c.relnamespace
   WHERE ns.nspname = 'public' AND c.relkind = 'r'
     AND c.relname IN ('prep_jobs','exam_prep_nodes_archive','prep_lesson_spine','prep_teaching_memory','device_rewards','referral_rewards_v2','solve_question_starts','prep_topic_state','prep_decisions');
  IF n > 0 THEN RAISE EXCEPTION 'geri almadan sonra % yeni tablo duruyor', n; END IF;
  SELECT count(*) INTO n FROM pg_extension e JOIN pg_namespace ns ON ns.oid = e.extnamespace
   WHERE e.extname IN ('vector', 'pg_trgm') AND ns.nspname <> 'public';
  IF n > 0 THEN RAISE EXCEPTION 'geri almadan sonra vector ya da pg_trgm public şemasında değil'; END IF;
  IF pg_get_functiondef('public.exam_path_insert_after(uuid,integer,text,text,integer,jsonb)'::regprocedure) LIKE '%FOR UPDATE%' THEN
    RAISE EXCEPTION 'yol ekleme işlevi eski gövdesine dönmedi';
  END IF;
  IF pg_get_functiondef('public.credit_expire_period(uuid)'::regprocedure)
       IS DISTINCT FROM (SELECT deger FROM prova.sabit WHERE ad = 'credit_expire_period')
     OR to_regprocedure('public.grant_free_daily_credits(uuid,text,integer,timestamptz)') IS NOT NULL THEN
    RAISE EXCEPTION 'Tüm göçler geri alındıktan sonra kredi işlevleri başlangıç durumunda değil';
  END IF;
  IF EXISTS (SELECT 1 FROM information_schema.columns WHERE table_schema = 'public' AND table_name = 'exam_prep_nodes' AND column_name = 'step_key') THEN
    RAISE EXCEPTION 'step_key sütunu duruyor';
  END IF;
  IF (SELECT count(*)::text FROM public.document_embeddings) IS DISTINCT FROM (SELECT deger FROM prova.sabit WHERE ad = 'vektor') THEN
    RAISE EXCEPTION 'geri almadan sonra vektör sayısı değişti';
  END IF;
  SELECT d.user_id, d.id AS document_id, e.embedding INTO r
    FROM public.document_embeddings e JOIN public.document_chunks c ON c.id = e.chunk_id JOIN public.documents d ON d.id = c.document_id
   WHERE d.deleted_at IS NULL AND d.part_of IS NULL ORDER BY e.id LIMIT 1;
  SELECT count(*) INTO n FROM public.match_document_chunks(r.user_id, r.embedding, 5, 0::double precision, r.document_id);
  IF n < 1 THEN RAISE EXCEPTION 'geri almadan sonra belge araması sonuç döndürmedi'; END IF;
END $$;
SQL
  echo "Geri alma geçti: iki ders koruması tutuldu, erişim, diğer politika sayısı, eklentiler, yol ekleme işlevi ve belge araması baştaki durumda."
fi

adim "7/7 Özet"
echo "PROVA GEÇTİ: yedek yüklendi, tutarlı; göçler uygulandı; erişim, vektörler, yol ekleme ve sayaçlar doğrulandı."
