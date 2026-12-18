const TOOL_LABEL: Record<string, string> = {
  quiz: "Konu Testi",
  tf: "Doğru / Yanlış",
  flash: "Kartlar",
  podcast: "Podcast",
  sozlu: "Sözlü deneme",
  yazili: "Yazılı deneme",
};

export function downloadStudioCard(input: {
  tool: string;
  topic: string;
  title: string;
  scoreLabel?: string;
}) {
  const canvas = document.createElement("canvas");
  canvas.width = 1080;
  canvas.height = 1350;
  const ctx = canvas.getContext("2d");
  if (!ctx) return;

  const gold = "#f4ae0b";
  const bg = ctx.createLinearGradient(0, 0, 0, canvas.height);
  bg.addColorStop(0, "#1a1408");
  bg.addColorStop(0.45, "#0a0a0c");
  bg.addColorStop(1, "#050505");
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, canvas.width, canvas.height);

  const glow = ctx.createRadialGradient(540, 180, 20, 540, 180, 420);
  glow.addColorStop(0, "rgba(244, 174, 11, 0.28)");
  glow.addColorStop(1, "transparent");
  ctx.fillStyle = glow;
  ctx.fillRect(0, 0, canvas.width, canvas.height);

  ctx.strokeStyle = "rgba(244, 174, 11, 0.35)";
  ctx.lineWidth = 4;
  ctx.strokeRect(48, 48, canvas.width - 96, canvas.height - 96);

  ctx.fillStyle = gold;
  ctx.font = "600 28px Figtree, system-ui, sans-serif";
  ctx.fillText("CORTEX PLUS", 88, 140);
  ctx.fillStyle = "#a3a3a3";
  ctx.font = "500 26px Figtree, system-ui, sans-serif";
  ctx.fillText((TOOL_LABEL[input.tool] ?? input.tool).toUpperCase(), 88, 186);

  ctx.fillStyle = "#fafafa";
  ctx.font = "700 72px Figtree, system-ui, sans-serif";
  wrapText(ctx, input.title, 88, 360, 900, 82);

  if (input.scoreLabel) {
    ctx.fillStyle = gold;
    ctx.font = "800 120px Figtree, system-ui, sans-serif";
    ctx.fillText(input.scoreLabel, 88, 780);
  }

  ctx.fillStyle = "#d4d4d4";
  ctx.font = "400 32px Figtree, system-ui, sans-serif";
  wrapText(ctx, input.topic || "Cortex Plus stüdyo", 88, 900, 900, 42);

  ctx.fillStyle = "rgba(255,255,255,0.45)";
  ctx.font = "500 24px Figtree, system-ui, sans-serif";
  ctx.fillText("cortexplus.app", 88, 1240);

  const link = document.createElement("a");
  link.download = `cortex-${input.tool}-kart.png`;
  link.href = canvas.toDataURL("image/png");
  link.click();
}

function wrapText(
  ctx: CanvasRenderingContext2D,
  text: string,
  x: number,
  y: number,
  maxWidth: number,
  lineHeight: number,
) {
  const words = text.split(" ");
  let line = "";
  let cursor = y;
  for (const word of words) {
    const next = line ? `${line} ${word}` : word;
    if (ctx.measureText(next).width > maxWidth && line) {
      ctx.fillText(line, x, cursor);
      line = word;
      cursor += lineHeight;
    } else {
      line = next;
    }
  }
  if (line) ctx.fillText(line, x, cursor);
}

/*
  P9 (17 Aralık 2026, bayrak `ui.v2.studyoTek`): kart nötr siyah zeminde, sol üstte şerit logo (sitenin kendi
  `logo-mark-trim.png`'si), puan kurdele gradyanıyla. Uygulamada indirmenin yanında "Paylaş": telefonun paylaşım
  sayfası (Capacitor Share), web'de tarayıcının paylaşımı, ikisi de yoksa iner. Bayrak kapalıyken yukarıdaki
  `downloadStudioCard` aynen.
*/
const STUDIO_RIBBON = ["#FFA45C", "#F0508A", "#8B5CF6", "#3B82F6", "#22D3EE"] as const;

export type StudioCardInput = { tool: string; topic: string; title: string; scoreLabel?: string };

type Ctx2D = Pick<
  CanvasRenderingContext2D,
  | "fillStyle"
  | "font"
  | "fillRect"
  | "fillText"
  | "measureText"
  | "createLinearGradient"
  | "drawImage"
>;

/**
 * Kartı çizer (saf çizim; test sahte bağlamla çağırır). Üst veri etiketi mono 500 (paylaşım kartının mono ailesi,
 * `loadShareFonts`), puan 700 (tasarım sisteminde 800 ağırlık yok).
 */
export function paintStudioCardV2(
  ctx: Ctx2D,
  input: StudioCardInput,
  logo: (CanvasImageSource & { width: number; height: number }) | null,
  monoFamily = "ui-monospace, monospace",
  size = { width: 1080, height: 1350 },
): void {
  ctx.fillStyle = "#050506";
  ctx.fillRect(0, 0, size.width, size.height);

  let brandX = 88;
  if (logo && logo.width > 0 && logo.height > 0) {
    const h = 64;
    const w = (logo.width / logo.height) * h;
    ctx.drawImage(logo, 88, 108, w, h);
    brandX = 88 + w + 20;
  }
  ctx.fillStyle = "#ffffff";
  ctx.font = "700 34px Figtree, system-ui, sans-serif";
  ctx.fillText("Cortex Plus", brandX, 152);

  const ribbon = ctx.createLinearGradient(88, 0, size.width - 88, 0);
  STUDIO_RIBBON.forEach((color, index) => ribbon.addColorStop(index / (STUDIO_RIBBON.length - 1), color));
  ctx.fillStyle = ribbon;
  ctx.fillRect(88, 212, size.width - 176, 6);

  ctx.fillStyle = "#9a9aa4";
  ctx.font = `500 26px ${monoFamily}`;
  ctx.fillText((TOOL_LABEL[input.tool] ?? input.tool).toLocaleUpperCase("tr"), 88, 286);

  ctx.fillStyle = "#ffffff";
  ctx.font = "700 72px Figtree, system-ui, sans-serif";
  wrapText(ctx as CanvasRenderingContext2D, input.title, 88, 420, 900, 82);

  if (input.scoreLabel) {
    ctx.fillStyle = ribbon;
    ctx.font = "700 120px Figtree, system-ui, sans-serif";
    ctx.fillText(input.scoreLabel, 88, 800);
  }

  ctx.fillStyle = "#d4d4d8";
  ctx.font = "400 32px Figtree, system-ui, sans-serif";
  wrapText(ctx as CanvasRenderingContext2D, input.topic || "Çalışma Stüdyosu", 88, 920, 900, 42);

  ctx.fillStyle = "rgba(255,255,255,0.55)";
  ctx.font = "500 24px Figtree, system-ui, sans-serif";
  ctx.fillText("cortexplus.app", 88, 1240);
}

async function studioCardBlob(input: StudioCardInput): Promise<Blob | null> {
  if (typeof document === "undefined") return null;
  const canvas = document.createElement("canvas");
  canvas.width = 1080;
  canvas.height = 1350;
  const ctx = canvas.getContext("2d");
  if (!ctx) return null;
  // Görsel paylaşım kartının ortak yardımcıları (logo ve PNG; tuvalden dosya üreten yer tek: share-card-render).
  const { canvasToPng, loadShareFonts, loadShareLogo } = await import("@/lib/share/share-card-render");
  const [logo, fonts] = await Promise.all([loadShareLogo().catch(() => null), loadShareFonts().catch(() => null)]);
  paintStudioCardV2(ctx, input, logo, fonts?.mono);
  return canvasToPng(canvas);
}

/** Yeni kartı indirir (bayrak açıkken "Kartı indir"). */
export async function downloadStudioCardV2(input: StudioCardInput): Promise<void> {
  const blob = await studioCardBlob(input);
  if (!blob) return;
  const href = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.download = `cortex-${input.tool}-kart.png`;
  link.href = href;
  link.click();
  setTimeout(() => URL.revokeObjectURL(href), 10_000);
}

/** "Paylaş": uygulamada telefonun paylaşım sayfası, web'de tarayıcının paylaşımı; olmazsa iner. */
export async function shareStudioCard(input: StudioCardInput): Promise<string> {
  const blob = await studioCardBlob(input);
  if (!blob) return "unavailable";
  const { shareCardImage } = await import("@/lib/share/share-image");
  return shareCardImage(blob, {
    fileName: `cortex-${input.tool}-kart.png`,
    caption: "Cortex Plus Çalışma Stüdyosu",
    inviteUrl: typeof window !== "undefined" ? `${window.location.origin}/` : "https://cortexplus.app/",
  });
}
