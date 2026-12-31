// https://www.nhlbi.nih.gov/health/heart/anatomy
// https://www.nhlbi.nih.gov/health/heart/blood-flow
// https://nek.istanbul.edu.tr/ekos/TEZ/52108.pdf#page=14
export const chambers = [
  {name:["Sağ kulakçık","Right atrium","Atrium dextrum"],tip:"Vücuttan dönen, oksijeni azalmış kanı alır. Kan triküspit kapaktan sağ karıncığa geçer.", x:94,y:71},
  {name:["Sağ karıncık","Right ventricle","Ventriculus dexter"],tip:"Kanı pulmoner kapaktan akciğer atardamarına, oradan akciğerlere pompalar.",x:112,y:127},
  {name:["Sol kulakçık","Left atrium","Atrium sinistrum"],tip:"Akciğerlerden oksijenlenmiş kanı alır. Kan mitral kapaktan sol karıncığa geçer.", x:187,y:70},
  {name:["Sol karıncık","Left ventricle","Ventriculus sinister"],tip:"Oksijenlenmiş kanı aort kapağından geçirir ve aort yoluyla vücuda pompalar.",x:174,y:140},
] as const;
// Outflow from each numbered chamber. FIPAT TA2, part 4, 3982/4008/3987/3993.
export const valves = [
  ["Triküspit kapak", "Tricuspid valve", "Valva tricuspidalis"],
  ["Pulmoner kapak", "Pulmonary valve", "Valva trunci pulmonalis"],
  ["Mitral kapak", "Mitral valve", "Valva mitralis"],
  ["Aort kapağı", "Aortic valve", "Valva aortae"],
] as const;

function term(text:string, names:readonly string[]) {
  return names.some((name,i) => text.includes((i === 0 ? name.replace(/(?:k|ğı)$/u, "") : name).toLocaleLowerCase("tr")));
}
export function valveIndex(topic:string) {
  const text = topic.toLocaleLowerCase("tr").replace(/\b(?:triküspid|trikuspit)\b/gu,"triküspit");
  return valves.findIndex(names=>term(text,names));
}
export function heartIndex(topic:string) {
  const valve = valveIndex(topic);
  if (valve >= 0) return valve;
  const text = topic.toLocaleLowerCase("tr");
  return Math.max(0,chambers.findIndex(c=>term(text,c.name)));
}
export function heartLabFor(topic:string) {
  return valveIndex(topic) >= 0 || /kalbin (?:yapı|odac|bölüm|çalış)|(?:right|left) (?:atrium|ventricle)|kalp (?:kapa|odac|anatomi|model)|kan dolaşım|küçük dolaşım|büyük dolaşım|(?:sağ|sol) (?:kulakçı|karıncı)|atrium (?:sinistrum|dextrum)|ventriculus (?:sinister|dexter)/iu.test(topic.toLocaleLowerCase("tr"));
}
