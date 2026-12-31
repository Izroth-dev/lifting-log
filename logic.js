// Program and progression rules. Pure functions: no page or storage access.
const DAYS={A:'Lower: squat',B:'Upper: press',C:'Lower: deadlift',D:'Upper: pull'};
const m=(ex,lo,hi)=>({ex,lo,hi,main:true}),a=(ex,lo,hi)=>({ex,lo,hi,main:false});
const PLAN={
 gym:{
 A:[m('squat',6,10),a('rdl',8,10),a('legext',10,15),a('lyingcurl',10,15),a('calfstand',10,15),a('cablecrunch',10,15)],
 B:[m('bench',6,10),a('inclinedb',8,12),a('cablerow',8,12),a('dbpress',8,12),a('lateral',12,20),a('pushdown',10,15),a('hammer',10,15)],
 C:[m('deadlift',6,8),a('legpress',8,12),a('splitsquat',8,12),a('lyingcurl',10,15),a('calfseat',10,15),a('legraise',8,15)],
 D:[m('pullup',6,10),a('dbrow',8,12),a('pulldown',8,12),a('chestpress',8,12),a('cablelateral',12,20),a('facepull',12,20),a('dbcurl',10,15),a('overheadtri',10,15),a('cablecrunch',10,15)]},
 home:{ // rack with barbell, bench, pull-up and dip station, dumbbells
 A:[m('squat',6,10),a('rdl',8,10),a('splitsquat',8,12),a('calfdb',10,15),a('legraise',8,15)],
 B:[m('bench',6,10),a('inclinedb',8,12),a('bbrow',8,12),a('dbpress',8,12),a('lateral',12,20),a('dipstri',6,12),a('hammer',10,15)],
 C:[m('deadlift',6,8),a('gobletsquat',10,15),a('revlunge',8,12),a('calfdb',10,15),a('revcrunch',10,20)],
 D:[m('pullup',6,10),a('dbrow',8,12),a('dbbench',8,12),a('lateralseat',12,20),a('reardb',12,20),a('dbcurl',10,15),a('dbtri',10,15),a('revcrunch',10,20)]}};
// Loosen up before lifting: moving stretches, one round. [name, how many]
const MOVES={legswing:['Leg swings','10 each leg'],lunge3:['Lunge and reach','5 each side'],bridge:['Glute bridge','10'],airsquat:['Bodyweight squat','10'],cat:['Cat stretch','8'],armcircle:['Arm circles','10 each way'],chestopen:['Chest openers','10'],reach:['Overhead reaches','10'],scappull:['Shoulder-blade pulls','5']};
const PRE={A:['legswing','lunge3','bridge','airsquat'],B:['armcircle','chestopen','reach'],C:['cat','legswing','bridge'],D:['armcircle','reach','scappull']};
// After lifting: held stretches, 2 holds of 30 seconds, on each side where there are sides. [name, has sides]
const HOLDS={hipflex:['Hip flexor',1],quad:['Quads',1],calf:['Calves',1],ham:['Hamstrings',1],glute:['Glutes',1],chest:['Chest',0],tri:['Triceps',1],delt:['Shoulders',1],lat:['Lats',1],upback:['Upper back',0],biceps:['Biceps',0]};
const POST={A:['hipflex','quad','calf'],B:['chest','tri','delt'],C:['ham','glute','hipflex'],D:['lat','upback','biceps']};
const HOLD=30,SWITCH=5;
const holds=d=>POST[d].flatMap(id=>[1,2].flatMap(n=>(HOLDS[id][1]?['Left side','Right side']:['']).map(side=>({id,n,side}))));
const holdMin=d=>Math.round(holds(d).length*(HOLD+SWITCH)/60);
const HOME_NO=['trapbar','gluteham','backext','declinecrunch'];
const usable=(x,place)=>place!=='home'||['bb','db','bw'].includes(x.type)&&!HOME_NO.includes(x.id);
// Known starting weights live in the private log, not here.
const START={};
const PH={
 ramp:{name:'Ramp back',main:3,acc:2,ml:3,al:3},
 build:{name:'Build',main:4,acc:3,ml:2,al:2},
 heavy:{name:'Push hard',main:4,acc:3,ml:2,al:1},
 deload:{name:'Deload',main:2,acc:2,ml:4,al:4}};
const phaseOf=w=>w<=3?'ramp':w<=8?'build':w<=12?'heavy':'deload';
function specOf(slot,phase){const p=PH[phase];
 return{sets:slot.main?p.main:p.acc,lo:slot.lo,hi:slot.hi,left:slot.main?p.ml:p.al}}
const round5=x=>Math.round(x/5)*5;
// One step to the next multiple of 5, so an odd typed weight lands back on real plates and dumbbells.
const step5=(w,n)=>Math.max(0,n>0?Math.floor(w/5)*5+5*n:Math.ceil(w/5)*5+5*n);
// Warm-ups load without the 2.5s: the bar plus 5, 10 or bigger plates on each side.
const warmW=w=>Math.max(45,45+Math.round((w-45)/10)*10);
// Warm-up sets before a lift: up to three for a main lift, one light set for the rest. w null means "pick something light".
function warmups(w,type,main){
 if(type==='bw')return[{w:0,r:main?3:5}];
 if(w==null)return[{w:type==='bb'?45:null,r:10}];
 if(type==='bb'){const st=main?[[45,10],[warmW(w*.5),5],[warmW(w*.75),3]]:[[warmW(w*.6),8]],seen=new Set;const o=st.filter(([x])=>x<w&&!seen.has(x)&&seen.add(x)).map(([x,r])=>({w:x,r}));return o.length?o:[{w:45,r:5}]}
 const o=(main?[[.5,8],[.75,4]]:[[.6,8]]).map(([p,r])=>({w:Math.max(5,round5(w*p)),r})).filter((x,i,l)=>x.w<w&&(!i||x.w>l[0].w));return o}
const deloadW=(w,type)=>w==null?null:type==='bb'?Math.max(45,round5(w*.8)):round5(w*.8);
// The weight used for most sets; a tie goes to the lighter one.
function modeW(sets){const c={};sets.forEach(s=>c[s.w]=(c[s.w]||0)+1);return +Object.keys(c).sort((x,y)=>c[y]-c[x]||x-y)[0]}
function suggest(sets,spec,type,phase,known,cur){
 if(!sets.length)return null;
 if(phase==='deload')return cur==null?null:{w:cur,dir:0,why:'Deload week. Back to your normal weight next time.'};
 const find=!known,w=find?sets[sets.length-1].w:modeW(sets),at=find?sets.slice(-1):sets.filter(s=>s.w===w);
 const reps=at.map(s=>s.r),left=Math.min(...at.map(s=>s.l)),lowR=Math.min(...reps),miss=at.reduce((x,s)=>x+(s.miss||0),0),avg=reps.reduce((x,y)=>x+y,0)/reps.length;
 const floor=type==='bb'?45:0,down=Math.max(floor,Math.min(step5(w,-1),round5(w*.92)));
 if(!miss&&lowR>=spec.hi&&left>=spec.left&&(find||sets.length>=spec.sets)){
  const j=left>=spec.left+2&&w>=50?10:5;
  return{w:step5(w,j/5),dir:1,why:`Every set reached ${spec.hi} reps with ${left}${left>=5?'+':''} left.`}}
 if((avg<spec.lo||(left===0&&spec.left>=2&&avg<spec.hi))&&w>floor)
  return{w:down,dir:-1,why:avg<spec.lo?`Reps came in under ${spec.lo}. Drop a little and rebuild.`:'You hit your limit, and the plan wants reps in the tank.'};
 if(sets.length<spec.sets&&!find)return{w,dir:0,why:`${sets.length} of ${spec.sets} sets done. Finish them all first.`};
 if(miss)return{w,dir:0,why:`You missed ${miss} ${miss>1?'reps':'rep'}. Repeat this weight and get them all.`};
 if(left<spec.left)return{w,dir:0,why:`Aim to stop with ${spec.left} left before adding weight.`};
 return{w,dir:0,why:`Work up to ${spec.hi} reps on every set, then add weight.`}}
function plates(w,bar){let r=(w-bar)/2;const out=[];if(r<0)return null;for(const p of[45,35,25,10,5,2.5])while(r>=p-1e-9){out.push(p);r-=p}return{out,rest:Math.round(r*200)/100}}
const e1rm=s=>s.w*(1+(s.r+Math.min(s.l,5))/30);
function weekOf(done,offset){return Math.min(13,offset+Math.floor(done/4)+1)}
const nextDay=d=>d?'ABCD'['ABCD'.indexOf(d)+1]||'A':'A';
function trend(pts){ // lb per week, least squares over the last 28 days
 if(pts.length<4)return null;const end=pts[pts.length-1].x,p=pts.filter(q=>q.x>=end-28*864e5);if(p.length<4||end-p[0].x<10*864e5)return null;
 const n=p.length,mx=p.reduce((s,q)=>s+q.x,0)/n,my=p.reduce((s,q)=>s+q.y,0)/n;let t=0,b=0;p.forEach(q=>{t+=(q.x-mx)*(q.y-my);b+=(q.x-mx)**2});return t/b*7*864e5}
// Daily targets for a lean gain. Maintenance is a rough 15 calories per lb, plus a 10% surplus.
// With body fat known, maintenance comes from lean mass (Katch-McArdle, lifting about 4 days a week).
function macros(b,o={},fat){const keep=!b?null:fat?(370+21.6*b*(1-fat/100)/2.2046)*1.5:b*15;return{kcal:o.kcal||(b?Math.round(keep*1.1/50)*50:null),p:o.protein||(b?Math.round(b*.9/5)*5:null)}}
// Weeks until the 7-day average reaches a goal at the current rate, or null if it isn't heading there.
function weeksTo(goal,now,rate){const d=goal-now;return rate==null||Math.abs(rate)<.1||d*rate<=0?null:Math.ceil(d/rate)}
// Body fat check over the last 8 weeks: averages of the first and last 7 days. pts: {x,lb,fat}.
function fatCheck(pts){const D=864e5,p=pts.filter(q=>q.fat);if(p.length<4)return null;const end=p[p.length-1].x,w=p.filter(q=>q.x>end-56*D);if(end-w[0].x<14*D)return null;
 const av=(l,f)=>l.reduce((s,q)=>s+f(q),0)/l.length,A=w.filter(q=>q.x<w[0].x+7*D),B=w.filter(q=>q.x>end-7*D),lb=q=>q.lb,fm=q=>q.lb*q.fat/100,gain=av(B,lb)-av(A,lb),fat=av(B,fm)-av(A,fm);
 return{now:av(B,q=>q.fat),gain,fat,fast:gain>=3&&fat/gain>.6}}
// Weekly gain wanted is 0.25 to 0.5% of bodyweight. Returns the calorie change to offer.
function adjust(rate,b){if(rate==null||!b)return null;const lo=b*.0025,hi=b*.005;return{lo,hi,by:rate<lo*.9?150:rate>hi*1.2?-150:0}}
// ---- Adaptive schedule. Days are 'YYYY-MM-DD' strings. At most 4 workouts in any 7 days,
// never 3 days in a row. Nothing is fixed in advance: a missed day simply stays due, so the rest slides.
const addDay=(k,n)=>{const[y,m,d]=k.split('-').map(Number),t=new Date(Date.UTC(y,m-1,d+n));return t.toISOString().slice(0,10)};
const isDue=(k,on,off)=>{if(off.has(k)||on.has(addDay(k,-1))&&on.has(addDay(k,-2)))return false;let c=0;for(let i=1;i<7;i++)if(on.has(addDay(k,-i)))c++;return c<4};
// Upcoming workouts from today. trained: days already trained. next: letter of the next workout.
function upcoming(today,trained,off,next,days){const on=new Set(trained),out={};let L=next;for(let i=0;i<days;i++){const k=addDay(today,i);if(on.has(k)||!isDue(k,on,off))continue;on.add(k);out[k]=L;L=nextDay(L)}return out}
// Past days that were due and had no workout.
function missed(start,today,trained,off){const on=new Set(trained),out=[];if(!start)return out;for(let k=start,i=0;k<today&&i<400;k=addDay(k,1),i++)if(!on.has(k)&&isDue(k,on,off))out.push(k);return out}
if(typeof module!=='undefined')module.exports={MOVES,PRE,HOLDS,POST,HOLD,SWITCH,holds,holdMin,suggest,plates,specOf,weekOf,nextDay,isDue,DAYS,phaseOf,deloadW,trend,PLAN,START,macros,adjust,weeksTo,fatCheck,usable,addDay,upcoming,missed,step5,warmW,warmups};
