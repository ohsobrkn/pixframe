const fs = require("node:fs");
const path = require("node:path");
const {zipSync} = require("../vendor/fflate.js");
process.chdir(path.join(__dirname,".."));
require("./sync-logos.cjs")();
const pages = process.argv.includes("--pages");
const localFont = "fonts/FOT-MatissePro-DB.otf";
const names = [
  "index.html","styles.css","film.js","app.js","README.md","assets/packed.js","assets/favicon.svg",
  "fonts/space.woff2","fonts/montserrat.woff2",
  "fonts/space-LICENSE","fonts/montserrat-LICENSE",
  "modules/LICENSE","modules/film-edge-art.js","modules/film-edges.js","modules/photos.js","modules/project-store.js",
  "modules/jpeg.js","modules/render.js","modules/export.js",
  "vendor/exifr.js","vendor/piexif.js","vendor/fflate.js","vendor/jpeg-stream.js",
  "vendor/icons.js","vendor/utilities.css",
  ...fs.readdirSync("vendor").filter(file=>file.includes("-LICENSE")).map(file=>`vendor/${file}`)
];
if (!pages && fs.existsSync(localFont)) names.push(localFont);
const files=Object.fromEntries(names.map(name=>[name,fs.readFileSync(name)]));
if (!files[localFont]) {
  files["index.html"]=Buffer.from(files["index.html"].toString().replace('<option value="Matisse">明朝体',
    '<option value="Matisse" data-system>系统明朝体'));
}
if (pages) {
  for (const [name,bytes] of Object.entries(files)) {
    const target=path.join("dist",name);
    fs.mkdirSync(path.dirname(target),{recursive:true});
    fs.writeFileSync(target,bytes);
  }
}
fs.writeFileSync(path.join(pages?"dist":".","PixFrame-offline.zip"),zipSync(files,{level:6}));
