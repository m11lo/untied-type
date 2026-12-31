import {createEngine,MAX_CONTEXT} from './engine.js?v=23';
import {loadDictionary} from './load-dictionary.js';
import {completedWord,applyChange,undoChange,protectedToken,textEdit,trackWordEdit} from './editor.js?v=9';
import {STORAGE_KEY,MAX_BACKUP_BYTES,emptyProfile,loadProfile,saveProfile,mergeProfile,learn,protect} from './profile.js';
import {TYPING_KEY,loadPatterns,savePatterns,validatePatterns,recordPattern,removePattern} from './typing-patterns.js?v=7';

const $=id=>document.getElementById(id);
const writing=$('writing');
if(!globalThis.isSecureContext){
  for(const control of document.querySelectorAll('button,input,textarea'))control.disabled=true;
  $('engine-status').textContent='Open Untied Type over a secure HTTPS connection to write.';
  throw Error('Untied Type requires a secure browser context.');
}
let engine=createEngine({words:{}}),previousValue='',changes=[],deferred=[],checking=false,checkId=0;
let dictionaryStatus='loading';
let suggestionQueue=[];
let manualEdit=null;
let immediateUndo=null;
// Remember a rejected guess for one more occurrence in this writing session.
// Store only the pair, never the surrounding text or an undo history on disk.
const rejected=new Map();
let toastTimer,mutationQueue=Promise.resolve();
let storage;
try { storage=window.localStorage; } catch { storage={getItem(){throw Error('Storage unavailable');}}; }
const loaded=loadProfile(storage);
let profile=loaded.profile;
const loadedPatterns=loadPatterns(storage);
let typingPatterns=loadedPatterns.patterns;
let unsavedPatternEdits=[];
if(loaded.error) storageWarning(loaded.error);
if(loadedPatterns.error) patternWarning('Saved typing patterns could not be read. They have been left untouched.');

function node(tag,text,className){const el=document.createElement(tag);if(text!==undefined)el.textContent=text;if(className)el.className=className;return el;}
function toast(text){$('toast').textContent=text;$('toast').hidden=false;clearTimeout(toastTimer);toastTimer=setTimeout(()=>$('toast').hidden=true,4200);}
function storageWarning(message){$('storage-warning').textContent=message;$('storage-warning').hidden=!message;}
function patternWarning(message){$('pattern-warning').textContent=message;$('pattern-warning').hidden=!message;}
function formMessage(message,error=false){$('profile-message').textContent=message;$('profile-message').classList.toggle('error',error);}

function queuePersonalEdit(task){
  const run=async()=>{
    if(!navigator.locks?.request)return task();
    let entered=false;
    try{return await navigator.locks.request('flowwrite-personal-words',()=>{entered=true;return task();});}
    catch(error){if(entered)throw error;return task();}
  };
  mutationQueue=mutationQueue.then(run,run);
  return mutationQueue;
}

async function persist(transform,remove={}) {
  const task=async()=>{
    try {
      const latest=loadProfile(storage);
      if(!latest.error) profile=mergeProfile(profile,latest.profile);
      const next=transform(profile);
      const saved=saveProfile(storage,next,remove);
      profile=saved.ok?saved.profile:next;
      if(!saved.ok) storageWarning(saved.error);
      else storageWarning('');
      renderWords();
      return saved.ok;
    }catch(error){formMessage(error.message,true);return false;}
  };
  return queuePersonalEdit(task);
}

function updatePatterns(transform){
  return queuePersonalEdit(()=>{
    const stored=loadPatterns(storage);
    const current=stored.error?typingPatterns:unsavedPatternEdits.reduce((state,edit)=>edit(state),stored.patterns);
    const next=transform(current);
    typingPatterns=next;
    if(next===current && unsavedPatternEdits.length===0)return !stored.error;
    try{
      typingPatterns=savePatterns(storage,next);
      unsavedPatternEdits=[];
      patternWarning('');
      return true;
    }catch{
      if(next!==current)unsavedPatternEdits.push(transform);
      patternWarning('New typing patterns are only remembered for this visit. Export your words to keep a copy.');
      return false;
    }finally{renderWords();}
  });
}

function renderWords(){
  const observed=Object.entries(typingPatterns).filter(([from,v])=>v.count>=2 &&
    !Object.hasOwn(profile.pairs,from) && !profile.keep.includes(from));
  const total=profile.keep.length+Object.keys(profile.pairs).length+observed.length;
  $('word-total').textContent=total;
  $('no-words').hidden=total>0;
  const list=$('saved-list');list.replaceChildren();
  const entries=[...profile.keep.map(w=>['keep',w,w]),...Object.entries(profile.pairs).map(([a,b])=>['pair',a,b]),
    ...observed.map(([from,v])=>['pattern',from,v.to])];
  for(const [kind,key,value] of entries) {
    const li=node('li');li.append(node('span',kind==='keep'?`Keep “${value}”`:`${key} → ${value}${kind==='pattern'?' · Learned from your edits':''}`));
    const remove=node('button','Remove');remove.type='button';remove.setAttribute('aria-label',`Remove ${kind==='keep'?'kept word':'correction for'} ${key}`);
    remove.addEventListener('click',async()=>{
      const ok=kind==='pattern'?await updatePatterns(p=>removePattern(p,key,value)):await persist(p=>{
        const next=mergeProfile(p,emptyProfile());
        if(kind==='keep')next.keep=next.keep.filter(w=>w!==key);else delete next.pairs[key];
        return next;
      },kind==='keep'?{keep:key}:{pair:key});
      if(ok)formMessage(`Removed “${key}”. Your other words are unchanged.`);
    });
    li.append(remove);list.append(li);
  }
}

function openWords(){formMessage('');renderWords();$('words-dialog').showModal();$('typed-word').focus();}
$('open-words').addEventListener('click',openWords);
$('teach').addEventListener('click',openWords);
$('about').addEventListener('click',()=>$('about-dialog').showModal());
document.querySelectorAll('[data-close]').forEach(button=>button.addEventListener('click',()=>button.closest('dialog').close()));
$('keep-form').addEventListener('submit',async event=>{
  event.preventDefault();const word=$('keep-word').value.trim();
  if(await persist(p=>protect(p,word))){formMessage(`“${word}” will stay just as you type it.`);$('keep-form').reset();}
});
$('learn-form').addEventListener('submit',async event=>{
  event.preventDefault();const from=$('typed-word').value.trim(),to=$('intended-word').value.trim();
  if(await persist(p=>learn(p,from,to),{keep:from.toLowerCase()})){
    formMessage(`Saved. “${from}” will change to “${to}” when you press Space.`);
    $('learn-form').reset();$('typed-word').focus();
  }
});

function download(content,name,type){const url=URL.createObjectURL(new Blob([content],{type}));const link=node('a');link.href=url;link.download=name;document.body.append(link);link.click();link.remove();setTimeout(()=>URL.revokeObjectURL(url),2000);}
$('export-words').addEventListener('click',()=>{download(JSON.stringify({...profile,typingPatterns},null,2),'untied-type-words.json','application/json');formMessage('Your backup contains personal words and typing patterns.');});
$('import-words').addEventListener('click',()=>$('import-file').click());
$('import-file').addEventListener('change',async event=>{
  const file=event.target.files?.[0];if(!file)return;
  try{
    if(!/\.json$/i.test(file.name))throw Error('Choose an Untied Type JSON backup.');
    if(file.size>MAX_BACKUP_BYTES)throw Error('Choose an Untied Type JSON backup smaller than 2 MB.');
    const imported=JSON.parse(new TextDecoder('utf-8',{fatal:true}).decode(await file.arrayBuffer()));
    const incomingPatterns=validatePatterns(imported?.typingPatterns??{});
    await queuePersonalEdit(()=>{
      // Validate both prospective lists against the latest state before writing
      // either one. An invalid or oversized combined backup cannot partly import.
      const latest=loadProfile(storage);
      const current=latest.error?profile:mergeProfile(profile,latest.profile);
      const next=mergeProfile(current,imported);
      const hasPatterns=Object.keys(incomingPatterns).length>0;
      const stored=loadPatterns(storage);
      const currentPatterns=stored.error?typingPatterns:unsavedPatternEdits.reduce((state,edit)=>edit(state),stored.patterns);
      const nextPatterns=hasPatterns?validatePatterns({...incomingPatterns,...currentPatterns}):currentPatterns;
      if(latest.error || (hasPatterns&&stored.error))throw Error('Saved words could not be read. They have been left untouched.');
      const saved=saveProfile(storage,next);
      if(!saved.ok){storageWarning(saved.error);formMessage('Import could not be saved. Your stored words are unchanged.',true);return;}
      profile=saved.profile;
      storageWarning('');
      if(hasPatterns){
        try{typingPatterns=savePatterns(storage,nextPatterns);unsavedPatternEdits=[];patternWarning('');}
        catch{renderWords();formMessage('Words were saved, but typing patterns could not be saved. Your previous patterns are unchanged.',true);return;}
      }
      renderWords();
      formMessage('Words added. Your existing choices have been kept.');
    });
  }catch(error){formMessage(error instanceof SyntaxError?'That file is not valid JSON. Your saved words are unchanged.':error.message,true);}
  event.target.value='';
});
window.addEventListener('storage',event=>{
  if(event.key===TYPING_KEY){
    const current=loadPatterns(storage);
    if(!current.error){typingPatterns=unsavedPatternEdits.reduce((state,edit)=>edit(state),current.patterns);renderWords();}
    return;
  }
  if(event.key!==STORAGE_KEY)return;
  const newest=loadProfile(storage);
  if(newest.error)storageWarning(newest.error);else{profile=newest.profile;renderWords();}
});

function activeChanges(){return changes.filter(c=>c.active&&writing.value.slice(c.start,c.end)===c.replacement);}
function updateStats(){
  const count=writing.value.trim()?writing.value.trim().split(/\s+/).length:0;
  $('writing-count').textContent=`${count} ${count===1?'word':'words'}`;
  $('copy').disabled=!writing.value;
  $('download').disabled=!writing.value;
  $('check-writing').disabled=!writing.value || checking;
  $('try-example').disabled=checking;
  $('undo').disabled=activeChanges().length===0;
  $('fix-count').textContent=changes.filter(c=>!c.undone).length;
}

function renderHistory(){
  $('empty-history').hidden=changes.length>0;
  const list=$('history');list.replaceChildren();
  for(const change of [...changes].reverse()){
    const li=node('li',undefined,change.active?'':'inactive');
    const words=node('div',undefined,'fix-words');
    words.append(node('s',change.original),node('strong',change.replacement));
    li.append(words,node('p',change.undone?'Original restored':change.reason,'fix-reason'));
    if(change.active){
      const actions=node('div',undefined,'fix-actions');
      const undo=node('button','Undo','text-button');undo.setAttribute('aria-label',`Undo ${change.original} to ${change.replacement}`);undo.addEventListener('click',()=>undoFix(change));
      const keep=node('button','Keep original','text-button');keep.setAttribute('aria-label',`Keep ${change.original} and remember it`);keep.addEventListener('click',async()=>{
        if(undoFix(change) && await persist(p=>protect(p,change.original)))toast(`“${change.original}” will be kept next time.`);
      });
      actions.append(undo,keep);li.append(actions);
    }
    list.append(li);
  }
  updateStats();
}

// Rebase untouched correction ranges; any edit that overlaps a range invalidates its undo.
function shiftChanges(start,end,replacementLength,except){
  const delta=replacementLength-(end-start);
  let invalidated=false;
  for(const c of changes){
    if(c===except || !c.active)continue;
    if(c.start>=end){c.start+=delta;c.end+=delta;}
    else if(c.end>start){c.active=false;invalidated=true;}
  }
  deferred=deferred.filter(item=>{
    if(item.start>=end){item.start+=delta;item.end+=delta;return true;}
    return item.end<=start;
  });
  return invalidated;
}
function trackUserEdit({start,oldEnd,newEnd}){
  return shiftChanges(start,oldEnd,newEnd-start);
}
function writeValue(value,caret){const scroll=writing.scrollTop;writing.value=value;previousValue=value;writing.setSelectionRange(caret,caret);writing.scrollTop=scroll;}
function addFix(range,result,typing=false){
  const applied=applyChange(writing.value,writing.selectionStart,range,result.word);
  if(!applied.ok)return false;
  shiftChanges(range.start,range.end,result.word.length);
  if(manualEdit && range.start<=manualEdit.end)manualEdit=null;
  writeValue(applied.text,applied.caret);
  // When context revises an earlier fix, Undo should restore the actual
  // keystrokes, not the editor's provisional guess.
  const change={...applied.change,original:range.typed??range.original,active:true,undone:false,reason:result.reason,fromPattern:result.fromPattern};
  changes.push(change);
  if(typing)immediateUndo={change,caret:applied.caret};
  if(changes.length>30)changes.shift();
  renderHistory();return true;
}
function undoFix(change){
  const result=undoChange(writing.value,change,writing.selectionStart);
  if(!change.active||!result.ok){toast('That word has been edited since the fix.');change.active=false;renderHistory();return false;}
  shiftChanges(change.start,change.end,change.original.length,change);
  change.active=false;change.undone=true;
  checkId++;
  deferred=[];
  manualEdit=null;
  immediateUndo=null;
  if(change.fromPattern)void updatePatterns(p=>removePattern(p,change.original.toLowerCase(),change.replacement.toLowerCase()));
  const from=change.original.toLowerCase(),to=change.replacement.toLowerCase();
  if(from!==to && engine.canLearnFrom(from) && !Object.hasOwn(profile.pairs,from)){
    rejected.set(from,to);
    if(rejected.size>30)rejected.delete(rejected.keys().next().value);
  }
  showSuggestions([]);
  writeValue(result.text,result.caret);renderHistory();writing.focus({preventScroll:true});
  toast(`Restored “${change.original}”.`);return true;
}
$('undo').addEventListener('click',()=>{const last=activeChanges().at(-1);if(last)undoFix(last);});

function showSuggestions(items){
  if(!items.length && !suggestionQueue.length)return;
  suggestionQueue=items;
  const box=$('suggestions');
  box.replaceChildren();
  box.hidden=items.length===0;
  if(!items.length)return;
  const [{range,result},...rest]=items;
  box.append(node('span',`For “${range.original}”: `));
  for(const candidate of result.suggestions){
    const button=node('button',candidate);
    button.addEventListener('click',async()=>{
      if(suggestionQueue!==items || writing.value.slice(range.start,range.end)!==range.original)return;
      if(addFix(range,{word:candidate,reason:'You chose this spelling'})){
        deferred=[];
        const delta=candidate.length-range.original.length;
        showSuggestions(rest.map(item=>({...item,range:{...item.range,start:item.range.start+delta,end:item.range.end+delta}})));
        if(rest.length)box.querySelector('button').focus({preventScroll:true});else writing.focus({preventScroll:true});
        if(await persist(p=>learn(p,range.original,candidate),{keep:range.original.toLowerCase()}))toast(`Remembered ${range.original} → ${candidate}.`);
      }
    });box.append(button);
  }
  const skip=node('button',rest.length?'Skip to next':'Dismiss');
  skip.addEventListener('click',()=>{
    deferred=[];
    showSuggestions(rest);
    if(rest.length)box.querySelector('button').focus({preventScroll:true});else writing.focus({preventScroll:true});
  });
  box.append(skip);
}
function correctionFor(range){
  const typed=range.typed??range.original;
  const result=engine.correct(typed,
    writing.value.slice(Math.max(0,range.start-MAX_CONTEXT-1),range.start),
    writing.value.slice(range.end,range.end+MAX_CONTEXT+1),{...profile,typingPatterns},
    range.tentative?range.original.toLowerCase():'');
  const key=typed.toLowerCase();
  if(rejected.has(key) && !range.typed){
    const last=rejected.get(key);
    rejected.delete(key);
    // An unresolved spelling can turn into the rejected correction one word
    // later. Skip the review queue on this occurrence as well.
    if(!Object.hasOwn(profile.pairs,key) && (last===result.word.toLowerCase() || result.kind==='review' || result.kind==='suggest'))
      return {word:typed,kind:'keep',reason:'Previous correction undone',suggestions:[]};
  }
  return result;
}
const MAX_DEFERRED_WORDS=8;
function reviewEarlierWords(current){
  // Keep a small queue of unresolved words, even when another uncertain word
  // follows. Revisit only completed, unchanged tokens near the current caret.
  deferred=deferred.filter(item=>{
    if(item.end>=current.start)return item.start===current.start;
    if(current.start-item.end>384 || writing.value.slice(item.start,item.end)!==item.original ||
      protectedToken(writing.value,item.start,item.end))return false;
    const between=writing.value.slice(item.end,current.start);
    return (between.match(/[a-z]+(?:['’][a-z]+)?/gi)||[]).length<MAX_DEFERRED_WORDS;
  });
  for(const item of [...deferred]){
    if(item.start>=current.start)continue;
    const result=correctionFor(item);
    if(result.kind==='auto' && result.word!==item.original && (!item.tentative || result.contextSupported)){
      deferred=deferred.filter(entry=>entry!==item);
      if(addFix(item,result,true))current=completedWord(writing.value,writing.selectionStart)||current;
    }
  }
  return current;
}
function rememberForReview(range,result,changed){
  deferred=deferred.filter(item=>item.start!==range.start);
  if(result.kind!=='review' && result.kind!=='suggest' && !result.recheck)return;
  const original=changed?result.word:range.original;
  deferred.push({...range,original,end:range.start+original.length,typed:range.original,
    tentative:changed&&result.word.toLowerCase()!==range.original.toLowerCase()});
  if(deferred.length>MAX_DEFERRED_WORDS)deferred.shift();
}
function rememberCompletedInsertion(edit){
  // Mobile keyboards and composition commits can deliver several completed
  // words in one input event. Review only the newly inserted bounded text.
  const start=Math.max(edit.start,edit.newEnd-384);
  const inserted=writing.value.slice(start,edit.newEnd);
  for(const match of inserted.matchAll(/[a-z]+(?:['’][a-z]+)?(?=[\s.,!?;:)"\]”])/gi)){
    const first=start+match.index,end=first+match[0].length;
    if(!protectedToken(writing.value,first,end))rememberForReview({start:first,end,original:match[0]},{kind:'review'},false);
  }
}
function correctAtCaret(insertStart){
  if(!$('auto-correct').checked||writing.selectionStart!==writing.selectionEnd)return;
  let range=completedWord(writing.value,writing.selectionStart);
  // Only the first new delimiter finishes a word. Extra spaces must not
  // reapply an undo or pick up words finished while paused or pasted.
  if(!range || range.end<insertStart)return;
  range=reviewEarlierWords(range);
  if(!range)return;
  if(changes.some(c=>c.active&&c.start<=range.start&&c.end>=range.end))return;
  const result=correctionFor(range);
  const changed=result.kind==='auto' && result.word!==range.original && addFix(range,result,true);
  rememberForReview(range,result,changed);
  // A correction to the newest word can unlock the meaning of an earlier
  // spelling on the very same Space press.
  if(changed){const completed=completedWord(writing.value,writing.selectionStart);if(completed)reviewEarlierWords(completed);}
}
writing.addEventListener('beforeinput',event=>{
  if(event.inputType!=='deleteContentBackward'||!event.cancelable||event.isComposing||!immediateUndo)return;
  const {change,caret}=immediateUndo;
  if(change.active && writing.selectionStart===caret && writing.selectionEnd===caret && undoFix(change))event.preventDefault();
});
writing.addEventListener('input',event=>{
  immediateUndo=null;
  checkId++;
  const edit=textEdit(previousValue,writing.value);
  const ordinaryEdit=event.inputType==='insertText'||event.inputType==='insertReplacementText'||event.inputType?.startsWith('deleteContent');
  if(dictionaryStatus==='ready' && $('auto-correct').checked && ordinaryEdit && !event.isComposing && writing.selectionStart===writing.selectionEnd){
    const outcome=trackWordEdit(manualEdit,previousValue,writing.value,edit,{
      sourceAt:(start,end,word)=>changes.find(c=>c.active&&c.start===start&&c.end===end&&c.replacement===word)?.original||word,
      canStart:word=>engine.canLearnFrom(word) && !profile.keep.includes(word) && !Object.hasOwn(profile.pairs,word),
      canLearn:engine.canLearnEdit,
    });
    manualEdit=outcome.active;
    if(outcome.record){
      const {from,to}=outcome.record;
      void updatePatterns(p=>recordPattern(p,from,to));
    }
  }else manualEdit=null;
  const invalidated=trackUserEdit(edit);previousValue=writing.value;
  showSuggestions([]);
  if(event.inputType==='insertFromPaste'||event.inputType==='historyUndo'||event.inputType==='historyRedo')deferred=[];
  else if(!event.isComposing && !event.inputType?.startsWith('delete')){
    if($('auto-correct').checked && event.inputType==='insertText' && edit.oldEnd===edit.start && edit.newEnd-edit.start>1 && writing.selectionStart===edit.newEnd)
      rememberCompletedInsertion(edit);
    // A diff cannot tell which of two identical adjacent spaces was new.
    // Use the browser's insertion point when its event supplies the text.
    const data=event.inputType==='insertText'?event.data:null;
    const at=writing.selectionStart;
    const start=data && at>=data.length && writing.value.slice(at-data.length,at)===data ? at-data.length : edit.start;
    correctAtCaret(start);
  }
  // Ordinary keystrokes leave the existing history rows and buttons intact.
  // addFix renders new rows itself. Only overlapping edits retire old ones.
  if(invalidated)renderHistory();else updateStats();
});
writing.addEventListener('compositionend',event=>correctAtCaret(writing.selectionStart-(event.data?.length||1)));
function renderEngineStatus(){
  const enabled=$('auto-correct').checked;
  const messages={loading:'Basic corrections ready. Loading full dictionary…',ready:'Ready when you are',limited:'Basic corrections ready. Full dictionary unavailable.'};
  $('engine-status').textContent=enabled?messages[dictionaryStatus]:'Spelling help paused';
  $('engine-status').classList.toggle('ready',enabled);
}
$('auto-correct').addEventListener('change',()=>{
  renderEngineStatus();
  deferred=[];
  manualEdit=null;
  immediateUndo=null;
  showSuggestions([]);
});

async function checkWriting(startAt=0){
  if(checking)return;
  deferred=[];
  manualEdit=null;
  immediateUndo=null;
  showSuggestions([]);
  checking=true;const thisCheck=++checkId;updateStats();$('check-writing').textContent='Checking…';
  const source=writing.value;
  const matches=source.matchAll(/[a-z]+(?:['’][a-z]+)?/gi);
  let offset=0,fixed=0;
  const suggestions=[];
  try{
    let processed=0;
    for(const match of matches){
      if(thisCheck!==checkId)break;
      if(match.index<startAt)continue;
      if(++processed%20===0)await new Promise(resolve=>setTimeout(resolve,0));
      if(thisCheck!==checkId)break;
      const position=match.index;
      const pos=position+offset;
      if(protectedToken(source,position,position+match[0].length))continue;
      const range={start:pos,end:pos+match[0].length,original:match[0]};
      const result=correctionFor(range);
      if(result.kind==='auto'&&result.word!==match[0]&&addFix(range,result)){offset+=result.word.length-match[0].length;fixed++;}
      else if(result.kind==='suggest')suggestions.push({range,result});
    }
    if(thisCheck!==checkId)toast('Check stopped so you can keep writing.');
    else {
      showSuggestions(suggestions);
      if(suggestions.length)toast(fixed?`${fixed} fixed. ${suggestions.length} to review.`:`${suggestions.length} ${suggestions.length===1?'word needs':'words need'} a closer look.`);
      else toast(fixed?`${fixed} spelling ${fixed===1?'fix':'fixes'} made.`:'No clear spelling fixes found.');
    }
  }finally{checking=false;$('check-writing').textContent='Check writing';updateStats();}
}
$('check-writing').addEventListener('click',()=>checkWriting());
$('try-example').addEventListener('click',async()=>{
  const separator=writing.value?'\n\n':'';
  const start=writing.value.length+separator.length;
  const value=writing.value+separator+'gonna mark this assigment rn';
  writeValue(value,value.length);await checkWriting(start);writing.focus({preventScroll:true});
});
$('copy').addEventListener('click',async()=>{
  try{await navigator.clipboard.writeText(writing.value);toast('Copied. Ready to paste wherever you need.');}
  catch{writing.focus();writing.select();toast('Text selected. Use your device’s Copy command.');}
});
$('download').addEventListener('click',()=>download(writing.value,'my-writing.txt','text/plain;charset=utf-8'));

// Do not retain a draft or correction history when the browser parks this
// document in its back/forward cache. Saved personal preferences stay intact.
window.addEventListener('pagehide',()=>{
  rejected.clear();
  checkId++;
  writing.value='';
  previousValue='';changes=[];deferred=[];manualEdit=null;immediateUndo=null;
  showSuggestions([]);
  renderHistory();
  $('learn-form').reset();
  $('keep-form').reset();
  $('import-file').value='';
  formMessage('');
  clearTimeout(toastTimer);
  $('toast').textContent='';
  $('toast').hidden=true;
});

$('auto-correct').disabled=false;
renderWords();updateStats();renderEngineStatus();
try{
  const data=await loadDictionary('./data/english.json?v=12');
  // Let the page paint before building the local index.
  await new Promise(resolve=>setTimeout(resolve,30));
  engine=createEngine(data);
  dictionaryStatus='ready';
}catch{
  dictionaryStatus='limited';
}
// After the single reviewed dictionary fetch completes or fails, eliminate
// permission for further network connections from this document.
const offlinePolicy=document.createElement('meta');
offlinePolicy.httpEquiv='Content-Security-Policy';
offlinePolicy.content="connect-src 'none'";
document.head.append(offlinePolicy);
renderEngineStatus();
