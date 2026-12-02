import {body,failure,handler,identity,json,supabase} from '../lib/http.mjs';
export default handler(['GET','POST'],async request=>{
  const {user,token}=await identity(request);
  if(request.method==='GET'){
    const r=await supabase('/rest/v1/fittrack_v3_state?select=state,revision&user_id=eq.'+encodeURIComponent(user.id),{token});
    if(!r.ok)failure('Cloud sync is unavailable.',502);
    return json((await r.json())[0]??{revision:0});
  }
  const {state,revision}=await body(request,3500000)??{};
  if(!Number.isSafeInteger(revision)||revision<0||state?.schema!==3)failure('Invalid sync request.',400);
  const r=await supabase('/rest/v1/rpc/fittrack_v3_save',{token,method:'POST',data:{expected:revision,next_state:state}});
  if(r.status===409)failure('Another device synced first. Retry to check the latest version.',409);
  if(!r.ok)failure('Backup rejected. The local copy is still available.',422);
  return json({revision:await r.json()});
});
