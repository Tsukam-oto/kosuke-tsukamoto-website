/* Anonymous single-question poll; no personal fields or automatic retries. */
(()=>{
"use strict";
const config=Object.freeze({id:"ep-2026-12-18-favorite-v1",choices:Object.freeze({"anata-to":"あなたと","korekara":"これから","korekaramo":"これからも"}),endpoint:"https://formspree.io/f/xbgjraga"});
const storageKey="listener-poll:"+config.id;
const valid=value=>Object.prototype.hasOwnProperty.call(config.choices,value);
let memory="";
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
const uncertain="送信完了を確認できませんでした。重複を避けるため、この画面からの再送はお控えください。";
if(read())already();else showAll("","",false);
window.addEventListener("storage",event=>{if(event.key===storageKey&&read()&&!busy)already();});
for(const section of sections){
 section.addEventListener("click",async event=>{
  const button=event.target.closest("button[data-choice]");
  if(!button||!section.contains(button)||button.disabled||busy)return;
  if(read()){already();return;}
  const choice=button.dataset.choice;
  if(!valid(choice))return;
  busy=true;
  showAll("回答を送信しています…",choice,true);
  const data=new FormData();
  data.set("_subject","LISTENER POLL｜心に残った一曲");
  data.set("category","LISTENER POLL / 投票");
  data.set("project","listener-poll");
  data.set("poll_id",config.id);
  data.set("choice_id",choice);
  data.set("choice",config.choices[choice]);
  data.set("source",section.dataset.source==="ep"?"ep":"home");
  try{
   const response=await fetch(config.endpoint,{method:"POST",body:data,headers:{Accept:"application/json"},credentials:"omit"});
   if(!response.ok){
    if(response.status>=500){showAll(uncertain,choice,true);return;}
    showAll(response.status===429?"回答が集中しています。時間をおいてお試しください。":"回答を送信できませんでした。もう一度お試しください。","",false);return;
   }
   save(choice);
   showAll("教えてくださって、ありがとうございます。",choice,true);
  }catch{showAll(uncertain,choice,true);}
  finally{busy=false;}
 });
}
})();