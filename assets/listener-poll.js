/* Anonymous single-question poll; no personal fields or automatic retries. */
(()=>{
"use strict";
const config=Object.freeze({id:"ep-2026-12-18-favorite-v1",choices:Object.freeze({"anata-to":"あなたと","korekara":"これから","korekaramo":"これからも"}),endpoint:"https://formspree.io/f/xbgjraga"});
const storageKey="listener-poll:"+config.id;
const valid=value=>Object.prototype.hasOwnProperty.call(config.choices,value);
let memory="";
const pendingKey=storageKey+":pending";
let pendingMemory="";
const readPending=()=>{try{return localStorage.getItem(pendingKey) || pendingMemory;}catch{return pendingMemory;}};
const setPending=value=>{pendingMemory=value;try{if(value)localStorage.setItem(pendingKey,value);else localStorage.removeItem(pendingKey);}catch{}};
let busy=false;
const read=()=>{try{const value=localStorage.getItem(storageKey);return valid(value)?value:memory;}catch{return memory;}};
const save=value=>{memory=value;try{localStorage.setItem(storageKey,value);}catch{}};
const sections=[...document.querySelectorAll("[data-listener-poll]")];
const show=(section,message,selected,locked)=>{
 const status=section.querySelector(".listener-poll-status");
 if(status)status.textContent=message;
 section.querySelectorAll("button[data-choice]").forEach(button=>{
  button.disabled=locked;
  button.setAttribute("aria-pressed",String(button.dataset.choice===selected));
 });
};
const showAll=(message,selected,locked)=>sections.forEach(section=>show(section,message,selected,locked));
const already=()=>showAll("回答済みです。ありがとうございます。",read(),true);
const uncertain="送信完了を確認できませんでした。重複を避けるため、同じ回答の再送はお控えください。";
const render=()=>{if(read())already();else if(readPending())showAll(uncertain,readPending(),true);else showAll("","",false);};
render();
window.addEventListener("storage",event=>{if((event.key===storageKey||event.key===pendingKey)&&!busy)render();});
for(const section of sections){
 section.addEventListener("click",async event=>{
  const button=event.target.closest("button[data-choice]");
  if(!button||!section.contains(button)||button.disabled||busy)return;
  if(read()||readPending()){render();return;}
  const choice=button.dataset.choice;
  if(!valid(choice))return;
  busy=true;
  const send=async()=>{
  if(read()||readPending()){render();return;}
  setPending(choice);
  showAll("回答を送信しています…",choice,true);
  const data=new FormData();
  data.set("_subject","LISTENER POLL｜好きな曲");
  data.set("category","LISTENER POLL / 投票");
  data.set("project","listener-poll");
  data.set("poll_id",config.id);
  data.set("choice_id",choice);
  data.set("choice",config.choices[choice]);
  data.set("source",section.dataset.source==="ep"?"ep":"home");
  try{
   const options={signal:AbortSignal.timeout(15000)};
   const response=await fetch(config.endpoint,{...options,method:"POST",body:data,headers:{Accept:"application/json"},credentials:"omit"});
   if(!response.ok){
    if(response.status>=500||response.status===408){showAll(uncertain,choice,true);return;}
    setPending("");
    showAll(response.status===429?"回答が集中しています。時間をおいてお試しください。":"回答を送信できませんでした。もう一度お試しください。","",false);return;
   }
   save(choice);
   setPending("");
   showAll("教えてくださって、ありがとうございます。",choice,true);
  }catch{showAll(uncertain,choice,true);}
  };
  try{
   if(navigator.locks)await navigator.locks.request(storageKey,send);
   else await send();
  }catch{render();}
  finally{busy=false;}
 });
}
})();