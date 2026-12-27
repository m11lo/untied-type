import {chromium} from './browser/node_modules/playwright-core/index.mjs';
import assert from 'node:assert/strict';
import {createAppServer} from '../scripts/serve.mjs';
const server=createAppServer();
await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
const origin=`http://127.0.0.1:${server.address().port}`;
let browser;
try{
  browser=await chromium.launch({executablePath:'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe',headless:true});
  const page=await browser.newPage();
  const errors=[];
  page.on('pageerror',error=>errors.push(error.message));
  await page.route('**/*',route=>new URL(route.request().url()).origin===origin ? route.continue() : route.abort());
  await page.goto(origin);
  await page.getByText('Ready when you are').waitFor();
  const writing=page.locator('#writing');
  await writing.focus();
  for(const [typed,intended] of [['avadable','available'],['nolej','knowledge'],['fiziks','physics'],['enuff','enough'],['sykolajee','psychology']]){
    await writing.fill('');
    await page.keyboard.type(typed);
    assert.equal(await writing.inputValue(),typed);
    await page.keyboard.press('Space');
    assert.equal(await writing.inputValue(),intended+' ');
  }
  await writing.fill('');
  await page.keyboard.type('ikm not leaving soon. hwo arw you? ');
  assert.equal(await writing.inputValue(),"I'm not leaving soon. Who are you? ");
  await writing.fill('');
  await page.keyboard.type('do you no teh answer? ');
  assert.equal(await writing.inputValue(),'do you no the answer? ');
  await writing.fill('');
  await page.keyboard.type('i going shop rn alot ofcourse ');
  assert.equal(await writing.inputValue(),'I going shop rn alot ofcourse ');
  await writing.fill('');
  await page.keyboard.type('ti ');
  assert.equal(await writing.inputValue(),'to ');
  await page.keyboard.type('is not ');
  assert.equal(await writing.inputValue(),'it is not ');
  assert.equal(await writing.evaluate(el=>el.selectionStart),(await writing.inputValue()).length);
  assert.equal(await page.locator('#suggestions').isHidden(),true);
  assert.deepEqual(errors,[]);
  console.log('Edge local test passed: sounded-out words are corrected immediately on Space, with the caret in place and no suggestion menu.');
}finally{
  await browser?.close();
  server.close();
}
