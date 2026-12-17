(() => {
  "use strict";
  const $ = selector => document.querySelector(selector);
  const all = selector => Array.from(document.querySelectorAll(selector));
  const stage = $("#stage"), canvas = $("#canvas"), dialog = $("#exportDialog");
  const photos = [];
  let {style:settings,film:emptyFilm} = splitSettings(Frame.defaults());
  let index = 0, zoom = 100, pan = {x:0,y:0};
  let importing = false, exporting = false, pending = 0, toastTimer, graphicTarget;
  let historyBefore=null, historyTimer=0, autosaveTimer=0, restoringProject=false, saveUnavailable=false;
  let projectWrite=Promise.resolve();
  const undoStack=[], redoStack=[], knownPhotos=new Set(), decodedPhotos=[];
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
  const photoKeys=["manual","mode","variant","custom","turns","issue","film"];
  function photoState(photo) {
    return structuredClone(Object.fromEntries(photoKeys.filter(key=>key in photo).map(key=>[key,photo[key]])));
  }
  function snapshot() {
    return {settings:structuredClone(settings),entries:photos.map(photo=>({photo,state:photoState(photo)})),index};
  }
  function snapshotKey(state) {
    return JSON.stringify({settings:state.settings,photos:state.entries.map(({photo,state:values})=>[photo.id,values]),index:state.index});
  }
  function syncHistory() {
    $("#undo").disabled=!undoStack.length;
    $("#redo").disabled=!redoStack.length;
  }
  function collectUnusedPhotos() {
    const retained=new Set(photos);
    for (const state of [...undoStack,...redoStack,historyBefore].filter(Boolean)) {
      for (const entry of state.entries) retained.add(entry.photo);
    }
    for (const photo of knownPhotos) {
      if (retained.has(photo)) continue;
      Photos.release(photo);
      knownPhotos.delete(photo);
    }
  }
  function commitHistory() {
    clearTimeout(historyTimer);
    historyTimer=0;
    if (!historyBefore) return;
    const before=historyBefore;
    historyBefore=null;
    if (snapshotKey(before)!==snapshotKey(snapshot())) {
      undoStack.push(before);
      if (undoStack.length>40) undoStack.shift();
      redoStack.length=0;
      syncHistory();
    }
    collectUnusedPhotos();
  }
  function beginEdit() {
    if (restoringProject) return;
    if (!historyBefore) historyBefore=snapshot();
    clearTimeout(historyTimer);
    historyTimer=setTimeout(commitHistory,360);
  }
  function restoreSnapshot(state) {
    restoringProject=true;
    settings=structuredClone(state.settings);
    photos.splice(0,photos.length,...state.entries.map(({photo,state:values})=>{
      for (const [key,value] of Object.entries(values)) photo[key]=structuredClone(value);
      return photo;
    }));
    index=Math.max(0,Math.min(photos.length-1,state.index));
    restoringProject=false;
    collectUnusedPhotos();
    renderThumbs();
    selectPhoto(index);
    syncHistory();
  }
  function undo() {
    commitHistory();
    if (!undoStack.length) return;
    redoStack.push(snapshot());
    restoreSnapshot(undoStack.pop());
  }
  function redo() {
    commitHistory();
    if (!redoStack.length) return;
    undoStack.push(snapshot());
    restoreSnapshot(redoStack.pop());
  }
  function projectData() {
    return {
      updatedAt:Date.now(),index,settings:structuredClone(settings),
      photos:photos.map(photo=>({
        id:photo.id,mediaId:photo.mediaId,thumbnail:photo.thumbnail,name:photo.name,demo:photo.demo,
        width:photo.width,height:photo.height,
        exif:photo.exif,...photoState(photo),file:photo.source || null
      }))
    };
  }
  async function writeProject() {
    const data=projectData();
    projectWrite=projectWrite.catch(()=>{}).then(()=>ProjectStore.save(data));
    await projectWrite;
    const date=new Date();
    $("#saveStatus").textContent=`已保存 ${pad(date.getHours())}:${pad(date.getMinutes())}`;
    $("#saveStatus").title="工程与原始照片已保存在本机浏览器";
  }
  function scheduleAutosave() {
    if (restoringProject) return;
    clearTimeout(autosaveTimer);
    $("#saveStatus").textContent="待保存";
    autosaveTimer=setTimeout(async()=>{
      $("#saveStatus").textContent="保存中…";
      try {
        await writeProject();
        saveUnavailable=false;
      } catch (e) {
        console.error(e);
        $("#saveStatus").textContent="未保存";
        $("#saveStatus").title="浏览器不允许工程自动保存";
        if (!saveUnavailable) toast("本机工程未能自动保存");
        saveUnavailable=true;
      }
    },350);
  }
  function appendPhotos(added) {
    for (const photo of added) {
      photo.id ||= `${Date.now().toString(36)}-${Math.random().toString(36).slice(2)}`;
      photo.mediaId ||= photo.source ? photo.id : "";
      photo.film={...emptyFilm};
      Photos.thumbnail(photo);
      knownPhotos.add(photo);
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
      if (!current()?.img) return;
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
  async function activatePhoto(photo) {
    await Photos.activate(photo);
    const previous=decodedPhotos.indexOf(photo);
    if (previous>=0) decodedPhotos.splice(previous,1);
    decodedPhotos.push(photo);
    while (decodedPhotos.length>3) Photos.releaseImage(decodedPhotos.shift());
  }
  function syncThumbs() {
    for (const el of $("#thumbs").children) {
      const selected=Number(el.dataset.photoIndex)===index;
      pressed(el,selected);
      if (selected) el.setAttribute("aria-haspopup","dialog");
      else el.removeAttribute("aria-haspopup");
    }
  }
  function revealThumbnail() {
    $('#thumbs [aria-pressed="true"]')?.scrollIntoView({block:"nearest",inline:"nearest"});
  }
  function fitThumbnails() {
    const tray=$("#thumbs"), width=tray.getBoundingClientRect().width;
    if (!width) return;
    // The two 4px end insets together occupy one 8px gap.
    const columns=Math.max(1,Math.floor(width/280));
    tray.style.setProperty("--thumb-width",`${width/columns-8}px`);
    revealThumbnail();
  }
  function thumbInfo(photo) {
    const film=filmOf(photo), stock=Film.stock(film.stock), meta=Frame.activeMeta(photo);
    const camera=[meta.brand || meta.make,meta.model].filter(Boolean).join(" ");
    const custom=film.title?.trim();
    const roll=`${film.format} · ${custom || Film.caption(stock)}`;
    return {roll,camera:camera || "器材未填写",stock,meta,custom};
  }
  function showPhotoInfo(photo) {
    const {camera,stock,meta,custom}=thumbInfo(photo);
    const rows=[
      ["文件名",photo.name],["原图尺寸",`${photo.width} × ${photo.height} px`],
      ["胶卷",`${filmOf(photo).format} · ${stock.name}`],
      ["自定义型号",custom],
      ["相机",camera],["镜头",meta.lens],
      ["拍摄参数",[meta.focal,meta.aperture,meta.shutter,meta.iso].filter(Boolean).join(" · ")],
      ["拍摄日期",meta.date]
    ];
    $("#photoDetails").replaceChildren(...rows.filter(([,value])=>value).flatMap(([label,value])=>
      [node("dt",{textContent:label}),node("dd",{textContent:value})]));
    $("#photoDialog").showModal();
  }
  function updateThumbInfo(photo=current(),orderHint=-1) {
    if (!photo) return;
    const order=orderHint>=0?orderHint:photos.indexOf(photo);
    const el=$("#thumbs").children[order];
    if (!el) return;
    const {roll,camera}=thumbInfo(photo);
    el.querySelector(".thumb-film").textContent=roll;
    el.querySelector(".thumb-camera").textContent=camera;
    el.title=[photo.name,roll,camera].join("\n");
    el.setAttribute("aria-label",el.title);
  }
  function renderThumbs() {
    const fragment=document.createDocumentFragment();
    for (const photo of photos) {
      const img=node("img",{src:photo.thumbnail || photo.url,alt:"",draggable:false});
      img.ondragstart=e=>e.preventDefault();
      img.style.transform=`rotate(${photo.turns*90}deg)`;
      const info=icon("Info");
      const heading=node("span",{className:"thumb-heading"},node("span",{className:"thumb-name",textContent:photo.name}),
        node("span",{className:"thumb-info",title:"查看照片信息"},info));
      const meta=node("span",{className:"thumb-meta"},
        heading,node("span",{className:"thumb-film"}),node("span",{className:"thumb-camera"}));
      const order=fragment.childElementCount;
      const el=button(photo.name,
        node("span",{className:"thumb-content"},img,meta),
        ()=>order===index ? showPhotoInfo(photo) : selectPhoto(order),"thumb");
      el.dataset.photoIndex=order;
      fragment.append(el);
    }
    $("#thumbs").replaceChildren(fragment);
    photos.forEach((photo,order)=>updateThumbInfo(photo,order));
    syncThumbs();
  }
  function selectPhoto(i) {
    const previous=current();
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
    syncThumbs();
    revealThumbnail();
    zoom=100;
    pan={x:0,y:0};
    refresh(false);
    scheduleAutosave();
    if (previous && previous!==photo && !decodedPhotos.includes(previous)) Photos.releaseImage(previous);
    if (!photo) return;
    const selected=photo;
    const version=++selectionVersion;
    activatePhoto(photo).then(()=>{
      if (version===selectionVersion && current()===selected) draw();
    }).catch(e=>{toast("照片无法载入："+e.message);console.error(e)});
  }
  let selectionVersion=0;
  async function addFiles(list) {
    if (importing || $("dialog[open]") || !list.length) return;
    importing=true;
    const files=Array.from(list);
    const added=[];
    const pick=$(".add");
    pick.disabled=true;
    let next=0,completed=0;
    const worker=async()=>{
      while (next<files.length) {
        const i=next++,file=files[i];
        try {
          const photo=await Photos.open(file);
          Photos.thumbnail(photo);
          Photos.releaseImage(photo);
          added[i]=photo;
        } catch (e) {console.warn(file.name,e.message)}
        completed++;
        pick.textContent=`导入中 ${completed} / ${files.length}`;
      }
    };
    await Promise.all(Array.from({length:Math.min(2,files.length)},worker));
    const valid=added.filter(Boolean);
    pick.replaceChildren(icon("ImagePlus"),"导入照片");
    pick.disabled=false;
    importing=false;
    if (valid.length) {
      beginEdit();
      if (photos[0]?.demo) photos.length=0;
      const start=photos.length;
      appendPhotos(valid);
      renderThumbs();
      selectPhoto(start);
      if (current().mode==="manual" && !current().demo) $("#stepBottom").open=true;
    }
    if (valid.length<files.length) toast(`${files.length-valid.length} 张照片无法读取`);
  }
  function templateSettings(id,s) {
    return {...s,template:id,margin:id==="strip"?0:100,padding:0,line:0,radius:0,shadow:0};
  }
  function styles(photo) {
    const buttons=Object.entries(Frame.templates).map(([id,label])=>{
      const thumb=node("canvas");
      const el=button(label,node("span",{className:"sample"},thumb),()=>{
        if (settings.template===id) return;
        beginEdit();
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
        beginEdit();
        const state=settings.tuning[item.id] ||= {};
        state[f.key]=value;
        updateChips();draw();scheduleAutosave();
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
  const pickerCache=new WeakMap();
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
    const own=savedLogos.filter(entry=>entry.brand===brand);
    if (custom && !own.some(entry=>entry.url===custom)) own.push({url:custom,name:"自定义"});
    const signature=JSON.stringify([brand,list.map(item=>[item.id,item.url]),own.map(entry=>[entry.url,entry.name])]);
    let cached=pickerCache.get(group);
    if (!cached || cached.signature!==signature) {
      const select=node("select",{id:top?"filmBrand":"cameraBrand"});
      select.setAttribute("aria-label",top?"胶片厂商":"相机厂商");
      if (top) select.add(new Option(`跟随胶卷 · ${auto}`,"auto"));
      else select.add(new Option(Frame.activeMeta(photo).make && !brand ? Frame.activeMeta(photo).make : "未指定厂商",""));
      for (const name of Object.keys(Photos.logos)) select.add(new Option(name,name));
      if (brand && !list.length && (!top || film.filmBrand!=="auto")) select.add(new Option(brand,brand));
      select.onchange=()=>{
        beginEdit();
        const selected=current(), selectedFilm=filmOf(selected);
        if (top) Object.assign(selectedFilm,{filmBrand:select.value,filmVariant:"",filmCustom:""});
        else {
          const meta=editMode(selected);
          meta.brand=select.value;
          meta.make="";
          selected.variant=selected.custom="";
        }
        refresh();
      };
      const seek=node("a",{href:`https://seeklogo.com/free-vector-logos/${encodeURIComponent((brand||"camera").toLowerCase())}`,
        title:"在 Seeklogo 查找标志",target:"_blank",rel:"noopener noreferrer",className:"icon"},icon("ExternalLink"));
      const upload=button("导入自定义标志",icon("Upload"),()=>chooseGraphic(top?"film":"camera"));
      const header=node("div",{className:"flex pair items-center"},select,upload,seek);
      const variants=node("div",{className:"variants flex"});
      for (const item of list) {
        const img=node("img",{alt:"",src:item.url,draggable:false});
        img.ondragstart=e=>e.preventDefault();
        const b=button(`${brand} · ${item.name} (${item.id})`,img,()=>{
          beginEdit();
          const selected=current(), selectedFilm=filmOf(selected);
          if (top) {selectedFilm.filmVariant=item.id;selectedFilm.filmCustom=""}
          else {selected.variant=item.id;selected.custom=""}
          logoPicker(top);draw();scheduleAutosave();
        },"variant");
        b.dataset.logoId=item.id;
        if (item.variant==="shotWhite") b.classList.add("white-logo");
        variants.append(b);
      }
      for (const entry of own) {
        const img=node("img",{src:entry.url,alt:"",draggable:false});
        img.ondragstart=e=>e.preventDefault();
        const b=button(entry.name,img,async()=>{
          const selected=current(), selectedFilm=filmOf(selected);
          const oldCustom=top?selectedFilm.filmCustom:selected.custom;
          const url=entry.url===oldCustom?"":entry.url;
          if (url) await Photos.register(url);
          if (current()!==selected) return;
          beginEdit();
          if (top) selectedFilm.filmCustom=url; else selected.custom=url;
          logoPicker(top);draw();scheduleAutosave();
        },"variant");
        b.dataset.customUrl=entry.url;
        variants.append(b);
      }
      const del=button("删除当前自定义标志",icon("Trash2"),()=>{
        const selected=current(), selectedFilm=filmOf(selected);
        const url=top?selectedFilm.filmCustom:selected.custom;
        const selectedBrand=currentBrand(top);
        const next=savedLogos.filter(entry=>entry.brand!==selectedBrand || entry.url!==url);
        if (!store("logos",next)) return;
        beginEdit();
        savedLogos=next;
        if (top) selectedFilm.filmCustom=""; else selected.custom="";
        refresh();
      },"subtle");
      del.append("删除自定义标志");
      const ownSaved=own.some(entry=>savedLogos.includes(entry));
      group.replaceChildren(header);
      if (variants.childElementCount) group.append(variants);
      if (ownSaved) group.append(del);
      cached={signature,select,variants,del,ownSaved};
      pickerCache.set(group,cached);
    }
    cached.select.value=top?film.filmBrand:brand;
    const active=list.some(item=>item.id===version)?version:list[0]?.id;
    for (const item of cached.variants.children) {
      pressed(item,item.dataset.customUrl ? custom===item.dataset.customUrl : !custom && active===item.dataset.logoId);
    }
    if (cached.del) cached.del.hidden=!cached.ownSaved || !own.some(entry=>entry.url===custom && savedLogos.includes(entry));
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
      beginEdit();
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
        beginEdit();
        editMode(photo)[key]=el.value;
        syncSegments();
        updateThumbInfo(photo);updateChips();draw();scheduleAutosave();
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
    $('[data-key="bottomLogoSize"]').parentElement.hidden=!s.showCameraLogo || !(archive || ["exif","palette"].includes(s.template));
    $('[data-key="bottomY"]').parentElement.hidden=!archive;
    show("#cameraLogo",s.showCameraLogo && (archive || ["exif","palette"].includes(s.template)));
    $('[data-key="showCameraLogo"]').parentElement.hidden=!(archive || ["exif","palette"].includes(s.template));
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
  function refresh(redraw=true) {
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
    updateThumbInfo();
    logoPicker(true);logoPicker(false);
    syncSegments();visibleFields();updateChips();
    if (redraw) draw();
    scheduleAutosave();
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
    beginEdit();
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
    if (key==="title") updateThumbInfo();
    visibleFields();updateChips();draw();scheduleAutosave();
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
          if (!Object.hasOwn(saved,"showFocal")) next.showFocal=saved.showLens ?? true;
          if (!Object.hasOwn(saved,"showAperture")) next.showAperture=saved.showLens ?? true;
          if (!Object.hasOwn(saved,"showShutter")) next.showShutter=saved.showExposure ?? false;
          if (!Object.hasOwn(saved,"showISO")) next.showISO=saved.showExposure ?? false;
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
      return node("label",{title:photo.name},node("img",{src:photo.thumbnail || photo.url,alt:photo.name}),check);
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
        await activatePhoto(photo);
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
  async function restoreProject() {
    const saved=await ProjectStore.load();
    if (!saved) return false;
    restoringProject=true;
    const restored=[];
    for (const entry of saved.photos) {
      const file=entry.demo ? null : await ProjectStore.getMedia(entry.mediaId);
      if (!entry.demo && !file) throw new Error(`找不到已保存的照片：${entry.name}`);
      const photo=Photos.restore(file,entry);
      if (!photo.width || !photo.height) {
        await Photos.activate(photo);
        Photos.releaseImage(photo);
      }
      knownPhotos.add(photo);
      restored.push(photo);
    }
    for (const photo of photos) Photos.release(photo);
    photos.splice(0,photos.length,...restored);
    decodedPhotos.length=0;
    settings={...Frame.defaults(),...saved.settings};
    if (!Object.hasOwn(saved.settings,"showFocal")) settings.showFocal=saved.settings.showLens ?? true;
    if (!Object.hasOwn(saved.settings,"showAperture")) settings.showAperture=saved.settings.showLens ?? true;
    if (!Object.hasOwn(saved.settings,"showShutter")) settings.showShutter=saved.settings.showExposure ?? false;
    if (!Object.hasOwn(saved.settings,"showISO")) settings.showISO=saved.settings.showExposure ?? false;
    index=Math.max(0,Math.min(restored.length-1,saved.index || 0));
    const custom=[settings.customBg,...restored.flatMap(photo=>[photo.custom,photo.film?.filmCustom])].filter(Boolean);
    await Promise.all([...new Set(custom)].map(Photos.register));
    restoringProject=false;
    $("#saveStatus").textContent="已恢复工程";
    $("#saveStatus").title="工程从本机浏览器恢复";
    return true;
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
      if (!e.dataTransfer.types.includes("Files") || e.target.closest?.(".variants")) return;
      e.preventDefault();
      if (!$("dialog[open]") && stage.contains(e.target)) stage.classList.add("dropping");
    };
    document.ondragleave=e=>{if (!e.relatedTarget) stage.classList.remove("dropping")};
    document.ondrop=e=>{
      if (e.target.closest?.(".variants")) return;
      if (e.dataTransfer.files.length) e.preventDefault();
      if (stage.contains(e.target) && e.dataTransfer.files.length) {
        addFiles(e.dataTransfer.files);
      }
      stage.classList.remove("dropping");
    };
    $("#prev").onclick=()=>selectPhoto(index-1);
    $("#next").onclick=()=>selectPhoto(index+1);
    $("#remove").onclick=()=>{
      beginEdit();
      photos.splice(index,1);
      renderThumbs();
      if (!photos.length) focusMode(false);
      selectPhoto(index);
    };
    $("#rotate").onclick=()=>{
      beginEdit();
      current().turns=(current().turns+1)%4;
      renderThumbs();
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
    new ResizeObserver(fitThumbnails).observe($("#thumbs"));
    document.onkeydown=e=>{
      if ($("dialog[open]")) return;
      if (e.target.matches("input,select,textarea")) return;
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase()==="z") {
        e.preventDefault();
        if (e.shiftKey) redo(); else undo();
        return;
      }
      if (e.key==="Escape") focusMode(false);
      if (e.key==="ArrowLeft" && index>0) selectPhoto(index-1);
      if (e.key==="ArrowRight" && index<photos.length-1) selectPhoto(index+1);
    };
    $("#controls").oninput=e=>settingChanged(e.target);
    all("[data-segment] button").forEach(b=>b.onclick=()=>{
      const key=b.parentElement.dataset.segment, value=b.dataset.value;
      if (key==="scope") {scope=value;exportState();return}
      beginEdit();
      if (key==="mode") current().mode=value;
      else filmOf()[key]=value;
      refresh();
    });
    $("#resetStock").onclick=()=>{
      beginEdit();
      delete settings.tuning[filmOf().stock];
      settings.arrow="auto";
      refresh();
    };
    $("#reset").onclick=()=>{
      beginEdit();
      applySettings(Frame.defaults());magnify(100);refresh();
      toast("已重置边框，保留照片和器材信息");
    };
    $("#applyAll").onclick=()=>{
      beginEdit();
      const from=current(), meta=Frame.activeMeta(from);
      for (const p of photos) {
        if (p===from) continue;
        const copy={...Frame.activeMeta(p)};
        for (const key of ["make","brand","model","lens","focal","aperture"]) copy[key]=meta[key];
        Object.assign(p,{mode:"manual",manual:copy,variant:from.variant,custom:from.custom});
      }
      photos.forEach((photo,order)=>updateThumbInfo(photo,order));
      refresh();
      toast("已同步器材，保留每张的快门、ISO 和日期");
    };
    $("#undo").onclick=undo;
    $("#redo").onclick=redo;
    $("#presetForm").onsubmit=savePreset;
    $("#export").onclick=exportDialog;
    $("#exportForm").onsubmit=exportFiles;
    $("#exportForm").oninput=exportState;
    $("#exportForm").onchange=exportState;
    $("#cancel").onclick=()=>dialog.close();
    dialog.oncancel=e=>{if (exporting) e.preventDefault()};
    dialog.onclose=draw;
    window.addEventListener("pagehide",()=>{
      clearTimeout(autosaveTimer);
      writeProject().catch(e=>console.warn("工程离开页面前保存失败",e));
    });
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
      const b=button(color,icon("Check"),()=>{beginEdit();settings.paper=color;refresh()},"swatch");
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
    events();
    try { await restoreProject() }
    catch (e) {
      restoringProject=false;
      console.error(e);
      toast("上次工程未能完整恢复，仍保留示例照片");
    }
    renderThumbs();
    selectPhoto(index);
  }
  init().catch(e=>{console.error(e);toast("初始化失败："+e.message)});
})();
