import { P } from './original.mjs';
import { migrateLegacyRecords } from './legacy-migration.mjs';
import { planForWeek } from './plan-versions.mjs';

export const defaultGym = 'legacy-default';
export const storageKey = 'fittrack-v3';
export const fields = ['done','weight','reps','minutes','speed','incline','rounds','calories','bodyWeight','estimateMinutes','effort'];
export const kinds = ['daily','missed','incomplete','followup','record','weekly','coach','recovery','hiit'];
export const prefs = { enabled:false, tone:'Quirky', frequency:'Balanced', reminder:'18:00', quietStart:'22:00', quietEnd:'08:00', kinds:Object.fromEntries(kinds.map(k=>[k,true])), timezone:Intl.DateTimeFormat().resolvedOptions().timeZone };

export function originalPlan() {
  return P.map(([label,title,subtitle,exercises],day) => ({
    id:day, label,title,subtitle, exercises:exercises.map(([name,sets,reps,cue],i)=>({id:`legacy:${day}:${i}`,name,sets,reps,cue}))
  }));
}

export function loadState(storage) {
  const previous = storage.getItem(storageKey);
  if (previous) {
    const parsed=JSON.parse(previous);
    if (!validState(parsed)) throw Error('The existing V3 data could not be opened.');
    return parsed;
  }
  const legacy = JSON.parse(storage.getItem('fittrack-v2') ?? '{}');
  const records = Object.fromEntries(migrateLegacyRecords(legacy,P).map(r=>[
    recordKey(r.week,r.gymId,r.exerciseId),
    {...r, exerciseSnapshot:originalPlan()[r.day].exercises.find(e=>e.id===r.exerciseId)}
  ]));
  return {
    schema:3, records, currentWeek:Math.max(1,...Object.values(records).map(r=>r.week)), weekConfirmed:false,
    gyms:{[defaultGym]:{name:'My gym',equipment:[]}}, activeGym:defaultGym,
    versions:[{id:'original',gymId:defaultGym,effectiveWeek:1,sequence:1,plan:originalPlan()}],
    chat:{}, notifications:{...prefs}, events:[]
  };
}

export function validState(s) {
  const obj=value=>value&&typeof value==='object'&&!Array.isArray(value);
  return s?.schema===3 && Number.isInteger(s.currentWeek) && s.currentWeek>=1 && s.currentWeek<=9999 &&
    obj(s.gyms) && Object.hasOwn(s.gyms,s.activeGym) &&
    Object.values(s.gyms).every(g=>typeof g?.name==='string'&&Array.isArray(g.equipment)) &&
    Array.isArray(s.versions) && s.versions.every(v=>Array.isArray(v?.plan)&&v.plan.every(d=>Number.isInteger(d?.id)&&Array.isArray(d.exercises))) &&
    obj(s.records) && Object.values(s.records).every(r=>Number.isInteger(r?.week)&&r.week>0&&r.week<=9999&&
      Number.isInteger(r.day)&&r.day>=0&&r.day<=4&&typeof r.gymId==='string'&&typeof r.exerciseId==='string'&&obj(r.exerciseSnapshot)&&obj(r.values)) &&
    obj(s.chat) && Object.values(s.chat).every(Array.isArray) && obj(s.notifications) && obj(s.notifications.kinds);
}
export const recordKey = (week,gym,id)=>JSON.stringify([week,gym,id]);
export const gymPlan = (s,gym,week)=>planForWeek(s.versions,gym,week)?.plan ?? [];
export function progress(s, week) {
  const plans=Object.keys(s.gyms).filter(id=>!s.gyms[id].removedWeek||week<s.gyms[id].removedWeek).map(g=>gymPlan(s,g,week));
  const days=originalPlan().map(({id})=>{
    const done=Object.values(s.records).filter(r=>r.week===week && r.day===id && r.values.done);
    const count=new Set(done.map(r=>r.exerciseId)).size;
    const goal=Math.max(count,...plans.map(p=>p.find(d=>d.id===id)?.exercises.length??0));
    return {count,goal};
  });
  return {days, count:days.reduce((a,d)=>a+d.count,0), goal:days.reduce((a,d)=>a+d.goal,0)};
}
export function personalRecords(s){
  const best=new Map();
  for(const r of Object.values(s.records)){
    const weight=Number(r.values.weight);
    if(!r.values.done||!Number.isFinite(weight)||weight<=0)continue;
    const key=JSON.stringify([r.gymId,r.exerciseId]);
    const existing=best.get(key);
    if(!existing||weight>existing.weight)best.set(key,{...r,weight});
  }
  return [...best.values()].sort((a,b)=>b.week-a.week||a.exerciseSnapshot.name.localeCompare(b.exerciseSnapshot.name));
}

export function stats(s) {
  const logged=Object.values(s.records).filter(r=>r.values.done);
  const weeks=Array.from({length:s.currentWeek},(_,i)=>progress(s,i+1));
  let streak=0;
  // A training week starts when the user advances it. Future days within
  // the active week do not count as missed until a later day has been logged.
  const latest=logged.filter(r=>r.week===s.currentWeek).reduce((n,r)=>Math.max(n,r.day),-1);
  for(const [i,week] of weeks.entries()){
    for(const [day,p] of week.days.entries()){
      if(i===weeks.length-1&&day>latest)break;
      if(!p.goal)continue;
      streak=p.count>=p.goal?streak+1:0;
    }
  }
  return {streak, badges:[logged.length && 'First rep energy', streak>=3 && 'Consistency goblin',
    weeks.some(p=>p.goal>0&&p.count===p.goal) && 'Week conquered'].filter(Boolean)};
}

export function saveRecord(s, week, gym, day, exercise, field, value) {
  if (week!==s.currentWeek || !fields.includes(field)) throw Error('Only the current week can be logged.');
  const key=recordKey(week,gym,exercise.id);
  const records={...s.records};
  const before=records[key];
  const now=new Date().toISOString();
  records[key]={...before,id:before?.id??key, week, gymId:gym, day,
    exerciseId:exercise.id, exerciseSnapshot:before?.exerciseSnapshot??exercise,
    values:{...before?.values,[field]:value}, updatedAt:now};
  const oldMax=Math.max(0,...Object.values(s.records).filter(r=>r.gymId===gym&&r.exerciseId===exercise.id&&r.values.done).map(r=>Number(r.values.weight)||0));
  const pr=field==='done' && value && Number(records[key].values.weight)>oldMax;
  const events=pr?[...(s.events??[]),{id:crypto.randomUUID(),kind:'record',day,week,at:now}].slice(-100):s.events;
  return {state:{...s, records,events}, pr};
}
