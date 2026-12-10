#!/usr/bin/env node
/**
 * Apple ile girişin web ve Android gizli anahtarı (10 Aralık 2026, G-3). Supabase → Authentication → Providers →
 * Apple'ın "Secret Key" alanına yapıştırılan JWT'yi üretir. Apple bu anahtarı en çok 6 ay (15.777.000 sn) geçerli
 * sayar; betik bitiş tarihini de yazar: Vercel'de `APPLE_OAUTH_SECRET_EXPIRES_AT` bu tarihle güncellenir (günlük tur
 * 30 ve 7 gün kala hatırlatır).
 *
 * YALNIZ ürün sahibinin kendi bilgisayarında çalışır. .p8 dosyası ve çıktı depoya girmez; betik hiçbir şeyi dosyaya
 * yazmaz, ağa bağlanmaz. iPhone'daki yerel Apple girişi bu anahtara bağlı değildir.
 *
 * Kullanım:
 *   node scripts/apple-client-secret.mjs --p8 ~/İndirilenler/AuthKey_XXXXXXXXXX.p8 \
 *     --team <TEAM_ID> --key <KEY_ID> --client <SERVICES_ID> [--days 180]
 */
import { createPrivateKey, sign } from "node:crypto";
import { readFileSync } from "node:fs";

export const MAX_SECONDS = 15_777_000;
const DAY = 86_400;

export function parseArgs(argv) {
  const out = {};
  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i];
    if (!arg.startsWith("--")) continue;
    out[arg.slice(2)] = argv[i + 1];
    i += 1;
  }
  return out;
}

/** Apple'ın istemci sırrı: ES256, başlıkta kid; gövdede iss (Team ID), iat, exp, aud, sub (Services ID). */
export function buildClientSecret({ pem, teamId, keyId, clientId, days = 180, now = new Date() }) {
  const lifetime = Math.min(Math.max(1, Math.floor(Number(days) || 180)) * DAY, MAX_SECONDS);
  const iat = Math.floor(now.getTime() / 1000);
  const exp = iat + lifetime;
  const key = createPrivateKey(pem);
  const b64 = (value) => Buffer.from(value).toString("base64url");
  const header = b64(JSON.stringify({ alg: "ES256", kid: keyId }));
  const payload = b64(JSON.stringify({ iss: teamId, iat, exp, aud: "https://appleid.apple.com", sub: clientId }));
  const signature = sign("sha256", Buffer.from(`${header}.${payload}`), { key, dsaEncoding: "ieee-p1363" });
  return { secret: `${header}.${payload}.${b64(signature)}`, expiresAt: new Date(exp * 1000).toISOString().slice(0, 10) };
}

function main() {
  const args = parseArgs(process.argv.slice(2));
  const missing = ["p8", "team", "key", "client"].filter((name) => !args[name]);
  if (missing.length) {
    console.error(`Eksik: ${missing.map((name) => `--${name}`).join(", ")}`);
    console.error("Kullanım: node scripts/apple-client-secret.mjs --p8 AuthKey.p8 --team TEAM_ID --key KEY_ID --client SERVICES_ID [--days 180]");
    process.exit(1);
  }
  const { secret, expiresAt } = buildClientSecret({
    pem: readFileSync(args.p8, "utf8"),
    teamId: args.team,
    keyId: args.key,
    clientId: args.client,
    days: args.days,
  });
  console.log("\nSupabase → Authentication → Providers → Apple → Secret Key alanına yapıştır:\n");
  console.log(secret);
  console.log(`\nBitiş tarihi: ${expiresAt}`);
  console.log(`Vercel → Environment Variables: APPLE_OAUTH_SECRET_EXPIRES_AT=${expiresAt}\n`);
}

if (process.argv[1]?.replace(/\\/g, "/").endsWith("/apple-client-secret.mjs")) {
  main();
}
