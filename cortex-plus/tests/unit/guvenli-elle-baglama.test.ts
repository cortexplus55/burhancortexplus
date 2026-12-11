import { describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));

import {
  FRESH_AUTH_SECONDS,
  changeLimitReached,
  lastAuthenticatedAt,
  normalizeReauthCode,
  parseUndoToken,
  reauthCodeHash,
  reauthCodeMatches,
  reauthProofValid,
  reauthProofValue,
  recentLinkLock,
  sessionIdOf,
  sessionIsFresh,
  undoTokenFor,
  type SecurityEvent,
} from "@/lib/auth/account-security";
import {
  ACCOUNT_SECURITY_COPY,
  ACCOUNT_SECURITY_ERROR,
  accountSecurityMessage,
  parseLinkResult,
  wrongCodeMessage,
} from "@/lib/auth/account-security-copy";
import { linkFailurePath, linkResultPath } from "@/lib/auth/link-failure";
import { oauthCallbackPath } from "@/lib/auth/oauth-start";
import { nativeAuthRedirectTo } from "@/lib/platform/native-auth";
import { freshlyLinkedIdentity } from "@/lib/auth/account-security-server";
import { renderIdentityChangeMail, renderReauthCodeMail } from "@/lib/email/templates/account-security";

/* Güvenli elle bağlamanın saf kuralları (11 Aralık 2026, G-4). Örnekler ders ve kişi bağımsız. */

const SECRET = "test-secret-123";
const USER = "00000000-0000-4000-8000-000000000001";
const SESSION = "10000000-0000-4000-8000-0000000000aa";
const NOW = 1_800_000_000;

function jwt(payload: Record<string, unknown>): string {
  const part = (value: unknown) => Buffer.from(JSON.stringify(value)).toString("base64url");
  return `${part({ alg: "HS256" })}.${part(payload)}.imza`;
}

describe("taze kimlik", () => {
  it("son gerçek doğrulama amr'dan; jeton yenileme ve anonim sayılmaz", () => {
    const token = jwt({
      session_id: SESSION,
      amr: [
        { method: "token_refresh", timestamp: NOW },
        { method: "password", timestamp: NOW - 120 },
        { method: "oauth", timestamp: NOW - 9000 },
      ],
    });
    expect(lastAuthenticatedAt(token)).toBe(NOW - 120);
    expect(sessionIsFresh(token, NOW)).toBe(true);
    expect(sessionIsFresh(token, NOW - 120 + FRESH_AUTH_SECONDS + 1)).toBe(false);
    expect(sessionIdOf(token)).toBe(SESSION);
  });

  it("bozuk jeton taze sayılmaz", () => {
    expect(sessionIsFresh("bozuk", NOW)).toBe(false);
    expect(sessionIsFresh(null, NOW)).toBe(false);
    expect(sessionIsFresh(jwt({ amr: [{ method: "token_refresh", timestamp: NOW }] }), NOW)).toBe(false);
    expect(sessionIdOf(jwt({ session_id: "uuid-degil" }))).toBeNull();
  });

  it("yeniden doğrulama kanıtı yalnız aynı kişi, aynı oturum ve süre içinde geçerli", () => {
    const value = reauthProofValue({ userId: USER, sessionId: SESSION, expiresAt: NOW + 600 }, SECRET);
    const ok = { userId: USER, sessionId: SESSION, nowSeconds: NOW };
    expect(reauthProofValid(value, ok, SECRET)).toBe(true);
    expect(reauthProofValid(value, { ...ok, sessionId: "10000000-0000-4000-8000-0000000000bb" }, SECRET)).toBe(false);
    expect(reauthProofValid(value, { ...ok, userId: "00000000-0000-4000-8000-000000000002" }, SECRET)).toBe(false);
    expect(reauthProofValid(value, { ...ok, nowSeconds: NOW + 601 }, SECRET)).toBe(false);
    expect(reauthProofValid(value, ok, "baska-sir")).toBe(false);
    expect(reauthProofValid(value.replace(/.$/, "x"), ok, SECRET)).toBe(false);
    // Uzak gelecekteki bitiş (sahte uzun ömürlü kanıt) reddedilir.
    const far = reauthProofValue({ userId: USER, sessionId: SESSION, expiresAt: NOW + 86_400 }, SECRET);
    expect(reauthProofValid(far, ok, SECRET)).toBe(false);
    expect(reauthProofValid(value, { ...ok, sessionId: null }, SECRET)).toBe(false);
  });
});

describe("bağlantı ve kod belirteçleri", () => {
  it("'Bu ben değilim' belirteci imzalı ve süreli", () => {
    const event = "20000000-0000-4000-8000-000000000001";
    const token = undoTokenFor(event, NOW + 100, SECRET);
    expect(parseUndoToken(token, NOW, SECRET)).toEqual({ eventId: event, expiresAt: NOW + 100 });
    expect(parseUndoToken(token, NOW + 101, SECRET)).toBeNull();
    expect(parseUndoToken(token, NOW, "baska")).toBeNull();
    expect(parseUndoToken(token.replace(event, "20000000-0000-4000-8000-000000000002"), NOW, SECRET)).toBeNull();
    expect(parseUndoToken("gu.x.1.y", NOW, SECRET)).toBeNull();
  });

  it("kod yalnız 6 rakam; özet kişiye bağlı", () => {
    expect(normalizeReauthCode("123 456")).toBe("123456");
    expect(normalizeReauthCode("12-34-56")).toBe("123456");
    expect(normalizeReauthCode("12345")).toBeNull();
    expect(normalizeReauthCode("abcdef")).toBeNull();
    const hash = reauthCodeHash(USER, "123456", SECRET);
    expect(reauthCodeMatches(hash, USER, "123456", SECRET)).toBe(true);
    expect(reauthCodeMatches(hash, USER, "123457", SECRET)).toBe(false);
    expect(reauthCodeMatches(hash, "00000000-0000-4000-8000-000000000002", "123456", SECRET)).toBe(false);
  });
});

describe("günlük sınır ve 24 saatlik kilit", () => {
  const now = Date.parse("2026-12-11T12:00:00Z");
  const at = (hoursAgo: number) => new Date(now - hoursAgo * 3_600_000).toISOString();
  const ev = (kind: SecurityEvent["kind"], provider: "google" | "apple", hoursAgo: number, undone = false): SecurityEvent => ({
    kind,
    provider,
    created_at: at(hoursAgo),
    undone_at: undone ? at(0) : null,
  });

  it("son 24 saatte 3 değişiklik sınırı", () => {
    expect(changeLimitReached([ev("identity_linked", "google", 1), ev("identity_unlinked", "google", 2)], now)).toBe(false);
    expect(changeLimitReached([ev("identity_linked", "google", 1), ev("identity_unlinked", "google", 2), ev("identity_linked", "apple", 3)], now)).toBe(true);
    expect(changeLimitReached([ev("identity_linked", "google", 25), ev("identity_unlinked", "google", 26), ev("identity_linked", "apple", 27)], now)).toBe(false);
  });

  it("yeni bağlanan yöntem başka yöntemin kaldırılmasını 24 saat kilitler; kendisi kaldırılabilir", () => {
    const events = [ev("identity_linked", "google", 2)];
    expect(recentLinkLock(events, "apple", now)).toEqual({ provider: "google", until: new Date(Date.parse(at(2)) + 86_400_000).toISOString() });
    expect(recentLinkLock(events, "google", now)).toBeNull();
    expect(recentLinkLock([ev("identity_linked", "google", 25)], "apple", now)).toBeNull();
    expect(recentLinkLock([ev("identity_linked", "google", 2, true)], "apple", now)).toBeNull();
  });
});

describe("dönüş yolları", () => {
  it("bağlama işareti dönüş adresinde (web ve uygulama)", () => {
    expect(oauthCallbackPath("/ayarlar", "google", { link: true })).toBe("/auth/callback?next=%2Fayarlar&p=google&l=1");
    expect(oauthCallbackPath("/ayarlar", "google")).toBe("/auth/callback?next=%2Fayarlar&p=google");
    expect(nativeAuthRedirectTo("/ayarlar", "apple", { link: true })).toContain("&l=1");
  });

  it("sonuç Ayarlar'da; vazgeçmek sessiz, başka hesaptaki kimlik ayrı söylenir", () => {
    expect(linkResultPath("tamam", "google")).toBe("/ayarlar?baglama=tamam&saglayici=google#giris-yontemleri");
    expect(linkFailurePath(new URLSearchParams(""), "google")).toBeNull();
    expect(linkFailurePath(new URLSearchParams("error=access_denied"), "google")).toBe("/ayarlar#giris-yontemleri");
    expect(linkFailurePath(new URLSearchParams("error=server_error&error_code=identity_already_exists"), "apple")).toBe(
      linkResultPath("baska-hesap", "apple"),
    );
    expect(linkFailurePath(new URLSearchParams("error=server_error&error_description=Database+error"), "google")).toBe(
      linkResultPath("olmadi", "google"),
    );
    expect(parseLinkResult("tamam")).toBe("tamam");
    expect(parseLinkResult("<script>")).toBeNull();
  });

  it("yeni bağlanan kimlik: son 10 dakikada eklendi ve hesapta başka yöntem var", () => {
    const now = Date.parse("2026-12-11T12:00:00Z");
    const id = "30000000-0000-4000-8000-000000000001";
    const user = (created: string, others = 1) => ({
      id: USER,
      identities: [
        ...Array.from({ length: others }, () => ({ provider: "email", created_at: "2026-01-01T00:00:00Z" })),
        { provider: "google", identity_id: id, created_at: created },
      ],
    });
    expect(freshlyLinkedIdentity(user("2026-12-11T11:55:00Z"), "google", now)).toEqual({ identityId: id });
    expect(freshlyLinkedIdentity(user("2026-12-11T11:40:00Z"), "google", now)).toBeNull();
    expect(freshlyLinkedIdentity(user("2026-12-11T11:55:00Z", 0), "google", now)).toBeNull();
    expect(freshlyLinkedIdentity(user("2026-12-11T11:55:00Z"), "apple", now)).toBeNull();
  });
});

describe("metinler", () => {
  it("her hata kodunun Türkçe cümlesi var; bilinmeyen kod genel cümleye düşer", () => {
    for (const message of Object.values(ACCOUNT_SECURITY_ERROR)) expect(message.length).toBeGreaterThan(10);
    expect(accountSecurityMessage("bilinmeyen")).toBe(ACCOUNT_SECURITY_ERROR.failed);
    expect(wrongCodeMessage(3)).toContain("3 deneme");
    expect(wrongCodeMessage(0)).toContain("Yeni bir kod");
  });

  it("öğrenci metninde teknik terim ve yapay zekâ sözü yok", () => {
    const text = JSON.stringify([ACCOUNT_SECURITY_COPY.linkLines("google", null), ACCOUNT_SECURITY_ERROR, ACCOUNT_SECURITY_COPY.lockBody("apple", "12 Aralık 10:00")]);
    expect(text).not.toMatch(/token|jwt|identity|session|yapay zek|\bAI\b/i);
  });

  it("e-postalar: işlem e-postası, 'Bu ben değilim' düğmesi, kod konu satırında yok", () => {
    const linked = renderIdentityChangeMail({
      firstName: "elif",
      provider: "google",
      kind: "linked",
      at: "2026-12-11T09:05:00Z",
      origin: "https://cortexplus.app",
      undoUrl: "https://cortexplus.app/hesap-guvenligi?t=abc",
    });
    expect(linked.subject).toBe("Hesabına Google ile giriş bağlandı");
    expect(linked.html).toContain("https://cortexplus.app/hesap-guvenligi?t=abc");
    expect(linked.text).toContain("Bu ben değilim");
    expect(linked.text).toContain("12:05");
    const code = renderReauthCodeMail({ firstName: null, code: "123456", origin: "https://cortexplus.app" });
    expect(code.subject).not.toContain("123456");
    expect(code.text).toContain("123 456");
  });
});
