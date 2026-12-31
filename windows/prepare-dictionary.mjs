import {readFileSync, writeFileSync, statSync} from 'node:fs';
import {dirname, join} from 'node:path';
import {createHash} from 'node:crypto';
import {commonCorrections, contractions, endingRules, knownHyphens, phrases, qwertyNeighbors, reviewedReadings, sentenceAbbreviations, shortDefaults, slang, spokenHints, spellingVocabulary} from '../dist/engine.js';
import {validateProfile} from '../dist/profile.js';
import {soundRules} from '../dist/phonetic.js';
import {possibleNames,spellingForms} from '../dist/spellings.js';
import {dictionaryDigest} from '../dist/data-integrity.js';

if (process.argv.length < 3 || process.argv.length > 4) throw new Error('Provide the output dictionary path and, optionally, a Flowwrite word backup path.');
if (process.argv[3] && statSync(process.argv[3]).size > 2_000_000) throw Error('Choose a Flowwrite JSON backup smaller than 2 MB.');
const backup=process.argv[3] ? validateProfile(JSON.parse(readFileSync(process.argv[3],'utf8').replace(/^\uFEFF/,''))) : null;
const nativeWord=word=>word.replaceAll('’',"'");

const dictionaryBytes=readFileSync(new URL('../dist/data/english.json', import.meta.url));
if(createHash('sha256').update(dictionaryBytes).digest('hex')!==dictionaryDigest)throw Error('Reviewed English dictionary integrity check failed');
const {words, bigrams, pronunciations={}} = JSON.parse(dictionaryBytes.toString('utf8'));
const ranked = spellingVocabulary(words).sort((a, b) => b[1] - a[1]);
const lines = [
  ...ranked.map(([word, count]) => `word\t${word}\t${count}`),
  ...Object.entries(bigrams).map(([pair, count]) => `pair\t${pair}\t${count}`),
  ...[...phrases].map(phrase=>'hint\t'+phrase.replace(' ','\t')),
  ...[...spokenHints].map(([key,target])=>'spoken-hint\t'+key+'\t'+target),
  ...[...reviewedReadings].map(([key,targets])=>'reading\t'+key+'\t'+targets.join(',')),
  ...endingRules.map(([key,target])=>'ending\t'+key+'\t'+target),
  ...soundRules.map(([letters,sound,position])=>`sound-rule\t${letters}\t${sound}\t${position}`),
  ...Object.entries(pronunciations).flatMap(([word,codes])=>codes.map(code=>`pronunciation\t${word}\t${code}`)),
  ...[...commonCorrections].map(([word, correction]) => `fix\t${word}\t${correction}`),
  ...[...spellingForms(words)].filter(([word])=>!commonCorrections.has(word)).map(([word,target])=>'fix\t'+word+'\t'+target),
  ...[...possibleNames].map(word=>'name\t'+word+'\t'),
  ...[...slang].map(word => `keep\t${word}\t`),
  ...[...sentenceAbbreviations].map(word => `abbreviation\t${word}\t`),
  ...[...contractions].map(([word, replacement]) => `contraction\t${word}\t${replacement}`),
  ...[...knownHyphens].map(([word, replacement]) => `hyphen\t${word}\t${replacement}`),
  ...[...qwertyNeighbors].map(([key, neighbors]) => `keys\t${key}\t${[...neighbors].join('')}`),
  ...[...shortDefaults].map(([word, replacement]) => `short\t${word}\t${replacement}`),
];
if (backup) {
  const personal = [];
  for (const word of backup.keep) personal.push(`personal-keep\t${nativeWord(word)}\t`);
  for (const [from,to] of Object.entries(backup.pairs)) personal.push(`personal\t${nativeWord(from)}\t${nativeWord(to)}`);
  writeFileSync(join(dirname(process.argv[2]), 'flowwrite-personal.tsv'), personal.length ? personal.join('\n') + '\n' : '');
}
writeFileSync(process.argv[2], lines.join('\n') + '\n');
