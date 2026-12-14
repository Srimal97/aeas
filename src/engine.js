// AEAS rules engine: DOM-free. All times are Asia/Colombo wall-clock stored as UTC epoch ms.
const MIN=6e4,HR=36e5,DAY=864e5;
const pad=n=>String(n).padStart(2,'0');
const MON=['Jan','Feb','Mar','Apr','May','Jun','Jul','Aug','Sep','Oct','Nov','Dec'];
const WD=['Sun','Mon','Tue','Wed','Thu','Fri','Sat'];
const dayMs=s=>Date.UTC(+s.slice(0,4),+s.slice(5,7)-1,+s.slice(8,10));
const dstr=ms=>new Date(Math.floor(ms/DAY)*DAY).toISOString().slice(0,10);
const tm=ms=>ms==null?'—':(d=>pad(d.getUTCHours())+':'+pad(d.getUTCMinutes()))(new Date(ms));
const dd=ms=>(d=>d.getUTCDate()+' '+MON[d.getUTCMonth()])(new Date(ms));
const wdd=ms=>(d=>WD[d.getUTCDay()]+' '+d.getUTCDate()+' '+MON[d.getUTCMonth()])(new Date(ms));
const dt=ms=>ms==null?'—':dd(ms)+' '+tm(ms);
const dds=s=>dd(dayMs(s));
const dur=m=>{if(m==null)return'—';m=Math.round(m);const n=m<0;m=Math.abs(m);const h=Math.floor(m/60),r=m%60;return(n?'−':'')+(h?h+'h'+(r?' ':''):'')+(r||!h?r+'m':'')};
const atNear=(ref,min)=>{const b=Math.floor(ref/DAY)*DAY+min*MIN;return[b-DAY,b,b+DAY].reduce((a,c)=>Math.abs(c-ref)<Math.abs(a-ref)?c:a)};

const CFG_DEF=[
 ['punch.dedupe_minutes',2,'BR-05','De-duplication window (minutes)'],
 ['match.before_start_minutes',120,'BR-06','Matching window before shift start (minutes)'],
 ['match.after_end_minutes',360,'BR-06','Matching window after shift end (minutes)'],
 ['infer.shift_tolerance_minutes',120,'BR-03','Shift inference tolerance (minutes)'],
 ['pair.min_work_minutes',240,'BR-08','Minimum gap for a checkout without direction (minutes)'],
 ['device.conflict_tolerance_minutes',5,'BR-10','Late punch differing from a human value by more than this raises a conflict'],
 ['exception.grace_minutes',60,'EX-01/03/09','Grace window after shift end (minutes)'],
 ['exception.extra_time_minutes',30,'EX-04','Unapproved extra time threshold (minutes)'],
 ['exception.short_shift_minutes',240,'EX-06','Short shift threshold (minutes)'],
 ['exception.max_duration_hours',16,'EX-07','Excessive duration threshold (hours)'],
 ['worker.auto_accept_left_at_end',true,'BR-12','Auto-accept a worker reply of 1 (no supervisor action)'],
 ['escalation.reminder_hours',4,'BR-21','Supervisor reminder after (hours)'],
 ['escalation.manager_hours',12,'BR-21','Escalate to manager and HR after (hours)'],
 ['autoclose.after_hours',24,'BR-20','Auto-close after shift end (hours)'],
 ['autoclose.ex03_use_approved_end',true,'BR-20','EX-03 closes at approved OT end'],
 ['ot.supervisor_max_hours',4,'BR-18','Supervisor can approve OT up to (hours)'],
 ['ot.rounding_minutes',15,'BR-19','OT rounded down to blocks of (minutes)'],
 ['ot.unpaid_break_minutes',0,'BR-19','Unpaid break deducted from OT (minutes)'],
 ['ot.weekly_limit_hours',20,'FR-804','Weekly OT warning limit (hours)'],
 ['notify.quiet_start',23,'FR-604','Quiet hours start (hour)'],
 ['notify.quiet_end',5,'FR-604','Quiet hours end (hour)'],
 ['notify.retry_count',3,'FR-606','Message retries before channel fallback'],
 ['ingest.interval_minutes',5,'FR-301','Ingestion interval (minutes)'],
 ['ingest.silence_alert_minutes',60,'FR-304','Device silence alert (minutes)'],
 ['writeback.max_attempts',6,'FR-1003','Write-back attempts before failure'],
 ['auth.max_failed_logins',5,'FR-104','Failed logins before lock'],
 ['repeat_miss.threshold',3,'MSG-W05, R-03','Missed checkouts per month that count as repeat'],
 ['baseline.hr_minutes_per_correction',12,'Section 8.3','HR minutes per manual correction before go-live (baseline TBC)'],
];
const RANK={RULE:1,WORKER_CLAIM:2,DEVICE:3,SUPERVISOR:4,HR:5};
const ACTIVE=['OPEN','NOTIFIED','WORKER_RESPONDED','ESCALATED','REOPENED'];
const CLOSED=['RESOLVED','AUTO_CLOSED','WRITTEN_BACK','WRITE_BACK_FAILED'];
const TRANS={OPEN:['NOTIFIED','CANCELLED'],NOTIFIED:['WORKER_RESPONDED','RESOLVED','ESCALATED','AUTO_CLOSED','CANCELLED'],
 WORKER_RESPONDED:['RESOLVED','ESCALATED','AUTO_CLOSED','CANCELLED'],ESCALATED:['RESOLVED','AUTO_CLOSED','CANCELLED'],
 RESOLVED:['WRITTEN_BACK','WRITE_BACK_FAILED','REOPENED'],AUTO_CLOSED:['WRITTEN_BACK','WRITE_BACK_FAILED','REOPENED'],
 CANCELLED:[],WRITTEN_BACK:['REOPENED'],WRITE_BACK_FAILED:['WRITTEN_BACK','RESOLVED','REOPENED'],REOPENED:['NOTIFIED','RESOLVED','CANCELLED']};
const EXT={
 'EX-01':{n:'Missing checkout',p:1},'EX-02':{n:'Missing check-in',p:1},'EX-03':{n:'Open beyond OT',p:1},
 'EX-04':{n:'Unapproved extra time',p:1},'EX-05':{n:'Unrostered attendance',p:2},'EX-06':{n:'Short shift',p:2},
 'EX-07':{n:'Excessive duration',p:2},'EX-08':{n:'Unknown employee',p:2},'EX-09':{n:'Rostered, no punches',p:1},'EX-10':{n:'Conflict',p:1}};
const REASONS=['Left at shift end','Worked overtime (approved)','Early leave – permitted','Early leave – not permitted','Absent','Device fault','Exited by another gate','Data correction by HR','Other (note required)'];
const TPL={
 'MSG-W01':{to:'Worker',ch:'SMS / WhatsApp',en:'UltraTech Attendance: You have not checked out of your {shift_name} shift on {shift_date}. Reply 1 if you left at {shift_end}. Reply 2 and your leaving time if different (example: 2 1830).',
  si:'UltraTech පැමිණීම: ඔබ {shift_date} දින {shift_name} මුරයෙන් පිටවීම සටහන් කර නැත. ඔබ {shift_end} ට පිටව ගියේ නම් 1 ලෙස පිළිතුරු දෙන්න. වෙනත් වේලාවක නම් 2 සහ ඔබ පිටව ගිය වේලාව යවන්න (උදා: 2 1830).',
  ta:'UltraTech வருகை: {shift_date} அன்று உங்கள் {shift_name} ஷிப்டில் இருந்து வெளியேறியதை நீங்கள் பதிவு செய்யவில்லை. {shift_end} மணிக்கு வெளியேறினால் 1 என பதில் அனுப்பவும். வேறு நேரம் என்றால் 2 மற்றும் நேரத்தை அனுப்பவும் (உதாரணம்: 2 1830).'},
 'MSG-W02':{to:'Worker',ch:'SMS / WhatsApp',en:'Thank you. Your checkout for {shift_date} is recorded as {time}.',si:'ස්තූතියි. {shift_date} සඳහා ඔබගේ පිටවීමේ වේලාව {time} ලෙස සටහන් විය.',ta:'நன்றி. {shift_date} க்கான உங்கள் வெளியேறும் நேரம் {time} என பதிவு செய்யப்பட்டது.'},
 'MSG-W03':{to:'Worker',ch:'SMS / WhatsApp',en:'Thank you. Your leaving time {time} has been sent to your supervisor for approval.',si:'ස්තූතියි. ඔබගේ පිටවීමේ වේලාව {time} අනුමැතිය සඳහා ඔබගේ අධීක්ෂකට යවා ඇත.',ta:'நன்றி. உங்கள் வெளியேறும் நேரம் {time} ஒப்புதலுக்காக உங்கள் மேற்பார்வையாளருக்கு அனுப்பப்பட்டது.'},
 'MSG-W04':{to:'Worker',ch:'SMS / WhatsApp',en:'Sorry, we could not read your reply. Reply 1 if you left at {shift_end}, or 2 and your time (example: 2 1830).',si:'සමාවන්න, ඔබගේ පිළිතුර කියවිය නොහැක. {shift_end} ට පිටව ගියේ නම් 1, නැතහොත් 2 සහ වේලාව යවන්න (උදා: 2 1830).',ta:'மன்னிக்கவும், உங்கள் பதிலைப் படிக்க முடியவில்லை. {shift_end} மணிக்கு வெளியேறினால் 1, இல்லையெனில் 2 மற்றும் நேரத்தை அனுப்பவும் (உதாரணம்: 2 1830).'},
 'MSG-W05':{to:'Worker',ch:'SMS / WhatsApp',en:'Reminder: please always mark your attendance at the gate machine when you leave.',si:'මතක් කිරීම: පිටව යන විට සෑම විටම ගේට්ටුවේ යන්ත්‍රයේ ඔබගේ පැමිණීම සටහන් කරන්න.',ta:'நினைவூட்டல்: வெளியேறும் போது எப்போதும் வாயில் இயந்திரத்தில் உங்கள் வருகையைப் பதிவு செய்யவும்.'},
 'MSG-S01':{to:'Supervisor',ch:'Push / SMS / WhatsApp',en:'{count} workers on {shift_name} shift {shift_date} have not checked out. Resolve: {link}'},
 'MSG-S02':{to:'Supervisor',ch:'Push / SMS',en:'Reminder: {count} attendance items are waiting for you. Oldest: {age} hours. {link}'},
 'MSG-S03':{to:'Supervisor',ch:'Push / SMS',en:'OT request from {worker_name} for {shift_date}: left at {time}. Approve: {link}'},
 'MSG-S04':{to:'Supervisor',ch:'Push',en:'{count} attendance items on {shift_name} shift {shift_date} need your review. {link}'},
 'MSG-M01':{to:'Manager, HR',ch:'Email / push',en:'Escalation: {count} items for supervisor {supervisor_name} are unresolved for over {hours} hours. {link}'},
 'MSG-H01':{to:'HR',ch:'Email',en:'Cut-off for {period} is in {hours} hours. Open items: {count}. Write-back failures: {failed}. {link}'},
};

let S=null; // state
const IX={}; // indexes (not persisted)
const cfg=k=>S.cfg[k];
const emp=no=>IX.emp[no];
const user=id=>S.users.find(u=>u.id===id);
const team=id=>S.teams.find(t=>t.id===id);
const shiftDef=c=>S.shifts.find(s=>s.code===c);
const recId=(no,date,shift)=>no+'|'+date+'|'+(shift||'NONE');
function inst(date,code){const sd=shiftDef(code),b=dayMs(date),s=b+sd.start*MIN;let e=b+sd.end*MIN;if(e<=s)e+=DAY;return{s,e}}
function supOf(no){const e=emp(no);return e?team(e.team).sup:'U-DILANI'}
function reindex(){
 IX.emp={};for(const e of S.emps)IX.emp[e.no]=e;
 IX.p={};for(const p of S.punches){const k=S.empMap[p.emp]||p.emp;(IX.p[k]=IX.p[k]||[]).push(p)}
 IX.r={};for(const r of S.roster)(IX.r[r.emp]=IX.r[r.emp]||[]).push(r);
 IX.x={};for(const x of Object.values(S.exs))(IX.x[x.rec]=IX.x[x.rec]||[]).push(x);
 IX.rec={};for(const r of Object.values(S.recs))(IX.rec[r.emp]=IX.rec[r.emp]||[]).push(r);
 IX.p8=new Set(Object.values(S.exs).filter(x=>x.type==='EX-08').map(x=>x.punch));
}
function audit(actor,entity,eid,action,field,oldv,newv,reason,note){
 S.audit.push({id:++S.seq.a,at:S.now,actor:actor.id,atype:actor.type,ch:actor.ch||'web',entity,eid,action,field:field||'',old:oldv==null?'':String(oldv),nw:newv==null?'':String(newv),reason:reason||'',note:note||''});
}
const SYS={id:'job',type:'SYSTEM',ch:'job'};
const fmtV=v=>typeof v==='number'&&v>1e12?dt(v):v;

/* ---------- messaging ---------- */
function quiet(t){const h=new Date(t).getUTCHours(),a=cfg('notify.quiet_start'),b=cfg('notify.quiet_end');return a>b?(h>=a||h<b):(h>=a&&h<b)}
function fill(code,lang,v){const t=S.tpl[code];let s=(t[lang]||t.en);return s.replace(/\{(\w+)\}/g,(m,k)=>v[k]!=null?v[k]:m)}
function sendMsg(o){
 const t=S.tpl[o.tpl],lang=o.lang&&t[o.lang]?o.lang:'en';
 const m={id:++S.seq.m,dir:'OUT',ch:o.ch,tpl:o.tpl,lang,to:o.to,toName:o.toName,emp:o.emp||null,user:o.user||null,body:fill(o.tpl,lang,o.vars||{}),ex:o.ex||null,status:'QUEUED',attempts:0,at:S.now,sent:null,err:''};
 S.msgs.push(m);
 if(!(o.worker&&quiet(S.now)))deliver(m);
 return m;
}
function deliver(m){
 for(let i=0;i<cfg('notify.retry_count');i++){
  m.attempts++;
  if(S.gw[m.ch]!==false){m.status='DELIVERED';m.sent=S.now;m.pid=m.ch.slice(0,2)+'-'+(100000+m.id);return}
 }
 const alt={SMS:'WHATSAPP',WHATSAPP:'SMS'}[m.ch];
 if(alt&&S.gw[alt]!==false){m.err=m.ch+' failed after '+m.attempts+' tries; sent by '+alt;m.ch=alt;m.status='DELIVERED';m.sent=S.now;return}
 m.status='FAILED';m.err=m.ch+' gateway unavailable';
}
function releaseQueued(){if(quiet(S.now))return;for(const m of S.msgs)if(m.status==='QUEUED')deliver(m)}
function workerMsg(e,code,vars,ex){return sendMsg({tpl:code,ch:e.channel,lang:e.lang,to:e.mobile,toName:e.name,emp:e.no,vars,ex,worker:true})}
function userMsg(uid,code,vars,ch){const u=user(uid);return sendMsg({tpl:code,ch:ch||'PUSH',to:u.mobile||u.email,toName:u.name,user:uid,vars})}

/* ---------- OT ---------- */
const otFor=(no,date,shift)=>S.ots.find(o=>o.emp===no&&o.date===date&&o.shift===shift&&o.status==='APPROVED');
const otPending=(no,date,shift)=>S.ots.find(o=>o.emp===no&&o.date===date&&o.shift===shift&&o.status==='PENDING');
function createOT({no,date,shift,end,reason,origin,actor,autoApprove}){
 const i=inst(date,shift),h=(end-i.e)/HR,e=emp(no);
 const o={id:'OT-'+(++S.seq.o),emp:no,date,shift,start:i.e,end,reason:reason||'',origin,status:'PENDING',by:actor.id,at:S.now,level:h>cfg('ot.supervisor_max_hours')?'MANAGER':'SUPERVISOR',appr:null,apprAt:null,note:''};
 S.ots.push(o);audit(actor,'ot_request',o.id,'create','status','','PENDING','',`${dur(h*60)} to ${dt(end)}`);
 if(!e.otEligible){o.status='REJECTED';o.note='Worker is not OT-eligible (FR-803)';audit(SYS,'ot_request',o.id,'reject','status','PENDING','REJECTED','',o.note);return o}
 if(autoApprove)approveOT(o,actor);
 return o;
}
function approveOT(o,actor){
 if(o.status!=='PENDING')return false;
 if(o.level==='MANAGER'&&actor.role==='SUPERVISOR'){o.supOk=actor.id;o.note='Supervisor agreed; over '+cfg('ot.supervisor_max_hours')+' h needs manager approval (BR-18)';audit(actor,'ot_request',o.id,'endorse','level','SUPERVISOR','MANAGER');return false}
 o.status='APPROVED';o.appr=actor.id;o.apprAt=S.now;audit(actor,'ot_request',o.id,'approve','status','PENDING','APPROVED');
 afterOT(o);return true;
}
function rejectOT(o,actor,reason){if(o.status!=='PENDING')return;o.status='REJECTED';o.appr=actor.id;o.apprAt=S.now;audit(actor,'ot_request',o.id,'reject','status','PENDING','REJECTED',reason||'')}
function cancelOT(o,actor,reason){if(o.status==='PENDING'||o.status==='APPROVED'){const old=o.status;o.status='CANCELLED';audit(actor,'ot_request',o.id,'cancel','status',old,'CANCELLED',reason||'');afterOT(o)}}
function afterOT(o){processEmp(o.emp);const r=S.recs[recId(o.emp,o.date,o.shift)];if(r&&r.wb)queueWB(r)}
function weeklyOT(no,date){const b=dayMs(date);return S.ots.filter(o=>o.emp===no&&o.status==='APPROVED'&&Math.abs(dayMs(o.date)-b)<7*DAY&&dayMs(o.date)<=b).reduce((a,o)=>a+(o.end-o.start)/HR,0)}

/* ---------- attendance engine ---------- */
function setField(r,f,val,src,actor,reason,note){
 const old=r[f];if(old===val&&r[f+'Src']===src)return;
 r[f]=val;r[f+'Src']=val==null?null:src;r.ver++;
 audit(actor,'attendance_record',r.id,'set',f==='in'?'check_in_at':'check_out_at',old==null?'':dt(old),val==null?'':dt(val)+' ('+src+')',reason,note);
 compute(r);
}
function pair(i,ps){
 if(!ps.length)return{a:null,b:null};
 if(ps.every(p=>p.dir)){const a=ps.find(p=>p.dir==='IN')||null,outs=ps.filter(p=>p.dir==='OUT'&&(!a||p.t>a.t));return{a,b:outs.length?outs[outs.length-1]:null}}
 if(ps.length===1){const p=ps[0],end=i.oe||i.e;return Math.abs(p.t-i.s)<=Math.abs(p.t-end)?{a:p,b:null}:{a:null,b:p}}
 const a=ps[0],l=ps[ps.length-1];
 return{a,b:l.t-a.t>=cfg('pair.min_work_minutes')*MIN?l:null};
}
function processEmp(no){
 const now=S.now,P=(IX.p[no]||[]).filter(p=>p.recv<=now&&!p.ignored).sort((a,b)=>a.t-b.t||a.n-b.n);
 let last=null;for(const p of P){p.dup=!!(last&&p.t-last.t<cfg('punch.dedupe_minutes')*MIN);if(!p.dup)last=p}
 const bef=cfg('match.before_start_minutes')*MIN,aft=cfg('match.after_end_minutes')*MIN;
 const insts=(IX.r[no]||[]).filter(r=>!r.rest).map(r=>{const i=inst(r.date,r.shift),o=otFor(no,r.date,r.shift);return{key:recId(no,r.date,r.shift),date:r.date,shift:r.shift,...i,oe:o?o.end:null,ws:i.s-bef,we:Math.max(i.e,o?o.end:0)+aft,rost:true,ps:[]}});
 const kept=P.filter(p=>!p.dup),orphans=[];
 for(const p of kept){let best=null,bd=Infinity;for(const i of insts)if(p.t>=i.ws&&p.t<=i.we){const d=Math.min(Math.abs(p.t-i.s),Math.abs(p.t-(i.oe||i.e)));if(d<bd){bd=d;best=i}}best?best.ps.push(p):orphans.push(p)}
 const tol=cfg('infer.shift_tolerance_minutes')*MIN,inf=[];
 for(const p of orphans){
  let g=inf.find(i=>p.t>=i.ws&&p.t<=i.we);
  if(!g){
   let best=null,bd=Infinity;
   for(const off of[-1,0]){const date=dstr(p.t+off*DAY);for(const sd of S.shifts){const i=inst(date,sd.code),d=Math.abs(p.t-i.s);if(d<=tol&&d<bd&&!insts.some(x=>x.date===date&&x.shift===sd.code)){bd=d;best={date,shift:sd.code,...i}}}}
   if(best)g={...best,key:recId(no,best.date,best.shift),oe:(otFor(no,best.date,best.shift)||{}).end||null,ws:best.s-bef,we:best.e+aft,inf:true,ps:[]};
   else{const date=dstr(p.t);g={key:recId(no,date,null),date,shift:null,s:p.t,e:p.t,ws:p.t,we:p.t+cfg('exception.max_duration_hours')*HR,none:true,inf:true,ps:[]}}
   inf.push(g);
  }
  g.ps.push(p);
 }
 const live=new Set();
 for(const i of[...insts,...inf]){
  if(i.ws>now&&!i.ps.length)continue;
  live.add(i.key);
  let r=S.recs[i.key];
  if(!r){r=S.recs[i.key]={id:i.key,emp:no,date:i.date,shift:i.shift,in:null,inSrc:null,out:null,outSrc:null,devIn:null,devOut:null,ver:0,worked:null,ot:0,late:null,early:null,mark:null,punches:[],locked:false,wb:false,created:now};(IX.rec[no]=IX.rec[no]||[]).push(r);
   audit(SYS,'attendance_record',r.id,'create','','','',i.inf?'Inferred shift (BR-03)':'From roster')}
  r.void=false;r.rost=!!i.rost;r.inferred=!!i.inf&&!i.none;r.unrost=!!i.none;r.s=i.s;r.e=i.e;
  r.punches=i.ps.map(p=>p.n);for(const p of i.ps)p.rec=r.id;
  const{a,b}=pair(i,i.ps);
  dev(r,'in',a?a.t:null);dev(r,'out',b?b.t:null);
  compute(r);
 }
 for(const r of(IX.rec[no]||[]))if(!live.has(r.id)&&!r.void&&!r.in&&!r.out&&!r.locked){r.void=true}
 for(const p of P)if(p.dup){const k=kept.filter(x=>x.t<=p.t).pop();p.rec=k?k.rec:null}
}
function dev(r,f,val){
 const k=f==='in'?'devIn':'devOut';if(r[k]===val)return;r[k]=val;
 const src=r[f+'Src'];
 if(val==null){if(src==='DEVICE')setField(r,f,null,null,SYS,'Punch re-assigned');return}
 if(r.locked)return;
 if(!src||RANK[src]<=RANK.DEVICE){
  setField(r,f,val,'DEVICE',{id:'ingest',type:'SYSTEM',ch:'job'},src&&src!=='DEVICE'?'Device punch outranks '+src+' (BR-23)':'');
  if(r.wb)queueWB(r);
 }else if(Math.abs(r[f]-val)>cfg('device.conflict_tolerance_minutes')*MIN&&!exFor(r.id,'EX-10',true)){
  createEx(r,'EX-10',{note:`Late device ${f==='in'?'check-in':'checkout'} ${tm(val)} disagrees with ${src.toLowerCase()} value ${tm(r[f])}`,field:f,devVal:val});
 }
}
function compute(r){
 const o=r.shift?otFor(r.emp,r.date,r.shift):null,sd=r.shift&&shiftDef(r.shift);
 r.worked=r.in&&r.out?Math.max(0,(r.out-r.in)/MIN-(sd?sd.brk:0)):null;
 r.late=r.in&&sd?Math.max(0,(r.in-r.s)/MIN):null;
 r.early=r.out&&sd?Math.max(0,(r.e-r.out)/MIN):null;
 let ot=0;if(o&&r.out&&r.out>r.e){ot=Math.max(0,(Math.min(r.out,o.end)-r.e)/MIN-cfg('ot.unpaid_break_minutes'));const q=cfg('ot.rounding_minutes');ot=Math.floor(ot/q)*q}
 r.ot=ot;r.otRef=o?o.id:null;
}
function recStatus(r){
 if(r.locked)return'LOCKED';
 if((IX.x[r.id]||[]).some(x=>ACTIVE.includes(x.state)))return'EXCEPTION';
 if(r.mark==='ABSENT')return'ABSENT';if(r.mark==='OFF')return'OFF';
 if(r.in&&r.out)return'COMPLETE';return'OPEN';
}

/* ---------- exceptions ---------- */
function exFor(rid,type,activeOnly){let f=null;for(const x of(IX.x[rid]||[]))if(x.rec===rid&&x.type===type&&x.state!=='CANCELLED'&&(!activeOnly||ACTIVE.includes(x.state)))f=x;return f}
function transition(x,to,actor,reason){
 if(x.state===to)return;
 if(!TRANS[x.state].includes(to))throw new Error(`Invalid transition ${x.state} → ${to}`);
 audit(actor,'attendance_exception',x.id,'state','state',x.state,to,reason||'');
 x.state=to;x.hist.push([S.now,to,actor.id]);
 if(to==='CANCELLED'||to==='RESOLVED'||to==='AUTO_CLOSED')x.closed=x.closed||S.now;
}
function suggest(r,type){
 const o=r&&r.shift?otFor(r.emp,r.date,r.shift):null;
 return{'EX-01':r&&r.e,'EX-03':o?o.end:r&&r.e,'EX-02':r&&r.s,'EX-04':r&&r.e,'EX-06':r&&r.out,'EX-07':r&&r.out}[type]??null;
}
function createEx(r,type,x={}){
 const id='X-'+(1000+(++S.seq.x)),o=r&&r.shift?otFor(r.emp,r.date,r.shift):null;
 const base=type==='EX-01'?r.e:type==='EX-03'?(o?o.end:r.e):S.now;
 const hrOwned=type==='EX-08'||type==='EX-10';
 const ex={id,rec:r?r.id:null,emp:r?r.emp:x.emp,type,state:'OPEN',owner:hrOwned?'U-DILANI':supOf(r.emp),detected:S.now,base,
  sla:base+cfg('escalation.reminder_hours')*HR,esc:0,sugg:x.sugg??suggest(r,type),claim:null,claimType:null,resolved:null,by:null,reason:'',note:x.note||'',closed:null,punch:x.punch||null,field:x.field||null,devVal:x.devVal??null,hist:[[S.now,'OPEN','job']]};
 S.exs[id]=ex;(IX.x[ex.rec]=IX.x[ex.rec]||[]).push(ex);if(type==='EX-08')IX.p8.add(ex.punch);audit(SYS,'attendance_exception',id,'detect','type','',type,'',x.note||'');
 transition(ex,'NOTIFIED',SYS);
 if(r&&(type==='EX-01'||type==='EX-03')){const e=emp(r.emp),sd=shiftDef(r.shift);workerMsg(e,'MSG-W01',{shift_name:sd.name,shift_date:dds(r.date),shift_end:tm(ex.sugg)},id)}
 S.supQ.push(ex.id);
 return ex;
}
function flushSup(){
 const g={};for(const id of S.supQ){const x=S.exs[id];if(!x||!ACTIVE.includes(x.state))continue;const r=S.recs[x.rec];const k=x.owner+'|'+(r?r.date+'|'+r.shift:'-')+'|'+(x.type==='EX-01'||x.type==='EX-03'?'A':'B');(g[k]=g[k]||[]).push(x)}
 S.supQ=[];
 for(const[k,xs]of Object.entries(g)){const[owner,date,shift,kind]=k.split('|');const sd=shift&&shift!=='null'?shiftDef(shift):null;
  const v={count:xs.length,shift_name:sd?sd.name:'Unrostered',shift_date:date&&date!=='-'?dds(date):'',link:'aeas-six.vercel.app'};
  userMsg(owner,kind==='A'?'MSG-S01':'MSG-S04',v)}
}
function cancelEx(x,why){transition(x,'CANCELLED',SYS,why);x.by='SYSTEM';const o=x.rec&&claimOT(x);if(o&&o.status==='PENDING')cancelOT(o,SYS,'Exception cancelled')}
function claimOT(x){const r=S.recs[x.rec];if(!r)return null;return S.ots.filter(o=>o.emp===r.emp&&o.date===r.date&&o.shift===r.shift&&o.origin==='WORKER_CLAIM').pop()||null}
function detect(){
 const now=S.now,g=cfg('exception.grace_minutes')*MIN;
 for(const r of Object.values(S.recs)){
  if(r.void||r.locked||r.e<now-6*DAY)continue;
  const o=r.shift?otFor(r.emp,r.date,r.shift):null,anyP=r.punches.length>0;
  const c={
   'EX-01':!!(r.shift&&r.in&&!r.out&&!o&&now>=r.e+g),
   'EX-03':!!(r.shift&&r.in&&!r.out&&o&&now>=o.end+g),
   'EX-02':!!(r.shift&&!r.in&&r.out&&now>=Math.max(r.out,r.e)+g),
   'EX-04':!!(r.shift&&r.in&&r.out&&r.out>r.e+cfg('exception.extra_time_minutes')*MIN&&!(o&&r.out<=o.end+cfg('exception.extra_time_minutes')*MIN)),
   'EX-05':!!(r.unrost&&!r.mark&&now>=r.s+g),
   'EX-06':!!(r.shift&&r.in&&r.out&&r.worked<cfg('exception.short_shift_minutes')),
   'EX-07':!!(r.in&&r.out&&r.out-r.in>cfg('exception.max_duration_hours')*HR&&!(o&&r.out<=o.end+cfg('exception.extra_time_minutes')*MIN)),
   'EX-09':!!(r.rost&&!anyP&&!r.in&&!r.out&&!r.mark&&now>=r.e+g),
  };
  for(const[type,on]of Object.entries(c)){
   if(!S.types[type])continue;
   const x=exFor(r.id,type);
   if(on&&!x)createEx(r,type);
   else if(!on&&x&&ACTIVE.includes(x.state))cancelEx(x,type==='EX-01'||type==='EX-02'?'Missing punch arrived (BR-10)':'Condition no longer true (re-evaluated)');
  }
 }
 if(S.types['EX-08'])for(const p of S.punches){if(p.recv>now||IX.emp[p.emp]||S.empMap[p.emp]||p.ignored)continue;
  if(!IX.p8.has(p.n))createEx(null,'EX-08',{emp:p.emp,punch:p.n,note:`Punch from unknown ID ${p.emp} at ${p.dev}, ${dt(p.t)}`})}
 flushSup();
}
function escalate(){
 const now=S.now,rem={},esc={};
 for(const x of Object.values(S.exs)){
  if(!['NOTIFIED','WORKER_RESPONDED','ESCALATED'].includes(x.state))continue;
  const age=now-x.base;
  if(age>=cfg('escalation.reminder_hours')*HR&&x.esc<1){x.esc=1;(rem[x.owner]=rem[x.owner]||[]).push(x);audit(SYS,'attendance_exception',x.id,'remind','escalation_level',0,1)}
  if(age>=cfg('escalation.manager_hours')*HR&&x.esc<2){x.esc=2;if(x.state!=='ESCALATED')transition(x,'ESCALATED',SYS,'Unresolved for '+cfg('escalation.manager_hours')+' h (BR-21)');(esc[x.owner]=esc[x.owner]||[]).push(x)}
  if((x.type==='EX-01'||x.type==='EX-03')){const p=periodOf(S.recs[x.rec].date);if(age>=cfg('autoclose.after_hours')*HR||(p&&now>=p.cutoff))autoClose(x,age>=cfg('autoclose.after_hours')*HR?'Unresolved '+cfg('autoclose.after_hours')+' h after shift end (BR-20)':'Cut-off reached (BR-20)')}
 }
 for(const[o,xs]of Object.entries(rem)){const old=Math.max(...xs.map(x=>now-x.base));userMsg(o,'MSG-S02',{count:openFor(o).length,age:Math.floor(old/HR),link:'aeas-six.vercel.app'})}
 for(const[o,xs]of Object.entries(esc)){const v={count:xs.length,supervisor_name:user(o).name,hours:cfg('escalation.manager_hours'),link:'aeas-six.vercel.app'};userMsg('U-RUWAN','MSG-M01',v,'EMAIL');userMsg('U-DILANI','MSG-M01',v,'EMAIL')}
}
const openFor=uid=>Object.values(S.exs).filter(x=>x.owner===uid&&ACTIVE.includes(x.state));
function autoClose(x,why){
 const r=S.recs[x.rec],o=otFor(r.emp,r.date,r.shift);
 const t=x.type==='EX-03'&&o&&cfg('autoclose.ex03_use_approved_end')?o.end:r.e;
 const R={id:'BR-20',type:'RULE',ch:'job'};
 setField(r,'out',t,'RULE',R,'Auto-close',why);
 const c=claimOT(x);if(c&&c.status==='PENDING')cancelOT(c,R,'Auto-closed without approval');
 x.resolved=t;x.by='RULE:BR-20';x.reason='Auto-close';x.note=why;transition(x,'AUTO_CLOSED',R,why);r.auto=true;queueWB(r);
}

/* ---------- worker replies ---------- */
function parseReply(s){
 s=String(s).trim().toLowerCase().replace(/\s+/g,' ');
 if(s==='1')return{kind:'END'};
 const m=s.match(/^2\s*[,\-]?\s*(\d{1,2})(?:[:.]?(\d{2}))?\s*(am|pm)?$/);
 if(!m)return null;
 let h=+m[1],mi=m[2]?+m[2]:0;
 if(m[3]){if(h<1||h>12)return null;if(m[3]==='pm'&&h<12)h+=12;if(m[3]==='am'&&h===12)h=0}
 if(h>23||mi>59)return null;
 return{kind:'TIME',min:h*60+mi};
}
const normM=s=>String(s).replace(/\D/g,'');
function handleReply(from,text,chan){
 const e=S.emps.find(x=>normM(x.mobile)===normM(from));
 const m={id:++S.seq.m,dir:'IN',ch:chan||(e?e.channel:'SMS'),tpl:'',lang:'',to:'AEAS',toName:'',from,emp:e?e.no:null,body:text,ex:null,status:'RECEIVED',at:S.now,sent:S.now,err:''};
 S.msgs.push(m);
 const W={id:e?e.no:from,type:'WORKER_SMS',ch:m.ch};
 if(!e){m.err='Unknown number';audit(W,'message',m.id,'unmatched reply','','','', '', 'Logged for HR (BR-13)');sendMsg({tpl:'MSG-W04',ch:m.ch,to:from,toName:'Unknown',vars:{shift_end:'shift end'}});return{ok:false,why:'Unknown number. Help message sent; logged for HR.'}}
 const x=Object.values(S.exs).filter(x=>x.emp===e.no&&(x.type==='EX-01'||x.type==='EX-03')&&['NOTIFIED','WORKER_RESPONDED','ESCALATED','REOPENED'].includes(x.state)).sort((a,b)=>b.detected-a.detected)[0];
 if(!x){m.err='No open item';audit(W,'message',m.id,'unmatched reply','','','','','No open exception for worker');workerMsg(e,'MSG-W04',{shift_end:'shift end'});return{ok:false,why:'No open missing-checkout item for this worker. Help message sent.'}}
 m.ex=x.id;const r=S.recs[x.rec],p=parseReply(text);
 if(!p){m.err='Could not parse';workerMsg(e,'MSG-W04',{shift_end:tm(x.sugg)},x.id);audit(W,'message',m.id,'invalid reply','','','','',text);return{ok:false,why:'Reply not understood. Help message sent.'}}
 if(p.kind==='END'){
  x.claim=x.sugg;x.claimType='LEFT_AT_END';
  audit(W,'attendance_exception',x.id,'worker claim','worker_claim_time','',dt(x.claim));
  if(cfg('worker.auto_accept_left_at_end')){
   setField(r,'out',x.claim,'WORKER_CLAIM',W,'Left at shift end','Worker reply 1, auto-accepted (BR-12)');
   x.resolved=x.claim;x.by='WORKER';x.reason='Left at shift end';transition(x,'RESOLVED',W,'Worker reply 1 auto-accepted');
   workerMsg(e,'MSG-W02',{shift_date:dds(r.date),time:tm(x.claim)},x.id);queueWB(r);
   return{ok:true,why:'Checkout recorded at '+tm(x.claim)+'. Resolved without supervisor action.'};
  }
  if(x.state!=='WORKER_RESPONDED')transition(x,'WORKER_RESPONDED',W);workerMsg(e,'MSG-W03',{time:tm(x.claim)},x.id);return{ok:true,why:'Claim sent to supervisor.'};
 }
 const t=atNear(x.sugg,p.min);
 if(t<r.in||t>S.now){m.err='Time out of range (BR-14)';workerMsg(e,'MSG-W04',{shift_end:tm(x.sugg)},x.id);audit(W,'message',m.id,'rejected claim','','','','BR-14',`${dt(t)} is ${t<r.in?'before check-in':'after the reply time'}`);return{ok:false,why:`${dt(t)} is ${t<r.in?'before the check-in':'later than now'} (BR-14). Help message sent.`}}
 x.claim=t;x.claimType='OTHER_TIME';
 audit(W,'attendance_exception',x.id,'worker claim','worker_claim_time','',dt(t));
 if(x.state==='NOTIFIED'||x.state==='REOPENED')transition(x,x.state==='REOPENED'?'NOTIFIED':'WORKER_RESPONDED',W);
 if(x.state==='NOTIFIED')transition(x,'WORKER_RESPONDED',W);
 const endRef=x.type==='EX-03'?x.sugg:r.e;
 if(t>endRef){const old=claimOT(x);if(old&&old.status==='PENDING')cancelOT(old,W,'Replaced by new claim');createOT({no:e.no,date:r.date,shift:r.shift,end:t,reason:'Worker claim by '+m.ch,origin:'WORKER_CLAIM',actor:W});
  userMsg(x.owner,'MSG-S03',{worker_name:e.name,shift_date:dds(r.date),time:tm(t),link:'aeas-six.vercel.app'})}
 workerMsg(e,'MSG-W03',{time:tm(t)},x.id);
 return{ok:true,why:`Claim ${tm(t)} sent to supervisor${t>endRef?' with an OT request':''}.`};
}

/* ---------- resolution ---------- */
function canAct(actor,x){
 if(actor.role==='HR'||actor.role==='ADMIN')return true;
 if(actor.role==='MANAGER')return true;
 if(x.owner===actor.id)return true;
 const e=emp(x.emp);return!!(e&&team(e.team).sup===actor.id);
}
function resolveEx(id,a,actor){
 const x=S.exs[id];if(!x)throw new Error('Not found');
 if(!canAct(actor,x)){audit(actor,'attendance_exception',id,'denied','','','','','403 Forbidden: outside scope (FR-102)');throw new Error('403 Forbidden: this worker is not in your team')}
 if(!ACTIVE.includes(x.state)&&!(actor.role==='HR'))throw new Error('Already '+x.state.toLowerCase().replace('_',' '));
 const r=x.rec&&S.recs[x.rec];
 if(r&&r.locked)throw new Error('Pay period is locked. Use an adjustment.');
 const A={...actor,ch:actor.ch||'web'},src=actor.role==='HR'?'HR':'SUPERVISOR';
 if(a.time!=null&&x.sugg!=null&&a.time!==x.sugg&&!a.reason)throw new Error('Pick a reason: the time differs from the suggestion (BR-16)');
 if(a.reason==='Other (note required)'&&!a.note)throw new Error('Add a note for reason "Other"');
 let reason=a.reason||'';
 switch(x.type){
  case'EX-01':case'EX-03':{
   if(a.time==null)throw new Error('Enter the checkout time');
   if(r.in&&a.time<=r.in)throw new Error('Checkout must be after check-in '+dt(r.in));
   setField(r,'out',a.time,src,A,reason||'Left at shift end',a.note);
   const c=claimOT(x);const end=x.type==='EX-03'?x.sugg:r.e;
   if(c&&c.status==='PENDING'){if(a.time>end&&a.ot!=='reject'){c.end=a.time;approveOT(c,A)}else rejectOT(c,A,reason||'Left at shift end')}
   else if(a.ot==='approve'&&a.time>end)createOT({no:r.emp,date:r.date,shift:r.shift,end:a.time,reason:reason,origin:'SUPERVISOR',actor:A,autoApprove:true});
   reason=reason||(a.time>end?'Worked overtime (approved)':'Left at shift end');break}
  case'EX-02':if(a.time==null)throw new Error('Enter the check-in time');if(a.time>=r.out)throw new Error('Check-in must be before checkout');setField(r,'in',a.time,src,A,reason,a.note);break;
  case'EX-04':
   if(a.ot==='approve'){createOT({no:r.emp,date:r.date,shift:r.shift,end:r.out,reason:reason||'Worked overtime (approved)',origin:'SUPERVISOR',actor:A,autoApprove:true});reason=reason||'Worked overtime (approved)'}
   else{setField(r,'out',a.time??r.e,src,A,reason||'Left at shift end',a.note);reason=reason||'Left at shift end'}break;
  case'EX-06':if(a.time!=null&&a.time!==r.out)setField(r,'out',a.time,src,A,reason,a.note);else{r.mark='EARLY_LEAVE';reason=reason||'Early leave – permitted'}break;
  case'EX-07':if(a.time!=null&&a.time!==r.out)setField(r,'out',a.time,src,A,reason,a.note);break;
  case'EX-09':
   if(a.mark==='PRESENT'){if(a.inTime==null||a.time==null)throw new Error('Enter check-in and checkout');setField(r,'in',a.inTime,src,A,reason||'Device fault',a.note);setField(r,'out',a.time,src,A,reason||'Device fault',a.note);r.mark='PRESENT';reason=reason||'Device fault'}
   else{r.mark=a.mark||'ABSENT';audit(A,'attendance_record',r.id,'mark','status','',r.mark,reason);reason=reason||(r.mark==='ABSENT'?'Absent':'Rest day')}break;
  case'EX-05':
   if(a.shift){const ent={emp:r.emp,date:r.date,shift:a.shift,src:'MANUAL',rest:false};S.roster.push(ent);(IX.r[r.emp]=IX.r[r.emp]||[]).push(ent);audit(A,'roster_entry',r.emp+'|'+r.date,'create','shift_code','',a.shift,reason||'Assigned by supervisor');reason=reason||'Shift assigned'}
   else{r.mark='REJECTED';reason=reason||'Rejected'}break;
  case'EX-10':if(a.useDevice){setField(r,x.field,x.devVal,'HR',A,reason||'Data correction by HR',a.note)}reason=reason||(a.useDevice?'Device value accepted':'Human value kept');break;
  case'EX-08':
   if(a.mapTo){S.empMap[x.emp]=a.mapTo;audit(A,'employee_map',x.emp,'map','employee_no','',a.mapTo,reason);reindex();processEmp(a.mapTo);reason=reason||'Mapped to '+a.mapTo}
   else{for(const p of S.punches)if(p.emp===x.emp)p.ignored=true;audit(A,'raw_punch',x.emp,'ignore','','','',reason);reason=reason||'Ignored'}break;
 }
 x.resolved=a.time??null;x.by=actor.id;x.reason=reason;x.note=a.note||x.note;
 if(!ACTIVE.includes(x.state))transition(x,'REOPENED',A,'Override');
 transition(x,'RESOLVED',A,reason);
 if(r){r.resolvedBy=src;queueWB(r);processEmp(r.emp)}
 return x;
}
function bulkResolve(ids,actor){
 const done=[],fail=[];
 for(const id of ids){try{const x=S.exs[id];resolveEx(id,{time:x.sugg,reason:'Left at shift end',note:'Bulk resolve to shift end'},{...actor,ch:'app'});done.push(id)}catch(e){fail.push([id,e.message])}}
 return{done,fail};
}
function reopenEx(id,actor,reason){const x=S.exs[id];if(!reason)throw new Error('Reason required');const r=S.recs[x.rec];if(r&&r.locked)throw new Error('Period locked');transition(x,'REOPENED',actor,reason);x.closed=null;transition(x,'NOTIFIED',actor,'Back to queue');return x}
function reassignEx(id,to,actor,reason){const x=S.exs[id];if(!reason)throw new Error('Reason required');audit(actor,'attendance_exception',id,'reassign','owner_user_id',user(x.owner).name,user(to).name,reason);x.owner=to;return x}

/* ---------- write-back ---------- */
function payload(r){const x=(IX.x[r.id]||[]).filter(x=>CLOSED.includes(x.state)).pop();
 return{employee_id:r.emp,shift_date:r.date,shift_code:r.shift,check_in:r.in?dt(r.in):null,checkout:r.out?dt(r.out):null,worked_minutes:r.worked,ot_minutes:r.ot,ot_approval_ref:r.otRef,source:r.outSrc||r.inSrc,reason_code:x?x.reason:'',aeas_record_id:r.id,status:r.mark||undefined}}
function queueWB(r){
 r.wb=true;const p=payload(r);let j=S.wb[r.id];
 if(j&&JSON.stringify(j.payload)===JSON.stringify(p)&&j.status!=='FAILED')return;
 if(!j)j=S.wb[r.id]={id:'WB-'+(++S.seq.w),rec:r.id,created:S.now};
 Object.assign(j,{payload:p,status:'QUEUED',attempts:0,next:S.now,err:'',ref:j.ref||null});
}
function writeback(force){
 for(const j of Object.values(S.wb)){
  if(!(j.status==='QUEUED'||j.status==='RETRY'))continue;if(!force&&j.next>S.now)continue;
  j.attempts++;j.last=S.now;
  const xs=IX.x[j.rec]||[];
  if(S.hrisUp){j.status='ACCEPTED';j.ref=j.ref||'HRIS-'+(70000+ +j.id.slice(3));j.err='';
   for(const x of xs)if(x.state==='RESOLVED'||x.state==='AUTO_CLOSED'||x.state==='WRITE_BACK_FAILED')transition(x,'WRITTEN_BACK',{id:'writeback',type:'SYSTEM',ch:'job'},j.ref)}
  else{j.err='HRIS unreachable: connection timed out';
   if(j.attempts>=cfg('writeback.max_attempts')){j.status='FAILED';for(const x of xs)if(x.state==='RESOLVED'||x.state==='AUTO_CLOSED')transition(x,'WRITE_BACK_FAILED',{id:'writeback',type:'SYSTEM',ch:'job'},j.err)}
   else{j.status='RETRY';j.next=S.now+2**(j.attempts-1)*5*MIN}}
 }
}
function retryFailed(actor){let n=0;for(const j of Object.values(S.wb))if(j.status==='FAILED'){j.status='QUEUED';j.attempts=0;j.next=S.now;n++}audit(actor,'writeback_job','*','retry','','','',`${n} jobs`);return n}

/* ---------- pay periods ---------- */
const periodOf=date=>S.periods.find(p=>date>=p.start&&date<=p.end);
function readiness(pid){
 const p=S.periods.find(x=>x.id===pid),recs=Object.values(S.recs).filter(r=>!r.void&&r.date>=p.start&&r.date<=p.end&&r.s<=S.now);
 const ids=new Set(recs.map(r=>r.id)),xs=Object.values(S.exs).filter(x=>ids.has(x.rec));
 const open=xs.filter(x=>ACTIVE.includes(x.state));
 return{p,recs,complete:recs.filter(r=>['COMPLETE','LOCKED','ABSENT','OFF'].includes(recStatus(r))).length,open,
  autoClosable:open.filter(x=>x.type==='EX-01'||x.type==='EX-03'),blocking:open.filter(x=>x.type!=='EX-01'&&x.type!=='EX-03'),
  failed:Object.values(S.wb).filter(j=>ids.has(j.rec)&&j.status==='FAILED'),queued:Object.values(S.wb).filter(j=>ids.has(j.rec)&&(j.status==='QUEUED'||j.status==='RETRY'))}
}
function lockPeriod(pid,actor){
 const p=S.periods.find(x=>x.id===pid);if(p.status==='LOCKED')throw new Error('Already locked');
 p.status='LOCKING';audit(actor,'pay_period',pid,'lock start','status','OPEN','LOCKING');
 let R=readiness(pid);for(const x of R.autoClosable)autoClose(x,'Period lock by HR (BR-20, FR-904)');
 R=readiness(pid);
 if(R.blocking.length){p.status='OPEN';audit(actor,'pay_period',pid,'lock blocked','status','LOCKING','OPEN','',R.blocking.length+' items need HR');return{ok:false,blocking:R.blocking}}
 writeback(true);
 for(const r of R.recs)r.locked=true;
 p.status='LOCKED';p.lockedAt=S.now;p.lockedBy=actor.id;audit(actor,'pay_period',pid,'lock','status','LOCKING','LOCKED');
 return{ok:true,n:R.recs.length};
}
function adjust(rid,f,val,reason,note,actor){
 const r=S.recs[rid];if(!reason)throw new Error('Reason required (BR-22)');
 const p=periodOf(r.date),nx=S.periods[S.periods.indexOf(p)+1];
 const a={id:'ADJ-'+(S.adj.length+1),rec:rid,field:f,old:r[f],val,reason,note,by:actor.id,at:S.now,into:nx?nx.id:'next'};
 S.adj.push(a);audit(actor,'adjustment',a.id,'create',f,r[f]?dt(r[f]):'',dt(val),reason,'Carried into '+a.into);
 return a;
}

/* ---------- jobs ---------- */
function tick(){
 const now=S.now,dirty=new Set();
 for(const p of S.punches)if(p.recv>S.lastIngest&&p.recv<=now)dirty.add(S.empMap[p.emp]||p.emp);
 S.lastIngest=now;S.jobs.ingest=now;
 const sweep=Math.floor(now/(30*MIN))!==Math.floor((now-5*MIN)/(30*MIN));
 for(const no of(sweep?S.emps.map(e=>e.no):[...dirty]))if(IX.emp[no])processEmp(no);
 S.jobs.evaluate=now;
 detect();S.jobs.detect=now;
 releaseQueued();S.jobs.notify=now;
 escalate();S.jobs.escalate=now;
 writeback();S.jobs.writeback=now;
}
function runTo(target,onStep){
 while(S.now<target){
  S.now=Math.min(S.now+cfg('ingest.interval_minutes')*MIN,target);
  if(S.bots)bots();
  tick();if(onStep)onStep();
 }
}
// history actors: simulate realistic past behaviour before the demo starts
function bots(){
 const now=S.now,rnd=S.rng||Math.random,live=S.bots==='live';
 for(const x of Object.values(S.exs)){
  if(x.bot||!ACTIVE.includes(x.state))continue;
  if(live){x.bot=true;const r0=S.recs[x.rec];if(!r0||!(x.type==='EX-01'||x.type==='EX-03'))continue;let t0=x.detected;if(quiet(t0))t0=Math.floor((t0+DAY-cfg('notify.quiet_end')*HR)/DAY)*DAY+cfg('notify.quiet_end')*HR;const k0=rnd();
   if(k0<.5)S.botQ.push({t:t0+(8+rnd()*40)*MIN,f:'reply',x:x.id,v:'1'});else if(k0<.62){const c=r0.e+(30+Math.floor(rnd()*5)*15)*MIN;S.botQ.push({t:Math.max(c,t0)+(10+rnd()*30)*MIN,f:'reply',x:x.id,v:'2 '+tm(c).replace(':','')})}continue}
  if(x.detected>S.start-10*HR){x.bot=true;continue}
  x.bot=true;const r=S.recs[x.rec];if(!r)continue;
  let t=x.detected,k=rnd();
  if(quiet(t))t=Math.floor((t+DAY-cfg('notify.quiet_end')*HR)/DAY)*DAY+cfg('notify.quiet_end')*HR+DAY*0;
  if(x.type==='EX-01'||x.type==='EX-03'){
   if(k<.55)S.botQ.push({t:t+(10+rnd()*40)*MIN,f:'reply',x:x.id,v:'1'});
   else if(k<.7){const c=(r.e+(45+Math.floor(rnd()*6)*15)*MIN);S.botQ.push({t:t+(15+rnd()*30)*MIN,f:'reply',x:x.id,v:'2 '+tm(c).replace(':','')});S.botQ.push({t:t+(2+rnd()*3)*HR,f:'approve',x:x.id})}
   else if(k<.9)S.botQ.push({t:t+(1+rnd()*5)*HR,f:'sup',x:x.id});
  }else if(x.type!=='EX-08'&&x.type!=='EX-10'&&k<.85)S.botQ.push({t:t+(1+rnd()*6)*HR,f:'sup',x:x.id});
  else if(k<.85)S.botQ.push({t:t+(2+rnd()*8)*HR,f:'hr',x:x.id});
 }
 const due=S.botQ.filter(b=>b.t<=now&&(live||b.t<S.start));S.botQ=S.botQ.filter(b=>!(b.t<=now));
 for(const b of due){const x=S.exs[b.x];if(!ACTIVE.includes(x.state))continue;const r=S.recs[x.rec];
  try{
   if(b.f==='reply')handleReply(emp(x.emp).mobile,b.v);
   else if(b.f==='approve'){const c=claimOT(x);resolveEx(x.id,{time:x.claim||x.sugg,reason:x.claim&&x.claim!==x.sugg?'Worked overtime (approved)':'',ot:'approve'},{...user(x.owner),ch:'app'})}
   else if(b.f==='sup'){const a={reason:''};
    if(x.type==='EX-09'){a.mark=rnd()<.7?'ABSENT':'OFF'}
    else if(x.type==='EX-04'){a.ot=rnd()<.5?'approve':null;a.time=a.ot?null:r.e}
    else if(x.type==='EX-02'){a.time=r.s-5*MIN;a.reason='Device fault'}
    else if(x.type==='EX-05'){a.shift=null}
    else a.time=x.sugg;
    resolveEx(x.id,a,{...user(x.owner),ch:'app'})}
   else if(b.f==='hr'){resolveEx(x.id,x.type==='EX-08'?{reason:'Ignored – test card'}:{useDevice:false,reason:'Data correction by HR'},user('U-DILANI'))}
  }catch(e){}
 }
}

/* ---------- scenario ---------- */
function mulberry(a){return()=>{a|=0;a=a+0x6D2B79F5|0;let t=Math.imul(a^a>>>15,1|a);t=t+Math.imul(t^t>>>7,61|t)^t;return((t^t>>>14)>>>0)/4294967296}}
const NAMES=['Sunil Bandara','Chaminda Rathnayake','Pradeep Kumara','Mohamed Rizwan','Lahiru Madushanka','Saman Wijesinghe','Rajendran Murugan','Nuwan Dissanayake','Asanka Herath','Kamal Gunawardena','Thilina Jayawardena','Selvam Arumugam',
 'Dinesh Priyantha','Mahesh Ekanayake','Faizal Hameed','Upul Senanayake','Gayan Pathirana','Kumaran Sivakumar','Janaka Ranasinghe','Roshan Abeysekara','Ishara Weerasinghe','Ajith Karunaratne','Ravi Shankar','Sampath Liyanage',
 'Nalin Wickramasinghe','Ibrahim Nazeer','Chathura Gamage','Prasanna Kodithuwakku','Vijay Ganesan','Sandun Perera','Harsha Bandara','Ashan Fonseka','Murali Thevarajah','Damith Samarasinghe','Buddhika Jayalath','Anton Fernando'];
const TAMIL=new Set([3,6,11,14,17,22,25,28,32]);
const colomboNow=()=>Math.floor((Date.now()+5.5*HR)/MIN)*MIN;
function periodsFor(day){const d=new Date(day);let y=d.getUTCFullYear(),m=d.getUTCMonth();if(d.getUTCDate()>25){m++;if(m>11){m=0;y++}}const out=[];for(let k=0;k<2;k++){const mm=(m+k)%12,yy=y+Math.floor((m+k)/12);const e=Date.UTC(yy,mm,25),s=Date.UTC(yy,mm-1,26);out.push({id:yy+'-'+pad(mm+1),start:dstr(s),end:dstr(e),cutoff:e+(23*60+59)*MIN,status:'OPEN'})}return out}
function newState(startAt){
 const start=startAt||colomboNow(),anchor=dstr(start);
 const rng=mulberry(20261214);
 S={v:3,anchor,seq:{a:0,m:0,x:0,o:0,w:0},now:0,start,lastIngest:0,lastIngest:0,cfg:Object.fromEntries(CFG_DEF.map(d=>[d[0],d[1]])),
  types:Object.fromEntries(Object.keys(EXT).map(k=>[k,true])),tpl:JSON.parse(JSON.stringify(TPL)),reasons:REASONS.slice(),
  warehouses:[{code:'WH-PEL',name:'Peliyagoda warehouse'},{code:'WH-KEL',name:'Kelaniya warehouse'}],
  devices:[{code:'PEL-G1-IN',wh:'WH-PEL',gate:'Main gate',dir:'IN',vendor:'Biometric terminal',tol:120},{code:'PEL-G1-OUT',wh:'WH-PEL',gate:'Main gate',dir:'OUT',vendor:'Biometric terminal',tol:120},{code:'KEL-G1',wh:'WH-KEL',gate:'Gate 1',dir:null,vendor:'Biometric terminal',tol:120},{code:'KEL-G2',wh:'WH-KEL',gate:'Loading bay',dir:null,vendor:'Biometric terminal',tol:120}],
  teams:[{id:'T-A',wh:'WH-PEL',name:'Alpha',sup:'U-NIMAL'},{id:'T-B',wh:'WH-PEL',name:'Bravo',sup:'U-KASUN'},{id:'T-C',wh:'WH-KEL',name:'Charlie',sup:'U-FATHIMA'}],
  users:[{id:'U-NIMAL',name:'Nimal Perera',role:'SUPERVISOR',mobile:'+94 77 123 0101',login:'0771230101',scope:'Team Alpha · Peliyagoda'},{id:'U-KASUN',name:'Kasun Jayasuriya',role:'SUPERVISOR',mobile:'+94 77 123 0102',login:'0771230102',scope:'Team Bravo · Peliyagoda'},{id:'U-FATHIMA',name:'Fathima Rizwan',role:'SUPERVISOR',mobile:'+94 77 123 0103',login:'0771230103',scope:'Team Charlie · Kelaniya'},
   {id:'U-DILANI',name:'Dilani Fernando',role:'HR',login:'dilani',scope:'All warehouses'},{id:'U-RUWAN',name:'Ruwan Silva',role:'MANAGER',login:'ruwan',scope:'All warehouses'},{id:'U-ADMIN',name:'System admin',role:'ADMIN',login:'admin',scope:'All'}],
  shifts:[{code:'MORNING',name:'Morning',start:360,end:840,brk:0,from:'2026-01-01'},{code:'EVENING',name:'Evening',start:840,end:1320,brk:0,from:'2026-01-01'},{code:'NIGHT',name:'Night',start:1320,end:360,brk:0,from:'2026-01-01'}],
  periods:periodsFor(dayMs(anchor)),
  emps:[],roster:[],punches:[],recs:{},exs:{},ots:[],msgs:[],wb:{},audit:[],adj:[],empMap:{},supQ:[],botQ:[],bots:true,hrisUp:true,gw:{SMS:true,WHATSAPP:true,PUSH:true,EMAIL:true},jobs:{},csvLog:[]};
 NAMES.forEach((n,i)=>{const t=['T-A','T-B','T-C'][Math.floor(i/12)];S.emps.push({no:'E'+(1001+i),name:n,mobile:'+94 7'+[1,2,5,6,7,8][i%6]+' '+(311+i*7%600)+' '+(1000+i*263%9000),lang:TAMIL.has(i)?'ta':i%3===0?'en':'si',channel:i%2?'WHATSAPP':'SMS',wh:team(t)?team(t).wh:(t==='T-C'?'WH-KEL':'WH-PEL'),team:t,otEligible:i!==10&&i!==30,status:'ACTIVE'})});
 for(const e of S.emps)e.wh=S.teams.find(t=>t.id===e.team).wh;
 const shOf=i=>['MORNING','EVENING','NIGHT'][Math.floor((i%12)/4)];
 const dates=[];for(let d=-6;d<=3;d++)dates.push(dstr(dayMs(anchor)+d*DAY));
 S.emps.forEach((e,i)=>{if(e.no==='E1024')return;dates.forEach((date,di)=>{S.roster.push({emp:e.no,date,shift:shOf(i),src:'HRIS',rest:di<6&&di===(i%6)&&!(i%12===0)})})});
 const later=[];for(let d=4;d<=27;d++)later.push(dstr(dayMs(anchor)+d*DAY));
 S.emps.forEach((e,i)=>{if(e.no==='E1024')return;later.forEach(date=>{S.roster.push({emp:e.no,date,shift:shOf(i),src:'HRIS',rest:(Math.floor(dayMs(date)/DAY)+i)%7===0})})});
 let n=0;const P=(no,t,dir,delay)=>{const e=IX.emp?.[no]||S.emps.find(x=>x.no===no);const kel=e?e.wh==='WH-KEL':true;
  S.punches.push({n:++n,src:'HRIS',emp:no,dev:kel?(rng()<.7?'KEL-G1':'KEL-G2'):(dir==='OUT'?'PEL-G1-OUT':'PEL-G1-IN'),t,dir:kel?null:dir,recv:t+(delay!=null?delay:(1+Math.floor(rng()*4))*MIN)})};
 const T=(date,h,m)=>dayMs(date)+(h*60+m)*MIN;
 const special={};
 const D=dstr(dayMs(anchor)-DAY),N=anchor;
 const sp=(no,f)=>special[no+'|'+D]=f;
 sp('E1001',()=>{P('E1001',T(D,5,52),'IN');P('E1001',T(D,5,53),'IN');P('E1001',T(D,14,6),'OUT')});
 sp('E1002',()=>P('E1002',T(D,5,55),'IN'));
 sp('E1003',()=>P('E1003',T(D,5,58),'IN'));
 sp('E1004',()=>{S.ots.push({id:'OT-'+(++S.seq.o),emp:'E1004',date:D,shift:'MORNING',start:T(D,14,0),end:T(D,22,0),reason:'Ship loading – vessel delayed',origin:'PLANNED',status:'APPROVED',by:'U-NIMAL',at:T(D,11,0),level:'MANAGER',appr:'U-RUWAN',apprAt:T(D,11,40),note:''});P('E1004',T(D,5,55),'IN');P('E1004',T(D,21,58),'OUT')});
 sp('E1007',()=>P('E1007',T(D,13,54),'IN'));
 sp('E1009',()=>{P('E1009',T(D,21,55),'IN');P('E1009',T(N,6,4),'OUT')});
 for(const k of['E1010','E1011','E1012'])sp(k,()=>P(k,T(D,21,50+Math.floor(rng()*8)),'IN'));
 sp('E1013',()=>{P('E1013',T(D,5,57),'IN');P('E1013',T(D,14,3),'OUT',86*MIN)});
 sp('E1014',()=>{});
 sp('E1015',()=>{P('E1015',T(D,5,50),'IN');P('E1015',T(D,15,40),'OUT')});
 sp('E1018',()=>P('E1018',T(D,13,52),'IN'));
 sp('E1025',()=>P('E1025',T(D,13,58),null));
 sp('E1026',()=>P('E1026',T(D,5,54),null));
 for(const date of dates){
  if(date<'2026-12-14'||date>'2026-12-14'||true){}
  S.emps.forEach((e,i)=>{
   if(e.no==='E1024'){if(date<=N){const b=date===D?[13,50,22,10]:[13,40+Math.floor(rng()*15),22,2+Math.floor(rng()*10)];P('E1024',T(date,b[0],b[1]),'IN');P('E1024',T(date,b[2],b[3]),'OUT')}return}
   const ro=S.roster.find(r=>r.emp===e.no&&r.date===date);if(!ro||ro.rest)return;
   if(special[e.no+'|'+date]){special[e.no+'|'+date]();return}
   const{s,e:en}=inst(date,ro.shift),k=rng(),late=rng()<.03?(60+rng()*120)*MIN:null;
   const inT=s-(2+Math.floor(rng()*12))*MIN,outT=en+(1+Math.floor(rng()*14))*MIN;
   if(k<.8){P(e.no,inT,'IN');if(rng()<.05)P(e.no,inT+MIN,'IN');P(e.no,outT,'OUT',late)}
   else if(k<.885)P(e.no,inT,'IN');
   else if(k<.9)P(e.no,outT,'OUT');
   else if(k<.92){}
   else if(k<.96){P(e.no,inT,'IN');P(e.no,en+(45+Math.floor(rng()*75))*MIN,'OUT')}
   else{const oe=en+(2+Math.floor(rng()*2))*HR;S.ots.push({id:'OT-'+(++S.seq.o),emp:e.no,date,shift:ro.shift,start:en,end:oe,reason:'Planned overtime – stock count',origin:'PLANNED',status:'APPROVED',by:S.teams.find(t=>t.id===e.team).sup,at:s-2*HR,level:'SUPERVISOR',appr:S.teams.find(t=>t.id===e.team).sup,apprAt:s-2*HR,note:''});P(e.no,inT,'IN');P(e.no,oe-Math.floor(rng()*10)*MIN,'OUT')}
  });
 }
 P('E9999',T(D,12,30),null);S.punches[S.punches.length-1].dev='KEL-G1';
 S.rng=rng;
 reindex();
 S.now=dayMs(dates[0]);S.lastIngest=S.now;
 runTo(S.start);
 S.bots='live';S.botQ=[];delete S.rng;
 return S;
}
function loadState(o){S=o;reindex();for(const k of Object.keys(TPL))if(!S.tpl[k])S.tpl[k]=JSON.parse(JSON.stringify(TPL[k]))}
if(typeof module!=='undefined')module.exports={get S(){return S},colomboNow,newState,runTo,tick,handleReply,resolveEx,bulkResolve,lockPeriod,readiness,parseReply,recStatus,createOT,approveOT,retryFailed,dt,tm,MIN,HR,DAY,EXT,processEmp,setHris:v=>S.hrisUp=v};
