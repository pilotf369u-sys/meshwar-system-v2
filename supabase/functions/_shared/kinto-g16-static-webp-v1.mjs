function byteString(a,start,length){
 return String.fromCharCode(...a.subarray(start,start+length));
}
export function webpDimensions(data){
 if(data.length<30||byteString(data,0,4)!=='RIFF'||byteString(data,8,4)!=='WEBP')throw Error('INVALID_WEBP');
 // The RIFF container size must equal its actual total length.
 const size=new DataView(data.buffer,data.byteOffset,data.byteLength).getUint32(4,true);
 if(size+8!==data.length)throw Error('INVALID_WEBP_LENGTH');
 // The browser uploads an opaque canvas export: exactly one still-image chunk.
 const chunkSize=new DataView(data.buffer,data.byteOffset,data.byteLength).getUint32(16,true);
 if(20+chunkSize+(chunkSize%2)!==data.length||(chunkSize%2&&data[data.length-1]!==0))
  throw Error('INVALID_WEBP_LENGTH');
 const type=byteString(data,12,4);let width=0,height=0;
 if(type==='VP8L'&&chunkSize>5&&data[20]===0x2f&&(data[24]&0xe0)===0){
  width=1+data[21]+((data[22]&0x3f)<<8);
  height=1+(data[22]>>6)+(data[23]<<2)+((data[24]&0x0f)<<10);
 }else if(type==='VP8 '&&chunkSize>10&&(data[20]&1)===0&&data[23]===0x9d&&data[24]===0x01&&data[25]===0x2a){
  width=(data[26]+(data[27]<<8))&0x3fff;
  height=(data[28]+(data[29]<<8))&0x3fff;
 }else throw Error('UNSUPPORTED_WEBP_CONTAINER');
 if(width<1||height<1||width>1200||height>1200)throw Error('IMAGE_DIMENSIONS_INVALID');
 return {width,height};
}
