import type { Page, Request } from "@playwright/test";
import { NO_CLICK_PATTERNS } from "./her-tus-pages";

/*
  Her tuş kalite kapısı (L-9A, 11 Aralık 2026): sayfadaki etkileşimli öğeleri toplar, her birine tıklar ve bir etki
  arar: adres değişti · DOM değişti · ağ isteği gitti · pencere (dialog, dosya seçici, yeni sekme) açıldı · odak taşındı
  · form denetiminin değeri değişti. Hiçbiri yoksa "ölü düğme". Aynı turda: erişilebilir ad, dokunma hedefi, üstüne
  binen öğe.

  Gürültü: kendiliğinden değişen düğümler (saat, mikrofon çubukları, animasyon döngüsü) sayfa açılınca bir saniye
  izlenir; tıklamadan sonra yalnız bu kümenin DIŞINDAKİ değişiklik "DOM değişti" sayılır. Önceden yükleme (Next
  `prefetch`) ve statik dosya istekleri ağ etkisi sayılmaz.
*/

export type Target = {
  key: string;
  index: number;
  tag: string;
  role: string;
  name: string;
  href: string | null;
  external: boolean;
  inlineLink: boolean;
  width: number;
  height: number;
  enabled: boolean;
  /** Zaten seçili sekme, filtre, radyo ya da sayfa: tıklamak bir şey değiştirmez, tıklanmaz. */
  selected: boolean;
  /** Teşhis için: öğenin ve ebeveyninin ilk sınıfları. */
  cls: string;
  kind: "button" | "link" | "tab" | "switch" | "checkbox" | "radio" | "select" | "summary";
};

export type Finding = { page: string; target: string; problem: string };

const SELECTOR = [
  "button",
  "a[href]",
  "summary",
  "select",
  "input[type=checkbox]",
  "input[type=radio]",
  "[role=button]",
  "[role=tab]",
  "[role=switch]",
  "[role=checkbox]",
  "[role=radio]",
  "[role=menuitem]",
  "[role=option]",
].join(",");

/** Sayfadaki görünür etkileşimli öğeleri işaretler (`data-ht`) ve tanımlarını döner. */
export async function collectTargets(page: Page): Promise<Target[]> {
  return page.evaluate((selector) => {
    // Önceki toplamanın işaretleri silinir (gizlenen öğede kalan eski numara yeni numarayla çakışmasın).
    for (const old of Array.from(document.querySelectorAll("[data-ht]"))) old.removeAttribute("data-ht");
    const all = Array.from(document.querySelectorAll<HTMLElement>(selector));
    const seen = new Map<string, number>();
    const out: Target[] = [];
    const nameOf = (el: HTMLElement): string => {
      const aria = el.getAttribute("aria-label")?.trim();
      if (aria) return aria;
      const by = el.getAttribute("aria-labelledby");
      if (by) {
        const text = by
          .split(/\s+/)
          .map((id) => document.getElementById(id)?.textContent?.trim() ?? "")
          .join(" ")
          .trim();
        if (text) return text;
      }
      if (el instanceof HTMLInputElement || el instanceof HTMLSelectElement) {
        const labels = el.labels ? Array.from(el.labels).map((label) => label.textContent?.trim() ?? "").join(" ").trim() : "";
        if (labels) return labels;
      }
      const text = (el.innerText || el.textContent || "").replace(/\s+/g, " ").trim();
      if (text) return text;
      const title = el.getAttribute("title")?.trim();
      if (title) return title;
      const img = el.querySelector("img[alt]")?.getAttribute("alt")?.trim();
      if (img) return img;
      const svgTitle = el.querySelector("svg title")?.textContent?.trim();
      if (svgTitle) return svgTitle;
      return "";
    };
    const visible = (el: HTMLElement) => {
      if (el.closest("[hidden],[inert],[aria-hidden=true]")) return false;
      // Kapalı <details> içindeki öğe çizilmez (yalnız özeti görünür).
      const closed = el.closest("details:not([open])");
      if (closed && !(el.tagName === "SUMMARY" && el.parentElement === closed) && !el.closest("summary")) return false;
      const style = getComputedStyle(el);
      if (style.visibility === "hidden" || style.display === "none" || Number(style.opacity) === 0) return false;
      const rect = el.getBoundingClientRect();
      // Yalnız ekran okuyucu için (1 px'lik kırpılmış kutu) ya da sayfanın dışına itilmiş öğe ("İçeriğe atla" odak
      // alınca görünür): dokunulan bir hedef değil.
      if (rect.width <= 1 || rect.height <= 1) return false;
      if (rect.bottom + scrollY <= 0 || rect.right + scrollX <= 0) return false;
      return true;
    };
    // Geliştirme göstergesi ve Next'in kendi araçları taranmaz.
    // Örnek ekranın kendi iskelesi (`data-her-tus="iskele"`: fikstürü süren düğme, ürünün parçası değil) de taranmaz.
    const foreign = (el: HTMLElement) =>
      Boolean(el.closest('nextjs-portal, [data-nextjs-toast], #__next-build-watcher, [data-her-tus="iskele"]'));
    for (const el of all) {
      if (foreign(el) || !visible(el)) continue;
      // Etiketin içindeki onay kutusu/seçim çoğu zaman gizlidir; etiket ayrı öğe değil, kutu tıklanır.
      const tag = el.tagName.toLowerCase();
      const role = el.getAttribute("role") ?? "";
      const type = el instanceof HTMLInputElement ? el.type : "";
      const kind: Target["kind"] =
        tag === "a"
          ? "link"
          : tag === "summary"
            ? "summary"
            : tag === "select"
              ? "select"
              : type === "checkbox" || role === "checkbox"
                ? "checkbox"
                : type === "radio" || role === "radio"
                  ? "radio"
                  : role === "tab"
                    ? "tab"
                    : role === "switch"
                      ? "switch"
                      : "button";
      const name = nameOf(el).slice(0, 80);
      const href = el instanceof HTMLAnchorElement ? el.getAttribute("href") : null;
      const external = Boolean(href && /^(https?:|mailto:|tel:|sms:|whatsapp:)/i.test(href) && !href.startsWith(location.origin));
      // Cümlenin içindeki bağlantı (WCAG 2.5.8 istisnası): ebeveyn metni bağlantıdan uzun ve satır içi.
      const parentText = (el.parentElement?.innerText ?? "").replace(/\s+/g, " ").trim();
      const inlineLink =
        tag === "a" && getComputedStyle(el).display === "inline" && parentText.length > (el.innerText || "").trim().length + 8;
      const disabled =
        (el as HTMLButtonElement).disabled === true ||
        el.getAttribute("aria-disabled") === "true" ||
        Boolean(el.closest("fieldset[disabled]")) ||
        getComputedStyle(el).pointerEvents === "none";
      const selected =
        el.getAttribute("aria-selected") === "true" ||
        el.getAttribute("aria-pressed") === "true" ||
        (el.getAttribute("aria-current") ?? "false") !== "false" ||
        (kind === "radio" && (el.getAttribute("aria-checked") === "true" || (el as HTMLInputElement).checked === true));
      const base = `${tag}|${role}|${name}`;
      const count = seen.get(base) ?? 0;
      seen.set(base, count + 1);
      const index = out.length;
      el.setAttribute("data-ht", String(index));
      const rect = el.getBoundingClientRect();
      out.push({
        key: `${base}|${count}`,
        index,
        tag,
        role,
        name,
        href,
        external,
        inlineLink,
        width: Math.round(rect.width),
        height: Math.round(rect.height),
        enabled: !disabled,
        selected,
        cls: [el, el.parentElement]
          .map((node) => (node && typeof node.className === "string" ? node.className.split(/\s+/).filter(Boolean).slice(0, 3).join(".") : ""))
          .join(" < "),
        kind,
      });
    }
    return out;
  }, SELECTOR);
}

/** Kendiliğinden değişen düğümleri izleyen gözlemciyi kurar ve `ms` boyunca gürültüyü öğrenir. */
export async function installObserver(page: Page, ms: number): Promise<void> {
  await page.evaluate(async (learnMs) => {
    type HT = { noisy: Set<Node>; hits: number; learning: boolean; observer?: MutationObserver };
    const w = window as unknown as { __ht?: HT };
    w.__ht?.observer?.disconnect();
    const state: HT = { noisy: new Set(), hits: 0, learning: true };
    const nodeOf = (record: MutationRecord) => record.target;
    state.observer = new MutationObserver((records) => {
      for (const record of records) {
        // Tarayıcının işaret özniteliği sayılmaz.
        if (record.type === "attributes" && record.attributeName === "data-ht") continue;
        const node = nodeOf(record);
        if (state.learning) {
          state.noisy.add(node);
          continue;
        }
        let cursor: Node | null = node;
        let noisy = false;
        while (cursor) {
          if (state.noisy.has(cursor)) {
            noisy = true;
            break;
          }
          cursor = cursor.parentNode;
        }
        if (!noisy) state.hits += 1;
      }
    });
    state.observer.observe(document.documentElement, { subtree: true, childList: true, attributes: true, characterData: true });
    w.__ht = state;
    await new Promise((resolve) => setTimeout(resolve, learnMs));
    state.learning = false;
  }, ms);
}

type Snapshot = { url: string; active: string; hits: number; dialogs: number; controls: string; callbacks: number };

async function snapshot(page: Page, index: number): Promise<Snapshot> {
  return page.evaluate((i) => {
    const w = window as unknown as { __ht?: { hits: number }; __htCallbacks?: number };
    const active = document.activeElement as HTMLElement | null;
    const target = document.querySelector<HTMLElement>(`[data-ht="${i}"]`);
    const control =
      // Canlı sohbet de değişirken açılır bölümün kendi durumunu ölç.
      target?.tagName === "SUMMARY" && target.parentElement instanceof HTMLDetailsElement
        ? String(target.parentElement.open)
        : target instanceof HTMLInputElement
          ? `${target.checked}|${target.value}`
          : target instanceof HTMLSelectElement
            ? target.value
            : `${target?.getAttribute("aria-checked") ?? ""}|${target?.getAttribute("aria-selected") ?? ""}|${target?.getAttribute("aria-pressed") ?? ""}|${target?.getAttribute("aria-expanded") ?? ""}`;
    return {
      url: location.href,
      active: active ? `${active.tagName}#${active.getAttribute("data-ht") ?? active.id ?? ""}|${active.getAttribute("aria-label") ?? ""}` : "",
      hits: w.__ht?.hits ?? 0,
      dialogs: document.querySelectorAll("[role=dialog],[aria-modal=true],dialog[open]").length,
      controls: control,
      callbacks: w.__htCallbacks ?? 0,
    };
  }, index);
}

export function noClickReason(target: Target): string | null {
  for (const rule of NO_CLICK_PATTERNS) if (rule.pattern.test(target.name)) return rule.reason;
  return null;
}

/** Ağ etkisi sayılan istek: önceden yükleme, statik dosya ve tarayıcının kendi istekleri değil. */
export function meaningfulRequest(request: Request): boolean {
  const url = request.url();
  if (/\/_next\/static\/|\/_next\/image|\.(png|jpe?g|webp|svg|woff2?|css|js|map|ico|mp3|wav)(\?|$)/i.test(url)) return false;
  const headers = request.headers();
  if (headers["next-router-prefetch"] || headers["purpose"] === "prefetch") return false;
  return true;
}

export type ClickResult = { effect: string | null; navigated: boolean; dialogOpened: boolean };

/**
 * Tek öğeye tıklar ve etkiyi bekler (en çok `waitMs`). Etki adı ya da null döner. Tıklanamazsa (başka öğe üstüne
 * biniyor, ekran dışında) hata metni fırlatır.
 */
export async function clickAndObserve(page: Page, target: Target, counters: { requests: number; popups: number; choosers: number; dialogs: number }, waitMs = 700): Promise<ClickResult> {
  const before = await snapshot(page, target.index);
  const requestsBefore = counters.requests;
  const popupsBefore = counters.popups;
  const choosersBefore = counters.choosers;
  const nativeBefore = counters.dialogs;
  const locator = page.locator(`[data-ht="${target.index}"]`);
  await locator.click({ timeout: 2500 });
  const deadline = Date.now() + waitMs;
  let effect: string | null = null;
  let after = before;
  while (Date.now() < deadline) {
    await page.waitForTimeout(60);
    if (page.isClosed()) break;
    try {
      after = await snapshot(page, target.index);
    } catch {
      // Sayfa gezindi: bağlam yok oldu.
      effect = "adres değişti";
      break;
    }
    if (after.url !== before.url) effect = "adres değişti";
    else if (counters.popups > popupsBefore) effect = "yeni sekme";
    else if (counters.choosers > choosersBefore) effect = "dosya seçici";
    else if (counters.dialogs > nativeBefore) effect = "tarayıcı penceresi";
    else if (after.dialogs !== before.dialogs) effect = "pencere açıldı/kapandı";
    else if (after.controls !== before.controls) effect = "denetimin değeri değişti";
    else if (after.callbacks > before.callbacks) effect = "üst bileşene bildirdi (örnek ekran)";
    else if (after.hits > before.hits) effect = "DOM değişti";
    else if (counters.requests > requestsBefore) effect = "ağ isteği";
    else if (after.active !== before.active && !after.active.includes(`#${target.index}|`)) effect = "odak taşındı";
    if (effect) break;
  }
  return { effect, navigated: after.url !== before.url || effect === "adres değişti", dialogOpened: after.dialogs > before.dialogs };
}

/**
 * Etkin dokunma alanı: görünen kutu 44 px'ten küçükse, ortadan ±21 px'teki noktaların hâlâ bu öğeye düştüğüne bakılır
 * (depodaki görünmez `::after` genişletmesi öğenin kendisine düşer). `[genişlik yeter, yükseklik yeter]`.
 */
export async function touchOk(page: Page, index: number): Promise<[boolean, boolean]> {
  return page.evaluate((i) => {
    const el = document.querySelector<HTMLElement>(`[data-ht="${i}"]`);
    if (!el) return [true, true];
    el.scrollIntoView({ block: "center", inline: "nearest" });
    // Ölçüm anında görünmeyen ya da dokunulamayan öğe (kaydırınca gizlenen) ölçülmez; görünür hâli başka anda ölçülür.
    const style = getComputedStyle(el);
    // `pointer-events: none` da o an dokunulamayan öğedir (soru çubuğu küçülme hareketi boyunca dokunuş almaz, 17 Aralık
    // 2026). Kalıcı olarak dokunulamayan düğme tıklama turunda "tıklanamadı" diye yine raporlanır.
    if (el.closest("[inert],[hidden]") || style.visibility === "hidden" || Number(style.opacity) === 0 || style.pointerEvents === "none") return [true, true];
    const rect = el.getBoundingClientRect();
    const cx = rect.left + rect.width / 2;
    const cy = rect.top + rect.height / 2;
    // Denetimin etiketi de dokunma alanıdır (etikete dokunmak denetimi değiştirir).
    const label =
      el instanceof HTMLInputElement || el instanceof HTMLSelectElement ? (el.labels?.[0] ?? null) : el.closest("label");
    const ours = (x: number, y: number) => {
      if (x < 0 || y < 0 || x > innerWidth || y > innerHeight) return false;
      const hit = document.elementFromPoint(x, y);
      return Boolean(hit && (el === hit || el.contains(hit) || (label && (label === hit || label.contains(hit)))));
    };
    const wide = rect.width >= 44 || (ours(cx - 21, cy) && ours(cx + 21, cy));
    const tall = rect.height >= 44 || (ours(cx, cy - 21) && ours(cx, cy + 21));
    return [wide, tall] as [boolean, boolean];
  }, index);
}

/** Öğenin ortası başka bir öğenin altında mı (görünür metinle çakışan öğe)? */
export async function coveredBy(page: Page, index: number): Promise<string | null> {
  return page.evaluate((i) => {
    const el = document.querySelector<HTMLElement>(`[data-ht="${i}"]`);
    if (!el) return null;
    el.scrollIntoView({ block: "center", inline: "nearest" });
    // Kaydırma sayfanın durumunu değiştirebilir (soru çubuğu küçülünce mikrofonu gizlenir, `inert` olur): ölçüm anında
    // görünmeyen ya da dokunulamayan öğe bir hedef değil, "üstü kapalı" sayılmaz.
    const style = getComputedStyle(el);
    if (el.closest("[inert],[hidden]") || style.visibility === "hidden" || Number(style.opacity) === 0 || style.pointerEvents === "none") return null;
    const rect = el.getBoundingClientRect();
    const x = rect.left + rect.width / 2;
    const y = rect.top + rect.height / 2;
    if (x < 0 || y < 0 || x > innerWidth || y > innerHeight) return null;
    const hit = document.elementFromPoint(x, y);
    if (!hit || el === hit || el.contains(hit) || hit.contains(el)) return null;
    // Etiketin içindeki denetim: etikete tıklamak denetime gider.
    if (hit.closest("label") && hit.closest("label")?.contains(el)) return null;
    const label = (hit as HTMLElement).getAttribute("aria-label") ?? (hit.textContent ?? "").trim().slice(0, 40);
    return `${hit.tagName.toLowerCase()}${hit.className && typeof hit.className === "string" ? "." + hit.className.split(/\s+/).slice(0, 2).join(".") : ""} "${label}"`;
  }, index);
}

/**
 * Görünmez yazı: öğenin yazısı ardındaki düz zeminle aynı renkte mi (karşıtlık < 1,5)? Gradyan ya da resim zemin
 * ölçülmez (yanlış alarm vermesin). Uygulamanın teması beyaz hap birincil eylem kullandığı için, yazısını sabit beyaz
 * yazan eski bir düğme kuralı beyaz zeminde beyaz yazı bırakır; bu denetim onu yakalar.
 */
export async function invisibleText(page: Page, index: number): Promise<string | null> {
  return page.evaluate((i) => {
    const el = document.querySelector<HTMLElement>(`[data-ht="${i}"]`);
    if (!el || !(el.innerText ?? "").trim()) return null;
    const parse = (value: string) => {
      const m = value.match(/rgba?\(([\d.]+),\s*([\d.]+),\s*([\d.]+)(?:,\s*([\d.]+))?\)/);
      return m ? { r: +m[1]!, g: +m[2]!, b: +m[3]!, a: m[4] === undefined ? 1 : +m[4] } : null;
    };
    const lum = (c: { r: number; g: number; b: number }) => {
      const ch = (v: number) => {
        const s = v / 255;
        return s <= 0.03928 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4;
      };
      return 0.2126 * ch(c.r) + 0.7152 * ch(c.g) + 0.0722 * ch(c.b);
    };
    // Yazıyı taşıyan en derin öğe: düğmenin kendi rengi ya da içindeki yazının rengi.
    const textEl =
      [...el.querySelectorAll<HTMLElement>("*")].find((child) => child.childElementCount === 0 && (child.textContent ?? "").trim()) ?? el;
    const color = parse(getComputedStyle(textEl).color);
    if (!color || color.a < 0.5) return null;
    let node: HTMLElement | null = textEl;
    while (node) {
      const style = getComputedStyle(node);
      if (style.backgroundImage && style.backgroundImage !== "none") return null;
      const bg = parse(style.backgroundColor);
      if (bg && bg.a >= 0.95) {
        const [hi, lo] = [lum(color), lum(bg)].sort((a, b) => b - a) as [number, number];
        const ratio = (hi + 0.05) / (lo + 0.05);
        return ratio < 1.5 ? `görünmez yazı: ${style.backgroundColor} zeminde ${getComputedStyle(textEl).color} (${ratio.toFixed(2)}:1)` : null;
      }
      if (bg && bg.a > 0.05) return null;
      node = node.parentElement;
    }
    return null;
  }, index);
}
