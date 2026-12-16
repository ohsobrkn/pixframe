const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");
const syncLogos = require("../tools/sync-logos.cjs");

const root = path.resolve(__dirname,"..");
const verification = path.join(root,".verification");
fs.mkdirSync(verification,{recursive:true});
const temp = fs.mkdtempSync(path.join(verification,"logos-"));
const folder = path.join(temp,"assets","logos");
fs.mkdirSync(folder,{recursive:true});
const file = name => path.join(folder,name);
async function load() {
  syncLogos(temp);
  const window = {};
  const context = vm.createContext({window, Image:class {
    set src(value) { assert.ok(value); this.onload(); }
  }});
  for (const name of [path.join(temp,"assets/packed.js"),path.join(root,"modules/film-edge-art.js"),path.join(root,"modules/photos.js")]) {
    vm.runInContext(fs.readFileSync(name,"utf8"),context);
  }
  await window.Photos.init();
  return window.Photos;
}
async function main() {
  for (const demo of ["kyoto.jpg","japan.jpg"]) {
    fs.copyFileSync(path.join(root,"assets",demo),path.join(temp,"assets",demo));
  }
  const svg=path.join(root,"assets/logos/Canon/Canon.svg");
  const png=path.join(root,"assets/logos/Minolta/Minolta.lowercase.png");
  fs.mkdirSync(file("NewBrand"));
  fs.mkdirSync(file("Kodak"));
  fs.copyFileSync(svg,file("NewBrand/黑色.svg"));
  fs.copyFileSync(svg,file("NewBrand/NewBrand.svg"));
  fs.copyFileSync(png,file("Kodak/Kodak.extra.png"));
  fs.copyFileSync(svg,file("Legacy.黑色.svg"));
  fs.writeFileSync(file("hidden.json"),'["Kodak:print"]');
  const added=await load();
  assert.equal(added.brandName("NEWBRAND Camera"),"NewBrand");
  assert.deepEqual(Array.from(added.logos.NewBrand,item=>item.id),["NewBrand:original","NewBrand:黑色"]);
  assert.equal(added.logos.Legacy[0].id,"Legacy:黑色");
  assert.equal(added.logos.Kodak.length,1);
  assert.equal(added.logos.Kodak[0].id,"Kodak:extra");
  fs.copyFileSync(svg,file("Kodak/extra.svg"));
  assert.throws(()=>syncLogos(temp),/标志名称重复/);
  fs.unlinkSync(file("Kodak/extra.svg"));
  fs.copyFileSync(svg,file("NewBrand/Other.brand.svg"));
  assert.throws(()=>syncLogos(temp),/命名/);
  fs.unlinkSync(file("NewBrand/Other.brand.svg"));
  fs.unlinkSync(file("NewBrand/黑色.svg"));
  fs.unlinkSync(file("NewBrand/NewBrand.svg"));
  fs.unlinkSync(file("Kodak/Kodak.extra.png"));
  const removed=await load();
  assert.equal(removed.logos.NewBrand,undefined);
  assert.equal(removed.resolveLogo("Kodak","Kodak:extra"),null);
  assert.equal(removed.resolveLogo("Pentax","Pentax:black"),null);
  console.log("Brand folders, legacy files, variants, conflicts, hidden marks and removal passed");
}
main().catch(error=>{console.error(error);process.exitCode=1});
