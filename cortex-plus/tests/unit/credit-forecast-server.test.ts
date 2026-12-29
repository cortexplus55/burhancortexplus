import type { SupabaseClient } from "@supabase/supabase-js";
import { afterEach, expect, it, vi } from "vitest";
import { loadCreditForecast } from "@/lib/credits/forecast-server";
import { estimatedDays } from "@/lib/credits/forecast";

vi.mock("server-only", () => ({}));
vi.mock("@/lib/credits/tariff", () => ({creditTariff: async () => "v2"}));
vi.mock("@/lib/credits/free-plan", () => ({freePlanLocks: async () => false}));
afterEach(() => vi.restoreAllMocks());

const now = Date.parse("2026-12-29T14:10:00+03:00");
const day = (n: number) => new Date(now-n*86_400_000).toISOString();
const lessons = Array.from({length:7},(_,i) => ({created_at:day(i+1),amount:5}));
const minutes = lessons.map(({created_at},i) => ({
  created_at, amount:15, id:String(i), entry_type:"debit", reference_id:null as string | null,
}));
function service(ledger: typeof minutes, count=ledger.length, reservations=lessons) {
  const calls: unknown[][] = [];
  const db = { from(table: string) {
    const q = {
      select() { return q; },
      eq(field:string,value:string) { calls.push([table,field,value]); return q; },
      gte() { return q; }, lt() { return q; },
      limit() {
        return table === "credit_reservations"
          ? {data:reservations, count:reservations.length, error:null}
          : {data:ledger, count, error:null};
      },
    };
    return q;
  }};
  return {client:db as unknown as SupabaseClient, calls};
}

it("8.4 · günlük ders ve doğrudan sesli dakikalar aynı gün sayılır, aynı ücret iki kez sayılmaz", async () => {
  vi.spyOn(Date,"now").mockReturnValue(now);
  const {client,calls} = service([...minutes,
    {...minutes[0],id:"other",reference_id:"reservation"},
    {...minutes[0],id:"gift",amount:0}, {...minutes[0],id:"today",created_at:day(0)},
  ]);
  const f = await loadCreditForecast(client,"student");
  expect(f?.dailyMean).toBe(20);
  expect(f && estimatedDays({periodCredits:0,periodCreditsTotal:0,periodExpiresAt:null,
    bonusTopupCredits:60,totalCredits:60,unlimited:false},f,now)).toBe(3);
  expect(calls).toContainEqual(["credit_ledger","user_id","student"]);
  expect(calls).toContainEqual(["credit_ledger","feature_key","live_voice_minute"]);
  expect(calls).toContainEqual(["credit_ledger","action_code","REALTIME_VOICE_MINUTE"]);
});

it("8.4 · bugünkü iade dünkü kesintiyi geri alır, yalnız ses kullanan öğrenci de ölçülür", async () => {
  vi.spyOn(Date,"now").mockReturnValue(now);
  const {client} = service([...minutes, {id:"refund",reference_id:"0",entry_type:"refund",
    amount:15,created_at:day(0)}],8,[]);
  const f = await loadCreditForecast(client,"student");
  expect(f?.daily).toEqual([15,15,15,15,15,15,0]);
  expect(f?.activeDays).toBe(6);
});

it("8.4 · eksik ses sayfası, geçersiz tutar veya fazla iade varsa iyimser tahmin vermez", async () => {
  vi.spyOn(Date,"now").mockReturnValue(now);
  for (const {client} of [service(minutes,1001), service([{...minutes[0],amount:-1}]),
    service([...minutes,{...minutes[0],id:"refund",reference_id:"0",entry_type:"refund",amount:16}])]) {
    expect(await loadCreditForecast(client,"student")).toBeNull();
  }
});
