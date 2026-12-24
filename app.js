'use strict';
const $=id=>document.getElementById(id);
const A=window.NoParity;
const localApi=['http:','https:'].includes(window.location?.protocol)
  && ['localhost','127.0.0.1','[::1]'].includes(window.location.hostname);
const hostedApi=window.location?.protocol==='https:'&&!localApi;
const apiEnabled=localApi||hostedApi;
$('modeBadge').textContent=hostedApi?'PUBLIC HTTPS':localApi?'LOCAL ONLY':'BROWSER ONLY';
$('hostedNotice').hidden=!hostedApi;
$('scenarioTarget').textContent=hostedApi?'the hosted backend':'local FastAPI';
const labels={none:'Not assessed',pass:'Meets target',fail:'Misses target',error:'Check inputs'};
const speedFields=['requests','ontime','acked','p50','p95'];
const accessFields=['withdrawals','blocked','allowed'];
const auditFields=['entity','period','evidence','total','dependent','grant','withdraw','grantN','withdrawN',
  'blockers','sla',...speedFields,...accessFields,'retention'];
const n=id=>$(id).value;
const rounded=(x,dp=1)=>Number(x.toFixed(dp)).toLocaleString('en-IN',{maximumFractionDigits:dp});
const money=x=>'₹'+x.toLocaleString('en-IN',{minimumFractionDigits:2,maximumFractionDigits:2});
const moneyRange=(a,b)=>a===b?money(a):money(a)+'–'+money(b);
let lastAudit, importedLog, importVersion=0, triageAppendix=null;

function show(prefix,r,unit,scale){
  const badge=$(prefix+'Status');
  badge.className='status '+r.state;
  badge.textContent=labels[r.state];
  let value=r.value===null?'—':rounded(r.value,2)+unit;
  if(prefix==='access'&&r.state==='fail'&&value==='100%')value='<100%';
  if(prefix==='access'&&r.value>0&&value==='0%')value='<0.01%';
  $(prefix+'Val').textContent=value;
  $(prefix+'Note').textContent=r.note;
  const brief=$(prefix+'Brief');
  brief.textContent=value;
  $(prefix+'State').textContent=labels[r.state];
  $(prefix+'State').className='status '+r.state;
  const meter=$(prefix+'Meter');
  meter.style.width=r.value===null?'0%':Math.max(0,Math.min(100,r.value*scale))+'%';
  meter.style.background=prefix!=='access'&&r.state==='fail'?'var(--orange)':'var(--green)';
}

function updateAudit(){
  const revenue=A.revenue(n('total'),n('dependent'));
  const effort=A.effort(n('grant'),n('withdraw'),n('grantN'),n('withdrawN'),$('blockers').checked);
  const speed=A.speed(n('sla'),...speedFields.map(n));
  const revocation=A.revocation(...accessFields.map(id=>$(id).validity.badInput?NaN:n(id)));
  const retention=A.retentionDisclosure(n('retention'));
  show('rev',revenue,'%',1);
  show('effort',effort,'×',50);
  show('speed',speed,'%',1);
  show('access',revocation,'%',1);
  if(speed.value!==null){
    const extra=[];
    if(speed.p50!==null)extra.push('Median '+rounded(speed.p50,1)+'s');
    if(speed.p95!==null)extra.push('p95 '+rounded(speed.p95,1)+'s');
    if(extra.length)$('speedNote').textContent+=' '+extra.join(' · ')+'. Percentiles cover acknowledged requests.';
  }
  if(importedLog&&!n('sla'))$('speedNote').textContent='Set the published SLA to calculate on-time acknowledgements from the log.';
  $('unknown').textContent=revocation.unknown??'—';
  for(const field of ['blocked','allowed','unknown'])$(field+'Count').textContent=revocation[field]??'—';
  $('allowedMeter').style.width=revocation.withdrawals?100*revocation.allowed/revocation.withdrawals+'%':'0%';
  if(revocation.withdrawals){
    $('accessNote').textContent=revocation.blocked+' of '+revocation.withdrawals+' confirmed blocked. '+revocation.note;
  }
  $('reportContext').textContent=[n('entity'),n('period'),n('evidence')].filter(Boolean).join(' · ');
  $('retentionBrief').textContent='Retention disclosure · '+retention.note;
  $('retentionBrief').className=retention.state;
  const results={revenue,effort,speed,revocation};
  const metrics=Object.values(results);
  const count=state=>metrics.filter(x=>x.state===state).length;
  const pass=count('pass'),fail=count('fail'),err=count('error');
  $('coverage').textContent=(pass+fail)+'/4';
  $('coverage').parentElement.style.setProperty('--assessed',(pass+fail)*25+'%');
  $('summary').textContent=(pass+fail)+' of '+metrics.length+' metrics assessed';
  $('summaryDetail').textContent=err?'Correct inconsistent inputs before exporting.':pass+fail
    ? pass+(pass===1?' meets':' meet')+' target · '+fail+(fail===1?' needs':' need')+' review'+(count('none')?' · '+count('none')+' unassessed':'')
    : 'Select a check to edit its inputs.';
  $('export').disabled=$('print').disabled=pass+fail===0||err>0;
  $('verify').disabled=!apiEnabled||$('export').disabled;
  $('verifyNote').textContent=hostedApi
    ? 'Sends aggregates, blocker flag and retention choice to the hosted backend.'
    : localApi
      ? 'Optional local check · sends aggregates, blocker flag and retention choice.'
      : 'Start FastAPI for Python checks, replay and ML triage.';
  lastAudit={
    version:'1.1',entity:n('entity'),period:n('period'),evidenceReference:n('evidence'),
    proposedBenchmarks:{
      revenue:'0% conditional consent-management revenue',
      effort:'withdraw/grant ≤1.0 without extra blockers',
      speed:'≥95% acknowledged within declared SLA',
      revocation:'100% confirmed blocked / all sampled withdrawals, including allowed and unknown outcomes'
    },
    inputs:Object.fromEntries(auditFields.map(id=>[id,id==='blockers'?$('blockers').checked:n(id)])),
    results,retentionDisclosure:retention,
    disclaimer:'Illustrative research benchmarks only. No live provider integration or legal compliance certification. Revocation does not prove deletion of previously shared data.'
  };
}

function updateSim(){
  const s=A.scenario(n('fetches'),n('periodFee'),n('tier'));
  $('yesMoney').textContent=s?moneyRange(s.low,s.high):'—';
  const price=x=>'₹'+x.toFixed(3);
  $('feeCaption').textContent=s?$('periodFee').selectedOptions[0].textContent+' · '+$('tier').selectedOptions[0].textContent+
    ' · '+price(s.feeLow)+(s.feeHigh===s.feeLow?'':'–'+price(s.feeHigh))+' × '+s.fetches+' hypothetical billable packets.'
    :'Enter a valid non-negative count of successful fetches.';
}

function clearImport(){
  importVersion++;
  importedLog=null;
  $('csv').value='';
  $('csvNote').textContent='';
}

function sample(){
  clearImport();
  const data={entity:'Illustrative provider (not real)',period:'December 2026 — hypothetical',
    evidence:'Synthetic example only',
    total:100000,dependent:65000,grant:3,withdraw:5,grantN:20,withdrawN:20,
    sla:60,requests:100,ontime:93,acked:100,p50:24,p95:120,
    withdrawals:5,blocked:3,allowed:1,retention:'no'};
  for(const[id,v]of Object.entries(data))$(id).value=v;
  $('blockers').checked=false;
  updateAudit();
}

function reset(){
  clearImport();
  receipts.reset();
  for(const id of auditFields){
    if(id==='blockers')$(id).checked=false;
    else $(id).value='';
  }
  updateAudit();
}

function exportJson(){
  const report={...lastAudit,generatedAt:new Date().toISOString()};
  if(triageAppendix)report.syntheticTriage=triageAppendix;
  const blob=downloadJson(report,'no-parity-audit.json');
  return receipts.capture(blob);
}

function downloadJson(data,filename){
  const blob=new Blob([JSON.stringify(data,null,2)],{type:'application/json'});
  const url=URL.createObjectURL(blob);
  const a=document.createElement('a');
  a.href=url;
  a.download=filename;
  a.click();
  setTimeout(()=>URL.revokeObjectURL(url),1000);
  return blob;
}

async function importCsv(e){
  const file=e.target.files[0];
  if(!file)return;
  const version=++importVersion;
  $('csvNote').textContent='Reading locally…';
  try{
    if(file.size>5*1024*1024)throw Error('CSV must be 5 MB or smaller.');
    const text=await file.text();
    if(version!==importVersion)return;
    const log=A.readLog(text);
    const data=A.summariseLog(log,n('sla'));
    for(const key of speedFields)$(key).value=data[key]??'';
    if(data.revocation){
      for(const key of accessFields)$(key).value=data.revocation[key];
      $('retention').value='';
    }
    importedLog=log;
    $('csvNote').textContent='Imported '+data.requests+' rows locally. '+(data.revocation?
      'Updated 03 and 04. Review retention disclosure separately.':'Updated 03 only. Revocation inputs unchanged.');
    updateAudit();
  }catch(err){
    if(version===importVersion)$('csvNote').textContent=err.message+' No changes applied.';
  }finally{
    if(version===importVersion)$('csv').value='';
  }
}

for(const id of auditFields)$(id).addEventListener('input',()=>{
  if(speedFields.includes(id))clearImport();
  if(accessFields.includes(id)){
    importVersion++;
    $('csvNote').textContent='';
  }
  if(id==='sla'&&importedLog){
    $('ontime').value=A.countOnTime(importedLog.latencies,n('sla'))??'';
  }
  updateAudit();
});
for(const id of ['fetches','periodFee','tier'])$(id).addEventListener('input',updateSim);
$('sample').addEventListener('click',sample);
$('reset').addEventListener('click',reset);
$('export').addEventListener('click',exportJson);
$('print').addEventListener('click',()=>window.print());
$('baseline').addEventListener('click',()=>{
  $('fetches').value=11.3;
  $('periodFee').value='seven';
  $('tier').value='range';
  updateSim();
});
$('csv').addEventListener('change',importCsv);
updateAudit();
updateSim();

// Keep views mounted so changing routes never resets form values or starts a request.
function setupNavigation(){
  const views=document.querySelectorAll('main > .section');
  const panels=document.querySelectorAll('.auditgrid > section, .auditgrid > article');
  const links=document.querySelectorAll('a[href^="#"]');
  const main=$('top');

  if('scrollRestoration' in history)history.scrollRestoration='manual';

  function route(hash,moveFocus){
    const target=$(hash.slice(1));
    const view=target?.closest('.section')??$('audit');
    const editor=target?.closest('.metric, .utility');
    const panel=editor??$('revenue');
    const detail=target?.closest('details');
    if(detail)detail.open=true;
    for(const item of views)item.hidden=item!==view;
    for(const item of panels)item.hidden=item!==panel;
    for(const link of links){
      const id=link.hash.slice(1);
      if(link.closest('.nav nav')&&id===view.id)link.setAttribute('aria-current','page');
      else if(view.id==='audit'&&id===panel.id)link.setAttribute('aria-current','location');
      else link.removeAttribute('aria-current');
    }
    const title=view.id==='audit'?'Audit':$(view.id+'Title').textContent;
    document.title=title+' | No-Parity Audit Lab';
    const focus=target?.matches('input, select, button, .report')?target:detail?.querySelector('summary')??editor??view;
    if(moveFocus)focus.focus({preventScroll:true});
    if(focus===view)window.scrollTo(0,0);
    else {
      // Leave the cards in place if the start of the editor is already visible.
      const top=focus.getBoundingClientRect().top;
      if(top<90||top>window.innerHeight-180)focus.scrollIntoView({block:'start'});
    }
  }

  for(const link of links){
    link.addEventListener('click',event=>{
      if(event.defaultPrevented||event.button||event.metaKey||event.ctrlKey||event.altKey||event.shiftKey)return;
      event.preventDefault();
      if(link.hash==='#top'){
        main.focus({preventScroll:true});
        window.scrollTo(0,0);
        return;
      }
      if(location.hash!==link.hash)history.pushState(null,'',link.hash);
      route(link.hash,true);
    });
  }
  window.addEventListener('hashchange',()=>route(location.hash,true));
  route(location.hash||'',Boolean(location.hash));
}

setupNavigation();
