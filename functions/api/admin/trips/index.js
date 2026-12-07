import {json,bad,listTrips,createTrip} from '../../../_lib/db.js';
import {SAMPLE_TRIP} from '../../../_lib/sample.js';
import {COLORS} from '../../../_lib/colors.js';

export async function onRequestGet({env,data}){
 return json({trips:await listTrips(env.DB,{userId:data.user.id})});
}
// 새 여행 만들기. {sample:true}면 마쓰야마 샘플을 넣어 줌
export async function onRequestPost({env,data,request}){
 let b={};try{b=await request.json()}catch{}
 try{
  if(b.sample){
   let slug=SAMPLE_TRIP.slug,n=2;while(await env.DB.prepare('SELECT 1 FROM trips WHERE slug=?1').bind(slug).first())slug=`${SAMPLE_TRIP.slug}-${n++}`;
   const t=await createTrip(env.DB,data.user.id,{...SAMPLE_TRIP,slug,published:0});
   return json({trip:t},201);
  }
  const ndays=Math.max(1,Math.min(30,parseInt(b.days)||1));
  const t=await createTrip(env.DB,data.user.id,{title:b.title,slug:String(b.slug||'').trim(),subtitle:b.subtitle||'',map_key:b.map_key||'matsuyama',days:Array.from({length:ndays},(_,i)=>({date:'',color:COLORS[i%COLORS.length],stops:[]}))});
  return json({trip:t},201);
 }catch(e){return bad(e.message)}
}
