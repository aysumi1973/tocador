'use strict';
{
const $=s=>document.querySelector(s);
const esc=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const fmt=s=>{s=Math.max(0,Math.floor(s||0));return Math.floor(s/60)+':'+String(s%60).padStart(2,'0')};
const ico=n=>`<svg><use href="#i-${n}"/></svg>`;
const uid=()=>Date.now().toString(36)+Math.random().toString(36).slice(2,8);
const au=$('#au');
/* Small diary of what the player did (kept only on this phone), so problems on a real phone can be seen. */
const DIAG=(()=>{try{return JSON.parse(localStorage.getItem('diag')||'[]')}catch(e){return []}})();let diagT=0;
function dlog(ev,extra){try{const d=new Date(),a=document.getElementById('au');
 DIAG.push([d.toLocaleTimeString('pt-BR')+' '+(d.getDate())+'/'+(d.getMonth()+1),ev,a&&isFinite(a.currentTime)?a.currentTime.toFixed(0)+'s':'',document.hidden?'oculto':'visível',extra||''].filter(Boolean).join(' · '));
 if(DIAG.length>300)DIAG.splice(0,DIAG.length-300);localStorage.setItem('diag',JSON.stringify(DIAG))}catch(e){}}
DIAG.push('— tocador aberto —');
let needRender=false,userPaused=false,retries=0,switching=false,lastPos=-1,lastMove=Date.now(),recov=0;
const LS={get(k,d){try{const v=localStorage.getItem(k);return v===null?d:JSON.parse(v)}catch(e){return d}},set(k,v){try{localStorage.setItem(k,JSON.stringify(v))}catch(e){}}};
let off={name:'Tocador',tracks:[],playlists:[]};   /* official catalog, managed by the admin */
let mine=[];                                          /* this device's own songs (IndexedDB) */
let myLists=LS.get('listas',[]);                      /* this device's own playlists */
let view=LS.get('view','all'),q='',loaded=false;
let queue=[],qi=-1,shuffle=LS.get('shuf',false),rep=LS.get('rep','all')==='one'?'one':'all',wake=null;
const prevSeen=LS.get('seen',0);
let stName='Tocador';
const toast=m=>{const t=$('#toast');t.textContent=m;t.classList.add('s');clearTimeout(toast.h);toast.h=setTimeout(()=>t.classList.remove('s'),3200)};

/* ---------- own songs: IndexedDB, never leaves this device ---------- */
const IDB={db:null,
 open(){return this.db||(this.db=new Promise((res,rej)=>{const r=indexedDB.open('tocador',1);r.onupgradeneeded=()=>r.result.createObjectStore('mine',{keyPath:'id'});r.onsuccess=()=>res(r.result);r.onerror=()=>rej(r.error)}))},
 async tx(mode,fn){const d=await this.open();return new Promise((res,rej)=>{const t=d.transaction('mine',mode),s=t.objectStore('mine');const r=fn(s);t.oncomplete=()=>res(r&&r.result);t.onerror=()=>rej(t.error)})},
 all(){return this.tx('readonly',s=>s.getAll())},put(v){return this.tx('readwrite',s=>s.put(v))},del(id){return this.tx('readwrite',s=>s.delete(id))}};
const urls={};
const mineUrl=m=>urls[m.id]||(urls[m.id]=URL.createObjectURL(m.blob));

/* ---------- unified track list ---------- */
const offT=()=>off.tracks.map(t=>({id:'o:'+t.id,title:t.title,dur:t.dur,added:t.added,src:'musicas/'+encodeURIComponent(t.file),lyrics:t.lyrics?'musicas/'+encodeURIComponent(t.lyrics)+'?v='+(t.lv||0):'',mine:false}));
const mineT=()=>mine.map(m=>({id:'m:'+m.id,title:m.title,dur:m.dur,added:m.added,mine:true,raw:m}));
let ALL=[];
const rebuild=()=>{ALL=[...offT(),...mineT()]};
const byId=id=>ALL.find(t=>t.id===id);
const saveLists=()=>LS.set('listas',myLists);
const newest=a=>[...a].sort((x,y)=>(y.added||0)-(x.added||0));
function curList(){
 if(view==='all')return newest(ALL.filter(t=>!t.mine));
 if(view==='mine')return newest(ALL.filter(t=>t.mine));
 if(view.startsWith('op:')){const p=off.playlists.find(l=>'op:'+l.id===view);if(p)return (p.ids||[]).map(i=>byId('o:'+i)).filter(Boolean)}
 if(view.startsWith('mp:')){const p=myLists.find(l=>'mp:'+l.id===view);if(p)return p.ids.map(byId).filter(Boolean)}
 view='all';return newest(ALL.filter(t=>!t.mine));
}
const viewName=()=>view==='all'?'Todas as músicas':view==='mine'?'Minhas músicas':view.startsWith('op:')?(off.playlists.find(l=>'op:'+l.id===view)||{}).name||'':(myLists.find(l=>'mp:'+l.id===view)||{}).name||'';

/* ---------- dialog ---------- */
function ask({title,body='',input,ok='OK',danger=false}){
 const d=$('#dlg');$('#dlgH').textContent=title;
 $('#dlgB').innerHTML=(body?`<p style="margin:0 0 12px">${body}</p>`:'')+(input!==undefined?`<input type="text" id="dlgI" maxlength="120">`:'');
 if(input!==undefined)$('#dlgI').value=input;
 const okb=$('#dlgOk');okb.textContent=ok;okb.classList.toggle('danger',danger);
 return new Promise(res=>{
  const done=v=>{d.close();$('#dlgF').onsubmit=null;$('#dlgNo').onclick=null;d.oncancel=null;res(v)};
  $('#dlgF').onsubmit=e=>{e.preventDefault();done(input!==undefined?$('#dlgI').value.trim():true)};
  $('#dlgNo').onclick=()=>done(null);d.oncancel=()=>done(null);
  d.showModal();if(input!==undefined)setTimeout(()=>$('#dlgI').select(),30);
 });
}

/* ---------- render ---------- */
function render(){
 const list=curList();LS.set('view',view);
 const tab=(v,n,c)=>`<button class="tab${v.startsWith('mp:')||v==='mine'?' own':''}" data-v="${esc(v)}" aria-pressed="${view===v}">${esc(n)} <span>${c}</span></button>`;
 $('#tabs').innerHTML=tab('all','Todas',off.tracks.length)+
  off.playlists.map(l=>tab('op:'+l.id,l.name,(l.ids||[]).filter(i=>byId('o:'+i)).length)).join('')+
  tab('mine','Minhas músicas',mine.length)+
  myLists.map(l=>tab('mp:'+l.id,l.name,l.ids.filter(byId).length)).join('')+
  `<button class="tab add" id="newList">+ Nova lista</button>`;
 const my=view.startsWith('mp:')?myLists.find(l=>'mp:'+l.id===view):null;
 $('#lh').innerHTML=my?`<h2>${esc(my.name)}</h2><button class="act lt" id="lRen">Renomear</button><button class="act lt" id="lDel">Apagar lista</button>`:
  view==='mine'?`<h2>Minhas músicas</h2><button class="act" id="addMine">Adicionar do celular</button>`:'';
 const ql=q.toLowerCase(),cur=queue[qi];
 const rows=list.map((t,i)=>({t,i})).filter(({t})=>!ql||String(t.title||'').toLowerCase().includes(ql));
 $('#list').innerHTML=rows.map(({t,i})=>`<li class="row${t.id===cur?' cur':''}" data-id="${esc(t.id)}" style="--i:${i}">
  <span class="num">${t.id===cur?(au.paused?'❚❚':'▶'):i+1}</span>
  <button class="tt" data-a="play">${esc(t.title||'Sem nome')}${(!t.mine&&prevSeen&&t.added>prevSeen)?'<span class="new">Nova</span>':''}${t.mine&&view!=='mine'?'<span class="mi">minha</span>':''}</button>
  <span class="rt">${t.dur?fmt(t.dur):''}${my?`<button class="mb" data-a="up" aria-label="Subir">${ico('up')}</button><button class="mb" data-a="down" aria-label="Descer">${ico('down')}</button>`:''}<button class="mb" data-a="menu" aria-label="Opções">${ico('more')}</button></span></li>`).join('');
 const e=$('#empty');if(!loaded)return;
 e.style.display=rows.length?'none':'block';
 e.textContent=q?'Nenhuma música com esse nome.':my?'Esta lista está vazia. Toque no ⋮ de qualquer música para colocá-la aqui.':
  view==='mine'?'Aqui ficam as músicas que você coloca do seu próprio celular. Elas ficam só neste aparelho.':'Ainda não há músicas aqui. Assim que forem adicionadas, elas aparecem sozinhas.';
}

/* ---------- player ---------- */
const shuf=a=>{for(let i=a.length-1;i>0;i--){const j=Math.floor(Math.random()*(i+1));[a[i],a[j]]=[a[j],a[i]]}return a};
function buildQueue(startId){
 const ids=curList().map(t=>t.id);
 queue=shuffle?[startId,...shuf(ids.filter(x=>x!==startId))]:ids;
 qi=Math.max(0,queue.indexOf(startId));
}
function playId(id){buildQueue(id);load(true)}
function load(go){
 const t=byId(queue[qi]);if(!t){dlog('sem música na fila');stop();return}
 dlog('carregando',(t.title||'').slice(0,30)+(PF.id===t.id&&PF.url?' (pronta)':''));
 let src=t.mine?mineUrl(t.raw):t.src;
 if(PF.cur){URL.revokeObjectURL(PF.cur);PF.cur=''}
 if(!t.mine&&PF.id===t.id&&PF.url){src=PF.url;PF.cur=PF.url;PF.id='';PF.url=''}
 switching=true;userPaused=false;recov=0;lastMove=Date.now();au.src=src;
 advancing=false;
 if(go)playSafe();
 lyLoad(t);envBuild(t);updNow();swap('#nowT','#npT','.npDisc','.cdBox','.tape');
}
function stop(){userPaused=true;au.pause();updNow()}
/* The next official song is downloaded ahead of time while this one plays, so the switch is instant even
   with the screen off or another app open (no waiting for the network in the background). */
const PF={id:'',url:'',cur:'',job:0};
function prefetchNext(){
 if(!queue.length||rep==='one')return;const t=byId(queue[(qi+1)%queue.length]);if(!t||t.mine||PF.id===t.id||queue[qi]===t.id)return;
 if(navigator.connection&&navigator.connection.saveData)return;
 if((off.tracks.find(x=>'o:'+x.id===t.id)||{}).size>40e6)return;
 const job=++PF.job;
 fetch(t.src).then(r=>r.ok?r.blob():Promise.reject(r.status)).then(b=>{if(job!==PF.job)return;if(PF.url)URL.revokeObjectURL(PF.url);PF.id=t.id;PF.url=URL.createObjectURL(b)}).catch(()=>{});
}
let pfT=0;
function next(auto){
 if(!queue.length){const l=curList();if(l.length)playId(l[0].id);return}
 if(auto&&rep==='one'){au.currentTime=0;advancing=false;playSafe();return}
 qi++;
 if(qi>=queue.length)qi=0; /* the list never stops: after the last song it starts again from the first */
 load(true);
}
function prev(){
 if(au.currentTime>3||!queue.length){au.currentTime=0;return}
 qi=qi>0?qi-1:queue.length-1;load(true);
}
function toggle(){
 if(!au.src){const l=curList();if(l.length)playId(shuffle?l[Math.floor(Math.random()*l.length)].id:l[0].id);return}
 if(au.paused){userPaused=false;intr.on=false;au.play().catch(()=>{})}else{userPaused=true;au.pause()}
}
function updNow(){
 const t=byId(queue[qi]);
 const title=t?(t.title||'Sem nome'):'Escolha uma música';
 $('#nowT').textContent=title;$('#carT').textContent=title;
 const sub=t?`${qi+1} de ${queue.length} · ${viewName()}`:'Toque em qualquer faixa da lista para começar.';
 $('#nowS').textContent=sub;$('#carS').textContent=t?`${qi+1} de ${queue.length}`:'';
 const pl=BG.on?!BG.el.paused:!au.paused;
 document.body.classList.toggle('playing',pl);
 for(const b of [$('#bPlay'),$('#cPlay')]){b.innerHTML=ico(pl?'pause':'play');b.setAttribute('aria-label',pl?'Pausar':'Tocar')}
 $('#bShuf').classList.toggle('on',shuffle);$('#bShuf').setAttribute('aria-pressed',shuffle);
 $('#bRep').classList.toggle('on',rep==='one');$('#repTag').textContent=rep==='one'?'1':'';
 $('#bRep').setAttribute('aria-label','Repetir: '+({off:'desligado',all:'todas',one:'uma'})[rep]);
 try{if('mediaSession'in navigator&&t){navigator.mediaSession.metadata=new MediaMetadata({title,artist:stName,album:viewName(),artwork:[{src:'icons/icon-512.png',sizes:'512x512',type:'image/png'}]});navigator.mediaSession.playbackState=pl?'playing':'paused'}}catch(e){}
 if(document.hidden){needRender=true;return}
 if(typeof npSync==='function'&&$('#np').classList.contains('s'))npSync();
 render();
}
document.addEventListener('visibilitychange',()=>{if(!document.hidden&&needRender){needRender=false;updNow()}});
try{const ms=navigator.mediaSession;if(ms){
 ms.setActionHandler('play',()=>{userPaused=false;intr.on=false;if(BG.on)BG.el.play().catch(()=>{});else playSafe();updNow()});
 ms.setActionHandler('pause',()=>{userPaused=true;(BG.on?BG.el:au).pause();updNow()});
 ms.setActionHandler('stop',()=>{userPaused=true;(BG.on?BG.el:au).pause();updNow()});
 ms.setActionHandler('nexttrack',()=>{if(BG.on){userPaused=false;bgStep(1)}else next(false)});
 ms.setActionHandler('previoustrack',()=>{if(BG.on){userPaused=false;bgStep(-1)}else prev()});
 try{ms.setActionHandler('seekto',e=>{if(isFinite(e.seekTime))(BG.on?BG.el:au).currentTime=e.seekTime})}catch(e){}}}catch(e){}
let posT=0;au.addEventListener('timeupdate',()=>{const n=Date.now();if(n-posT<2000)return;posT=n;try{const d=au.duration;if(navigator.mediaSession&&navigator.mediaSession.setPositionState&&isFinite(d)&&d>0)navigator.mediaSession.setPositionState({duration:d,playbackRate:au.playbackRate||1,position:Math.min(d,au.currentTime)})}catch(e){}});
au.addEventListener('play',updNow);au.addEventListener('pause',updNow);
au.addEventListener('ended',()=>{if(!advancing){advancing=true;next(true)}});
['play','playing','ended','waiting','stalled','emptied'].forEach(ev=>au.addEventListener(ev,()=>dlog(ev)));
au.addEventListener('pause',()=>dlog('pause',(userPaused?'usuário':'')+(switching?' troca':'')));
au.addEventListener('error',()=>dlog('erro',au.error?'código '+au.error.code:''));
document.addEventListener('visibilitychange',()=>dlog(document.hidden?'tela saiu':'tela voltou','EQ '+(EQ.on?'lig':'desl')+' turbo '+(EQ.boost?'lig':'desl')+(VU.ctx?' motor '+VU.ctx.state:'')));
window.addEventListener('pagehide',()=>dlog('página escondida'));window.addEventListener('freeze',()=>dlog('página congelada'));window.addEventListener('resume',()=>dlog('página descongelada'));
/* Phones (especially with the screen locked) may refuse to start a new song once the previous one has fully
   stopped. So we switch to the next song a moment before the end, while audio is still playing, and keep
   retrying if the phone refused. */
let advancing=false,pendingPlay=false;
function playSafe(){const p=au.play();if(p&&p.catch)p.then(()=>{pendingPlay=false}).catch(e=>{dlog('play recusado',e&&e.name);pendingPlay=true;if(!document.hidden)toast('Toque em ▶ para continuar.')})}
au.addEventListener('timeupdate',()=>{const d=au.duration;
 if(!advancing&&rep!=='one'&&!au.paused&&isFinite(d)&&d>2&&d-au.currentTime<0.25){advancing=true;next(true)}});
document.addEventListener('visibilitychange',()=>{if(!document.hidden&&pendingPlay&&au.src)playSafe()});
au.addEventListener('playing',()=>{pendingPlay=false;retries=0;switching=false;clearTimeout(pfT);pfT=setTimeout(prefetchNext,4000)});
/* Safety net, once per second: if a song reached its end and nothing moved on (some phones skip the
   'ended' signal or refuse the first play() with the screen locked), move on or try again. */
/* ---------- keep-alive (Android) ----------
   The report from a real phone showed the song "playing" in the background (time moving) but silent a few
   seconds after a track change: during the switch Android drops the player's right to make sound in the
   background. A tiny silent sound, looping without a break while the music plays, keeps that right for the
   whole time. iPhone plays only one sound at a time, so this is Android only. */
const KA={el:null,url:''};
const isAndroid=/Android/i.test(navigator.userAgent);
function kaEl(){if(!KA.el){const n=8000,b=new ArrayBuffer(44+n*2),v=new DataView(b),w=(o,t)=>{for(let i=0;i<t.length;i++)v.setUint8(o+i,t.charCodeAt(i))};
  w(0,'RIFF');v.setUint32(4,36+n*2,true);w(8,'WAVE');w(12,'fmt ');v.setUint32(16,16,true);v.setUint16(20,1,true);v.setUint16(22,1,true);v.setUint32(24,8000,true);v.setUint32(28,16000,true);v.setUint16(32,2,true);v.setUint16(34,16,true);w(36,'data');v.setUint32(40,n*2,true);
  KA.url=URL.createObjectURL(new Blob([b],{type:'audio/wav'}));const a=new Audio(KA.url);a.loop=true;a.preload='auto';a.setAttribute('aria-hidden','true');KA.el=a}return KA.el}
function kaSync(){if(!isAndroid)return;const want=!userPaused&&!!au.src&&(BG.on||!au.paused||switching);
 const a=kaEl();if(want&&a.paused)a.play().catch(()=>{});else if(!want&&!a.paused)a.pause()}
['play','playing','pause','emptied'].forEach(ev=>au.addEventListener(ev,()=>setTimeout(kaSync,0)));

/* ---------- background mode ----------
   With the equalizer or "som turbinado" on, the sound goes through the phone's sound engine (Web Audio),
   and Android/iPhone stop that engine soon after the screen goes off. So when the page is hidden we hand the
   song over to a plain player without effects, at the same point, and it keeps going through the list.
   When the person comes back, the song returns to the main player with the effects. */
const BG={on:false,el:null,retry:0};
function bgEl(){if(!BG.el){const a=new Audio();a.preload='auto';
 a.addEventListener('ended',()=>{dlog('2º plano: fim da música');bgStep(rep==='one'?0:1)});
 a.addEventListener('error',()=>{if(BG.on&&a.src){dlog('2º plano: erro');setTimeout(()=>bgStep(1),800)}});
 a.addEventListener('pause',()=>{if(BG.on)dlog('2º plano: pause',userPaused?'usuário':'')});
 a.addEventListener('playing',()=>{if(BG.on){BG.retry=0;try{navigator.mediaSession.playbackState='playing'}catch(e){}}});
 BG.el=a}return BG.el}
async function toBg(){
 if(BG.on||!isMob||!VU.ctx||au.paused||!au.src||(typeof SC!=='undefined'&&SC.on))return;
 const a=bgEl(),pos=au.currentTime;a.src=au.currentSrc||au.src;
 a.addEventListener('loadedmetadata',()=>{try{a.currentTime=pos}catch(e){}},{once:true});
 BG.on=true;
 try{await a.play()}catch(e){BG.on=false;dlog('2º plano recusado',e&&e.name);return}
 try{a.currentTime=Math.max(pos,au.currentTime)}catch(e){}
 au.pause();dlog('2º plano: sem efeitos');
}
function bgStep(dir){
 if(!queue.length)return;qi=((qi+dir)%queue.length+queue.length)%queue.length;
 const t=byId(queue[qi]);if(!t)return;
 let src=t.mine?mineUrl(t.raw):t.src;
 if(!t.mine&&PF.id===t.id&&PF.url){if(PF.cur)URL.revokeObjectURL(PF.cur);src=PF.url;PF.cur=PF.url;PF.id='';PF.url=''}
 const a=BG.el;a.src=src;a.play().catch(e=>dlog('2º plano: play recusado',e&&e.name));BG.retry=Date.now()+4000;
 dlog('2º plano: carregando',(t.title||'').slice(0,30));updNow();clearTimeout(pfT);pfT=setTimeout(prefetchNext,4000);
}
function fromBg(){
 if(!BG.on)return;const a=BG.el,pos=a.currentTime,was=!a.paused,t=byId(queue[qi]);
 BG.on=false;const go=was&&!userPaused;switching=go;lastMove=Date.now();au.src=a.currentSrc||a.src;
 au.addEventListener('loadedmetadata',()=>{try{au.currentTime=pos}catch(e){}},{once:true});
 if(go)playSafe();
 a.pause();a.removeAttribute('src');try{a.load()}catch(e){}
 if(t){lyLoad(t);envBuild(t)}updNow();dlog('2º plano: voltou com efeitos');
}

/* Only the person pauses on purpose (our buttons, the lock screen controls). Any other pause (a phone call,
   the screen going to sleep, another app taking the sound) is an interruption: we try to resume by ourselves,
   a few seconds later and then at growing intervals, for up to 30 minutes. */
const intr={on:false,at:0,next:0,step:4000};
au.addEventListener('pause',()=>{if(BG.on||switching||userPaused||au.ended||(isFinite(au.duration)&&au.duration-au.currentTime<0.4))return;
 intr.on=true;intr.at=Date.now();intr.step=4000;intr.next=Date.now()+intr.step});
au.addEventListener('playing',()=>{intr.on=false});
function intrResume(){if(!intr.on||userPaused||!au.src||!au.paused)return;dlog('tentando voltar');intr.next=Date.now()+intr.step;intr.step=Math.min(30000,intr.step*1.6);
 if(VU.ctx&&VU.ctx.state!=='running')VU.ctx.resume().catch(()=>{});const p=au.play();if(p&&p.catch)p.catch(e=>dlog('volta recusada',e&&e.name))}
document.addEventListener('visibilitychange',()=>{if(document.hidden)toBg();else{fromBg();if(intr.on){intr.step=4000;intrResume()}}});
window.addEventListener('pagehide',()=>toBg());
window.addEventListener('focus',()=>{if(intr.on){intr.step=4000;intrResume()}});
window.addEventListener('pageshow',()=>{if(intr.on)intrResume()});
au.addEventListener('play',()=>{userPaused=false});
/* Also catches a song that is "playing" but whose time stopped moving (internet dropped in the background,
   the phone froze the download): after 8 s it reloads the song where it was, and if that fails twice, or
   the song was almost over, it moves on. And if the sound engine (equalizer / som turbinado) was put to
   sleep by the phone, it is woken up. */
setInterval(()=>{
 kaSync();
 if(BG.on){const a=BG.el;if(a.paused&&!userPaused&&!a.ended&&Date.now()>=BG.retry){BG.retry=Date.now()+4000;a.play().catch(e=>dlog('2º plano: play recusado',e&&e.name))}return}
 if(VU.ctx&&VU.ctx.state!=='running'&&!au.paused)VU.ctx.resume().catch(()=>{});
 if(!au.src||advancing)return;
 const now=Date.now(),d=au.duration,c=au.currentTime;
 if(c!==lastPos){lastPos=c;lastMove=now}
 if(au.paused&&!switching){lastMove=now}
 if(userPaused&&!switching)return;
 if(intr.on&&au.paused&&!switching){if(Date.now()-intr.at>30*60000)intr.on=false;else if(Date.now()>=intr.next)intrResume();return}
 const atEnd=au.ended||(isFinite(d)&&d>2&&c>=d-0.15);
 if(atEnd){advancing=true;next(true);return}
 if((pendingPlay||switching)&&au.paused&&retries<30){retries++;playSafe()}
 const busy=(typeof seeking!=='undefined'&&seeking)||(typeof npSeeking!=='undefined'&&npSeeking)||(typeof SC!=='undefined'&&SC.on);
 if(now-lastMove>(switching?10000:8000)&&!busy&&!(au.paused&&pendingPlay&&!switching)){
  lastMove=now;
  if((isFinite(d)&&d-c<12)||recov>=2){dlog('presa: pulando');recov=0;advancing=true;next(true);return}
  dlog('presa: recarregando');recov++;const pos=c,s=au.src;switching=true;au.src=s;
  au.addEventListener('loadedmetadata',()=>{try{if(pos>0)au.currentTime=pos}catch(e){}},{once:true});
  playSafe();
 }
},1000);
au.addEventListener('error',()=>{if(au.src){toast('Não consegui tocar esta música. Pulando para a próxima.');setTimeout(()=>next(true),800)}});
let seeking=false;
au.addEventListener('timeupdate',()=>{
 const d=au.duration||0,c=au.currentTime||0;
 $('#tCur').textContent=fmt(c);$('#tDur').textContent=fmt(d);
 if(!seeking)$('#seek').value=d?Math.round(c/d*1000):0;
 $('#carP').style.width=(d?c/d*100:0)+'%';
});
$('#seek').addEventListener('input',()=>{seeking=true});
$('#seek').addEventListener('change',e=>{seeking=false;if(au.duration)au.currentTime=e.target.value/1000*au.duration});
$('#bPlay').onclick=toggle;$('#cPlay').onclick=toggle;
$('#bNext').onclick=()=>next(false);$('#cNext').onclick=()=>next(false);
$('#bPrev').onclick=prev;$('#cPrev').onclick=prev;
$('#bShuf').onclick=()=>{shuffle=!shuffle;LS.set('shuf',shuffle);const cur=queue[qi];if(cur)buildQueue(cur);updNow();toast(shuffle?'Ordem aleatória ligada':'Ordem aleatória desligada')};
$('#bRep').onclick=()=>{rep=rep==='one'?'all':'one';LS.set('rep',rep);updNow();
 toast(rep==='one'?'Repetindo esta música':'Tocando a lista toda, sem parar')};

/* car mode */
const getWake=async()=>{try{wake=await navigator.wakeLock.request('screen')}catch(e){}};
$('#carBtn').onclick=async()=>{$('#car').classList.add('s');$('#carSt').textContent=stName;
 try{await document.documentElement.requestFullscreen()}catch(e){}getWake()};
$('#carX').onclick=()=>{$('#car').classList.remove('s');try{if(document.fullscreenElement)document.exitFullscreen()}catch(e){}try{wake&&wake.release()}catch(e){}wake=null};
document.addEventListener('visibilitychange',()=>{if(!document.hidden&&$('#car').classList.contains('s'))getWake()});
document.addEventListener('keydown',e=>{if(e.key==='Escape'){$('#eqv').classList.remove('s');$('#lyv').classList.remove('s');$('#np').classList.remove('s')}if(e.target.tagName==='INPUT'||$('#dlg').open)return;
 if(e.code==='Space'){e.preventDefault();toggle()}else if(e.key==='ArrowRight'&&e.shiftKey)next(false);else if(e.key==='ArrowLeft'&&e.shiftKey)prev()});

/* ---------- list events ---------- */
$('#q').addEventListener('input',e=>{q=e.target.value.trim();render()});
$('#tabs').addEventListener('click',async e=>{
 const b=e.target.closest('button');if(!b)return;
 if(b.id==='newList'){const n=await ask({title:'Nova lista de reprodução',body:'Ela fica só neste celular. Você pode misturar as músicas do tocador com as suas.',input:'',ok:'Criar'});
  if(n){const l={id:uid(),name:n,ids:[]};myLists.push(l);saveLists();view='mp:'+l.id;render();toast('Lista criada. Use o ⋮ das músicas para colocá-las aqui.')}return}
 view=b.dataset.v;animList();render();
});
$('#lh').addEventListener('click',async e=>{
 if(e.target.id==='addMine'){$('#mineFile').click();return}
 const p=myLists.find(l=>'mp:'+l.id===view);if(!p)return;
 if(e.target.id==='lRen'){const n=await ask({title:'Renomear lista',input:p.name,ok:'Salvar'});if(n){p.name=n;saveLists();render()}}
 if(e.target.id==='lDel'){if(await ask({title:'Apagar a lista "'+p.name+'"?',body:'As músicas não são apagadas. Só a lista some.',ok:'Apagar',danger:true})){myLists=myLists.filter(l=>l!==p);saveLists();view='all';render()}}
});
$('#list').addEventListener('click',async e=>{
 const b=e.target.closest('[data-a]');if(!b)return;
 const id=b.closest('.row').dataset.id,a=b.dataset.a,t=byId(id);if(!t)return;
 if(a==='play'){if(queue[qi]===id&&au.src){toggle()}else playId(id);return}
 if(a==='up'||a==='down'){const p=myLists.find(l=>'mp:'+l.id===view);if(!p)return;const ids=p.ids.filter(byId);const i=ids.indexOf(id),j=a==='up'?i-1:i+1;
  if(j<0||j>=ids.length)return;[ids[i],ids[j]]=[ids[j],ids[i]];p.ids=ids;saveLists();render();return}
 if(a==='menu')menu(t);
});
async function menu(t){
 const my=myLists.find(l=>'mp:'+l.id===view);
 const d=$('#dlg');$('#dlgH').textContent=t.title||'Sem nome';
 $('#dlgB').innerHTML=`<div style="font-weight:600;margin-bottom:4px">Colocar nas minhas listas</div>`+
  (myLists.length?myLists.map(l=>`<label class="chk"><input type="checkbox" value="${esc(l.id)}"${l.ids.includes(t.id)?' checked':''}>${esc(l.name)}</label>`).join(''):'<p style="color:var(--mut);margin:4px 0">Você ainda não tem listas. Toque em "+ Nova lista" para criar uma.</p>')+
  `<div style="display:flex;gap:8px;flex-wrap:wrap;margin-top:16px">${my?'<button type="button" class="act lt" data-m="out">Tirar desta lista</button>':''}${t.mine?'<button type="button" class="act lt" data-m="ren">Renomear</button><button type="button" class="act lt" data-m="del" style="color:var(--hot)">Apagar do celular</button>':''}${!t.mine?`<button type="button" class="act lt" data-m="dmp3">${/\.mp3$/i.test(t.src||'')?'Baixar MP3':'Baixar música'}</button><button type="button" class="act lt" data-m="dwav">Baixar WAV</button>`:''}${!t.mine&&admTok()?'<button type="button" class="act lt" data-m="odel" style="color:var(--hot)">Apagar para todos</button>':''}</div>`;
 $('#dlgOk').textContent='Salvar';$('#dlgOk').classList.remove('danger');
 const res=await new Promise(res=>{
  const done=v=>{d.close();$('#dlgB').onclick=null;$('#dlgF').onsubmit=null;res(v)};
  $('#dlgB').onclick=e=>{const m=e.target.closest('[data-m]');if(m)done(m.dataset.m)};
  $('#dlgF').onsubmit=e=>{e.preventDefault();done([...$('#dlgB').querySelectorAll('input:checked')].map(i=>i.value))};
  $('#dlgNo').onclick=()=>done(null);d.oncancel=()=>done(null);d.showModal();
 });
 if(!res)return;
 if(Array.isArray(res)){for(const l of myLists){const has=l.ids.includes(t.id),want=res.includes(l.id);if(has&&!want)l.ids=l.ids.filter(x=>x!==t.id);if(want&&!has)l.ids.push(t.id)}saveLists();render();toast('Listas atualizadas')}
 else if(res==='out'){my.ids=my.ids.filter(x=>x!==t.id);saveLists();render()}
 else if(res==='ren'){const n=await ask({title:'Renomear música',input:t.title||'',ok:'Salvar'});if(n){t.raw.title=n;await IDB.put(t.raw);await loadMine()}}
 else if(res==='dmp3'||res==='dwav')dlTrack(t,res==='dwav');
 else if(res==='odel'){
  if(!await ask({title:'Apagar "'+(t.title||'esta música')+'" para todos?',body:'Ela some do tocador de todo mundo em cerca de 1 minuto. Não dá para desfazer.',ok:'Apagar',danger:true}))return;
  toast('Apagando…');
  try{await ghDeleteTrack(t.id.slice(2));
   off.tracks=off.tracks.filter(x=>'o:'+x.id!==t.id);off.playlists.forEach(pl=>pl.ids=(pl.ids||[]).filter(i=>'o:'+i!==t.id));
   if(queue[qi]===t.id){userPaused=true;au.pause();au.removeAttribute('src')}
   rebuild();queue=queue.filter(byId);updNow();toast('Música apagada. Em cerca de 1 minuto some para todos.')}
  catch(e){console.error(e);toast(e&&e.status===401?'Sua chave de administrador venceu. Entre de novo na área do administrador.':'Não consegui apagar agora. Tente de novo.')}
 }
 else if(res==='del'){
  if(!await ask({title:'Apagar "'+(t.title||'esta música')+'" deste celular?',body:'Ela some só deste aparelho. Não dá para desfazer.',ok:'Apagar',danger:true}))return;
  if(queue[qi]===t.id){userPaused=true;au.pause();au.removeAttribute('src')}
  for(const l of myLists)l.ids=l.ids.filter(x=>x!==t.id);saveLists();
  await IDB.del(t.raw.id);if(urls[t.raw.id]){URL.revokeObjectURL(urls[t.raw.id]);delete urls[t.raw.id]}
  await loadMine();toast('Música apagada deste celular');
 }
}

/* ---------- download an official song (MP3 as published, or WAV made in the phone) ---------- */
const safeName=n=>(String(n||'musica').normalize('NFD').replace(/[\u0300-\u036f]/g,'').replace(/[^\x20-\x7e]/g,'').replace(/[\\/:*?"<>|]+/g,' ').replace(/\s+/g,' ').trim()||'musica').slice(0,80);
function saveBlob(b,name){const u=URL.createObjectURL(b),a=document.createElement('a');a.href=u;a.download=name;document.body.appendChild(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(u),60000)}
function toWav(ab){
 const ch=Math.min(2,ab.numberOfChannels),n=ab.length,sr=ab.sampleRate,buf=new ArrayBuffer(44+n*ch*2),v=new DataView(buf);
 const w=(o,str)=>{for(let i=0;i<str.length;i++)v.setUint8(o+i,str.charCodeAt(i))};
 w(0,'RIFF');v.setUint32(4,36+n*ch*2,true);w(8,'WAVE');w(12,'fmt ');v.setUint32(16,16,true);v.setUint16(20,1,true);v.setUint16(22,ch,true);
 v.setUint32(24,sr,true);v.setUint32(28,sr*ch*2,true);v.setUint16(32,ch*2,true);v.setUint16(34,16,true);w(36,'data');v.setUint32(40,n*ch*2,true);
 const d=[...Array(ch)].map((_,c)=>ab.getChannelData(c));let o=44;
 for(let i=0;i<n;i++)for(let c=0;c<ch;c++){const x=Math.max(-1,Math.min(1,d[c][i]));v.setInt16(o,x<0?x*32768:x*32767,true);o+=2}
 return new Blob([buf],{type:'audio/wav'});
}
let dlBusy=false;
async function dlTrack(t,wav){
 if(dlBusy){toast('Espere o download anterior terminar.');return}dlBusy=true;
 const name=safeName(t.title),ext=(String(t.src||'').match(/\.(\w+)$/)||[,'mp3'])[1].toLowerCase();
 try{
  toast(wav?'Preparando o WAV… pode levar alguns segundos.':'Baixando…');
  const r=await fetch(t.src);if(!r.ok)throw new Error('http '+r.status);
  if(!wav){saveBlob(await r.blob(),name+'.'+ext);toast('Download iniciado.');return}
  const data=await r.arrayBuffer(),O=window.OfflineAudioContext||window.webkitOfflineAudioContext;
  const ab=await new Promise((ok,bad)=>{const oc=new O(2,1,44100);const p=oc.decodeAudioData(data,ok,bad);if(p&&p.then)p.then(ok,bad)});
  saveBlob(toWav(ab),name+'.wav');toast('Download do WAV iniciado.');
 }catch(e){console.error(e);toast('Não consegui baixar agora. Verifique a internet e tente de novo.')}
 finally{dlBusy=false}
}

/* ---------- player report ---------- */
$('#diagBtn').onclick=async()=>{
 const txt=['Tocador · '+navigator.userAgent,'Instalado: '+(matchMedia('(display-mode: standalone)').matches?'sim':'não')+' · EQ '+(EQ.on?'ligado':'desligado')+' · turbo '+(EQ.boost?'ligado':'desligado'),...DIAG.slice(-120).reverse()].join('\n');
 const d=$('#dlg');$('#dlgH').textContent='Relatório do tocador';
 $('#dlgB').innerHTML='<p style="margin:0 0 8px;color:var(--mut)">Os acontecimentos mais recentes aparecem primeiro. Tire um print ou toque em Copiar e mande para o Alex.</p><pre class="diag"></pre>';
 $('#dlgB').querySelector('pre').textContent=txt;$('#dlgOk').textContent='Copiar';$('#dlgOk').classList.remove('danger');
 const ok=await new Promise(res=>{const done=v=>{d.close();$('#dlgF').onsubmit=null;res(v)};$('#dlgF').onsubmit=e=>{e.preventDefault();done(true)};$('#dlgNo').onclick=()=>done(false);d.oncancel=()=>done(false);d.showModal()});
 if(ok){try{await navigator.clipboard.writeText(txt);toast('Relatório copiado')}catch(e){toast('Não deu para copiar. Tire um print.')}}
};

/* ---------- own songs from the phone ---------- */
const clean=n=>n.replace(/\.[^.]+$/,'').replace(/[_]+/g,' ').replace(/\s+/g,' ').trim()||'Sem nome';
const durOf=blob=>new Promise(res=>{const a=new Audio(),u=URL.createObjectURL(blob);a.preload='metadata';
 const end=v=>{URL.revokeObjectURL(u);res(v)};a.onloadedmetadata=()=>end(isFinite(a.duration)?Math.round(a.duration):0);a.onerror=()=>end(-1);a.src=u;setTimeout(()=>end(0),8000)});
$('#addTop').onclick=()=>$('#mineFile').click();
$('#mineFile').addEventListener('change',async e=>{
 const files=[...e.target.files];e.target.value='';if(!files.length)return;
 let ok=0,bad=[];toast(files.length>1?'Adicionando '+files.length+' músicas…':'Adicionando a música…');
 try{if(navigator.storage&&navigator.storage.persist)await navigator.storage.persist()}catch(err){}
 for(const f of files){
  const d=await durOf(f);if(d<0){bad.push(clean(f.name));continue}
  try{await IDB.put({id:uid(),title:clean(f.name),dur:d,added:Date.now(),blob:f});ok++}catch(err){bad.push(clean(f.name))}
 }
 await loadMine();view='mine';render();
 if(bad.length)await ask({title:'Algumas músicas não entraram',body:esc(bad.join(', '))+'. Este celular não conseguiu ler esses arquivos, ou o espaço acabou.',ok:'Entendi'});
 else toast(ok===1?'Música adicionada ao seu celular':ok+' músicas adicionadas ao seu celular');
});
async function loadMine(){try{mine=(await IDB.all())||[]}catch(e){mine=[]}rebuild();const cur=queue[qi];queue=queue.filter(byId);qi=queue.indexOf(cur);updNow()}


/* ---------- equalizer ---------- */
const EQF=[32,64,125,250,500,1000,2000,4000,8000,16000];
const EQP=[['normal','Normal',[0,0,0,0,0,0,0,0,0,0]],['carro','Carro',[4,3,2,0,-1,0,1,2,3,3]],['graves','Graves forte',[6,5,4,2,0,0,0,0,0,0]],
 ['vocal','Voz',[-2,-2,-1,0,2,4,4,3,1,0]],['rock','Rock',[4,3,1,-1,-2,-1,1,3,4,4]],['eletro','Eletrônica',[5,4,2,0,-2,0,1,2,4,5]],
 ['acustico','Acústico',[2,2,1,1,0,1,2,3,2,1]],['agudos','Agudos',[0,0,0,0,0,1,2,4,5,6]]];
const EQ={on:false,g:new Array(10).fill(0),p:'normal',boost:false};
try{const v=JSON.parse(localStorage.getItem('eq')||'null');if(v&&Array.isArray(v.g)&&v.g.length===10){EQ.on=!!v.on;EQ.g=v.g.map(x=>Math.max(-12,Math.min(12,+x||0)));EQ.p=String(v.p||'');EQ.boost=!!v.boost}}catch(e){}
const eqSave=()=>{try{localStorage.setItem('eq',JSON.stringify(EQ))}catch(e){}};
const fLbl=f=>f>=1000?(f/1000)+'k':String(f);
const mkFilters=ctx=>EQF.map((f,i)=>{const b=ctx.createBiquadFilter();b.type=i===0?'lowshelf':i===9?'highshelf':'peaking';b.frequency.value=f;b.Q.value=1.4;return b});
function eqApply(){
 if(!VU.ctx&&((EQ.on&&EQ.g.some(x=>x))||EQ.boost))vuInit();
 if(!VU.flt)return;const t=VU.ctx.currentTime,mx=Math.max(0,...EQ.g);
 VU.flt.forEach((f,i)=>f.gain.setTargetAtTime(EQ.on?EQ.g[i]:0,t,.03));
 VU.pre.gain.setTargetAtTime(EQ.on?Math.pow(10,-mx*.6/20):1,t,.03);
 if(VU.bst){const b=EQ.boost;VU.bst.dry.gain.setTargetAtTime(b?0:1,t,.05);VU.bst.wet.gain.setTargetAtTime(b?1:0,t,.05)}
}
/* "Som turbinado": stronger bass and treble, wider stereo, louder without distortion (compressor + limiter). */
function mkBoost(ctx,inp,out){
 const dry=ctx.createGain(),wet=ctx.createGain();dry.gain.value=1;wet.gain.value=0;
 const lo=ctx.createBiquadFilter();lo.type='lowshelf';lo.frequency.value=80;lo.gain.value=4;
 const pu=ctx.createBiquadFilter();pu.type='peaking';pu.frequency.value=3200;pu.Q.value=.9;pu.gain.value=1.5;
 const hi=ctx.createBiquadFilter();hi.type='highshelf';hi.frequency.value=9000;hi.gain.value=3.5;
 const st=ctx.createGain();st.channelCount=2;st.channelCountMode='explicit';st.channelInterpretation='speakers';
 const sp=ctx.createChannelSplitter(2),mg=ctx.createChannelMerger(2),w=1.45,a=(1+w)/2,c=(1-w)/2;
 const g=v=>{const n=ctx.createGain();n.gain.value=v;return n};
 const LL=g(a),RL=g(c),RR=g(a),LR=g(c);
 sp.connect(LL,0);sp.connect(LR,0);sp.connect(RR,1);sp.connect(RL,1);LL.connect(mg,0,0);RL.connect(mg,0,0);RR.connect(mg,0,1);LR.connect(mg,0,1);
 const cp=ctx.createDynamicsCompressor();cp.threshold.value=-26;cp.knee.value=30;cp.ratio.value=2;cp.attack.value=.03;cp.release.value=1.2;
 const mk=g(Math.pow(10,6/20));
 /* soft clipper instead of a fast limiter: it never turns the volume up and down, it only rounds off the
    rare peaks above -4 dBFS, so there is no pumping */
 const lim=ctx.createWaveShaper(),N=4096,cv=new Float32Array(N),T=.63;
 for(let i=0;i<N;i++){const x=i/(N-1)*2-1,ax=Math.abs(x);cv[i]=ax<=T?x:Math.sign(x)*(T+(1-T)*Math.tanh((ax-T)/(1-T)))*.98}
 lim.curve=cv;lim.oversample='2x';
 inp.connect(dry);dry.connect(out);
 inp.connect(lo);lo.connect(pu);pu.connect(hi);hi.connect(st);st.connect(sp);mg.connect(cp);cp.connect(mk);mk.connect(lim);const ce=g(.94);lim.connect(ce);ce.connect(wet);wet.connect(out);
 return {dry,wet};
}
function boostRender(){
 $('#boost').setAttribute('aria-pressed',EQ.boost);
 $('#boostS').textContent=EQ.boost?'Ligado: graves e agudos realçados, volume maior sem distorcer e som mais aberto.':'Desligado. Toque para deixar o som mais forte e encorpado.';
}
$('#boost').onclick=()=>{EQ.boost=!EQ.boost;
 if(EQ.boost){if(isMob)$('#eqNote').textContent='No celular, com o som turbinado ou o equalizador ligado, a música pode parar quando a tela bloqueia. No carro, use o Modo carro, que mantém a tela acesa.';
  vuInit();if(VU.ctx&&VU.ctx.state!=='running')VU.ctx.resume().catch(()=>{})}
 eqApply();eqSave();boostRender();eqRender()};
let OC=null,OF=null;
function eqCurve(){
 const c=$('#eqc');if(!c||c.offsetParent===null)return;
 const r=c.getBoundingClientRect(),dpr=Math.min(2,window.devicePixelRatio||1),W=Math.round(r.width*dpr),H=Math.round(r.height*dpr);if(!W||!H)return;
 c.width=W;c.height=H;const g=c.getContext('2d');g.clearRect(0,0,W,H);
 const fx=f=>Math.log(f/20)/Math.log(1000)*W,dy=d=>H/2-d/15*H/2;
 g.strokeStyle='rgba(255,230,240,.1)';g.lineWidth=1;g.fillStyle='rgba(231,185,207,.7)';g.font=`600 ${11*dpr}px ${FONT}`;g.textBaseline='top';
 for(const f of [50,100,200,500,1000,2000,5000,10000]){g.beginPath();g.moveTo(fx(f),0);g.lineTo(fx(f),H);g.stroke()}
 for(const d of [-12,-6,0,6,12]){g.beginPath();g.moveTo(0,dy(d));g.lineTo(W,dy(d));g.stroke();if(d)g.fillText((d>0?'+':'')+d+' dB',6*dpr,dy(d)+2*dpr)}
 const n=Math.min(400,W),fr=new Float32Array(n);for(let i=0;i<n;i++)fr[i]=20*Math.pow(1000,i/(n-1));
 const tot=new Float32Array(n);
 try{if(!OC){const O=window.OfflineAudioContext||window.webkitOfflineAudioContext;OC=new O(1,128,44100);OF=mkFilters(OC)}
  const mag=new Float32Array(n),ph=new Float32Array(n);
  OF.forEach((f,i)=>{f.gain.value=EQ.on?EQ.g[i]:0;f.getFrequencyResponse(fr,mag,ph);for(let k=0;k<n;k++)tot[k]+=20*Math.log10(Math.max(1e-6,mag[k]))})}catch(e){}
 const col=EQ.on?'#ffcf3d':'rgba(255,230,240,.4)';
 g.beginPath();for(let k=0;k<n;k++){const X=k/(n-1)*W,Y=dy(Math.max(-15,Math.min(15,tot[k])));k?g.lineTo(X,Y):g.moveTo(X,Y)}
 g.strokeStyle=col;g.lineWidth=2.5*dpr;g.shadowColor=col;g.shadowBlur=EQ.on?10*dpr:0;g.stroke();g.shadowBlur=0;
 g.lineTo(W,H/2);g.lineTo(0,H/2);g.closePath();g.fillStyle=EQ.on?'rgba(255,207,61,.15)':'rgba(255,230,240,.05)';g.fill();
}
function eqRender(){
 $('#eqOn').checked=EQ.on;$('#eqv').classList.toggle('off',!EQ.on);
 $('#es').innerHTML=EQF.map((f,i)=>`<label class="eb"><b id="eqv${i}">${EQ.g[i]>0?'+':''}${EQ.g[i]}</b><input type="range" min="-12" max="12" step="1" value="${EQ.g[i]}" data-i="${i}" aria-label="${fLbl(f)} Hz"><span>${fLbl(f)}</span></label>`).join('');
 $('#ep').innerHTML=EQP.map(([k,n])=>`<button data-k="${k}" aria-pressed="${EQ.p===k}">${n}</button>`).join('');
 $('#eqBtn').classList.toggle('y',false);$('#eqBtn').textContent=EQ.on||EQ.boost?'Equalizador: ligado':'Equalizador';boostRender();
 eqCurve();
}
function eqTurnOn(){
 if(EQ.on)return;EQ.on=true;
 if(isMob)$('#eqNote').textContent='No celular, com o equalizador ligado, a música pode parar quando a tela bloqueia. No carro, use o Modo carro, que mantém a tela acesa.';
 vuInit();if(VU.ctx&&VU.ctx.state!=='running')VU.ctx.resume().catch(()=>{});
}
$('#es').addEventListener('input',e=>{const i=+e.target.dataset.i;if(isNaN(i))return;EQ.g[i]=+e.target.value;EQ.p='';
 $('#eqv'+i).textContent=(EQ.g[i]>0?'+':'')+EQ.g[i];eqTurnOn();$('#eqOn').checked=true;$('#eqv').classList.remove('off');
 for(const b of $('#ep').children)b.setAttribute('aria-pressed','false');$('#eqBtn').textContent='Equalizador: ligado';eqApply();eqCurve();eqSave()});
$('#ep').addEventListener('click',e=>{const b=e.target.closest('button');if(!b)return;const p=EQP.find(x=>x[0]===b.dataset.k);
 EQ.g=[...p[2]];EQ.p=p[0];if(p[0]!=='normal')eqTurnOn();eqApply();eqSave();eqRender()});
$('#eqOn').addEventListener('change',e=>{if(e.target.checked)eqTurnOn();else EQ.on=false;eqApply();eqSave();eqRender()});
$('#eqBtn').onclick=()=>{$('#eqv').classList.add('s');eqRender()};
$('#eqX').onclick=()=>$('#eqv').classList.remove('s');
new ResizeObserver(()=>eqCurve()).observe($('#eqc'));

/* ---------- VU meters ---------- */
const VU={ctx:null,an:[],buf:null,fb:null,real:false,zeroT:0,val:[0,0],led:[0,0],pk:[{v:0,t:0},{v:0,t:0}],sp:new Array(32).fill(0),cap:new Array(32).fill(0)};
const isIOS=/iP(hone|ad|od)/.test(navigator.userAgent)||(navigator.platform==='MacIntel'&&navigator.maxTouchPoints>1);
const isMob=isIOS||/Android|Mobile/i.test(navigator.userAgent);
function vuInit(){
 if(VU.ctx||(isMob&&!(EQ.on&&EQ.g.some(x=>x))&&!EQ.boost))return;
 try{const C=window.AudioContext||window.webkitAudioContext;const ctx=new C();
  const src=ctx.createMediaElementSource(au),sp=ctx.createChannelSplitter(2),pre=ctx.createGain(),flt=mkFilters(ctx);
  const out=ctx.createGain();src.connect(pre);let n=pre;for(const f of flt){n.connect(f);n=f}VU.bst=mkBoost(ctx,n,out);out.connect(ctx.destination);out.connect(sp);VU.flt=flt;VU.pre=pre;
  VU.an=[0,1].map(i=>{const a=ctx.createAnalyser();a.fftSize=2048;a.smoothingTimeConstant=.6;sp.connect(a,i);return a});
  VU.buf=new Float32Array(2048);VU.fb=new Uint8Array(1024);VU.ctx=ctx;VU.real=true;eqApply();
  ctx.onstatechange=()=>{dlog('motor de som',ctx.state);if(ctx.state!=='running'&&ctx.state!=='closed'&&!au.paused)ctx.resume().catch(()=>{})};
 }catch(e){VU.real=false}
}
['pointerdown','keydown'].forEach(ev=>document.addEventListener(ev,()=>{if(VU.ctx&&VU.ctx.state!=='running')VU.ctx.resume().catch(()=>{})},true));
au.addEventListener('play',()=>{vuInit();if(VU.ctx&&VU.ctx.state!=='running')VU.ctx.resume().catch(()=>{})});
document.addEventListener('visibilitychange',()=>{if(VU.ctx&&VU.ctx.state!=='running'&&!au.paused)VU.ctx.resume().catch(()=>{})});
const STY=[['classic','Ponteiro clássico'],['blue','Ponteiro azul'],['led','LED'],['spec','Espectro'],['wave','Onda']];
let sty='classic';try{const v=localStorage.getItem('vu');if(STY.some(x=>x[0]===v))sty=v}catch(e){}
function setSty(v){sty=v;try{localStorage.setItem('vu',v)}catch(e){}$('#vuBox').dataset.s=v;
 $('#vs').innerHTML=STY.map(([k,n])=>`<button data-k="${k}" aria-pressed="${k===sty}">${n}</button>`).join('')}
$('#vs').addEventListener('click',e=>{const b=e.target.closest('button');if(b)setSty(b.dataset.k)});
$('#vuBox').addEventListener('click',()=>{const i=STY.findIndex(x=>x[0]===sty);setSty(STY[(i+1)%STY.length][0])});
setSty(sty);
const pos=db=>{db=Math.max(-22,Math.min(4,db));return (db+20)/23}; /* 0..1 across -20..+3 dB */
const FONT="system-ui,-apple-system,'Segoe UI',Roboto,sans-serif";
const rr=(g,x,y,w,h,r)=>{g.beginPath();g.roundRect?g.roundRect(x,y,w,h,r):g.rect(x,y,w,h)};
const TH={classic:{b0:['#fff3c9','#f3c46a'],b1:['#d9cdb3','#a99a7c'],ink:'#3a1d10',red:'#d8342b',ndl:'#1b0a06',glass:'rgba(255,255,255,.28)'},
 wood:{b0:['#f6dfae','#c4924e'],b1:['#cdb48a','#8f6a3a'],ink:'#3b2410',red:'#a8321e',ndl:'#2a1608',glass:'rgba(255,240,200,.22)'},
 silver:{b0:['#ffffff','#d9dde3'],b1:['#c9ccd2','#9da2aa'],ink:'#14171c',red:'#d32f2f',ndl:'#0d0f12',glass:'rgba(255,255,255,.35)'},
 modern:{b0:['#2a2e36','#111318'],b1:['#1d2026','#0b0c0f'],ink:'#e9edf2',red:'#ff5a4e',ndl:'#ff5a4e',glass:'rgba(255,255,255,.06)'},
 neon:{b0:['#0a0d24','#02030a'],b1:['#070915','#010205'],ink:'#3ff0ff',red:'#ff2bd6',ndl:'#ff2bd6',glass:'rgba(63,240,255,.08)'},
 blue:{b0:['#1b5fa8','#06182e'],b1:['#163252','#050d18'],ink:'#bfe2ff',red:'#ff6a5c',ndl:'#ffe9e0',glass:'rgba(160,210,255,.14)'}};
function needle(g,x,y,w,h,v,lbl,t,on){
 g.save();rr(g,x,y,w,h,h*.06);g.clip();
 const c=on?t.b0:t.b1,bg=g.createRadialGradient(x+w/2,y+h*1.1,h*.2,x+w/2,y+h*.9,h*1.3);
 bg.addColorStop(0,c[0]);bg.addColorStop(1,c[1]);g.fillStyle=bg;g.fillRect(x,y,w,h);
 const cx=x+w/2,cy=y+h*1.18,R=h*.98,A=.82,ang=p=>-Math.PI/2-A+p*2*A,P=(a,k)=>[cx+Math.cos(a)*R*k,cy+Math.sin(a)*R*k];
 g.lineCap='round';g.lineWidth=Math.max(1,h*.012);g.strokeStyle=t.ink;
 g.beginPath();g.arc(cx,cy,R*.78,ang(0),ang(pos(0)));g.stroke();
 g.lineWidth=Math.max(2,h*.03);g.strokeStyle=t.red;g.beginPath();g.arc(cx,cy,R*.765,ang(pos(0)),ang(1));g.stroke();
 const fs=Math.max(9,h*.085);g.textAlign='center';g.textBaseline='middle';g.font=`600 ${fs}px ${FONT}`;
 for(const d of [-20,-10,-7,-5,-3,-2,-1,0,1,2,3]){const a=ang(pos(d)),big=[-20,-10,-5,-3,0,3].includes(d);
  g.strokeStyle=d>0?t.red:t.ink;g.lineWidth=Math.max(1,h*(big?.016:.01));
  const [a1,b1]=P(a,.74),[a2,b2]=P(a,big?.86:.83);g.beginPath();g.moveTo(a1,b1);g.lineTo(a2,b2);g.stroke();
  if(big&&(w>200||d!==-3)){g.fillStyle=d>0?t.red:t.ink;const [tx,ty]=P(a,.95);g.fillText(d>0?'+'+d:String(Math.abs(d)),tx,ty)}}
 g.fillStyle=t.ink;g.font=`800 ${fs*1.5}px ${FONT}`;g.fillText('VU',cx,y+h*.6);
 g.font=`600 ${fs}px ${FONT}`;g.fillText(lbl,x+w*.1,y+h*.86);
 const a=ang(v),[n1,m1]=P(a,.25),[n2,m2]=P(a,.9);g.strokeStyle=t.ndl;g.lineWidth=Math.max(1.5,h*.018);
 g.beginPath();g.moveTo(n1,m1);g.lineTo(n2,m2);g.stroke();
 g.fillStyle='rgba(20,4,14,.85)';g.fillRect(x,y+h*.9,w,h*.1);
 if(on){const gl=g.createLinearGradient(0,y,0,y+h*.4);gl.addColorStop(0,t.glass);gl.addColorStop(1,'rgba(255,255,255,0)');g.fillStyle=gl;g.fillRect(x,y,w,h*.4)}
 g.restore();
}
function drawLed(g,W,H,on,P){P=P||{};
 g.fillStyle=P.bg||'#0b0208';g.fillRect(0,0,W,H);
 const N=W<500?22:32,lx=W*.07,gw=W-lx-W*.03,sw=gw/N,rh=H*.26,fs=Math.max(9,H*.11);
 g.font=`700 ${fs}px ${FONT}`;g.textBaseline='middle';
 [0,1].forEach(ch=>{const y=ch?H*.6:H*.14,v=VU.led[ch],pk=VU.pk[ch].v;
  g.fillStyle=P.txt||'#e7b9cf';g.textAlign='center';g.fillText(ch?'R':'L',lx/2,y+rh/2);
  for(let i=0;i<N;i++){const f=(i+.5)/N,col=f>pos(0)?(P.r||'#ff4b3e'):f>pos(-5)?(P.y||'#ffcf3d'):(P.g||'#3ddc84');
   const lit=on&&f<=v,isPk=on&&Math.abs(f-pk)<.5/N&&pk>.05;
   g.globalAlpha=lit||isPk?1:(P.off||.13);g.fillStyle=col;rr(g,lx+i*sw+sw*.12,y,sw*.76,rh,Math.min(3,sw*.2));g.fill();
   if(lit){g.globalAlpha=.25;g.fillRect(lx+i*sw,y-rh*.15,sw,rh*1.3)}}
  g.globalAlpha=1});
 g.fillStyle=P.txt||'#b79aa9';g.textAlign='center';g.font=`600 ${fs*.85}px ${FONT}`;
 for(const d of [-20,-10,-5,-3,0,3])g.fillText(d>0?'+'+d:String(d),lx+pos(d)*gw,H*.5);
}
function drawSpec(g,W,H,on,P){P=P||{};
 const bg=g.createLinearGradient(0,0,0,H);bg.addColorStop(0,P.b0||'#1d0616');bg.addColorStop(1,P.b1||'#0b0208');g.fillStyle=bg;g.fillRect(0,0,W,H);
 const N=W<500?20:32,bw=W/N,segH=Math.max(3,H/26);
 for(let i=0;i<N;i++){const k=Math.floor(i*32/N),v=on?VU.sp[k]:0,c=on?VU.cap[k]:0,x=i*bw+bw*.14,w=bw*.72;
  const top=H*(1-v*.92);
  for(let y=H-segH;y>top-segH;y-=segH){const f=1-y/H;g.fillStyle=f>.8?(P.c3||'#ff4b3e'):f>.55?(P.c2||'#ffcf3d'):(P.c1||'#ff8fc0');g.fillRect(x,y+1,w,segH-2)}
  g.fillStyle='rgba(255,230,240,.08)';g.fillRect(x,0,w,top);
  if(c>.02){g.fillStyle=P.cap||'#ffe6f0';g.fillRect(x,H*(1-c*.92)-segH,w,Math.max(2,segH*.5))}}
}
let wt=0;
function drawWave(g,W,H,on){
 g.fillStyle='#0b0208';g.fillRect(0,0,W,H);
 g.strokeStyle='rgba(255,230,240,.08)';g.lineWidth=1;
 for(let i=1;i<8;i++){g.beginPath();g.moveTo(W*i/8,0);g.lineTo(W*i/8,H);g.stroke()}
 for(let i=1;i<4;i++){g.beginPath();g.moveTo(0,H*i/4);g.lineTo(W,H*i/4);g.stroke()}
 g.lineWidth=Math.max(2,H*.012);g.lineJoin='round';
 [[1,'#ff8fc0'],[0,'#ffcf3d']].forEach(([ch,col])=>{g.strokeStyle=col;g.shadowColor=col;g.shadowBlur=H*.06;g.beginPath();
  const n=180,real=on&&VU.real&&VU.ctx&&VU.ctx.state==='running';
  if(real)VU.an[ch].getFloatTimeDomainData(VU.buf);
  for(let i=0;i<=n;i++){let y;
   if(real)y=VU.buf[Math.floor(i*1024/n)]*2.2;
   else{const lv=on?VU.led[ch]:0,p=i/n*Math.PI*2;y=lv*.55*(Math.sin(p*3+wt*4+ch)*.6+Math.sin(p*7-wt*6)*.3+Math.sin(p*13+wt*9)*.1)}
   const X=i/n*W,Y=H/2-Math.max(-1,Math.min(1,y))*H*.45;i?g.lineTo(X,Y):g.moveTo(X,Y)}
  g.stroke()});g.shadowBlur=0;
}

/* ---------- song level map: the real loudness of each moment, read from the file itself ----------
   Used when the browser cannot hand live audio to the meters (iPhone/iPad, or a suspended audio engine),
   so the meters still follow the music exactly, by the playback time. */
const ENV={key:'',rate:25,L:null,R:null,LO:null,MI:null,HI:null,n:0};
let envJob=0;
/* Playback always comes first: the level map is only built after the song is already playing, at low
   resolution (8 kHz), in small slices that let the phone breathe, and never for very large files. */
let envWait=null,envGo=null;
function envBuild(t){
 clearTimeout(envWait);ENV.n=0;ENV.key='';envJob++;if(envGo)au.removeEventListener('playing',envGo);
 const go=envGo=()=>{au.removeEventListener('playing',go);clearTimeout(envWait);envWait=setTimeout(()=>{if(queue[qi]===t.id&&!au.paused)envRun(t)},2500)};
 au.addEventListener('playing',go);
}
const yieldUI=()=>new Promise(r=>setTimeout(r,0));
async function envRun(t){
 if(document.hidden){const h=()=>{if(document.hidden)return;document.removeEventListener('visibilitychange',h);if(queue[qi]===t.id&&!au.paused)envRun(t)};document.addEventListener('visibilitychange',h);return}
 const key=t.id;if(ENV.key===key)return;ENV.key=key;ENV.n=0;const job=++envJob;
 try{
  if(navigator.connection&&navigator.connection.saveData)throw 0;
  if(!t.mine&&(off.tracks.find(x=>'o:'+x.id===t.id)||{}).size>25e6)throw 0;
  const buf=t.mine?await t.raw.blob.arrayBuffer():await (await fetch(t.src)).arrayBuffer();if(job!==envJob)return;
  const O=window.OfflineAudioContext||window.webkitOfflineAudioContext;
  const ab=await new Promise((ok,bad)=>{const oc=new O(2,1,8000);const r=oc.decodeAudioData(buf,ok,bad);if(r&&r.then)r.then(ok,bad)});
  if(job!==envJob)return;
  const sr=ab.sampleRate,hop=Math.round(sr/ENV.rate),n=Math.floor(ab.length/hop);
  const c0=ab.getChannelData(0),c1=ab.numberOfChannels>1?ab.getChannelData(1):c0;
  const L=new Float32Array(n),R=new Float32Array(n),LO=new Float32Array(n),MI=new Float32Array(n),HI=new Float32Array(n);
  const aLo=1-Math.exp(-2*Math.PI*250/sr),aHi=1-Math.exp(-2*Math.PI*3500/sr);let lp1=0,lp2=0;
  for(let f=0;f<n;f++){if(f%250===249){await yieldUI();if(job!==envJob)return}let sl=0,sr2=0,el=0,em=0,eh=0;const o=f*hop;
   for(let i=o;i<o+hop;i++){const a=c0[i],b=c1[i],m=(a+b)*.5;sl+=a*a;sr2+=b*b;
    lp1+=aLo*(m-lp1);lp2+=aHi*(m-lp2);const lo=lp1,hi=m-lp2,mi=lp2-lp1;el+=lo*lo;em+=mi*mi;eh+=hi*hi}
   const v=e=>{const r=Math.sqrt(e/hop);return r>1e-5?pos(20*Math.log10(r)+10):0};
   L[f]=v(sl);R[f]=v(sr2);LO[f]=v(el*1.0);MI[f]=v(em*2.5);HI[f]=v(eh*8)}
  if(job!==envJob||ENV.key!==key)return;
  Object.assign(ENV,{L,R,LO,MI,HI,n});
 }catch(e){if(ENV.key===key)ENV.key=''}
}
function envAt(time){if(!ENV.n||ENV.key!==queue[qi])return null;const f=Math.min(ENV.n-1,Math.max(0,Math.floor(time*ENV.rate)));
 return{l:ENV.L[f],r:ENV.R[f],lo:ENV.LO[f],mi:ENV.MI[f],hi:ENV.HI[f]}}
let vuLast=performance.now(),fakeT=0;
const reduce=matchMedia('(prefers-reduced-motion: reduce)');
function vuTick(now){
 const dt=Math.min(.1,(now-vuLast)/1000);vuLast=now;wt+=dt;
 const playing=!au.paused&&!au.ended,real=playing&&VU.real&&VU.ctx&&VU.ctx.state==='running';
 let tgt=[0,0],bins=new Array(32).fill(0);
 if(real){
  tgt=VU.an.map(a=>{a.getFloatTimeDomainData(VU.buf);let s=0;for(let i=0;i<VU.buf.length;i++)s+=VU.buf[i]*VU.buf[i];
   const rms=Math.sqrt(s/VU.buf.length);return rms>1e-5?pos(20*Math.log10(rms)+10):0});
  /* analyser silent while the song is clearly loud: the browser is not feeding it, use the song's own levels */
  const ev=envAt(au.currentTime);if(ev&&tgt[0]+tgt[1]<.02&&ev.l+ev.r>.6){VU.zeroT+=dt;if(VU.zeroT>1.5)VU.real=false}else VU.zeroT=0;
  if(sty==='spec'||npM==='c'&&$('#np').classList.contains('s')){const ny=VU.ctx.sampleRate/2,L=VU.fb.length;
   for(const a of VU.an){a.getByteFrequencyData(VU.fb);
    for(let k=0;k<32;k++){const f0=40*Math.pow(16000/40,k/32),f1=40*Math.pow(16000/40,(k+1)/32);
     let i0=Math.floor(f0/ny*L),i1=Math.max(i0+1,Math.ceil(f1/ny*L)),m=0;for(let i=i0;i<i1&&i<L;i++)m=Math.max(m,VU.fb[i]);bins[k]+=m/255/2}}}
 }else if(playing){fakeT+=dt;const b=.62+.16*Math.sin(fakeT*2.1)+.1*Math.sin(fakeT*5.3);tgt=[b+.06*Math.sin(fakeT*7.7),b+.06*Math.sin(fakeT*6.1+1)];
  for(let k=0;k<32;k++)bins[k]=Math.max(0,Math.min(1,(.75-k/60)*b+.18*Math.sin(fakeT*(3+k*.37)+k)+.08*Math.sin(fakeT*11+k*2)));
  const ev=envAt(au.currentTime);
  if(ev){tgt=[ev.l,ev.r];
   for(let k=0;k<32;k++){const x=k/31,band=x<.5?ev.lo*(1-x*2)+ev.mi*(x*2):ev.mi*(2-x*2)+ev.hi*(x*2-1);
    bins[k]=Math.max(0,Math.min(1,band*(.92+.08*Math.sin(fakeT*9+k*1.7))))}}}
 const rm=reduce.matches,ease=(v,t,tau)=>rm?t:v+(t-v)*(1-Math.exp(-dt/tau));
 VU.val=VU.val.map((v,i)=>ease(v,tgt[i],.09));
 VU.led=VU.led.map((v,i)=>ease(v,tgt[i],tgt[i]>v?.02:.12));
 VU.pk.forEach((p,i)=>{if(VU.led[i]>=p.v){p.v=VU.led[i];p.t=now}else if(now-p.t>900)p.v=Math.max(VU.led[i],p.v-dt*.5)});
 VU.sp=VU.sp.map((v,k)=>ease(v,bins[k],bins[k]>v?.03:.15));
 VU.cap=VU.cap.map((c,k)=>Math.max(VU.sp[k],c-dt*.35));
 const c=$('#vu');
 if(!document.hidden&&c.offsetParent!==null){
  const r=c.getBoundingClientRect(),dpr=Math.min(2,window.devicePixelRatio||1),W=Math.round(r.width*dpr),H=Math.round(r.height*dpr);
  if(W&&H){if(c.width!==W||c.height!==H){c.width=W;c.height=H}
   const g=c.getContext('2d');g.setTransform(1,0,0,1,0,0);g.clearRect(0,0,W,H);
   if(sty==='classic'||sty==='blue'){const gap=W*.025,w=(W-gap)/2;needle(g,0,0,w,H,VU.val[0],'L',TH[sty],playing);needle(g,w+gap,0,w,H,VU.val[1],'R',TH[sty],playing)}
   else if(sty==='led')drawLed(g,W,H,playing);else if(sty==='spec')drawSpec(g,W,H,playing);else drawWave(g,W,H,playing)}}
 const nv=$(npM==='c'?'#npSp':npM==='f'?'#npLed':'#npVu');
 if(!document.hidden&&nv&&nv.offsetParent!==null){
  const r=nv.getBoundingClientRect(),dpr=Math.min(2,window.devicePixelRatio||1),W=Math.round(r.width*dpr),H=Math.round(r.height*dpr);
  if(W&&H){if(nv.width!==W||nv.height!==H){nv.width=W;nv.height=H}
   const g=nv.getContext('2d');g.setTransform(1,0,0,1,0,0);g.clearRect(0,0,W,H);
   const K=SKIN[npK];
   if(npM==='c')drawSpec(g,W,H,playing,K.sp);else if(npM==='f')drawLed(g,W,H,playing,K.led);
   else if(W>H*1.6){const gap=W*.03,w=(W-gap)/2;needle(g,0,0,w,H,VU.val[0],'L',TH[K.nd],playing);needle(g,w+gap,0,w,H,VU.val[1],'R',TH[K.nd],playing)}
   else{const gap=H*.04,h=(H-gap)/2;needle(g,0,0,W,h,VU.val[0],'L',TH[K.nd],playing);needle(g,0,h+gap,W,h,VU.val[1],'R',TH[K.nd],playing)}}}
 requestAnimationFrame(vuTick);
}
requestAnimationFrame(vuTick);


/* ---------- synced lyrics (LRC) ---------- */
const LY={id:null,lines:[],timed:false,cur:-2,cache:{}};
function parseLrc(txt){
 const out=[];let timed=false,off=0;
 for(const raw of String(txt).split(/\r?\n/)){
  const mo=raw.match(/^\[offset:([+-]?\d+)\]/i);if(mo){off=+mo[1]/1000;continue}
  const tags=[...raw.matchAll(/\[(\d{1,3}):(\d{1,2}(?:[.:]\d{1,3})?)\]/g)];
  const text=raw.replace(/\[[^\]]*\]/g,'').trim();
  if(tags.length){timed=true;for(const m of tags)out.push({t:+m[1]*60+parseFloat(m[2].replace(':','.'))-off,text})}
  else if(text&&!/^\[.*\]$/.test(raw.trim()))out.push({t:null,text});
 }
 if(timed)return{timed:true,lines:out.filter(l=>l.t!==null).sort((a,b)=>a.t-b.t)};
 return{timed:false,lines:out};
}
async function lyLoad(t){
 LY.id=t.id;LY.lines=[];LY.timed=false;LY.cur=-2;lyShow();
 if(!t.lyrics)return;
 try{
  const txt=LY.cache[t.lyrics]||(LY.cache[t.lyrics]=await (await fetch(t.lyrics)).text());
  if(LY.id!==t.id)return;
  Object.assign(LY,parseLrc(txt));LY.cur=-2;lyShow();lyTick();
 }catch(e){}
}
function lyShow(){
 const has=LY.lines.length>0;$('#ly').hidden=!has;
 $('#lyl').innerHTML=LY.lines.map((l,i)=>`<li data-i="${i}">${esc(l.text)||'♪'}</li>`).join('');
 if(has&&!LY.timed){$('#lyP').textContent='';$('#lyC').textContent=LY.lines[0].text;$('#lyN').textContent=(LY.lines[1]||{}).text||'';}
}
function lyTick(){
 if(!LY.timed||!LY.lines.length)return;
 const ct=au.currentTime+0.15;let i=-1;
 for(let k=0;k<LY.lines.length;k++){if(LY.lines[k].t<=ct)i=k;else break}
 if(i===LY.cur)return;LY.cur=i;
 const L=k=>(LY.lines[k]&&LY.lines[k].text)||(LY.lines[k]?'♪':'');
 $('#lyP').textContent=i>0?L(i-1):'';$('#lyC').textContent=i>=0?L(i):'♪';$('#lyN').textContent=L(i+1);
 const items=$('#lyl').children;
 for(let k=0;k<items.length;k++){items[k].className=k===i?'on':k<i?'done':''}
 if($('#lyv').classList.contains('s')&&items[i])items[i].scrollIntoView({block:'center',behavior:reduce.matches?'auto':'smooth'});
}
au.addEventListener('timeupdate',lyTick);au.addEventListener('seeked',()=>{LY.cur=-2;lyTick()});
$('#ly').onclick=()=>{const t=byId(queue[qi]);$('#lyvT').textContent=t?t.title:'Letra';$('#lyv').classList.add('s');LY.cur=-2;lyTick()};
$('#lyX').onclick=()=>$('#lyv').classList.remove('s');
$('#lyl').addEventListener('click',e=>{const li=e.target.closest('li');if(!li||!LY.timed)return;const l=LY.lines[+li.dataset.i];if(l&&isFinite(l.t))au.currentTime=Math.max(0,l.t)});


/* ---------- admin only: delete an official song from the player itself ----------
   Shown only on a device where the admin has signed in once on admin.html (same site, same storage). */
const admTok=()=>{try{return localStorage.getItem('adm_token')||sessionStorage.getItem('adm_token')||''}catch(e){return ''}};
const GH_REPO=(()=>{let o='aysumi1973',r='tocador';if(/\.github\.io$/i.test(location.hostname)){o=location.hostname.split('.')[0];const p=location.pathname.split('/').filter(Boolean);if(p.length&&!/\.html$/.test(p[0]))r=p[0]}return o+'/'+r})();
async function gh(path,opt={}){
 const res=await fetch('https://api.github.com/repos/'+GH_REPO+path,{...opt,cache:'no-store',headers:{'Authorization':'Bearer '+admTok(),'Accept':'application/vnd.github+json','X-GitHub-Api-Version':'2022-11-28',...(opt.body?{'Content-Type':'application/json'}:{})}});
 if(!res.ok){const e=new Error('GitHub '+res.status);e.status=res.status;throw e}return res.status===204?null:res.json();
}
async function ghDeleteTrack(id){
 for(let attempt=0;attempt<2;attempt++){
  const f=await gh('/contents/musicas/catalog.json?ref=main');
  const cat=JSON.parse(new TextDecoder().decode(Uint8Array.from(atob(f.content.replace(/\n/g,'')),c=>c.charCodeAt(0))));
  const tr=(cat.tracks||[]).find(x=>x.id===id);if(!tr)return;
  cat.tracks=cat.tracks.filter(x=>x.id!==id);(cat.playlists||[]).forEach(pl=>pl.ids=(pl.ids||[]).filter(i=>i!==id));
  const entries=[{path:'musicas/'+tr.file,mode:'100644',type:'blob',sha:null}];if(tr.lyrics)entries.push({path:'musicas/'+tr.lyrics,mode:'100644',type:'blob',sha:null});
  entries.push({path:'musicas/catalog.json',mode:'100644',type:'blob',content:JSON.stringify(cat,null,1)+'\n'});
  const ref=await gh('/git/ref/heads/main'),head=ref.object.sha,c=await gh('/git/commits/'+head);
  const tree=await gh('/git/trees',{method:'POST',body:JSON.stringify({base_tree:c.tree.sha,tree:entries})});
  const nc=await gh('/git/commits',{method:'POST',body:JSON.stringify({message:'Apaga a música '+tr.title,tree:tree.sha,parents:[head]})});
  try{await gh('/git/refs/heads/main',{method:'PATCH',body:JSON.stringify({sha:nc.sha})});return}catch(e){if(e.status!==422||attempt)throw e}
 }
}


/* ---------- now playing screen + gentle motion ---------- */
const swap=(...sel)=>{if(reduce.matches)return;for(const q of sel){const el=$(q);if(!el)continue;el.classList.remove('swap');void el.offsetWidth;el.classList.add('swap')}};
let listT=null;
function animList(){if(reduce.matches)return;const l=$('#list');l.classList.remove('enter');requestAnimationFrame(()=>{l.classList.add('enter');clearTimeout(listT);listT=setTimeout(()=>l.classList.remove('enter'),900)})}
const hueOf=id=>{let h=0;for(const c of String(id||''))h=(h*31+c.charCodeAt(0))%360;return h};
function npSync(){
 const t=byId(queue[qi]),np=$('#np');
 $('#npT').textContent=t?(t.title||'Sem nome'):'Escolha uma música';$('#tapeT').textContent=t?(t.title||'Sem nome'):'';
 $('#npS').textContent=t?`${qi+1} de ${queue.length} · ${viewName()}`:'';
 np.style.setProperty('--hue',t?hueOf(t.id):320);
 const pl=!au.paused;np.classList.toggle('playing',pl);
 $('#npPlay').innerHTML=ico(pl?'pause':'play');$('#npPlay').setAttribute('aria-label',pl?'Pausar':'Tocar');
 $('#npLy').hidden=!LY.lines.length;
 $('#npLyr').hidden=!LY.lines.length;$('#npP').textContent=$('#lyP').textContent;$('#npC').textContent=$('#lyC').textContent;$('#npN').textContent=$('#lyN').textContent;
}
const SKIN={
 rust:{n:'Rústico',nd:'wood',sp:{b0:'#3a2414',b1:'#1c110a',c1:'#d98b3a',c2:'#f0b44c',c3:'#e0542a',cap:'#ffe2a8'},led:{bg:'#160d07',g:'#e8a23c',y:'#f5c451',r:'#e0542a',txt:'#d8b48a',off:.12}},
 classic:{n:'Clássico',nd:'classic'},
 hifi:{n:'Hi-Fi prata',nd:'silver',sp:{b0:'#06231f',b1:'#020c0b',c1:'#4ff5c8',c2:'#b8ffe9',c3:'#ff6a5c',cap:'#e8fff8'},led:{bg:'#05100e',g:'#4ff5c8',y:'#e8f56a',r:'#ff6a5c',txt:'#9fd8c8',off:.1}},
 modern:{n:'Moderno',nd:'modern',sp:{b0:'#16181d',b1:'#0b0c0f',c1:'#e9edf2',c2:'#aab3c0',c3:'#ff5a4e',cap:'#ffffff'},led:{bg:'#0b0c0f',g:'#e9edf2',y:'#aab3c0',r:'#ff5a4e',txt:'#8a93a0',off:.08}},
 neon:{n:'Futurista',nd:'neon',sp:{b0:'#0a0d24',b1:'#02030a',c1:'#3ff0ff',c2:'#9b6bff',c3:'#ff2bd6',cap:'#ffffff'},led:{bg:'#02030a',g:'#3ff0ff',y:'#9b6bff',r:'#ff2bd6',txt:'#7fdfff',off:.1}}};
let npK=LS.get('skin','classic');if(!SKIN[npK])npK='classic';
function setSkin(k){npK=k;LS.set('skin',k);$('#np').dataset.k=k;
 $('#npSk').innerHTML=Object.entries(SKIN).map(([id,v])=>`<button data-k="${id}" aria-pressed="${id===k}">${v.n}</button>`).join('')}
$('#npSk').addEventListener('click',e=>{const b=e.target.closest('button');if(b)setSkin(b.dataset.k)});
setSkin(npK);
let npM=LS.get('npm','v');if(!['v','c','f'].includes(npM))npM='v';
function setNpM(m){npM=m;LS.set('npm',m);$('#np').dataset.m=m;
 for(const b of document.querySelectorAll('#npSeg button'))b.setAttribute('aria-pressed',b.dataset.m===m);
 if(m==='v'&&$('#np').classList.contains('s'))setTimeout(()=>{if(npM==='v'&&$('#np').classList.contains('s'))scLoad()},800)}
const openNp=m=>{$('#np').classList.add('s');setNpM(m||npM);npSync()};
setNpM(npM);
$('.decks').addEventListener('click',e=>{const b=e.target.closest('.dk');if(b)openNp(b.dataset.m)});
$('#npSeg').addEventListener('click',e=>{const b=e.target.closest('button');if(b)setNpM(b.dataset.m)});
$('#npX').onclick=()=>$('#np').classList.remove('s');
$('#npPlay').onclick=toggle;$('#npNext').onclick=()=>next(false);$('#npPrev').onclick=prev;
$('#npLy').onclick=()=>$('#ly').click();
let npSeeking=false;
$('#npSeek').addEventListener('input',()=>{npSeeking=true});
$('#npSeek').addEventListener('change',e=>{npSeeking=false;if(au.duration)au.currentTime=e.target.value/1000*au.duration});

/* ---------- DJ scratch on the vinyl ----------
   The song keeps playing muted under the finger; a small sound engine plays the song's own samples
   at the speed and direction the finger turns the record (one turn = 1.8 s, like a 33 rpm disc).
   On release the song continues from where the record was left. */
const SC={key:'',data:null,sr:22050,job:0,ctx:null,node:null,on:false,p:0,tgt:0,ang:0,rot:0,start:0,was:false,cx:0,cy:0};
async function scLoad(){
 if(document.hidden)return;
 const t=byId(queue[qi]);if(!t||SC.key===t.id)return;SC.key=t.id;SC.data=null;const job=++SC.job;
 try{
  if(navigator.connection&&navigator.connection.saveData)return;
  if(!t.mine&&(off.tracks.find(x=>'o:'+x.id===t.id)||{}).size>25e6)return;
  const buf=t.mine?await t.raw.blob.arrayBuffer():await (await fetch(t.src)).arrayBuffer();if(job!==SC.job)return;
  const O=window.OfflineAudioContext||window.webkitOfflineAudioContext;
  const ab=await new Promise((ok,bad)=>{const oc=new O(2,1,SC.sr);const r=oc.decodeAudioData(buf,ok,bad);if(r&&r.then)r.then(ok,bad)});
  if(job!==SC.job)return;
  const a=ab.getChannelData(0),b=ab.numberOfChannels>1?ab.getChannelData(1):a,m=new Float32Array(ab.length);
  for(let i=0;i<m.length;i++)m[i]=(a[i]+b[i])*.5;
  SC.data=m;SC.sr=ab.sampleRate;
 }catch(e){if(job===SC.job)SC.data=null}
}
function scEngine(){
 if(SC.ctx){if(SC.ctx.state!=='running')SC.ctx.resume().catch(()=>{});return}
 try{
  const C=window.AudioContext||window.webkitAudioContext,ctx=new C(),node=ctx.createScriptProcessor(1024,1,1),g=ctx.createGain();
  let vol=0;
  node.onaudioprocess=e=>{
   const out=e.outputBuffer.getChannelData(0),n=out.length,d=SC.data,dur=n/ctx.sampleRate;
   const want=SC.on&&d?1:0,p0=SC.p,p1=SC.on?p0+(SC.tgt-p0)*(1-Math.exp(-dur/.035)):p0;SC.p=p1;
   for(let i=0;i<n;i++){vol+=(want-vol)*.004;
    if(!d||vol<1e-4){out[i]=0;continue}
    const x=(p0+(p1-p0)*i/n)*SC.sr,k=Math.floor(x),f=x-k;
    out[i]=k>=0&&k+1<d.length?(d[k]*(1-f)+d[k+1]*f)*vol:0}
  };
  node.connect(g);g.connect(ctx.destination);SC.ctx=ctx;SC.node=node;
 }catch(e){SC.ctx=null}
}
const scAng=e=>Math.atan2(e.clientY-SC.cy,e.clientX-SC.cx);
$('#disc').addEventListener('pointerdown',e=>{
 if(!au.src||!isFinite(au.duration))return;e.preventDefault();
 const r=$('#disc').getBoundingClientRect();SC.cx=r.left+r.width/2;SC.cy=r.top+r.height/2;
 try{$('#disc').setPointerCapture(e.pointerId)}catch(_){}
 scEngine();scLoad();
 SC.on=true;SC.was=!au.paused;SC.p=SC.tgt=SC.start=au.currentTime;SC.ang=scAng(e);
 au.muted=true;$('#np').classList.add('scr');
});
$('#disc').addEventListener('pointermove',e=>{
 if(!SC.on)return;const a=scAng(e);let d=a-SC.ang;SC.ang=a;
 if(d>Math.PI)d-=2*Math.PI;else if(d<-Math.PI)d+=2*Math.PI;
 SC.tgt=Math.max(0,Math.min((au.duration||0)-1,SC.tgt+d/(2*Math.PI)*1.8));
 SC.rot+=d*180/Math.PI;$('#disc').style.rotate=SC.rot+'deg';
});
function scEnd(){
 if(!SC.on)return;SC.on=false;$('#np').classList.remove('scr');
 if(Math.abs(au.currentTime-SC.tgt)>.1)au.currentTime=SC.tgt;
 const ctx=SC.ctx;setTimeout(()=>{if(!SC.on&&ctx&&ctx.state==='running')ctx.suspend().catch(()=>{})},400);
 setTimeout(()=>{if(!SC.on)au.muted=false},60);
 if(SC.was&&au.paused)playSafe();
}
['pointerup','pointercancel','lostpointercapture'].forEach(ev=>$('#disc').addEventListener(ev,scEnd));
au.addEventListener('loadstart',()=>{if(SC.on){SC.on=false;$('#np').classList.remove('scr');au.muted=false}SC.key='';SC.data=null;SC.job++;if($('#np').classList.contains('s')&&npM==='v')setTimeout(scLoad,1500)});
au.addEventListener('timeupdate',()=>{if(!$('#np').classList.contains('s'))return;const d=au.duration||0,c=au.currentTime||0;
 $('#npLyr').hidden=!LY.lines.length;$('#npLy').hidden=!LY.lines.length;
 if(d){const k=Math.min(1,c/d);$('#tape').style.setProperty('--pl',(1-k).toFixed(3));$('#tape').style.setProperty('--pr',k.toFixed(3))}
 $('#npCur').textContent=fmt(c);$('#npDur').textContent=fmt(d);if(!npSeeking)$('#npSeek').value=d?Math.round(c/d*1000):0;
 $('#npP').textContent=$('#lyP').textContent;$('#npC').textContent=$('#lyC').textContent;$('#npN').textContent=$('#lyN').textContent});

/* ---------- official catalog: published by the admin, read by everyone ---------- */
const validCat=c=>c&&Array.isArray(c.tracks)?{name:typeof c.name==='string'&&c.name?c.name:'Tocador',
 tracks:c.tracks.filter(t=>t&&typeof t.id==='string'&&typeof t.file==='string'&&/^[\w.-]+$/.test(t.file)).map(t=>({id:t.id,file:t.file,title:String(t.title||''),dur:+t.dur||0,added:+t.added||0,lyrics:typeof t.lyrics==='string'&&/^[\w.-]+\.lrc$/.test(t.lyrics)?t.lyrics:'',lv:+t.lv||0})),
 playlists:(Array.isArray(c.playlists)?c.playlists:[]).filter(p=>p&&typeof p.id==='string').map(p=>({id:p.id,name:String(p.name||'Lista'),ids:Array.isArray(p.ids)?p.ids.map(String):[]}))}:null;
async function loadCat(first){
 try{
  const r=await fetch('musicas/catalog.json?t='+Date.now(),{cache:'no-store'});if(!r.ok)throw 0;
  const c=validCat(await r.json());if(!c)throw 0;
  const before=new Set(off.tracks.map(t=>t.id));
  const fresh=first?0:c.tracks.filter(t=>!before.has(t.id)).length;
  off=c;stName=c.name;$('#stName').textContent=stName;document.title=stName;
  LS.set('cat',c);
  if(first)LS.set('seen',Date.now());
  if(fresh)toast(fresh===1?'Chegou 1 música nova!':'Chegaram '+fresh+' músicas novas!');
 }catch(e){if(first){const c=validCat(LS.get('cat',null));if(c){off=c;stName=c.name;$('#stName').textContent=stName}toast('Sem internet agora. Mostrando a última lista salva.')}}
 loaded=true;rebuild();const cur=queue[qi];queue=queue.filter(byId);qi=queue.indexOf(cur);updNow();
}
loadCat(true);loadMine();
setInterval(()=>{if(!document.hidden)loadCat(false)},5*60*1000);
document.addEventListener('visibilitychange',()=>{if(!document.hidden)loadCat(false)});
let instEv=null;
window.addEventListener('beforeinstallprompt',e=>{e.preventDefault();instEv=e;$('#inst').style.display='inline-flex'});
$('#inst').onclick=async()=>{if(!instEv)return;instEv.prompt();try{await instEv.userChoice}catch(e){}instEv=null;$('#inst').style.display='none'};
if('serviceWorker'in navigator)navigator.serviceWorker.register('sw.js',{updateViaCache:'none'}).catch(()=>{});
render();
}
