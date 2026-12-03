import {test} from 'node:test';
import assert from 'node:assert/strict';
import {gemini} from '../netlify/lib/http.mjs';

test('retries a temporary Gemini 503 once',async t=>{
  const oldModel=process.env.GEMINI_MODEL,oldKey=process.env.GEMINI_API_KEY;
  process.env.GEMINI_MODEL='model';process.env.GEMINI_API_KEY='test';
  t.after(()=>{if(oldModel===undefined)delete process.env.GEMINI_MODEL;else process.env.GEMINI_MODEL=oldModel;if(oldKey===undefined)delete process.env.GEMINI_API_KEY;else process.env.GEMINI_API_KEY=oldKey;});
  let calls=0;
  t.mock.method(globalThis,'fetch',async()=>++calls===1?new Response('',{status:503}):Response.json({candidates:[{content:{parts:[{text:'ok'}]}}]}));
  assert.equal(await gemini('hello'),'ok');
  assert.equal(calls,2);
});
