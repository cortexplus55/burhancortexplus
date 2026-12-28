// Optional evidence from two runs of the product routes. Copy RGBA pixels at
// 1:1, no masking or resizing. Never write into a reference or input directory.
// This report is independent of the unchanged zero-difference LessonV3 gate.
import assert from "node:assert/strict";
import { mkdir, readFile, realpath, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { PNG } from "pngjs";

const [reference, candidate, out, scope] = process.argv.slice(2);
assert.ok(process.argv.length === 5 || (process.argv.length === 6 && ["--dated", "--completed-board"].includes(scope)));
const steps = scope === "--completed-board" ? ["yazili-tahta"] : scope === "--dated" ? ["intro", "example", "apply", "result"] :
  ["defter", "ogretmen", "tahta", "donus", "kavrama"];
await mkdir(out, { recursive: true });
assert.equal(new Set(await Promise.all([reference, candidate, out].map(p => realpath(p)))).size, 3);
for (const step of steps) {
  for (const width of [360, 390]) {
    const file = step + "-" + width + ".png";
    const pair = new PNG({width: width * 2, height: 800});
    const load = async dir => PNG.sync.read(await readFile(join(dir, file)));
    const [a,b] = await Promise.all([load(reference), load(candidate)]);
    for (const [i, source] of [a,b].entries()) {
      assert.equal(source.width, width);
      assert.equal(source.height, 800);
      PNG.bitblt(source, pair, 0, 0, width, 800, i * width, 0);
    }
    let diff = 0;
    for (let i = 0; i < a.data.length; i += 4) {
      if (a.data.readUInt32LE(i) !== b.data.readUInt32LE(i)) diff++;
    }
    const encoded = PNG.sync.write(pair);
    const result = PNG.sync.read(encoded);
    for (const [i, source] of [a,b].entries()) {
      const side = new PNG({width, height: 800});
      PNG.bitblt(result, side, i * width, 0, width, 800, 0, 0);
      assert.ok(source.data.equals(side.data));
    }
    await writeFile(join(out, file), encoded, { flag: "wx" });
    console.log(file, diff, "different pixels");
  }
}
