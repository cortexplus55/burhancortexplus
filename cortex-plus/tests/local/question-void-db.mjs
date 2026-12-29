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
    "ALTER TABLE practice_exams ADD COLUMN blueprint jsonb;",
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
function exam(n,u,mode,item=pool,count=3) {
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
  console.log("K044 verified · concurrent review, interrupted transaction, restart, exact allocation, no duplicate, rollback, replay");
} catch(e) {
  console.error(e.stderr?.slice(0,800) || e.message, e.stack?.split("\n").filter(l=>l.includes("question-void-db")).slice(-3));
  process.exitCode=1;
} finally { db.close(); }
