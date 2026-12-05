// Before deploying: gives public/umbruch a directory named after its content and points the page at it,
// so that it can be cached for good (netlify.toml). Changes public/ in place; not for a working copy.
const crypto = require("node:crypto");
const fs = require("node:fs");
const path = require("node:path");

function version(publicDir) {
  const from = path.join(publicDir, "umbruch");
  const hash = crypto.createHash("sha256");
  for (const name of ["umbruch_wasm.js", "umbruch_wasm_bg.wasm"]) hash.update(fs.readFileSync(path.join(from, name)));
  const dir = `v/umbruch-${hash.digest("hex").slice(0, 16)}`;
  for (const file of ["app.js", "render-worker.js", "compare.js"]) {
    const at = path.join(publicDir, file);
    const text = fs.readFileSync(at, "utf8");
    if (!text.includes("./umbruch/")) throw new Error(`${file} does not name ./umbruch/`);
    fs.writeFileSync(at, text.replaceAll("./umbruch/", `./${dir}/`));
  }
  fs.mkdirSync(path.join(publicDir, "v"), { recursive: true });
  fs.renameSync(from, path.join(publicDir, dir));
  return dir;
}

module.exports = { version };
if (require.main === module) console.log(version(path.join(__dirname, "../public")));
