import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {createEngine,reviewedReadings} from '../dist/engine.js';
import {spellings,spellingForms} from '../dist/spellings.js';
const data=JSON.parse(readFileSync(new URL('../dist/data/english.json',import.meta.url)));
const start=performance.now();
const engine=createEngine(data);

test('reviewed spellings need a unique reading or a matching neighbour',()=>{
  for(const [typed,choices] of reviewedReadings){
    assert.ok(!Object.hasOwn(data.words,typed),typed);
    for(const choice of choices)assert.ok(Object.hasOwn(data.words,choice),choice);
    assert.equal(engine.correct(typed).word,choices.length===1?choices[0]:typed);
    assert.equal(engine.correct(typed,'','',{keep:[typed]}).word,typed);
    assert.equal(engine.correct(typed,'','',{pairs:{[typed]:'custom'}}).word,'custom');
  }
  assert.equal(engine.correct('wokin','',' hard').word,'working');
  assert.equal(engine.correct('wokin','',' home').word,'walking');
  assert.equal(engine.correct('wokin','',' yesterday').word,'wokin');
  assert.equal(engine.correct('wokin','we ','. home').word,'wokin');
  assert.equal(engine.correct('mssge','a ').word,'message');
  assert.equal(engine.correct('mssge','back ').word,'massage');
  assert.equal(engine.correct('mssge','text ',' therapy').word,'mssge');
  assert.equal(engine.correct('intrements').word,'intrements');
  assert.equal(engine.correct('intrements','musical ').word,'instruments');
  assert.equal(engine.correct('intrements','small ').word,'increments');
  assert.equal(engine.correct('anchous','',' about the test').word,'anxious');
  assert.equal(engine.correct('teine','',' can').word,'tin');
  assert.equal(engine.correct('solmn').word,'solemn');
  assert.equal(engine.correct('usain').word,'usain');
});

test('preserves the typed letters before changing an ending or guessing from sound',()=>{
  for(const [typed,want] of Object.entries({
    competel:'complete',witneesds:'witnessed',originatwr:'originated',
    cotast:'contrast',ecnds:'seconds',whrby:'whereby',nvke:'invoke',jdical:'judicial',
    initiars:'initials',behavioiq:'behaviour',frewre:'freeware',resles:'restless'
  })){
    assert.equal(engine.correct(typed).word,want,typed);
    assert.equal(engine.correct(typed,'','',{keep:[typed]}).word,typed);
    assert.equal(engine.correct(typed,'','',{pairs:{[typed]:'custom'}}).word,'custom');
  }
  for(const word of ['compete','complete','completely','witnesses','originator','originated',
    'catalog','catalogue','modeling','modelling','colored','humor','liters','labeling','passcode','plow','srsly'])
    assert.equal(engine.correct(word,'they ',' the word').word,word);
  for(const word of ['disctree','getl'])assert.equal(engine.correct(word).word,word);
  assert.equal(engine.correct('sysm','file ').word,'system');
  assert.equal(engine.correct('dvce','this ').word,'device');
  assert.equal(engine.correct('dvce','this ','',{keep:['dvce']}).word,'dvce');
  assert.equal(engine.correct('face','our ').word,'face');
});

test('a QWERTY neighbour can win a close contest without overriding a simpler slip',()=>{
  for(const [typed,want] of Object.entries({thst:'that',besy:'best',ckme:'come',wgen:'when',llve:'love'})){
    assert.equal(engine.correct(typed).word,want);
    assert.equal(engine.correct(typed,'','',{keep:[typed]}).word,typed);
    assert.equal(engine.correct(typed,'','',{pairs:{[typed]:'custom'}}).word,'custom');
  }
  assert.equal(engine.correct('thst','I think ',' it works').word,'that');
  assert.equal(engine.correct('thst','rocket ').word,'that');
  assert.equal(engine.correct('that','rocket ').word,'that');
  assert.equal(engine.correct('fedl').word,'fedl');
  assert.equal(engine.correct('schooo','the ',' bus').word,'school');
  assert.equal(engine.correct('noooo').word,'noooo');
});

test('a second clue decides ambiguous sentence readings without crossing a stop or overriding personal words',()=>{
  for(const [typed,left,right,want] of [
    ['thst','the rocket ',' we built','that'],['thst','the engine ',' failed','that'],
    ['thst','measure rocket ','','thrust'],['thst','measure. rocket ','','that'],
    ['thst','we measured the rocket ','','thrust'],['thst','we measured. the rocket ','','that'],
    ['wsnt','I ',' sure',"wasn't"],['wsnt','she ',' feeling well',"wasn't"],
    ['wsnt','I ',' there yesterday','wsnt'],['wsnt','I ','. sure','wsnt'],
    ['wsnt','I ','','wsnt'],['wsnt','I ',' to','wsnt'],['wsnt','I ',' to work','wsnt'],
    ['wsnt','I ',' to school.','went'],['wsnt','I ',' to learn','want'],
    ['wsnt','I ',' to. school','wsnt'],['wsnt','I ',' to\nschool','wsnt'],
    ['wsnt','I ',' to work. tomorrow','wsnt'],['wsnt','I ',' to work tomorrow','want'],
    ['wnt','we ',' to the park','went'],['wnt','we ',' to play','want'],
    ['thsn','if so ',' we left','then'],['thsn','faster ',' before','than'],
    ['thn','more useful ',' that','than'],
    ['yout','can ',' phone me','you'],['yout','can ',' phone ring','your'],
    ['yout','can ',' phone. me','yout'],['yout','can ',' phone','yout'],
    ['yout','can ',' help','you'],['yout','I need ',' help','your'],
  ]){
    assert.equal(engine.correct(typed,left,right).word,want,left+typed+right);
    assert.equal(engine.correct(typed,left,right,{keep:[typed]}).word,typed);
    assert.equal(engine.correct(typed,left,right,{pairs:{[typed]:'custom'}}).word,'custom');
  }
  for(const word of ['want','went','that','thrust','then','than','you','your','wont'])
    assert.equal(engine.correct(word,'I ',' to school').word,word);
});

test('two neighbours can resolve missing letters or a close key without crossing punctuation',()=>{
  assert.equal(engine.correct('weahr','the ').word,'weahr');
  for(const tail of ['. was','! was','\nwas'])assert.equal(engine.correct('weahr','the ',tail).word,'weahr');
  for(const [typed,left,right,want] of [
    ['weahr','the ',' was','weather'],['frnds','my ',' are','friends'],
    ['bqll','the ',' of','ball'],['caro','the ',' monoxide','carbon']
  ]){
    const fix=engine.correct(typed,left,right);
    assert.equal(fix.word,want);
    assert.equal(fix.contextSupported,true);
    assert.equal(engine.correct(typed,left,right,{keep:[typed]}).word,typed);
    assert.equal(engine.correct(typed,left,right,{pairs:{[typed]:'custom'}}).word,'custom');
  }
  assert.equal(engine.correct('bsll','the ',' and').word,'bsll');
  assert.equal(engine.correct('getl','',' breeze').word,'gentle');
  assert.equal(engine.correct('getl','',' stir').word,'gently');
  assert.equal(engine.correct('earth','the ',' was').word,'earth');
  assert.equal(engine.correct('bill','the ',' of').word,'bill');
});

test('every dictionary spelling survives context and learned patterns',()=>{
  for(const word of Object.keys(data.words)){
    const profile={typingPatterns:{[word]:{to:'test',count:10}}};
    const actual=engine.correct(word,'I like ',' very much',profile).word;
    const expected=/^i(?:['’](m|ve|ll|d))?$/.test(word)?'I'+word.slice(1):word;
    assert.equal(actual,expected,word);
  }
});

test('one internal error, two missing letters and scrambled endings use distinct evidence',()=>{
  for(const [typed,want] of Object.entries({
    bistuits:'biscuits',gsaceful:'graceful',onbself:'oneself',bisuts:'biscuits',convential:'conventional',
    sitble:'suitable',chemlaci:'chemical',schoowklro:'schoolwork',cashsire:'cashiers',
    complqihed:'complained',electilhs:'elections'
  })){
    const fix=engine.correct(typed);
    assert.equal(fix.word,want,typed);
    assert.equal(fix.kind,'auto');
    assert.equal(engine.correct(typed,'','',{keep:[typed]}).word,typed);
    assert.equal(engine.correct(typed,'','',{pairs:{[typed]:'custom'}}).word,'custom');
  }
  for(const token of ['prodicew','discharhew','srsly','GSACEFUL','mySchool','chemical','tavl'])
    assert.equal(engine.correct(token).word,token);
  assert.equal(engine.correct('tavl','we travel and then we ').word,'travel');
  assert.equal(engine.correct('tavl','we travel. now we ').word,'tavl');
  assert.equal(engine.correct('tavl','travel one two three four five six seven eight nine ten ').word,'tavl');
});

test('recovers two adjacent or separated omissions while respecting personal spellings',()=>{
  for(const [typed,want] of Object.entries({
    schl:'school',homerk:'homework',scnce:'science',mesge:'message',exmle:'example',
    brckt:'bracket',chckd:'checked',teapy:'therapy',guantee:'guarantee',becus:'because'
  })){
    const fix=engine.correct(typed);
    assert.equal(fix.word,want,typed);
    assert.equal(fix.kind,'auto',typed);
    assert.equal(engine.correct(typed,'','',{keep:[typed]}).word,typed);
    assert.equal(engine.correct(typed,'','',{pairs:{[typed]:'custom'}}).word,'custom');
  }
  assert.equal(engine.correct('homerk','my ').word,'homework');
  assert.equal(engine.correct('cermon').word,'sermon');
  assert.equal(engine.correct('tasit').word,'tacit');
  assert.equal(engine.correct('exmle','See. ').word,'Example');
  for(const typed of ['mssge','ounry','srsly','plsss','rn','Schl','BRCKT','nor','school','science'])
    assert.equal(engine.correct(typed).word,typed);
});

test('uses an adjacent word to settle a two-letter omission without overriding a simpler fix',()=>{
  assert.equal(engine.correct('tavl').word,'tavl');
  assert.equal(engine.correct('tavl','air ').word,'travel');
  assert.equal(engine.correct('higes','the ').word,'higes');
  assert.equal(engine.correct('higes','the ',' level').word,'highest');
  assert.equal(engine.correct('higes','the ','. level').word,'higes');
  assert.equal(engine.correct('higes','the ',' level',{keep:['higes']}).word,'higes');
  assert.equal(engine.correct('higes','the ',' level',{pairs:{higes:'highs'}}).word,'highs');
  for(const [typed,want] of [['locar','local'],['artic','arctic'],['lesure','leisure'],['scietist','scientist']])
    assert.equal(engine.correct(typed,'the ').word,want);
});

test('recovers two typing slips without inserting text or overriding saved choices',()=>{
  for(const [typed,want] of Object.entries({
    asignmnet:'assignment',scoolwrok:'schoolwork',lbiray:'library',qusetin:'question',
    snetnce:'sentence',teahcr:'teacher',trhugh:'through',mseaage:'message',ltettr:'letter',
    assgnmnt:'assignment',gvrnment:'government',intrestng:'interesting',edcatuon:'education',
    sucsesful:'successful',scinec:'science',comptr:'computer'
  })){
    const result=engine.correct(typed);
    assert.equal(result.kind,'auto',typed);
    assert.equal(result.word,want,typed);
    assert.equal(engine.correct(typed,'','',{keep:[typed]}).word,typed);
    assert.equal(engine.correct(typed,'','',{pairs:{[typed]:'example'}}).word,'example');
  }
});

test('checks dictionary endings and uncommon words outside the main spelling index',()=>{
  for(const [from,to] of Object.entries({
    storys:'stories',companys:'companies',permition:'permission',practicle:'practical',
    accidently:'accidentally',atentively:'attentively',exhileration:'exhilaration',
    hippopotamous:'hippopotamus',drunkeness:'drunkenness',galleped:'galloped'
  }))assert.equal(engine.correct(from).word,to,from);
  for(const word of ['rights','always','offense','defense','actually','publicly','article','instruction','Storys',
    'Snetnce','srsly','plsss','@qusetin','teahcr@example.org','rn','Holliday'])
    assert.equal(engine.correct(word).word,word);
});

test('chooses a double error only when neighbouring words support it',()=>{
  assert.equal(engine.correct('epncil','one ').word,'pencil');
  assert.equal(engine.correct('epncil','two ').word,'pencils');
  assert.equal(engine.correct('pormies','many ').word,'promises');
  assert.equal(engine.correct('coevr','four leaf ').word,'clover');
  assert.equal(engine.correct('coevr','book ').word,'cover');
  assert.equal(engine.correct('coevr','a ',' field').word,'clover');
  assert.equal(engine.correct('coevr','four leaf ','',{keep:['coevr']}).word,'coevr');
  assert.equal(engine.correct('coevr','four leaf ','',{pairs:{coevr:'cover'}}).word,'cover');
  assert.equal(engine.correct('pencil','two ').word,'pencil');
  assert.equal(engine.correct('cover','four leaf ').word,'cover');
  assert.equal(engine.correct('answrs','the ').word,'answers');
});

test('a missing neighbour cannot contribute a phantom phrase from the dictionary',()=>{
  const first=createEngine({words:{index:5000000,under:90000000},bigrams:{'undefined index':900000000}});
  const second=createEngine({words:{index:5000000,under:90000000},bigrams:{}});
  for(const word of ['ander','insey','indexse','indxe'])assert.deepEqual(first.correct(word),second.correct(word));
});

test('reviewed typos and their inflections never displace dictionary words',()=>{
  const forms=spellingForms(data.words);
  assert.ok(forms.size>1000);
  for(const [typo,target] of [...spellings,...forms]){
    assert.ok(!Object.hasOwn(data.words,typo),typo);
    assert.match(target,/^[a-zA-Z]+(?:'[a-z]+)?$/);
    assert.ok(!spellings.has(target.toLowerCase()) && !forms.has(target.toLowerCase()),target);
  }
  for(const [typo,target] of forms){
    assert.ok(Object.hasOwn(data.words,target),target);
    assert.equal(engine.correct(typo).word,target,typo);
  }
});

test('handles difficult spelling patterns without replacing personal choices',()=>{
  for(const [typo,target] of Object.entries({
    acheiving:'achieving',accomodated:'accommodated',acheivements:'achievements',
    embarrasing:'embarrassing',reccomend:'recommend',definitley:'definitely',
    comminly:'commonly',speeling:'spelling',llok:'look',bcak:'back',
    contniue:'continue',enviroment:'environment',syens:'science',garij:'garage',libree:'library'
  })){
    assert.equal(engine.correct(typo).word,target,typo);
    assert.equal(engine.correct(typo,'','',{keep:[typo]}).word,typo);
    assert.equal(engine.correct(typo,'','',{pairs:{[typo]:'example'}}).word,'example');
  }
});

test('recognises common negative endings and avoids silently reversing the meaning',()=>{
  for(const [typo,target] of Object.entries({
    couldn:"couldn't",shoulndt:"shouldn't",wouldny:"wouldn't",dosent:"doesn't",didtn:"didn't"
  }))assert.equal(engine.correct(typo,'they ',' do that').word,target);
  for(const word of ['can','cant','cany','canr','don','won','haven','didn','wasn','isn','hasn','aren'])
    assert.equal(engine.correct(word,'they ',' do that').word,word);
});

test('protects names, shorthand, variants and correct words in a strong phrase',()=>{
  for(const word of ['Giirl','giirl','obvs','dyspraxia','math','selfie','colour','color','neighbour','neighbor',
    'Holliday','Grammer','Searcy','Publix','Greta','nor','no','were','form','hear','there','word','night','nite'])
    assert.equal(engine.correct(word,'good ',' home').word,word);
  for(const [word,before,after,target] of [
    ['wud','I ',' like','would'],['kud','',' you','could'],['agen','try ','','again'],['thak','',' you','thank'],
    ['moring','in the ','','morning'],['wolking','we were ',' home','walking']
  ]){
    assert.equal(engine.correct(word).word,word);
    assert.equal(engine.correct(word,before,after).word,target);
    assert.equal(engine.correct(word,before,after,{keep:[word]}).word,word);
  }
});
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
  assert.equal(engine.correct("dosen't").word,"doesn't");
  assert.equal(engine.correct('dosen’t').word,'doesn’t');
  assert.equal(engine.correct('do’sen’t').word,'do’sen’t');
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
