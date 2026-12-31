// Ortak okuyucu. Uygulama çevrimiçiyken pakete gömülür, çevrimdışı ilk açılışta
// aynı dosyayı telefondaki offline.html okur. Yerel ilk açılış salt okunurdur.
export const STORAGE_KEY = "cp.study.offline.v1";
const MAX_ENTRIES = 16;
const LIMIT = 120000;
const FULL = "Telefondaki kayıt alanı dolu. Önce bir kaydı sil veya daha kısa bir içerik seç.";
const FAILED = "Kayıt açılamadı. Çevrimdışı parolanı kontrol et.";
const STORAGE_ERROR = "Telefondaki kayıtlara ulaşılamadı. Uygulamanı güncelleyip tekrar dene.";
const BAD_ITEM = "Bu içerik çevrimdışı çalışmaya uygun değil.";
const SHORT = "En az 10 karakterlik bir çevrimdışı parola belirle.";

// Başlıklar, metin ve kartların iki yüzü. Dosya, adres, hesap, sınav sonucu ve kimlikleri alma.
function clean(value) {
  if (typeof value !== "string" || !value.trim()) throw new Error(BAD_ITEM);
  return value.trim();
}

export function compactEntry(entry) {
  const title = clean(entry?.title);
  const receipt = validTicket(entry.ticket) ? { ticket: entry.ticket } : {};
  if (["summary", "lesson", "podcast"].includes(entry.kind) && Array.isArray(entry.lines) && entry.lines.length) {
    const file = entry.kind === "podcast" && validFile(entry.audio) ? { audio: entry.audio } : {};
    return { kind: entry.kind, title, lines: entry.lines.map(clean), ...receipt, ...file };
  }
  if (entry.kind === "cards" && Array.isArray(entry.cards) && entry.cards.length) {
    const cards = entry.cards.map((c) => ({ front: clean(c?.front), back: clean(c?.back) }));
    return { kind: "cards", title, cards, ...receipt };
  }
  throw new Error(BAD_ITEM);
}

export function addEntry(items, entry) {
  const next = compactEntry(entry);
  const text = JSON.stringify(next);
  const rows = [next, ...items.filter((item) => JSON.stringify(item) !== text)];
  if (rows.length > MAX_ENTRIES) throw new Error(FULL);
  return rows;
}

function toBase64(bytes) {
  let value = "";
  for (let i = 0; i < bytes.length; i += 4096) {
    value += String.fromCharCode(...bytes.subarray(i, i + 4096));
  }
  return btoa(value);
}

function fromBase64(value) {
  const text = atob(value);
  const bytes = new Uint8Array(text.length);
  for (let i = 0; i < text.length; i++) bytes[i] = text.charCodeAt(i);
  return bytes;
}

async function derive(password, salt) {
  const material = await crypto.subtle.importKey("raw", new TextEncoder().encode(password), "PBKDF2", false, ["deriveKey"]);
  return crypto.subtle.deriveKey(
    { name: "PBKDF2", salt, iterations: 600000, hash: "SHA-256" },
    material,
    { name: "AES-GCM", length: 256 },
    false,
    ["encrypt", "decrypt"],
  );
}

export async function encryptStudy(items, password) {
  if (password.trim().length < 10) throw new Error(SHORT);
  if (!items.length || items.length > MAX_ENTRIES) throw new Error(FULL);
  const bytes = new TextEncoder().encode(JSON.stringify(items.map(compactEntry)));
  if (bytes.length > LIMIT) throw new Error(FULL);
  const salt = crypto.getRandomValues(new Uint8Array(16));
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const key = await derive(password, salt);
  const ciphertext = await crypto.subtle.encrypt({ name: "AES-GCM", iv }, key, bytes);
  return ["v1", toBase64(salt), toBase64(iv), toBase64(new Uint8Array(ciphertext))].join(".");
}

export async function decryptStudy(envelope, password) {
  try {
    if (envelope.length > 165000 || password.trim().length < 10) throw new Error();
    const parts = envelope.split(".");
    if (parts.length !== 4 || parts[0] !== "v1") throw new Error();
    const salt = fromBase64(parts[1]);
    const iv = fromBase64(parts[2]);
    if (salt.length !== 16 || iv.length !== 12) throw new Error();
    const key = await derive(password, salt);
    const bytes = await crypto.subtle.decrypt({ name: "AES-GCM", iv }, key, fromBase64(parts[3]));
    const rows = JSON.parse(new TextDecoder().decode(bytes));
    if (!Array.isArray(rows) || rows.length > MAX_ENTRIES || !rows.length) throw new Error();
    return rows.map(compactEntry);
  } catch {
    throw new Error(FAILED);
  }
}

// Yalnız cihazdaki köprü. Web'deki Preferences yedeğine veya localStorage'a yazma.
// İnternet kesildikten sonra çalışması için sonradan yüklenecek JS parçası yok.
async function preferences(method, key, value) {
  const cap = window.Capacitor;
  if (!cap?.nativePromise) throw new Error(STORAGE_ERROR);
  try {
    const options = value === undefined ? { key } : { key, value };
    return await cap.nativePromise("Preferences", method, options);
  } catch {
    throw new Error(STORAGE_ERROR);
  }
}

let closeReader;
let sequence = 0;
let identityVersion = 0;
let activeKey = null;
const OWNER_KEY = STORAGE_KEY + ".owner";

// Sadece giriş yapmış hesabın alanı açılsın. Oturum düşünce önceki
// şifreli kayıt kalır, giriş ekranında kimse o kaydı açamaz veya sıfırlayamaz.
export async function bindOfflineOwner(userId) {
  const version = ++identityVersion;
  const previous = activeKey;
  activeKey = null;
  closeReader?.();
  if (!userId) {
    await preferences("remove", OWNER_KEY).catch(() => undefined);
    return;
  }
  const data = new TextEncoder().encode("cp.offline.owner:" + userId);
  const bytes = new Uint8Array(await crypto.subtle.digest("SHA-256", data));
  if (version !== identityVersion) return;
  const owner = Array.from(bytes, byte => byte.toString(16).padStart(2, "0")).join("");
  const key = STORAGE_KEY + "." + owner;
  if (key !== previous) await preferences("set", OWNER_KEY, owner);
  if (version === identityVersion) activeKey = key;
}

// Yalnız paketteki ilk açılış sayfası son doğrulanmış hesabın kopyasını
// okuyabilir. Buradan kaydetme, silme ve parola sıfırlama yapılamaz.
export async function offlineSnapshot() {
  const owner = (await preferences("get", OWNER_KEY)).value;
  if (typeof owner !== "string" || !/^[a-f0-9]{64}$/.test(owner)) return null;
  return (await preferences("get", STORAGE_KEY + "." + owner)).value;
}

export async function clearOfflineStudy() {
  const key = activeKey;
  activeKey = null;
  ++identityVersion;
  closeReader?.();
  // Çıkışta yalnız açık hesabı temizle. Başka hesaba ait kayıtları arama.
  if (key) await Promise.all([preferences("remove", key), preferences("remove", OWNER_KEY), preferences("remove", key + ".queue"), clearAudio(key)]).catch(() => undefined);
}

// Kuyrukta açık metin, belge kimliği, başlık veya ses bulunmaz. Sunucu bu kapalı
// biletin hem sahibini hem de kaynağın hâlâ erişilebilir olduğunu yeniden doğrular.
const validTicket = value => typeof value === "string" && /^v1\.[\w-]{20,760}$/.test(value);
const validFile = value => typeof value === "string" && /^[0-9a-f]{32}$/.test(value);
let syncing;
let edits = Promise.resolve();
function editQueue(key, edit) {
  const write = edits.then(async () => {
    if (!key || activeKey !== key) return [];
    const text = (await preferences("get", key + ".queue")).value;
    const rows = text ? JSON.parse(text) : [];
    if (!Array.isArray(rows) || activeKey !== key) return [];
    const next = edit(rows.filter(validTicket));
    if (next.length > 64) throw new Error("Bekleyen tekrarlar için önce internete bağlan.");
    if (next.length) await preferences("set", key + ".queue", JSON.stringify(next));
    else await preferences("remove", key + ".queue");
    return next;
  });
  edits = write.catch(() => undefined);
  return write;
}

export async function queueOfflineProgress(ticket) {
  if (!validTicket(ticket) || !activeKey) throw new Error(STORAGE_ERROR);
  await editQueue(activeKey, rows => rows.includes(ticket) ? rows : [...rows, ticket]);
}

export async function syncOfflineProgress() {
  const key = activeKey;
  if (!key || navigator.onLine === false) return;
  if (syncing?.key === key) return syncing.work;
  const work = (async () => {
    await edits;
    const text = (await preferences("get", key + ".queue")).value;
    if (!text || activeKey !== key) return;
    const rows = JSON.parse(text);
    if (!Array.isArray(rows)) return;
    for (const ticket of rows.filter(validTicket)) {
      if (activeKey !== key || navigator.onLine === false) break;
      const result = await fetch("/api/learning/offline-study", {
        method: "POST", cache: "no-store", redirect: "error",
        headers: { "Content-Type": "application/json" }, body: JSON.stringify({ ticket }),
      });
      if (!result.ok || !(await result.json()).synced) continue;
      await editQueue(key, current => current.filter(entry => entry !== ticket));
      window.dispatchEvent?.(new Event("cp:offline-synced"));
    }
  })().catch(() => undefined);
  syncing = { key, work };
  try { await work; } finally { if (syncing?.work === work) syncing = undefined; }
}

async function audioFile(method, owner, id, data) {
  if (!owner || !validFile(id) || !window.Capacitor?.nativePromise) throw new Error(STORAGE_ERROR);
  const path = owner + "." + id + ".bin";
  return window.Capacitor.nativePromise("Filesystem", method, { path, directory: "CACHE", encoding: "utf8", data });
}

async function clearAudio(owner) {
  if (!owner) return;
  const id = (await preferences("get", owner + ".audio")).value;
  if (validFile(id)) await audioFile("deleteFile", owner, id).catch(() => undefined);
  await preferences("remove", owner + ".audio");
}

// Medya uygulamanın özel önbelleğinde ayrı ve şifreli. İşletim sistemi temizlerse
// dersin metinleri ve eşitleme kuyruğu okunabilir kalır.
async function encryptTracks(tracks, password, maxMB) {
  const length = tracks.reduce((total, track) => total + 4 + track.length, 0);
  if (![4, 12, 32].includes(maxMB) || (length + 32) * 4 / 3 + 262144 > maxMB * 1024 * 1024) throw new Error(FULL);
  const bytes = new Uint8Array(length);
  let offset = 0;
  for (const track of tracks) {
    new DataView(bytes.buffer).setUint32(offset, track.length);
    bytes.set(track, offset + 4);
    offset += track.length + 4;
  }
  const salt = crypto.getRandomValues(new Uint8Array(16));
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const secret = await derive(password, salt);
  const cipher = await crypto.subtle.encrypt({ name: "AES-GCM", iv }, secret, bytes);
  return ["audio1", toBase64(salt), toBase64(iv), toBase64(new Uint8Array(cipher))].join(".");
}

async function readTracks(owner, id, password) {
  const { data } = await audioFile("readFile", owner, id);
  if (typeof data !== "string" || data.length > 32 * 1024 * 1024) throw new Error(STORAGE_ERROR);
  const [version, salt, iv, cipher] = data.split(".");
  if (version !== "audio1") throw new Error(STORAGE_ERROR);
  const secret = await derive(password, fromBase64(salt));
  const bytes = await crypto.subtle.decrypt({ name: "AES-GCM", iv: fromBase64(iv) }, secret, fromBase64(cipher));
  const tracks = [];
  const view = new DataView(bytes);
  let offset = 0;
  while (offset < bytes.byteLength) {
    const length = view.getUint32(offset);
    if (!length || offset + 4 + length > bytes.byteLength) throw new Error(STORAGE_ERROR);
    offset += 4;
    const track = new Uint8Array(bytes, offset, length);
    tracks.push(new Blob([track], { type: track[0] === 82 ? "audio/wav" : "audio/mpeg" }));
    offset += length;
  }
  return tracks;
}

function node(tag, text, cls) {
  const el = document.createElement(tag);
  if (text) el.textContent = text;
  if (cls) el.className = cls;
  return el;
}

function action(label, onClick, cls) {
  const button = node("button", label, cls);
  button.type = "button";
  button.addEventListener("click", onClick);
  return button;
}

function passwordBox(label) {
  const box = node("input");
  box.setAttribute("aria-label", label);
  box.type = "password";
  box.placeholder = label;
  box.autocomplete = "off";
  box.maxLength = 128;
  box.required = true;
  return box;
}

// Açık görünüm bir tek paneldir. Parola ve açık metin yalnız burada tutulur.
// Arka plana geçişte, kilitte ve çıkışta oturum temizlenir.
export function openOfflineStudy({ entry, snapshot, onClose, prepare } = {}) {
  closeReader?.();
  const ticket = ++sequence;
  const active = () => sequence === ticket;
  const readOnly = snapshot !== undefined;
  const key = activeKey;
  let items = [];
  let password = "";
  let busy = false;
  const stop = new AbortController();
  let stopAudio;
  // Playback state is confined to the unlocked reader. Never write the
  // chapter title, transcript, URL or position to an unencrypted cache.
  const cursors = new Map();
  const origin = document.activeElement;
  const dialog = node("dialog", null, "cp-off-study");
  dialog.setAttribute("aria-label", "Çevrimdışı çalışmalarım");
  const main = node("div", null, "cp-off-content");
  const status = node("p");
  status.setAttribute("role", "status");
  function close() {
    if (closeReader !== close) return;
    closeReader = undefined;
    sequence++;
    stop.abort();
    stopAudio?.();
    cursors.clear();
    items = [];
    password = "";
    document.removeEventListener("visibilitychange", onHidden);
    window.removeEventListener("pagehide", close);
    document.removeEventListener("keydown", onKey, true);
    dialog.remove();
    origin?.focus?.();
    onClose?.();
  }
  function onHidden() {
    if (document.hidden) close();
  }
  function onKey(event) {
    if (event.key === "Escape") {
      event.preventDefault();
      close();
    }
    // Dersin veya kart destesinin arkadaki klavye kısayollarını çalıştırma.
    if (dialog.contains(event.target)) event.stopPropagation();
  }
  closeReader = close;
  const bar = node("div", null, "cp-off-head");
  bar.append(node("strong", "Çevrimdışı çalış"), action("Kapat", close));
  dialog.append(bar, status, main);
  document.body.append(dialog);
  if (dialog.showModal) dialog.showModal();
  else dialog.setAttribute("open", "");
  document.addEventListener("visibilitychange", onHidden);
  window.addEventListener("pagehide", close);
  document.addEventListener("keydown", onKey, true);

  function pane(...children) {
    stopAudio?.();
    stopAudio = undefined;
    main.replaceChildren(...children);
    status.textContent = "";
    dialog.scrollTop = 0;
    const heading = main.querySelector("h2");
    if (heading) {
      heading.tabIndex = -1;
      heading.focus({ preventScroll: true });
    }
  }

  async function run(fn) {
    if (busy || !active()) return;
    busy = true;
    main.inert = true;
    status.textContent = "Biraz bekle…";
    try {
      await fn();
    } catch (error) {
      status.textContent = error.message || STORAGE_ERROR;
    } finally {
      busy = false;
      main.inert = false;
    }
  }

  async function persist(next) {
    if (readOnly) return;
    const value = next.length ? await encryptStudy(next, password) : undefined;
    if (!active()) return;
    await preferences(value ? "set" : "remove", key, value);
    if (!next.some(item => item.audio)) await clearAudio(key).catch(() => undefined);
    items = next;
    if (!next.length) password = "";
  }

  function finished(item) {
    if (readOnly || !item.ticket) return list();
    void run(async () => {
      await queueOfflineProgress(item.ticket);
      void syncOfflineProgress();
      list();
      status.textContent = "Tekrar kaydedildi. Bağlantın olduğunda ücretsiz eşitlenecek.";
    });
  }

  function study(item) {
    const back = action("Kayıtlarıma dön", list);
    if (item.kind !== "cards") {
      const lines = node("ul");
      for (const line of item.lines) lines.append(node("li", line));
      pane(node("h2", item.title), back, lines);
      if (item.audio && !readOnly) {
        const player = node("audio");
        player.controls = true;
        player.preload = "metadata";
        lines.before(player);
        let src;
        let playing = true;
        const cursor = cursors.get(item.audio) ?? { index: 0, seconds: 0, speed: 1 };
        stopAudio = () => {
          playing = false;
          if (src && !player.ended && Number.isFinite(player.currentTime)) {
            cursors.set(item.audio, { ...cursor, seconds: player.currentTime });
          }
          player.pause();
          if (src) URL.revokeObjectURL(src);
          player.onended = null;
          player.onloadedmetadata = null;
          player.removeAttribute("src");
        };
        void readTracks(key, item.audio, password).then(tracks => {
          if (!playing || !active()) return;
          if (!tracks.length || tracks.length !== item.lines.length) throw new Error(BAD_ITEM);
          const nav = node("div", null, "cp-off-nav");
          const marker = node("p");
          const previous = action("Önceki", () => load(cursor.index-1,0,!player.paused));
          const next = action("Sonraki", () => load(cursor.index+1,0,!player.paused));
          const rate = node("select");
          rate.setAttribute("aria-label","Dinleme hızı");
          for (const speed of [1,1.25,1.5,2]) {
            const option = node("option", speed.toLocaleString("tr")+"×");
            option.value = String(speed);
            rate.append(option);
          }
          rate.value = String(cursor.speed);
          rate.onchange = () => {
            cursor.speed = Number(rate.value);
            player.playbackRate = cursor.speed;
          };
          nav.append(previous,rate,next);
          player.after(nav,marker);
          function load(index, seconds, autoplay) {
            if (!playing || !active() || !tracks[index]) return;
            cursor.index = index;
            previous.disabled = index===0;
            next.disabled = index===tracks.length-1;
            marker.textContent = "Cümle " + (index+1) + " / " + tracks.length;
            lines.querySelector("[aria-current]")?.removeAttribute("aria-current");
            lines.children[index].setAttribute("aria-current","step");
            if (src) URL.revokeObjectURL(src);
            src = URL.createObjectURL(tracks[index]);
            player.onloadedmetadata = () => {
              if (!playing || cursor.index!==index) return;
              if (seconds>0 && seconds<player.duration) player.currentTime = seconds;
              player.playbackRate = cursor.speed;
            };
            player.src = src;
            player.playbackRate = cursor.speed;
            if (autoplay) void player.play().catch(() => {
              if (playing && active()) status.textContent = "Devam etmek için oynat düğmesine dokun.";
            });
          }
          load(cursor.index,cursor.seconds,false);
          player.onended = () => {
            if (cursor.index+1 >= tracks.length) {
              cursors.delete(item.audio);
              return finished(item);
            }
            load(cursor.index+1,0,true);
          };
        }).catch(() => {
          if (playing && active()) status.textContent = "Ses kaydı açılamadı. Wi-Fi üzerinden paketi yenileyebilirsin.";
        });
      }
      if (item.ticket && !readOnly) main.append(action("Tekrarı bitir", () => finished(item), "cp-off-primary"));
      return;
    }
    let index = 0;
    let flipped = false;
    function card() {
      const current = item.cards[index];
      const face = action(flipped ? current.back : current.front, () => {
        flipped = !flipped;
        card();
      }, "cp-off-face");
      const nav = node("div", null, "cp-off-nav");
      const prev = action("Önceki", () => { index--; flipped = false; card(); });
      prev.disabled = index === 0;
      const last = index + 1 === item.cards.length;
      nav.append(prev, action(last ? "Bitir" : "Sonraki", () => {
        if (last) return finished(item);
        index++;
        flipped = false;
        card();
      }, "cp-off-primary"));
      pane(node("h2", item.title), node("p", (flipped ? "Yanıt" : "Soru") + " · " + (index + 1) + " / " + item.cards.length),
        face, node("p", "Çevirmek için karta dokun."), nav, back);
      face.focus({ preventScroll: true });
    }
    card();
  }

  function list() {
    const entries = node("div", null, "cp-off-list");
    for (const item of items) {
      const row = node("div", null, "cp-off-row");
      const type = item.kind === "cards" ? item.cards.length + " kart" : item.kind === "lesson" ? "Ders" : item.kind === "podcast" ? (readOnly ? "Podcast metni" : "Podcast") : "Özet";
      row.append(action(type + " · " + item.title, () => study(item)));
      if (!readOnly) {
        const remove = action("Sil", () => {
          pane(node("h2", "Telefondan silinsin mi?"), node("p", item.title),
            action("Evet, sil", () => run(async () => {
              await persist(items.filter((row) => row !== item));
              list();
              status.textContent = "Telefondaki kopya silindi.";
            })), action("Vazgeç", list));
        });
        remove.setAttribute("aria-label", "Sil · " + item.title);
        row.append(remove);
      }
      entries.append(row);
    }
    pane(node("h2", "Kayıtlarım"), entries, node("p", items.length
      ? (readOnly ? "Bu açılışta yalnızca okuyabilirsin. İlerlemen değişmez." : "Günlük paketteki tekrarlar ücretsiz eşitlenir. Sınav puanın değişmez.")
      : "Bir özeti veya kart destesini açıp “Çevrimdışı kaydet”i seç."));
    if (!readOnly && prepare && navigator.onLine !== false) main.append(action("Wi-Fi ile günlük paket", daily));
  }

  function daily() {
    const size = node("select");
    size.setAttribute("aria-label", "Paketin saklama sınırı");
    for (const amount of [4, 12, 32]) {
      const option = node("option", amount + " MB");
      option.value = String(amount);
      size.append(option);
    }
    const input = passwordBox("Yeni çevrimdışı parola");
    const repeat = passwordBox("Parolayı tekrarla");
    const submit = action("İzin ver ve indir", () => run(async () => {
      if (!password && input.value !== repeat.value) throw new Error("Parolalar aynı olmalı.");
      const provided = password || input.value;
      if (provided.trim().length < 10) throw new Error(SHORT);
      const limit = Number(size.value);
      const pack = await prepare(limit, stop.signal);
      if (!active()) return;
      if (key !== STORAGE_KEY + "." + pack.owner) throw new Error(STORAGE_ERROR);
      let next = items.filter(item => !item.ticket);
      const id = pack.audio.length ? Array.from(crypto.getRandomValues(new Uint8Array(16)), b => b.toString(16).padStart(2, "0")).join("") : null;
      for (const item of pack.entries) {
        if (!validTicket(item.ticket)) throw new Error(BAD_ITEM);
        next = addEntry(next, item.kind === "podcast" ? { ...item, audio: id } : item);
      }
      const encrypted = await encryptStudy(next, provided);
      const media = id ? await encryptTracks(pack.audio, provided, limit) : null;
      if (!active()) return;
      const previous = (await preferences("get", key + ".audio")).value;
      if (!active()) return;
      try {
        if (id) await audioFile("writeFile", key, id, media);
        if (!active()) throw new Error(STORAGE_ERROR);
        await preferences(id ? "set" : "remove", key + ".audio", id || undefined);
        if (!active()) throw new Error(STORAGE_ERROR);
        await preferences("set", key, encrypted);
      } catch {
        if (id) await audioFile("deleteFile", key, id).catch(() => undefined);
        if (activeKey === key) await preferences(previous ? "set" : "remove", key + ".audio", previous || undefined).catch(() => undefined);
        throw new Error(FULL);
      }
      if (validFile(previous)) await audioFile("deleteFile", key, previous).catch(() => undefined);
      if (!active()) return;
      items = next;
      password = provided;
      input.value = repeat.value = "";
      list();
      status.textContent = (pack.today ? "Günlük paket hazır." : "Bugüne ait ders bulunamadı. Son çalışmaların hazır.") +
        (pack.missingAudio ? " Sesi eksik podcast indirilmedi." : "");
    }), "cp-off-primary");
    pane(node("h2", "Günlük paket"), node("p", "Bugünün hazır derslerini, özetlerini, konu kartlarını ve varsa aynı konudaki hazır bir podcast’i indir. Bugün ders yoksa son çalışmaların alınır. Yeni paket eskisinin yerini alır. Elle kaydettiklerin korunur."),
      node("p", "Yalnız bu indirmeye izin verirsin. Wi-Fi kesilirse indirme durur. Tekrarların bağlantı gelince ücretsiz eşitlenir."),
      node("p", "Saklama sınırı"), size,
      ...(!password ? [node("p", "Hesap şifrenden farklı, en az 10 karakterlik bir parola seç. Çıkışta kopyalar silinir."), input, repeat] : []),
      submit, action("Vazgeç", list));
  }

  function login(value) {
    const create = !value;
    if (create && !entry) return list();
    const input = passwordBox(create ? "Yeni çevrimdışı parola" : "Çevrimdışı parola");
    const repeat = passwordBox("Parolayı tekrarla");
    const form = node("form");
    form.append(input);
    if (create) form.append(repeat);
    const save = node("button", entry ? "Telefona kaydet" : "Kayıtlarımı aç", "cp-off-primary");
    save.type = "submit";
    form.append(save);
    if (entry && value) {
      const read = node("button", "Kayıtlarımı aç");
      read.type = "submit";
      form.append(read);
    }
    form.addEventListener("submit", (event) => {
      event.preventDefault();
      const adding = entry && (!event.submitter || event.submitter === save);
      void run(async () => {
        if (create && input.value !== repeat.value) throw new Error("Parolalar aynı olmalı.");
        const provided = input.value;
        const rows = create ? [] : await decryptStudy(value, provided);
        if (!active()) return;
        password = provided;
        items = rows;
        if (adding) await persist(addEntry(rows, entry));
        input.value = repeat.value = "";
        list();
        if (adding) status.textContent = "Telefona kaydedildi.";
      });
    });
    pane(node("h2", entry ? entry.title : "Kayıtlarım"),
      node("p", create ? "Yalnız bu telefona, şifreli olarak kaydedilir. Hesap şifrenden farklı, en az 10 karakterli bir parola seç. Çıkış yaptığında kopyalar silinir."
        : "Bu telefona kaydettiğin içerikleri açmak için çevrimdışı parolanı gir."), form);
    if (value && !readOnly) {
      main.append(action("Parolamı unuttum", () => {
        pane(node("h2", "Çevrimdışı kayıtları sıfırla"), node("p", "Bu telefondaki tüm çevrimdışı kopyalar silinecek. Hesabındaki dersler korunur."),
          action("Tüm kopyaları sil", () => run(async () => {
            await persist([]);
            login(null);
            status.textContent = "Telefondaki kopyalar silindi.";
          })), action("Vazgeç", () => login(value)));
      }));
    }
  }

  void run(async () => {
    if (!readOnly && !key) throw new Error("Çevrimdışı kayıtların için önce hesabına giriş yap.");
    const value = readOnly ? snapshot : (await preferences("get", key)).value;
    if (!active()) return;
    if (!window.crypto?.subtle) throw new Error("Bu cihaz şifreli kaydı açamıyor.");
    login(value);
  });
  return close;
}
