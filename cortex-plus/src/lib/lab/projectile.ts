// Same launch and landing height. Ideal parabolic path with a fixed initial
// speed. Angle is the sole variable; all distances share the same scale.
export function asksProjectile(topic: string) {
  const text = topic.toLocaleLowerCase("tr");
  return /eğik atış|eğik fırlat/u.test(text) && !/sürtünmeli|dirençli|farklı yüksek|yüksekten|kuleden/u.test(text);
}
export function projectile(angle: number) {
  if (!Number.isInteger(angle) || angle < 5 || angle > 85) throw new RangeError("atış açısı");
  const radians = angle * Math.PI / 180;
  const vx = 20 * Math.cos(radians);
  const vy = 20 * Math.sin(radians);
  const duration = 2 * vy / 9.81;
  const distance = duration * vx;
  const height = vy * vy / (2 * 9.81);
  const fmt = (n: number) => n.toLocaleString("tr", { maximumFractionDigits: 2 });
  return {
    duration, distance, height,
    summary: "Eğik atış. Aynı düzeyde, hava direnci yok. İlk hız 20 m/s, g = 9,81 m/s², " + angle + "°. Menzil " + fmt(distance) +
      " m, tepe " + fmt(height) + " m, süre " + fmt(duration) + " s.",
  };
}
