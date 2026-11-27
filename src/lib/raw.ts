import type { Img } from './engine/types';
export const rawExtensions = /\.(dng|cr2|cr3|crw|nef|nrw|arw|sr2|srf|raf|rw2|rwl|orf|ori|pef|srw|iiq|3fr|fff|mrw|x3f|mos|mef|erf|kdc|dcr)$/i;
export async function decodeRaw(file: File): Promise<Img> {
 const { FlashRaw }=await import('flashraw');
 const raw=await FlashRaw.open(file);
 try {
 const f=await raw.decode({output:'linear-rgb',backend:'cpu',noiseReduction:'off',lumaNoiseReduction:0,chromaNoiseReduction:0,tone:'linear',whiteBalance:'as-shot',exposure:0,blackPoint:0,whitePoint:1,colorSpace:'srgb',previewFallback:false,corruptionPolicy:'strict'});
 if(f.source!=='sensor'||!(f.data instanceof Float32Array)||f.channels!==3||f.data.length!==f.width*f.height*3) throw new Error('Expected genuine linear RGB sensor data');
 const w=f.width,h=f.height,o=f.orientation;
 const width=o>=5&&o<=8?h:w,height=o>=5&&o<=8?w:h;
 const data=new Float32Array(width*height*3);
 for(let y=0;y<h;y++) for(let x=0;x<w;x++){
 let a=x,b=y;
 switch(o){case 2:a=w-1-x;break;case 3:a=w-1-x;b=h-1-y;break;case 4:b=h-1-y;break;case 5:a=y;b=x;break;case 6:a=h-1-y;b=x;break;case 7:a=h-1-y;b=w-1-x;break;case 8:a=y;b=w-1-x;break;}
 const i=(y*w+x)*3,j=(b*width+a)*3;
 data[j]=f.data[i];data[j+1]=f.data[i+1];data[j+2]=f.data[i+2];
 }
 return {width,height,data};
 } finally {raw.close();}
}
