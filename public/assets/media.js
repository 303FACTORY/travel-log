// 사진·영상 한 장을 그리는 함수 (홈페이지·관리자 공용)
import {scene} from './scenes.js';
import {esc} from './tripmap.js';
const yt=u=>{try{const x=new URL(u);if(x.hostname.includes('youtu.be'))return x.pathname.slice(1);if(x.hostname.includes('youtube.com'))return x.searchParams.get('v')||x.pathname.split('/').pop()}catch{}return null};
export function mediaHTML(m){
 const cap=esc(m.caption||'');
 if(m.kind==='video'&&m.url&&yt(m.url))return`<figure class="m"><div class="frame"><iframe src="https://www.youtube-nocookie.com/embed/${encodeURIComponent(yt(m.url))}" title="${cap||'영상'}" loading="lazy" allow="accelerometer; encrypted-media; gyroscope; picture-in-picture; fullscreen" allowfullscreen></iframe></div><figcaption>${cap}</figcaption></figure>`;
 if(m.kind==='video'&&m.url)return`<figure class="m"><div class="frame"><video src="${esc(m.url)}" controls preload="metadata" playsinline></video></div><figcaption>${cap}</figcaption></figure>`;
 if(m.url)return`<figure class="m"><div class="frame"><img src="${esc(m.url)}" alt="${cap}" loading="lazy"></div><figcaption>${cap}</figcaption></figure>`;
 return`<figure class="m"><button type="button" data-sample="${m.kind}" aria-label="${cap}">${scene(m.scene)}<span class="badge">${m.kind==='video'?'영상 '+esc(m.duration||''):'사진'}</span>${m.kind==='video'?'<span class="playic"><svg width="18" height="18" viewBox="0 0 14 14"><path d="M3 1l10 6-10 6z" fill="#fff"/></svg></span>':''}</button><figcaption>${cap} <small>(샘플 그림)</small></figcaption></figure>`;
}
