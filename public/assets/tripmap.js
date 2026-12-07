// 손그림 지도 위에 여행 동선을 그리는 공용 모듈 (홈페이지와 관리자 페이지가 같이 씀)
import * as matsuyama from './basemaps/matsuyama.js';

const BASEMAPS={matsuyama};
export const basemapList=Object.entries(BASEMAPS).map(([key,m])=>({key,label:m.label}));
export const COLORS=['#ef6c00','#c2255c','#1c6ed6','#2b8a3e','#7048e8','#0c8599','#e8590c'];
const NS='http://www.w3.org/2000/svg';
const el=(tag,attrs,parent)=>{const e=document.createElementNS(NS,tag);for(const k in attrs)e.setAttribute(k,attrs[k]);if(parent)parent.appendChild(e);return e};
const smooth=(pts,close)=>{const p=close?[pts[pts.length-1],...pts,pts[0],pts[1]]:[pts[0],...pts,pts[pts.length-1]];let d=`M${pts[0][0].toFixed(1)},${pts[0][1].toFixed(1)}`;
 for(let i=1;i<p.length-2;i++){const[a,b,c,e]=[p[i-1],p[i],p[i+1],p[i+2]];d+=`C${(b[0]+(c[0]-a[0])/6).toFixed(1)},${(b[1]+(c[1]-a[1])/6).toFixed(1)} ${(c[0]-(e[0]-b[0])/6).toFixed(1)},${(c[1]-(e[1]-b[1])/6).toFixed(1)} ${c[0].toFixed(1)},${c[1].toFixed(1)}`}return d+(close?'Z':'')};
export const esc=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'})[c]);
export const tmin=t=>{const m=/^(\d{1,2}):(\d{2})/.exec(t||'');return m?+m[1]*60+ +m[2]:1e9};
export const sortDay=d=>{d.stops=d.stops.map((s,i)=>[s,i]).sort((a,b)=>tmin(a[0].time)-tmin(b[0].time)||a[1]-b[1]).map(x=>x[0])};

const STAGE_HTML=`<div class="mapwrap">
 <svg class="map" viewBox="0 0 1100 1000" preserveAspectRatio="xMidYMid meet" role="img" aria-label="손그림 지도와 날짜별 이동경로">
  <defs><filter id="wob" x="-5%" y="-5%" width="110%" height="110%"><feTurbulence type="fractalNoise" baseFrequency="0.018" numOctaves="2" seed="4"/><feDisplacementMap in="SourceGraphic" scale="7"/></filter></defs>
  <rect class="sea" x="-3000" y="-3000" width="7100" height="7000"/><g class="g-base"></g><g class="g-routes"></g><g class="g-pins"></g>
  <g class="trav hid"><g class="pk"><circle r="9"/><circle class="travc" r="4.5" style="stroke:none"/></g></g>
 </svg>
 <div class="hint hand"></div>
 <div class="ctrl"><div class="tabs" role="group" aria-label="날짜 선택"></div><button class="play" type="button"><svg viewBox="0 0 14 14"><path d="M2 1l11 6-11 6z" fill="currentColor"/></svg><span>여정 재생</span></button></div>
</div>`;

/**
 * stage: 지도를 넣을 요소. opts:
 *  mapKey, onSelect(di,si), onBackground(), panelOpen():bool,
 *  editable:false, onMoved(stop) — 핀을 끌어 옮긴 뒤
 */
export function createTripMap(stage,opts={}){
 stage.insertAdjacentHTML('afterbegin',STAGE_HTML);
 const $=s=>stage.querySelector(s);
 const svg=$('svg.map'),base=$('.g-base'),routes=$('.g-routes'),pinsG=$('.g-pins'),trav=$('.trav'),travc=$('.travc'),tabs=$('.tabs'),playBtn=$('.play'),hint=$('.hint');
 const bm=BASEMAPS[opts.mapKey]||matsuyama,pr=bm.proj;
 const P=(la,ln)=>[(ln-pr.lng0)/pr.dlng*pr.w,(pr.lat0-la)/pr.dlat*pr.h];
 const IP=(x,y)=>[+(pr.lat0-y/pr.h*pr.dlat).toFixed(6),+(pr.lng0+x/pr.w*pr.dlng).toFixed(6)];
 const inMap=(la,ln)=>la>=bm.bounds.latMin&&la<=bm.bounds.latMax&&ln>=bm.bounds.lngMin&&ln<=bm.bounds.lngMax;
 bm.draw(base,P,el,smooth);
 let days=[],SEGS=[],view=0,token=0,sel=null,drag=null,justDragged=false,placeCb=null;
 const panelOpen=()=>opts.panelOpen?opts.panelOpen():false;

 // viewBox
 let vb=[0,0,pr.w,pr.h],tw=0;
 const setK=()=>{const r=svg.getBoundingClientRect();if(!r.width)return;const spu=Math.min(r.width/vb[2],r.height/vb[3]);svg.style.setProperty('--k',(1/spu).toFixed(4))};
 const applyVB=()=>{svg.setAttribute('viewBox',vb.map(v=>v.toFixed(2)).join(' '));setK()};
 const boundsFor=pts=>{if(!pts.length)pts=[[pr.w*.1,pr.h*.08],[pr.w*.9,pr.h*.9]];let x0=1e9,y0=1e9,x1=-1e9,y1=-1e9;pts.forEach(([x,y])=>{x0=Math.min(x0,x);y0=Math.min(y0,y);x1=Math.max(x1,x);y1=Math.max(y1,y)});let w=Math.max(x1-x0,260),h=Math.max(y1-y0,200);const cx=(x0+x1)/2,cy=(y0+y1)/2;const r=svg.getBoundingClientRect(),pw=r.width>=900?r.width-390:r.width;w*=1.55;h*=1.45;h+=60;const off=(r.width>=900&&panelOpen())?(w*(r.width/pw)-w)/2:0;w=w*(r.width/pw);return[cx-w/2+off,cy-h/2+12,w,h]};
 const tween=(to,ms=900)=>new Promise(res=>{const id=++tw,from=vb.slice(),t0=performance.now();if(matchMedia('(prefers-reduced-motion:reduce)').matches)ms=1;
  const step=now=>{if(id!==tw)return res(false);const t=Math.max(0,Math.min(1,(now-t0)/ms));const e=t<.5?4*t*t*t:1-Math.pow(-2*t+2,3)/2;vb=from.map((v,i)=>v+(to[i]-v)*e);applyVB();t<1?requestAnimationFrame(step):res(true)};requestAnimationFrame(step)});
 new ResizeObserver(setK).observe(svg);applyVB();
 const toSvg=e=>{const p=svg.createSVGPoint();p.x=e.clientX;p.y=e.clientY;const q=p.matrixTransform(svg.getScreenCTM().inverse());return[q.x,q.y]};

 function drawRoutes(){routes.innerHTML='';SEGS=[];
  days.forEach((d,di)=>{d._segs=[];for(let i=0;i<d.stops.length-1;i++){const[a,b]=[d.stops[i]._xy,d.stops[i+1]._xy];const mx=(a[0]+b[0])/2,my=(a[1]+b[1])/2,dx=b[0]-a[0],dy=b[1]-a[1];const s=(i%2?1:-1)*0.22;const dd=`M${a[0]},${a[1]}Q${mx-dy*s},${my+dx*s} ${b[0]},${b[1]}`;
   const c=el('path',{class:'seg-c',d:dd},routes);const p=el('path',{class:'seg',d:dd,stroke:d.color},routes);const L=p.getTotalLength()||1;p.style.strokeDasharray=c.style.strokeDasharray=L;p.style.strokeDashoffset=c.style.strokeDashoffset=0;const o={p,c,L};d._segs.push(o);SEGS.push(o)}})}
 function drawPins(){pinsG.innerHTML='';
  days.forEach((d,di)=>d.stops.forEach((s,si)=>{const g=el('g',{class:'pin',transform:`translate(${s._xy[0]},${s._xy[1]})`,tabindex:0,role:'button','aria-label':`Day ${di+1} ${s.name}`},pinsG);
   const pk=el('g',{class:'pk'},g),pp=el('g',{class:'pp'},pk);el('circle',{r:22,fill:'transparent'},pp);el('circle',{class:'ring',r:17,stroke:d.color},pp);el('circle',{class:'dot',r:11,fill:d.color},pp);el('text',{class:'num'},pp).textContent=si+1;
   el('text',s.label_side==='l'?{class:'lbl',x:-16,y:6,'text-anchor':'end'}:{class:'lbl',x:16,y:6},pp).textContent=s.name;el('title',{},g).textContent=s.name;
   s._g=g;s._pp=pp;
   if(opts.editable){
    g.addEventListener('pointerdown',e=>{if(e.button>0)return;e.stopPropagation();drag={s,x0:e.clientX,y0:e.clientY,moved:false};g.setPointerCapture(e.pointerId)});
    g.addEventListener('pointermove',e=>{if(!drag||drag.s!==s)return;if(!drag.moved&&Math.hypot(e.clientX-drag.x0,e.clientY-drag.y0)<6)return;drag.moved=true;const pt=toSvg(e);s._xy=pt;[s.lat,s.lng]=IP(...pt);g.setAttribute('transform',`translate(${pt[0]},${pt[1]})`);drawRoutes();styleFor()});
    const end=()=>{if(!drag||drag.s!==s)return;const m=drag.moved;drag=null;if(m){justDragged=true;setTimeout(()=>justDragged=false,0);render();opts.onMoved&&opts.onMoved(s)}};
    g.addEventListener('pointerup',end);g.addEventListener('pointercancel',end)}
   g.addEventListener('click',e=>{e.stopPropagation();if(justDragged)return;opts.onSelect&&opts.onSelect(di,si)});
   g.addEventListener('keydown',e=>{if(e.key==='Enter'||e.key===' '){e.preventDefault();opts.onSelect&&opts.onSelect(di,si)}})}))}
 function renderTabs(){tabs.innerHTML=[`<button type="button" data-v="0">전체</button>`,...days.map((d,i)=>`<button type="button" data-v="${i+1}"><i style="background:${esc(d.color)}"></i>Day ${i+1}</button>`)].join('')}
 function styleFor(){days.forEach((d,i)=>{const act=view===0||view===i+1;(d._segs||[]).forEach(s=>{s.p.classList.toggle('dim',!act);s.c.classList.toggle('dim',!act)});d.stops.forEach(s=>{if(!s._g)return;s._g.classList.toggle('dim',!act);s._g.classList.toggle('act',act&&view!==0);s._g.classList.toggle('on',!!sel&&days[sel[0]]&&days[sel[0]].stops[sel[1]]===s)})});svg.classList.toggle('zoomed',view!==0);[...tabs.children].forEach(b=>b.setAttribute('aria-pressed',+b.dataset.v===view))}
 function render(){if(view>days.length)view=0;days.forEach(d=>d.stops.forEach(s=>s._xy=P(s.lat,s.lng)));drawRoutes();drawPins();renderTabs();styleFor()}
 function setView(v,ms){view=v;styleFor();const pts=v===0?days.flatMap(d=>d.stops.map(s=>s._xy)):(days[v-1]?days[v-1].stops.map(s=>s._xy):[]);opts.onView&&opts.onView(v);return tween(boundsFor(pts),ms)}
 tabs.addEventListener('click',e=>{const b=e.target.closest('button');if(!b)return;stopPlay();setView(+b.dataset.v)});

 // 여정 재생
 const wait=ms=>new Promise(r=>setTimeout(r,ms));
 const drawSeg=(s,id)=>new Promise(res=>{const k=parseFloat(getComputedStyle(svg).getPropertyValue('--k'))||1;const ms=Math.min(2400,Math.max(900,s.L/k*5));const t0=performance.now();
  const f=now=>{if(id!==token)return res(false);const t=Math.max(0,Math.min(1,(now-t0)/ms)),e=t<.5?2*t*t:1-Math.pow(-2*t+2,2)/2;s.p.style.strokeDashoffset=s.c.style.strokeDashoffset=s.L*(1-e);const pt=s.p.getPointAtLength(s.L*e);trav.setAttribute('transform',`translate(${pt.x},${pt.y})`);t<1?requestAnimationFrame(f):res(true)};requestAnimationFrame(f)});
 const pop=s=>{s._g.classList.remove('hid');s._pp.classList.remove('pop');void s._pp.getBoundingClientRect();s._pp.classList.add('pop')};
 const playing=()=>playBtn.classList.contains('on');
 function stopPlay(){token++;trav.classList.add('hid');SEGS.forEach(s=>{s.p.style.strokeDashoffset=s.c.style.strokeDashoffset=0});days.forEach(d=>d.stops.forEach(s=>s._g&&s._g.classList.remove('hid')));playBtn.classList.remove('on');playBtn.querySelector('span').textContent='여정 재생'}
 async function play(){const id=++token;opts.onPlay&&opts.onPlay();playBtn.classList.add('on');playBtn.querySelector('span').textContent='멈추기';hint.style.opacity=0;
  SEGS.forEach(s=>{s.p.style.strokeDashoffset=s.c.style.strokeDashoffset=s.L});days.forEach(d=>d.stops.forEach(s=>s._g.classList.add('hid')));
  for(let di=0;di<days.length;di++){const d=days[di];if(!d.stops.length)continue;if(id!==token)return;await setView(di+1,1100);if(id!==token)return;travc.setAttribute('fill',d.color);trav.setAttribute('transform',`translate(${d.stops[0]._xy})`);trav.classList.remove('hid');pop(d.stops[0]);await wait(500);
   for(let i=0;i<d._segs.length;i++){if(!(await drawSeg(d._segs[i],id)))return;pop(d.stops[i+1]);await wait(350)}await wait(700)}
  if(id!==token)return;trav.classList.add('hid');await setView(0,1200);if(id===token)stopPlay()}
 playBtn.addEventListener('click',()=>{playing()?(stopPlay(),setView(view)):play()});

 svg.addEventListener('click',e=>{if(placeCb){const cb=placeCb;placeCb=null;stage.classList.remove('placing');cb(IP(...toSvg(e)));return}opts.onBackground&&opts.onBackground()});

 return{
  svg,hint,inMap,
  get view(){return view},get days(){return days},
  setDays(d){days=d;render()},render,setView,play,stopPlay,playing,
  select(di,si){sel=di==null?null:[di,si];styleFor()},
  placeOnce(cb){placeCb=cb;stage.classList.toggle('placing',!!cb)},
  cancelPlace(){placeCb=null;stage.classList.remove('placing')},
  refit(){return setView(view)}
 };
}
