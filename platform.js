// Runs the lifting log as a stand-alone app. Everything is saved on the phone first, then synced
// to a private GitHub repository, where the reminder job and Claude's coaching task read it.
{
const K='log.v1',C='sync.v1',lsGet=(k,d)=>{try{return JSON.parse(localStorage.getItem(k))??d}catch{return d}},lsSet=(k,v)=>{try{localStorage.setItem(k,JSON.stringify(v));return true}catch{return false}};
let docs=lsGet(K,{}),cfg=lsGet(C,null),subs=[],timer=0,busy=false,again=false; // docs: {path:{v:data or null when deleted, t:last change}}
const same=(a,b)=>JSON.stringify(a)===JSON.stringify(b);
const live=c=>Object.keys(docs).filter(p=>p.split('/')[0]===c&&docs[p].v!==null).map(p=>({id:p.split('/')[1],exists:true,data:()=>docs[p].v}));
const snap=c=>{const d=live(c);return{docs:d,empty:!d.length,size:d.length,metadata:{fromCache:false}}};
const fire=()=>subs.forEach(([c,f])=>f(snap(c)));
function write(p,v){docs[p]={v,t:Date.now()};if(!lsSet(K,docs))throw{code:'quota_exceeded'};fire();later()}
const merge=(a,b)=>{const o={...a};for(const p in b)if(!o[p]||b[p].t>o[p].t)o[p]=b[p];return o};
const db={doc:p=>({set:async v=>write(p,v),delete:async()=>write(p,null)}),collection:c=>({onSnapshot(f){subs.push([c,f]);setTimeout(()=>f(snap(c)))}})};
// ---- GitHub
const enc=s=>{let o='';for(const b of new TextEncoder().encode(s))o+=String.fromCharCode(b);return btoa(o)},dec=s=>new TextDecoder().decode(Uint8Array.from(atob(s.replace(/\s/g,'')),c=>c.charCodeAt(0)));
async function gh(path,o={},c=cfg){const r=await fetch(`https://api.github.com/repos/${c.repo}/contents/${path}`,{cache:'no-store',...o,headers:{Authorization:'Bearer '+c.token,Accept:'application/vnd.github+json'}});if(r.status===404&&!o.method)return null;if(!r.ok)throw Object.assign(new Error(r.status),{status:r.status});return r.json()}
const read=async(p,c)=>{const f=await gh(p,{},c);if(!f)return null;let t=f.content;if(!t&&f.size){const r=await fetch(f.git_url,{headers:{Authorization:'Bearer '+(c||cfg).token}});t=(await r.json()).content}return{sha:f.sha,json:JSON.parse(dec(t))}};
const save=(p,j,sha,msg)=>gh(p,{method:'PUT',body:JSON.stringify({message:msg,content:enc(JSON.stringify(j,null,1)),sha})});
let state={at:lsGet('sync.at',0),err:''},coach=lsGet('coach.v1',null);
const tell=()=>dispatchEvent(new Event('platform'));
const why=e=>e.status===401?'Your GitHub key was refused or has expired.':e.status===403||e.status===404?'Your GitHub key can’t open the private log.':'No connection. It will sync later.';
async function sync(){if(!cfg)return;if(busy){again=true;return}busy=true;
 try{for(let i=0;i<4;i++){const f=await read('log.json'),mix=merge(f?.json.docs||{},docs);
   if(!same(mix,docs)){docs=mix;lsSet(K,docs);fire()}
   if(f&&same(merge({},f.json.docs),mix))break;
   try{await save('log.json',{docs:mix},f?.sha,'Log update');break}catch(e){if(e.status!==409&&e.status!==422||i===3)throw e}}
  const c=await read('coach.json');if(c&&c.json.id!==coach?.id){coach=c.json;lsSet('coach.v1',coach)}
  state={at:Date.now(),err:''};lsSet('sync.at',state.at)}
 catch(e){state.err=why(e)}
 busy=false;tell();if(again){again=false;sync()}}
const later=()=>{clearTimeout(timer);timer=setTimeout(sync,2500)};
addEventListener('online',sync);document.addEventListener('visibilitychange',()=>{if(document.hidden){clearTimeout(timer)}sync()});setTimeout(sync,800);
// ---- reminders
const b64=s=>Uint8Array.from(atob(s.replace(/-/g,'+').replace(/_/g,'/')),c=>c.charCodeAt(0));
const canPush=()=>'serviceWorker'in navigator&&'PushManager'in window&&'Notification'in window;
// Updates install by themselves: check on every open, then reload once the new version is ready.
// Never while something is open or being typed. Logged sets and the screen you're on are saved, so a reload keeps your place.
if('serviceWorker'in navigator){const had=!!navigator.serviceWorker.controller;let due=false;
 const go=()=>{if(due&&!document.querySelector('dialog[open]')&&!/INPUT|SELECT/.test(document.activeElement?.tagName||'')){due=false;location.reload()}};
 navigator.serviceWorker.addEventListener('controllerchange',()=>{if(had){due=true;go()}});setInterval(go,1500);
 navigator.serviceWorker.register('sw.js',{updateViaCache:'none'}).then(r=>{r.update().catch(()=>{});document.addEventListener('visibilitychange',()=>{if(!document.hidden)r.update().catch(()=>{})})}).catch(()=>{})}
window.APP={
 get synced(){return!!cfg},get state(){return state},installed:()=>matchMedia('(display-mode: standalone)').matches||navigator.standalone===true,
 sync,
 async connect(repo,token){const c={repo:repo.trim().replace(/^https:\/\/github\.com\//,'').replace(/\/$/,''),token:token.trim()};if(!/^[\w.-]+\/[\w.-]+$/.test(c.repo)||!c.token)return'Fill in both boxes.';try{const r=await fetch('https://api.github.com/repos/'+c.repo,{headers:{Authorization:'Bearer '+c.token}});if(!r.ok)return why({status:r.status});if(!(await r.json()).private)return'That repository is public. Use the private one, so your log stays private.'}catch(e){return why(e)}cfg=c;lsSet(C,c);await sync();return state.err},
 disconnect(){cfg=null;try{localStorage.removeItem(C)}catch{}tell()},
 pushState:()=>!canPush()?'none':Notification.permission==='granted'&&lsGet('push.on',false)?'on':Notification.permission==='denied'?'denied':'off',
 async push(){if(!cfg)return'Connect your log first.';if(await Notification.requestPermission()!=='granted')return'Notifications are blocked. Turn them on in iPhone Settings, Notifications, Lifting log.';
  try{const k=await read('push/public.json');if(!k)return'The reminder job isn’t set up yet.';const reg=await navigator.serviceWorker.ready;const sub=await reg.pushManager.getSubscription()||await reg.pushManager.subscribe({userVisibleOnly:true,applicationServerKey:b64(k.json.key)});
   const f=await read('push/subscription.json');await save('push/subscription.json',{...sub.toJSON(),at:Date.now()},f?.sha,'Reminders on');lsSet('push.on',true);return''}catch(e){return e.status?why(e):'Couldn’t turn reminders on. Try again.'}},
 get coach(){return coach&&coach.id!==lsGet('coach.done','')&&Array.isArray(coach.changes)?coach:null},
 coachDone(){lsSet('coach.done',coach.id)}
};
window.claude={use:async n=>n==='db'?db:n==='downloads'?{async save({filename,data}){const f=new File([data],filename,{type:'application/json'});if(navigator.canShare?.({files:[f]}))return navigator.share({files:[f]});const a=document.createElement('a');a.href=URL.createObjectURL(f);a.download=filename;a.click()}}:null};
}
