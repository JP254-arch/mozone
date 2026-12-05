/* MediCore HMS — laboratory page logic. Shared helpers (switchTab, initials, theme, sidebar) come from js/shared.js */
const orders=[
  {id:'#L-5508',patient:'Amira Khalil',test:'Full Blood Count (FBC)',type:'Haematology',doctor:'Dr. Mensah',date:'07 May',priority:'Urgent',status:'Ready'},
  {id:'#L-5507',patient:'Fatima Al-Rashid',test:'Troponin I',type:'Biochemistry',doctor:'Dr. Okafor',date:'07 May',priority:'STAT',status:'Processing'},
  {id:'#L-5506',patient:'Chen Wei',test:'Lipid Panel',type:'Biochemistry',doctor:'Dr. Mensah',date:'07 May',priority:'Routine',status:'Ready'},
  {id:'#L-5505',patient:'Tom Hargreaves',test:'CRP & ESR',type:'Immunology',doctor:'Dr. Nair',date:'06 May',priority:'Routine',status:'Delivered'},
  {id:'#L-5504',patient:'Omar Balogun',test:'HbA1c',type:'Biochemistry',doctor:'Dr. Pham',date:'06 May',priority:'Routine',status:'Ready'},
  {id:'#L-5503',patient:'Lucia Santos',test:'Urine Culture',type:'Microbiology',doctor:'Dr. Kowalski',date:'06 May',priority:'Urgent',status:'Processing'},
  {id:'#L-5501',patient:'James Park',test:'Urine R&M',type:'Urinalysis',doctor:'Dr. Nair',date:'05 May',priority:'Routine',status:'Delivered'},
];
const catalogue=[
  {name:'Full Blood Count (FBC)',cat:'Haematology',sample:'Blood (EDTA)',tat:'2–4 hrs',ref:'WBC, RBC, Hgb, Plt',price:12.00},
  {name:'Lipid Panel',cat:'Biochemistry',sample:'Blood (Serum)',tat:'4–6 hrs',ref:'TC, LDL, HDL, TG',price:18.50},
  {name:'Troponin I',cat:'Biochemistry',sample:'Blood (Serum)',tat:'1 hr',ref:'<0.04 µg/L',price:28.00},
  {name:'HbA1c',cat:'Biochemistry',sample:'Blood (EDTA)',tat:'4–6 hrs',ref:'<6.5% (normal)',price:22.00},
  {name:'Liver Function Test',cat:'Biochemistry',sample:'Blood (Serum)',tat:'4–6 hrs',ref:'ALT, AST, ALP, Bilirubin',price:24.00},
  {name:'Renal Function Test',cat:'Biochemistry',sample:'Blood (Serum)',tat:'4–6 hrs',ref:'Creatinine, Urea, eGFR',price:20.00},
  {name:'CRP & ESR',cat:'Immunology',sample:'Blood',tat:'2–3 hrs',ref:'CRP <5 mg/L',price:15.00},
  {name:'Blood Culture',cat:'Microbiology',sample:'Blood',tat:'48–72 hrs',ref:'No growth',price:35.00},
  {name:'Urine Culture',cat:'Microbiology',sample:'Mid-stream urine',tat:'24–48 hrs',ref:'No growth',price:25.00},
  {name:'Urine R&M',cat:'Urinalysis',sample:'Mid-stream urine',tat:'1–2 hrs',ref:'Various',price:8.00},
  {name:'Thyroid Function (TSH, T4)',cat:'Immunology',sample:'Blood (Serum)',tat:'6–8 hrs',ref:'TSH 0.4–4.0 mIU/L',price:30.00},
  {name:'HIV Screen (4th Gen)',cat:'Immunology',sample:'Blood (Serum)',tat:'2–4 hrs',ref:'Non-reactive',price:18.00},
];
const labResults=[
  {id:'#L-5508',patient:'Amira Khalil',test:'Full Blood Count (FBC)',doctor:'Dr. Mensah',date:'07 May 2026',critical:true,
    rows:[{param:'WBC',value:'11.2',unit:'x10⁹/L',ref:'4.0–10.0',flag:'H'},{param:'RBC',value:'4.8',unit:'x10¹²/L',ref:'3.8–5.2',flag:'N'},{param:'Haemoglobin',value:'12.1',unit:'g/dL',ref:'12.0–16.0',flag:'N'},{param:'Platelets',value:'245',unit:'x10⁹/L',ref:'150–400',flag:'N'},{param:'Neutrophils',value:'8.4',unit:'x10⁹/L',ref:'1.8–7.5',flag:'H'}]},
  {id:'#L-5506',patient:'Chen Wei',test:'Lipid Panel',doctor:'Dr. Mensah',date:'07 May 2026',critical:false,
    rows:[{param:'Total Cholesterol',value:'5.8',unit:'mmol/L',ref:'<5.2',flag:'H'},{param:'LDL Cholesterol',value:'3.9',unit:'mmol/L',ref:'<3.4',flag:'H'},{param:'HDL Cholesterol',value:'1.1',unit:'mmol/L',ref:'>1.0',flag:'N'},{param:'Triglycerides',value:'1.4',unit:'mmol/L',ref:'<1.7',flag:'N'}]},
  {id:'#L-5504',patient:'Omar Balogun',test:'HbA1c',doctor:'Dr. Pham',date:'06 May 2026',critical:false,
    rows:[{param:'HbA1c',value:'7.8',unit:'%',ref:'<6.5',flag:'H'},{param:'Estimated avg glucose',value:'9.7',unit:'mmol/L',ref:'<7.8',flag:'H'}]},
];
const pillMap={Ready:'pill-teal',Delivered:'pill-green',Processing:'pill-amber',Ordered:'pill-gray','Sample collected':'pill-blue',STAT:'pill-red',Urgent:'pill-amber',Routine:'pill-gray'};
function flagClass(f){return f==='H'?'flag-high':f==='L'?'flag-low':'flag-normal';}
function flagText(f){return f==='H'?' ↑':f==='L'?' ↓':'';}
function renderOrders(data){
  document.getElementById('ordTable').innerHTML=data.map(o=>`<tr>
    <td style="font-family:'DM Mono',monospace;font-size:11px;color:var(--muted)">${o.id}</td>
    <td><strong>${o.patient}</strong></td><td>${o.test}</td>
    <td style="font-size:11px;color:var(--muted)">${o.type}</td>
    <td style="font-size:12px;color:var(--muted)">${o.doctor}</td>
    <td style="font-size:12px;font-family:'DM Mono',monospace">${o.date}</td>
    <td><span class="pill ${pillMap[o.priority]||'pill-gray'}">${o.priority}</span></td>
    <td><span class="pill ${pillMap[o.status]||'pill-blue'}">${o.status}</span></td>
    <td><div style="display:flex;gap:5px"><button class="btn" style="padding:4px 8px;font-size:11px" onclick="switchTab('results')"><i class="ti ti-eye"></i></button><button class="btn" style="padding:4px 8px;font-size:11px"><i class="ti ti-printer"></i></button></div></td>
  </tr>`).join('');
}
function filterOrders(){
  const q=document.getElementById('ordSearch').value.toLowerCase();
  const tp=document.getElementById('typeFilter').value;
  const st=document.getElementById('statusFilter').value;
  renderOrders(orders.filter(o=>(!q||(o.patient+o.test+o.id).toLowerCase().includes(q))&&(!tp||o.type===tp)&&(!st||o.status===st)));
}
function renderPending(){
  const pending=orders.filter(o=>!['Ready','Delivered'].includes(o.status));
  document.getElementById('pendTable').innerHTML=pending.map(o=>`<tr>
    <td style="font-family:'DM Mono',monospace;font-size:11px;color:var(--muted)">${o.id}</td>
    <td><strong>${o.patient}</strong></td><td>${o.test}</td>
    <td><span class="pill ${pillMap[o.priority]||'pill-gray'}">${o.priority}</span></td>
    <td style="font-family:'DM Mono',monospace;font-size:12px">${o.date}</td>
    <td style="font-family:'DM Mono',monospace;font-size:12px;color:var(--muted)">~${o.priority==='STAT'?'1hr':o.priority==='Urgent'?'2-4hrs':'4-8hrs'}</td>
    <td><span class="pill ${pillMap[o.status]||'pill-blue'}">${o.status}</span></td>
    <td><button class="btn primary" style="font-size:11px;padding:5px 10px" onclick="alert('Status updated!')">Update status</button></td>
  </tr>`).join('');
}
function renderResults(){
  document.getElementById('resultsList').innerHTML=labResults.map(r=>`
    <div class="result-card">
      <div class="result-header">
        <div style="flex:1">
          <div style="display:flex;align-items:center;gap:10px;margin-bottom:4px">
            <span class="result-id">${r.id}</span>
            ${r.critical?'<span class="pill pill-red"><i class="ti ti-alert-triangle" style="font-size:10px"></i> Critical flag</span>':'<span class="pill pill-green">Normal range</span>'}
          </div>
          <div class="result-patient">${r.patient}</div>
          <div class="result-meta">${r.test} · Ordered by ${r.doctor} · ${r.date}</div>
        </div>
        <div style="display:flex;gap:8px">
          <button class="btn" style="font-size:11px;padding:5px 10px"><i class="ti ti-printer"></i> Print</button>
          <button class="btn primary" style="font-size:11px;padding:5px 10px"><i class="ti ti-send"></i> Send to doctor</button>
        </div>
      </div>
      <table class="result-table">
        <thead><tr><th>Parameter</th><th>Result</th><th>Unit</th><th>Reference range</th><th>Flag</th></tr></thead>
        <tbody>${r.rows.map(row=>`<tr>
          <td>${row.param}</td>
          <td class="${flagClass(row.flag)}" style="font-family:'DM Mono',monospace;font-size:13px">${row.value}${flagText(row.flag)}</td>
          <td style="font-family:'DM Mono',monospace;font-size:11px;color:var(--muted)">${row.unit}</td>
          <td class="ref-range">${row.ref}</td>
          <td>${row.flag==='H'?'<span class="pill pill-red">HIGH</span>':row.flag==='L'?'<span class="pill pill-blue">LOW</span>':'<span class="pill pill-green">Normal</span>'}</td>
        </tr>`).join('')}</tbody>
      </table>
    </div>`).join('');
}
function renderCatalogue(){
  document.getElementById('catTable').innerHTML=catalogue.map(t=>`<tr>
    <td><strong>${t.name}</strong></td>
    <td style="font-size:11px;color:var(--muted)">${t.cat}</td>
    <td style="font-size:12px;color:var(--muted)">${t.sample}</td>
    <td style="font-family:'DM Mono',monospace;font-size:12px;color:var(--accent)">${t.tat}</td>
    <td style="font-size:11px;color:var(--muted)">${t.ref}</td>
    <td style="font-family:'DM Mono',monospace;font-weight:600">€${t.price.toFixed(2)}</td>
  </tr>`).join('');
}
function renderTestCheckboxes(){
  const tests=['Full Blood Count (FBC)','Lipid Panel','Troponin I','HbA1c','Liver Function Test','Renal Function Test','CRP & ESR','Blood Culture','Urine Culture','Urine R&M','Thyroid Function (TSH,T4)','HIV Screen'];
  document.getElementById('testCheckboxes').innerHTML=tests.map(t=>`
    <label style="display:flex;align-items:center;gap:8px;padding:7px 10px;border:1px solid var(--border);border-radius:var(--r);cursor:pointer;font-size:12px;background:var(--card2);">
      <input type="checkbox" style="accent-color:var(--accent)"> ${t}
    </label>`).join('');
}

renderOrders(orders);renderPending();renderResults();renderCatalogue();renderTestCheckboxes();
