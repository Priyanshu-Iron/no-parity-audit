'use strict';

const featureNames={
  ack_seconds:'Acknowledgement (s)',notification_seconds:'Notification (s)',
  retries:'Retries',effort_ratio:'Effort (×)'
};
const scenarioFields=['ack_seconds','notification_seconds','retries','grant_steps','withdrawal_steps'];
const priorityStyle={Investigate:'error',Review:'fail','Collect evidence':'none',Routine:'pass'};
let triagePending=false, replaySelection=null, triageRun=0, repaired=false, selectedEvidence=null, comparing=false;

function element(tag,text,style){
  const node=document.createElement(tag);
  if(text!==undefined)node.textContent=text;
  if(style)node.className=style;
  return node;
}

function featureRows(item,model){
  const rows=[];
  for(const [key,label] of Object.entries(featureNames)){
    const value=item.observed[key];
    const {p05,median,p95}=model.reference[key];
    const row=element('tr');
    const outside=value!==null&&(value<p05||value>p95);
    const display=value===null?'Unknown':value>0&&value<.001?'<0.001':rounded(value,3);
    const observed=element('td',display,outside?'outlier':'');
    if(outside)observed.append(value>p95?' ↑':' ↓');
    const name=element('th',label);
    if(key==='effort_ratio'){
      name.append(element('small',(item.inputs.withdrawal_steps??'?')+' ÷ '+(item.inputs.grant_steps??'?')+' steps'));
    }
    const position=element('td',undefined,'plot-col');
    const bar=element('div',undefined,'interval');
    bar.setAttribute('aria-hidden','true');
    const scale=100/Math.max(p95,value??p95);
    const band=element('i');
    band.style.left=p05*scale+'%';
    band.style.width=(p95-p05)*scale+'%';
    bar.append(band);
    if(value!==null){
      const dot=element('b',undefined,outside?'orange':'green');
      dot.style.left=value*scale+'%';
      bar.append(dot);
    }
    position.append(bar);
    row.append(name,observed,element('td',rounded(median,2)),
      element('td',rounded(p05,2)+' – '+rounded(p95,2)),position);
    rows.push(row);
  }
  return rows;
}

function attachEvidence(include){
  const active=Boolean(include&&selectedEvidence);
  $('includeTriage').checked=$('attachCase').checked=active;
  const appendix=$('reportCase');
  appendix.hidden=!active;
  triageAppendix=active?selectedEvidence:null;
  if(!active){
    appendix.replaceChildren();
    return;
  }
  const {model,provenance,limitations,repair,case:item}=selectedEvidence;
  const ev=model.evaluation;
  const table=element('table',undefined,'features');
  const heading=element('tr');
  for(const label of ['Feature','Observed','Median','P05 – P95'])heading.append(element('th',label));
  table.append(heading,...featureRows(item,model));
  appendix.replaceChildren(
    element('h2','Synthetic triage appendix · '+item.id+' · '+(repair?'simulated repair':'original replay')),
    element('p',provenance+' '+limitations),
    element('b',item.priority+' · Later fetch '+(item.inputs.fetch_outcome??'unknown')+' · '+$('scoreEvidence').textContent),
    element('p',$('fetchSource').textContent),
    element('p',item.action),table,
    element('p','Both delays start at withdrawal. Effort is withdrawal ÷ grant steps. Descriptive synthetic ranges only.'),
    element('p',model.name+' · sklearn '+model.sklearn_version+' · seed '+model.seed+' · '+model.baseline_size+
      ' synthetic normal training cases · '+model.trees+' trees × '+model.samples_per_tree+
      ' samples. '+model.direction+' Threshold '+model.threshold.toFixed(4)+' (rounded).'),
    element('p',ev.false_alerts+' / '+ev.normal+' false alerts · '+ev.missed_injected+' / '+ev.injected+
      ' missed injections. '+ev.method)
  );
}

function inspectCase(data,item){
  const {model,repair,provenance,limitations}=data;
  selectedEvidence={model,repair,provenance,limitations,case:item};
  attachEvidence(false);
  for(const button of $('riskList').children){
    button.setAttribute('aria-pressed',String(button.value===item.id));
  }
  $('inspectTitle').textContent=item.id;
  $('inspectPriority').textContent=item.priority;
  $('inspectPriority').className='status '+priorityStyle[item.priority];
  $('fetchEvidence').textContent={allowed:'Allowed · rule flag',blocked:'Blocked',unknown:'Unknown'}[item.inputs.fetch_outcome??'unknown'];
  const evidence=item.replay;
  const time=stamp=>stamp?stamp.slice(11,19):'unknown time';
  $('fetchSource').textContent=evidence
    ? 'UTC · Revoked '+time(evidence.revoked_at)+' · '+evidence.original_outcome+' '+time(evidence.original_fetch_at)+
      (evidence.retest_at?' · simulated retest '+time(evidence.retest_at):'')
    : 'Hypothetical input · no test performed';
  $('scoreEvidence').textContent=item.score===null?'Unscored · missing data':
    item.score.toFixed(4)+(item.flagged?' · flagged':' · no alert');
  $('threshold').textContent='Flag if score > '+model.threshold.toFixed(4)+' · higher is more unusual (rounded for display)';
  $('nextAction').textContent=item.action;
  $('comparisonRows').replaceChildren(...featureRows(item,model));
  $('includeTriage').disabled=false;
  $('attachLabel').textContent=$('caseExportLabel').textContent=
    'Include '+item.id+' and model evidence in scorecard JSON and PDF · optional synthetic appendix';
}

function showTriage(data,focus){
  const {model,cases,repair}=data;
  const ev=model.evaluation;
  const list=$('riskList');
  list.replaceChildren();
  for(const item of cases){
    const button=element('button');
    button.value=item.id;
    button.append(element('b',item.id),element('span',item.priority,'status '+priorityStyle[item.priority]),
      element('small',item.score===null?'Unscored':item.score.toFixed(4)));
    button.addEventListener('click',()=>inspectCase(data,item));
    list.append(button);
  }
  $('baselineSize').textContent=model.baseline_size.toLocaleString('en-IN');
  $('trainingSeed').textContent='Seed '+model.seed;
  $('falseAlerts').textContent=ev.false_alerts+' / '+ev.normal;
  $('missed').textContent=ev.missed_injected+' / '+ev.injected;
  $('modelMethod').textContent=model.name+' · sklearn '+model.sklearn_version+'. '+model.direction+' '+ev.method;
  $('triageScope').textContent=data.provenance+' '+data.limitations;
  inspectCase(data,cases.find(item=>item.id===focus)??cases[0]);
  const alerts=cases.filter(c=>c.flagged).length;
  $('triageStatus').textContent=(repair?'Simulated repair':'Original replay')+' · '+cases.length+
    ' cases · '+cases.filter(c=>c.post_revocation_allowed).length+' allowed · '+
    alerts+' model alert'+(alerts===1?'':'s')+' · '+cases.filter(c=>c.score===null).length+' unscored';
  $('triageResults').inert=false;
  $('triageResults').hidden=false;
}

function clearTriage(refreshing=false){
  triagePending=false;
  triageRun++;
  selectedEvidence=null;
  attachEvidence(false);
  $('includeTriage').disabled=true;
  $('attachLabel').textContent='Optional synthetic appendix available after ML triage.';
  // Keep the previous layout while the request runs, without leaving stale controls usable.
  $('triageResults').inert=refreshing;
  if(!refreshing)$('triageResults').hidden=true;
}

async function loadTriage(repair,scenario=null){
  clearTriage(true);
  triagePending=true;
  const run=triageRun;
  repaired=repair;
  comparing=scenario!==null;
  $('triageStatus').textContent=hostedApi
    ? 'Scoring on the hosted backend… The first run after inactivity can take a minute.'
    : 'Scoring against the synthetic baseline…';
  $('scenarioNote').textContent='';
  try{
    const data=await postJson('/api/triage',{repair,scenario});
    if(run!==triageRun)return;
    triagePending=false;
    showTriage(data,replaySelection??(scenario?'scenario':'test-03'));
    replaySelection=null;
    if(scenario)$('scenarioNote').textContent='Scenario selected in the review queue below.';
  }catch{
    if(run!==triageRun)return;
    clearTriage();
    replaySelection=null;
    $('triageStatus').textContent='Triage unavailable. The server may be busy. Retry shortly. Your browser scorecard is unchanged.';
    $('scenarioNote').textContent='No new model result. Check the server and inputs.';
  }
}

// The replay link follows the selected withdrawal even during a model refresh.
$('inspectReplay').addEventListener('click',event=>{
  if(event.button||event.metaKey||event.ctrlKey||event.altKey||event.shiftKey)return;
  const selected=Array.from($('caseList').children).find(b=>b.getAttribute('aria-pressed')==='true');
  if(!selected)return;
  if(triagePending||$('triageResults').hidden){
    replaySelection=selected.value;
    if(!triagePending)loadTriage(repaired);
  }else{
    const target=Array.from($('riskList').children).find(b=>b.value===selected.value);
    if(target?.getAttribute('aria-pressed')!=='true')target?.click();
  }
});

$('includeTriage').addEventListener('change',()=>attachEvidence($('includeTriage').checked));
$('attachCase').addEventListener('change',()=>attachEvidence($('attachCase').checked));
$('reset').addEventListener('click',()=>attachEvidence(false));
$('sample').addEventListener('click',()=>attachEvidence(false));
if(apiEnabled){
  $('loadCases').disabled=$('scenarioFields').disabled=$('evaluate').disabled=false;
  $('loadCases').addEventListener('click',()=>loadTriage(repaired));
  $('scenarioForm').addEventListener('input',()=>{
    if(comparing){
      clearTriage();
      $('triageStatus').textContent='Scenario changed. Evaluate again or load the seed cases.';
    }
    $('scenarioNote').textContent='Edits stay in this tab until you evaluate.';
  });
  $('scenarioForm').addEventListener('submit',event=>{
    event.preventDefault();
    const scenario={fetch_outcome:n('fetch_outcome')};
    for(const key of scenarioFields){
      const input=$(key);
      if(!input.checkValidity())return;
      scenario[key]=input.value===''?null:Number(input.value);
    }
    const {ack_seconds:ack,notification_seconds:notification}=scenario;
    if(ack!==null&&notification!==null&&ack<notification){
      $('scenarioNote').textContent='Acknowledgement must be at or after notification.';
      return;
    }
    return loadTriage(repaired,scenario);
  });
  loadTriage(false);
}else{
  $('triageStatus').textContent='Offline mode · Open the local FastAPI dashboard to score synthetic cases. Browser calculations, CSV import and reports still work.';
}
