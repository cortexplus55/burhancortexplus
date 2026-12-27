/** Başka ekran boyutlarında yeniden çizilebilen, yalnız kalem ve oransal koordinat taşıyan deneme taslağı. */
export type Sketches = Record<string, string>;
export const pens = ["white", "blue", "red", "erase"] as const;
export type Pen = typeof pens[number];
export const MAX_SKETCH = 24_000;
export const MAX_SKETCHES = 240_000;
const coordinate = (value: number, size: number) =>
  Math.round(Math.max(0, Math.min(1, value / Math.max(1, size))) * 4095).toString(16).padStart(3, "0");
export const pointCode = (x: number, y: number, width: number, height: number) =>
  coordinate(x, width) + coordinate(y, height);

export function validSketch(value: unknown): value is string {
  if (typeof value !== "string" || !value || value.length > MAX_SKETCH) return false;
  return value.split(".").every(line => line.length >= 7 && line.length % 6 === 1 && /^[0-3][a-f0-9]+$/.test(line));
}

export function readSketches(value: unknown): Sketches {
  if (!value || typeof value !== "object" || Array.isArray(value)) return {};
  const sketches: Sketches = {};
  let available = MAX_SKETCHES;
  for (const [id, drawing] of Object.entries(value)) {
    if (!/^[a-f0-9]{8}-(?:[a-f0-9]{4}-){3}[a-f0-9]{12}$/i.test(id) || !validSketch(drawing) || drawing.length > available) continue;
    sketches[id] = drawing;
    available -= drawing.length;
  }
  return sketches;
}

export function sketchLines(value: string, width: number, height: number) {
  if (!validSketch(value)) return [];
  return value.split(".").map(line => {
    const points = [];
    for (let i = 1; i < line.length; i += 6) {
      points.push({ x: parseInt(line.slice(i, i + 3), 16) * width / 4095,
        y: parseInt(line.slice(i + 3, i + 6), 16) * height / 4095 });
    }
    return { pen: pens[Number(line[0])], points };
  });
}
