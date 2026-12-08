// 그림 느낌으로 꾸민 실제 지도 (MapLibre + OpenFreeMap). 세계 → 나라 → 도시까지 확대돼요.
// 홈페이지(세계지도)와 여행 지도, 관리자 편집이 같이 써요.
const ml=window.maplibregl;
export const COLORS=['#ef6c00','#c2255c','#1c6ed6','#2b8a3e','#7048e8','#0c8599','#e8590c'];
export const basemapList=[{key:'world',label:'세계 지도 (그림 스타일)'}];
export const esc=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'})[c]);
export const tmin=t=>{const m=/^(\d{1,2}):(\d{2})/.exec(t||'');return m?+m[1]*60+ +m[2]:1e9};
export const sortDay=d=>{d.stops=d.stops.map((s,i)=>[s,i]).sort((a,b)=>tmin(a[0].time)-tmin(b[0].time)||a[1]-b[1]).map(x=>x[0])};

// ---- 지도 꾸미기: OpenFreeMap 기본 스타일을 받아 색과 글씨를 손그림 수첩 느낌으로 바꿔요
const PAL={land:'#f2e8d0',land2:'#ece0c2',sea:'#a9dbe0',river:'#8ccbe0',green:'#cfe3b4',wood:'#bcd8a0',road:'#fffaf0',roadCase:'#d9c9a5',rail:'#8f9aa1',border:'#b5a17c',text:'#4f5d66',halo:'#fffdf8',building:'#e6d8b8'};
let stylePromise=null;
function illustratedStyle(){
 if(stylePromise)return stylePromise;
 stylePromise=fetch('https://tiles.openfreemap.org/styles/liberty').then(r=>r.json()).then(st=>{
  const keep=[];
  for(const L of st.layers){
   const sl=L['source-layer']||'',id=L.id||'';
   if(L.type==='fill-extrusion')continue;
   if(sl==='poi'||/shield|oneway|aerialway|housenumber/.test(id))continue;
   if(sl==='transportation_name'&&L.type==='symbol')continue;
   L.paint=L.paint||{};L.layout=L.layout||{};
   if(L.type==='background')L.paint['background-color']=PAL.land;
   else if(sl==='water'&&L.type==='fill'){L.paint['fill-color']=PAL.sea;delete L.paint['fill-pattern']}
   else if(sl==='waterway'&&L.type==='line')L.paint['line-color']=PAL.river;
   else if((sl==='park'||sl==='landcover')&&L.type==='fill'){L.paint['fill-color']=/wood|forest/.test(id)?PAL.wood:PAL.green;L.paint['fill-opacity']=.6;delete L.paint['fill-pattern']}
   else if(sl==='landuse'&&L.type==='fill'){L.paint['fill-color']=PAL.land2;L.paint['fill-opacity']=.5;delete L.paint['fill-pattern']}
   else if(sl==='building'&&L.type==='fill'){L.paint['fill-color']=PAL.building;L.paint['fill-opacity']=.6;delete L.paint['fill-outline-color']}
   else if(sl==='transportation'&&L.type==='line'){
    if(/rail|transit/.test(id)){L.paint['line-color']=PAL.rail;L.paint['line-opacity']=.6}
    else L.paint['line-color']=/casing/.test(id)?PAL.roadCase:PAL.road}
   else if(sl==='boundary'&&L.type==='line'){L.paint['line-color']=PAL.border;L.paint['line-dasharray']=[3,2]}
   if(L.type==='symbol'&&L.layout['text-field']){
    L.layout['text-field']=['coalesce',['get','name:ko'],['get','name:en'],['get','name']];
    L.paint['text-color']=PAL.text;L.paint['text-halo-color']=PAL.halo;L.paint['text-halo-width']=1.6;
    delete L.layout['icon-image'];
   }
   keep.push(L);
  }
  st.layers=keep;
  return st;
 });
 return stylePromise;
}
export function mapOptions(container,extra={}){
 return{container,style:{version:8,sources:{},layers:[{id:'bg',type:'background',paint:{'background-color':PAL.sea}}]},
  center:[135,30],zoom:1.3,attributionControl:{compact:true,customAttribution:'<a href="https://openfreemap.org" target="_blank">OpenFreeMap</a> © <a href="https://www.openmaptiles.org/" target="_blank">OpenMapTiles</a> © <a href="https://www.openstreetmap.org/copyright" target="_blank">OpenStreetMap</a>'},
  localIdeographFontFamily:"'Gaegu','Gowun Dodum','Apple SD Gothic Neo','Noto Sans KR',sans-serif",
  dragRotate:false,pitchWithRotate:false,renderWorldCopies:true,...extra};
}
export async function applyStyle(map){try{map.setStyle(await illustratedStyle(),{diff:false})}catch(e){console.warn('지도 스타일을 불러오지 못했어요',e)}}
const once=(map,ev)=>new Promise(r=>map.once(ev,r));

// 두 점 사이를 살짝 휘게 (메르카토르 좌표에서 2차 곡선)
function curve(a,b,bend){const A=ml.MercatorCoordinate.fromLngLat(a),B=ml.MercatorCoordinate.fromLngLat(b);
 const mx=(A.x+B.x)/2,my=(A.y+B.y)/2,dx=B.x-A.x,dy=B.y-A.y;const cx=mx-dy*bend,cy=my+dx*bend;const pts=[];
 for(let i=0;i<=32;i++){const t=i/32,x=(1-t)*(1-t)*A.x+2*(1-t)*t*cx+t*t*B.x,y=(1-t)*(1-t)*A.y+2*(1-t)*t*cy+t*t*B.y;const ll=new ml.MercatorCoordinate(x,y).toLngLat();pts.push([ll.lng,ll.lat])}return pts}

const STAGE_HTML=`<div class="mapwrap"><div class="map" role="region" aria-label="여행 지도"></div>
 <div class="hint hand"></div>
 <div class="ctrl"><div class="tabs" role="group" aria-label="날짜 선택"></div><button class="play" type="button"><svg viewBox="0 0 14 14"><path d="M2 1l11 6-11 6z" fill="currentColor"/></svg><span>여정 재생</span></button></div></div>`;

/**
 * 여행 하나의 지도. opts: onSelect(di,si), onBackground(), panelOpen(), editable, onMoved(stop), onView(v), onPlay()
 */
export function createTripMap(stage,opts={}){
 stage.insertAdjacentHTML('afterbegin',STAGE_HTML);
 const $=s=>stage.querySelector(s);
 const el=$('.map'),hint=$('.hint'),tabs=$('.tabs'),playBtn=$('.play');
 const map=new ml.Map(mapOptions(el,opts.start||{}));
 map.addControl(new ml.NavigationControl({showCompass:false}),'top-right');
 let days=[],view=0,token=0,sel=null,placeCb=null,markers=[],ready=false,justDragged=false;
 const travEl=document.createElement('div');travEl.className='trav-m';const trav=new ml.Marker({element:travEl});
 const panelOpen=()=>opts.panelOpen?opts.panelOpen():false;

 function addLayers(){
  if(!map.getSource('routes'))map.addSource('routes',{type:'geojson',data:{type:'FeatureCollection',features:[]}});
  if(!map.getLayer('route-case'))map.addLayer({id:'route-case',type:'line',source:'routes',layout:{'line-cap':'round','line-join':'round'},paint:{'line-color':'#fffdf8','line-width':8,'line-opacity':['get','op']}});
  if(!map.getLayer('route'))map.addLayer({id:'route',type:'line',source:'routes',layout:{'line-cap':'round','line-join':'round'},paint:{'line-color':['get','color'],'line-width':4.5,'line-opacity':['get','op']}});
 }
 const segCoords=()=>days.map(d=>d.stops.slice(1).map((s,i)=>curve([d.stops[i].lng,d.stops[i].lat],[s.lng,s.lat],(i%2?1:-1)*0.22)));
 function routeData(progress){ // progress: null(전부) 또는 {di,si,t} 까지만
  const f=[];segCoords().forEach((segs,di)=>segs.forEach((c,si)=>{
   let coords=c;if(progress){if(di>progress.di||(di===progress.di&&si>progress.si))return;if(di===progress.di&&si===progress.si)coords=c.slice(0,Math.max(2,Math.ceil(c.length*progress.t)))}
   const act=view===0||view===di+1;f.push({type:'Feature',properties:{color:days[di].color,op:act?1:.18},geometry:{type:'LineString',coordinates:coords}})}));
  return{type:'FeatureCollection',features:f}}
 function drawRoutes(progress=null){if(ready&&map.getSource('routes'))map.getSource('routes').setData(routeData(progress))}
 function drawPins(){markers.forEach(m=>m.remove());markers=[];
  days.forEach((d,di)=>d.stops.forEach((s,si)=>{
   const e=document.createElement('div');e.className='pinm'+(s.label_side==='l'?' left':'');e.tabIndex=0;e.setAttribute('role','button');e.setAttribute('aria-label',`Day ${di+1} ${s.name}`);
   e.innerHTML=`<span class="dot" style="background:${esc(d.color)}">${si+1}</span><span class="lbl">${esc(s.name)}</span>`;
   e.addEventListener('click',ev=>{ev.stopPropagation();if(justDragged)return;opts.onSelect&&opts.onSelect(di,si)});
   e.addEventListener('keydown',ev=>{if(ev.key==='Enter'||ev.key===' '){ev.preventDefault();opts.onSelect&&opts.onSelect(di,si)}});
   const m=new ml.Marker({element:e,draggable:!!opts.editable,anchor:'center'}).setLngLat([s.lng,s.lat]).addTo(map);
   if(opts.editable){m.on('drag',()=>{const p=m.getLngLat();s.lng=+p.lng.toFixed(6);s.lat=+p.lat.toFixed(6);drawRoutes()});m.on('dragend',()=>{justDragged=true;setTimeout(()=>justDragged=false,50);opts.onMoved&&opts.onMoved(s)})}
   s._m=m;s._el=e}))}
 function renderTabs(){tabs.innerHTML=[`<button type="button" data-v="0">전체</button>`,...days.map((d,i)=>`<button type="button" data-v="${i+1}"><i style="background:${esc(d.color)}"></i>Day ${i+1}</button>`)].join('')}
 function styleFor(){days.forEach((d,i)=>{const act=view===0||view===i+1;d.stops.forEach(s=>{if(!s._el)return;s._el.classList.toggle('dim',!act);s._el.classList.toggle('act',act&&view!==0);s._el.classList.toggle('on',!!sel&&days[sel[0]]?.stops[sel[1]]===s)})});
  el.classList.toggle('zoomed',view!==0);[...tabs.children].forEach(b=>b.setAttribute('aria-pressed',+b.dataset.v===view));drawRoutes()}
 function render(){if(view>days.length)view=0;drawPins();renderTabs();styleFor()}
 function padding(){const w=el.clientWidth,side=w>=900&&panelOpen()?400:40;return{top:70,bottom:90,left:40,right:side}}
 function setView(v,ms=900){view=v;styleFor();opts.onView&&opts.onView(v);
  const pts=v===0?days.flatMap(d=>d.stops):(days[v-1]?.stops||[]);
  return new Promise(res=>{
   if(!pts.length){map.easeTo({center:[135,30],zoom:1.3,duration:ms});return setTimeout(res,ms)}
   const b=new ml.LngLatBounds();pts.forEach(s=>b.extend([s.lng,s.lat]));
   map.once('moveend',()=>res(true));
   map.fitBounds(b,{padding:padding(),maxZoom:pts.length===1?14:15,duration:matchMedia('(prefers-reduced-motion:reduce)').matches?0:ms});
   setTimeout(()=>res(true),ms+400)})}
 tabs.addEventListener('click',e=>{const b=e.target.closest('button');if(!b)return;stopPlay();setView(+b.dataset.v)});

 // 여정 재생: 날마다 확대해서 선을 그리며 이동
 const wait=ms=>new Promise(r=>setTimeout(r,ms));
 const playing=()=>playBtn.classList.contains('on');
 function stopPlay(){token++;trav.remove();drawRoutes();days.forEach(d=>d.stops.forEach(s=>s._el&&s._el.classList.remove('hid')));playBtn.classList.remove('on');playBtn.querySelector('span').textContent='여정 재생'}
 const pop=s=>{s._el.classList.remove('hid');s._el.classList.remove('pop');void s._el.offsetWidth;s._el.classList.add('pop')};
 async function play(){const id=++token;opts.onPlay&&opts.onPlay();playBtn.classList.add('on');playBtn.querySelector('span').textContent='멈추기';hint.style.opacity=0;
  days.forEach(d=>d.stops.forEach(s=>s._el.classList.add('hid')));const segs=segCoords();
  for(let di=0;di<days.length;di++){const d=days[di];if(!d.stops.length)continue;if(id!==token)return;
   drawRoutes({di,si:-1,t:0});await setView(di+1,1400);if(id!==token)return;
   travEl.style.background=d.color;trav.setLngLat([d.stops[0].lng,d.stops[0].lat]).addTo(map);pop(d.stops[0]);await wait(500);
   for(let si=0;si<segs[di].length;si++){const c=segs[di][si],ms=1600,t0=performance.now();
    const ok=await new Promise(res=>{const f=now=>{if(id!==token)return res(false);const t=Math.min(1,(now-t0)/ms),e=t<.5?2*t*t:1-Math.pow(-2*t+2,2)/2;drawRoutes({di,si,t:e});const p=c[Math.min(c.length-1,Math.floor(e*(c.length-1)))];trav.setLngLat(p);t<1?requestAnimationFrame(f):res(true)};requestAnimationFrame(f)});
    if(!ok)return;pop(d.stops[si+1]);await wait(350)}
   await wait(700)}
  if(id!==token)return;trav.remove();await setView(0,1400);if(id===token)stopPlay()}
 playBtn.addEventListener('click',()=>{playing()?(stopPlay(),setView(view)):play()});

 map.on('click',e=>{if(placeCb){const cb=placeCb;placeCb=null;stage.classList.remove('placing');cb([+e.lngLat.lat.toFixed(6),+e.lngLat.lng.toFixed(6)]);return}opts.onBackground&&opts.onBackground()});
 const whenReady=new Promise(r=>{map.on('style.load',()=>{addLayers();ready=true;drawRoutes();r()})});
 applyStyle(map);

 return{
  map,hint,inMap:()=>true,whenReady,
  get view(){return view},get days(){return days},
  setDays(d){days=d;render()},render,setView,play,stopPlay,playing,
  select(di,si){sel=di==null?null:[di,si];styleFor()},
  placeOnce(cb){placeCb=cb;stage.classList.toggle('placing',!!cb)},
  cancelPlace(){placeCb=null;stage.classList.remove('placing')},
  refit(){return setView(view)}
 };
}

// ---- 홈페이지 세계지도: 여행마다 핀 하나, 누르면 그 도시로 확대
export function createWorldMap(container,trips,{onOpen}={}){
 const map=new ml.Map(mapOptions(container,{minZoom:0.8}));
 map.addControl(new ml.NavigationControl({showCompass:false}),'top-right');
 applyStyle(map);
 const withPos=trips.filter(t=>Number.isFinite(t.center_lat)&&Number.isFinite(t.center_lng));
 const pops=[];
 withPos.forEach((t,i)=>{
  const e=document.createElement('button');e.type='button';e.className='tripm';e.setAttribute('aria-label',t.title);
  e.innerHTML=`<span class="dot" style="background:${COLORS[i%COLORS.length]}"></span><span class="lbl">${esc(t.title)}</span>`;
  const popup=new ml.Popup({offset:18,closeButton:false,maxWidth:'280px'}).setHTML(`<div class="tpop"><b>${esc(t.title)}</b><p>${esc(t.subtitle||'')}</p><a href="/trip?t=${encodeURIComponent(t.slug)}">지도로 보기 →</a></div>`);
  e.addEventListener('click',ev=>{ev.stopPropagation();pops.forEach(p=>p.remove());
   const b=new ml.LngLatBounds([t.min_lng,t.min_lat],[t.max_lng,t.max_lat]);
   map.fitBounds(b,{padding:80,maxZoom:11,duration:1800});
   map.once('moveend',()=>{popup.setLngLat([t.center_lng,t.center_lat]).addTo(map)});onOpen&&onOpen(t)});
  pops.push(popup);
  new ml.Marker({element:e}).setLngLat([t.center_lng,t.center_lat]).addTo(map)});
 function home(ms){pops.forEach(p=>p.remove());
  if(withPos.length>1){const b=new ml.LngLatBounds();withPos.forEach(t=>b.extend([t.center_lng,t.center_lat]));map.fitBounds(b,{padding:120,maxZoom:3,duration:ms})}
  else if(withPos.length)map.easeTo({center:[withPos[0].center_lng,withPos[0].center_lat],zoom:2.2,duration:ms});
  else map.easeTo({center:[135,30],zoom:1.3,duration:ms})}
 home(0);
 return{map,reset(){home(1400)},focus(slug){const i=withPos.findIndex(t=>t.slug===slug);if(i>=0)container.querySelectorAll('.tripm')[i].click()}};
}
