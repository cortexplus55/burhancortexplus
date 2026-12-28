// Küçük açı, sabit ivme, kütlesiz ip, sürtünmesiz ideal sarkaç.
export function period(lengthCm: number, gravity: number) {
  if (!(lengthCm >= 25 && lengthCm <= 200 && gravity >= 1 && gravity <= 25)) throw new RangeError();
  return 2 * Math.PI * Math.sqrt(lengthCm / (100 * gravity));
}
export function pendulumAt(seconds: number, cycle: number) {
  return 9 * Math.cos(2 * Math.PI * seconds / cycle);
}
export function asksPendulum(topic: string) {
  const text = topic.toLocaleLowerCase("tr");
  return /sarka[çc]/u.test(text) && !/bileşik|çift|fiziksel sarka|torsiyon|sönüm|zorlanmış|büyük açı/u.test(text);
}
