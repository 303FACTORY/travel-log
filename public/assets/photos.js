// 사진 올리기 도우미: 사진에서 위치·촬영 시각을 읽고, 웹용 크기로 줄여요.
// 줄인 사진에는 위치 정보가 남지 않아요 (위치는 따로 저장해서 핀에만 씀).
import exifr from '/vendor/exifr/lite.esm.js';

const MAX=2048;
const pad=n=>String(n).padStart(2,'0');
// "2026:12:27 14:10:05" → "2026-12-27T14:10:05" (찍은 곳 현지 시각 그대로)
function exifTime(v){
 if(!v)return null;
 if(v instanceof Date&&!isNaN(v))return `${v.getFullYear()}-${pad(v.getMonth()+1)}-${pad(v.getDate())}T${pad(v.getHours())}:${pad(v.getMinutes())}:${pad(v.getSeconds())}`;
 const m=/^(\d{4})[:-](\d{2})[:-](\d{2})[ T](\d{2}):(\d{2})(?::(\d{2}))?/.exec(String(v));
 return m?`${m[1]}-${m[2]}-${m[3]}T${m[4]}:${m[5]}:${m[6]||'00'}`:null;
}
export async function readMeta(file){
 let lat=null,lng=null,taken=null;
 try{const e=await exifr.parse(file,{tiff:true,exif:true,gps:true,xmp:false,icc:false,iptc:false,reviveValues:false});
  if(e){const la=e.latitude,lo=e.longitude;if(Number.isFinite(la)&&Number.isFinite(lo)&&!(la===0&&lo===0)){lat=+la.toFixed(6);lng=+lo.toFixed(6)}
   taken=exifTime(e.DateTimeOriginal||e.CreateDate||e.DateTime)}}catch{}
 if(!taken&&file.lastModified){taken=exifTime(new Date(file.lastModified))}
 return{lat,lng,taken};
}
export async function shrink(file){
 const url=URL.createObjectURL(file);
 try{
  const img=new Image();img.decoding='async';img.src=url;
  try{await img.decode()}catch{throw new Error(/heic|heif/i.test(file.type+file.name)?'이 브라우저는 아이폰 HEIC 사진을 못 열어요. Safari로 올리거나 JPEG로 내보내 주세요':'사진을 열지 못했어요')}
  const k=Math.min(1,MAX/Math.max(img.naturalWidth,img.naturalHeight));
  const c=document.createElement('canvas');c.width=Math.round(img.naturalWidth*k);c.height=Math.round(img.naturalHeight*k);
  c.getContext('2d').drawImage(img,0,0,c.width,c.height);
  return await new Promise((res,rej)=>c.toBlob(b=>b?res(b):rej(new Error('사진을 줄이지 못했어요')),'image/jpeg',0.85));
 }finally{URL.revokeObjectURL(url)}
}
// 두 점 사이 거리 (미터)
export function meters(a,b){const R=6371000,r=Math.PI/180,dLa=(b.lat-a.lat)*r,dLo=(b.lng-a.lng)*r;
 const h=Math.sin(dLa/2)**2+Math.cos(a.lat*r)*Math.cos(b.lat*r)*Math.sin(dLo/2)**2;return 2*R*Math.asin(Math.sqrt(h))}
// Day 날짜 글자("12.27 일", "2026-12-27")에서 월·일 꺼내기
export function dayMD(s){const m=/(?:\d{4}[.\-/])?(\d{1,2})[.\-/](\d{1,2})/.exec(s||'');return m?`${+m[1]}.${+m[2]}`:null}
export const takenMD=t=>t?`${+t.slice(5,7)}.${+t.slice(8,10)}`:null;
export const takenHM=t=>t?t.slice(11,16):'';
