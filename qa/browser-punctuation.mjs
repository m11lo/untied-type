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
  await page.keyboard.type('ive finished. tomorrow ');
  assert.equal(await writing.inputValue(),"I've finished. Tomorrow ");
  await page.keyboard.press('Backspace');
  assert.equal(await writing.inputValue(),"I've finished. tomorrow ");
  await page.keyboard.press('Backspace');
  assert.equal(await writing.inputValue(),"I've finished. tomorrow");
  await writing.fill('');
  await page.keyboard.type('its raining. ask Dr. smith for its name. lets go ');
  assert.equal(await writing.inputValue(),'its raining. Ask Dr. smith for its name. Lets go ');
  assert.equal(await writing.evaluate(el=>el.selectionStart),(await writing.inputValue()).length);
  assert.equal(await page.locator('#suggestions').isHidden(),true);
  await writing.fill('');
  await page.keyboard.type('thims ');
  assert.equal(await writing.inputValue(),'this ');
  await page.keyboard.press('Backspace');
  await page.keyboard.type('  aslo ');
  assert.equal(await writing.inputValue(),'thims   also ');
  const toggle=page.locator('#auto-correct');
  const waitForSwitchColour=colour=>page.waitForFunction(expected=>
    getComputedStyle(document.querySelector('#auto-correct + .switch')).backgroundColor===expected,
    colour,{timeout:3000});
  await toggle.uncheck({force:true});
  await waitForSwitchColour('rgb(255, 48, 56)');
  await writing.focus();
  await page.keyboard.type('yonug ');
  await toggle.check({force:true});
  await waitForSwitchColour('rgb(0, 214, 95)');
  await writing.focus();
  await page.keyboard.type(' ikm ');
  assert.equal(await writing.inputValue(),"thims   also yonug  I'm ");
  await writing.fill('');
  const url='https://example.test?q=aslo https://example.test/(thims) ';
  await page.keyboard.type(url);
  assert.equal(await writing.inputValue(),url);
  await page.locator('#check-writing').click();
  await page.getByText('No clear spelling fixes found.').waitFor();
  assert.equal(await writing.inputValue(),url);
  await writing.fill('');
  const typed='ikm not leaving soon. aslo a tiny fox is yonug. nor no form rn alot ofcourse ';
  const expected="I'm not leaving soon. Also a tiny fox is young. Nor no form rn alot ofcourse ";
  // Use real key events without delays and keep going after history fills.
  await page.keyboard.type(typed.repeat(12));
  assert.equal(await writing.inputValue(),expected.repeat(12));
  assert.equal(await writing.evaluate(el=>el.selectionStart===el.value.length&&el.selectionEnd===el.value.length),true);
  assert.equal(await page.locator('#history li').count(),30);
  assert.equal(await page.locator('#suggestions').isHidden(),true);
  assert.deepEqual(errors,[]);
  console.log('Edge local test passed: punctuation, case, undo, pause/resume, URL protection and 12 rapid typing runs with a bounded history and correct caret.');
}finally{
  await browser?.close();
  server.close();
}
