// https://www.nhlbi.nih.gov/health/heart/anatomy
// https://www.nhlbi.nih.gov/health/heart/blood-flow
// https://nek.istanbul.edu.tr/ekos/TEZ/52108.pdf#page=14
export const chambers = [
  {name:["Sağ kulakçık","Right atrium","Atrium dextrum"],tip:"Vücuttan dönen, oksijeni azalmış kanı alır. Kan triküspit kapaktan sağ karıncığa geçer.", x:94,y:71},
  {name:["Sağ karıncık","Right ventricle","Ventriculus dexter"],tip:"Kanı akciğer atardamarı üzerinden akciğerlere pompalar.",x:112,y:127},
  {name:["Sol kulakçık","Left atrium","Atrium sinistrum"],tip:"Akciğerlerden oksijenlenmiş kanı alır. Kan mitral kapaktan sol karıncığa geçer.", x:187,y:70},
  {name:["Sol karıncık","Left ventricle","Ventriculus sinister"],tip:"Oksijenlenmiş kanı aort yoluyla vücuda pompalar.",x:174,y:140},
] as const;
export function heartIndex(topic:string) {
  const s = topic.toLocaleLowerCase("tr");
  return Math.max(0,chambers.findIndex(c=>c.name.some(n=>s.includes(n.toLocaleLowerCase("tr").replace(/k$/u,"")))));
}
export function heartLabFor(topic:string) {
  return /kalbin (?:yapı|odac|bölüm|çalış)|kalp (?:kapa|odac|anatomi|model)|kan dolaşım|küçük dolaşım|büyük dolaşım|(?:sağ|sol) (?:kulakçı|karıncı)|atrium (?:sinistrum|dextrum)|ventriculus (?:sinister|dexter)/iu.test(topic.toLocaleLowerCase("tr"));
}
