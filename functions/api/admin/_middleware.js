import {adminEmail,allowed,ensureUser} from '../../_lib/auth.js';
import {bad} from '../../_lib/db.js';
// /api/admin/* 는 로그인한 관리자만
export async function onRequest(ctx){
 const email=await adminEmail(ctx.request,ctx.env);
 if(!email)return bad('관리자 로그인이 필요해요',401);
 if(!allowed(email,ctx.env))return bad('관리자 권한이 없어요',403);
 ctx.data.user=await ensureUser(ctx.env.DB,email);
 return ctx.next();
}
