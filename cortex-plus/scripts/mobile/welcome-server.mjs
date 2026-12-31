// Gerçek Next başlangıcı. Temiz süreçte kimlik bilgisi, başka origin veya dış TCP yok.
import http from "node:http";
import { spawn } from "node:child_process";
import { once } from "node:events";
import { writeFileSync } from "node:fs";
import { resolve } from "node:path";

const host = "127.0.0.1";
const origin = "http://127.0.0.1:3177";
const dir = process.argv[2];
const next = spawn(process.execPath, ["node_modules/next/dist/bin/next", "start", "-H", host, "-p", "3178"], {
  cwd: resolve(dir, "web"), stdio: ["ignore", "inherit", "inherit"],
  env: { PATH: process.env.PATH, HOME: dir, TMPDIR: dir, NODE_ENV: "production", NEXT_TELEMETRY_DISABLED: "1",
    NEXT_PUBLIC_APP_URL: origin, NEXT_PUBLIC_SUPABASE_URL: origin,
    NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY: "local-test-only", SUPABASE_SECRET_KEY: "local-test-only",
    NODE_OPTIONS: "--import=file://" + resolve("tests/local/loopback-only.mjs") },
});
process.on("exit", () => next.kill());
process.on("SIGTERM", () => process.exit(0));
next.on("exit", () => process.exit(1));
let waitingForDevice = false;
const proxy = http.createServer((req, res) => {
  const path = req.url.split("?")[0];
  const route = ["/", "/kayit", "/api/mobile/config"].includes(path);
  if (req.headers.host !== "127.0.0.1:3177" || !["GET","HEAD"].includes(req.method) ||
      !(route || path.startsWith("/_next/static/") || /^\/[\w/.-]+\.(?:svg|png|webp|woff2?|ico)$/.test(path))) {
    res.writeHead(404).end();
    return;
  }
  const upstream = http.request({ host, port: 3178, path: req.url, method: req.method,
    headers: {host: req.headers.host, "user-agent": req.headers["user-agent"] || "", accept: req.headers.accept || "*/*"} },
    response => {
      const headers = response.headers;
      if (headers.location) {
        const loc = new URL(headers.location, origin);
        if (!["localhost", host].includes(loc.hostname) || loc.pathname !== "/kayit") {
          response.resume();
          res.writeHead(502).end();
          return;
        }
        headers.location = "/kayit";
      }
      // Ek kısıtlama. Uygulamanın kendi CSP'si korunur.
      headers["content-security-policy"] = [headers["content-security-policy"],
        "connect-src 'self'; img-src 'self' data: blob:; media-src 'self' blob:; font-src 'self' data:; frame-src 'none'; form-action 'none'"].filter(Boolean);
      if (route) console.log("Welcome", path, response.statusCode);
      if (waitingForDevice && path === "/kayit" && req.method === "GET" && response.statusCode === 200 &&
          req.headers["user-agent"]?.includes(ua)) {
        writeFileSync(resolve(dir, "webview"), "ok");
      }
      res.writeHead(response.statusCode, headers);
      response.pipe(res);
    });
  upstream.on("error", () => res.writeHead(503).end());
  upstream.end();
});
proxy.listen(3177, host);
await once(proxy, "listening");
const ua = "CortexPlusApp/1 (" + process.argv[3] + ")";
for (let n = 0; n < 120; n++) {
  const res = await fetch(origin, { headers: { "User-Agent": ua }, redirect: "manual" });
  if (res.status === 503) {
    await new Promise(resolve => setTimeout(resolve, 250));
    continue;
  }
  if (res.headers.get("location") !== "/kayit" || ![307,308].includes(res.status)) throw Error("Native redirect missing: " + res.status);
  const signup = await fetch(origin + "/kayit", { headers: { "User-Agent": ua }, redirect: "manual" });
  if (signup.status !== 200 || !(await signup.text()).includes("/_next/static/")) throw Error("Signup unavailable");
  waitingForDevice = true;
  console.log("Welcome preflight ready. Waiting for WebView.");
  writeFileSync(resolve(dir, "ready"), "ok", {flag:"wx"});
  break;
}
