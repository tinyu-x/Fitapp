import { icon } from './icons.mjs';
import { guide,download } from './retained.mjs';
import { P } from './original.mjs';
import { migrateLegacyRecords } from './legacy-migration.mjs';
import { fields,gymPlan,loadState,originalPlan,personalRecords,progress,recordKey,saveRecord,stats,storageKey,validState } from './state.mjs';
import * as cloud from './cloud.mjs';
import { coachView,bindCoach } from './coach.mjs';
import { settingsView,bindSettings } from './settings.mjs';
import { previewPlanChange,approvePlanChange } from './plan-versions.mjs';

export const $=id=>document.getElementById(id);
export const esc=s=>String(s??'').replace(/[&<>"']/g,ch=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[ch]));
let s;
let page='Today', day=0, week;
const dayKey='fittrack-selected-day';
const weekdays=['Mon','Tue','Wed','Thu','Fri','Sat','Sun'];
let rounds=8, elapsed=0, started, timer;
let syncTimer;
let syncText='';
export const state=()=>s;
export const selection=()=>({week,day});
export const go=(next)=>{page=next;render();window.scrollTo(0,0);};
export function status(message){syncText=message;if($('syncStatus'))$('syncStatus').textContent=message;}
export function tell(message){const el=$('notice'); if(el)el.textContent=message;}
function install(next) {
  if(!validState(next))throw Error('Invalid FitTrack data.');
  localStorage.setItem(storageKey,JSON.stringify(next));
  s=next;
}
export function syncNow(){return cloud.sync(state,next=>{install(next);week=s.currentWeek;render();},status);}
export function commit(next){
  if(localStorage.getItem(storageKey)!==JSON.stringify(s))throw Error('Another FitTrack window changed the data. Reopen this window before editing.');
  install(next);
  clearTimeout(syncTimer);
  syncTimer=setTimeout(syncNow,700);
}
export function action(fn){return async e=>{try{await fn(e);}catch(error){tell(error.message);}};}

matchMedia('(prefers-color-scheme: dark)').addEventListener('change',()=>{if(s)render();});
const headings=originalPlan();
function today(){
  const p=progress(s,week), percentage=p.goal?Math.round(p.count*100/p.goal):0;
  const plan=gymPlan(s,s.activeGym,week);
  const workout=plan.find(d=>d.id===day);
  const locked=week!==s.currentWeek;
  const scheduled=s.gyms[s.activeGym].schedule?.[week]?.[day]??{};
  const labelFor=i=>s.gyms[s.activeGym].schedule?.[week]?.[i]?.weekday??headings[i].label;
  const {streak,badges}=stats(s);
  const title=scheduled.date?new Intl.DateTimeFormat(undefined,{weekday:'long',month:'short',day:'numeric',timeZone:'UTC'}).format(new Date(scheduled.date+'T12:00:00Z')):workout?.title??headings[day].title;
  return `<div class="today-intro"><p class="eyebrow">TRAINING WEEK ${week}</p><h2>${esc(title)}</h2><p class="muted">${esc(workout?.title??headings[day].title)} · ${esc(labelFor(day))}</p></div>
    <div class="tabs workout-days" aria-label="Workout days">${p.days.map((d,i)=>`<button data-day="${i}" class="${day===i?'active':''}" aria-pressed="${day===i}"><span>${esc(labelFor(i))}</span><strong>${d.count}/${d.goal}</strong><span class="day-indicator">${d.goal>0&&d.count>=d.goal?'✓':'○'}</span></button>`).join('')}</div>
    <section class="glass progress"><div class="row">
    <div class="ring" style="--p:${percentage}%"><strong>${percentage}%</strong></div>
    <div class="grow"><h3>${p.days.filter(d=>d.goal>0&&d.count>=d.goal).length} of 5 days complete</h3>
    <p class="muted">${p.count} of ${p.goal} activities · ${streak} workout streak</p>
    ${percentage===100?'<p>🎉 Weekly goal reached!</p>':''}</div></div>
    ${badges.length?`<div class="badges">${badges.map(b=>`<span>${b}</span>`).join('')}</div>`:''}</section>
    <div class="workout-heading"><div><h2>${esc(workout?.title??headings[day].title)}</h2><small>${locked?(week<s.currentWeek?'Past week · read only':'Future week · preview'):esc(workout?.subtitle)}</small></div><a href="#schedule-details" class="schedule-link">Edit date</a></div>
    <details class="glass schedule" id="schedule-details"><summary>Workout schedule</summary>
    <p class="muted">Recommended: ${esc(headings[day].label)} · ${esc(headings[day].title)}</p>
    ${week>=s.currentWeek?`<form id="scheduleForm"><div class="fields schedule-fields"><label>Day<select name="weekday">${weekdays.map(d=>`<option ${d===(scheduled.weekday??headings[day].label)?'selected':''}>${d}</option>`).join('')}</select></label><label>Date (optional)<input type="date" name="date" value="${esc(scheduled.date??'')}"></label></div><button>Save day and date</button> <button type="button" id="resetSchedule">Use recommended day</button></form>`:`<p>${esc(scheduled.weekday??headings[day].label)}${scheduled.date?' · '+esc(scheduled.date):''}</p>`}</details>
    <section class="glass">${week===s.currentWeek?'<button id="addExercise">Add exercise</button>':''}${workout?.exercises.map(e=>exercise(e,locked)).join('') || '<p>No exercises scheduled here.</p>'}</section>
    <small>Saturday · relaxed walk / Sunday · rest</small>`;
}
function exercise(e,locked){
  const r=s.records[recordKey(week,s.activeGym,e.id)]?.values??{};
  const prev=s.records[recordKey(week-1,s.activeGym,e.id)]?.values;
  const field=(k,label,number=true)=>`<label class="entry">${label}<input data-ex="${esc(e.id)}" data-field="${k}"
    type="${number?'number':'text'}" ${number?'min="0" step="any"':''} value="${esc(r[k])}" ${locked?'disabled':''}></label>`;
  return `<article class="exercise"><div class="row"><div class="thumb">${icon(e.sets?'lift':'walk')}</div>
  <div class="grow"><h3>${esc(e.name)}</h3><small>${e.sets?e.sets+' sets × ':''}${esc(e.reps)}</small><br>
  <a class="photo" target="_blank" rel="noopener" href="https://www.google.com/search?tbm=isch&q=${encodeURIComponent(e.name+' exercise form')}">Exercise photos ↗</a></div>
  <button class="check ${r.done?'active':''}" data-done="${esc(e.id)}" aria-label="Complete ${esc(e.name)}" aria-pressed="${!!r.done}" ${locked?'disabled':''}>${r.done?'✓':'○'}</button></div>
  <p class="cue">${esc(e.cue)}</p>${week===s.currentWeek?`<div class="edit-actions"><button data-edit-ex="${esc(e.id)}">Edit</button><button data-remove-ex="${esc(e.id)}">Remove</button></div>`:''}${e.sets?`<small>Previous week at this gym · ${esc(prev?.weight??'—')} lbs</small>
  <div class="fields">${field('weight','Weight · lbs')}${field('reps','Reps per set',false)}</div>`:
  `<div class="fields">${field('minutes','Minutes')}${field('speed',e.name==='StairMaster'?'Level':'Speed · mph')}${e.name==='StairMaster'?'':field('incline','Incline · %')}</div>
    ${/interval/i.test(e.name)?`<div class="fields">${field('rounds','Rounds')}</div>`:''}`}
  <details class="calorie-details"><summary>Calories burned</summary>
  <p class="muted">Estimate using body weight, time and effort. Sets, reps and lifted weight alone cannot determine calories burned.</p>
  <div class="fields">${field('bodyWeight','Body weight · lbs')}${field('estimateMinutes','Time · minutes')}</div>
  <label>Effort<select data-ex="${esc(e.id)}" data-field="effort" ${locked?'disabled':''}><option value="">Choose intensity</option><option value="3.5" ${r.effort==='3.5'?'selected':''}>Weight training · general</option><option value="6" ${r.effort==='6'?'selected':''}>Weight training · vigorous</option></select></label>
  ${e.sets?`<button data-calculator="${esc(e.id)}" ${locked?'disabled':''}>Estimate calories</button>`:'<p class="muted">For cardio, enter an estimate from your equipment or tracker below.</p>'}
  ${field('calories','Calories · estimated kcal')}</details></article>`;
}
function history(){
  const records=Object.values(s.records).filter(r=>r.week===week);
  const total=progress(s,week);
  const groups=headings.map((day,index)=>{
    const entries=records.filter(r=>r.day===index);
    if(!entries.length)return '';
    return `<section class="glass journal-day"><header><h3>${esc(day.label)}</h3><small>${entries.filter(r=>r.values.done).length} of ${entries.length} logged activities complete</small></header>
      ${entries.map(r=>{
        const v=r.values;
        const metrics=[['weight','lbs'],['reps','reps'],['minutes','min'],['rounds','rounds'],['speed',r.exerciseSnapshot.name==='StairMaster'?'level':'mph'],['incline','% incline'],['calories','kcal estimated']]
          .filter(([key])=>v[key]!==undefined&&v[key]!==null&&v[key]!=='')
          .map(([key,unit])=>`<span>${esc(v[key])} ${unit}</span>`).join('');
        return `<article class="journal-entry"><span class="journal-mark" aria-label="${v.done?'Complete':'Logged'}">${v.done?'✓':'○'}</span><div><strong>${esc(r.exerciseSnapshot.name)}</strong><small>${esc(s.gyms[r.gymId]?.name)}</small></div><div class="journal-metrics">${metrics}</div></article>`;
      }).join('')}</section>`;
  }).join('');
  return `<h2>Training history</h2><section class="glass journal-summary">
    <div class="row between"><h3>Week ${week}</h3><div class="row"><button data-week="${week-1}" aria-label="Previous week" ${week===1?'disabled':''}>‹</button><button data-week="${week+1}" aria-label="Next week" ${week===weeks().length?'disabled':''}>›</button></div></div>
    <p><strong>${total.count}</strong> of ${total.goal} activities complete</p>
    <progress value="${total.count}" max="${total.goal||1}" aria-label="Weekly completion"></progress></section>
    ${groups||'<section class="glass"><h3>No workouts logged this week</h3><p class="muted">Choose another week to see earlier workouts.</p></section>'}
  <details class="glass"><summary>Personal records by gym</summary>${personalRecords(s).map(r=>`<div class="history row between">
    <span>${esc(r.exerciseSnapshot.name)}<br><small>${esc(s.gyms[r.gymId]?.name)} · Week ${r.week}</small></span><strong>${r.weight} lbs</strong></div>`).join('')||'<p>Complete a lift with a weight to record a personal best.</p>'}</details>
  <details class="glass"><summary>Export or import workouts</summary><div class="row spaced"><button id="json">Export JSON</button><button id="csv">Export CSV</button></div>
  <label class="import">Import a JSON backup<input id="import" type="file" accept="application/json"></label></details>`;
}
function bindHistory(){
  $('json').onclick=()=>download('FitTrack-backup.json',JSON.stringify(s),'application/json');
  $('csv').onclick=()=>{
    const lines=[['Week','Gym','Day','Exercise','Completed','Weight lbs','Reps','Minutes','Speed or level','Incline','Rounds','Calories estimate','Body weight lbs','Estimate minutes','Effort MET']];
    for(const r of Object.values(s.records))lines.push([r.week,s.gyms[r.gymId]?.name,headings[r.day]?.label,r.exerciseSnapshot.name,...fields.map(k=>r.values[k])]);
    const cell=v=>'"'+String(v??'').replace(/^[=+@-]/,"'$&").replaceAll('"','""')+'"';
    download('FitTrack.csv',lines.map(l=>l.map(cell).join(',')).join('\n'),'text/csv');
  };
  $('import').onchange=action(async e=>{
    const data=JSON.parse(await e.target.files[0].text());
    const incoming=validState(data)?data:null;
    const fresh=!Object.keys(s.records).length&&s.versions.length===1&&!s.weekConfirmed&&!cloud.account();
    if(incoming&&fresh){commit(incoming);week=s.currentWeek;render();tell('FitTrack backup restored.');return;}
    const records=incoming?Object.values(incoming.records):migrateLegacyRecords(data,P).map(r=>({...r,exerciseSnapshot:headings[r.day].exercises.find(e=>e.id===r.exerciseId)}));
    const next={...s,records:{...s.records},gyms:{...incoming?.gyms,...s.gyms}};
    for(const r of records) next.records[recordKey(r.week,r.gymId,r.exerciseId)]??=r;
    if(incoming){
      const ids=new Set(s.versions.map(v=>v.id));
      next.versions=[...s.versions,...incoming.versions.filter(v=>!ids.has(v.id)&&!s.gyms[v.gymId])];
    }
    next.currentWeek=Math.max(s.currentWeek,...records.map(r=>r.week));
    if(next.currentWeek!==s.currentWeek)next.weekConfirmed=false;
    commit(next);render();tell('Backup imported. Existing records were kept.');
  });
}
function timerView(){
  return `<h2>Interval timer</h2><section class="glass"><label>Rounds <select id="rounds">${Array.from({length:9},(_,i)=>`<option ${rounds===i+4?'selected':''}>${i+4}</option>`).join('')}</select></label>
    <p id="phase" class="eyebrow"></p><div id="clock" class="timer"></div>
    <div class="row"><button id="start" class="primary grow">Start</button><button id="reset">Reset</button></div>
    <p class="muted">Warm up first. 30 seconds hard / 90 seconds easy.</p></section>`;
}
function paint(){
  if(!$('clock'))return;
  const end=elapsed>=rounds*120,t=elapsed%120,hard=t<30,left=end?0:hard?30-t:120-t;
  $('clock').textContent=[Math.floor(left/60),left%60].map(n=>String(n).padStart(2,'0')).join(':');
  $('phase').textContent=end?'Session complete':elapsed===0&&!timer?'Ready':`Round ${Math.floor(elapsed/120)+1}/${rounds} · ${hard?'Hard effort':'Recovery'}`;
  $('start').textContent=timer?'Pause':'Start';
}
function stop(){clearInterval(timer);timer=null;}
function bindTimer(){
  $('rounds').onchange=e=>{rounds=Number(e.target.value);stop();elapsed=0;paint();};
  $('reset').onclick=()=>{stop();elapsed=0;paint();};
  $('start').onclick=()=>{
    if(timer)stop();
    else {
      if(elapsed>=rounds*120)elapsed=0;
      started=Date.now()-elapsed*1000;
      timer=setInterval(()=>{elapsed=Math.min(rounds*120,Math.floor((Date.now()-started)/1000));if(elapsed>=rounds*120)stop();paint();},200);
    }
    paint();
  };paint();
}
const weeks=()=>Array.from({length:Math.max(12,s.currentWeek+2)},(_,i)=>i+1);
export function render(){
  const preference=localStorage.getItem('fittrack-appearance')||'System';
  document.documentElement.dataset.theme=preference==='System'?(matchMedia('(prefers-color-scheme: dark)').matches?'Dark':'Light'):preference;
  const views={Today:today,History:history,Timer:timerView,Coach:coachView,Settings:settingsView};
  $('app').dataset.page=page.toLowerCase();
  $('app').innerHTML=`<header><div class="row between"><h1><span class="brand-icon">${icon('lift')}</span>FitTrack</h1><select id="week" aria-label="View training week">${weeks().map(i=>`<option ${i===week?'selected':''} value="${i}">Week ${i}${i===s.currentWeek?' · Current':''}</option>`).join('')}</select></div>
  <label class="gym-picker">Training gym<select id="gym">${Object.entries(s.gyms).filter(([,g])=>!g.removedWeek).map(([id,g])=>`<option value="${esc(id)}" ${id===s.activeGym?'selected':''}>${esc(g.name)}</option>`).join('')}</select></label></header>
  <p id="notice" role="status"></p>${views[page]()}`;
  $('nav').innerHTML=Object.keys(views).map(tab=>`<button data-tab="${tab}" class="${tab===page?'active':''}" ${tab===page?'aria-current="page"':''}>${icon(tab)}${tab}</button>`).join('');
  $('week').onchange=e=>{week=Number(e.target.value);render();};
  $('gym').onchange=action(e=>{commit({...s,activeGym:e.target.value});render();});
  document.querySelectorAll('[data-tab]').forEach(b=>b.onclick=()=>go(b.dataset.tab));
  document.querySelectorAll('[data-day]').forEach(b=>b.onclick=()=>{day=Number(b.dataset.day);localStorage.setItem(dayKey,String(day));render();});
  document.querySelectorAll('[data-week]').forEach(b=>b.onclick=()=>{week=Number(b.dataset.week);render();});
  if(document.querySelector('.schedule-link'))document.querySelector('.schedule-link').onclick=()=>{$('schedule-details').open=true;};
  if($('scheduleForm'))$('scheduleForm').elements.date.onchange=e=>{
    if(e.target.value){
      const parsed=new Date(e.target.value+'T12:00:00Z');
      if(!Number.isNaN(parsed.getTime()))$('scheduleForm').elements.weekday.value=weekdays[(parsed.getUTCDay()+6)%7];
    }
  };
  if($('scheduleForm'))$('scheduleForm').onsubmit=action(e=>{
    e.preventDefault();
    const data=new FormData(e.target),date=String(data.get('date')),weekday=String(data.get('weekday'));
    if(date){
      const parsed=new Date(date+'T12:00:00Z');
      if(Number.isNaN(parsed.getTime())||parsed.toISOString().slice(0,10)!==date)throw Error('Choose a valid date.');
      if(weekdays[(parsed.getUTCDay()+6)%7]!==weekday)throw Error('The day must match the selected date.');
    }
    const gym=s.gyms[s.activeGym],schedule={...gym.schedule},weekSchedule={...schedule[week]};
    weekSchedule[day]={weekday,...(date?{date}:{})};
    schedule[week]=weekSchedule;
    commit({...s,gyms:{...s.gyms,[s.activeGym]:{...gym,schedule}}});render();tell('Schedule saved for this week.');
  });
  if($('resetSchedule'))$('resetSchedule').onclick=action(()=>{
    const gym=s.gyms[s.activeGym],schedule={...gym.schedule},weekSchedule={...schedule[week]};
    delete weekSchedule[day];schedule[week]=weekSchedule;
    commit({...s,gyms:{...s.gyms,[s.activeGym]:{...gym,schedule}}});render();tell('Recommended day restored.');
  });
  function changePlan(id,remove){
    const current=state(),gymId=current.activeGym;
    const original=gymPlan(current,gymId,current.currentWeek).find(d=>d.id===day)?.exercises.find(e=>e.id===id);
    const name=remove?original?.name:prompt('Exercise name',original?.name??'');
    if(name===null)return;
    if(!name?.trim())throw Error('Enter an exercise name.');
    if(remove&&!confirm('Remove '+name+' from this workout?'))return;
    let sets=original?.sets??3,reps=original?.reps??'10',cue=original?.cue??'',targetDay=day;
    if(!remove){
      const entered=prompt('Number of sets (0 for cardio)',String(sets));if(entered===null)return;
      sets=Number(entered);if(!Number.isInteger(sets)||sets<0||sets>20)throw Error('Enter between 0 and 20 sets.');
      reps=prompt('Reps or duration',reps);if(reps===null)return;
      cue=prompt('Exercise notes',cue);if(cue===null)return;
      if(name.length>100||reps.length>80||cue.length>350)throw Error('Exercise details are too long.');
      const chosen=prompt('Workout day (1 = Mon, 2 = Tue, 3 = Wed, 4 = Thu, 5 = Fri)',String(day+1));
      if(chosen===null)return;
      targetDay=Number(chosen)-1;
      if(!Number.isInteger(targetDay)||targetDay<0||targetDay>4)throw Error('Choose a workout day from 1 to 5.');
    }
    const completed=original&&Object.values(current.records).some(r=>r.gymId===gymId&&r.week===current.currentWeek&&r.exerciseId===id&&r.values.done);
    const effectiveWeek=completed?current.currentWeek+1:current.currentWeek;
    if(completed&&!confirm('This exercise is complete. Apply this change from next week?'))return;
    const plan=structuredClone(gymPlan(current,gymId,effectiveWeek));
    const target=plan.find(d=>d.id===day);
    const index=target.exercises.findIndex(e=>e.id===id);
    if(remove){if(index<0)throw Error('Exercise not found in this week’s plan.');target.exercises.splice(index,1);}
    else {
      const exercise={id:original&&name.trim()===original.name?original.id:crypto.randomUUID(),name:name.trim(),sets,reps,cue};
      if(original){if(index<0)throw Error('Exercise not found in this week’s plan.');target.exercises.splice(index,1);}
      const destination=plan.find(d=>d.id===targetDay);
      if(!destination)throw Error('Workout day not found.');
      if(original&&targetDay===day)destination.exercises.splice(index,0,exercise);
      else destination.exercises.push(exercise);
    }
    const args={versions:current.versions,gymId,currentWeek:current.currentWeek,effectiveWeek,plan,records:Object.values(current.records)};
    const proposal=previewPlanChange(args);
    commit({...current,versions:approvePlanChange({versions:current.versions,proposal,currentWeek:current.currentWeek,records:args.records,id:crypto.randomUUID()})});
    render();tell('Workout updated from week '+effectiveWeek+'.');
  }
  if($('addExercise'))$('addExercise').onclick=action(()=>changePlan(null,false));
  document.querySelectorAll('[data-edit-ex]').forEach(b=>b.onclick=action(()=>changePlan(b.dataset.editEx,false)));
  document.querySelectorAll('[data-remove-ex]').forEach(b=>b.onclick=action(()=>changePlan(b.dataset.removeEx,true)));
  document.querySelectorAll('[data-calculator]').forEach(b=>b.onclick=action(()=>{
    const values=s.records[recordKey(week,s.activeGym,b.dataset.calculator)]?.values??{};
    const pounds=Number(values.bodyWeight),minutes=Number(values.estimateMinutes),met=Number(values.effort);
    if(!(pounds>0&&pounds<=1500&&minutes>0&&minutes<=1440&&[3.5,6].includes(met)))throw Error('Enter body weight, time and intensity to estimate calories.');
    log(b.dataset.calculator,'calories',String(Math.round(met*(pounds/2.2046226218)*minutes/60)));
    const input=document.querySelector('[data-calculator="'+CSS.escape(b.dataset.calculator)+'"]').closest('details').querySelector('[data-field="calories"]');
    input.value=String(Math.round(met*(pounds/2.2046226218)*minutes/60));
  }));
  function log(id,field,value){
    const exercise=gymPlan(s,s.activeGym,week).find(d=>d.id===day).exercises.find(x=>x.id===id);
    const result=saveRecord(s,week,s.activeGym,day,exercise,field,value);
    commit(result.state);
    if(field==='done')render();
    if(result.pr)tell('🏆 New gym personal record!');
  }
  document.querySelectorAll('[data-done]').forEach(b=>b.onclick=action(()=>log(b.dataset.done,'done',b.getAttribute('aria-pressed')!=='true')));
  document.querySelectorAll('[data-field]').forEach(b=>b.oninput=action(()=>log(b.dataset.ex,b.dataset.field,b.value)));
  if(page==='History')bindHistory();
  if(page==='Timer')bindTimer();
  if(page==='Coach')bindCoach();
  if(page==='Settings'){bindSettings();status(syncText);}
}
try{
  s=loadState(localStorage);
  install(s);
  cloud.initCloud();
  const params=new URLSearchParams(location.search);
  week=s.currentWeek;
  if(params.has('week')&&weeks().includes(Number(params.get('week'))))week=Number(params.get('week'));
  if(['Coach','History'].includes(params.get('tab')))page=params.get('tab');
  const savedDay=localStorage.getItem(dayKey);
  if(savedDay!==null&&headings[Number(savedDay)])day=Number(savedDay);
  if(params.has('day')&&headings[Number(params.get('day'))])day=Number(params.get('day'));
  render();
  window.addEventListener('online',syncNow);
  document.addEventListener('visibilitychange',()=>{if(!document.hidden)syncNow();});
  setInterval(()=>{if(!document.hidden&&navigator.onLine)syncNow();},30000);
  syncNow();
  navigator.clearAppBadge?.().catch(()=>{});
  if('serviceWorker' in navigator)navigator.serviceWorker.register('./sw.js').catch(()=>{});
}catch(error){
  $('app').textContent='FitTrack could not open your saved data. Your original records are still on this device.';
  const b=document.createElement('button');b.textContent='Export original records';b.onclick=()=>download('FitTrack-original.json',localStorage.getItem('fittrack-v2')??'{}','application/json');$('app').append(b);
}
