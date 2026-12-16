(() => {
  "use strict";
  const $ = selector => document.querySelector(selector);
  const all = selector => Array.from(document.querySelectorAll(selector));
  const stage = $("#stage"), canvas = $("#canvas"), dialog = $("#exportDialog");
  const photos = [];
  let {style:settings,film:emptyFilm} = splitSettings(Frame.defaults());
  let index = 0, zoom = 100, pan = {x:0,y:0};
  let importing = false, exporting = false, pending = 0, toastTimer, graphicTarget;
  const current = () => photos[index];
  // The editor shares the style, but the renderer and existing presets use flat settings.
  function splitSettings({format,stock,direction,title,filmBrand,filmVariant,filmCustom,...style}) {
    return {style,film:{format,stock,direction,title,filmBrand,filmVariant,filmCustom}};
  }
  const filmOf = (photo=current()) => photo?.film ?? emptyFilm;
  const settingsFor = (photo=current()) => ({...settings,...filmOf(photo)});
  function applySettings(next,photo=current()) {
    const {style,film}=splitSettings(next);
    settings=style;
    Object.assign(filmOf(photo),film);
  }
  function appendPhotos(added) {
    for (const photo of added) {
      photo.film={...emptyFilm};
      photos.push(photo);
    }
  }
  const pad = (n,digits=2) => String(n).padStart(digits,"0");
  const show = (selector,on) => $(selector).hidden = !on;
  function node(tag, props = {}, ...children) {
    const el = Object.assign(document.createElement(tag),props);
    el.append(...children);
    return el;
  }
  function icon(name) {
    const ns = "http://www.w3.org/2000/svg";
    const svg = document.createElementNS(ns,"svg");
    for (const [key,value] of Object.entries({viewBox:"0 0 24 24",width:18,height:18,fill:"none",stroke:"currentColor",
      "stroke-width":1.8,"stroke-linecap":"round","stroke-linejoin":"round","aria-hidden":"true"})) svg.setAttribute(key,value);
    for (const [tag,attrs] of frameIcons[name]) {
      const part = document.createElementNS(ns,tag);
      for (const [key,value] of Object.entries(attrs)) part.setAttribute(key,value);
      svg.append(part);
    }
    return svg;
  }
  function button(title, child, onclick, className="icon") {
    const el = node("button",{type:"button",title,onclick,className},child);
    el.setAttribute("aria-label",title);
    return el;
  }
  function pressed(el, active) {
    el.setAttribute("aria-pressed",String(Boolean(active)));
  }
  function toast(msg) {
    clearTimeout(toastTimer);
    const el = $("#toast");
    (dialog.open ? dialog : document.body).append(el);
    el.textContent = msg;
    el.hidden = false;
    toastTimer = setTimeout(()=>el.hidden=true,3300);
  }
  function load(key,fallback) {
    try {return JSON.parse(localStorage.getItem("pixframe-v2-"+key)) ?? fallback}
    catch {return fallback}
  }
  function store(key,value) {
    try {
      localStorage.setItem("pixframe-v2-"+key,JSON.stringify(value));
      return true;
    } catch {
      toast("本地存储空间不足或不可用，未能保存");
      return false;
    }
  }
  function theme(light) {
    document.documentElement.dataset.theme = light ? "light" : "dark";
    $("#theme").replaceChildren(icon(light?"Moon":"Sun"));
    $("#theme").title = light ? "切换到暗房" : "切换到浅色";
  }
  function fit() {
    if (!current()) return;
    const w = stage.clientWidth, h = stage.clientHeight;
    const inset = w<540 ? 24 : 48;
    const k = Math.max(.001,Math.min((w-inset)/canvas.width,(h-inset)/canvas.height))*zoom/100;
    const dw = canvas.width*k, dh = canvas.height*k;
    function limit(v,max) {return Math.sign(v) * Math.min(Math.abs(v),Math.max(0,max))}
    pan.x=limit(pan.x,(dw-w+inset)/2);
    pan.y=limit(pan.y,(dh-h+inset)/2);
    canvas.style.width=`${dw}px`;
    canvas.style.height=`${dh}px`;
    canvas.style.transform=`translate(${pan.x}px,${pan.y}px)`;
    stage.classList.toggle("magnified",zoom>100);
    $("#zoom").value=zoom;
    $("#fit").textContent=zoom+"%";
    $("#zoomOut").disabled=zoom<=50;
    $("#zoomIn").disabled=zoom>=500;
  }
  function magnify(value) {
    zoom = Math.min(500,Math.max(50,value));
    if (zoom<=100) pan={x:0,y:0};
    fit();
  }
  function draw() {
    cancelAnimationFrame(pending);
    pending=requestAnimationFrame(()=>{
      if (!current()) return;
      try {
        const s=settingsFor();
        Frame.render(canvas,current(),s,index,Math.min(3200,Math.max(1600,stage.clientHeight*2)));
        const [w,h]=Frame.dimensions(current(),s,Number($("#size").value));
        $("#dimensions").textContent=`${w} × ${h} px`;
        stage.classList.toggle("transparent",settings.background==="transparent");
        canvas.hidden=false;
        fit();
      } catch (e) {canvas.hidden=true;toast(e.message);console.error(e)}
    });
  }
  function selectPhoto(i) {
    index=Math.max(0,Math.min(photos.length-1,i));
    const photo=current();
    $("#name").textContent=photo?.name || "未导入照片";
    $("#name").title=photo?.name || "";
    $("#previewType").textContent=photo?.demo ? "PREVIEW  /  示例" : "PREVIEW";
    $("#count").textContent=photo?`${pad(index+1)} / ${pad(photos.length)}`:"00 / 00";
    $("#prev").disabled=!index;
    $("#next").disabled=index>=photos.length-1;
    for (const id of ["remove","rotate","export","focus","fit","zoom","zoomIn","zoomOut"]) $("#"+id).disabled=!photo;
    show("#empty",!photo);
    show("#dimensions",photo);
    canvas.hidden=!photo;
    const thumbs=photos.map((p,n)=>{
      const img=node("img",{src:p.url,alt:"",draggable:false});
      img.style.transform=`rotate(${p.turns*90}deg)`;
      const el=button(p.name,img,()=>selectPhoto(n),"thumb");
      pressed(el,n===index);
      return el;
    });
    $("#thumbs").replaceChildren(...thumbs);
    thumbs[index]?.scrollIntoView({block:"nearest",inline:"nearest"});
    zoom=100;
    pan={x:0,y:0};
    refresh();
  }
  async function addFiles(list) {
    if (importing || dialog.open || !list.length) return;
    importing=true;
    const files=Array.from(list);
    const added=[];
    const pick=$(".add");
    pick.disabled=true;
    for (const [i,file] of files.entries()) {
      pick.textContent=`导入中 ${i+1} / ${files.length}`;
      try {added.push(await Photos.open(file))}
      catch (e) {console.warn(file.name,e.message)}
    }
    pick.replaceChildren(icon("ImagePlus"),"导入照片");
    pick.disabled=false;
    importing=false;
    if (added.length) {
      if (photos[0]?.demo) photos.length=0;
      const start=photos.length;
      appendPhotos(added);
      selectPhoto(start);
      if (current().mode==="manual" && !current().demo) $("#stepBottom").open=true;
    }
    if (added.length<files.length) toast(`${files.length-added.length} 张照片无法读取`);
  }
  function templateSettings(id,s) {
    return {...s,template:id,margin:id==="strip"?0:100,padding:0,line:0,radius:0,shadow:0};
  }
  function styles(photo) {
    const buttons=Object.entries(Frame.templates).map(([id,label])=>{
      const thumb=node("canvas");
      const el=button(label,node("span",{className:"sample"},thumb),()=>{
        if (settings.template===id) return;
        settings=templateSettings(id,settings);
        magnify(100);
        refresh();
      },"template");
      el.dataset.template=id;
      el.append(label);
      Frame.render(thumb,photo,templateSettings(id,Frame.defaults()),0,240);
      return el;
    });
    $("#templates").replaceChildren(...buttons);
  }
  function sliders(container,items) {
    for (const [key,name,min,max,unit] of items) {
      const input=node("input",{type:"range",min,max});
      input.dataset.key=key;
      input.setAttribute("aria-label",name);
      const output=node("output",{className:"mono"});
      output.dataset.unit=unit || "";
      $(container).append(node("label",{},node("span",{className:"flex justify-between"},name,output),input));
    }
  }
  function tuningFields() {
    const s=settingsFor();
    const item=Film.resolve(s);
    const fields=FilmEdges.customFields(item,s.format==="120");
    const group=$("#tuning");
    group.replaceChildren();
    if (!fields.length) group.append(node("span",{className:"note wide"},"此型号使用通用 120 边字"));
    for (const f of fields) {
      const el=node("input",{type:f.type});
      const isCheck=f.type==="checkbox";
      const digits={rollNumber:6,keykodeStart:4,emulsion:3}[f.key];
      const format=()=> {
        const value=Film.resolve(s).simulation[f.key];
        if (isCheck) el.checked=value;
        else el.value=digits?pad(value,digits):value;
      };
      if (digits) {el.type="text";el.inputMode="numeric";el.maxLength=digits}
      else if (f.type==="number") {el.min=f.min;el.max=f.max}
      else if (f.maxLength) el.maxLength=f.maxLength;
      el.dataset.tune=f.key;
      format();
      el.oninput=()=>{
        if (f.type==="number" && !/^\d+$/.test(el.value)) return;
        if (f.type==="text" && !FilmEdges.validLabel(el.value)) return;
        const value=isCheck?el.checked:f.type==="number"?Number(el.value):el.value;
        const state=settings.tuning[item.id] ||= {};
        state[f.key]=value;
        updateChips();draw();
      };
      el.onchange=()=>{
        if (f.type==="text" && !FilmEdges.validLabel(el.value)) toast("该字形库不包含输入的字符，已保留原值");
        format();
      };
      group.append(isCheck ? node("label",{className:"toggle wide"},el,f.label) : node("label",{},f.label,el));
    }
    show("#arrowToggle",item.simulation.family==="movie");
    show("#resetStock",fields.length>0);
  }
  function editMode(photo) {
    if (photo.mode==="auto") photo.mode="manual";
    return photo.manual;
  }
  let savedLogos=load("logos",[]);
  // The former generated mark used a different brand key than the image folder.
  for (const entry of savedLogos) if (entry.brand==="HARMAN") entry.brand="Harman";
  function currentBrand(top) {
    if (!top) return Frame.activeMeta(current()).brand;
    const film=filmOf();
    return film.filmBrand==="auto" ? Film.filmBrand(Film.stock(film.stock)) : film.filmBrand;
  }
  function logoPicker(top) {
    const photo=current();
    if (!top && !photo) return;
    const group=top?$("#filmLogo"):$("#cameraLogo");
    const film=filmOf(photo);
    const auto=Film.filmBrand(Film.stock(film.stock));
    const brand=currentBrand(top);
    const version=top?film.filmVariant:photo.variant;
    const custom=top?film.filmCustom:photo.custom;
    const list=Photos.logos[brand] || [];
    const select=node("select",{id:top?"filmBrand":"cameraBrand"});
    select.setAttribute("aria-label",top?"胶片厂商":"相机厂商");
    if (top) select.add(new Option(`跟随胶卷 · ${auto}`,"auto"));
    else select.add(new Option(Frame.activeMeta(photo).make && !brand ? Frame.activeMeta(photo).make : "未指定厂商",""));
    for (const name of Object.keys(Photos.logos)) select.add(new Option(name,name));
    if (brand && !list.length && (!top || film.filmBrand!=="auto")) select.add(new Option(brand,brand));
    select.value=top?film.filmBrand:brand;
    select.onchange=()=>{
      if (top) Object.assign(film,{filmBrand:select.value,filmVariant:"",filmCustom:""});
      else {
        const meta=editMode(photo);
        meta.brand=select.value;
        meta.make="";
        photo.variant=photo.custom="";
      }
      refresh();
    };
    const seek=node("a",{href:`https://seeklogo.com/free-vector-logos/${encodeURIComponent((brand||"camera").toLowerCase())}`,
      title:"在 Seeklogo 查找标志",target:"_blank",rel:"noopener noreferrer",className:"icon"},icon("ExternalLink"));
    const upload=button("导入自定义标志",icon("Upload"),()=>chooseGraphic(top?"film":"camera"));
    const header=node("div",{className:"flex pair items-center"},select,upload,seek);
    const variants=node("div",{className:"variants flex"});
    const active=list.some(o=>o.id===version)?version:list[0]?.id;
    for (const item of list) {
      const b=button(`${brand} · ${item.name} (${item.id})`,node("img",{alt:"",src:item.url}),()=>{
        if (top) {film.filmVariant=item.id;film.filmCustom=""}
        else {photo.variant=item.id;photo.custom=""}
        logoPicker(top);draw();
      },"variant");
      if (item.variant==="shotWhite") b.classList.add("white-logo");
      pressed(b,!custom && active===item.id);
      variants.append(b);
    }
    const own=savedLogos.filter(entry=>entry.brand===brand);
    if (custom && !own.some(entry=>entry.url===custom)) own.push({url:custom,name:"自定义"});
    for (const entry of own) {
      const b=button(entry.name,node("img",{src:entry.url,alt:""}),async()=>{
        const url=entry.url===custom?"":entry.url;
        if (url) await Photos.register(url);
        if (top) film.filmCustom=url; else photo.custom=url;
        logoPicker(top);draw();
      },"variant");
      pressed(b,custom===entry.url);
      variants.append(b);
    }
    group.replaceChildren(header);
    if (variants.childElementCount) group.append(variants);
    if (own.some(entry=>entry.url===custom && savedLogos.includes(entry))) {
      const del=button("删除当前自定义标志",icon("Trash2"),()=>{
        const next=savedLogos.filter(entry=>entry.brand!==brand || entry.url!==custom);
        if (!store("logos",next)) return;
        savedLogos=next;
        if (top) film.filmCustom=""; else photo.custom="";
        refresh();
      },"subtle");
      del.append("删除自定义标志");
      group.append(del);
    }
  }
  function chooseGraphic(target) {
    graphicTarget=target;
    $("#graphic").click();
  }
  async function graphic(file) {
    const photo=current(), dest=graphicTarget;
    const brand=dest==="background" ? null : currentBrand(dest==="film");
    try {
      const url=await Photos.fileData(file);
      await Photos.register(url);
      if (dest==="camera" && photo) photo.custom=url;
      if (dest==="film") filmOf(photo).filmCustom=url;
      if (dest==="background") {settings.customBg=url;settings.background="image"}
      if (brand!==null && !savedLogos.some(entry=>entry.brand===brand && entry.url===url)) {
        const next=[...savedLogos,{brand,name:file.name,url}];
        if (store("logos",next)) savedLogos=next;
      }
      refresh();
    } catch {toast("图片无法读取，请使用 PNG、JPG、WebP 或 SVG")}
  }
  const metaLabels={model:"相机型号",lens:"镜头型号",focal:"焦距",aperture:"光圈",shutter:"快门",iso:"ISO",date:"拍摄日期"};
  function photoFields() {
    const photo=current();
    if (!photo) return;
    const m=Frame.activeMeta(photo);
    const found=Object.values(photo.exif).some(Boolean);
    $("#metaStatus").textContent=photo.demo?"示例参数":photo.issue || (found?"已读取 EXIF":"未检测到拍摄信息");
    $('#stepBottom [data-value="auto"]').disabled=!found || Boolean(photo.demo);
    $("#metaFields").replaceChildren(...Object.entries(metaLabels).map(([key,label])=>{
      const el=node("input",{type:"text",maxLength:85,value:m[key]});
      el.dataset.meta=key;
      el.oninput=()=>{
        editMode(photo)[key]=el.value;
        syncSegments();
        updateChips();draw();
      };
      return node("label",{className:["model","lens","date"].includes(key)?"wide":""},label,el);
    }));
    $("#applyAll").disabled=photos.length<2;
  }
  function syncSegments() {
    for (const el of all("[data-segment] button")) {
      const key=el.parentElement.dataset.segment;
      const value=key==="mode"?current()?.mode:key==="scope"?scope:filmOf()[key];
      pressed(el,value===el.dataset.value);
    }
  }
  function updateChips() {
    const item=Film.resolve(settingsFor()), sim=item.simulation;
    $("#styleChip").textContent=Frame.templates[settings.template];
    $("#filmChip").textContent=item.process;
    $("#topChip").textContent=settings.showFilmLogo ? currentBrand(true) : settings.showStock ? "型号" : "已关闭";
    $("#exifChip").textContent=current()?.mode==="auto"?"EXIF":"手动";
    $("#paperChip").textContent=$("#ratio").selectedOptions[0].textContent.split(" · ")[0];
    $("#keycode").textContent=sim.family==="movie"?`${pad(sim.rollNumber,6)} / ${pad(sim.keykodeStart,4)}`:sim.code;
  }
  function visibleFields() {
    const s=settingsFor(), archive=s.template==="archive", film=Frame.filmMode(s);
    show("#stepFilm",film);
    show("#stepTop",archive);
    show("#stepBottom",!!current() && !["strip","plain"].includes(s.template));
    show("#typeOptions",!["strip","plain"].includes(s.template));
    show("#filmLogo",s.showFilmLogo);
    show("#stockText",s.showStock);
    show("#topSizing",s.showStock || s.showFilmLogo);
    $('[data-key="topLogoSize"]').parentElement.hidden=!s.showFilmLogo;
    $('[data-key="topTextSize"]').parentElement.hidden=!s.showStock;
    $('[data-key="bottomLogoSize"]').parentElement.hidden=!s.showCameraLogo || !(archive || s.template==="exif");
    $('[data-key="bottomY"]').parentElement.hidden=!archive;
    show("#cameraLogo",s.showCameraLogo && (archive || s.template==="exif"));
    $('[data-key="showCameraLogo"]').parentElement.hidden=!(archive || s.template==="exif");
    $('[data-key="showDate"]').parentElement.hidden=s.template==="instant";
    show("#holeToggle",s.format==="135");
    show("#edgeOptions",s.edges);
    $("#standard").textContent=s.format==="135"?"裁切至 3:2":"裁切至 1:1";
    show("#tint",s.background==="gradient");
    show("#pickBg",s.background==="image");
    show("#swatches",["color","gradient"].includes(s.background));
    $('[data-key="blur"]').parentElement.hidden=s.background!=="blur";
    $('[data-key="radius"]').parentElement.hidden=film;
    show("#stroke",s.line>0);
    all(".step:not([hidden]) > summary > b").forEach((el,i)=>el.textContent=pad(i+1));
    all("[data-color]").forEach(el=>pressed(el,s.paper===el.dataset.color));
  }
  function refresh() {
    const s=settingsFor();
    all("[data-template]").forEach(el=>pressed(el,el.dataset.template===settings.template));
    for (const el of all("[data-key]")) {
      const value=s[el.dataset.key];
      if (el.type==="checkbox") el.checked=value;
      else el.value=value;
      if (el.type==="range") outputValue(el);
    }
    $('[data-key="title"]').placeholder=Film.caption(Film.stock(s.stock));
    tuningFields();
    photoFields();
    logoPicker(true);logoPicker(false);
    syncSegments();visibleFields();updateChips();
    draw();
  }
  function outputValue(el) {
    const out=el.parentElement.querySelector("output");
    out.value=el.value+out.dataset.unit;
  }
  async function loadFont(name) {
    if (name!=="Matisse") return document.fonts.load(`600 72px "${name}"`);
    // The optional commercial font is never distributed by Pages.
    if (location.protocol!=="file:" || $('option[value="Matisse"][data-system]') ||
        [...document.fonts].some(face=>face.family===name)) return;
    const font=new FontFace(name,'url("fonts/FOT-MatissePro-DB.otf")',{weight:"600"});
    try { document.fonts.add(await font.load()) }
    catch { toast("未安装本地明朝体，已使用系统衬线字体") }
  }
  function settingChanged(el) {
    const key=el.dataset.key;
    if (!key) return;
    if (key==="background" && el.value==="image" && !settings.customBg) {
      el.value=settings.background;
      chooseGraphic("background");
      return;
    }
    const film=filmOf(), target=Object.hasOwn(film,key)?film:settings;
    target[key]=el.type==="checkbox"?el.checked:el.type==="range"?Number(el.value):el.value;
    if (el.type==="range") outputValue(el);
    if (key==="stock") {
      film.title="";
      if (film.filmBrand==="auto") film.filmVariant=film.filmCustom="";
      refresh();
      return;
    }
    if (key==="font") loadFont(el.value).then(draw).catch(()=>toast("字体加载失败"));
    visibleFields();updateChips();draw();
  }

  let presets=load("presets",[]);
  function listPresets() {
    $("#presetCount").textContent=presets.length;
    $("#presets").replaceChildren(...presets.map((entry,n)=>{
      const apply=button(entry.name,entry.name,async()=>{
        try {
          const photo=current(), saved=structuredClone(entry.settings);
          if (saved.filmBrand==="HARMAN") saved.filmBrand="Harman";
          // Older presets used a single scale per block.
          for (const side of ["top","bottom"]) {
            const key=side+"Size";
            if (saved[key]===undefined) continue;
            saved[side+"LogoSize"]??=saved[key];
            saved[side+"TextSize"]??=saved[key];
            delete saved[key];
          }
          const next={...Frame.defaults(),...saved};
          await Promise.all([next.customBg,next.filmCustom].filter(Boolean).map(Photos.register));
          await loadFont(next.font);
          applySettings(next,photo);
          refresh();
        } catch {toast("预设资源读取失败")}
      },"preset truncate");
      const remove=button("删除预设",icon("Trash2"),()=>{
        const next=presets.filter((_,i)=>i!==n);
        if (store("presets",next)) {presets=next;listPresets()}
      });
      return node("div",{className:"flex pair"},apply,remove);
    }));
  }
  function savePreset(e) {
    e.preventDefault();
    const name=$("#presetName").value.trim();
    if (!name) return;
    const copy=structuredClone(settingsFor());
    if (copy.background!=="image") copy.customBg="";
    const next=[{name,settings:copy},...presets.filter(v=>v.name!==name)];
    if (store("presets",next)) {
      presets=next;listPresets();$("#presetName").value="";
      toast("边框预设已保存");
    }
  }

  let scope="current";
  function selection() {
    if (scope==="current") return [index];
    if (scope==="all") return photos.map((_,i)=>i);
    return all("#selected input:checked").map(el=>Number(el.value));
  }
  function exportState() {
    if (exporting) return;
    const chosen=selection(), format=$("#format");
    const size=Number($("#size").value);
    const sizes=chosen.map(n=>Frame.dimensions(photos[n],settingsFor(photos[n]),size));
    const dims=new Set(sizes.map(d=>d.join(" × ")));
    const longest=sizes.reduce((max,[w,h])=>Math.max(max,w,h),0);
    format.querySelector('[value="webp"]').disabled=longest>16383;
    format.querySelector('[value="jpeg"]').disabled=longest>65535;
    if (format.selectedOptions[0]?.disabled) format.value="png";
    const type=format.value;
    syncSegments();
    show("#selected",scope==="pick");
    show("#qualityRow",type!=="png");
    show("#writeRow",type==="jpeg" && !current().demo);
    $("#qualityText").value=$("#quality").value+"%";
    $("#exportInfo").textContent=chosen.length ? `${chosen.length} 张  ·  ${dims.size>1?"多种尺寸":[...dims][0]+" px"}  ·  ${type.toUpperCase()}` : "未选择照片";
    $("#go").disabled=!chosen.length;
    $("#go").replaceChildren(icon("Download"),chosen.length>1?"导出 ZIP":"导出照片");
  }
  function exportDialog() {
    if (!current() || importing) return;
    scope="current";
    $("#writeExif").checked=false;
    $("#selected").replaceChildren(...photos.map((photo,n)=>{
      const check=node("input",{type:"checkbox",value:n,checked:n===index});
      return node("label",{title:photo.name},node("img",{src:photo.url,alt:photo.name}),check);
    }));
    $("#format").disabled=settings.background==="transparent";
    if ($("#format").disabled) $("#format").value="png";
    exportState();
    dialog.showModal();
  }
  function download(blob,name) {
    const url=URL.createObjectURL(blob);
    const link=node("a",{href:url,download:name});
    document.body.append(link);
    link.click();link.remove();
    setTimeout(()=>URL.revokeObjectURL(url),60000);
  }
  async function exportFiles(e) {
    e.preventDefault();
    const chosen=selection(), type=$("#format").value;
    if (!chosen.length || exporting) return;
    exporting=true;
    const quality=Number($("#quality").value)/100, size=Number($("#size").value);
    const files={};
    const controls=all("#exportForm :is(input,select,button):enabled");
    controls.forEach(el=>el.disabled=true);
    try {
      await document.fonts.ready;
      for (const [i,n] of chosen.entries()) {
        const photo=photos[n];
        const label=`正在导出 ${i+1} / ${chosen.length}`;
        $("#go").textContent=label;
        await new Promise(r=>requestAnimationFrame(r));
        let blob=await FrameExport.encode(photo,settingsFor(photo),n,size,type,quality,percent=>{
          $("#go").textContent=`${label} · ${percent}%`;
        });
        if (type==="jpeg" && $("#writeExif").checked && !photo.demo) {
          blob=writePhotoExif(blob,Frame.activeMeta(photo));
        }
        const name=photo.name.replace(/\.[^.]+$/,"").replace(/[\\/:*?"<>|]/g,"_");
        const filename=`${name}-frame.${type==="jpeg"?"jpg":type}`;
        if (chosen.length===1) download(blob,filename);
        else files[pad(n+1,3)+"-"+filename]=new Uint8Array(await blob.arrayBuffer());
      }
      if (chosen.length>1) {
        const zip=fflate.zipSync(files,{level:0});
        download(new Blob([zip],{type:"application/zip"}),"PixFrame.zip");
      }
      dialog.close();
      toast(`已生成 ${chosen.length} 张照片`);
    } catch (err) {toast(err.message)}
    finally {
      exporting=false;
      controls.forEach(el=>el.disabled=false);
      exportState();
      draw();
    }
  }
  function focusMode(on) {
    document.body.classList.toggle("focus",on);
    $("#focus").replaceChildren(icon(on?"Shrink":"Expand"));
    $("#focus").title=on?"退出观片台":"观片台";
    pressed($("#focus"),on);
  }
  function events() {
    $("#theme").onclick=()=>{
      const light=document.documentElement.dataset.theme!=="light";
      theme(light);store("light",light);
    };
    $("#files").onchange=e=>{
      addFiles(e.target.files);e.target.value="";
    };
    all("[data-add]").forEach(b=>b.onclick=()=>$("#files").click());
    $("#graphic").onchange=e=>{
      if (e.target.files[0]) graphic(e.target.files[0]);
      e.target.value="";
    };
    $("#pickBg").onclick=()=>chooseGraphic("background");
    document.ondragover=e=>{
      e.preventDefault();
      if (!dialog.open && e.dataTransfer.types.includes("Files")) stage.classList.add("dropping");
    };
    document.ondragleave=e=>{if (!e.relatedTarget) stage.classList.remove("dropping")};
    document.ondrop=e=>{
      e.preventDefault();stage.classList.remove("dropping");
      addFiles(e.dataTransfer.files);
    };
    $("#prev").onclick=()=>selectPhoto(index-1);
    $("#next").onclick=()=>selectPhoto(index+1);
    $("#remove").onclick=()=>{
      Photos.release(photos.splice(index,1)[0]);
      if (!photos.length) focusMode(false);
      selectPhoto(index);
    };
    $("#rotate").onclick=()=>{
      current().turns=(current().turns+1)%4;
      selectPhoto(index);
    };
    $("#focus").onclick=()=>focusMode(!document.body.classList.contains("focus"));
    $("#zoomIn").onclick=()=>magnify(zoom+25);
    $("#zoomOut").onclick=()=>magnify(zoom-25);
    $("#zoom").oninput=e=>magnify(Number(e.target.value));
    $("#fit").onclick=()=>magnify(100);
    stage.ondblclick=()=>magnify(zoom===100?200:100);
    stage.onwheel=e=>{
      if (!current() || e.ctrlKey) return;
      e.preventDefault();magnify(zoom+(e.deltaY>0?-10:10));
    };
    let drag;
    stage.onpointerdown=e=>{
      if (zoom<=100 || !current()) return;
      drag={x:e.clientX-pan.x,y:e.clientY-pan.y};
      stage.setPointerCapture(e.pointerId);
    };
    stage.onpointermove=e=>{
      if (!drag) return;
      pan={x:e.clientX-drag.x,y:e.clientY-drag.y};fit();
    };
    stage.onlostpointercapture=()=>drag=null;
    new ResizeObserver(fit).observe(stage);
    document.onkeydown=e=>{
      if (dialog.open || e.target.matches("input,select,textarea")) return;
      if (e.key==="Escape") focusMode(false);
      if (e.key==="ArrowLeft" && index>0) selectPhoto(index-1);
      if (e.key==="ArrowRight" && index<photos.length-1) selectPhoto(index+1);
    };
    $("#controls").oninput=e=>settingChanged(e.target);
    all("[data-segment] button").forEach(b=>b.onclick=()=>{
      const key=b.parentElement.dataset.segment, value=b.dataset.value;
      if (key==="scope") {scope=value;exportState();return}
      if (key==="mode") current().mode=value;
      else filmOf()[key]=value;
      refresh();
    });
    $("#resetStock").onclick=()=>{
      delete settings.tuning[filmOf().stock];
      settings.arrow="auto";
      refresh();
    };
    $("#reset").onclick=()=>{
      applySettings(Frame.defaults());magnify(100);refresh();
      toast("已重置边框，保留照片和器材信息");
    };
    $("#applyAll").onclick=()=>{
      const from=current(), meta=Frame.activeMeta(from);
      for (const p of photos) {
        if (p===from) continue;
        const copy={...Frame.activeMeta(p)};
        for (const key of ["make","brand","model","lens","focal","aperture"]) copy[key]=meta[key];
        Object.assign(p,{mode:"manual",manual:copy,variant:from.variant,custom:from.custom});
      }
      toast("已同步器材，保留每张的快门、ISO 和日期");
    };
    $("#presetForm").onsubmit=savePreset;
    $("#export").onclick=exportDialog;
    $("#exportForm").onsubmit=exportFiles;
    $("#exportForm").oninput=exportState;
    $("#exportForm").onchange=exportState;
    $("#cancel").onclick=()=>dialog.close();
    dialog.oncancel=e=>{if (exporting) e.preventDefault()};
    dialog.onclose=draw;
  }
  async function init() {
    all("[data-icon]").forEach(el=>el.replaceWith(icon(el.dataset.icon)));
    theme(load("light",false));
    const [a,b]=await Promise.all([Photos.open(null,"kyoto"),Photos.open(null,"japan"),Photos.init(),
      document.fonts.load("600 78px Mont"),document.fonts.load("600 16px Space")]);
    appendPhotos([a,b]);
    const groups=new Map();
    for (const item of Film.stocks) {
      const label=Film.filmBrand(item);
      if (!groups.has(label)) groups.set(label,node("optgroup",{label}));
      groups.get(label).append(new Option(item.name,item.id));
    }
    $("#stock").append(...groups.values());
    for (const side of ["top","bottom"]) {
      sliders(`#${side}Sizing`,[[side+"LogoSize","标志大小",50,150,"%"],
        [side+"TextSize","文字大小",50,150,"%"],[side+"Y","垂直位置",-100,100,"%"]]);
    }
    sliders("#paperSizing",[["blur","虚化",0,90],["margin","留白",0,220,"%"],["padding","内衬",0,160],
      ["line","描边",0,80],["radius","圆角",0,320],["shadow","阴影",0,100]]);
    for (const color of ["#ffffff","#f5f0e8","#161616","#b9ccc9","#e8bcc4","#e2ad54"]) {
      const b=button(color,icon("Check"),()=>{settings.paper=color;refresh()},"swatch");
      b.dataset.color=color;
      b.style.backgroundColor=color;
      $("#swatches").append(b);
    }
    const paper=node("input",{type:"color",title:"自选纸色"});
    paper.dataset.key="paper";
    paper.setAttribute("aria-label","自选纸色");
    $("#swatches").append(paper);
    styles(a);
    listPresets();
    selectPhoto(0);
    events();
  }
  init().catch(e=>{console.error(e);toast("初始化失败："+e.message)});
})();
