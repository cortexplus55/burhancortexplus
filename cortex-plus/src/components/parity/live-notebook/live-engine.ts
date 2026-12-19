import {
  LIVE_COST,
  liveRate,
  liveRevealedCount,
  liveStarts,
  type LiveSpeed,
} from "@/lib/learning/live-writing";

/**
 * Canlı Defter yazım motoru (28 Kasım 2026). React'e dokunmaz; yalnız sınıf ekler/çıkarır ve kalemin konumunu yazar.
 *
 * - Birimler DOM sırasıyla toplanır: `RichBody`'nin canlı çıktısındaki kelime (`.lw`), formül (`.lw-atom`) ve vurgu
 *   (`.lw-hl`) birer birim; kelimesi olmayan her kutu (formül kartı, not, tablo, soru) tek birim (`.lw-block`).
 *   Başlık ve etiketler (`.als-heading`, `.als-kicker`) birim değildir, hep görünür.
 * - Yazım sürerken kapsam `lw-playing` taşır; açılmamış birim görünmez ama yerini kaplar (sayfa kaymaz).
 * - Öğrenci tekerlek, parmak ya da tuşla kaydırırsa izleme o an durur; kaydırma hiç kilitlenmez.
 * - Kapsama yeni içerik gelirse (önce dene sorusu cevaplanınca açılan anlatım) yazım kaldığı yerden sürer.
 * - `follow: "nearest"` (30 Kasım 2026, soru çözüm kartı): kalem, kapsamı içeren en yakın kayan kutuda izlenir
 *   (öğretmen sohbetinin mesaj kutusu; yoksa pencere) ve görünür alanın üstünde kalırsa yukarı da kaydırılır. Sohbet
 *   yeni mesajda kutuyu sona indirdiği için ilk izleme biraz geç başlar.
 * - Derste geçiş yapan kalemin eski konumu yerine yazılan satır izlenir. İlk satır beklemeden görünür olmalı.
 */

export type LivePhaseChange = "playing" | "done";
export type LiveFollow = "window" | "nearest";

type Unit = { el: Element; cost: number };

const SKIP = ".als-kicker, .als-heading, .als-part, [data-lw-skip]";
/** Kalemin ucu ile SVG'nin sol alt köşesi arasındaki pay (px). */
const PEN_TIP = { x: 3, y: 21 };
/** İzleme: kalem görünür alanın bu oranının altına inince sayfa yumuşakça kayar. */
const FOLLOW_LIMIT = 0.78;
const FOLLOW_TARGET = 0.55;
const FOLLOW_EVERY_MS = 320;
/** `nearest` izleme: sohbetin "yeni mesajda sona in" kaydırması bitmeden kalem kovalanmaz. */
const NEAREST_FIRST_FOLLOW_MS = 700;
const SCROLL_KEYS = new Set(["ArrowUp", "ArrowDown", "PageUp", "PageDown", "Home", "End"]);

/** Açılış birimleri, DOM sırasıyla. Kelimesi olmayan kutu tek birim olur ve `lw lw-block` sınıfını alır. */
export function collectLiveUnits(root: Element): Unit[] {
  const out: Unit[] = [];
  const walk = (parent: Element) => {
    for (const child of Array.from(parent.children)) {
      if (child.matches(SKIP)) continue;
      const classes = child.classList;
      if (classes.contains("lw") && !classes.contains("lw-block")) {
        const atom = classes.contains("lw-atom") || classes.contains("lw-hl");
        out.push({ el: child, cost: atom ? LIVE_COST.atom : LIVE_COST.word });
        continue;
      }
      if (child.querySelector(".lw:not(.lw-block)")) {
        walk(child);
        continue;
      }
      // Kutu sarmalayıcısı görünmez (`display: contents`, ör. art arda kart satırı): kartlar tek tek açılır.
      if (typeof window !== "undefined" && window.getComputedStyle(child).display === "contents") {
        walk(child);
        continue;
      }
      classes.add("lw", "lw-block");
      out.push({ el: child, cost: LIVE_COST.block });
    }
  };
  walk(root);
  return out;
}

export function canAnimateLive(): boolean {
  return typeof window !== "undefined" && typeof window.requestAnimationFrame === "function";
}

/** Kapsamı içeren en yakın kayan kutu (taşan ve `overflow-y: auto|scroll`); yoksa `null` (pencere kayar). */
export function nearestScroller(start: Element): HTMLElement | null {
  let node = start.parentElement;
  while (node && node !== document.body && node !== document.documentElement) {
    const style = window.getComputedStyle(node);
    if (/(auto|scroll)/.test(style.overflowY) && node.scrollHeight > node.clientHeight + 1) return node;
    node = node.parentElement;
  }
  return null;
}

function lastLine(el: Element): DOMRect {
  const rects = el.getClientRects();
  return rects.length ? rects[rects.length - 1]! : el.getBoundingClientRect();
}

/** Görünür alan: kutunun alt kaydırma payı (sohbette yazma alanının yüksekliği) görünür sayılmaz. */
function visibleBand(scroller: HTMLElement | null): { top: number; height: number } {
  if (!scroller) return { top: 0, height: window.innerHeight };
  const rect = scroller.getBoundingClientRect();
  const pad = parseFloat(window.getComputedStyle(scroller).scrollPaddingBottom) || 0;
  const top = Math.max(0, rect.top);
  const bottom = Math.min(window.innerHeight, rect.bottom - pad);
  return { top, height: Math.max(120, bottom - top) };
}

/** Sadece ses motorunun gerçek başlangıç ve sözcük olaylarıyla sürülür. */
export type NarrationTrack = {
  elements: Element[];
  phrase(indices: number[]): void;
  word(index: number): void;
  release(): void;
};

export type LiveEngine = {
  beginNarration(reducedMotion: boolean): NarrationTrack;
  /** Baştan yaz (ilk giriş ya da "Tekrar oynat"). */
  play(): void;
  /** Hepsini anında göster ("Hepsini göster"). */
  showAll(): void;
  /** Yazım yok: içerik tam açık (geri dönülen adım, hareket azaltma). */
  settle(): void;
  setSpeed(speed: LiveSpeed): void;
  destroy(): void;
};

export function createLiveEngine(
  scope: HTMLElement,
  pen: HTMLElement | null,
  options: { speed: LiveSpeed; onPhase: (phase: LivePhaseChange) => void; follow?: LiveFollow },
): LiveEngine {
  const nearest = options.follow === "nearest";
  const lesson = !nearest && scope.classList.contains("als-step-content");
  let scroller: HTMLElement | null = null;
  let speed = options.speed;
  let units: Unit[] = [];
  let starts: number[] = [];
  let total = 0;
  let progress = 0;
  let shown = 0;
  let frame = 0;
  let last = 0;
  let follow = true;
  let lastFollow = 0;
  let observer: MutationObserver | null = null;
  let listening = false;
  let reindexQueued = false;
  let narration: NarrationTrack | null = null;

  const stopFollowing = () => {
    follow = false;
  };
  const onKey = (event: KeyboardEvent) => {
    if (SCROLL_KEYS.has(event.key)) follow = false;
  };

  function listen(on: boolean) {
    if (on === listening) return;
    listening = on;
    const method = on ? "addEventListener" : "removeEventListener";
    window[method]("wheel", stopFollowing, { passive: true } as AddEventListenerOptions);
    window[method]("touchmove", stopFollowing, { passive: true } as AddEventListenerOptions);
    window[method]("keydown", onKey as EventListener);
  }

  function index() {
    units = collectLiveUnits(scope);
    starts = liveStarts(units.map((unit) => unit.cost));
    total = units.reduce((sum, unit) => sum + unit.cost, 0);
  }

  function penOff() {
    pen?.classList.remove("is-on");
  }

  function placePen(el: Element, reading = false) {
    if (!pen) return;
    const box = scope.getBoundingClientRect();
    const rect = lastLine(el);
    const block = el.classList.contains("lw-block");
    // Cümlenin devamı zaten görünür. Kalemi satır arasına, etkin sözcüğün altına koy.
    const rawX = (reading ? rect.left + rect.width / 2 : block ? rect.left + Math.min(rect.width, 24) : rect.right + 1) - box.left;
    let x = Math.max(0, Math.min(rawX, box.width - 18));
    let y = rect.bottom - box.top + (reading ? 1 : 0);
    // Etiket kutusu satırın tamamına yayılır. Mürekkep ucunu açıklamanın
    // üstüne indirmek yerine son satırın gerçek metin bitişine yerleştir.
    let beside = false;
    if (reading && el.matches(".als-diagram-label, .als-flow-title, .als-flow-detail")) {
      const range = el.ownerDocument.createRange();
      range.selectNodeContents(el);
      const end = Array.from(range.getClientRects()).at(-1);
      if (end && end.right + 20 <= Math.min(box.right, rect.right + 6)) {
        x = end.right - box.left + 3;
        y = end.bottom - box.top;
        beside = true;
      }
    }
    if (reading) pen.classList.toggle("lw-pen-beside", beside);
    pen.style.transform = `translate3d(${(x - PEN_TIP.x).toFixed(1)}px, ${(y - PEN_TIP.y).toFixed(1)}px, 0)`;
    pen.classList.add("is-on");
  }

  function followLessonLine(el: Element, first: boolean) {
    // Akış sırasında yeni içerik eklenirse kapsayıcı sonradan da kayabilir.
    const container = nearestScroller(scope);
    const band = visibleBand(container);
    const root = scope.parentElement?.closest(".als");
    const header = root?.querySelector(":scope > .als-top")?.getBoundingClientRect();
    const feedback = root?.querySelector(":scope > .als-feedback")?.getBoundingClientRect();
    const viewport = window.visualViewport;
    const top = Math.max(band.top, header?.bottom ?? 0, viewport?.offsetTop ?? 0) + 12;
    const bottom = Math.min(
      band.top + band.height,
      feedback?.top ?? Infinity,
      viewport ? viewport.offsetTop + viewport.height : window.innerHeight,
    ) - 8;
    const height = bottom - top;
    if (height <= 0) return;
    const rect = lastLine(el);
    if (rect.width === 0 && rect.height === 0) return;
    const start = rect.bottom - Math.max(rect.height || 0, PEN_TIP.y);
    // Tek parçada açılan uzun tablo veya şemada ilk okunacak satırı ekranda tut.
    const tall = rect.height > height * FOLLOW_LIMIT;
    const end = tall ? start + PEN_TIP.y : rect.bottom;
    if (start >= top && end <= top + height * FOLLOW_LIMIT) return;
    const delta = tall ? start - top : Math.min(start - top, end - top - height * FOLLOW_TARGET);
    // Üstte kalmış satıra ve kadrajdan çıkmış sözcüğe gecikmeden yetiş.
    const behavior = first || start < top || end > bottom ? "instant" : "smooth";
    if (container) container.scrollTo({ top: Math.max(0, container.scrollTop + delta), behavior });
    else window.scrollTo({ top: Math.max(0, window.scrollY + delta), behavior });
  }

  function followPen(now: number) {
    if (!follow || !pen || now - lastFollow < FOLLOW_EVERY_MS) return;
    const first = lastFollow === -Infinity;
    lastFollow = now;
    if (lesson) {
      const active = units[shown - 1];
      if (active) followLessonLine(active.el, first);
      return;
    }
    if (!nearest) {
      const bottom = pen.getBoundingClientRect().bottom;
      const limit = window.innerHeight * FOLLOW_LIMIT;
      if (bottom > limit) {
        window.scrollTo({ top: window.scrollY + (bottom - window.innerHeight * FOLLOW_TARGET), behavior: "smooth" });
      }
      return;
    }
    const box = pen.getBoundingClientRect();
    const band = visibleBand(scroller);
    const below = box.bottom > band.top + band.height * FOLLOW_LIMIT;
    const above = box.top < band.top + 8;
    if (!below && !above) return;
    const delta = box.bottom - (band.top + band.height * FOLLOW_TARGET);
    if (scroller) scroller.scrollTo({ top: Math.max(0, scroller.scrollTop + delta), behavior: "smooth" });
    else window.scrollTo({ top: Math.max(0, window.scrollY + delta), behavior: "smooth" });
  }

  function reveal() {
    const count = liveRevealedCount(starts, progress);
    for (let at = 0; at < count; at += 1) units[at]!.el.classList.add("is-in");
    if (count > shown && count > 0) placePen(units[count - 1]!.el);
    shown = count;
  }

  function step(now: number) {
    frame = 0;
    const elapsed = last ? Math.min(64, now - last) : 16;
    last = now;
    progress += (elapsed / 1000) * liveRate(total, speed);
    reveal();
    followPen(now);
    if (progress >= total) {
      finish();
      return;
    }
    frame = window.requestAnimationFrame(step);
  }

  function run() {
    if (frame || !canAnimateLive()) return;
    last = 0;
    frame = window.requestAnimationFrame(step);
  }

  function halt() {
    if (frame) window.cancelAnimationFrame(frame);
    frame = 0;
  }

  function finish() {
    halt();
    progress = Math.max(progress, total);
    for (const unit of units) unit.el.classList.add("is-in");
    shown = units.length;
    penOff();
    listen(false);
    options.onPhase("done");
  }

  function observe(on: boolean) {
    if (!on) {
      observer?.disconnect();
      observer = null;
      return;
    }
    if (observer || typeof MutationObserver === "undefined") return;
    const owner = new MutationObserver(() => {
      if (reindexQueued) return;
      reindexQueued = true;
      queueMicrotask(() => {
        reindexQueued = false;
        if (observer !== owner || !scope.classList.contains("lw-playing")) return;
        index();
        // Yeni içerik zaten açılmış bir parçanın ÖNÜNE gelebilir (çözüm kartında ipucu modunda açılan adım, yazılmış
        // cevap kartının üstüne girer): yazım ilk açılmamış parçadan sürer; açılmış olanlar açık kalır.
        const firstHidden = units.findIndex((unit) => !unit.el.classList.contains("is-in"));
        if (firstHidden >= 0 && starts[firstHidden]! < progress) {
          progress = starts[firstHidden]!;
          shown = firstHidden;
        }
        // Yeni içerik (önce dene sorusu cevaplanınca açılan anlatım): yazım kaldığı yerden sürer.
        if (progress < total && !frame) {
          if (!lesson) follow = true;
          listen(true);
          options.onPhase("playing");
          run();
        } else {
          reveal();
        }
      });
    });
    observer = owner;
    observer.observe(scope, { childList: true, subtree: true });
  }

  function beginNarration(reducedMotion: boolean): NarrationTrack {
    narration?.release();
    halt();
    observe(false);
    penOff();
    // Tamamı tek parça yazılan zaman çizelgesi ve süreç kartlarında bile
    // ilgili etiketi bul. Erişilebilirlik için tekrarlanan metni dahil etme.
    const elements = Array.from(scope.querySelectorAll(
      ".lw:not(.lw-block), .als-timeline .als-diagram-label, .als-flow-title, .als-flow-detail",
    ));
    let previous: Element | undefined;
    let phrase: Element[] = [];
    let first = true;
    follow = !reducedMotion;
    listen(follow);
    scope.classList.remove("lw-playing");
    scope.classList.add("lw-narrating");
    if (!reducedMotion) options.onPhase("done");

    function resetMarks() {
      penOff();
      previous?.classList.remove("lw-spoken");
      previous = undefined;
      for (const el of phrase) el.classList.remove("lw-phrase");
      phrase = [];
    }
    function position() {
      if (previous && !reducedMotion) placePen(previous, true);
    }
    const resize = !reducedMotion && typeof ResizeObserver !== "undefined"
      ? new ResizeObserver(position) : null;
    resize?.observe(scope);
    const track: NarrationTrack = {
      elements,
      phrase(indices) {
        if (narration !== track) return;
        resetMarks();
        phrase = indices.map(i => elements[i]).filter(Boolean);
        for (const el of phrase) el.classList.add("lw-phrase");
        if (follow && phrase.length) followLessonLine(phrase[0], first);
        first = false;
      },
      word(i) {
        const el = elements[i];
        if (narration !== track || !el || !phrase.includes(el) || previous === el) return;
        previous?.classList.remove("lw-spoken");
        previous = el;
        el.classList.add("lw-spoken");
        position();
        if (follow) followLessonLine(el, false);
      },
      release() {
        if (narration !== track) return;
        narration = null;
        resize?.disconnect();
        pen?.classList.remove("lw-pen-beside");
        resetMarks();
        scope.classList.remove("lw-narrating");
        listen(false);
      },
    };
    narration = track;
    return track;
  }

  return {
    beginNarration,
    play() {
      narration?.release();
      halt();
      index();
      for (const unit of units) unit.el.classList.remove("is-in");
      progress = 0;
      shown = 0;
      follow = true;
      lastFollow = lesson ? -Infinity : 0;
      if (nearest) {
        scroller = nearestScroller(scope);
        // İlk izleme ~1 sn sonra: rAF zaman damgası `performance.now()` ile aynı saatte.
        lastFollow = (typeof performance !== "undefined" ? performance.now() : 0) + NEAREST_FIRST_FOLLOW_MS;
      }
      scope.classList.add("lw-playing");
      listen(true);
      observe(true);
      options.onPhase("playing");
      reveal();
      if (lesson) followPen(performance.now());
      run();
    },
    showAll() {
      narration?.release();
      halt();
      observe(false);
      listen(false);
      penOff();
      scope.classList.remove("lw-playing");
      progress = total;
      options.onPhase("done");
    },
    settle() {
      narration?.release();
      halt();
      observe(false);
      listen(false);
      penOff();
      scope.classList.remove("lw-playing");
    },
    setSpeed(next) {
      speed = next;
    },
    destroy() {
      narration?.release();
      halt();
      observe(false);
      listen(false);
      penOff();
      scope.classList.remove("lw-playing");
    },
  };
}
