// Called only with the isolated cluster created by voice-wallet-db. This minimal
// Supabase query adapter executes the product's filters in PostgreSQL.
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { tsImport } from "tsx/esm/api";

const literal = value => "'" + String(value).replaceAll("'","''") + "'";
export async function checkBoard(db,userId) {
  const { boardDelivery } = await tsImport("../../src/lib/board/delivery.ts",import.meta.url);
  const { boardRequestTag } = await tsImport("../../src/lib/board/pending-board.ts",import.meta.url);
  const { layoutBoard } = await tsImport("../../src/lib/board/layout.ts",import.meta.url);
  const service = {
    from(table) {
      assert.ok(["board_lessons","credit_ledger","credit_reservations"].includes(table));
      const where = [];
      return {
        insert(row) {
          assert.equal(table,"board_lessons");
          db.sql("INSERT INTO board_lessons(id,user_id,question,title,mode,model,teacher_character) SELECT "+
            "id,user_id,question,title,mode,model,teacher_character FROM jsonb_populate_record(null::board_lessons,"+
            literal(JSON.stringify(row))+"::jsonb);");
          return {error:null};
        },
        select(columns) { assert.match(columns,/^[a-z_,]+$/); this.columns = columns; return this; },
        eq(key,value) { assert.match(key,/^[a-z_]+$/); where.push(key+"="+literal(value)); return this; },
        maybeSingle() {
          assert.ok(where.some(s=>s.startsWith("user_id=")));
          const rows = db.sql("SELECT row_to_json(r) FROM (SELECT "+this.columns+" FROM "+table+
            " WHERE "+where.join(" AND ")+") r;");
          return {data:rows ? JSON.parse(rows) : null,error:null};
        },
      };
    },
  };
  let requestId = randomUUID();
  let key = "board:"+userId+":"+requestId;
  const question = "Bir kenarı 4 cm olan karenin alanı nedir?";
  const { model, severe } = layoutBoard({ title:"Karenin alanı",question,summary:["İki kenarı çarp."],
    steps:[{type:"say",text:"Karede kenarlar eşittir."},{type:"formula",id:"a",tex:"4 \\times 4 = 16"},
      {type:"ask",id:"alan",question:"Kenar 5 cm olursa alanı kaç santimetrekare olur?",
        options:["25","20","10"],correct:0,hint:"İki aynı kenarı çarp.",explanation:"Beş ile beşin çarpımı 25 eder."}] });
  assert.deepEqual(severe,[]);
  const result = {mode:"board",model};
  const recover = (owner=userId,tag=boardRequestTag(requestId,question)) =>
    boardDelivery(service,{userId:owner,key,requestId,tag}).read();
  const reserve = () => db.sql("SELECT credit_reserve_board_v2("+literal(userId)+",5,"+literal(key)+");");
  const balance = () => Number(db.sql("SELECT period_credits+bonus_topup_credits FROM credit_wallets WHERE user_id="+literal(userId)+";"));
  const first = reserve();
  assert.equal(balance(),95);
  db.restart();
  assert.equal((await recover()).state,"pending");
  assert.equal(reserve(),first);
  const stale = (id,user=userId) => db.sql("SELECT refund_stale_board_reservation("+literal(user)+","+literal(id)+");");
  const age = id => db.sql("UPDATE credit_reservations SET created_at=now()-interval '2 days',"+
    "updated_at=now()-interval '2 days' WHERE id="+literal(id)+";");
  assert.equal(stale(first),"f");
  age(first);
  assert.equal(stale(first,randomUUID()),"f");
  db.sql("UPDATE credit_reservations SET amount=6 WHERE id="+literal(first)+";");
  assert.equal(stale(first),"f");
  assert.equal(balance(),95);
  db.sql("UPDATE credit_reservations SET amount=5 WHERE id="+literal(first)+";");
  assert.equal(stale(first),"t");
  assert.equal(stale(first),"f");
  db.restart();
  assert.equal((await recover()).state,"refunded");
  assert.equal(balance(),100);
  // A new, explicitly approved board after a verified refund gets a fresh ID.
  requestId = randomUUID();
  key = "board:"+userId+":"+requestId;
  const second = reserve();
  assert.notEqual(first,second);
  await boardDelivery(service,{userId,key,requestId,question}).save(result,second,"bilge");
  db.restart();
  assert.equal((await recover()).state,"pending");
  assert.equal(reserve(),second);
  db.sql("SELECT credit_commit("+literal(second)+");");
  db.restart();
  // No HTTP reply survived the restart. Reconstruct from the student's tag only.
  const restored = await recover();
  assert.equal(restored.state,"ready");
  assert.equal(restored.question,question);
  assert.deepEqual(restored.result,JSON.parse(JSON.stringify(result)));
  assert.deepEqual(await recover(),restored);
  assert.equal((await recover(randomUUID())).state,"new");
  assert.equal((await recover(userId,boardRequestTag(requestId,"Başka bir soru"))).state,"conflict");
  db.sql("SELECT credit_refund("+literal(second)+");");
  assert.equal(balance(),95);
  assert.equal(db.sql("SELECT count(*) FROM board_lessons;"),"1");
  assert.equal(db.sql("SELECT count(*) FROM credit_reservations WHERE status='committed';"),"1");
  assert.equal(db.sql("SELECT sum(delta) FROM credit_ledger;"),"-5");
  age(second);
  assert.equal(stale(second),"f");
  assert.equal(balance(),95);
  assert.equal(db.sql("SELECT count(*) FROM credit_ledger WHERE entry_type='refund';"),"1");
  console.log("PASS stale board: fresh, wrong owner, wrong amount and committed protected, one verified refund");
  console.log("PASS board PostgreSQL restart at reserve, refund, save and commit, one delivery, net five credits");
}
