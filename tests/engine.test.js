import test from 'node:test';
import assert from 'node:assert/strict';
import { createEngine } from '../dist/engine.js';

const words = {assignment: 5000000, intentionally: 3000000, changes: 2000000, continue: 4000000, school: 6000000, science: 5000000, friend: 7000000, receive: 3000000, definitely: 3000000, finish: 3000000, thought: 3000000, through: 9000000, phone: 10000000, pine: 9000000, phase: 2000000, phrase: 1000000, colour: 400000, color: 1000000, form: 9000000, from: 10000000, my: 20000000, the: 30000000};
const engine = createEngine({words, bigrams: {'mobile phone': 100000, 'tall pine': 100000}});

test('corrects the approved missing-letter example', () => {
  assert.equal(engine.correct('assigment', 'gonna mark this ').word, 'assignment');
});

test('handles inserted letters, transposition and two omitted letters', () => {
  for (const [typed, expected] of [['schoool','school'],['scinece','science'],['intentionallyy','intentionally'],['intentally','intentionally'],['chnages','changes'],['contiune','continue']]) {
    assert.equal(engine.correct(typed).word,expected, typed);
  }
});

test('uses the preceding phrase to distinguish equally close candidates', () => {
  assert.equal(engine.correct('phne','my mobile ').word,'phone');
  assert.equal(engine.correct('phne','a tall ').word,'pine');
});

test('preserves case, punctuation-independent slang, names and valid spellings', () => {
  assert.equal(engine.correct('ASSIGMENT').word,'ASSIGNMENT');
  assert.equal(engine.correct('Assigment').word,'Assignment');
  for (const word of ['gonna','rn','lol','tbh','colour','color','form','from','Zorvyn','Snapchat','iPad','xqzpl','https://school.example','name@example.com','@assigment']) {
    assert.equal(engine.correct(word).word,word,word);
  }
});

test('honours protected words and explicitly learned corrections', () => {
  const profile = {keep:['assigment'],pairs:{intenshonly:'intentionally'}};
  assert.equal(engine.correct('assigment','', '',profile).word,'assigment');
  assert.equal(engine.correct('intenshonly','', '',profile).word,'intentionally');
});

test('suggests rather than guessing when a short unknown word has close rivals', () => {
  assert.equal(engine.correct('phne').kind,'suggest');
  assert.equal(engine.correct('phne').word,'phne');
});

test('a QWERTY neighbor breaks a tie between equally likely single-letter edits', () => {
  const keyboardEngine = createEngine({words:{wild:9000000,word:9000000}});
  assert.equal(keyboardEngine.correct('wird').word, 'word');
});
