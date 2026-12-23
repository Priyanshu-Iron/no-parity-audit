'use strict';
const {test}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const vm=require('node:vm');
const read=file=>fs.readFileSync(path.join(__dirname,file),'utf8');

// Exercise the scripts linked by index.html in order, with in-memory controls and downloads.
function loadApp(fetch){
  const html=read('index.html');
  const ui={};
  function control(){
    return {value:'',style:{},validity:{},children:[],selectedOptions:[{textContent:''}],
      scrollIntoView(){},checkValidity(){return true;},click(){},
      setAttribute(key,value){this[key]=value;},
      append(...nodes){this.children.push(...nodes);},
      replaceChildren(...nodes){this.children=nodes;},
      addEventListener(name,handler){
        const previous=this[name];
        this[name]=(...args)=>{previous?.(...args);return handler(...args);};
      }};
  }
  for(const [,id] of html.matchAll(/\bid="([^"]+)"/g)){
    assert.ok(!ui[id],'duplicate ID '+id);
    ui[id]=control();
  }
  ui.replaySla.value='60';
  let blob;
  const context=vm.createContext({
    document:{getElementById:id=>ui[id],createElement:control},
    location:fetch?{protocol:'http:',hostname:'127.0.0.1'}:{protocol:'file:'},
    fetch,AbortController,clearTimeout,
    Blob,URL:{createObjectURL(data){blob=data;return 'blob:test';}},setTimeout(){}
  });
  context.window=context;
  for(const [,src] of html.matchAll(/<script defer src="([^"]+)"/g)){
    vm.runInContext(read(src),context,{filename:src});
  }
  return {
    ui,
    edit(id,value){ui[id].value=value;ui[id].input();},
    upload(text){return ui.csv.change({target:{files:[{size:text.length,text:async()=>text}]}});},
    async report(){
      assert.equal(ui.export.disabled,false);
      ui.export.click();
      return JSON.parse(await blob.text());
    }
  };
}

test('sample, independent disclosure, validation, JSON and reset through index.html',async()=>{
  const {ui,edit,report}=loadApp();
  assert.match(ui.summary.textContent,/0 of 4/);
  ui.sample.click();
  assert.match(ui.summary.textContent,/4 of 4/);
  assert.deepEqual([ui.revVal,ui.effortVal,ui.speedVal,ui.accessVal].map(el=>el.textContent),
    ['65%','1.67×','93%','60%']);
  ui.baseline.click();
  assert.equal(ui.yesMoney.textContent,'₹30.28–₹37.86');
  const sample=await report();
  assert.equal(sample.retentionDisclosure.state,'unexplained');
  assert.deepEqual(sample.results.revocation,require('./audit').parseLog(read('sample-events.csv'),60).revocation);
  edit('blocked','5');
  assert.equal(ui.export.disabled,true);
  assert.equal(ui.print.disabled,true);
  edit('allowed','0');
  for(const [answer,state] of [['','unknown'],['no','unexplained'],['yes','explained']]){
    edit('retention',answer);
    const data=await report();
    assert.equal(data.results.revocation.state,'pass');
    assert.equal(data.retentionDisclosure.state,state);
    assert.equal(Object.keys(data.results).length,4);
    assert.match(data.disclaimer,/does not prove deletion/);
  }
  edit('blocked','0');
  assert.equal((await report()).results.revocation.unknown,5);
  assert.equal(ui.accessVal.textContent,'0%');
  ui.reset.click();
  assert.equal(ui.retention.value,'');
  assert.equal(ui.unknown.textContent,'—');
  assert.equal(ui.export.disabled,true);
});

test('contradictory timing or unpaired journeys block export and print until corrected',async()=>{
  const {ui,edit,report}=loadApp();
  ui.sample.click();
  const blocked=()=>{
    assert.equal(ui.export.disabled,true);
    assert.equal(ui.print.disabled,true);
  };
  edit('ontime','100');
  edit('p50','120');
  edit('p95','180');
  assert.equal(ui.speedStatus.textContent,'Check inputs');
  blocked();
  edit('p50','');
  blocked();
  edit('p95','60');
  assert.equal((await report()).results.speed.p50,null);
  edit('withdrawN','19');
  assert.equal(ui.effortStatus.textContent,'Check inputs');
  blocked();
  edit('withdrawN','20');
  assert.equal((await report()).results.effort.value,5/3);
  assert.equal(ui.print.disabled,false);
});

test('both CSV fixtures, SLA changes and rejected imports through index.html',async()=>{
  const {ui,edit,upload,report}=loadApp();
  edit('retention','yes');
  await upload(read('sample-events.csv'));
  const first=await report();
  assert.equal(first.results.speed.state,'none');
  assert.equal(first.results.revocation.value,60);
  assert.equal(first.retentionDisclosure.state,'unknown');
  assert.doesNotMatch(JSON.stringify(first),/test-01|withdrawn_at|latencies/);
  edit('sla','60');
  assert.equal(ui.speedVal.textContent,'60%');
  assert.equal((await report()).results.speed.p50,40);
  edit('sla','0');
  assert.equal(ui.export.disabled,true);
  edit('sla','75');
  assert.equal(ui.speedVal.textContent,'80%');
  edit('sla','60');
  await upload(read('sample-acknowledgements.csv'));
  assert.equal(ui.speedVal.textContent,'70%');
  assert.deepEqual((await report()).results.revocation,first.results.revocation);
  await upload('request_id,ack_seconds\nx,0\nx,1');
  assert.match(ui.csvNote.textContent,/Duplicate/);
  assert.equal(ui.speedVal.textContent,'70%');
  edit('ontime','1');
  edit('sla','10');
  assert.equal(ui.speedVal.textContent,'10%');
});

test('offline scorecard has no triage appendix',async()=>{
  const {ui,report}=loadApp();
  assert.match(ui.triageStatus.textContent,/Offline/);
  ui.sample.click();
  assert.equal((await report()).syntheticTriage,undefined);
});

const python=path.join(__dirname,'.venv','bin','python');
test('actual local responses drive triage, repair and opt-in evidence', {
  skip:fs.existsSync(python)?false:'Requires project .venv'
},async()=>{
  // Exercise the contract with real ASGI responses, without a browser or listening socket.
  const responses=JSON.parse(require('node:child_process').execFileSync(python,['-c',`
import json
from fastapi.testclient import TestClient
from no_parity.api import app
with TestClient(app) as c:
    print(json.dumps([
        c.post('/api/replay', json={}).json(),
        c.post('/api/triage', json={}).json(),
        c.post('/api/replay', json={'repair': True}).json(),
        c.post('/api/triage', json={'repair': True}).json(),
        c.post('/api/triage', json={'repair': True, 'scenario': {
            'fetch_outcome': 'allowed', 'retries': 0}}).json()
    ]))
`],{cwd:__dirname,encoding:'utf8'}));
  const requests=[];
  const {ui,report}=loadApp(async(url,options)=>{
    requests.push([url,JSON.parse(options.body),options.mode,options.credentials]);
    if(!responses.length)throw Error('offline');
    const data=responses.shift();
    return {ok:true,json:async()=>data};
  });
  const settle=()=>new Promise(resolve=>setImmediate(resolve));
  await settle();
  ui.sample.click();
  assert.equal(ui.inspectTitle.textContent,'test-03');
  assert.match(ui.fetchEvidence.textContent,/rule flag/);
  assert.match(ui.scoreEvidence.textContent,/no alert/);
  assert.equal(ui.riskList.children.length,5);
  assert.equal(ui.comparisonRows.children.length,4);
  assert.equal((await report()).syntheticTriage,undefined);
  ui.attachCase.checked=true;
  ui.attachCase.change();
  const appendix=(await report()).syntheticTriage;
  assert.equal(appendix.case.id,'test-03');
  assert.equal(appendix.model.evaluation.normal,300);
  assert.equal(ui.reportCase.hidden,false);
  ui.riskList.children[2].click();
  assert.match(ui.scoreEvidence.textContent,/Unscored/);
  assert.equal(ui.reportCase.hidden,true);
  assert.equal((await report()).syntheticTriage,undefined);

  await ui.repair.click();
  await settle();
  assert.match(ui.fetchSource.textContent,/retest/);
  assert.equal(ui.riskList.children[0].value,'test-02');
  assert.equal(ui.fetchEvidence.textContent,'Blocked');
  assert.equal(ui.accessVal.textContent,'60%');
  ui.ack_seconds.value='2';
  ui.notification_seconds.value='3';
  await ui.scenarioForm.submit({preventDefault(){}});
  assert.match(ui.scenarioNote.textContent,/after notification/);
  assert.equal(requests.length,4);
  ui.ack_seconds.value=ui.notification_seconds.value='';
  ui.retries.value='0';
  ui.fetch_outcome.value='allowed';
  await ui.scenarioForm.submit({preventDefault(){}});
  assert.deepEqual(requests[4],['/api/triage',{repair:true,scenario:{
    ack_seconds:null,notification_seconds:null,retries:0,grant_steps:null,withdrawal_steps:null,
    fetch_outcome:'allowed'}},'same-origin','omit']);
  assert.equal(ui.inspectTitle.textContent,'scenario');
  assert.match(ui.scoreEvidence.textContent,/Unscored/);
  assert.match(ui.fetchEvidence.textContent,/rule flag/);
  ui.includeTriage.checked=true;
  ui.includeTriage.change();
  assert.equal((await report()).syntheticTriage.case.inputs.retries,0);
  ui.scenarioForm.input();
  assert.equal((await report()).syntheticTriage,undefined);
  assert.equal(ui.triageResults.hidden,true);
  await ui.loadCases.click();
  assert.match(ui.triageStatus.textContent,/unavailable/);
  assert.equal((await report()).results.revocation.value,60);
  assert.deepEqual(requests.map(x=>x[0]),['/api/replay','/api/triage','/api/replay',
    '/api/triage','/api/triage','/api/triage']);
});
