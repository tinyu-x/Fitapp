import { $,action,commit,esc,render,state,tell } from './app.mjs';
import { account,api } from './cloud.mjs';
import { approvePlanChange,previewPlanChange,previewUndo,samePlan } from './plan-versions.mjs';
import { gymPlan } from './state.mjs';
let review;
let busy=false;
let draft='';
let pendingMessage='';
let coachError='';

export function coachView(){
  const s=state(), gym=s.activeGym;
  const versions=s.versions.filter(v=>v.gymId===gym);
  const shown=review?.gymId===gym?review:null;
  return `<h2>Coach</h2><section class="glass coach-panel"><h3>${esc(s.gyms[gym].name)} · Week ${s.currentWeek}</h3>
    ${account()?'<p class="muted">Your message, gym equipment, routine, and recent exercise results are sent to Gemini.</p>':'<p>Sign in under Settings to use Gemini.</p>'}
    <div class="conversation">${(s.chat[gym]??[]).map(m=>`<p class="${m.role==='user'?'outgoing':'incoming'}"><strong>${m.role==='user'?'You':'Coach'}</strong><br>${esc(m.text)}</p>`).join('')}${pendingMessage?`<p class="outgoing"><strong>You</strong><br>${esc(pendingMessage)}</p><p class="incoming">Thinking…</p>`: ''}</div>
    ${!(s.chat[gym]??[]).length?'<div class="prompts"><button data-prompt="Review my recent lifts and recommend my next working weights.">Review my lifts</button><button data-prompt="Suggest a routine using the equipment at this gym.">Plan a routine</button></div>':''}
    <form id="coachForm"><label>Message<textarea name="message" required maxlength="1800" placeholder="What would you like to change?">${esc(draft)}</textarea></label>
    <label>Apply proposed changes from<select name="effective"><option value="${s.currentWeek}">This training week</option><option value="${s.currentWeek+1}">Next training week</option></select></label>
    <p class="coach-error" role="alert">${esc(coachError)}</p><button class="primary" ${busy||!account()||!s.weekConfirmed?'disabled':''}>${busy?'Thinking…':'Send'}</button></form>
    ${!s.weekConfirmed?'<p class="muted">Confirm your training week in Settings to begin.</p>':''}</section>
    ${shown?`<section class="glass"><h3>Review changes · Week ${shown.effectiveWeek} onward</h3>
    <ul>${shown.changes.map(x=>`<li>${esc(x)}</li>`).join('')}</ul>
    <button id="approve" class="primary">Approve</button> <button id="discard">Discard</button></section>`:''}
    <section class="glass"><h3>Plan versions</h3>
    ${versions.slice().reverse().map(v=>`<div class="history row between"><span>Version ${v.sequence} · Week ${v.effectiveWeek}</span><button data-revert="${esc(v.id)}" ${s.weekConfirmed?'':'disabled'}>Preview restore</button></div>`).join('')}
    <p class="muted">Restoring creates a new version. If today’s logged exercises differ, restore from next week.</p></section>`;
}
function applyOps(base,operations,explicitBench){
  const plan=structuredClone(base);
  for(const op of operations){
    const source=plan.find(d=>d.exercises.some(e=>e.id===op.id));
    const target=plan.find(d=>d.id===op.day);
    const index=source?.exercises.findIndex(e=>e.id===op.id);
    if(op.type==='remove'&&source){source.exercises.splice(index,1);continue;}
    if(op.type==='move'&&source&&target){target.exercises.push(...source.exercises.splice(index,1));continue;}
    if(op.type==='update'&&source){
      const previous=source.exercises[index];
      source.exercises[index]={...previous,...validateExercise({...previous,...op.exercise}),name:previous.name};
      continue;
    }
    if((op.type==='add'&&target)||(op.type==='replace'&&source)){
      const exercise=validateExercise(op.exercise);
      if(/smith.*bench|bench.*smith/i.test(exercise.name)&&!explicitBench)throw Error('Ask explicitly to add the Smith machine bench press.');
      exercise.id=crypto.randomUUID();
      if(op.type==='add')target.exercises.push(exercise);
      else source.exercises[index]=exercise;
      continue;
    }
    throw Error('The coach proposed an operation Gymora could not verify.');
  }
  return plan;
}
function validateExercise(e){
  if(typeof e?.name!=='string'||!e.name.trim()||e.name.length>100||!Number.isInteger(e.sets)||e.sets<0||e.sets>20||
    typeof e.reps!=='string'||e.reps.length>80||typeof e.cue!=='string'||e.cue.length>350)throw Error('Invalid exercise details.');
  return {name:e.name.trim(),sets:e.sets,reps:e.reps,cue:e.cue};
}
function delta(before,after){
  const rows=p=>new Map(p.flatMap(d=>d.exercises.map(e=>[e.id,{e,day:d.label}])));
  const a=rows(before),b=rows(after), result=[];
  for(const [id,{e,day}] of a){
    const next=b.get(id);
    if(!next)result.push(`Remove ${e.name} from ${day}`);
    else if(JSON.stringify(a.get(id))!==JSON.stringify(next))result.push(`${e.name}: ${day}, ${e.sets} sets / ${e.reps} → ${next.day}, ${next.e.sets} sets / ${next.e.reps}${next.e.cue!==e.cue?' · '+next.e.cue:''}`);
  }
  for(const [id,{e,day}] of b)if(!a.has(id))result.push(`Add ${e.name} on ${day} · ${e.sets} sets / ${e.reps}`);
  return result;
}
const records=s=>Object.values(s.records);
export function bindCoach(){
  document.querySelectorAll('[data-prompt]').forEach(button=>button.onclick=()=>{
    const message=$('coachForm').elements.message;message.value=button.dataset.prompt;message.focus();
  });
  const conversation=document.querySelector('.conversation');conversation.scrollTop=conversation.scrollHeight;
  $('coachForm').elements.message.oninput=e=>{draft=e.target.value;};
  $('coachForm').onsubmit=action(async e=>{
    e.preventDefault();
    if(busy)return;
    const form=new FormData(e.target), message=String(form.get('message')).trim();
    if(!message)return;
    const s=state(),gymId=s.activeGym,effectiveWeek=Number(form.get('effective'));
    const base=structuredClone(gymPlan(s,gymId,effectiveWeek));
    const history=(s.chat[gymId]??[]).slice(-16);
    const recent=records(s).filter(r=>r.gymId===gymId&&r.week<=s.currentWeek).sort((a,b)=>b.week-a.week).slice(0,40);
    review=null;busy=true;draft=message;pendingMessage=message;coachError='';render();
    try{
      const answer=await api('coach',{message,history,plan:base,equipment:s.gyms[gymId].equipment.map(x=>x.name),
        recent:recent.map(r=>({name:r.exerciseSnapshot.name,week:r.week,weight:r.values.weight,reps:r.values.reps,done:r.values.done}))});
      const updated=state();
      commit({...updated,chat:{...updated.chat,[gymId]:[...(updated.chat[gymId]??[]),{role:'user',text:message},{role:'assistant',text:answer.reply}].slice(-100)}});
      draft='';pendingMessage='';
      if(answer.operations.length){
        if(!samePlan(gymPlan(state(),gymId,effectiveWeek),base))throw Error('The plan changed while Gemini was responding. Send your request again.');
        const plan=applyOps(base,answer.operations,/smith.{0,32}bench|bench.{0,32}smith/i.test(message));
        const changes=delta(base,plan);
        if(changes.length)review={...previewPlanChange({versions:state().versions,gymId,currentWeek:state().currentWeek,effectiveWeek,plan,records:records(state())}),changes};
      }
    }catch(error){
      pendingMessage='';coachError=error.message||'Could not reach Coach. Please try again.';
    }finally{busy=false;render();}
  });
  if($('discard'))$('discard').onclick=()=>{review=null;render();};
  if($('approve'))$('approve').onclick=action(()=>{
    const s=state();
    if(!s.weekConfirmed||review?.gymId!==s.activeGym)throw Error('Review the proposal for this gym again.');
    commit({...s,versions:approvePlanChange({versions:s.versions,proposal:review,currentWeek:s.currentWeek,records:records(s),id:crypto.randomUUID()})});
    review=null;render();tell('Plan approved.');
  });
  document.querySelectorAll('[data-revert]').forEach(b=>b.onclick=action(()=>{
    const s=state(),gymId=s.activeGym;
    const req={versions:s.versions,gymId,currentWeek:s.currentWeek,effectiveWeek:s.currentWeek,targetVersionId:b.dataset.revert,records:records(s)};
    let candidate;
    try{candidate=previewUndo(req);}catch{candidate=previewUndo({...req,effectiveWeek:s.currentWeek+1});}
    const changes=delta(gymPlan(s,gymId,candidate.effectiveWeek),candidate.plan);
    if(!changes.length){tell('That version matches the current plan.');return;}
    review={...candidate,changes};render();
  }));
}
