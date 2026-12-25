/* MediCore HMS — reports page logic. Shared helpers (switchTab, initials, theme, sidebar) come from js/shared.js */
// Build charts after theme is ready
document.addEventListener('DOMContentLoaded', () => {
  const isDark = () => document.documentElement.getAttribute('data-theme') === 'dark';
  const getAccent = () => getComputedStyle(document.documentElement).getPropertyValue('--accent').trim() || '#185FA5';
  const gridColor = () => isDark() ? '#252d42' : '#e2e0d9';
  const textColor = () => isDark() ? '#7d89b0' : '#6b6a66';

  Chart.defaults.font.family = "'DM Sans', sans-serif";

  const months = ['Jan','Feb','Mar','Apr','May'];
  const days7 = ['Mon','Tue','Wed','Thu','Fri','Sat','Sun'];

  const makeChart = (id, cfg) => {
    const el = document.getElementById(id);
    if (!el) return;
    cfg.options = cfg.options || {};
    cfg.options.responsive = true;
    cfg.options.maintainAspectRatio = false;
    cfg.options.plugins = cfg.options.plugins || {};
    cfg.options.plugins.legend = cfg.options.plugins.legend || {};
    cfg.options.scales = cfg.options.scales || {};
    return new Chart(el, cfg);
  };

  makeChart('revenueChart',{type:'line',data:{labels:['1','3','5','7','9','11','13','15','17','19','21'],datasets:[{label:'Revenue',data:[8200,9400,7800,11200,13400,10800,12100,9600,14200,15800,14820],borderColor:getAccent(),backgroundColor:getAccent()+'22',fill:true,tension:.4,pointRadius:2}]},options:{scales:{y:{grid:{color:gridColor()},ticks:{color:textColor(),callback:v=>'€'+v/1000+'K'}},x:{grid:{display:false},ticks:{color:textColor()}}}}});

  makeChart('admitChart',{type:'bar',data:{labels:days7,datasets:[{label:'Admissions',data:[28,34,22,41,38,19,15],backgroundColor:getAccent()+'cc',borderRadius:4},{label:'Discharges',data:[22,28,30,35,42,24,18],backgroundColor:'#1D9E7599',borderRadius:4}]},options:{scales:{y:{grid:{color:gridColor()},ticks:{color:textColor()}},x:{grid:{display:false},ticks:{color:textColor()}}},plugins:{legend:{position:'top',labels:{color:textColor(),boxWidth:10}}}}});

  const deptColors=['#185FA5','#E24B4A','#1D9E75','#EF9F27','#7F77DD','#D4537E','#854F0B'];
  makeChart('deptChart',{type:'doughnut',data:{labels:['Gen. Medicine','Cardiology','Orthopaedics','Maternity','Paediatrics','Neurology','ICU'],datasets:[{data:[28,22,15,12,10,8,5],backgroundColor:deptColors,borderWidth:0}]},options:{cutout:'65%',plugins:{legend:{position:'bottom',labels:{boxWidth:10,color:textColor(),font:{size:10}}}}}});

  const statusColors=[getAccent(),'#1D9E75','#EF9F27','#E24B4A','#7c82a0'];
  makeChart('apptChart',{type:'doughnut',data:{labels:['Confirmed','Completed','Pending','Cancelled','No-show'],datasets:[{data:[42,38,12,6,2],backgroundColor:statusColors,borderWidth:0}]},options:{cutout:'65%',plugins:{legend:{position:'bottom',labels:{boxWidth:10,color:textColor(),font:{size:10}}}}}});

  makeChart('bedChart',{type:'line',data:{labels:['W1','W2','W3','W4','W5'],datasets:[{label:'Occupancy %',data:[72,75,80,74,78],borderColor:'#1D9E75',backgroundColor:'#1D9E7522',fill:true,tension:.4,pointRadius:3}]},options:{scales:{y:{min:60,max:100,grid:{color:gridColor()},ticks:{color:textColor(),callback:v=>v+'%'}},x:{grid:{display:false},ticks:{color:textColor()}}},plugins:{legend:{display:false}}}});

  makeChart('regChart',{type:'bar',data:{labels:months,datasets:[{label:'New patients',data:[98,112,124,131,142],backgroundColor:getAccent()+'bb',borderRadius:6}]},options:{scales:{y:{grid:{color:gridColor()},ticks:{color:textColor()}},x:{grid:{display:false},ticks:{color:textColor()}}},plugins:{legend:{display:false}}}});

  const diags=[{name:'Hypertension',pct:22},{name:'Diabetes Mellitus',pct:18},{name:'Respiratory infections',pct:14},{name:'Orthopaedic injuries',pct:11},{name:'Cardiac conditions',pct:10},{name:'Maternity / OB',pct:9}];
  document.getElementById('diagList').innerHTML=diags.map(d=>`<div style="margin-bottom:9px"><div style="display:flex;justify-content:space-between;font-size:12px;margin-bottom:4px"><span>${d.name}</span><span style="font-family:'DM Mono',monospace;font-weight:600;color:var(--accent)">${d.pct}%</span></div><div class="mini-bar-wrap"><div class="mini-bar" style="width:${d.pct*4}px;max-width:100%;background:var(--accent)"></div></div></div>`).join('');

  makeChart('revCatChart',{type:'doughnut',data:{labels:['Consultations','Admissions','Laboratory','Pharmacy','Surgery','Other'],datasets:[{data:[84200,218500,62140,48000,35000,15000],backgroundColor:deptColors,borderWidth:0}]},options:{cutout:'60%',plugins:{legend:{position:'bottom',labels:{boxWidth:10,color:textColor(),font:{size:10}}}}}});

  makeChart('revTrendChart',{type:'line',data:{labels:months,datasets:[{label:'Revenue',data:[310000,342000,368000,391000,412840],borderColor:getAccent(),backgroundColor:getAccent()+'22',fill:true,tension:.4,pointRadius:3},{label:'Expenses',data:[218000,228000,232000,241000,240800],borderColor:'#E24B4A',backgroundColor:'#E24B4A11',fill:true,tension:.4,pointRadius:3}]},options:{scales:{y:{grid:{color:gridColor()},ticks:{color:textColor(),callback:v=>'€'+v/1000+'K'}},x:{grid:{display:false},ticks:{color:textColor()}}},plugins:{legend:{position:'top',labels:{color:textColor(),boxWidth:10}}}}});

  makeChart('labCatChart',{type:'bar',data:{labels:['Haematology','Biochemistry','Microbiology','Immunology','Urinalysis','Radiology'],datasets:[{label:'Tests',data:[312,428,184,148,96,36],backgroundColor:deptColors,borderRadius:4}]},options:{scales:{y:{grid:{color:gridColor()},ticks:{color:textColor()}},x:{grid:{display:false},ticks:{color:textColor()}}},plugins:{legend:{display:false}}}});

  makeChart('docChart',{type:'bar',data:{labels:['Dr. Pham','Dr. Nair','Dr. Mensah','Dr. Kowalski','Dr. Adeyemi','Dr. Okafor'],datasets:[{label:'Patients seen',data:[184,162,148,141,112,88],backgroundColor:getAccent()+'bb',borderRadius:4,indexAxis:'y'}]},options:{indexAxis:'y',scales:{x:{grid:{color:gridColor()},ticks:{color:textColor()}},y:{grid:{display:false},ticks:{color:textColor()}}},plugins:{legend:{display:false}}}});
});

document.querySelectorAll('.period-btn').forEach(b=>{
  b.addEventListener('click',function(){document.querySelectorAll('.period-btn').forEach(x=>x.classList.remove('on'));this.classList.add('on');});
});
