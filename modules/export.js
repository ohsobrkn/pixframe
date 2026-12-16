(() => {
  "use strict";
  // Limit the working canvas, not the final photograph.
  const TILE_WIDTH = 4096;
  const BAND_PIXELS = 2 * 1024 * 1024;
  const NATIVE_PIXELS = 16 * 1024 * 1024;

  async function* bands(photo,settings,index,edge,width,height,progress) {
    const canvas=document.createElement("canvas");
    const rows=Math.max(1,Math.min(512,Math.floor(BAND_PIXELS/width)));
    try {
      for (let y=0;y<height;y+=rows) {
        const h=Math.min(rows,height-y);
        let pixels=width>TILE_WIDTH ? new Uint8Array(width*h*4) : null;
        for (let x=0;x<width;x+=TILE_WIDTH) {
          const w=Math.min(TILE_WIDTH,width-x);
          Frame.render(canvas,photo,settings,index,edge,{x,y,width:w,height:h});
          const c=canvas.getContext("2d");
          const {data}=c.getImageData(0,0,w,h);
          if (c.isContextLost?.()) throw Error("绘图内存不足，请关闭其他页面后重试");
          if (w===width) pixels=data;
          else for (let row=0;row<h;row++) {
            pixels.set(data.subarray(row*w*4,(row+1)*w*4),(row*width+x)*4);
          }
        }
        yield pixels;
        progress(Math.floor((y+h)*100/height));
        await new Promise(resolve=>setTimeout(resolve,0));
      }
    } finally {
      canvas.width=canvas.height=1;
    }
  }

  async function jpeg(source,width,height,quality) {
    const encoder=await openJpegStream(width,height,quality);
    const parts=[];
    try {
      for await (const pixels of source) parts.push(encoder.encode_strip(pixels));
      parts.push(encoder.finish());
      return new Blob(parts,{type:"image/jpeg"});
    } finally {
      encoder.free();
    }
  }

  const crcTable=Uint32Array.from({length:256},(_,v)=>{
    for (let i=0;i<8;i++) v=(v>>>1)^((v&1)?0xedb88320:0);
    return v;
  });
  function chunk(type,data=new Uint8Array()) {
    const bytes=new Uint8Array(12+data.length), view=new DataView(bytes.buffer);
    view.setUint32(0,data.length);
    bytes.set(new TextEncoder().encode(type),4);
    bytes.set(data,8);
    let crc=0xffffffff;
    for (let i=4;i<bytes.length-4;i++) crc=crcTable[(crc^bytes[i])&255]^(crc>>>8);
    view.setUint32(bytes.length-4,crc^0xffffffff);
    return bytes;
  }
  // PNG Sub filtering runs across the entire row, including horizontal tile boundaries.
  function scanlines(pixels,width) {
    const stride=width*4, rows=new Uint8Array(pixels.length+pixels.length/stride);
    let out=0;
    for (let row=0;row<pixels.length;row+=stride) {
      rows[out++]=1;
      rows.set(pixels.subarray(row,row+4),out);
      out+=4;
      for (let i=row+4;i<row+stride;i++) rows[out++]=pixels[i]-pixels[i-4];
    }
    return rows;
  }
  async function png(source,width,height) {
    const header=new Uint8Array(13), view=new DataView(header.buffer);
    view.setUint32(0,width);
    view.setUint32(4,height);
    header.set([8,6],8);
    const parts=[new Uint8Array([137,80,78,71,13,10,26,10]),chunk("IHDR",header)];
    const zlib=new fflate.Zlib({level:2},bytes=>parts.push(chunk("IDAT",bytes)));
    for await (const pixels of source) zlib.push(scanlines(pixels,width));
    zlib.push(new Uint8Array(),true);
    parts.push(chunk("IEND"));
    return new Blob(parts,{type:"image/png"});
  }

  async function encode(photo,settings,index,edge,type,quality,progress) {
    const [width,height]=Frame.dimensions(photo,settings,edge);
    const large=width*height>NATIVE_PIXELS || Math.max(width,height)>8192;
    if (!large || type==="webp") {
      const canvas=document.createElement("canvas");
      try {
        Frame.render(canvas,photo,settings,index,edge);
        const blob=await new Promise(resolve=>canvas.toBlob(resolve,"image/"+type,quality));
        if (blob?.size && blob.type==="image/"+type) return blob;
        if (type==="webp") throw Error("浏览器无法编码此尺寸的 WebP，请改用 JPEG 或 PNG");
      } finally {
        canvas.width=canvas.height=1;
      }
    }
    const source=bands(photo,settings,index,edge,width,height,progress);
    return type==="jpeg" ? jpeg(source,width,height,quality) : png(source,width,height);
  }
  window.FrameExport={encode};
})();
