import {lstat,mkdir,readFile,realpath,writeFile} from 'node:fs/promises';
import {createHash} from 'node:crypto';
import {dirname,join,relative,resolve,sep} from 'node:path';
import {fileURLToPath} from 'node:url';
import {verifyWebControls,publicAssets} from './web-security.mjs';
import {checkSource} from './release-privacy.mjs';

const root=await realpath(fileURLToPath(new URL('../',import.meta.url)));
const destination=resolve(root,'qa',`public-source-review-${Date.now()}`);
const files=[
  '.gitignore','.gitattributes','.github/dependabot.yml','.github/workflows/security.yml',
  'README.md','SECURITY.md','LICENSE','package.json','docs/security-release.md','docs/native-input-design.md','docs/preview.md',
  ...publicAssets.map(name=>`dist/${name}`),'dist/_headers',
  'scripts/prepare-data.mjs','scripts/prepare-phonetics.mjs','scripts/prepare-windows-pairs.mjs','scripts/serve.mjs','scripts/export-public-source.mjs',
  'scripts/web-security.mjs','scripts/verify-deployment.mjs','scripts/release-inventory.mjs','scripts/release-privacy.mjs',
  'tests/release-privacy.test.js',
  'tests/data.test.js','tests/editor.test.js','tests/engine.test.js','tests/live-space.test.js','tests/profile.test.js','tests/typing-patterns.test.js','tests/security.test.js',
  'qa/browser-personal.mjs','qa/browser-punctuation.mjs','qa/browser-phonetic.mjs','qa/browser-security.mjs','qa/browser/package.json','qa/browser/package-lock.json','qa/browser/eslint.config.mjs',
  'windows/README.md','windows/build.ps1','windows/engine.cpp','windows/engine.hpp','windows/engine_test.cpp','windows/exports.def',
  'windows/prepare-dictionary.mjs','windows/probe.cpp','windows/protocol.hpp','windows/registration.cpp','windows/run-wasi-test.mjs',
  'windows/tsf.cpp','windows/input_privacy.hpp','windows/phonetic.hpp','windows/fuzz_engine.cpp','windows/install-signed.ps1','windows/verify-build.mjs',
  'windows/personal-words.ps1','windows/Flowwrite-words.ps1','windows/Flowwrite-launch.js','windows/test-personal-words.ps1',
  'windows/create-desktop-shortcut.ps1','windows/flowwrite.ico','windows/wordmark.png','windows/prepare-private-signing.ps1','windows/sign-private-build.ps1'
];

// Review copies are intentionally separate from Git and deployment state.
const qa=dirname(destination);
if((await lstat(qa)).isSymbolicLink()||await realpath(qa)!==qa)throw Error('Release review folder is redirected.');
verifyWebControls();
const checked=new Map();
for(const name of files){
  const source=join(root,name);
  const canonical=await realpath(source);
  const info=await lstat(source);
  if(!info.isFile() || info.nlink!==1 || canonical!==source || !canonical.startsWith(root+sep) || info.size>8*1024*1024)throw Error(`Unsafe source path: ${name}`);
  const bytes=await readFile(canonical);
  if(bytes.length>8*1024*1024)throw Error(`Source file exceeds the review size limit: ${name}`);
  try { checkSource(name,bytes); }
  catch(error) { throw Error(`Review ${name} before export: ${error.message}`); }
  if(checked.has(name))throw Error('Duplicate release path.');
  checked.set(name,bytes);
}
// No partial copy is created if any of the privacy checks fail.
await mkdir(destination,{recursive:false});
const hashes=[];
for(const [name,bytes] of checked){
  const target=join(destination,name);
  await mkdir(dirname(target),{recursive:true});
  await writeFile(target,bytes,{flag:'wx'});
  const hash=createHash('sha256').update(bytes).digest('hex');
  if(createHash('sha256').update(await readFile(target)).digest('hex')!==hash)throw Error(`Review copy verification failed: ${name}`);
  hashes.push(`${hash}  ${name}`);
}
await writeFile(destination+'.sha256',hashes.join('\n')+'\n',{flag:'wx'});
console.log(`Created ${files.length} files in ${relative(root,destination)} for private release review.`);
console.log('Complete the security and licensing gates in docs/security-release.md before using this snapshot for publication.');
