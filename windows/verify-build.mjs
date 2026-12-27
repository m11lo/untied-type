import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {readFile} from 'node:fs/promises';
import {join} from 'node:path';

const directory=process.argv[2];
if(!directory)throw Error('Provide the compiled Windows build directory.');
const dictionary=await readFile(join(directory,'flowwrite-dictionary.tsv'));
assert.ok(dictionary.length>0&&dictionary.length<=8*1024*1024,'Dictionary size is outside its limit');
assert.ok(!/^personal(?:-keep)?\t/m.test(dictionary.toString('utf8')),'Personal words must never be embedded in the base dictionary');
const installer=await readFile(new URL('./install-signed.ps1',import.meta.url),'utf8');
const digest=createHash('sha256').update(dictionary).digest('hex').toUpperCase();
assert.ok(installer.includes(`$expectedDigest = '${digest}'`),'The installer must pin the reviewed Windows dictionary');

for(const name of ['Flowwrite.dll','Flowwrite-setup.exe','engine-test.exe','tsf-probe.exe']){
  const bytes=await readFile(join(directory,name));
  assert.equal(bytes.toString('ascii',0,2),'MZ',`${name}: missing DOS header`);
  const pe=bytes.readUInt32LE(60);
  assert.equal(bytes.toString('ascii',pe,pe+4),'PE\0\0',`${name}: invalid PE header`);
  assert.equal(bytes.readUInt16LE(pe+4),0x8664,`${name}: unexpected architecture`);
  const optional=pe+24;
  assert.equal(bytes.readUInt16LE(optional),0x20b,`${name}: expected PE32+`);
  const protections=bytes.readUInt16LE(optional+70);
  assert.equal(protections&0x160,0x160,`${name}: ASLR, high-entropy ASLR or NX protection missing`);

  if(name==='Flowwrite.dll'){
    const sectionCount=bytes.readUInt16LE(pe+6);
    const firstSection=optional+bytes.readUInt16LE(pe+20);
    let found=false;
    for(let i=0;i<sectionCount;i++){
      const section=firstSection+i*40;
      const size=bytes.readUInt32LE(section+16);
      const offset=bytes.readUInt32LE(section+20);
      assert.ok(offset+size<=bytes.length,`${name}: invalid section bounds`);
      if(bytes.subarray(offset,offset+size).includes(dictionary)){
        const flags=bytes.readUInt32LE(section+36);
        assert.ok(flags&0x40000000,`${name}: dictionary section is unreadable`);
        assert.equal(flags&0xa0000000,0,`${name}: dictionary section must be read-only and non-executable`);
        found=true;
      }
    }
    assert.ok(found,`${name}: generated dictionary bytes were not embedded`);
  }
  console.log(`${name}: memory protections verified`);
}
