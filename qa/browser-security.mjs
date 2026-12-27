import assert from 'node:assert/strict';
import {chromium} from './browser/node_modules/playwright-core/index.mjs';
import {createAppServer} from '../scripts/serve.mjs';

const server=createAppServer();
await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
const origin=`http://127.0.0.1:${server.address().port}`;
let browser;
try{
  browser=await chromium.launch({channel:'msedge',headless:true});
  const page=await browser.newPage();
  const externalRequests=[];
  const requests=[];
  let tamperDictionary=false;
  let tamperModule=false;
  let moduleTampered=false;
  page.on('request',request=>requests.push({url:request.url(),method:request.method(),body:request.postData()}));
  await page.route('**/*',async route=>{
    const url=new URL(route.request().url());
    if(url.origin!==origin){externalRequests.push(url.origin);return route.abort();}
    if(tamperDictionary&&url.pathname==='/data/english.json')return route.fulfill({contentType:'application/json',body:'{"words":{"malicious":100000000}}'});
    if(tamperModule&&url.pathname==='/app.js'){
      moduleTampered=true;
      return route.fulfill({contentType:'text/javascript',body:"document.documentElement.dataset.integrityAttack='ran';"});
    }
    return route.continue();
  });
  await page.goto(origin);
  await page.getByText('Ready when you are').waitFor();

  const marker='uniquesyntheticprivatetext';
  const writing=page.locator('#writing');
  await writing.fill(`This is ${marker}. `);
  assert.ok((await writing.inputValue()).includes(marker));
  assert.ok(requests.every(request=>request.method==='GET'&&!request.url.includes(marker)&&!request.body));
  const stored=await page.evaluate(()=>JSON.stringify({...localStorage}));
  assert.ok(!stored.includes(marker));

  // This checks the browser editor's isolation only. A Windows keyboard
  // still needs its separate signed integration test. Use synthetic text.
  await writing.fill('');
  await page.evaluate(()=>{
    const privateField=document.createElement('input');
    privateField.id='test-private';
    privateField.type='password';
    privateField.autocomplete='off';
    document.body.append(privateField);
  });
  const privateField=page.locator('#test-private');
  const toggle=page.locator('#auto-correct');
  const requestCount=requests.length;
  for(const enabled of [true,false,true]){
    await toggle.setChecked(enabled,{force:true});
    await privateField.fill('');
    await privateField.focus();
    const oldCount=await page.locator('#history li').count();
    await page.keyboard.type('thims aslo ');
    assert.equal(await privateField.inputValue(),'thims aslo ');
    assert.equal(await page.locator('#history li').count(),oldCount);
    assert.equal(await page.evaluate(()=>JSON.stringify({...localStorage})),stored);
    assert.equal(await toggle.isChecked(),enabled);
    await writing.fill('');
    await writing.focus();
    await page.keyboard.type('thims ');
    assert.equal(await writing.inputValue(),enabled?'this ':'thims ');
  }
  await page.evaluate(()=>document.getElementById('test-private').remove());
  assert.equal(requests.length,requestCount);
  assert.equal(await page.evaluate(()=>JSON.stringify({...localStorage})),stored);

  // Invalid backup content must not change profile data or insert markup.
  await page.locator('#open-words').click();
  const backup={version:1,keep:['<img src=x onerror=alert(1)>'],pairs:{}};
  await page.locator('#import-file').setInputFiles({name:'invalid.json',mimeType:'application/json',buffer:Buffer.from(JSON.stringify(backup))});
  await page.locator('#profile-message.error').waitFor();
  assert.equal(await page.locator('#words-dialog img[src="x"]').count(),0);
  assert.equal(await page.evaluate(()=>JSON.stringify({...localStorage})),stored);

  // The actual browser rejects executable DOM sinks, as well as invalid words.
  const trustedTypesBlocked=await page.evaluate(()=>{
    const element=document.createElement('div');
    try {element.innerHTML='<img src=x onerror=alert(1)>';return false;}
    catch(error){return error instanceof TypeError;}
  });
  assert.equal(trustedTypesBlocked,true);

  // The client must reject renamed files and malformed UTF-8 before parsing.
  for(const backup of [
    {name:'invalid.html',mimeType:'text/html',buffer:Buffer.from('{"version":1,"keep":["test"],"pairs":{}}')},
    {name:'invalid.json',mimeType:'application/json',buffer:Buffer.from([0xc3,0x28])}
  ]){
    await page.locator('#import-file').setInputFiles(backup);
    await page.locator('#profile-message.error').waitFor();
    assert.equal(await page.evaluate(()=>JSON.stringify({...localStorage})),stored);
  }

  // A combined import that exceeds the pattern limit must not write even a
  // separately valid personal word. The fixture uses synthetic entries only.
  await page.evaluate(()=>{
    const patterns={};
    for(let i=0;i<10000;i++){
      const key='x'+String.fromCharCode(97+Math.floor(i/676),97+Math.floor(i/26)%26,97+i%26);
      patterns[key]={to:'word',count:1};
    }
    localStorage.setItem('flowwrite.typing-patterns.v1',JSON.stringify(patterns));
  });
  await page.reload();
  await page.getByText('Ready when you are').waitFor();
  const fullStorage=await page.evaluate(()=>JSON.stringify({...localStorage}));
  await page.locator('#open-words').click();
  await page.locator('#import-file').setInputFiles({name:'too-many.json',mimeType:'application/json',
    buffer:Buffer.from(JSON.stringify({version:1,keep:['syntheticword'],pairs:{},typingPatterns:{extra:{to:'words',count:1}}}))});
  await page.locator('#profile-message.error').waitFor();
  assert.match(await page.locator('#profile-message').textContent(),/too many typing patterns/);
  assert.equal(await page.evaluate(()=>JSON.stringify({...localStorage})),fullStorage);

  // The actual browser policy must block cross-origin connections.
  const blocked=await page.evaluate(async()=>{
    const violation=new Promise(resolve=>{
      const timer=setTimeout(()=>resolve(false),1500);
      document.addEventListener('securitypolicyviolation',event=>{
        if(event.effectiveDirective==='connect-src'){clearTimeout(timer);resolve(true);}
      },{once:true});
    });
    try { await fetch('https://flowwrite-security.invalid/probe'); } catch {}
    return violation;
  });
  assert.equal(blocked,true);
  const sameOriginBlocked=await page.evaluate(async()=>{
    const violation=new Promise(resolve=>{
      const timer=setTimeout(()=>resolve(false),1500);
      document.addEventListener('securitypolicyviolation',event=>{
        if(event.effectiveDirective==='connect-src'){clearTimeout(timer);resolve(true);}
      },{once:true});
    });
    try { await fetch('/privacy-probe'); } catch {}
    return violation;
  });
  assert.equal(sameOriginBlocked,true);
  assert.ok(requests.every(request=>!request.url.includes('privacy-probe')));
  assert.deepEqual(externalRequests,[]);

  // Clickjacking protection must prevent another origin from framing Untied Type.
  const outside=await browser.newPage();
  const frameError=outside.waitForEvent('console',{predicate:message=>/frame-ancestors|X-Frame-Options/i.test(message.text()),timeout:10000});
  await outside.setContent(`<iframe src="${origin}"></iframe>`);
  await frameError;
  await outside.close();

  // A parked or restored browser document must not retain private draft text.
  await page.locator('#words-dialog [data-close]').click();
  await writing.fill('syntheticprivatebfcachemarker');
  await page.evaluate(()=>window.dispatchEvent(new PageTransitionEvent('pagehide',{persisted:true})));
  assert.equal(await writing.inputValue(),'');
  assert.equal(await page.locator('#history li').count(),0);
  assert.equal(await page.evaluate(()=>JSON.stringify({...localStorage})),fullStorage);

  tamperDictionary=true;
  await page.reload();
  await page.getByText('Basic corrections ready. Full dictionary unavailable.').waitFor();
  assert.equal(await writing.inputValue(),'');

  // The page must fail closed if an intermediary substitutes the entry script.
  tamperDictionary=false;
  tamperModule=true;
  await page.reload({waitUntil:'load'});
  assert.equal(moduleTampered,true);
  assert.equal(await page.locator('#auto-correct').isDisabled(),true);
  assert.equal(await page.evaluate(()=>document.documentElement.dataset.integrityAttack),undefined);

  // Simulate an insecure public origin with local, reviewed response bytes.
  const insecure=await browser.newPage();
  await insecure.route('http://flowwrite-insecure.test/**',async route=>{
    const name=new URL(route.request().url()).pathname;
    const local=await fetch(origin+name);
    return route.fulfill({status:local.status,contentType:local.headers.get('content-type'),body:Buffer.from(await local.arrayBuffer())});
  });
  await insecure.goto('http://flowwrite-insecure.test/');
  await insecure.getByText('Open Untied Type over a secure HTTPS connection to write.').waitFor();
  assert.equal(await insecure.locator('#writing').isDisabled(),true);
  await insecure.close();
  console.log('Edge security checks passed: local writing, safe backup handling, Trusted Types, frame and cross-origin protection, dictionary tampering and script integrity.');
}finally{
  await browser?.close();
  await new Promise(resolve=>server.close(resolve));
}
