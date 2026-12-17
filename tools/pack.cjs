const fs = require("node:fs");
const path = require("node:path");
process.chdir(path.join(__dirname, ".."));
require("./sync-logos.cjs")();

const lucide = require("lucide");
const names = `Film Sun Moon ImagePlus Plus Minus Download RotateCcw RotateCw
  Trash2 ChevronDown ChevronRight ChevronLeft X Check Upload BookmarkPlus
  Expand Shrink ExternalLink Copy Undo2 Redo2 Info`.split(/\s+/);
const icons = Object.fromEntries(names.map(name => {
  if (!lucide[name]) throw Error(name);
  return [name, lucide[name]];
}));
fs.writeFileSync("vendor/icons.js", `// Lucide icon subset. See lucide-LICENSE.\nwindow.frameIcons = ${JSON.stringify(icons)};\n`);

// Embed the encoder bytes: file:// cannot fetch a separate WebAssembly module.
const jpeg = path.dirname(require.resolve("jpeg-encoder-wasm/package.json"));
require("esbuild").buildSync({
  entryPoints:["tools/jpeg-entry.mjs"], outfile:"vendor/jpeg-stream.js",
  nodePaths:[path.dirname(jpeg)], bundle:true, format:"iife", minify:true,
  loader:{".wasm":"binary"}, define:{"import.meta.url":'""'},
  banner:{js:"// jpeg-encoder-wasm 0.1.2. See jpeg-LICENSE-MIT and jpeg-LICENSE-IJG."}
});
for (const name of ["LICENSE-MIT","LICENSE-IJG"]) {
  fs.copyFileSync(path.join(jpeg,name),`vendor/jpeg-${name}`);
}
