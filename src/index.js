// Travel Log 서버 (Cloudflare Workers). 화면 파일은 public/ 에서 정적 자산으로 나가고,
// /api/* 와 /media/* 만 이 코드가 처리해요.
import {json,bad,listTrips,findTrip,loadTrip,saveTrip,createTrip,migrate} from './lib/db.js';
import {adminCheck,allowed,ensureUser} from './lib/auth.js';
import {mediaUrl,adminMediaUrl} from './lib/media.js';
import {uid} from './lib/db.js';
import {SAMPLE_TRIP} from './lib/sample.js';
import {COLORS} from './lib/colors.js';

const readJson=async req=>{try{return await req.json()}catch{return null}};

// ---- 공개 API
async function publicTrips(env){
 return json({trips:await listTrips(env.DB,{publishedOnly:true})},200,{'cache-control':'public, max-age=60'});
}
async function publicTrip(env,slug){
 const t=await findTrip(env.DB,{slug});
 if(!t)return bad('공개된 여행이 없어요',404);
 return json({trip:await loadTrip(env.DB,t,{mediaUrl})},200,{'cache-control':'public, max-age=60'});
}

// ---- 관리자 API
async function adminTrips(req,env,user){
 if(req.method==='GET')return json({trips:await listTrips(env.DB,{userId:user.id})});
 if(req.method!=='POST')return bad('지원하지 않는 요청이에요',405);
 const b=(await readJson(req))||{};
 try{
  if(b.sample){
   let slug=SAMPLE_TRIP.slug,n=2;
   while(await env.DB.prepare('SELECT 1 FROM trips WHERE slug=?1').bind(slug).first())slug=`${SAMPLE_TRIP.slug}-${n++}`;
   return json({trip:await createTrip(env.DB,user.id,{...SAMPLE_TRIP,slug,published:0})},201);
  }
  const ndays=Math.max(1,Math.min(30,parseInt(b.days)||1));
  const t=await createTrip(env.DB,user.id,{title:b.title,slug:String(b.slug||'').trim(),subtitle:b.subtitle||'',map_key:b.map_key||'matsuyama',
   days:Array.from({length:ndays},(_,i)=>({date:'',color:COLORS[i%COLORS.length],stops:[]}))});
  return json({trip:t},201);
 }catch(e){return bad(e.message)}
}
async function adminTrip(req,env,user,id){
 const t=await findTrip(env.DB,{id,userId:user.id});
 if(!t)return bad('여행을 찾을 수 없어요',404);
 if(req.method==='GET')return json({trip:await loadTrip(env.DB,t,{withShots:true,mediaUrl:adminMediaUrl})});
 if(req.method==='PUT'){
  const b=await readJson(req);if(!b)return bad('저장할 내용을 읽지 못했어요');
  if(b.updated_at&&b.updated_at!==t.updated_at&&!b.force)return bad('다른 창에서 먼저 저장했어요. 새로고침해 주세요',409);
  try{await saveTrip(env.DB,t,b)}catch(e){return bad(e.message)}
  const fresh=await findTrip(env.DB,{id:t.id,userId:user.id});
  return json({trip:await loadTrip(env.DB,fresh,{withShots:true,mediaUrl:adminMediaUrl})});
 }
 if(req.method==='DELETE'){
  const {results}=await env.DB.prepare('SELECT r2_key FROM media WHERE trip_id=?1 AND r2_key IS NOT NULL').bind(t.id).all();
  if(env.MEDIA&&results.length)await env.MEDIA.delete(results.map(r=>r.r2_key));
  await env.DB.prepare('DELETE FROM trips WHERE id=?1').bind(t.id).run();
  return json({ok:true});
 }
 return bad('지원하지 않는 요청이에요',405);
}

// ---- 사진 올리기: 화면에서 줄인 JPEG를 그대로 받아 R2에 넣고, 위치·촬영 시각은 머리글로 받음
const MAX_UPLOAD=15*1024*1024;
const numH=(h,k,lim)=>{const v=parseFloat(h.get(k));return Number.isFinite(v)&&Math.abs(v)<=lim?v:null};
async function adminMedia(req,env,user,tripId,mediaId){
 const t=await findTrip(env.DB,{id:tripId,userId:user.id});
 if(!t)return bad('여행을 찾을 수 없어요',404);
 if(!env.MEDIA)return bad('사진 저장소(R2)가 연결되지 않았어요',500);
 if(req.method==='POST'&&!mediaId){
  const type=(req.headers.get('content-type')||'').split(';')[0];
  if(!/^image\/(jpeg|png|webp)$/.test(type))return bad('JPEG, PNG, WebP 사진만 올릴 수 있어요',415);
  const len=+req.headers.get('content-length')||0;if(len>MAX_UPLOAD)return bad('사진이 너무 커요 (15MB까지)',413);
  const buf=await req.arrayBuffer();if(!buf.byteLength||buf.byteLength>MAX_UPLOAD)return bad('사진을 읽지 못했어요');
  const h=req.headers,lat=numH(h,'x-lat',90),lng=numH(h,'x-lng',180);
  const taken=/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}(:\d{2})?$/.test(h.get('x-taken-at')||'')?h.get('x-taken-at'):null;
  const id=uid(),ext=type==='image/png'?'png':type==='image/webp'?'webp':'jpg',key=`${t.id}/${id}.${ext}`;
  await env.MEDIA.put(key,buf,{httpMetadata:{contentType:type}});
  const idx=(await env.DB.prepare('SELECT COALESCE(MAX(idx),-1)+1 AS n FROM media WHERE trip_id=?1').bind(t.id).first()).n;
  await env.DB.prepare('INSERT INTO media(id,trip_id,stop_id,idx,kind,r2_key,caption,taken_at,lat,lng) VALUES(?1,?2,NULL,?3,?4,?5,?6,?7,?8,?9)')
   .bind(id,t.id,idx,'photo',key,'',taken,lat!==null&&lng!==null?lat:null,lat!==null&&lng!==null?lng:null).run();
  return json({media:{id,kind:'photo',url:adminMediaUrl({r2_key:key}),scene:null,caption:'',duration:'',taken_at:taken,lat,lng}},201);
 }
 if(req.method==='DELETE'&&mediaId){
  const row=await env.DB.prepare('SELECT r2_key FROM media WHERE id=?1 AND trip_id=?2').bind(mediaId,t.id).first();
  if(!row)return bad('사진을 찾을 수 없어요',404);
  if(row.r2_key)await env.MEDIA.delete(row.r2_key);
  await env.DB.prepare('DELETE FROM media WHERE id=?1').bind(mediaId).run();
  return json({ok:true});
 }
 return bad('지원하지 않는 요청이에요',405);
}
// 관리자 화면용 사진 (공개 전에도 보임)
async function adminMediaFile(env,user,key){
 const row=await env.DB.prepare('SELECT 1 FROM media m JOIN trips t ON t.id=m.trip_id WHERE m.r2_key=?1 AND t.user_id=?2').bind(key,user.id).first();
 if(!row||!env.MEDIA)return new Response('Not found',{status:404});
 const obj=await env.MEDIA.get(key);if(!obj)return new Response('Not found',{status:404});
 const h=new Headers();obj.writeHttpMetadata(h);h.set('etag',obj.httpEtag);h.set('cache-control','private, max-age=86400');
 return new Response(obj.body,{headers:h});
}

// ---- R2 사진·영상 (공개한 여행 것만)
async function media(env,key){
 if(!key||!env.MEDIA)return new Response('Not found',{status:404});
 const row=await env.DB.prepare('SELECT t.published FROM media m JOIN trips t ON t.id=m.trip_id WHERE m.r2_key=?1').bind(key).first();
 if(!row||!row.published)return new Response('Not found',{status:404});
 const obj=await env.MEDIA.get(key);if(!obj)return new Response('Not found',{status:404});
 const h=new Headers();obj.writeHttpMetadata(h);h.set('etag',obj.httpEtag);h.set('cache-control','public, max-age=31536000, immutable');
 return new Response(obj.body,{headers:h});
}

export default{
 async fetch(req,env){
  const url=new URL(req.url),p=url.pathname;
  try{
   if(p==='/api/trips'&&req.method==='GET')return publicTrips(env);
   let m=p.match(/^\/api\/trips\/([^/]+)$/);
   if(m&&req.method==='GET')return publicTrip(env,decodeURIComponent(m[1]));
   if(p.startsWith('/api/admin/')){
    const {email,reason}=await adminCheck(req,env);
    if(!email)return bad('관리자 로그인이 필요해요: '+reason,401);
    if(!allowed(email,env))return bad(`관리자 권한이 없어요 (${email}). ADMIN_EMAILS에 이 이메일을 넣어 주세요`,403);
    await migrate(env.DB);
    const user=await ensureUser(env.DB,email);
    if(p==='/api/admin/me')return json({user});
    if(p==='/api/admin/trips')return adminTrips(req,env,user);
    m=p.match(/^\/api\/admin\/trips\/([^/]+)$/);
    if(m)return adminTrip(req,env,user,decodeURIComponent(m[1]));
    m=p.match(/^\/api\/admin\/trips\/([^/]+)\/media(?:\/([^/]+))?$/);
    if(m)return adminMedia(req,env,user,decodeURIComponent(m[1]),m[2]&&decodeURIComponent(m[2]));
    if(p.startsWith('/api/admin/media/')&&req.method==='GET')return adminMediaFile(env,user,decodeURIComponent(p.slice(17)));
    return bad('없는 주소예요',404);
   }
   if(p.startsWith('/api/'))return bad('없는 주소예요',404);
   if(p.startsWith('/media/')&&req.method==='GET')return media(env,decodeURIComponent(p.slice(7)));
   return env.ASSETS.fetch(req);
  }catch(e){
   console.error(e);
   return bad('서버에서 문제가 생겼어요. 잠시 뒤 다시 시도해 주세요',500);
  }
 }
};
