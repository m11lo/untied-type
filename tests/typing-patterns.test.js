import test from 'node:test';
import assert from 'node:assert/strict';
import {TYPING_KEY,loadPatterns,savePatterns,recordPattern,removePattern,validatePatterns} from '../dist/typing-patterns.js';
import {STORAGE_KEY} from '../dist/profile.js';

function memory(){
  const data = new Map();
  return {getItem:key=>data.get(key)??null,setItem:(key,value)=>data.set(key,value)};
}

test('records independent corrections, survives reload and leaves earlier personal words intact',()=>{
  const storage=memory();
  const original='{"version":1,"keep":["gonna"],"pairs":{"omw":"onmyway"}}';
  storage.setItem(STORAGE_KEY,original);
  savePatterns(storage,recordPattern({},'tryping','typing'));
  assert.equal(loadPatterns(storage).patterns.tryping.count,1);
  savePatterns(storage,recordPattern(loadPatterns(storage).patterns,'tryping','typing'));
  assert.deepEqual(loadPatterns(storage).patterns.tryping,{to:'typing',count:2});
  assert.equal(storage.getItem(STORAGE_KEY),original);
});

test('a different manual fix resets the evidence and undo can remove just one matching pattern',()=>{
  let patterns=recordPattern({tryping:{to:'typing',count:2},frty:{to:'forty',count:2}},'tryping','trying');
  assert.deepEqual(patterns.tryping,{to:'trying',count:1});
  assert.equal(removePattern(patterns,'tryping','typing'),patterns);
  patterns=removePattern(patterns,'tryping','trying');
  assert.equal(Object.hasOwn(patterns,'tryping'),false);
  assert.deepEqual(patterns.frty,{to:'forty',count:2});
});

test('malformed pattern data is preserved, and backup validation rejects unrelated content',()=>{
  const storage=memory();
  storage.setItem(TYPING_KEY,'{broken');
  assert.throws(()=>savePatterns(storage,{}));
  assert.equal(storage.getItem(TYPING_KEY),'{broken');
  assert.throws(()=>validatePatterns({frty:{to:'i went home',count:2}}));
  assert.throws(()=>validatePatterns(JSON.parse('{"__proto__":{"to":"forty","count":2}}')));
});
