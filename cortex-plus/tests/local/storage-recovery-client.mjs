// Runs inside the disposable container with no public network. This adapter
// strips only the URL prefix ordinarily consumed by the Supabase gateway.
import { createServer } from "node:http";
import { once } from "node:events";
import { cp, stat } from "node:fs/promises";
import { strict as assert } from "node:assert";
export async function runClient({ module, pdf, source, dest, phase, owner, second, keep, discard, untouched }) {
  const { yedekle, dogrula, geriYukle, dosyalariListele } = await import("data:text/javascript;base64," + module);
  const bytes = Buffer.from(pdf, "base64");
  const gateways = [];
  const config = async (store) => {
    const server = createServer(async (req, res) => {
      assert.ok(req.url.startsWith("/storage/v1/"));
      const body = [];
      for await (const part of req) body.push(part);
      const headers = new Headers();
      for (const field of ["authorization", "apikey", "content-type", "x-upsert"]) {
        if (req.headers[field]) headers.set(field, req.headers[field]);
      }
      const r = await fetch("http://" + store.api + ":5000" + req.url.slice("/storage/v1".length), {
        method: req.method,
        headers,
        body: body.length ? Buffer.concat(body) : undefined,
        redirect: "error",
      });
      res.writeHead(r.status, { "content-type": r.headers.get("content-type") || "application/octet-stream" });
      res.end(Buffer.from(await r.arrayBuffer()));
    });
    server.listen(0, "127.0.0.1");
    await once(server, "listening");
    gateways.push(server);
    return { adres: "http://127.0.0.1:" + server.address().port, anahtar: store.service, kova: "documents" };
  };
  const current = { ...(await config(source)), hedef: "/tmp/current" };
  const target = { ...(await config(dest)), hedef: "/tmp/backup", guncel: current.hedef, kullanici: owner };
  const name = (user, id) => user + "/" + id + "/file.pdf";
  const first = name(owner, keep),
    removed = name(owner, discard),
    other = name(second, untouched);
  const action = (target, token, path, method = "GET", body) =>
    fetch(target.adres + "/storage/v1/object/documents" + (path ? "/" + path : ""), {
      method,
      headers: {
        authorization: "Bearer " + token,
        apikey: token,
        "content-type": method === "DELETE" ? "application/json" : "application/pdf",
      },
      body,
    });
  const checkDownload = async (store, token, path, expected) => {
    const r = await action(store, token, path);
    if (expected) {
      assert.equal(r.status, 200);
      assert.ok(Buffer.from(await r.arrayBuffer()).equals(bytes));
    } else {
      assert.ok([400, 403, 404].includes(r.status), "Expected denied/missing object, received " + r.status);
      assert.ok(!Buffer.from(await r.arrayBuffer()).equals(bytes));
    }
  };
  const save = async (store, token, path) => {
    const r = await action(store, token, path, "POST", bytes);
    if (!r.ok) throw Error("upload status " + r.status + " " + (await r.text()).slice(0, 140));
  };
  const now = (day) => () => new Date(Date.UTC(2026, 0, day)).toISOString();
  try {
    if (phase === "backup") {
      await save(current, source.owner, first);
      await save(current, source.owner, removed);
      await save(current, source.second, other);
      await checkDownload(current, source.second, first, false);
      await checkDownload(current, source.owner, other, false);
      await checkDownload(current, source.owner, first, true);
      const anon = await fetch(current.adres + "/storage/v1/object/public/documents/" + first);
      assert.ok([400, 403, 404].includes(anon.status));
      assert.ok(!Buffer.from(await anon.arrayBuffer()).equals(bytes));
      assert.equal((await yedekle({ ...current, simdi: now(1) })).indirilen, 3);
      assert.deepEqual((await dogrula({ ...current, canli: true })).sorun, []);
      await cp(current.hedef, target.hedef, { recursive: true });
      await save(target, dest.second, other);
      console.log(
        "PASS real private bucket, 3 PDF objects, both owners, no public access, byte match",
        bytes.length,
      );
    }
    if (phase === "trash") {
      await checkDownload(current, source.owner, removed, false);
      await checkDownload(current, source.service, removed, true);
      await checkDownload(current, source.owner, first, true);
      console.log("PASS trashed object private, service copy still present");
    }
    if (phase === "day29") {
      await checkDownload(current, source.owner, removed, true);
      console.log("PASS day 29 download after restore");
    }
    if (phase === "expire") {
      await checkDownload(current, source.owner, removed, false);
      const deleted = await action(current, source.service, "", "DELETE", JSON.stringify({ prefixes: [removed] }));
      assert.equal(deleted.ok, true);
      await checkDownload(current, source.service, removed, false);
      assert.equal((await yedekle({ ...current, simdi: now(2) })).silinmis, 1);
      assert.equal((await yedekle({ ...current, simdi: now(31) })).silinmis, 1);
      assert.equal((await stat(current.hedef + "/documents/" + removed)).size, bytes.length);
      assert.equal((await yedekle({ ...current, simdi: now(32) })).temizlenen, 1);
      await assert.rejects(stat(current.hedef + "/documents/" + removed), { code: "ENOENT" });
      console.log("PASS day 30 removal, backup retention boundary");
    }
    if (phase === "restore") {
      const before = await dosyalariListele(target);
      assert.deepEqual(
        before.map((v) => v.path),
        [other],
      );
      assert.equal((await geriYukle(target)).yuklenen, 1);
      await checkDownload(target, dest.owner, first, true);
      await checkDownload(target, dest.second, other, true);
      await checkDownload(target, dest.second, first, false);
      await checkDownload(target, dest.owner, other, false);
      await checkDownload(target, dest.service, removed, false);
      const after = await dosyalariListele(target);
      assert.equal(after.length, 2);
      assert.deepEqual(
        after.filter((v) => v.path === other),
        before,
      );
      await assert.rejects(geriYukle(target));
      assert.deepEqual(await dosyalariListele(target), after);
      console.log("PASS owner-only restore, no resurrection or cross-owner read, no overwrite after retry");
    }
  } finally {
    for (const gateway of gateways) gateway.close();
  }
}
