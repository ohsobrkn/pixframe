(() => {
  "use strict";
  const urls = window.frameImages;
  // Preferred order for the bundled marks. Extra files need no entry here.
  const library = {
    Kodak: ["yellow", "red", "black", "print", "k2016", "film", "redType", "shotColor", "shotBlack", "shotWhite"],
    Fujifilm: ["original", "black", "fuji1934"],
    Minolta: ["wordmark", "lowercase", "blue1981"],
    Harman: [], LUCKY: [], Pentax: ["black", "original"],
    Canon: ["original", "mono"], Nikon: ["original", "mono"], Sony: ["original"],
    Leica: ["original", "mono"], Olympus: ["original", "mono"], Ricoh: ["original", "mono"],
    Hasselblad: ["original"], Sigma: ["original"], Lumix: ["original"], DJI: ["original"],
    GoPro: ["original"], Apple: ["original"], Huawei: ["original"], Samsung: ["original"],
    Xiaomi: ["original"], OPPO: ["original"], Vivo: ["original"],
  };
  const hidden = new Set(window.hiddenLogos);
  for (const key of Object.keys(urls)) {
    if (["kyoto","japan","kodak","Fujifilm.auto","Hasselblad.auto","Sony.auto"].includes(key)) continue;
    const [brand, name = "original"] = key.split(".");
    const variant = name === "auto" ? "mono" : name;
    const variants = library[brand] ??= [];
    if (!variants.includes(variant)) variants.push(variant);
  }
  const labels = {
    yellow:"黄底红标", red:"红色透明", black:"黑色字标", original:"原色", mono:"简版", print:"片边字标",
    wordmark:"大写字标", lowercase:"小写字标", blue1981:"1981 蓝色图标", fuji1934:"1934–1960 富士山",
    k2016:"2016 黄底红标", film:"Kodak Film", redType:"红色字标",
    shotColor:"Shot on Kodak Film 彩色", shotBlack:"Shot on Kodak Film 黑白", shotWhite:"Shot on Kodak Film 白色（深底用）"
  };
  const images = new Map();
  const logoStyles = new WeakMap();
  function visibleBounds(img) {
    // Measure alpha once, on a bounded canvas even for high-resolution uploads.
    const canvas=document.createElement("canvas");
    const vector=img.src.startsWith("data:"+"image/svg+xml");
    const scale=Math.min(vector ? Infinity : 1,1024/Math.max(img.naturalWidth,img.naturalHeight));
    const w=canvas.width=Math.max(1,Math.round(img.naturalWidth*scale));
    const h=canvas.height=Math.max(1,Math.round(img.naturalHeight*scale));
    const ctx=canvas.getContext("2d",{willReadFrequently:true});
    ctx.drawImage(img,0,0,w,h);
    const {data}=ctx.getImageData(0,0,w,h);
    let left=w,top=h,right=-1,bottom=-1;
    for (let y=0;y<h;y++) for (let x=0;x<w;x++) {
      // Ignore almost transparent specks left outside a scanned logo.
      if (data[(y*w+x)*4+3]<8) continue;
      left=Math.min(left,x); right=Math.max(right,x);
      top=Math.min(top,y); bottom=Math.max(bottom,y);
    }
    if (right<0) return [0,0,img.naturalWidth,img.naturalHeight];
    const dx=img.naturalWidth/w, dy=img.naturalHeight/h;
    return [left*dx,top*dy,(right-left+1)*dx,(bottom-top+1)*dy];
  }
  function logoStyle(img) {
    const style=logoStyles.get(img) || {};
    if (!style.bounds) {
      style.bounds=visibleBounds(img);
      logoStyles.set(img,style);
    }
    return style;
  }
  function image(url) {
    return new Promise((resolve, reject) => {
      const img = new Image();
      img.onload = () => resolve(img);
      img.onerror = () => reject(new Error("图片无法解码"));
      img.src = url;
    });
  }
  async function activate(photo) {
    if (!photo.img?.naturalWidth) photo.img=await image(photo.url);
    photo.width ||= photo.img.naturalWidth;
    photo.height ||= photo.img.naturalHeight;
    return photo;
  }
  function releaseImage(photo) {
    if (!photo?.img) return;
    photo.img.onload=null;
    photo.img.onerror=null;
    photo.img.removeAttribute("src");
    photo.img=null;
  }
  function thumbnail(photo) {
    if (photo.thumbnail || !photo.img?.naturalWidth) return photo.thumbnail;
    const canvas=document.createElement("canvas");
    canvas.width=144;
    canvas.height=96;
    const scale=Math.min(canvas.width/photo.img.naturalWidth,canvas.height/photo.img.naturalHeight);
    const width=photo.img.naturalWidth*scale, height=photo.img.naturalHeight*scale;
    canvas.getContext("2d").drawImage(photo.img,(canvas.width-width)/2,(canvas.height-height)/2,width,height);
    photo.thumbnail=canvas.toDataURL("image/webp",.68);
    canvas.width=canvas.height=1;
    return photo.thumbnail;
  }
  function brandName(make, model = "") {
    const raw = `${make || ""} ${model || ""}`.trim();
    if (/pentax/i.test(raw)) return "Pentax";
    if (/panasonic|lumix/i.test(raw)) return "Lumix";
    if (/om digital|om system|olympus/i.test(raw)) return "Olympus";
    if (/fujifilm|fuji photo/i.test(raw)) return "Fujifilm";
    if (/apple|iphone/i.test(raw)) return "Apple";
    return Object.keys(library).find(name => raw.toLowerCase().includes(name.toLowerCase())) || "";
  }
  function logoUrl(brand, variant) {
    const supplied=urls[`${brand}.${variant}`];
    if (supplied) return supplied;
    if (brand === "Kodak" && variant === "print") {
      const d = window.FilmEdgeArt.mark["\ue66a"][1];
      const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="2170" height="400" viewBox="0 -350 2170 400"><path fill-rule="evenodd" d="${d}"/></svg>`;
      return "data:" + "image/svg+xml," + encodeURIComponent(svg);
    }
    if (brand === "Fujifilm" && variant === "black") {
      if (!urls["Fujifilm.auto"]?.startsWith("data:"+"image/svg+xml;")) return;
      const source = atob(urls["Fujifilm.auto"].split(",")[1]).replace(/#ed1a3a/gi,"#000000");
      return "data:" + "image/svg+xml;base64," + btoa(source);
    }
    if (brand === "Kodak" && ["yellow","red","black"].includes(variant) || brand === "Pentax" && variant === "black") {
      const src = brand === "Kodak" ? urls.kodak : urls.Pentax;
      if (!src?.startsWith("data:image/svg+xml;")) return;
      const svg = new DOMParser().parseFromString(atob(src.split(",")[1]).replace(/^\xEF\xBB\xBF/, ""), "image/svg+xml").documentElement;
      if (brand === "Kodak") {
        svg.setAttribute("viewBox", variant === "yellow" ? "-3.8 -2.3 31.6 28.6" : "0 1.5 24 21");
        svg.setAttribute("width", "664");
        svg.setAttribute("height", variant === "yellow" ? "601" : "581");
        svg.setAttribute("fill", variant === "black" ? "#000000" : "#e50013");
        if (variant === "yellow") {
          const rect = svg.ownerDocument.createElementNS(svg.namespaceURI, "rect");
          for (const [k,v] of Object.entries({x:-4,y:-3,width:33,height:30,fill:"#ffb700"})) rect.setAttribute(k,v);
          svg.prepend(rect);
        }
      } else {
        for (const path of svg.querySelectorAll("path")) path.setAttribute("fill","#000000");
      }
      return `data:image/svg+xml;charset=utf-8,${encodeURIComponent(new XMLSerializer().serializeToString(svg))}`;
    }
    if (variant === "original") return urls[brand];
    if (variant === "mono") return urls[`${brand}.auto`];
  }
  const logos = Object.create(null);
  async function init() {
    await Promise.all(Object.entries(library).map(async ([brand, variants]) => {
      const items = variants.map(variant => ({
        id: `${brand}:${variant.replace(/^seeklogo-/,"")}`,
        name: labels[variant] || variant.replace(/^seeklogo-/,"Seeklogo "),
        url: logoUrl(brand, variant), variant
      })).filter(item => item.url && !hidden.has(item.id));
      if (!items.length) return;
      logos[brand] = items;
      await Promise.all(items.map(async item => {
        let img;
        try { img=await image(item.url) }
        catch {
          console.warn(`标志无法解码，已跳过：${item.id}`);
          return;
        }
        const {variant}=item;
        const tint=variant==="fuji1934" || (img.naturalWidth>img.naturalHeight*2 &&
          !["film","shotBlack","shotColor","shotWhite","redType","blue1981"].includes(variant));
        logoStyles.set(img,{tint});
        // These previews need trimming, but replacements may have different padding.
        if (item.id==="Kodak:redType" || item.id==="Minolta:blue1981") {
          const [x,y,w,h]=logoStyle(img).bounds;
          const view=document.createElement("canvas");
          const scale=384/Math.max(w,h);
          view.width=Math.max(1,Math.round(w*scale));
          view.height=Math.max(1,Math.round(h*scale));
          view.getContext("2d").drawImage(img,x,y,w,h,0,0,view.width,view.height);
          item.url=view.toDataURL();
        }
        images.set(item.id,img);
      }));
      logos[brand]=items.filter(item=>images.has(item.id));
      if (!logos[brand].length) delete logos[brand];
    }));
  }
  const number = v => Number.isFinite(v) && v > 0 ? +v.toFixed(2) : "";
  function metadata(tags = {}) {
    const trim = key => typeof tags[key] === "string" ? tags[key].replace(/\0/g, "").trim() : "";
    const make = trim("Make"), model = trim("Model");
    const brand = brandName(make, model);
    const speed = tags.ExposureTime;
    const focal = number(tags.FocalLength), aperture = number(tags.FNumber);
    return {
      brand, make, model: brand && model.toLowerCase().startsWith(`${brand.toLowerCase()} `)
        ? model.slice(brand.length + 1).trim() : model,
      lens: trim("LensModel"),
      focal: focal ? `${focal}MM` : "", aperture: aperture ? `F${aperture}` : "",
      shutter: Number.isFinite(speed) && speed > 0 ? (speed < 0.5 ? `1/${Math.round(1/speed)}s` : `${number(speed)}s`) : "",
      iso: number(tags.ISO) ? `ISO ${tags.ISO}` : "",
      time: tags.DateTimeOriginal instanceof Date && Number.isFinite(tags.DateTimeOriginal.valueOf())
        ? tags.DateTimeOriginal.toTimeString().slice(0,8) : "",
      date: tags.DateTimeOriginal instanceof Date && Number.isFinite(tags.DateTimeOriginal.valueOf())
        ? [tags.DateTimeOriginal.getFullYear(), tags.DateTimeOriginal.getMonth()+1, tags.DateTimeOriginal.getDate()].map(n=>String(n).padStart(2,"0")).join(".") : ""
    };
  }
  const fields = ["Make","Model","LensModel","FNumber","FocalLength","ExposureTime","ISO","DateTimeOriginal"];
  async function open(file, demo = "") {
    const url = demo ? urls[demo] : URL.createObjectURL(file);
    try {
      const img = await image(url);
      let meta, issue = "";
      if (demo) {
        meta = {...metadata(), brand:"Pentax", model:"PC35AF-M", focal:"35MM", aperture:"F2.8"};
      } else {
        try {
          meta = metadata(await exifr.parse(file, fields));
        } catch {
          meta = metadata();
          issue = "EXIF 无法解析";
        }
      }
      return {
        img, url, source:demo ? null : file, mediaId:"", demo, name: demo ? (demo === "kyoto" ? "京都街景.jpg" : "暮色山城.jpg") : file.name,
        width:img.naturalWidth,height:img.naturalHeight,
        exif: meta, manual: {...meta}, mode: demo || !Object.values(meta).some(Boolean) ? "manual" : "auto",
        variant: "", custom: "", turns: 0, issue,
      };
    } catch (e) {
      if (!demo) URL.revokeObjectURL(url);
      throw e;
    }
  }
  function restore(file,record) {
    const url=record.demo ? urls[record.demo] : URL.createObjectURL(file);
    return {...record,img:null,url,source:record.demo ? null : file};
  }
  function release(photo) {
    releaseImage(photo);
    if (!photo.demo) URL.revokeObjectURL(photo.url);
  }
  function fileData(file) {
    return new Promise((resolve,reject) => {
      const reader = new FileReader();
      reader.onload = () => resolve(reader.result);
      reader.onerror = () => reject(reader.error);
      reader.readAsDataURL(file);
    });
  }
  function resolveLogo(brand, variant, custom) {
    if (custom) return images.get(custom);
    const options = logos[brand];
    if (!options?.length) return null;
    return images.get((options.find(v => v.id === variant) || options[0]).id);
  }
  async function register(url) {
    if (!/^data:image\/(?:png|jpeg|webp|svg\+xml);base64,/i.test(url)) throw Error("图片格式不支持");
    if (!images.has(url)) images.set(url, await image(url));
    return images.get(url);
  }
  window.Photos = {open, restore, activate, releaseImage, thumbnail, release, init, fileData, register, resolveLogo, logos, metadata, brandName, logoStyle};
})();
