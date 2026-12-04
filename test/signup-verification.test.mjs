import {test} from 'node:test';
import assert from 'node:assert/strict';

test('signup verification requires six digits and saves only a valid session', async t => {
  const store=new Map();
  globalThis.localStorage={getItem:k=>store.get(k)??null,setItem:(k,v)=>store.set(k,v),removeItem:k=>store.delete(k)};
  t.after(()=>delete globalThis.localStorage);
  const calls=[];
  t.mock.method(globalThis,'fetch',async (url,options)=>{
    calls.push({url,body:options?.body&&JSON.parse(options.body)});
    if(url==='./api/config')return Response.json({url:'https://auth.example',key:'public'});
    return Response.json({access_token:'token',user:{id:'user-1',email:'user@example.test'}});
  });
  const {verifySignup,account}=await import('../public/src/cloud.mjs');
  await assert.rejects(verifySignup('user@example.test','123abc'),/six-digit/);
  assert.equal(calls.length,0);
  await verifySignup('user@example.test','012345');
  assert.deepEqual(calls[1].body,{email:'user@example.test',token:'012345',type:'email'});
  assert.equal(account().id,'user-1');
  assert.equal(JSON.parse(store.get('fittrack-cloud-session')).user.id,'user-1');
});
