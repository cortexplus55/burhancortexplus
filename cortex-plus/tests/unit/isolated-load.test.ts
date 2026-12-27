import { spawnSync } from "node:child_process";
import { expect, it } from "vitest";

const local = "http://127.0.0.1:54321";
const web = "http://127.0.0.1:3000";
function dry(base: string, db: string) {
  return spawnSync(process.execPath, ["scripts/yuk-testi.mjs", "--base=" + base, "--dry-run"], {
    encoding: "utf8", timeout: 12000, env: { PATH: process.env.PATH, NODE_ENV: "test",
      YUK_TESTI_SECRET_KEY: "placeholder", YUK_TESTI_PUBLISHABLE_KEY:"placeholder", YUK_TESTI_SUPABASE_URL: db },
  });
}
it("canlı site, bulut veritabanı ve yanıltıcı adresler istekten önce reddedilir", () => {
  for (const [app, data] of [["https://cortexplus.app", local], [web, "https://project.supabase.co"],
    [web, "http://127.0.0.1:3333@outside.test"], [web, web], ["http://127.0.0.1:3000/other", local]]) {
    const run = dry(app, data);
    expect(run.status).toBe(2);
    expect(run.stderr).toContain("yalnız ayrı yerel");
  }
  expect(dry(web, local).status).toBe(0);
});
