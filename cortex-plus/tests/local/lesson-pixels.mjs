// Render both revisions on the same runner. No snapshot update or tolerance mode.
import assert from "node:assert/strict";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import { resolve } from "node:path";
import { PNG } from "pngjs";

const [reference, candidate, output] = process.argv.slice(2);
assert.equal(process.argv.length, 5);
assert.equal(new Set([reference, candidate, output].map(dir => resolve(dir))).size, 3);
await mkdir(output, { recursive: true });
const failures = [];
for (const width of [360, 390]) {
  for (const stage of ["intro", "example", "apply", "result"]) {
    const file = stage + "-" + width + ".png";
    const load = async root => PNG.sync.read(await readFile(resolve(root, file)));
    const [a,b] = await Promise.all([load(reference), load(candidate)]);
    for (const shot of [a,b]) {
      assert.equal(shot.width, width);
      assert.equal(shot.height, 800);
    }
    const diff = new PNG({width, height:800});
    let changed = 0;
    for (let i = 0; i < a.data.length; i += 4) {
      if (a.data.readUInt32LE(i) === b.data.readUInt32LE(i)) continue;
      diff.data.writeUInt32LE(0xff6040ff, i);
      changed++;
    }
    console.log(file, changed, "different pixels");
    if (changed) {
      failures.push(file);
      await writeFile(resolve(output, file), PNG.sync.write(diff), {flag:"wx"});
    }
  }
}
assert.deepEqual(failures, [], "Görsel fark var. Referans değişikliği için açık sahip onayı gerekir.");
