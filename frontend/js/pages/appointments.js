/* MediCore HMS — appointments page logic. Shared helpers (switchTab, initials, theme, sidebar) come from js/shared.js */
const appointments=[
  {id:'#A-2201',patient:'Amira Khalil',patId:'P-10041',doctor:'Dr. Mensah',dept:'Cardiology',datetime:'07 May · 09:00',type:'Consultation',status:'Confirmed',bg:'#E6F1FB',tc:'#185FA5'},
  {id:'#A-2202',patient:'James Park',patId:'P-10035',doctor:'Dr. Nair',dept:'Orthopaedics',datetime:'07 May · 10:30',type:'Follow-up',status:'Pending',bg:'#EAF3DE',tc:'#3B6D11'},
  {id:'#A-2203',patient:'Lucia Santos',patId:'P-10034',doctor:'Dr. Kowalski',dept:'Maternity',datetime:'07 May · 11:15',type:'Routine check-up',status:'Confirmed',bg:'#FBEAF0',tc:'#993556'},
  {id:'#A-2204',patient:'Omar Balogun',patId:'P-10033',doctor:'Dr. Pham',dept:'General Medicine',datetime:'07 May · 13:00',type:'Consultation',status:'In Progress',bg:'#FAEEDA',tc:'#854F0B'},
  {id:'#A-2205',patient:'Riya Patel',patId:'P-10030',doctor:'Dr. Russo',dept:'Paediatrics',datetime:'07 May · 14:30',type:'Follow-up',status:'Cancelled',bg:'#FCEBEB',tc:'#A32D2D'},
  {id:'#A-2206',patient:'Chen Wei',patId:'P-10040',doctor:'Dr. Mensah',dept:'Cardiology',datetime:'07 May · 15:00',type:'Procedure',status:'Confirmed',bg:'#E6F1FB',tc:'#185FA5'},
  {id:'#A-2207',patient:'Elena Petrov',patId:'P-10036',doctor:'Dr. Adeyemi',dept:'Neurology',datetime:'08 May · 09:30',type:'Specialist referral',status:'Confirmed',bg:'#EEEDFE',tc:'#534AB7'},
  {id:'#A-2208',patient:'Tom Hargreaves',patId:'P-10039',doctor:'Dr. Nair',dept:'Orthopaedics',datetime:'08 May · 10:00',type:'Follow-up',status:'Pending',bg:'#EAF3DE',tc:'#3B6D11'},
];

const doctors=[
  {name:'Dr. Mensah',dept:'Cardiology',bg:'#E6F1FB',tc:'#185FA5',slots:['09:00','10:00','11:00','13:00','14:00','15:00'],busy:['09:00','13:00']},
  {name:'Dr. Okafor',dept:'ICU',bg:'#FCEBEB',tc:'#A32D2D',slots:['08:00','10:00','12:00','14:00'],busy:['08:00','10:00','12:00','14:00']},
  {name:'Dr. Nair',dept:'Orthopaedics',bg:'#EAF3DE',tc:'#3B6D11',slots:['09:30','10:30','11:30','14:30','15:30'],busy:['10:30']},
  {name:'Dr. Kowalski',dept:'Maternity',bg:'#FBEAF0',tc:'#993556',slots:['09:00','10:00','11:15','13:00','15:00'],busy:['11:15','13:00']},
  {name:'Dr. Pham',dept:'General Medicine',bg:'#FAEEDA',tc:'#854F0B',slots:['08:30','09:30','11:00','13:00','14:30'],busy:['13:00']},
  {name:'Dr. Adeyemi',dept:'Neurology',bg:'#EEEDFE',tc:'#534AB7',slots:['09:00','10:30','12:00','14:00','16:00'],busy:['09:00','12:00']},
];

const deptDoctors={
  'Cardiology':['Dr. Mensah','Dr. Osei'],'General Medicine':['Dr. Pham','Dr. Hassan'],
  'Orthopaedics':['Dr. Nair','Dr. Brennan'],'Maternity':['Dr. Kowalski','Dr. Lim'],
  'Paediatrics':['Dr. Russo','Dr. Clarke'],'Neurology':['Dr. Adeyemi','Dr. Fischer'],
};

const sMap={Confirmed:'pill-green','In Progress':'pill-blue',Pending:'pill-amber',Cancelled:'pill-red',Completed:'pill-gray'};

function renderApptTable(data){
  document.getElementById('apptTable').innerHTML=data.map(a=>`<tr>
    <td style="font-family:var(--mono);font-size:11px;color:var(--muted)">${a.id}</td>
    <td><div style="display:flex;align-items:center;gap:8px"><div class="av" style="background:${a.bg};color:${a.tc}">${initials(a.patient)}</div>${a.patient}</div></td>
    <td>${a.doctor}</td><td>${a.dept}</td>
    <td style="font-family:var(--mono);font-size:12px">${a.datetime}</td>
    <td style="font-size:11px;color:var(--muted)">${a.type}</td>
    <td><span class="pill ${sMap[a.status]||'pill-gray'}">${a.status}</span></td>
    <td><div style="display:flex;gap:5px">
      <button class="btn" style="padding:4px 8px;font-size:11px"><i class="ti ti-eye"></i></button>
      <button class="btn" style="padding:4px 8px;font-size:11px"><i class="ti ti-edit"></i></button>
      <button class="btn danger" style="padding:4px 8px;font-size:11px"><i class="ti ti-x"></i></button>
    </div></td>
  </tr>`).join('');
}

function filterAppts(){
  const q=document.getElementById('searchAppt').value.toLowerCase();
  const d=document.getElementById('deptFlt').value;
  const s=document.getElementById('statusFlt').value;
  renderApptTable(appointments.filter(a=>
    (!q||(a.patient+a.doctor+a.dept).toLowerCase().includes(q))&&
    (!d||a.dept===d)&&(!s||a.status===s)
  ));
}

function renderDocGrid(){
  document.getElementById('docAvailGrid').innerHTML=doctors.map(d=>`
    <div class="doc-card">
      <div class="doc-header">
        <div class="doc-av" style="background:${d.bg};color:${d.tc}">${initials(d.name)}</div>
        <div><div class="doc-name">${d.name}</div><div class="doc-dept">${d.dept}</div></div>
        <span class="pill ${d.busy.length===d.slots.length?'pill-red':'pill-green'}" style="margin-left:auto">${d.busy.length===d.slots.length?'Full':'Available'}</span>
      </div>
      <div class="slots">${d.slots.map(s=>`<span class="slot ${d.busy.includes(s)?'busy':'free'}">${s}</span>`).join('')}</div>
    </div>`).join('');
}

function renderTodayAppts(){
  const today=appointments.filter(a=>a.datetime.startsWith('07 May'));
  document.getElementById('todayAppts').innerHTML=today.map(a=>`
    <div class="appt-card">
      <div class="appt-time">${a.datetime.split('· ')[1]}</div>
      <div style="display:flex;align-items:center;justify-content:space-between">
        <div><div class="appt-name">${a.patient}</div><div class="appt-dept">${a.doctor} · ${a.dept}</div></div>
        <span class="pill ${sMap[a.status]||'pill-gray'}">${a.status}</span>
      </div>
    </div>`).join('');
}

let currentYear=2026, currentMonth=4;
const calAppts={
  '2026-5-5':[{t:'09:00 Dr. Mensah',c:'da-blue'},{t:'11:00 Dr. Nair',c:'da-green'}],
  '2026-5-7':[{t:'09:00 Cardiology',c:'da-blue'},{t:'11:15 Maternity',c:'da-green'},{t:'14:30 Cancelled',c:'da-red'}],
  '2026-5-8':[{t:'09:30 Neurology',c:'da-blue'},{t:'11:00 Gen. Med',c:'da-amber'}],
  '2026-5-12':[{t:'10:00 Ortho',c:'da-green'},{t:'14:00 Cardiology',c:'da-blue'}],
  '2026-5-15':[{t:'09:00 Maternity',c:'da-green'}],
  '2026-5-19':[{t:'11:30 Neurology',c:'da-blue'},{t:'15:00 Gen. Med',c:'da-amber'}],
};
const mNames=['January','February','March','April','May','June','July','August','September','October','November','December'];

function renderCalendar(){
  document.getElementById('cal-title').textContent=`${mNames[currentMonth]} ${currentYear}`;
  const firstDay=new Date(currentYear,currentMonth,1).getDay();
  const daysInMonth=new Date(currentYear,currentMonth+1,0).getDate();
  const daysInPrev=new Date(currentYear,currentMonth,0).getDate();
  let html='';
  for(let i=0;i<firstDay;i++) html+=`<div class="cal-day other"><div class="day-num">${daysInPrev-firstDay+1+i}</div></div>`;
  for(let d=1;d<=daysInMonth;d++){
    const isToday=d===7&&currentMonth===4&&currentYear===2026;
    const key=`${currentYear}-${currentMonth+1}-${d}`;
    const appts=calAppts[key]||[];
    html+=`<div class="cal-day${isToday?' today':''}">
      <div class="day-num">${d}</div>
      ${appts.slice(0,2).map(a=>`<div class="day-appt ${a.c}">${a.t}</div>`).join('')}
      ${appts.length>2?`<div style="font-size:10px;color:var(--muted)">+${appts.length-2} more</div>`:''}
    </div>`;
  }
  const rem=(7-(firstDay+daysInMonth)%7)%7;
  for(let i=1;i<=rem;i++) html+=`<div class="cal-day other"><div class="day-num">${i}</div></div>`;
  document.getElementById('calGrid').innerHTML=html;
}

function changeMonth(dir){
  currentMonth+=dir;
  if(currentMonth>11){currentMonth=0;currentYear++;}
  if(currentMonth<0){currentMonth=11;currentYear--;}
  renderCalendar();
}

function updateDoctors(sel){
  const docs=deptDoctors[sel.value]||[];
  const ds=document.getElementById('doctorSelect');
  ds.innerHTML=docs.length?docs.map(d=>`<option>${d}</option>`).join(''):'<option>No doctors found</option>';
}

function bookAppt(){alert('Appointment booked! Confirmation SMS sent to patient.');}

renderApptTable(appointments);
renderDocGrid();
renderTodayAppts();
renderCalendar();
