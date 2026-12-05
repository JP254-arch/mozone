/* MediCore HMS — patients page logic. Shared helpers (switchTab, initials, theme, sidebar) come from js/shared.js */
const patients=[
  {id:'#P-10041',name:'Amira Khalil',age:34,gender:'Female',dept:'Cardiology',doctor:'Dr. Mensah',date:'07 May 2026',status:'Admitted'},
  {id:'#P-10040',name:'Fatima Al-Rashid',age:29,gender:'Female',dept:'ICU',doctor:'Dr. Okafor',date:'07 May 2026',status:'Critical'},
  {id:'#P-10039',name:'Tom Hargreaves',age:51,gender:'Male',dept:'Orthopaedics',doctor:'Dr. Nair',date:'06 May 2026',status:'Admitted'},
  {id:'#P-10038',name:'Sofia Andersson',age:27,gender:'Female',dept:'Maternity',doctor:'Dr. Kowalski',date:'06 May 2026',status:'Admitted'},
  {id:'#P-10037',name:'Kwame Asante',age:44,gender:'Male',dept:'General Medicine',doctor:'Dr. Pham',date:'05 May 2026',status:'Discharged'},
  {id:'#P-10036',name:'Elena Petrov',age:62,gender:'Female',dept:'Neurology',doctor:'Dr. Adeyemi',date:'04 May 2026',status:'Outpatient'},
  {id:'#P-10035',name:'James Park',age:38,gender:'Male',dept:'Orthopaedics',doctor:'Dr. Nair',date:'03 May 2026',status:'Outpatient'},
  {id:'#P-10034',name:'Lucia Santos',age:31,gender:'Female',dept:'Maternity',doctor:'Dr. Kowalski',date:'02 May 2026',status:'Admitted'},
  {id:'#P-10033',name:'Omar Balogun',age:55,gender:'Male',dept:'General Medicine',doctor:'Dr. Pham',date:'01 May 2026',status:'Discharged'},
  {id:'#P-10032',name:'Yuki Tanaka',age:18,gender:'Female',dept:'Paediatrics',doctor:'Dr. Russo',date:'30 Apr 2026',status:'Outpatient'},
];
const pillMap={'Admitted':'pill-blue','Critical':'pill-red','Discharged':'pill-green','Outpatient':'pill-amber'};

function renderTable(data){
  document.getElementById('patientTable').innerHTML=data.map(p=>`<tr onclick="switchTab('profile')">
    <td style="color:var(--muted);font-size:11px;">${p.id}</td>
    <td><div style="display:flex;align-items:center;gap:8px;"><div class="av" style="background:var(--accent-lt);color:var(--accent);">${initials(p.name)}</div>${p.name}</div></td>
    <td>${p.age}</td><td>${p.gender}</td><td>${p.dept}</td><td>${p.doctor}</td><td>${p.date}</td>
    <td><span class="pill ${pillMap[p.status]||'pill-blue'}">${p.status}</span></td>
    <td><div style="display:flex;gap:4px;">
      <button class="btn" style="padding:3px 8px;font-size:10px;" onclick="event.stopPropagation();switchTab('profile')"><i class="ti ti-eye"></i></button>
      <button class="btn" style="padding:3px 8px;font-size:10px;" onclick="event.stopPropagation();"><i class="ti ti-edit"></i></button>
    </div></td>
  </tr>`).join('');
}
function filterPatients(){
  const q=document.getElementById('searchInput').value.toLowerCase();
  const d=document.getElementById('deptFilter').value;
  const s=document.getElementById('statusFilter').value;
  renderTable(patients.filter(p=>(!q||(p.name+p.id+p.doctor).toLowerCase().includes(q))&&(!d||p.dept===d)&&(!s||p.status===s)));
}

function registerPatient(){alert('Patient registered! Assigning ID #P-10042.');switchTab('records');}
renderTable(patients);
