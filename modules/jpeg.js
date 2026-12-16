(() => {
  "use strict";
  // Build a new EXIF block from the editable fields only. Never carry GPS or thumbnails across.
  function tags(m) {
    const zero = {}, exif = {};
    const {ImageIFD:I, ExifIFD:E} = piexif;
    function ascii(section, key, value) {
      if (!value) return;
      if (!/^[\x20-\x7E]+$/.test(value)) throw Error("JPEG 的 EXIF 器材字段仅支持英文、数字和半角符号");
      section[key] = value;
    }
    ascii(zero,I.Make,m.make || m.brand);
    ascii(zero,I.Model,m.model);
    ascii(exif,E.LensModel,m.lens);
    for (const [key,label,match] of [
      [E.FNumber,"光圈",/^(?:f\/?)?\s*(\d+(?:\.\d+)?)$/i.exec(m.aperture.trim())],
      [E.FocalLength,"焦距",/^(\d+(?:\.\d+)?)\s*(?:mm)?$/i.exec(m.focal.trim())],
      [E.ExposureTime,"快门",/^(\d+(?:\.\d+)?)(?:\/(\d+))?\s*s?$/i.exec(m.shutter.trim())]
    ]) {
      const raw=key===E.FNumber?m.aperture:key===E.FocalLength?m.focal:m.shutter;
      if (!raw.trim()) continue;
      const numerator=Math.round(Number(match?.[1])*10000);
      const denominator=Number(match?.[2] || 1)*10000;
      if (!numerator || numerator>0xffffffff || !denominator || denominator>0xffffffff) throw Error(`无法写入 ${label}：${raw}`);
      exif[key]=[numerator,denominator];
    }
    if (m.iso) {
      const iso=Number(/^(?:ISO\s*)?(\d+)$/i.exec(m.iso.trim())?.[1]);
      if (!iso || iso>65535) throw Error("EXIF 的 ISO 数值需在 1 到 65535 之间");
      exif[E.ISOSpeedRatings]=iso;
    }
    if (m.date) {
      const date=/^(\d{4})[.:/-](\d{2})[.:/-](\d{2})$/.exec(m.date.trim());
      if (!date || !Number.isFinite(Date.parse(date.slice(1).join("-"))) ||
          new Date(date.slice(1).join("-")).toISOString().slice(0,10)!==date.slice(1).join("-")) {
        throw Error("EXIF 日期格式为 YYYY.MM.DD");
      }
      exif[E.DateTimeOriginal]=date.slice(1).join(":")+" "+(m.time || "00:00:00");
    }
    return {"0th":zero,Exif:exif};
  }
  window.writePhotoExif = (blob,meta) => {
    // Both export encoders produce a fresh JPEG with no EXIF. Insert APP1
    // after SOI without materializing a base64 copy of the compressed image.
    const raw=piexif.dump(tags(meta));
    if (raw.length+2>65535) throw Error("EXIF 内容过长，请缩短器材信息");
    const header=new Uint8Array(4+raw.length);
    header.set([0xff,0xe1]);
    new DataView(header.buffer).setUint16(2,raw.length+2);
    for (let i=0;i<raw.length;i++) header[i+4]=raw.charCodeAt(i);
    return new Blob([blob.slice(0,2),header,blob.slice(2)],{type:"image/jpeg"});
  };
})();
