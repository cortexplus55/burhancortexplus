// Temiz kurulumun ilk ekranını ölçer. Durum ve gezinme çubuklarını sayma.
// Görsel karşılaştırma ve fiziksel cihaz kabulü ayrı yapılır.

async function checkCover(file) {
  const { default: sharp } = await import("sharp");
  const pixels = await sharp(file)
    .resize(120, 240, { fit: "fill" })
    .toColourspace("srgb")
    .removeAlpha()
    .raw()
    .toBuffer();
  let paper = 0;
  let accent = 0;
  let text = 0;
  // V2, ekran 98 C (studio-accounts.css, studio-system.css). Eski pembe
  // düğme yerine koyu mor bir düğme var. Tek başına mor renk yeterli değil.
  let note = 0;
  let handwriting = 0;
  let headline = 0;
  const waveColumns = new Set();
  const buttonRows = [];
  const lightInside = [];
  for (let y = 15; y < 225; y++) {
    let violet = 0;
    let light = 0;
    for (let x = 0; x < 120; x++) {
      const i = (y * 120 + x) * 3;
      const r = pixels[i], g = pixels[i + 1], b = pixels[i + 2];
      if (y < 133 && r >= 185 && g >= 175 && b >= 155) paper++;
      // Örnek dersin mor ses dalgasını eski parlak düğmeyle karıştırma.
      if (y > 180 && (r > 90 || b > 110) && b > g + 48 && r > g + 24) accent++;
      if (y > 145 && Math.min(r, g, b) > 160) text++;

      // Krem renkli not, üzerindeki mavi formül, koyu başlık ve örnek dersin ses dalgası.
      if (y < 100 && r > 215 && g > 200 && b > 175 && r - b > 14 && g - b > 8) note++;
      if (y > 35 && y < 95 && x < 58 && b > g + 38 && b > r + 38) handwriting++;
      if (y > 70 && y < 145 && r < 105 && g < 100 && b > g + 13) headline++;
      if (y > 125 && y < 180 && b > g + 42 && b > r + 36 && r < 205 && b > 120) waveColumns.add(x);
      if (y > 160 && r >= 20 && r < 84 && g >= 15 && g < 76 && b > g + 19 && b > r + 12 && b < 125) violet++;
      if (x > 14 && x < 105 && Math.min(r, g, b) > 160) light++;
    }
    if (violet >= 76) buttonRows.push(y);
    lightInside[y] = light;
  }
  // Yazı satırları zemini kesebilir. Düğmenin dışındaki açık arka planı,
  // yuvarlak kenarları ve alttaki giriş bağlantısını yazı sayma.
  const top = buttonRows[0];
  const bottom = buttonRows.at(-1);
  const label = buttonRows.length ? lightInside.slice(top + 2, bottom - 1) : [];
  const button = buttonRows.length >= 8 && bottom - top >= 10 && bottom - top <= 28
    && label.filter(count => count >= 5).length >= 2 && Math.max(...label) < 72;
  const studio = note >= 1200 && handwriting >= 12 && headline >= 100 && waveColumns.size >= 55 && button;
  const ok = paper >= 500 && text >= 70 && (accent >= 300 || studio);
  return { ok, paper, accent, text, note, handwriting, headline, wave: waveColumns.size, buttonRows: buttonRows.length, button, studio };
}

module.exports = { checkCover };

if (require.main === module) {
  checkCover(process.argv[2]).then(result => {
    console.log(result);
    if (!result.ok) process.exitCode = 1;
  }).catch(error => { console.error(error); process.exitCode = 2; });
}
