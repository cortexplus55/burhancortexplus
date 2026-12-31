import { createServer, type Server } from "node:http";
import { mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { readFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import type { AddressInfo } from "node:net";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import {
  bulutKlasoruMu,
  dogrula,
  dosyalariListele,
  geriYukle,
  guvenliYol,
  secenekler,
  yedekle,
  yerelAdresMi,
  yetkiBasliklari,
} from "../../scripts/dosya-yedegi.mjs";

/*
  Yüklenen dosyaların yedeği (17 Aralık 2026). Betik ürün sahibinin bilgisayarında çalışır; burada sahte bir Storage
  sunucusuyla (bellekte) listeleme, indirme, artımlı yedek, doğrulama ve yerel geri yükleme denemesi sınanır.
*/

type Kayit = { veri: Buffer; updatedAt: string; mime: string };
const ANAHTAR = "sb_secret_sahte";

function sahteDepo() {
  const dosyalar = new Map<string, Kayit>();
  const istekler: string[] = [];
  const server: Server = createServer((req, res) => {
    const govde: Buffer[] = [];
    req.on("data", (parca) => govde.push(parca));
    req.on("end", () => {
      istekler.push(`${req.method} ${req.url}`);
      if (req.headers.apikey !== ANAHTAR) return void res.writeHead(401).end();
      const url = decodeURIComponent(req.url ?? "");
      const liste = url.match(/^\/storage\/v1\/object\/list\/([^/]+)$/);
      if (liste && req.method === "POST") {
        const { prefix } = JSON.parse(Buffer.concat(govde).toString("utf8")) as { prefix: string };
        const on = prefix ? `${prefix}/` : "";
        const satirlar = new Map<string, unknown>();
        for (const [yol, kayit] of dosyalar) {
          if (!yol.startsWith(`${liste[1]}/${on}`)) continue;
          const kalan = yol.slice(`${liste[1]}/${on}`.length);
          const [ilk, ...gerisi] = kalan.split("/");
          if (gerisi.length) satirlar.set(ilk, { name: ilk, id: null });
          else satirlar.set(ilk, { name: ilk, id: "x", updated_at: kayit.updatedAt, metadata: { size: kayit.veri.length, mimetype: kayit.mime } });
        }
        return void res.writeHead(200, { "Content-Type": "application/json" }).end(JSON.stringify([...satirlar.values()]));
      }
      const nesne = url.match(/^\/storage\/v1\/object\/(.+)$/);
      if (nesne && req.method === "GET") {
        const kayit = dosyalar.get(nesne[1]);
        return kayit ? void res.writeHead(200).end(kayit.veri) : void res.writeHead(404).end();
      }
      if (nesne && req.method === "POST") {
        if (dosyalar.has(nesne[1])) return void res.writeHead(409).end();
        dosyalar.set(nesne[1], { veri: Buffer.concat(govde), updatedAt: "2026-12-17T00:00:00Z", mime: String(req.headers["content-type"]) });
        return void res.writeHead(200).end("{}");
      }
      res.writeHead(404).end();
    });
  });
  return {
    dosyalar,
    istekler,
    koy: (yol: string, metin: string, updatedAt = "2026-12-01T00:00:00Z") =>
      dosyalar.set(`documents/${yol}`, { veri: Buffer.from(metin), updatedAt, mime: "application/pdf" }),
    ac: () => new Promise<string>((bitti) => server.listen(0, "127.0.0.1", () => bitti(`http://127.0.0.1:${(server.address() as AddressInfo).port}`))),
    kapat: () => new Promise<void>((bitti) => server.close(() => bitti())),
  };
}

let depo: ReturnType<typeof sahteDepo>;
let adres = "";
let hedef = "";

beforeEach(async () => {
  depo = sahteDepo();
  adres = await depo.ac();
  hedef = await mkdtemp(path.join(tmpdir(), "dosya-yedegi-"));
  depo.koy("kullanici-1/belge-a/not.pdf", "birinci belge");
  depo.koy("kullanici-1/belge-b/slayt.pdf", "ikinci belge");
  depo.koy("kullanici-2/belge-c/foto.pdf", "üçüncü belge");
});
afterEach(async () => {
  await depo.kapat();
  await rm(hedef, { recursive: true, force: true });
});

const ortak = () => ({ adres, anahtar: ANAHTAR, kova: "documents", hedef });

describe("dosya yedeği", () => {
  it("iç içe klasörleri gezer, dosyaları indirir, özet listesini yazar ve doğrular", async () => {
    const liste = await dosyalariListele(ortak());
    expect(liste.map((d: { path: string }) => d.path)).toEqual(["kullanici-1/belge-a/not.pdf", "kullanici-1/belge-b/slayt.pdf", "kullanici-2/belge-c/foto.pdf"]);
    const sonuc = await yedekle(ortak());
    expect(sonuc).toMatchObject({ indirilen: 3, ayni: 0, silinmis: 0 });
    expect(await readFile(path.join(hedef, "documents", "kullanici-1", "belge-a", "not.pdf"), "utf8")).toBe("birinci belge");
    const manifest = JSON.parse(await readFile(path.join(hedef, "documents.manifest.json"), "utf8"));
    expect(manifest.files).toHaveLength(3);
    expect(manifest.files[0].sha256).toMatch(/^[0-9a-f]{64}$/);
    expect(JSON.stringify(manifest)).not.toContain(ANAHTAR);
    expect(await dogrula({ ...ortak(), canli: true })).toMatchObject({ dosya: 3, canliSayi: 3, sorun: [] });
  });

  it("ikinci çalıştırma yalnız değişeni indirir; canlıda silinen dosyanın yerel kopyası kalır", async () => {
    await yedekle(ortak());
    depo.istekler.length = 0;
    expect(await yedekle(ortak())).toMatchObject({ indirilen: 0, ayni: 3 });
    expect(depo.istekler.filter((satir) => satir.startsWith("GET"))).toHaveLength(0);

    depo.koy("kullanici-1/belge-a/not.pdf", "birinci belge, yeni sürüm", "2026-12-18T00:00:00Z");
    depo.dosyalar.delete("documents/kullanici-2/belge-c/foto.pdf");
    expect(await yedekle(ortak())).toMatchObject({ indirilen: 1, ayni: 1, silinmis: 1 });
    expect(await readFile(path.join(hedef, "documents", "kullanici-2", "belge-c", "foto.pdf"), "utf8")).toBe("üçüncü belge");
    const manifest = JSON.parse(await readFile(path.join(hedef, "documents.manifest.json"), "utf8"));
    expect(manifest.files.find((d: { path: string }) => d.path.endsWith("foto.pdf")).removedAt).toBeTruthy();
    expect((await dogrula({ ...ortak(), canli: true })).sorun).toEqual([]);
  });

  it("canlıda silinen dosyanın yerel kopyası 30 gün sonra kalıcı silinir; bulut klasörü reddedilir", async () => {
    await yedekle(ortak());
    depo.dosyalar.delete("documents/kullanici-2/belge-c/foto.pdf");
    const kopya = path.join(hedef, "documents", "kullanici-2", "belge-c", "foto.pdf");
    expect(await yedekle({ ...ortak(), simdi: () => "2026-12-20T00:00:00.000Z" })).toMatchObject({ silinmis: 1, temizlenen: 0 });
    expect(await yedekle({ ...ortak(), simdi: () => "2027-01-10T00:00:00.000Z" })).toMatchObject({ silinmis: 1, temizlenen: 0 });
    expect(await yedekle({ ...ortak(), simdi: () => "2027-01-19T00:00:00.000Z" })).toMatchObject({ silinmis: 0, temizlenen: 1 });
    await expect(readFile(kopya)).rejects.toThrow();
    const manifest = JSON.parse(await readFile(path.join(hedef, "documents.manifest.json"), "utf8"));
    expect(manifest.files.map((d: { path: string }) => d.path)).not.toContain("kullanici-2/belge-c/foto.pdf");

    expect(bulutKlasoruMu("C:/Users/x/OneDrive/Masaüstü/yedek")).toBe(true);
    expect(bulutKlasoruMu("D:/Dropbox/yedek")).toBe(true);
    expect(bulutKlasoruMu("D:/cortex-dosya-yedegi")).toBe(false);
    expect(readFileSync("scripts/dosya-yedegi.mjs", "utf8")).toContain("if (bulutKlasoruMu(s.hedef)) throw");
  });

  it("doğrulama bozulan yerel dosyayı ve yedekte olmayan canlı dosyayı söyler", async () => {
    await yedekle(ortak());
    await writeFile(path.join(hedef, "documents", "kullanici-1", "belge-b", "slayt.pdf"), "bozuldu");
    depo.koy("kullanici-3/belge-d/yeni.pdf", "sonradan yüklendi");
    const sonuc = await dogrula({ ...ortak(), canli: true });
    expect(sonuc.sorun).toEqual(["bozuk: kullanici-1/belge-b/slayt.pdf", "yedekte yok: kullanici-3/belge-d/yeni.pdf"]);
  });

  it("güvensiz yol diske yazılmaz, atlananlar bildirilir", async () => {
    depo.koy("kullanici-1/..\\kacis.pdf", "kötü ad");
    const sonuc = await yedekle(ortak());
    expect(sonuc.atlanan).toEqual(["kullanici-1/..\\kacis.pdf"]);
    expect(sonuc.indirilen).toBe(3);
    for (const yol of ["../x", "/x", "a/../b", "a//b", "a\\b", "C:/x", "a/b?.pdf", "a/b."]) expect(guvenliYol(yol), yol).toBe(false);
    expect(guvenliYol("kullanici/belge/Ders Notu (3 Sayfa).pdf")).toBe(true);
  });

  it("anahtar yanlışsa yedek başlamaz", async () => {
    await expect(yedekle({ ...ortak(), anahtar: "yanlis" })).rejects.toThrow("Liste okunamadı (HTTP 401)");
  });

  it("geri yükleme yalnız yerel adrese; yerel denemede dosyalar birebir geri gelir", async () => {
    await yedekle(ortak());
    await expect(geriYukle({ ...ortak(), adres: "https://dgjfyewgrukglsehyntc.supabase.co" })).rejects.toThrow("yalnız yerel adrese");
    expect(yerelAdresMi("https://ornek.supabase.co")).toBe(false);
    expect(yerelAdresMi("http://127.0.0.1.ornek.com")).toBe(false);

    const bos = sahteDepo();
    const bosAdres = await bos.ac();
    try {
      expect(await geriYukle({ ...ortak(), adres: bosAdres })).toEqual({ yuklenen: 3 });
      expect([...bos.dosyalar.keys()].sort()).toEqual([...depo.dosyalar.keys()].sort());
      for (const [yol, kayit] of depo.dosyalar) expect(bos.dosyalar.get(yol)?.veri.equals(kayit.veri), yol).toBe(true);
      // Var olanın üstüne yazmaz.
      await expect(geriYukle({ ...ortak(), adres: bosAdres })).rejects.toThrow("HTTP 409");
    } finally {
      await bos.kapat();
    }
  });

  it("9.9 · eski anlık kopyadan hesap geri gelirken sonraki silme ve diğer kullanıcı korunur", async () => {
    await yedekle({ ...ortak(), simdi: () => "2026-12-17T00:00:00Z" });
    const son = path.join(hedef, "son");
    depo.koy("kullanici-1/belge-d/yeni.pdf", "sonradan eklenen dosya");
    depo.dosyalar.delete("documents/kullanici-1/belge-b/slayt.pdf");
    await yedekle({ ...ortak(), hedef: son, simdi: () => "2026-12-19T00:00:00Z" });
    const bos = sahteDepo();
    const bosAdres = await bos.ac();
    try {
      const dene = { ...ortak(), adres: bosAdres, kullanici: "kullanici-1", guncel: son };
      await expect(geriYukle({ ...dene, guncel: undefined })).rejects.toThrow("güncel");
      await expect(geriYukle({ ...dene, guncel: hedef })).rejects.toThrow("daha yeni");
      await expect(geriYukle({ ...dene, guncel: path.join(hedef, "yok") })).rejects.toThrow("liste");
      expect(bos.dosyalar.size).toBe(0);
      expect(await geriYukle(dene)).toEqual({ yuklenen: 1 });
      expect([...bos.dosyalar.keys()]).toEqual(["documents/kullanici-1/belge-a/not.pdf"]);
      await expect(geriYukle(dene)).rejects.toThrow("HTTP 409");
      expect(await geriYukle({ ...dene, kullanici: "kullanici-2" })).toEqual({ yuklenen: 1 });
      expect(bos.dosyalar.size).toBe(2);
      depo.koy("kullanici-1/belge-a/not.pdf", "değişen metin", "2026-12-20T00:00:00Z");
      await yedekle({ ...ortak(), hedef: son, simdi: () => "2026-12-20T00:00:00Z" });
      expect(await geriYukle(dene)).toEqual({ yuklenen: 0 });
    } finally {
      await bos.kapat();
    }
  });

  it("anahtar başlıkları ve seçenekler", () => {
    expect(yetkiBasliklari("sb_secret_x")).toEqual({ apikey: "sb_secret_x" });
    expect(yetkiBasliklari("eyJabc")).toEqual({ apikey: "eyJabc", Authorization: "Bearer eyJabc" });
    expect(secenekler(["yedekle", "--hedef", "D:/yedek"])).toMatchObject({ komut: "yedekle", kova: "documents", hedef: "D:/yedek" });
    expect(secenekler(["geri-yukle","--hedef","eski","--guncel","son","--kullanici","a"]))
      .toMatchObject({ hedef:"eski", guncel:"son", kullanici:"a" });
    expect(() => secenekler(["sil", "--hedef", "x"])).toThrow();
    expect(() => secenekler(["yedekle"])).toThrow("--hedef");
    expect(() => secenekler(["yedekle", "--hedef", "x", "--kova", "../y"])).toThrow();
  });

  it("betik anahtarı yazdırmaz, canlıya yazan tek yol yerel adres denetiminden geçer", () => {
    const kaynak = readFileSync("scripts/dosya-yedegi.mjs", "utf8");
    expect(kaynak).not.toMatch(/console\.(log|error)\([^)]*anahtar/i);
    expect(kaynak.match(/method: "POST"/g)).toHaveLength(2); // liste + yerel geri yükleme
    expect(kaynak).not.toMatch(/method: "(DELETE|PUT|PATCH)"/);
    expect(kaynak.indexOf("yerelAdresMi(adres)) throw")).toBeGreaterThan(0);
  });
});

describe("K096 · yazmadan önce ve teslimden sonra doğrulama", () => {
  it("son dosya bozuksa ilk dosyayı da yazmaz", async () => {
    await yedekle(ortak());
    await writeFile(path.join(hedef, "documents/kullanici-2/belge-c/foto.pdf"), "bozuk");
    depo.dosyalar.clear();
    await expect(geriYukle(ortak())).rejects.toThrow("bozuk");
    expect(depo.dosyalar.size).toBe(0);
  });

  it("boş veya okunamayan yedek dizinini doğrulanmış gibi göstermez", async () => {
    await expect(dogrula(ortak())).rejects.toThrow("liste");
    await writeFile(path.join(hedef, "documents.manifest.json"), "{");
    await expect(dogrula(ortak())).rejects.toThrow("liste");
    await expect(yedekle(ortak())).rejects.toThrow("liste");
  });

  it.each(["takenAt", "removedAt"])("bozuk %s tarihini etkin dosya olarak yorumlamaz", async field => {
    await yedekle(ortak());
    const yol = path.join(hedef, "documents.manifest.json");
    const liste = JSON.parse(await readFile(yol, "utf8"));
    if (field === "takenAt") liste.takenAt = 0;
    else liste.files[0].removedAt = 0;
    await writeFile(yol, JSON.stringify(liste));
    depo.dosyalar.clear();
    await expect(geriYukle(ortak())).rejects.toThrow("geçersiz");
    expect(depo.dosyalar.size).toBe(0);
  });

  it("depo yazmayı onaylasa da geri okunan içerik tutmuyorsa başarı bildirmez", async () => {
    await yedekle(ortak());
    depo.dosyalar.clear();
    const yol = "documents/kullanici-1/belge-a/not.pdf";
    const server = createServer((req, res) => {
      req.resume();
      if (req.method === "POST") res.writeHead(200).end("{}");
      else if (req.url?.endsWith(yol)) res.writeHead(200).end("yanlış içerik");
      else res.writeHead(404).end();
    });
    try {
      await new Promise<void>(resolve => server.listen(0, "127.0.0.1", resolve));
      const local = "http://127.0.0.1:" + (server.address() as AddressInfo).port;
      await expect(geriYukle({ ...ortak(), adres:local })).rejects.toThrow("doğrulanamadı");
    } finally {
      server.close();
    }
  });
});
