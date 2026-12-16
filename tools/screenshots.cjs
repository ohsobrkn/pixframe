const fs = require("node:fs/promises");
const path = require("node:path");
const {pathToFileURL} = require("node:url");
const {chromium} = require("playwright");

const out = path.resolve(__dirname,"../docs/images");
async function capture() {
  await fs.mkdir(out,{recursive:true});
  const browser = await chromium.launch(process.env.TEST_BROWSER ? {channel:process.env.TEST_BROWSER} : {});
  try {
    const page = await browser.newPage({viewport:{width:1440,height:980}});
    const settle = () => page.evaluate(async()=>{
      await document.fonts.ready;
      await new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(()=>resolve())));
    });
    const screenshot = async name=>{
      await page.mouse.move(1,1);
      await settle();
      await page.screenshot({path:path.join(out,`${name}.png`),animations:"disabled"});
    };
    const example = async name=>{
      await settle();
      await page.click("#export");
      await page.selectOption("#size","1600");
      const download = page.waitForEvent("download");
      await page.click("#go");
      await (await download).saveAs(path.join(out,`${name}.jpg`));
      await page.locator("#exportDialog").waitFor({state:"hidden"});
    };
    await page.goto(pathToFileURL(path.resolve(__dirname,"../index.html")).href);
    await page.waitForSelector("#canvas");
    await screenshot("editor");
    await example("landscape");
    await page.click("#next");
    await page.click("#theme");
    await page.selectOption("#stock","sim-rvp50");
    for (const id of ["stepStyle","stepFilm","stepTop","stepBottom"]) await page.click(`#${id}>summary`);
    await page.selectOption("#cameraBrand","Minolta");
    await page.fill('[data-meta="model"]',"X-700");
    await page.fill('[data-meta="lens"]',"MD ROKKOR");
    await page.fill('[data-meta="focal"]',"50MM");
    await page.check('[data-key="showLensName"]');
    await page.evaluate(()=>{document.activeElement.blur();document.querySelector("#controls").scrollTop=0});
    await page.waitForSelector("#toast",{state:"hidden"});
    await screenshot("equipment");
    await example("portrait");
    await page.reload();
    await page.waitForSelector("#canvas");
    await page.setViewportSize({width:410,height:880});
    await page.click("#next");
    await screenshot("mobile");
  } finally {
    await browser.close();
  }
}
capture().catch(error=>{console.error(error);process.exitCode=1});
