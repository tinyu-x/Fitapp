import { createHash } from 'node:crypto';
import webPush from 'web-push';
import {body, failure, handler, json, need, supabase} from '../lib/http.mjs';
import {allowedEndpoint} from './subscribe.mjs';

export default handler(['POST'], async request => {
  const {invite,kind}=await body(request,1024)??{};
  if(typeof invite!=='string'||!/^[a-f0-9]{64}$/.test(invite)||!['workout','playful'].includes(kind))failure('Invalid invitation.',400);
  const uid=need('FITTRACK_ALLOWED_USER_ID');
  const filter='user_id=eq.'+encodeURIComponent(uid);
  const read=await supabase('/rest/v1/fittrack_v3_state?select=state&'+filter,{admin:true});
  if(!read.ok)failure('Could not check invitation.',503);
  const prefs=(await read.json())[0]?.state?.notifications;
  const hash=createHash('sha256').update(invite).digest('hex');
  if(prefs?.partnerHash!==hash)failure('This invitation is no longer active.',403);
  if(!prefs.enabled||need('FITTRACK_PUSH_ENABLED')!=='true')failure('Notifications are paused.',409);
  const now=new Date();
  const time=new Intl.DateTimeFormat('en-GB',{timeZone:prefs.timezone,hour:'2-digit',minute:'2-digit',hourCycle:'h23'}).format(now);
  const {quietStart:a,quietEnd:b}=prefs;
  if(a<b?time>=a&&time<b:a>b&&(time>=a||time<b))failure('Quiet hours are on. Try later.',409);
  const devices=await supabase('/rest/v1/fittrack_v3_push?select=subscription&'+filter,{admin:true});
  if(!devices.ok)failure('Could not check devices.',503);
  const targets=(await devices.json()).filter(d=>allowedEndpoint(d.subscription?.endpoint));
  if(!targets.length)failure('Your partner needs to enable notifications on their phone.',409);
  const slot='partner:'+Math.floor(now.getTime()/3600000);
  const claim=await supabase('/rest/v1/fittrack_v3_deliveries',{admin:true,method:'POST',data:{user_id:uid,delivery_id:slot}});
  if(claim.status===409)failure('A nudge was already sent this hour.',429);
  if(!claim.ok)failure('Could not schedule the nudge.',503);
  webPush.setVapidDetails(need('VAPID_SUBJECT'),need('VAPID_PUBLIC_KEY'),need('VAPID_PRIVATE_KEY'));
  const message=kind==='workout'?'Your partner says it’s time for a workout. You’ve got this!':'Your partner poked you. Your sneakers are waiting.';
  const payload=JSON.stringify({body:message,tag:slot,url:'./'});
  const sent=await Promise.allSettled(targets.map(d=>webPush.sendNotification(d.subscription,payload,{TTL:900,timeout:7000})));
  if(!sent.some(r=>r.status==='fulfilled')){
    await supabase('/rest/v1/fittrack_v3_deliveries?'+filter+'&delivery_id=eq.'+encodeURIComponent(slot),{admin:true,method:'DELETE'});
    failure('The push service could not accept the nudge.',502);
  }
  return json({ok:true});
});
