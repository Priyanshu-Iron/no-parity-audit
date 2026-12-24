// Run with Node, playwright-core and Chrome. Pass the local FastAPI URL for server checks.
'use strict';
const assert = require('node:assert/strict');
const {pathToFileURL} = require('node:url');
const {chromium} = require('playwright-core');

async function check(browser, url, width, height) {
  const page = await browser.newPage({viewport:{width,height}});
  const errors = [];
  page.on('pageerror', error => errors.push(error.message));
  page.on('request', request => {
    if(new URL(request.url()).origin!==new URL(url).origin)errors.push('Unexpected external request');
  });
  await page.addInitScript(()=>{
    window.policyErrors=[];
    document.addEventListener('securitypolicyviolation',event=>window.policyErrors.push(event.violatedDirective));
  });
  await page.goto(url + '#audit');
  const visible = selector => page.locator(selector).isVisible();
  const top = async selector => (await page.locator(selector).boundingBox()).y;
  const checkWidth = async () => {
    assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth),
      'Horizontal overflow at ' + width + 'px on ' + page.url());
  };
  const navTop = await top('.nav nav');
  const cardsTop = await top('.overview');
  const editorTop = await top('.auditgrid');
  assert.ok(await top('#sample') < height - 40);
  await page.getByRole('button',{name:'Try sample audit'}).click();
  assert.equal(await page.textContent('#accessBrief'),'60%');
  assert.equal(await top('.overview'),cardsTop,'Summary moved on sample load at ' + width);
  assert.equal(await top('.auditgrid'),editorTop,'Cards resized on sample load at ' + width);
  await checkWidth();
  await page.click('a[href="#effort"]');
  await page.fill('#withdraw','6');
  for(const id of ['replay','triage','economics','methodology','audit']){
    await page.click('.nav nav a[href="#'+id+'"]');
    assert.equal(await visible('#'+id),true);
    assert.equal(await top('.nav nav'),navTop);
    await checkWidth();
  }
  assert.equal(await page.textContent('#effortBrief'),'2×');
  await page.goBack();
  await page.waitForSelector('#methodology');
  await page.goForward();
  await page.waitForSelector('#audit');
  if(url.startsWith('http')){
    await page.click('#verify');
    await page.getByText(/Python and browser results agree/).waitFor();
    await page.click('.nav nav a[href="#triage"]');
    const checkLine = async locator => {
      await locator.first().waitFor();
      const single = await locator.evaluateAll(nodes => nodes.every(node=>{
        const range=document.createRange();
        range.selectNodeContents(node);
        return range.getClientRects().length===1 && node.scrollWidth<=node.clientWidth;
      }));
      assert.ok(single,'Wrapped or clipped at '+width);
      await checkWidth();
    };
    await checkLine(page.locator('#riskList small').filter({hasText:'Unscored'}));
    await page.check('#attachCase');
    await page.click('.nav nav a[href="#replay"]');
    await checkLine(page.locator('#timeline span'));
  }
  await page.click('.nav nav a[href="#economics"]');
  await page.emulateMedia({media:'print'});
  for(const id of ['audit','revenue','effort','speed','revocation','retentionBrief','economics','methodology']){
    assert.ok(await visible('#'+id),'Missing printed '+id);
  }
  for(const id of ['sample','replay','triage','receipt','import','context']){
    assert.equal(await visible('#'+id),false,'Unexpected printed '+id);
  }
  assert.equal(await visible('#reportCase'),url.startsWith('http'));
  assert.ok((await page.pdf({format:'A4'})).length > 1000);
  await page.emulateMedia({media:'screen'});
  assert.ok(await visible('#economics'));
  assert.equal(await visible('#audit'),false);
  assert.deepEqual(await page.evaluate(()=>window.policyErrors),[]);
  assert.deepEqual(errors,[]);
  await page.close();
  console.log('Passed',width,height,url);
}

(async()=>{
  const browser = await chromium.launch({channel:'chrome',headless:true});
  try{
    for(const url of [pathToFileURL('index.html').href,...process.argv.slice(2)]){
      for(const [width,height] of [[320,640],[390,844],[768,1024],[1024,768],[1366,768]]){
        await check(browser,url,width,height);
      }
    }
  }finally{
    await browser.close();
  }
})().catch(error=>{console.error(error);process.exitCode=1;});
