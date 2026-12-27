import {createHash} from 'node:crypto';
import assert from 'node:assert/strict';
import {mkdir,readFile,writeFile} from 'node:fs/promises';
import {join,resolve} from 'node:path';
import {fileURLToPath} from 'node:url';
import {verifyWebControls} from './web-security.mjs';

const root=fileURLToPath(new URL('../',import.meta.url));
const out=resolve(root,'qa','release-inventory');
const version=JSON.parse(await readFile(join(root,'package.json'),'utf8')).version;
const assets=verifyWebControls();
const digest=bytes=>createHash('sha256').update(bytes).digest('hex');
const license=id=>({license:{id}});
const data=[
  {
    'bom-ref':'symspell-words',type:'data',name:'SymSpell English word frequencies',
    version:'91fe939e9c1259813ee817e95239629c5badf8ec',
    hashes:[{alg:'SHA-256',content:'c604e1121e398ae7c7fbf777f11e0a0f2fa66eda932cb9fba1321466cf3acd7b'}],
    licenses:[license('MIT'),license('CC-BY-3.0')],
    externalReferences:[{type:'vcs',url:'https://github.com/wolfgarbe/SymSpell/tree/91fe939e9c1259813ee817e95239629c5badf8ec'}]
  },
  {
    'bom-ref':'symspell-bigrams',type:'data',name:'SymSpell English phrase frequencies',
    version:'91fe939e9c1259813ee817e95239629c5badf8ec',
    hashes:[{alg:'SHA-256',content:'fd892a160184101dd7ae807ac5a302d01fcea1c47304181a8ed7ed9c94545bcd'}],
    licenses:[license('MIT'),license('CC-BY-3.0')],
    externalReferences:[{type:'vcs',url:'https://github.com/wolfgarbe/SymSpell/tree/91fe939e9c1259813ee817e95239629c5badf8ec'}]
  },
  {
    'bom-ref':'cmudict',type:'data',name:'Carnegie Mellon pronunciation dictionary',
    version:'74790861f652b15e4ac49015a90074ad62a27690',
    hashes:[{alg:'SHA-256',content:'81917843c7f44ce2b094ac63873c2c7a4cf802040792c455ba3ca406891c3d22'}],
    licenses:[license('BSD-2-Clause')],
    externalReferences:[{type:'vcs',url:'https://github.com/cmusphinx/cmudict/tree/74790861f652b15e4ac49015a90074ad62a27690'}]
  },
  {
    'bom-ref':'flowwrite-dictionary',type:'data',name:'Untied Type reviewed English dictionary',
    version,hashes:[{alg:'SHA-256',content:digest(assets.get('data/english.json'))}],
    externalReferences:[{type:'documentation',url:'https://wordlist.aspell.net/'}],
    description:'Derived from the pinned word and phrase data and CMUdict. Upstream SCOWL, SymSpell, Google Books Ngram and CMUdict notices are retained.'
  }
];
const buildSources=await Promise.all(['scripts/prepare-data.mjs','scripts/prepare-phonetics.mjs'].map(path=>readFile(join(root,path),'utf8')));
for(const component of data.slice(0,3)){
  assert.ok(buildSources.some(source=>source.includes(component.version) &&
    component.hashes.every(hash=>source.includes(hash.content))),
    `The inventory is out of sync with the pinned source: ${component.name}`);
}
const bom={
  bomFormat:'CycloneDX',specVersion:'1.6',version:1,
  metadata:{component:{type:'application','bom-ref':'flowwrite',name:'Untied Type',version}},
  components:data,
  dependencies:[
    {ref:'flowwrite',dependsOn:['flowwrite-dictionary']},
    {ref:'flowwrite-dictionary',dependsOn:['symspell-words','symspell-bigrams','cmudict']},
    ...data.slice(0,3).map(component=>({ref:component['bom-ref'],dependsOn:[]}))
  ]
};
await mkdir(out,{recursive:true});
await writeFile(join(out,'runtime-sbom.cdx.json'),JSON.stringify(bom,null,2)+'\n');
await writeFile(join(out,'web-assets.sha256'),[...assets].map(([name,bytes])=>`${digest(bytes)}  ${name}`).join('\n')+'\n');
console.log('Created the reviewed runtime data inventory and exact web asset hashes under qa/release-inventory.');
