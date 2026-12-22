'use strict';
const $=id=>document.getElementById(id);
const A=window.NoParity;
const labels={none:'Not assessed',pass:'Meets target',fail:'Misses target',error:'Check inputs'};
let lastAudit={};
const auditFields=['entity','period','evidence','total','dependent','grant','withdraw','grantN','withdrawN','blockers','sla','requests','ontime','acked','p50','p95'];
const n=id=>$(id).value, rounded=(x,dp=1)=>Number(x.toFixed(dp)).toLocaleString('en-IN',{maximumFractionDigits:dp});
const money=x=>'₹'+x.toLocaleString('en-IN',{minimumFractionDigits:2,maximumFractionDigits:2});
const moneyRange=(a,b)=>a===b?money(a):money(a)+'–'+money(b);
function show(prefix,r,unit,scale){
const badge=$(prefix+'Status');badge.className='status '+r.state;badge.textContent=labels[r.state];
$(prefix+'Val').textContent=r.value===null?'—':rounded(r.value,2)+unit;
$(prefix+'Note').textContent=r.note;
const meter=$(prefix+'Meter');meter.style.width=r.value===null?'0%':Math.max(0,Math.min(100,r.value*scale))+'%';meter.style.background=r.state==='fail'?'var(--orange)':'var(--green)';
}
function updateAudit(){
const revenue=A.revenue(n('total'),n('dependent')),effort=A.effort(n('grant'),n('withdraw'),n('grantN'),n('withdrawN'),$('blockers').checked),speed=A.speed(n('sla'),n('requests'),n('ontime'),n('acked'),n('p50'),n('p95'));
show('rev',revenue,'%',1);show('effort',effort,'×',50);show('speed',speed,'%',1);
if(speed.value!==null){let extra=[];if(speed.p50!==null)extra.push('Median '+rounded(speed.p50,1)+'s');if(speed.p95!==null)extra.push('p95 '+rounded(speed.p95,1)+'s');if(extra.length)$('speedNote').textContent+=' '+extra.join(' · ')+'. Percentiles cover acknowledged requests.'}
const metrics=[revenue,effort,speed],assessed=metrics.filter(x=>x.state==='pass'||x.state==='fail').length,pass=metrics.filter(x=>x.state==='pass').length,fail=metrics.filter(x=>x.state==='fail').length,err=metrics.filter(x=>x.state==='error').length;
$('summary').textContent=assessed+' of 3 metrics assessed · '+pass+' meet target · '+fail+' need review';
$('summaryDetail').textContent=err?err+' metric(s) have inconsistent inputs. Correct them before exporting.':'Missing evidence is not a pass. Each signal stands on its own.';
$('export').disabled=assessed===0||err>0;
lastAudit={version:'1.0',entity:n('entity'),period:n('period'),evidenceReference:n('evidence'),generatedAt:new Date().toISOString(),proposedBenchmarks:{revenue:'0% conditional consent-management revenue',effort:'withdraw/grant ≤1.0 without extra blockers',speed:'≥95% acknowledged within declared SLA'},inputs:Object.fromEntries(auditFields.map(id=>[id,id==='blockers'?$('blockers').checked:n(id)])),results:{revenue,effort,speed},disclaimer:'Illustrative research metrics; not a legal compliance certification.'};
}
function updateSim(){const s=A.scenario(n('fetches'),n('periodFee'),n('tier'));$('yesMoney').textContent=s?moneyRange(s.low,s.high):'—';$('feeCaption').textContent=s?'AA fee per successful fetch: '+moneyRange(s.feeLow,s.feeHigh)+' × '+rounded(s.fetches,2)+' hypothetical billable fetches.':'Enter a valid non-negative count of successful fetches.';}
function sample(){const data={entity:'Illustrative provider (not real)',period:'December 2026 — hypothetical',evidence:'Synthetic example only',total:100000,dependent:65000,grant:3,withdraw:5,grantN:20,withdrawN:20,sla:60,requests:100,ontime:93,acked:100,p50:24,p95:120};for(const[id,v]of Object.entries(data))$(id).value=v;$('blockers').checked=false;$('csvNote').textContent='';updateAudit();$('audit').scrollIntoView({behavior:'smooth'});}
function reset(){for(const id of auditFields){if(id==='blockers')$(id).checked=false;else $(id).value='';}$('csv').value='';$('csvNote').textContent='';updateAudit();}
function exportJson(){const blob=new Blob([JSON.stringify(lastAudit,null,2)],{type:'application/json'});const url=URL.createObjectURL(blob);const a=document.createElement('a');a.href=url;a.download='no-parity-audit.json';a.click();setTimeout(()=>URL.revokeObjectURL(url),1000);}
for(const id of auditFields)$(id).addEventListener('input',updateAudit);
for(const id of ['fetches','periodFee','tier'])$(id).addEventListener('input',updateSim);
$('sample').addEventListener('click',sample);$('reset').addEventListener('click',reset);$('export').addEventListener('click',exportJson);$('print').addEventListener('click',()=>window.print());
$('baseline').addEventListener('click',()=>{$('fetches').value=11.3;$('periodFee').value='seven';$('tier').value='range';updateSim();});
$('csv').addEventListener('change',async e=>{const f=e.target.files[0];if(!f)return;try{if(f.size>5*1024*1024)throw Error('CSV must be 5 MB or smaller.');const data=A.parseLog(await f.text(),n('sla'));for(const[k,v] of Object.entries(data))$(k).value=v===null?'':v;$('csvNote').textContent='Imported '+data.requests+' anonymised rows locally; no file sent.';updateAudit();}catch(err){$('csvNote').textContent=err.message;}});
updateAudit();updateSim();
