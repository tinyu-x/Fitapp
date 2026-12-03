import {test} from 'node:test';
import assert from 'node:assert/strict';
import partner from '../netlify/functions/partner.mjs';

test('partner nudges require a signed-in connected account',async t=>{
  const values={SUPABASE_URL:'https://db.example',SUPABASE_PUBLISHABLE_KEY:'public',SUPABASE_SERVICE_ROLE_KEY:'private'};
  const old=Object.fromEntries(Object.keys(values).map(k=>[k,process.env[k]]));
  Object.assign(process.env,values);
  t.after(()=>{for(const [key,value] of Object.entries(old)){if(value===undefined)delete process.env[key];else process.env[key]=value;}});
  t.mock.method(globalThis,'fetch',async url=>{
    if(url.endsWith('/auth/v1/user'))return Response.json({id:'user-a'});
    if(url.includes('fittrack_partners'))return Response.json([]);
    throw Error('Unexpected request '+url);
  });
  const request=()=>new Request('https://fittrack.test/api/partner',{method:'POST',headers:{Authorization:'Bearer valid'},body:JSON.stringify({action:'send',kind:'playful'})});
  assert.equal((await partner(request())).status,403);
  assert.equal((await partner(new Request('https://fittrack.test/api/partner'))).status,401);
});
