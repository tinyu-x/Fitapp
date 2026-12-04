import { $,action,commit,esc,render,state,status,syncNow,tell } from './app.mjs';
import { account,api,login,logout,useCloud,verifySignup } from './cloud.mjs';
import { gymPlan,kinds,originalPlan } from './state.mjs';
import { download,guide } from './retained.mjs';
const kindNames=['Daily workout','Missed workout','Incomplete workout','Follow-up','Personal records','Weekly summary','Coach insights','Recovery','HIIT'];
const options=(values,selected)=>values.map(x=>`<option ${x===selected?'selected':''}>${x}</option>`).join('');
const distance=(a,b)=>Math.hypot((a.latitude-b.latitude)*111,
  (a.longitude-b.longitude)*111*Math.cos(a.latitude*Math.PI/180));
function locate(){
  if(!navigator.geolocation)return Promise.reject(Error('Location unavailable.'));
  return new Promise((resolve,reject)=>navigator.geolocation.getCurrentPosition(
    p=>resolve({latitude:p.coords.latitude,longitude:p.coords.longitude}),
    ()=>reject(Error('Location unavailable. You can still select a gym manually.')),
    {timeout:10000}
  ));
}
export function settingsView(){
  const s=state(),g=s.gyms[s.activeGym],n=s.notifications;
  return `<div class="settings-heading"><h2>Settings</h2><p>Make Gymora work for you.</p></div><section class="glass"><h3>Appearance</h3><label>Theme<select id="appearance">${options(["System","Light","Dark"],localStorage.getItem("fittrack-appearance")||"System")}</select></label></section><section class="glass"><h3>Training week</h3>
    <p>Week ${s.currentWeek} is the active logging week. Advancing makes earlier weeks read only.</p>
    ${s.weekConfirmed?'':'<button id="confirmWeek">Confirm this week</button>'}
    <button id="advance">Start week ${s.currentWeek+1}</button></section>
    <section class="glass"><h3>Gym profile</h3>
    <form id="gymForm"><label>Gym name<input name="name" required maxlength="60" value="${esc(g.name)}"></label>
    <button name="operation" value="rename">Rename</button> <button name="operation" value="add">Create gym</button></form>
    <button class="danger" id="deleteGym">Delete gym profile</button>
    ${Object.entries(s.gyms).some(([,g])=>g.removedWeek)?`<details><summary>Deleted gyms</summary>${Object.entries(s.gyms).filter(([,g])=>g.removedWeek).map(([id,g])=>`<div class="row between"><span>${esc(g.name)}</span><button data-restore-gym="${esc(id)}">Restore</button></div>`).join('')}</details>`:''}
    <h3 class="spaced">Equipment</h3>
    ${g.equipment.map((item,i)=>`<div class="history row between"><span>${esc(item.name)}</span>${item.photo&&/^data:image\/jpeg;base64,[A-Za-z0-9+/=]+$/.test(item.photo)?`<img class="equipment-photo" src="${item.photo}" alt="">`:''}<button data-rm="${i}">Remove</button></div>`).join('')}
    <form id="equipment"><label>Equipment name<input required name="name" maxlength="70"></label><label>Optional photo<input name="photo" type="file" accept="image/*"></label>
    <button>Add equipment</button></form>
    <p class="muted">Save a location to your gym profiles to get a suggestion on request.</p>
    <button id="setLocation">${g.location?'Update':'Save'} this gym’s location</button> <button id="suggest">Suggest nearby gym</button>
    ${g.location?'<button id="clearLocation">Clear saved location</button>':''}</section>
    <section class="glass"><h3>Account &amp; sync</h3><p id="syncStatus" role="status"></p>
    ${account()?`<p>${esc(account().email)}</p><button id="sync">Sync now</button> <button id="logout">Sign out</button>
    <details><summary>Recover a cloud backup</summary><button id="loadCloud">Download local backup and load cloud copy</button>
    <button id="listBackups">Find older backups</button><div id="olderBackups"></div></details>`:
    '<form id="account"><label>Email<input name="email" type="email" autocomplete="email" required></label><label>Password<input name="password" type="password" autocomplete="current-password" required minlength="8"></label><button name="operation" value="login">Sign in</button> <button name="operation" value="signup">Create account</button></form><p id="authFeedback" role="status"></p><details id="verifyDetails"><summary>Enter verification code</summary><form id="verifyAccount"><label>Email<input name="email" type="email" autocomplete="email" required></label><label>Six-digit code<input name="code" inputmode="numeric" autocomplete="one-time-code" pattern="[0-9]{6}" maxlength="6" required></label><button>Verify email</button></form><p id="verifyFeedback" role="status"></p></details>'}</section>
    <section class="glass"><h3>Couples connection</h3>
    ${account()?'<div id="partnerStatus" role="status">Checking connection…</div><div id="partnerControls"></div>':'<p>Sign in to connect with your partner.</p>'}
    </section>
    <section class="glass"><h3>Notifications</h3><form id="notifications">
    <label>Personality<select name="tone">${options(['Quirky','Friendly','Professional','Strict'],n.tone)}</select></label>
    <label>Frequency<select name="frequency">${options(['Minimal','Balanced','Extra','Chaos'],n.frequency)}</select></label>
    <div class="fields"><label>Reminder<input name="reminder" type="time" value="${esc(n.reminder)}" required></label>
    <label>Quiet from<input name="quietStart" type="time" value="${esc(n.quietStart)}" required></label>
    <label>Until<input name="quietEnd" type="time" value="${esc(n.quietEnd)}" required></label></div>
    <div class="choices">${kinds.map((k,i)=>`<label><input type="checkbox" name="${k}" ${n.kinds[k]?'checked':''}>${kindNames[i]}</label>`).join('')}</div>
    <label class="choices"><input type="checkbox" name="personalized" ${n.personalized?'checked':''}> Allow Gemini to write occasional reminder messages</label>
    <button class="primary">Save preferences</button></form>
    <p class="muted">${n.enabled?'Account notifications enabled.':'Account notifications disabled.'} Enable push on each device where you want alerts.</p>
    <button id="enablePush" ${account()?'':'disabled'}>Enable on this device</button>
    <button id="disablePush" ${account()?'':'disabled'}>Pause account notifications</button></section>`+guide;
}
async function photo(file){
  if(!file?.size)return undefined;
  if(file.size>15000000)throw Error('Choose an image under 15 MB.');
  const url=URL.createObjectURL(file);
  try{
    const img=new Image();img.src=url;await img.decode();
    const canvas=document.createElement('canvas'), scale=Math.min(1,480/Math.max(img.width,img.height));
    canvas.width=Math.max(1,Math.round(img.width*scale));canvas.height=Math.max(1,Math.round(img.height*scale));
    canvas.getContext('2d').drawImage(img,0,0,canvas.width,canvas.height);
    return canvas.toDataURL('image/jpeg',.65);
  }finally{URL.revokeObjectURL(url);}
}
function gymEdit(id,changes){
  const s=state();commit({...s,gyms:{...s.gyms,[id]:{...s.gyms[id],...changes}}});render();
}
export function bindSettings(){
  if(account())loadPartner();
  $('appearance').onchange=e=>{
    localStorage.setItem('fittrack-appearance',e.target.value);
    render();
  };
  $('deleteGym').onclick=action(()=>{
    const s=state(),id=s.activeGym;
    if(!confirm('Delete '+s.gyms[id].name+' from your gym list? Workout history is kept. You can restore it in Settings.'))return;
    const gyms={...s.gyms,[id]:{...s.gyms[id],removedWeek:s.currentWeek}};
    let activeGym=Object.keys(gyms).find(key=>!gyms[key].removedWeek);
    let versions=s.versions;
    if(!activeGym){
      activeGym=crypto.randomUUID();
      gyms[activeGym]={name:'My gym',equipment:[]};
      versions=[...versions,{id:crypto.randomUUID(),gymId:activeGym,sequence:1,effectiveWeek:s.currentWeek,plan:originalPlan()}];
    }
    commit({...s,gyms,activeGym,versions});render();
  });
  document.querySelectorAll('[data-restore-gym]').forEach(b=>b.onclick=action(()=>gymEdit(b.dataset.restoreGym,{removedWeek:null})));
  if($('confirmWeek'))$('confirmWeek').onclick=action(()=>{commit({...state(),weekConfirmed:true});render();});
  $('advance').onclick=action(()=>{
    const s=state();
    if(confirm(`Start Week ${s.currentWeek+1}? Week ${s.currentWeek} will become read only.`)){
      commit({...s,currentWeek:s.currentWeek+1,weekConfirmed:true});
      location.search='?week='+(s.currentWeek+1);
    }
  });
  $('gymForm').onsubmit=action(e=>{
    e.preventDefault();const name=new FormData(e.target).get('name').trim(),s=state();
    if(!name)throw Error('Enter a gym name.');
    if(e.submitter?.value!=='add'){gymEdit(s.activeGym,{name});return;}
    const id=crypto.randomUUID();
    const seed=structuredClone(gymPlan(s,s.activeGym,s.currentWeek));
    commit({...s,gyms:{...s.gyms,[id]:{name,equipment:[]}},activeGym:id,
      versions:[...s.versions,{id:crypto.randomUUID(),gymId:id,sequence:1,effectiveWeek:s.currentWeek,plan:seed}]});
    render();
  });
  $('equipment').onsubmit=action(async e=>{
    e.preventDefault();const data=new FormData(e.target),id=state().activeGym;
    const name=data.get('name').trim();
    if(!name)throw Error('Enter the equipment name.');
    const image=await photo(data.get('photo'));
    gymEdit(id,{equipment:[...state().gyms[id].equipment,{name,photo:image}]});
  });
  document.querySelectorAll('[data-rm]').forEach(b=>b.onclick=action(()=>{
    const s=state();gymEdit(s.activeGym,{equipment:s.gyms[s.activeGym].equipment.filter((_,i)=>i!==Number(b.dataset.rm))});
  }));
  $('setLocation').onclick=action(async ()=>{
    const gym=state().activeGym;
    if(confirm('Save your current location to this gym profile? It will sync if cloud backup is enabled.'))gymEdit(gym,{location:await locate()});
  });
  if($('clearLocation'))$('clearLocation').onclick=action(()=>gymEdit(state().activeGym,{location:null}));
  $('suggest').onclick=action(async ()=>{
    const point=await locate(),s=state();
    const match=Object.entries(s.gyms).filter(([,g])=>!g.removedWeek&&g.location).map(([id,g])=>({id,km:distance(point,g.location)})).sort((a,b)=>a.km-b.km)[0];
    if(!match||match.km>1){tell('No saved gym is within one kilometer.');return;}
    if(confirm(`Switch to ${s.gyms[match.id].name}?`)){commit({...s,activeGym:match.id});render();}
  });
  if($('account'))$('account').onsubmit=action(async e=>{
    e.preventDefault();const data=new FormData(e.target);
    const feedback=$('authFeedback');
    const signup=e.submitter?.value==='signup';
    feedback.textContent=signup?'Creating account…':'Signing in…';
    try{
      if(!await login(data.get('email').trim(),data.get('password'),signup)){
        feedback.textContent='Check your inbox for a confirmation message.';
        $('verifyDetails').open=true;$('verifyAccount').elements.email.value=data.get('email').trim();return;
      }
    }catch(error){feedback.textContent=error.message;return;}
    render();await syncNow();
  });
  if($('verifyAccount'))$('verifyAccount').onsubmit=action(async e=>{
    e.preventDefault();const data=new FormData(e.target),feedback=$('verifyFeedback');
    feedback.textContent='Verifying…';
    try{await verifySignup(String(data.get('email')).trim(),String(data.get('code')).trim());}
    catch(error){feedback.textContent=error.message;return;}
    render();await syncNow();
  });
  if($('sync')){
    $('sync').onclick=()=>syncNow();
    $('listBackups').onclick=action(async ()=>{
      const backups=await api('backups');
      $('olderBackups').innerHTML=backups.length?backups.map(b=>`<div class="history row between"><span>${esc(new Date(b.saved_at).toLocaleString())}</span>
        <button data-backup="${Number(b.revision)}">Download</button></div>`).join(''):'<p>No older backups yet.</p>';
      document.querySelectorAll('[data-backup]').forEach(button=>button.onclick=action(async ()=>{
        const backup=await api('backups?revision='+encodeURIComponent(button.dataset.backup));
        download('Gymora-cloud-revision-'+backup.revision+'.json',JSON.stringify(backup.state),'application/json');
        tell('Backup downloaded. Use Import in History to recover missing workouts.');
      }));
    });
    $('logout').onclick=()=>{logout();render();};
    $('loadCloud').onclick=action(async ()=>{
      if(!confirm('Replace this device’s V3 copy with the synced cloud copy? A backup of this device will download first.'))return;
      download('Gymora-before-restore.json',JSON.stringify(state()),'application/json');
      await useCloud(next=>{commit(next);});render();status('Cloud copy loaded.');
    });
  }
  $('notifications').onsubmit=action(e=>{
    e.preventDefault();const data=new FormData(e.target),s=state();
    commit({...s,notifications:{...s.notifications,...Object.fromEntries(['tone','frequency','reminder','quietStart','quietEnd'].map(k=>[k,data.get(k)])),
      personalized:data.has('personalized'),kinds:Object.fromEntries(kinds.map(k=>[k,data.has(k)]))}});
    tell('Preferences saved.');
  });
  $('enablePush').onclick=action(async ()=>{
    if(!('Notification' in window && 'PushManager' in window && 'serviceWorker' in navigator))throw Error('On iPhone, open Gymora from the Home Screen to enable push.');
    if(await Notification.requestPermission()!=='granted')throw Error('Notifications were not granted.');
    const registration=await navigator.serviceWorker.ready;
    const config=await api('config');
    if(!config.vapid)throw Error('Push is not configured on the server.');
    const sub=await registration.pushManager.getSubscription()??await registration.pushManager.subscribe({userVisibleOnly:true,applicationServerKey:config.vapid});
    await api('subscribe',{subscription:sub.toJSON()});
    const s=state();commit({...s,notifications:{...s.notifications,enabled:true}});render();tell('Push enabled.');
  });
  $('disablePush').onclick=action(()=>{
    const s=state();commit({...s,notifications:{...s.notifications,enabled:false}});render();tell('Push paused. Sync this setting to apply it on the server.');
  });
}

async function loadPartner(){
  const status=$('partnerStatus'),controls=$('partnerControls');
  if(!status||!controls)return;
  try{
    const result=await api('partner');
    if(status!==$('partnerStatus'))return;
    if(result.connected){
      status.textContent='Connected with '+result.name;
      controls.innerHTML='<button id="partnerWorkout">Workout reminder</button> <button id="partnerPoke">Playful poke</button> <button id="partnerDisconnect">Disconnect</button><p class="muted">Your partner’s quiet hours and notification settings apply.</p>';
      for(const [id,kind] of [['partnerWorkout','workout'],['partnerPoke','playful']]){
        $(id).onclick=action(async()=>{status.textContent='Sending…';try{await api('partner',{action:'send',kind});status.textContent='Nudge sent to '+result.name;}catch(error){status.textContent=error.message;}});
      }
      $('partnerDisconnect').onclick=action(async()=>{
        if(!confirm('Disconnect from your partner?'))return;
        await api('partner',{action:'disconnect'});await loadPartner();
      });
    }else{
      status.textContent='No partner connected';
      controls.innerHTML='<p>Share a private invitation code, or enter the code your partner gives you.</p><button id="partnerInvite">Create invitation</button><label>Invitation code<input id="partnerCode" autocomplete="off"></label><button id="partnerAccept">Connect</button><div id="partnerInviteResult"></div>';
      $('partnerInvite').onclick=action(async()=>{
        const invite=await api('partner',{action:'invite'});
        const field=document.createElement('textarea');field.readOnly=true;field.value=invite.code;field.setAttribute('aria-label','Invitation code');
        const output=$('partnerInviteResult');output.replaceChildren(field);field.select();
        status.textContent='Share this code privately. It expires in seven days.';
      });
      $('partnerAccept').onclick=action(async()=>{
        const code=$('partnerCode').value.trim();
        await api('partner',{action:'accept',code});await loadPartner();
      });
    }
  }catch(error){if(status===$('partnerStatus'))status.textContent=error.message;}
}
