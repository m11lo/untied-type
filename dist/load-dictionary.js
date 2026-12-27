import {dictionaryDigest} from './data-integrity.js';

export async function loadDictionary(url, fetcher=fetch, subtle=globalThis.crypto?.subtle) {
  const maxBytes=8*1024*1024;
  if(!subtle)throw Error('Dictionary verification requires a secure browser context.');
  const controller=new AbortController();
  const timeout=setTimeout(()=>controller.abort(),15000);
  const chunks=[];
  let size=0;
  try {
    const response=await fetcher(url,{
      credentials:'omit',redirect:'error',mode:'same-origin',referrerPolicy:'no-referrer',
      signal:controller.signal
    });
    if(!response.ok || !response.body)throw Error('Dictionary unavailable.');
    const reader=response.body.getReader();
    try {
      for(;;){
        const {done,value}=await reader.read();
        if(done)break;
        size+=value.byteLength;
        if(size>maxBytes){await reader.cancel();throw Error('Dictionary is too large.');}
        chunks.push(value);
      }
    }finally{reader.releaseLock();}
  }finally{clearTimeout(timeout);}
  const bytes=new Uint8Array(size);
  let offset=0;
  for(const chunk of chunks){bytes.set(chunk,offset);offset+=chunk.byteLength;}
  const hash=await subtle.digest('SHA-256',bytes);
  const digest=Array.from(new Uint8Array(hash),b=>b.toString(16).padStart(2,'0')).join('');
  if(digest!==dictionaryDigest)throw Error('Dictionary integrity check failed.');
  return JSON.parse(new TextDecoder('utf-8',{fatal:true}).decode(bytes));
}
