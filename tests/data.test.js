import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {createEngine} from '../dist/engine.js';
const data=JSON.parse(readFileSync(new URL('../dist/data/english.json',import.meta.url)));
const start=performance.now();
const engine=createEngine(data);
console.log(`Dictionary ready: ${engine.dictionarySize} words, ${engine.phraseCount} phrases, ${Math.round(performance.now()-start)} ms initialization`);

test('bundled dictionary corrects unseen school and everyday misspellings',()=>{
  for(const [typed,intended] of [['experimant','experiment'],['understnad','understand'],['diffrent','different'],['importnat','important'],['questoin','question'],['exampel','example'],['langauge','language'],['probaly','probably'],['computor','computer'],['frustratng','frustrating'],['chnages','changes'],['contiune','continue']]) {
    assert.equal(engine.correct(typed).word,intended,typed);
  }
});
test('bundled dictionary preserves real words, slang, names and mixed-case brands',()=>{
  for(const w of ['gonna','rn','lol','tbh','colour','color','form','from','Zorvyn','Luca','Snapchat','iPad','Notability','physics','dyslexia','Luxembourg']) assert.equal(engine.correct(w).word,w,w);
});

test('recovers words spelled by sound, even when several letters differ',()=>{
  for(const [typed,intended,before,after] of [
    ['avadable','available','',''],['avaylabul','available','is ',''],
    ['nolej','knowledge','',''],['enuff','enough','',''],['fiziks','physics','',''],
    ['seshun','session','a ',''],['intenshun','intention','my ',''],
    ['wenzday','wednesday','',''],['sykolajee','psychology','',''],
  ]){
    const result=engine.correct(typed,before,after);
    assert.equal(result.kind,'auto',typed);
    assert.equal(result.word,intended,typed);
  }
  for(const word of ['rough','ruff','tuff','night','knight','their','there','dyslexia','Zorvyn','Snapchat']){
    assert.equal(engine.correct(word).word,word);
  }
  assert.equal(engine.correct('nolej','','',{keep:['nolej']}).word,'nolej');
  assert.equal(engine.correct('nolej','','',{pairs:{nolej:'notebook'}}).word,'notebook');
  assert.equal(engine.correct('cristal').word,'crystal');
});

test('adds unambiguous apostrophes and standard hyphens while preserving real words',()=>{
  for(const [typed,intended] of [
    ['ive',"I've"],['im',"I'm"],['i', 'I'],['i’ve','I’ve'],['dont',"don't"],['youre',"you're"],
    ['doesnt',"doesn't"],['youll',"you'll"],['weve',"we've"],['couldve',"could've"],
    ['shouldnt',"shouldn't"],['yall',"y'all"],['selfesteem','self-esteem'],['motherinlaw','mother-in-law'],
  ]) assert.equal(engine.correct(typed).word,intended,typed);
  for(const word of ['well','were','ill','hell','shed','its','shelter','AVE','ID']){
    assert.equal(engine.correct(word).word,word);
  }
  assert.equal(engine.correct('its','the dog wagged ',' tail').word,'its');
  assert.equal(engine.correct('its','',' raining').word,'its');
  assert.equal(engine.correct('ill','',' be back').word,'ill');
  assert.equal(engine.correct('id','',' like that').word,'id');
  assert.equal(engine.correct('cant','i ',' go').word,'cant');
  assert.equal(engine.correct('wont','i ',' go').word,'wont');
  assert.equal(engine.correct('ive','',' ',{keep:['ive']}).word,'ive');
  assert.equal(engine.correct('wont','as is his ',' to do').word,'wont');
});

test('capitalizes after a sentence when the period is outside an abbreviation',()=>{
  for(const before of ['it is ready. ','no. ','ready? ','yes! ','she said “go.” ','done. “','i counted 3. ']){
    assert.equal(engine.correct('next',before,' ').word,'Next',before);
  }
  for(const before of ['Dr. ','U.S. ','e.g. ','3.14 ','1. ','thinking... ']){
    assert.equal(engine.correct('next',before,' ').word,'next',before);
  }
  assert.equal(engine.correct('iPhone','fine. ',' ').word,'iPhone');
  assert.equal(engine.correct('yonug','fine. ',' ').word,'Young');
});
test('handles a longer typo and a shortened spelling with sentence context',()=>{
  assert.equal(engine.correct('dainh','im ').word,'doing');
  assert.equal(engine.correct('prty','im doing ',' godo').word,'pretty');
  assert.equal(engine.correct('godo','im doing pretty ').word,'good');
});
test('a short spelling stays uncertain without the phrase that disambiguates it',()=>{
  assert.equal(engine.correct('prty').kind,'suggest');
  assert.equal(engine.correct('prty','the birthday ').word,'party');
  assert.equal(engine.correct('frty','i counted ').word,'frty');
});
test('a nearby key does not override a real word',()=>{
  for (const before of ['', 'i am ', 'this is ', 'she did ', 'i can ', 'i want ']) {
    const result=engine.correct('nor',before);
    assert.equal(result.kind,'keep',before);
    assert.equal(result.word,'nor',before);
  }
  for (const before of ['neither red ', 'i never did ', 'i neither can ', 'he was not rich ', 'there was nothing to say ']) {
    assert.equal(engine.correct('nor',before,' gold').word,'nor',before);
  }
  assert.equal(engine.correct('Nor','',' can I').word,'Nor');
  assert.equal(engine.correct('nor','',' can I').word,'nor');
  assert.equal(engine.correct('nor','this is ',' ready',{keep:['nor']}).word,'nor');
});
test('preserves the name Greta even in a phrase that suggests great',()=>{
  assert.equal(engine.correct('greta','that was a ').word,'greta');
  assert.equal(engine.correct('greta','thats ').word,'greta');
  assert.equal(engine.correct('greta','',' job').word,'greta');
  assert.equal(engine.correct('greta','that looks ').word,'greta');
  assert.equal(engine.correct('Greta','I met ',' yesterday').word,'Greta');
  assert.equal(engine.correct('greta','i met ',' yesterday').word,'greta');
  assert.equal(engine.correct('greta').word,'greta');
  assert.deepEqual(engine.correct('greta').suggestions,[]);
  assert.equal(engine.correct('greta','','',{pairs:{greta:'great'}}).word,'great');
});
test('handles missed letters in short words using the phrase and a sensible default',()=>{
  assert.equal(engine.correct('ust').word,'just');
  assert.equal(engine.correct('ust','you ',' be ready').word,'must');
  assert.equal(engine.correct('nxt','the ',' week').word,'next');
  assert.equal(engine.correct('thims','read ').word,'this');
  assert.equal(engine.correct('automaticly').word,'automatically');
  assert.equal(engine.correct('publicly').word,'publicly');
  assert.equal(engine.correct('abc').word,'abc');
});

test('one nearby key can fix two-letter typos without touching acronyms or slang',()=>{
  for(const [typed,intended,before,after] of [
    ['gi','go','',''],['gi','go','lets ',''],['tp','to','i want ',''],
    ['ti','to','we need ',''],['ib','in','put it ',' the box'],
    ['ot','it','give ',' to me'],['te','the','pick up ',' book'],
    ['yiu','you','thank ',''],['wirh','with','come ',''],
  ]){
    const result=engine.correct(typed,before,after);
    assert.equal(result.kind,'auto',typed);
    assert.equal(result.word,intended,typed);
  }
  for(const word of ['GI','IT','UK','Gi','gi','hi','if','ok','yo','og','qi','pi','xx']){
    const profile=word==='gi'?{keep:['gi']}:{};
    assert.equal(engine.correct(word,'','',profile).word,word);
  }
});

test('one extra internal letter can outweigh a misleading neighboring phrase',()=>{
  for(const [typed,prefix,expected] of [['thims','my ','this'],['frmom','my ','from']]){
    assert.equal(engine.correct(typed,prefix).word,expected);
    assert.equal(engine.correct(typed,prefix,'',{keep:[typed]}).word,typed);
    assert.equal(engine.correct(typed,prefix,'',{pairs:{[typed]:'custom'}}).word,'custom');
  }
  // Both "smith" and "with" are one edit away. Don't force "which".
  assert.equal(engine.correct('wmith','see ').word,'wmith');
  for(const typo of ['piage','pagie'])assert.equal(engine.correct(typo,'in ').word,'page');
});

test('extra neighboring keystrokes recover short words and contractions without relying on fixed typo pairs',()=>{
  for(const [typed,intended,before,after] of [
    ['ikm',"I'm",'',' not leaving soon'],['imk',"I'm",'',''],['iim',"I'm",'',''],
    ['ivbe',"I've",'',' finished'],['donrt',"don't",'i ',' know'],
    ['gpo','go','lets ',''],['thwe','the','',''],['wqas','was','it ',''],
    ['ygo','go','',''],['rto','to','',''],['wre','we','',''],['bwe','be','',''],
    ['quickl','quickly','',''],['reall','really','',''],
    ['coild','could','',''],['wiuld','would','',''],['yhis','this','',''],['rfom','from','',''],['wirte','write','',''],
    ['hwo','who','',' arw you'],['arw','are','who ',' you'],
  ]){
    const result=engine.correct(typed,before,after);
    assert.equal(result.kind,'auto',typed);
    assert.equal(result.word,intended,typed);
  }
  for(const word of ['kim','ink','rim','IKM','idk','yo','from','form'])assert.equal(engine.correct(word).word,word);
  assert.equal(engine.correct('ikm','',' not well',{keep:['ikm']}).word,'ikm');
  assert.equal(engine.correct('ikm','',' not well',{pairs:{ikm:'okay'}}).word,'okay');
  assert.equal(engine.correct('frty','i counted ').word,'frty');
  for(const word of ['aways','ther','gret','wany'])assert.equal(engine.correct(word).word,word);
  assert.equal(engine.correct('ti').word,'to');
  assert.equal(engine.correct('ti','',' is not').word,'it');
});

test('a repeated two-letter personal correction can change the default choice',()=>{
  assert.equal(engine.canLearnEdit('gi','hi'),true);
  assert.equal(engine.correct('gi','','',{typingPatterns:{gi:{to:'hi',count:2}}}).word,'hi');
});

test('spelling patterns transfer to doubled letters and f-for-ph errors',()=>{
  for(const [typed,intended] of [
    ['finaly','finally'],['ocasionally','occasionally'],['fonetic','phonetic'],
    ['filosofy','philosophy'],['elefant','elephant'],['alfabet','alphabet'],
  ]) assert.equal(engine.correct(typed).word,intended,typed);
  for(const word of ['photo','philosophy','finally','shelf','telly'])assert.equal(engine.correct(word).word,word);
});

test('recovers common words from different letter orders, including capitalized input',()=>{
  for(const [typed,intended,before,after] of [
    ['yonug','young','',''], ['aslo','also','',' a tiny fox'],
    ['Yonug','Young','',''], ['Aslo','Also','',' a tiny fox'],
    ['alos','also','',''], ['netx','next','the ',' week'],
    ['oynug','young','the ',' dog'], ['proelbm','problem','my ',''],
    ['sotemhing','something','i need ',''],
  ]){
    const result=engine.correct(typed,before,after);
    assert.equal(result.kind,'auto',typed);
    assert.equal(result.word,intended,typed);
  }
  for(const word of ['Oslo','Greta','Yong','from','form','listen','silent','Zorvyn']) {
    assert.equal(engine.correct(word).word,word);
  }
  assert.equal(engine.correct('yonug','','',{keep:['yonug']}).word,'yonug');
});

test('a later word chooses between two equally close letter orders',()=>{
  assert.equal(engine.correct('hwo').word,'hwo');
  assert.equal(engine.correct('hwo','',' wants to go').word,'who');
  assert.equal(engine.correct('hwo','',' are you').word,'who');
  assert.equal(engine.correct('hwo','',' to start').word,'how');
});

test('preserves joined shorthand and compounds without adding words',()=>{
  for(const typed of ['alot','Ofcourse','inthe','atleast','everytime','aswell','toomuch'])assert.equal(engine.correct(typed).word,typed);
  for(const word of ['overtime','already','schoolwork','somewhere','someone','into','alright','INTHE']){
    assert.equal(engine.correct(word).word,word);
  }
  assert.equal(engine.correct('alot','','',{keep:['alot']}).word,'alot');
  assert.equal(engine.correct('alot','','',{pairs:{alot:'allot'}}).word,'allot');
});

test('repeated personal edits influence corrections without overriding a stronger phrase or kept word',()=>{
  const first={typingPatterns:{tryping:{to:'typing',count:1}}};
  const repeated={typingPatterns:{tryping:{to:'typing',count:2}}};
  assert.equal(engine.correct('tryping','i was ','',first).word,'trying');
  assert.equal(engine.correct('tryping','i was ','',repeated).word,'typing');
  assert.equal(engine.correct('tryping','i was ',' to leave',repeated).word,'trying');
  assert.equal(engine.correct('tryping','i was ','',{...repeated,keep:['tryping']}).word,'tryping');
  assert.equal(engine.correct('nor','neither red ',' gold',{typingPatterns:{nor:{to:'not',count:4}}}).word,'nor');
});
test('real words are preserved even when the rest of the phrase suggests another word',()=>{
  assert.equal(engine.correct('no','ok ',' ').word,'no');
  assert.equal(engine.correct('no','ok ',' ').kind,'keep');
  assert.equal(engine.correct('no','ok ',' lets go').word,'no');
  assert.equal(engine.correct('no','OK ',' let’s go').word,'no');
  assert.equal(engine.correct('no','ok ',', let’s wait').word,'no');
  assert.equal(engine.correct('no','ok ','. lets wait').word,'no');
  assert.equal(engine.correct('no','okay ',' thanks').word,'no');
  assert.equal(engine.correct('no','i have ',' the answer').word,'no');
  assert.equal(engine.correct('no','do you ',' the ').kind,'keep');
  assert.equal(engine.correct('no','do you ',' the answer').word,'no');
  assert.equal(engine.correct('no',"i don't ",' why').word,'no');
  assert.equal(engine.correct('no','ok ',' lets go',{keep:['no']}).word,'no');
  assert.equal(engine.correct('no','ok ',' lets go',{pairs:{no:'now'}}).word,'now');
  for(const word of Object.keys(data.words)){
    if(/^[a-z]{2,}$/.test(word))assert.equal(engine.correct(word,'we ',' to school').word,word);
  }
});
test('repeated local correction has bounded desktop runtime',()=>{
  const start=performance.now();
  for(let i=0;i<100;i++) engine.correct('understnad','i really ');
  const average=(performance.now()-start)/100;
  console.log(`Measured desktop correction: ${average.toFixed(2)} ms / word`);
  assert.ok(average<50,`average ${average} ms`);
});

test('very long sentence context stays bounded and does not invent an incomplete word or unsafe real-word correction',()=>{
  const start=performance.now();
  const long=' '.repeat(250000);
  assert.equal(engine.correct('assigment',long+'I have ',long).word,'assignment');
  assert.equal(engine.correct('nor','neither '+long+'red ',' gold').word,'nor');
  assert.equal(engine.correct('no','ok ',' '+long+'lets go').word,'no');
  assert.equal(engine.correct('no','ok ',' '.repeat(508)+'letsuffix').word,'no');
  assert.ok(performance.now()-start<2000,'Long-context correction was too slow');
});
