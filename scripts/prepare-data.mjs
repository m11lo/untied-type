import { mkdir, writeFile } from 'node:fs/promises';
import { createHash } from 'node:crypto';
const base = 'https://raw.githubusercontent.com/wolfgarbe/SymSpell/91fe939e9c1259813ee817e95239629c5badf8ec/';
const hashes = {
  'SymSpell/frequency_dictionary_en_82_765.txt':'c604e1121e398ae7c7fbf777f11e0a0f2fa66eda932cb9fba1321466cf3acd7b',
  'SymSpell/frequency_bigramdictionary_en_243_342.txt':'fd892a160184101dd7ae807ac5a302d01fcea1c47304181a8ed7ed9c94545bcd',
  'LICENSE':'858e5c7e7a38824f33cf466719509884f2ee5e35992dbfce377fec0656545814'
};
const fetchText = async path => {
  const res = await fetch(base + path, {redirect:'error', signal:AbortSignal.timeout(30000)});
  if (!res.ok) throw new Error(`${path}: HTTP ${res.status}`);
  const bytes = Buffer.from(await res.arrayBuffer());
  if (createHash('sha256').update(bytes).digest('hex') !== hashes[path]) throw Error(`Integrity check failed: ${path}`);
  return bytes.toString('utf8');
};
const [wordText, pairText, license] = await Promise.all([
  fetchText('SymSpell/frequency_dictionary_en_82_765.txt'),
  fetchText('SymSpell/frequency_bigramdictionary_en_243_342.txt'),
  fetchText('LICENSE')
]);
const words = Object.fromEntries(wordText.trim().split(/\r?\n/).map(line => line.split(/\s+/)).filter(([w,n]) => /^[a-z]+(?:'[a-z]+)?$/.test(w) && Number(n) > 0).map(([w,n]) => [w, Number(n)]));
const pairs = pairText.trim().split(/\r?\n/).map(line => line.split(/\s+/)).filter(([a,b,n]) => /^[a-z]+$/.test(a) && /^[a-z]+$/.test(b) && words[a] && words[b] && Number(n) > 0).map(([a,b,n]) => [`${a} ${b}`, Number(n)]).sort((a,b) => b[1]-a[1]).slice(0,60000);
await mkdir('dist/data', {recursive:true});
await writeFile('dist/data/english.json', JSON.stringify({words,bigrams:Object.fromEntries(pairs)}));
await writeFile('dist/data/SYMSPELL-LICENSE.txt', license);
await import('./prepare-phonetics.mjs');
console.log(JSON.stringify({words:Object.keys(words).length,bigrams:pairs.length,bytes:Buffer.byteLength(JSON.stringify({words,bigrams:Object.fromEntries(pairs)}))}));
