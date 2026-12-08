// D1 읽기·쓰기 공용 함수
export const uid=()=>crypto.randomUUID();
export const json=(data,status=200,headers={})=>new Response(JSON.stringify(data),{status,headers:{'content-type':'application/json; charset=utf-8','cache-control':'no-store',...headers}});
export const bad=(msg,status=400)=>json({error:msg},status);
export const SLUG_RE=/^[a-z0-9](?:[a-z0-9-]{0,58}[a-z0-9])?$/;
const COLOR_RE=/^#[0-9a-fA-F]{6}$/;
const str=(v,max=2000)=>String(v??'').slice(0,max);
const num=v=>{const n=Number(v);return Number.isFinite(n)?n:null};

// 새로 추가된 표는 처음 요청 때 자동으로 만들어요 (DB에 따로 명령을 안 돌려도 되게)
let migrated=false;
export async function migrate(db){
 if(migrated)return;
 await db.batch([
  db.prepare(`CREATE TABLE IF NOT EXISTS prep_items (id TEXT PRIMARY KEY, trip_id TEXT NOT NULL REFERENCES trips(id) ON DELETE CASCADE, idx INTEGER NOT NULL, category TEXT NOT NULL DEFAULT '', text TEXT NOT NULL, done INTEGER NOT NULL DEFAULT 0)`),
  db.prepare('CREATE INDEX IF NOT EXISTS prep_trip ON prep_items(trip_id, idx)')
 ]);
 migrated=true;
}

const tripCols='id,user_id,slug,title,subtitle,map_key,published,created_at,updated_at';
const pubTrip=t=>({id:t.id,slug:t.slug,title:t.title,subtitle:t.subtitle,map_key:t.map_key,published:!!t.published,created_at:t.created_at,updated_at:t.updated_at});

export async function listTrips(db,{userId,publishedOnly}){
 const where=publishedOnly?'t.published=1':'t.user_id=?1';
 const q=`SELECT ${tripCols.split(',').map(c=>'t.'+c).join(',')},
  (SELECT COUNT(*) FROM days d WHERE d.trip_id=t.id) AS day_count,
  (SELECT COUNT(*) FROM stops s WHERE s.trip_id=t.id) AS stop_count,
  (SELECT COUNT(*) FROM media m WHERE m.trip_id=t.id) AS media_count,
  b.min_lat,b.max_lat,b.min_lng,b.max_lng
  FROM trips t LEFT JOIN (SELECT trip_id,MIN(lat) AS min_lat,MAX(lat) AS max_lat,MIN(lng) AS min_lng,MAX(lng) AS max_lng FROM stops WHERE lat IS NOT NULL AND lng IS NOT NULL GROUP BY trip_id) b ON b.trip_id=t.id WHERE ${where} ORDER BY t.updated_at DESC`;
 const st=publishedOnly?db.prepare(q):db.prepare(q).bind(userId);
 const {results}=await st.all();
 return results.map(t=>{const has=t.min_lat!=null;return{...pubTrip(t),day_count:t.day_count,stop_count:t.stop_count,media_count:t.media_count,
  ...(has?{min_lat:t.min_lat,max_lat:t.max_lat,min_lng:t.min_lng,max_lng:t.max_lng,center_lat:(t.min_lat+t.max_lat)/2,center_lng:(t.min_lng+t.max_lng)/2}:{})}});
}

export async function findTrip(db,{id,slug,userId}){
 const st=id?db.prepare(`SELECT ${tripCols} FROM trips WHERE id=?1 AND user_id=?2`).bind(id,userId):db.prepare(`SELECT ${tripCols} FROM trips WHERE slug=?1 AND published=1`).bind(slug);
 return st.first();
}

// 여행 전체를 날짜 → 장소 → 사진(+촬영 계획) 형태로 읽기
export async function loadTrip(db,trip,{withShots=false,mediaUrl=m=>m.url}={}){
 const [days,stops,media,shots]=await db.batch([
  db.prepare('SELECT id,idx,date,color FROM days WHERE trip_id=?1 ORDER BY idx').bind(trip.id),
  db.prepare('SELECT id,day_id,idx,time,name,name_local,lat,lng,label_side,note FROM stops WHERE trip_id=?1 ORDER BY idx').bind(trip.id),
  db.prepare('SELECT id,stop_id,idx,kind,r2_key,url,scene,caption,duration,taken_at,lat,lng FROM media WHERE trip_id=?1 ORDER BY idx,created_at').bind(trip.id),
  withShots?db.prepare('SELECT sh.id,sh.stop_id,sh.idx,sh.text,sh.done FROM shots sh JOIN stops s ON s.id=sh.stop_id WHERE s.trip_id=?1 ORDER BY sh.idx').bind(trip.id):db.prepare('SELECT 1 WHERE 0')
 ]);
 const prep=withShots?(await db.prepare('SELECT id,category,text,done FROM prep_items WHERE trip_id=?1 ORDER BY idx').bind(trip.id).all()).results.map(r=>({id:r.id,category:r.category,text:r.text,done:!!r.done})):null;
 const byStop=new Map();
 const stopMap=new Map(stops.results.map(s=>[s.id,{id:s.id,time:s.time,name:s.name,name_local:s.name_local,lat:s.lat,lng:s.lng,label_side:s.label_side,note:s.note,media:[],...(withShots?{shots:[]}:{})}]));
 const unassigned=[];
 for(const m of media.results){const o={id:m.id,kind:m.kind,url:mediaUrl(m),scene:m.scene,caption:m.caption,duration:m.duration,taken_at:m.taken_at,lat:m.lat,lng:m.lng};const s=m.stop_id&&stopMap.get(m.stop_id);s?s.media.push(o):unassigned.push(o)}
 if(withShots)for(const sh of shots.results){const s=stopMap.get(sh.stop_id);s&&s.shots.push({id:sh.id,text:sh.text,done:!!sh.done})}
 for(const s of stops.results){if(!byStop.has(s.day_id))byStop.set(s.day_id,[]);byStop.get(s.day_id).push(stopMap.get(s.id))}
 return{...pubTrip(trip),days:days.results.map(d=>({id:d.id,date:d.date,color:d.color,stops:byStop.get(d.id)||[]})),...(withShots?{unassigned_media:unassigned,prep}:{})};
}

// 관리자 저장: 날짜·장소·촬영 계획을 통째로 받아서 맞춰 넣기 (사진은 따로 관리, 장소 연결만 유지)
export async function saveTrip(db,trip,body){
 const stmts=[];
 const title=str(body.title,120).trim()||trip.title;
 const slug=body.slug!==undefined?str(body.slug,60).trim():trip.slug;
 if(!SLUG_RE.test(slug))throw new Error('주소(slug)는 영어 소문자, 숫자, 하이픈만 쓸 수 있어요');
 if(slug!==trip.slug){const dup=await db.prepare('SELECT 1 FROM trips WHERE slug=?1 AND id<>?2').bind(slug,trip.id).first();if(dup)throw new Error('이미 쓰고 있는 주소예요')}
 stmts.push(db.prepare(`UPDATE trips SET title=?1,subtitle=?2,slug=?3,map_key=?4,published=?5,updated_at=datetime('now') WHERE id=?6`).bind(title,str(body.subtitle,200),slug,str(body.map_key||trip.map_key,40),body.published?1:0,trip.id));
 const days=Array.isArray(body.days)?body.days.slice(0,60):[];
 const dayIds=[],stopIds=[];
 const owned=async(table,ids)=>{if(!ids.length)return new Set();const {results}=await db.prepare(`SELECT id FROM ${table} WHERE trip_id=?1`).bind(trip.id).all();return new Set(results.map(r=>r.id))};
 const allIds=days.flatMap(d=>[d.id,...(d.stops||[]).map(s=>s.id)]).filter(Boolean);
 const mine=new Set([...(await owned('days',allIds)),...(await owned('stops',allIds))]);
 // 다른 여행의 id를 덮어쓰지 않도록: 이미 존재하는데 내 것이 아닌 id면 새로 발급
 const taken=allIds.length?new Set((await db.prepare(`SELECT id FROM days WHERE id IN (SELECT value FROM json_each(?1)) UNION SELECT id FROM stops WHERE id IN (SELECT value FROM json_each(?1))`).bind(JSON.stringify(allIds)).all()).results.map(r=>r.id)):new Set();
 const safeId=id=>(typeof id==='string'&&id.length<=64&&(!taken.has(id)||mine.has(id)))?id:uid();
 let hasMedia=false;const listed=[];
 days.forEach((d,di)=>{
  const dayId=safeId(d.id);dayIds.push(dayId);
  stmts.push(db.prepare(`INSERT INTO days(id,trip_id,idx,date,color) VALUES(?1,?2,?3,?4,?5) ON CONFLICT(id) DO UPDATE SET idx=excluded.idx,date=excluded.date,color=excluded.color`).bind(dayId,trip.id,di,str(d.date,40),COLOR_RE.test(d.color)?d.color:'#ef6c00'));
  (Array.isArray(d.stops)?d.stops.slice(0,200):[]).forEach((s,si)=>{
   const lat=num(s.lat),lng=num(s.lng);if(lat===null||lng===null||Math.abs(lat)>90||Math.abs(lng)>180)return;
   const stopId=safeId(s.id);stopIds.push(stopId);
   stmts.push(db.prepare(`INSERT INTO stops(id,trip_id,day_id,idx,time,name,name_local,lat,lng,label_side,note) VALUES(?1,?2,?3,?4,?5,?6,?7,?8,?9,?10,?11)
    ON CONFLICT(id) DO UPDATE SET day_id=excluded.day_id,idx=excluded.idx,time=excluded.time,name=excluded.name,name_local=excluded.name_local,lat=excluded.lat,lng=excluded.lng,label_side=excluded.label_side,note=excluded.note`)
    .bind(stopId,trip.id,dayId,si,str(s.time,5),str(s.name,120).trim()||'새 장소',str(s.name_local,120),lat,lng,s.label_side==='l'?'l':'',str(s.note,4000)));
   stmts.push(db.prepare('DELETE FROM shots WHERE stop_id=?1').bind(stopId));
   (Array.isArray(s.shots)?s.shots.slice(0,100):[]).forEach((sh,hi)=>{const t=str(sh.text,300).trim();if(t)stmts.push(db.prepare('INSERT INTO shots(id,stop_id,idx,text,done) VALUES(?1,?2,?3,?4,?5)').bind(uid(),stopId,hi,t,sh.done?1:0))});
   // 사진 순서·붙은 장소 (화면이 보낸 사진 id 목록 그대로)
   if(Array.isArray(s.media)){hasMedia=true;s.media.slice(0,500).forEach((mid,mi)=>{if(typeof mid==='string'&&mid.length<=64){listed.push(mid);stmts.push(db.prepare('UPDATE media SET stop_id=?1,idx=?2 WHERE id=?3 AND trip_id=?4').bind(stopId,mi,mid,trip.id))}})}
  });
 });
 // 준비 리스트: 보냈을 때만 통째로 바꾸기
 if(Array.isArray(body.prep)){
  stmts.push(db.prepare('DELETE FROM prep_items WHERE trip_id=?1').bind(trip.id));
  body.prep.slice(0,500).forEach((it,i)=>{const t=str(it.text,300).trim();if(t)stmts.push(db.prepare('INSERT INTO prep_items(id,trip_id,idx,category,text,done) VALUES(?1,?2,?3,?4,?5,?6)').bind(uid(),trip.id,i,str(it.category,40).trim(),t,it.done?1:0))});
 }
 // 어느 장소에도 없는 사진은 '안 붙은 사진'으로
 if(hasMedia)stmts.push(db.prepare(`UPDATE media SET stop_id=NULL WHERE trip_id=?1 AND stop_id IS NOT NULL AND id NOT IN (SELECT value FROM json_each(?2))`).bind(trip.id,JSON.stringify(listed)));
 // 목록에서 빠진 장소·날짜 지우기 (장소 먼저: 다른 날로 옮긴 장소가 같이 지워지지 않게)
 stmts.push(db.prepare(`DELETE FROM stops WHERE trip_id=?1 AND id NOT IN (SELECT value FROM json_each(?2))`).bind(trip.id,JSON.stringify(stopIds)));
 stmts.push(db.prepare(`DELETE FROM days WHERE trip_id=?1 AND id NOT IN (SELECT value FROM json_each(?2))`).bind(trip.id,JSON.stringify(dayIds)));
 await db.batch(stmts);
}

export async function createTrip(db,userId,{title,slug,subtitle='',map_key='matsuyama',days=[],published=0}){
 if(!SLUG_RE.test(slug))throw new Error('주소(slug)는 영어 소문자, 숫자, 하이픈만 쓸 수 있어요');
 if(await db.prepare('SELECT 1 FROM trips WHERE slug=?1').bind(slug).first())throw new Error('이미 쓰고 있는 주소예요');
 const id=uid();
 await db.prepare(`INSERT INTO trips(id,user_id,slug,title,subtitle,map_key,published) VALUES(?1,?2,?3,?4,?5,?6,?7)`).bind(id,userId,slug,str(title,120).trim()||'새 여행',str(subtitle,200),str(map_key,40),published?1:0).run();
 const trip=await db.prepare(`SELECT ${tripCols} FROM trips WHERE id=?1`).bind(id).first();
 if(days.length){
  await saveTrip(db,trip,{title:trip.title,subtitle:trip.subtitle,slug,map_key,published,days});
  // 샘플의 사진 자리(그림) 넣기
  const loaded=await loadTrip(db,trip);const stmts=[];
  loaded.days.forEach((d,di)=>d.stops.forEach((s,si)=>{(days[di]?.stops?.[si]?.media||[]).forEach((m,mi)=>stmts.push(db.prepare('INSERT INTO media(id,trip_id,stop_id,idx,kind,scene,caption,duration) VALUES(?1,?2,?3,?4,?5,?6,?7,?8)').bind(uid(),id,s.id,mi,m.kind==='video'?'video':'photo',m.scene||null,str(m.caption,300),str(m.duration,10))))}));
  if(stmts.length)await db.batch(stmts);
 }
 return trip;
}
