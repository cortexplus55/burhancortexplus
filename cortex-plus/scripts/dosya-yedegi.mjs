#!/usr/bin/env node
// Yüklenen dosyaların yedeği (17 Aralık 2026). Gece veritabanı yedeği Supabase Storage'daki dosyaları almaz:
// öğrencinin yüklediği belge asılları (`documents` kovası) yalnız Supabase'de durur. Bu betik ürün sahibinin
// BİLGİSAYARINDA çalışır, dosyaları yerel bir klasöre indirir, özet listesi (manifest) yazar ve doğrular.
// Dosyalar üçüncü taraf bir ortama gitmez; anahtar ekrana ve dosyaya yazılmaz.
//
// Kullanım (cortex-plus klasöründe):
//   node scripts/dosya-yedegi.mjs yedekle  --hedef <klasör> [--kova documents]
//   node scripts/dosya-yedegi.mjs dogrula  --hedef <klasör> [--kova documents] [--canli]
//   node scripts/dosya-yedegi.mjs geri-yukle --hedef <eski> --guncel <yeni> --kullanici <kimlik> --adres http://127.0.0.1:54321
//   node scripts/dosya-yedegi.mjs geri-yukle --hedef <klasör> --adres http://127.0.0.1:54321   (yalnız yerel deneme)
// Anahtar: SUPABASE_SECRET_KEY ortam değişkeni; yoksa sorulur (ekrana yazılmaz). Yalnız listeleme ve indirme yapar;
// canlıya yazan tek kip `geri-yukle` ve o yalnız yerel adrese (127.0.0.1 / localhost) izin verir.
import { createHash } from "node:crypto";
import { mkdir, readFile, writeFile, stat, rename, rm } from "node:fs/promises";
import path from "node:path";
import { pathToFileURL } from "node:url";

export const CANLI_ADRES = "https://dgjfyewgrukglsehyntc.supabase.co";
export const VARSAYILAN_KOVA = "documents";
const SAYFA = 1000;
/** Öğrencinin sildiği dosyanın yerel kopyası en çok bu kadar gün tutulur (silme hakkı yedekte de geçerli olsun). */
export const SILINEN_SAKLAMA_GUN = 30;

/** Bulutla eşitlenen klasör mü: yedek oraya yazılırsa dosyalar üçüncü tarafa gider. */
export function bulutKlasoruMu(hedef) {
  return /(onedrive|dropbox|google ?drive|googledrive|icloud|box sync|yandex\.?disk)/i.test(path.resolve(hedef));
}

/** Anahtar biçimine göre başlıklar: yeni gizli anahtar yalnız `apikey`, eski JWT anahtarı ikisiyle. */
export function yetkiBasliklari(anahtar) {
  const basliklar = { apikey: anahtar };
  if (anahtar.startsWith("eyJ")) basliklar.Authorization = `Bearer ${anahtar}`;
  return basliklar;
}

/** Kova içindeki yol güvenli mi: göreli, üst klasöre çıkmıyor, ters bölü ya da sürücü harfi taşımıyor. */
export function guvenliYol(yol) {
  if (typeof yol !== "string" || !yol || yol.startsWith("/") || yol.includes("\\") || yol.includes("\0")) return false;
  // Windows'ta dosya adı olamayan karakterler de reddedilir (yedek bu bilgisayarın diskine yazılıyor).
  return yol.split("/").every((parca) => parca && parca !== "." && parca !== ".." && !/[<>:"|?*]/.test(parca) && !/[. ]$/.test(parca));
}

const yolKodla = (yol) => yol.split("/").map(encodeURIComponent).join("/");

async function istek(url, secenek, deneme = 3) {
  let son;
  for (let i = 0; i < deneme; i += 1) {
    try {
      const yanit = await fetch(url, { ...secenek, redirect: "error" });
      if (yanit.status < 500 && yanit.status !== 429) return yanit;
      son = new Error(`HTTP ${yanit.status}`);
    } catch (hata) {
      son = hata;
    }
    await new Promise((bitti) => setTimeout(bitti, 400 * (i + 1)));
  }
  throw son;
}

/** Kovadaki bütün dosyalar (klasörler gezilerek, sayfa sayfa). Dönen: [{ path, size, updatedAt, mime }] */
export async function dosyalariListele({ adres, anahtar, kova }) {
  const dosyalar = [];
  const kuyruk = [""];
  while (kuyruk.length) {
    const onek = kuyruk.shift();
    for (let offset = 0; ; offset += SAYFA) {
      const yanit = await istek(`${adres}/storage/v1/object/list/${encodeURIComponent(kova)}`, {
        method: "POST",
        headers: { ...yetkiBasliklari(anahtar), "Content-Type": "application/json" },
        body: JSON.stringify({ prefix: onek, limit: SAYFA, offset, sortBy: { column: "name", order: "asc" } }),
      });
      if (!yanit.ok) throw new Error(`Liste okunamadı (HTTP ${yanit.status}).`);
      const satirlar = await yanit.json();
      for (const satir of satirlar) {
        const yol = onek ? `${onek}/${satir.name}` : satir.name;
        if (satir.id == null) kuyruk.push(yol);
        else {
          dosyalar.push({
            path: yol,
            size: Number(satir.metadata?.size ?? 0),
            updatedAt: satir.updated_at ?? null,
            mime: satir.metadata?.mimetype ?? "application/octet-stream",
          });
        }
      }
      if (satirlar.length < SAYFA) break;
    }
  }
  return dosyalar.sort((a, b) => a.path.localeCompare(b.path));
}

const ozet = (veri) => createHash("sha256").update(veri).digest("hex");
const manifestYolu = (hedef, kova) => path.join(hedef, `${kova}.manifest.json`);

const gecerliTarih = (tarih) => typeof tarih === "string" && /^\d{4}-\d{2}-\d{2}T/.test(tarih) && Number.isFinite(Date.parse(tarih));

export async function manifestOku(hedef, kova, ilkYedek = false) {
  let liste;
  try {
    liste = JSON.parse(await readFile(manifestYolu(hedef, kova), "utf8"));
  } catch (error) {
    if (ilkYedek && error?.code === "ENOENT") return { bucket: kova, takenAt: null, files: [] };
    throw new Error("Yedek listesi okunamadı.");
  }
  if (liste?.bucket !== kova || !Array.isArray(liste.files) || !gecerliTarih(liste.takenAt)) {
    throw new Error("Yedek listesi geçersiz.");
  }
  const yollar = new Set();
  for (const satir of liste.files) {
    if (!guvenliYol(satir?.path) || yollar.has(satir.path) || typeof satir.sha256 !== "string" || !/^[a-f0-9]{64}$/.test(satir.sha256) ||
        !Number.isSafeInteger(satir.size) || satir.size < 0 ||
        (satir.removedAt !== undefined && !gecerliTarih(satir.removedAt))) {
      throw new Error("Yedek listesinde geçersiz veya yinelenen dosya.");
    }
    yollar.add(satir.path);
  }
  return liste;
}

/** Yeni ve değişen dosyaları indirir; silinenleri manifestte `removedAt` ile işaretler (yerel kopya silinmez). */
export async function yedekle({ adres, anahtar, kova, hedef, simdi = () => new Date().toISOString(), yaz = () => {}, silGun = SILINEN_SAKLAMA_GUN }) {
  const canli = await dosyalariListele({ adres, anahtar, kova });
  const eski = await manifestOku(hedef, kova, true);
  const eskiHarita = new Map(eski.files.map((dosya) => [dosya.path, dosya]));
  const sonuc = { indirilen: 0, ayni: 0, atlanan: [], silinmis: 0, temizlenen: 0, bayt: 0 };
  const yeni = [];
  for (const dosya of canli) {
    if (!guvenliYol(dosya.path)) {
      sonuc.atlanan.push(dosya.path);
      continue;
    }
    const yerel = path.join(hedef, kova, ...dosya.path.split("/"));
    const onceki = eskiHarita.get(dosya.path);
    const yerelBoyut = await stat(yerel).then((bilgi) => bilgi.size, () => -1);
    if (onceki && !onceki.removedAt && onceki.size === dosya.size && onceki.updatedAt === dosya.updatedAt && yerelBoyut === dosya.size) {
      yeni.push(onceki);
      sonuc.ayni += 1;
      continue;
    }
    const yanit = await istek(`${adres}/storage/v1/object/${encodeURIComponent(kova)}/${yolKodla(dosya.path)}`, {
      headers: yetkiBasliklari(anahtar),
    });
    if (!yanit.ok) throw new Error(`Dosya indirilemedi (HTTP ${yanit.status}); yedek yarıda kaldı, yeniden çalıştır.`);
    const veri = Buffer.from(await yanit.arrayBuffer());
    if (veri.length !== dosya.size) throw new Error("İndirilen dosyanın boyutu listedekiyle tutmuyor; yeniden çalıştır.");
    await mkdir(path.dirname(yerel), { recursive: true });
    await writeFile(`${yerel}.indiriliyor`, veri);
    await rename(`${yerel}.indiriliyor`, yerel);
    yeni.push({ ...dosya, sha256: ozet(veri) });
    sonuc.indirilen += 1;
    sonuc.bayt += veri.length;
    if (sonuc.indirilen % 25 === 0) yaz(`${sonuc.indirilen} dosya indirildi…`);
  }
  const canliYollar = new Set(canli.map((dosya) => dosya.path));
  for (const dosya of eski.files) {
    if (canliYollar.has(dosya.path)) continue;
    const isaretli = dosya.removedAt ? dosya : { ...dosya, removedAt: simdi() };
    // Canlıda silinmiş dosyanın yerel kopyası süre dolunca kalıcı silinir ve listeden çıkar.
    if (Date.parse(simdi()) - Date.parse(isaretli.removedAt) >= silGun * 86_400_000) {
      await rm(path.join(hedef, kova, ...dosya.path.split("/")), { force: true });
      sonuc.temizlenen += 1;
      continue;
    }
    yeni.push(isaretli);
    sonuc.silinmis += 1;
  }
  await mkdir(hedef, { recursive: true });
  await writeFile(manifestYolu(hedef, kova), JSON.stringify({ bucket: kova, takenAt: simdi(), files: yeni }, null, 1));
  return sonuc;
}

/** Yerel kopyayı manifestle (boyut + özet) ve istenirse canlı listeyle karşılaştırır. */
export async function dogrula({ hedef, kova, adres, anahtar, canli = false }) {
  const manifest = await manifestOku(hedef, kova);
  const etkin = manifest.files.filter((dosya) => !dosya.removedAt);
  const sorun = [];
  for (const dosya of etkin) {
    const yerel = path.join(hedef, kova, ...dosya.path.split("/"));
    const veri = await readFile(yerel).catch(() => null);
    if (!veri) sorun.push(`yerelde yok: ${dosya.path}`);
    else if (veri.length !== dosya.size || ozet(veri) !== dosya.sha256) sorun.push(`bozuk: ${dosya.path}`);
  }
  let canliSayi = null;
  if (canli) {
    const liste = await dosyalariListele({ adres, anahtar, kova });
    canliSayi = liste.length;
    const yedekte = new Map(etkin.map((dosya) => [dosya.path, dosya]));
    for (const dosya of liste) {
      const kopya = yedekte.get(dosya.path);
      if (!kopya) sorun.push(`yedekte yok: ${dosya.path}`);
      else if (kopya.size !== dosya.size) sorun.push(`boyut farklı: ${dosya.path}`);
    }
  }
  return { dosya: etkin.length, canliSayi, takenAt: manifest.takenAt, sorun };
}

export function yerelAdresMi(adres) {
  try {
    const { hostname, protocol } = new URL(adres);
    return (protocol === "http:" || protocol === "https:") && ["127.0.0.1", "localhost", "[::1]"].includes(hostname);
  } catch {
    return false;
  }
}

/**
 * Geri yükleme denemesi yalnız yerel adrese yapılır. Var olan dosyanın üstüne yazmaz.
 * @param {{adres: string, anahtar: string, kova: string, hedef: string, kullanici?: string, guncel?: string}} secenekler
 */
export async function geriYukle({ adres, anahtar, kova, hedef, kullanici, guncel }) {
  if (!yerelAdresMi(adres)) throw new Error("Geri yükleme yalnız yerel adrese (127.0.0.1 / localhost) yapılır.");
  const manifest = await manifestOku(hedef, kova);
  let secilen = manifest.files.filter(satir => !satir.removedAt);
  // Tek hesapta bir anlık görüntü silme geçmişini kanıtlamaz. Son doğrulanmış
  // listeyle kesişim al. Aynı yola daha sonra farklı içerik geldiyse eskiyi yazma.
  if (kullanici !== undefined || guncel !== undefined) {
    if (!kullanici || !guvenliYol(kullanici) || kullanici.includes("/") || !guncel) {
      throw new Error("Tek hesap için kullanıcı ve güncel yedek dizini birlikte gerekli.");
    }
    const yeni = await manifestOku(guncel, kova);
    const yollar = new Map(yeni.files.map(dosya => [dosya.path, dosya]));
    if (Date.parse(yeni.takenAt) <= Date.parse(manifest.takenAt)) throw new Error("Liste yedekten daha yeni olmalı.");
    secilen = secilen.filter(dosya => {
      const son = yollar.get(dosya.path);
      return dosya.path.startsWith(kullanici + "/") && son && !son.removedAt && son.sha256 === dosya.sha256 && son.size === dosya.size;
    });
  }
  // Önce tüm seçkiyi kontrol et. Dosyaları topluca bellekte tutma,
  // gönderim sırasında değişen yerel kopyaları da yeniden denetle.
  async function oku(dosya) {
    const veri = await readFile(path.join(hedef, kova, ...dosya.path.split("/")));
    if (veri.length !== dosya.size || ozet(veri) !== dosya.sha256) throw new Error(`Yerel kopya bozuk: ${dosya.path}`);
    return veri;
  }
  for (const dosya of secilen) await oku(dosya);
  let yuklenen = 0;
  for (const dosya of secilen) {
    const veri = await oku(dosya);
    const url = `${adres}/storage/v1/object/${encodeURIComponent(kova)}/${yolKodla(dosya.path)}`;
    const yanit = await istek(url, {
      method: "POST",
      headers: { ...yetkiBasliklari(anahtar), "Content-Type": dosya.mime, "x-upsert": "false" },
      body: veri,
    });
    if (!yanit.ok) throw new Error(`Yüklenemedi (HTTP ${yanit.status}): ${dosya.path}`);
    const kopya = await istek(url, { headers: yetkiBasliklari(anahtar), cache: "no-store" });
    if (!kopya.ok || ozet(Buffer.from(await kopya.arrayBuffer())) !== dosya.sha256) {
      throw new Error(`Yükleme doğrulanamadı: ${dosya.path}`);
    }
    yuklenen += 1;
  }
  return { yuklenen };
}

export function secenekler(argv) {
  const [komut, ...kalan] = argv;
  const sonuc = { komut, kova: VARSAYILAN_KOVA, adres: process.env.SUPABASE_URL || CANLI_ADRES, hedef: "", canli: false };
  for (let i = 0; i < kalan.length; i += 1) {
    if (kalan[i] === "--hedef") sonuc.hedef = kalan[++i] ?? "";
    else if (kalan[i] === "--kova") sonuc.kova = kalan[++i] ?? "";
    else if (kalan[i] === "--adres") sonuc.adres = kalan[++i] ?? "";
    else if (kalan[i] === "--kullanici") sonuc.kullanici = kalan[++i] ?? "";
    else if (kalan[i] === "--guncel") sonuc.guncel = kalan[++i] ?? "";
    else if (kalan[i] === "--canli") sonuc.canli = true;
    else throw new Error(`Bilinmeyen seçenek: ${kalan[i]}`);
  }
  if (!["yedekle", "dogrula", "geri-yukle"].includes(komut)) throw new Error("Komut: yedekle | dogrula | geri-yukle");
  if (!sonuc.hedef) throw new Error("--hedef <klasör> gerekli.");
  if (!/^[a-z0-9-]+$/.test(sonuc.kova)) throw new Error("--kova adı geçersiz.");
  return sonuc;
}

async function anahtarSor() {
  if (process.env.SUPABASE_SECRET_KEY) return process.env.SUPABASE_SECRET_KEY.trim();
  if (!process.stdin.isTTY) throw new Error("Anahtar yok: SUPABASE_SECRET_KEY ortam değişkenini ver.");
  process.stdout.write("Supabase gizli anahtarı (ekrana yazılmaz): ");
  process.stdin.setRawMode(true);
  let girilen = "";
  for await (const parca of process.stdin) {
    const metin = parca.toString("utf8");
    if (metin.includes("\u0003")) process.exit(130);
    if (/[\r\n]/.test(metin)) {
      girilen += metin.replace(/[\r\n].*$/s, "");
      break;
    }
    girilen += metin;
  }
  process.stdin.setRawMode(false);
  process.stdin.pause();
  process.stdout.write("\n");
  return girilen.trim();
}

async function calistir() {
  const s = secenekler(process.argv.slice(2));
  if (bulutKlasoruMu(s.hedef)) throw new Error("Hedef klasör bulutla eşitleniyor (OneDrive, Dropbox…); dosyalar üçüncü tarafa giderdi. Eşitlenmeyen bir klasör seç.");
  const agGerek = s.komut !== "dogrula" || s.canli;
  const anahtar = agGerek ? await anahtarSor() : "";
  if (agGerek && !anahtar) throw new Error("Anahtar boş.");
  if (s.komut === "yedekle") {
    const r = await yedekle({ ...s, anahtar, yaz: (satir) => console.log(satir) });
    console.log(`Kova ${s.kova}: ${r.indirilen} dosya indirildi (${(r.bayt / 1048576).toFixed(1)} MB), ${r.ayni} dosya aynı, ${r.silinmis} dosya canlıda artık yok, ${r.temizlenen} eski kopya kalıcı silindi.`);
    if (r.atlanan.length) console.log(`Güvensiz yol nedeniyle atlanan dosya: ${r.atlanan.length}`);
    const d = await dogrula({ ...s, anahtar, canli: false });
    if (d.sorun.length) throw new Error(`Doğrulama tutmadı: ${d.sorun.length} sorun.`);
    console.log(`YEDEK TAMAM: ${d.dosya} dosya yerelde ve özetleri tutuyor.`);
  } else if (s.komut === "dogrula") {
    const d = await dogrula({ ...s, anahtar });
    console.log(`Yedek tarihi: ${d.takenAt ?? "yok"} · yerelde ${d.dosya} dosya${d.canliSayi == null ? "" : ` · canlıda ${d.canliSayi} dosya`}`);
    if (d.sorun.length) {
      for (const satir of d.sorun.slice(0, 20)) console.log(` - ${satir}`);
      throw new Error(`Doğrulama tutmadı: ${d.sorun.length} sorun.`);
    }
    console.log("DOĞRULAMA GEÇTİ.");
  } else {
    const r = await geriYukle({ ...s, anahtar });
    console.log(`Yerel denemeye ${r.yuklenen} dosya yüklendi.`);
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  calistir().catch((hata) => {
    console.error(hata instanceof Error ? hata.message : String(hata));
    process.exit(1);
  });
}
