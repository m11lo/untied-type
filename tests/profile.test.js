import test from 'node:test';
import assert from 'node:assert/strict';
import { emptyProfile, loadProfile, saveProfile, mergeProfile, learn, protect, STORAGE_KEY } from '../dist/profile.js';
function memory(){const data=new Map();return {getItem:k=>data.get(k)||null,setItem:(k,v)=>data.set(k,v)};}
test('explicit corrections and protected words survive save and reload',()=>{
  const storage=memory();
  const profile=protect(learn(emptyProfile(),'intenshonly','intentionally'),'zorbly');
  assert.equal(saveProfile(storage,profile).ok,true);
  const reloaded=loadProfile(storage).profile;
  assert.equal(reloaded.pairs.intenshonly,'intentionally');
  assert.ok(reloaded.keep.includes('zorbly'));
});
test('imports are additive and existing personal choices win conflicts',()=>{
  const local=learn(protect(emptyProfile(),'rn'),'helo','hello');
  const merged=mergeProfile(local,{version:1,keep:['gonna'],pairs:{helo:'help',freind:'friend'}});
  assert.deepEqual(new Set(merged.keep),new Set(['rn','gonna']));
  assert.equal(merged.pairs.helo,'hello');
  assert.equal(merged.pairs.freind,'friend');
});
test('corrupt or newer data is preserved and blocks overwriting',()=>{
  const storage=memory();
  storage.setItem(STORAGE_KEY,'{broken');
  assert.ok(loadProfile(storage).error);
  assert.equal(saveProfile(storage,emptyProfile()).ok,false);
  assert.equal(storage.getItem(STORAGE_KEY),'{broken');
  storage.setItem(STORAGE_KEY,JSON.stringify({version:2,keep:['saved']}));
  assert.ok(loadProfile(storage).error);
});
test('rejects invalid imports, prototype keys and non-word corrections',()=>{
  for(const payload of [{version:9}, {version:1,keep:['<script>'],pairs:{}}, JSON.parse('{"version":1,"keep":[],"pairs":{"__proto__":"oops"}}')]) assert.throws(()=>mergeProfile(emptyProfile(),payload));
  assert.throws(()=>learn(emptyProfile(),'hi','<script>'));
});
test('storage-denied errors are recoverable without a false saved state',()=>{
  const storage={getItem(){throw Error('disabled')},setItem(){throw Error('disabled')}};
  assert.ok(loadProfile(storage).error);
  assert.equal(saveProfile(storage,emptyProfile()).ok,false);
});
test('a later save preserves entries added by another tab',()=>{
  const storage=memory();
  saveProfile(storage,protect(emptyProfile(),'zorbly'));
  saveProfile(storage,learn(emptyProfile(),'helo','hello'));
  const result=loadProfile(storage).profile;
  assert.ok(result.keep.includes('zorbly'));
  assert.equal(result.pairs.helo,'hello');
});
test('explicit removal affects only its named record and can be restored by re-adding',()=>{
  const storage=memory();
  const profile=protect(protect(emptyProfile(),'zorbly'),'rn');
  saveProfile(storage,profile);
  const removed=saveProfile(storage,profile,{keep:'zorbly'}).profile;
  assert.deepEqual(removed.keep,['rn']);
  saveProfile(storage,protect(removed,'zorbly'));
  assert.deepEqual(new Set(loadProfile(storage).profile.keep),new Set(['rn','zorbly']));
});
