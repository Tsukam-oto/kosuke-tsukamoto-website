/* Shared video archive: confirmed public YouTube entries from site-activity.json; curated links retained. */
(()=>{
"use strict";
const archive=document.getElementById("clip-list"),preview=document.getElementById("ep-clip-list"),count=document.getElementById("clip-count");
if(!archive&&!preview)return;
const cover="/assets/releases/first-single-2026-cover.webp";
const el=(tag,cls,txt)=>{const n=document.createElement(tag);if(cls)n.className=cls;if(txt!==undefined)n.textContent=txt;return n};
const external=(url,label,cls)=>{const a=el("a",cls,label);a.href=url;a.target="_blank";a.rel="noopener noreferrer";return a};
const localDay=d=>new Date(d+9*3600000).toISOString().slice(0,10);
const tiktokUrl=raw=>{try{const u=new URL(raw);return u.protocol==="https:"&&["www.tiktok.com","tiktok.com"].includes(u.hostname)&&/^\/@[^/]+\/video\/\d+$/.test(u.pathname)?u.href:""}catch{return ""}};
async function json(url){const r=await fetch(url,{cache:"no-store"});if(!r.ok)throw Error("fetch");return r.json()}
(async()=>{
try{
 const activity=await json("/assets/site-activity.json");
 let extra=[];try{const j=await json("/assets/releases/lyric-clips.json");if(Array.isArray(j.clips))extra=j.clips;}catch{}
 if(!Array.isArray(activity.youtube))return;
 const seen=new Set(),entries=[];
 for(const v of activity.youtube){
  if(!v||typeof v.id!=="string"||!/^[A-Za-z0-9_-]{11}$/.test(v.id)||seen.has(v.id)||typeof v.title!=="string")continue;
  const m=v.title.match(/^束元康介「(あなたと|これから|これからも)」｜Lyric Clip (\d+)$/),d=Date.parse(v.publishedAt);
  if(!m||!Number.isFinite(d)||d>Date.now()||Number(m[2])<1)continue;
  seen.add(v.id);
  const c=extra.find(x=>x.youtubeUrl==="https://youtube.com/shorts/"+v.id||x.youtubeUrl==="https://www.youtube.com/shorts/"+v.id);
  entries.push({id:v.id,song:m[1],num:m[2],day:localDay(d),date:d,tt:tiktokUrl(c?.tiktokVideoUrl),duration:Number.isInteger(c?.durationSeconds)&&c.durationSeconds>0?c.durationSeconds:null,part:typeof c?.part==="string"?c.part:""});
 }
 entries.sort((a,b)=>b.date-a.date);
 if(!entries.length)return;
 function card(v,compact){
  const a=el("article",compact?"lyric-clip-card":"clip");
  if(!compact){a.id=v.id==="IGanC1qqLKc"?"lyric-clip-01":"lyric-clip-"+v.id;const media=el("div","clip-media"),img=el("img","clip-art");img.src="https://i.ytimg.com/vi/"+v.id+"/hqdefault.jpg";img.alt="";img.addEventListener("error",()=>{if(img.src!==new URL(cover,location.href).href)img.src=cover},{once:true});img.loading="lazy";img.decoding="async";media.append(img);a.append(media);}
  const content=compact?a:el("div"),meta=el("div",compact?"lyric-clip-card-meta":"clip-meta");
  meta.append(el("span",compact?"lyric-clip-index":"clip-num","Lyric Clip "+v.num.padStart(2,"0")));const t=el("time","",v.day.replace(/-/g,"."));t.dateTime=v.day;meta.append(t);
  if(v.duration!==null)meta.append(el("span","",Math.floor(v.duration/60)+":"+String(v.duration%60).padStart(2,"0")));
  content.append(meta);const main=compact?el("div","lyric-clip-card-main"):content;
  const title=el("h3","","《"+v.song+"》");main.append(title);if(!compact&&v.part)main.append(el("p","clip-summary",v.part));
  const links=el("div",compact?"lyric-clip-card-links":"clip-links");links.append(external("https://www.youtube.com/shorts/"+v.id,"YouTube Shortsで見る",compact?"lyric-clip-primary":"primary"));if(v.tt)links.append(external(v.tt,"TikTokで見る",""));main.append(links);
  if(compact)content.append(main);else a.append(content);return a;
 }
 if(archive){archive.replaceChildren(...entries.map(v=>card(v,false)));archive.dispatchEvent(new CustomEvent("clip-archive:updated",{bubbles:true}));if(count)count.textContent=String(entries.length).padStart(2,"0")+" CLIPS";if(location.hash){const target=document.getElementById(location.hash.slice(1));if(target)target.scrollIntoView();}}
 if(preview)preview.replaceChildren(...entries.slice(0,3).map(v=>card(v,true)));
}catch{/* Keep verified static fallback when data is unavailable. */}
})();
})();