// Optional import from the public PNGs linked by Seeklogo. No network at editor startup.
const fs = require("node:fs/promises");
const path = require("node:path");
const sources = [
  ["Kodak",502275,"kodak"],
  ["Kodak",291225,"kodak-2016"],
  ["Pentax",107382,"pentax"],
  ["Nikon",99545,"nikon"],
  ["Canon",25669,"canon"],
  ["Leica",84030,"leica"],
  ["Fujifilm",58162,"fujifilm"],
  ["Fujifilm",525561,"fujifilm"]
];
async function main() {
  const folder=path.resolve(__dirname,"../assets/logos");
  const signature=Buffer.from([137,80,78,71,13,10,26,10]);
  let count=0;
  for (const [brand,id,slug] of sources) {
    const target=path.join(folder,brand,`${brand}.seeklogo-${id}.png`);
    const url=`https://images.seeklogo.com/logo-png/${Math.floor(id/10000)}/1/${slug}-logo-png_seeklogo-${id}.png`;
    try {
      const response=await fetch(url,{signal:AbortSignal.timeout(15000)});
      if (!response.ok) throw Error(`HTTP ${response.status}`);
      const data=Buffer.from(await response.arrayBuffer());
      if (!data.subarray(0,8).equals(signature) || data.length<64 || data.length>4000000) {
        throw Error("Unexpected PNG response");
      }
      await fs.mkdir(path.dirname(target),{recursive:true});
      await fs.writeFile(target,data);
      count++;
      console.log(brand,id,data.length);
    } catch (e) {
      console.warn(brand,id,e.message);
      if (e.message==="HTTP 403" || e.message==="HTTP 429") break;
    }
  }
  console.log(`Imported ${count} / ${sources.length}.`);
  if (count) require("./sync-logos.cjs")();
  if (count!==sources.length) process.exitCode=1;
}
main().catch(e=>{console.error(e);process.exitCode=1});
