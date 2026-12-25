/* MediCore HMS — settings page logic. Shared helpers (switchTab, initials, theme, sidebar) come from js/shared.js */
function showPanel(id){
  document.querySelectorAll('.panel').forEach(p=>p.classList.remove('on'));
  document.querySelectorAll('.sni').forEach(s=>s.classList.remove('on'));
  document.getElementById('panel-'+id).classList.add('on');
  document.getElementById('sni-'+id).classList.add('on');
}
function setThemeUI(theme,btnId){
  mcApplyTheme(theme, null);
  document.querySelectorAll('.theme-option').forEach(t=>t.classList.remove('on'));
  document.getElementById(btnId).classList.add('on');
}
function checkPwd(v){
  let score=0;
  if(v.length>=8)score++;if(v.length>=12)score++;
  if(/[A-Z]/.test(v))score++;if(/[0-9]/.test(v))score++;if(/[^A-Za-z0-9]/.test(v))score++;
  const pct=[0,20,40,60,80,100][score];
  const col=['','var(--red)','var(--amber)','var(--amber)','var(--green)','var(--green)'][score];
  const lbl=['','Weak','Fair','Good','Strong','Very strong'][score];
  document.getElementById('pwdBar').style.cssText=`width:${pct}%;background:${col}`;
  document.getElementById('pwdLabel').textContent=lbl;
  document.getElementById('pwdLabel').style.color=col;
}
function saveAll(btn){
  const orig=btn.innerHTML;
  btn.innerHTML='<i class="ti ti-check"></i> Saved!';
  btn.style.background='var(--green)';btn.style.borderColor='var(--green)';
  setTimeout(()=>{btn.innerHTML=orig;btn.style.background='';btn.style.borderColor='';},2000);
}
// Build full accent swatches from MC_ACCENTS
document.addEventListener('DOMContentLoaded',()=>{
  const cur=localStorage.getItem('mc-accent')||'blue';
  document.getElementById('accentSwatchesFull').innerHTML=Object.entries(MC_ACCENTS).map(([key,pal])=>`
    <button class="accent-swatch-lg${key===cur?' on':''}" data-accent="${key}" style="background:${pal.accent}" title="${pal.name}" onclick="mcApplyTheme(null,'${key}');document.querySelectorAll('.accent-swatch-lg').forEach(s=>s.classList.toggle('on',s.dataset.accent==='${key}'))"></button>`).join('');
  // Sync theme UI buttons on load
  const t=localStorage.getItem('mc-theme')||'light';
  const map={'light':'t-light','dark':'t-dark','high-contrast':'t-hc'};
  document.querySelectorAll('.theme-option').forEach(o=>o.classList.remove('on'));
  if(map[t]) document.getElementById(map[t])?.classList.add('on');
});
// Departments
const depts=[
  {name:'General Medicine',head:'Dr. Pham',beds:60,occ:53,staff:18,status:'Active'},
  {name:'Cardiology',head:'Dr. Mensah',beds:40,occ:34,staff:12,status:'Active'},
  {name:'Orthopaedics',head:'Dr. Nair',beds:30,occ:17,staff:9,status:'Active'},
  {name:'Maternity',head:'Dr. Kowalski',beds:35,occ:26,staff:14,status:'Active'},
  {name:'Paediatrics',head:'Dr. Russo',beds:25,occ:16,staff:10,status:'Active'},
  {name:'Neurology',head:'Dr. Adeyemi',beds:20,occ:12,staff:7,status:'Active'},
  {name:'ICU',head:'Dr. Okafor',beds:20,occ:19,staff:22,status:'Active'},
  {name:'Dermatology',head:'Dr. Yilmaz',beds:10,occ:10,staff:5,status:'Maintenance'},
];
document.getElementById('deptTable').innerHTML=depts.map(d=>`<tr>
  <td><strong>${d.name}</strong></td>
  <td style="font-size:12px;color:var(--muted)">${d.head}</td>
  <td>${d.beds}</td>
  <td style="font-weight:600;color:${d.occ/d.beds>0.9?'var(--red)':d.occ/d.beds>0.7?'var(--amber)':'var(--green)'}">${d.occ}</td>
  <td>${d.staff}</td>
  <td><span class="pill ${d.status==='Active'?'pill-green':'pill-amber'}">${d.status}</span></td>
  <td><div style="display:flex;gap:5px"><button class="btn" style="padding:4px 8px;font-size:11px"><i class="ti ti-edit"></i></button><button class="btn danger" style="padding:4px 8px;font-size:11px"><i class="ti ti-trash"></i></button></div></td>
</tr>`).join('');
// Roles
const roles=[
  {role:'Super Admin',users:2,patients:'Full',lab:'Full',pharma:'Full',billing:'Full',reports:'Full',settings:'Full',cls:'pill-red'},
  {role:'Doctor',users:18,patients:'Full',lab:'View+Create',pharma:'Prescribe',billing:'View',reports:'Own',settings:'None',cls:'pill-blue'},
  {role:'Nurse',users:34,patients:'View+Edit',lab:'View',pharma:'Dispense',billing:'None',reports:'None',settings:'None',cls:'pill-green'},
  {role:'Receptionist',users:8,patients:'Register',lab:'None',pharma:'None',billing:'View',reports:'None',settings:'None',cls:'pill-amber'},
  {role:'Billing Staff',users:5,patients:'View',lab:'None',pharma:'None',billing:'Full',reports:'Finance',settings:'None',cls:'pill-amber'},
  {role:'Lab Technician',users:7,patients:'View',lab:'Full',pharma:'None',billing:'None',reports:'Lab',settings:'None',cls:'pill-green'},
];
document.getElementById('rolesTable').innerHTML=roles.map(r=>`<tr>
  <td><span class="pill ${r.cls}">${r.role}</span></td>
  <td style="font-weight:600">${r.users}</td>
  <td style="font-size:11px">${r.patients}</td><td style="font-size:11px">${r.lab}</td>
  <td style="font-size:11px">${r.pharma}</td><td style="font-size:11px">${r.billing}</td>
  <td style="font-size:11px">${r.reports}</td><td style="font-size:11px">${r.settings}</td>
  <td><button class="btn" style="padding:4px 8px;font-size:11px"><i class="ti ti-edit"></i></button></td>
</tr>`).join('');
// Users
const users=[
  {name:'Dr. Admin User',email:'admin@medicorehms.nl',role:'Super Admin',dept:'Administration',last:'07 May · 08:14',status:'Active'},
  {name:'Dr. Mensah',email:'mensah@medicorehms.nl',role:'Doctor',dept:'Cardiology',last:'07 May · 09:02',status:'Active'},
  {name:'Dr. Okafor',email:'okafor@medicorehms.nl',role:'Doctor',dept:'ICU',last:'07 May · 07:55',status:'Active'},
  {name:'Nurse Adaeze',email:'adaeze@medicorehms.nl',role:'Nurse',dept:'General Medicine',last:'06 May · 22:10',status:'Active'},
  {name:'Pharm. Nwosu',email:'nwosu@medicorehms.nl',role:'Lab Technician',dept:'Pharmacy',last:'07 May · 10:30',status:'Active'},
  {name:'Reception Ama',email:'ama@medicorehms.nl',role:'Receptionist',dept:'Reception',last:'05 May · 16:44',status:'Inactive'},
];
document.getElementById('usersTable').innerHTML=users.map(u=>`<tr>
  <td><strong>${u.name}</strong></td>
  <td style="font-size:12px;color:var(--muted)">${u.email}</td>
  <td style="font-size:11px;color:var(--muted)">${u.role}</td>
  <td style="font-size:12px;color:var(--muted)">${u.dept}</td>
  <td style="font-size:11px;color:var(--muted)">${u.last}</td>
  <td><span class="pill ${u.status==='Active'?'pill-green':'pill-amber'}">${u.status}</span></td>
  <td><div style="display:flex;gap:5px"><button class="btn" style="padding:4px 8px;font-size:11px"><i class="ti ti-edit"></i></button><button class="btn danger" style="padding:4px 8px;font-size:11px"><i class="ti ti-trash"></i></button></div></td>
</tr>`).join('');
// Audit log
const auditEntries=[
  {color:'var(--red)',time:'07 May · 10:42',text:'Patient #P-10041 admitted to Ward B, Bed 14 — Cardiology',user:'Dr. Mensah'},
  {color:'var(--green)',time:'07 May · 10:15',text:'Invoice #INV-2026-0093 created — €128.66 — Amira Khalil',user:'Finance Desk'},
  {color:'var(--accent)',time:'07 May · 09:50',text:'Lab order #L-5508 (FBC) submitted for patient Amira Khalil',user:'Dr. Mensah'},
  {color:'var(--amber)',time:'07 May · 09:30',text:'Low stock alert triggered — Paracetamol 500mg (32 units remaining)',user:'System'},
  {color:'var(--accent)',time:'07 May · 09:00',text:'User logged in — Dr. Mensah from 192.168.1.42 (Hospital network)',user:'Auth service'},
  {color:'var(--green)',time:'07 May · 08:55',text:'Appointment #A-2201 confirmed — Amira Khalil with Dr. Mensah',user:'Reception'},
  {color:'var(--green)',time:'07 May · 08:14',text:'User logged in — Admin from 192.168.1.10 (Hospital network)',user:'Auth service'},
  {color:'var(--red)',time:'06 May · 23:41',text:'Failed login attempt — unknown@test.com from 45.33.32.156',user:'Auth service'},
  {color:'var(--amber)',time:'06 May · 22:10',text:'Prescription #RX-4399 dispensed — Tom Hargreaves (Paracetamol x20)',user:'Pharm. Nwosu'},
  {color:'var(--muted)',time:'06 May · 02:00',text:'Automated backup completed — 4.1 GB — encrypted, verified',user:'System'},
];
document.getElementById('auditLog').innerHTML=auditEntries.map(e=>`
  <div class="log-item">
    <div class="log-dot" style="background:${e.color}"></div>
    <div class="log-time">${e.time}</div>
    <div><div class="log-text">${e.text}</div><div class="log-user">${e.user}</div></div>
  </div>`).join('');
