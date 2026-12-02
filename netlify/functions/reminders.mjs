import webPush from 'web-push';
import { gemini,json,need,supabase } from '../lib/http.mjs';
import {message,reminder} from '../lib/reminders.mjs';
import {allowedEndpoint} from './subscribe.mjs';

export const config={schedule:'*/15 * * * *'};
export default async function(request){
  // Netlify's scheduled functions are invoked internally on the published deploy.
  const payload=await request.json().catch(()=>null);
  if(typeof payload?.next_run!=='string')return json({error:'Unavailable.'},404);
  if(process.env.FITTRACK_PUSH_ENABLED!=='true')return json({enabled:false});
  webPush.setVapidDetails(need('VAPID_SUBJECT'),need('VAPID_PUBLIC_KEY'),need('VAPID_PRIVATE_KEY'));
  const uid=need('FITTRACK_ALLOWED_USER_ID');
  const filter='user_id=eq.'+encodeURIComponent(uid);
  const [saved,devices,recent]=await Promise.all([
    supabase('/rest/v1/fittrack_v3_state?select=state&'+filter,{admin:true}),
    supabase('/rest/v1/fittrack_v3_push?select=endpoint,subscription&'+filter,{admin:true}),
    supabase('/rest/v1/fittrack_v3_deliveries?select=delivery_id&'+filter+'&created_at=gte.'+
      encodeURIComponent(new Date(Date.now()-4*3600000).toISOString()),{admin:true})
  ]);
  if(!saved.ok||!devices.ok||!recent.ok)return json({error:'Could not read push settings.'},502);
  const s=(await saved.json())[0]?.state, targets=(await devices.json()).filter(d=>allowedEndpoint(d.endpoint));
  if(!s||!targets.length)return json({sent:0});
  const delivered=new Set((await recent.json()).map(r=>r.delivery_id));
  const notice=reminder(s,new Date(),delivered);
  if(!notice)return json({sent:0});
  const claim=await supabase('/rest/v1/fittrack_v3_deliveries',{admin:true,method:'POST',data:{user_id:uid,delivery_id:notice.key}});
  if(claim.status===409)return json({sent:0});
  if(!claim.ok)return json({error:'Could not claim a reminder.'},502);
  let copy=message(notice,s.notifications);
  if(s.notifications.personalized){
    try{
      const line=await gemini('Write one short FitTrack push message, under 120 characters. Keep the meaning. Do not invent data. Style: '+s.notifications.tone+'. Message: '+copy);
      if(line.trim())copy=line.trim().slice(0,120);
    }catch{}
  }
  const url=notice.kind==='coach'?'./?tab=Coach':notice.kind==='weekly'||notice.kind==='record'?'./?tab=History&week='+notice.week:'./?week='+notice.week+'&day='+notice.day;
  const results=await Promise.allSettled(targets.map(async target=>{
    try{
      await webPush.sendNotification(target.subscription,JSON.stringify({title:'FitTrack',body:copy,url,tag:notice.key}),{TTL:1800,timeout:7000});
    }catch(e){
      if([404,410].includes(e.statusCode)){
        await supabase('/rest/v1/fittrack_v3_push?'+filter+'&endpoint=eq.'+encodeURIComponent(target.endpoint),{admin:true,method:'DELETE'});
      }
      throw e;
    }
  }));
  return json({sent:results.filter(r=>r.status==='fulfilled').length});
}
