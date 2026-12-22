/* Curated contextual YouTube players. Pending video IDs are never published. */
(()=>{
"use strict";
const validId=id=>typeof id==="string"&&/^[A-Za-z0-9_-]{11}$/.test(id);
const el=(tag,cls,text)=>{const n=document.createElement(tag);if(cls)n.className=cls;if(text!==undefined)n.textContent=text;return n};
const url=id=>"https://www.youtube.com/watch?v="+id;
const external=(id,label)=>{const a=el("a","",label);a.href=url(id);a.target="_blank";a.rel="noopener noreferrer";return a};
const initialize=figure=>{
 const id=figure.dataset.videoId,open=figure.querySelector(".context-video-open"),panel=figure.querySelector(".context-video-player"),title=open?.querySelector("strong")?.textContent;
 if(!validId(id)||!open||!panel||!title||figure.dataset.ready)return;
 figure.dataset.ready="true";
 const thumb=open.querySelector(".context-video-thumb");if(thumb)thumb.style.backgroundImage='url("https://i.ytimg.com/vi/'+id+'/hqdefault.jpg")';
 const action=open.querySelector(".context-video-action");if(action)action.textContent="サイト内で再生";
 const direct=el("div","context-video-links");direct.append(external(id,"YouTubeで見る"));figure.append(direct);
 open.addEventListener("click",event=>{
  if(event.ctrlKey||event.metaKey||event.shiftKey||event.altKey||event.button!==0)return;
  event.preventDefault();if(!panel.hidden)return;
  const iframe=el("iframe");iframe.title=title+" / YouTube";iframe.src="https://www.youtube-nocookie.com/embed/"+id+"?autoplay=1&playsinline=1&rel=0";iframe.allow="autoplay; encrypted-media; picture-in-picture; fullscreen";iframe.allowFullscreen=true;iframe.referrerPolicy="strict-origin-when-cross-origin";
  const close=el("button","","閉じる");close.type="button";const controls=el("div","context-video-links");controls.append(close);
  close.addEventListener("click",()=>{panel.replaceChildren();panel.hidden=true;open.hidden=false;open.focus()});
  panel.append(iframe,controls);open.hidden=true;panel.hidden=false;close.focus();
 });
};
document.querySelectorAll("[data-context-video]").forEach(initialize);
document.addEventListener("context-video:updated",event=>{const root=event.target;if(root instanceof Element)root.querySelectorAll("[data-context-video]").forEach(initialize)});
const definitions={
 practice2025:{title:"生徒の言葉で、卒業の歌を。｜卒業記念創作合唱プロジェクト 2025年度《これから》",label:"2025年度《これから》｜実践例",short:true},
 websiteFilm:{title:"公式サイトができるまで。｜MAKING FILM｜束元康介",label:"公式サイトができるまで。",short:true}
};
const slots=[...document.querySelectorAll("[data-video-slot]")];if(!slots.length)return;
fetch("/assets/site-activity.json",{cache:"no-store"}).then(r=>{if(!r.ok)throw Error("fetch");return r.json()}).then(data=>{
 if(!Array.isArray(data.youtube))return;
 for(const slot of slots){
  const def=definitions[slot.dataset.videoSlot];if(!def)continue;
  const entries=data.youtube.filter(v=>v&&validId(v.id)&&v.title===def.title&&Number.isFinite(Date.parse(v.publishedAt))&&Date.parse(v.publishedAt)<=Date.now());
  if(new Set(entries.map(v=>v.id)).size!==1)continue;
  const id=entries[0].id,figure=el("figure","context-video");figure.dataset.contextVideo="";figure.dataset.videoId=id;if(def.short)figure.dataset.videoShort="true";
  const open=external(id,"");open.className="context-video-open";const thumb=el("span","context-video-thumb");thumb.setAttribute("aria-hidden","true");const copy=el("span");copy.append(el("strong","",def.label),el("span","context-video-action","YouTubeで見る"));open.append(thumb,copy);const panel=el("div","context-video-player");panel.hidden=true;figure.append(open,panel);
  slot.replaceChildren(figure);slot.hidden=false;initialize(figure);
 }
}).catch(()=>{/* Nothing reserved or unverified is shown. */});
})();
