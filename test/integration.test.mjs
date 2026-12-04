import {test} from 'node:test';
import assert from 'node:assert/strict';
import {loadState,progress,originalPlan,recordKey,saveRecord,storageKey,validState} from '../public/src/state.mjs';
import {baseline,mergeStates} from '../public/src/merge.mjs';
import {reminder} from '../netlify/lib/reminders.mjs';
import coach from '../netlify/functions/coach.mjs';
import sync from '../netlify/functions/sync.mjs';

function setup(data={}){
  const map=new Map([['fittrack-v2',JSON.stringify(data)]]);
  return {getItem:k=>map.get(k)??null,setItem:(k,v)=>map.set(k,v)};
}
const lift=originalPlan()[0].exercises[0];
test('upgrade reads V1 records without changing the V1 store',()=>{
  const storage=setup({'3-0-0':{weight:'80',reps:'10, 11',done:true}});
  const previous=storage.getItem('fittrack-v2'), state=loadState(storage);
  const r=state.records[recordKey(3,'legacy-default',lift.id)];
  assert.equal(r.exerciseSnapshot.name,'Standing cable chest press');
  assert.equal(r.values.weight,'80');
  assert.equal(state.currentWeek,3);
  storage.setItem(storageKey,JSON.stringify(state));
  assert.equal(loadState(storage).records[recordKey(3,'legacy-default',lift.id)].values.reps,'10, 11');
  assert.equal(storage.getItem('fittrack-v2'),previous);
  assert.throws(()=>saveRecord(state,2,'legacy-default',0,lift,'done',true));
});
test('separate offline records merge, conflicting records pause',async()=>{
  const base=loadState(setup()), gym='legacy-default', row=originalPlan()[0].exercises[1];
  const local=saveRecord(base,1,gym,0,lift,'weight','25').state;
  const remote=saveRecord(base,1,gym,0,row,'weight','50').state;
  const common=await baseline(base), merged=await mergeStates(local,remote,common);
  assert.equal(Object.keys(merged.records).length,2);
  const conflict=saveRecord(base,1,gym,0,lift,'weight','30').state;
  await assert.rejects(mergeStates(local,conflict,common),/same data changed/);
});
test('gym switching keeps combined progress and separate weights',()=>{
  let s=loadState(setup());
  s.gyms.second={name:'Campus',equipment:[]};
  s.versions.push({...s.versions[0],id:'second',gymId:'second'});
  s=saveRecord(s,1,'legacy-default',0,lift,'weight','25').state;
  s=saveRecord(s,1,'legacy-default',0,lift,'done',true).state;
  s=saveRecord(s,1,'second',0,lift,'weight','75').state;
  s=saveRecord(s,1,'second',0,originalPlan()[0].exercises[1],'done',true).state;
  assert.equal(progress(s,1).count,2);
  assert.equal(s.records[recordKey(1,'second',lift.id)].values.weight,'75');
  assert.equal(s.records[recordKey(1,'legacy-default',lift.id)].values.weight,'25');
});
test('notifications respect quiet hours and completed routines',()=>{
  let s=loadState(setup());
  s.weekConfirmed=true;
  s.notifications={...s.notifications,timezone:'UTC',enabled:true};
  const now=new Date('2026-11-30T18:03:00Z');
  assert.equal(reminder(s,now).kind,'daily');
  assert.equal(reminder(s,new Date('2026-11-30T22:05:00Z')),null);
  for(const e of originalPlan()[0].exercises)s=saveRecord(s,1,'legacy-default',0,e,'done',true).state;
  assert.equal(reminder(s,now),null);
});
test('authenticated coach calls Gemini without returning its key, and sync refuses stale writes',async t=>{
  const values={SUPABASE_URL:'https://supabase.example',SUPABASE_PUBLISHABLE_KEY:'public-example',
    SUPABASE_SERVICE_ROLE_KEY:'admin-example',GEMINI_API_KEY:'gemini-private-example',GEMINI_MODEL:'test-model',FITTRACK_ALLOWED_USER_ID:'original-owner'};
  const old=Object.fromEntries(Object.keys(values).map(k=>[k,process.env[k]]));
  Object.assign(process.env,values);
  t.after(()=>{for(const [k,v] of Object.entries(old)){if(v===undefined)delete process.env[k];else process.env[k]=v;}});
  t.mock.method(globalThis,'fetch',async (url,options)=>{
    if(url.endsWith('/auth/v1/user'))return Response.json({id:'test-user'});
    if(url.endsWith('fittrack_v3_coach_quota'))return Response.json(true);
    if(url.endsWith('fittrack_v3_save'))return Response.json({}, {status:409});
    assert.equal(options.headers['x-goog-api-key'],'gemini-private-example');
    return Response.json({candidates:[{content:{parts:[{text:'{"reply":"Try a small increase","operations":[]}'}]}}]});
  });
  assert.equal((await coach(new Request('https://fittrack.test/api/coach',{method:'POST',body:'{}'}))).status,401);
  const headers={Authorization:'Bearer valid'};
  const result=await coach(new Request('https://fittrack.test/api/coach',{method:'POST',headers,body:JSON.stringify({message:'Progression advice'})}));
  assert.deepEqual(await result.json(),{reply:'Try a small increase',operations:[]});
  assert.equal((await sync(new Request('https://fittrack.test/api/sync',{method:'POST',headers,body:'{"state":{"schema":3},"revision":2}'}))).status,409);
});

test('scheduled workouts contribute to a streak across rest days',async ()=>{
  const {stats,personalRecords}=await import('../public/src/state.mjs');
  let s=loadState(setup());
  for(const day of originalPlan())for(const e of day.exercises)s=saveRecord(s,1,'legacy-default',day.id,e,'done',true).state;
  assert.equal(stats(s).streak,5);
  s={...s,currentWeek:2};
  assert.equal(stats(s).streak,5);
  s=saveRecord(s,2,'legacy-default',0,lift,'weight','60').state;
  for(const e of originalPlan()[0].exercises)s=saveRecord(s,2,'legacy-default',0,e,'done',true).state;
  assert.equal(stats(s).streak,6);
  assert.equal(personalRecords(s)[0].weight,60);
});

test('reminders follow a custom weekday and specific date',()=>{
  let s=loadState(setup());
  s.weekConfirmed=true;
  s.notifications={...s.notifications,enabled:true,timezone:'UTC',reminder:'18:00',quietStart:'22:00',quietEnd:'08:00'};
  s.gyms[s.activeGym].schedule={1:{0:{weekday:'Sat',date:'2026-12-05'}}};
  assert.notEqual(reminder(s,new Date('2026-11-30T18:05:00Z'))?.day,0);
  assert.equal(reminder(s,new Date('2026-12-05T18:05:00Z'))?.day,0);
  assert.notEqual(reminder(s,new Date('2026-12-12T18:05:00Z'))?.day,0);
});

test('calorie values remain separate from existing workout fields',()=>{
  let s=loadState(setup());
  s=saveRecord(s,1,'legacy-default',0,lift,'weight','45').state;
  s=saveRecord(s,1,'legacy-default',0,lift,'calories','41').state;
  const record=Object.values(s.records)[0];
  assert.equal(record.values.weight,'45');
  assert.equal(record.values.calories,'41');
  assert.ok(validState(s));
});
