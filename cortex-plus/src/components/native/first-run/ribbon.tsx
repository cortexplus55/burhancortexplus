/**
 * Kurdele: logodaki şeridin SVG yorumu (6 Aralık 2026). Akış boyunca tek kalıcı katmandır; ekran değişirken yok
 * olmaz, kök sınıfa göre yer, açı ve ölçek değiştirir (`first-run.css`, `.a-*`). Yollar sabit; hareket CSS'te.
 *
 * Ekran kartı bütçesi (10 Aralık 2026, PR-1): iplikler tek katman olarak dalgalanır (her ipliğin ayrı animasyonu
 * 11 katman açıyordu); ışık atımları SVG çizgisi değil, yol boyunca kayan küçük katmanlardır (`offset-path`), böylece
 * ipliklerin büyük katmanı her karede yeniden çizilmez.
 */

const GLOW_BAND = "M-40.0 247.5C90.0 52.5 200.0 172.5 280.0 342.5C360.0 512.5 450.0 425.0 600.0 150.0L600.0 270.0C450.0 455.0 360.0 347.5 280.0 237.5C200.0 127.5 90.0 187.5 -40.0 352.5Z";
const BAND_INNER = "M-40.0 247.5C90.0 52.5 200.0 172.5 280.0 342.5C360.0 512.5 450.0 425.0 600.0 150.0L600.0 202.0C450.0 438.0 360.0 441.0 280.0 297.0C200.0 153.0 90.0 111.0 -40.0 293.0Z";
const BAND_SHINE = "M-40.0 247.5C90.0 52.5 200.0 172.5 280.0 342.5C360.0 512.5 450.0 425.0 600.0 150.0L600.0 174.0C450.0 431.0 360.0 479.5 280.0 321.5C200.0 163.5 90.0 79.5 -40.0 268.5Z";
const CENTER = "M-40 300.0C90 120.0 200 150.0 280 290.0S450 440.0 600 210.0";

const STRANDS: { d: string; opacity: number; delay: number }[] = [
  // `delay`: eski ayrı dalgalanmanın gecikmesi; iplikler artık birlikte dalgalanır (yollar onaylı tasarımla aynı).
  { d: "M-40 254.5C90 61.5 200 169.5 280 335.5S450 427.0 600 158.0", opacity: 0.25, delay: 0.0 },
  { d: "M-40 263.6C90 73.2 200 165.6 280 326.4S450 429.6 600 168.4", opacity: 0.42, delay: -0.6 },
  { d: "M-40 272.7C90 84.9 200 161.7 280 317.3S450 432.2 600 178.8", opacity: 0.54, delay: -1.2 },
  { d: "M-40 281.8C90 96.6 200 157.8 280 308.2S450 434.8 600 189.2", opacity: 0.65, delay: -1.8 },
  { d: "M-40 290.9C90 108.3 200 153.9 280 299.1S450 437.4 600 199.6", opacity: 0.75, delay: -2.4 },
  { d: "M-40 300.0C90 120.0 200 150.0 280 290.0S450 440.0 600 210.0", opacity: 0.85, delay: -3.0 },
  { d: "M-40 309.1C90 131.7 200 146.1 280 280.9S450 442.6 600 220.4", opacity: 0.75, delay: -3.6 },
  { d: "M-40 318.2C90 143.4 200 142.2 280 271.8S450 445.2 600 230.8", opacity: 0.65, delay: -4.2 },
  { d: "M-40 327.3C90 155.1 200 138.3 280 262.7S450 447.8 600 241.2", opacity: 0.54, delay: -4.8 },
  { d: "M-40 336.4C90 166.8 200 134.4 280 253.6S450 450.4 600 251.6", opacity: 0.42, delay: -5.4 },
  { d: "M-40 345.5C90 178.5 200 130.5 280 244.5S450 453.0 600 262.0", opacity: 0.25, delay: -6.0 },
];

const PULSES: { d: string; delay: number }[] = [
  { d: "M-40 275.5C90 88.5 200 160.5 280 314.5S450 433.0 600 182.0", delay: 0 },
  { d: "M-40 310.5C90 133.5 200 145.5 280 279.5S450 443.0 600 222.0", delay: -2.1 },
  { d: "M-40 335.0C90 165.0 200 135.0 280 255.0S450 450.0 600 250.0", delay: -3.9 },
];

export function FirstRunRibbon() {
  return (
    <div className="amb" aria-hidden="true">
      <svg className="gl" viewBox="0 0 560 560" fill="none">
        <defs>
          <linearGradient id="cpfr-rb" x1="0" y1="0" x2="560" y2="0" gradientUnits="userSpaceOnUse">
            <stop offset="0" stopColor="#FFA45C" />
            <stop offset=".28" stopColor="#F0508A" />
            <stop offset=".55" stopColor="#8B5CF6" />
            <stop offset=".78" stopColor="#3B82F6" />
            <stop offset="1" stopColor="#22D3EE" />
          </linearGradient>
          <linearGradient id="cpfr-rf" x1="0" y1="0" x2="0" y2="560" gradientUnits="userSpaceOnUse">
            <stop offset=".2" stopColor="#fff" stopOpacity=".5" />
            <stop offset=".55" stopColor="#fff" stopOpacity="0" />
          </linearGradient>
        </defs>
        <path d={GLOW_BAND} fill="url(#cpfr-rb)" />
        <path d={CENTER} stroke="url(#cpfr-rb)" strokeWidth="60" strokeLinecap="round" />
      </svg>
      <svg className="bd" viewBox="0 0 560 560" fill="none">
        <path d={GLOW_BAND} fill="url(#cpfr-rb)" opacity=".5" />
        <path d={BAND_INNER} fill="url(#cpfr-rb)" opacity=".55" />
        <path d={BAND_SHINE} fill="url(#cpfr-rf)" opacity=".5" />
      </svg>
      <svg className="sd" viewBox="0 0 560 560" fill="none">
        {STRANDS.map((strand) => (
          <path
            key={strand.d}
            d={strand.d}
            stroke="url(#cpfr-rb)"
            strokeWidth="1.1"
            opacity={strand.opacity}
          />
        ))}
      </svg>
      {PULSES.map((pulse) => (
        <span key={pulse.d} className="pu" style={{ offsetPath: `path("${pulse.d}")`, animationDelay: `${pulse.delay}s`, opacity: 0.9 }} />
      ))}
    </div>
  );
}

/* ── Öğretmen karakterlerinin soyut biçimi (10 Aralık 2026, PR-3) ───────────────────────────────────────────────────
   Maskot, insan ya da çizim yok: kurdelenin iplikleri karakterin temposuyla. Aras düz ve keskin (az kıvrım), Duru hızlı
   ve sık dalgalı, Bilge yavaş ve geniş dalga. Üçü aynı kurdele paletinden, farklı ton ağırlığıyla (`hue`). Yollar saf
   hesap; yeni görsel dosyası yok. */

type CharacterShape = "aras" | "duru" | "bilge";

/** Bir ipliğin yolu (genişlik 120, yükseklik 72 kutuda; `shift` iplikler arası dikey kayma). */
export function characterStrandPath(shape: CharacterShape, shift: number): string {
  const y = 36 + shift;
  if (shape === "aras") {
    // Düz giriş, tek keskin kırılma, düz çıkış.
    return `M0 ${(y + 10).toFixed(1)} L46 ${(y + 10).toFixed(1)} L74 ${(y - 10).toFixed(1)} L120 ${(y - 10).toFixed(1)}`;
  }
  const waves = shape === "duru" ? 4 : 1;
  const amplitude = shape === "duru" ? 9 : 16;
  const step = 120 / (waves * 2);
  let d = `M0 ${y.toFixed(1)}`;
  for (let index = 0; index < waves * 2; index += 1) {
    const x0 = index * step;
    const dir = index % 2 === 0 ? -1 : 1;
    const peak = (y + dir * amplitude).toFixed(1);
    d += ` C${(x0 + step * 0.36).toFixed(1)} ${peak} ${(x0 + step * 0.64).toFixed(1)} ${peak} ${(x0 + step).toFixed(1)} ${y.toFixed(1)}`;
  }
  return d;
}

const CHARACTER_SHIFTS = [-10, -5, 0, 5, 10];

export function CharacterRibbon({
  shape,
  from,
  to,
  size = 120,
}: {
  shape: CharacterShape;
  from: string;
  to: string;
  size?: number;
}) {
  const gradient = `cpfr-ch-${shape}`;
  return (
    <svg
      className="cpfr-ch"
      data-shape={shape}
      width={size}
      height={(size * 72) / 120}
      viewBox="0 0 120 72"
      fill="none"
      aria-hidden="true"
    >
      <defs>
        <linearGradient id={gradient} x1="0" y1="0" x2="120" y2="0" gradientUnits="userSpaceOnUse">
          <stop offset="0" stopColor={from} />
          <stop offset="1" stopColor={to} />
        </linearGradient>
      </defs>
      {CHARACTER_SHIFTS.map((shift, index) => (
        <path
          key={shift}
          d={characterStrandPath(shape, shift)}
          stroke={`url(#${gradient})`}
          strokeWidth={index === 2 ? 3.2 : 1.4}
          strokeLinecap="round"
          strokeLinejoin={shape === "aras" ? "miter" : "round"}
          opacity={index === 2 ? 1 : 0.45 + 0.1 * (2 - Math.abs(index - 2))}
        />
      ))}
    </svg>
  );
}
