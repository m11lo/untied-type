import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';

// Small DOM surface for driving the real input listener without a browser.
class Element extends EventTarget {
  value = '';
  selectionStart = 0;
  selectionEnd = 0;
  classList = {add() {}, toggle() {}};

  replaceChildren() {}
  append() {}
  setAttribute() {}
  focus() {}
  reset() {}

  setSelectionRange(start, end) {
    this.selectionStart = start;
    this.selectionEnd = end;
  }

  type(character, inputType='insertText') {
    const caret = this.selectionStart + character.length;
    this.value = this.value.slice(0, this.selectionStart) + character + this.value.slice(this.selectionEnd);
    this.setSelectionRange(caret, caret);
    this.dispatchEvent(Object.assign(new Event('input'), {inputType, data:character}));
  }
}

test('the writing box fixes words on Space and learns from normal edits',async t=>{
  const elements = new Map();
  const getElementById = id => {
    if (!elements.has(id)) elements.set(id,new Element());
    return elements.get(id);
  };
  const originalFetch = globalThis.fetch;
  globalThis.isSecureContext=true;
  globalThis.document = {getElementById,querySelectorAll:()=>[],createElement:()=>new Element(),head:new Element()};
  const saved = new Map();
  globalThis.window = Object.assign(new EventTarget(),{localStorage:{getItem:key=>saved.get(key)??null,setItem:(key,value)=>saved.set(key,value)}});
  globalThis.fetch = async path => {
    assert.equal(path,'./data/english.json?v=12');
    return new Response(await readFile(new URL('../dist/data/english.json',import.meta.url)));
  };

  try {
    getElementById('auto-correct').checked = true;
    getElementById('suggestions').hidden = true;
    await import('../dist/app.js');
    let input = getElementById('writing');

    for (const key of 'gonna mark this assiggment') input.type(key);
    assert.equal(input.value,'gonna mark this assiggment');
    input.type(' ');
    assert.equal(input.value,'gonna mark this assignment ');
    assert.equal(input.selectionStart,input.value.length);

    for (const key of 'rn. i am nor') input.type(key);
    assert.equal(input.value,'gonna mark this assignment rn. I am nor');
    input.type(' ');
    assert.equal(input.value,'gonna mark this assignment rn. I am nor ');
    assert.equal(input.selectionStart,input.value.length);

    input.value='';
    input.setSelectionRange(0,0);
    for (const key of 'nor') input.type(key);
    assert.equal(input.value,'nor');
    input.type(' ');
    assert.equal(input.value,'nor ');
    assert.equal(input.selectionStart,4);
    assert.equal(getElementById('suggestions').hidden,true);

    const clear = () => { input.setSelectionRange(0,input.value.length);input.type('','deleteContentBackward'); };
    const type = value => { for(const key of value)input.type(key); };
    clear();
    type('thims ust ');
    assert.equal(input.value,'this just ');

    for (const [typed,expected] of [
      ['competel','complete'],['witneesds','witnessed'],['originatwr','originated'],
      ['cotast','contrast'],['ecnds','seconds'],['whrby','whereby'],['passcode','passcode'],
      ['modeling','modeling'],['catalog','catalog'],['originator','originator'],
      ['file sysm','file system'],['this dvce','this device'],['disctree','disctree'],['initiars','initials']
    ]) {
      clear();
      type(typed);
      assert.equal(input.value,typed);
      type(' ');
      assert.equal(input.value,expected+' ');
      assert.equal(input.selectionStart,input.value.length);
    }

    for (const [typed,expected] of [
      ['thst','that'],['rocket thst','rocket that'],['besy','best'],
      ['the rocket thst landed safely','the rocket that landed safely'],
      ['measure rocket thst','measure rocket thrust'],['the engine thst failed','the engine that failed'],
      ['we measured the rocket thst','we measured the rocket thrust'],
      ['I wsnt sure',"I wasn't sure"],['I wsnt there yesterday','I wsnt there yesterday'],
      ['can yout phone me','can you phone me'],['can yout phone ring','can your phone ring'],
      ['I wnt to learn','I want to learn'],['I want to school','I want to school'],
      ['I wsnt to work tomorrow','I want to work tomorrow'],['yesterday I wsnt to work','yesterday I went to work'],
      ['can yout help me','can you help me'],['I need yout help','I need your help'],
      ['if so thsn we left','if so then we left'],['faster thsn before','faster than before'],
      ['my frnds are','my friends are'],['the weahr was','the weather was'],
      ['the bqll of','the ball of'],['the bsll and','the bsll and'],
      ['the earth was','the earth was'],['the bill of','the bill of']
    ]) {
      clear();
      type(typed+' ');
      assert.equal(input.value,expected+' ');
      assert.equal(input.selectionStart,input.value.length);
    }
    clear();
    type('I wsnt to ');
    assert.equal(input.value,'I wsnt to ');
    type('school ');
    assert.equal(input.value,'I went to school ');
    assert.equal(input.selectionStart,input.value.length);
    clear();
    type('ikm');
    assert.equal(input.value,'ikm');
    type(' not leaving soon. ikm gpo');
    assert.equal(input.value,"I'm not leaving soon. I'm gpo");
    type(' ');
    assert.equal(input.value,"I'm not leaving soon. I'm go ");
    assert.equal(input.selectionStart,input.value.length);

    clear();
    input.type('ikm not leaving soon ');
    assert.equal(input.value,"I'm not leaving soon ");
    assert.equal(input.selectionStart,input.value.length);

    clear();
    type('hwo arw you ');
    assert.equal(input.value,'who are you ');
    assert.equal(input.selectionStart,input.value.length);

    clear();
    type('do you no teh answer?');
    assert.equal(input.value,'do you no the answer?');
    type(' ikm sure ');
    assert.equal(input.value,"do you no the answer? I'm sure ");

    clear();
    type('i going shop rn alot ofcourse ');
    assert.equal(input.value,'I going shop rn alot ofcourse ');

    clear();
    type('https://example.test?q=aslo https://example.test/(thims) aslo ');
    assert.equal(input.value,'https://example.test?q=aslo https://example.test/(thims) also ');
    clear();
    const auto=getElementById('auto-correct');
    auto.checked=false;
    auto.dispatchEvent(new Event('change'));
    type('aslo ');
    auto.checked=true;
    auto.dispatchEvent(new Event('change'));
    type(' yonug ');
    assert.equal(input.value,'aslo  young ');
    clear();
    input.type('thims  ','insertFromPaste');
    type(' ');
    assert.equal(input.value,'thims   ');
    input.setSelectionRange(5,5);
    type(' ');
    assert.equal(input.value,'this    ');
    assert.equal(input.selectionStart,5);
    clear();
    input.type('ikm not leaving soon. aslo!  ');
    assert.equal(input.value,"I'm not leaving soon. Also!  ");

    clear();
    type('ti ');
    assert.equal(input.value,'to ');
    type('is not ');
    assert.equal(input.value,'it is not ');
    assert.equal(input.selectionStart,input.value.length);

    clear();
    type('ti ');
    input.setSelectionRange(0,2);
    type('so');
    input.setSelectionRange(input.value.length,input.value.length);
    type('is ');
    assert.equal(input.value,'so is ');

    clear();
    type('lets gi');
    assert.equal(input.value,'lets gi');
    type(' ');
    assert.equal(input.value,'lets go ');
    assert.equal(input.selectionStart,input.value.length);
    assert.equal(getElementById('suggestions').hidden,true);

    clear();
    type('Aslo');
    assert.equal(input.value,'Aslo');
    type(' a tiny fox is yonug');
    assert.equal(input.value,'Also a tiny fox is yonug');
    type(' ');
    assert.equal(input.value,'Also a tiny fox is young ');
    assert.equal(input.selectionStart,input.value.length);
    assert.equal(getElementById('suggestions').hidden,true);

    clear();
    type('hwo ');
    assert.equal(input.value,'hwo ');
    type('are you ');
    assert.equal(input.value,'who are you ');
    assert.equal(getElementById('suggestions').hidden,true);

    clear();
    type('prty ');
    assert.equal(input.value,'prty ');
    assert.equal(getElementById('suggestions').hidden,true);
    type('godo ');
    assert.equal(getElementById('suggestions').hidden,true);

    for(let i=0;i<2;i++){
      clear();
      type('i was tryping ');
      assert.equal(input.value,'I was trying ');
      input.setSelectionRange(6,12);
      type('typing');
      assert.equal(input.value,'I was typing ');
      await new Promise(resolve=>setImmediate(resolve));
    }
    clear();
    type('i was tryping ');
    assert.equal(input.value,'I was typing ');
    elements.clear();
    getElementById('auto-correct').checked = true;
    getElementById('suggestions').hidden = true;
    await import('../dist/app.js?testReload');
    input=getElementById('writing');
    type('i was tryping ');
    assert.equal(input.value,'I was typing ');

    for(let i=0;i<2;i++){
      clear();
      type('i counted frty ');
      assert.equal(input.value,'I counted frty ');
      for(let j=0;j<4;j++){
        const end=input.value.length;
        input.setSelectionRange(end-1,end);
        input.type('','deleteContentBackward');
      }
      type('orty ');
      assert.equal(input.value,'I counted forty ');
      await new Promise(resolve=>setImmediate(resolve));
    }
    clear();
    type('i counted frty ');
    assert.equal(input.value,'I counted forty ');

    t.mock.timers.enable({apis:['setTimeout']});
    getElementById('undo').dispatchEvent(new Event('click'));
    assert.equal(input.value,'I counted frty ');
    await new Promise(resolve=>setImmediate(resolve));
    clear();
    type('i counted frty ');
    assert.equal(input.value,'I counted frty ');
    t.mock.timers.tick(4200);

    clear();
    type('the eathr ');
    assert.equal(input.value,'the earth ');
    type('was ');
    assert.equal(input.value,'the weather was ');
    getElementById('undo').dispatchEvent(new Event('click'));
    assert.equal(input.value,'the eathr was ');
    assert.equal(input.selectionStart,input.value.length);
    t.mock.timers.tick(4200);

    clear();
    type('I wsnt to school ');
    assert.equal(input.value,'I went to school ');
    getElementById('undo').dispatchEvent(new Event('click'));
    assert.equal(input.value,'I wsnt to school ');
    assert.equal(input.selectionStart,input.value.length);
    type('today ');
    assert.equal(input.value,'I wsnt to school today ');
    t.mock.timers.tick(4200);

    for(let i=0;i<2;i++){
      clear();
      type('recpet');
      input.setSelectionRange(0,6);
      type('respect ');
      await new Promise(resolve=>setImmediate(resolve));
    }
    clear();
    type('recpet ');
    assert.equal(input.value,'respect ');

    clear();
    type('ok no ');
    assert.equal(input.value,'ok no ');
    assert.equal(getElementById('suggestions').hidden,true);
    type('lets');
    assert.equal(input.value,'ok no lets');
    type(' ');
    assert.equal(input.value,'ok no lets ');
    assert.equal(input.selectionStart,input.value.length);
    type('go');
    assert.equal(input.value,'ok no lets go');
    t.mock.timers.tick(4200);

    clear();
    type('do you no the ');
    assert.equal(input.value,'do you no the ');
    type('answer?');
    assert.equal(input.value,'do you no the answer?');
    clear();
    type("ok no, let's wait ");
    assert.equal(input.value,"ok no, let's wait ");

    clear();
    type('pick up te ');
    assert.equal(input.value,'pick up te ');
    assert.equal(getElementById('suggestions').hidden,true);
    type('book ');
    assert.equal(input.value,'pick up the book ');

    for(let i=0;i<2;i++){
      clear();
      type('gi ');
      assert.equal(input.value,'go ');
      input.setSelectionRange(0,2);
      type('hi');
      await new Promise(resolve=>setImmediate(resolve));
    }
    clear();
    type('gi ');
    assert.equal(input.value,'hi ');

    clear();
    type('ive finished. tomorrow ');
    assert.equal(input.value,"I've finished. Tomorrow ");
    const backspace=Object.assign(new Event('beforeinput',{cancelable:true}),{inputType:'deleteContentBackward'});
    input.dispatchEvent(backspace);
    assert.equal(backspace.defaultPrevented,true);
    assert.equal(input.value,"I've finished. tomorrow ");
    type('  ');
    assert.equal(input.value,"I've finished. tomorrow   ");
    clear();
    type('thims ');
    input.dispatchEvent(Object.assign(new Event('beforeinput',{cancelable:true}),{inputType:'deleteContentBackward'}));
    type('  aslo ');
    assert.equal(input.value,'thims   also ');
    t.mock.timers.tick(4200);

    clear();
    type('it stopped. its ');
    assert.equal(input.value,'it stopped. Its ');
    type('raining ');
    assert.equal(input.value,'it stopped. Its raining ');

    clear();
    type('ask Dr. smith for its name. lets go ');
    assert.equal(input.value,'ask Dr. smith for its name. Lets go ');
    assert.equal(input.selectionStart,input.value.length);

    clear();
    type('hello. hwo are you ');
    assert.equal(input.value,'hello. Who are you ');

    clear();
    type('avadable');
    assert.equal(input.value,'avadable');
    type(' ');
    assert.equal(input.value,'available ');
    assert.equal(input.selectionStart,input.value.length);
    assert.equal(getElementById('suggestions').hidden,true);

    clear();
    type('nolej ');
    assert.equal(input.value,'knowledge ');
    clear();
    type('enuff ');
    assert.equal(input.value,'enough ');
    clear();
    type('thak ');
    assert.equal(input.value,'thak ');
    type('you ');
    assert.equal(input.value,'thank you ');
    getElementById('undo').dispatchEvent(new Event('click'));
    assert.equal(input.value,'thak you ');
    type('thak you ');
    assert.equal(input.value,'thak you thak you ');
    type('thak you ');
    assert.equal(input.value,'thak you thak you thank you ');
    assert.equal(input.selectionStart,input.value.length);
    clear();
    type('we were wolking home. kud you try agen ');
    assert.equal(input.value,'we were walking home. Could you try again ');
    clear();
    type('I couldn finish my assigment. my freind wud like to help ');
    assert.equal(input.value,"I couldn't finish my assignment. My friend would like to help ");
    clear();
    type('my asignmnet');
    assert.equal(input.value,'my asignmnet');
    type(' ');
    assert.equal(input.value,'my assignment ');
    type('is about two epncil and a four leaf coevr ');
    assert.equal(input.value,'my assignment is about two pencils and a four leaf clover ');
    assert.equal(input.selectionStart,input.value.length);
    assert.equal(getElementById('suggestions').hidden,true);
    clear();
    type('a coevr field ');
    assert.equal(input.value,'a clover field ');
    getElementById('undo').dispatchEvent(new Event('click'));
    assert.equal(input.value,'a coevr field ');
    clear();
    type('we need to chek the answrs ');
    assert.equal(input.value,'we need to check the answers ');
    clear();
    type('my homerk');
    assert.equal(input.value,'my homerk');
    type(' ');
    assert.equal(input.value,'my homework ');
    assert.equal(input.selectionStart,input.value.length);
    assert.equal(getElementById('suggestions').hidden,true);
    clear();
    type('the higes ');
    assert.equal(input.value,'the higes ');
    type('level ');
    assert.equal(input.value,'the highest level ');
    assert.equal(input.selectionStart,input.value.length);
    getElementById('undo').dispatchEvent(new Event('click'));
    assert.equal(input.value,'the higes level ');
    type('yet ');
    assert.equal(input.value,'the higes level yet ');
    clear();
    type('wokin ');
    assert.equal(input.value,'wokin ');
    type('home ');
    assert.equal(input.value,'walking home ');
    clear();
    type('wokin hard ');
    assert.equal(input.value,'working hard ');
    clear();
    type('schoowklro');
    assert.equal(input.value,'schoowklro');
    type(' ');
    assert.equal(input.value,'schoolwork ');
    assert.equal(input.selectionStart,input.value.length);
    assert.equal(getElementById('suggestions').hidden,true);
    getElementById('undo').dispatchEvent(new Event('click'));
    assert.equal(input.value,'schoowklro ');
  } finally {
    globalThis.fetch = originalFetch;
    delete globalThis.window;
    delete globalThis.document;
    delete globalThis.isSecureContext;
  }
});

test('a saved correction takes effect on Space even without the full dictionary',async()=>{
  const elements=new Map();
  const getElementById=id=>{
    if(!elements.has(id))elements.set(id,new Element());
    return elements.get(id);
  };
  const saved=new Map();
  const originalFetch=globalThis.fetch;
  globalThis.isSecureContext=true;
  globalThis.document={getElementById,querySelectorAll:()=>[],createElement:()=>new Element(),head:new Element()};
  globalThis.window=Object.assign(new EventTarget(),{localStorage:{getItem:key=>saved.get(key)??null,setItem:(key,value)=>saved.set(key,value)}});
  globalThis.fetch=async()=>({ok:false});

  try{
    getElementById('auto-correct').checked=true;
    await import('../dist/app.js?noDictionary');
    const add=async(from,to)=>{
      getElementById('typed-word').value=from;
      getElementById('intended-word').value=to;
      getElementById('learn-form').dispatchEvent(new Event('submit',{cancelable:true}));
      await new Promise(resolve=>setImmediate(resolve));
    };
    await add('zooop','giraffe');
    await add('giraffe','tiger');
    const typed=getElementById('writing');
    for(const key of 'zooop, zooop ')typed.type(key);
    assert.equal(typed.value,'giraffe, giraffe ');
    assert.match(getElementById('profile-message').textContent,/Space/);
    const longWord='pneumonoultramicroscopicsilicoever';
    await add(longWord,'pneumonia');
    for(const key of `${longWord} `)typed.type(key);
    assert.equal(typed.value,'giraffe, giraffe pneumonia ');
    await add('zooop','penguin');
    elements.clear();
    getElementById('auto-correct').checked=true;
    await import('../dist/app.js?restartWithoutDictionary');
    const reopened=getElementById('writing');
    for(const key of 'zooop ')reopened.type(key);
    assert.equal(reopened.value,'penguin ');
  }finally{
    globalThis.fetch=originalFetch;
    delete globalThis.window;
    delete globalThis.document;
    delete globalThis.isSecureContext;
  }
});
