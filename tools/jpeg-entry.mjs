import init, {StreamingJpegEncoder, WasmColorType} from "jpeg-encoder-wasm";
import bytes from "jpeg-encoder-wasm/jpeg_encoder_bg.wasm";

window.openJpegStream = async (width,height,quality) => {
  await init(bytes);
  return new StreamingJpegEncoder(width,height,WasmColorType.Rgba,{
    quality:Math.round(quality*100), chromaSubsampling:"average", dpi:96
  });
};
