// ═══ Darkstore Roster Pro — upload a month attendance sheet to fix attendance ═══
// Reads the same layout as the month download (one row per person, P / A / SL / WO per date),
// shows every change first, and saves only after the admin password.
const IMP={el:null,month:null,parsed:null,busy:false,prog:''};
const IMP_MON=['january','february','march','april','may','june','july','august','september','october','november','december'];
const impScope=()=>SESSION&&SESSION.type==='site'?SESSION.store:null;
const impStatusLbl={P:'P',A:'A',SL:'SL',WO:'WO','-':'Not confirmed','':'Blank'};

function impCode(v){
  let s=String(v==null?'':v).trim().toUpperCase().replace(/\*+$/,'').trim();
  if(!s||['-','–','—','N/A','NA','#N/A'].includes(s)) return '';
  if(['P','PRESENT'].includes(s)) return 'P';
  if(['A','AB','ABSENT'].includes(s)) return 'A';
  if(['SL','S','SICK','SICK LEAVE'].includes(s)) return 'SL';
  if(['WO','W/O','W.O','OFF','WEEK OFF','WEEKOFF'].includes(s)) return 'WO';
  return null;
}
function impShift(v){const s=String(v||'').trim().toUpperCase();if(SHIFTS.includes(s))return s;const f=SHIFTS.find(x=>String(SHIFT_LBL[x]).toUpperCase()===s);return f||'';}

function impRender(id){
  id=id||IMP.el;const el=document.getElementById(id);if(!el)return;IMP.el=id;
  const t=todayIso(),m=IMP.month||t.slice(0,7),P=IMP.parsed&&IMP.parsed.el===id?IMP.parsed:null;
  let h='<div class="card"><div class="card-h"><div><h3>Upload attendance sheet</h3><div class="sub">Fix a month from Excel. Same layout as the month download: one row per person, P / A / WO under each date. Leave a cell blank, - or N/A to keep it as it is.</div></div>'+
    '<div class="row" style="gap:8px"><input class="inp" type="month" id="'+id+'M" value="'+m+'" max="'+t.slice(0,7)+'" onchange="IMP.month=this.value" style="padding:5px 8px;font-size:12px"/>'+
    '<button class="btn sm" onclick="impSample(\''+id+'\')">Download sample</button>'+
    '<label class="btn pri sm" style="cursor:pointer">Choose file<input type="file" accept=".xlsx,.xls,.csv" hidden onchange="impFile(this.files[0],\''+id+'\');this.value=\'\'"/></label></div></div>';
  if(IMP.busy) h+='<div class="card-b"><span class="spin"></span> Saving… '+esc(IMP.prog)+' · keep this page open</div>';
  else if(P) h+=impPreviewHtml(P);
  else h+='<div class="card-b" style="font-size:13px;color:var(--ink2)">1. Pick the month and press <b>Download sample</b>. 2. Correct the P / A / WO cells in Excel. 3. Press <b>Choose file</b>, check the changes, then <b>Confirm upload</b>.</div>';
  el.innerHTML=h+'</div>';
}

// Sample = the month sheet as it is saved now (store login: this store; Operations: the month download)
async function impSample(id){
  const v=(document.getElementById(id+'M')||{}).value||todayIso().slice(0,7);IMP.month=v;
  if(!impScope()){const mm=document.getElementById('mgMonth');if(mm)mm.value=v;return exportMonth();}
  const store=impScope(),[y,mo]=v.split('-').map(Number),from=v+'-01',last=isoOf(new Date(y,mo,0));
  if(from>todayIso()){toast('That month has not started yet',true);return;}
  toast('Preparing '+MONTHS[mo]+' '+y+'…');
  await impLoad([store],from,last);
  const dates=rangeDates(from,last),recs=[];
  dates.forEach(d=>{if(d>todayIso())return;dayPeople(store,d).people.forEach(p=>recs.push(Object.assign({},p,{store,site:siteOf(store),date:d,confirmed:!!p.confirmed})));});
  if(!recs.length){toast('No roster saved for '+MONTHS[mo]+' '+y,true);return;}
  buildSheet({dates,recs},d=>String(dOf(d).getDate()),'Darkstore attendance '+MONTHS[mo]+' '+y+' '+store+'.csv',MONTHS[mo]+' '+y);
}
async function impLoad(stores,from,to){
  const e0=RD.err,t=todayIso();
  for(const s of stores){try{await loadStoreDocs(s,'rost__',from,to,RD.rosters);await loadStoreDocs(s,'rday__',from,to>t?t:to,RD.days);}catch(x){}}
  RD.err=e0;
}

// ─── read the file ───
function impParse(A,fallback){
  const h=A.findIndex(r=>r.some(c=>nk(c)==='name'));if(h<0) return {err:'No "Name" column found. Use the sample layout.'};
  const H=A[h].map(c=>nk(String(c).replace(/\s+/g,' ')));
  const col=(...ks)=>H.findIndex(c=>ks.includes(c));
  const cName=col('name'),cStore=col('store code','store'),cDes=col('designation'),cAg=col('agency'),cSh=col('shift');
  // month: from the title (e.g. "Attendance November 2026"), else the month picked above
  let ym=null;const top=A.slice(0,h+1).flat().map(String).join(' ');
  const mt=top.match(/\b(jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)[a-z]*\.?\s*[-,]?\s*(\d{4})\b/i);
  if(mt) ym=mt[2]+'-'+String(IMP_MON.findIndex(x=>x.startsWith(mt[1].toLowerCase()))+1).padStart(2,'0');
  else if(fallback) ym=fallback;
  const days=[];
  A[h].forEach((v,j)=>{
    if(j<=cName||[cStore,cDes,cAg,cSh].includes(j)) return;
    let iso=null;
    if(v instanceof Date&&!isNaN(v)) iso=isoOf(v);
    else if(typeof v==='number'&&Number.isInteger(v)&&v>=1&&v<=31){if(ym)iso=ym+'-'+String(v).padStart(2,'0');}
    else{const s=String(v).trim(),m1=s.match(/^(\d{1,2})[-\s\/]([A-Za-z]{3,})(?:[-\s\/,]+(\d{4}))?/),m2=s.match(/^(\d{1,2})(?:\s|$)/);
      const mi=m1?IMP_MON.findIndex(x=>x.startsWith(m1[2].toLowerCase().slice(0,3))):-1; // "01-Nov-2026" (a day name like "1 Sun" is not a month)
      if(mi>=0){const yy=m1[3]||(ym?ym.slice(0,4):String(dOf(todayIso()).getFullYear()));iso=yy+'-'+String(mi+1).padStart(2,'0')+'-'+m1[1].padStart(2,'0');}
      else if(m2&&ym) iso=ym+'-'+m2[1].padStart(2,'0');}
    if(iso&&!isNaN(dOf(iso))&&isoOf(dOf(iso))===iso) days.push([j,iso]);
  });
  if(!days.length) return {err:ym?'No date columns found under the header row.':'Could not tell the month. Pick it above and choose the file again.'};
  const people=[],bad=[];
  for(let i=h+1;i<A.length;i++){
    const r=A[i],name=String(r[cName]==null?'':r[cName]).replace(/\s+/g,' ').trim();
    if(!name||/^(total|absent\s*%|absenteeism|key:|attendance)/i.test(name)) continue;
    const p={name,store:cStore>=0?String(r[cStore]||'').trim().toUpperCase():'',desig:cDes>=0?String(r[cDes]||'').trim():'',vendor:cAg>=0?String(r[cAg]||'').trim():'',shift:cSh>=0?impShift(r[cSh]):'',cells:{}};
    days.forEach(([j,iso])=>{const c=impCode(r[j]);if(c===null)bad.push(name+' '+fmtShort(iso)+': "'+r[j]+'"');else if(c)p.cells[iso]=c;});
    if(Object.keys(p.cells).length) people.push(p);
  }
  return {ym,dates:days.map(x=>x[1]),people,bad};
}
function impCur(store,d,name){
  const k=nk(name),p=dayPeople(store,d).people.find(x=>nk(x.name)===k);if(!p) return '';
  return p.status==='Week Off'?'WO':!p.confirmed?'-':p.status==='Absent'?'A':p.status==='Sick Leave'?'SL':'P';
}
async function impFile(file,id){
  if(!file) return;
  if(!window.XLSX){toast('Excel reader is still loading, try again in a moment',true);return;}
  IMP.el=id;IMP.parsed=null;
  let A;try{const wb=XLSX.read(await file.arrayBuffer(),{type:'array',cellDates:true});A=XLSX.utils.sheet_to_json(wb.Sheets[wb.SheetNames[0]],{header:1,raw:true,defval:''});}
  catch(e){toast('Could not read the file: '+e.message,true);return;}
  const R=impParse(A,(document.getElementById(id+'M')||{}).value);
  if(R.err){toast(R.err,true);impRender(id);return;}
  const scope=impScope(),t=todayIso(),mgs=(document.getElementById('mgSite')||{}).value||'';
  const ignored=[],ok=[];
  R.people.forEach(p=>{const s=scope||p.store||mgs;
    if(scope&&p.store&&p.store!==scope){ignored.push(p.name+' ('+p.store+')');return;}
    if(!s||!storeList().includes(s)){ignored.push(p.name+(p.store?' ('+p.store+', unknown store)':' (no store code)'));return;}
    ok.push(Object.assign(p,{store:s}));});
  const stores=[...new Set(ok.map(p=>p.store))],from=R.dates.slice().sort()[0],to=R.dates.slice().sort().pop();
  toast('Checking '+ok.length+' people…');
  await impLoad(stores,from,to);
  const changes=[],fresh=[],skipped={future:0,removed:0};
  ok.forEach(p=>{
    const e=(RD.emps[p.store]||[]).find(x=>nk(x.name)===nk(p.name));
    const inRoster=Object.values(RD.rosters).some(r=>r&&r.store===p.store&&r.rows&&r.rows.some(y=>nk(y.name)===nk(p.name)));
    const ds=Object.keys(p.cells).sort();
    if(!e&&!inRoster){
      if(!agencyOf(p.vendor)){ignored.push(p.name+' (new name, agency '+(p.vendor?'"'+p.vendor+'" not in the list':'missing')+')');return;}
      fresh.push({name:p.name,store:p.store,designation:normDesig(p.desig||'Associate'),vendor:agencyOf(p.vendor),defShift:p.shift||'DAY',joinDate:ds[0]});}
    ds.forEach(d=>{
      if(d>t){skipped.future++;return;}
      if(e&&e.status==='Removed'&&e.removedAt&&d>e.removedAt.slice(0,10)){skipped.removed++;return;}
      const cur=impCur(p.store,d,p.name),code=p.cells[d];
      if(cur!==code) changes.push({store:p.store,date:d,name:e?e.name:p.name,cur,code,shift:p.shift,desig:p.desig,vendor:p.vendor});
    });
  });
  for(const s of stores){if(elsewhereBlock(activeElsewhere(s,fresh.filter(x=>x.store===s).map(x=>x.name)))){impRender(id);return;}}
  IMP.parsed={el:id,ym:R.ym,people:ok.length,stores,changes,fresh,ignored,bad:R.bad,skipped};
  impRender(id);
}
function impPreviewHtml(P){
  const mo=P.ym?MONTHS[+P.ym.slice(5,7)]+' '+P.ym.slice(0,4):'';
  const multi=P.stores.length>1||!impScope();
  let h='<div class="card-b">';
  h+='<div class="note '+(P.changes.length?'warn':'ok')+'" style="margin-bottom:10px"><b>'+esc(mo)+' · '+P.people+' people read · '+P.changes.length+' change(s) to save</b>'+(P.stores.length&&!impScope()?' · '+esc(P.stores.join(', ')):'')+'</div>';
  if(P.fresh.length) h+='<div class="note" style="margin-bottom:8px"><b>'+P.fresh.length+' new name(s)</b> not in this store yet, they will be added to the employee list and roster: '+esc(P.fresh.map(x=>x.name).join(', '))+'. Check the spelling matches if they already exist.</div>';
  if(P.ignored.length) h+='<div class="note warn" style="margin-bottom:8px"><b>'+P.ignored.length+' row(s) ignored</b>: '+esc(P.ignored.slice(0,10).join(', '))+(P.ignored.length>10?'…':'')+'</div>';
  if(P.bad.length) h+='<div class="note bad" style="margin-bottom:8px"><b>'+P.bad.length+' cell(s) not understood</b> and left as they are (use P, A or WO): '+esc(P.bad.slice(0,8).join('; '))+(P.bad.length>8?'…':'')+'</div>';
  if(P.skipped.future||P.skipped.removed) h+='<div class="note" style="margin-bottom:8px">Skipped: '+(P.skipped.future?P.skipped.future+' future date cell(s)':'')+(P.skipped.future&&P.skipped.removed?', ':'')+(P.skipped.removed?P.skipped.removed+' cell(s) after a removal date':'')+'.</div>';
  if(P.changes.length){
    const L=P.changes.slice().sort((a,b)=>a.store.localeCompare(b.store)||a.name.localeCompare(b.name)||a.date.localeCompare(b.date));
    const cls=c=>c==='A'?' class="bad"':c==='SL'?' class="sick"':c==='WO'?' class="wo"':c==='P'?' class="ok"':'';
    h+='<div class="tw" style="max-height:360px;overflow:auto;border:1px solid var(--line);border-radius:8px"><table class="t"><thead><tr>'+(multi?'<th>Store</th>':'')+'<th>Name</th><th>Date</th><th>Now</th><th>From sheet</th></tr></thead><tbody>'+
      L.slice(0,300).map(c=>'<tr>'+(multi?'<td class="mono">'+esc(c.store)+'</td>':'')+'<td><b>'+esc(c.name)+'</b></td><td>'+fmtShort(c.date)+'</td><td'+cls(c.cur)+'>'+esc(impStatusLbl[c.cur]||c.cur)+'</td><td'+cls(c.code)+'>'+esc(c.code)+'</td></tr>').join('')+
      (L.length>300?'<tr><td colspan="5" class="empty">…and '+(L.length-300)+' more</td></tr>':'')+'</tbody></table></div>';
    h+='<div class="row" style="margin-top:12px"><button class="btn pri" onclick="impConfirm()">Confirm upload ('+P.changes.length+' change'+(P.changes.length>1?'s':'')+')</button><button class="btn" onclick="IMP.parsed=null;impRender()">Cancel</button></div>';
  } else h+='<div class="row"><span style="font-size:13px;color:var(--ink2)">Nothing to change, the app already matches this sheet.</span><button class="btn" onclick="IMP.parsed=null;impRender()">Close</button></div>';
  return h+'</div>';
}

// ─── save ───
function impConfirm(){
  const P=IMP.parsed;if(!P||!P.changes.length)return;
  askPw('Uploading '+P.changes.length+' attendance change(s) needs the admin password.',impRun);
}
async function impRun(){
  const P=IMP.parsed;if(!P)return;
  const by=SESSION.type==='mgr'?'Admin':SESSION.store;
  IMP.busy=true;IMP.prog='';impRender();
  try{
    // new people → employee list
    for(const s of P.stores){const nw=P.fresh.filter(x=>x.store===s);if(!nw.length)continue;
      const em=mergeEmps(s,nw,by);await saveEmps(s,em.list);}
    const groups={};P.changes.forEach(c=>{const k=c.store+'|'+c.date;(groups[k]=groups[k]||[]).push(c);});
    const keys=Object.keys(groups).sort();let done=0,fail=0;
    for(const k of keys){
      const [store,d]=k.split('|'),L=groups[k];
      try{
        const r=getRoster(store,d);const rows=r&&r.rows?JSON.parse(JSON.stringify(r.rows)):[];let rch=!r;
        const day=getDay(store,d)||{},marks=Object.assign({},day.marks||{}),shifts=new Set();
        L.forEach(c=>{
          const key=nk(c.name);let x=rows.find(y=>nk(y.name)===key);
          if(!x){const e=(RD.emps[store]||[]).find(y=>nk(y.name)===key)||{};
            x={name:e.name||c.name,designation:e.designation||normDesig(c.desig||'Associate'),vendor:normVendor(e.vendor||c.vendor||''),defShift:e.shift||c.shift||'DAY',shift:c.shift||e.shift||'DAY',weekOff:e.weekOff||'',start:e.start||'',end:e.end||'',joinDate:e.joinDate||'',off:c.code==='WO'};
            x.time=x.off?'':(x.start&&x.end?x.start+' - '+x.end:'');rows.push(x);rch=true;}
          shifts.add(x.shift);
          if(c.code==='P'){if(x.off)marks[key]='Working';else delete marks[key];}
          else if(c.code==='A')marks[key]='Absent';
          else if(c.code==='SL')marks[key]='Sick Leave';
          else if(c.code==='WO'){if(x.off)delete marks[key];else marks[key]='Week Off';}
        });
        if(rch) await saveRosterDates(store,{[d]:rows},by);
        for(const sh of shifts) await confirmShift(store,d,sh,marks,by);
        done++;
      }catch(e){fail++;console.warn('import',k,e);}
      IMP.prog=(done+fail)+' of '+keys.length+' day(s)';impRender();
    }
    IMP.busy=false;IMP.parsed=null;impRender();
    toast('Attendance uploaded · '+P.changes.length+' change(s) on '+done+' day(s)'+(fail?' · '+fail+' day(s) failed, upload again to retry':''),!!fail);
    if(SESSION.type==='site')renderSite();else if(typeof renderMgr==='function')renderMgr();
  }catch(e){IMP.busy=false;impRender();toast('Upload failed: '+e.message,true);}
}
