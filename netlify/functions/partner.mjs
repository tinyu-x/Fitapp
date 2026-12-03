import {createHash,randomBytes} from 'node:crypto';
import {body,failure,handler,identity,json,need,supabase} from '../lib/http.mjs';
import {allowedEndpoint} from './subscribe.mjs';

const query=value=>encodeURIComponent(value);
async function partnerOf(uid){
  const response=await supabase('/rest/v1/fittrack_partners?select=partner_id&user_id=eq.'+query(uid),{admin:true});
  if(!response.ok)failure('Partner service is unavailable.',503);
  return (await response.json())[0]?.partner_id;
}
export default handler(['GET','POST'],async request=>{
  const {user}=await identity(request);
  const uid=user.id;
  if(request.method==='GET'){
    const partner=await partnerOf(uid);
    if(!partner)return json({connected:false});
    const response=await supabase('/auth/v1/admin/users/'+query(partner),{admin:true});
    if(!response.ok)failure('Partner service is unavailable.',503);
    const info=await response.json();
    return json({connected:true,name:info.user?.email??info.email??'Partner'});
  }
  const data=await body(request,2048)??{};
  if(data.action==='invite'){
    if(await partnerOf(uid))failure('Disconnect your current partner first.',409);
    const code=randomBytes(32).toString('hex');
    const token_hash=createHash('sha256').update(code).digest('hex');
    const result=await supabase('/rest/v1/fittrack_partner_invites?on_conflict=owner_id',{admin:true,method:'POST',prefer:'resolution=merge-duplicates',data:{owner_id:uid,token_hash,created_at:new Date().toISOString()}});
    if(!result.ok)failure('Could not create invitation.',503);
    return json({code});
  }
  if(data.action==='accept'){
    if(typeof data.code!=='string'||!/^[a-f0-9]{64}$/.test(data.code))failure('Invalid invitation code.',400);
    const invite_hash=createHash('sha256').update(data.code).digest('hex');
    const result=await supabase('/rest/v1/rpc/fittrack_partner_accept',{admin:true,method:'POST',data:{invite_hash,accepting_user:uid}});
    if(!result.ok)failure('Invitation expired or one of you is already connected.',409);
    return json({ok:true});
  }
  if(data.action==='disconnect'){
    const result=await supabase('/rest/v1/rpc/fittrack_partner_disconnect',{admin:true,method:'POST',data:{requesting_user:uid}});
    if(!result.ok)failure('Could not disconnect.',503);
    return json({ok:true});
  }
  if(data.action!=='send'||!['workout','playful'].includes(data.kind))failure('Invalid request.',400);
  const partner=await partnerOf(uid);
  if(!partner)failure('Connect with a partner first.',403);
  const filter='user_id=eq.'+query(partner);
  const [saved,devices]=await Promise.all([
    supabase('/rest/v1/fittrack_v3_state?select=state&'+filter,{admin:true}),
    supabase('/rest/v1/fittrack_v3_push?select=subscription&'+filter,{admin:true})
  ]);
  if(!saved.ok||!devices.ok)failure('Notifications are unavailable.',503);
  const prefs=(await saved.json())[0]?.state?.notifications;
  if(!prefs?.enabled||need('FITTRACK_PUSH_ENABLED')!=='true')failure('Your partner has notifications paused.',409);
  const time=new Intl.DateTimeFormat('en-GB',{timeZone:prefs.timezone,hour:'2-digit',minute:'2-digit',hourCycle:'h23'}).format(new Date());
  const {quietStart:a,quietEnd:b}=prefs;
  if(a<b?time>=a&&time<b:a>b&&(time>=a||time<b))failure('Your partner has quiet hours on.',409);
  const targets=(await devices.json()).filter(d=>allowedEndpoint(d.subscription?.endpoint));
  if(!targets.length)failure('Your partner needs to enable notifications on their phone.',409);
  const {default:webPush}=await import('web-push');
  webPush.setVapidDetails(need('VAPID_SUBJECT'),need('VAPID_PUBLIC_KEY'),need('VAPID_PRIVATE_KEY'));
  const message=data.kind==='workout'?'Your partner says it’s time for a workout. You’ve got this!':'Your partner poked you. Your sneakers are waiting.';
  const payload=JSON.stringify({body:message,tag:'partner-'+randomBytes(8).toString('hex'),url:'./?tab=Settings'});
  const sent=await Promise.allSettled(targets.map(d=>webPush.sendNotification(d.subscription,payload,{TTL:900,timeout:7000})));
  if(!sent.some(r=>r.status==='fulfilled'))failure('The push service could not accept the nudge.',502);
  return json({ok:true});
});
