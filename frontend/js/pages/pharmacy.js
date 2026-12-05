/* MediCore HMS — pharmacy page logic. Shared helpers (switchTab, initials, theme, sidebar) come from js/shared.js */
const inventory=[
  {name:'Paracetamol',dosage:'500mg',category:'Analgesic',stock:32,reorder:100,expiry:'Mar 2027',price:0.15,status:'Low Stock'},
  {name:'Amoxicillin',dosage:'250mg',category:'Antibiotic',stock:18,reorder:80,expiry:'Jan 2027',price:0.45,status:'Low Stock'},
  {name:'Metformin',dosage:'850mg',category:'Antidiabetic',stock:25,reorder:60,expiry:'Nov 2026',price:0.30,status:'Low Stock'},
  {name:'Lisinopril',dosage:'10mg',category:'Antihypertensive',stock:340,reorder:50,expiry:'Aug 2027',price:0.22,status:'In Stock'},
  {name:'Atorvastatin',dosage:'20mg',category:'Cardiovascular',stock:210,reorder:40,expiry:'Jun 2027',price:0.55,status:'In Stock'},
  {name:'Omeprazole',dosage:'20mg',category:'Analgesic',stock:185,reorder:60,expiry:'Apr 2027',price:0.40,status:'In Stock'},
  {name:'Cetirizine',dosage:'10mg',category:'Antihistamine',stock:0,reorder:50,expiry:'May 2027',price:0.18,status:'Out of Stock'},
  {name:'Aspirin',dosage:'75mg',category:'Cardiovascular',stock:420,reorder:100,expiry:'Dec 2027',price:0.10,status:'In Stock'},
  {name:'Vitamin D3',dosage:'1000IU',category:'Vitamin / Supplement',stock:290,reorder:80,expiry:'Oct 2027',price:0.25,status:'In Stock'},
];
const prescriptions=[
  {id:'#RX-4401',patient:'Amira Khalil',doctor:'Dr. Mensah',date:'07 May 2026',drugs:['Lisinopril 10mg x30','Atorvastatin 20mg x30'],status:'Pending'},
  {id:'#RX-4400',patient:'Chen Wei',doctor:'Dr. Mensah',date:'07 May 2026',drugs:['Aspirin 75mg x60','Omeprazole 20mg x14'],status:'Dispensed'},
  {id:'#RX-4399',patient:'Tom Hargreaves',doctor:'Dr. Nair',date:'06 May 2026',drugs:['Paracetamol 500mg x20','Vitamin D3 1000IU x30'],status:'Dispensed'},
  {id:'#RX-4398',patient:'Omar Balogun',doctor:'Dr. Pham',date:'06 May 2026',drugs:['Metformin 850mg x60','Amoxicillin 250mg x14'],status:'Partially dispensed'},
];
const dispensing=[
  {ref:'#D-8801',patient:'Chen Wei',medicine:'Aspirin 75mg',qty:60,by:'Pharm. Nwosu',doctor:'Dr. Mensah',time:'09:15',status:'Completed'},
  {ref:'#D-8800',patient:'Tom Hargreaves',medicine:'Paracetamol 500mg',qty:20,by:'Pharm. Nwosu',doctor:'Dr. Nair',time:'10:40',status:'Completed'},
  {ref:'#D-8799',patient:'Omar Balogun',medicine:'Metformin 850mg',qty:60,by:'Pharm. Adaeze',doctor:'Dr. Pham',time:'11:05',status:'Completed'},
  {ref:'#D-8798',patient:'Amira Khalil',medicine:'Lisinopril 10mg',qty:30,by:'Pharm. Adaeze',doctor:'Dr. Mensah',time:'13:20',status:'Pending'},
];
const lowStock=[
  {name:'Paracetamol 500mg',category:'Analgesic',stock:32,reorder:100,deficit:68,supplier:'PharmaDist NL',lastOrdered:'20 Apr 2026'},
  {name:'Amoxicillin 250mg',category:'Antibiotic',stock:18,reorder:80,deficit:62,supplier:'MediSupply EU',lastOrdered:'15 Apr 2026'},
  {name:'Metformin 850mg',category:'Antidiabetic',stock:25,reorder:60,deficit:35,supplier:'PharmaDist NL',lastOrdered:'18 Apr 2026'},
];
const pillMap={'In Stock':'pill-green','Low Stock':'pill-amber','Out of Stock':'pill-red','Pending':'pill-amber','Dispensed':'pill-green','Completed':'pill-green','Partially dispensed':'pill-blue','Cancelled':'pill-red'};
function renderInventory(data){
  document.getElementById('invTable').innerHTML=data.map(m=>{
    const pct=Math.min(100,Math.round(m.stock/Math.max(m.reorder*2,m.stock+1)*100));
    const color=m.status==='In Stock'?'var(--green)':m.status==='Low Stock'?'var(--amber)':'var(--red)';
    return `<tr>
      <td><strong>${m.name}</strong></td><td style="font-size:11px;color:var(--muted)">${m.category}</td>
      <td style="font-size:11px;color:var(--muted)">${m.dosage}</td>
      <td style="font-weight:700;color:${color}">${m.stock}</td>
      <td><div class="stock-bar-wrap"><div class="stock-bar" style="width:${pct}%;background:${color}"></div></div><span style="font-size:11px;color:var(--muted)">${pct}%</span></td>
      <td style="font-size:12px;color:var(--muted)">${m.reorder}</td>
      <td style="font-size:12px;color:var(--muted)">${m.expiry}</td>
      <td style="font-size:12px;font-family:'DM Mono',monospace">€${m.price.toFixed(2)}</td>
      <td><span class="pill ${pillMap[m.status]||'pill-gray'}">${m.status}</span></td>
      <td><div style="display:flex;gap:5px"><button class="btn" style="padding:4px 8px;font-size:11px"><i class="ti ti-edit"></i></button><button class="btn warn" style="padding:4px 8px;font-size:11px"><i class="ti ti-truck"></i></button></div></td>
    </tr>`;
  }).join('');
}
function filterInventory(){
  const q=document.getElementById('invSearch').value.toLowerCase();
  const cat=document.getElementById('catFilter').value;
  const st=document.getElementById('stockFilter').value;
  renderInventory(inventory.filter(m=>(!q||m.name.toLowerCase().includes(q)||m.category.toLowerCase().includes(q))&&(!cat||m.category===cat)&&(!st||m.status===st)));
}
function renderRx(){
  document.getElementById('rxList').innerHTML=prescriptions.map(rx=>`
    <div class="rx-card">
      <div class="rx-header">
        <div><div style="display:flex;align-items:center;gap:10px;margin-bottom:3px"><span class="rx-id">${rx.id}</span><span class="pill ${pillMap[rx.status]||'pill-blue'}">${rx.status}</span></div>
        <div class="rx-patient">${rx.patient}</div><div class="rx-meta">${rx.doctor} · ${rx.date}</div></div>
        <div style="display:flex;gap:8px">${rx.status==='Pending'?`<button class="btn success" style="font-size:11px;padding:5px 12px"><i class="ti ti-pill"></i> Dispense</button>`:''}<button class="btn" style="font-size:11px;padding:5px 12px"><i class="ti ti-eye"></i> View</button></div>
      </div>
      <div class="rx-drugs">${rx.drugs.map(d=>`<span class="rx-drug"><i class="ti ti-pill" style="font-size:11px;margin-right:4px;color:var(--accent)"></i>${d}</span>`).join('')}</div>
    </div>`).join('');
}
function renderDispensing(){
  document.getElementById('dispTable').innerHTML=dispensing.map(d=>`<tr>
    <td style="font-size:11px;color:var(--muted);font-family:'DM Mono',monospace">${d.ref}</td>
    <td>${d.patient}</td><td><strong>${d.medicine}</strong></td>
    <td style="font-weight:700;color:var(--accent)">${d.qty}</td>
    <td style="font-size:12px;color:var(--muted)">${d.by}</td>
    <td style="font-size:12px;color:var(--muted)">${d.doctor}</td>
    <td style="font-size:12px;font-family:'DM Mono',monospace">${d.time}</td>
    <td><span class="pill ${pillMap[d.status]||'pill-blue'}">${d.status}</span></td>
  </tr>`).join('');
}
function renderLowStock(){
  document.getElementById('lowTable').innerHTML=lowStock.map(m=>`<tr>
    <td><strong style="color:var(--amber)">${m.name}</strong></td>
    <td style="font-size:11px;color:var(--muted)">${m.category}</td>
    <td style="font-weight:700;color:var(--red)">${m.stock}</td>
    <td style="color:var(--muted)">${m.reorder}</td>
    <td style="font-weight:700;color:var(--amber)">-${m.deficit}</td>
    <td style="font-size:12px;color:var(--muted)">${m.supplier}</td>
    <td style="font-size:12px;color:var(--muted)">${m.lastOrdered}</td>
    <td><button class="btn warn" style="font-size:11px;padding:5px 10px"><i class="ti ti-truck"></i> Reorder</button></td>
  </tr>`).join('');
}

renderInventory(inventory);renderRx();renderDispensing();renderLowStock();
