/* MediCore HMS — billing page logic. Shared helpers (switchTab, initials, theme, sidebar) come from js/shared.js */
const invoices=[
  {id:'#INV-2026-0093',patient:'Amira Khalil',type:'Consultation',doctor:'Dr. Mensah',issued:'07 May 2026',due:'07 Jun 2026',amount:'€128.66',insurance:'Zilveren Kruis',status:'Pending'},
  {id:'#INV-2026-0092',patient:'Chen Wei',type:'Admission',doctor:'Dr. Mensah',issued:'07 May 2026',due:'07 Jun 2026',amount:'€2,450.00',insurance:'CZ Groep',status:'Pending'},
  {id:'#INV-2026-0091',patient:'Fatima Al-Rashid',type:'Admission',doctor:'Dr. Okafor',issued:'07 May 2026',due:'07 Jun 2026',amount:'€5,800.00',insurance:'VGZ',status:'Partial'},
  {id:'#INV-2026-0090',patient:'Tom Hargreaves',type:'Lab',doctor:'Dr. Nair',issued:'06 May 2026',due:'06 Jun 2026',amount:'€87.50',insurance:'None',status:'Paid'},
  {id:'#INV-2026-0089',patient:'Sofia Andersson',type:'Admission',doctor:'Dr. Kowalski',issued:'06 May 2026',due:'06 Jun 2026',amount:'€1,920.00',insurance:'Menzis',status:'Pending'},
  {id:'#INV-2026-0088',patient:'Omar Balogun',type:'Consultation',doctor:'Dr. Pham',issued:'05 May 2026',due:'05 Jun 2026',amount:'€95.00',insurance:'None',status:'Paid'},
  {id:'#INV-2026-0085',patient:'Elena Petrov',type:'Pharmacy',doctor:'Dr. Adeyemi',issued:'01 May 2026',due:'01 Jun 2026',amount:'€340.00',insurance:'ONVZ',status:'Overdue'},
  {id:'#INV-2026-0080',patient:'James Park',type:'Consultation',doctor:'Dr. Nair',issued:'25 Apr 2026',due:'25 May 2026',amount:'€150.00',insurance:'None',status:'Overdue'},
];
const payments=[
  {ref:'#PAY-6601',inv:'#INV-2026-0090',patient:'Tom Hargreaves',amount:'€87.50',method:'Card',datetime:'06 May · 14:32',by:'Finance Desk',status:'Completed'},
  {ref:'#PAY-6600',inv:'#INV-2026-0088',patient:'Omar Balogun',amount:'€95.00',method:'Cash',datetime:'05 May · 11:15',by:'Finance Desk',status:'Completed'},
  {ref:'#PAY-6599',inv:'#INV-2026-0091',patient:'Fatima Al-Rashid',amount:'€2,900.00',method:'Insurance',datetime:'07 May · 09:00',by:'Auto',status:'Completed'},
];
const insurance=[
  {id:'#CLM-8801',patient:'Amira Khalil',insurer:'Zilveren Kruis',policy:'ZK-882341',claimed:'€200.00',approved:'—',submitted:'07 May 2026',status:'Pending'},
  {id:'#CLM-8800',patient:'Fatima Al-Rashid',insurer:'VGZ',policy:'VGZ-441920',claimed:'€4,000.00',approved:'€2,900.00',submitted:'07 May 2026',status:'Approved'},
  {id:'#CLM-8799',patient:'Sofia Andersson',insurer:'Menzis',policy:'MZ-330921',claimed:'€1,920.00',approved:'—',submitted:'06 May 2026',status:'Submitted'},
  {id:'#CLM-8798',patient:'Elena Petrov',insurer:'ONVZ',policy:'ONVZ-12830',claimed:'€280.00',approved:'€0',submitted:'01 May 2026',status:'Rejected'},
];
const pillMap={Paid:'pill-green',Pending:'pill-amber',Overdue:'pill-red',Partial:'pill-blue',Completed:'pill-green',Submitted:'pill-blue',Approved:'pill-green',Rejected:'pill-red'};
function renderInvoices(data){
  document.getElementById('invTable').innerHTML=data.map(i=>`<tr>
    <td style="font-weight:700;color:var(--accent);font-size:12px;font-family:'DM Mono',monospace">${i.id}</td>
    <td><strong>${i.patient}</strong></td>
    <td style="font-size:11px;color:var(--muted)">${i.type}</td>
    <td style="font-size:12px;color:var(--muted)">${i.doctor}</td>
    <td style="font-size:12px">${i.issued}</td>
    <td style="font-size:12px;color:${i.status==='Overdue'?'var(--red)':'var(--muted)'}">${i.due}</td>
    <td style="font-weight:700;font-family:'DM Mono',monospace">${i.amount}</td>
    <td style="font-size:11px;color:var(--muted)">${i.insurance}</td>
    <td><span class="pill ${pillMap[i.status]||'pill-blue'}">${i.status}</span></td>
    <td><div style="display:flex;gap:5px">
      <button class="btn" style="padding:4px 8px;font-size:11px" onclick="switchTab('preview')"><i class="ti ti-eye"></i></button>
      <button class="btn success" style="padding:4px 8px;font-size:11px"><i class="ti ti-check"></i></button>
      <button class="btn" style="padding:4px 8px;font-size:11px"><i class="ti ti-printer"></i></button>
    </div></td>
  </tr>`).join('');
}
function filterInvoices(){
  const q=document.getElementById('invSearch').value.toLowerCase();
  const st=document.getElementById('invStatus').value;
  const tp=document.getElementById('invType').value;
  renderInvoices(invoices.filter(i=>(!q||(i.patient+i.id).toLowerCase().includes(q))&&(!st||i.status===st)&&(!tp||i.type===tp)));
}
function renderPayments(){
  document.getElementById('payTable').innerHTML=payments.map(p=>`<tr>
    <td style="font-size:11px;color:var(--muted);font-family:'DM Mono',monospace">${p.ref}</td>
    <td style="font-size:12px;color:var(--accent);font-family:'DM Mono',monospace">${p.inv}</td>
    <td><strong>${p.patient}</strong></td>
    <td style="font-weight:700;font-family:'DM Mono',monospace">${p.amount}</td>
    <td style="font-size:11px;color:var(--muted)">${p.method}</td>
    <td style="font-size:12px;color:var(--muted)">${p.datetime}</td>
    <td style="font-size:12px;color:var(--muted)">${p.by}</td>
    <td><span class="pill ${pillMap[p.status]||'pill-blue'}">${p.status}</span></td>
  </tr>`).join('');
}
function renderInsurance(){
  document.getElementById('insTable').innerHTML=insurance.map(c=>`<tr>
    <td style="font-size:11px;color:var(--muted);font-family:'DM Mono',monospace">${c.id}</td>
    <td><strong>${c.patient}</strong></td>
    <td>${c.insurer}</td>
    <td style="font-size:11px;color:var(--muted)">${c.policy}</td>
    <td style="font-weight:700;font-family:'DM Mono',monospace">${c.claimed}</td>
    <td style="font-weight:700;color:${c.approved==='€0'?'var(--red)':c.approved==='—'?'var(--muted)':'var(--green)'};font-family:'DM Mono',monospace">${c.approved}</td>
    <td style="font-size:12px;color:var(--muted)">${c.submitted}</td>
    <td><span class="pill ${pillMap[c.status]||'pill-blue'}">${c.status}</span></td>
    <td><div style="display:flex;gap:5px">
      <button class="btn" style="padding:4px 8px;font-size:11px"><i class="ti ti-eye"></i></button>
      ${c.status==='Rejected'?`<button class="btn" style="padding:4px 8px;font-size:11px"><i class="ti ti-refresh"></i></button>`:''}
    </div></td>
  </tr>`).join('');
}
function addLine(){
  const tr=document.createElement('tr');
  tr.innerHTML=`<td><input type="text" placeholder="Service description" style="width:100%;font-size:12px;padding:6px 8px;border:1px solid var(--border);border-radius:var(--r);background:var(--card2);color:var(--text);font-family:'DM Sans',sans-serif;outline:none;"></td><td><input type="number" value="1" style="width:55px;font-size:12px;padding:6px 8px;border:1px solid var(--border);border-radius:var(--r);background:var(--card2);color:var(--text);font-family:'DM Sans',sans-serif;outline:none;"></td><td><input type="number" value="0.00" step="0.01" style="width:90px;font-size:12px;padding:6px 8px;border:1px solid var(--border);border-radius:var(--r);background:var(--card2);color:var(--text);font-family:'DM Sans',sans-serif;outline:none;"></td><td style="font-weight:600;font-family:'DM Mono',monospace">€0.00</td><td><button class="btn danger" style="padding:4px 8px;font-size:11px" onclick="this.closest('tr').remove()">✕</button></td>`;
  document.getElementById('lineItems').appendChild(tr);
}

renderInvoices(invoices);renderPayments();renderInsurance();
