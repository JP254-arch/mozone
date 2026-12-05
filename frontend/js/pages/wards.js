/* MediCore HMS — wards page logic. Shared helpers (switchTab, initials, theme, sidebar) come from js/shared.js */
const wards=[
  {id:'ward-a',name:'Ward A',dept:'General Medicine',total:50,occupied:38,reserved:2,maint:2,nurse:'Sister Fatou Diallo',color:'#185FA5'},
  {id:'ward-b',name:'Ward B',dept:'Cardiology',total:40,occupied:35,reserved:1,maint:1,nurse:'Sister Priya Sharma',color:'#A32D2D'},
  {id:'ward-c',name:'Ward C',dept:'Orthopaedics',total:30,occupied:18,reserved:2,maint:2,nurse:'Sister Amaka Eze',color:'#3C3489'},
  {id:'ward-d',name:'Ward D',dept:'Maternity',total:35,occupied:26,reserved:3,maint:1,nurse:'Sister Lena Berg',color:'#993556'},
  {id:'ward-e',name:'Ward E',dept:'Paediatrics',total:30,occupied:22,reserved:1,maint:2,nurse:'Sister Yemi Obi',color:'#0F6E56'},
  {id:'ward-icu',name:'ICU',dept:'Intensive Care',total:20,occupied:19,reserved:0,maint:1,nurse:'Sister Ruth Addo',color:'#854F0B'},
];
const admissions=[
  {patient:'Amira Khalil',id:'#P-10041',ward:'Ward B',bed:'Bed 14',dept:'Cardiology',doctor:'Dr. Mensah',date:'07 May 2026',days:0,status:'Monitoring'},
  {patient:'Fatima Al-Rashid',id:'#P-10040',ward:'ICU',bed:'Bed 2',dept:'ICU',doctor:'Dr. Okafor',date:'07 May 2026',days:0,status:'Critical'},
  {patient:'Tom Hargreaves',id:'#P-10039',ward:'Ward C',bed:'Bed 7',dept:'Orthopaedics',doctor:'Dr. Nair',date:'06 May 2026',days:1,status:'Observation'},
  {patient:'Sofia Andersson',id:'#P-10038',ward:'Ward D',bed:'Bed 3',dept:'Maternity',doctor:'Dr. Kowalski',date:'06 May 2026',days:1,status:'Stable'},
  {patient:'Lucia Santos',id:'#P-10034',ward:'Ward D',bed:'Bed 9',dept:'Maternity',doctor:'Dr. Kowalski',date:'02 May 2026',days:5,status:'Stable'},
];
const statusMap={Monitoring:'pill-blue',Critical:'pill-red',Observation:'pill-amber',Stable:'pill-green'};
function renderBedMap(){
  document.getElementById('bedMap').innerHTML=wards.map(w=>{
    const avail=w.total-w.occupied-w.reserved-w.maint;
    const pct=Math.round(w.occupied/w.total*100);
    let beds='';
    for(let i=1;i<=w.total;i++){
      let cls='available',label='—',detail='Free';
      if(i<=w.occupied){cls=w.id==='ward-icu'&&i<=3?'critical':'occupied';label=`P-${10000+i}`;detail=w.id==='ward-icu'&&i<=3?'Critical':'Admitted';}
      else if(i<=w.occupied+w.reserved){cls='reserved';label='RSVD';detail='Reserved';}
      else if(i>w.total-w.maint){cls='maintenance';label='MAINT';detail='Out of service';}
      beds+=`<div class="bed ${cls}"><div class="bed-num">Bed ${i}</div><div class="bed-name">${label}</div><div class="bed-detail">${detail}</div></div>`;
    }
    const barColor=pct>90?'var(--red)':pct>70?'var(--amber)':'var(--green)';
    return `<div class="ward-section"><div class="ward-header"><div><span class="ward-title">${w.name} — ${w.dept}</span><div class="occ-bar"><div class="occ-fill" style="width:${pct}%;background:${barColor}"></div></div><span style="font-size:11px;color:var(--muted);margin-left:6px">${pct}% occupied</span></div><div class="ward-meta">${w.occupied}/${w.total} beds · ${avail} available · ${w.reserved} reserved</div></div><div class="bed-grid">${beds}</div></div>`;
  }).join('');
}
function renderWardSummary(){
  document.getElementById('wardSummary').innerHTML=wards.map(w=>{
    const pct=Math.round(w.occupied/w.total*100);
    const avail=w.total-w.occupied-w.reserved-w.maint;
    const barColor=pct>90?'var(--red)':pct>70?'var(--amber)':'var(--green)';
    return `<div class="ws-card"><div class="ws-name">${w.name}</div><div class="ws-dept">${w.dept}</div><div class="ws-bar"><div class="ws-fill" style="width:${pct}%;background:${barColor}"></div></div><div class="ws-nums"><span>${w.occupied} occupied</span><span>${avail} free</span><span style="font-weight:600">${pct}%</span></div></div>`;
  }).join('');
  document.getElementById('wardTable').innerHTML=wards.map(w=>{
    const avail=w.total-w.occupied-w.reserved-w.maint;
    const pct=Math.round(w.occupied/w.total*100);
    const barColor=pct>90?'var(--red)':pct>70?'var(--amber)':'var(--green)';
    return `<tr><td><strong>${w.name}</strong></td><td>${w.dept}</td><td>${w.total}</td><td>${w.occupied}</td><td style="color:var(--green);font-weight:600">${avail}</td><td><div style="display:flex;align-items:center;gap:6px"><div style="width:60px;height:5px;background:var(--card2);border-radius:3px;overflow:hidden"><div style="width:${pct}%;height:100%;background:${barColor};border-radius:3px"></div></div><span style="font-size:11px">${pct}%</span></div></td><td style="font-size:12px">${w.nurse}</td><td><button class="btn" style="padding:4px 8px;font-size:10px"><i class="ti ti-eye"></i></button></td></tr>`;
  }).join('');
}
function renderAdmissions(data){
  document.getElementById('admTable').innerHTML=data.map(a=>`<tr>
    <td><div style="font-weight:600;font-size:12px">${a.patient}</div><div style="font-size:10px;color:var(--muted)">${a.id}</div></td>
    <td><strong>${a.ward}</strong> / ${a.bed}</td><td>${a.dept}</td><td>${a.doctor}</td><td>${a.date}</td>
    <td>${a.days}d</td>
    <td><span class="pill ${statusMap[a.status]||'pill-blue'}">${a.status}</span></td>
    <td><div style="display:flex;gap:4px;"><button class="btn" style="padding:3px 8px;font-size:10px">Transfer</button><button class="btn danger" style="padding:3px 8px;font-size:10px">Discharge</button></div></td>
  </tr>`).join('');
}
function filterAdmissions(){
  const q=document.getElementById('admSearch').value.toLowerCase();
  const w=document.getElementById('wardFilter').value;
  renderAdmissions(admissions.filter(a=>(!q||(a.patient+a.ward+a.doctor).toLowerCase().includes(q))&&(!w||a.ward===w)));
}
function updateBeds(){
  const sel=document.getElementById('bedSelect');
  const ward=document.getElementById('wardSelect').value;
  const beds=ward.includes('ICU')?['Bed 5 (available)','Bed 8 (available)']:['Bed 2 (available)','Bed 6 (available)','Bed 11 (available)','Bed 15 (available)'];
  sel.innerHTML=beds.map(b=>`<option>${b}</option>`).join('');
}

renderBedMap();renderWardSummary();renderAdmissions(admissions);
