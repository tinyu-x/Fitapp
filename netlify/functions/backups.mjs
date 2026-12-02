import {failure,handler,identity,json,supabase} from '../lib/http.mjs';

export default handler(['GET'],async request=>{
  const {user,token}=await identity(request);
  const revision=new URL(request.url).searchParams.get('revision');
  if(revision!==null&&!/^[1-9]\d{0,9}$/.test(revision))failure('Invalid backup revision.',400);
  const filter='&user_id=eq.'+encodeURIComponent(user.id);
  const query=revision===null
    ? '?select=revision,saved_at&order=revision.desc&limit=12'
    : '?select=revision,saved_at,state&limit=1&revision=eq.'+revision;
  const result=await supabase('/rest/v1/fittrack_v3_backups'+query+filter,{token});
  if(!result.ok)failure('Cloud backups are unavailable.',502);
  const rows=await result.json();
  if(revision!==null&&!rows.length)failure('Backup is no longer available.',404);
  return json(revision===null?rows:rows[0]);
});
