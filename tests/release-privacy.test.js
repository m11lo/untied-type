import test from 'node:test';
import assert from 'node:assert/strict';
import {checkSource} from '../scripts/release-privacy.mjs';

test('private paths, generated profiles and signing data cannot be included in the review copy',()=>{
  for(const name of ['../test.js','a//b','/root','a\\b','.git/config','.openai/hosting.json','.env.local',
    'qa/test.pfx','words.ACL','words.tsv','sign.pem','debug.pdb','app.dll','app.exe','untied-type-words-1.json']){
    assert.throws(()=>checkSource(name,Buffer.from('sample')),/unexpected source path/);
  }
  assert.throws(()=>checkSource('dist/wordmark.png',Buffer.from('sample')),/metadata review/);
});

test('release checks reject private markers without echoing their contents',()=>{
  const secret='examplemarker';
  for(const example of [['C:', 'Users',secret].join('/'),['','home',secret,'doc'].join('/'),
    ['personal',secret,'word'].join('\t'),secret+'@'+'private.tld',
    'https://' + secret + ':sample@private.invalid', secret+'\0',secret+'\u202e',
    ['-----BEGIN','PRIVATE','KEY-----'].join(' ')]){
    assert.throws(()=>checkSource('README.md',Buffer.from(example)),error=>!error.message.includes(secret));
  }
  assert.doesNotThrow(()=>checkSource('tests/editor.test.js',Buffer.from('demo@example.test')));
  assert.throws(()=>checkSource('README.md',Buffer.from([0xff,0xff])));
});
