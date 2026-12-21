// Ortak okuyucu. Uygulama çevrimiçiyken pakete gömülür, çevrimdışı ilk açılışta
// aynı dosyayı telefondaki offline.html okur. Burada ağ çağrısı veya hesap verisi yok.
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
  if (entry.kind === "summary" && Array.isArray(entry.lines) && entry.lines.length) {
    return { kind: "summary", title, lines: entry.lines.map(clean) };
  }
  if (entry.kind === "cards" && Array.isArray(entry.cards) && entry.cards.length) {
    const cards = entry.cards.map((c) => ({ front: clean(c?.front), back: clean(c?.back) }));
    return { kind: "cards", title, cards };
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
  return Uint8Array.from(atob(value), (char) => char.charCodeAt(0));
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
  if (key) await Promise.all([preferences("remove", key), preferences("remove", OWNER_KEY)]).catch(() => undefined);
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
export function openOfflineStudy({ entry, snapshot, onClose } = {}) {
  closeReader?.();
  const ticket = ++sequence;
  const active = () => sequence === ticket;
  const readOnly = snapshot !== undefined;
  const key = activeKey;
  let items = [];
  let password = "";
  let busy = false;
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
    items = next;
    if (!next.length) password = "";
  }

  function study(item) {
    const back = action("Kayıtlarıma dön", list);
    if (item.kind === "summary") {
      const lines = node("ul");
      for (const line of item.lines) lines.append(node("li", line));
      pane(node("h2", item.title), back, lines);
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
        if (last) return list();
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
      const type = item.kind === "summary" ? "Özet" : item.cards.length + " kart";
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
      ? "Bu tekrar kredi harcamaz ve ders ilerlemeni değiştirmez."
      : "Bir özeti veya kart destesini açıp “Çevrimdışı kaydet”i seç."));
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
        : "Bu telefona kaydettiğin özet ve kartları açmak için çevrimdışı parolanı gir."), form);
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
