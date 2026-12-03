import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

const actions = readFileSync("src/app/admin/actions.ts", "utf8");
const form = readFileSync("src/components/admin/user-actions.tsx", "utf8");

describe("kullanıcılar sayfasındaki kredi formu", () => {
  // Merkezi Kredi (3 Aralık 2026): eklenen Ek Kredi'ye (grant_topup_credits), düşülen kesinti sırasıyla.
  it("kredi düzeltmesi iki havuzlu cüzdana yazar", () => {
    expect(form).toContain("adjustCredits");
    expect(actions).toContain("adminCreditMove(service, {");
    expect(actions).not.toContain('rpc("credit_adjust_balance"');
    const helper = readFileSync("src/lib/credits/admin-adjust.ts", "utf8");
    expect(helper).toContain('service.rpc("grant_topup_credits"');
    expect(helper).toContain('service.rpc("deduct_user_credits"');
  });
});
