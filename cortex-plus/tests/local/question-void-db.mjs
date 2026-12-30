// PostgreSQL 17 on loopback. Two synthetic students, an unrelated reviewer.
// Real wallet and report functions with a minimal subset of the parent schema.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { startPracticeDb } from "./practice-postgres.mjs";

const source = (name, dir = "migrations") => readFileSync("supabase/" + dir + "/" + name + ".sql", "utf8");
const migration = "20261229032000_question_void";
const init = source("20250825120000_init");
const wallet = source("20261203120000_merkezi_kredi_sistemi");
const cut = (s, a, b) => {
  assert.ok(s.indexOf(a) >= 0 && s.indexOf(b) > s.indexOf(a));
  return s.slice(s.indexOf(a), s.indexOf(b));
};
const id = n => "'10000000-0000-4000-8000-" + String(n).padStart(12,"0") + "'";
const [a,b,expert,pool,similar] = [1,2,3,4,5].map(id);
function parents() {
  return [
    cut(init,"CREATE TABLE public.credit_wallets","CREATE TABLE public.payments"),
    cut(source("20260923120001_uat_credit_atomicity"), "ALTER TABLE public.credit_ledger", "-- UAT hardening"),
    "ALTER TABLE credit_reservations ADD COLUMN free_spent integer NOT NULL DEFAULT 0;",
    "CREATE FUNCTION public.is_admin(uuid) RETURNS boolean LANGUAGE sql AS $$ SELECT $1="+expert+" $$;",
    "CREATE TABLE admin_free_preview(user_id uuid PRIMARY KEY);",
    cut(wallet,"ALTER TABLE public.credit_wallets","CREATE OR REPLACE FUNCTION public.grant_welcome_credits"),
    cut(wallet,"CREATE OR REPLACE FUNCTION public.credit_commit","REVOKE ALL ON FUNCTION public.welcome_credit_amount"),
    source("20261228200000_credit_reservation_scope"),
    cut(init,"CREATE TABLE public.practice_exams","CREATE TABLE public.weak_topics"),
    cut(source("20260830160000_exam_item_reviews"),"CREATE TABLE IF NOT EXISTS public.practice_exam_item_reviews","CREATE INDEX"),
    source("20261031191000_question_reports"),
    "ALTER TABLE practice_exams ADD COLUMN blueprint jsonb, ADD COLUMN started_at timestamptz, ADD COLUMN deadline_at timestamptz;",
    "ALTER TABLE practice_exam_attempts ADD COLUMN answers jsonb, ADD COLUMN flagged_ids uuid[], ADD COLUMN topic_report jsonb, ADD COLUMN duration_seconds integer;",
    source("20261228183000_exam_handoff"),
    "CREATE TABLE item_responses(item_id uuid, user_id uuid);",
    "ALTER TABLE practice_exam_questions ADD COLUMN correct_answers jsonb, ADD COLUMN explanation text;",
    "ALTER TABLE practice_exam_item_reviews ADD COLUMN points_earned numeric, ADD COLUMN points_max numeric, ADD COLUMN verdict text, ADD COLUMN feedback jsonb;",
    "ALTER TABLE exam_prep_node_attempts ADD COLUMN answers jsonb, ADD COLUMN updated_at timestamptz DEFAULT now();",
    "CREATE TABLE mistake_entries(user_id uuid, source_question_id uuid, source_ref text, mastered_at timestamptz);",
    "CREATE TABLE item_bank(id uuid PRIMARY KEY,status text,qa jsonb,stem text,choices jsonb);",
    source("20261103180000_practice_exam_questions_pool_item"),
    "INSERT INTO auth.users(id) VALUES ("+a+"),("+b+"),("+expert+"); INSERT INTO profiles(id) SELECT id FROM auth.users;",
    "INSERT INTO credit_wallets(user_id,period_credits,period_credits_total,period_expires_at,bonus_topup_credits) "+
      "VALUES ("+a+",2,2,now()+interval '1 day',98),("+b+",2,2,now()+interval '1 day',98);",
    "INSERT INTO item_bank VALUES ("+pool+",'verified','{}','Hangisi çift?', '[\"2\",\"4\",\"5\"]'),"+
      "("+similar+",'verified','{}','Hangisi çift?', '[\"2\",\"4\",\"5\"]');",
  ].join("\n");
}
const db=startPracticeDb(), {sql}=db;
function exam(n,u,mode,item=pool,count=3,open=false) {
  const e=id(n), key="'test-exam-"+n+"'";
  const charge=mode==="paid" ? sql("SELECT credit_reserve_amount("+u+",'PRACTICE_EXAM_GENERATE',12,"+key+");") : null;
  const meta = {questionCount:count,...(charge ? {cpQuestionCharge:{reservationId:charge,policy:"equal-v1"}} :
    mode==="free" ? {pool:true,cpQuestionCharge:{policy:"pool-free-v1"}} : {})};
  sql("INSERT INTO practice_exams(id,user_id,title,blueprint) VALUES ("+e+","+u+",'sentetik','"+JSON.stringify(meta)+"');");
  for(let j=0;j<count;j++){
    const opt = u===a ? '["2","4","5"]' : '["5","2","4"]';
    sql("INSERT INTO practice_exam_questions(id,exam_id,question_text,options,correct_answer,correct_answers,sort_order,pool_item_id) VALUES("+
      id(n+j+1)+","+e+",'"+(j?"Bağımsız "+j:"Hangisi çift?")+"','"+opt+"','2','[\"2\"]',"+j+","+(j?"NULL":item)+");");
  }
  if(charge){
    assert.equal(sql("SELECT count(*) FROM exam_question_charges WHERE exam_id="+e+";"),"0");
    sql("SELECT credit_commit('"+charge+"');");
    assert.equal(sql("SELECT count(*) FROM exam_question_charges WHERE exam_id="+e+";"),String(count));
  }
  if(open)return;
  for(const [idx,score] of [[7,33],[8,100]]){
    sql("INSERT INTO practice_exam_attempts(id,exam_id,user_id,score,completed_at) VALUES("+id(n+idx)+","+e+","+u+","+score+",now());"+
      "INSERT INTO practice_exam_item_reviews(attempt_id,question_id,points_earned,points_max,is_correct) SELECT "+
      id(n+idx)+",id,(sort_order=1)::integer,1,sort_order=1 FROM practice_exam_questions WHERE exam_id="+e+";");
  }
  sql("INSERT INTO question_reports(id,user_id,source,target_id,question_ref,reason,question_snapshot,issue_kind) SELECT "+
    id(n+9)+","+u+",'mock',exam_id,id::text,'options',jsonb_build_object('text',question_text,'options',options,'poolItemId',pool_item_id),'uncertain'"+
    " FROM practice_exam_questions WHERE id="+id(n+1)+";");
}
const review=(n,who=expert,decision="void")=>"SELECT to_json(review_question_void("+id(n+9)+","+who+",'"+decision+"','2 ve 4 çift sayıdır.'));";
const state=()=>sql("SELECT status FROM item_bank WHERE id="+pool+"; SELECT count(*) FROM credit_ledger WHERE entry_type='refund' AND metadata->>'reason'='question_void';"+
  "SELECT score FROM practice_exam_attempts WHERE id IN ("+id(17)+","+id(27)+") ORDER BY id;");
const denied = (cmd,pattern) => assert.throws(()=>sql(cmd),e=>pattern.test(e.stderr));
try{
  sql(parents());
  sql(source("20261231021000_exam_first_start"));
  const verify = readFileSync("scripts/goc-sonrasi-dogrulama.sql", "utf8");
  const check = "SELECT tamam FROM (VALUES " + cut(verify,"(65, 'exam_first_start'", "\n)\nSELECT goc") +
    ") AS checks(sira,goc,kontrol,tamam,deger);";
  const fallback = cut(source("20261217_bekleyen_gocler_geri_al","rollback"),
    "-- ── 20261231021000_exam_first_start", "-- ── 20261230183100_prep_podcast_position");
  assert.equal(sql(check),"t");
  for (const [table,guard] of [["practice_exams","check_first_exam_start"],["practice_exam_attempts","protect_exam_handoff"]]) {
    const disabled="BEGIN; ALTER TABLE "+table+" DISABLE TRIGGER "+guard+";";
    assert.equal(sql(disabled+check+"ROLLBACK;"),"f");
    denied(disabled+fallback,/Sınav koruması eksik/);
  }
  assert.equal(sql(fallback+check),"t");
  sql(source(migration));
  exam(10,a,"paid");exam(20,b,"paid");exam(30,a,"legacy");exam(40,b,"free");
  exam(50,b,"paid",similar);exam(60,b,"paid",pool,5);
  const quiz = JSON.stringify({type:"quiz",questions:[
    {text:"Hangisi çift?",poolItemId:pool.slice(1,-1),options:["4","2","5"],correct:["2"]},
    {text:"Benzer",poolItemId:similar.slice(1,-1),options:["4","2","5"],correct:["2"]}]});
  sql("INSERT INTO exam_preps(id,user_id,exam_type) VALUES("+id(81)+","+b+",'YKS');"+
    "INSERT INTO exam_prep_nodes(id,exam_prep_id,kind,title) VALUES("+id(82)+","+id(81)+",'quiz','test');"+
    "INSERT INTO exam_prep_node_attempts(id,node_id,exam_prep_id,user_id,payload,answers,status,score,total) VALUES("+
    id(83)+","+id(82)+","+id(81)+","+b+",'"+quiz+"','{}','completed',0,2);");
  assert.equal(state(),"verified\n0\n33\n33");
  denied("SET ROLE authenticated;"+review(10),/permission denied/);
  denied("SET ROLE service_role; SELECT settle_void_share("+id(19)+","+id(10)+","+id(11)+","+a+");",/permission denied/);
  denied(review(10,a),/independent_review_required/);
  sql("UPDATE practice_exam_questions SET question_text='Yeni soru' WHERE id="+id(11)+";");
  denied(review(10),/question_changed/);
  sql("UPDATE practice_exam_questions SET question_text='Hangisi çift?' WHERE id="+id(11)+";");
  // Failure after a wallet update aborts both users, the score, the report and the pool change.
  sql("CREATE FUNCTION stop_fixture() RETURNS trigger LANGUAGE plpgsql AS $$BEGIN RAISE EXCEPTION 'test_interrupted'; END$$;"+
    "CREATE TRIGGER stop_fixture BEFORE INSERT ON credit_ledger FOR EACH ROW WHEN (NEW.entry_type='refund' AND NEW.user_id="+b+") EXECUTE FUNCTION stop_fixture();");
  denied(review(10),/test_interrupted/);
  assert.equal(state(),"verified\n0\n33\n33");
  sql("DROP TRIGGER stop_fixture ON credit_ledger;");
  // Yalnız bir inceleme iki hesapta da çalışır. İkinci bağlantı aynı gönderiyi yineler.
  assert.equal(await db.competing(review(10),review(10)),"already");
  assert.equal(sql("SELECT count(*) FROM question_void_audits;"),"1");
  assert.equal(sql("SELECT score,payload->'questions'->0->>'voided',payload->'questions'->1->>'voided' FROM exam_prep_node_attempts;"),"1|true|");
  assert.equal(state(),"rejected\n2\n67\n67");
  assert.equal(sql(review(20)),'"void"');
  db.restart();
  assert.equal(sql(review(10)),'"already"');
  assert.equal(state(),"rejected\n2\n67\n67");
  assert.equal(sql("SELECT count(*),sum(delta) FROM credit_ledger WHERE entry_type='refund';"),"2|8");
  assert.equal(sql("SELECT period_credits,bonus_topup_credits FROM credit_wallets WHERE user_id="+a+";"),"2|90");
  assert.equal(sql("SELECT status,count(*) FROM question_void_settlements GROUP BY 1 ORDER BY 1;"),"free|1\nrefunded|2\nreview|3");
  assert.equal(sql("SELECT score FROM practice_exam_attempts WHERE id IN ("+id(18)+","+id(28)+","+id(57)+") ORDER BY id;"),"100\n100\n33");
  assert.equal(sql("SELECT status FROM item_bank WHERE id="+similar+";"),"verified");
  denied("UPDATE item_bank SET status='verified' WHERE id="+pool+";",/question_voided/);
  denied("SELECT refund_user_credits("+a+",(SELECT ledger_key FROM credit_reservations WHERE user_id="+a+"),'repeat');",/exam_refund_reconciliation_required/);
  // Kaynak havuzu olmayan üretimde kimlik tek kâğıtla sınırlı.
  exam(90,b,"paid","NULL");
  assert.equal(sql(review(90,expert,"reject")),'"rejected"');
  assert.equal(sql("SELECT score FROM practice_exam_attempts WHERE id="+id(97)+";"),"33");
  denied(review(90),/review_conflict/);
  exam(100,a,"paid","NULL");
  sql("SELECT refund_user_credits("+a+",(SELECT ledger_key FROM credit_reservations WHERE idempotency_key='test-exam-100'),'whole');");
  assert.equal(sql(review(100)),'"void"');
  assert.equal(sql("SELECT status FROM question_void_settlements WHERE target_id="+id(100)+";"),"previous_refund");
  sql(source(migration,"rollback"));
  denied("SET ROLE service_role;"+review(10),/permission denied/);
  sql(source(migration));
  assert.equal(sql(review(10)),'"already"');
  assert.equal(state(),"rejected\n2\n67\n67");
  // İki açık kâğıt. Anahtar önce okundu, inceleme bundan sonra kesinleşiyor.
  function openPaper(n,u,count,item=similar) {
    exam(n,u,"paid",item,count,true);
    const runnerId=id(n+6).slice(1,-1);
    const transition=(action,values={})=>JSON.parse(sql("SELECT exam_session_transition("+u+","+id(n)+",'"+action+"','"+
      JSON.stringify({runnerId,...values})+"');"));
    const {lease}=transition("start");
    const draft=transition("claim",{lease,sequence:1,answers:{[id(n+1).slice(1,-1)]:"4"}});
    assert.equal(draft.code,"ok");
    const reviews=JSON.parse(sql("SELECT json_agg(json_build_object('question_id',id,'user_answer','4','points_earned',0,"+
      "'points_max',1,'is_correct',false,'verdict','yanlis') ORDER BY sort_order) FROM practice_exam_questions WHERE exam_id="+
      id(n)+" AND correct_answer='2';"));
    assert.equal(reviews.length,count);
    const commit=rows=>"commit_exam_submission("+u+","+id(n)+",'"+draft.token+"','"+
      JSON.stringify({score:0,answers:draft.answers,topic_report:[]})+"','"+JSON.stringify(rows)+"')";
    return {commit,reviews,transition,draft};
  }
  const mixed=openPaper(110,a,2), single=openPaper(120,b,1);
  sql("CREATE FUNCTION stale_paper() RETURNS text LANGUAGE plpgsql AS $$ BEGIN PERFORM pg_advisory_xact_lock(441); "+
    "RETURN "+mixed.commit(mixed.reviews)+"::text; EXCEPTION WHEN SQLSTATE 'P0440' THEN RETURN 'void_conflict'; END; $$;");
  const stale=await db.competing("SELECT pg_advisory_xact_lock(441);"+review(50),"SELECT to_json(stale_paper());");
  console.log("K044 stale commit",stale,"reviews",sql("SELECT count(*) FROM practice_exam_item_reviews WHERE question_id="+id(111)+";"));
  assert.equal(stale,"void_conflict");
  assert.equal(sql("SELECT count(*) FROM practice_exam_attempts WHERE exam_id="+id(110)+" AND completed_at IS NOT NULL;"),"0");
  assert.equal(sql("SELECT count(*) FROM practice_exam_item_reviews WHERE question_id="+id(111)+";"),"0");
  const valid=mixed.reviews.slice(1);
  const attempt=sql("SELECT "+mixed.commit(valid)+";");
  assert.ok(attempt);
  assert.equal(sql("SELECT "+mixed.commit(valid)+" IS NULL;"),"t");
  assert.equal(mixed.transition("start").code,"completed");
  assert.equal(sql("SELECT count(*) FROM practice_exam_item_reviews WHERE attempt_id='"+attempt+"';"),"1");
  denied("SELECT "+single.commit(single.reviews)+";",/question_void_conflict/);
  assert.equal(single.transition("release",{token:single.draft.token}).code,"released");
  assert.equal(sql("SELECT count(*) FROM exam_handoffs WHERE submission IS NOT NULL;"),"0");
  assert.equal(sql("SELECT count(*) FROM practice_exam_attempts WHERE exam_id="+id(120)+" AND (completed_at IS NOT NULL OR score IS NOT NULL);"),"0");
  // Geç gelen yan etkiler. Bağımsız soru hâlâ kaydedilebilir.
  sql("INSERT INTO mistake_entries(user_id,source_question_id) VALUES("+a+","+id(111)+"),("+a+","+id(112)+");"+
    "INSERT INTO item_responses(user_id,item_id) VALUES("+a+","+similar+");");
  assert.equal(sql("SELECT source_question_id FROM mistake_entries WHERE mastered_at IS NULL;"),id(112).slice(1,-1));
  assert.equal(sql("SELECT count(*) FROM item_responses;"),"0");
  // Ters sıra. Teslim önce kilidi aldıysa bekleyen iptal yeni notu da bulur.
  const fresh=id(200);
  sql("INSERT INTO item_bank VALUES ("+fresh+",'verified','{}','Hangisi çift?', '[\"2\",\"4\",\"5\"]');");
  exam(210,b,"legacy",fresh);
  const first=openPaper(220,a,2,fresh);
  const decision=await db.competing("SELECT "+first.commit(first.reviews)+";",review(210));
  assert.equal(decision,"void");
  assert.equal(sql("SELECT score FROM practice_exam_attempts WHERE exam_id="+id(220)+";"),"50");
  assert.equal(sql("SELECT verdict,points_earned FROM practice_exam_item_reviews WHERE question_id="+id(221)+";"),"dogru|1");
  assert.equal(sql("SELECT "+first.commit(first.reviews)+" IS NULL;"),"t");
  sql("INSERT INTO mistake_entries(user_id,source_question_id) VALUES("+a+","+id(221)+");");
  assert.equal(sql("SELECT count(*) FROM mistake_entries WHERE source_question_id="+id(221)+";"),"0");
  db.restart();
  assert.equal(sql("SELECT score FROM practice_exam_attempts WHERE exam_id="+id(220)+";"),"50");
  // Başlatma öncesi HTTP okuması 20 anahtarı da gördü. Başka bağlantıda
  // onaylanan iptal ile saat açma arasına kontrollü bir kilit koy.
  const last=id(300);
  sql("INSERT INTO item_bank VALUES ("+last+",'verified','{}','Hangisi çift?', '[\"2\",\"4\",\"5\"]');");
  exam(310,b,"legacy",last);
  exam(330,a,"legacy",last,20,true);
  assert.equal(sql("SELECT count(*) FROM practice_exam_questions WHERE exam_id="+id(330)+" AND correct_answer IS NOT NULL;"),"20");
  const begin=n=>"exam_session_transition("+a+","+id(n)+",'start','{\"runnerId\":"+JSON.stringify(id(399).slice(1,-1))+"}')";
  sql("CREATE FUNCTION late_start() RETURNS text LANGUAGE plpgsql AS $$ BEGIN PERFORM pg_advisory_xact_lock(442); "+
    "RETURN "+begin(330)+"->>'code'; EXCEPTION WHEN SQLSTATE 'P0420' THEN RETURN 'incomplete'; END; $$;");
  const startCode=await db.competing("SELECT pg_advisory_xact_lock(442);"+review(310),"SELECT to_json(late_start());");
  console.log("K042 void first",startCode,sql("SELECT started_at IS NULL,deadline_at IS NULL FROM practice_exams WHERE id="+id(330)+";"));
  assert.equal(startCode,"incomplete");
  assert.equal(sql("SELECT started_at IS NULL,deadline_at IS NULL FROM practice_exams WHERE id="+id(330)+";"),"t|t");
  assert.equal(sql("SELECT count(*) FROM practice_exam_attempts WHERE exam_id="+id(330)+"; SELECT count(*) FROM exam_handoffs WHERE exam_id="+id(330)+";"),"0\n0");
  sql("DELETE FROM practice_exam_questions WHERE id="+id(331)+";");
  denied("SELECT "+begin(330)+";",/incomplete_exam/);
  sql("INSERT INTO practice_exam_questions(exam_id,question_text,question_type,sort_order) VALUES ("+id(330)+",'Yedek soru','open',0);");
  assert.equal(sql("SELECT "+begin(330)+"->>'code';"),"ok");
  // Başlatma önce tamamlanıyorsa iptal bekler, dönüşte süre sıfırlanmaz.
  const later=id(400);
  sql("INSERT INTO item_bank VALUES ("+later+",'verified','{}','Hangisi çift?', '[\"2\",\"4\",\"5\"]');");
  exam(410,b,"legacy",later);
  exam(430,a,"legacy",later,2,true);
  assert.equal(await db.competing("SELECT "+begin(430)+";",review(410)),"void");
  const clock=()=>sql("SELECT started_at,deadline_at FROM practice_exams WHERE id="+id(430)+";");
  const prior=clock();
  assert.equal(sql("SELECT "+begin(430)+"->>'code';"),"ok");
  assert.equal(sql(fallback+check),"t");
  assert.equal(clock(),prior);
  assert.equal(sql("SELECT count(*) FROM practice_exam_attempts WHERE exam_id="+id(430)+";"),"1");
  console.log("K042 start first, clock preserved, same attempt");
  console.log("K044 reverse lock order, concurrent commit then void, 0→50 survives replay and restart");
  console.log("K044 open exam, last item, two connections, retry, no stale mistake or pool evidence");
  console.log("K044 verified · concurrent review, interrupted transaction, restart, exact allocation, no duplicate, rollback, replay");
} catch(e) {
  console.error(e.stderr?.slice(0,800) || e.message, e.stack?.split("\n").filter(l=>l.includes("question-void-db")).slice(-3));
  process.exitCode=1;
} finally { db.close(); }
