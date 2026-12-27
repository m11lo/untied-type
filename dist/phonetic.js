// Compact phone codes retain vowels and distinguish consonant sounds.
// CMUdict supplies pronunciations of known words. These spelling rules
// estimate the same kind of code for an unfamiliar, sounded-out word.
export const phoneCodes = {
  AA:'o', AE:'a', AH:'a', AO:'o', AW:'u', AY:'i', EH:'e', ER:'aR',
  EY:'a', IH:'i', IY:'i', OW:'o', OY:'q', UH:'u', UW:'u',
  B:'B', CH:'C', D:'D', DH:'1', F:'F', G:'G', HH:'H', JH:'J', K:'K',
  L:'L', M:'M', N:'N', NG:'NG', P:'P', R:'R', S:'S', SH:'X',
  T:'T', TH:'0', V:'V', W:'W', Y:'Y', Z:'Z', ZH:'Q'
};

// Each rule contains the letters, their approximate sound, and its position.
export const soundRules = [
  ['tion','XaN','any'], ['sion','XaN','any'], ['cian','XaN','any'],
  ['ture','CaR','any'], ['tch','C','any'], ['dge','J','any'],
  ['eigh','a','any'], ['igh','i','any'], ['ph','F','any'], ['sh','X','any'],
  ['ch','C','any'], ['th','0','any'], ['wh','W','any'], ['qu','KW','any'],
  ['ck','K','any'], ['ng','NG','any'], ['kn','N','start'], ['gn','N','start'],
  ['wr','R','start'], ['ps','S','start'], ['pn','N','start'], ['mb','M','end'],
  ['le','aL','end'], ['ee','i','any'], ['ea','i','any'], ['ie','i','any'],
  ['ai','a','any'], ['ay','a','any'], ['oa','o','any'], ['oe','o','any'],
  ['oo','u','any'], ['ou','u','any'], ['ow','o','any'], ['oi','q','any'], ['oy','q','any'],
  ['ey','i','end'], ['ge','J','end'], ['ce','S','end'],
  ['c','S','soft'], ['g','J','soft'], ['c','K','any'], ['q','K','any'],
  ['j','J','any'], ['x','KS','any'], ['y','Y','start'], ['y','i','any'],
  ['e','','silent-end']
];

const isVowel = phone => 'aeiouq'.includes(phone);
const collapse = key => key.replace(/(.)\1+/g,'$1');
const skeleton = key => key.replace(/[aeiouq]/g,'');

export function pronunciationCode(phones) {
  return collapse(phones.map(phone=>phoneCodes[phone.replace(/[012]$/,'')]||'').join(''));
}

export function soundedOutCode(word) {
  let code='';
  for(let i=0;i<word.length;){
    const rule=soundRules.find(([letters,,position])=>{
      if(!word.startsWith(letters,i))return false;
      const end=i+letters.length===word.length;
      return position==='any' ||
        position==='start' && i===0 ||
        position==='end' && end ||
        position==='soft' && 'eiy'.includes(word[i+1]||'#') ||
        position==='silent-end' && end && i>=2 && !'aeiouy'.includes(word[i-1]);
    });
    if(rule){
      code+=rule[1];
      i+=rule[0].length;
    }else{
      code+=isVowel(word[i])?word[i]:word[i].toUpperCase();
      i++;
    }
  }
  return collapse(code);
}

// Distances use integer costs. Different vowel spellings are a frequent
// sound-based error; substitutions of unrelated consonants cost more.
const closeConsonants=['BP','DT','FV','GK','SZ','CX','JQ','MN','0T','1D'];
function phoneDistance(a,b) {
  const cost=phone=>isVowel(phone)?2:4;
  let row=[0];
  for(const phone of b)row.push(row.at(-1)+cost(phone));
  for(let i=0;i<a.length;i++){
    const next=[row[0]+cost(a[i])];
    for(let j=0;j<b.length;j++){
      const left=a[i], right=b[j];
      const substitution=left===right?0:
        isVowel(left)&&isVowel(right)?(left==='q'||right==='q'?3:1):
        closeConsonants.some(pair=>pair.includes(left)&&pair.includes(right))?2:4;
      next.push(Math.min(row[j+1]+cost(left),next[j]+cost(right),row[j]+substitution));
    }
    row=next;
  }
  return row.at(-1);
}

function fragments(key) {
  const keys=new Set([key]);
  if(key.length>=4)for(let i=0;i<key.length;i++)keys.add(key.slice(0,i)+key.slice(i+1));
  return keys;
}

export function buildSoundIndex(pronunciations,dictionary) {
  const index=new Map();
  for(const [word,codes] of Object.entries(pronunciations)){
    if(word.length<4 || (dictionary.get(word)||0)<350000)continue;
    for(const code of codes){
      const key=skeleton(code);
      if(key.length<2)continue;
      for(const fragment of fragments(key)){
        if(!index.has(fragment))index.set(fragment,[]);
        index.get(fragment).push({word,code,key});
      }
    }
  }
  return function candidates(word,editDistance) {
    const result=new Map();
    if(word.length<4 || !/[aeiou]/.test(word) || !index.size)return result;
    const code=soundedOutCode(word),key=skeleton(code);
    if(key.length<2)return result;
    const entries=new Set();
    for(const fragment of fragments(key))for(const item of index.get(fragment)||[])entries.add(item);
    for(const item of entries){
      const frequency=dictionary.get(item.word);
      const fuzzy=item.key!==key;
      if(fuzzy && (key.length<4 || frequency<1500000 || editDistance(key,item.key)>1))continue;
      const onsetPenalty=isVowel(code[0])===isVowel(item.code[0])?0:2;
      const soundDistance=phoneDistance(code,item.code)+onsetPenalty;
      if(soundDistance>(fuzzy?5:3))continue;
      const edits=editDistance(word,item.word);
      const length=Math.max(word.length,item.word.length);
      if(fuzzy ? edits>3 || edits/length>.44 : edits/length>.72)continue;
      const previous=result.get(item.word);
      if(previous===undefined || soundDistance<previous)result.set(item.word,soundDistance);
    }
    return result;
  };
}
