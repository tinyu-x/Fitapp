import { gymPlan,personalRecords,progress } from '../../public/src/state.mjs';

const weekday=['Mon','Tue','Wed','Thu','Fri','Sat','Sun'];
const toMinutes=(value)=>/^([01]\d|2[0-3]):[0-5]\d$/.test(value??'')?Number(value.slice(0,2))*60+Number(value.slice(3)):NaN;
export function reminder(s,now=new Date(),delivered=new Set()){
  const p=s.notifications;
  if(!p?.enabled||!s.weekConfirmed)return null;
  let parts;
  try{
    parts=Object.fromEntries(new Intl.DateTimeFormat('en-CA',{timeZone:p.timezone,weekday:'short',year:'numeric',month:'2-digit',day:'2-digit',hourCycle:'h23',hour:'2-digit',minute:'2-digit'})
      .formatToParts(now).map(x=>[x.type,x.value]));
  }catch{return null;}
  const day=weekday.indexOf(parts.weekday), time=Number(parts.hour)*60+Number(parts.minute);
  const date=[parts.year,parts.month,parts.day].join('-');
  const start=toMinutes(p.quietStart),end=toMinutes(p.quietEnd),due=toMinutes(p.reminder);
  if(!Number.isFinite(due)||!Number.isFinite(start)||!Number.isFinite(end))return null;
  if(start!==end&&(start<end?time>=start&&time<end:time>=start||time<end))return null;
  const delta=time-due, week=s.currentWeek;
  const totals=progress(s,week), today=totals.days[day], previous=totals.days[day-1];
  const done=today?.goal>0&&today.count>=today.goal;
  const celebration=(s.events??[]).findLast(e=>e.kind==='record'&&!delivered.has(e.id)&&Date.parse(e.at)<=now&&now-Date.parse(e.at)<4*3600000);
  let kind;
  if(celebration&&p.kinds.record)return {kind:'record',key:celebration.id,week:celebration.week,day:celebration.day,totals};
  if(delta>=0&&delta<15){
    if(day===6)kind='weekly';
    else if(day===5)kind='recovery';
    else if(!done&&today?.goal)kind=gymPlan(s,s.activeGym,week).find(d=>d.id===day)?.exercises.some(e=>/interval|\bhiit\b/i.test(e.name))&&p.kinds.hiit?'hiit':'daily';
  }else if(p.frequency!=='Minimal'&&delta>=60&&delta<75&&day<5&&!done&&today?.goal){
    kind=today.count?'incomplete':'followup';
  }else if(['Extra','Chaos'].includes(p.frequency)&&day>0&&day<5&&delta>=-60&&delta<-45&&!done&&previous?.count===0&&previous?.goal){
    kind='missed';
  }else if(p.kinds.coach&&day===5&&delta>=-60&&delta<-45)kind='coach';
  if(!kind||!p.kinds[kind])return null;
  const latest=kind==='coach'?personalRecords(s).find(r=>r.gymId===s.activeGym):undefined;
  const insight=latest
    ? `Your recorded best on ${latest.exerciseSnapshot.name} is ${latest.weight} lbs. Repeat a comfortable load until your reps are consistent.`
    : 'Start with a manageable load and log your reps so FitTrack can show your progress.';
  return {kind,key:date+':'+kind,week,day:Math.min(4,Math.max(0,day)),totals,insight};
}
const tone={
  Quirky:['Your dumbbells are gathering dust.','Future you says thanks.','Your sneakers are judging you.'],
  Friendly:['You’ve got this.','A little progress is still progress.','See you at the gym!'],
  Professional:['Train at a steady pace.','Log your results for your next session.','Prioritize good form.'],
  Strict:['Follow through.','Show up and finish strong.','Stay consistent.']
};
export function message(notice,prefs){
  const lines={
    daily:'Your workout is ready.', missed:'Yesterday’s workout has no completed activities.',
    incomplete:'You have activities left in today’s workout.', followup:'There’s still time for your workout.',
    record:'You set a new personal record.', weekly:`Week ${notice.week}: ${notice.totals.count} of ${notice.totals.goal} activities complete.`,
    coach:notice.insight, recovery:'Take time for a relaxed walk or recovery.', hiit:'Your HIIT day is on the schedule.'
  };
  const endings=tone[prefs.tone]??tone.Quirky;
  const seed=[...notice.key].reduce((acc,c)=>acc+c.charCodeAt(0),0);
  return lines[notice.kind]+' '+endings[seed%endings.length];
}
