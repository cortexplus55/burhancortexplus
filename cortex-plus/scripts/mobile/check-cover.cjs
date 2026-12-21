// Temiz kurulumda karşılama sayfasının üstündeki açık renkli not kağıdı,
// altındaki mor/pembe düğme ve metin görünmeli. Durum çubuklarını sayma.
// Bu kontrol, ekran görsellerini ayrı ayrı incelemenin yerine geçmez.
const sharp = require("sharp");

async function checkCover(file) {
  const pixels = await sharp(file)
    .resize(120, 240, { fit: "fill" })
    .toColourspace("srgb")
    .removeAlpha()
    .raw()
    .toBuffer();
  let paper = 0;
  let accent = 0;
  let text = 0;
  for (let y = 15; y < 225; y++) {
    for (let x = 0; x < 120; x++) {
      const i = (y * 120 + x) * 3;
      const r = pixels[i], g = pixels[i + 1], b = pixels[i + 2];
      if (y < 133 && r >= 185 && g >= 175 && b >= 155) paper++;
      if (y > 145 && (r > 90 || b > 110) && b > g + 48 && r > g + 24) accent++;
      if (y > 145 && Math.min(r, g, b) > 160) text++;
    }
  }
  console.log({ paper, accent, text });
  if (paper < 500 || accent < 300 || text < 70) process.exitCode = 1;
}
checkCover(process.argv[2]).catch(error => { console.error(error); process.exitCode = 2; });
