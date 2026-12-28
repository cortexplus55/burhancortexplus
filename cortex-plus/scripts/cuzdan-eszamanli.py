"""10.7. Two requests per synthetic student against the disposable CI database only."""
import asyncio
import json
import os
from pathlib import Path
import subprocess
import time
import uuid

URL = "postgresql://postgres:postgres@127.0.0.1:54322/postgres"
STAGES = (10, 50, 100, 500, 1000)
POOL_SIZE = 12


async def main():
    if (os.getenv("GITHUB_ACTIONS") != "true" or os.getenv("DB_URL") != URL
            or os.getenv("VERCEL_ENV") or os.getenv("CP_FRESH_DB") != "1"):
        raise SystemExit("Yalnız temiz göç işinin yerel veritabanı kullanılabilir.")
    processes = []
    pool = asyncio.Queue()
    async def sql(statement):
        p = await pool.get()
        try:
            p.stdin.write((statement + ";\n\\echo __ok__\n").encode())
            await p.stdin.drain()
            lines = []
            while True:
                line = await asyncio.wait_for(p.stdout.readline(), 25)
                if not line:
                    raise RuntimeError("Yerel veritabanı işlemi durdu.")
                if line.rstrip() == b"__ok__":
                    return [v for v in lines if v]
                lines.append(line.decode().strip())
        finally:
            pool.put_nowait(p)

    try:
        for _ in range(POOL_SIZE):
            p = await asyncio.create_subprocess_exec(
                "psql", "-X", "-qAt", "-v", "ON_ERROR_STOP=1", URL,
                stdin=asyncio.subprocess.PIPE, stdout=asyncio.subprocess.PIPE,
                env={"PATH": os.environ["PATH"], "PGOPTIONS": "-c statement_timeout=20000"})
            processes.append(p)
            pool.put_nowait(p)
        if await sql("SELECT count(*) FROM auth.users") != ["0"]:
            raise RuntimeError("Boş veritabanı gerekli.")
        sessions = await asyncio.gather(*(sql("SELECT pg_backend_pid()") for _ in processes))
        if len({v[0] for v in sessions}) != POOL_SIZE:
            raise RuntimeError("Bağımsız bağlantılar kurulamadı.")
        for n in STAGES:
            ids = [str(uuid.uuid4()) for _ in range(n)]
            values = ",".join(f"('{x}', '{x}@ornek.invalid', now(), '{{}}'::jsonb)" for x in ids)
            await sql("INSERT INTO auth.users(id,email,created_at,raw_user_meta_data) VALUES " + values)
            users = "ARRAY[" + ",".join(f"'{x}'::uuid" for x in ids) + "]"
            await sql("INSERT INTO public.credit_wallets(user_id,bonus_topup_credits) SELECT unnest(" + users +
                      "),20 ON CONFLICT(user_id) DO UPDATE SET bonus_topup_credits=20,period_credits=0")
            async def exercise(i, uid):
                started = time.monotonic()
                key = f"cp-load-{n}"
                query = f"SELECT public.credit_reserve_amount('{uid}','QUIZ_GENERATE',4,'{key}','{{}}'::jsonb)"
                a,b = await asyncio.gather(sql(query), sql(query))
                if a != b or len(a) != 1:
                    raise RuntimeError("Tek istekte iki rezervasyon oluştu.")
                rid = uuid.UUID(a[0])
                action = "credit_commit" if i % 5 else "credit_refund"
                settle = f"SELECT public.{action}('{rid}')"
                await asyncio.gather(sql(settle), sql(settle))
                state = "committed" if i % 5 else "refunded"
                expected = 16 if i % 5 else 20
                result = await sql("SELECT w.bonus_topup_credits,r.status,r.id FROM public.credit_wallets w "
                                   "JOIN public.credit_reservations r ON w.user_id=r.user_id "
                                   f"WHERE w.user_id='{uid}' AND r.idempotency_key='{key}'")
                if result != [f"{expected}|{state}|{rid}"]:
                    raise RuntimeError("Çift tahsilat, hesap karışması veya iade hatası.")
                return rid, (time.monotonic() - started) * 1000
            start = time.monotonic()
            results = await asyncio.gather(*(exercise(i, u) for i,u in enumerate(ids)))
            if len(set(x[0] for x in results)) != n:
                raise RuntimeError("Hesapların rezervasyonları çakıştı.")
            print("wallet_pool", json.dumps(dict(students=n, connections=POOL_SIZE,
                  p95_ms=round(sorted(x[1] for x in results)[(n*95+99)//100-1]),
                  elapsed_ms=round((time.monotonic()-start)*1000),
                  charged=n-n//5, refunded=n//5, double_charges=0)), flush=True)
        # Son aşamada aynı izole veritabanında, bu prova için on yeni yapay hesap aç.
        # Başlangıç denetimleri ve temiz cüzdan provası geçmezse bu bölüme ulaşılmaz.
        root = Path(__file__).resolve().parents[1]
        scope = "20261228200000_credit_reservation_scope.sql"
        checks = [
            """SET cp.rehearsal='synthetic';
               CREATE TEMP TABLE trial_learners AS SELECT gen_random_uuid() id FROM generate_series(1,10);
               INSERT INTO auth.users(id,email,created_at,raw_user_meta_data)
                 SELECT id, id::text || '@ornek.invalid', now(), '{}'::jsonb FROM trial_learners;""",
            (root / "scripts/kesinti-provasi.sql").read_text(),
            (root / "supabase/rollback" / scope).read_text(),
            "SELECT pg_temp.confirm_trial();",
            (root / "supabase/migrations" / scope).read_text(),
        ]
        rehearsal = subprocess.run(
            ["psql", "-X", "-qAt", "-v", "ON_ERROR_STOP=1", URL],
            input="\n".join(checks), text=True, check=True, stdout=subprocess.PIPE, timeout=45,
            env={"PATH": os.environ["PATH"], "PGOPTIONS": "-c statement_timeout=20000"})
        if rehearsal.stdout.strip() != "10":
            raise RuntimeError("Kesinti provasında tüm ders, sınav ve kredi kayıtları korunmadı.")
        print("recovery_trial lessons=10 exams=10 refunds=10", flush=True)
    finally:
        for p in processes:
            p.stdin.close()
        await asyncio.gather(*(p.wait() for p in processes))


if __name__ == "__main__":
    asyncio.run(main())
