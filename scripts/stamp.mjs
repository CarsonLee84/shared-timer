// Add a content hash to script URLs so browsers fetch the new bundle right after each deploy.
import { readFileSync, writeFileSync } from "node:fs";
import { createHash } from "node:crypto";
const pairs = [["docs/index.html", "app.js", "docs/app.js"], ["docs/f/index.html", "friend.js", "docs/f/friend.js"]];
for (const [html, name, file] of pairs) {
  const h = createHash("sha256").update(readFileSync(file)).digest("hex").slice(0, 10);
  const s = readFileSync(html, "utf8").replace(new RegExp(`src="${name}(\\?v=[0-9a-f]+)?"`), `src="${name}?v=${h}"`);
  writeFileSync(html, s);
  console.log(html, "->", `${name}?v=${h}`);
}
