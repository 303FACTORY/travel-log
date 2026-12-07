// R2에 저장한 사진·영상 내려주기. 공개된 여행의 파일만 누구나 볼 수 있음
export async function onRequestGet({env,params}){
 const key=(params.path||[]).join('/');
 if(!key||!env.MEDIA)return new Response('Not found',{status:404});
 const row=await env.DB.prepare('SELECT t.published FROM media m JOIN trips t ON t.id=m.trip_id WHERE m.r2_key=?1').bind(key).first();
 if(!row||!row.published)return new Response('Not found',{status:404});
 const obj=await env.MEDIA.get(key);if(!obj)return new Response('Not found',{status:404});
 const h=new Headers();obj.writeHttpMetadata(h);h.set('etag',obj.httpEtag);h.set('cache-control','public, max-age=31536000, immutable');
 return new Response(obj.body,{headers:h});
}
