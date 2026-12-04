export function json(body,status=200){
  return new Response(JSON.stringify(body),{status,headers:{'Content-Type':'application/json','Cache-Control':'no-store'}});
}
export function need(name){
  if(!process.env[name])throw Object.assign(new Error('FitTrack service is not configured.'),{status:503});
  return process.env[name];
}
export function failure(message,status){throw Object.assign(new Error(message),{status});}
export function handler(methods,fn){
  return async request=>{
    try{
      if(!methods.includes(request.method))failure('Method not allowed.',405);
      return await fn(request);
    }catch(e){return json({error:e.status?e.message:'FitTrack could not complete the request.'},e.status??500);}
  };
}
export async function body(request,max=50000){
  const reader=request.body?.getReader();
  if(!reader)failure('JSON required.',400);
  let size=0;
  const decoder=new TextDecoder();
  let value='';
  for(;;){
    const {done,value:bytes}=await reader.read();
    if(done)break;
    size+=bytes.length;
    if(size>max){await reader.cancel();failure('Request is too large.',413);}
    value+=decoder.decode(bytes,{stream:true});
  }
  try{return JSON.parse(value+decoder.decode());}catch{failure('Invalid JSON.',400);}
}
export async function supabase(path,{token,admin=false,method='GET',data,prefer}={}){
  const key=need(admin?'SUPABASE_SERVICE_ROLE_KEY':'SUPABASE_PUBLISHABLE_KEY');
  const headers={apikey:key,Authorization:'Bearer '+(token??key)};
  if(data!==undefined)headers['Content-Type']='application/json';
  if(prefer)headers.Prefer=prefer;
  return fetch(need('SUPABASE_URL').replace(/\/$/,'')+path,{method,headers,body:data===undefined?undefined:JSON.stringify(data),signal:AbortSignal.timeout(10000)});
}
export async function identity(request){
  const token=/^Bearer ([^\s]+)$/i.exec(request.headers.get('authorization')??'')?.[1];
  if(!token)failure('Sign in to continue.',401);
  const r=await supabase('/auth/v1/user',{token});
  if(!r.ok)failure('Sign in again to continue.',401);
  const user=await r.json();
  if(typeof user.id!=='string'||!user.id)failure('Sign in again to continue.',401);
  return {token,user};
}
export async function gemini(prompt,structured=false){
  const model=need('GEMINI_MODEL');
  if(!/^[a-z0-9.-]+$/i.test(model))failure('Gemini model configuration is invalid.',503);
  const request=(selected)=>fetch('https://generativelanguage.googleapis.com/v1beta/models/'+selected+':generateContent',{
    method:'POST',headers:{'Content-Type':'application/json','x-goog-api-key':need('GEMINI_API_KEY')},
    body:JSON.stringify({contents:[{parts:[{text:prompt}]}],generationConfig:{maxOutputTokens:4096,...(structured?{responseMimeType:'application/json'}:{})}}),
    signal:AbortSignal.timeout(8000)
  });
  let r=await request(model);
  if(r.status===503){
    await new Promise(resolve=>setTimeout(resolve,700));
    r=await request(model==='gemini-3.5-flash-lite'?model:'gemini-3.5-flash-lite');
  }
  if(!r.ok){
    const details={
      400:'Gemini rejected the request. Check the model configuration.',
      401:'Gemini rejected the API key. Check the key in Netlify.',
      403:'Google denied access to Gemini. Check the API key and project permissions.',
      404:'The configured Gemini model is unavailable to this project.',
      429:'Gemini quota reached. Try again later.'
    };
    console.error('Gemini request failed with HTTP '+r.status);
    failure(details[r.status]??'Gemini is temporarily unavailable (HTTP '+r.status+').',r.status===429?429:502);
  }
  const out=await r.json();
  return out.candidates?.[0]?.content?.parts?.filter(p=>!p.thought).map(p=>p.text??'').join('')??'';
}
