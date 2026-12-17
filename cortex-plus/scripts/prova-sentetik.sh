#!/usr/bin/env bash
# Geri yükleme provasının SENTETİK sınaması (17 Aralık 2026): gerçek veri olmadan, provanın kendisinin çalıştığını
# kanıtlar. Boş bir yerel Supabase veritabanını canlının bugünkü hâline getirir (canlıdaki son göçe kadar göçler +
# sentetik satırlar + eklentiler public şemasında) ve gece yedeğiyle AYNI bayraklarla döküm alır. Sonra veritabanı
# sıfırlanır ve scripts/geri-yukleme-provasi.sh bu dökümle çalıştırılır (CI: goc-temiz.yml → "prova-sentetik").
#
# Girdi: PROVA_DB_URL (yalnız yerel), PROVA_SON_GOC, PROVA_DUMP (yazılacak dosya).
set -euo pipefail
: "${PROVA_DB_URL:?PROVA_DB_URL gerekli}"
: "${PROVA_SON_GOC:?PROVA_SON_GOC gerekli}"
: "${PROVA_DUMP:?PROVA_DUMP gerekli}"
case "$PROVA_DB_URL" in
  *127.0.0.1*|*localhost*) ;;
  *) echo "::error::Sentetik hazırlık yalnız yerel veritabanına yazar."; exit 1 ;;
esac
sql() { psql "$PROVA_DB_URL" -v ON_ERROR_STOP=1 -q -X "$@"; }

echo "== Canlıdaki son göçe kadar göçler"
sql -c "CREATE SCHEMA IF NOT EXISTS supabase_migrations" \
    -c "CREATE TABLE IF NOT EXISTS supabase_migrations.schema_migrations (version text PRIMARY KEY, statements text[], name text)"
adet=0
for dosya in $(ls supabase/migrations/*.sql | sort); do
  ad="$(basename "$dosya" .sql)"; surum="${ad%%_*}"
  [ "$surum" \> "$PROVA_SON_GOC" ] && continue
  if ! psql "$PROVA_DB_URL" -v ON_ERROR_STOP=1 -q -X -f "$dosya" > /tmp/prova-goc.log 2>&1; then
    echo "::error::Göç düştü: $ad"; tail -15 /tmp/prova-goc.log; exit 1
  fi
  sql -c "INSERT INTO supabase_migrations.schema_migrations (version, name) VALUES ('$surum', '${ad#*_}') ON CONFLICT (version) DO NOTHING"
  adet=$((adet + 1))
done
echo "Uygulanan göç: $adet"

echo "== Canlıdaki gibi: pg_net public şemasında; sentetik satırlar"
sql <<'SQL'
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_extension e JOIN pg_namespace n ON n.oid = e.extnamespace WHERE e.extname = 'pg_net' AND n.nspname <> 'public') THEN
    DROP EXTENSION pg_net;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_extension WHERE extname = 'pg_net') THEN
    CREATE EXTENSION pg_net WITH SCHEMA public;
  END IF;
END $$;
SQL
sql -f scripts/prova-sentetik-veri.sql

echo "== Gece yedeğiyle aynı bayraklarla döküm"
pg_dump "$PROVA_DB_URL" --format=custom --no-owner --no-privileges \
  --schema=public --schema=auth --schema=supabase_migrations --file "$PROVA_DUMP"
echo "Döküm: $(du -h "$PROVA_DUMP" | cut -f1)"
