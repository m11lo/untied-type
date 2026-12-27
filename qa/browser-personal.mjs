import {chromium} from './browser/node_modules/playwright-core/index.mjs';
import assert from 'node:assert/strict';
import {createAppServer} from '../scripts/serve.mjs';
const server=createAppServer();
await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
const origin=`http://127.0.0.1:${server.address().port}`;
let browser;
let releaseDictionary;
try{
  browser=await chromium.launch({executablePath:'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe',headless:true});
  const page=await browser.newPage();
  const errors=[];
  page.on('pageerror',error=>errors.push(error.message));
  let failDictionary=false;
  const ready=new Promise(resolve=>{releaseDictionary=resolve;});
  await page.route('**/*',async route=>{
    const url=new URL(route.request().url());
    if(url.origin!==origin)return route.abort();
    if(url.pathname==='/data/english.json'){
      if(failDictionary)return route.abort();
      await ready;
    }
    await route.continue();
  });
  await page.goto(origin,{waitUntil:'commit'});
  await page.waitForFunction(()=>document.querySelector('#engine-status').textContent.includes('Loading full dictionary'));
  await page.locator('#open-words').click();
  await page.getByLabel('What I type').fill('ginnr');
  await page.getByLabel('What I mean').fill('dinner');
  await page.getByRole('button',{name:'Save correction'}).click();
  await page.getByText('Saved. “ginnr” will change to “dinner” when you press Space.').waitFor();
  await page.getByRole('button',{name:'Close My words'}).click();
  const writing=page.locator('#writing');
  await writing.focus();
  await page.keyboard.insertText('ginnr');
  assert.equal(await writing.inputValue(),'ginnr');
  await page.keyboard.press('Space');
  assert.equal(await writing.inputValue(),'dinner ');
  releaseDictionary();
  await page.getByText('Ready when you are').waitFor();
  // The full wordmark must remain visible alongside My words on small devices.
  const logo=page.getByRole('img',{name:'Untied Type'});
  await logo.evaluate(image=>image.decode());
  for(const width of [320,390,768,1280]){
    await page.setViewportSize({width,height:800});
    const brand=await logo.boundingBox();
    const button=await page.locator('#open-words').boundingBox();
    assert.ok(brand.width>120 && brand.x>=0 && brand.x+brand.width<=button.x);
    assert.ok(button.x+button.width<=width);
  }
  await page.keyboard.insertText('alot');
  await page.keyboard.press('Space');
  assert.equal(await writing.inputValue(),'dinner alot ');
  await page.keyboard.insertText('yonug');
  await page.keyboard.press('Space');
  assert.equal(await writing.inputValue(),'dinner alot young ');
  assert.equal(await writing.evaluate(el=>el.selectionStart), 'dinner alot young '.length);
  assert.equal(await page.locator('#suggestions').isHidden(),true);
  failDictionary=true;
  await page.reload();
  await page.getByText('Basic corrections ready. Full dictionary unavailable.').waitFor();
  await writing.focus();
  await page.keyboard.insertText('ginnr');
  await page.keyboard.press('Space');
  assert.equal(await writing.inputValue(),'dinner ');
  assert.deepEqual(errors,[]);
  console.log('Edge local test passed: saved corrections before loading and after reload, Space fixes, caret and silent typing.');
}finally{
  releaseDictionary?.();
  await browser?.close();
  server.close();
}
