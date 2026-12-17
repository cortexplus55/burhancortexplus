#!/usr/bin/env bash
# Geri yükleme provası, YEREL (17 Aralık 2026, ürün sahibinin kararı: gerçek veri GitHub koşucusuna gitmez).
# Gece yedeğini bu bilgisayarda açar, Docker'daki geçici bir Supabase veritabanına yükler, bekleyen göçleri uygular,
# davranışı doğrular, geri alma dosyalarını dener ve her şeyi siler. Canlıya bağlanmaz; ağa yalnız Docker imajı ve
# Supabase CLI indirmek için çıkar. Gizli anahtar ve şifresiz döküm bu bilgisayardan çıkmaz.
#
# Gerekenler: Docker Desktop (çalışır durumda), Node.js (npx), Git Bash. Yeni yedekler için `age`
# (winget install FiloSottile.age; yoksa betik Docker içindeki age'i kullanır).
#
# Kullanım (Git Bash, cortex-plus klasöründe):
#   bash scripts/prova-yerel.sh --yedek <cortex-…dump.age | …dump.gpg | …dump> [--anahtar <age gizli anahtar dosyası>]
#        [--beklenen "profiles=15,documents=198"] [--son-goc 20261211180000] [--u1]
# Yedek biçimi uzantıdan anlaşılır:
#   .dump.age  yeni yedek (G1, özel kova): --anahtar ister
#   .dump.gpg  16 Aralık 2026 öncesi yedek (Actions dosyası): parola sorulur (ekrana yazılmaz)
#   .dump      zaten açılmış döküm
# Yanında aynı adlı .sha256 dosyası varsa bütünlük önce doğrulanır.
set -euo pipefail

YEDEK=""; ANAHTAR=""; BEKLENEN=""; SON_GOC="20261211180000"; U1="0"
while [ $# -gt 0 ]; do
  case "$1" in
    --yedek) YEDEK="${2:-}"; shift 2 ;;
    --anahtar) ANAHTAR="${2:-}"; shift 2 ;;
    --beklenen) BEKLENEN="${2:-}"; shift 2 ;;
    --son-goc) SON_GOC="${2:-}"; shift 2 ;;
    --u1) U1="1"; shift ;;
    *) echo "Bilinmeyen seçenek: $1"; exit 2 ;;
  esac
done
[ -n "$YEDEK" ] && [ -f "$YEDEK" ] || { echo "Yedek dosyası bulunamadı (--yedek)."; exit 2; }
[[ "$SON_GOC" =~ ^[0-9]{14}$ ]] || { echo "--son-goc 14 haneli sürüm olmalı."; exit 2; }
[[ -z "$BEKLENEN" || "$BEKLENEN" =~ ^[a-z_.=0-9,\ ]+$ ]] || { echo "--beklenen yalnız tablo=sayı çiftleri taşır."; exit 2; }
[ -f scripts/geri-yukleme-provasi.sh ] || { echo "Betik cortex-plus klasöründe çalıştırılmalı."; exit 2; }
docker version --format '{{.Server.Version}}' > /dev/null 2>&1 || { echo "Docker çalışmıyor; Docker Desktop'ı aç."; exit 2; }

export MSYS_NO_PATHCONV=1
PROJE="cortex-prova"
KONTEYNER="supabase_db_${PROJE}"
CLI="supabase@3.6.0"
CALISMA="$(mktemp -d)"
DOKUM="$CALISMA/cortex.dump"
# Docker'a verilen ana makine yolları Windows biçiminde olmalı (Git Bash yolu çevirmesin diye çevirme kapalı).
win() { if command -v cygpath > /dev/null 2>&1; then cygpath -m "$1"; else echo "$1"; fi; }

temizle() {
  echo; echo "== Temizlik"
  (cd "$CALISMA" && npx --yes "$CLI" stop --no-backup --workdir . > /dev/null 2>&1) || true
  docker volume ls --format '{{.Name}}' 2>/dev/null | grep "_${PROJE}$" | xargs -r docker volume rm > /dev/null 2>&1 || true
  [ -f "$DOKUM" ] && { shred -u "$DOKUM" 2>/dev/null || rm -f "$DOKUM"; }
  rm -rf "$CALISMA"
  echo "Geçici veritabanı ve şifresiz döküm silindi."
}
trap temizle EXIT

echo "== Yedek"
ozet_dosyasi="${YEDEK%.dump.*}.sha256"
if [ -f "$ozet_dosyasi" ]; then
  [ "$(sha256sum "$YEDEK" | cut -d' ' -f1)" = "$(cut -d' ' -f1 "$ozet_dosyasi")" ] || { echo "Yedeğin özeti tutmuyor; dosya bozuk ya da eksik."; exit 1; }
  echo "Özet doğrulandı."
else
  echo "Özet dosyası yok; bütünlük doğrulanmadı."
fi
case "$YEDEK" in
  *.dump.age)
    [ -n "$ANAHTAR" ] && [ -f "$ANAHTAR" ] || { echo "Yeni yedek için gizli anahtar dosyası gerekir (--anahtar)."; exit 2; }
    if command -v age > /dev/null 2>&1; then
      age -d -i "$ANAHTAR" -o "$DOKUM" "$YEDEK"
    else
      echo "age kurulu değil; Docker içindeki age kullanılıyor (dosyalar bu bilgisayardan çıkmaz)."
      docker run --rm -v "$(win "$(cd "$(dirname "$YEDEK")" && pwd)"):/y:ro" -v "$(win "$(cd "$(dirname "$ANAHTAR")" && pwd)"):/a:ro" \
        -v "$(win "$CALISMA"):/c" alpine:3 sh -c "apk add -q --no-cache age && age -d -i '/a/$(basename "$ANAHTAR")' -o /c/cortex.dump '/y/$(basename "$YEDEK")'"
    fi ;;
  *.dump.gpg)
    read -r -s -p "Eski yedeğin parolası: " parola; echo
    printf '%s' "$parola" | gpg --batch --quiet --pinentry-mode loopback --passphrase-fd 0 --decrypt --output "$DOKUM" "$YEDEK"
    unset parola ;;
  *.dump) cp "$YEDEK" "$DOKUM" ;;
  *) echo "Tanınmayan yedek uzantısı (.dump.age, .dump.gpg ya da .dump olmalı)."; exit 2 ;;
esac
[ -s "$DOKUM" ] || { echo "Yedek açılamadı."; exit 1; }
echo "Döküm açıldı: $(du -h "$DOKUM" | cut -f1)"

echo "== Geçici veritabanı (Docker, canlıyla aynı Postgres ana sürümü; öteki projelere dokunmaz)"
mkdir -p "$CALISMA/supabase"
sed -e "s/^project_id = .*/project_id = \"${PROJE}\"/" -e 's/^port = 54322/port = 54399/' -e 's/^shadow_port = .*/shadow_port = 54398/' \
    -e 's/^major_version = .*/major_version = 17/' supabase/config.toml > "$CALISMA/supabase/config.toml"
(cd "$CALISMA" && npx --yes "$CLI" db start --workdir . > "$CALISMA/db.log" 2>&1) || { tail -5 "$CALISMA/db.log"; echo "Veritabanı başlatılamadı."; exit 1; }
docker exec "$KONTEYNER" mkdir -p /w/supabase /w/scripts
docker cp supabase/migrations "$KONTEYNER:/w/supabase/" > /dev/null
docker cp supabase/rollback "$KONTEYNER:/w/supabase/" > /dev/null
docker cp scripts/geri-yukleme-provasi.sh "$KONTEYNER:/w/scripts/" > /dev/null
docker cp scripts/goc-sonrasi-dogrulama.sql "$KONTEYNER:/w/scripts/" > /dev/null
docker cp "$(win "$DOKUM")" "$KONTEYNER:/tmp/cortex.dump" > /dev/null
docker exec "$KONTEYNER" bash -c 'sed -i "s/\r$//" /w/scripts/*.sh /w/scripts/*.sql /w/supabase/migrations/*.sql /w/supabase/rollback/*.sql'

echo "== Prova"
docker exec -e PROVA_DB_URL=postgresql://postgres:postgres@127.0.0.1:5432/postgres -e PROVA_DUMP=/tmp/cortex.dump \
  -e PROVA_SON_GOC="$SON_GOC" -e PROVA_BEKLENEN="$BEKLENEN" -e PROVA_GERI_AL=1 -e PROVA_U1="$U1" \
  "$KONTEYNER" bash -c 'cd /w && bash scripts/geri-yukleme-provasi.sh' 2>&1 | grep -v '^WARNING:  no privileges were granted'
