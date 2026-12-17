(() => {
  "use strict";
  const edges = window.FilmEdges;
  const stocks = edges.stocks;
  const stock = id => stocks.find(item => item.id === id) || stocks.find(item => item.id === "sim-5207");
  const filmBrand = s => ({movie:"Kodak", kodak:"Kodak", modern:"Fujifilm", chrome:"Fujifilm", fuji:"Fujifilm",
    phoenix:"Harman", lucky:"LUCKY"})[s.simulation.family];
  function caption(s) {
    return s.name.replace(/^(Kodak|Fujifilm|HARMAN|Lucky) /i,"").replace(/\s*\/\s*/g,"/").toUpperCase();
  }
  function resolve(settings) {
    const s = stock(settings.stock);
    const tuning = edges.normalizeTuning(s, settings.tuning[s.id]);
    return {...s, simulation: {...s.simulation, ...tuning,
      customInk: tuning.inkColor !== s.simulation.inkColor}};
  }
  // Coordinates in 0.01 mm match the measured edge glyphs.
  function geometry(photo, settings) {
    let width = photo.width || photo.img?.naturalWidth || 1;
    let height = photo.height || photo.img?.naturalHeight || 1;
    if (photo.turns % 2) [width, height] = [height, width];
    const vertical = settings.direction === "auto" ? height > width : settings.direction === "vertical";
    const aspect = vertical ? height / width : width / height;
    const medium = settings.format === "120";
    const slotH = medium ? 5600 : 2400;
    const slotW = slotH * (settings.crop === "full" ? aspect : medium ? 1 : 1.5);
    // A 35 mm strip has a 24 mm gate. Each 5.5 mm band leaves 0.68 mm
    // of black film between the inner perforation edge and the photograph.
    const pad = medium ? 60 : 100;
    const band = medium ? 260 : 550;
    const long = slotW + 2 * pad, cross = slotH + 2 * band;
    return {width, height, vertical, medium, slotH, slotW, pad, band, long, cross,
      w:vertical ? cross : long, h:vertical ? long : cross};
  }
  // Adapted from film-index-generator's film-frame-135.js. BH and KS perforations differ.
  function sprockets(c, g, movie) {
    const count = Math.max(1, Math.round(g.long / 475));
    const pitch = g.long / count;
    const w = Math.min(pitch * 0.65, movie ? 186 : 200);
    c.fillStyle = "#fff";
    for (const y of [203, g.cross - 482]) {
      for (let i = 0; i < count; i++) {
        const x = (i + 0.5) * pitch - w / 2;
        c.beginPath();
        if (movie) {
          c.moveTo(x, y + 35);
          c.bezierCurveTo(x + w*.28, y - 12, x + w*.72, y - 12, x + w, y + 35);
          c.lineTo(x + w, y + 244);
          c.bezierCurveTo(x + w*.72, y + 291, x + w*.28, y + 291, x, y + 244);
          c.closePath();
        } else c.roundRect(x, y, w, 279, 48);
        c.fill();
      }
    }
  }
  function strip(c, g, s, i) {
    const item = resolve(s);
    item.simulation.arrow = s.arrow === "auto" ? !g.vertical : s.arrow === "on";
    c.save();
    if (g.vertical) c.rotate(Math.PI/2);
    c.translate(-g.long/2,-g.cross/2);
    c.fillStyle = "#000";
    c.fillRect(0,0,g.long,g.cross);
    const options = {
      stock:item, is120:g.medium, edgeMarkW:g.slotW, edgeMarkGap:g.pad * 2, slotGap:g.pad * 2,
      stripPadX:g.pad, slotW:g.slotW, textH:210,
    };
    const position = s.increment ? i : 0;
    if (s.edges && edges.enabled(options)) {
      edges.draw(c,0,0,g.long,g.cross,{count:1,capacity:1,start:position},options);
    } else if (s.edges) {
      c.fillStyle = item.simulation.inkColor;
      c.font = 'bold 142px "Cascadia Mono", monospace';
      c.fillText(item.name.toUpperCase(), 120, 184, g.long - 240);
      c.fillText(String(item.simulation.frameStart + position), 120, g.cross - 72);
    }
    if (s.holes && !g.medium) sprockets(c,g,item.simulation.family === "movie");
    c.restore();
  }
  window.Film = {stocks, stock, filmBrand, caption, resolve, geometry, strip};
})();
