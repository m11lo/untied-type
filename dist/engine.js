import {buildSoundIndex} from './phonetic.js';

export const MAX_CONTEXT=512;

export function distance(a, b) {
  const rows = Array.from({length: a.length + 1}, (_,i) => [i]);
  rows[0] = Array.from({length:b.length+1}, (_,i) => i);
  for (let i=1;i<=a.length;i++) for (let j=1;j<=b.length;j++) {
    rows[i][j] = Math.min(rows[i-1][j]+1,rows[i][j-1]+1,rows[i-1][j-1]+(a[i-1]===b[j-1]?0:1));
    if (i>1 && j>1 && a[i-1]===b[j-2] && a[i-2]===b[j-1]) rows[i][j] = Math.min(rows[i][j],rows[i-2][j-2]+1);
  }
  return rows[a.length][b.length];
}
export const slang = new Set(('gonna wanna gotta rn lol lmao lmfao tbh ngl idk ik idc imo imho brb btw fr frfr smh omg omw wtf af asap dm irl fyi iykyk pls plz thx ty np bc ok yo og jk kk gg gc qi pi om uh hm mm xx cuz cos yeah yep nah nope bro bruh u ur r ya yall yolo sus chill vibe vibes lowkey highkey legit kinda sorta dunno lemme gimme im dont cant wont isnt wasnt didnt doesnt youre ive ill itd weve theyre thats whats hes shes its snapchat instagram notability ipad iphone').split(' '));

// Some unpunctuated contractions are themselves correctly spelled words.
// Never infer an apostrophe in those words from their grammatical role.
const ambiguousContractions=new Set('cant wont hes shes whats wheres whens hows'.split(' '));
export const contractions = new Map((
  "I I'm I've you're you've you'll you'd he's she's we've they're they've they'll they'd it'll it'd " +
  "that's that'll there's there'll what's who'll who's where's when's how's y'all don't doesn't didn't aren't isn't wasn't weren't haven't hasn't hadn't " +
  "can't couldn't won't wouldn't shouldn't needn't mustn't shan't could've should've would've might've must've"
).split(' ').map(word=>[word.replaceAll("'",'').toLowerCase(),word]).filter(([word])=>!ambiguousContractions.has(word)));

export const knownHyphens = new Map([
  ['selfesteem','self-esteem'],['selfcontrol','self-control'],['selfdefence','self-defence'],['selfdefense','self-defense'],
  ['motherinlaw','mother-in-law'],['fatherinlaw','father-in-law'],['sisterinlaw','sister-in-law'],['brotherinlaw','brother-in-law'],
  ['exhusband','ex-husband'],['exwife','ex-wife'],['exboyfriend','ex-boyfriend'],['exgirlfriend','ex-girlfriend'],
]);

export const sentenceAbbreviations = new Set('mr mrs ms mx dr prof rev sr jr st mt vs etc e.g i.e a.m p.m ph.d u.s u.k b.c a.d dept apt approx fig vol inc ltd co'.split(' '));

export const commonCorrections = new Map(Object.entries({
  teh:'the',hte:'the',adn:'and',nad:'and',taht:'that',thsi:'this',wiht:'with',becuase:'because',beacuse:'because',becasue:'because',definately:'definitely',definatly:'definitely',definetly:'definitely',recieve:'receive',seperate:'separate',seperately:'separately',tommorow:'tomorrow',tomorow:'tomorrow',wierd:'weird',occured:'occurred',writting:'writing',intentally:'intentionally',intentially:'intentionally',intentionallyy:'intentionally',origianl:'original',eitehr:'either',alwyas:'always',thier:'their',freind:'friend',adress:'address',buisness:'business',neccessary:'necessary',necesary:'necessary',existance:'existence',exsist:'exist',beleive:'believe',acheive:'achieve',assigment:'assignment',assigments:'assignments',homewrok:'homework'
}));

const keyPositions = [...['qwertyuiop', 'asdfghjkl', 'zxcvbnm'].entries()].flatMap(([row, keys]) =>
  [...keys].map((key, column) => [key, column + [0, .25, .75][row], row])
);
export const qwertyNeighbors = new Map(keyPositions.map(([key, x, y]) => [key,
  new Set(keyPositions.filter(([other, ox, oy]) => other !== key && Math.hypot(x - ox, y - oy) <= 1.45).map(([other]) => other))
]));

export const shortDefaults = new Map([['ust','just']]);

export function suffixSpelling(word) {
  return word.endsWith('icly') ? `${word.slice(0,-2)}ally` : null;
}

function deletions(word) {
  const all = new Set([word]);
  let layer = [word];
  for (let depth=0;depth<2;depth++) {
    const next=[];
    for (const text of layer) for (let i=0;i<text.length;i++) {
      const shorter=text.slice(0,i)+text.slice(i+1);
      if (!all.has(shorter)) {all.add(shorter);next.push(shorter);}
    }
    layer=next;
  }
  return all;
}

function adjacentSwaps(word) {
  const swaps = new Set();
  for (let i=0; i<word.length-1; i++) {
    if (word[i]!==word[i+1]) swaps.add(word.slice(0,i)+word[i+1]+word[i]+word.slice(i+2));
  }
  return swaps;
}

const letterOrder = word => [...word].sort().join('');
const reorderCosts = [0,1.05,1.8,2.1];
const commonSwapFrequency = 25_000_000;

// Both words contain the same letters. Count how many neighboring moves
// would restore their order and stop before treating a distant anagram as a typo.
function reorderMoves(word,candidate) {
  const letters=[...word];
  let moves=0;
  for(let i=0;i<letters.length;i++){
    const position=letters.indexOf(candidate[i],i);
    moves+=position-i;
    if(moves>3)return 0;
    if(position!==i)letters.splice(i,0,letters.splice(position,1)[0]);
  }
  return moves;
}

function nearbyKeyChange(from, to) {
  if (from.length !== to.length) return false;
  let usedNeighbor = false;
  for (let i=0; i<from.length; i++) {
    if (from[i] === to[i]) continue;
    if (usedNeighbor || !qwertyNeighbors.get(from[i])?.has(to[i])) return false;
    usedNeighbor = true;
  }
  return usedNeighbor;
}

// A fast typist can clip a key next to either intended letter. A repeated
// letter is also evidence of an accidental extra keystroke.
function extraKeyEvidence(from,to) {
  if(from.length!==to.length+1)return 0;
  let evidence=0;
  for(let i=0;i<from.length;i++){
    if(from.slice(0,i)+from.slice(i+1)!==to)continue;
    const adjacent=neighbor=>neighbor===from[i] || qwertyNeighbors.get(from[i])?.has(neighbor);
    evidence=Math.max(evidence,Number(Boolean(adjacent(from[i-1])))+Number(Boolean(adjacent(from[i+1]))));
  }
  return evidence;
}

function spellingShape(word) {
  return word.replaceAll('ph','f').replace(/([a-z])\1+/g,'$1');
}

export function matchCase(original, replacement) {
  if (original===original.toUpperCase()) return replacement.toUpperCase();
  if (/^[A-Z]/.test(original)) return replacement[0].toUpperCase()+replacement.slice(1);
  return replacement;
}

function sentenceContinues(before) {
  const gap = before.match(/\s+["'“‘(\[]*[ \t]*$/u);
  if (!gap) return true;
  const end = before.slice(0,gap.index).replace(/["'”’\])]+$/u,'');
  if (/[!?]$/.test(end)) return false;
  if (!end.endsWith('.') || end.endsWith('..')) return true;
  const previous = end.slice(0,-1).match(/[\p{L}\p{N}.]+$/u);
  if (!previous) return true;
  const token=previous[0].toLowerCase();
  const numberedList=/^\d+$/.test(token) && /^[ \t]*$/.test(end.slice(0,previous.index).split(/\r?\n/).at(-1));
  return numberedList || sentenceAbbreviations.has(token) || /^(?:[a-z]\.)*[a-z]$/.test(token);
}

/** Local spelling model. Bigram evidence is a clue, not full sentence understanding. */
export function createEngine({words, bigrams={}, pronunciations={}}) {
  const dictionary=new Map(Object.entries(words));
  const pairs=new Map(Object.entries(bigrams));
  const soundCandidates=buildSoundIndex(pronunciations,dictionary);
  const shortWords=[...dictionary].filter(([word,frequency])=>/^[a-z]{2,3}$/.test(word)&&frequency>=250000);
  const ranked=[...dictionary].sort((a,b)=>b[1]-a[1]).slice(0,32000);
  const index=new Map();
  const spellingShapes=new Map();
  const byLetterOrder=new Map();
  for (const [word,frequency] of ranked) {
    if (!/^[a-z]{3,24}$/.test(word)) continue;
    for (const key of deletions(word.slice(0,7))) {
      if (!index.has(key)) index.set(key,[]);
      index.get(key).push(word);
    }
    if (frequency>=250000) {
      const key=letterOrder(word);
      if (!byLetterOrder.has(key)) byLetterOrder.set(key,[]);
      byLetterOrder.get(key).push(word);
    }
    if (word.length>=5 && frequency>=250000) {
      const shape=spellingShape(word);
      if (!spellingShapes.has(shape)) spellingShapes.set(shape,[]);
      spellingShapes.get(shape).push(word);
    }
  }
  const canLearnFrom = word => /^[a-z]{2,30}$/.test(word) && !dictionary.has(word) &&
    !slang.has(word) && !contractions.has(word) && !ambiguousContractions.has(word);
  const canLearnEdit = (from,to) => canLearnFrom(from) && /^[a-z]{2,30}$/.test(to) &&
    from!==to && dictionary.has(to) && !slang.has(to) &&
    distance(from,to)<=Math.min(3,Math.max(1,Math.floor(Math.max(from.length,to.length)*.34)));

  function missingSpace(word){
    let best='',first=0,second=0;
    for(let i=1;i<word.length-1;i++){
      const left=word.slice(0,i),right=word.slice(i);
      if(i===1 && left!=='a' && left!=='i')continue;
      const phrase=`${left} ${right}`;
      const count=pairs.get(phrase)||0;
      if(count<300_000_000 || !dictionary.has(left) || !dictionary.has(right))continue;
      if(count>first){best=phrase;second=first;first=count;}
      else if(count>second)second=count;
    }
    return first>0 && first>=second*8 ? best : '';
  }

  function correctTwoLetters(word,previous,following,personal) {
    const scores=[];
    const shortSwap=word[1]+word[0];
    for (const [candidate,frequency] of shortWords) {
      const personalMatch=candidate===personal;
      if (!personalMatch && distance(word,candidate)!==1) continue;
      const nearby=nearbyKeyChange(word,candidate);
      const left=Math.log10(1+(pairs.get(`${previous} ${candidate}`)||0));
      const right=Math.log10(1+(pairs.get(`${candidate} ${following}`)||0));
      const context=.45*left+.9*right;
      // The shortest words have many plausible spellings. Without sentence
      // evidence, only a one-key slip to a frequent word can win on its own.
      if (!personalMatch && context<3 && !(nearby && frequency>=20000000) && candidate!==shortSwap) continue;
      const score=.52*Math.log10(1+frequency)+context+(nearby?1:0)+(candidate===shortSwap?.5:0)+(personalMatch?5.4:0);
      scores.push({candidate,context,nearby,personalMatch,score,twoSided:left>0&&right>0});
    }
    if (personal && !scores.some(entry=>entry.personalMatch)) {
      scores.push({candidate:personal,personalMatch:true,score:5.4+.52*Math.log10(1+dictionary.get(personal))});
    }
    scores.sort((a,b)=>b.score-a.score);
    const [best,runnerUp]=scores;
    if (!best) return {word,kind:'review',suggestions:[],lookAhead:1,reason:''};
    const margin=runnerUp?best.score-runnerUp.score:Infinity;
    const reliable=best.personalMatch&&margin>=.35 || margin>=(best.twoSided?.55:.78)&&(best.nearby || best.context>=3);
    return {word:reliable?best.candidate:word,kind:reliable?'auto':'suggest',
      suggestions:scores.slice(0,3).map(entry=>entry.candidate),fromPattern:reliable&&best.personalMatch,
      recheck:reliable&&!best.personalMatch&&!following,contextSupported:best.context>=3,
      reason:best.personalMatch?'Your typing pattern':best.context>0?'Spelling + nearby words':'Nearby key on QWERTY'};
  }

  function correctSpelling(original,before,after,profile) {
    const word=original.toLowerCase();
    const keep={word:original,kind:'keep',suggestions:[],reason:''};
    if (original.length>40 || !/^[a-z]+(?:['’][a-z]+)?$/i.test(original) || (profile.keep || []).includes(word)) return keep;
    const learned=Object.hasOwn(profile.pairs || {},word)?profile.pairs[word]:null;
    if (typeof learned==='string' && learned) return {word:matchCase(original,learned),kind:'auto',suggestions:[],reason:'Your saved correction'};
    if (original.length>30 || /[a-z][A-Z]/.test(original)) return keep;
    if(original==='i' || /^i['’](m|ve|ll|d)$/.test(original))return {word:`I${original.slice(1)}`,kind:'auto',suggestions:[],reason:'Capitalized I'};
    // Context may resolve a misspelling, but never replace a recognized word.
    // Explicit personal pairs above remain controlled by the user.
    if(dictionary.has(word) || ambiguousContractions.has(word))return keep;
    if (original!==original.toUpperCase()) {
      const apostrophe=contractions.get(word);
      if(apostrophe)return {word:matchCase(original,apostrophe),kind:'auto',suggestions:[],reason:'Restored a contraction'};
    }
    if (slang.has(word) || /['’]/.test(word)) return keep;
    const hyphenated=knownHyphens.get(word);
    if(hyphenated)return {word:matchCase(original,hyphenated),kind:'auto',suggestions:[],reason:'Added standard hyphens'};
    const precedingWords=before.toLowerCase().replaceAll('’',"'").split(/[.!?;:\r\n]/).at(-1).match(/[a-z]+(?:'[a-z]+)?/g)||[];
    const previousWord=precedingWords.at(-1);
    // The dictionary records “am doing”. Treat “im” as “am” when scoring,
    // while leaving the user's actual text alone.
    const previous=previousWord==='im'||previousWord==="i'm"?'am':previousWord;
    const following=(after.toLowerCase().match(/^[ \t]+([a-z]+)\b/)||[])[1];
    const observed=Object.hasOwn(profile.typingPatterns||{},word)?profile.typingPatterns[word]:null;
    const personal=observed?.count>=2 && canLearnEdit(word,observed.to)?observed.to:null;
    const common=commonCorrections.get(word);
    const suffix=canLearnFrom(word)?suffixSpelling(word):null;
    if (!personal) {
      if (common) return {word:matchCase(original,common),kind:'auto',suggestions:[],reason:'Common spelling'};
      if (dictionary.has(suffix)) return {word:matchCase(original,suffix),kind:'auto',suggestions:[],reason:'Common word ending'};
      if(canLearnFrom(word) && word.length>=4 && word.endsWith('l') && dictionary.get(word+'y')>=25000000)
        return {word:matchCase(original,word+'y'),kind:'auto',suggestions:[],reason:'Completed the common -ly ending'};
    }
    if (word.length<2 || (word.length===3 && original===original.toUpperCase())) return keep;
    if (word.length===2) return original===word ? correctTwoLetters(word,previous,following,personal) : keep;
    // Contractions are largely absent from the frequency dictionary. Recover
    // an unambiguous contraction if deleting one adjacent-key slip explains it.
    // Keep valid words, protected words, acronyms and personal choices above.
    if(!personal && (original===word || /^I[a-z]+$/.test(original))){
      const slips=new Set();
      for(let i=0;i<word.length;i++){
        const candidate=word.slice(0,i)+word.slice(i+1);
        const contraction=contractions.get(candidate);
        if(contraction?.includes("'") && !dictionary.has(candidate) && extraKeyEvidence(word,candidate))slips.add(contraction);
      }
      if(slips.size===1)return {word:[...slips][0],kind:'auto',suggestions:[],reason:'Extra nearby key in a contraction'};
    }
    // A joined phrase may be deliberate shorthand. Keep its original word
    // count instead of splitting it or replacing it with a different word.
    if(!personal && word.length>=4 && missingSpace(word))return keep;
    const shortDefault=shortDefaults.get(word);
    // The following word might itself contain a typing slip. Use plausible
    // adjacent-key and transposition alternatives as weaker context evidence.
    const nextCandidates=new Set();
    if(following?.length>=3 && following.length<=30 && !dictionary.has(following) && !slang.has(following) && !profile.keep?.includes(following)){
      for(const candidate of adjacentSwaps(following))if(dictionary.has(candidate))nextCandidates.add(candidate);
      for(let i=0;i<following.length;i++){
        const prefix=following.slice(0,i),suffix=following.slice(i+1);
        for(const key of qwertyNeighbors.get(following[i])||[]){
          const candidate=prefix+key+suffix;
          if(dictionary.get(candidate)>=25000000)nextCandidates.add(candidate);
        }
        const candidate=prefix+suffix;
        if(dictionary.get(candidate)>=25000000 && extraKeyEvidence(following,candidate))nextCandidates.add(candidate);
      }
    }
    const nextSwaps=[...nextCandidates];
    const swaps=adjacentSwaps(word);
    const candidates=new Set();
    for (const key of deletions(word.slice(0,7))) for (const item of index.get(key)||[]) candidates.add(item);
    // The main deletion index starts at three letters. Include frequent
    // two-letter words when an extra nearby key could have lengthened them.
    if(word.length===3)for(let i=0;i<word.length;i++){
      const candidate=word.slice(0,i)+word.slice(i+1);
      if(dictionary.has(candidate) && (dictionary.get(candidate)>=20000000 || following) && extraKeyEvidence(word,candidate))candidates.add(candidate);
    }
    const reordered=new Map();
    for (const candidate of byLetterOrder.get(letterOrder(word))||[]) {
      const moves=reorderMoves(word,candidate);
      if(moves){reordered.set(candidate,moves);candidates.add(candidate);}
    }
    const hasCommonSwap=[...reordered].some(([candidate,moves])=>moves===1&&dictionary.get(candidate)>=commonSwapFrequency);
    // One stray internal letter in a very common word is stronger evidence
    // than a phrase on just one side of an otherwise distant spelling.
    // Leave the original scoring in place if a single swap also works.
    let commonInsertion=false;
    if(word.length>=5 && ![...reordered.values()].includes(1)){
      for(let i=1;i<word.length-1;i++){
        if(dictionary.get(word.slice(0,i)+word.slice(i+1))>=1_000_000_000){commonInsertion=true;break;}
      }
    }
    const shapeMatches=new Set(word.length>=5 ? spellingShapes.get(spellingShape(word)) : []);
    for (const candidate of shapeMatches) candidates.add(candidate);
    if (personal) candidates.add(personal);
    if (shortDefault && dictionary.has(shortDefault)) candidates.add(shortDefault);
    const ordinaryCandidates=new Set(candidates);
    const soundMatches=soundCandidates(word,distance);
    for (const candidate of soundMatches.keys()) candidates.add(candidate);
    const maxDistance=word.length>=10?3:word.length>=5 || following?2:1;
    const scores=[];
    for (const candidate of candidates) {
      const personalMatch=candidate===personal;
      const shapeMatch=shapeMatches.has(candidate);
      const moves=reordered.get(candidate)||0;
      const soundDistance=soundMatches.get(candidate);
      const phonetic=soundDistance!==undefined;
      if (!personalMatch && !shapeMatch && !phonetic && Math.abs(candidate.length-word.length)>maxDistance) continue;
      const edits=distance(word,candidate);
      if (!personalMatch && !moves && !phonetic && edits>(shapeMatch?4:maxDistance)) continue;
      const left=pairs.get(`${previous} ${candidate}`)||0;
      const right=pairs.get(`${candidate} ${following}`)||0;
      const swappedRight=nextSwaps.reduce((best,next)=>Math.max(best,pairs.get(`${candidate} ${next}`)||0),0);
      const rightContext=Math.max(Math.log10(1+right),Math.log10(1+swappedRight)-1.2);
      // One familiar phrase should not outweigh an exact adjacent swap with
      // a guess that requires several unrelated edits.
      const indirect=!moves && !personalMatch && edits>1;
      const contextWeight=indirect && commonInsertion && !(left&&right) ? .35 : indirect && hasCommonSwap ? .5 : 1;
      const context=contextWeight*(.55*Math.log10(1+left)+(moves?.8:.55)*rightContext);
      const maxEditRatio=word.length>=5 && context>=3.5?.4:.34;
      const ordinaryMatch=ordinaryCandidates.has(candidate) && (personalMatch || moves || shapeMatch&&edits<=4 ||
        edits<=maxDistance && edits/Math.max(word.length,candidate.length)<=maxEditRatio);
      if (!ordinaryMatch && !phonetic) continue;
      const consonants=word.replace(/[aeiou]/g,'')===candidate.replace(/[aeiou]/g,'')?.25:0;
      const swapBonus=!moves && swaps.has(candidate)?.8:0;
      const nearby=edits===1 && nearbyKeyChange(word,candidate);
      const extraKey=edits===1?extraKeyEvidence(word,candidate):0;
      const preference=personalMatch?5.4:candidate===shortDefault?.8:0;
      const soundMatch=shapeMatch && word.replaceAll('ph','f').length-word.length!==
        candidate.replaceAll('ph','f').length-candidate.length;
      const frequency=dictionary.get(candidate);
      const editCost=moves ? reorderCosts[moves] : soundMatch ? .4+.1*edits : shapeMatch ? 1.25+.25*edits : 2.25*edits;
      const extraBonus=extraKey && (frequency>=25000000 || context>=3.5)?1.15+.35*extraKey:0;
      const baseSpellingScore=ordinaryMatch?-editCost+.3*Math.log10(1+frequency)+context+consonants+swapBonus+(nearby?.7:0)+preference:-Infinity;
      const spellingScore=baseSpellingScore+extraBonus;
      const phoneticScore=phonetic ? .52*Math.log10(1+frequency)-1.2-.35-.18*edits-.28*soundDistance+context+preference : -Infinity;
      scores.push({candidate,edits,moves,frequency,context,nearby,extraKey,personalMatch,shapeMatch,soundDistance,baseSpellingScore,spellingScore,phoneticScore});
    }
    const spellingScores=scores.filter(item=>Number.isFinite(item.spellingScore)).sort((a,b)=>b.baseSpellingScore-a.baseSpellingScore);
    const [direct,directRunner]=spellingScores;
    // A clear adjacent substitution or swap is already a strong explanation.
    // Don't let an extra-key hypothesis displace it without stronger context.
    if(direct?.edits===1 && (direct.nearby || direct.moves===1) && direct.frequency>=commonSwapFrequency &&
      direct.baseSpellingScore-(directRunner?.baseSpellingScore??-Infinity)>=(word.length<5?.85:.35)){
      for(const item of spellingScores)if(item.extraKey && item.context<direct.context+2)item.spellingScore=item.baseSpellingScore;
    }
    if(word.length>=4)for(const item of spellingScores){
      if(item.extraKey && spellingScores.some(rival=>rival.candidate.length>=word.length && rival.edits===1 &&
        rival.frequency>=commonSwapFrequency && rival.baseSpellingScore>=item.baseSpellingScore-.85 && item.context<rival.context+2))
        item.spellingScore=item.baseSpellingScore;
    }
    spellingScores.sort((a,b)=>b.spellingScore-a.spellingScore);
    const spokenScores=scores.filter(item=>Number.isFinite(item.phoneticScore)).sort((a,b)=>b.phoneticScore-a.phoneticScore);
    const [best,runnerUp]=spellingScores;
    const [spoken,nextSpoken]=spokenScores;
    if (!best&&!spoken) return original===word?{...keep,kind:'review'}:keep;
    const margin=runnerUp?best.spellingScore-runnerUp.spellingScore:10;
    const titleName=/^[A-Z][a-z]+$/.test(original) && word.length<7;
    const safeTitleSwap=best?.moves===1 && best.frequency>=commonSwapFrequency && margin>=.85 && (!previous || best.context>=3.5);
    const reliableReorder=best?.moves===1 && best.frequency>=commonSwapFrequency && margin>=(word.length===3?.95:.6) ||
      best?.moves>1 && best.frequency>=10000000 && margin>=.8;
    const shortMatch=word.length===3 && best?.edits===1 && (
      best.candidate===shortDefault || (best.context>=3.5 && margin>=(shortDefault?.25:1.2)) ||
      (best.extraKey>0 && best.frequency>=25000000 && margin>=.7)
    );
    const reliable=best && (!titleName || safeTitleSwap) && (
      best.personalMatch && margin>=.35 || reliableReorder || best.shapeMatch && margin>=.65 || shortMatch || word.length>3 && (
      best.edits===1 && margin>=(word.length<5?.85:.35) ||
      best.edits===2 && margin>=.8 && (word.length>=7 || best.context>=3.5) ||
      best.edits===3 && word.length>=10 && margin>=1.35
      )
    );
    const soundMargin=nextSpoken?spoken.phoneticScore-nextSpoken.phoneticScore:10;
    const spellingAgrees=spoken?.candidate===best?.candidate;
    const clearSound=spoken && soundMargin>=(spellingAgrees||spoken.context>=3.5?.75:1.2) &&
      (!titleName||spoken.frequency>=commonSwapFrequency&&soundMargin>=1.2) &&
      (spoken.frequency>=3000000||spoken.context>=3.5||spellingAgrees&&spoken.frequency>=1500000) &&
      (spoken.soundDistance<=2 || spellingAgrees || spoken.context>=3.5 ||
        word.length>=7&&spoken.soundDistance<=3&&soundMargin>=1.2&&spoken.edits<=Math.max(word.length,spoken.candidate.length)*.5);
    // Keep established keyboard corrections when they have clear evidence.
    // A markedly different onset can reveal a misheard spelling instead.
    const misleadingSpelling=reliable && !personal && !best.moves && !best.shapeMatch && best.soundDistance===undefined &&
      best.candidate[0]!==word[0] && spoken?.frequency>=best.frequency*8 && spoken.soundDistance<=2;
    if(clearSound && (!reliable||misleadingSpelling)){
      return {word:matchCase(original,spoken.candidate),kind:'auto',suggestions:[],reason:'Sounds like the intended word'};
    }
    if(!best)return {word:original,kind:'review',suggestions:[],lookAhead:1,reason:''};
    return {
      word:reliable?matchCase(original,best.candidate):original,
      kind:reliable?'auto':'suggest',
      suggestions:spellingScores.slice(0,3).map(s=>matchCase(original,s.candidate)),
      fromPattern:reliable && best.personalMatch,
      recheck:reliable&&!best.personalMatch&&!following&&Boolean(runnerUp)&&best.edits<=2,
      contextSupported:best.context>=3.5,
      reason:best.personalMatch?'Your typing pattern':best.context>0?'Spelling + nearby words':best.moves?'Swapped letters':best.extraKey?'Extra nearby key on QWERTY':best.nearby?'Nearby key on QWERTY':'Similar spelling'
    };
  }

  return { canLearnFrom, canLearnEdit, correct(original,before='',after='',profile={}) {
    // Analyze a bounded window even for direct callers of the engine. A
    // partially visible word cannot supply sentence context.
    if(before.length>MAX_CONTEXT){
      const previousCharacter=before[before.length-MAX_CONTEXT-1];
      before=before.slice(-MAX_CONTEXT);
      if(/[a-z'’]/i.test(previousCharacter))before=before.replace(/^[a-z'’]+/i,'');
    }
    if(after.length>MAX_CONTEXT){
      const nextCharacter=after[MAX_CONTEXT];
      after=after.slice(0,MAX_CONTEXT);
      if(/[a-z'’]/i.test(nextCharacter))after=after.replace(/[a-z'’]+$/i,'');
      // Do not mistake clipping for the true end of the phrase.
      after+='\u0000';
    }
    const result=correctSpelling(original,before,after,profile);
    if (!/^[a-z][a-z'’]+$|^[a-z]$/.test(original) || profile.keep?.includes(original) ||
        /^[:.](?:\S|$)/.test(after) || sentenceContinues(before)) return result;
    const capitalized=result.word[0].toUpperCase()+result.word.slice(1);
    if(capitalized===result.word)return result;
    const recheck=result.recheck||result.kind==='review'||result.kind==='suggest';
    return {...result,word:capitalized,kind:'auto',recheck,reason:result.reason||'Capitalized a new sentence'};
  }, dictionarySize:dictionary.size, phraseCount:pairs.size };
}
