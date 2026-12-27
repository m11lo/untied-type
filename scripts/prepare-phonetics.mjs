import {readFile,writeFile} from 'node:fs/promises';
import {createHash} from 'node:crypto';
import {pronunciationCode,phoneCodes} from '../dist/phonetic.js';

const source='https://raw.githubusercontent.com/cmusphinx/cmudict/74790861f652b15e4ac49015a90074ad62a27690/';
const hashes={
  'cmudict.dict':'81917843c7f44ce2b094ac63873c2c7a4cf802040792c455ba3ca406891c3d22',
  'LICENSE':'bd4ce8e44170a5f9f481310ca85c51de3c4f851a65e679b40e603b143bd3542a'
};
async function load(path,remote){
  let bytes;
  if(path)bytes=await readFile(path);
  else {
    const response=await fetch(source+remote,{redirect:'error',signal:AbortSignal.timeout(30000)});
    if(!response.ok)throw Error(`CMUdict ${remote}: HTTP ${response.status}`);
    bytes=Buffer.from(await response.arrayBuffer());
  }
  if(createHash('sha256').update(bytes).digest('hex')!==hashes[remote])throw Error(`Integrity check failed: CMUdict ${remote}`);
  return bytes.toString('utf8');
}

const dictionaryFile=new URL('../dist/data/english.json',import.meta.url);
const data=JSON.parse(await readFile(dictionaryFile,'utf8'));
const [dictionary,license]=await Promise.all([load(process.argv[2],'cmudict.dict'),load(process.argv[3],'LICENSE')]);
const pronunciations=Object.create(null);
for(const line of dictionary.split(/\r?\n/)){
  const [entry,...phones]=line.split(/\s+/);
  const word=entry.replace(/\(\d+\)$/,'');
  if(!/^[a-z]{4,24}$/.test(word) || (data.words[word]||0)<350000)continue;
  const actualPhones=phones.slice(0,phones.indexOf('#')<0?phones.length:phones.indexOf('#'));
  if(!actualPhones.length || actualPhones.some(phone=>!Object.hasOwn(phoneCodes,phone.replace(/[012]$/,''))))continue;
  const code=pronunciationCode(actualPhones);
  const codes=pronunciations[word]??=[];
  if(!codes.includes(code))codes.push(code);
}
if(Object.keys(pronunciations).length<10000 || !license.includes('Carnegie Mellon University'))throw Error('Incomplete pronunciation data');
await writeFile(new URL('../dist/data/CMUDICT-LICENSE.txt',import.meta.url),license);
const json=JSON.stringify({...data,pronunciations});
await writeFile(dictionaryFile,json);
const digest=createHash('sha256').update(json).digest('hex');
await writeFile(new URL('../dist/data-integrity.js',import.meta.url),`// Generated from the reviewed dictionary.\nexport const dictionaryDigest = '${digest}';\n`);
console.log(`Pronunciations for ${Object.keys(pronunciations).length} words`);
