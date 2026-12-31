// Match the app's next/font/google declarations using pinned local OFL files.
// The product's Jakarta, Newsreader and Caveat subsets already ship in source.
const fs = require("node:fs");
const path = require("node:path");
const allowed = new Set(["Figtree", "Geist", "Geist Mono", "JetBrains Mono"]);
module.exports = new Proxy({}, {
  get(_, url) {
    const family = new URL(url).searchParams.get("family").split(":")[0];
    if (!allowed.has(family)) throw Error("Unrecognised QA font");
    const dir = path.join(__dirname, "node_modules/@fontsource-variable", family.toLowerCase().replaceAll(" ", "-"));
    return fs.readFileSync(path.join(dir, "index.css"), "utf8")
      .replaceAll(" Variable'", "'")
      .replaceAll("./files/", dir + "/files/")
      .replace(/@font-face [^}]+?}/g, css => {
        const match = css.match(/-(latin-ext|latin)-wght-/);
        return match ? "/* " + match[1] + " */\n" + css : css;
      });
  },
});
