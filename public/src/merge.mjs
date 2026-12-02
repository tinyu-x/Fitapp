function stable(value){
  if(Array.isArray(value))return '['+value.map(stable).join(',')+']';
  if(value&&typeof value==='object')return '{'+Object.keys(value).sort().filter(k=>value[k]!==undefined)
    .map(k=>JSON.stringify(k)+':'+stable(value[k])).join(',')+'}';
  return JSON.stringify(value);
}
export async function fingerprint(value){
  const bytes=new TextEncoder().encode(stable(value));
  const digest=await crypto.subtle.digest('SHA-256',bytes);
  return Array.from(new Uint8Array(digest),n=>n.toString(16).padStart(2,'0')).join('');
}
export async function baseline(state){
  const groups=['records','gyms','chat'];
  const entries=await Promise.all(groups.map(async k=>[k,Object.fromEntries(await Promise.all(
    Object.entries(state[k]).map(async ([id,value])=>[id,await fingerprint(value)])
  ))]));
  return {...Object.fromEntries(entries),settings:await fingerprint(settings(state)),versions:await fingerprint(state.versions)};
}
function settings(s){
  return {currentWeek:s.currentWeek,weekConfirmed:s.weekConfirmed,notifications:s.notifications};
}
export async function mergeStates(local,remote,base){
  const merged={...remote,activeGym:local.activeGym};
  const pick=(a,b,last,hashA,hashB)=>{
    if(hashA===hashB||hashB===last)return a;
    if(hashA===last)return b;
    throw Error('Sync paused because the same data changed on both devices. Export your local backup before restoring either copy.');
  };
  const [l,r]=await Promise.all([baseline(local),baseline(remote)]);
  for(const key of ['records','gyms','chat']){
    const entries=Object.keys({...remote[key],...local[key]}).map(id=>[id,
      pick(local[key][id],remote[key][id],base[key]?.[id],l[key][id],r[key][id])]);
    merged[key]=Object.fromEntries(entries.filter(([,v])=>v!==undefined));
  }
  Object.assign(merged,pick(settings(local),settings(remote),base.settings,l.settings,r.settings));
  merged.versions=pick(local.versions,remote.versions,base.versions,l.versions,r.versions);
  merged.events=[...new Map([...(remote.events??[]),...(local.events??[])].map(e=>[e.id,e])).values()].sort((a,b)=>a.at.localeCompare(b.at)).slice(-100);
  if(!merged.gyms[merged.activeGym]||merged.gyms[merged.activeGym].removedWeek){
    merged.activeGym=Object.keys(merged.gyms).find(id=>!merged.gyms[id].removedWeek);
    if(!merged.activeGym)throw Error('Gym changes conflict. Restore one gym before syncing.');
  }
  return merged;
}
