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


async def check_board_writers(sql, user):
    """The old server generates a different UUID on every resend."""
    def key():
        return f"board:{user}:{uuid.uuid4()}"

    def legacy():
        return f"""DO $$ BEGIN
          PERFORM public.credit_reserve_amount('{user}', 'BOARD_LESSON_GENERATE', 5,
            '{key()}', '{{"feature":"board_lesson","quantity":1}}'::jsonb);
          RAISE EXCEPTION 'legacy debit accepted';
        EXCEPTION WHEN raise_exception THEN
          IF SQLERRM <> 'board_update_required' THEN RAISE; END IF;
        END $$"""

    async def check_balance(expected, debits):
        result = await sql(f"""SELECT period_credits+bonus_topup_credits,
          (SELECT count(*) FROM public.credit_ledger WHERE user_id='{user}'
             AND action_code='BOARD_LESSON_GENERATE' AND delta<0)
          FROM public.credit_wallets WHERE user_id='{user}'""")
        if result != [f"{expected}|{debits}"]:
            raise RuntimeError("Tahta bakiyesi veya kesinti sayısı hatalı.")

    before = int((await sql(f"SELECT period_credits+bonus_topup_credits FROM public.credit_wallets WHERE user_id='{user}'"))[0])
    await asyncio.gather(*(sql(legacy()) for _ in range(POOL_SIZE)))
    await check_balance(before, 0)
    current = f"SELECT public.credit_reserve_board_v2('{user}',5,'{key()}')"
    calls = await asyncio.gather(*(sql(current) for _ in range(POOL_SIZE)), *(sql(legacy()) for _ in range(POOL_SIZE)))
    rid = uuid.UUID(calls[0][0])
    if any(result != [str(rid)] for result in calls[:POOL_SIZE]):
        raise RuntimeError("Aynı tahta birden çok kez ayrıldı.")
    await sql(f"SELECT public.credit_commit('{rid}')")
    # Response lost after commit. Neither an old retry nor a new replay may debit.
    await asyncio.gather(sql(legacy()), sql(current))
    await check_balance(before - 5, 1)
    other = f"SELECT public.credit_reserve_board_v2('{user}',5,'{key()}')"
    second = uuid.UUID((await sql(other))[0])
    await check_balance(before - 10, 2)
    await sql(f"SELECT public.credit_refund('{second}')")
    await sql(f"""DO $$ BEGIN
      PERFORM {other.removeprefix("SELECT ")};
      RAISE EXCEPTION 'refunded request reopened';
    EXCEPTION WHEN raise_exception THEN
      IF SQLERRM <> 'board_request_closed' THEN RAISE; END IF;
    END $$""")
    await check_balance(before - 5, 2)
    print(f"board_trial old_blocked={2*POOL_SIZE+1} simultaneous_replays={POOL_SIZE} "
          "first_debits=1 distinct_refunded=1 net_credits=5", flush=True)


async def check_podcast_writers(sql, user):
    """A delayed writer can have passed the route check before the refund."""
    # Eski sunucu, yeni durum sorgusunu bile rastgele bir anahtarla üretime çeviriyordu.
    legacy = f"""DO $$ BEGIN
      PERFORM public.credit_reserve_amount('{user}','PODCAST_GENERATE',15,
        'studio-podcast:{user}:{uuid.uuid4()}');
      RAISE EXCEPTION 'legacy studio podcast charged';
    EXCEPTION WHEN raise_exception THEN
      IF SQLERRM <> 'podcast_update_required' THEN RAISE; END IF;
    END $$"""
    await sql(legacy)
    key = f"studio-podcast:request:{user}:{uuid.uuid4()}"
    reserve = f"public.credit_reserve_amount('{user}','PODCAST_GENERATE',15,'{key}')"
    calls = await asyncio.gather(*(sql("SELECT " + reserve) for _ in range(2)))
    rid = uuid.UUID(calls[0][0])
    if calls[0] != calls[1]:
        raise RuntimeError("Aynı podcast birden çok kez ayrıldı.")
    await sql(f"SELECT public.credit_refund('{rid}')")
    delayed = f"""DO $$ BEGIN
      PERFORM {reserve};
      RAISE EXCEPTION 'refunded podcast reopened';
    EXCEPTION WHEN raise_exception THEN
      IF SQLERRM <> 'podcast_request_closed' THEN RAISE; END IF;
    END $$"""
    await asyncio.gather(sql(delayed), sql(delayed))
    result = await sql(f"""SELECT r.status, r.attempt, w.bonus_topup_credits,
      (SELECT count(*) FROM public.credit_ledger WHERE user_id='{user}' AND action_code='PODCAST_GENERATE')
      FROM public.credit_reservations r JOIN public.credit_wallets w USING(user_id)
      WHERE r.user_id='{user}' AND r.id='{rid}' AND r.idempotency_key='{key}'""")
    if result != ["refunded|1|20|2"]:
        raise RuntimeError("İadeden sonra podcast anahtarı, bakiye veya defter değişti.")
    print("podcast_trial simultaneous=2 delayed=2 debits=1 refunds=1 net_credits=0", flush=True)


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
        await check_board_writers(sql, ids[-1])
        await check_podcast_writers(sql, ids[-5])
        # K069 / 10.6. Sağlayıcı çağrısı yok. Üç farklı siparişte bağımsız
        # bağlantılar aynı ödemeyi yazmaya çalışır. Yalnız biri teslim etmeli.
        for i, channel in enumerate(("PAYTR", "PLAY_STORE", "APP_STORE")):
            user = ids[i]
            before = int((await sql(f"SELECT bonus_topup_credits FROM credit_wallets WHERE user_id='{user}'"))[0])
            key = uuid.uuid4().hex
            event_hash = key + key
            plan_id = "(SELECT id FROM public.plans WHERE slug='ek-kredi-200')"
            if channel == "PAYTR":
                order = "cp" + key[:28]
                receipt = "{}"
                await sql("INSERT INTO public.payments(user_id,beneficiary_user_id,plan_id,merchant_oid,amount_try) "
                          f"VALUES ('{user}', '{user}', {plan_id}, '{order}', 19900)")
                decline = f"SELECT public.finalize_paytr_payment('{order}','decline-{key}','failed')->>'result'"
                if await sql(decline) != ["failed"]:
                    raise RuntimeError("Önceki ret kaydedilmedi.")
            else:
                order = "RC" + key
                receipt = json.dumps(dict(provider="revenuecat", event_id=key, transaction_id=key, store=channel,
                                          environment="SANDBOX", product_id="ek_kredi_200", type="NON_RENEWING_PURCHASE"))
                reserve = (f"SELECT public.reserve_store_purchase('{user}', {plan_id}, '{order}',"
                           f"'{event_hash}', '{receipt}'::jsonb)->>'result'")
                reserved = await asyncio.gather(*(sql(reserve) for _ in processes))
                if reserved.count(["reserved"]) != 1 or reserved.count(["existing"]) != POOL_SIZE - 1:
                    raise RuntimeError("Mağaza siparişi veya fişi birden fazla kez açıldı.")
            deliver = (f"SELECT public.finalize_paytr_payment('{order}',"
                       f"'{event_hash}', 'success', '{receipt}'::jsonb)->>'result'")
            results = await asyncio.gather(*(sql(deliver) for _ in processes))
            if results.count(["completed"]) != 1 or results.count(["already_processed"]) != POOL_SIZE - 1:
                raise RuntimeError("Aynı sipariş için tek teslim doğrulanamadı.")
            proof = await sql(f"""
              SELECT p.status, w.bonus_topup_credits, l.amount, e.payload_hash
                FROM public.payments p
                JOIN public.credit_wallets w ON w.user_id=p.user_id
                JOIN public.credit_ledger l ON l.user_id=p.user_id AND l.entry_type='topup_grant'
                  AND l.idempotency_key='paytr:'||p.merchant_oid AND l.metadata->>'payment_id'=p.id::text
                JOIN public.payment_webhook_events e ON e.merchant_oid=p.merchant_oid
                  AND e.status='success' AND e.processed_at IS NOT NULL
               WHERE p.user_id='{user}' AND p.beneficiary_user_id='{user}' AND p.merchant_oid='{order}'""")
            if proof != [f"paid|{before + 200}|200|{event_hash}"]:
                raise RuntimeError("Sipariş, fiş ve cüzdan uyuşmuyor.")
            print(f"payment_trial channel={channel} requests={POOL_SIZE} deliveries=1 credits=200", flush=True)
        # K030. İki telefondan ve tekrar denemelerinden gelen aynı isteği ayrı bağlantılarda çalıştır.
        prep = uuid.uuid4()
        await sql(f"INSERT INTO public.exam_preps(id,user_id,exam_type,title) VALUES ('{prep}','{ids[0]}','TYT','Tekrar')")
        await sql("INSERT INTO public.exam_prep_nodes(exam_prep_id,kind,title,day_index,sort_order,status) "
                  f"VALUES ('{prep}','lesson','Sonraki ders',1,2,'locked')")
        meta = json.dumps({"adaptiveReason": "mock", "mockReview": {
            "examId": str(uuid.uuid4()), "firstQuestionId": str(uuid.uuid4())}})
        repeat = f"""DO $$ DECLARE hit text; BEGIN
          PERFORM public.exam_path_insert_after('{prep}', 1, 'focused', 'Tek soru', 1, '{meta}'::jsonb);
        EXCEPTION WHEN unique_violation THEN
          GET STACKED DIAGNOSTICS hit = CONSTRAINT_NAME;
          IF hit IS DISTINCT FROM 'exam_nodes_open_mock_review_key' THEN RAISE; END IF;
        END $$"""
        await asyncio.gather(*(sql(repeat) for _ in range(POOL_SIZE)))
        ordered = await sql(f"SELECT kind,sort_order FROM public.exam_prep_nodes WHERE exam_prep_id='{prep}' ORDER BY sort_order")
        if ordered != ["focused|2", "lesson|3"]:
            raise RuntimeError("Aynı tekrar birden fazla eklendi veya mevcut ders sırası kaydı.")
        print(f"review_trial requests={POOL_SIZE} new_nodes=1 existing_lesson_position=3", flush=True)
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
