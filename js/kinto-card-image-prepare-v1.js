/* KINTO card-image preparation v1. No storage, no upload, no order access.
 * Pure validation plus browser-only image compression. Never persist PAN/OTP/CVV.
 */
(function(root,factory){const api=factory();if(typeof module==='object'&&module.exports)module.exports=api;if(root)root.KintoCardImagePrepareV1=api;})(typeof globalThis!=='undefined'?globalThis:null,function(){
'use strict';
const ACCEPTED=Object.freeze(['image/jpeg','image/png','image/webp']);
const MAX_SOURCE_BYTES=5*1024*1024,MAX_EDGE=1200,MAX_OUTPUT_BYTES=200*1024;
function validate(file){
 if(!file||!ACCEPTED.includes(file.type))throw Error('UNSUPPORTED_CARD_IMAGE_TYPE');
 if(!Number.isSafeInteger(file.size)||file.size<=0||file.size>MAX_SOURCE_BYTES)throw Error('CARD_IMAGE_SOURCE_SIZE');
 return true;
}
function scaledDimensions(w,h,maxEdge=MAX_EDGE){
 if(!Number.isFinite(w)||!Number.isFinite(h)||w<1||h<1)throw Error('INVALID_IMAGE_DIMENSIONS');
 const ratio=Math.min(1,maxEdge/Math.max(w,h));return {width:Math.max(1,Math.round(w*ratio)),height:Math.max(1,Math.round(h*ratio))};
}
async function stripWebpMetadata(blob){
 const bytes=new Uint8Array(await blob.arrayBuffer()),header=new DataView(bytes.buffer);
 const tag=offset=>String.fromCharCode(...bytes.subarray(offset,offset+4));
 if(bytes.length<20||tag(0)!=='RIFF'||tag(8)!=='WEBP'||header.getUint32(4,true)!==bytes.length-8)
  throw Error('CARD_IMAGE_ENCODING_INVALID');
 let image;
 for(let offset=12;offset<bytes.length;){
  if(offset+8>bytes.length)throw Error('CARD_IMAGE_ENCODING_INVALID');
  const name=tag(offset),size=header.getUint32(offset+4,true),end=offset+8+size+size%2;
  if(end>bytes.length)throw Error('CARD_IMAGE_ENCODING_INVALID');
  if(name==='VP8 '||name==='VP8L'){
   if(image)throw Error('CARD_IMAGE_ENCODING_INVALID');
   image=bytes.subarray(offset,end);
  }else if(!['VP8X','ICCP','EXIF','XMP '].includes(name))throw Error('CARD_IMAGE_ENCODING_INVALID');
  offset=end;
 }
 if(!image)throw Error('CARD_IMAGE_ENCODING_INVALID');
 if(image.length===bytes.length-12)return blob;
 const riff=bytes.slice(0,12);
 new DataView(riff.buffer).setUint32(4,image.length+4,true);
 return new Blob([riff,image],{type:'image/webp'});
}
async function prepare(file,win,masks){
 if(!Array.isArray(masks)||masks.length>12||masks.some(mask=>
  ![mask.x,mask.y,mask.width,mask.height].every(Number.isInteger)||
  mask.x<0||mask.y<0||mask.width<1||mask.height<1||
  mask.x+mask.width>100||mask.y+mask.height>100))throw Error('CARD_IMAGE_REDACTION_REQUIRED');
 validate(file);
 if(!win?.createImageBitmap||!win.document?.createElement)throw Error('IMAGE_PREPARE_UNSUPPORTED');
 const bitmap=await win.createImageBitmap(file);let canvas;
 try{
  const {width,height}=scaledDimensions(bitmap.width,bitmap.height);
  canvas=win.document.createElement('canvas');canvas.width=width;canvas.height=height;
  const context=canvas.getContext('2d',{alpha:false});if(!context)throw Error('CANVAS_UNAVAILABLE');
  context.fillStyle='#fff';context.fillRect(0,0,width,height);context.drawImage(bitmap,0,0,width,height);
  context.fillStyle='#000';
  for(const mask of masks){
   const left=Math.floor(width*mask.x/100),top=Math.floor(height*mask.y/100);
   const right=Math.ceil(width*(mask.x+mask.width)/100),bottom=Math.ceil(height*(mask.y+mask.height)/100);
   context.fillRect(left,top,right-left,bottom-top);
  }
  // Resize only the already masked pixels if reducing quality alone is insufficient.
  const output=win.document.createElement('canvas');
  for(const edge of [MAX_EDGE,960,768,600,480]){
   if(edge!==MAX_EDGE&&edge>=Math.max(width,height))continue;
   let frame=canvas;
   if(edge!==MAX_EDGE){
    const size=scaledDimensions(width,height,edge);
    output.width=size.width;output.height=size.height;
    const ctx=output.getContext('2d',{alpha:false});if(!ctx)throw Error('CANVAS_UNAVAILABLE');
    ctx.drawImage(canvas,0,0,size.width,size.height);frame=output;
   }
   for(const quality of [0.82,0.7,0.58,0.46]){
    const encoded=await new Promise(resolve=>frame.toBlob(resolve,'image/webp',quality));
    if(encoded?.type!=='image/webp')throw Error('CARD_IMAGE_ENCODING_INVALID');
    const blob=await stripWebpMetadata(encoded);
    if(blob.size<=MAX_OUTPUT_BYTES)return blob;
   }
  }
  throw Error('CARD_IMAGE_TOO_LARGE_AFTER_COMPRESSION');
 }finally{bitmap.close?.();if(canvas){canvas.width=0;canvas.height=0}}
}
return Object.freeze({validate,scaledDimensions,prepare,ACCEPTED,MAX_SOURCE_BYTES,MAX_EDGE,MAX_OUTPUT_BYTES});
});
