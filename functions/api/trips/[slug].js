import {json,bad,findTrip,loadTrip} from '../../_lib/db.js';
import {mediaUrl} from '../../_lib/media.js';
// 홈페이지: 공개한 여행 하나 (촬영 계획은 빼고)
export async function onRequestGet({env,params}){
 const t=await findTrip(env.DB,{slug:params.slug});
 if(!t)return bad('공개된 여행이 없어요',404);
 return json({trip:await loadTrip(env.DB,t,{mediaUrl})},200,{'cache-control':'public, max-age=60'});
}
