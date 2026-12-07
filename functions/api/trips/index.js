import {json,listTrips} from '../../_lib/db.js';
// 홈페이지: 공개한 여행 목록
export async function onRequestGet({env}){
 return json({trips:await listTrips(env.DB,{publishedOnly:true})},200,{'cache-control':'public, max-age=60'});
}
