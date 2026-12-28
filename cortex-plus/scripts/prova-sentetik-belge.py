"""K096. Yalnız geçici CI veritabanı ve yerel örnek dosyalarla kurtarma provası."""
import json
import os
from pathlib import Path
import subprocess
import sys
from zipfile import ZipFile

LOCAL = "postgresql://postgres:postgres@127.0.0.1:54322/postgres"
USERS = [f"00000000-0000-4000-8000-{n:012}" for n in range(1, 5)]
KEYS = [f"{owner}/sentetik-{n}.pdf" for owner in USERS[:3] for n in (1, 2)]


def pdf(key):
    # İki sayfa ve 1000 bayt, prova-sentetik-veri.sql satırlarıyla aynı.
    objects = [
        "<< /Type /Catalog /Pages 2 0 R >>",
        "<< /Type /Pages /Count 2 /Kids [4 0 R 6 0 R] >>",
        "<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>",
    ]
    for n in (1, 2):
        content = f"BT /F1 10 Tf 10 150 Td (Sentetik sayfa {n}) Tj ET\n"
        objects += [
            "<< /Type /Page /Parent 2 0 R /MediaBox [0 0 240 180] "
            f"/Resources << /Font << /F1 3 0 R >> >> /Contents {3 + 2*n} 0 R >>",
            f"<< /Length {len(content)} >>\nstream\n{content}endstream",
        ]
    body = f"%PDF-1.4\n% {key}\n"
    offsets = []
    for idx, obj in enumerate(objects, 1):
        offsets.append(len(body))
        body += f"{idx} 0 obj\n{obj}\nendobj\n"
    start = len(body)
    body += "xref\n0 8\n0000000000 65535 f \n"
    body += "".join(f"{off:010} 00000 n \n" for off in offsets)
    body += f"trailer\n<< /Size 8 /Root 1 0 R >>\nstartxref\n{start}\n"
    result = (body.ljust(994, " ") + "%%EOF\n").encode("ascii")
    if len(result) != 1000:
        raise ValueError("Örnek dosya boyutu geçersiz")
    return result


def visible(owner=None):
    if os.environ.get("PROVA_DB_URL") != LOCAL:
        raise ValueError("Yalnız yerel geçici veritabanı")
    role = ""
    if owner:
        if owner not in USERS:
            raise ValueError("Sentetik öğrenci gerekli")
        claims = json.dumps({"role": "authenticated", "sub": owner})
        role = f"""SET LOCAL ROLE authenticated;
            SET LOCAL "request.jwt.claim.sub" = '{owner}';
            SET LOCAL "request.jwt.claims" = '{claims}';"""
    query = f"""BEGIN READ ONLY;
        {role}
        SELECT storage_path FROM public.documents
        WHERE size_bytes = 1000 AND mime_type = 'application/pdf'
          AND split_part(storage_path, '/', 1) = user_id::text
        ORDER BY storage_path;
        ROLLBACK;"""
    return subprocess.check_output(
        ["psql", LOCAL, "-XqAt", "-v", "ON_ERROR_STOP=1", "-c", query], text=True
    ).splitlines()


def check_access():
    if sorted(visible()) != sorted(KEYS):
        raise ValueError("Dosya ile veritabanı eşleşmedi")
    # İlk hesap yönetici. İkinci, üçüncü ve dosyasız dördüncü hesaplar öğrenci.
    for owner in USERS[1:]:
        if sorted(visible(owner)) != sorted(k for k in KEYS if k.startswith(owner + "/")):
            raise ValueError("Hesaplar arası belge erişimi tutmuyor")


def run(mode, root):
    archive = root / "sentetik-belgeler.zip"
    check_access()
    if mode == "save":
        with ZipFile(archive, "x") as z:
            for key in KEYS:
                z.writestr(key, pdf(key))
        print("K096 · Altı örnek PDF ayrı arşive yazıldı, kaynak erişimi doğrulandı.")
    elif mode == "check":
        with ZipFile(archive) as z:
            if sorted(z.namelist()) != sorted(KEYS):
                raise ValueError("Eksik ya da fazladan dosya")
            for key in KEYS:
                # Yol yalnız sabit örneklerden gelir. Arşivde verilen yolu açma.
                out = root / "kurtarilan" / key
                out.parent.mkdir(mode=0o700, parents=True, exist_ok=True)
                with out.open("xb") as target:
                    target.write(z.read(key))
                if out.read_bytes() != pdf(key):
                    raise ValueError("PDF içeriği değişti")
        print("K096 · Altı PDF birebir geri geldi. Üç öğrenci için belge satır izinleri doğrulandı.")
    else:
        raise ValueError("save veya check gerekli")


if __name__ == "__main__":
    run(sys.argv[1], Path(os.environ["RUNNER_TEMP"]) / "yedek")
