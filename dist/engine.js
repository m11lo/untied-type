import {buildSoundIndex} from './phonetic.js';
import {spellings,spellingForms,possibleNames} from './spellings.js?v=1';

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

// Protect informal English, legitimate spellings missing from the frequency
// dictionary and ambiguous short endings that could reverse a sentence.
for (const word of (
  'ofc dw obvs obvi vibing cuzzy hbu wyd wdym wbu tyvm tmr tmrw cya idm alr smth ig ngl fr tho idrc tbf nvm ikr lmk sry fomo tysm bruv rizz imma yk yh bff bday nite '+
  'math autocorrect autocorrecting spellcheck spellchecker touchpad selfie selfies username usernames touchscreen chromebook podcast smartwatch livestream screenshot screenshots '+
  'dysgraphia dyspraxia dyscalculia neurodivergent neurodiversity adhd asd duolingo notability roblox minecraft whatsapp tiktok github iphone ipad '+
  'favorite favorites neighbor neighbors neighborhood neighborhoods color colors colorful colorize colourize organize organization behavior theater center traveling traveled license practice '+
  'cany canr cann canf cang canh donr dony didnr didny wonr wony isnr isny hasn rsvp giirl peepul shoor '+
  'catalog catalogs cataloged cataloging dialogs grays grayed grayish armor armored armory honors humor humorless labor labors laborer laborers '+
  'labeling modeling modeled jewelry traveler travelers flavored favors harbor harbors harboring behaviors behavioral endeavor endeavors analyzes analyzer '+
  'aluminum airplane airplanes centers centered centering fibers theaters liters kilometer kilometers colored coloring colorless colorblind cozy cozier '+
  'plow plows plowed plowing molds molding molded practicing practiced pajamas passcode passcodes autocorrected autocorrects neurodiverse emailer '+
  'offense offenses defense defenses judgment canceled canceling analyze analyzed analyzing recognized realized pediatric reparse usain'
).split(' ')) slang.add(word);
// The strongest cue for a dropped final T is a long auxiliary ending in N.
// Ambiguous words such as "can", "cant", "won" and "don" stay intact.
for(const stem of ['could','would','should','must','might','have','does','were','need']){
  for(const ending of ['n','nr','ny','ntt','tn','nty','nnt']){
    commonCorrections.set(stem+ending,stem+"n't");
  }
}
for(const [typo,fix] of Object.entries({
  cannt:"can't",canyt:"can't",canrt:"can't",shoulndt:"shouldn't",woulndt:"wouldn't",coulndt:"couldn't",
  didtn:"didn't",didntt:"didn't",dosent:"doesn't","dosen't":"doesn't",doesntt:"doesn't",
  seplling:'spelling',
}))commonCorrections.set(typo,fix);
// Leave incomplete short negatives untouched when we cannot reliably recover
// the contraction. Never silently turn "wasn" into "was".
for(const stem of ['do','did','is','was','has','had','are']){
  for(const tail of ['n','ny','nr'])slang.add(stem+tail);
}
for(const [typo,fix] of spellings){
  if(typo.length>=5 && !slang.has(typo) && !typo.includes("'") &&
     !fix.includes("'") && !['tryping','throught'].includes(typo)){
    commonCorrections.set(typo,fix);
  }
}
// A small collocation list supplies evidence for common spoken phrases
// missing from the general frequency list. Prefer single edits to pairs.
export const phrases = new Set([
  'rocket thrust','jet thrust','engine thrust','forward thrust','thrust vector',
  'gentle breeze','gentle reminder','gentle touch','gentle voice','gentle rain','gentle slope',
  'shake gently','stir gently','press gently','gently press','gently stir','gently shake',
  'school subject','school library','library book','science experiment',
  'history lesson','history class','science lesson','homework assignment',
  'essay question','essay plan','essay topic','research question','research paper','topic sentence',
  'opening paragraph','first paragraph','next paragraph','complete sentence','sentence structure',
  'correct answer','answer sheet','test results','spelling mistake',
  'my doctor','my lawyer','my grades','my classmates','my results','our teacher','your teacher','our parents',
  'good morning','tomorrow morning','this morning','every morning','morning walk','morning class',
  'good evening','good night','thank you','thank goodness','thanks for','hello there','hello everyone',
  'typing fast','typing on','typing speed','trying to','typing a','typing words','typing quickly',
  'my friend','best friend','see you','at school','after school','in class','very much',
  'my assignment','finish my','finish the','about to','how to','on time','over there','get there',
  'see this','hear this','my homework','go home','going home','last night','next week',
  'we have','you have','they have','be there','over here','in school','at home',
  'typing this','typing very','typing practice','typing with','typing mistakes','typing errors',
  'typing skills','trying hard','trying again','too loud','walking home',
  'wide open','is open','school work','home work','class project','school project',
  'finish school','go back','my phone','my book','your help','help me','my name',
  'real life','very well','my teacher','a message','the answer','at night','my laptop',
  'early morning','the morning','last week','this week','last year','every day','every time','next time',
  'would like','would you','would love','could you','could help','could do','could have','would have',
  'try again','see again','again soon','wrong answer','went wrong','is wrong',
  'said that','said it','good luck','good job','come back','come home','have been','have to',
  'leaf clover','book cover','front cover','clover field','pencil case','pencil sharpener',
  'spelling mistakes','spelling test','science project','science class','school uniform','school bus',
  'school report','write down','exam results','class notes','class teacher','english teacher',
  'difficult question','answer questions','complete homework','finish homework','make mistakes',
  'text message','send message','phone message','back massage','massage therapy',
  'walking distance','walking along','working late','working hours','working together',
  'my aunt','great aunt','aunt and','tin can','any more','any time','legal entity',
  'headphone jack','wireless headphones','recycle bin','recycled paper','freezing cold','weather forecasting',
  'told me','told him','told her','mortgage rates','my answer','already answered','please remember',
  'just remembered','cease fire','washing machine','tanning bed','anything else','my pockets',
  'waiver form','suspended sentence','western world','deny access','vanity fair','tested positive',
  'tested negative','twisted ankle','detailed report','relied on','eat supper','suppose so',
  'please contact','contacted me','contented smile','feasting on','retained control','regained control',
  'orient yourself','show solidarity','sorority house','magnetic polarity','toddler years',
  'two mortgages','two buckets','information booklets','pretend play','preceded by','with friends',
  'splendid idea','when will','identify yourself','playground swings','assigns tasks','ability to',
  'initiating contact','negotiating terms','teen years','from russia','visit tunisia',
  'musical instruments','scientific instruments','small increments','equal increments',
  'altimeter reading','attempted escape','garage door','parking garage','feel anxious',
  'anxious about','drop anchors','announce results','much annoyance','my annoyance',
  'keep promises','make promises','final answer','working hard','last lesson','next lesson'
]);
// Short phonetic spellings can also be deliberate shorthand. Require a matching
// neighbour in the phrase list and leave isolated forms unchanged.
export const spokenHints=new Map(Object.entries({
  wud:'would',kud:'could',agen:'again',rong:'wrong',sed:'said',gud:'good',kum:'come',hav:'have'
}));
// Reviewed spellings that the deletion index alone cannot distinguish.
// For a competing reading, wait for an explicit neighbouring phrase.
// Keep alternatives as whole words so the same rules run in both engines.
export const reviewedReadings=new Map(Object.entries({
  mssge:['message','massage'],
  intrements:['instruments','increments'],attemeter:['altimeter','attempted'],
  garech:['garage','gareth'],anchous:['anxious','anchors'],annoinse:['annoyance','announce'],
  decidily:['decidedly'],
  leaure:['leisure'],leasur:['leisure'],solmn:['solemn'],ciese:['cease'],
  michin:['machine'],deinate:['definite'],conditones:['conditions'],fihte:['fight'],
  pefor:['before'],mistry:['mystery'],
  wokin:['walking','working'],supoe:['supper','suppose'],bokets:['pockets','buckets','booklets'],
  eniy:['any','entity'],teine:['tin','teen','steiner'],headpons:['headphone','headphones'],
  recyld:['recycle','recycled'],contate:['contact','contacted','contented'],
  freasting:['freezing','forecasting','feasting'],auine:['aunt','pauline'],retand:['retained','regained'],
  ornt:['aunt','orient'],anhing:['anything','tanning'],
  tusia:['russia','tunisia'],solarity:['solidarity','sorority','polarity'],todle:['told','toddler'],
  morgags:['mortgage','mortgages'],aswere:['answer','answered'],aswerd:['answer','answered'],
  preded:['pretend','preceded'],wivr:['with','waiver'],spended:['splendid','suspended'],
  weten:['when','western'],denify:['deny','identify'],remeberd:['remember','remembered'],
  ssigs:['swings','assigns'],abity:['ability','vanity'],deiled:['relied','detailed'],
  notiating:['initiating','negotiating'],twstd:['tested','twisted'],
}));

const phraseStarts=new Map(), phraseEnds=new Map();
for(const expression of phrases){
  const [a,b]=expression.split(' ');
  if(a.length>=4)phraseEnds.set(b,[...(phraseEnds.get(b)||[]),a]);
  if(b.length>=4)phraseStarts.set(a,[...(phraseStarts.get(a)||[]),b]);
}
function usualPhrase(before,word,after) {
  if(word.length<3 || (!before&&!after))return '';
  const options=new Set(),combined=new Set();
  for(const candidate of [...(phraseStarts.get(before)||[]),...(phraseEnds.get(after)||[])]){
    if(spokenHints.get(word)===candidate){options.add(candidate);continue;}
    if(Math.abs(candidate.length-word.length)>2)continue;
    const edits=distance(candidate,word);
    if(edits===1)options.add(candidate);
    if(word.length>=4 && edits===2 && (twoMissing(word,candidate) ||
       word.length>=5 && candidate.length===word.length+1 && combinedEvidence(word,candidate,adjacentSwaps(word))>=2.5))
      combined.add(candidate);
  }
  if(options.size)return options.size===1?[...options][0]:'';
  return combined.size===1?[...combined][0]:'';
}
for(const word of ['shud','lern','laff','enof','bcak','llok','evry','thse','htis','tiem','whre','wich','wuld'])
  commonCorrections.set(word,spellings.get(word));

export function suffixSpelling(word) {
  return word.endsWith('icly') ? `${word.slice(0,-2)}ally` : null;
}

// A spoken ending can hide more than one letter. Only use these patterns
// when the full proposed spelling exists in the local vocabulary.
export const endingRules=[
  ['ys','ies'],['icle','ical'],['tion','ssion'],['shun','tion'],['shun','sion'],
  ['shun','ssion'],['ly','ally'],['ane','ain'],['sht','shed'],['cht','ched'],
];

function familiarEnding(word,dictionary){
  if(word.length<5)return;
  let choice;
  for(const [typed,ending] of endingRules){
    if(!word.endsWith(typed))continue;
    const stem=word.slice(0,-typed.length);
    if(typed==='ys' && (/[aeiou]$/.test(stem) || !dictionary.has(stem+'y')))continue;
    if(typed==='ly' && !dictionary.has(stem+'al'))continue;
    if(typed==='ane' && stem.length<3)continue;
    const candidate=stem+ending;
    if(!(dictionary.get(candidate)>=500000))continue;
    if(choice && choice!==candidate)return;
    choice=candidate;
  }
  return choice;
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

function oneMissing(from,to) {
  if(to.length!==from.length+1)return false;
  let i=0;
  while(i<from.length && from[i]===to[i])i++;
  return from.slice(i)===to.slice(i+1);
}

function twoMissing(word,target){
  if(target.length!==word.length+2)return false;
  let i=0;
  for(const c of target)if(c===word[i])i++;
  return i===word.length;
}

// Classify a pair of slips only after the distance check has established
// two edits. Reuse the short list of adjacent swaps from the first pass.
function combinedEvidence(word,target,swaps) {
  const delta=target.length-word.length;
  if(delta===1){
    for(const swap of swaps)if(oneMissing(swap,target))return 2.65;
    for(let i=0;i<target.length;i++)
      if(nearbyKeyChange(word,target.slice(0,i)+target.slice(i+1)))return .85;
  }else if(delta===-1){
    for(const swap of swaps)if(extraKeyEvidence(swap,target))return 2;
  }else if(delta===0){
    for(const swap of swaps){
      if(nearbyKeyChange(swap,target))return 1.7;
      // Holding a key can also displace the next letter.
      let j=0;
      while(j<swap.length && swap[j]===target[j])j++;
      if(j<swap.length && (swap[j]===swap[j-1] || swap[j]===swap[j+1]) &&
         swap.slice(j+1)===target.slice(j+1))return 1.7;
    }
  }else if(twoMissing(word,target))return .95;
  return 0;
}

function combinedChoice(word,items,swaps,spoken,previous) {
  const best=items[0];
  if(!best || word.length<5 || word.length>23 || best.shapeMatch)return;
  // Don't expand vowel-free chat shortcuts such as "srsly" and "plsss".
  if(word.length<=6 && !/[aeiou]/.test(word))return;
  if(best.moves===1 || best.moves===2){
    // A single swap can leave an equally plausible missing plural ending.
    // Restrict this clue to a misspelling after an explicit quantity.
    if(['two','three','four','five','many','several','both'].includes(previous)){
      const plural=items.find(item=>item.edits===2 && item.candidate===best.candidate+'s');
      if(plural && plural.frequency>=best.frequency/6)return plural;
    }
    if(best.moves===1)return;
  }
  const second=items[1];
  const clear=!second || best.spellingScore-second.spellingScore>=.35;
  if(best.edits===1 && (best.context || best.candidate.length>word.length || spoken?.candidate===best.candidate ||
     clear && (best.nearby || best.extraKey || best.frequency>=5000000 && best.candidate.length===word.length)))return;
  let first,clueForBest=0,score=-Infinity,runner=-Infinity;
  for(const item of items){
    if(item.edits!==2 || item.moves || item.frequency<900000)continue;
    const clue=combinedEvidence(word,item.candidate,swaps);
    if(!clue)continue;
    const weight=clue+.48*Math.log10(item.frequency/1000000)+item.context;
    if(weight>score){runner=score;score=weight;first=item;clueForBest=clue;}
    else runner=Math.max(runner,weight);
  }
  if(!first || score-runner<(clueForBest>=2.5?.12:.35))return;
  if(best.edits===1){
    if(clueForBest<2.5 || best.frequency>first.frequency*(clear?1.5:3))return;
  }
  if(best.context>first.context)return;
  if(best!==first && clear && (best.moves===2 && best.frequency>=10000000 ||
      spoken?.candidate===best.candidate && first.frequency<best.frequency*8))return;
  // Two missing letters, or a missing letter plus a nearby key, can be
  // unique even when the frequency-only favourite looks quite different.
  const intactEdges=word[0]===first.candidate[0] && word.at(-1)===first.candidate.at(-1);
  if(clueForBest<1 && runner===-Infinity && best.edits>1 && !best.moves && first.frequency>=1000000 &&
      (word.length>=6 || intactEdges) && !items.some(item=>item.edits===1) &&
      (best===first || best.soundDistance===undefined) &&
      (!spoken || spoken.candidate===first.candidate || spoken.soundDistance>2))return first;
  if(clueForBest<2.5 && best!==first && (best.moves || best.frequency>first.frequency*4))return;
  if(spoken && spoken.candidate!==first.candidate && spoken.soundDistance<=1 &&
      spoken.frequency>=first.frequency && (spoken.edits<=2 || clueForBest<2))return;
  if(clueForBest<2.5 && word.length<7 && best!==first && score<2.15)return;
  if(clueForBest<2.5 && best!==first && spoken?.candidate===best.candidate)return;
  if(score<(word.length===5?2.45:word.length===6?1.45:1.1))return;
  return first;
}

function spellingShape(word) {
  return word.replaceAll('ph','f').replace(/([a-z])\1+/g,'$1');
}

// The main search index contains only the 32,000 most frequent words.
// On an uncertain longer word, probe the full dictionary for one vowel,
// repeated letter or swap. Do not select among competing completions.
function uncommonSpelling(word,dictionary,swaps){
  if(word.length<7 || word.length>20)return;
  const found=new Set();
  const consider=candidate=>{
    if(candidate[0]===word[0] && dictionary.get(candidate)>=80000)found.add(candidate);
  };
  for(const candidate of swaps)consider(candidate);
  for(let i=1;i<=word.length && found.size<2;i++){
    const a=word.slice(0,i),b=word.slice(i),rest=b.slice(1);
    const vowel=b && 'aeiou'.includes(b[0]);
    if(vowel || (b && b[0]===a.at(-1)))consider(a+rest);
    consider(a+a.at(-1)+b);
    for(const c of 'aeiou'){
      consider(a+c+b);
      if(vowel)consider(a+c+rest);
    }
  }
  if(found.size===1)return [...found][0];
}

// Keep less common classroom vocabulary in the bounded candidate index.
// The terms still have to exist in the supplied local dictionary.
const classroom=new Set((
  'schoolwork classwork coursework textbook textbooks workbook workbooks homework assignments syllabus syllable syllables '+
  'punctuation apostrophe apostrophes homophone homophones adverb adverbs adjective adjectives nouns pronouns consonants '+
  'handwriting misspelling misspellings spelling dyslexia dyslexic dysgraphia dyscalculia timetable headteacher '+
  'geometry trigonometry algebra subtraction multiplication fractions decimals equations photosynthesis mitochondria '+
  'hypothesis microscope molecules geography bibliography citations paragraph paragraphs revision exams'
).split(' '));
export function spellingVocabulary(words){
  return Object.entries(words).map(([word,count])=>[word,classroom.has(word)?Math.max(count,2000000):count]);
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
  const dictionary=new Map(spellingVocabulary(words));
  const forms=spellingForms(words);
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

  // A correct first half gives a narrow set of endings. For a shuffle
  // require every letter, including repeats. For substitutions, count
  // nearby keys and reject a tie, even if one word is more frequent.
  function recoverEnding(word,candidates,items,swaps,spoken,proposed,hasExpansion){
    if(word.length<6)return;
    const prefix=word.slice(0,Math.ceil(word.length/2));
    // A slip on the last key cannot resolve two inflections of a stem
    // such as "produces" and "produced".
    const disputedEnding=choice=>choice.at(-1)!==word.at(-1) && items.some(item=>
      item.frequency>=1500000 && item.candidate!==choice && item.candidate.length===word.length &&
      item.candidate.slice(0,-1)===choice.slice(0,-1));
    const singles=items.filter(item=>item.edits===1);
    const current=items.find(item=>item.candidate===proposed);
    // If just the last two keys are suspect, two adjacent-key slips can
    // explain a familiar ending better than a distant penultimate key.
    if(!proposed && word.length>=8 && singles.length===1 && !singles[0].nearby &&
       singles[0].frequency<2000000 && singles[0].candidate.length===word.length &&
       singles[0].candidate.at(-1)===word.at(-1) && !spoken && !items[0].context){
      const stem=word.slice(0,-2);
      const endings=items.filter(item=>item.frequency>singles[0].frequency && item.candidate.length===word.length &&
        item.candidate.startsWith(stem) && qwertyNeighbors.get(word.at(-2))?.has(item.candidate.at(-2)) &&
        qwertyNeighbors.get(word.at(-1))?.has(item.candidate.at(-1)));
      const single=singles[0].candidate;
      if(single.startsWith(stem) && endings.length===1){
        if(single.endsWith('s') && dictionary.has(single.slice(0,-1)))return single;
        return endings[0].candidate;
      }
    }
    const leading=items[0];
    const exactTail=leading?.moves && leading.candidate.startsWith(prefix) && leading.frequency>=1500000;
    if(word.length>=8 && !proposed && exactTail && !leading.context &&
       (!singles.length || hasExpansion && singles.every(item=>item.frequency*4<leading.frequency)) &&
       !byLetterOrder.get(letterOrder(word))?.some(candidate=>candidate!==leading.candidate &&
          candidate.startsWith(prefix) && dictionary.get(candidate)>=900000))
      return leading.candidate;
    if(word.length>=8 && !singles.length && (!proposed || current?.edits===2 && !current.moves &&
       !current.shapeMatch && !current.context && combinedEvidence(word,proposed,swaps)<1.7)){
      const matches=(byLetterOrder.get(letterOrder(word))||[]).filter(candidate=>
        candidate.startsWith(prefix) && dictionary.get(candidate)>=900000);
      if(matches.length===1 && dictionary.get(matches[0])>=1500000 && !disputedEnding(matches[0]))return matches[0];
    }
    if(proposed || hasExpansion || items[0]?.context || spoken?.context)return;
    const soundAgrees=target=>!spoken || spoken.soundDistance>2 || spoken.candidate===target;
    const competing=items.some(item=>item.edits===2 && combinedEvidence(word,item.candidate,swaps)>0);
    if(singles.length){
      const [only]=singles;
      if(singles.length===1 && only===items[0] && !competing && !only.moves && only.frequency>=1500000 &&
         only.candidate.length===word.length && only.candidate[0]===word[0] &&
         only.candidate.at(-1)===word.at(-1) && soundAgrees(only.candidate))return only.candidate;
      return;
    }
    if(word.length<8 || competing)return;
    let choice,score=0,tied=false;
    for(const candidate of candidates){
      if(candidate.length!==word.length || !candidate.startsWith(prefix) || dictionary.get(candidate)<1500000)continue;
      let changes=0,near=0;
      for(let i=prefix.length;i<word.length;i++){
        if(candidate[i]===word[i])continue;
        if(++changes>2)break;
        if(qwertyNeighbors.get(word[i])?.has(candidate[i]))near++;
      }
      if(changes!==2 || !near)continue;
      if(near>score){choice=candidate;score=near;tied=false;}
      else if(near===score)tied=true;
    }
    // Equal-scoring regional variants (behavior/behaviour) can be indexed
    // in either order. The typed length resolves that tie.
    const top=choice && items.some(item=>item.candidate===choice && item.spellingScore===items[0].spellingScore);
    if(choice && !tied && !disputedEnding(choice) && soundAgrees(choice) &&
       (score===2 || top && (!spoken || choice===spoken.candidate)))return choice;
  }

  // Compare explanations for the *same* keys before discarding any of them.
  // Called only for a single ordered reconstruction with two gaps. A real
  // one-key omission, swap, neighbour or repeated key takes precedence.
  function intactFragment(word,target,singles,spoken,proposed,current,otherSlip,swapCount,currentClue,shorterSlip){
    if(singles.some(item=>item.moves || item.nearby || item.extraKey || item.candidate.length>word.length))return false;
    const competingSound=spoken && spoken.candidate!==target;
    if(!proposed){
      if(otherSlip)return !singles.length && spoken?.candidate===target && shorterSlip;
      if(!singles.length)return !competingSound || spoken.soundDistance>=2 ||
        ((spoken.candidate.length<word.length || word.length>=6 && spoken.candidate.length===word.length) &&
         word.at(-1)!==word.at(-2));
      // Four keys normally get only a one-edit search. Test a lost initial
      // as well when the shorter repairs disagree and none has key support.
      if(word.length!==4 || word[0]===target[0] || singles.length<2 ||
         (competingSound && spoken.soundDistance<=2) ||
         singles.some(item=>item.frequency>200000000 || item.candidate===spoken?.candidate))return false;
      return singles.every(item=>item.candidate.length===word.length && item.candidate.at(-1)===word.at(-1)) ||
        (target.at(-1)===word.at(-1) && singles.every(item=>item.candidate.length<word.length));
    }
    if(current?.moves || current?.shapeMatch)return false;
    if(!singles.length){
      // A distant sound match or an inferred slip that also changes the
      // onset is weaker than a reading that accounts for every letter.
      if(spoken?.candidate===proposed && spoken.soundDistance>=2 && !swapCount)return true;
      return currentClue===.85 && proposed.slice(0,2)!==word.slice(0,2) &&
        (!competingSound || spoken.soundDistance>2);
    }
    // Dropping an interior consonant needs evidence that it was accidental.
    // Preserve vowel mistakes, sound matches and common short words.
    if(current?.edits!==1 || proposed.length>=word.length || otherSlip || current.frequency>=50000000 ||
       word.startsWith(proposed) || word.endsWith(proposed) || (competingSound && spoken.soundDistance<2) ||
       (word.endsWith('ed') && proposed.endsWith('ed') && target.endsWith('ed')) ||
       singles.some(item=>item.soundDistance<=1))return false;
    let i=0;
    while(word[i]===proposed[i])i++;
    return !/[aeiou]/.test(word[i]);
  }

  // Removing two letters must leave every typed letter in order. Search
  // the existing prefix index, including four-letter fragments whose normal
  // edit budget is one. Don't relax that budget for arbitrary replacements.
  function recoverWord(word,previous,following,candidates,items,swaps,spoken,margin,proposed,preceding){
    if(word.length<4 || word.length>22)return;
    const shorthand=word.length<=6 && !/[aeiou]/.test(word) && (/y/.test(word)||/(.)\1\1/.test(word));
    const inPhrase=candidate=>Boolean(previous && pairs.has(previous+' '+candidate) ||
      following && pairs.has(candidate+' '+following));
    let expansion,frequency=0,count=0,phrase,phraseCount=0,recent,recentCount=0;
    const bridge=candidate=>previous && following && pairs.has(previous+' '+candidate) && pairs.has(candidate+' '+following);
    let linked,linkedCount=0;
    const nearbyWords=preceding.slice(-10,-1);
    for(const candidate of candidates){
      if(!twoMissing(word,candidate))continue;
      const n=dictionary.get(candidate);
      if(n<1500000)continue;
      count++;
      if(n>frequency){frequency=n;expansion=candidate;}
      if(inPhrase(candidate)){phrase=candidate;phraseCount++;}
      if(bridge(candidate)){linked=candidate;linkedCount++;}
      if(nearbyWords.includes(candidate)){recent=candidate;recentCount++;}
    }
    // A phrase can restore the gaps in "file sysm". Check both sides
    // and veto competing phrases, swaps and strong one-letter completions.
    // Extremely generic neighbours like "the" are poor tie-breakers.
    const supportedAt=limit=>phraseCount===1 &&
      (previous && pairs.has(previous+' '+phrase) && dictionary.get(previous)<limit ||
       following && pairs.has(phrase+' '+following) && dictionary.get(following)<limit);
    if(supportedAt(5000000000) && (!proposed || proposed.length<=word.length && !inPhrase(proposed)) &&
       (!shorthand || !proposed && supportedAt(1000000000) && /y/.test(word)) &&
       !items.some(item=>item.candidate!==phrase && (inPhrase(item.candidate) || item.moves ||
         item.edits===1 && (item.candidate.length>word.length && item.frequency*2>=dictionary.get(phrase) ||
           item.candidate===proposed && (item.extraKey || item.nearby || item.shapeMatch)))))
      return {word:phrase,contextSupported:true};
    if(shorthand){
      if(count===1 && !proposed && !spoken && word.length>=5 && expansion[0]===word[0] &&
         expansion.at(-1)===word.at(-1) && expansion.replace(/[aeiou]/g,'')===word &&
         !items.some(item=>item.edits===1 || item.edits===2 && item.candidate!==expansion &&
           combinedEvidence(word,item.candidate,swaps)))return {word:expansion,contextSupported:false};
      return;
    }
    // A word between two known neighbours has to explain BOTH pairs.
    // Do not let a distant substitution win on frequency when exactly
    // one neighbouring key fits. A swap or a dropped key can still veto it.
    if(previous && following){
      const singles=items.filter(item=>item.edits===1);
      const paired=singles.filter(item=>bridge(item.candidate));
      const keys=paired.filter(item=>item.nearby);
      const slip=singles.some(item=>item.moves || item.extraKey);
      // Specific pairs ("carbon monoxide") can settle a contest with
      // an accidental key. A common article alone cannot.
      const distinctive=previous!==following && (
        dictionary.get(previous)<200000000 && !singles.some(item=>pairs.has(previous+' '+item.candidate)) ||
        dictionary.get(following)<200000000 && !singles.some(item=>pairs.has(item.candidate+' '+following)));
      if(!paired.length && linkedCount===1 && ((!slip && !singles.some(item=>item.nearby)) ||
         distinctive && !singles.some(item=>item.moves)))
        return {word:linked,contextSupported:true};
      if(!slip && !linkedCount && keys.length===1 && paired.every(item=>item.candidate.length===word.length)){
        const key=keys[0].candidate;
        // An S may have moved from the end of a plural. If both forms
        // fit the same neighbours, don't silently drop its meaning.
        if(!word.includes('s') || key.includes('s') || !bridge(key+'s'))
          return {word:key,contextSupported:true,reason:'Nearby key and both neighbours'};
      }
    }
    // A four-letter word normally needs a large score margin. Let a
    // single clear keyboard neighbour win a closer race with distant keys.
    // Preserve alternatives such as a missing letter or a common swap.
    const top=items[0];
    if(!proposed && !count && word.length===4 && top?.nearby && top.frequency>=90000000 &&
       !top.context && !spoken?.context && !items.some(item=>item!==top && item.edits===1 &&
         (item.frequency>top.frequency*2 || item.nearby && item.frequency>=1500000 ||
          (item.moves || item.extraKey || item.candidate.length>word.length) && item.frequency>=5000000))){
      let compound=false;
      for(const value of candidates){
        if(value.length===5 && dictionary.get(value)>=25000000 && combinedEvidence(word,value,swaps)>=2.5){
          compound=true;
          break;
        }
      }
      if(!compound)return {word:top.candidate,contextSupported:false,reason:'Nearby key on QWERTY'};
    }
    const ending=recoverEnding(word,candidates,items,swaps,spoken,proposed,count>0);
    if(ending && ending!==proposed)return {word:ending,contextSupported:false,reason:'Matching letters'};
    if(!count)return;
    const current=items.find(item=>item.candidate===proposed);
    if(proposed && (current?.shapeMatch || current?.moves))return;
    // A phrase like "my home" should not discard both trailing keys
    // of "my homerk" when all six letters fit "homework".
    if(count===1 && current?.edits===2 && proposed.length===word.length-2 &&
       word.startsWith(proposed) && expansion.startsWith(proposed) && expansion.endsWith(word.slice(-2)))
      return {word:expansion,contextSupported:false};
    if(proposed && inPhrase(proposed))return;
    const singles=items.filter(item=>item.edits===1);
    const strongSingle=singles.some(item=>item.candidate.length>word.length || item.moves || item.nearby ||
      item.soundDistance<=1 || item.frequency>=5000000);
    let rival=false,otherSlip=0,strongerSwap=false,swapCount=0,currentClue=0,shorterSlip=false;
    for(const item of items){
      if(item.edits!==2 || item.candidate.length===word.length+2)continue;
      const clue=combinedEvidence(word,item.candidate,swaps);
      if(!clue)continue;
      otherSlip++;
      if(item.candidate.length<word.length)shorterSlip=true;
      if(clue>=1.7)swapCount++;
      if(item===current)currentClue=clue;
      if(clue>=1.7 ? item.frequency*8>frequency : item.frequency>frequency*8)rival=true;
      if(clue>=1.7 && item.frequency*2>frequency)strongerSwap=true;
    }
    if(count===1 && !items[0]?.context && !spoken?.context && !phraseCount &&
       intactFragment(word,expansion,singles,spoken,proposed,current,otherSlip,swapCount,currentClue,shorterSlip))
      return {word:expansion,contextSupported:false};
    if(proposed && !current || currentClue && (currentClue>=1.7 || current.frequency>=frequency))return;
    // Let an adjacent phrase settle a tie between expansions. A common
    // neighbour alone is weak evidence against a simpler spelling.
    const specific=supportedAt(1000000000);
    if(phraseCount===1 && !singles.some(item=>inPhrase(item.candidate)) &&
       (specific && !(current?.edits===1 && current.frequency>=commonSwapFrequency) ||
        !current && !strongerSwap && (!singles.length || !otherSlip && count>1)))return {word:phrase,contextSupported:true};
    if(proposed?.length===word.length+2 || items[0]?.context || spoken?.context)return;
    // Use only the already supplied sentence. A repeated word can break
    // a tie, but never override a correction or a competing recent word.
    if(!proposed && !phraseCount && recentCount===1 && !singles.some(item=>item.moves ||
       nearbyWords.includes(item.candidate)))return {word:recent,contextSupported:true};
    // Missing internal vowels can leave all consonants intact, e.g.
    // "scnce". Keep a nearby key, swap or convincing sound match ahead.
    const consonants=word.replace(/[aeiou]/g,'');
    if(current?.soundDistance<=2)return;
    if(count===1 && !rival && word.length>=5 && expansion[0]===word[0] && expansion.at(-1)===word.at(-1) &&
       expansion.replace(/[aeiou]/g,'')===consonants &&
       (!current || current.edits===1 && !current.nearby && proposed.length===word.length && current.frequency<=frequency*2) &&
       singles.every(item=>item===current || item.frequency*5<frequency))return {word:expansion,contextSupported:false};
    if(!proposed){
      // Weak substitutions and distant sound matches can hide a unique
      // ordered spelling. A direct keyboard slip still takes priority.
      const weakChoices=singles.length<=1 || (singles.length<=3 && !spoken && !otherSlip &&
        !singles.some(item=>item.nearby || item.extraKey) && singles.filter(item=>item.frequency>=10000000).length<2);
      if(count===1 && !strongerSwap && swapCount<=1 && otherSlip<=2 && weakChoices &&
         singles.every(item=>item.candidate.length<=word.length && !item.moves && !(item.soundDistance<=1) &&
           item.frequency<=frequency*(item.nearby || item.extraKey ? 1 : 1.5)) &&
         (!spoken || spoken.candidate===expansion || spoken.soundDistance>1))
        return {word:expansion,contextSupported:false};
      if(count!==1 || rival || strongSingle || phraseCount && singles.length && otherSlip)return;
      if(spoken && spoken.candidate!==expansion && spoken.soundDistance<=1 && spoken.frequency>=frequency)return;
    }else{
      // Don't overrule a swap, a matching pronunciation or a confident
      // single-key repair. Defer a close contest until the next word.
      if(current.edits===1){
        if(proposed.length>word.length || current.frequency>=commonSwapFrequency)return;
        if(singles.length>1 && margin<.7)return {word};
        if(current.extraKey || current.nearby || proposed.slice(0,-1)===word.slice(0,-1))return;
      }
      if(proposed.replace(/[aeiou]/g,'')===consonants)return;
      if(count!==1 || rival)return {word};
    }
    return {word:expansion,contextSupported:false};
  }

  // A common phrase is only one possible reading. A relative word can
  // introduce a clause ("the rocket that landed"). Require another clue
  // before preferring a two-letter expansion over one adjacent key.
  function phraseReading(word,local,preceding,right){
    if(!twoMissing(word,local))return local;
    const link=['that','which','when','where','who','whose'].find(candidate=>
      nearbyKeyChange(word,candidate) && dictionary.get(candidate)>dictionary.get(local));
    if(!link)return local;
    const left=preceding.at(-1);
    const earlier=preceding.at(-2)==='the'?preceding.at(-3):preceding.at(-2);
    const anchored=phrases.has(left+' '+local);
    const measured=['measure','measured','measuring','calculate','calculated','increase','increased',
      'reduce','reduced','adjust','monitor','maximum','minimum'].includes(earlier);
    if(anchored && (phrases.has(local+' '+right) || measured))return local;
    return link;
  }

  // Resolve only competing readings that the letters actually support.
  // An empty string requests another completed word. Undefined leaves the
  // ordinary spelling scorer in charge. Never scan past a sentence break.
  function sentenceReading(word,preceding,left,right,after){
    if(word.length!==3 && word.length!==4)return;
    const fits=target=>word.length===3?oneMissing(word,target):nearbyKeyChange(word,target);
    if(fits('than') && fits('then')){
      if(['and','back','by','just','only','since','until'].includes(left) ||
         (preceding.at(-2)==='if' && left==='so'))return 'then';
      if(['more','less'].includes(preceding.at(-2)) || (left.endsWith('er') && pairs.has(left+' than')) ||
         ['more','less','worse','rather','other','taller','clearer','cleaner','quicker',
          'heavier','easier','slower','sooner','cheaper'].includes(left))return 'than';
    }
    if(fits('want') && fits('went')){
      const recent=preceding.slice(-4);
      const past=recent.includes('yesterday') || recent.some((w,i)=>w==='last' &&
        ['night','week','month','year'].includes(recent[i+1]));
      if(['will','would','might','may','do','did',"don't","didn't"].includes(left))return 'want';
      if(!['i','we','they','you','he','she','it'].includes(left))return;
      if(!right)return '';
      const couldBeNegative=oneMissing(word,'wasnt') && ['i','he','she','it'].includes(left);
      // Both "went there" and "wasn't there" can fit. Don't reverse the meaning.
      if(couldBeNegative && right==='there')return '';
      if(['home','there','away','back','out','upstairs','downstairs','shopping'].includes(right))return 'went';
      // Only restore a negative when the typed letters include the n and t
      // and the subject and following word support the contraction.
      if(couldBeNegative &&
         (['sure','ready','able','clear','happy','wrong','easy','well','late','available','at','here'].includes(right) ||
          (right.endsWith('ing') && dictionary.has(right) && (pairs.has('was '+right) || right==='raining'))))return "wasn't";
      if(right!=='to')return;
      if(past)return 'went';
      // "to" alone fits both. A destination and an infinitive give
      // different readings. Only look at complete words in this window.
      const destination=after.toLowerCase().match(/^[ \t]+to[ \t]+([a-z]+)\b/);
      if(!destination)return '';
      const next=destination[1];
      const later=after.slice(destination[0].length).toLowerCase().match(/^[ \t]+([a-z]+)\b/)?.[1];
      if(later==='yesterday' || ['he','she','it'].includes(left))return 'went';
      if(next==='work')return later==='tomorrow'?'want':'';
      if(['the','a','an','my','our','his','her','their','your','school','class','college','university',
          'bed','church','town','hospital'].includes(next))return 'went';
      if(['can','will','should','please'].some(modal=>pairs.has(modal+' '+next)) ||
         ['study','finish','swim','dance','sleep'].includes(next))return 'want';
      if(pairs.has('at '+next) || pairs.has('in '+next))return 'went';
      return '';
    }
    if(word.startsWith('you') && nearbyKeyChange(word,'your')){
      const question=['can','could','would','will','shall','should','do','did','are','were','have'].includes(left);
      const object=['met','saw','see','told','asked','heard','called','miss','love'].includes(left);
      if(!right && (question || object || ['think','know','said','hope','that','if','when'].includes(left)))return '';
      if((question || object) && ['today','yesterday','tomorrow','here','there','again','at','in','on'].includes(right))
        return 'you';
      // In "can you phone me", phone is a verb. In "can your phone ring",
      // it is the thing ringing. Wait for the object before deciding.
      if(question && ['phone','message','text','email'].includes(right)){
        const next=after.toLowerCase().match(/^[ \t]+[a-z]+[ \t]+([a-z]+)\b/)?.[1];
        if(!next)return '';
        if(['me','him','her','them','us','my','your','their','our'].includes(next))return 'you';
        if(pairs.has(left+' '+next) || ['ring','receive','charge','connect'].includes(next))return 'your';
        return '';
      }
      if(['are','were','have','will','would','can','could','should','need','know'].includes(right) ||
         question && (right==='sure' || pairs.has('can '+right) || pairs.has('please '+right)))return 'you';
      if(pairs.has('your '+right) || ['homework','name','notes','teacher','sister','brother','classmates'].includes(right))
        return 'your';
      // A missing final letter may complete a noun (e.g. youth).
      if(!right)for(const ch of 'abcdefghijklmnopqrstuvwxyz')if(dictionary.get(word+ch)>=1500000)return '';
    }
  }

  function correctSpelling(original,before,after,profile,tentative) {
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
    if (slang.has(word)) return keep;
    if (/['’]/.test(word)) {
      const fix=commonCorrections.get(word.replaceAll('’',"'"));
      if(fix)return {word:matchCase(original,word.includes('’')?fix.replaceAll("'",'’'):fix),kind:'auto',suggestions:[],reason:'Swapped letters'};
      return keep;
    }
    const hyphenated=knownHyphens.get(word);
    if(hyphenated)return {word:matchCase(original,hyphenated),kind:'auto',suggestions:[],reason:'Added standard hyphens'};
    const precedingWords=before.toLowerCase().replaceAll('’',"'").split(/[.!?;:\r\n]/).at(-1).match(/[a-z]+(?:'[a-z]+)?/g)||[];
    // Missing neighbours must not contribute the literal word "undefined".
    const previousWord=precedingWords.at(-1)??'';
    // The dictionary records “am doing”. Treat “im” as “am” when scoring,
    // while leaving the user's actual text alone.
    const previous=previousWord==='im'||previousWord==="i'm"?'am':previousWord;
    const following=(after.toLowerCase().match(/^[ \t]+([a-z]+)\b/)||[])[1]??'';
    const observed=Object.hasOwn(profile.typingPatterns||{},word)?profile.typingPatterns[word]:null;
    const personal=observed?.count>=2 && canLearnEdit(word,observed.to)?observed.to:null;
    const common=commonCorrections.get(word) ?? forms.get(word);
    // A phrase like "could do" is not evidence for deleting a negative.
    if(common?.endsWith("n't"))
      return {word:matchCase(original,common),kind:'auto',suggestions:[],reason:'Restored a negative ending'};
    if(!personal && !commonCorrections.has(word)){
      const shortened=word.replace(/([aeiouyh])\1\1/,'$1$1');
      if(shortened!==word && (word.length<5 || !dictionary.has(shortened))){
        // Preserve emphasis. Only a known phrase and one adjacent key can
        // resolve a repeated final key, including after the following Space.
        if(!personal && word===original && word.length>=6 && /(.)\1\1$/.test(word)){
          const local=usualPhrase(previous,word,following);
          if(local && dictionary.has(local) && nearbyKeyChange(word,local))
            return {word:local,kind:'auto',suggestions:[],contextSupported:true,reason:'Familiar phrase'};
          return {...keep,kind:'review'};
        }
        return keep;
      }
      if(original.length<=5 && original===original.toUpperCase())return keep;
    }
    if(!personal && original===word){
      const readings=reviewedReadings.get(word);
      if(readings){
        const matches=readings.filter(candidate=>dictionary.has(candidate) && (readings.length===1 ||
          phrases.has(previous+' '+candidate) || phrases.has(candidate+' '+following)));
        if(matches.length===1)return {word:matches[0],kind:'auto',suggestions:[],contextSupported:readings.length>1,reason:'Reviewed spelling'};
        return {...keep,kind:'review'};
      }
      const reading=common?undefined:sentenceReading(word,precedingWords,previous,following,after);
      if(reading==='')return {...keep,kind:'review'};
      if(reading && dictionary.has(reading))
        return {word:reading,kind:'auto',suggestions:[],contextSupported:true,recheck:!following,reason:'Sentence context'};
      const local=usualPhrase(previous,word,following);
      if(local&&dictionary.has(local)){
        const choice=phraseReading(word,local,precedingWords,following);
        return {word:choice,kind:'auto',suggestions:[],contextSupported:true,recheck:choice!==local && !following,
          reason:choice===local?'Familiar phrase':'Nearby key in a clause'};
      }
      if(spokenHints.has(word) || (!following && ['thak','moring','wolking','helo'].includes(word)))
        return {...keep,kind:'review'};
    }
    if(!personal && original!==word && possibleNames.has(word))return keep;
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
    if(!personal && original===word){
      const ending=familiarEnding(word,dictionary);
      if(ending)return {word:ending,kind:'auto',suggestions:[],reason:'Familiar spelling ending'};
    }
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
    // A word shortened by one keystroke is easy to underestimate because
    // its competitors can be very short, much more frequent words.
    const omissions=new Set();
    const possiblePlural=word.endsWith('s')&&dictionary.get(word.slice(0,-1))>=25000000;
    if(word.length>=4 && !hasCommonSwap && !possiblePlural && (word.length>4 || /[aeiou]/.test(word)))for(const item of candidates){
      const count=dictionary.get(item);
      if (!count) continue;
      if ((count>=commonSwapFrequency && nearbyKeyChange(word,item)) ||
         (count>=5000000 && extraKeyEvidence(word,item)) ||
         (count>=250000000 && item.length===word.length && distance(word,item)===1)){
        omissions.clear();
        break;
      }
      if(item.length===word.length+1 && count>=(word.length===4?15000000:1500000)){
        let i=0;
        while(i<word.length && item[i]===word[i])i++;
        if(word.slice(i)===item.slice(i+1) && (word.length>4 || (i>0&&i<word.length)))omissions.add(item);
      }
    }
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
      const contextWeight=indirect && omissions.size && !(left&&right) ? .27 :
        indirect && commonInsertion && !(left&&right) ? .35 : indirect && hasCommonSwap ? .5 : 1;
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
      // Credit a single missing letter in a familiar word, especially in
      // the middle. Require a clear winner when multiple completions fit.
      const interior=candidate.startsWith(word)||candidate.endsWith(word)?0:.28;
      const completion=omissions.has(candidate) ? .26+interior+
        Math.min(.95,.48*Math.log10(frequency/1500000))+(omissions.size===1?.26:0) : 0;
      const spellingScore=baseSpellingScore+extraBonus+completion;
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
    const margin=runnerUp?best.spellingScore-runnerUp.spellingScore:10;
    const titleName=/^[A-Z][a-z]+$/.test(original);
    const safeTitleSwap=best?.moves===1 && best.frequency>=commonSwapFrequency && margin>=.85 && (!previous || best.context>=3.5);
    const reliableReorder=best?.moves===1 && best.frequency>=commonSwapFrequency && margin>=(word.length===3?.95:.6) ||
      best?.moves>1 && best.frequency>=10000000 && margin>=.8;
    const shortMatch=word.length===3 && best?.edits===1 && (
      best.candidate===shortDefault || (best.context>=3.5 && margin>=(shortDefault?.25:1.2)) ||
      (best.extraKey>0 && best.frequency>=25000000 && margin>=.7)
    );
    // A real spelling with a doubled letter is better evidence than two
    // independent key slips, even for infrequent words like "attentively".
    const alternative=!personal && original===word && !best?.context && !best?.moves && !best?.shapeMatch &&
      !spellingScores.some(item=>item.edits===1) && uncommonSpelling(word,dictionary,swaps);
    const closeMatch=()=>({word:alternative,kind:'auto',suggestions:[],recheck:!following,reason:'Close dictionary match'});
    if(alternative && spellingShape(word)===spellingShape(alternative))return closeMatch();
    const finish=result=>{
      if(personal || original!==word)return result;
      const pick=recoverWord(word,previous,following,ordinaryCandidates,spellingScores,swaps,spoken,margin,
        result.kind==='auto'?result.word:null,precedingWords);
      if(!pick){
        // A single generic neighbour should not displace a direct key
        // correction with a multi-edit guess. The original typo is still
        // available here, so check both pairs before revising our own edit.
        if(tentative && result.contextSupported && word.length>=4 && nearbyKeyChange(word,tentative) &&
           !twoMissing(word,result.word) && distance(word,result.word)>1 &&
           !(pairs.has(previous+' '+result.word) && pairs.has(result.word+' '+following)))
          return {...result,contextSupported:false};
        return result;
      }
      if(pick.word===word)return {...keep,kind:'review'};
      return {...pick,kind:'auto',suggestions:[],recheck:!following,reason:pick.reason||'Two missing letters'};
    };
    const combined=!personal && original===word && combinedChoice(word,spellingScores,swaps,spoken,previous);
    if(combined)return finish({word:combined.candidate,kind:'auto',suggestions:[],
      contextSupported:combined.context>=3.5,recheck:!following,reason:'Two typing slips'});
    // An infrequent word reached only by replacing an unrelated consonant
    // is a poor fallback for a compound error. Leave it for the next word.
    const weakSubstitution=best && !personal && word.length>=5 && best.edits===1 && best.candidate.length===word.length &&
      best.frequency<2000000 && !best.context && !best.nearby && !best.moves && !best.shapeMatch && best.soundDistance===undefined &&
      word.replace(/[aeiouy]/g,'')!==best.candidate.replace(/[aeiouy]/g,'');
    // Disagreeing initial consonants plus another unexplained edit can
    // replace an unfamiliar word with something completely unrelated.
    const weakOnset=best && !personal && best.edits===2 && !best.context && !best.moves && !best.shapeMatch &&
      best.soundDistance===undefined && best.candidate[0]!==word[0] && !/[aeiou]/.test(word[0]+best.candidate[0]) &&
      !combinedEvidence(word,best.candidate,swaps);
    const reliable=best && !weakSubstitution && !weakOnset && (!titleName || safeTitleSwap) && (
      best.personalMatch && margin>=.35 || reliableReorder || best.shapeMatch && margin>=.65 || shortMatch || word.length>3 && (
      best.edits===1 && margin>=(word.length<5?.85:.35) ||
      best.edits===2 && margin>=.8 && (word.length>=7 || best.context>=3.5) ||
      best.edits===3 && word.length>=10 && margin>=1.35
      )
    );
    const soundMargin=nextSpoken?spoken.phoneticScore-nextSpoken.phoneticScore:10;
    const spellingAgrees=spoken?.candidate===best?.candidate;
    const clearSound=spoken && soundMargin>=(spellingAgrees||spoken.context>=3.5?.75:1.2) &&
      !titleName &&
      (spoken.frequency>=3000000||spoken.context>=3.5||spellingAgrees&&spoken.frequency>=1500000) &&
      (spoken.soundDistance<=2 || spellingAgrees || spoken.context>=3.5 ||
        word.length>=7&&spoken.soundDistance<=3&&soundMargin>=1.2&&spoken.edits<=Math.max(word.length,spoken.candidate.length)*.5);
    // Keep established keyboard corrections when they have clear evidence.
    // A markedly different onset can reveal a misheard spelling instead.
    const misleadingSpelling=reliable && !personal && !best.moves && !best.shapeMatch && best.soundDistance===undefined &&
      best.candidate[0]!==word[0] && spoken?.frequency>=best.frequency*8 && spoken.soundDistance<=2;
    if(clearSound && (!reliable||misleadingSpelling)){
      // Let the next completed word disambiguate a sound-based guess.
      // The editor only revisits the untouched original near the caret,
      // and only replaces an earlier automatic fix with context evidence.
      return finish({word:matchCase(original,spoken.candidate),kind:'auto',suggestions:[],
        recheck:!following && !personal,reason:'Sounds like the intended word'});
    }
    if(alternative && (!spoken || spoken.soundDistance>2))return closeMatch();
    if(!best)return finish(original===word?{...keep,kind:'review',lookAhead:1}:keep);
    return finish({
      word:reliable?matchCase(original,best.candidate):original,
      kind:reliable?'auto':'suggest',
      suggestions:spellingScores.slice(0,3).map(s=>matchCase(original,s.candidate)),
      fromPattern:reliable && best.personalMatch,
      recheck:reliable&&!best.personalMatch&&!following&&Boolean(runnerUp)&&best.edits<=2,
      contextSupported:best.context>=3.5,
      reason:best.personalMatch?'Your typing pattern':best.context>0?'Spelling + nearby words':best.moves?'Swapped letters':best.extraKey?'Extra nearby key on QWERTY':best.nearby?'Nearby key on QWERTY':'Similar spelling'
    });
  }

  return { canLearnFrom, canLearnEdit, correct(original,before='',after='',profile={},tentative='') {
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
    const result=correctSpelling(original,before,after,profile,tentative);
    if (!/^[a-z][a-z'’]+$|^[a-z]$/.test(original) || profile.keep?.includes(original) ||
        /^[:.](?:\S|$)/.test(after) || sentenceContinues(before)) return result;
    const capitalized=result.word[0].toUpperCase()+result.word.slice(1);
    if(capitalized===result.word)return result;
    const recheck=result.recheck||result.kind==='review'||result.kind==='suggest';
    return {...result,word:capitalized,kind:'auto',recheck,reason:result.reason||'Capitalized a new sentence'};
  }, dictionarySize:dictionary.size, phraseCount:pairs.size };
}
