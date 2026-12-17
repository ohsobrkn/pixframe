const assert = require("node:assert/strict");
const fs = require("node:fs/promises");
const path = require("node:path");
const {pathToFileURL} = require("node:url");
const {chromium} = require("playwright");
const sharp = require("sharp");
const {unzipSync} = require("../vendor/fflate.js");
const syncLogos = require("../tools/sync-logos.cjs");
const dir = path.resolve(__dirname, "../.verification");
const file = pathToFileURL(path.resolve(__dirname,"../index.html")).href;
const fixture = path.resolve(__dirname,"../assets/kyoto.jpg");

async function verifyThumbnails(page) {
  await page.click("#next");
  await page.selectOption("#stock","sim-rdp3");
  const selected=page.locator('.thumb[aria-pressed="true"]');
  for (const width of [320,375,390,410,520,521,768,801,850,900,960,1024,1120,1280,1440]) {
    await page.setViewportSize({width,height:900});
    const clipped=await selected.evaluate(async el=>{
      await new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(()=>r())));
      const tray=el.parentElement.getBoundingClientRect(), box=el.getBoundingClientRect();
      if (box.left<tray.left || box.right>tray.right) return ["thumbnail"];
      return Array.from(el.querySelectorAll("span")).filter(v=>v.scrollWidth>v.clientWidth+1 || v.scrollHeight>v.clientHeight+1)
        .map(v=>v.className);
    });
    assert.deepEqual(clipped,[],`Thumbnail overflow at ${width}: ${clipped}`);
  }
  const custom="Vision3-"+"0123456789".repeat(7);
  await page.fill('[data-key="title"]',custom);
  assert.equal(await selected.locator(".thumb-film").textContent(),`135 · ${custom}`);
  await page.setViewportSize({width:320,height:630});
  await selected.locator(".thumb-info").click();
  const details=page.locator("#photoDetails");
  assert.ok((await details.innerText()).includes(custom));
  assert.match(await details.innerText(),/Pentax PC35AF-M/);
  assert.ok(await details.evaluate(el=>el.scrollWidth<=el.clientWidth));
  await page.keyboard.press("Escape");
  await page.locator("#photoDialog").waitFor({state:"hidden"});
  await page.click("#reset");
  await page.click("#prev");
  await page.setViewportSize({width:1440,height:900});
  console.log("Selected thumbnail, full stock text at 15 viewport widths and long mobile details passed");
}

async function verifyFooters(page) {
  const count=await page.evaluate(async()=>{
    const photo=await Photos.open(null,"kyoto");
    photo.manual.brand="Leica";
    const canvas=document.createElement("canvas");
    const ctx=canvas.getContext("2d",{willReadFrequently:true});
    let count=0;
    for (const template of ["palette","exif","instant"]) for (const turns of [0,1]) {
      for (const margin of [0,100,220]) for (const showCameraLogo of [false,true]) {
        photo.turns=turns;
        const s={...Frame.defaults(),template,margin,showCameraLogo,background:"transparent",bottomLogoSize:150,bottomTextSize:150};
        const l=Frame.render(canvas,photo,s,0,1024);
        const start=Math.ceil((l.cy+l.h/2)/4), h=canvas.height-start;
        const data=ctx.getImageData(0,start,canvas.width,h).data;
        // Occupied rows must be separated by transparent paper, even at 0%.
        const gaps=[];
        let gap=0;
        for(let y=0;y<h;y++) {
          const offset=y*canvas.width*4;
          let ink=false;
          for(let x=0;x<canvas.width;x++) if(data[offset+x*4+3]>32) { ink=true; break }
          if(!ink) gap++;
          else if(gap) {gaps.push(gap);gap=0}
        }
        const groups=template==="palette" ? (showCameraLogo ? 3 : 2) : template==="instant" || !showCameraLogo ? 2 : 1;
        if(gaps.length!==groups || Math.min(gap,...gaps)<5) throw Error(`Footer collision: ${template}, ${turns}, ${margin}, ${showCameraLogo}, ${gaps}, ${gap}`);
        count++;
      }
    }
    return count;
  });
  console.log(`${count} transparent footer pixel checks passed`);
}

async function verifyMargins(page) {
  const total=await page.evaluate(async()=>{
    const photo=await Photos.open(null,"kyoto");
    const ratios=[...Object.keys(Frame.ratios),"source","fit"];
    const large={padding:160,line:24,caption:"Test",topLogoSize:150,bottomLogoSize:150,
      topTextSize:150,bottomTextSize:150,filmBrand:"Apple"};
    const empty={showFilmLogo:false,showStock:false,showCameraLogo:false,showFocal:false,showAperture:false,showModel:false};
    const cases=[{},large,empty,{showStock:false,showFilmLogo:false},{format:"120"},
      ...Object.keys(Frame.templates).filter(template=>template!=="archive").map(template=>({template}))];
    let count=0;
    for(const turns of [0,1]) for(const ratio of ratios) for(const options of cases) {
      photo.turns=turns;
      const settings={...Frame.defaults(),ratio,...options};
      const at=margin=>Frame.layout(photo,{...settings,margin});
      const start=at(0), standard=at(100), end=at(220);
      const fine=(start.w-standard.w)/100, wide=(standard.w-end.w)/120;
      if (!(fine>0 && wide>0 && Math.abs(end.w/standard.w-.7)<1e-6)) throw Error(`Invalid range: ${ratio}, ${turns}, ${JSON.stringify(options)}`);
      for(let margin=0;margin<=220;margin++) {
        const l=at(margin);
        const top=l.cy-l.h/2-l.border, bottom=l.height-l.cy-l.h/2-l.border;
        const expected=standard.w+(100-margin)*(margin<100 ? fine : wide);
        if(!(l.w>0 && Math.abs(l.w-expected)<1e-6 &&
            l.w+2*l.border<=l.unit+1e-6 && top+1e-6>=(l.rows?.topH||0)*l.base &&
            bottom+1e-6>=(l.rows?.bottomH||l.footer?.space||0)*l.base)) {
          throw Error(`Invalid margin: ${JSON.stringify({ratio,turns,options,margin,expected,width:l.w,top,bottom})}`);
        }
        count++;
      }
    }
    return count;
  });
  await page.click("#reset");
  assert.equal(await page.inputValue("#ratio"),"square");
  for(const vertical of [false,true]) {
    if (vertical) await page.click("#next");
    const gaps=[];
    for (const margin of [0,50,100,150,200,220]) {
      await page.locator('[data-key="margin"]').fill(String(margin));
      gaps.push(await page.locator("#canvas").evaluate(async canvas=>{
        await new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve)));
        const {width,height}=canvas;
        const row=canvas.getContext("2d").getImageData(0,height/2,width,1).data;
        return row.findIndex(value=>value<50)/4/width;
      }));
    }
    if(!vertical) assert.ok(gaps[2]>.05 && gaps[2]<.075,`Archive side margins: ${gaps[2]}`);
    assert.ok(gaps.every((v,i)=>!i || v>gaps[i-1]) && gaps[5]-gaps[2]>.10 &&
      Math.abs(gaps[0]+gaps[2]-2*gaps[1])<.002 && Math.abs(gaps[2]+gaps[4]-2*gaps[3])<.002,
      `Unexpected preview margins: ${gaps}`);
  }
  await page.click("#prev");
  await page.click("#reset");
  console.log(`${total} two-stage margin layouts and both square preview orientations passed`);
}

async function verifyFilmBrands(page) {
  for(const [id,brand] of [["sim-phoenix-ii","Harman"],["sim-c200","LUCKY"],["sim-c400","LUCKY"]]) {
    await page.selectOption("#stock",id);
    if (brand==="LUCKY") {
      const model=id.slice(4).toUpperCase();
      assert.equal(await page.textContent("#stock option:checked"),`Lucky ${model}`);
      assert.equal(await page.getAttribute('[data-key="title"]',"placeholder"),model);
    }
    assert.equal(await page.inputValue("#filmBrand"),"auto");
    const ids=await page.locator("#filmLogo .variant").evaluateAll(buttons=>buttons.map(b=>b.title));
    assert.ok(ids.length && ids.every(title=>title.includes(`(${brand}:`) && !title.includes(":print)")));
    assert.equal(await page.locator("#filmLogo .variant[aria-pressed=true]").count(),1);
    assert.equal(await page.locator(`#cameraBrand option[value="${brand}"]`).count(),1);
  }
  assert.equal(await page.locator('option[value="HARMAN"]').count(),0);
  await page.click("#reset");
}

async function verifyPhotoFilm(page,save) {
  const buffer=await fs.readFile(fixture);
  const file=name=>({name,mimeType:"image/jpeg",buffer});
  const check=async(format,stock,direction,title="")=>{
    assert.equal(await page.getAttribute('[data-segment="format"] [aria-pressed="true"]',"data-value"),format);
    assert.equal(await page.inputValue("#stock"),stock);
    assert.equal(await page.inputValue('[data-key="direction"]'),direction);
    assert.equal(await page.inputValue('[data-key="title"]'),title);
    assert.equal(await page.isVisible("#holeToggle"),format==="135");
  };
  const first=()=>check("120","sim-c200","vertical");
  const second=()=>check("135","sim-5207","horizontal","Roll B");
  const defaults=()=>check("135","sim-5207","auto");
  await page.setInputFiles("#files",[file("a.jpg"),file("b.jpg")]);
  await page.waitForFunction(()=>document.querySelector("#name").textContent==="a.jpg");
  await page.click('[data-value="120"]');
  await page.selectOption("#stock","sim-c200");
  await page.selectOption('[data-key="direction"]',"vertical");
  await page.click("#stepPaper>summary");
  await page.selectOption("#ratio","fit");
  await page.click("#stepPresets>summary");
  await page.fill("#presetName","Roll A");
  await page.click("#presetForm button");
  await page.click("#next");
  await defaults();
  assert.equal(await page.inputValue("#ratio"),"fit");
  await page.selectOption('[data-key="direction"]',"horizontal");
  await page.fill('[data-key="title"]',"Roll B");
  await page.click("#filmLogo .variant:nth-child(2)");
  await page.click("#thumbs .thumb:first-child");
  await first();
  assert.equal(await page.textContent("#topChip"),"LUCKY");
  await page.click("#reset");
  await defaults();
  await page.click("#presets .preset");
  await page.waitForFunction(()=>document.querySelector("#stock").value==="sim-c200");
  await first();
  await page.click('#presets button[title="删除预设"]');
  await page.click("#rotate");
  await first();
  await page.click("#rotate");
  const startExport=async()=>{
    await page.click("#export");
    await page.selectOption("#size","1600");
    await page.selectOption("#format","png");
  };
  await startExport();
  const a=await fs.readFile(await save("film-a.png"));
  await page.click("#next");
  await second();
  assert.equal(await page.getAttribute("#filmLogo .variant:nth-child(2)","aria-pressed"),"true");
  await startExport();
  const b=await fs.readFile(await save("film-b.png"));
  assert.notEqual((await sharp(a).metadata()).height,(await sharp(b).metadata()).height);
  await startExport();
  await page.click('[data-value="all"]');
  assert.match(await page.textContent("#exportInfo"),/多种尺寸/);
  const zip=unzipSync(await fs.readFile(await save("mixed-film.zip")));
  assert.ok(a.equals(zip["001-a-frame.png"]) && b.equals(zip["002-b-frame.png"]));
  await startExport();
  await page.click('[data-value="pick"]');
  await page.uncheck('#selected input[value="1"]');
  await page.check('#selected input[value="0"]');
  assert.ok(a.equals(await fs.readFile(await save("picked-a.png"))));
  await page.setInputFiles("#files",{...file("c.jpg"),buffer:await fs.readFile(path.join(path.dirname(fixture),"japan.jpg"))});
  await page.waitForFunction(()=>document.querySelector("#name").textContent==="c.jpg");
  await defaults();
  await page.click("#thumbs .thumb:first-child");
  await page.click("#remove");
  await second();
  await page.waitForFunction(()=>document.querySelector("#saveStatus").textContent.startsWith("已保存"));
  const savedProject=await page.evaluate(()=>ProjectStore.load());
  assert.equal(savedProject.photos.length,2);
  assert.equal(savedProject.index,0);
  assert.ok(savedProject.photos.every(photo=>photo.width>0 && photo.height>0));
  assert.deepEqual(savedProject.photos.map(p=>p.height>p.width),[false,true]);
  await page.reload();
  await page.waitForSelector("#canvas");
  console.log("Individual film settings, preset/reset, append/removal and mixed ZIP/selected PNGs passed");
}

async function verifyFrame(filePath,vertical) {
  const img = sharp(filePath);
  const {width,height} = await img.metadata();
  assert.deepEqual([width,height],[4096,6000]);
  const pixels = await img.removeAlpha().raw().toBuffer();
  function sample(x,y) {
    const offset=(y*width+x)*3;
    return pixels.subarray(offset,offset+3);
  }
  // The reference paper centers a 38 x 35 mm negative, rotated for portrait.
  const scale=(width-2*240)/3800;
  const filmPixel=(x,y)=>sample(Math.round(width/2+(vertical ? 1750-y : x-1900)*scale),
    Math.round(height/2+(vertical ? x-1900 : y-1750)*scale));
  for (const side of [0,1]) {
    const at=(x,y)=>filmPixel(x,side ? 3500-y : y);
    for(let i=0;i<8;i++) {
      const x=(i+.5)*475;
      for(let y=208;y<=476;y+=4) assert.ok(at(x,y).every(n=>n>240),`Clipped hole ${side}:${i} at ${y}`);
      for(const y of [492,516,540]) assert.ok(at(x,y).every(n=>n<15),`Missing film gap ${side}:${i} at ${y}`);
      assert.ok(at(x+130,340).every(n=>n<15),`Missing space after hole ${side}:${i}`);
    }
  }
  assert.ok(sample(0,0).every(n=>n>250));
  let black=0;
  for(let y=0;y<height;y+=64) for(let x=0;x<width;x+=64) if(sample(x,y).every(n=>n<15)) black++;
  assert.ok(black>100,`Missing black film border: ${black}`);
  let pink=0;
  for(let y=3300;y<3500;y+=2) for(let x=0;x<3800;x+=2) {
    const [r,g,b]=filmPixel(x,y);
    if(r>200 && r>g+20 && b>145) pink++;
  }
  assert.ok(pink>10000,`Missing pink film accents: ${pink}`);
  function logoBox(yStart,yEnd,match) {
    let left=width,right=0,top=height,bottom=0;
    for (let y=yStart;y<yEnd;y++) for (let x=1548;x<2548;x++) {
      if (!match(sample(x,y))) continue;
      left=Math.min(left,x);right=Math.max(right,x);
      top=Math.min(top,y);bottom=Math.max(bottom,y);
    }
    assert.ok(Math.abs((left+right)/2-width/2)<3,"Logo is not centered");
    return (right-left+1)*(bottom-top+1);
  }
  const margin=Math.floor(height/2-(vertical ? 1900 : 1750)*scale)-2;
  const kodak=logoBox(0,margin,([r,,b])=>r>200 && b<65);
  const pentax=logoBox(height-margin,height,([r])=>r<50);
  for (const area of [kodak,pentax]) assert.ok(Math.abs(area-56261)<1800,`Unexpected logo area: ${area}`);
  console.log(vertical?"portrait":"landscape",width,height,"perforations and pink accents:",pink);
}
async function verifyLogoSizing(page,save) {
  const variants=await page.evaluate(()=>Object.fromEntries(["Kodak","Fujifilm","Minolta"].map(brand=>
    [brand,Photos.logos[brand].filter(item=>Photos.resolveLogo(brand,item.id).naturalWidth).map(item=>item.variant)])));
  for (const [brand,expected] of Object.entries({
    Kodak:["k2016","film","redType","shotColor","shotBlack","shotWhite"],
    Fujifilm:["fuji1934"],Minolta:["wordmark","lowercase","blue1981"]
  })) for (const id of expected) assert.ok(variants[brand].includes(id),`${brand}:${id}`);
  assert.equal(await page.evaluate(()=>Photos.brandName("KONICA MINOLTA")),"Minolta");
  const boxes=await page.evaluate(async()=>{
    const photo=await Photos.open(null,"kyoto");
    const canvas=document.createElement("canvas");
    const settings={...Frame.defaults(),ratio:"reference",background:"transparent",showStock:false};
    const tile={x:1448,y:480,width:1200,height:380};
    const visible=options=>{
      Frame.render(canvas,photo,{...settings,...options},0,6000,tile);
      const {width,height}=canvas;
      const {data}=canvas.getContext("2d").getImageData(0,0,width,height);
      let left=width,right=-1,top=height,bottom=-1;
      for (let y=0;y<height;y++) for (let x=0;x<width;x++) {
        if (data[(y*width+x)*4+3]<8) continue;
        left=Math.min(left,x);right=Math.max(right,x);
        top=Math.min(top,y);bottom=Math.max(bottom,y);
      }
      return [right-left+1,bottom-top+1];
    };
    const results={};
    for (const [brand,items] of Object.entries(Photos.logos)) {
      for (const item of items) results[item.id]=visible({filmBrand:brand,filmVariant:item.id});
    }
    const padded=document.createElement("canvas");
    padded.width=600;padded.height=300;
    const ctx=padded.getContext("2d");
    ctx.fillRect(40,50,100,100);
    ctx.globalAlpha=0.005;
    ctx.fillRect(550,270,5,5);
    const custom=padded.toDataURL();
    await Photos.register(custom);
    results.custom=visible({filmCustom:custom});
    return results;
  });
  const [redW,redH]=boxes["Kodak:redType"];
  assert.ok(Math.abs(redW-469)<=2 && Math.abs(redH-120)<=2);
  assert.ok(Math.abs(boxes.custom[0]-boxes.custom[1])<=1,"Transparent padding changed the aspect ratio");
  for (const [id,[w,h]] of Object.entries(boxes)) {
    assert.ok(Math.abs(w*h-56261)<2800,`${id}: unexpected visible dimensions ${w} x ${h}`);
  }
  console.log(`Matched ${Object.keys(boxes).length} logo areas against Kodak red at ${redW} x ${redH}`);
  await page.selectOption("#filmBrand","Fujifilm");
  await page.click('#filmLogo [title*="1934"]');
  if (!await page.locator("#stepBottom").evaluate(el=>el.open)) await page.click("#stepBottom>summary");
  await page.selectOption("#cameraBrand","Minolta");
  await page.click('#cameraLogo [title*="1981"]');
  for (const [key,value] of Object.entries({model:"PC35AF-M",lens:"MD ROKKOR",focal:"35MM",aperture:"F2.8"})) {
    await page.fill(`[data-meta="${key}"]`,value);
  }
  async function widths(name) {
    await page.click("#export");
    await page.selectOption("#size","3000");
    await page.selectOption("#format","png");
    const file=await save(name);
    const {data,info}=await sharp(file).removeAlpha().raw().toBuffer({resolveWithObject:true});
    const {width,height}=info;
    // Each non-white run of rows in the margins is one logo or line of text.
    const runs=[];
    let left=width,right=-1;
    for (let y=0;y<height;y++) {
      if (y>480 && y<height-480) continue;
      let any=false;
      for (let x=0;x<width;x++) {
        const offset=(y*width+x)*3;
        if (data[offset]>220 && data[offset+1]>220 && data[offset+2]>220) continue;
        any=true;
        left=Math.min(left,x);right=Math.max(right,x);
      }
      if (!any && right>=0) {
        runs.push(right-left+1);
        left=width;right=-1;
      }
    }
    // The blue Minolta mark has separate bands and a wordmark.
    return [runs[0],runs[1],Math.max(...runs.slice(2,-1)),runs.at(-1)];
  }
  const base=await widths("logos-default.png");
  assert.ok(Math.abs(base[1]-407)<5 && Math.abs(base[3]-411)<5,`Archive text should use the new 130% default: ${base}`);
  const scales={topLogoSize:150,topTextSize:65,bottomLogoSize:75,bottomTextSize:135};
  for (const [key,scale] of Object.entries(scales)) {
    await page.locator(`[data-key="${key}"]`).fill(String(scale));
  }
  const changed=await widths("logos-scaled.png");
  Object.values(scales).forEach((scale,i)=>{
    assert.ok(base[i]>10 && Math.abs(changed[i]-base[i]*scale/100)<4,`${i}: ${base} -> ${changed}`);
  });
  await page.evaluate(()=>localStorage.setItem("pixframe-v2-presets",JSON.stringify([
    {name:"Old",settings:{topSize:125,bottomSize:85}}
  ])));
  await page.reload();
  await page.waitForSelector("#canvas");
  await page.click("#stepPresets>summary");
  await page.click("#presets .preset");
  await page.waitForFunction(()=>document.querySelector('[data-key="topLogoSize"]').value==="125");
  for (const key of Object.keys(scales)) {
    assert.equal(await page.inputValue(`[data-key="${key}"]`),key.startsWith("top")?"125":"85");
  }
  await page.evaluate(()=>localStorage.removeItem("pixframe-v2-presets"));
  await page.reload();
  await page.waitForSelector("#canvas");
  console.log("Logo and text widths in exported pixels:",base,"->",changed,"; legacy preset passed");
}
async function verifyLogoImports(page,save) {
  // Use the same padded wordmark as a new brand, a replacement and a browser upload.
  const temp=await fs.mkdtemp(path.join(dir,"import-"));
  const assets=path.join(temp,"assets");
  const wordmark=path.resolve(__dirname,"../assets/logos/Kodak/Kodak.redType.png");
  for (const brand of ["NewBrand","Minolta"]) await fs.mkdir(path.join(assets,"logos",brand),{recursive:true});
  for (const photo of ["kyoto.jpg","japan.jpg"]) await fs.copyFile(path.join(__dirname,"../assets",photo),path.join(assets,photo));
  await fs.copyFile(wordmark,path.join(assets,"logos/NewBrand/红色.png"));
  await fs.copyFile(wordmark,path.join(assets,"logos/Minolta/Minolta.blue1981.png"));
  await fs.writeFile(path.join(assets,"logos/hidden.json"),"[]");
  syncLogos(temp);
  await page.route("**/assets/packed.js",r=>r.fulfill({path:path.join(assets,"packed.js")}));
  await page.reload();
  await page.waitForSelector("#canvas");
  await page.click("#thumbs .thumb:first-child");
  await page.click("#reset");
  await page.click('[data-template="archive"]');
  if (!await page.locator("#stepPaper").evaluate(el=>el.open)) await page.click("#stepPaper>summary");
  await page.selectOption("#ratio","square");
  await page.selectOption("#filmBrand","NewBrand");
  await page.uncheck('[data-key="showStock"]');
  await page.click("#stepBottom>summary");
  await page.uncheck('[data-key="showModel"]');
  await page.uncheck('[data-key="showFocal"]');
  await page.uncheck('[data-key="showAperture"]');
  await page.selectOption("#cameraBrand","Minolta");
  async function measure(name) {
    await page.click("#export");
    await page.selectOption("#size","4096");
    await page.selectOption("#format","png");
    const output=await save(name);
    const sizes=[];
    for (const [top,cropHeight] of [[40,260],[3810,286]]) {
      const strip=await sharp(output).extract({left:0,top,width:4096,height:cropHeight}).png().toBuffer();
      const {width,height}=await sharp(strip).trim({threshold:10}).toBuffer({resolveWithObject:true}).then(r=>r.info);
      sizes.push([width,height]);
      assert.ok(Math.abs(width-469)<=3 && Math.abs(height-120)<=2,`${name} at ${top}: ${width} x ${height}`);
    }
    return sizes;
  }
  const bundled=await measure("folder-logos.png");
  const picker=page.waitForEvent("filechooser");
  await page.click("#cameraLogo button[title='导入自定义标志']");
  await (await picker).setFiles(wordmark);
  await page.waitForSelector('#cameraLogo [title="Kodak.redType.png"][aria-pressed=true]');
  const uploaded=await measure("uploaded-logos.png");
  assert.deepEqual(uploaded,bundled);
  console.log("100% new folder, replacement and uploaded logo dimensions:",bundled[0],bundled[1],uploaded[1]);
}
async function main() {
  await fs.mkdir(dir,{recursive:true});
  const browser=await chromium.launch(process.env.TEST_BROWSER ? {channel:process.env.TEST_BROWSER} : {});
  try {
    const page=await browser.newPage({viewport:{width:1440,height:900},acceptDownloads:true});
    await page.addInitScript(()=>{
      if (sessionStorage.getItem("pixframe-test-profile")) return;
      sessionStorage.setItem("pixframe-test-profile","ready");
      indexedDB.deleteDatabase("pixframe-project");
    });
    const errors=[];
    page.on("pageerror",e=>errors.push(e.stack || e.message));
    page.on("console",e=>{if(e.type()==="error") errors.push(e.text())});
    page.on("request",r=>{if(r.url().startsWith("http")) errors.push("Unexpected network request "+r.url())});
    page.setDefaultTimeout(10000);
    const click=s=>page.locator(s).click();
    const value=s=>page.locator(s).inputValue();
    const open=async id=>{
      if (!await page.locator("#"+id).evaluate(el=>el.open)) await click(`#${id}>summary`);
    };
    const settle=()=>page.evaluate(()=>new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(()=>r()))));
    async function save(name) {
      const wait=page.waitForEvent("download",{timeout:60000});
      await click("#go");
      const download=await wait;
      const to=path.join(dir,name);
      await download.saveAs(to);
      await page.locator("#exportDialog").waitFor({state:"hidden"});
      return to;
    }
    await page.goto(file);
    await page.waitForSelector("#canvas");
    await settle();
    assert.deepEqual(await page.evaluate(async()=>{
      const icon=new Image();
      icon.src=document.querySelector('link[rel="icon"]').href;
      await icon.decode();
      return [icon.naturalWidth,icon.naturalHeight];
    }),[32,32]);
    await page.waitForFunction(()=>document.querySelector("#saveStatus").textContent.startsWith("已保存"));
    await page.screenshot({path:path.join(dir,"desktop.png")});
    assert.equal(await value("#ratio"),"square");
    assert.equal(await page.textContent("#dimensions"),"6000 × 6000 px");
    assert.equal(await page.locator("#thumbs .thumb").count(),2);
    assert.ok(await page.locator("#thumbs .thumb-film").first().textContent());
    assert.ok(await page.locator("#thumbs .thumb-camera").first().textContent());
    await verifyThumbnails(page);
    await verifyFooters(page);
    const drag=await page.locator("#filmLogo .variant img").first().evaluate(img=>{
      const event=new DragEvent("dragstart",{bubbles:true,cancelable:true});
      return {enabled:img.draggable,prevented:!img.dispatchEvent(event)};
    });
    assert.deepEqual(drag,{enabled:false,prevented:true});
    await open("stepBottom");
    for(const key of ["showCameraLogo","showModel","showFocal","showAperture","showShutter","showISO","showLensName","showDate"]) {
      assert.equal(await page.locator(`[data-key="${key}"]`).count(),1,`${key} visibility toggle`);
    }
    await page.check('[data-key="showShutter"]');
    await page.waitForFunction(()=>!document.querySelector("#undo").disabled);
    await click("#undo");
    await page.waitForFunction(()=>!document.querySelector('[data-key="showShutter"]').checked);
    await click("#redo");
    await page.waitForFunction(()=>document.querySelector('[data-key="showShutter"]').checked);
    await click("#reset");
    await verifyPhotoFilm(page,save);
    const composition=await page.evaluate(async()=>{
      const photo=await Photos.open(null,"kyoto");
      const shares=Object.fromEntries(Object.keys(Frame.templates).map(template=>{
        const layout=Frame.layout(photo,{...Frame.defaults(),template,ratio:"square"});
        return [template,layout.pw*layout.ph/(layout.unit*layout.height)];
      }));
      return {shares,thumbs:document.querySelectorAll("#thumbs .thumb").length};
    });
    assert.equal(composition.thumbs,2);
    // The two film templates reserve the entire perforation band on both sides.
    for (const [template,share] of Object.entries(composition.shares)) {
      const minimum={archive:.45,strip:.55}[template] ?? .58;
      assert.ok(share>minimum,`1:1 ${template} photo window is too small: ${share}`);
    }
    const reopenedCount=await page.textContent("#count");
    console.log("Restored photo count:",reopenedCount);
    assert.match(reopenedCount,/^\d{2} \/ 02$/);
    await open("stepPaper");
    await verifyMargins(page);
    await verifyFilmBrands(page);
    await open("stepBottom");
    await page.selectOption("#cameraBrand","Pentax");
    await click("#cameraLogo .variant:first-child");
    await page.selectOption("#ratio","reference");
    await click('[data-template="exif"]');
    await click('[data-template="archive"]');
    assert.equal(await value("#ratio"),"reference");
    for(const vertical of [false,true]) {
      if (vertical) await click("#next");
      if (!await page.locator("#stepBottom").evaluate(el=>el.open)) await click("#stepBottom>summary");
      await page.selectOption("#cameraBrand","Pentax");
      await click("#cameraLogo .variant:first-child");
      await click("#export");
      const output=await save(vertical?"portrait.jpg":"landscape.jpg");
      await verifyFrame(output,vertical);
    }
    await click("#prev");
    await verifyLogoSizing(page,save);
    await open("edgeOptions");
    assert.equal(await value('[data-tune="rollNumber"]'),"078423");
    await page.fill('[data-tune="rollNumber"]',"123");
    await click("#keycode");
    assert.equal(await value('[data-tune="rollNumber"]'),"000123");
    await click("#reset");
    assert.equal(await value("#ratio"),"square");
    await click('[data-key="showStock"]');
    assert.equal(await page.locator("#stockText").isVisible(),false);
    await click('[data-key="showStock"]');
    await click("#filmLogo .variant:nth-child(2)");
    assert.equal(await page.locator("#filmLogo .variant:nth-child(2)").getAttribute("aria-pressed"),"true");
    await click("#reset");
    const samples = await page.evaluate(async()=>{
      const c=document.createElement("canvas");
      const a=await Photos.open(null,"kyoto");
      let n=0;
      for (const item of Film.stocks) for (const format of ["135","120"]) for (let i=0;i<37;i++) {
        Frame.render(c,a,{...Frame.defaults(),stock:item.id,format,increment:true},i,160);
        n++;
      }
      return n;
    });
    assert.equal(samples,1850);
    const data=await sharp(fixture).resize(1080).withExif({
      IFD0:{Make:"NIKON CORPORATION",Model:"NIKON Z 8"},
      IFD2:{LensModel:"NIKKOR Z 35mm",ExposureTime:"1/250",FNumber:"28/10",FocalLength:"35/1",
        ISOSpeedRatings:"400",DateTimeOriginal:"2026:08:15 10:05:33"}
    }).toBuffer();
    const bare=await sharp(fixture).rotate(90).resize(600).png().toBuffer();
    await page.setInputFiles("#files",[{name:"a.jpg",mimeType:"image/jpeg",buffer:data},{name:"b.png",mimeType:"image/png",buffer:bare}]);
    await page.waitForFunction(()=>document.querySelector("#name").textContent==="a.jpg");
    await open("stepBottom");
    for(const [k,v] of Object.entries({model:"Z 8",lens:"NIKKOR Z 35mm",aperture:"F2.8",focal:"35MM",iso:"ISO 400",shutter:"1/250s",date:"2026.08.15"})){
      assert.equal(await value(`[data-meta="${k}"]`),v,k);
    }
    assert.equal(await value("#cameraBrand"),"Nikon");
    await click('[data-key="showLensName"]');
    await settle();
    const captions=await page.evaluate(async()=>{
      const photo=await Photos.open(null,"kyoto");
      const settings={...Frame.defaults(),showLensName:true};
      const text=opts=>Frame.layout(photo,{...settings,...opts}).text;
      photo.manual.lens="  SMC 35mm  ";
      const combined=text({}).details;
      const lensOnly=text({showModel:false,showFocal:false,showAperture:false}).details;
      photo.manual.lens="  ";
      return [combined,lensOnly,text({}).details,text({showFocal:false,showAperture:false}).specs];
    });
    assert.deepEqual(captions,["PC35AF-M | SMC 35mm | 35MM F2.8","SMC 35mm","PC35AF-M | 35MM F2.8",""]);
    await page.fill('[data-meta="model"]',"FM2");
    await click('[data-value="auto"]');
    assert.equal(await value('[data-meta="model"]'),"Z 8");
    await click('[data-value="manual"]');
    assert.equal(await value('[data-meta="model"]'),"FM2");
    await click("#next");
    assert.equal(await value('[data-meta="model"]'),"");
    assert.equal(await value("#cameraBrand"),"");
    await page.selectOption("#cameraBrand","Pentax");
    await page.fill('[data-meta="model"]',"PC35AF-M");
    await click("#cameraLogo .variant:nth-child(2)");
    await click("#prev");
    assert.equal(await value('[data-meta="model"]'),"FM2");
    await click("#export");
    await page.selectOption("#size","1600");
    await click("#writeExif");
    const jpeg=await fs.readFile(await save("with-exif.jpg"));
    const square=await sharp(jpeg).metadata();
    assert.deepEqual([square.width,square.height],[1600,1600]);
    const read=await require("../vendor/exifr.js").parse(jpeg);
    assert.deepEqual([read.Model,read.Make,read.LensModel,read.ExposureTime,read.FNumber,read.FocalLength,read.ISO,read.latitude],
      ["FM2","NIKON CORPORATION","NIKKOR Z 35mm",1/250,2.8,35,400,undefined]);
    await click("#export");
    assert.equal(await page.isChecked("#writeExif"),false);
    await click('[data-value="all"]');
    await page.selectOption("#size","1600");
    await page.selectOption("#format","png");
    const archive=unzipSync(await fs.readFile(await save("batch.zip")));
    assert.equal(Object.keys(archive).length,4);
    for (const bytes of Object.values(archive)) assert.equal((await sharp(bytes).metadata()).height,1600);
    await click("#rotate");
    await click("#zoomIn");
    assert.equal(await page.locator("#fit").textContent(),"125%");
    await click("#fit");
    await click("#focus");
    assert.equal(await page.locator(".sidebar").isVisible(),false);
    await page.keyboard.press("Escape");
    await click("#theme");
    for (const id of ["strip","instant","exif","palette","plain","archive"]) {
      await click(`[data-template="${id}"]`);await settle();
      assert.ok(await page.locator("#canvas").isVisible());
    }
    await open("stepPaper");
    await page.selectOption('[data-key="background"]',"transparent");
    await click("#export");
    assert.equal(await value("#format"),"png");
    assert.ok(await page.isDisabled("#format"));
    await click("#cancel");
    await open("stepPresets");
    await page.fill("#presetName","Test");
    await click("#presetForm button");
    await click("#reset");
    await click("#presets .preset");
    assert.equal(await value('[data-key="background"]'),"transparent");
    await click("#reset");
    await click("#theme");
    for(const [width,height] of [[390,844],[320,630],[768,900],[1024,768]]) {
      await page.setViewportSize({width,height});
      await settle();
      const overflow=await page.evaluate(()=>Array.from(document.querySelectorAll("header,.controls,.tray,.step,button:not(.truncate),.sidebar,.desk"))
        .filter(el=>el.scrollWidth>el.clientWidth+3).map(el=>el.id || el.className));
      assert.deepEqual(overflow,[]);
      await page.screenshot({path:path.join(dir,`mobile-${width}.png`)});
    }
    while (await page.locator("#thumbs .thumb").count()) await click("#remove");
    assert.ok(await page.isVisible("#empty"));
    assert.ok(await page.isDisabled("#export"));
    const originalCount=await page.locator("#filmLogo .variant").count();
    const picker=page.waitForEvent("filechooser");
    await click("#filmLogo button[title='导入自定义标志']");
    await (await picker).setFiles(path.resolve(__dirname,"../assets/logos/Canon/Canon.svg"));
    await page.waitForSelector('#filmLogo .variant[title="Canon.svg"]');
    await page.reload();
    await page.waitForSelector("#canvas");
    await click('#filmLogo .variant[title="Canon.svg"]');
    await click("#filmLogo button[title='删除当前自定义标志']");
    assert.equal(await page.locator("#filmLogo .variant").count(),originalCount);
    // 24 MP inside the reference frame becomes 75.4 MP. Don't rely on a
    // full-size canvas even on desktops which happen to support it.
    const large=await sharp({create:{width:6000,height:4000,channels:3,background:"#2679cf"}})
      .withExif({IFD0:{Make:"PENTAX",Model:"K-1"}}).jpeg().toBuffer();
    await page.setInputFiles("#files",{name:"large.jpg",mimeType:"image/jpeg",buffer:large});
    await page.waitForFunction(()=>document.querySelector("#name").textContent==="large.jpg");
    await open("stepPaper");
    await page.selectOption("#ratio","reference");
    await page.evaluate(()=>{
      const get=HTMLCanvasElement.prototype.getContext;
      HTMLCanvasElement.prototype.getContext=function(...args) {
        if (this.width*this.height>16*1024*1024) throw Error("Unexpected full-size canvas");
        return get.apply(this,args);
      };
    });
    await click("#export");
    await page.selectOption("#size","0");
    assert.match(await page.textContent("#exportInfo"),/7174 × 10509 px/);
    await click("#writeExif");
    const original=await save("large.jpg");
    const originalMeta=await sharp(original).metadata();
    assert.deepEqual([originalMeta.format,originalMeta.width,originalMeta.height],["jpeg",7174,10509]);
    assert.equal((await require("../vendor/exifr.js").parse(await fs.readFile(original))).Model,"K-1");
    const center=await sharp(original).extract({left:3587,top:5254,width:1,height:1}).raw().toBuffer();
    assert.ok(center[2]>190 && center[0]<50);
    await click("#rotate");
    await open("stepPaper");
    await page.selectOption('[data-key="background"]',"transparent");
    await click("#export");
    const transparent=await save("large-portrait.png");
    const pngMeta=await sharp(transparent).metadata();
    assert.deepEqual([pngMeta.format,pngMeta.width,pngMeta.height,pngMeta.hasAlpha],["png",7174,10509,true]);
    // Cross both the x=4096 tile boundary and the y=5256 band boundary (18 x 292 rows).
    const seam=await sharp(transparent).extract({left:4092,top:5252,width:8,height:8}).raw().toBuffer();
    for (let i=0;i<seam.length;i+=4) {
      assert.ok(seam[i]<50 && seam[i+2]>190 && seam[i+3]===255);
    }
    const corner=await sharp(transparent).extract({left:0,top:0,width:1,height:1}).raw().toBuffer();
    assert.equal(corner[3],0);
    await click("#reset");
    await click('[data-template="plain"]');
    await page.selectOption("#ratio","fit");
    const wide=await sharp({create:{width:17000,height:80,channels:3,background:"#2679cf"}}).png().toBuffer();
    await page.setInputFiles("#files",{name:"wide.png",mimeType:"image/png",buffer:wide});
    await page.waitForFunction(()=>document.querySelector("#name").textContent==="wide.png");
    await click("#export");
    assert.equal(await page.locator('#format option[value="webp"]').evaluate(option=>option.disabled),true);
    await page.selectOption("#format","jpeg");
    const wideMeta=await sharp(await save("wide.jpg")).metadata();
    assert.equal(wideMeta.width,17691);
    console.log("Original-size JPEG with EXIF, rotated transparent PNG, tile boundaries and extra-wide JPEG passed");
    await verifyLogoImports(page,save);
    assert.deepEqual(errors,[]);
    console.log(`${samples} stock/format/frame renders; EXIF/manual, logo, templates, ZIP, presets, viewport and offline checks passed`);
  } finally {
    await browser.close();
  }
}
main().catch(e=>{console.error(e);process.exitCode=1});
