// 관리자 페이지 공용: API 호출과 알림
export async function api(url,{method='GET',body}={}){
 const r=await fetch(url,{method,headers:body?{'content-type':'application/json'}:{},body:body?JSON.stringify(body):undefined,credentials:'same-origin'});
 let j=null;try{j=await r.json()}catch{}
 if(!r.ok){const e=new Error(j?.error||`요청이 실패했어요 (${r.status})`);e.status=r.status;throw e}
 return j;
}
let tt;
export function toast(msg,ms=1800){const t=document.getElementById('toast');if(!t)return;t.textContent=msg;t.classList.add('show');clearTimeout(tt);tt=setTimeout(()=>t.classList.remove('show'),ms)}
