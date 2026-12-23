'use strict';
const {test}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const vm=require('node:vm');
const read=file=>fs.readFileSync(path.join(__dirname,file),'utf8');

// Exercise the scripts linked by index.html in order, with in-memory controls and downloads.
function loadApp(){
  const html=read('index.html');
  const ui={};
  for(const [,id] of html.matchAll(/\bid="([^"]+)"/g)){
    assert.ok(!ui[id],'duplicate ID '+id);
    ui[id]={value:'',style:{},validity:{},scrollIntoView(){},
      addEventListener(name,handler){this[name]=handler;}};
  }
  let blob;
  const context=vm.createContext({
    document:{getElementById:id=>ui[id],createElement:()=>({click(){}})},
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
