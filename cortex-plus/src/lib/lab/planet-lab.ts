// NASA/JPL, ortalama yarıçap (km), yıldız yılı (Jülyen yıl), yarı büyük eksen (AB).
// https://ssd.jpl.nasa.gov/planets/phys_par.html
// https://ssd.jpl.nasa.gov/planets/approx_pos.html (Tablo 1, Dünya için Dünya-Ay kütle merkezi)
// https://ssd.jpl.nasa.gov/astro_par.html
export const planets = [
  { name:"Merkür", radius:2439.4, years:0.2408467, au:0.38709927, color:"#c5b3a5" },
  { name:"Venüs", radius:6051.8, years:0.61519726, au:0.72333566, color:"#ffc986" },
  { name:"Dünya", radius:6371.0084, years:1.0000174, au:1.00000261, color:"#479fed" },
  { name:"Mars", radius:3389.5, years:1.8808476, au:1.52371034, color:"#f37c51" },
  { name:"Jüpiter", radius:69911, years:11.862615, au:5.202887, color:"#eab48f" },
  { name:"Satürn", radius:58232, years:29.447498, au:9.53667594, color:"#efce94" },
  { name:"Uranüs", radius:25362, years:84.016846, au:19.18916464, color:"#7ce0e2" },
  { name:"Neptün", radius:24622, years:164.79132, au:30.06992276, color:"#577dff" },
] as const;

export type Planet = (typeof planets)[number];
export type LabMode = "orbit" | "compare" | "tilt" | "eclipse";
const auKm = 149_597_870.7;
const unit = 144 / planets[7].au;
const turn = Math.PI * 2;
export const fmt = (value: number, decimals = 1) => value.toLocaleString("tr-TR", { maximumFractionDigits:decimals });

const clean = (input: string) => input.slice(0, 1600).normalize("NFC").toLocaleLowerCase("tr-TR");
const findBodies = (text: string) => planets.map((planet,index) => ({
  index, at: text.search(new RegExp(`(?:^|[^\\p{L}])${clean(planet.name)}(?=$|[^\\p{L}])`, "u")),
})).filter(p => p.at >= 0).sort((a,b) => a.at - b.at).map(p => p.index);

export function planetLabFor(question: string, title = "") {
  const text = clean(question + " " + title);
  if (/cevabı (?:verme|söyleme)|ipucu|ben çözeyim/u.test(text)) return false;
  return /güneş sistem|gezegen|(?:güneş|ay) tutulma|eksen eğik|dünya.{0,24}(?:yörünge|mevsim)|mevsimler.{0,20}oluş/u.test(text)
    || findBodies(text).some(index => index !== 2);
}

export function initialLab(input = "") {
  const text = clean(input);
  const [first = 2, second = first === 2 ? 3 : 2] = findBodies(text);
  const mode: LabMode = /tutulma/u.test(text) ? "eclipse" : /eksen eğik|mevsim/u.test(text) ? "tilt" :
    /karşılaştır|kıyas|daha büyük|kaç kat/u.test(text) || findBodies(text).length > 1 ? "compare" : "orbit";
  return { mode, first, second, lunar: /ay tutulma/u.test(text) };
}

// Dairesel, aynı düzlemde temsili yörüngeler. Tarih veya gerçek gökyüzü konumu hesaplanmaz.
// Gerçek ölçekte çaplar ve yörünge yarıçapları aynı katsayıyla küçültülür. Halkalar işaretçidir.
export function orbit(index: number, days: number, real: boolean) {
  const body = planets[index];
  const angle = turn * (index * 0.39 + 0.09 - days / (365.25 * body.years));
  const distance = real ? body.au * unit : 22 + index * 17;
  return {
    x: Math.cos(angle) * distance, y: Math.sin(angle) * distance * 0.45,
    radius: real ? body.radius / auKm * unit : 2.2 + Math.sqrt(body.radius / 69911) * 5.6,
    distance,
  };
}

// Güneş yarıçapı yaklaşık 700 bin km. https://science.nasa.gov/sun/facts/
export function scene(first: number, days: number, real: boolean, zoom: number) {
  const focus = orbit(first, days, real);
  const maxZoom = 46 / focus.radius;
  const factor = Math.pow(maxZoom, zoom / 100);
  const offset = 1 - 1 / (factor * factor);
  const bodies = planets.map((planet, i) => {
    const p = orbit(i, days, real);
    return { planet, x:160 + factor * (p.x - focus.x * offset), y:80 + factor * (p.y - focus.y * offset),
      radius: p.radius * factor, distance:p.distance * factor, active: first === i };
  });
  return {
    bodies, factor, sun: {x:160 - focus.x * factor * offset, y:80 - focus.y * factor * offset,
      radius: real ? 700_000 / auKm * unit * factor : 10 * factor },
  };
}

export function comparedRadius(planet: Planet, largest: number, real: boolean) {
  const ratio = planet.radius / largest;
  return 39 * (real ? ratio : Math.sqrt(ratio));
}

// https://science.nasa.gov/earth/facts/ · https://gml.noaa.gov/grad/solcalc/solareqns.PDF
// 40° kuzeyde gündönümü. Güneş merkezinin ufku geçişi, atmosfer kırılması hariç.
export const earthTilt = 23.4;
export function daylight(tilt: number, december: boolean) {
  const declination = (december ? -1 : 1) * Math.min(45, Math.max(0, tilt));
  const rad = Math.PI / 180;
  const halfDay = Math.acos(-Math.tan(40 * rad) * Math.tan(declination * rad));
  return Math.round(1440 * halfDay / Math.PI);
}

// https://science.nasa.gov/moon/eclipses/
// Öğretim kesitinde uç ışınları uzat. Gölgede kalan cisim diskinin kesişimini test et.
// Ölçekli takvim veya belirli bir gözlem yerinden görülecek evre tahmini değildir.
export function eclipse(lunar: boolean, offset: number) {
  const sun = {x:32, y:80, r:27};
  const earth = {x:lunar ? 166 : 254, y:80, r:18};
  const moon = {x:lunar ? 231 : 198, y:80 + offset, r:8};
  const caster = lunar ? earth : moon;
  const target = lunar ? moon : earth;
  const factor = (target.x - sun.x) / (caster.x - sun.x);
  const center = sun.y + factor * (caster.y - sun.y);
  const penumbra = factor * caster.r + (factor - 1) * sun.r;
  const umbra = factor * caster.r - (factor - 1) * sun.r;
  const delta = Math.abs(target.y - center);
  const shadow = delta < target.r + umbra && umbra > 0 ? "Tam gölge" :
    delta < target.r + penumbra ? "Yarı gölge" : "Gölge dışı";
  return { sun, earth, moon, caster, target, center, penumbra, umbra, shadow };
}
