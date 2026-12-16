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
  fs.copyFileSync(path.join(root,"assets/logos/Canon.svg"),file("NewBrand.黑色.svg"));
  fs.copyFileSync(path.join(root,"assets/logos/Minolta.lowercase.png"),file("Kodak.extra.png"));
  fs.writeFileSync(file("hidden.json"),'["Kodak:print"]');
  const added=await load();
  assert.equal(added.brandName("NEWBRAND Camera"),"NewBrand");
  assert.equal(added.logos.NewBrand[0].name,"黑色");
  assert.equal(added.logos.Kodak.length,1);
  assert.equal(added.logos.Kodak[0].id,"Kodak:extra");
  fs.unlinkSync(file("NewBrand.黑色.svg"));
  fs.unlinkSync(file("Kodak.extra.png"));
  const removed=await load();
  assert.equal(removed.logos.NewBrand,undefined);
  assert.equal(removed.resolveLogo("Kodak","Kodak:extra"),null);
  assert.equal(removed.resolveLogo("Pentax","Pentax:black"),null);
  console.log("New brands, variants, hidden marks and missing source files passed");
}
main().catch(error=>{console.error(error);process.exitCode=1});
