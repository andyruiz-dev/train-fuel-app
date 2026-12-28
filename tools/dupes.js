// Fails when two scripts define the same top-level function or variable. The scripts share one global scope,
// so a later duplicate silently replaces the earlier one (this is how the weekly review went dead for two weeks).
const fs = require("fs"), path = require("path");
const root = path.join(__dirname, "..");
const html = fs.readFileSync(path.join(root, "index.html"), "utf8");
const files = [...html.matchAll(/<script[^>]*\ssrc="(js\/[^"?]+)/g)].map(m => m[1]);
const seen = {}, dupes = [];
for (const f of files) {
  const lines = fs.readFileSync(path.join(root, f), "utf8").split("\n");
  lines.forEach((ln, i) => {
    const m = ln.match(/^(?:async\s+)?function\s+([A-Za-z0-9_$]+)\s*\(/) || ln.match(/^(?:const|let|var)\s+([A-Za-z0-9_$]+)\s*=/);
    if (!m) return;
    const name = m[1], at = `${f}:${i + 1}`;
    if (seen[name]) dupes.push(`${name} (${seen[name]} and ${at})`); else seen[name] = at;
  });
}
console.log("dupes", JSON.stringify(dupes));
process.exit(dupes.length ? 1 : 0);
