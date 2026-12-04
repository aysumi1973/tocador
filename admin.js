'use strict';
/* Admin page: talks only to the GitHub API, with a fine-grained token that stays on this device.
   Every change is one commit: the song files under musicas/ plus musicas/catalog.json, which the player reads. */
{
const $=s=>document.querySelector(s);
const esc=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const fmt=s=>{s=Math.max(0,Math.floor(s||0));return Math.floor(s/60)+':'+String(s%60).padStart(2,'0')};
const uid=()=>Date.now().toString(36)+Math.random().toString(36).slice(2,8);
const toast=m=>{const t=$('#toast');t.textContent=m;t.classList.add('s');clearTimeout(toast.h);toast.h=setTimeout(()=>t.classList.remove('s'),3600)};
const MAXB=1024*1024*1024; /* GitHub Pages publishes sites up to about 1 GB */

/* which repository: <owner>.github.io/<repo>/ ; fallback for local testing */
let OWNER='aysumi1973',REPO='tocador';
if(/\.github\.io$/i.test(location.hostname)){OWNER=location.hostname.split('.')[0];const p=location.pathname.split('/').filter(Boolean);if(p.length&&!/\.html$/.test(p[0]))REPO=p[0]}
$('#repoName').textContent=OWNER+'/'+REPO;

let tok='',cat={name:'Tocador',tracks:[],playlists:[]},busy=false;
const store=()=>$('#remember').checked?localStorage:sessionStorage;
try{tok=localStorage.getItem('adm_token')||sessionStorage.getItem('adm_token')||''}catch(e){}

async function gh(path,opt={}){
 const r=await fetch('https://api.github.com/repos/'+OWNER+'/'+REPO+path,{...opt,cache:'no-store',headers:{'Authorization':'Bearer '+tok,'Accept':'application/vnd.github+json','X-GitHub-Api-Version':'2022-11-28',...(opt.body?{'Content-Type':'application/json'}:{})}});
 if(!r.ok){const e=new Error('GitHub '+r.status);e.status=r.status;try{e.msg=(await r.json()).message}catch(_){}throw e}
 return r.status===204?null:r.json();
}
const errText=e=>e&&e.status===401?'A chave não funciona mais (pode ter vencido). Crie outra e entre de novo.':
 e&&(e.status===403||e.status===404)?'A chave não tem permissão neste repositório. Confira os passos 3 e 4.':
 'Não deu certo agora. Verifique a internet e tente de novo.';

/* ---------- dialog ---------- */
function ask({title,body='',input,ok='OK',danger=false}){
 const d=$('#dlg');$('#dlgH').textContent=title;
 $('#dlgB').innerHTML=(body?`<p style="margin:0 0 12px">${body}</p>`:'')+(input!==undefined?`<input type="text" id="dlgI" maxlength="120">`:'');
 if(input!==undefined)$('#dlgI').value=input;
 const okb=$('#dlgOk');okb.textContent=ok;okb.classList.toggle('danger',danger);
 return new Promise(res=>{
  const done=v=>{d.close();$('#dlgF').onsubmit=null;$('#dlgNo').onclick=null;d.oncancel=null;$('#dlgB').onclick=null;res(v)};
  $('#dlgF').onsubmit=e=>{e.preventDefault();done(input!==undefined?$('#dlgI').value.trim():true)};
  $('#dlgNo').onclick=()=>done(null);d.oncancel=()=>done(null);
  d.showModal();if(input!==undefined)setTimeout(()=>$('#dlgI').select(),30);
 });
}

/* ---------- login ---------- */
async function enter(){
 $('#loginMsg').textContent='Conferindo…';$('#loginMsg').className='';
 try{
  const r=await gh('');
  if(!r.permissions||!r.permissions.push)throw Object.assign(new Error('np'),{status:403});
  try{store().setItem('adm_token',tok)}catch(e){}
  $('#login').classList.add('hide');$('#panel').classList.remove('hide');
  await loadCat();
 }catch(e){tok='';try{localStorage.removeItem('adm_token');sessionStorage.removeItem('adm_token')}catch(_){}
  $('#login').classList.remove('hide');$('#panel').classList.add('hide');
  $('#loginMsg').textContent=errText(e);$('#loginMsg').className='err'}
}
$('#enter').onclick=()=>{tok=$('#tok').value.trim();$('#tok').value='';if(tok)enter()};
$('#tok').addEventListener('keydown',e=>{if(e.key==='Enter')$('#enter').click()});
$('#logout').onclick=()=>{try{localStorage.removeItem('adm_token');sessionStorage.removeItem('adm_token')}catch(e){}tok='';location.reload()};

/* ---------- catalog ---------- */
const dec=b64=>new TextDecoder().decode(Uint8Array.from(atob(b64.replace(/\n/g,'')),c=>c.charCodeAt(0)));
async function loadCat(){
 try{const f=await gh('/contents/musicas/catalog.json?ref=main');const c=JSON.parse(dec(f.content));
  cat={name:String(c.name||'Tocador'),tracks:Array.isArray(c.tracks)?c.tracks:[],playlists:Array.isArray(c.playlists)?c.playlists:[]}}
 catch(e){if(e.status!==404)throw e}
 render();
}
function render(){
 $('#name').value=cat.name;
 const used=cat.tracks.reduce((s,t)=>s+(+t.size||0),0);
 $('#space').textContent=`${cat.tracks.length} músicas · ${Math.round(used/1048576)} MB usados de cerca de 1.000 MB gratuitos`;
 $('#spaceM').style.width=Math.min(100,used/MAXB*100)+'%';
 const ts=[...cat.tracks].sort((a,b)=>(b.added||0)-(a.added||0));
 $('#list').innerHTML=ts.map((t,i)=>`<li class="row" data-id="${esc(t.id)}"><span class="num">${i+1}</span><span class="tt" style="cursor:default">${esc(t.title||'Sem nome')}</span>
  <span class="rt">${t.dur?fmt(t.dur):''}<button class="act lt" data-a="ly" style="min-height:40px;padding:0 10px;font-size:14px">${t.lyrics?'Letra ✓':'Letra'}</button><button class="act lt" data-a="ren" style="min-height:40px;padding:0 10px;font-size:14px">Renomear</button><button class="act lt" data-a="del" style="min-height:40px;padding:0 10px;font-size:14px;color:var(--hot)">Apagar</button></span></li>`).join('');
 $('#empty').style.display=ts.length?'none':'block';
 $('#pls').innerHTML=cat.playlists.length?cat.playlists.map(p=>`<div class="pl" data-id="${esc(p.id)}"><b>${esc(p.name)}</b><span class="sm">${(p.ids||[]).length} músicas</span>
  <button class="act lt" data-a="pick">Escolher músicas</button><button class="act lt" data-a="order">Ordem</button><button class="act lt" data-a="ren">Renomear</button><button class="act lt" data-a="del" style="color:var(--hot)">Apagar</button></div>`).join(''):'<p class="sm">Nenhuma lista ainda.</p>';
}

/* ---------- commits ---------- */
async function commit(msg,entries=[]){
 const body=JSON.stringify(cat,null,1)+'\n';
 for(let attempt=0;attempt<2;attempt++){
  const ref=await gh('/git/ref/heads/main'),head=ref.object.sha,c=await gh('/git/commits/'+head);
  const tree=await gh('/git/trees',{method:'POST',body:JSON.stringify({base_tree:c.tree.sha,tree:[...entries,{path:'musicas/catalog.json',mode:'100644',type:'blob',content:body}]})});
  const nc=await gh('/git/commits',{method:'POST',body:JSON.stringify({message:msg,tree:tree.sha,parents:[head]})});
  try{await gh('/git/refs/heads/main',{method:'PATCH',body:JSON.stringify({sha:nc.sha})});return}catch(e){if(e.status!==422||attempt)throw e}
 }
}
async function save(msg,entries,okMsg){
 if(busy){toast('Espere a alteração anterior terminar.');return false}
 busy=true;
 try{await commit(msg,entries);render();toast(okMsg||'Salvo. Em cerca de 1 minuto aparece para todos.');return true}
 catch(e){toast(errText(e));await loadCat().catch(()=>{});return false}
 finally{busy=false}
}
$('#saveName').onclick=async()=>{const n=$('#name').value.trim();if(!n||n===cat.name)return;const old=cat.name;cat.name=n;if(!await save('Renomeia o tocador'))cat.name=old};

/* ---------- songs ---------- */
const clean=n=>n.replace(/\.[^.]+$/,'').replace(/[_]+/g,' ').replace(/\s+/g,' ').trim().slice(0,120)||'Sem nome';
const durOf=blob=>new Promise(res=>{const a=new Audio(),u=URL.createObjectURL(blob);a.preload='metadata';
 const end=v=>{URL.revokeObjectURL(u);res(v)};a.onloadedmetadata=()=>end(isFinite(a.duration)?Math.round(a.duration):0);a.onerror=()=>end(-1);a.src=u;setTimeout(()=>end(0),10000)});
const b64=blob=>new Promise((res,rej)=>{const fr=new FileReader();fr.onload=()=>res(String(fr.result).split(',')[1]);fr.onerror=()=>rej(fr.error);fr.readAsDataURL(blob)});
let MB=null;
async function toLight(f){
 MB=MB||await import('./vendor/mediabunny-1.66.0.min.js');
 const input=new MB.Input({source:new MB.BlobSource(f),formats:MB.ALL_FORMATS});
 const tr=await input.getPrimaryAudioTrack();if(!tr)throw new Error('noaudio');
 const codec=await MB.getFirstEncodableAudioCodec(['aac','opus'],{numberOfChannels:tr.numberOfChannels,sampleRate:tr.sampleRate});if(!codec)throw new Error('enc');
 const target=new MB.BufferTarget();
 const output=new MB.Output({format:new MB.Mp4OutputFormat({fastStart:'in-memory'}),target});
 const conv=await MB.Conversion.init({input,output,audio:{codec,quality:MB.QUALITY_HIGH}});
 await conv.execute();return new Blob([target.buffer],{type:'audio/mp4'});
}
$('#addBtn').onclick=()=>{if(busy)return toast('Espere a alteração anterior terminar.');$('#file').click()};
$('#file').addEventListener('change',async e=>{
 const files=[...e.target.files];e.target.value='';if(!files.length)return;
 busy=true;$('#prog').style.display='block';
 const setP=(t,f)=>{$('#progT').textContent=t;$('#progM').style.width=Math.round(f*100)+'%'};
 const entries=[],added=[],bad=[];
 for(let i=0;i<files.length;i++){
  const f=files[i],lbl=`Música ${i+1} de ${files.length}: ${clean(f.name)}`;
  try{
   let blob=f,ext='.mp3';
   const isMp3=/\.mp3$/i.test(f.name)||f.type==='audio/mpeg',isM4a=/\.m4a$/i.test(f.name)||f.type==='audio/mp4';
   if(!isMp3){ext='.m4a';if(!isM4a){setP(lbl+' (convertendo)',i/files.length);
    try{blob=await toLight(f)}catch(err){if(f.size>90*1048576)throw err;blob=f;ext='.wav'}}}
   if(blob.size>90*1048576)throw new Error('big');
   const dur=await durOf(blob);if(dur<0)throw new Error('read');
   setP(lbl+' (enviando)',(i+.5)/files.length);
   const id=uid(),file=id+ext;
   const r=await gh('/git/blobs',{method:'POST',body:JSON.stringify({content:await b64(blob),encoding:'base64'})});
   entries.push({path:'musicas/'+file,mode:'100644',type:'blob',sha:r.sha});
   added.push({id,file,title:clean(f.name),dur,size:blob.size,added:Date.now()});
  }catch(err){console.error(err);bad.push(clean(f.name)+(err&&err.message==='big'?' (grande demais)':''));if(err&&(err.status===401||err.status===403))break}
 }
 if(added.length){setP('Publicando…',.97);cat.tracks.push(...added);
  try{await commit(added.length===1?'Adiciona a música '+added[0].title:'Adiciona '+added.length+' músicas',entries)}
  catch(err){cat.tracks=cat.tracks.filter(t=>!added.includes(t));bad.push(...added.map(t=>t.title));added.length=0;toast(errText(err))}}
 setP('Pronto',1);setTimeout(()=>{$('#prog').style.display='none'},1500);busy=false;render();
 if(bad.length)await ask({title:'Algumas músicas não entraram',body:esc(bad.join(', '))+'. Tente de novo. Se continuar, baixe a música do Suno em MP3.',ok:'Entendi'});
 else if(added.length)toast((added.length===1?'Música publicada':added.length+' músicas publicadas')+'. Em cerca de 1 minuto aparece para todos.');
});
$('#list').addEventListener('click',async e=>{
 const b=e.target.closest('[data-a]');if(!b)return;
 const t=cat.tracks.find(x=>x.id===b.closest('.row').dataset.id);if(!t)return;
 if(b.dataset.a==='ly'){lyOpen(t);return}
 if(b.dataset.a==='ren'){const n=await ask({title:'Renomear música',input:t.title,ok:'Salvar'});if(!n||n===t.title)return;const old=t.title;t.title=n;if(!await save('Renomeia uma música'))t.title=old}
 if(b.dataset.a==='del'){
  if(!await ask({title:'Apagar "'+t.title+'"?',body:'Ela some do tocador de todo mundo e das listas oficiais. As listas que cada pessoa fez no próprio celular também deixam de mostrar esta música.',ok:'Apagar',danger:true}))return;
  const snap=JSON.stringify(cat);
  cat.tracks=cat.tracks.filter(x=>x!==t);cat.playlists.forEach(p=>p.ids=(p.ids||[]).filter(i=>i!==t.id));
  if(!await save('Apaga a música '+t.title,[{path:'musicas/'+t.file,mode:'100644',type:'blob',sha:null},...(t.lyrics?[{path:'musicas/'+t.lyrics,mode:'100644',type:'blob',sha:null}]:[])],'Música apagada. Em cerca de 1 minuto some para todos.'))cat=JSON.parse(snap);
 }
});

/* ---------- official playlists ---------- */
$('#newPl').onclick=async()=>{const n=await ask({title:'Nova lista oficial',input:'',ok:'Criar'});if(!n)return;
 const p={id:uid(),name:n,ids:[]};cat.playlists.push(p);if(!await save('Cria a lista '+n))cat.playlists=cat.playlists.filter(x=>x!==p)};
$('#pls').addEventListener('click',async e=>{
 const b=e.target.closest('[data-a]');if(!b)return;
 const p=cat.playlists.find(x=>x.id===b.closest('.pl').dataset.id);if(!p)return;p.ids=p.ids||[];
 const a=b.dataset.a,snap=JSON.stringify(cat);
 if(a==='ren'){const n=await ask({title:'Renomear lista',input:p.name,ok:'Salvar'});if(!n||n===p.name)return;p.name=n;if(!await save('Renomeia uma lista'))cat=JSON.parse(snap)}
 if(a==='del'){if(!await ask({title:'Apagar a lista "'+p.name+'"?',body:'As músicas continuam no tocador. Só a lista some.',ok:'Apagar',danger:true}))return;
  cat.playlists=cat.playlists.filter(x=>x!==p);if(!await save('Apaga a lista '+p.name))cat=JSON.parse(snap)}
 if(a==='pick'){
  const ts=[...cat.tracks].sort((x,y)=>(y.added||0)-(x.added||0));
  const d=$('#dlg');$('#dlgH').textContent='Músicas da lista "'+p.name+'"';
  $('#dlgB').innerHTML=ts.length?`<div style="max-height:55vh;overflow:auto">${ts.map(t=>`<label class="chk"><input type="checkbox" value="${esc(t.id)}"${p.ids.includes(t.id)?' checked':''}>${esc(t.title)}</label>`).join('')}</div>`:'<p>Coloque músicas primeiro.</p>';
  $('#dlgOk').textContent='Salvar';$('#dlgOk').classList.remove('danger');
  const res=await new Promise(res=>{const done=v=>{d.close();$('#dlgF').onsubmit=null;res(v)};
   $('#dlgF').onsubmit=ev=>{ev.preventDefault();done([...$('#dlgB').querySelectorAll('input:checked')].map(i=>i.value))};
   $('#dlgNo').onclick=()=>done(null);d.oncancel=()=>done(null);d.showModal()});
  if(!res)return;
  p.ids=[...p.ids.filter(i=>res.includes(i)),...res.filter(i=>!p.ids.includes(i))];
  if(!await save('Atualiza a lista '+p.name))cat=JSON.parse(snap);
 }
 if(a==='order'){
  let ids=p.ids.filter(i=>cat.tracks.some(t=>t.id===i));if(ids.length<2)return toast('A lista precisa de pelo menos 2 músicas.');
  const d=$('#dlg');$('#dlgH').textContent='Ordem da lista "'+p.name+'"';$('#dlgOk').textContent='Salvar';$('#dlgOk').classList.remove('danger');
  const title=i=>(cat.tracks.find(t=>t.id===i)||{}).title||'';
  const draw=()=>{$('#dlgB').innerHTML=`<ul class="list" style="max-height:55vh;overflow:auto">${ids.map((i,k)=>`<li class="row" data-k="${k}" style="grid-template-columns:30px minmax(0,1fr) auto"><span class="num" style="width:30px">${k+1}</span><span>${esc(title(i))}</span><span class="rt"><button type="button" class="mb" data-m="up" aria-label="Subir"><svg><use href="#i-up"/></svg></button><button type="button" class="mb" data-m="down" aria-label="Descer"><svg><use href="#i-down"/></svg></button></span></li>`).join('')}</ul>`};
  draw();
  $('#dlgB').onclick=ev=>{const m=ev.target.closest('[data-m]');if(!m)return;const k=+m.closest('.row').dataset.k,j=m.dataset.m==='up'?k-1:k+1;if(j<0||j>=ids.length)return;[ids[k],ids[j]]=[ids[j],ids[k]];draw()};
  const ok=await new Promise(res=>{const done=v=>{d.close();$('#dlgF').onsubmit=null;$('#dlgB').onclick=null;res(v)};
   $('#dlgF').onsubmit=ev=>{ev.preventDefault();done(true)};$('#dlgNo').onclick=()=>done(false);d.oncancel=()=>done(false);d.showModal()});
  if(!ok)return;p.ids=ids;if(!await save('Muda a ordem da lista '+p.name))cat=JSON.parse(snap);
 }
});


/* ---------- lyrics editor and tap-to-sync ---------- */
const LE={t:null,lines:[],times:[],i:0,url:null};
const lrcTime=s=>{s=Math.max(0,s);const m=Math.floor(s/60),x=(s-m*60).toFixed(2).padStart(5,'0');return `[${String(m).padStart(2,'0')}:${x}]`};
const cleanLines=txt=>String(txt).split(/\r?\n/).map(l=>l.replace(/\[[^\]]*\]/g,'').replace(/\([^)]*\)\s*$/,m=>m).trim()).filter(Boolean);
const isLrc=txt=>/\[\d{1,3}:\d{1,2}(?:[.:]\d{1,3})?\]/.test(txt);
async function lyOpen(t){
 LE.t=t;$('#lyET').textContent='Letra: '+t.title;$('#lyTxt').value='';$('#lyInfo').textContent='';
 $('#lyStep1').classList.remove('hide');$('#lyStep2').classList.add('hide');$('#lyE').classList.add('s');
 $('#lyDel').classList.toggle('hide',!t.lyrics);
 if(t.lyrics){$('#lyInfo').textContent='Carregando a letra salva…';
  try{const f=await gh('/contents/musicas/'+encodeURIComponent(t.lyrics)+'?ref=main');$('#lyTxt').value=dec(f.content);
   $('#lyInfo').textContent=isLrc($('#lyTxt').value)?'Esta letra já está sincronizada. Para refazer a marcação, toque em Marcar no ritmo.':'Esta letra está salva sem sincronizar.'}
  catch(e){$('#lyInfo').textContent='Não consegui carregar a letra salva.'}}
}
function lyClose(){const a=$('#lyAu');a.pause();a.removeAttribute('src');if(LE.url){URL.revokeObjectURL(LE.url);LE.url=null}$('#lyE').classList.remove('s')}
$('#lyEX').onclick=lyClose;
$('#lyFileB').onclick=()=>$('#lyFile').click();
$('#lyFile').addEventListener('change',async e=>{const f=e.target.files[0];e.target.value='';if(!f)return;$('#lyTxt').value=await f.text();
 $('#lyInfo').textContent=isLrc($('#lyTxt').value)?'Arquivo .lrc com tempos. Toque em Salvar sem sincronizar para usar os tempos dele.':'Este arquivo não tem tempos. Toque em Marcar no ritmo.'});
async function lySaveText(txt,msg){
 const t=LE.t,name=t.lyrics||t.id+'.lrc',snap=JSON.stringify(cat);
 const tr=cat.tracks.find(x=>x.id===t.id);tr.lyrics=name;tr.lv=Date.now();
 if(await save(msg,[{path:'musicas/'+name,mode:'100644',type:'blob',content:txt.endsWith('\n')?txt:txt+'\n'}],'Letra salva. Em cerca de 1 minuto aparece para todos.'))lyClose();else cat=JSON.parse(snap);
}
$('#lyPlain').onclick=()=>{const v=$('#lyTxt').value.trim();if(!v)return toast('Cole a letra primeiro.');
 lySaveText(isLrc(v)?v:cleanLines(v).join('\n'),'Salva a letra de '+LE.t.title)};
$('#lyDel').onclick=async()=>{const t=LE.t;if(!t.lyrics)return;
 if(!await ask({title:'Apagar a letra de "'+t.title+'"?',ok:'Apagar',danger:true}))return;
 const snap=JSON.stringify(cat),tr=cat.tracks.find(x=>x.id===t.id),file=tr.lyrics;delete tr.lyrics;delete tr.lv;
 if(await save('Apaga a letra de '+t.title,[{path:'musicas/'+file,mode:'100644',type:'blob',sha:null}],'Letra apagada.'))lyClose();else cat=JSON.parse(snap)};
$('#lySync').onclick=async()=>{
 const v=$('#lyTxt').value;const lines=isLrc(v)?v.split(/\r?\n/).map(l=>l.replace(/\[[^\]]*\]/g,'').trim()).filter(Boolean):cleanLines(v);
 if(!lines.length)return toast('Cole a letra primeiro.');
 LE.lines=lines;LE.times=[];LE.i=0;
 $('#lyInfo').textContent='Carregando a música…';
 try{
  const r=await fetch('https://api.github.com/repos/'+OWNER+'/'+REPO+'/contents/musicas/'+encodeURIComponent(LE.t.file)+'?ref=main',{cache:'no-store',headers:{'Authorization':'Bearer '+tok,'Accept':'application/vnd.github.raw','X-GitHub-Api-Version':'2022-11-28'}});
  if(!r.ok)throw Object.assign(new Error('gh'),{status:r.status});
  if(LE.url)URL.revokeObjectURL(LE.url);LE.url=URL.createObjectURL(await r.blob());
 }catch(e){$('#lyInfo').textContent=errText(e);return}
 $('#lyInfo').textContent='';$('#lyAu').src=LE.url;
 $('#lyStep1').classList.add('hide');$('#lyStep2').classList.remove('hide');$('#lySave').classList.add('hide');
 $('#lyNext').textContent='Começar';lyDraw();
};
function lyDraw(){
 $('#lyMarks').innerHTML=LE.lines.map((l,k)=>`<li class="${k===LE.i?'on':k<LE.i?'done':''}">${LE.times[k]!==undefined?'<small style="font-size:13px;opacity:.7">'+lrcTime(LE.times[k])+'</small> ':''}${esc(l)}</li>`).join('');
 const it=$('#lyMarks').children[Math.min(LE.i,LE.lines.length-1)];if(it)it.scrollIntoView({block:'center'});
 const done=LE.i>=LE.lines.length;$('#lySave').classList.toggle('hide',!done);
 if(done){$('#lyNext').textContent='Pronto!'}
}
$('#lyNext').onclick=()=>{const a=$('#lyAu');
 if(a.paused&&LE.i===0&&!LE.times.length){a.currentTime=0;a.play().catch(()=>{});$('#lyNext').textContent='Próxima linha';return}
 if(LE.i>=LE.lines.length)return;
 LE.times[LE.i]=a.currentTime;LE.i++;lyDraw();if(LE.i>=LE.lines.length)setTimeout(()=>a.pause(),4000)};
$('#lyBack').onclick=()=>{const a=$('#lyAu');if(LE.i===0)return;LE.i--;const t=LE.times[LE.i];LE.times.length=LE.i;
 a.currentTime=Math.max(0,(t||0)-3);if(a.paused)a.play().catch(()=>{});$('#lyNext').textContent='Próxima linha';lyDraw()};
$('#lyCancel').onclick=()=>{$('#lyAu').pause();$('#lyStep2').classList.add('hide');$('#lyStep1').classList.remove('hide')};
$('#lySave').onclick=()=>{const lrc=LE.lines.map((l,k)=>lrcTime(LE.times[k])+l).join('\n');$('#lyAu').pause();lySaveText(lrc,'Sincroniza a letra de '+LE.t.title)};
$('#lyAu').addEventListener('timeupdate',()=>{const a=$('#lyAu'),d=a.duration||0;$('#lyCur').textContent=fmt(a.currentTime);$('#lyDur').textContent=fmt(d);$('#lyBar').style.width=(d?a.currentTime/d*100:0)+'%'});

if(tok)enter();
}
