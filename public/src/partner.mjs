const invite=location.hash.slice(1);
const buttons=[...document.querySelectorAll('[data-kind]')];
for(const button of buttons)button.onclick=async()=>{
  buttons.forEach(b=>b.disabled=true);
  const result=document.getElementById('result');
  result.textContent='Sending…';
  try{
    const response=await fetch('./api/nudge',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({invite,kind:button.dataset.kind})});
    const data=await response.json();
    result.textContent=response.ok?'Nudge sent.':data.error;
  }catch{result.textContent='Could not reach FitTrack. Try again when online.';}
  finally{buttons.forEach(b=>b.disabled=false);}
};
