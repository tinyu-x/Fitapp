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
  if(process.env.FITTRACK_ALLOWED_USER_ID && user.id!==process.env.FITTRACK_ALLOWED_USER_ID)failure('This account does not have access.',403);
  return {token,user};
}
export async function gemini(prompt,structured=false){
  const model=need('GEMINI_MODEL');
  if(!/^[a-z0-9.-]+$/i.test(model))failure('Gemini model configuration is invalid.',503);
  const r=await fetch('https://generativelanguage.googleapis.com/v1beta/models/'+model+':generateContent',{
    method:'POST',headers:{'Content-Type':'application/json','x-goog-api-key':need('GEMINI_API_KEY')},
    body:JSON.stringify({contents:[{parts:[{text:prompt}]}],generationConfig:{maxOutputTokens:4096,...(structured?{responseMimeType:'application/json'}:{})}}),
    signal:AbortSignal.timeout(22000)
  });
  if(!r.ok)failure(r.status===429?'Gemini quota reached. Try again later.':'Gemini is temporarily unavailable.',r.status===429?429:502);
  const out=await r.json();
  return out.candidates?.[0]?.content?.parts?.filter(p=>!p.thought).map(p=>p.text??'').join('')??'';
}
