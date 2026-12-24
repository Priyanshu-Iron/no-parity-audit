'use strict';

// The calculator, CSV parser and exports never depend on these requests.
async function postJson(path, data){
  if(!apiEnabled)throw Error('Offline');
  const controller=new AbortController();
  // Hosted requests may wake a sleeping instance. Triage loads ML libraries on first use.
  const timeoutMs=hostedApi?90000:path==='/api/triage'?30000:5000;
  const timeout=setTimeout(()=>controller.abort(),timeoutMs);
  try{
    const response=await fetch(path,{
      method:'POST',mode:'same-origin',redirect:'error',credentials:'omit',cache:'no-store',
      headers:{'Content-Type':'application/json'},body:JSON.stringify(data),signal:controller.signal
    });
    if(!response.ok)throw Error('API error');
    return await response.json();
  }finally{
    clearTimeout(timeout);
  }
}

function matchesResult(actual,expected){
  return actual && Object.keys(actual).length===Object.keys(expected).length &&
    Object.entries(expected).every(([key,value])=>actual[key]===value);
}

$('verify').addEventListener('click',async()=>{
  const audit=lastAudit;
  const inputs={};
  for(const key of ['total','dependent','grant','withdraw','grantN','withdrawN','sla',...speedFields,...accessFields]){
    inputs[key]=audit.inputs[key]===''?null:Number(audit.inputs[key]);
  }
  inputs.blockers=audit.inputs.blockers;
  inputs.retention=audit.inputs.retention||null;
  $('verify').disabled=true;
  $('verifyNote').textContent='Checking with Python…';
  try{
    const data=await postJson('/api/audit',inputs);
    if(audit!==lastAudit)return;
    const different=Object.keys(audit.results).filter(key=>!matchesResult(data.results[key],audit.results[key]));
    if(!matchesResult(data.retentionDisclosure,audit.retentionDisclosure))different.push('retention disclosure');
    $('verifyNote').textContent=different.length
      ? 'Results differ for '+different.join(', ')+'. Browser results retained.'
      : 'Python and browser results agree on all four checks and retention disclosure.';
  }catch{
    if(audit===lastAudit)$('verifyNote').textContent='Python check failed. Using browser results. Check inputs and the server, then retry.';
  }finally{
    if(audit===lastAudit)$('verify').disabled=false;
  }
});

const outcomeNotes={
  allowed:'Access continued after revocation. An acknowledgement alone cannot confirm a block.',
  blocked:'The simulated fetch was denied because this consent was revoked.',
  unknown:'The test has no conclusive result. It stays in the sample without credit for a block.'
};

function showJourney(j, sla){
  for(const button of $('caseList').children){
    button.setAttribute('aria-pressed',String(button.value===j.request_id));
  }
  $('caseTitle').textContent=j.request_id+' · '+j.requested_at.slice(0,10)+' UTC';
  const seconds=j.acknowledged_at
    ? (Date.parse(j.acknowledged_at)-Date.parse(j.requested_at))/1000 : null;
  const ack=seconds===null?'Business acknowledgement'
    : 'Business acknowledged · '+seconds+'s · '+(seconds<=sla?'within SLA':'late');
  $('timeline').replaceChildren();
  for(const [label,stamp] of [
    ['Withdrawal requested',j.requested_at],
    ['Revocation confirmed',j.revoked_at],
    ['Business notified',j.notified_at],
    [ack,j.acknowledged_at],
    ['Later fetch · '+j.fetch_outcome,j.fetch_at]
  ]){
    const row=document.createElement('li');
    const time=document.createElement('span');
    time.textContent=stamp?stamp.slice(11,19):'Missing';
    row.append(time,label);
    $('timeline').append(row);
  }
  $('caseNote').textContent=outcomeNotes[j.fetch_outcome];
}

function showReplay(data){
  const {journeys,revocation,speed}=data;
  const count=journeys.length;
  $('replaySpeed').textContent=data.ontime+' / '+count+' · '+rounded(speed.value,2)+'%';
  $('replayTiming').textContent=data.acked+' acknowledged · '+(count-data.acked)+' missing · SLA '+data.sla+'s';
  $('replayAccess').textContent=revocation.blocked+' / '+count+' · '+rounded(revocation.value,2)+'%';
  $('replayCounts').textContent=revocation.blocked+' blocked · '+revocation.allowed+' allowed · '+revocation.unknown+' unknown';
  $('caseList').replaceChildren();
  for(const journey of journeys){
    const button=document.createElement('button');
    button.value=journey.request_id;
    button.append(journey.request_id);
    const outcome=document.createElement('span');
    outcome.textContent=journey.fetch_outcome;
    outcome.className='status '+({allowed:'fail',blocked:'pass',unknown:'none'})[journey.fetch_outcome];
    button.append(outcome);
    button.addEventListener('click',()=>showJourney(journey,data.sla));
    $('caseList').append(button);
  }
  showJourney(journeys.find(j=>j.request_id==='test-03')||journeys[0],data.sla);
  $('replayNotice').textContent='“'+data.retentionNotice+'”';
  $('noticeAssessment').textContent=data.retentionDisclosure.note;
  $('replayStatus').textContent=data.repair
    ? 'Simulated repair · test-03 now blocks a new fetch one minute later. Acknowledgements are unchanged.'
    : 'Original replay · test-03 acknowledged withdrawal, then allowed a fetch.';
  $('replayData').hidden=false;
}

async function runReplay(repair,initial=false){
  const sla=Number($('replaySla').value);
  if(!Number.isFinite(sla)||sla<=0){
    $('replayData').hidden=true;
    $('replayStatus').textContent='Enter a positive SLA in seconds.';
    return;
  }
  $('replayStatus').textContent='Running the synthetic replay on FastAPI…';
  $('runReplay').disabled=$('repair').disabled=$('replaySla').disabled=true;
  try{
    showReplay(await postJson('/api/replay',{sla,repair}));
    if(!initial)loadTriage(repair);
  }catch{
    $('replayData').hidden=true;
    $('replayStatus').textContent='Replay unavailable. Check the server and retry. The browser calculator and CSV import still work.';
  }finally{
    $('runReplay').disabled=$('repair').disabled=$('replaySla').disabled=false;
  }
}

if(apiEnabled){
  $('runReplay').addEventListener('click',()=>runReplay(false));
  $('repair').addEventListener('click',()=>runReplay(true));
  runReplay(false,true);
}else{
  $('replaySla').disabled=true;
  $('replayStatus').textContent='Offline mode · Open the local FastAPI dashboard for replay, or import sample-events.csv in Audit.';
}
