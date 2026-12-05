/* MediCore HMS — doctors page logic. Shared helpers (switchTab, initials, theme, sidebar) come from js/shared.js */
const staff=[
  {id:'#D-001',name:'Dr. Kweku Mensah',role:'Cardiologist',dept:'Cardiology',shift:'Morning',patients:8,phone:'+31 6 1111 2222',status:'On Duty',rating:4.9,exp:'14 yrs'},
  {id:'#D-002',name:'Dr. Emeka Okafor',role:'ICU Specialist',dept:'ICU',shift:'Night',patients:4,phone:'+31 6 2222 3333',status:'On Duty',rating:4.8,exp:'11 yrs'},
  {id:'#D-003',name:'Dr. Priya Nair',role:'Orthopaedic Surgeon',dept:'Orthopaedics',shift:'Morning',patients:6,phone:'+31 6 3333 4444',status:'On Duty',rating:4.7,exp:'9 yrs'},
  {id:'#D-004',name:'Dr. Anna Kowalski',role:'Obstetrician',dept:'Maternity',shift:'Morning',patients:5,phone:'+31 6 4444 5555',status:'On Duty',rating:4.9,exp:'16 yrs'},
  {id:'#D-005',name:'Dr. Linh Pham',role:'General Physician',dept:'General Medicine',shift:'Afternoon',patients:12,phone:'+31 6 5555 6666',status:'On Duty',rating:4.6,exp:'7 yrs'},
  {id:'#D-006',name:'Dr. Tunde Adeyemi',role:'Neurologist',dept:'Neurology',shift:'Morning',patients:5,phone:'+31 6 6666 7777',status:'On Leave',rating:4.8,exp:'12 yrs'},
  {id:'#D-007',name:'Dr. Sofia Russo',role:'Paediatrician',dept:'Paediatrics',shift:'Morning',patients:10,phone:'+31 6 7777 8888',status:'On Duty',rating:4.7,exp:'8 yrs'},
  {id:'#D-008',name:'Dr. Marc Blanc',role:'Neurologist',dept:'Neurology',shift:'Afternoon',patients:4,phone:'+31 6 8888 9999',status:'Off Duty',rating:4.5,exp:'6 yrs'},
  {id:'#N-001',name:'Nurse Aisha Diallo',role:'Head Nurse',dept:'Cardiology',shift:'Morning',patients:0,phone:'+31 6 1212 3434',status:'On Duty',rating:4.8,exp:'10 yrs'},
];
const statusMap={'On Duty':'pill-green','Off Duty':'pill-amber','On Leave':'pill-red'};

function renderCards(data){
  document.getElementById('staffGrid').innerHTML=data.map(s=>`
    <div class="staff-card">
      <div class="sc-top">
        <div class="av-lg" style="background:var(--accent-lt);color:var(--accent)">${initials(s.name)}</div>
        <div class="sc-name">${s.name}</div>
        <div class="sc-role">${s.role}</div>
        <div style="display:flex;align-items:center;justify-content:center;gap:6px;">
          <span class="pill pill-blue">${s.dept}</span>
          <span class="pill ${statusMap[s.status]}">${s.status}</span>
        </div>
      </div>
      <div class="sc-body">
        <div class="sc-row"><span class="k">Staff ID</span><span class="v">${s.id}</span></div>
        <div class="sc-row"><span class="k">Shift</span><span class="v">${s.shift}</span></div>
        <div class="sc-row"><span class="k">Experience</span><span class="v">${s.exp}</span></div>
        <div class="sc-row"><span class="k">Patients today</span><span class="v">${s.patients}</span></div>
        <div class="sc-row"><span class="k">Rating</span><span class="v" style="color:var(--amber)">${s.rating} ★</span></div>
      </div>
      <div class="sc-footer">
        <button class="btn" style="flex:1;justify-content:center;font-size:11px;padding:5px 0"><i class="ti ti-eye"></i> Profile</button>
        <button class="btn" style="flex:1;justify-content:center;font-size:11px;padding:5px 0"><i class="ti ti-calendar"></i> Schedule</button>
      </div>
    </div>`).join('');
}
function filterCards(){
  const q=document.getElementById('cardSearch').value.toLowerCase();
  const d=document.getElementById('deptCardFilter').value;
  renderCards(staff.filter(s=>(!q||(s.name+s.dept+s.role).toLowerCase().includes(q))&&(!d||s.dept===d)));
}
function renderList(data){
  document.getElementById('staffTable').innerHTML=data.map(s=>`<tr>
    <td style="font-size:11px;color:var(--muted)">${s.id}</td>
    <td><div style="display:flex;align-items:center;gap:8px;"><div class="av" style="background:var(--accent-lt);color:var(--accent)">${initials(s.name)}</div>${s.name}</div></td>
    <td>${s.role}</td><td>${s.dept}</td><td>${s.shift}</td><td>${s.patients}</td><td>${s.phone}</td>
    <td><span class="pill ${statusMap[s.status]}">${s.status}</span></td>
    <td><div style="display:flex;gap:4px;"><button class="btn" style="padding:4px 8px;font-size:10px"><i class="ti ti-eye"></i></button><button class="btn" style="padding:4px 8px;font-size:10px"><i class="ti ti-edit"></i></button></div></td>
  </tr>`).join('');
}
function filterList(){
  const q=document.getElementById('listSearch').value.toLowerCase();
  const d=document.getElementById('deptListFilter').value;
  const s=document.getElementById('statusListFilter').value;
  renderList(staff.filter(p=>(!q||(p.name+p.dept).toLowerCase().includes(q))&&(!d||p.dept===d)&&(!s||p.status===s)));
}
const scheduleData=[
  {name:'Dr. Mensah',dept:'Cardiology',days:['sg-avail','sg-off','sg-avail','sg-avail','sg-avail','sg-off','sg-off'],labels:['08–17','Off','08–17','08–17','08–13','Off','Off']},
  {name:'Dr. Okafor',dept:'ICU',days:['sg-oncall','sg-oncall','sg-oncall','sg-oncall','sg-oncall','sg-oncall','sg-oncall'],labels:['On Call','On Call','On Call','On Call','On Call','On Call','On Call']},
  {name:'Dr. Nair',dept:'Orthopaedics',days:['sg-avail','sg-avail','sg-off','sg-avail','sg-avail','sg-off','sg-off'],labels:['08–17','08–17','Off','08–17','08–13','Off','Off']},
  {name:'Dr. Kowalski',dept:'Maternity',days:['sg-off','sg-avail','sg-avail','sg-avail','sg-avail','sg-avail','sg-off'],labels:['Off','08–17','08–17','08–17','08–17','09–12','Off']},
  {name:'Dr. Pham',dept:'General Med.',days:['sg-avail','sg-avail','sg-avail','sg-off','sg-avail','sg-off','sg-off'],labels:['08–17','08–17','08–17','Off','08–17','Off','Off']},
  {name:'Dr. Adeyemi',dept:'Neurology',days:['sg-leave','sg-leave','sg-leave','sg-leave','sg-leave','sg-off','sg-off'],labels:['Leave','Leave','Leave','Leave','Leave','Off','Off']},
  {name:'Dr. Russo',dept:'Paediatrics',days:['sg-avail','sg-avail','sg-avail','sg-avail','sg-off','sg-off','sg-off'],labels:['08–17','08–17','08–17','08–17','Off','Off','Off']},
];
const dayHeaders=['Mon 7','Tue 8','Wed 9','Thu 10','Fri 11','Sat 12','Sun 13'];
function renderSchedule(){
  const grid=document.getElementById('scheduleGrid');
  let html=`<div class="sg-cell sg-header" style="font-weight:700">Doctor</div>${dayHeaders.map(d=>`<div class="sg-cell sg-header" style="text-align:center">${d}</div>`).join('')}`;
  scheduleData.forEach(r=>{
    html+=`<div class="sg-cell"><strong style="font-size:11px">${r.name}</strong><div style="font-size:10px;color:var(--muted)">${r.dept}</div></div>`;
    r.days.forEach((cls,i)=>html+=`<div class="sg-cell ${cls}" style="text-align:center;font-size:11px">${r.labels[i]}</div>`);
  });
  grid.innerHTML=html;
}

renderCards(staff);renderList(staff);renderSchedule();
