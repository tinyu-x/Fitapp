import {body,failure,handler,identity,json,supabase} from '../lib/http.mjs';

export function allowedEndpoint(endpoint){
  if(typeof endpoint!=='string'||endpoint.length>2048)return false;
  let url;
  try{url=new URL(endpoint);}catch{return false;}
  return url.protocol==='https:'&&!url.username&&!url.password&&!url.port&&
    (['fcm.googleapis.com','updates.push.services.mozilla.com','push.services.mozilla.com','web.push.apple.com','wns2-par02p.notify.windows.com'].includes(url.hostname));
}
export default handler(['POST'],async request=>{
  const {user}=await identity(request);
  const {subscription:s}=await body(request,5000)??{};
  if(!allowedEndpoint(s?.endpoint)||!/^[A-Za-z0-9_-]{87}$/.test(s?.keys?.p256dh)||!/^[A-Za-z0-9_-]{22}$/.test(s?.keys?.auth))failure('Unsupported push subscription.',400);
  const r=await supabase('/rest/v1/fittrack_v3_push?on_conflict=user_id,endpoint',{admin:true,method:'POST',
    prefer:'resolution=merge-duplicates',data:{user_id:user.id,endpoint:s.endpoint,subscription:{endpoint:s.endpoint,keys:{p256dh:s.keys.p256dh,auth:s.keys.auth}}}});
  if(!r.ok)failure('Push subscription could not be saved.',502);
  return json({ok:true});
});
