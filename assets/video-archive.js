/* Classify only verified public video metadata; no scheduled/unlisted IDs or stale affected sessions. */
(()=>{
"use strict";
const root=document.getElementById("other-video-list"),filter=document.getElementById("video-category");
if(!root||!filter)return;
const valid=id=>typeof id==="string"&&/^[A-Za-z0-9_-]{11}$/.test(id);
const el=(tag,cls,txt)=>{const n=document.createElement(tag);if(cls)n.className=cls;if(txt!==undefined)n.textContent=txt;return n};
const labels={mv:"楽曲映像",piano:"ピアノ",making:"制作記録",education:"教育実践"};
const excluded=new Set(["zLlpkOeISsE","J3HpMBqQKaY"]); // Old affected-song piano sessions; do not reintroduce without verification.
const currentInstrumentals=new Set(["DhQfbXyIxak","E69taReN8Dc"]);
const verifiedPractice={id:"iCm050TTERU",title:"生徒の言葉で、卒業の歌を。｜卒業記念創作合唱プロジェクト 2024年度《あなたと》",publishedAt:"2026-12-22"};
function classify(v){
 if(!v||!valid(v.id)||excluded.has(v.id)||typeof v.title!=="string"||!Number.isFinite(Date.parse(v.publishedAt))||Date.parse(v.publishedAt)>Date.now())return null;
 let m=v.title.match(/^束元康介「(あなたと|これから|これからも)」｜Official Lyric Video$/);
 if(m)return {type:"mv",label:"《"+m[1]+"》Official Lyric Video"};
 m=v.title.match(/^束元康介「(あなたと|これから|これからも)」｜(Piano Instrumental|PIANO SESSION 25分)(?:【[^】]+】)?$/);
 if(m&&(m[1]==="これからも"||currentInstrumentals.has(v.id)))return {type:"piano",label:"《"+m[1]+"》"+m[2]};
 if(v.title==="束の間 RECORDS 設立記念｜1st EP 制作風景")return {type:"making",label:"1st EP 制作風景"};
 if(v.title==="公式サイトができるまで。｜MAKING FILM｜束元康介")return {type:"making",label:"公式サイトができるまで。",short:true};
 m=v.title.match(/^生徒の言葉で、卒業の歌を。｜卒業記念創作合唱プロジェクト (2024|2025)年度《(あなたと|これから)》$/);
 if(m&&((m[1]==="2024"&&m[2]==="あなたと")||(m[1]==="2025"&&m[2]==="これから")))return {type:"education",label:m[1]+"年度《"+m[2]+"》実践例",short:true};
 if(v.title==="束元康介｜1st EP『あなたと、これから、これからも』Official Teaser")return {type:"mv",label:"1st EP Official Teaser"};
 return null;
}
function render(list){
 const entries=[],seen=new Set();
 for(const v of [...list,verifiedPractice]){const c=classify(v);if(!c||seen.has(v.id))continue;seen.add(v.id);entries.push({...v,...c})}
 entries.sort((a,b)=>Date.parse(b.publishedAt)-Date.parse(a.publishedAt));
 for(const v of entries){
  const article=el("article");article.dataset.videoCategory=v.type;article.id="video-"+v.id;
  const meta=el("p","video-meta",labels[v.type]+" / "+new Date(Date.parse(v.publishedAt)+9*3600000).toISOString().slice(0,10));article.append(meta);
  const figure=el("figure","context-video");figure.dataset.contextVideo="";figure.dataset.videoId=v.id;if(v.short)figure.dataset.videoShort="true";
  const open=el("a","context-video-open");open.href="https://www.youtube.com/watch?v="+v.id;open.target="_blank";open.rel="noopener noreferrer";const thumb=el("span","context-video-thumb");thumb.setAttribute("aria-hidden","true");const copy=el("span");copy.append(el("strong","",v.label),el("span","context-video-action","YouTubeで見る"));open.append(thumb,copy);
  const panel=el("div","context-video-player");panel.hidden=true;figure.append(open,panel);article.append(figure);root.append(article);
 }
 root.dispatchEvent(new CustomEvent("context-video:updated",{bubbles:true}));
 document.getElementById("video-filter").hidden=false;apply();
}
function apply(){
 const selection=filter.value,other=[...root.querySelectorAll("article[data-video-category]")],clipCount=document.querySelectorAll("#clip-list .clip").length;
 let count=0;
 for(const item of other){const show=selection==="all"||item.dataset.videoCategory===selection;if(!show){const close=item.querySelector(".context-video-player button");if(close)close.click()}item.hidden=!show;if(show)count++}
 document.getElementById("other-video-section").hidden=count===0;
 const short=selection==="all"||selection==="clip";
 document.getElementById("short-video-section").hidden=!short;
 document.getElementById("video-filter-count").textContent=(count+(short?clipCount:0))+"件";
}
filter.addEventListener("change",apply);document.addEventListener("clip-archive:updated",apply);
fetch("/assets/site-activity.json",{cache:"no-store"}).then(r=>{if(!r.ok)throw Error("fetch");return r.json()}).then(d=>render(Array.isArray(d.youtube)?d.youtube:[])).catch(()=>render([]));
})();
