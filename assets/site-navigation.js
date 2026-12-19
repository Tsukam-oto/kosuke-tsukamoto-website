document.addEventListener('DOMContentLoaded',()=>{
  const menu=document.querySelector('.site-menu');if(!menu)return;
  const panel=menu.querySelector('nav');
  if(panel){
    const routes=[["/releases/","配信作品","RELEASES"],["/lyric-clips/","映像","LYRIC CLIPS"],["https://tsukanomarecords.pages.dev/","束の間 RECORDS","自主制作・出版レーベル（外部）"],["/music-education/","創作プロジェクト","CREATIVE PROJECT"],["/special-thanks/","制作・演奏への感謝","SPECIAL THANKS"],["/works/","作品集","WORKS"],["/lyrics/","詩集","LYRICS"],["/#lyric-box","言葉の組み合わせ","LYRIC BOX"],["/voice-box/","言葉を届ける","VOICE BOX"],["/profile/","プロフィール","PROFILE"],["/contact/","お問い合わせ","CONTACT"]];
    const links=Array.from(panel.querySelectorAll('a[href]'));
    for(const [href,jp,en] of routes){
      let link=links.find(a=>a.getAttribute('href')===href);
      if(!link){link=document.createElement('a');link.href=href;}
      if(!link)continue;
      const label=document.createElement('span');label.className='site-nav-jp';label.textContent=jp;
      const subtitle=document.createElement('span');subtitle.className='site-nav-en';subtitle.textContent=en;
      link.replaceChildren(label,subtitle);panel.append(link);
      if(href.startsWith('/')&&!href.includes('#')&&href===window.location.pathname.replace(/\/+$/, '/'))link.setAttribute('aria-current','page');
    }
  }
  menu.addEventListener('click',e=>{if(e.target.closest('a'))menu.open=false;});
  document.addEventListener('keydown',e=>{if(e.key==='Escape'&&menu.open){menu.open=false;menu.querySelector('summary').focus();}});
  document.addEventListener('click',e=>{if(menu.open&&!menu.contains(e.target))menu.open=false;});
});
/* VOICE_AMBIENT_V1: quiet access from all site pages and poems */
document.addEventListener('DOMContentLoaded', () => {
  const menu = document.querySelector('.site-header .site-menu');
  const header = menu?.closest('.site-header');
  // Keep the existing MENU item as the non-JavaScript fallback.
  if (header && !document.querySelector('.site-voice-quicklink') &&
      window.location.pathname.replace(/\/+$/, '/') !== '/voice-box/') {
    const link = document.createElement('a');
    link.className = 'site-voice-quicklink';
    link.href = '/voice-box/';
    link.setAttribute('aria-label', '言葉を届ける（VOICE BOX）');
    const full = document.createElement('span');
    full.className = 'site-voice-full';
    full.textContent = '言葉を届ける';
    const small = document.createElement('span');
    small.className = 'site-voice-compact';
    small.textContent = '届ける';
    link.append(full, small);
    menu.before(link);
  }

  const poems = {
    'all-around-you':'All around you',
    'haru-ni-afurete':'春にあふれて',
    'muda-2026-03-18':'無題（2026年3月18日）',
    'natsu-wo-suikonde':'夏を吸い込んで',
    'korekara':'これから',
    'tadanaka':'ただなか',
    'harewataru-sora':'晴れ渡る空',
    'anata-to':'あなたと',
    'asa-ni-nattara':'朝になったら',
    'deai':'出会い',
    'negai':'願い'
  };
  // Every link is appended after the existing content of an open poem entry.
  // No poem line, sharing control, or source attribution is modified.
  document.querySelectorAll('.lyrics-list details.lyrics-item[id]').forEach(item => {
    const id = item.id;
    if (!Object.prototype.hasOwnProperty.call(poems, id)) return;
    if (item.querySelector('.voice-poem-feedback')) return;
    const wrap = document.createElement('p');
    wrap.className = 'voice-poem-feedback';
    const link = document.createElement('a');
    link.href = '/voice-box/?poem=' + encodeURIComponent(id) + '#voice-form';
    link.textContent = 'この言葉の感想を届ける';
    link.setAttribute('aria-label', '《' + poems[id] + '》の感想をVOICE BOXへ届ける');
    wrap.append(link);
    item.append(wrap);
  });
});

document.addEventListener('DOMContentLoaded',()=>{
 const footer=document.querySelector('footer');if(!footer)return
 const url='https://tsukanomarecords.pages.dev/'
 if(!footer.querySelector('a[href="'+url+'"]')){const anchor=document.createElement('a');anchor.href=url;anchor.textContent='束の間 RECORDS';anchor.style.cssText='display:inline-flex;align-items:center;min-height:44px;color:inherit';footer.append(anchor)}
})
