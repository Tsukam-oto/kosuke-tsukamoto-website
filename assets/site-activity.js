/* Public activity display. The JSON contains ONLY public video metadata and aggregate counts. */
(()=>{
"use strict";
const dataUrl="/assets/site-activity.json";
const main=document.querySelector("#news > .wrap > .news-list");
const archive=document.querySelector("#news .topics-history > .news-list");
const received=document.getElementById("voice-received-count");
const published=document.getElementById("voice-published-count");
const footerReceived=document.getElementById("footer-voice-received");
const now=Date.now();
const dateFormat=new Intl.DateTimeFormat("sv-SE",{timeZone:"Asia/Tokyo",year:"numeric",month:"2-digit",day:"2-digit"});
const dateOf=row=>row.querySelector("time[datetime]")?.getAttribute("datetime")||"";
function syncLatest(){
 if(!main)return;
 const rows=[...main.querySelectorAll(":scope > .news-item")].filter(row=>!row.hidden&&dateOf(row)&&row.querySelector("p a")).sort((a,b)=>dateOf(b).localeCompare(dateOf(a)));
 if(!rows.length)return;
 const row=rows[0],time=row.querySelector("time"),link=row.querySelector("p a"),date=document.getElementById("home-latest-date"),target=document.getElementById("home-latest-primary");
 if(date){date.dateTime=dateOf(row);date.textContent=time.textContent.trim();}
 if(target){target.href=link.href;target.textContent=row.dataset.latestLabel||link.textContent.replace(/[→↗]/g,"").trim();}
}
function renderVideos(items){
 if(!main||!archive||!Array.isArray(items))return;
 const ids=new Set([...document.querySelectorAll("#news [data-youtube-id]")].map(x=>x.dataset.youtubeId));
 const rows=[];
 for(const entry of items){
  if(!entry||typeof entry.id!=="string"||!/^[A-Za-z0-9_-]{11}$/.test(entry.id)||ids.has(entry.id)||typeof entry.title!=="string"||!entry.title.trim()||entry.title.length>220||typeof entry.publishedAt!=="string")continue;
  const when=Date.parse(entry.publishedAt);
  if(!Number.isFinite(when)||when>now)continue;
  ids.add(entry.id);
  const date=dateFormat.format(new Date(when));
  const row=document.createElement("div");row.className="news-item";row.id="youtube-"+entry.id;row.dataset.youtubeId=entry.id;row.dataset.latestLabel=entry.title;
  const meta=document.createElement("div");meta.className="topic-meta";
  const badge=document.createElement("span");badge.className="topic-badge";badge.textContent="動画公開";
  const time=document.createElement("time");time.dateTime=date;time.textContent=date.replace(/-/g,".");
  meta.append(badge,time);
  const category=document.createElement("span");category.className="smallcaps";category.textContent="YOUTUBE";
  const p=document.createElement("p"),a=document.createElement("a");a.href="https://www.youtube.com/watch?v="+entry.id;a.textContent=entry.title;a.target="_blank";a.rel="noopener noreferrer";p.append(a);
  row.append(meta,category,p);rows.push(row);
 }
 if(!rows.length)return;
 const all=[...main.querySelectorAll(":scope > .news-item"),...rows].sort((a,b)=>dateOf(b).localeCompare(dateOf(a)));
 const visible=all.filter(row=>!row.hidden);
 const featured=new Set(visible.slice(0,3));
 for(const row of all)if(featured.has(row))main.append(row);
 const older=all.filter(row=>!featured.has(row));
 for(const row of older.reverse())archive.prepend(row);
 // Preserve legacy archive nodes and hidden state; put dated items in descending order.
 const history=[...archive.querySelectorAll(":scope > .news-item")];
 history.sort((a,b)=>dateOf(b).localeCompare(dateOf(a)));
 for(const row of history)archive.append(row);
 syncLatest();
}
function renderCount(voice){
 const count=document.querySelectorAll(".lead-voice, #entries > .entry").length;
 if(published)published.textContent=String(count);
 if(!voice||!Number.isSafeInteger(voice.received)||voice.received<count||typeof voice.asOf!=="string"||!/^\d{4}-\d{2}-\d{2}$/.test(voice.asOf)||voice.asOf>dateFormat.format(new Date(now)))return;
 if(received)received.textContent=String(voice.received);
 if(footerReceived)footerReceived.textContent=voice.received.toLocaleString("ja-JP")+" 件";
 const note=document.getElementById("voice-count-basis");if(note)note.textContent="受信通知をもとに集計 / "+voice.asOf.replace(/-/g,".")+"時点";
}
function renderViews(stats){
 const total=document.getElementById("social-views-total"),date=document.getElementById("social-views-date");
 if(!total)return;
 const counts=[];
 const dates=[];
 for(const key of ["youtube","tiktok"]){
  const item=stats?.[key],el=document.getElementById("social-views-"+key);
  if(!el)continue;
  if(!item||!Number.isSafeInteger(item.views)||item.views<0||typeof item.asOf!=="string"||!/^\d{4}-\d{2}-\d{2}$/.test(item.asOf)||item.asOf>dateFormat.format(new Date(now)))continue;
  counts.push(item.views);dates.push(item.asOf);el.textContent=item.views.toLocaleString("ja-JP");
 }
 const sum=counts.reduce((a,b)=>a+b,0);
 if(counts.length===2&&Number.isSafeInteger(sum))total.textContent=sum.toLocaleString("ja-JP")+" 回";
 if(date&&dates.length===2)date.textContent=(dates[0]===dates[1]?dates[0].replace(/-/g,".")+" 取得":"取得日 YouTube "+dates[0].replace(/-/g,".")+" / TikTok "+dates[1].replace(/-/g,"."))+" / 延べ再生回数";
 if(date&&dates.length===1)date.textContent="一部未取得 / 合計は未表示";
}
syncLatest();renderCount(null);
if(!main&&!received)return;
fetch(dataUrl,{cache:"no-cache",credentials:"same-origin"}).then(res=>{if(!res.ok)throw Error("activity unavailable");return res.json()}).then(data=>{
 if(data?.schema!==1)return;
 renderVideos(data.youtube);renderCount(data.voice);renderViews(data.views);
}).catch(()=>{/* Keep existing news and unavailable count; never invent zero. */}).finally(()=>{document.documentElement.dataset.activityReady="true"});
})();