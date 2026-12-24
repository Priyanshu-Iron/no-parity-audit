'use strict';
const {test}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const vm=require('node:vm');
const {webcrypto,createHash}=require('node:crypto');
const read=file=>fs.readFileSync(path.join(__dirname,file),'utf8');

// Exercise the scripts linked by index.html in order, with in-memory controls and downloads.
function loadApp(fetch,crypto,location,asset=read){
  const html=asset('index.html');
  const ui={},links=[],views=[],panels=[],events={};
  let focused,prints=0;
  function control(){
    return {textContent:'',value:'',files:[],style:{setProperty(k,v){this[k]=v;}},validity:{},children:[],selectedOptions:[{textContent:''}],
      scrollIntoView(){this.scrolled=true;},focus(){focused=this;},
      getBoundingClientRect(){return {top:this.top??200};},
      getAttribute(key){return this[key];},removeAttribute(key){delete this[key];},
      checkValidity(){return true;},click(){},
      setAttribute(key,value){this[key]=value;},
      append(...nodes){this.children.push(...nodes);},
      replaceChildren(...nodes){this.children=nodes;},
      addEventListener(name,handler){
        const previous=this[name];
        this[name]=(...args)=>{previous?.(...args);return handler(...args);};
      }};
  }
  // Track the actual routes and their ancestors, without a browser dependency.
  const stack=[];
  for(const [token,end,tag,attrs] of html.matchAll(/<(\/?)([a-z0-9]+)\b([^>]*)>/gi)){
    if(end){
      assert.equal(stack.pop().tag,tag,'unbalanced '+token);
      continue;
    }
    const node=control();
    node.tag=tag;
    node.parentElement=stack.at(-1);
    node.id=attrs.match(/\bid="([^"]+)"/)?.[1];
    node.classes=attrs.match(/class="([^"]+)"/)?.[1].split(' ')??[];
    node.hidden=/(?:^|\s)hidden(?:\s|$)/.test(attrs);
    node.disabled=/(?:^|\s)disabled(?:\s|$)/.test(attrs);
    node.matches=selector=>selector.split(', ').some(part=>part.startsWith('.')
      ?node.classes.includes(part.slice(1)):node.tag===part);
    node.closest=selector=>{
      if(selector==='.nav nav')return node.closest('nav')?.parentElement.matches('.nav');
      return node.matches(selector)?node:node.parentElement?.closest(selector);
    };
    if(node.id){
      assert.ok(!ui[node.id],'duplicate ID '+node.id);
      ui[node.id]=node;
    }
    if(node.matches('.section'))views.push(node);
    if(node.matches('.metric, .utility'))panels.push(node);
    if(tag==='summary')node.parentElement.querySelector=()=>node;
    if(tag==='a'&&attrs.includes('href="#')){
      node.hash=attrs.match(/href="(#[^"]+)"/)[1];
      links.push(node);
    }
    if(!/^(meta|link|input|br)$/.test(tag)&&!attrs.endsWith('/'))stack.push(node);
  }
  assert.equal(stack.length,0);
  const collections={'main > .section':views,'.auditgrid > section, .auditgrid > article':panels,'a[href^="#"]':links};
  for(const link of links)assert.ok(ui[link.hash.slice(1)],'missing target '+link.hash);
  ui.replaySla.value='60';
  let blob,filename;
  const offlineRequests=[];
  const context=vm.createContext({
    print(){prints++;},scrollTo(){},innerHeight:800,
    addEventListener(name,fn){events[name]=fn;},
    history:{pushState(state,title,hash){context.location.hash=hash;}},
    document:{querySelectorAll:selector=>collections[selector],getElementById:id=>ui[id],createElement(tag){
      const node=control();
      if(tag==='a')node.click=()=>{filename=node.download;};
      return node;
    }},
    location:location??(fetch?{protocol:'http:',hostname:'127.0.0.1'}:{protocol:'file:'}),
    fetch:fetch??((...args)=>offlineRequests.push(args)),crypto,AbortController,clearTimeout,
    Blob,URL:{createObjectURL(data){blob=data;return 'blob:test';}},setTimeout(){}
  });
  context.window=context;
  for(const [,src] of html.matchAll(/<script defer src="([^"]+)"/g)){
    vm.runInContext(asset(src),context,{filename:src});
  }
  return {
    ui,offlineRequests,links,views,panels,
    get focused(){return focused;},get prints(){return prints;},
    navigate(hash){context.location.hash=hash;events.hashchange();},
    follow(id){return links.find(a=>a.hash==='#'+id).click({preventDefault(){}});},
    download:()=>({blob,filename}),
    select(id,file){ui[id].files=[file];return ui[id].change();},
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
  const html=read('index.html');
  assert.match(html,/Is saying no as easy as saying yes\?/);
  assert.match(html,/Does withdrawal stop future access\?/);
  assert.equal(html.match(/Try sample audit/g)?.length,1);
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
const emptyObjectReceipt={
  format:'no-parity-audit-receipt',version:1,algorithm:'SHA-256',byteLength:2,
  digest:'44136fa355b3678a1146ad16f7e8649e94fb4fc21fe77e8310c060f61caaff8a'
};
const jsonBlob=data=>new Blob([JSON.stringify(data)]);

test('receipt covers the original UTF-8 download including its timestamp, even after edits',async()=>{
  const {ui,edit,download,offlineRequests}=loadApp(undefined,webcrypto);
  assert.equal(ui.downloadReceipt.disabled,true);
  ui.sample.click();
  edit('entity','नमस्ते');
  await ui.export.click();
  const report=download().blob;
  const bytes=Buffer.from(await report.arrayBuffer());
  assert.ok(JSON.parse(bytes).generatedAt);
  assert.ok(bytes.length>bytes.toString().length);
  edit('entity','Changed');
  assert.equal(ui.downloadReceipt.disabled,false);
  ui.downloadReceipt.click();
  assert.equal(download().filename,'no-parity-receipt.json');
  const receipt=download().blob;
  assert.deepEqual(JSON.parse(await receipt.text()),{
    format:'no-parity-audit-receipt',version:1,algorithm:'SHA-256',
    byteLength:bytes.length,digest:createHash('sha256').update(bytes).digest('hex')
  });
  ui.reset.click();
  assert.equal(ui.downloadReceipt.disabled,true);
  const fresh=loadApp(undefined,webcrypto);
  await fresh.select('receiptFile',receipt);
  await fresh.select('reportFile',report);
  assert.match(fresh.ui.receiptResult.textContent,/^Match/);
  assert.equal(offlineRequests.length+fresh.offlineRequests.length,0);
});

test('local verification checks known SHA-256, same-size tampering and exact length',async()=>{
  const {ui,select}=loadApp(undefined,webcrypto);
  const result=ui.receiptResult;
  await select('reportFile',jsonBlob({}));
  await select('receiptFile',jsonBlob(emptyObjectReceipt));
  assert.match(result.textContent,/^Match/);
  await select('reportFile',jsonBlob([]));
  assert.match(result.textContent,/^Mismatch.*digest/);
  await select('reportFile',new Blob(['{}\n']));
  assert.match(result.textContent,/^Mismatch.*length/);
  await select('reportFile',jsonBlob({}));
  await select('receiptFile',jsonBlob({...emptyObjectReceipt,byteLength:3}));
  assert.match(result.textContent,/^Mismatch.*length/);
});

test('invalid receipts, large files and read failures never leave a match',async()=>{
  const {ui,select}=loadApp(undefined,webcrypto);
  await select('reportFile',jsonBlob({}));
  for(const patch of [{version:2},{format:'other'},{algorithm:'SHA-1'},{digest:'x'.repeat(64)},
    {digest:[emptyObjectReceipt.digest]},{byteLength:'2'},{byteLength:1.5},{entity:'private'}]){
    await select('receiptFile',jsonBlob({...emptyObjectReceipt,...patch}));
    assert.match(ui.receiptResult.textContent,/receipt/i);
    assert.doesNotMatch(ui.receiptResult.textContent,/private|match/i);
  }
  await select('receiptFile',new Blob(['{']));
  assert.match(ui.receiptResult.textContent,/valid JSON/);
  await select('receiptFile',{size:4097});
  assert.match(ui.receiptResult.textContent,/4 KiB/);
  await select('receiptFile',jsonBlob(emptyObjectReceipt));
  await select('reportFile',{size:5*1024*1024+1});
  assert.match(ui.receiptResult.textContent,/5 MiB/);
  await select('reportFile',{size:2,arrayBuffer:async()=>{throw Error('private');}});
  assert.match(ui.receiptResult.textContent,/Could not read/);
});

test('unavailable or failing Web Crypto preserves ordinary JSON export',async()=>{
  for(const crypto of [undefined,{subtle:{digest:async()=>{throw Error();}}}]){
    const {ui,download}=loadApp(undefined,crypto);
    ui.sample.click();
    await ui.export.click();
    assert.equal(download().filename,'no-parity-audit.json');
    assert.ok(JSON.parse(await download().blob.text()).results);
    assert.equal(ui.downloadReceipt.disabled,true);
    assert.match(ui.receiptNote.textContent,/JSON export still works/);
    if(!crypto)assert.ok(ui.reportFile.disabled&&ui.receiptFile.disabled);
  }
});

test('slower hashes cannot replace a newer receipt or verification result',async()=>{
  let release;
  const delay=new Promise(resolve=>{release=resolve;});
  let first=true;
  const {ui,edit,download,select}=loadApp(undefined,{subtle:{async digest(...args){
    if(first){first=false;await delay;}
    return webcrypto.subtle.digest(...args);
  }}});
  ui.sample.click();
  const pending=ui.export.click();
  edit('entity','Second');
  await ui.export.click();
  const report=download().blob;
  await select('reportFile',jsonBlob({}));
  const checking=select('receiptFile',{size:200,text:async()=>{
    await delay;
    return JSON.stringify(emptyObjectReceipt);
  }});
  await select('receiptFile',jsonBlob({}));
  release();
  await Promise.all([pending,checking]);
  assert.match(ui.receiptResult.textContent,/Invalid receipt/);
  ui.downloadReceipt.click();
  await select('reportFile',report);
  await select('receiptFile',download().blob);
  assert.match(ui.receiptResult.textContent,/^Match/);
});

test('standard-library CLI verifies dashboard receipts and distinguishes errors from mismatches',{
  skip:fs.existsSync(python)?false:'Requires project .venv'
},async t=>{
  const {ui,download}=loadApp(undefined,webcrypto);
  ui.sample.click();
  await ui.export.click();
  const dir=fs.mkdtempSync(path.join(__dirname,'.receipt-test-'));
  const report=path.join(dir,'audit.json'), receipt=path.join(dir,'receipt.json');
  t.after(()=>{
    for(const file of [report,receipt])if(fs.existsSync(file))fs.unlinkSync(file);
    fs.rmdirSync(dir);
  });
  const check=()=>require('node:child_process').spawnSync(python,
    ['-B','-m','no_parity.verify',report,receipt],{cwd:__dirname}).status;
  const original=await download().blob.text();
  fs.writeFileSync(report,original);
  ui.downloadReceipt.click();
  fs.writeFileSync(receipt,await download().blob.text());
  assert.equal(check(),0);
  fs.writeFileSync(report,original.replace('Illustrative','illustrative'));
  assert.equal(check(),1);
  fs.writeFileSync(report,original+'\n');
  assert.equal(check(),1);
  fs.writeFileSync(receipt,JSON.stringify({...emptyObjectReceipt,algorithm:'other'}));
  assert.equal(check(),2);
});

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
  const {ui,report,follow}=loadApp(async(url,options)=>{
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
  follow('exportTools');
  ui.print.click();
  assert.match(ui.reportCase.children[0].textContent,/test-03/);
  follow('replay');
  ui.caseList.children[2].click();
  ui.inspectReplay.click({preventDefault(){}});
  assert.equal(ui.triage.hidden,false);
  assert.equal(ui.reportCase.hidden,false);
  ui.riskList.children[2].click();
  assert.match(ui.scoreEvidence.textContent,/Unscored/);
  assert.equal(ui.reportCase.hidden,true);
  assert.deepEqual(ui.reportCase.children,[]);
  assert.equal((await report()).syntheticTriage,undefined);

  follow('replay');
  ui.caseList.children[1].click();
  ui.inspectReplay.click({preventDefault(){}});
  assert.equal(ui.inspectTitle.textContent,'test-02');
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

test('remote HTTP keeps the calculator offline and HTTPS loopback remains local',async()=>{
  const remote=loadApp(undefined,webcrypto,{protocol:'http:',hostname:'demo.example'});
  remote.ui.sample.click();
  assert.equal(remote.ui.verify.disabled,true);
  assert.equal(remote.ui.modeBadge.textContent,'BROWSER ONLY');
  assert.equal(remote.offlineRequests.length,0);
  assert.equal((await remote.report()).results.revocation.value,60);
  for(const hostname of ['localhost','127.0.0.1','[::1]']){
    const {ui}=loadApp(async()=>({ok:false}),webcrypto,{protocol:'https:',hostname});
    assert.equal(ui.modeBadge.textContent,'LOCAL ONLY');
    assert.equal(ui.hostedNotice.hidden,true);
    assert.match(ui.verifyNote.textContent,/local check/);
  }
});

test('hosted HTTPS dashboard sends only demo inputs and keeps files in-browser',{
  skip:fs.existsSync(python)?false:'Requires project .venv'
},async()=>{
  // Use the served entry page, scripts and JSON endpoints with a simulated HTTPS origin.
  const call=(request=null)=>JSON.parse(require('node:child_process').execFileSync(python,['-B','-c',`
import json, sys
from fastapi.testclient import TestClient
from no_parity.api import app, ASSETS
request = json.load(sys.stdin)
with TestClient(app, base_url="https://demo.example") as c:
    if request is None:
        result = {name: c.get("/" if name == "index.html" else "/" + name).text for name in ASSETS}
    else:
        response = c.post(request["url"], content=request["body"], headers=request["headers"])
        response.raise_for_status()
        result = response.json()
    print(json.dumps(result))
`],{cwd:__dirname,encoding:'utf8',input:JSON.stringify(request)}));
  const assets=call();
  assert.match(assets['index.html'],/Public HTTPS demo · Synthetic, non-sensitive data only/);
  assert.doesNotMatch(assets['index.html'],/LOCAL ONLY|Local ML|local FastAPI/i);
  const requests=[];
  const fetch=async(url,options)=>{
    requests.push([url,JSON.parse(options.body),options.mode,options.credentials,options.redirect]);
    const data=call({url,body:options.body,headers:options.headers});
    return {ok:true,json:async()=>data};
  };
  const {ui,edit,select,download,upload}=loadApp(fetch,webcrypto,
    {protocol:'https:',hostname:'demo.example'},name=>assets[name]);
  await new Promise(resolve=>setImmediate(resolve));
  assert.equal(ui.modeBadge.textContent,'PUBLIC HTTPS');
  assert.equal(ui.hostedNotice.hidden,false);
  assert.match(assets['index.html'],/<summary>Public HTTPS demo · Synthetic, non-sensitive data only<\/summary>/);
  assert.match(ui.verifyNote.textContent,/hosted backend/);
  assert.equal(ui.scenarioTarget.textContent,'the hosted backend');
  assert.equal(ui.caseList.children.length,5);
  assert.equal(ui.riskList.children.length,5);
  ui.sample.click();
  edit('entity','demo-entity');
  edit('evidence','demo-reference');
  edit('period','demo-period');
  await upload(assets['sample-events.csv']);
  await ui.export.click();
  const report=download().blob;
  ui.downloadReceipt.click();
  await select('receiptFile',download().blob);
  await select('reportFile',report);
  assert.match(ui.receiptResult.textContent,/^Match/);
  assert.equal(requests.length,2);
  await ui.verify.click();
  assert.match(ui.verifyNote.textContent,/results agree/);
  ui.retries.value='2';
  ui.fetch_outcome.value='allowed';
  await ui.scenarioForm.submit({preventDefault(){}});
  assert.equal(ui.inspectTitle.textContent,'scenario');
  assert.deepEqual(requests.map(r=>r.slice(0,2)),[
    ['/api/replay',{sla:60,repair:false}],
    ['/api/triage',{repair:false,scenario:null}],
    ['/api/audit',{total:100000,dependent:65000,grant:3,withdraw:5,grantN:20,withdrawN:20,
      sla:60,requests:5,ontime:3,acked:4,p50:40,p95:75,withdrawals:5,blocked:3,allowed:1,
      blockers:false,retention:null}],
    ['/api/triage',{repair:false,scenario:{ack_seconds:null,notification_seconds:null,
      retries:2,grant_steps:null,withdrawal_steps:null,fetch_outcome:'allowed'}}]
  ]);
  for(const request of requests)assert.deepEqual(request.slice(2),['same-origin','omit','error']);
});

test('tabs, deep links and history keep one view active and retain edits without requests',()=>{
  const {views,panels,ui,links,follow,navigate,edit,offlineRequests}=loadApp();
  const active=(id,panel='revenue')=>{
    assert.deepEqual(views.filter(v=>!v.hidden).map(v=>v.id),[id]);
    assert.deepEqual(panels.filter(p=>!p.hidden).map(p=>p.id),[panel]);
    assert.deepEqual(links.filter(a=>a['aria-current']==='page').map(a=>a.hash),['#'+id]);
    assert.deepEqual(links.filter(a=>a['aria-current']==='location').map(a=>a.hash),
      id==='audit'?['#'+panel]:[]);
  };
  active('audit');
  ui.sample.click();
  follow('effort');
  active('audit','effort');
  edit('withdraw','6');
  for(const view of views){
    follow(view.id);
    active(view.id);
  }
  navigate('#effort');
  active('audit','effort');
  assert.equal(ui.withdraw.value,'6');
  assert.equal(ui.effortBrief.textContent,'2×');
  navigate('#scenario');
  active('triage');
  assert.equal(ui.scenario.open,true);
  navigate('#missing');
  active('audit');
  assert.equal(offlineRequests.length,0);
});

test('audit tools focus the destination and avoid unnecessary scrolling or printing side effects',()=>{
  const app=loadApp(undefined,undefined,{protocol:'file:',hash:'#revocation'});
  const {ui,follow,links}=app;
  assert.equal(app.focused,ui.revocation);
  assert.equal(ui.revocation.scrolled,undefined);
  ui.sample.click();
  for(const id of ['context','receipt','import']){
    follow(id);
    assert.equal(app.focused,ui[id]);
    assert.equal(ui[id].hidden,false);
    assert.equal(ui[id].scrolled,undefined);
  }
  ui.sla.top=700;
  follow('sla');
  assert.equal(app.focused,ui.sla);
  assert.equal(ui.sla.scrolled,true);
  assert.equal(ui.speed.hidden,false);
  links.find(a=>a.hash==='#effort').click({ctrlKey:true,preventDefault:assert.fail});
  assert.equal(ui.speed.hidden,false);
  follow('exportTools');
  assert.equal(app.focused,ui.exportTools);
  assert.equal(ui.reportCase.hidden,true);
  ui.print.click();
  assert.equal(app.prints,1);
  assert.equal(ui.reportCase.hidden,true);
  assert.equal(ui.revenue.hidden,false);
  assert.equal(ui.effort.hidden,true);
  follow('top');
  assert.equal(app.focused,ui.top);
});
