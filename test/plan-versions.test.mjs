import { test } from 'node:test';
import assert from 'node:assert/strict';
import { previewPlanChange, approvePlanChange, planForWeek, previewUndo } from '../public/src/plan-versions.mjs';
const original = [{id:'mon',exercises:[{id:'a',name:'Press'},{id:'b',name:'Row'}]}];
const versions = [{id:'v1',gymId:'g',effectiveWeek:1,sequence:1,plan:original}];
const records = [{week:3,gymId:'g',exerciseId:'a',values:{done:true}}];
const args = {versions,gymId:'g',currentWeek:3,effectiveWeek:3,records};
test('requires approval and preserves past weeks and recorded workouts', () => {
  const proposal = previewPlanChange({...args, plan:[{id:'mon',exercises:[original[0].exercises[0],{id:'c',name:'Pulldown'}]}]});
  assert.equal(versions.length,1);
  const updated = approvePlanChange({versions,proposal,currentWeek:3,records,id:'v2'});
  assert.equal(planForWeek(updated,'g',2).id,'v1');
  assert.equal(planForWeek(updated,'g',3).id,'v2');
  assert.equal(records[0].exerciseId,'a');
  assert.throws(()=>previewPlanChange({...args,effectiveWeek:2,plan:original}));
});
test('protects completed exercises and prevents stale approvals', () => {
  assert.throws(()=>previewPlanChange({...args,plan:[{id:'mon',exercises:[{id:'a',name:'Changed'}]}]}));
  const proposal = previewPlanChange({...args, plan:original});
  const updated = approvePlanChange({versions,proposal,currentWeek:3,records,id:'v2'});
  assert.throws(()=>approvePlanChange({versions:updated,proposal,currentWeek:3,records,id:'v3'}));
  const undo = previewUndo({versions:updated,gymId:'g',currentWeek:3,effectiveWeek:3,targetVersionId:'v1',records});
  assert.equal(approvePlanChange({versions:updated,proposal:undo,currentWeek:3,records,id:'v3'}).length,3);
});

test('unchanged plan survives a background sync while real changes are detected', async ()=>{
  const {samePlan}=await import('../public/src/plan-versions.mjs');
  const plan=[{id:0,exercises:[{id:'a',name:'Press',sets:3,reps:'8',cue:''}]}];
  const copied=structuredClone(plan);
  assert.equal(samePlan(plan,copied),true);
  copied[0].exercises[0].sets=4;
  assert.equal(samePlan(plan,copied),false);
});
