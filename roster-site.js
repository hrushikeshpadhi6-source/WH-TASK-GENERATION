// ═══ Darkstore Roster Pro — shell + store screens ═══
let SESSION=null; // {type:'site',store} | {type:'mgr'}
const ST={tab:'today',date:todayIso(),marks:{},dirty:false,unlocked:{},rFrom:null,preview:null,edit:null,q:''};

function toast(msg,bad){const t=document.getElementById('toast');t.textContent=msg;t.className='toast on'+(bad?' bad':'');clearTimeout(t._h);t._h=setTimeout(()=>t.className='toast',3200);}
function toggleTheme(){const d=document.documentElement.getAttribute('data-theme')==='dark';document.documentElement.setAttribute('data-theme',d?'light':'dark');try{localStorage.setItem('ds_theme',d?'light':'dark');}catch(e){}}
function show(id){document.querySelectorAll('.scr').forEach(s=>s.classList.toggle('on',s.id===id));window.scrollTo(0,0);}

let pwCb=null,pwKind='admin';
// kind: 'admin' (default) or 'del' (delete-employee password)
function askPw(msg,cb,kind){pwCb=cb;pwKind=kind||'admin';const t=document.querySelector('#pwModal h3');if(t)t.textContent=pwKind==='del'?'Delete password':'Admin password';document.getElementById('pwMsg').textContent=msg;document.getElementById('pwInp').value='';document.getElementById('pwModal').classList.add('on');setTimeout(()=>document.getElementById('pwInp').focus(),50);}
function pwClose(){document.getElementById('pwModal').classList.remove('on');pwCb=null;}
async function pwOk(){if(!(await pwCheck(pwKind||'admin',document.getElementById('pwInp').value))){toast('Wrong password',true);document.getElementById('pwInp').value='';return;}const cb=pwCb;pwClose();cb&&cb();}

async function boot(){
  try{await rdInit();}catch(e){document.getElementById('lgStatus').textContent='Offline — check connection';return;}
  fillLogin();
  try{const s=JSON.parse(sessionStorage.getItem('rp_session')||'null');if(s&&s.type==='site'&&pinOf(s.store))openSite(s.store);else if(s&&s.type==='mgr')openMgr();}catch(e){}
}
function fillLogin(){
  document.getElementById('lgSite').innerHTML='<option value="">Select your store</option>'+storeList().map(c=>'<option value="'+esc(c)+'">'+esc(storeLabel(c))+'</option>').join('');
  document.getElementById('lgStatus').textContent='Connected · '+storeList().length+' stores';
}
function siteLogin(){
  const store=document.getElementById('lgSite').value,pin=document.getElementById('lgPin').value.trim();
  if(!store){toast('Select your store',true);return;}
  if(pin!==pinOf(store)){toast('Wrong PIN for '+store,true);document.getElementById('lgPin').value='';return;}
  document.getElementById('lgPin').value='';openSite(store);
}
async function mgrLogin(){
  openMgr(); // Operations Overview is open — no password
}
function showPinHint(){const c=document.getElementById('lgSite').value,el=document.getElementById('lgPinHint');el.innerHTML=c&&pinOf(c)?'PIN for '+esc(c)+': <b>'+esc(pinOf(c))+'</b>':'';}
function togglePin(b){const i=document.getElementById('lgPin'),sh=i.type==='password';i.type=sh?'text':'password';b.textContent=sh?'Hide':'Show';}
function logout(){SESSION=null;sessionStorage.removeItem('rp_session');(window._unsubs||[]).forEach(u=>{try{u()}catch(e){}});window._unsubs=[];show('scr-login');}

// ─── STORE ───
async function openSite(store){
  SESSION={type:'site',store};sessionStorage.setItem('rp_session',JSON.stringify(SESSION));
  document.getElementById('stName').textContent=store;
  document.getElementById('stSub').textContent='Loading…';
  show('scr-site');
  const t=todayIso();ST.tab='today';ST.date=t;ST.rFrom=t;ST.preview=null;ST.edit=null;
  document.getElementById('stToday').innerHTML='<div class="loading"><span class="spin"></span></div>';
  // Fast path: today's roster + day doc by ID → show Today immediately; full ranges load right after
  await loadStoreDocs(store,'rost__',t,t,RD.rosters).then(()=>loadStoreDocs(store,'rday__',t,t,RD.days)).catch(()=>{});
  if(getRoster(store,t)){loadMarks();siteTab('today');}
  // Firebase reads: only this store's own docs, by ID (about 100 reads), not every store's (about 800)
  ST.loadedFrom=t.slice(0,8)+'01';ST.loadedTo=addDays(t,14); // this month and 2 weeks ahead; earlier or later days load only when opened
  await Promise.all([loadStoreDocs(store,'rost__',ST.loadedFrom,ST.loadedTo,RD.rosters),loadStoreDocs(store,'rday__',ST.loadedFrom,t,RD.days),loadEmps()]);
  if(RD.err) toast('Could not load data: '+RD.err,true);
  await backfillEmps();
  syncRosterRemovals([store]).then(n=>{if(n&&!ST.dirty&&!ST.edit&&!ST.preview)renderSite();}).catch(()=>{}); // in the background
  const re=()=>{if(!ST.dirty&&!ST.edit&&!ST.preview)renderSite();};
  // live updates only where they matter (yesterday to next week, this store only): about 11 reads instead of about 500
  window._unsubs=[...listenStoreDocs(store,'rost__',addDays(t,-1),addDays(t,7),RD.rosters,re),...listenStoreDocs(store,'rday__',addDays(t,-1),t,RD.days,re),listenEmps(()=>{if(ST.tab==='emp')renderEmployees('stEmp',SESSION.store);})];
  if(!ST.dirty){loadMarks();siteTab(ST.tab||'today');}
}
function siteTab(t){
  ST.tab=t;
  document.querySelectorAll('#scr-site .tab').forEach(b=>b.classList.toggle('on',b.dataset.t===t));
  document.getElementById('stToday').hidden=t!=='today';
  document.getElementById('stRoster').hidden=t!=='roster';
  document.getElementById('stHist').hidden=t!=='hist';
  document.getElementById('stEmp').hidden=t!=='emp';
  renderSite();
}
function renderSite(){
  const store=SESSION&&SESSION.store;if(!store) return;
  const r=getRoster(store,todayIso()),site=siteOf(store);
  document.getElementById('stSub').textContent=(site?site+' · ':'')+(r?r.rows.filter(x=>!isGone(store,x.name,todayIso())).length+' on today\'s roster':'No roster for today');
  if(ST.tab==='today')renderToday();else if(ST.tab==='roster')renderRoster();else if(ST.tab==='emp'){document.getElementById('stFoot').hidden=true;renderEmployees('stEmp',store);}else renderHist();
}
function loadMarks(){const d=getDay(SESSION.store,ST.date);ST.marks=Object.assign({},(d&&d.marks)||{});ST.dirty=false;ST.dirtyShifts=new Set();}

// ─── TODAY: mark exceptions, confirm each shift separately ───
function isLocked(){return ST.date<todayIso()&&!ST.unlocked[ST.date];}
async function setDate(v){if(!v)return;if(v>todayIso()){toast('Cannot mark a future date',true);v=todayIso();}
  // older than the 5 weeks loaded at login: load that day's roster and attendance first, so nothing saved is overwritten
  if(v<(ST.loadedFrom||addDays(todayIso(),-35))&&!getDay(SESSION.store,v)){document.getElementById('stToday').innerHTML='<div class="loading"><span class="spin"></span></div>';try{await loadStoreDocs(SESSION.store,'rost__',v,v,RD.rosters);await loadStoreDocs(SESSION.store,'rday__',v,v,RD.days);}catch(e){}}
  ST.date=v;loadMarks();renderToday();}
function shiftOfKey(k){const r=getRoster(SESSION.store,ST.date),x=r&&r.rows.find(y=>nk(y.name)===k);return x?x.shift:null;}
const hm=iso=>{const d=new Date(iso);return isNaN(d)?'':d.toLocaleDateString('en-GB',{day:'numeric',month:'short'})+' '+d.toLocaleTimeString('en-GB',{hour:'2-digit',minute:'2-digit'});};
const stS=s=>s==='Present'?'P':s==='Absent'||s==='Sick Leave'?'A':s==='Week Off'?'WO':s||'';
// Confirmed with the latest save date and time
function confPill(c){return c?'<span class="pill ok xs">Confirmed '+hm(c.at)+'</span>':'<span class="pill warn xs">Pending</span>';}
const chgTag=p=>'';
function renderToday(){
  const store=SESSION.store,el=document.getElementById('stToday'),foot=document.getElementById('stFoot');
  if(!ST.dirtyShifts)ST.dirtyShifts=new Set();
  const res=dayPeople(store,ST.date,ST.dirty?ST.marks:null),locked=isLocked();
  let h='<div class="row mb" style="justify-content:space-between"><div class="row"><label class="fld">Date<input class="inp" type="date" value="'+ST.date+'" max="'+todayIso()+'" onchange="setDate(this.value)"/></label>'+
    '<div style="padding-bottom:8px;font-weight:600">'+dayName(ST.date)+'</div>'+'</div>'+
    (res.hasRoster?'<input class="inp" placeholder="Search name or agency" value="'+esc(ST.q)+'" id="todayQ" autocomplete="off" oninput="ST.q=this.value;liveSearch(this,\'todayQ\',renderToday)" style="width:220px"/>':'')+'</div>';
  if(!res.hasRoster){
    el.innerHTML=h+'<div class="note bad"><b>No roster for '+fmtDate(ST.date)+'.</b> Upload the roster for this date before marking attendance.</div><button class="btn pri" onclick="ST.rFrom=ST.date;siteTab(\'roster\')">Upload roster</button>';
    foot.hidden=true;return;
  }
  if(res.confirmed) h+='<div class="note ok"><b>All shifts confirmed.</b> '+(locked?'Unlock with admin password to change.':'You can still change a shift and press Update.')+'</div>';
  else if(res.partial) h+='<div class="note warn"><b>'+res.done.length+' of '+res.shifts.length+' shifts confirmed.</b> Confirm each shift once its people have started — no need to wait for end of day.</div>';
  else h+='<div class="note warn"><b>No shift confirmed yet.</b> Everyone is Present by default. Mark only Absent or week-off changes, then press Confirm on that shift.</div>';
  if(locked) h+='<div class="row mb"><button class="btn" onclick="askPw(\'Editing a past day needs the admin password.\',()=>{ST.unlocked[ST.date]=true;renderToday();})">Unlock past day</button></div>';
  h+=shiftSummaryHtml(res.people,{key:'today|'+store+'|'+ST.date,isConf:p=>!!res.sc[p.shift],sub:fmtDate(ST.date)+' · present / absent update as you mark',statusFn:sh=>sh?confPill(res.sc[sh]):''});
  const q=nk(ST.q),ppl=res.people.filter(p=>!q||nk(p.name).includes(q)||nk(p.vendor).includes(q));
  const order={'Supervisor':0,'Team Leader':1,'Associate':2,'Housekeeping':3,'Security':4};
  SHIFTS.forEach(sh=>{
    const all=res.people.filter(p=>p.shift===sh);if(!all.length) return;
    const g=ppl.filter(p=>p.shift===sh).sort((a,b)=>(order[a.role]-order[b.role])||a.name.localeCompare(b.name));
    const t=tally(all),conf=res.sc[sh],dirty=ST.dirtyShifts.has(sh);
    h+='<div class="card shift-grp"><div class="shift-h"><div><span>'+SHIFT_LBL[sh]+' shift</span> <span class="c">'+t.total+' total · '+t.weekOff+' WO · '+t.present+' P · '+(t.absent+t.sick)+' A</span></div>'+
      '<div class="row" style="gap:8px">'+confPill(conf)+(dirty?'<span class="pill bad xs">Unsaved</span>':'')+
      (conf?'<button class="btn xs ghost"'+(locked?' disabled':'')+' onclick="doClearShift(\''+sh+'\',this)" title="Remove this confirmation — shift goes back to Pending">Clear</button>':'')+
      '<button class="btn xs '+(!conf||dirty?'pri':'')+'"'+(locked?' disabled':'')+' onclick="doConfirmShift(\''+sh+'\',this)">'+(conf?'Update ':'Confirm ')+SHIFT_LBL[sh]+'</button></div></div>';
    const slots={};g.forEach(p=>{const k=p.status==='Week Off'?'~WO':(p.time||'Working on week off');(slots[k]=slots[k]||[]).push(p);});
    const keys=Object.keys(slots).sort((a,b)=>(a==='~WO')-(b==='~WO')||slotKey(a,sh)-slotKey(b,sh));
    h+=markBlock(VIEW(),keys,slots,locked);
    if(!g.length) h+='<div class="empty">No match</div>';
    h+='</div>';
  });
  el.innerHTML=h;
  const t=tally(res.people);
  foot.hidden=false;
  foot.innerHTML='<div class="sum"><span>Total <b>'+t.total+'</b></span><span class="wo">WO <b>'+t.weekOff+'</b></span><span>Rostered <b>'+t.rostered+'</b></span><span class="ok">Present <b>'+t.present+'</b></span><span class="bad">Absent <b>'+t.absent+'</b></span><span>Absenteeism <b>'+pctTxt(t.absPct)+'</b></span></div>'+
    '<div class="row"><span style="font-size:13px;color:var(--ink2)"><b>'+res.done.length+'/'+res.shifts.length+'</b> shifts confirmed</span>'+(ST.dirty?'<button class="btn" onclick="loadMarks();renderToday()">Discard changes</button>':'')+'</div>';
}
const VIEW=()=>'list';
function setView(v){try{localStorage.setItem('rp_view',v)}catch(e){}renderToday();}
const MK=[['Present','p','P'],['Absent','a','A'],['Week Off','w','WO']]; // Sick Leave removed as a marking option
const pkey=p=>esc(nk(p.name)).replace(/'/g,"\\'");
const isLead=p=>p.role==='Supervisor'||p.role==='Team Leader';
const slotLbl=(sk,sg)=>{const st=tally(sg);return (sk==='~WO'?'Week Off':esc(sk))+'</span><span>'+sg.length+(sk==='~WO'?'':' · <b class="'+(st.absent+st.sick?'bad':'')+'">'+(st.absent+st.sick)+' out</b>');};
function markBlock(v,keys,slots,locked){
  const dis=locked?' aria-disabled="true"':'';
  if(v==='table'){
    let h='<div class="tw"><table class="t mk'+(locked?' lk':'')+'"><thead><tr><th>Name</th><th>Designation · Agency</th>'+MK.map(m=>'<th class="c">'+m[2]+'</th>').join('')+'</tr></thead><tbody>';
    keys.forEach(sk=>{const sg=slots[sk];h+='<tr class="slot"><td colspan="5"><div class="slot-row"><span>'+slotLbl(sk,sg)+'</span></div></td></tr>';
      sg.forEach(p=>{const k=pkey(p);
        h+='<tr class="st-'+(p.status==='Present'?'p':p.status==='Absent'?'a':p.status==='Sick Leave'?'s':'w')+'"><td><b>'+esc(p.name)+'</b>'+(isLead(p)?' <span class="role-tag">'+esc(p.role)+'</span>':'')+(p.woChanged?' <span class="wo-chg">WO changed</span>':'')+(p.chg?' '+chgTag(p):'')+'</td><td class="meta-c">'+esc([p.designation,p.vendor].filter(Boolean).join(' · '))+'</td>';
        if(p.rosterOff) h+='<td class="c"><button class="rd p'+(p.status==='Present'?' on':'')+'" onclick="mark(\''+k+'\',\'Working\')" title="Working on week off"></button></td><td class="c"><button class="rd a'+(p.status==='Absent'?' on':'')+'" onclick="mark(\''+k+'\',\'Absent\')" aria-label="Absent"></button></td><td class="c"><button class="rd w'+(p.status==='Week Off'?' on':'')+'" onclick="mark(\''+k+'\',\'~\')"></button></td>';
        else h+=MK.map(([val,c])=>'<td class="c"><button class="rd '+c+(p.status===val?' on':'')+'" onclick="mark(\''+k+'\',\''+val+'\')" aria-label="'+val+'"></button></td>').join('');
        h+='</tr>';});});
    return h+'</tbody></table></div>';
  }
  if(v==='cards'){
    let h='';
    keys.forEach(sk=>{const sg=slots[sk];h+='<div class="slot-h"><span>'+slotLbl(sk,sg)+'</span></div><div class="tiles"'+dis+'>';
      sg.forEach(p=>{const k=pkey(p),c=p.status==='Present'?'p':p.status==='Absent'?'a':p.status==='Sick Leave'?'s':'w';
        const nxt=p.rosterOff?(p.status==='Week Off'?'Working':p.status==='Present'?'Absent':'~'):({Present:'Absent',Absent:'Week Off','Sick Leave':'Week Off','Week Off':'Present'})[p.status];
        h+='<button class="tile '+c+'" onclick="mark(\''+k+'\',\''+nxt+'\')" title="Tap to change"><span class="tn">'+esc(p.name)+'</span><span class="tm">'+esc([isLead(p)?p.role:p.designation,p.vendor].filter(Boolean).join(' · '))+'</span><span class="ts">'+(p.status==='Sick Leave'?'Sick':p.status==='Week Off'?'WO':p.status)+(p.woChanged?' *':'')+'</span></button>';});
      h+='</div>';});
    return h+'<div class="tile-hint">Tap a card to cycle: Present → Absent → WO</div>';
  }
  let h='<ul class="ppl">';
  keys.forEach(sk=>{const sg=slots[sk];
    h+='<li class="slot-h"><span>'+slotLbl(sk,sg)+'</span></li>';
    sg.forEach(p=>{const k=pkey(p);
      h+='<li class="pp'+(isLead(p)?' lead':'')+'"><div style="min-width:0"><div class="nm" data-role="'+esc(p.role)+'">'+esc(p.name)+'</div><div class="meta">'+esc([p.designation,p.vendor,p.time].filter(Boolean).join(' · '))+'</div></div>';
      const chg=(p.woChanged?'<span class="wo-chg">WO changed</span>':'')+chgTag(p);
      if(p.rosterOff) h+='<div class="row" style="gap:6px;justify-content:flex-end">'+chg+'<div class="seg"'+dis+'><button class="w'+(p.status==='Week Off'?' on':'')+'" onclick="mark(\''+k+'\',\'~\')">Week Off</button><button class="p'+(p.status==='Present'?' on':'')+'" onclick="mark(\''+k+'\',\'Working\')" title="Came to work on rostered week off">Working</button><button class="a'+(p.status==='Absent'?' on':'')+'" onclick="mark(\''+k+'\',\'Absent\')" title="Was due on week off but is marked absent">Absent</button></div></div>';
      else h+='<div class="row" style="gap:6px;justify-content:flex-end">'+chg+'<div class="seg"'+dis+'>'+MK.map(([val,c,l])=>'<button class="'+c+(p.status===val?' on':'')+'" onclick="mark(\''+k+'\',\''+val+'\')">'+l+'</button>').join('')+'</div></div>';
      h+='</li>';});});
  return h+'</ul>';
}
function mark(key,status){
  if(isLocked())return;
  if(status==='Present'||status==='~')delete ST.marks[key];else ST.marks[key]=status;
  const sh=shiftOfKey(key);if(sh)ST.dirtyShifts.add(sh);
  ST.dirty=true;renderToday();
}
async function doConfirmShift(sh,btn){
  btn.disabled=true;btn.innerHTML='<span class="spin"></span> Saving';
  try{
    await confirmShift(SESSION.store,ST.date,sh,ST.marks,SESSION.store);
    ST.dirtyShifts.delete(sh);ST.dirty=ST.dirtyShifts.size>0;if(!ST.dirty)loadMarks();
    toast(SHIFT_LBL[sh]+' shift saved · '+fmtDate(ST.date));
  }catch(e){toast('Save failed: '+e.message,true);}
  renderToday();
}

async function doClearShift(sh,btn){
  if(isLocked())return;
  if(!confirm('Clear the '+SHIFT_LBL[sh]+' shift confirmation for '+fmtDate(ST.date)+'?\n\nAll marks for this shift are removed and Operations will show it as Pending until you confirm again.'))return;
  btn.disabled=true;btn.innerHTML='<span class="spin"></span>';
  try{await clearShift(SESSION.store,ST.date,sh,SESSION.store);ST.dirtyShifts.delete(sh);loadMarks();toast(SHIFT_LBL[sh]+' shift cleared · now Pending');}
  catch(e){toast('Clear failed: '+e.message,true);}
  renderToday();
}

// ─── HISTORY ───
// Load more of this store's days only when they are needed (keeps Firebase reads low)
async function ensureSiteRange(from,to){
  if(!SESSION||SESSION.type!=='site'||!ST.loadedFrom) return false;
  const store=SESSION.store,e0=RD.err,jobs=[];
  if(from&&from<ST.loadedFrom){const b=addDays(ST.loadedFrom,-1);ST.loadedFrom=from;jobs.push(loadStoreDocs(store,'rost__',from,b,RD.rosters),loadStoreDocs(store,'rday__',from,b,RD.days));}
  if(to&&to>ST.loadedTo){const a=addDays(ST.loadedTo,1);ST.loadedTo=to;jobs.push(loadStoreDocs(store,'rost__',a,to,RD.rosters));}
  if(!jobs.length) return false;
  await Promise.all(jobs);RD.err=e0;return true;
}
// History: shows when a confirmed day was changed later (latest update date and time)
function histUpd(r){const u=Object.values(r.sc||{}).filter(c=>c&&c.first&&c.first!==c.at).map(c=>c.at).sort().pop();return u?' <span class="pill warn xs" title="Changed after confirming">Updated '+hm(u)+'</span>':'';}
async function histMore(){const f=ST.loadedFrom,p=addDays(f,-1),pm=p.slice(0,8)+'01';document.getElementById('stHist').innerHTML='<div class="loading"><span class="spin"></span> Loading '+MONTHS[+pm.slice(5,7)]+'…</div>';await ensureSiteRange(pm);renderHist();}
function renderHist(){
  const store=SESSION.store,lf=ST.loadedFrom||addDays(todayIso(),-34);let h='<div class="card"><div class="card-h"><h3>From '+fmtDate(lf)+'</h3><span class="sub">Click a day to open it</span><button class="btn sm" onclick="histMore()">Show previous month</button></div><div class="tw"><table class="t"><thead><tr><th>Date</th><th>Day</th><th>Status</th><th class="n">Total</th><th class="n">WO</th><th class="n">Present</th><th class="n">Absent</th><th class="n">Absenteeism</th></tr></thead><tbody>';
  for(let d=todayIso();d>=lf;d=addDays(d,-1)){
    const r=dayPeople(store,d),t=tally(r.people);
    const st=!r.hasRoster?'<span class="pill mute">No roster</span>':r.confirmed?'<span class="pill ok">Confirmed</span>':r.partial?'<span class="pill warn">'+r.done.length+'/'+r.shifts.length+' shifts</span>':'<span class="pill warn">Pending</span>';
    h+='<tr class="click" onclick="ST.date=\''+d+'\';loadMarks();siteTab(\'today\')"><td>'+fmtDate(d)+'</td><td>'+dayName(d).slice(0,3)+'</td><td>'+st+'</td>'+
      (r.hasRoster?'<td class="n">'+t.total+'</td><td class="n wo">'+t.weekOff+'</td><td class="n ok">'+t.present+'</td><td class="n bad">'+t.absent+'</td><td class="n">'+pctTxt(t.absPct)+'</td>':'<td colspan="5"></td>')+'</tr>';
  }
  document.getElementById('stHist').innerHTML='<div id="impSite"></div>'+h+'</tbody></table></div></div>';
  if(window.impRender)impRender('impSite'); // upload attendance sheet (fix a month from Excel)
  document.getElementById('stFoot').hidden=true;
}
