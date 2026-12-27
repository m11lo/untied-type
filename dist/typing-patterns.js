export const TYPING_KEY = 'flowwrite.typing-patterns.v1';
const MAX_PATTERNS = 10000;
const MAX_STORED_CHARS = 2_000_000;

const validWord = word => typeof word === 'string' && /^[a-z]{2,30}$/.test(word)
  && word !== 'constructor' && word !== 'prototype';

export function validatePatterns(entries) {
  if (!entries || (Object.getPrototypeOf(entries)!==Object.prototype &&
      Object.getPrototypeOf(entries)!==null)) throw Error('Invalid typing pattern backup.');
  const rows = Object.entries(entries);
  if (rows.length > MAX_PATTERNS) throw Error('This backup has too many typing patterns.');
  const clean = Object.create(null);
  for (const [from,value] of rows) {
    if (!value || (Object.getPrototypeOf(value)!==Object.prototype && Object.getPrototypeOf(value)!==null) ||
        !Object.hasOwn(value,'to') || !Object.hasOwn(value,'count') ||
        !validWord(from) || !validWord(value.to) || from === value.to || !Number.isInteger(value.count) ||
        value.count < 1 || value.count > 3) throw Error('Invalid typing pattern in this backup.');
    clean[from] = {to:value.to,count:value.count};
  }
  return clean;
}

export function loadPatterns(storage) {
  try {
    const raw = storage.getItem(TYPING_KEY);
    if(typeof raw==='string' && raw.length>MAX_STORED_CHARS)throw Error('Saved patterns exceed the storage limit.');
    return {patterns:raw ? validatePatterns(JSON.parse(raw)) : Object.create(null),error:false};
  } catch {
    return {patterns:Object.create(null),error:true};
  }
}

export function savePatterns(storage,patterns) {
  if (loadPatterns(storage).error) throw Error('Your saved typing patterns could not be read and were left untouched.');
  const clean = validatePatterns(patterns);
  storage.setItem(TYPING_KEY,JSON.stringify(clean));
  return clean;
}

export function recordPattern(patterns,from,to) {
  if (!validWord(from) || !validWord(to) || from === to) return patterns;
  if (!Object.hasOwn(patterns,from) && Object.keys(patterns).length >= MAX_PATTERNS) return patterns;
  const previous = patterns[from];
  const count = previous?.to === to ? Math.min(3,previous.count+1) : 1;
  if (previous?.to === to && previous.count === count) return patterns;
  return {...patterns,[from]:{to,count}};
}

export function removePattern(patterns,from,to) {
  if (!Object.hasOwn(patterns,from) || (to && patterns[from].to !== to)) return patterns;
  const next = {...patterns};
  delete next[from];
  return next;
}
