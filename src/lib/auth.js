// 관리자 확인: 운영에서는 Cloudflare Access가 붙여 주는 JWT를 검증하고,
// 내 컴퓨터에서 개발할 때만(localhost) DEV_ADMIN_EMAIL로 들어갈 수 있게 해요.
import {uid} from './db.js';

let jwksCache={at:0,keys:null,domain:''};
const b64u=s=>Uint8Array.from(atob(s.replace(/-/g,'+').replace(/_/g,'/').padEnd(Math.ceil(s.length/4)*4,'=')),c=>c.charCodeAt(0));

async function verifyAccessJwt(token,env){
 const domain=env.ACCESS_TEAM_DOMAIN.replace(/^https?:\/\//,'').replace(/\/$/,'');
 const [h,p,sig]=token.split('.');if(!sig)throw new Error('bad token');
 const header=JSON.parse(new TextDecoder().decode(b64u(h))),payload=JSON.parse(new TextDecoder().decode(b64u(p)));
 if(header.alg!=='RS256')throw new Error('alg');
 if(!jwksCache.keys||jwksCache.domain!==domain||Date.now()-jwksCache.at>3600e3){
  const r=await fetch(`https://${domain}/cdn-cgi/access/certs`);if(!r.ok)throw new Error('certs');
  jwksCache={at:Date.now(),keys:(await r.json()).keys,domain}}
 const jwk=jwksCache.keys.find(k=>k.kid===header.kid);if(!jwk)throw new Error('kid');
 const key=await crypto.subtle.importKey('jwk',jwk,{name:'RSASSA-PKCS1-v1_5',hash:'SHA-256'},false,['verify']);
 const ok=await crypto.subtle.verify('RSASSA-PKCS1-v1_5',key,b64u(sig),new TextEncoder().encode(`${h}.${p}`));
 if(!ok)throw new Error('sig');
 const now=Date.now()/1000;
 if(payload.exp&&payload.exp<now)throw new Error('expired');
 // ACCESS_AUD가 있으면 이 앱 전용 토큰인지까지 확인. 없으면 서명·팀 확인 + ADMIN_EMAILS로 제한
 if(env.ACCESS_AUD){const aud=Array.isArray(payload.aud)?payload.aud:[payload.aud];if(!aud.includes(env.ACCESS_AUD))throw new Error('aud')}
 if(payload.iss&&payload.iss!==`https://${domain}`)throw new Error('iss');
 return String(payload.email||'').toLowerCase();
}

// 결과: {email} 또는 {reason} (왜 막혔는지 화면에 보여 주기 위해)
export async function adminCheck(request,env){
 if(env.ACCESS_TEAM_DOMAIN){
  if(!env.ACCESS_AUD&&!String(env.ADMIN_EMAILS||'').trim())return{reason:'ADMIN_EMAILS(관리자 이메일) 설정값이 아직 없어요'};
  const token=request.headers.get('cf-access-jwt-assertion')||(request.headers.get('cookie')||'').match(/CF_Authorization=([^;]+)/)?.[1];
  if(!token)return{reason:'Cloudflare 로그인 정보가 없어요. 관리자 주소를 새로고침해서 다시 로그인해 주세요'};
  try{return{email:await verifyAccessJwt(token,env)}}catch(e){return{reason:`로그인 확인 실패(${e.message}). ACCESS_TEAM_DOMAIN 값을 확인해 주세요`}}
 }
 const host=new URL(request.url).hostname;
 if(env.DEV_ADMIN_EMAIL&&(host==='localhost'||host==='127.0.0.1'))return{email:env.DEV_ADMIN_EMAIL.toLowerCase()};
 return{reason:'사이트에 ACCESS_TEAM_DOMAIN 설정값이 없어요'};
}
export async function adminEmail(request,env){return(await adminCheck(request,env)).email||null}

// 허용된 관리자만 (플랫폼으로 열기 전까지는 ADMIN_EMAILS 목록으로 제한)
export function allowed(email,env){
 if(!email)return false;
 const list=String(env.ADMIN_EMAILS||'').split(',').map(s=>s.trim().toLowerCase()).filter(Boolean);
 return list.length===0||list.includes(email);
}

export async function ensureUser(db,email){
 const u=await db.prepare('SELECT id,email,name FROM users WHERE email=?1').bind(email).first();
 if(u)return u;
 const id=uid();
 await db.prepare('INSERT INTO users(id,email,name) VALUES(?1,?2,?3) ON CONFLICT(email) DO NOTHING').bind(id,email,email.split('@')[0]).run();
 return db.prepare('SELECT id,email,name FROM users WHERE email=?1').bind(email).first();
}
