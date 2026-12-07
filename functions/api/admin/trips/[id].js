import {json,bad,findTrip,loadTrip,saveTrip} from '../../../_lib/db.js';
import {mediaUrl} from '../../../_lib/media.js';

const get=async(ctx)=>{const t=await findTrip(ctx.env.DB,{id:ctx.params.id,userId:ctx.data.user.id});return t};
export async function onRequestGet(ctx){
 const t=await get(ctx);if(!t)return bad('여행을 찾을 수 없어요',404);
 return json({trip:await loadTrip(ctx.env.DB,t,{withShots:true,mediaUrl})});
}
export async function onRequestPut(ctx){
 const t=await get(ctx);if(!t)return bad('여행을 찾을 수 없어요',404);
 let b;try{b=await ctx.request.json()}catch{return bad('저장할 내용을 읽지 못했어요')}
 if(b.updated_at&&b.updated_at!==t.updated_at&&!b.force)return bad('다른 창에서 먼저 저장했어요. 새로고침해 주세요',409);
 try{await saveTrip(ctx.env.DB,t,b)}catch(e){return bad(e.message)}
 const fresh=await findTrip(ctx.env.DB,{id:t.id,userId:ctx.data.user.id});
 return json({trip:await loadTrip(ctx.env.DB,fresh,{withShots:true,mediaUrl})});
}
export async function onRequestDelete(ctx){
 const t=await get(ctx);if(!t)return bad('여행을 찾을 수 없어요',404);
 const {results}=await ctx.env.DB.prepare('SELECT r2_key FROM media WHERE trip_id=?1 AND r2_key IS NOT NULL').bind(t.id).all();
 if(ctx.env.MEDIA&&results.length)await ctx.env.MEDIA.delete(results.map(r=>r.r2_key));
 await ctx.env.DB.prepare('DELETE FROM trips WHERE id=?1').bind(t.id).run();
 return json({ok:true});
}
