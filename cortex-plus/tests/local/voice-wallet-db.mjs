// Crash only this test's own child. The parent owns a disposable loopback
// PostgreSQL cluster. The IPC snapshot substitutes for Redis, never for money.
import assert from "node:assert/strict";
import { fork } from "node:child_process";
import { once } from "node:events";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { tsImport } from "tsx/esm/api";
import { startPracticeDb } from "./practice-postgres.mjs";

const USER = "11111111-1111-4111-8111-111111111111";
const stop = 75;
const here = fileURLToPath(import.meta.url);

async function worker({ snapshot, phase }) {
  const voice = await tsImport("../../src/lib/tutor/realtime/session.ts", import.meta.url);
  const { memoryStore } = await tsImport("../../src/lib/tutor/realtime/store.ts", import.meta.url);
  const store = memoryStore();
  const put = store.put;
  let now = 1800000000000;
  if (snapshot) {
    await put(snapshot);
    await store.setUserSession(USER, snapshot.id);
    now += 180000;
  }
  // Each acknowledgement means the separate receiver has persisted this update.
  const exchange = async msg => {
    const reply = once(process, "message");
    process.send(msg);
    return (await reply)[0];
  };
  const service = {
    rpc: async (name, args) => {
      const data = await exchange({ name, args });
      if (phase === "debit" && args.p_metadata?.minute === 2) process.exit(stop);
      if (phase === "refund" && name === "refund_user_credits") process.exit(stop);
      return { data, error: null };
    },
  };
  store.put = async state => {
    if (phase === "outage" && state.minutes.length === 2) return false;
    await exchange({ state });
    return put(state);
  };
  const deps = voice.defaultRealtimeDeps({
    store, apiKey: "local-test-only", now: () => now, schedule: () => {}, gift: undefined,
    access: async () => ({kind:"paid"}), balance: () => exchange({name:"balance"}),
    loadContext: async () => ({instructions:"", seedHistory:[], greeting:"Merhaba"}),
    saveConversation: async () => { throw Error("unexpected transcript"); },
  });
  const ok = ({body}) => { assert.equal(body.ok,true,JSON.stringify(body)); return body; };
  const call = (fn, body) => fn(service,deps,{userId:USER,body}).then(ok);
  if (snapshot) {
    const next = await call(voice.createVoiceSession,{activeBilling:true});
    const result = await call(voice.connectRealtimeSession,{sessionId:next.sessionId});
    assert.equal(result.balance,85);
    const closed = {sessionId:snapshot.id, reason:"disconnected", connected:true, turns:[]};
    for (let i=0;i<2;i++) {
      const end = await call(voice.endRealtimeSession,closed);
      assert.equal(end.chargedMinutes,1);
      assert.equal(end.seconds,60);
    }
    return;
  }
  const {sessionId} = await call(voice.createVoiceSession,{activeBilling:true});
  await call(voice.connectRealtimeSession,{sessionId});
  await call(voice.setRealtimeActivity,{sessionId,sequence:1,active:true});
  now += 60000;
  await call(voice.setRealtimeActivity,{sessionId,sequence:2,active:false});
  now += 120000;
  const auth = await voice.authorizeVoiceReply(service,deps,USER,sessionId,new AbortController().signal,"deliver");
  assert.equal(auth.ok,phase === "permission");
  process.exit(stop);
}

const quote = text => "'" + String(text).replaceAll("'", "''") + "'";
function schema() {
  const source = file => readFileSync("supabase/migrations/" + file + ".sql","utf8");
  const init = source("20250825120000_init");
  const wallet = source("20261203120000_merkezi_kredi_sistemi");
  const slice = (s,a,b) => {
    assert.ok(s.indexOf(a)>=0 && s.indexOf(b)>s.indexOf(a));
    return s.slice(s.indexOf(a),s.indexOf(b));
  };
  return [
    slice(init,"CREATE TABLE public.credit_wallets","CREATE TABLE public.payments"),
    slice(source("20260923120001_uat_credit_atomicity"), "ALTER TABLE public.credit_ledger", "-- UAT hardening"),
    "ALTER TABLE credit_reservations ADD COLUMN free_spent integer NOT NULL DEFAULT 0;",
    "CREATE FUNCTION public.is_admin(uuid) RETURNS boolean LANGUAGE sql AS $$ SELECT false $$;",
    "CREATE TABLE admin_free_preview(user_id uuid PRIMARY KEY);",
    slice(wallet,"ALTER TABLE public.credit_wallets","CREATE OR REPLACE FUNCTION public.grant_welcome_credits"),
    slice(wallet,"CREATE OR REPLACE FUNCTION public.credit_commit","REVOKE ALL ON FUNCTION public.welcome_credit_amount"),
    source("20261228200000_credit_reservation_scope"),
    source("20261229094000_stale_board_refund"),
    slice(source("20261211170000_tahta_dersleri"), "CREATE TABLE IF NOT EXISTS public.board_lessons", "ALTER TABLE public.board_lessons"),
    "INSERT INTO auth.users(id) VALUES ('"+USER+"'); INSERT INTO profiles(id) VALUES ('"+USER+"');",
    "INSERT INTO credit_wallets(user_id,period_credits,period_credits_total,period_expires_at,bonus_topup_credits) "+
      "VALUES ('"+USER+"',20,20,now()+interval '1 day',80);",
  ].join("\n");
}

async function run(scenario) {
  const db = startPracticeDb();
  try {
    db.sql(schema());
    const pools = () => db.sql("SELECT period_credits,bonus_topup_credits FROM credit_wallets WHERE user_id='"+USER+"';");
    if (scenario === "board") {
      await (await import("./board-wallet-db.mjs")).checkBoard(db,USER);
      return;
    }
    let snapshot;
    const use = ({ state, name, args }) => {
      if (state) {
        assert.equal(state.userId, USER);
        if (!snapshot || state.id === snapshot.id) snapshot = state;
        return true;
      }
      if (name === "balance") return pools().split("|").reduce((sum,n)=>sum+Number(n),0);
      assert.equal(args.p_user_id,USER);
      if (name === "deduct_user_credits") {
        assert.equal(args.p_feature_key,"live_voice_minute");
        assert.equal(args.p_amount,15);
        assert.equal(args.p_idempotency_key,"live_voice:"+snapshot.id+":min:"+args.p_metadata.minute);
        return JSON.parse(db.sql("SELECT deduct_user_credits('"+USER+"',15,'live_voice_minute',"+
          quote(args.p_idempotency_key)+","+quote(JSON.stringify(args.p_metadata))+"::jsonb);"));
      }
      assert.equal(name,"refund_user_credits");
      assert.equal(args.p_original_idempotency_key,"live_voice:"+snapshot.id+":min:2");
      return JSON.parse(db.sql("SELECT refund_user_credits('"+USER+"',"+quote(args.p_original_idempotency_key)+","+quote(args.p_reason)+");"));
    };
    async function child(phase) {
      const processUnderTest = fork(here, [], {
        execArgv: ["--conditions=react-server","--import",fileURLToPath(new URL("loopback-only.mjs",import.meta.url))],
        env: {PATH:process.env.PATH, LANG:"C.UTF-8"}, timeout:60000,
      });
      const done = once(processUnderTest, "exit");
      let failure;
      processUnderTest.on("message", msg => {
        try { processUnderTest.send(use(msg)); }
        catch (error) {
          failure = error;
          processUnderTest.disconnect();
        }
      });
      processUnderTest.send({snapshot,phase});
      const exited = await done;
      if (failure) throw failure;
      assert.deepEqual(exited,[phase==="reopen"?0:stop,null],phase);
    }
    await child(scenario);
    assert.equal(pools(),"0|70");
    assert.equal(snapshot[scenario==="permission"?"awaitingActivity":"pendingDebit"],2);
    db.restart();
    if (scenario==="debit") {
      await child("refund");
      assert.equal(pools(),"5|80");
      db.restart();
    }
    await child("reopen");
    assert.equal(pools(),"5|80");
    assert.equal(db.sql("SELECT count(*) FILTER (WHERE entry_type='debit'),count(*) FILTER (WHERE entry_type='refund'),sum(delta) FROM credit_ledger;"),"2|1|-15");
    console.log("PASS voice",scenario,"new process, PostgreSQL restart, two debits and one refund to original pools, 60 s");
  } finally { db.close(); }
}
if (process.send) {
  const [data] = await once(process,"message");
  await worker(data);
  process.disconnect();
} else {
  for (const scenario of ["board","debit","outage","permission"]) await run(scenario);
}
