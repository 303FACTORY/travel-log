// Travel Log 서버 (Cloudflare Workers). 화면 파일은 public/ 에서 정적 자산으로 나가고,
// /api/* 와 /media/* 만 이 코드가 처리해요.
import {json,bad,listTrips,findTrip,loadTrip,saveTrip,createTrip,migrate} from './lib/db.js';
import {adminCheck,allowed,ensureUser} from './lib/auth.js';
import {mediaUrl} from './lib/media.js';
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
 if(req.method==='GET')return json({trip:await loadTrip(env.DB,t,{withShots:true,mediaUrl})});
 if(req.method==='PUT'){
  const b=await readJson(req);if(!b)return bad('저장할 내용을 읽지 못했어요');
  if(b.updated_at&&b.updated_at!==t.updated_at&&!b.force)return bad('다른 창에서 먼저 저장했어요. 새로고침해 주세요',409);
  try{await saveTrip(env.DB,t,b)}catch(e){return bad(e.message)}
  const fresh=await findTrip(env.DB,{id:t.id,userId:user.id});
  return json({trip:await loadTrip(env.DB,fresh,{withShots:true,mediaUrl})});
 }
 if(req.method==='DELETE'){
  const {results}=await env.DB.prepare('SELECT r2_key FROM media WHERE trip_id=?1 AND r2_key IS NOT NULL').bind(t.id).all();
  if(env.MEDIA&&results.length)await env.MEDIA.delete(results.map(r=>r.r2_key));
  await env.DB.prepare('DELETE FROM trips WHERE id=?1').bind(t.id).run();
  return json({ok:true});
 }
 return bad('지원하지 않는 요청이에요',405);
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
