// ═══ Darkstore Roster Pro — data layer (Firebase) ═══
const FB_CONFIG={apiKey:"AIzaSyDcxK2x1xeFftXX6Xg1tXoGs1WVpV5YY9k",authDomain:"darkstore-attendance.firebaseapp.com",projectId:"darkstore-attendance",storageBucket:"darkstore-attendance.firebasestorage.app",messagingSenderId:"675191225861",appId:"1:675191225861:web:67b88319db36e96e89e66c"};
// Passwords are stored only as SHA-256 hashes (meta/auth in Firebase; these are first-run defaults). Change them in Operations → Stores.
const PW_DEF={admin:'ef41508be60646ecf44297c3b94f89a6e9089b6f289c3d7ed6d5c40411b74bb0',ops:'6e363346c4da55e75ff5ae511aa8afd39a6eaabfcbc80e7c817859f5d8ecdd5f',del:'476b476dbc541184462aa5adaea0759e7ee76e93f14d7a9118ceb484620cfe9b'}; // del = delete-employee password, first-run default 000000
async function pwHash(s){const b=await crypto.subtle.digest('SHA-256',new TextEncoder().encode('rp|'+String(s||'')));return [...new Uint8Array(b)].map(x=>x.toString(16).padStart(2,'0')).join('');}
async function pwCheck(kind,v){return (await pwHash(v))===((RD.auth||{})[kind]||PW_DEF[kind]);}
async function pwSave(kind,v){const h=await pwHash(v);RD.auth=Object.assign({},PW_DEF,RD.auth||{},{[kind]:h});await tmo(db.collection('meta').doc('auth').set({admin:RD.auth.admin,ops:RD.auth.ops,del:RD.auth.del,updatedAt:new Date().toISOString()}),8000);}
const BASE_PINS={"Al Raha":"1001","Yas Mall":"1002","MBZ":"1003","Khalifa City":"1004","Al Qusais":"1005","Business Bay":"1006","NIP":"1007","Sharjah Central":"1008"};
// First-run store list: code → linked site (PIN follows the site; unlinked stores get 1010, 1011…). Editable in Manager → Stores.
const SEED_STORES={QAA1:'MBZ',QAA6:'',QAA7:'Al Raha',QDG8:'DIFC DUBAI',QDD3:'Yas Mall',QDG5:'',QDC6:'Al Qusais',QHA5:'Sharjah Central'};
const DAYS=['Monday','Tuesday','Wednesday','Thursday','Friday','Saturday','Sunday'];
const MONTHS=['','January','February','March','April','May','June','July','August','September','October','November','December'];
const MON3=['Jan','Feb','Mar','Apr','May','Jun','Jul','Aug','Sep','Oct','Nov','Dec'];
const SHIFTS=['DAY','EVENING','NIGHT'];
const SHIFT_LBL={DAY:'Day',EVENING:'Evening',NIGHT:'Night'};
const SHIFT_ABC={DAY:'A',EVENING:'B',NIGHT:'C'}; // classic app shift letters

let db=null;
const RD={pins:{},stores:{},emps:{},rosters:{},days:{},err:null};

// ─── dates (local yyyy-mm-dd) ───
const pad=n=>String(n).padStart(2,'0');
function isoOf(d){return d.getFullYear()+'-'+pad(d.getMonth()+1)+'-'+pad(d.getDate());}
function dOf(iso){const [y,m,d]=iso.split('-').map(Number);return new Date(y,m-1,d);}
function todayIso(){return isoOf(new Date());}
function addDays(iso,n){const d=dOf(iso);d.setDate(d.getDate()+n);return isoOf(d);}
function dayName(iso){return DAYS[(dOf(iso).getDay()+6)%7];}
function fmtDate(iso,opt){return dOf(iso).toLocaleDateString('en-GB',opt||{day:'numeric',month:'short',year:'numeric'});}
function fmtHead(iso){const d=dOf(iso);return pad(d.getDate())+'-'+MON3[d.getMonth()]+'-'+d.getFullYear()+' ('+dayName(iso).slice(0,3)+')';}
function fmtDateCol(iso){const d=dOf(iso);return pad(d.getDate())+'-'+MON3[d.getMonth()]+'-'+d.getFullYear();}
function fmtShort(iso){const d=dOf(iso);return dayName(iso).slice(0,3)+' '+d.getDate()+' '+MON3[d.getMonth()];}
function rangeDates(a,b){const out=[];for(let x=a;x<=b;x=addDays(x,1))out.push(x);return out;}
function parseDateHead(v,mdy){
  if(typeof v==='number'&&v>30000&&v<80000){const d=new Date(Math.round((v-25569)*864e5));return isoOf(new Date(d.getUTCFullYear(),d.getUTCMonth(),d.getUTCDate()));}
  const t=String(v||'').replace(/\(.*?\)/g,'').replace(/\b(mon|tue|wed|thu|fri|sat|sun)[a-z]*\b,?/ig,'').trim();
  if(!t) return null;
  const yf=y=>y?(y<100?2000+y:y):null;
  const mi=s=>MON3.findIndex(x=>x.toLowerCase()===String(s).slice(0,3).toLowerCase())+1;
  const mk=(y,mo,d)=>{if(!(mo>=1&&mo<=12&&d>=1&&d<=31))return null;
    if(!y){const now=new Date();y=now.getFullYear();const c=new Date(y,mo-1,d);if(c-now>200*864e5)y--;else if(now-c>165*864e5)y++;}
    const dt=new Date(y,mo-1,d);return dt.getMonth()===mo-1?isoOf(dt):null;};
  let m;
  if(m=t.match(/^(\d{4})-(\d{1,2})-(\d{1,2})$/))return mk(+m[1],+m[2],+m[3]);
  if(m=t.match(/^(\d{1,2})[\s\-\/.]*([a-z]{3,9})[\s\-\/.,]*(\d{2,4})?$/i)){const mo=mi(m[2]);return mo?mk(yf(+m[3]||0),mo,+m[1]):null;}
  if(m=t.match(/^([a-z]{3,9})[\s\-\/.]*(\d{1,2})(?:st|nd|rd|th)?[\s\-\/.,]*(\d{2,4})?$/i)){const mo=mi(m[1]);return mo?mk(yf(+m[3]||0),mo,+m[2]):null;}
  if(m=t.match(/^(\d{1,2})[\/.\-](\d{1,2})(?:[\/.\-](\d{2,4}))?$/))return mdy?mk(yf(+m[3]||0),+m[1],+m[2]):mk(yf(+m[3]||0),+m[2],+m[1]);
  return null;
}

// ─── text helpers ───
const nk=s=>String(s||'').trim().toLowerCase().replace(/\s+/g,' ');
const sid=s=>String(s||'').trim().replace(/[\/#\[\]\.]/g,'-');
const esc=s=>String(s??'').replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;').replace(/"/g,'&quot;');
// Search boxes: re-render the list but keep the cursor in the box and the page where it was
function liveSearch(inp,id,render){
  const pos=inp.selectionStart,se=document.scrollingElement||document.documentElement,y=se.scrollTop,sc=[];
  for(let p=inp.parentElement;p;p=p.parentElement)if(p.scrollTop)sc.push([p,p.scrollTop]);
  render();
  const n=document.getElementById(id);
  if(n){try{n.focus({preventScroll:true});n.setSelectionRange(pos,pos);}catch(e){n.focus();}}
  se.scrollTop=y;sc.forEach(([p,t])=>{if(document.body.contains(p))p.scrollTop=t;});
}
const tmo=(p,ms)=>Promise.race([p,new Promise(r=>setTimeout(()=>r(null),ms||8000))]);
function roleOf(desig){const d=nk(desig);if(/supervisor/.test(d))return 'Supervisor';if(/team\s*lead|^tl$/.test(d))return 'Team Leader';if(/house\s*-?\s*keep|cleaner/.test(d))return 'Housekeeping';if(/security|guard/.test(d))return 'Security';return 'Associate';}
// Supervisors and Team Leaders are no longer tracked: hidden from attendance, reports, roster and employee views (data is kept)
const isLeadDesig=d=>/^(Supervisor|Team Leader)$/.test(roleOf(d));
function normDesig(d){const r=roleOf(d);return r==='Housekeeping'||r==='Security'||r==='Supervisor'||r==='Team Leader'?r:'Associate';} // Warehouse Assistant, Picker, ICQA, any case -> Associate
function normDesigOld(d){d=String(d||'').trim();if(/^warehouse\s+associate$/i.test(d))return 'Warehouse Assistant';if(/^house\s*-?\s*keep(ing|er)?$/i.test(d))return 'Housekeeping';if(/^(tl|team\s*lead(er)?)$/i.test(d))return 'Team Leader';if(/^(security(\s*guard)?|guard)$/i.test(d))return 'Security';return d||'Associate';}
// one spelling per agency: Al Mahir / Al Maahir / almahir → "Al Mahir"; Flexi talent / flexitalent → "Flexi Talent"
// Renamed agencies (meta/agencies renames: old key -> new name) apply everywhere, past records included
function normVendor(v){const n=normVendorBase(v),r=RD.agRen&&RD.agRen[String(n).toLowerCase().replace(/[^a-z0-9]/g,'')];return r||n;}
function normVendorBase(v){v=String(v||'').trim();const k=v.toLowerCase().replace(/[^a-z]/g,'');if(!k)return '';if(/ma+h+i+r/.test(k))return 'Al Mahir';if(/flexi/.test(k))return 'Flexi Talent';if(/^amgl/.test(k))return 'AM Global';if(/^ea?[sz]+y?bu+z+/.test(k))return 'EzyBuzz';return v;}
function fixVendors(o){const f=x=>{if(!x)return;if('vendor' in x)x.vendor=normVendor(x.vendor);if('designation' in x)x.designation=normDesig(x.designation);};if(o&&Array.isArray(o.rows))o.rows.forEach(f);if(o&&Array.isArray(o.people))o.people.forEach(f);if(o&&Array.isArray(o.list))o.list.forEach(f);return o;}
function normDay(s){const t=nk(s);if(!t)return '';if(/^(none|no|nil|-|na|n\/a)$/.test(t))return 'None';return DAYS.find(d=>d.toLowerCase().startsWith(t.slice(0,3)))||'';}
function normShift(s){const t=nk(s).replace(/\s*shift$/,'');if(/^(day|morning|morn|general|gen|a)$/.test(t))return 'DAY';if(/^(evening|eve|afternoon|mid|b)$/.test(t))return 'EVENING';if(/^(night|c)$/.test(t))return 'NIGHT';return null;}
function parseHour(s){
  if(typeof s==='number'&&s>=0&&s<1) return Math.floor(s*24);
  const m=String(s??'').trim().match(/^(\d{1,2})(?:[:.](\d{2}))?\s*([ap])?\.?\s*m?\.?$/i);if(!m)return null;
  let h=+m[1];const ap=(m[3]||'').toLowerCase();if(ap==='p'&&h<12)h+=12;if(ap==='a'&&h===12)h=0;return h>23?null:h;
}
function shiftFromHour(h){return h==null?null:(h>=5&&h<14)?'DAY':(h>=14&&h<22)?'EVENING':'NIGHT';}
function isOffCell(s){return /^(week\s*-?\s*off|wo|w\/o|off|rest|holiday)$/i.test(String(s||'').trim());}
function splitRange(s){const p=String(s||'').split(/\s*(?:-|–|—|\bto\b)\s*/i).filter(Boolean);return p.length>=2?[p[0].trim(),p[1].trim()]:null;}
function slotStart(t){const r=splitRange(t);return r?r[0]:'';}
function slotKey(t,shift){const h=parseHour(slotStart(t));if(h==null)return 99;return shift==='NIGHT'&&h<12?h+24:h;}
const shortTime=t=>String(t||'').replace(/:00/g,'').replace(/\s*AM/gi,'a').replace(/\s*PM/gi,'p').replace(/\s*-\s*/,'–');

// ─── init / reference data ───
async function rdInit(){
  if(db) return true;
  try{firebase.initializeApp(FB_CONFIG);}catch(e){}
  db=firebase.firestore();
  try{db.enablePersistence({synchronizeTabs:true}).catch(()=>{});}catch(e){}
  let storesDoc=null,storesRead=false,pinsRead=false;
  await Promise.all([
    tmo(db.collection('meta').doc('auth').get(),9000).then(d=>{if(d&&d.exists)RD.auth=d.data();}).catch(()=>{}),
    tmo(db.collection('meta').doc('sitePins').get(),9000).then(d=>{if(d){pinsRead=true;RD.pins=Object.assign({},BASE_PINS,(d.exists&&d.data().pins)||{});}else RD.pins=Object.assign({},BASE_PINS);}).catch(()=>{RD.pins=Object.assign({},BASE_PINS);}),
    tmo(db.collection('meta').doc('agencies').get(),9000).then(d=>{if(d&&d.exists){RD.agencies=(d.data().list||[]).filter(Boolean);RD.agRen=d.data().renames||{};}}).catch(()=>{}),
    tmo(db.collection('meta').doc('stores').get(),9000).then(d=>{if(d){storesRead=true;storesDoc=d.exists?d.data().stores:null;}}).catch(()=>{})
  ]);
  if(!Object.keys(RD.pins).length) RD.pins=Object.assign({},BASE_PINS);
  if(storesDoc&&Object.keys(storesDoc).length){RD.stores=storesDoc;RD.storesOk=true;try{localStorage.setItem('rp_stores',JSON.stringify(storesDoc));}catch(e){}}
  else if(storesRead&&pinsRead){
    // Seed ONLY when both reads succeeded and the stores doc truly doesn't exist
    RD.stores={};
    Object.entries(SEED_STORES).forEach(([c,s])=>{RD.stores[c]={site:s,pin:(s&&RD.pins[s])||nextPin()};});
    RD.storesOk=true;
    tmo(db.collection('meta').doc('stores').set({stores:RD.stores,updatedAt:new Date().toISOString()}),8000).catch(()=>{});
  }else{
    // Slow/failed read: use cached copy, never write
    try{RD.stores=JSON.parse(localStorage.getItem('rp_stores')||'{}')||{};}catch(e){RD.stores={};}
    RD.storesOk=false;RD.err=RD.err||'Store list did not load — check connection and refresh';
  }
  return true;
}
function storeList(){return Object.keys(RD.stores).sort();}
function pinOf(c){return (RD.stores[c]||{}).pin||null;}
function siteOf(c){return (RD.stores[c]||{}).site||'';}
function storeLabel(c){const s=siteOf(c).trim();return s?c+' — '+s:c;}
function siteList(){return Object.keys(RD.pins).filter(x=>x&&!/^[a-z]{2,4}\d{1,3}$/i.test(x)).sort();}
function nextPin(){const used=new Set([...Object.values(RD.pins),...Object.values(RD.stores||{}).map(x=>x.pin)]);let n=1010;while(used.has(String(n)))n++;return String(n);}
async function saveStores(){if(!RD.storesOk)throw new Error('Store list not loaded — refresh first');try{localStorage.setItem('rp_stores',JSON.stringify(RD.stores));}catch(e){}await tmo(db.collection('meta').doc('stores').set({stores:RD.stores,updatedAt:new Date().toISOString()}),8000);}
// ─── employee master: meta/emp__{store} = {store,list:[{name,designation,vendor,shift,start,end,weekOff,joinDate,status,…}]} ───
// Built only from Roster Pro (roster uploads + Employees tab). Nothing is read from the classic app.
function empKey(store){return 'emp__'+sid(store);}
function empQ(){return db.collection('meta').where(firebase.firestore.FieldPath.documentId(),'>=','emp__').where(firebase.firestore.FieldPath.documentId(),'<=','emp__~');}
async function loadEmps(){RD.empsOk=false;try{const s=await tmo(empQ().get(),12000);if(s){s.docs.forEach(x=>{const v=x.data();RD.emps[v.store]=fixVendors({list:v.list||[]}).list;});RD.empsOk=true;}}catch(e){console.warn('loadEmps',e);RD.err=e.message;}}
// One-time: stores whose roster was uploaded before the employee list existed get their list built from the latest roster.
// Writes only when the employee read actually succeeded (never on a slow/failed load).
async function backfillEmps(){
  if(!RD.empsOk) return 0;
  let n=0;
  for(const store of storeList()){
    if(RD.emps[store]){ // give an Emp ID to anyone who doesn't have one yet
      if(RD.emps[store].some(e=>!e.empId)){const l=JSON.parse(JSON.stringify(RD.emps[store]));try{await saveEmps(store,l);n++;}catch(e){console.warn('empId',store,e);}}
      continue;}
    const r=latestRoster(store);if(!r||!r.rows||!r.rows.length) continue;
    const res=mergeEmps(store,r.rows.map(x=>({name:x.name,designation:x.designation,vendor:x.vendor,defShift:x.defShift||x.shift,weekOff:x.weekOff,start:x.start,end:x.end})),'roster backfill');
    try{await saveEmps(store,res.list);n++;}catch(e){console.warn('backfill',store,e);}
  }
  return n;
}
function listenEmps(cb){return empQ().onSnapshot(s=>{s.docChanges().forEach(c=>{const v=c.doc.data();if(c.type==='removed')delete RD.emps[v.store];else RD.emps[v.store]=fixVendors({list:v.list||[]}).list;});cb&&cb();},e=>console.warn('emps listen',e));}
// Emp ID: auto-created per store (e.g. QAA1-0001), never reused — removed staff keep theirs.
// Assignment order is fixed (joining date → added time → name) so two devices give the same IDs.
function ensureEmpIds(store,list){
  const pre=String(store).toUpperCase().replace(/[^A-Z0-9]/g,'')+'-';
  let max=0;list.forEach(e=>{const m=String(e.empId||'').match(/-(\d+)$/);if(m)max=Math.max(max,+m[1]);});
  const need=list.filter(e=>!e.empId).sort((a,b)=>String(a.joinDate||'').localeCompare(String(b.joinDate||''))||String(a.addedAt||'').localeCompare(String(b.addedAt||''))||nk(a.name).localeCompare(nk(b.name)));
  need.forEach(e=>{e.empId=pre+String(++max).padStart(4,'0');});
  return need.length;
}
function empIdOf(store,name,vendor){
  const L=RD.emps[store]||[],k=nk(name),v=nk(normVendor(vendor||''));
  const e=L.find(x=>nk(x.name)===k&&(!v||nk(x.vendor)===v))||L.find(x=>nk(x.name)===k);
  return e&&e.empId||'';
}
function empsOf(store,all){return (RD.emps[store]||[]).filter(e=>all||e.status!=='Removed');}
async function saveEmps(store,list){
  const base=JSON.parse(JSON.stringify(RD.emps[store]||[]));fixVendors({list});
  const mine=list.map(x=>Object.assign({},x));ensureEmpIds(store,list);RD.emps[store]=list;
  const now=new Date().toISOString();
  const res=await txWrite([db.collection('meta').doc(empKey(store))],([cur])=>{
    const L=cur?fixVendors({list:cur.list||[]}).list:base;
    const m=mergeByName(L,base,mine);ensureEmpIds(store,m);return [{store,list:m,updatedAt:now}];
  },[{list:base}],'Employee save');
  if(res&&res[0])RD.emps[store]=res[0].list;
  return res?true:'slow';
}
// Add new names from a roster, update details of existing ones, re-activate removed ones that are rostered again
function mergeEmps(store,people,by){
  const list=JSON.parse(JSON.stringify(RD.emps[store]||[])),now=new Date().toISOString(),res={added:[],reactivated:[],list};
  people.forEach(x=>{
    const k=nk(x.name),e=list.find(y=>nk(y.name)===k);
    const f={designation:x.designation,vendor:normVendor(x.vendor),shift:x.defShift||x.shift,start:x.start||'',end:x.end||'',weekOff:x.weekOff||''};
    if(!e){list.push(Object.assign({name:x.name,status:'Active',joinDate:x.joinDate&&x.joinDate<todayIso()?x.joinDate:todayIso(),addedAt:now,addedBy:by,source:'roster'},f));res.added.push(x.name);}
    else{if(e.status==='Removed'){e.status='Active';e.reactivatedAt=now;delete e.removedAt;delete e.removedReason;res.reactivated.push(x.name);}
      // the employee list is the master for agency and designation: a roster (old rows, uploads, copies) never changes them back
      if(e.vendor&&agencyOf(e.vendor))delete f.vendor;if(e.designation)delete f.designation;
      Object.keys(f).forEach(k2=>{if(f[k2])e[k2]=f[k2];});
      if(x.joinDate&&(!e.joinDate||x.joinDate<e.joinDate))e.joinDate=x.joinDate;}
  });
  return res;
}
// Keeps the employee list in line with the roster. It only changes the employee list, never a roster:
// - anyone on today's or a later saved roster is Active (undoes an automatic removal)
// - anyone Active who is on neither today's nor any later roster is set to Removed, dated their last rostered day
//   (attendance up to that day stays, the month sheet shows N/A after it). Needs today's roster to be saved.
// Restored / manually added people are kept (keepActive). People removed with the Remove button stay removed.
async function syncRosterRemovals(stores){
  if(!RD.empsOk||RD.err) return 0;
  const t=todayIso();let n=0;
  for(const store of (stores||storeList())){
    const L=RD.emps[store];if(!L||!L.length) continue;
    const mine=Object.values(RD.rosters).filter(r=>r&&r.store===store&&Array.isArray(r.rows));
    if(!mine.some(r=>r.date===t&&r.rows.length)) continue; // no roster for today: change nothing
    const on=new Set();mine.filter(r=>r.date>=t).forEach(r=>r.rows.forEach(x=>on.add(nk(x.name))));
    const last={};mine.forEach(r=>r.rows.forEach(x=>{const k=nk(x.name);if(r.date<t&&(!last[k]||r.date>last[k]))last[k]=r.date;}));
    const list=JSON.parse(JSON.stringify(L)),now=new Date().toISOString();let ch=false;
    list.forEach(e=>{const k=nk(e.name);
      if(on.has(k)){
        if(e.keepActive){delete e.keepActive;ch=true;}
        if(e.status==='Removed'&&e.removedBy==='Roster'){e.status='Active';e.reactivatedAt=now;delete e.removedAt;delete e.removedReason;delete e.removedBy;delete e.autoRemovedAt;ch=true;}
        return;}
      if(e.status==='Removed'||e.keepActive||(e.joinDate&&e.joinDate>t)) return;
      const d=last[k]||addDays(t,-1);
      e.status='Removed';e.removedAt=d+'T12:00:00.000Z';e.removedReason='Not on roster';e.removedBy='Roster';e.autoRemovedAt=now;ch=true;});
    if(ch){try{await saveEmps(store,list);n++;}catch(err){console.warn('roster sync',store,err);}}
  }
  return n;
}
// ─── Agencies: a fixed list. Saved in meta/agencies; until that is set, the agencies already in use ───
function agencyList(){
  const s=RD.agencies&&RD.agencies.length?RD.agencies:[...new Set(Object.values(RD.emps||{}).flat().map(e=>normVendor(e.vendor)).filter(Boolean))];
  return [...new Set(s)].sort((a,b)=>a.localeCompare(b));
}
const agKey=v=>String(v||'').toLowerCase().replace(/[^a-z0-9]/g,'');
// The agency as written in the list (any case / spacing), or '' when it is missing or not in the list
function agencyOf(v){const n=normVendor(v);if(!n)return '';return agencyList().find(a=>agKey(a)===agKey(n))||'';}
async function saveAgencies(list){RD.agencies=[...new Set(list.map(x=>String(x).trim()).filter(Boolean))].sort((a,b)=>a.localeCompare(b));
  return await safeCommit(db.collection('meta').doc('agencies').set({list:RD.agencies,renames:RD.agRen||{},updatedAt:new Date().toISOString()}),8000,'Agency list save');}
// One person, one store: names that are still Active in another store (names already in this store are fine)
function activeElsewhere(store,names){
  const here=new Set((RD.emps[store]||[]).map(e=>nk(e.name))),out=[],seen=new Set();
  names.forEach(n=>{const k=nk(n);if(!k||here.has(k)||seen.has(k))return;seen.add(k);
    Object.keys(RD.emps).forEach(s=>{if(s===store)return;const e=(RD.emps[s]||[]).find(x=>nk(x.name)===k&&x.status!=='Removed');if(e)out.push({name:e.name,store:s});});});
  return out;
}
function elsewhereBlock(L){
  if(!L.length) return false;
  alert('Already active in another store:\n\n'+L.map(x=>'• '+x.name+'  ('+x.store+')').join('\n')+'\n\nRemove them from that store first (Employees tab > Remove), then add them here.');
  return true;
}
// Removed staff are hidden from today onward, and from any day after their removal date
const GONE_IX=new Map(); // per store: name → employee, rebuilt when that store's list changes
function empIndex(store){const L=RD.emps[store]||[];let ix=GONE_IX.get(store);if(!ix||ix.L!==L){ix={L,m:new Map(L.map(x=>[nk(x.name),x]))};GONE_IX.set(store,ix);}return ix.m;}
function isGone(store,name,date){
  const L=RD.emps[store];if(!L) return false;
  let ix=GONE_IX.get(store);if(!ix||ix.L!==L){ix={L,m:new Map(L.map(x=>[nk(x.name),x]))};GONE_IX.set(store,ix);}
  const e=ix.m.get(nk(name));
  if(!e||e.status!=='Removed'||e.keepActive) return false;
  return date>=todayIso()||(!!e.removedAt&&date>e.removedAt.slice(0,10));
}

// Safe commit: waits up to ms; if the network is slow the write keeps going in the background,
// the user is told, the page warns before closing, and a later failure is reported (never silently lost).
let PENDING_WRITES=0;
window.addEventListener('beforeunload',e=>{if(PENDING_WRITES>0){e.preventDefault();e.returnValue='Saving is still in progress';return e.returnValue;}});
async function safeCommit(p,ms,what){
  PENDING_WRITES++;
  const done=p.then(()=>true).catch(err=>{const t=window.toast;t&&t((what||'Save')+' failed: '+err.message+' — please try again',true);throw err;}).finally(()=>{PENDING_WRITES--;});
  const r=await Promise.race([done,new Promise(res=>setTimeout(()=>res('slow'),ms||10000))]);
  if(r==='slow'){const t=window.toast;t&&t('Network is slow — still saving, keep this page open',true);done.catch(()=>{});}
  return r;
}
// Safe write: reads the latest saved copy just before writing (transaction) and merges our change into it,
// so a save from another device at the same time is never overwritten. Offline: writes our version (sent when back online).
async function txWrite(refs,build,local,what){
  PENDING_WRITES++;let settled=false;
  const run=db.runTransaction(async tx=>{const snaps=await Promise.all(refs.map(r=>tx.get(r)));
    const docs=build(snaps.map(x=>x.exists?x.data():null));refs.forEach((r,i)=>{if(docs[i])tx.set(r,docs[i]);});return docs;});
  const fin=run.finally(()=>{if(!settled){settled=true;PENDING_WRITES--;}});
  try{
    const r=await Promise.race([fin,new Promise(res=>setTimeout(()=>res('slow'),15000))]);
    if(r==='slow'){toast('Network is slow, still saving, keep this page open',true);fin.catch(e=>toast((what||'Save')+' failed: '+e.message+', please try again',true));return null;}
    return r;
  }catch(e){
    const off=e&&(e.code==='unavailable'||e.code==='deadline-exceeded'||/offline|network/i.test(e.message||''));
    if(!off)throw e; // the screen that saved shows the error
    const docs=build(local),b=db.batch();refs.forEach((r,i)=>{if(docs[i])b.set(r,docs[i]);});
    await safeCommit(b.commit(),10000,what);return docs;
  }
}
// rows / list merge by name: apply only what this device changed (added, edited, removed) onto the latest saved copy
function mergeByName(latest,base,mine){
  const key=x=>nk(x&&x.name),bm=new Map((base||[]).map(x=>[key(x),JSON.stringify(x)])),mm=new Map((mine||[]).map(x=>[key(x),x]));
  const out=(latest||[]).filter(x=>!(bm.has(key(x))&&!mm.has(key(x)))); // removed here
  mm.forEach((x,k)=>{if(bm.get(k)===JSON.stringify(x))return; // unchanged here: keep the latest saved version
    const i=out.findIndex(y=>key(y)===k);if(i>=0)out[i]=x;else out.push(x);});
  return out;
}
// ─── storage in 'meta' (allowed by Firestore rules); IDs start with the date so range reads need no index ───
const DOCID=()=>firebase.firestore.FieldPath.documentId();
function rangeQ(prefix,a,b){return db.collection('meta').where(DOCID(),'>=',prefix+a).where(DOCID(),'<=',prefix+b+'~');}
function snapInto(target){return s=>{s.docChanges().forEach(c=>{if(c.type==='removed')delete target[c.doc.id];else target[c.doc.id]=fixVendors(c.doc.data());});};}

// Roster: one doc per store per date → rows [{name,designation,vendor,defShift,weekOff,start,end,shift,off,time}]
function rosterKey(store,date){return 'rost__'+date+'__'+sid(store);}
function getRoster(store,date){return RD.rosters[rosterKey(store,date)]||null;}
function latestRoster(store,beforeOrOn){
  let best=null;Object.values(RD.rosters).forEach(r=>{if(r.store===store&&(!beforeOrOn||r.date<=beforeOrOn)&&(!best||r.date>best.date))best=r;});
  return best||(beforeOrOn?latestRoster(store):null);
}
async function saveRosterDates(store,byDate,by){
  const now=new Date().toISOString(),refs=[],keys=[],base=[],mine=[];
  const ix={};(RD.emps[store]||[]).forEach(e=>{ix[nk(e.name)]=e;});
  Object.entries(byDate).forEach(([date,rows])=>{
    // saved rows always carry the agency and designation from the employee list
    rows=rows.map(x=>{const e=ix[nk(x&&x.name)];if(!e)return x;const y=Object.assign({},x);if(e.vendor&&agencyOf(e.vendor))y.vendor=e.vendor;if(e.designation)y.designation=e.designation;return y;});
    const k=rosterKey(store,date),doc=fixVendors({store,site:siteOf(store),date,rows:uniqRows(rows),updatedAt:now,by:by||store});
    base.push(RD.rosters[k]?JSON.parse(JSON.stringify(RD.rosters[k])):null);mine.push(doc);
    RD.rosters[k]=doc;refs.push(db.collection('meta').doc(k));keys.push(k);
  });
  if(!refs.length) return true;
  const res=[];
  for(let i=0;i<refs.length;i+=200){ // a transaction handles up to 500 docs: save in parts
    const R=refs.slice(i,i+200),B=base.slice(i,i+200),M=mine.slice(i,i+200);
    const out=await txWrite(R,curs=>curs.map((cur,j)=>{
      const b=B[j]&&B[j].rows,m=M[j];if(!cur||!b)return m; // new day, or no earlier copy here: save as is
      return Object.assign({},m,{rows:uniqRows(mergeByName(fixVendors({rows:cur.rows||[]}).rows,b,m.rows))});
    }),B.map(()=>null),'Roster save');
    if(out)out.forEach((d,j)=>{if(d)RD.rosters[keys[i+j]]=d;});res.push(out);
  }
  return res.every(Boolean)?true:'slow';
}
async function loadRosters(from,to){
  try{const s=await tmo(rangeQ('rost__',from,to).get(),12000);if(s)s.docs.forEach(d=>{RD.rosters[d.id]=fixVendors(d.data());});}
  catch(e){console.warn('loadRosters',e);RD.err=e.message;}
}
function listenRosters(from,to,cb){const f=snapInto(RD.rosters);return rangeQ('rost__',from,to).onSnapshot(s=>{f(s);cb&&cb();},e=>console.warn('rosters listen',e));}

// Store sessions: read/listen only this store's docs by exact ID (much faster than range reads across all stores)
async function loadStoreDocs(store,prefix,from,to,target){
  await Promise.all(rangeDates(from,to).map(dt=>tmo(db.collection('meta').doc(prefix+dt+'__'+sid(store)).get(),12000).then(s=>{if(s&&s.exists)target[s.id]=fixVendors(s.data());}).catch(e=>{RD.err=e.message;})));
}
function listenStoreDocs(store,prefix,from,to,target,cb){
  return rangeDates(from,to).map(dt=>db.collection('meta').doc(prefix+dt+'__'+sid(store)).onSnapshot(s=>{if(s.exists)target[s.id]=fixVendors(s.data());else delete target[s.id];cb&&cb();},e=>console.warn('listen',e)));
}
// Day confirmations
function dayKey(store,date){return 'rday__'+date+'__'+sid(store);}
function getDay(store,date){return RD.days[dayKey(store,date)]||null;}
async function loadDays(from,to){
  try{const s=await tmo(rangeQ('rday__',from,to).get(),12000);if(s)s.docs.forEach(d=>{RD.days[d.id]=fixVendors(d.data());});}
  catch(e){console.warn('loadDays',e);RD.err=e.message;}
}
function listenDays(from,to,cb){const f=snapInto(RD.days);return rangeQ('rday__',from,to).onSnapshot(s=>{f(s);cb&&cb();},e=>console.warn('days listen',e));}

// People + status for one store on one date. Each shift is confirmed separately (day.shifts = {DAY:{at,by},…}).
// marks: 'Absent' | 'Sick Leave' | 'Week Off' (week off moved to today) | 'Working' (came in on rostered week off)
// One row per person: same name listed twice in a roster → last one wins
// Person key = name + agency, so two different people who share a name (different agency) are never merged
function pk(x){return nk(x.name);} // one person per name per store per day: an agency or designation change never makes a second entry
function uniqRows(rows){const m=new Map();(rows||[]).forEach(x=>{const k=pk(x);if(m.has(k))m.delete(k);m.set(k,x);});return [...m.values()];}
// One entry per person per day: if a name appears in more than one shift (shift changed after a roster re-upload),
// the shift in the current roster wins; otherwise the later entry wins.
function uniqPeople(people,rows){
  const rs={};uniqRows(rows).forEach(x=>rs[pk(x)]=x.shift);
  const m=new Map();
  people.forEach(p=>{const k=pk(p),cur=m.get(k),want=rs[k];
    if(!cur){m.set(k,p);return;}
    if(want&&cur.shift===want&&p.shift!==want) return;
    m.set(k,p);});
  return [...m.values()];
}
function buildPeople(rows,m){
  return uniqRows(rows).map(x=>{
    const mk=m[nk(x.name)],def=x.start&&x.end?x.start+' - '+x.end:'';
    let status,time=x.off?'':(x.time||''),woChanged=false;
    if(x.off){if(mk==='Working'){status='Present';time=def;woChanged=true;}else if(mk==='Absent'){status='Absent';time=def;woChanged=true;}else status='Week Off';} // rostered week off marked Absent
    else if(mk==='Week Off'){status='Week Off';woChanged=true;}
    else status=(mk&&mk!=='Working')?mk:'Present';
    return {name:x.name,designation:x.designation,role:roleOf(x.designation),vendor:normVendor(x.vendor),shift:x.shift,time,status,woChanged,rosterOff:!!x.off};
  });
}
function shiftsConf(day){
  if(!day) return {};
  if(day.shifts) return day.shifts;
  if(day.confirmed){const o={};SHIFTS.forEach(s=>o[s]={at:day.confirmedAt,by:day.by});return o;} // older whole-day confirmations
  return {};
}
function dayPeople(store,date,marks){
  const day=getDay(store,date),r=getRoster(store,date),snap=(day&&day.people)||[];
  let sc=shiftsConf(day);
  // A confirmed shift goes back to Pending when the roster has changed who is in it since it was confirmed
  // (someone moved in or out, e.g. Night → Day). Marks already made are kept. Today and later only.
  if(r&&snap.length&&date>=todayIso()){
    const names=(L,s)=>new Set(L.filter(x=>x.shift===s&&!isGone(store,x.name,date)).map(x=>nk(x.name)));
    const rr=uniqRows(r.rows),stale=Object.keys(sc).filter(s=>{const a=names(rr,s),b=names(snap,s);return a.size!==b.size||[...a].some(k=>!b.has(k));});
    if(stale.length){sc=Object.assign({},sc);stale.forEach(s=>delete sc[s]);}
  }
  if(!r&&!snap.length) return {hasRoster:false,confirmed:false,partial:false,day,sc,shifts:[],done:[],people:[]};
  const fresh=r?buildPeople(r.rows,marks||(day&&day.marks)||{}):[],freshSh=new Set(fresh.map(p=>p.shift));
  // people moved into a shift after it was confirmed are not in that shift's saved list: still show them
  const snapIn=new Set(snap.filter(p=>sc[p.shift]).map(p=>pk(p)+'|'+p.shift));
  let people=marks?[...fresh,...snap.filter(p=>sc[p.shift]&&!freshSh.has(p.shift))]
                  :[...snap.filter(p=>sc[p.shift]),...fresh.filter(p=>!sc[p.shift]||!snapIn.has(pk(p)+'|'+p.shift))];
  const chgOf=new Map(snap.filter(p=>p.chg).map(p=>[nk(p.name)+'|'+p.shift,p.chg]));
  people=uniqPeople(people,r?r.rows:[]).map(p=>Object.assign({},p,{confirmed:!!sc[p.shift]},!p.chg&&chgOf.get(nk(p.name)+'|'+p.shift)?{chg:chgOf.get(nk(p.name)+'|'+p.shift)}:{}));
  // agency and designation always as in the employee list now: an Edit shows on every day, past ones and exports too
  const EI=empIndex(store);
  people=people.map(p=>{const e=EI.get(nk(p.name));if(!e)return p;const d=e.designation?normDesig(e.designation):p.designation,v=e.vendor?normVendor(e.vendor):p.vendor;
    return d===p.designation&&v===p.vendor?p:Object.assign({},p,{designation:d,vendor:v,role:roleOf(d)});});
  people=people.map(p=>p.status==='Sick Leave'?Object.assign({},p,{status:'Absent'}):p); // Sick Leave no longer used: old sick days count as Absent
  people=people.filter(p=>!isGone(store,p.name,date)&&!isLeadDesig(p.designation)); // removed staff: not shown from today / after their removal date; Sup / TL not tracked
  const shs=SHIFTS.filter(s=>people.some(p=>p.shift===s)),done=shs.filter(s=>sc[s]);
  return {hasRoster:true,confirmed:shs.length>0&&done.length===shs.length,partial:done.length>0&&done.length<shs.length,day,sc,shifts:shs,done,people};
}
async function clearShift(store,date,shift,by){
  const local=getDay(store,date);if(!local) return null;
  const r=getRoster(store,date),now=new Date().toISOString();let gone=[];
  const build=day=>{
  const sc=Object.assign({},shiftsConf(day));delete sc[shift];
  const snap=day.people||[];gone=snap.filter(p=>p.shift===shift);
  const inShift=new Set([...gone.map(p=>nk(p.name)),...(r?r.rows.filter(x=>x.shift===shift).map(x=>nk(x.name)):[])]);
  const marks=Object.assign({},day.marks||{});Object.keys(marks).forEach(k=>{if(inShift.has(k))delete marks[k];});
  const people=snap.filter(p=>p.shift!==shift);
  const t=tally(people.filter(p=>sc[p.shift]));
  const prevSc=shiftsConf(day)[shift],cleared=Object.assign({},day.cleared||{});
  if(prevSc)cleared[shift]={at:now,by:by||store,conf:prevSc,people:gone.map(p=>({name:p.name,status:p.status,chg:p.chg||null}))};
  return Object.assign({},day,{marks,shifts:sc,confirmed:false,people,cleared,clearedAt:now,clearedBy:by||store,
    counts:{total:t.total,weekOff:t.weekOff,present:t.present,absent:t.absent,sick:t.sick}});
  };
  RD.days[dayKey(store,date)]=build(local);
  const res=await txWrite([db.collection('meta').doc(dayKey(store,date))],([cur])=>[build(cur?fixVendors(cur):local)],[local],'Clear shift');
  const doc=(res&&res[0])||RD.days[dayKey(store,date)];RD.days[dayKey(store,date)]=doc;
  const site=doc.site||siteOf(store)||store;
  const b=db.batch();
  const dt=dOf(date),y=dt.getFullYear(),mo=dt.getMonth()+1,dd=dt.getDate();
  gone.forEach(p=>{const sh=SHIFT_ABC[p.shift]||p.shift;
    const id=[site,y,mo,dd,sh,p.name].map(x=>String(x??'').trim().replace(/[\/#\[\]\.]/g,'-')).join('|');
    b.delete(db.collection('attendance').doc(id));});
  if(gone.length)await safeCommit(b.commit(),10000,'Clear shift');
  return doc;
}
async function confirmShift(store,date,shift,marks,by){
  const r=getRoster(store,date);
  if(!r) throw new Error('No roster for this date');
  const now=new Date().toISOString(),local=getDay(store,date)||{};
  // built on the latest saved day, so another shift confirmed at the same time on another device is kept
  const build=day=>{
  const prev=shiftsConf(day),sc=Object.assign({},prev);
  const inShift=new Set(r.rows.filter(x=>x.shift===shift).map(x=>nk(x.name)));
  const movedIn=new Set(r.rows.filter(x=>x.shift===shift).map(pk));
  const merged=Object.assign({},day.marks||{});
  Object.keys(merged).forEach(k=>{if(inShift.has(k))delete merged[k];});
  Object.entries(marks||{}).forEach(([k,v])=>{if(inShift.has(k))merged[k]=v;});
  const cl=day.cleared&&day.cleared[shift],was=prev[shift]||(cl&&cl.conf)||null;
  // first confirmation is kept; later saves show as Updated with date and time
  sc[shift]={at:now,by:by||store,first:was?(was.first||was.at):now,firstBy:was?(was.firstBy||was.by||''):(by||store)};
  const fresh=buildPeople(r.rows,merged),snap=day.people||[];
  // who changed status after the shift was first confirmed: {from,to,at,by} kept on the person
  const oldP=new Map((prev[shift]?snap.filter(p=>p.shift===shift):((cl&&cl.people)||[])).map(p=>[nk(p.name),p]));
  const people0=SHIFTS.flatMap(s=>{
    if(s===shift) return fresh.filter(p=>p.shift===s).map(p=>{const o=was&&oldP.get(nk(p.name));if(!o)return p;
      const a=o.status==='Sick Leave'?'Absent':o.status;
      if(a!==p.status)return Object.assign({},p,{chg:{from:a,to:p.status,at:now,by:by||store}});
      return o.chg?Object.assign({},p,{chg:o.chg}):p;});
    const old=snap.filter(p=>p.shift===s&&!movedIn.has(pk(p)));
    return prev[s]&&old.length?old:fresh.filter(p=>p.shift===s);
  }).map(p=>{const q=Object.assign({},p);delete q.confirmed;return q;});
  const people=uniqPeople(people0,r.rows);
  const shs=SHIFTS.filter(s=>people.some(p=>p.shift===s)),all=shs.every(s=>sc[s]);
  const t=tally(people.filter(p=>sc[p.shift])),site=siteOf(store)||store;
  return {store,site,date,marks:merged,shifts:sc,confirmed:all,confirmedAt:now,by:by||store,people,
    counts:{total:t.total,weekOff:t.weekOff,present:t.present,absent:t.absent,sick:t.sick}};
  };
  RD.days[dayKey(store,date)]=build(local);
  const res=await txWrite([db.collection('meta').doc(dayKey(store,date))],([cur])=>[build(cur?fixVendors(cur):{})],[local],'Shift confirmation');
  const doc=(res&&res[0])||RD.days[dayKey(store,date)];RD.days[dayKey(store,date)]=doc;
  const people=doc.people,site=doc.site;
  const b=db.batch();
  // Mirror this shift into the classic 'attendance' collection so old History/Reports stay complete
  const dt=dOf(date),y=dt.getFullYear(),mo=dt.getMonth()+1,dd=dt.getDate();
  people.filter(p=>p.shift===shift).forEach(p=>{
    const sh=SHIFT_ABC[p.shift]||p.shift;
    const rec={staffName:p.name,site,store,shift:sh,shiftName:p.shift,timing:p.time||'',status:p.status,designation:p.designation,agency:p.vendor,day:String(dd),month:MONTHS[mo],year:String(y),dateKey:y*10000+mo*100+dd,submittedBy:by||store,source:'roster',submittedAt:now};
    const id=[site,y,mo,dd,sh,p.name].map(x=>String(x??'').trim().replace(/[\/#\[\]\.]/g,'-')).join('|');
    b.set(db.collection('attendance').doc(id),rec);
    // remove this person's record under any other shift for the same day (shift was changed) — no duplicates
    SHIFTS.filter(o=>o!==shift&&!r.rows.some(x=>x.shift===o&&nk(x.name)===nk(p.name))).forEach(o=>{const so=SHIFT_ABC[o]||o;
      b.delete(db.collection('attendance').doc([site,y,mo,dd,so,p.name].map(x=>String(x??'').trim().replace(/[\/#\[\]\.]/g,'-')).join('|')));});
  });
  await safeCommit(b.commit(),10000,'Shift confirmation');
  return doc;
}

// ─── tally ───
function tally(people){
  const t={total:people.length,weekOff:0,present:0,absent:0,sick:0};
  people.forEach(p=>{if(p.status==='Week Off')t.weekOff++;else if(p.status==='Absent'||p.status==='Sick Leave')t.absent++;else t.present++;});
  t.rostered=t.total-t.weekOff;
  t.absPct=t.rostered?((t.absent+t.sick)/t.rostered*100):0;
  return t;
}
const pctTxt=v=>v.toFixed(1)+'%';

// ─── CSV / Excel ───
function csvCell(v){v=String(v??'');return /[",\n]/.test(v)?'"'+v.replace(/"/g,'""')+'"':v;}
function downloadCsv(name,rows){
  const blob=new Blob(['\ufeff'+rows.map(r=>r.map(csvCell).join(',')).join('\r\n')],{type:'text/csv;charset=utf-8'});
  const a=document.createElement('a');a.href=URL.createObjectURL(blob);a.download=name;document.body.appendChild(a);a.click();setTimeout(()=>{URL.revokeObjectURL(a.href);a.remove();},500);
}
function parseCsvText(txt){
  const rows=[];let row=[],cell='',q=false;
  for(let i=0;i<txt.length;i++){const c=txt[i];
    if(q){if(c==='"'){if(txt[i+1]==='"'){cell+='"';i++;}else q=false;}else cell+=c;}
    else if(c==='"')q=true;else if(c===','||c==='\t'){row.push(cell);cell='';}
    else if(c==='\n'||c==='\r'){if(c==='\r'&&txt[i+1]==='\n')i++;row.push(cell);rows.push(row);row=[];cell='';}
    else cell+=c;}
  if(cell||row.length){row.push(cell);rows.push(row);}
  return rows.filter(r=>r.some(c=>String(c).trim()));
}
// Returns {grid (display text), raw (raw values — Excel date headers arrive as serial numbers)}
async function readSheetFile(file){
  if(/\.(xlsx|xls)$/i.test(file.name)){
    if(!window.XLSX) throw new Error('Excel reader not loaded — save as CSV and try again');
    const wb=XLSX.read(await file.arrayBuffer(),{type:'array'}),ws=wb.Sheets[wb.SheetNames[0]];
    const keep=r=>r.some(c=>String(c).trim());
    return {grid:XLSX.utils.sheet_to_json(ws,{header:1,raw:false,defval:''}).filter(keep),raw:XLSX.utils.sheet_to_json(ws,{header:1,raw:true,defval:''}).filter(keep)};
  }
  const g=parseCsvText((await file.text()).replace(/^\ufeff/,''));
  return {grid:g,raw:g};
}
