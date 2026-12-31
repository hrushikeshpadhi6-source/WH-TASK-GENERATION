// ═══ Darkstore Roster Pro — Settings: backup download and Supervisor / TL clean-up ═══
const SETG={month:null,busy:false};
function setRender(){
  const el=document.getElementById('mgSet');if(!el)return;
  if(!SETG.month)SETG.month=todayIso().slice(0,7);
  const leads=[];storeList().forEach(s=>(RD.emps[s]||[]).forEach(e=>{if(isLeadDesig(e.designation))leads.push({store:s,e});}));
  let h='<div class="card"><div class="card-h"><div><h3>Backup</h3><div class="sub">Download a copy of one month: employees, roster, attendance and OT for every store. Keep it safe, for example in Google Drive.</div></div></div>'+
    '<div class="card-b row" style="gap:10px;align-items:flex-end;flex-wrap:wrap">'+
    '<label class="fld">Month<input class="inp" type="month" value="'+SETG.month+'" max="'+todayIso().slice(0,7)+'" onchange="if(this.value)SETG.month=this.value"/></label>'+
    '<button class="btn pri"'+(SETG.busy?' disabled':'')+' onclick="backupRun(\'xlsx\')">Download Excel backup</button>'+
    '<button class="btn"'+(SETG.busy?' disabled':'')+' onclick="backupRun(\'json\')">Download full data file</button></div></div>';
  h+='<div class="card"><div class="card-h"><div><h3>Supervisor / TL records</h3><div class="sub">Supervisors and Team Leaders are no longer used. Delete removes them for good from the employee list, roster days, attendance and OT.</div></div>'+
    (leads.length?'<button class="btn sm" style="color:var(--bad)"'+(SETG.busy?' disabled':'')+' onclick="leadsDelete()">Delete all '+leads.length+'</button>':'')+'</div>'+
    (leads.length?'<div class="tw"><table class="t"><thead><tr><th>Store</th><th>Name</th><th>Designation</th><th>Agency</th><th>Status</th></tr></thead><tbody>'+
      leads.map(({store,e})=>'<tr><td class="mono">'+esc(store)+'</td><td><b>'+esc(e.name)+'</b></td><td>'+esc(e.designation)+'</td><td>'+esc(e.vendor||'—')+'</td><td>'+(e.status==='Removed'?'Removed':'Active')+'</td></tr>').join('')+'</tbody></table></div>'
      :'<div class="empty">No Supervisor / TL records left.</div>')+'</div>';
  el.innerHTML=h;
}
async function leadsDelete(){
  const leads=[];storeList().forEach(s=>(RD.emps[s]||[]).forEach(e=>{if(isLeadDesig(e.designation))leads.push({store:s,name:e.name});}));
  if(!leads.length)return;
  if(!confirm('Delete '+leads.length+' Supervisor / TL record(s) for good?\nThis removes them from the employee list, every roster day, attendance and OT. It can not be undone.\n\nTip: download a backup first.'))return;
  askPw('Deleting Supervisor / TL records needs the delete password.',async()=>{
    SETG.busy=true;setRender();let n=0;
    for(const x of leads){toast('Deleting '+x.name+' ('+x.store+')… '+(n+1)+' of '+leads.length+', keep this page open');
      try{await empDeleteRun(x.store,nk(x.name));n++;}catch(e){}}
    SETG.busy=false;setRender();toast(n+' of '+leads.length+' Supervisor / TL record(s) deleted'+(n<leads.length?'. Press Delete all again to finish the rest':''),n<leads.length);
  },'del');
}
async function backupRun(kind){
  const m=SETG.month,y=+m.slice(0,4),mo=+m.slice(5,7),from=m+'-01',to=m+'-'+String(new Date(y,mo,0).getDate()).padStart(2,'0');
  SETG.busy=true;setRender();toast('Preparing backup for '+MONTHS[mo]+' '+y+'…');
  try{
    await Promise.all([loadRosters(from,to),loadDays(from,to<todayIso()?to:todayIso())]);
    const ot=[];try{const s=await tmo(rangeQ('ot__',from,to).get(),12000);if(s)s.docs.forEach(d=>ot.push(Object.assign({id:d.id},d.data())));}catch(e){}
    const inM=(id,p)=>id.startsWith(p)&&id.slice(p.length,p.length+10)>=from&&id.slice(p.length,p.length+10)<=to;
    const rosters=Object.entries(RD.rosters).filter(([id])=>inM(id,'rost__')).sort((a,b)=>a[0].localeCompare(b[0]));
    const days=Object.entries(RD.days).filter(([id])=>inM(id,'rday__')).sort((a,b)=>a[0].localeCompare(b[0]));
    const name='Darkstore backup '+m;
    if(kind==='json'){
      const data={app:'Darkstore Roster Pro',month:m,exportedAt:new Date().toISOString(),stores:RD.stores,agencies:{list:RD.agencies,renames:RD.agRen||{}},
        employees:RD.emps,rosters:Object.fromEntries(rosters),days:Object.fromEntries(days),ot};
      const a=document.createElement('a');a.href=URL.createObjectURL(new Blob([JSON.stringify(data)],{type:'application/json'}));a.download=name+'.json';
      document.body.appendChild(a);a.click();setTimeout(()=>{URL.revokeObjectURL(a.href);a.remove();},500);
    }else{
      if(!window.XLSX)throw new Error('Excel library not loaded, refresh and try again');
      const E=[['Store Code','Emp ID','Name','Designation','Agency','Shift','Start','End','Week Off','Joining Date','Status','Removed On','Reason']];
      storeList().forEach(s=>(RD.emps[s]||[]).forEach(e=>E.push([s,e.empId||'',e.name,e.designation||'',e.vendor||'',SHIFT_LBL[e.shift]||e.shift||'',e.start||'',e.end||'',e.weekOff||'',e.joinDate||'',e.status||'Active',e.removedAt?e.removedAt.slice(0,10):'',e.removedReason||''])));
      const R=[['Date','Store Code','Name','Designation','Agency','Shift','Week Off','Timing']];
      rosters.forEach(([,r])=>(r.rows||[]).forEach(x=>R.push([r.date,r.store,x.name,x.designation||'',x.vendor||'',SHIFT_LBL[x.shift]||x.shift||'',x.off?'WO':'',x.time||''])));
      const A=[['Date','Store Code','Name','Designation','Agency','Shift','Status','Shift Confirmed','Confirmed At']];
      days.forEach(([,d])=>{const sc=shiftsConf(d);(d.people||[]).forEach(p=>{const c=sc[p.shift];A.push([d.date,d.store,p.name,p.designation||'',p.vendor||'',SHIFT_LBL[p.shift]||p.shift||'',p.status==='Sick Leave'?'Absent':p.status,c?'Yes':'No',c&&c.at?new Date(c.at).toLocaleString('en-GB'):'']);});});
      const O=[['Date','Store Code','Name','Designation','Agency','OT Hours']];
      ot.forEach(r=>O.push([r.date||'',r.store||'',r.name||'',r.designation||'',r.vendor||'',r.hours??'']));
      const wb=XLSX.utils.book_new(),add=(rows,n,w)=>{const ws=XLSX.utils.aoa_to_sheet(rows);ws['!cols']=w.map(x=>({wch:x}));XLSX.utils.book_append_sheet(wb,ws,n);};
      add(E,'Employees',[10,12,24,14,16,9,10,10,11,12,10,12,16]);add(R,'Roster',[11,10,24,14,16,9,9,18]);add(A,'Attendance',[11,10,24,14,16,9,10,10,20]);add(O,'OT',[11,10,24,14,16,9]);
      XLSX.writeFile(wb,name+'.xlsx');
    }
    toast('Backup downloaded · '+rosters.length+' roster days, '+days.length+' attendance days');
  }catch(e){toast('Backup failed: '+e.message,true);}
  SETG.busy=false;setRender();
}
