import {test} from 'node:test';
import assert from 'node:assert/strict';

test('expired sessions load config without recursively refreshing', async t => {
  const store=new Map([['fittrack-cloud-session',JSON.stringify({user:{id:'user'},expires_at:1,refresh_token:'refresh'})]]);
  globalThis.localStorage={getItem:k=>store.get(k)??null,setItem:(k,v)=>store.set(k,v),removeItem:k=>store.delete(k)};
  t.after(()=>delete globalThis.localStorage);
  const requests=[];
  t.mock.method(globalThis,'fetch',async (url)=>{
    requests.push(url);
    if(url==='./api/config')return Response.json({url:'https://auth.example',key:'public'});
    if(url.includes('refresh_token'))return Response.json({user:{id:'user'},access_token:'new',refresh_token:'new',expires_at:Math.floor(Date.now()/1000)+3600});
    return Response.json({ok:true});
  });
  const cloud=await import('../public/src/cloud.mjs');
  cloud.initCloud();
  assert.deepEqual(await cloud.api('coach',{}),{ok:true});
  assert.deepEqual(requests,['./api/config','https://auth.example/auth/v1/token?grant_type=refresh_token','./api/coach']);
});
