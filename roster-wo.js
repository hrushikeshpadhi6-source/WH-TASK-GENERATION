// ═══ Darkstore Roster Pro — Week Off / Absent check on confirmed attendance (15 days) ═══
// Flags people whose confirmed attendance shows more week offs or more absent days than allowed in 15 days.
// Only confirmed shifts count (what the store actually marked), not the roster plan.
const WO={month:null,half:0,max:3,maxAb:5,store:'',all:false,from:'',to:''};
function woRange(){
  const t=todayIso();
  if(WO.half===0)return [addDays(t,-14),t]; // last 15 days
  if(WO.half===3)return [t.slice(0,8)+'01',t]; // this month
  if(WO.half===4){if(!WO.from)WO.from=addDays(t,-14);if(!WO.to)WO.to=t;if(WO.to<WO.from)WO.to=WO.from;return [WO.from,WO.to];} // custom range
  const m=WO.month,y=+m.slice(0,4),mo=+m.slice(5,7),last=new Date(y,mo,0).getDate();
  return WO.half===1?[m+'-01',m+'-15']:[m+'-16',m+'-'+String(last).padStart(2,'0')];
}
async function woEnter(){
  if(!WO.month)WO.month=todayIso().slice(0,7);
  const el=document.getElementById('mgPaneWo');
  const [a,b]=woRange(),L=MG.loaded;
  if(L&&(a<L.from||b>L.rto)){
    el.innerHTML='<div class="loading"><span class="spin"></span> Loading…</div>';
    try{
      if(a<L.from){await Promise.all([loadRosters(a,L.from),loadDays(a,L.from)]);L.from=a;}
      if(b>L.rto){await loadRosters(addDays(L.rto,1),b);L.rto=b;}
    }catch(e){}
  }
  renderWo();
}
function woData(){
  const [a,b]=woRange(),t=todayIso(),dates=rangeDates(a,b<t?b:t),stores=WO.store?[WO.store]:storeList(),out=[];
  stores.forEach(code=>{
    const m=new Map();
    dates.forEach(d=>{const r=dayPeople(code,d);if(!r.hasRoster)return;
      r.people.filter(p=>p.confirmed).forEach(p=>{const k=nk(p.name);let x=m.get(k);
        if(!x){x={store:code,site:siteOf(code),name:p.name,designation:p.designation,vendor:p.vendor,shift:p.shift,wo:[],ab:[],days:0};m.set(k,x);}
        x.days++;x.designation=p.designation;x.vendor=p.vendor;x.shift=p.shift;
        if(p.status==='Week Off')x.wo.push(d);else if(p.status==='Absent'||p.status==='Sick Leave')x.ab.push(d);});});
    m.forEach(x=>{x.overWo=x.wo.length>WO.max;x.overAb=x.ab.length>WO.maxAb;out.push(x);});
  });
  return out.sort((p,q)=>p.store.localeCompare(q.store)||(q.wo.length+q.ab.length)-(p.wo.length+p.ab.length)||p.name.localeCompare(q.name));
}
const woD=L=>L.map(d=>fmtDate(d,{day:'numeric',month:'short'})).join(', ');
function renderWo(){
  const el=document.getElementById('mgPaneWo');if(!el)return;
  if(!WO.month){woEnter();return;}
  const [a,b]=woRange(),all=woData(),flag=all.filter(x=>x.overWo||x.overAb),list=WO.all?all:flag;
  const nWo=flag.filter(x=>x.overWo).length,nAb=flag.filter(x=>x.overAb).length,stores=new Set(flag.map(x=>x.store));
  const opt=(v,l,s)=>'<option value="'+esc(v)+'"'+(s?' selected':'')+'>'+esc(l)+'</option>';
  let h='<div class="card"><div class="card-h"><div><h3>Week Off and Absent check</h3></div>'+
    '<button class="btn sm" onclick="woExport()"'+(list.length?'':' disabled')+'>Export Excel</button></div>'+
    '<div class="row" style="padding:12px 16px;gap:10px;flex-wrap:wrap;align-items:flex-end">'+
    '<label class="fld">Period<select class="sel" onchange="WO.half=+this.value;woEnter()">'+opt(0,'Last 15 days',WO.half===0)+opt(3,'This month',WO.half===3)+opt(1,'1 to 15',WO.half===1)+opt(2,'16 to month end',WO.half===2)+opt(4,'Choose range',WO.half===4)+'</select></label>'+
    (WO.half===4?'<label class="fld">From<input class="inp" type="date" value="'+a+'" max="'+todayIso()+'" onchange="if(this.value){WO.from=this.value;woEnter();}"/></label><label class="fld">To<input class="inp" type="date" value="'+b+'" max="'+todayIso()+'" onchange="if(this.value){WO.to=this.value;woEnter();}"/></label>':'')+
    (WO.half===1||WO.half===2?'<label class="fld">Month<input class="inp" type="month" value="'+WO.month+'" max="'+todayIso().slice(0,7)+'" onchange="if(this.value){WO.month=this.value;woEnter();}"/></label>':'')+
    '<label class="fld">Store<select class="sel" onchange="WO.store=this.value;renderWo()">'+opt('','All stores',!WO.store)+storeList().map(s=>opt(s,storeLabel(s),WO.store===s)).join('')+'</select></label>'+
    '<label class="fld">Max week offs<input class="inp" type="number" min="0" max="15" value="'+WO.max+'" style="width:90px" onchange="WO.max=Math.max(0,+this.value||0);renderWo()"/></label>'+
    '<label class="fld">Max absent<input class="inp" type="number" min="0" max="15" value="'+WO.maxAb+'" style="width:90px" onchange="WO.maxAb=Math.max(0,+this.value||0);renderWo()"/></label>'+
    '<label class="row" style="gap:6px;padding-bottom:10px;font-size:13px"><input type="checkbox"'+(WO.all?' checked':'')+' onchange="WO.all=this.checked;renderWo()"/> Show everyone</label></div>'+
    '<div class="row" style="padding:0 16px 12px;gap:8px"><span class="pill '+(nWo?'bad':'ok')+'">'+nWo+' with too many week offs</span><span class="pill '+(nAb?'bad':'ok')+'">'+nAb+' with too many absents</span><span class="pill '+(stores.size?'warn':'ok')+'">'+stores.size+' stores</span><span class="pill mute">'+all.length+' people checked</span></div>';
  if(!list.length) h+='<div class="empty">'+(all.length?'No one is over the limit in this period.':'No confirmed attendance in this period.')+'</div>';
  else{
    h+='<div class="tw"><table class="t"><thead><tr><th>Store</th><th>Emp ID</th><th>Name</th><th>Designation</th><th>Agency</th><th>Shift</th><th class="n">Days</th><th class="n">Week offs</th><th>Week off dates</th><th class="n">Absent</th><th>Absent dates</th></tr></thead><tbody>';
    list.forEach(x=>{
      h+='<tr><td><b>'+esc(x.store)+'</b><div style="font-size:11px;color:var(--ink3)">'+esc(x.site)+'</div></td><td>'+esc(empIdOf(x.store,x.name,x.vendor))+'</td><td><b>'+esc(x.name)+'</b></td><td>'+esc(x.designation||'')+'</td><td>'+esc(x.vendor||'')+'</td><td>'+esc(SHIFT_LBL[x.shift]||x.shift||'')+'</td><td class="n">'+x.days+'</td>'+
        '<td class="n'+(x.overWo?' bad':'')+'"><b>'+x.wo.length+'</b></td><td style="font-size:12px">'+woD(x.wo)+'</td>'+
        '<td class="n'+(x.overAb?' bad':'')+'"><b>'+x.ab.length+'</b></td><td style="font-size:12px">'+woD(x.ab)+'</td></tr>';});
    h+='</tbody></table></div>';
  }
  el.innerHTML=h+'</div>';
}
function woExport(){
  const [a,b]=woRange(),all=woData(),list=WO.all?all:all.filter(x=>x.overWo||x.overAb);
  const rows=[['Store Code','Site','Emp ID','Name','Designation','Agency','Shift','Confirmed Days','Week Offs','Week Off Dates','Absent','Absent Dates','Flag']];
  list.forEach(x=>rows.push([x.store,x.site,empIdOf(x.store,x.name,x.vendor),x.name,x.designation||'',x.vendor||'',SHIFT_LBL[x.shift]||x.shift||'',x.days,x.wo.length,woD(x.wo),x.ab.length,woD(x.ab),[x.overWo?'Week off over '+WO.max:'',x.overAb?'Absent over '+WO.maxAb:''].filter(Boolean).join(', ')]));
  const n='Week off and absent check '+a+' to '+b;
  if(!window.XLSX){downloadCsv(n+'.csv',rows);return;}
  const wb=XLSX.utils.book_new(),ws=XLSX.utils.aoa_to_sheet(rows);ws['!cols']=[11,16,12,24,14,16,9,10,10,40,9,40,28].map(x=>({wch:x}));
  XLSX.utils.book_append_sheet(wb,ws,'Check');XLSX.writeFile(wb,n+'.xlsx');
}
