// Rebuild the desktop manager's offline list using only reviewed public data.
// No profile, system dictionary or per-user folder is read by this tool.
import {readFileSync as read, writeFileSync as write} from 'node:fs';
import {createHash} from 'node:crypto';
import assert from 'node:assert/strict';
import {spellings,spellingForms,possibleNames} from '../dist/spellings.js';
import {slang,contractions,commonCorrections,qwertyNeighbors} from '../dist/engine.js';
import {dictionaryDigest} from '../dist/data-integrity.js';
const at=path=>new URL('../'+path,import.meta.url);
const bytes=read(at('dist/data/english.json'));
assert.equal(createHash('sha256').update(bytes).digest('hex'),dictionaryDigest);
const {words}=JSON.parse(bytes);
const letters='abcdefghijklmnopqrstuvwxyz';
const known=new Set([...Object.keys(words),...slang,...contractions.keys(),...spellings.values()].map(w=>w.toLowerCase()));
// Suppress possible names, real words, abbreviations and other ambiguous cases.
const excluded=new Set([...possibleNames,...'juts nor no greta lets its iam uss giirl'.split(' ')]);
const exact=new Map([...spellings].filter(([typo])=>!excluded.has(typo)));
for(const [typo,target] of spellingForms(words)){
  if(!known.has(typo) && !commonCorrections.has(typo) && !excluded.has(typo))exact.set(typo,target);
}
for(const [typo,target] of commonCorrections){
  if(/^[a-z]{5,}$/.test(typo)&&target.includes("'")&&!known.has(typo))exact.set(typo,target);
}
const proposed=new Map();
const targets=new Set([...spellings.values()].filter(w=>/^[a-z]{5,14}$/.test(w)));
const everyday=new Set((
  'about after again always anyone answer anything assignment available because before believe better bring called calling change check class coming continue could correct different doing easier email enough every example '+
  'family favourite feeling finish first forgot friend friends going great happy having hello helpful homework house important instead interesting language later learn learning leave lesson letter little living looking making maybe message morning myself never night other people phone please problem question really receive remember right school science second sentence should something speak spelling started still story study teacher their there these thing things think through today together tomorrow trying typing understand until using wanted where which while would write writing young'
).split(' '));
for(const w of everyday)if(Object.hasOwn(words,w))targets.add(w);
for(const [w,f] of Object.entries(words))if(/^[a-z]{5,12}$/.test(w)&&f>=60000000)targets.add(w);
function unique(typo,word){
  const rival=c=>c!==word && known.has(c);
  for(let i=0;i<=typo.length;i++){
    const a=typo.slice(0,i),b=typo.slice(i),rest=b.slice(1);
    if(b && (rival(a+rest) || (b.length>1&&rival(a+b[1]+b[0]+b.slice(2)))))return false;
    for(const c of letters)if(rival(a+c+b)||(b&&rival(a+c+rest)))return false;
  }
  return true;
}
for(const word of targets){
  function offer(typo,priority){
    if(typo.length<5 || known.has(typo) || excluded.has(typo) || exact.has(typo) ||
        /([a-z])\1\1/.test(typo) || typo.endsWith('s')&&known.has(typo.slice(0,-1)))return;
    if(proposed.has(typo)||!unique(typo,word))return;
    proposed.set(typo,{word,priority,weight:(words[word]||1)*(everyday.has(word)?5:1)});
  }
  for(let i=0;i<word.length;i++){
    const a=word.slice(0,i),c=word[i],b=word.slice(i+1);
    if(b)offer(a+b[0]+c+b.slice(1),0);
    offer(a+c+c+b,1);
    if(i>0&&b)offer(a+b,2);
    if(i>0)for(const k of qwertyNeighbors.get(c))offer(a+k+b,3);
  }
}
// Mix the four error types. Exhausting any one category first would crowd
// out missed letters and neighbouring keys on the most frequently used words.
const ranked=[...proposed].sort((a,b)=>b[1].weight-a[1].weight || (a[0]<b[0]?-1:1));
const queues=[0,1,2,3].map(n=>ranked.filter(([,item])=>item.priority===n).reverse());
const limit=9000;
while(exact.size<limit && queues.some(queue=>queue.length)){
  for(const n of [0,2,1,3,0,2,3,1,3]){
    if(exact.size===limit)break;
    if(!queues[n].length)continue;
    const [typo,{word}]=queues[n].pop();
    exact.set(typo,word);
  }
}
const rows=new Map();
for(const [typo,target] of exact){
  assert(/^[a-z]{2,30}$/.test(typo)&&target.length<=30&&/^[a-zA-Z]+$|^[a-zA-Z]+'[a-z]+$/.test(target));
  assert(!Object.hasOwn(words,typo)&&!excluded.has(typo)&&!exact.has(target.toLowerCase()),typo);
  if(!rows.has(target))rows.set(target,[]);
  rows.get(target).push(typo);
}
const table=[...rows].map(([to,from])=>[to,...from.sort()].join(' ')).join('\n');
const path=at('windows/personal-words.ps1');
const source=read(path,'utf8');
const open="$rows = @'",end="'@";
const startAt=source.indexOf(open),endAt=source.indexOf(end,startAt+open.length);
assert(startAt>=0&&endAt>startAt&&source.indexOf(open,startAt+open.length)<0);
const eol=source.includes('\r\n')?'\r\n':'\n';
const expected=source.slice(0,startAt+open.length)+eol+table.replaceAll('\n',eol)+eol+source.slice(endAt);
if(process.argv[2]==='--write')write(path,expected);
else if(process.argv[2]==='--candidates')process.stdout.write([...exact].map(pair=>pair.join('|')).join('\n')+'\n');
else{
  assert(process.argv[2]==='--check');
  assert(source===expected,'Refresh the Windows list using node scripts/prepare-windows-pairs.mjs --write');
}
if(process.argv[2]!=='--candidates')console.log(exact.size+' built-in Windows corrections verified');
