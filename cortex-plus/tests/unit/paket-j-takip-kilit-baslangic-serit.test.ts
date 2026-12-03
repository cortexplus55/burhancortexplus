import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { emailUnverifiedFromMetadata } from "@/lib/auth/email-unverified-flag";

/*
  Paket J takip (1 Kasım 2026): beklemesiz kilit kartı, başlangıç kıyası, e-posta şeridi her kabukta.
  Örnekler farklı derslerden (kimya, coğrafya, muhasebe); kural konuya bakmaz.
*/

const read = (path: string) => readFileSync(path, "utf8");

// Merkezi Kredi (3 Aralık 2026): FIX 1 (ücretsiz hesapta konu kilidi) kalktı; kredi yeterliliği kredi-kapisi.test.ts'te.

describe("FIX 3 — e-posta şeridi", () => {
  it("yalnız açık bayrak: doğrulanmış/Google/eksik bayrak şerit göstermez", () => {
    expect(emailUnverifiedFromMetadata({ email_unverified: true })).toBe(true);
    expect(emailUnverifiedFromMetadata({ email_unverified: false })).toBe(false);
    expect(emailUnverifiedFromMetadata({ provider: "google" })).toBe(false);
    expect(emailUnverifiedFromMetadata({ email_unverified: "true" })).toBe(false);
    expect(emailUnverifiedFromMetadata(null)).toBe(false);
  });

  it("her öğrenci kabuğunda (oturum dahil), kurucuda hiç; ilk değer sunucudan", () => {
    const shell = read("src/components/parity/sor-shell.tsx");
    expect(shell).toContain("{account?.isAdmin ? null : <EmailVerifyBanner initialUnverified={emailUnverified} />}");
    expect(read("src/lib/student/parity-shell-props.ts")).toContain("emailUnverified");
  });
});
