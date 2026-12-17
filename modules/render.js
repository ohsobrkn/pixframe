(() => {
  "use strict";
  const templates = {
    archive:"胶片档案", strip:"裸片", instant:"拍立得", exif:"参数栏", palette:"取色卡", plain:"留白"
  };
  const ratios = {reference:4096/6000, square:1, "3:4":3/4, "4:3":4/3, "2:3":2/3, "3:2":3/2,
    "9:16":9/16, "16:9":16/9, "4:5":4/5, "1:1.9":1/1.9};
  const defaults = () => ({
    template:"archive", ratio:"square", margin:100, paper:"#ffffff", background:"color", blur:36,
    tint:"#bed2dd", customBg:"", shadow:0, radius:0, padding:0, line:0, lineColor:"#161616",
    stock:"sim-5207", format:"135", direction:"auto", crop:"full", edges:true, holes:true, arrow:"auto",
    tuning:{}, increment:false, title:"", filmBrand:"auto", filmVariant:"", filmCustom:"",
    showStock:true, showFilmLogo:true, showModel:true, showCameraLogo:true, showFocal:true, showAperture:true,
    showShutter:false, showISO:false, showLensName:false, showDate:false,
    topLogoSize:100, topTextSize:100, bottomLogoSize:100, bottomTextSize:100,
    caption:"", font:"Mont",
    topY:0, bottomY:0, ink:"auto"
  });
  const filmMode = s => s.template === "archive" || s.template === "strip";
  const activeMeta = p => p.mode === "auto" ? p.exif : p.manual;
  const joinInfo = (parts, separator = " | ") => parts.map(part => part && part.trim()).filter(Boolean).join(separator);
  function info(photo, s) {
    const m = activeMeta(photo), item = Film.stock(s.stock);
    const brand = s.filmBrand === "auto" ? Film.filmBrand(item) : s.filmBrand;
    const header = s.showStock ? (s.title.trim() || Film.caption(item)) : "";
    const filmLogo = s.showFilmLogo && Photos.resolveLogo(brand,s.filmVariant,s.filmCustom);
    const camLogo = s.showCameraLogo && Photos.resolveLogo(m.brand,photo.variant,photo.custom);
    const camName = joinInfo([s.showCameraLogo && !camLogo && (m.brand || m.make), s.showModel && m.model], " ");
    const showFocal = s.showFocal ?? s.showLens ?? true;
    const showAperture = s.showAperture ?? s.showLens ?? true;
    const showShutter = s.showShutter ?? s.showExposure ?? false;
    const showISO = s.showISO ?? s.showExposure ?? false;
    const params = joinInfo([showFocal && m.focal, showAperture && m.aperture,
      showShutter && m.shutter, showISO && m.iso], " ");
    const specs = joinInfo([s.showLensName && m.lens, params]);
    return {header, filmLogo, filmName: s.showFilmLogo && !filmLogo ? brand : "", camLogo, camName, specs,
      details:joinInfo([camName,specs,s.showDate && m.date])};
  }
  function archiveRows(text,s) {
    const film=s.topLogoSize/100, camera=s.bottomLogoSize/100;
    const scale=textScale(s.template);
    const a=scale*s.topTextSize/100, b=scale*s.bottomTextSize/100;
    const stock=measureLogo(text.filmLogo,film), body=measureLogo(text.camLogo,camera);
    const stockH=stock?.h || (text.filmName ? 114*film : 0);
    const headerH=text.header ? 79*a : 0;
    const afterStock=stockH && headerH ? 36*a : 0;
    const bodyH=body?.h || 0;
    const detailsH=text.details ? 79*b : 0, captionH=s.caption ? 66*b : 0;
    const afterLogo=body && (detailsH || captionH) ? 28*b : 0;
    const afterDetails=detailsH && captionH ? 24*b : 0;
    return {stock,body,stockH,headerH,afterStock,bodyH,detailsH,captionH,afterLogo,afterDetails,
      topH:stockH+afterStock+headerH, bottomH:bodyH+afterLogo+detailsH+afterDetails+captionH};
  }
  function layout(photo, s) {
    const g = Film.geometry(photo,s), text = info(photo,s);
    const film = filmMode(s), archive = s.template === "archive";
    const unit = 4096;
    const ratio = s.ratio === "source" ? g.width / g.height : ratios[s.ratio];
    // Keep space for the image when a panoramic paper ratio is selected.
    const base = ratio ? Math.min(1,1/ratio) : 1;
    const margin = (film ? 64 : 80) * base;
    const border = (s.padding + s.line) * base;
    const rows = archive ? archiveRows(text,s) : null;
    const topScale = archive ? Math.max(rows.stockH ? s.topLogoSize : 0, rows.headerH ? s.topTextSize : 0)/100 : 0;
    const bottomScale = archive ? Math.max(rows.bodyH ? s.bottomLogoSize : 0, text.details || s.caption ? s.bottomTextSize : 0)/100 : 0;
    const footer = (({instant:360,exif:320,palette:430})[s.template] || 0) * base;
    const top = archive
      ? Math.max((rows.topH+54*topScale)*base,230*topScale*base,margin)
      : margin;
    const bottom = archive
      ? Math.max((rows.bottomH+54*bottomScale)*base,230*bottomScale*base,margin+footer)
      : margin+footer;
    const tightTop = archive ? (rows.topH + 40*topScale)*base : 0;
    const tightBottom = archive ? (rows.bottomH + 40*bottomScale)*base : footer;
    const sourceW = film ? g.w : g.width, sourceH = film ? g.h : g.height;
    const aspect = sourceW/sourceH;
    const widthFactor = archive && ratio ? Math.min(1,aspect) : 1;
    const paperH = ratio ? unit/ratio : Infinity;
    // Fit the 0% and 100% frames before interpolating so a height limit never freezes the slider.
    const standardW = Math.min((unit-2*(border+margin))*widthFactor, (paperH-2*border-top-bottom)*aspect);
    const centered = archive && (paperH-standardW/aspect)/2 >= Math.max(top,bottom)+border;
    const offset = centered ? 0 : (top-bottom)/2;
    const tightH = paperH - 2*(border + Math.max(tightTop-offset,tightBottom+offset));
    const tightW = Math.min((unit-2*border)*widthFactor,tightH*aspect);
    const interpolate = (tight,standard) => standard + (standard-tight)*(s.margin/100-1);
    const w = interpolate(tightW,standardW), h = w/aspect;
    const insetTop = interpolate(tightTop,top), insetBottom = interpolate(tightBottom,bottom);
    const height = ratio ? paperH : h + 2*border + insetTop + insetBottom;
    const cx = unit/2;
    const cy = ratio ? height/2 + offset : insetTop + border + h/2;
    const factor = film ? w / g.w : 1;
    const pw = film ? factor * (g.vertical ? g.slotH : g.slotW) : w;
    const ph = film ? factor * (g.vertical ? g.slotW : g.slotH) : h;
    return {unit,height,w,h,pw,ph,cx,cy,g,text,factor,film,archive,base,border,rows,topScale,bottomScale};
  }
  function dimensions(photo,s,edge) {
    const l = layout(photo,s);
    const scale = edge ? edge / Math.max(l.unit,l.height) : Math.min(l.g.width/l.pw,l.g.height/l.ph);
    return [Math.max(1,Math.round(l.unit*scale)), Math.max(1,Math.round(l.height*scale))];
  }
  function picture(c, photo, w, h) {
    c.save();
    c.rotate(photo.turns * Math.PI/2);
    if (photo.turns % 2) [w,h] = [h,w];
    const img = photo.img, r = Math.max(w/img.naturalWidth, h/img.naturalHeight);
    const dw = img.naturalWidth*r, dh = img.naturalHeight*r;
    c.drawImage(img,-dw/2,-dh/2,dw,dh);
    c.restore();
  }
  const paletteCache = new WeakMap();
  function palette(photo) {
    if (paletteCache.has(photo)) return paletteCache.get(photo);
    const c = document.createElement("canvas").getContext("2d",{willReadFrequently:true});
    c.drawImage(photo.img,0,0,72,72);
    const data = c.getImageData(0,0,72,72).data;
    const colors = [];
    for(let i=0; i<data.length; i+=4) colors.push([data[i],data[i+1],data[i+2]]);
    const luma = ([r,g,b])=>r*.299+g*.587+b*.114;
    colors.sort((a,b)=>luma(a)-luma(b));
    const result = [0.06,.22,.4,.6,.78,.94].map(t=>`rgb(${colors[Math.floor(t*colors.length)].join(",")})`);
    paletteCache.set(photo,result);
    return result;
  }
  function background(c,photo,s,l) {
    c.save();
    const w = l.unit, h = l.height;
    c.fillStyle = s.paper;
    if (s.background === "gradient") {
      const grad = c.createLinearGradient(0,0,w,h);
      grad.addColorStop(0,s.paper);
      grad.addColorStop(1,s.tint);
      c.fillStyle=grad;
    }
    if (s.background !== "transparent") c.fillRect(0,0,w,h);
    if (s.background === "image" && s.customBg) {
      const img = Photos.resolveLogo("","",s.customBg);
      if (img) {
        c.translate(w/2,h/2);
        picture(c,{img,turns:0},w,h);
      }
    }
    if (s.background === "blur") {
      const tile = document.createElement("canvas");
      const scale = 768 / Math.max(w,h);
      tile.width = Math.max(1,Math.round(w*scale));
      tile.height = Math.max(1,Math.round(h*scale));
      const b = tile.getContext("2d");
      b.translate(tile.width/2,tile.height/2);
      b.filter = `blur(${s.blur*.45}px)`;
      picture(b,photo,tile.width+s.blur*3,tile.height+s.blur*3);
      c.drawImage(tile,0,0,w,h);
      c.fillStyle = "rgba(0,0,0,.35)";
      c.fillRect(0,0,w,h);
    }
    c.restore();
  }
  function line(c, value, x, y, size, tracking, maxW, ink, font="Mont") {
    if (!value) return;
    c.save();
    c.fillStyle = ink;
    const fallback = font==="Matisse" ? '"Yu Mincho", "Songti SC", SimSun, serif' : '"Microsoft YaHei", sans-serif';
    c.font = `600 ${size}px "${font}", ${fallback}`;
    c.textBaseline = "alphabetic";
    c.textAlign = "left";
    const chars = Array.from(value);
    const metrics = c.measureText(value);
    const widths = chars.map(ch=>c.measureText(ch).width);
    const width = widths.reduce((a,b)=>a+b,0) + tracking * (chars.length-1);
    const scale = Math.min(1,maxW/Math.max(width,1));
    c.translate(x,y);
    c.scale(scale,scale);
    let left = -width/2;
    const base = (metrics.actualBoundingBoxAscent - metrics.actualBoundingBoxDescent)/2;
    chars.forEach((ch,i)=>{c.fillText(ch,left,base);left+=widths[i]+tracking});
    c.restore();
  }
  // Old Kodak red wordmark at 80%: 120 high with a 1387:355 visible aspect.
  const logoArea = 120 * 120 * 1387 / 355;
  const textScale = template => template==="archive" ? .78 :
    ["instant","exif","palette"].includes(template) ? .9 : .6;
  function measureLogo(img,scale,bar=false,maxHeight=280*scale) {
    if (!img) return null;
    const {bounds,tint}=Photos.logoStyle(img);
    const [,,sw,sh]=bounds;
    // Equal visible bounding areas, limited only by the space around the mark.
    const r=Math.min(scale*Math.sqrt(logoArea/(sw*sh)), (bar?1000:3400)/sw, maxHeight/sh);
    return {img,bounds,tint,w:sw*r,h:sh*r};
  }
  function logo(c,mark,x,y,white) {
    const {img,bounds,tint,w,h}=mark;
    c.save();
    if (white && tint) c.filter = "brightness(0) invert(1)";
    // A source rectangle can crop viewBox-only SVGs in Chromium. Map the whole
    // image to its measured bounds and clip any padding in destination space.
    const [sx,sy,sw,sh]=bounds;
    c.beginPath();
    c.rect(x-w/2,y-h/2,w,h);
    c.clip();
    c.drawImage(img,x-w/2-sx*w/sw,y-h/2-sy*h/sh,img.naturalWidth*w/sw,img.naturalHeight*h/sh);
    c.restore();
  }
  function labels(c,s,l) {
    const {text:t,unit:w,height:h,cy,border,base} = l;
    const rgb = [1,3,5].map(i=>parseInt(s.paper.slice(i,i+2),16));
    const white = s.ink === "white" || (s.ink === "auto" && (s.background === "blur" ||
      s.background !== "transparent" && rgb[0]*.299 + rgb[1]*.587 + rgb[2]*.114 < 127));
    const ink = white ? "#fff" : "#000", sub = white ? "#eeeeee" : "#797979";
    const top = (cy-l.h/2-border)/base, bottom = (cy+l.h/2+border)/base;
    const center = w/2;
    c.translate(center,0);
    c.scale(base,base);
    c.translate(-center,0);
    const scale=textScale(s.template);
    const a=scale*s.topTextSize/100, b=scale*s.bottomTextSize/100;
    if (l.archive) {
      const {stock,body,stockH,headerH,afterStock,bodyH,detailsH,captionH,afterLogo,afterDetails,topH,bottomH}=l.rows;
      const ty = top/2 + ((top-topH)/2 - 12*l.topScale)*s.topY/100;
      const by = (h/base+bottom)/2 + ((h/base-bottom-bottomH)/2 - 12*l.bottomScale)*s.bottomY/100;
      const filmY=ty-(headerH+afterStock)/2;
      if (stock) logo(c,stock,center,filmY,white);
      else line(c,t.filmName,center,filmY,stockH,4*s.topLogoSize/100,3400,ink);
      line(c,t.header,center-7*a,ty+(stockH+afterStock)/2,headerH,16*a,3550,ink,s.font);
      const start=by-bottomH/2;
      if (body) logo(c,body,center,start+bodyH/2,white);
      const textY=start+bodyH+afterLogo;
      line(c,t.details,center-3*b,textY+detailsH/2,79*b,7.5*b,3550,sub,s.font);
      line(c,s.caption,center,textY+detailsH+afterDetails+captionH/2,66*b,3*b,3500,sub,s.font);
    } else if (s.template === "instant") {
      line(c,s.caption || t.camName || t.header,center,bottom+134,124*b,6*b,3460,ink,s.font);
      line(c,t.specs,center,bottom+258,68*b,5*b,3360,sub,s.font);
    } else if (s.template === "palette") {
      const colors = palette(l.photo);
      if (t.camLogo) logo(c,measureLogo(t.camLogo,s.bottomLogoSize/100,false,108*s.bottomLogoSize/100),center,bottom+70,white);
      colors.forEach((color,i)=>{
        c.fillStyle=color;
        c.fillRect(center-1110+i*375,bottom+186,345,118);
      });
      line(c,s.caption||t.details,center,bottom+374,67*b,3*b,3500,ink,s.font);
    } else if (s.template === "exif") {
      const x = t.camLogo?2480:center;
      if (t.camLogo) {
        logo(c,measureLogo(t.camLogo,s.bottomLogoSize/100,true),720,bottom+152,white);
        c.fillStyle = sub;
        c.fillRect(1260,bottom+70,4,166);
      }
      line(c,t.camName || s.caption,x,bottom+104,106*b,3*b,2240,ink,s.font);
      line(c,joinInfo([t.specs,s.showDate && activeMeta(l.photo).date]),x,bottom+222,74*b,2*b,2220,sub,s.font);
    }
  }
  function render(canvas,photo,s,index=0,edge=2000,tile=null) {
    const l = layout(photo,s);
    const [width,height] = dimensions(photo,s,edge);
    canvas.width=tile ? tile.width : width;
    canvas.height=tile ? tile.height : height;
    const c = canvas.getContext("2d",{willReadFrequently:!!tile});
    if (!c || c.isContextLost?.()) throw Error("浏览器无法分配绘图内存，请关闭其他页面后重试");
    // The tile is a viewport, not a smaller layout. Offsets are in output pixels.
    if (tile) c.translate(-tile.x,-tile.y);
    c.scale(width/l.unit,height/l.height);
    c.imageSmoothingQuality="high";
    background(c,photo,s,l);
    c.save();
    c.translate(l.cx,l.cy);
    const radius = l.film ? 26*l.factor : Math.min(s.radius,l.pw/2,l.ph/2);
    const frame = (extra, color) => {
      c.fillStyle=color;
      c.beginPath();
      c.roundRect(-l.w/2-extra,-l.h/2-extra,l.w+extra*2,l.h+extra*2,l.film?0:radius+extra);
      c.fill();
    };
    if (l.border || s.shadow) {
      c.save();
      c.shadowColor="rgba(0,0,0,.48)";
      c.shadowBlur=s.shadow*width/2048;
      c.shadowOffsetY=s.shadow*width/4096;
      frame(l.border, s.line ? s.lineColor : "#fff");
      c.restore();
      if (s.padding) frame(s.padding*l.base,"#fff");
    }
    if (l.film) {
      c.save();
      c.scale(l.factor,l.factor);
      Film.strip(c,l.g,s,index);
      c.restore();
    }
    c.beginPath();
    c.roundRect(-l.pw/2,-l.ph/2,l.pw,l.ph,radius);
    c.clip();
    picture(c,photo,l.pw,l.ph);
    c.restore();
    labels(c,s,{...l,photo});
    return l;
  }
  window.Frame = {templates,ratios,defaults,filmMode,activeMeta,layout,dimensions,render};
})();
