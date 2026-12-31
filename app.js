{
const $=q=>document.querySelector(q),esc=s=>String(s??'').replace(/[&<>"']/g,c=>'&#'+c.charCodeAt(0)+';');
const num=v=>{const n=parseFloat(String(v).replace(',','.'));return Number.isFinite(n)?n:null},fmt=n=>n==null?'':String(Math.round(n*100)/100);
const ls={get(k,d){try{return JSON.parse(localStorage.getItem('lift.'+k))??d}catch{return d}},set(k,v){try{localStorage.setItem('lift.'+k,JSON.stringify(v))}catch{}}};
const dkey=(d=new Date())=>d.getFullYear()+'-'+String(d.getMonth()+1).padStart(2,'0')+'-'+String(d.getDate()).padStart(2,'0');
const pday=k=>{const[y,mo,d]=k.split('-').map(Number);return new Date(y,mo-1,d)};
const nice=(t,o={month:'short',day:'numeric'})=>new Date(t).toLocaleDateString('en-US',o);
const COLS=['sessions','targets','weighins','food','plan','settings'];
const srv=Object.fromEntries(COLS.map(c=>[c,{}]));let q=ls.get('queue',{}),db=null,loaded=new Set,late=false,failed=false,flushing=false;
let ANAT=null,EX={},S={tab:'train',day:null,foodDay:dkey(),lift:'squat',lifting:false,ei:0,f:{},...ls.get('ui',{})};S.foodDay=dkey();
let sheet=null,armed=null,awake=null,wl=null,ac=null;
const ui=()=>ls.set('ui',{tab:S.tab,lifting:S.lifting,ei:S.ei,f:S.f,lift:S.lift});

// ---- storage: every write waits in a queue on the phone until the server confirms it
const all=c=>{const o={...srv[c]};for(const p in q){const[k,id]=p.split('/');if(k===c){if(q[p]===null)delete o[id];else o[id]=q[p]}}return o};
const put=(path,data)=>{q[path]=data===null?null:JSON.parse(JSON.stringify(data));ls.set('queue',q);flush()};
async function flush(){if(flushing||!db)return;flushing=true;
 try{for(;;){const p=Object.keys(q)[0];if(!p)break;const v=q[p],[c,id]=p.split('/');
  if(v===null)await db.doc(p).delete();else await db.doc(p).set(v);
  if(q[p]===v){if(v===null)delete srv[c][id];else srv[c][id]=v;delete q[p];ls.set('queue',q)}}failed=false}
 catch(e){failed=true;setTimeout(flush,5000)}
 flushing=false;banner()}
function banner(){const n=Object.keys(q).length,e=$('#sync');let t='';
 if(db===false)t='Not connected to Claude. Entries are kept on this device until you sign in.';
 else if(failed&&n)t=`${n} ${n>1?'entries':'entry'} not saved. Your phone may be out of space.`;
 else if(late)t="Can't reach your saved data yet. Check your signal.";
 e.textContent=t;e.hidden=!t}
const ready=()=>db===false||loaded.size===COLS.length;
let dirty=false;function refresh(){if(/INPUT|SELECT/.test(document.activeElement?.tagName)){dirty=true;return}dirty=false;render()}
document.addEventListener('focusout',()=>setTimeout(()=>dirty&&refresh(),50));
async function connect(){const slow=setTimeout(()=>{late=true;banner()},10000);
 let d=null;try{d=await window.claude?.use?.('db')}catch{}
 if(!d){clearTimeout(slow);late=false;db=false;banner();render();return}
 db=d;COLS.forEach(c=>d.collection(c).onSnapshot(s=>{
   if(s.metadata.fromCache&&s.empty)return;
   srv[c]=Object.fromEntries(s.docs.map(x=>[x.id,x.data()]));
   if(!s.metadata.fromCache){loaded.add(c);if(ready()){clearTimeout(slow);late=false;flush()}}
   banner();if(ready())refresh()},()=>{late=true;banner()}))}

// ---- derived data
const set=()=>({bar:45,restMain:180,restAcc:90,restLift:180,restWarm:60,offset:0,blockStart:0,place:'gym',kcal:null,protein:null,...all('settings').main});
const sess=()=>Object.entries(all('sessions')).map(([id,s])=>({id,...s})).sort((x,y)=>x.start-y.start);
const active=()=>sess().filter(s=>s.status==='active').pop();
const done=()=>sess().filter(s=>s.status!=='active');
const place=()=>set().place==='home'?'home':'gym',pkey=d=>place()==='home'?'home-'+d:d,plan=d=>all('plan')[pkey(d)]?.slots||PLAN[place()][d],can=x=>usable(x,place());
const exo=id=>EX[id]||{id,name:id,type:'machine',group:'',how:[],main:[],also:[]};
const target=id=>{const t=all('targets')[id];return t?{w:t.w,why:t.why}:START[id]?{w:START[id][0],why:START[id][1]}:{w:null,why:'New lift: start light and find your weight.',...(exo(id).type==='bw'?{w:0,why:'Bodyweight. Add weight once you top the rep range.'}:{})}};
const prog=()=>{const s=set(),d=done().filter(x=>x.start>=s.blockStart),wk=weekOf(d.length,s.offset);return{n:d.length,wk,phase:phaseOf(wk),over:s.offset*4+d.length>=52,next:nextDay(done().pop()?.day)}};
const lastFor=(id,not)=>{for(const s of done().reverse())if(s.id!==not)for(const e of s.entries)if(e.ex===id&&e.sets.length)return{s,e};return null};
const wlabel=(w,t)=>w==null?'Find it':t==='bw'?(w>0?'+'+fmt(w)+' lb':'Bodyweight'):fmt(w)+' lb';
const unit=t=>t==='bw'?'lb added':t==='db'?'lb each hand':'lb';
const weights=()=>Object.entries(all('weighins')).map(([k,v])=>({k,x:+pday(k),y:v.lb,lb:v.lb,fat:v.fat})).sort((p,r)=>p.x-r.x);
const avg7=(W,k)=>{const z=W.filter(q=>q[k]),e=z[z.length-1]?.x,l=z.filter(q=>q.x>e-7*864e5);return l.length?l.reduce((s,q)=>s+q[k],0)/l.length:null};
const goals=()=>{const s=set(),W=weights(),b=W[W.length-1]?.y;return{...macros(b,s,avg7(W,'fat')),b,auto:!s.kcal}};
const fin=e=>!!e.skip||e.sets.length>=e.spec.sets,firstOpen=s=>s.entries.findIndex(e=>!fin(e)),locked=(s,j)=>{const e=s.entries[j],f=firstOpen(s);return f>=0&&j>f&&!e.open&&!e.sets.length&&!e.skip};
const mmss=x=>Math.floor(x/60)+':'+String(Math.round(x)%60).padStart(2,'0');
const restLine=z=>z.rest?`${z.rest.est?'About ':''}${mmss(z.rest.took)} rest${z.rest.kind==='lift'?' between lifts':z.rest.kind==='warm'?' after warm-up':''}${z.rest.added?`, ${z.rest.added} s added`:''}`:'';
const setRow=(z,type,sid,i,j)=>`<button class="set" data-a="edit" data-s="${esc(sid)}" data-i="${i}" data-j="${j}"><span>Set ${j+1}${restLine(z)?`<br><span class="m">${restLine(z)}</span>`:''}</span><span style="text-align:right"><b>${wlabel(z.w,type)} × ${z.r}</b><br><span class="m">${z.miss?`missed ${z.miss}, `:''}${z.l}${z.l===5?'+':''} left, edit</span></span></button>`;
const restSum=s=>{const z=s.entries.flatMap(e=>[e.gap,...e.sets.map(x=>x.rest)]).filter(Boolean);if(!z.length)return'';const g=k=>z.filter(x=>x.kind===k),av=l=>mmss(l.reduce((t,x)=>t+x.took,0)/l.length),a=z.reduce((t,x)=>t+x.added,0);return`<p class="note">${[g('set').length&&`Average rest between sets: <b>${av(g('set'))}</b>`,g('lift').length&&`Average rest between lifts: <b>${av(g('lift'))}</b>`,`Time added to rests: <b>${mmss(a)}</b>`].filter(Boolean).join('<br>')}</p>`};
// Which muscles a lift tires, so a reorder can favor lifts that leave the waiting one fresh.
const TIRES={quads:['legs','back'],'single leg':['legs'],'leg extension':['legs'],hinge:['legs','back','grip'],'leg curl':['legs'],calves:['calves'],abs:['back'],chest:['push'],shoulders:['push'],'side delts':['push'],triceps:['push'],rows:['pull','grip'],pulldowns:['pull','grip'],'rear delts':['pull'],biceps:['pull','grip']};
const clash=(p,q)=>(TIRES[exo(p).group]||[]).some(m=>(TIRES[exo(q).group]||[]).includes(m));
const KIND={bb:'Barbell',db:'Dumbbells',cable:'Cable',machine:'Machine',bw:'Bodyweight'};
const setLine=e=>{const w=[...new Set(e.sets.map(s=>s.w))];return w.length===1?`${wlabel(w[0],exo(e.ex).type)} × ${e.sets.map(s=>s.r).join(', ')}`:e.sets.map(s=>`${fmt(s.w)}×${s.r}`).join(', ')};

// ---- drawing
const PC={45:['#1f56c9',100,20],35:['#f2c21b',84,18],25:['#1b8a4b',66,17],10:['#fff',48,15],5:['#24211f',38,12],2.5:['#a9a19d',30,10]};
function barbell(w){const b=set().bar,p=plates(w??b,b);if(!p)return'';let g='';
 for(const s of[-1,1]){let x=74;const at=(o,wd)=>180+(s>0?o:-o-wd);
  g+=`<rect x="${at(x,66+30)}" y="54" width="96" height="12" fill="#c9c2be"/><rect x="${at(x-5,7)}" y="44" width="7" height="32" rx="2" fill="#e9e4e1"/>`;x+=4;
  p.out.slice(0,7).forEach(k=>{const[c,h,t]=PC[k];g+=`<rect x="${at(x,t-1)}" y="${60-h/2}" width="${t-1}" height="${h}" rx="3" fill="${c}"/><rect x="${at(x,3)}" y="${62-h/2}" width="3" height="${h-4}" rx="1.5" fill="#fff" opacity=".28"/>`;if(t>12||k===5)g+=`<text x="${at(x,t-1)+(t-1)/2}" y="64" text-anchor="middle" font-size="${k===5?9:11}" font-weight="700" font-family="Barlow Condensed,sans-serif" fill="${k===35||k===10?'#191716':'#fff'}">${k}</text>`;x+=t})}
 const side=p.out.length?'Each side: '+p.out.join(' + '):'Empty bar';
 return`<svg viewBox="50 8 260 104" role="img" aria-label="${side}"><rect x="106" y="56.5" width="148" height="7" fill="#e9e4e1"/>${g}</svg><p>${side}${p.rest?` <small>(${fmt(p.rest)} lb can't be matched)</small>`:''}</p>`}
// Photos are packed by muscle group in pics/ and fetched the first time a group is shown.
const PIC={};const loadPics=g=>PIC[g]??=fetch('pics/'+g.replaceAll(' ','-')+'.json').then(r=>r.json()).catch(()=>{delete PIC[g];return{}});
new MutationObserver(()=>{document.querySelectorAll('img[data-st]').forEach(async i=>{const[p,k]=i.dataset.st.split('.');i.removeAttribute('data-st');const u=(await loadPics('stretch'))[p]?.[k];if(u)i.src=u});document.querySelectorAll('img[data-p]').forEach(async i=>{const{p,k}=i.dataset;i.removeAttribute('data-p');const u=(await loadPics(exo(p).group))[p]?.[k];if(u)i.src=u})}).observe(document.body,{childList:true,subtree:true});
const thumb=id=>`<button class="thumb" data-a="how" data-id="${esc(id)}" aria-label="How to do ${esc(exo(id).name)}"><img data-p="${esc(id)}" data-k="1" alt=""></button>`;

// ---- calendar
const SHORT={A:'Squat',B:'Press',C:'Deadlift',D:'Pull'};
function sched(){const s=set(),t=dkey(),by={};sess().filter(x=>x.status!=='active').forEach(x=>(by[dkey(new Date(x.start))]??=[]).push(x));const trained=Object.keys(by),off=new Set(s.blocked||[]),act=active(),plan=upcoming(t,trained,off,act?act.day:prog().next,75),miss=missed(s.startDay,t,trained,off);return{t,by,off,plan,miss,next:Object.keys(plan)[0]}}
const dayName=k=>{const t=dkey();return k===t?'Today':k===addDay(t,1)?'Tomorrow':nice(pday(k),{weekday:'long',month:'short',day:'numeric'})};
function schedLine(C){if(C.by[C.t])return`Done for today. Next: ${C.next?dayName(C.next):'not planned'}`;if(C.next===C.t)return C.miss.includes(addDay(C.t,-1))?'Due today, moved from yesterday':'Due today';return`Rest day. Next: ${C.next?dayName(C.next):'not planned'}`}
function calendar(){const C=sched(),b=new Date();b.setDate(1);b.setMonth(b.getMonth()+(S.cal||0));const y=b.getFullYear(),m=b.getMonth(),n=new Date(y,m+1,0).getDate(),last=done().pop(),gap=last?Math.floor((Date.now()-last.start)/864e5):0;
 const cell=d=>{const k=dkey(new Date(y,m,d)),w=C.by[k],p=C.plan[k],mi=C.miss.includes(k),o=C.off.has(k),c=w?'did':p?'plan':mi?'miss':o?'off':'',t=w?SHORT[w[0].day]:p?SHORT[p]:mi?'Missed':o?'Can’t':'';return`<button class="cd ${c} ${k===C.t?'now':''}" data-a="cday" data-k="${k}" aria-label="${nice(pday(k),{weekday:'long',month:'long',day:'numeric'})}, ${w?'done: '+t:p?'planned: '+t:t||'rest'}"><b>${d}</b><span>${t}</span></button>`};
 const next=Object.keys(C.plan).slice(0,4);
 return`<div class="wrap"><div class="sec"><div class="row"><h1 class="g">${b.toLocaleDateString('en-US',{month:'long',year:'numeric'})}</h1><button data-a="cmon" data-n="-1" aria-label="Previous month">‹</button><button data-a="cmon" data-n="1" aria-label="Next month" ${(S.cal||0)>=2?'disabled':''}>›</button></div>
 <div class="cal">${['S','M','T','W','T','F','S'].map(x=>`<i aria-hidden="true">${x}</i>`).join('')}${'<span></span>'.repeat(new Date(y,m,1).getDay())}${Array.from({length:n},(_,i)=>cell(i+1)).join('')}</div>
 <p class="m">Red is done, outlined is planned. Tap a day to see the workout or say you can't train.</p></div>
 ${gap>=14?`<div class="sec"><div class="note"><p><b>It's been ${gap} days since your last workout.</b> Ease back in with lighter weeks first.</p><button class="go" style="margin-top:10px" data-a="week" data-w="1">Go back to ramp-back week 1</button></div></div>`:''}
 <div class="sec"><h2>Next up</h2>${C.miss.length&&C.miss[C.miss.length-1]===addDay(C.t,-1)&&!C.by[C.t]?'<p class="note">You missed yesterday, so everything moved back. Nothing was skipped.</p>':''}<div>${next.map(k=>`<button class="set" data-a="cday" data-k="${k}"><b>${DAYS[C.plan[k]]}</b><span class="m">${dayName(k)}</span></button>`).join('')||'<p class="m">Nothing planned.</p>'}</div><p class="m">Aims for 4 workouts in any 7 days, with no more than 2 days in a row. Miss one and it stays next in line. Train on a rest day and the plan adjusts to that too.</p></div></div>`}
function train(){const P=prog(),C=sched(),act=active(),rev=done().filter(s=>s.status==='review').pop(),d=S.day||P.next,sl=plan(d),f=sl[0],t=target(f.ex),ty=exo(f.ex).type,dl=P.phase==='deload',W=dl?deloadW(t.w,ty):t.w;
 return`<div class="hero"><div class="wrap"><p><b>${schedLine(C)}</b><br>Week ${P.wk} of 13, ${PH[P.phase].name.toLowerCase()}</p><h1>${DAYS[d]}</h1>
 ${ty==='bb'?barbell(W):''}<div class="row"><div class="g"><div class="num">${W==null||ty==='bw'&&!W?'':fmt(W)}<span>${esc(exo(f.ex).name)}</span></div></div></div>
 <button class="go" data-a="${act?'resume':'start'}" data-d="${d}" ${ready()?'':'disabled'}>${act?`Resume ${DAYS[act.day].toLowerCase()}`:ready()?'Start workout':'Loading your data…'}</button></div></div><div class="wrap">
 ${coachCard()}${rev?`<div class="sec"><h2>Next weights are waiting</h2><p>Approve them from ${nice(rev.start)} before you train.</p><button class="go" data-a="review" data-id="${rev.id}">Review weights</button></div>`:''}
 ${P.over?`<div class="sec note"><h3>Block finished</h3><p>That's all 13 weeks. Start the next block at week 4, or ask Claude to review your log first.</p><button data-a="week" data-w="4">Start next block</button></div>`:''}
 <div class="sec"><div class="two" role="group" aria-label="Where are you training?">${[['gym','At the gym'],['home','At home']].map(([p,n])=>`<button data-a="place" data-p="${p}" aria-pressed="${place()===p}" style="${place()===p?'background:var(--solid);color:var(--on)':''}">${n}</button>`).join('')}</div>${place()==='home'?'<p class="m">Uses your rack and barbell, bench, pull-up and dip station, and dumbbells. Lifting alone? Set the rack’s safety bars for squat and bench.</p>':''}<div class="row"><h2 class="g">Today's lifts</h2><select id="day" data-c="day" aria-label="Workout day" style="width:auto;max-width:190px">${Object.keys(DAYS).map(k=>`<option value="${k}" ${k===d?'selected':''}>${k===P.next?'Next: ':''}${DAYS[k]}</option>`).join('')}</select></div>
 <div>${sl.map(s=>{const e=exo(s.ex),p=specOf(s,P.phase),g=target(s.ex),w=dl?deloadW(g.w,e.type):g.w;return`<div class="ex">${thumb(s.ex)}<div class="g" style="flex:1"><h3>${esc(e.name)}</h3><small>${p.sets} sets of ${p.lo}–${p.hi}, ${p.left} left</small></div><div class="w">${wlabel(w,e.type)}</div></div>`}).join('')}</div>
 <p class="m">“${PH[P.phase].ml} left” means stop when you could still do ${PH[P.phase].ml} more good reps. Each workout starts with about 3 minutes of warm-up stretches.</p></div></div>`}

function draft(s,i){const e=s.entries[i],l=e.sets[e.sets.length-1],k=s.id+i+e.ex+e.sets.length;
 if(S.f.k!==k)S.f={...S.f,k,w:fmt(l?l.w:e.w??(exo(e.ex).type==='bb'?set().bar:exo(e.ex).type==='bw'?0:5)),r:String(l?l.r+(l.miss||0):e.spec.hi),m:'0',l:null};return S.f}
const tabsRow=(s,i)=>`<div class="tabs"><button data-a="home" aria-label="Leave workout open and go back">Back</button>${s.entries.map((o,j)=>`<button data-a="ei" data-i="${j}" class="${j===i?'on':''} ${fin(o)?'ok':''} ${locked(s,j)?'lock':''}" ${j===i?'aria-current="true"':''}>${locked(s,j)?LOCK:''}${esc(exo(o.ex).name)}${locked(s,j)?'<span class="vh">, locked</span>':''}</button>`).join('')}<button data-a="add">Add lift</button></div>`;
const warmSets=e=>{const s=active(),did=new Set((s?.entries||[]).filter(o=>o!==e&&o.ex!==e.ex&&o.sets.length).flatMap(o=>[...exo(o.ex).main,...exo(o.ex).also]));return warmups(e.w,exo(e.ex).type,e.main,!exo(e.ex).main.some(m=>did.has(m)))};
const warmLeft=e=>{if(e.sets.length||fin(e)||e.warm==='done')return null;const l=warmSets(e);return(e.warm||0)<l.length?l:null};
// First page of a workout: moving stretches. Workouts opened before this existed have no pre and skip it.
const loosen=s=>`<div class="tabs"><button data-a="home" aria-label="Leave workout open and go back">Back</button></div><div class="hero"><div class="wrap"><h1>Warm-up stretches</h1><p>One round, about 3 minutes, then ${esc(exo(s.entries[0].ex).name.toLowerCase())}</p></div></div><div class="wrap"><div class="sec">${PRE[s.day].map(k=>`<div class="mv"><div class="flip"><img data-st="${k}.0" alt="${MOVES[k][0]}, start"><img data-st="${k}.1" alt="${MOVES[k][0]}, end"></div><div class="row"><h3 class="g">${MOVES[k][0]}</h3><b class="n">${MOVES[k][1]}</b></div></div>`).join('')}<button class="go" data-a="pre" data-v="done">Done, start lifting</button><button data-a="pre" data-v="skip" style="width:100%">Skip</button></div></div>`;
function lift(s){if(s.pre===0)return loosen(s);S.ei=Math.min(S.ei,s.entries.length-1);if(locked(s,S.ei))S.ei=firstOpen(s);const i=S.ei,e=s.entries[i],x=exo(e.ex),f=draft(s,i),L=lastFor(e.ex,s.id),W=num(f.w)??0,full=fin(e),n2=s.entries.findIndex((o,j)=>j!==i&&!fin(o));
 const left=e.spec.sets-e.sets.length,steps=warmLeft(e),nm=n2>=0?esc(exo(s.entries[n2].ex).name):'';
 if(steps){const k=e.warm||0,t=steps[k],all=steps.length,what=x.type==='bw'?`${t.r} easy reps`:t.w==null?`A light weight × ${t.r}`:`${fmt(t.w)} ${unit(x.type)} × ${t.r}`;
 return`${tabsRow(s,i)}<div class="hero"><div class="wrap"><div class="row"><div class="g"><h1>${esc(x.name)}</h1><p>Warm-up${all>1?` ${k+1} of ${all}`:''}, then ${e.spec.sets} sets${e.w?` at ${wlabel(e.w,x.type)}`:''}</p></div>${thumb(e.ex)}</div><div id="load">${t.w==null?'<div class="num" style="margin-top:12px">Light</div>':load(x,t.w)}</div></div></div>
 <div class="wrap"><div class="sec"><h2>${what}</h2><p class="m">Keep it easy and smooth. Warm-ups aren't counted as sets.</p>
 <button class="go" data-a="warm">Finish warm-up${all>1?' set':''}</button><button data-a="nowarm" style="width:100%">${k?'Skip the rest of the warm-up':'Skip warm-up'}</button>
 <button data-a="station" style="width:100%">${place()==='home'?'Can’t do this one? See options':'Station taken? See options'}</button>
 <div class="row"><button class="g" data-a="swap">Swap</button><button class="g" data-a="how" data-id="${esc(e.ex)}">How to</button><button class="g" data-a="finish" aria-label="End workout">End</button></div></div></div>`}
 return`${tabsRow(s,i)}
 <div class="hero"><div class="wrap"><div class="row"><div class="g"><h1>${esc(x.name)}</h1><p>${e.spec.sets} sets of ${e.spec.lo}–${e.spec.hi}, stop with ${e.spec.left} left</p></div>${thumb(e.ex)}</div>
 <div id="load">${load(x,W)}</div></div></div>
 <div class="wrap"><div class="sec">
 <p class="m">${L?`Last time, ${nice(L.s.start)}: <b>${esc(setLine(L.e))}</b>, ${Math.min(...L.e.sets.map(z=>z.l))} left`:esc(e.why)}</p>
 ${stepper('w','Weight, '+unit(x.type),f.w)}<div class="two">${stepper('r','Reps aimed for',f.r)}${stepper('m','Reps missed',f.m??'0')}</div><p class="m" id="did" role="status">${didLine()}</p>
 <h3 id="lq">Reps you had left?</h3><div class="chips" role="group" aria-labelledby="lq">${[0,1,2,3,4,5].map(n=>`<button data-a="left" data-l="${n}" aria-pressed="${f.l===n}" aria-label="${n}${n===5?' or more':''} reps left">${n}${n===5?'+':''}</button>`).join('')}</div><p id="lerr" role="alert" style="color:var(--link);margin:0"></p>
 ${full?`${n2>=0?`<button class="go" data-a="ei" data-i="${n2}">Go to ${nm}</button>`:'<button class="go" data-a="finish">Finish workout</button>'}<button data-a="log" style="width:100%">Log an extra set</button>`:`<button class="go two-l" data-a="log">${left>1?`Finish set ${e.sets.length+1} of ${e.spec.sets}`:n2>=0?`Finish last set<small>Next: ${nm}</small>`:'Finish last set and workout'}</button>`}
 ${full?'':`<button data-a="station" style="width:100%">${place()==='home'?'Can’t do this one? See options':'Station taken? See options'}</button>`}
 <div>${e.sets.map((z,j)=>setRow(z,x.type,s.id,i,j)).join('')}</div>
 <div class="row"><button class="g" data-a="swap">Swap</button><button class="g" data-a="how" data-id="${esc(e.ex)}">How to</button>${full&&n2<0?'':'<button class="g" data-a="finish" aria-label="End workout">End</button>'}</div></div></div>`}
const LOCK='<svg width="12" height="14" viewBox="0 0 12 14" aria-hidden="true" style="vertical-align:-1px;margin-right:6px"><path d="M3 6V4a3 3 0 0 1 6 0v2" fill="none" stroke="currentColor" stroke-width="1.8"/><rect y="6" width="12" height="8" rx="1.5" fill="currentColor"/></svg>';
const didLine=()=>{const g=Math.round(num(S.f.r)??0),x=Math.round(num(S.f.m)??0);return x>0?`Logs ${Math.max(0,g-x)} good reps, missed ${x} of ${g}.`:'Didn’t get them all? Add the reps you missed.'};
const load=(x,W)=>x.type==='bb'?`${barbell(W)}<div class="num">${fmt(W)}<span>lb</span></div>`:`<div class="num" style="margin-top:12px">${x.type==='bw'&&!W?'Body':fmt(W)}<span>${x.type==='bw'&&!W?'weight':unit(x.type)}</span></div>`;
const stepper=(k,l,v)=>`<div><label for="in-${k}">${l}</label><div class="step"><button data-a="bump" data-k="${k}" data-n="-1" aria-label="Less ${l}">−</button><input id="in-${k}" data-f="${k}" inputmode="decimal" autocomplete="off" value="${esc(v)}"><button data-a="bump" data-k="${k}" data-n="1" aria-label="More ${l}">+</button></div></div>`;

function chart(id,pts,u,avg){if(!pts.length)return'';if(pts.length<2)return`<p class="read">${fmt(Math.round(pts[0].y*10)/10)} ${u}</p><p class="m">One entry so far. The line starts with the second.</p>`;
 return`<div class="chart"><p><span class="read" id="${id}-r"></span></p><svg id="${id}" data-u="${u}" role="img" aria-label="${pts.length} entries from ${nice(pts[0].x)} to ${nice(pts[pts.length-1].x)}"></svg></div><details><summary>Show numbers</summary><table><tr><th>Date</th><th>${u}</th></tr>${pts.slice(-40).reverse().map(p=>`<tr><td>${nice(p.x)}</td><td>${fmt(Math.round(p.y*10)/10)}</td></tr>`).join('')}</table></details>`}
function draw(id,pts,smooth,goal){const el=$('#'+id);if(!el)return;const w=el.clientWidth,h=210,l=40,r=12,t=12,b=28;let lo=Math.min(...pts.map(p=>p.y)),hi=Math.max(...pts.map(p=>p.y));if(goal){lo=Math.min(lo,goal);hi=Math.max(hi,goal)}const st=[1,2,5,10,20,50,100].find(s=>(hi-lo)/s<=3.2)||200;lo=Math.floor(lo/st)*st;hi=Math.ceil(hi/st)*st;if(lo===hi)hi+=st;
 const x0=pts[0].x,x1=pts[pts.length-1].x,X=v=>l+(v-x0)/(x1-x0||1)*(w-l-r),Y=v=>t+(hi-v)/(hi-lo)*(h-t-b);let g='';for(let v=lo;v<=hi+1e-9;v+=st)g+=`<line x1="${l}" x2="${w-r}" y1="${Y(v)}" y2="${Y(v)}" stroke="var(--line)"/><text x="${l-8}" y="${Y(v)+4}" text-anchor="end">${v}</text>`;
 if(goal)g+=`<line x1="${l}" x2="${w-r}" y1="${Y(goal)}" y2="${Y(goal)}" stroke="var(--ink)" stroke-width="2" stroke-dasharray="6 5"/><text x="${w-r}" y="${Y(goal)+(goal>=hi?16:-6)}" text-anchor="end" style="fill:var(--ink)">${goal} lb</text>`;
 const av=smooth?pts.map(p=>{const z=pts.filter(o=>o.x<=p.x&&o.x>p.x-7*864e5);return{x:p.x,y:z.reduce((s,o)=>s+o.y,0)/z.length}}):pts;
 g+=`<polyline fill="none" stroke="var(--link)" stroke-width="2.5" stroke-linejoin="round" points="${av.map(p=>X(p.x)+','+Y(p.y)).join(' ')}"/>`+pts.map(p=>`<circle cx="${X(p.x)}" cy="${Y(p.y)}" r="${smooth?2.5:4}" fill="${smooth?'var(--mute)':'var(--link)'}"/>`).join('')+`<text x="${l}" y="${h-6}">${nice(x0)}</text><text x="${w-r}" y="${h-6}" text-anchor="end">${nice(x1)}</text><line id="${id}-c" y1="${t}" y2="${h-b}" stroke="var(--ink)" visibility="hidden"/>`;
 el.innerHTML=g;const R=$('#'+id+'-r'),say=i=>R.textContent=`${fmt(Math.round(pts[i].y*10)/10)} ${el.dataset.u}, ${nice(pts[i].x)}`;say(pts.length-1);
 el.onpointermove=el.onpointerdown=v=>{const mx=v.clientX-el.getBoundingClientRect().left;let k=0;pts.forEach((p,i)=>{if(Math.abs(X(p.x)-mx)<Math.abs(X(pts[k].x)-mx))k=i});say(k);const c=$('#'+id+'-c');c.setAttribute('x1',X(pts[k].x));c.setAttribute('x2',X(pts[k].x));c.setAttribute('visibility','visible')};
 el.onpointerleave=()=>{say(pts.length-1);$('#'+id+'-c').setAttribute('visibility','hidden')}}
const drawW=()=>{const W=weights();if(W.length>1)draw('cw',W,true,nextGoal(avg7(W,'lb')));const F=W.filter(q=>q.fat).map(q=>({...q,y:q.fat}));if(F.length>1)draw('cf',F,true)};
const liftPts=id=>done().map(s=>{const z=s.entries.filter(e=>e.ex===id).flatMap(e=>e.sets).filter(o=>o.r>0);return z.length?{x:s.start,y:Math.max(...z.map(exo(id).type==='bw'?o=>o.r:e1rm))}:null}).filter(Boolean);
const mainLifts=()=>[...new Set(Object.keys(DAYS).map(d=>(plan(d).find(x=>x.main)||plan(d)[0]).ex))];
function card(id){const p=liftPts(id),bw=exo(id).type==='bw',u=bw?'reps':'lb',a=p[0]?.y,z=p[p.length-1]?.y,df=Math.round(z-a);let g='<p class="m">Log it once to start the line.</p>';
 if(p.length>1){const lo=Math.min(...p.map(o=>o.y)),hi=Math.max(...p.map(o=>o.y)),x0=p[0].x,x1=p[p.length-1].x,P=p.map(o=>[(o.x-x0)/(x1-x0||1)*100,36-(o.y-lo)/(hi-lo||1)*32]);g=`<svg viewBox="0 0 100 40" preserveAspectRatio="none" aria-hidden="true"><polyline points="${P.map(o=>o.join()).join(' ')}" fill="none" stroke="var(--link)" stroke-width="2.5" stroke-linejoin="round" vector-effect="non-scaling-stroke"/></svg><span class="m">${df>0?'Up '+df:df<0?'Down '+-df:'No change'}${df?' '+u:''} since ${nice(x0)}</span>`}
 else if(p.length)g='<p class="m">One workout so far.</p>';
 return`<button class="lc" data-a="pickLift" data-id="${esc(id)}" aria-pressed="${S.lift===id}"><span>${esc(exo(id).name)}</span><b class="read">${p.length?Math.round(z)+' '+u:'–'}</b>${g}</button>`}
const MUS=['chest','upper back','lats','front delts','side delts','rear delts','biceps','triceps','quads','hamstrings','glutes','calves','abs'];
function muscleSets(){const c={},from=Date.now()-7*864e5;sess().forEach(s=>s.entries.forEach(e=>{const x=exo(e.ex),n=e.sets.filter(z=>(z.t||s.start)>=from).length;if(!n)return;x.main.forEach(m=>c[m]=(c[m]||0)+n);x.also.forEach(m=>c[m]=(c[m]||0)+n/2)}));const mx=Math.max(10,...MUS.map(m=>c[m]||0));
 return MUS.some(m=>c[m])?`<div class="mus">${MUS.map(m=>`<span>${cap([m])}</span><div class="bar"><i style="width:${(c[m]||0)/mx*100}%"></i></div><b>${fmt(c[m]||0)}</b>`).join('')}</div><p class="m">A main muscle counts as one set and a helping muscle as half. Around 10 or more a week is a common target for size. It will be lower while you ramp back.</p>`:'<p class="m">Log a set and your muscles show up here.</p>'}
const nextGoal=now=>{const s=set(),l=[s.milestone,s.goal].filter(Boolean);return l.find(g=>g>now+.25)||l[l.length-1]||null};
function goalBox(W,tr){const s=set(),now=avg7(W,'lb');if(!now||!s.goal)return s.goal?'':'<p class="m">Set a goal weight in Setup to see it on the graph.</p>';const g=nextGoal(now),n=weeksTo(g,now,tr),when=n==null?'':new Date(Date.now()+n*7*864e5).toLocaleDateString('en-US',{month:'long',year:'numeric'});
 if(now>=s.goal-.25)return`<p class="note"><b>You're at your goal of ${s.goal} lb.</b> Hold here for a few weeks, then decide if you like how you look.</p>`;
 const from=Math.min(W[0].y,now),pc=v=>Math.max(0,Math.min(100,(v-from)/(s.goal-from||1)*100));
 return`<div><div class="row"><h3 class="g">${fmt(Math.round(now*10)/10)} lb now</h3><span>Goal ${s.goal} lb</span></div><div class="bar" style="position:relative;margin-top:6px"><i style="width:${pc(now)}%"></i>${s.milestone&&s.milestone<s.goal?`<u style="position:absolute;top:0;bottom:0;width:3px;background:var(--ink);left:${pc(s.milestone)}%"></u>`:''}</div><p class="m" style="margin-top:6px">${g<s.goal?`Checkpoint: ${g} lb. Stop there and look at your photos and body fat before going on. `:''}${n==null?tr==null?'An estimated date shows after about 10 days of weigh-ins.':'You’re not gaining yet, so there’s no estimated date.':n>104?`At this pace, ${g} lb is more than 2 years away.`:`At this pace, you reach ${g} lb around ${when}.`}</p></div>`}
function fatBox(W){const F=W.filter(q=>q.fat).map(q=>({...q,y:q.fat})),c=fatCheck(W);if(!F.length)return'';const a=avg7(W,'fat');
 return`<div class="sec"><h2>Body fat</h2>${chart('cf',F,'%')}${c?.fast?`<p class="note"><b>Fat is going up faster than muscle.</b> About ${Math.round(Math.min(1,c.fat/c.gain)*100)}% of your last ${c.gain.toFixed(1)} lb looks like fat. Try 100 to 150 fewer calories a day.</p>`:a>=16&&F.length>=4?'<p class="note"><b>You’re averaging 16% or more.</b> This is a good point to hold your weight or trim a little.</p>':''}<p class="m">Home scales can be off by several points, so watch the trend over a month, not one reading.</p></div>`}
function progress(){const W=weights(),tr=trend(W),used=[...new Set([...mainLifts(),...done().flatMap(s=>s.entries.filter(e=>e.sets.length).map(e=>e.ex))])];if(!used.includes(S.lift))S.lift=used[0];const lp=liftPts(S.lift),bw=exo(S.lift).type==='bw',D=done().reverse(),best=lp.length?Math.max(...lp.map(p=>p.y)):0;
 return`<div class="wrap"><div class="sec"><h1>Bodyweight</h1><div class="row"><div class="g"><label for="bw">Today's weight, lb</label><input id="bw" data-f="bw" inputmode="decimal" value="${esc(S.f.bw??'')}" placeholder="${W.length?fmt(W[W.length-1].y):'e.g. 165'}"></div><div class="g"><label for="bf">Body fat, % (optional)</label><input id="bf" data-f="bf" inputmode="decimal" value="${esc(S.f.bf??'')}"></div></div><button data-a="weigh" style="width:100%">Save</button><p id="werr" role="alert" style="color:var(--link)"></p>
 ${goalBox(W,tr)}
 ${chart('cw',W,'lb')}${W.length>1?'<p class="m">Dots are weigh-ins. The line is your 7-day average.</p>':''}<p class="m">${tr==null?'Weigh in a few mornings a week. Your weekly rate shows after about 10 days.':`<b>${tr>=0?'Up':'Down'} ${Math.abs(tr).toFixed(1)} lb a week.</b> For your weight, aim to gain ${adjust(tr,W[W.length-1].y).lo.toFixed(1)} to ${adjust(tr,W[W.length-1].y).hi.toFixed(1)}. The Food tab suggests calorie changes.`}</p></div>
 ${fatBox(W)} <div class="sec"><h2>Strength</h2><p class="m">Your main lifts. Tap one for the full graph.</p><div class="cards">${mainLifts().map(card).join('')}</div><label for="liftsel">Full graph for any lift</label><select id="liftsel" data-c="lift">${used.map(u=>`<option value="${esc(u)}" ${u===S.lift?'selected':''}>${esc(exo(u).name)}</option>`).join('')}</select>${lp.length?chart('cl',lp,bw?'reps':'lb')+`<p class="m">${bw?'Most reps in a set each session.':'Estimated one-rep max from your best set each session, counting reps left.'} Best so far: <b>${fmt(Math.round(best))} ${bw?'reps':'lb'}</b>.</p>`:'<p class="m">Log this lift once and it shows up here.</p>'}</div>
 <div class="sec"><h2>Sets per muscle, last 7 days</h2>${muscleSets()}</div>
 <div class="sec"><h2>Workouts</h2>${D.length?D.slice(0,S.more||12).map(s=>`<button class="set" data-a="open" data-id="${s.id}"><span><b>${DAYS[s.day]}</b><br><span class="m">${nice(s.start,{weekday:'short',month:'short',day:'numeric'})}</span></span><span class="m">${s.entries.reduce((n,e)=>n+e.sets.length,0)} sets, ${Math.max(1,Math.round((s.end-s.start)/6e4))} min</span></button>`).join('')+(D.length>(S.more||12)?'<button data-a="more">Show more</button>':''):'<p class="m">Finished workouts are listed here.</p>'}</div></div>`}

const tot=(it,k)=>Math.round(it.reduce((t,i)=>t+(i[k]||0),0));
function coach(){const W=weights(),t=trend(W),b=W[W.length-1]?.y,A=adjust(t,b),G=goals(),s=set();if(!b)return'';
 if(!A)return`<p class="note">Weigh in a few mornings a week under Progress. After about 10 days this will tell you whether to eat more or less.</p>`;
 const say=`You're ${t>=0?'gaining':'losing'} ${Math.abs(t).toFixed(1)} lb a week. Aim to gain ${A.lo.toFixed(1)} to ${A.hi.toFixed(1)}.`,wait=s.kcalAt&&Date.now()-s.kcalAt<14*864e5;
 return`<div class="note"><p><b>${say}</b> ${!A.by?'Keep your calories where they are.':wait?'You changed your calories recently, so give it two weeks before changing them again.':A.by>0?'Eat a little more.':'Eat a little less, since most of the extra is likely fat.'}</p>${A.by&&!wait?`<button class="go" style="margin-top:10px" data-a="kcal" data-n="${G.kcal+A.by}">Change target to ${G.kcal+A.by} calories</button>`:''}</div>`}
function food(){const k=S.foodDay,F=all('food'),it=F[k]?.items||[],G=goals(),seen={};Object.keys(F).sort().reverse().forEach(d=>F[d].items.forEach(i=>seen[i.name.toLowerCase()]??=i));const fav=Object.values(seen).slice(0,12);
 const wk=Object.keys(F).filter(d=>F[d].items.length&&d!==dkey()&&+pday(d)>=Date.now()-8*864e5),av=x=>Math.round(wk.reduce((t,d)=>t+tot(F[d].items,x),0)/wk.length);
 const bar=(l,v,g,u)=>`<div><div class="row"><h3 class="g">${l}</h3><span><b class="read">${v}</b> ${g?`of ${g}${u}`:u}</span></div>${g?`<div class="bar"><i style="width:${Math.min(100,v/g*100)}%"></i></div>`:''}</div>`,K=tot(it,'kcal');
 return`<div class="wrap"><div class="sec"><div class="row"><h1 class="g">${k===dkey()?'Today':nice(pday(k),{weekday:'short',month:'short',day:'numeric'})}</h1><button data-a="fday" data-n="-1" aria-label="Previous day">‹</button><button data-a="fday" data-n="1" aria-label="Next day" ${k===dkey()?'disabled':''}>›</button></div>${bar('Calories',K,G.kcal,'')}${bar('Protein',tot(it,'p'),G.p,' g')}${G.kcal&&K<G.kcal&&k===dkey()?`<p><b>${G.kcal-K} calories</b> and <b>${Math.max(0,G.p-tot(it,'p'))} g protein</b> to go.</p>`:''}${coach()}${wk.length>1?`<p class="m">Average over your last ${wk.length} logged days: ${av('kcal')} calories, ${av('p')} g protein.</p>`:''}<p class="m">${G.kcal?(G.auto?`Targets are set for gaining muscle while staying lean, estimated from your bodyweight${avg7(weights(),'fat')?' and body fat':''}. Change them in Setup.`:'Calories are your chosen target. Change them in Setup.'):'Save your bodyweight under Progress to get your targets.'}</p></div>
 <div class="sec"><h2>Add food</h2><form data-s="food"><label for="fn">Food</label><input id="fn" data-f="fn" value="${esc(S.f.fn??'')}" autocomplete="off"><div class="two" style="margin:10px 0"><div><label for="fk">Calories</label><input id="fk" data-f="fk" inputmode="numeric" value="${esc(S.f.fk??'')}"></div><div><label for="fp">Protein, g</label><input id="fp" data-f="fp" inputmode="numeric" value="${esc(S.f.fp??'')}"></div></div><button class="go">Add</button></form><p id="ferr" role="alert" style="color:var(--link)"></p>
 ${fav.length?`<h3>Add again</h3><div style="display:flex;flex-wrap:wrap;gap:8px">${fav.map(i=>`<button data-a="again" data-n="${esc(i.name)}" data-k="${i.kcal}" data-p="${i.p}">${esc(i.name)} <span class="m">${i.kcal}</span></button>`).join('')}</div>`:''}</div>
 ${it.length?`<div class="sec"><h2>Logged</h2>${it.map((i,j)=>`<div class="ex"><div style="flex:1"><h3>${esc(i.name)}</h3><small>${i.kcal} calories, ${i.p} g protein</small></div>${del('delfood',`data-j="${j}"`,'f'+k+j)}</div>`).join('')}</div>`:''}</div>`}
const del=(act,attr,key)=>`<button class="txt" data-a="${armed===key?act:'arm'}" data-key="${esc(key)}" ${attr}>${armed===key?'Tap again to delete':'Delete'}</button>`;

const HOURS=[6,7,8,9,10,11,12,13,14,15,16,17,18,19,20,21],hr=h=>(h%12||12)+(h<12?' AM':' PM');
function remind(){const p=APP.pushState(),R=set().remind||[12,19];return`${p==='on'?'<p>On. You get one only if a workout is due and not done.</p>':p==='denied'?'<p>Blocked. Turn them on in iPhone Settings, Notifications, Lifting log.</p>':p==='none'||!APP.installed()?'<p>Add this app to your Home Screen from Safari and open it from the icon. Then you can turn reminders on here.</p>':'<button class="go" data-a="push">Turn on reminders</button>'}<p id="pmsg" class="m" role="status"></p><div class="two">${[0,1].map(i=>`<div><label for="rem${i}">${i?'Second check':'First check'}</label><select id="rem${i}" data-c="remind" data-i="${i}"><option value="">Off</option>${HOURS.map(h=>`<option value="${h}" ${R[i]===h?'selected':''}>About ${hr(h)}</option>`).join('')}</select></div>`).join('')}</div>`}
function syncBox(){const s=APP.state;return APP.synced?`<p>${s.err?esc(s.err):s.at?`Synced ${nice(s.at,{month:'short',day:'numeric',hour:'numeric',minute:'2-digit'})}.`:'Not synced yet.'}</p><button data-a="syncnow">Sync now</button><button class="txt" data-a="${armed==='disc'?'disc':'arm'}" data-key="disc">${armed==='disc'?'Tap again to disconnect':'Disconnect'}</button><p class="m">Claude reads your log, then sends changes here for you to approve.</p>`:`<p>Connect your private GitHub log for backup, reminders and Claude's coaching.</p><div><label for="gr">Private repository</label><input id="gr" data-f="gr" autocapitalize="off" autocorrect="off" value="${esc(S.f.gr??'')}" placeholder="yourname/lifting-log-data"></div><div><label for="gt">Key</label><input id="gt" type="password" autocomplete="off" placeholder="Paste it here"></div><button class="go" data-a="conn">Connect</button><p id="cmsg" class="m" role="status"></p>`}
function coachCard(){const c=APP.coach;if(!c)return'';return`<div class="sec"><h2>Claude's changes</h2><p>${esc(c.summary)}</p>${c.changes.filter(okChange).map(x=>`<p class="note">${esc(x.label)}</p>`).join('')}${c.changes.some(okChange)?'<button class="go" data-a="cok">Use these changes</button><button data-a="cno" style="width:100%">Ignore them</button>':'<button class="go" data-a="cno">Got it</button>'}</div>`}
// Only these places can be changed by the coach, and only with sensible values.
function okChange(x){const[c,id,z]=String(x?.path).split('/'),d=x?.data;if(z!==undefined||!d||typeof d!=='object')return false;const n=(v,a,b)=>typeof v==='number'&&v>=a&&v<=b;
 if(c==='targets')return!!EX[id]&&n(d.w,0,600);
 if(c==='plan')return/^(home-)?[ABCD]$/.test(id)&&Array.isArray(d.slots)&&d.slots.length>0&&d.slots.length<=10&&d.slots.every(s=>EX[s.ex]&&n(s.lo,1,30)&&n(s.hi,s.lo,40));
 if(c==='settings'&&id==='main'){const k=Object.keys(d);return k.length>0&&k.every(q=>q==='kcal'?n(d[q],1800,4500):q==='protein'?n(d[q],60,300):q==='goal'||q==='milestone'?n(d[q],100,300):['restMain','restAcc','restLift','restWarm'].includes(q)?n(d[q],30,600):false)}return false}
function more(){const s=set(),P=prog(),G=goals(),fld=(k,l,v)=>`<div><label for="s-${k}">${l}</label><input id="s-${k}" data-c="set" data-k="${k}" inputmode="numeric" value="${v??''}"></div>`;
 return`<div class="wrap"><div class="sec"><h1>Setup</h1><p>Everything here is optional. The app works as is.</p><label for="wk">Program week</label><select id="wk" data-c="week">${Array.from({length:13},(_,i)=>`<option value="${i+1}" ${i+1===P.wk?'selected':''}>Week ${i+1}, ${PH[phaseOf(i+1)].name.toLowerCase()}</option>`).join('')}</select><p class="m">The week moves up after every 4 workouts. Miss a day and the next workout just waits for you. See Calendar for the dates.</p></div>
 <div class="sec"><h2>Your plan at ${place()==='home'?'home':'the gym'}</h2><p class="m">Home and gym each keep their own plan. Switch on the Train tab.</p>${Object.keys(DAYS).map(d=>`<button class="set" data-a="plan" data-d="${d}"><b>${DAYS[d]}</b><span class="m">${plan(d).length} lifts, edit</span></button>`).join('')}</div>
 <div class="sec"><h2>Reminders</h2>${remind()}</div>
 <div class="sec"><h2>Sync and coach</h2>${syncBox()}</div>
 <div class="sec"><h2>Targets and gear</h2><div class="two">${fld('kcal','Calories a day',G.kcal)}${fld('protein','Protein, g a day',G.p)}${fld('goal','Goal weight, lb',s.goal)}${fld('milestone','Checkpoint weight, lb',s.milestone)}${fld('restMain','Rest, main lift (sec)',s.restMain)}${fld('restAcc','Rest, other lifts (sec)',s.restAcc)}${fld('restLift','Rest between lifts (sec)',s.restLift)}${fld('restWarm','Rest, warm-up (sec)',s.restWarm)}${fld('bar','Bar weight, lb',s.bar)}</div></div>
 <div class="sec"><h2>Phone</h2><p>${awake===true?'Your screen stays awake during workouts.':awake===false?'This phone won’t let the page keep the screen on. During workouts, set Auto-Lock to 5 minutes in iPhone Settings, Display & Brightness.':'Start a workout and this will say whether the screen can stay awake.'}</p><p class="m">The rest timer beeps only while the app is on screen, and not when the phone is on silent.</p></div>
 <div class="sec"><h2>Your data</h2><p class="m">Saved on this phone${APP.synced?', and backed up to your private GitHub log':' only, until you connect it'}.</p><button data-a="backup">Download a backup</button><p id="bmsg" class="m" role="status"></p><p class="m">Movement clips: Goulart, from <a href="https://wger.de" target="_blank" rel="noopener">wger</a>, <a href="https://creativecommons.org/licenses/by-sa/4.0/" target="_blank" rel="noopener">CC BY-SA 4.0</a>, cut into short loops and single frames. YouTube videos belong to their YouTube channels. Photos: free-exercise-db, public domain. Body outlines: react-native-body-highlighter, MIT license.</p></div></div>`}

// ---- how-to card: moving photos, muscle map, cues
const cap=l=>l.map((x,i)=>i?x:x[0].toUpperCase()+x.slice(1)).join(', ');
const FIB={chest:12,'upper back':20,lats:62,obliques:45,'front delts':75,'rear delts':75,glutes:50};
function body(x){if(!ANAT)return'<p class="m">The muscle map didn’t load. Reopen the app to try again.</p>';const on=l=>l.flatMap(m=>m==='side delts'?['front delts','rear delts']:[m]),M=on(x.main),B=on(x.also);
 const fig=(k,vb,l)=>`<figure><svg viewBox="${vb}" aria-hidden="true"><defs>${[...new Set([90,...Object.values(FIB)])].map(d=>`<pattern id="f${k}${d}" width="9" height="9" patternUnits="userSpaceOnUse" patternTransform="rotate(${d})"><path d="M0 4.5H9" stroke="#fff" stroke-width="1.6" opacity=".38"/></pattern>`).join('')}</defs><path class="skin" d="${ANAT[k].outline}"/>${ANAT[k].parts.map(([m,d])=>{const c=M.includes(m)?'main':B.includes(m)?'also':/hair/.test(m)?'hair':/head|hands|feet|ankles|knees/.test(m)?'skin2':'mus';return`<path class="${c}" d="${d}"/>${c==='main'||c==='also'||c==='mus'?`<path d="${d}" fill="url(#f${k}${FIB[m]??90})"/>`:''}`}).join('')}</svg><figcaption>${l}</figcaption></figure>`;
 return`<div class="body">${fig('F','40 80 650 1290','Front')}${fig('B','764 80 650 1290','Back')}</div>`}
// Lifts with x.clip have a short looping video and start, middle and end pictures in clips/.
// The rest show a short YouTube demo above their start and end photos.
const CLIP={};const loadClip=id=>CLIP[id]??=Promise.all([fetch('clips/'+id+'.json?3').then(r=>r.json()),fetch('clips/'+id+'.mp4?3').then(r=>{if(!r.ok)throw 0;return r.blob()}).then(b=>URL.createObjectURL(b.type==='video/mp4'?b:new Blob([b],{type:'video/mp4'})))]).catch(()=>{delete CLIP[id];return null});
const STOPS=['Start','Middle','End'];
async function fillClip(x){const F=await loadClip(x.id),e=$('.demo');if(!e||sheet?.id!==x.id)return;if(!F){e.classList.add('err');return}
 e.innerHTML=`<video muted loop playsinline autoplay preload="auto" aria-label="${esc(x.name)} video"></video>`+F[0].map((u,i)=>`<img src="${u}" alt="${esc(x.name)}, ${STOPS[i].toLowerCase()}">`).join('');document.querySelectorAll('.seg img').forEach(m=>m.src=F[0][m.dataset.f]);const v=e.firstChild;v.muted=true;v.onerror=()=>{if(v.isConnected){v.remove();e.dataset.novideo='';pose0()}};v.src=F[1];pose(sheet.mode2||'play')}
// m is 'play' or 0, 1, 2. If the phone won't autoplay (Low Power Mode), show the start picture until Play is tapped.
const pose0=()=>{sheet.mode2='0';$('.demo img')?.classList.add('on');document.querySelectorAll('.seg button').forEach(b=>b.setAttribute('aria-pressed',b.dataset.m==='0'))};
function pose(m){sheet.mode2=m;const e=$('.demo'),v=e?.querySelector('video');if(!e||!e.querySelector('img'))return;const show=k=>{e.querySelectorAll('img').forEach((n,i)=>n.classList.toggle('on',String(i)===k));document.querySelectorAll('.seg button').forEach(b=>b.setAttribute('aria-pressed',b.dataset.m===k))};if(!v){if(m==='play')m=sheet.mode2='0';show(m);return}show(m);if(m==='play')v.play().catch(()=>{if(v.isConnected&&v.paused&&sheet?.mode2==='play'){sheet.mode2='0';show('0')}});else v.pause()}
const howCard=x=>{const m=sheet.mode2||'play',pic=(k,alt)=>`<img data-p="${esc(x.id)}" data-k="${k}" alt="${alt}">`;if(x.clip)setTimeout(()=>fillClip(x));
 return`${x.clip?`<div class="demo"></div><div class="seg">${STOPS.map((l,k)=>`<button data-a="demo" data-m="${k}" aria-pressed="${m===String(k)}"><img data-f="${k}" alt="">${l}</button>`).join('')}<button data-a="demo" data-m="play" aria-pressed="${m==='play'}"><svg viewBox="0 0 24 24" width="30" height="30" aria-hidden="true"><path d="M6 3v18l15-9z" fill="currentColor"/></svg>Play</button></div>`
 :`${x.yt&&navigator.onLine?`<iframe class="vid" src="https://www.youtube-nocookie.com/embed/${esc(x.yt)}?autoplay=1&mute=1&loop=1&playlist=${esc(x.yt)}&playsinline=1&rel=0" title="${esc(x.name)} video" allow="autoplay; encrypted-media; picture-in-picture" allowfullscreen referrerpolicy="strict-origin-when-cross-origin"></iframe>`:'<p class="m">The video needs a connection.</p>'}<div class="duo"><figure>${pic(0,esc(x.name)+', start')}<figcaption>Start</figcaption></figure><figure>${pic(1,esc(x.name)+', end')}<figcaption>End</figcaption></figure></div>`}
 <div class="plate"><h3>Muscles worked</h3>${body(x)}<p><i class="sw main"></i><b>Main:</b> ${esc(cap(x.main))}</p>${x.also.length?`<p><i class="sw also"></i><b>Also working:</b> ${esc(cap(x.also))}</p>`:''}</div>`};

// ---- sheets
function drawSheet(){const g=$('#dlg');if(!sheet){if(g.open)g.close();return}let t='',b='';const k=sheet;
 if(k.t==='how'){const x=exo(k.id);t=x.name;b=howCard(x)}
 if(k.t==='pick'){const cur=k.ex&&exo(k.ex),s=(k.q||'').toLowerCase(),list=Object.values(EX).filter(x=>can(x)&&x.id!==k.ex&&(s?(x.name+' '+x.group).toLowerCase().includes(s):!cur||x.group===cur.group));t=cur?'Swap '+cur.name:'Add a lift';
  b=`<div><label for="pq">Search all lifts</label><input id="pq" data-q value="${esc(k.q||'')}" autocomplete="off"></div>${k.mode==='swap'?`<div class="row"><button class="g" data-a="keep" data-v="" aria-pressed="${!k.keep}" style="${k.keep?'':'background:var(--solid);color:var(--on)'}">Just today</button><button class="g" data-a="keep" data-v="1" aria-pressed="${!!k.keep}" style="${k.keep?'background:var(--solid);color:var(--on)':''}">From now on</button></div>`:''}<div id="plist">${plist(list)}</div>`}
 if(k.t==='edit'){const z=all('sessions')[k.s]?.entries[k.i]?.sets[k.j];if(!z){sheet=null;return drawSheet()}t=`${exo(all('sessions')[k.s].entries[k.i].ex).name}, set ${k.j+1}`;b=`<div class="two"><div><label for="e-w">Weight</label><input id="e-w" inputmode="decimal" value="${z.w}"></div><div><label for="e-r">Good reps</label><input id="e-r" inputmode="numeric" value="${z.r}"></div></div><div><label for="e-m">Reps missed</label><input id="e-m" inputmode="numeric" value="${z.miss||0}"></div><div><label for="e-l">Reps left</label><select id="e-l">${[0,1,2,3,4,5].map(n=>`<option ${n===z.l?'selected':''} value="${n}">${n}${n===5?'+':''}</option>`).join('')}</select></div><button class="go" data-a="saveset">Save</button>${del('delset','','set')}`}
 if(k.t==='open'){const s=all('sessions')[k.id];if(!s){sheet=null;return drawSheet()}t=`${DAYS[s.day]}, ${nice(s.start)}`;b=restSum(s)+s.entries.map((e,i)=>e.sets.length?`<div><h3>${esc(exo(e.ex).name)}</h3>${e.sets.map((z,j)=>setRow(z,exo(e.ex).type,k.id,i,j)).join('')}</div>`:'').join('')+del('delsess','','sess')}
 if(k.t==='plan'){t=DAYS[k.d];b=plan(k.d).map((s,i)=>`<div class="ex">${thumb(s.ex)}<div style="flex:1"><h3>${esc(exo(s.ex).name)}</h3><small>${s.main?'Main lift, ':''}${s.lo}–${s.hi} reps</small><div class="row"><button class="txt" data-a="pswap" data-i="${i}">Swap</button>${i?`<button class="txt" data-a="pup" data-i="${i}">Move up</button>`:''}<button class="txt" data-a="${armed==='p'+i?'pdel':'arm'}" data-key="p${i}" data-i="${i}">${armed==='p'+i?'Tap again to remove':'Remove'}</button></div></div></div>`).join('')+`<button data-a="padd">Add a lift</button>${all('plan')[pkey(k.d)]?del('preset','','reset').replace('Tap again to delete','Tap again to reset').replace('>Delete<','>Reset to the original plan<'):''}`}
 if(k.t==='review'){const s=all('sessions')[k.id];t='Next weights';b=`<p>Based on today's reps and how many you had left. Change anything you like.</p>`+k.list.map((r,i)=>`<div style="border-top:1px solid var(--line);padding-top:12px"><h3>${r.dir>0?'↑ Add weight':r.dir<0?'↓ Drop back':'= Repeat'}: ${esc(exo(r.ex).name)}</h3><p class="m">${esc(setLine(s.entries[r.i]))}. ${esc(r.why)}</p><div class="step" style="margin-top:8px"><button data-a="rb" data-i="${i}" data-n="-1" aria-label="Less">−</button><input id="rv-${i}" data-r="${i}" inputmode="decimal" aria-label="Next weight for ${esc(exo(r.ex).name)}, ${unit(exo(r.ex).type)}" value="${fmt(r.w)}"><button data-a="rb" data-i="${i}" data-n="1" aria-label="More">+</button></div></div>`).join('')+`<button class="go" data-a="approve">Approve these weights</button>`}
 if(k.t==='finish'){const s=active(),n=s?s.entries.filter(e=>!fin(e)).length:0,c=s?s.entries.reduce((x,e)=>x+e.sets.length,0):0;t='Finish workout?';b=c?`<p>${n?`${n} ${n>1?'lifts aren’t':'lift isn’t'} finished. That's fine, your ${c} sets are saved.`:`All done. ${c} sets logged.`}</p><button class="go" data-a="fin">Finish and see next weights</button>${del('cancel','','discard').replace('>Delete<','>Discard this workout<').replace('Tap again to delete','Tap again to discard')}`:`<p>Nothing is logged yet.</p><button class="go" data-a="cancel">Discard this workout</button>`;b+='<button data-a="close" style="width:100%">Keep lifting</button>'}
 if(k.t==='station'){const s=active(),c=s?.entries[k.i];if(!c){sheet=null;return drawSheet()}const me=exo(c.ex),n=esc(me.name),later=s.entries.map((o,j)=>({o,j,bad:clash(o.ex,c.ex)})).filter(z=>z.j!==k.i&&!fin(z.o)).sort((p,q)=>p.bad-q.bad||p.j-q.j),today=s.entries.map(o=>o.ex),alt=Object.values(EX).filter(x=>can(x)&&x.group===me.group&&!today.includes(x.id)).sort((p,q)=>(p.type===me.type)-(q.type===me.type)).slice(0,4);t=place()==='home'?'Instead of '+me.name.toLowerCase():me.name+' is taken';
  const line=(id,sub,btn)=>`<div class="ex"><img data-p="${esc(id)}" data-k="1" alt="" width="76" height="60" style="object-fit:cover;border-radius:6px"><div style="flex:1"><h3>${esc(exo(id).name)}</h3><small>${sub}</small></div>${btn}</div>`;
  b=(later.length?`<div><h3>Do another lift first</h3><p class="m">${n} moves to right after it.</p>${later.map(z=>line(z.o.ex,`${KIND[exo(z.o.ex).type]}. ${z.bad?'Tires the same muscles':'Best pick, keeps you fresh'}`,`<button data-a="move" data-i="${z.j}">Do now</button>`)).join('')}</div>`:'')
  +`<div><h3>Or replace it today</h3><p class="m">${place()==='home'?'Same muscles, with your home equipment.':'Same muscles, different station.'}${c.sets.length?` Your ${c.sets.length} finished ${c.sets.length>1?'sets stay':'set stays'} logged.`:''}</p>${alt.map(x=>line(x.id,`${KIND[x.type]}, ${wlabel(target(x.id).w,x.type).toLowerCase()}`,`<button data-a="pick" data-id="${x.id}">Replace</button>`)).join('')}</div><button data-a="allswaps" style="width:100%">See more replacements</button>`}
 if(k.t==='cday'){const C=sched(),w=C.by[k.k],p=C.plan[k.k],o=C.off.has(k.k),past=k.k<C.t;t=nice(pday(k.k),{weekday:'long',month:'short',day:'numeric'});
  b=w?w.map(s=>`<button class="set" data-a="open" data-id="${s.id}"><b>${DAYS[s.day]}</b><span class="m">${s.entries.reduce((n,e)=>n+e.sets.length,0)} sets, open</span></button>`).join(''):past?`<p>${C.miss.includes(k.k)?'A workout was due and none was logged. It moved to the next open day.':'No workout.'}</p>`:p?`<h3>${DAYS[p]}</h3><ul style="margin:8px 0;padding-left:20px">${plan(p).map(x=>`<li>${esc(exo(x.ex).name)}</li>`).join('')}</ul>${k.k===C.t?'<button class="go" data-a="calgo">Go to today’s workout</button>':''}`:`<p>${o?'You said you can’t train this day.':'Rest day. You can still train if you want, and the plan will adjust.'}</p>`;
  if(!past&&!w)b+=`<button style="width:100%" data-a="block" data-k="${k.k}">${o?'I can train this day':'I can’t train this day'}</button>`}
 if(k.t==='lock'){const s=active(),f=s?firstOpen(s):-1;if(f<0){sheet=null;return drawSheet()}const o=s.entries[f],on=esc(exo(o.ex).name),left=o.spec.sets-o.sets.length;t=exo(s.entries[k.i].ex).name+' is locked';b=`<p>Finish ${on} first. ${left} ${left>1?'sets':'set'} to go.</p><button class="go" data-a="ei" data-i="${f}">Back to ${on}</button><button data-a="move" data-i="${k.i}" style="width:100%">${place()==='home'?'Do this one first':on+' is taken, do this one now'}</button><button data-a="station" data-i="${f}" style="width:100%">${place()==='home'?'See all options':on+' is taken, see all options'}</button><button data-a="skip" data-i="${f}" style="width:100%">End ${on} here and move on</button>`}
 g.innerHTML=`<div class="top"><h2>${esc(t)}</h2><button data-a="close">Close</button></div><div class="in">${b}</div>`;if(!g.open)g.showModal()}
const plist=l=>l.map(x=>`<div class="ex">${`<img data-p="${esc(x.id)}" data-k="1" alt="" width="76" height="60" style="object-fit:cover;border-radius:6px">`}<div style="flex:1"><h3>${esc(x.name)}</h3><small>${esc(x.group)}</small></div><button data-a="pick" data-id="${x.id}">Choose</button></div>`).join('')||'<p class="m">No lifts match. Try a muscle, like “chest”.</p>';
const show=o=>{sheet=o;armed=null;drawSheet();$('#dlg').scrollTop=0};

// A workout opened with nothing logged follows the place you're training now.
function follow(){const s=active();if(!s||!ready()||(s.place||'gym')===place()||s.entries.some(e=>e.sets.length))return;edS(s.id,x=>{x.place=place();x.entries=plan(s.day).map(z=>entry(z,s.phase))});S.ei=0}
function render(){follow();const s=active();if(!s&&ready())S.lifting=false;const L=S.lifting&&s;document.body.classList.toggle('lift',!!L);
 $('#app').innerHTML=L?lift(s):S.lifting?'<div class="wrap sec"><p>Loading your workout…</p></div>':{train,calendar,progress,food,more}[S.tab]();
 $('#nav').innerHTML=[['train','Train'],['calendar','Calendar'],['progress','Progress'],['food','Food'],['more','Setup']].map(([k,l])=>`<button data-a="tab" data-t="${k}" class="${S.tab===k?'on':''}" ${S.tab===k?'aria-current="page"':''}>${l}</button>`).join('');
 if(!L&&S.tab==='progress'){drawW();draw('cl',liftPts(S.lift))}ui();rest()}
addEventListener('resize',()=>{if(S.tab==='progress'&&!S.lifting){drawW();draw('cl',liftPts(S.lift))}});

// ---- rest timer and screen
// R: {from: when the last set was logged, end, plan, added, kind, name, took once the next set starts}
let R=ls.get('rest',null),rung=true;if(typeof R!=='object')R=null;
const saveR=()=>ls.set('rest',R);
function rest(){const e=$('#rest');if(!R||R.took!=null||!S.lifting||Date.now()-R.from>36e5){e.hidden=true;return}const l=Math.ceil((R.end-Date.now())/1000);
 if(e.hidden||!e.firstChild){e.innerHTML='<div class="wrap row"><div class="t"></div><div class="g m" style="color:#fff"></div><button data-a="rest" data-n="30">+30 s</button><button data-a="rest" data-n="0">Start set</button></div>';e.hidden=false}
 e.className=l<=0?'up':'';e.querySelector('.t').textContent=l<=0?'+'+mmss(-l):mmss(l);e.querySelector('.g').textContent=(l<=0?'Over. ':'')+(R.kind==='lift'?'Next: '+R.name:l<=0?'Go lift':R.kind==='warm'?'Warm-up rest':'Rest')+(R.added?`, ${R.added} s added`:'');
 if(l<=0&&!rung){rung=true;beep()}}
setInterval(rest,250);
function beep(n=3){try{for(let i=0;i<n;i++){const o=ac.createOscillator(),g=ac.createGain(),t=ac.currentTime+i*.3;o.frequency.value=880;g.gain.setValueAtTime(.4,t);g.gain.exponentialRampToValueAtTime(.001,t+.22);o.connect(g).connect(ac.destination);o.start(t);o.stop(t+.23)}}catch{}}
async function stay(){try{ac??=new(window.AudioContext||window.webkitAudioContext)();ac.resume()}catch{}if(wl&&!wl.released)return;try{wl=await navigator.wakeLock.request('screen');awake=true}catch{awake=false}}
let shownDay=dkey();
document.addEventListener('visibilitychange',()=>{if(!document.hidden){flush();if(shownDay!==dkey()){shownDay=dkey();if(!sheet)refresh()}if(S.lifting)stay();if(S.foodDay>dkey())S.foodDay=dkey()}});addEventListener('online',flush);addEventListener('platform',()=>{if(!sheet)refresh()});

// ---- actions
const clone=o=>JSON.parse(JSON.stringify(o));
const edS=(id,fn)=>{const s=clone(all('sessions')[id]);fn(s);put('sessions/'+id,s);return s};
const entry=(slot,phase)=>{const x=exo(slot.ex),t=target(slot.ex);return{ex:slot.ex,main:!!slot.main,spec:specOf(slot,phase),w:phase==='deload'?deloadW(t.w,x.type):t.w,why:t.why,sets:[]}};
const setMain=o=>put('settings/main',{...set(),...o});
function review(id){const s=all('sessions')[id],list=[];s.entries.forEach((e,i)=>{if(!e.sets.length||list.some(r=>r.ex===e.ex))return;const t=target(e.ex),r=suggest(e.sets,e.spec,exo(e.ex).type,s.phase,t.w!=null,t.w);if(r)list.push({ex:e.ex,i,...r})});if(!list.length){edS(id,x=>{x.status='done'});return render()}show({t:'review',id,list})}
const slots=(d,fn)=>{const l=clone(plan(d));fn(l);put('plan/'+pkey(d),{slots:l})};
const addFood=(name,kcal,p)=>{const k=S.foodDay,it=clone(all('food')[k]?.items||[]);it.push({name,kcal,p,at:Date.now()});put('food/'+k,{items:it})};
const A={
 tab(d){S.tab=d.t;armed=null;scrollTo(0,0)},home(){S.lifting=false;S.tab='train'},resume(){S.lifting=true;stay()},
 start(d){if(!ready()||active())return;const P=prog(),id='s'+Date.now();put('sessions/'+id,{day:d.d,week:P.wk,phase:P.phase,start:Date.now(),status:'active',pre:0,place:place(),entries:plan(d.d).map(s=>entry(s,P.phase))});S.lifting=true;S.ei=0;S.day=null;stay();scrollTo(0,0)},
 ei(d){if(locked(active(),+d.i)){show({t:'lock',i:+d.i});return 1}S.ei=+d.i;sheet=null;drawSheet();scrollTo(0,0)},
 bump(d){const s=active(),w=d.k==='w',o=num(S.f[d.k])??0,v=w?step5(o,+d.n):Math.max(d.k==='r'?1:0,o+ +d.n);S.f[d.k]=fmt(v);$('#in-'+d.k).value=fmt(v);if(w)$('#load').innerHTML=load(exo(s.entries[S.ei].ex),v);else $('#did').textContent=didLine();ui();return 1},
 log(d){const s=active(),w=num(S.f.w),g=Math.round(num(S.f.r)??0),miss=Math.max(0,Math.round(num(S.f.m)??0)),r=g-miss,now=Date.now();if(w==null||w<0||g<1){$('#in-'+(w==null||w<0?'w':'r')).focus();return 1}if(r<0){$('#in-m').focus();return 1}if(S.f.l==null){$('#lerr').textContent='Tap how many reps you had left first.';return 1}
  const i=S.ei,z={w,r,miss,l:S.f.l,t:now};if(R&&R.sid===s.id){const est=R.took==null,took=est?Math.round((now-R.from)/1000):R.took;if(took<=3600)z.rest={plan:R.plan,added:R.added,took,kind:R.ei!==i?'lift':R.kind==='warm'?'warm':'set',...(est?{est:true}:{})}}
  const n=edS(s.id,x=>{x.entries[S.ei].sets.push(z)});stay();const c=set(),e=n.entries[S.ei],nx=n.entries.findIndex(o=>!fin(o)),btw=fin(e)&&nx>=0,plan=btw?c.restLift:e.main?c.restMain:c.restAcc;
  R=nx<0?null:{sid:s.id,ei:S.ei,from:now,end:now+plan*1000,plan,added:0,kind:btw?'lift':'set',name:btw?exo(n.entries[nx].ex).name:''};rung=false;saveR();
  if(btw){S.ei=nx;scrollTo(0,0)}else if(nx<0&&e.sets.length===e.spec.sets){render();show({t:'finish'});return 1}},
 left(d){S.f.l=+d.l;document.querySelectorAll('.chips button').forEach(b=>b.setAttribute('aria-pressed',b.dataset.l===d.l));$('#lerr').textContent='';ui();return 1},
 warm(){const s=active(),i=S.ei,now=Date.now(),e=s.entries[i],l=warmSets(e),k=(e.warm||0)+1;let gap=null;if(R&&R.sid===s.id&&R.ei!==i){const est=R.took==null,took=est?Math.round((now-R.from)/1000):R.took;if(took<=3600)gap={plan:R.plan,added:R.added,took,kind:'lift',...(est?{est:true}:{})}}
  edS(s.id,x=>{x.entries[i].warm=k>=l.length?'done':k;if(gap)x.entries[i].gap=gap});stay();const plan=set().restWarm;R={sid:s.id,ei:i,from:now,end:now+plan*1000,plan,added:0,kind:'warm',name:''};rung=false;saveR();scrollTo(0,0)},
 pre(d){edS(active().id,x=>{x.pre=d.v});stay();scrollTo(0,0)},
 nowarm(){edS(active().id,x=>{x.entries[S.ei].warm='done'});scrollTo(0,0)},
 rest(d){if(!R)return 1;if(+d.n){R.end=Math.max(R.end,Date.now())+d.n*1000;R.added+=+d.n;rung=false}else R.took=Math.round((Date.now()-R.from)/1000);saveR();rest();return 1},
 station(d){const i=d.i!=null?+d.i:S.ei;show({t:'station',mode:'swap',i,ex:active().entries[i].ex});S.ei=i;return 1},
 allswaps(){show({t:'pick',mode:'swap',ex:sheet.ex});return 1},
 // Pull a later lift up to the front of the unfinished ones. The waiting lift follows it.
 move(d){const s=active(),j=+d.i,f=firstOpen(s),nm=exo(s.entries[j].ex).name;edS(s.id,x=>{x.entries.forEach(o=>delete o.open);const[e]=x.entries.splice(j,1);x.entries.splice(Math.min(f,j),0,e)});S.ei=Math.min(f,j);if(R&&R.took==null){R.kind='lift';R.name=nm;R.ei=-1;saveR()}sheet=null;drawSheet();scrollTo(0,0)},
 skip(d){const n=edS(active().id,x=>{x.entries[d.i].skip=true});S.ei=Math.max(0,firstOpen(n));sheet=null;drawSheet();scrollTo(0,0)},
 demo(d){pose(d.m);return 1},
 how(d){show({t:'how',id:d.id});return 1},close(){sheet=null;drawSheet()},
 swap(){show({t:'pick',mode:'swap',ex:active().entries[S.ei].ex});return 1},add(){show({t:'pick',mode:'add'});return 1},
 keep(d){sheet.keep=d.v;drawSheet();return 1},
 pick(d){const k=sheet;if(k.mode==='swap'||k.mode==='add'){const s=active(),old=s.entries[S.ei];const sl={ex:d.id,main:k.mode==='swap'&&old.main,lo:8,hi:12};
   edS(s.id,x=>{const e=entry(sl,s.phase);if(k.mode==='swap'){e.spec=old.spec;if(old.sets.length){x.entries[S.ei].spec.sets=old.sets.length;x.entries.splice(S.ei+1,0,{...e,spec:{...old.spec,sets:Math.max(1,old.spec.sets-old.sets.length)}});S.ei++}else x.entries[S.ei]={...e,...(old.open?{open:true}:{})}}else{x.entries.push({...e,open:true});S.ei=x.entries.length-1}});
   if(k.keep&&plan(s.day).some(z=>z.ex===old.ex))slots(s.day,l=>{l.find(z=>z.ex===old.ex).ex=d.id});sheet=null;drawSheet();return}
  slots(k.d,l=>{if(k.mode==='pswap')l[k.i].ex=d.id;else l.push({ex:d.id,lo:8,hi:12,main:false})});show({t:'plan',d:k.d})},
 edit(d){show({t:'edit',s:d.s,i:+d.i,j:+d.j});return 1},
 saveset(){const w=num($('#e-w').value),r=Math.round(num($('#e-r').value)??0),miss=Math.max(0,Math.round(num($('#e-m').value)??0));if(w==null||w<0||r<0||r+miss<1)return 1;const k=sheet;edS(k.s,x=>{Object.assign(x.entries[k.i].sets[k.j],{w,r,miss,l:+$('#e-l').value})});sheet=null;drawSheet()},
 delset(){const k=sheet;edS(k.s,x=>{x.entries[k.i].sets.splice(k.j,1)});sheet=null;armed=null;drawSheet()},
 arm(d){armed=d.key;if(sheet){drawSheet();return 1}},
 finish(){show({t:'finish'});return 1},cancel(){put('sessions/'+active().id,null);S.lifting=false;R=null;saveR();sheet=null;armed=null;drawSheet()},
 fin(){const id=active().id;edS(id,x=>{x.status='review';x.end=Date.now()});S.lifting=false;S.tab='train';R=null;ls.set('rest',null);try{wl?.release()}catch{}sheet=null;render();review(id)},
 review(d){review(d.id)},rb(d){const r=sheet.list[d.i];r.w=step5(r.w,+d.n);$('#rv-'+d.i).value=fmt(r.w);return 1},
 approve(){const k=sheet;k.list.forEach(r=>put('targets/'+r.ex,{w:r.w,why:r.why,from:k.id,at:Date.now()}));edS(k.id,x=>{x.status='done'});sheet=null;drawSheet()},
 open(d){show({t:'open',id:d.id});return 1},delsess(){put('sessions/'+sheet.id,null);sheet=null;armed=null;drawSheet()},more(){S.more=(S.more||12)+20},
 pickLift(d){S.lift=d.id;render();$('#liftsel').scrollIntoView({block:'start'});return 1},
 kcal(d){setMain({kcal:+d.n,kcalAt:Date.now()})},
 place(d){setMain({place:d.p})},
 async push(){const m=await APP.push();render();const e=$('#pmsg');if(e)e.textContent=m||'Reminders are on. A test notification should arrive within a few minutes.'},
 syncnow(){APP.sync();return 1},disc(){APP.disconnect();armed=null},
 async conn(){const e=$('#cmsg'),g=$('#gr').value,t=$('#gt').value;e.textContent='Connecting…';const m=await APP.connect(g,t);if(m&&!APP.synced){e.textContent=m;return}S.f.gr='';render()},
 cok(){const c=APP.coach;c.changes.filter(okChange).forEach(x=>put(x.path,x.path==='settings/main'?{...set(),...x.data,...(x.data.kcal?{kcalAt:Date.now()}:{})}:x.path.startsWith('targets/')?{w:x.data.w,why:String(x.data.why||'Set by Claude').slice(0,200),at:Date.now()}:{slots:x.data.slots.map(s=>({ex:s.ex,lo:s.lo,hi:s.hi,main:!!s.main}))}));APP.coachDone()},
 cno(){APP.coachDone()},
 cmon(d){S.cal=Math.min(2,(S.cal||0)+ +d.n)},cday(d){show({t:'cday',k:d.k});return 1},calgo(){sheet=null;drawSheet();S.tab='train';S.day=null;scrollTo(0,0)},
 block(d){const o=new Set(set().blocked||[]);o.has(d.k)?o.delete(d.k):o.add(d.k);setMain({blocked:[...o].filter(k=>k>=addDay(dkey(),-60)).sort()});sheet=null;drawSheet()},
 weigh(){const old=all('weighins')[dkey()],raw=String(S.f.bf??'').trim(),f=raw?num(raw):old?.fat??null,v=String(S.f.bw??'').trim()?num(S.f.bw):raw?old?.lb:null,bad=m=>{$('#werr').textContent=m;return 1};
  if(!v||v<60||v>600)return bad('Enter your weight in pounds.');if(raw&&(!f||f<3||f>60))return bad('Body fat should be a percent, like 14.');put('weighins/'+dkey(),{lb:v,...(f?{fat:f}:{}),at:Date.now()});S.f.bw=S.f.bf=''},
 fday(d){const x=pday(S.foodDay);x.setDate(x.getDate()+ +d.n);S.foodDay=dkey(x);armed=null},
 again(d){addFood(d.n,+d.k,+d.p)},delfood(d){const it=clone(all('food')[S.foodDay].items);it.splice(d.j,1);put('food/'+S.foodDay,{items:it});armed=null},
 plan(d){show({t:'plan',d:d.d});return 1},pswap(d){show({t:'pick',mode:'pswap',d:sheet.d,i:+d.i,ex:plan(sheet.d)[d.i].ex});return 1},padd(){show({t:'pick',mode:'padd',d:sheet.d});return 1},
 pup(d){slots(sheet.d,l=>{l.splice(d.i-1,0,l.splice(d.i,1)[0])});drawSheet()},pdel(d){if(plan(sheet.d).length>1)slots(sheet.d,l=>{l.splice(d.i,1)});armed=null;drawSheet()},preset(){put('plan/'+pkey(sheet.d),null);armed=null;drawSheet()},
 week(d){setMain({blockStart:Date.now(),offset:d.w-1})},
 async backup(){const o=Object.fromEntries(COLS.map(c=>[c,all(c)])),msg=t=>{const e=$('#bmsg');if(e)e.textContent=t};try{const dl=await window.claude?.use?.('downloads');if(!dl)return msg('Downloads aren’t available here.');await dl.save({filename:`lifting-log-${dkey()}.json`,data:JSON.stringify(o,null,1)});msg('Backup saved.')}catch{msg('The backup wasn’t saved.')}}
};
document.addEventListener('click',e=>{const b=e.target.closest('[data-a]');if(!b||b.disabled)return;const n=b.dataset.a;if(['backup','push','conn'].includes(n)){A[n](b.dataset);return}if(!ready()&&!['tab','how','demo','close','home'].includes(n))return;if(!A[n](b.dataset))render()});
document.addEventListener('input',e=>{const t=e.target;if(t.dataset.f){S.f[t.dataset.f]=t.value;ui();if(t.dataset.f==='w'){const s=active();if(s)$('#load').innerHTML=load(exo(s.entries[S.ei].ex),num(t.value)??0)}if(t.dataset.f==='r'||t.dataset.f==='m')$('#did').textContent=didLine()}
 if(t.dataset.r!=null){const v=num(t.value);if(v!=null&&v>=0)sheet.list[t.dataset.r].w=v}
 if('q'in t.dataset){sheet.q=t.value;const s=t.value.toLowerCase(),c=sheet.ex&&exo(sheet.ex);$('#plist').innerHTML=plist(Object.values(EX).filter(x=>can(x)&&x.id!==sheet.ex&&(s?(x.name+' '+x.group).toLowerCase().includes(s):!c||x.group===c.group)))}});
document.addEventListener('change',e=>{const t=e.target,c=t.dataset.c;if(!c)return;if(!ready())return;if(c==='day')S.day=t.value;if(c==='lift')S.lift=t.value;if(c==='week')A.week({w:+t.value});if(c==='remind'){const R=[...(set().remind||[12,19])];R[+t.dataset.i]=t.value===''?null:+t.value;setMain({remind:R});return}if(c==='set'){const v=num(t.value);if(['kcal','protein','goal','milestone'].includes(t.dataset.k))setMain({[t.dataset.k]:v||null,...(t.dataset.k==='kcal'?{kcalAt:Date.now()}:{})});else if(v>0)setMain({[t.dataset.k]:v});return}t.blur();render()});
document.addEventListener('submit',e=>{e.preventDefault();if(!ready())return;const n=(S.f.fn||'').trim(),p=num(S.f.fp)??0,k=num(S.f.fk);if(!n||k==null||k<0||p<0){$('#ferr').textContent='Add a name and its calories.';return}addFood(n,Math.round(k),Math.round(p));S.f.fn=S.f.fk=S.f.fp='';document.activeElement?.blur();render()});
$('#dlg').addEventListener('close',()=>{if($('#dlg').open)return;sheet=null;armed=null});$('#dlg').addEventListener('click',e=>{if(e.target===$('#dlg'))$('#dlg').close()});
fetch('anatomy.json').then(r=>r.json()).then(a=>{ANAT=a}).catch(()=>{});
fetch('exercises.json').then(r=>r.json()).then(l=>{EX=Object.fromEntries(l.map(x=>[x.id,x]));render()}).catch(()=>{late=true;banner()}).finally(connect);
}
