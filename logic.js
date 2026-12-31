// Program and progression rules. Pure functions: no page or storage access.
const DAYS={A:'Lower: squat',B:'Upper: press',C:'Lower: deadlift',D:'Upper: pull'};
const m=(ex,lo,hi)=>({ex,lo,hi,main:true}),a=(ex,lo,hi)=>({ex,lo,hi,main:false}),x=(ex,lo,hi)=>({ex,lo,hi,main:false,plus:1});
const PLAN={
 gym:{
 A:[m('squat',6,10),a('rdl',8,10),a('legext',10,15),a('lyingcurl',10,15),a('calfstand',10,15),a('cablecrunch',10,15)],
 B:[m('bench',6,10),a('inclinedb',8,12),a('cablerow',8,12),a('dbpress',8,12),a('lateral',12,20),a('pushdown',10,15),a('hammer',10,15)],
 C:[m('deadlift',6,8),a('legpress',8,12),a('splitsquat',8,12),a('lyingcurl',10,15),a('calfseat',10,15),a('legraise',8,15)],
 D:[m('pullup',6,10),a('dbrow',8,12),a('pulldown',8,12),a('chestpress',8,12),a('cablelateral',12,20),a('facepull',12,20),a('dbcurl',10,15),a('overheadtri',10,15),a('cablecrunch',10,15)]},
 // Home: rack with barbell, bench, pull-up and dip station, dumbbells. Built from the first two workouts: at most 6 lifts,
 // the weak or tiring lift first, extra sets (plus) for back, side delts and hamstrings, and wide rep ranges for light
 // dumbbells, where the next pair is a big jump.
 home:{
 A:[m('squat',6,10),x('dbrdl',8,12),x('calfdb',10,15),a('legraise',6,12)],
 B:[m('bench',6,10),x('bbrow',8,12),a('inclinedb',8,12),x('lateral',15,25),a('dbtri',10,20),a('hammer',10,20)],
 C:[m('deadlift',6,10),x('hipthrust',8,15),a('splitsquat',8,15),a('calfdb',10,15),a('revcrunch',10,20)],
 D:[m('pullup',3,8),x('dbrow',8,12),a('dbpress',10,20),a('lateralseat',15,25),a('dbcurl',10,20),a('revcrunch',10,20)]}};
// Loosen up before lifting: moving stretches, one round. [name, how many]
const MOVES={legswing:['Leg swings','10 each leg'],lunge3:['Lunge and reach','5 each side'],bridge:['Glute bridge','10'],airsquat:['Bodyweight squat','10'],cat:['Cat stretch','8'],groiner:['Hip openers','5 each side'],armcircle:['Arm circles','10 each way'],chestopen:['Chest openers','10'],reach:['Overhead reaches','10'],scappull:['Shoulder-blade pulls','5']};
const PRE={A:['legswing','lunge3','bridge','airsquat'],B:['armcircle','chestopen','reach'],C:['cat','groiner','legswing','bridge'],D:['armcircle','reach','scappull']};
// Extras outside the lifting. Pelvic floor: 10 squeezes, 3 sets a day; holds go from 3 to 5 seconds after 14 days of doing it.
const PF_REPS=10,PF_SETS=3,CARDIO=2,pfHold=days=>days>=14?5:3;
const HOME_NO=['trapbar','gluteham','backext','declinecrunch'];
const usable=(x,place)=>place!=='home'||['bb','db','bw'].includes(x.type)&&!HOME_NO.includes(x.id);
// Known starting weights live in the private log, not here.
const START={};
const PH={
 ramp:{name:'Ramp back',main:3,acc:2,ml:3,al:2},
 build:{name:'Build',main:4,acc:3,ml:2,al:2},
 heavy:{name:'Push hard',main:4,acc:3,ml:2,al:1},
 deload:{name:'Deload',main:2,acc:2,ml:4,al:4}};
const phaseOf=w=>w<=3?'ramp':w<=8?'build':w<=12?'heavy':'deload';
function specOf(slot,phase){const p=PH[phase];
 return{sets:slot.main?p.main:p.acc+(slot.plus&&phase!=='deload'?1:0),lo:slot.lo,hi:slot.hi,left:slot.main?p.ml:p.al}}
const round5=x=>Math.round(x/5)*5;
// One step to the next multiple of 5, so an odd typed weight lands back on real plates and dumbbells.
const step5=(w,n)=>Math.max(0,n>0?Math.floor(w/5)*5+5*n:Math.ceil(w/5)*5+5*n);
// Warm-ups load without the 2.5s: the bar plus 5, 10 or bigger plates on each side.
const warmW=w=>Math.max(45,45+Math.round((w-45)/10)*10);
// Warm-up sets before a lift. Only lifts that need them: the main lift, building up to its weight, or a heavier lift
// whose muscles haven't worked yet today (fresh). A warm-up is never heavier than 80% of the working weight.
const HEAVY={bb:65,db:25,machine:50,cable:40};
function warmups(w,type,main,fresh){
 if(type==='bw')return[];
 if(w==null)return main?[{w:type==='bb'?45:null,r:10}]:[];
 const db=p=>Math.max(5,round5(w*p)),st=main?(type==='bb'?[[45,w>=90?10:5],[warmW(w*.5),5],[warmW(w*.75),3]]:[[db(.5),8],[db(.75),4]]):fresh&&w>=(HEAVY[type]||50)?[[type==='bb'?warmW(w*.6):db(.6),6]]:[],seen=new Set;
 return st.filter(([x])=>x<=w*.8&&!seen.has(x)&&seen.add(x)).map(([x,r])=>({w:x,r}))}
const deloadW=(w,type)=>w==null?null:type==='bb'?Math.max(45,round5(w*.8)):round5(w*.8);
// The weight used for most sets; a tie goes to the lighter one.
function modeW(sets){const c={};sets.forEach(s=>c[s.w]=(c[s.w]||0)+1);return +Object.keys(c).sort((x,y)=>c[y]-c[x]||x-y)[0]}
// Reps you could have done (reps + reps left), averaged over the sets at one weight.
const canDo=sets=>{const w=modeW(sets),z=sets.filter(s=>s.w===w);return{w,rm:z.reduce((t,s)=>t+s.r+Math.min(s.l,5),0)/z.length}};
// What to remember for next time: e is an estimated one-rep max, rm is plain reps for bodyweight.
const memo=sets=>{const{w,rm}=canDo(sets);return w>0?{e:Math.round(w*(1+rm/30)*10)/10}:{rm:Math.round(rm*10)/10}};
const repsAt=(t,w)=>w>0&&t.e?30*(t.e/w-1):t.rm!=null&&!w?t.rm:null;
// The rep goal for the first set: what you can do at this weight minus the reps to leave.
function aim(t,w,spec,type){const n=repsAt(t||{},w);return n==null?(type==='bw'?spec.lo:Math.round((spec.lo+spec.hi)/2)):Math.max(spec.lo,Math.min(spec.hi,Math.round(n-spec.left)))}
// The next set's goal follows the last one: fewer reps if it left too few, more if it left plenty.
const nextAim=(l,spec)=>Math.max(1,Math.min(spec.hi,l.r+(l.miss?0:Math.max(-3,Math.min(2,l.l-spec.left)))));
function suggest(sets,spec,type,phase,known,cur){
 if(!sets.length)return null;
 if(phase==='deload')return cur==null?null:{w:cur,dir:0,why:'Deload week. Back to your normal weight next time.'};
 const find=!known,w=find?sets[sets.length-1].w:modeW(sets),at=find?sets.slice(-1):sets.filter(s=>s.w===w);
 const reps=at.map(s=>s.r),left=Math.min(...at.map(s=>s.l)),lowR=Math.min(...reps),miss=at.reduce((x,s)=>x+(s.miss||0),0),avg=reps.reduce((x,y)=>x+y,0)/reps.length;
 const floor=type==='bb'?45:0,down=Math.max(floor,Math.min(step5(w,-1),round5(w*.92)));
 if(!miss&&lowR>=spec.hi&&left>=spec.left&&(find||sets.length>=spec.sets)){
  const j=left>=spec.left+2&&w>=50?10:5,nw=step5(w,j/5);
  // 10 to 15 lb is a 50% jump. Stay and add reps until the next weight is good for about 8.
  if(type!=='bw'&&left<4&&spec.hi<30&&repsAt(memo(at),nw)<Math.min(spec.lo,8)){const hi=Math.min(30,spec.hi+5);return{w,dir:0,hi,why:`Going to ${nw} is a big jump, so build up to ${hi} reps here first.`}}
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
// Cardio days: rest days only, never two in a row, at most `per` in any 7 days. Easy when a leg day comes next.
// plan: upcoming workouts {day:letter}. trained: days with a workout. did: days with cardio logged.
function cardioDays(today,plan,trained,did,off,days,per=CARDIO){const on=new Set(did),lift=new Set(trained),out={};
 for(let i=0;i<days;i++){const k=addDay(today,i),easy='AC'.includes(plan[addDay(k,1)]||'-');if(on.has(k)){out[k]={easy};continue}if(plan[k]||lift.has(k)||off.has(k)||on.has(addDay(k,-1)))continue;let c=0;for(let j=1;j<7;j++)if(on.has(addDay(k,-j)))c++;if(c<per){on.add(k);out[k]={easy}}}return out}
// Calories to eat back for moderate cardio.
const cardioKcal=min=>Math.round((min||0)*6.5/50)*50;
// True when a lift's strength (oldest first) has dropped two workouts in a row by more than 2% each time.
const slipping=y=>{const n=y.length;return n>=3&&y[n-1]<y[n-2]*.98&&y[n-2]<y[n-3]*.98};
if(typeof module!=='undefined')module.exports={cardioDays,cardioKcal,slipping,PF_REPS,PF_SETS,CARDIO,pfHold,memo,aim,nextAim,repsAt,MOVES,PRE,suggest,plates,specOf,weekOf,nextDay,isDue,DAYS,phaseOf,deloadW,trend,PLAN,START,macros,adjust,weeksTo,fatCheck,usable,addDay,upcoming,missed,step5,warmW,warmups};
