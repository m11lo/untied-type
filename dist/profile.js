export const STORAGE_KEY='flowwrite.profile.v1';
export const MAX_BACKUP_BYTES=2_000_000;
export function emptyProfile() { return {version:1,keep:[],pairs:{},updatedAt:null}; }
const blocked=new Set(['__proto__','constructor','prototype']);
const record=value=>!!value && typeof value==='object' &&
  (Object.getPrototypeOf(value)===Object.prototype || Object.getPrototypeOf(value)===null);
function word(value) {
  if (typeof value!=='string' || value.length>40 || !/^[a-z]+(?:['’][a-z]+)?$/i.test(value) || blocked.has(value.toLowerCase())) throw Error('Use one English word, without spaces or symbols.');
  return value.toLowerCase();
}
export function validateProfile(data) {
  if (!record(data) || !Object.hasOwn(data,'version') || data.version!==1 ||
      !Object.hasOwn(data,'keep') || !Array.isArray(data.keep) ||
      !Object.hasOwn(data,'pairs') || !record(data.pairs)) throw Error('This is not a supported Untied Type word backup.');
  if (data.keep.length>10000 || Object.keys(data.pairs).length>10000) throw Error('This backup has too many entries.');
  const keep=[...new Set(data.keep.map(word))];
  const pairs={};
  for (const [from,to] of Object.entries(data.pairs)) pairs[word(from)]=word(to);
  const updatedAt=typeof data.updatedAt==='string' && data.updatedAt.length<=32 &&
    /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}Z$/.test(data.updatedAt)?data.updatedAt:null;
  return {version:1,keep,pairs,updatedAt};
}
export function loadProfile(storage) {
  try {
    const raw=storage.getItem(STORAGE_KEY);
    if(typeof raw==='string' && raw.length>MAX_BACKUP_BYTES)throw Error('Saved words exceed the storage limit.');
    return {profile:raw?validateProfile(JSON.parse(raw)):emptyProfile(),error:null};
  } catch(error) {
    return {profile:emptyProfile(),error:'Your saved words could not be read. They have been left untouched. Export any new words before closing.'};
  }
}
export function mergeProfile(current,incoming) {
  const a=validateProfile(current), b=validateProfile(incoming);
  return validateProfile({version:1,keep:[...new Set([...a.keep,...b.keep])],pairs:{...b.pairs,...a.pairs},updatedAt:new Date().toISOString()});
}
export function saveProfile(storage,profile,remove={}) {
  try {
    const existing=loadProfile(storage);
    if(existing.error) return {ok:false,error:existing.error};
    const merged=mergeProfile(profile,existing.profile);
    if (remove.keep) merged.keep=merged.keep.filter(w=>w!==word(remove.keep));
    if (remove.pair) delete merged.pairs[word(remove.pair)];
    storage.setItem(STORAGE_KEY,JSON.stringify(merged));
    return {ok:true,profile:merged};
  } catch(error) {
    return {ok:false,error:'Words are only remembered for this visit. Browser storage is unavailable or full. Export a backup to keep them.'};
  }
}
export function learn(profile,from,to) {
  const a=word(from),b=word(to);
  if(a===b) throw Error('Use “Keep a word” when both spellings are the same.');
  const next=validateProfile(profile);
  next.pairs[a]=b;
  // An explicit learned correction takes the place of a prior keep choice for this word.
  next.keep=next.keep.filter(w=>w!==a);
  next.updatedAt=new Date().toISOString();
  return next;
}
export function protect(profile,value) {
  const next=validateProfile(profile);
  next.keep=[...new Set([...next.keep,word(value)])];
  next.updatedAt=new Date().toISOString();
  return next;
}
