import test from 'node:test';
import assert from 'node:assert/strict';
import { completedWord, applyChange, undoChange, protectedToken } from '../dist/editor.js';

test('finds only the finished word at the caret and preserves surrounding text',()=>{
  const text='gonna mark this assigment, rn';
  const range=completedWord(text,26);
  assert.equal(range.original,'assigment');
  const result=applyChange(text,26,range,'assignment');
  assert.equal(result.text,'gonna mark this assignment, rn');
  assert.equal(result.caret,27);
});
test('whole-text checks protect addresses and handles without skipping the next line',()=>{
  assert.equal(protectedToken('visit assigment.com now',6,15),true);
  const multiline='email me@assigment.test\nassigment';
  assert.equal(protectedToken(multiline,multiline.lastIndexOf('assigment'),multiline.length),false);
  assert.equal(protectedToken('my assigment, please',3,12),false);
  assert.equal(protectedToken('my @assigment please',4,13),true);
});
test('does not split URLs, emails, handles, apostrophes or unfinished words',()=>{
  for (const value of ['name@assigment.test ','https://assigment.com ','@assigment ','#assigment ','some_assigment ','assigment','dont\'','école ','café ']) assert.equal(completedWord(value,value.length),null,value);
});
test('live corrections leave query values and parenthesized URL paths intact',()=>{
  for(const text of ['https://example.test?q=aslo ','https://example.test/(thims) ','user@example.test?name=yonug,']){
    assert.equal(completedWord(text,text.length),null,text);
  }
  const normal='https://example.test/?q=aslo (thims) ';
  assert.equal(completedWord(normal,normal.length)?.original,'thims');
});
test('very long incomplete tokens and delimiter runs are ignored without scanning unrelated writing',()=>{
  const huge='a'.repeat(100_000);
  for(const text of [huge,`${huge}- `,`${huge} `,`word${' '.repeat(100_000)}`])assert.equal(completedWord(text,text.length),null);
  const text=`${huge}. assigment `;
  assert.equal(completedWord(text,text.length).original,'assigment');
  assert.equal(protectedToken(`${huge}.assigment`,huge.length+1,huge.length+10),true);
  assert.equal(completedWord("say don't ",10).original,"don't");
});
test('undo preserves later writing and refuses stale ranges',()=>{
  const r={start:3,end:12,original:'assigment'};
  const changed=applyChange('my assigment ',13,r,'assignment');
  const undone=undoChange(changed.text+'is ready',changed.change,changed.text.length+8);
  assert.equal(undone.text,'my assigment is ready');
  assert.equal(undoChange('different writing',changed.change,5).ok,false);
});
