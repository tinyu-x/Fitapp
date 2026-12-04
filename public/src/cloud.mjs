import { baseline,fingerprint,mergeStates } from './merge.mjs';
let config;
let session;
let running;
let pending = false;
const sessionKey='fittrack-cloud-session';
const linkKey='fittrack-cloud-link';

export async function api(path, data) {
  const token= path !== 'config' && session && (await authSession()).access_token;
  const response=await fetch('./api/'+path,{
    method:data===undefined?'GET':'POST', cache:'no-store',
    headers:{...(token?{Authorization:'Bearer '+token}:{}),...(data===undefined?{}:{'Content-Type':'application/json'})},
    body:data===undefined?undefined:JSON.stringify(data)
  });
  const result=await response.json().catch(()=>({}));
  if(!response.ok) throw Error(result.error||'The service is unavailable.');
  return result;
}
async function auth(path, values) {
  config ??= await api('config');
  const response=await fetch(config.url+'/auth/v1/'+path,{method:'POST',
    headers:{apikey:config.key,'Content-Type':'application/json'},body:JSON.stringify(values)});
  const result=await response.json();
  if(!response.ok) {
    if(result.code==='email_address_not_authorized')throw Error('Account confirmation email is not configured yet. Please contact the app owner.');
    throw Error(result.msg||result.message||result.error_description||'Could not sign in.');
  }
  return result;
}
function setSession(s) {
  if(s?.user?.id) {
    const link=readLink();
    if(link && link.user!==s.user.id) throw Error('This device is already linked to a different Gymora account.');
    localStorage.setItem(sessionKey,JSON.stringify(s));
    session=s;
  }
}
export function readLink(){return JSON.parse(localStorage.getItem(linkKey)||'null');}
export const account=()=>session?.user;
let refresh;
async function authSession() {
  if (session.expires_at*1000-Date.now()>60000) return session;
  refresh??=auth('token?grant_type=refresh_token',{refresh_token:session.refresh_token})
    .then(s=>{setSession(s);return session;}).finally(()=>{refresh=null;});
  return refresh;
}
export function initCloud(){session=JSON.parse(localStorage.getItem(sessionKey)||'null');}
export async function login(email,password,signup) {
  const s=await auth(signup?'signup':'token?grant_type=password',{email,password});
  if(!s.access_token) return false;
  setSession(s);
  return true;
}
export async function verifySignup(email,token){
  if(!/^[0-9]{6}$/.test(token))throw Error('Enter the six-digit code from your email.');
  const result=await auth('verify',{email,token,type:'email'});
  if(!result.access_token || !result.user?.id)throw Error('The code could not be verified. Try again.');
  setSession(result);
}
export function logout(){session=undefined;localStorage.removeItem(sessionKey);}
export async function sync(read, write, status) {
  if(!session) return;
  if(running){pending=true;return running;}
  running=(async()=>{
    do {
      pending=false;
      const current=read();
      const digest=await fingerprint(current);
      const link=readLink();
      const cloud=await api('sync');
      const revision=cloud.revision??0;
      if(!session)return;
      let next=current;
      if(cloud.state && (!link || revision!==link.revision)){
        if(await fingerprint(cloud.state)===digest){await markSaved(revision,current);status('Synced');continue;}
        if(!link && Object.keys(current.records).length===0 && current.versions.length===1 && !current.weekConfirmed && read()===current){
          write(cloud.state);await markSaved(revision,cloud.state);status('Synced');continue;
        }
        if(link && link.saved===digest && read()===current){
          write(cloud.state);await markSaved(revision,cloud.state);status('Synced');continue;
        }
        if(!link?.base){
          status('Sync paused because cloud and device data differ. Export a backup before choosing a version.');
          return;
        }
        next=await mergeStates(current,cloud.state,link.base);
        if(read()!==current){pending=true;continue;}
        write(next);
      }
      if(link?.saved===digest && revision===link.revision){status('Synced');continue;}
      const result=await api('sync',{state:next,revision});
      if(!session)return;
      await markSaved(result.revision,next);
      status('Synced');
    } while(pending);
  })().catch(e=>status(e.message)).finally(()=>{running=null;});
  return running;
}
async function markSaved(revision,s){
  const id=session?.user.id;
  const [saved,base]=await Promise.all([fingerprint(s),baseline(s)]);
  if(id&&session?.user.id===id)localStorage.setItem(linkKey,JSON.stringify({user:id,revision,saved,base}));
}
export async function useCloud(write){
  const cloud=await api('sync');
  if(!cloud.state)throw Error('There is no cloud backup.');
  write(cloud.state);
  await markSaved(cloud.revision,cloud.state);
}
