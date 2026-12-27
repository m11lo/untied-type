import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import http from 'node:http';
import net from 'node:net';
import {loadDictionary} from '../dist/load-dictionary.js';
import {createAppServer} from '../scripts/serve.mjs';
import {mergeProfile,loadProfile,saveProfile,emptyProfile,STORAGE_KEY,validateProfile} from '../dist/profile.js';
import {loadPatterns,savePatterns,TYPING_KEY,validatePatterns} from '../dist/typing-patterns.js';
import {publicAssets,securityHeaders,productionHeaders,verifyWebControls} from '../scripts/web-security.mjs';
import {verifyHttpsHeaders} from '../scripts/verify-deployment.mjs';

test('reviewed dictionary is accepted; altered, oversized and insecure loads are rejected',async()=>{
  const contents=await readFile(new URL('../dist/data/english.json',import.meta.url));
  const data=await loadDictionary('local',async()=>new Response(contents));
  assert.equal(Object.keys(data.words).length,82834);
  const altered=Buffer.from(contents);
  altered[100]^=1;
  await assert.rejects(loadDictionary('local',async()=>new Response(altered)),/integrity/);
  await assert.rejects(loadDictionary('local',async()=>new Response(new Uint8Array(8*1024*1024+1))),/large/);
  await assert.rejects(loadDictionary('local',async()=>new Response(contents),null),/secure/);
  await loadDictionary('local',async(url,options)=>{
    assert.equal(options.credentials,'omit');
    assert.equal(options.redirect,'error');
    assert.equal(options.mode,'same-origin');
    assert.equal(options.referrerPolicy,'no-referrer');
    assert.ok(options.signal instanceof AbortSignal);
    return new Response(contents);
  });
});

test('local HTTP server limits methods, origins and served files',async()=>{
  const server=createAppServer();
  await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
  const port=server.address().port;
  try{
    const page=await fetch(`http://127.0.0.1:${port}/`);
    assert.equal(page.status,200);
    assert.match(page.headers.get('content-security-policy'),/frame-ancestors 'none'/);
    assert.equal(page.headers.get('x-content-type-options'),'nosniff');
    for(const [name,value] of Object.entries(securityHeaders))assert.equal(page.headers.get(name),value);
    assert.equal(page.headers.has('strict-transport-security'),false);
    assert.equal(page.headers.has('set-cookie'),false);
    const html=await page.text();
    assert.match(html,/<title>Untied Type /);
    assert.match(html,/src="\.\/wordmark\.png" alt="Untied Type"/);
    const wordmark=await fetch(`http://127.0.0.1:${port}/wordmark.png`);
    assert.equal(wordmark.headers.get('content-type'),'image/png');
    assert.deepEqual(Buffer.from(await wordmark.arrayBuffer()),await readFile(new URL('../windows/wordmark.png',import.meta.url)));
    for(const path of ['/../.git/config','/%2e%2e%2f.git%2fconfig','/data%2f..%2f..%2fREADME.md','/.openai/hosting.json','/windows/engine.cpp','/_headers','/.env','/flowwrite-personal.tsv','/package.json','/unknown']){
      assert.equal((await fetch(`http://127.0.0.1:${port}${path}`)).status,404);
    }
    assert.equal((await fetch(`http://127.0.0.1:${port}/`,{method:'POST'})).status,405);
    assert.equal((await fetch(`http://127.0.0.1:${port}/`,{method:'POST',body:'synthetic'})).status,400);
    const head=await fetch(`http://127.0.0.1:${port}/`,{method:'HEAD'});
    assert.equal(head.status,200);
    assert.equal((await head.arrayBuffer()).byteLength,0);
    const rejected=await new Promise((resolve,reject)=>{
      const request=http.get({host:'127.0.0.1',port,path:'/',headers:{Host:'untrusted.example'}},response=>{response.resume();resolve(response.statusCode);});
      request.on('error',reject);
    });
    assert.equal(rejected,403);
  }finally{await new Promise(resolve=>server.close(resolve));}
});

test('renaming the app keeps the existing browser profile and learning keys',()=>{
  assert.equal(STORAGE_KEY,'flowwrite.profile.v1');
  assert.equal(TYPING_KEY,'flowwrite.typing-patterns.v1');
});

test('deployment assets and policies are consistent, and insecure HTTPS configurations fail verification',()=>{
  assert.deepEqual([...verifyWebControls().keys()],publicAssets);
  const headers=new Headers(productionHeaders);
  verifyHttpsHeaders(headers);
  for(const name of Object.keys(productionHeaders)){
    const missing=new Headers(headers);missing.delete(name);
    assert.throws(()=>verifyHttpsHeaders(missing));
  }
  const insecure=new Headers(headers);insecure.set('Strict-Transport-Security','max-age=0');
  assert.throws(()=>verifyHttpsHeaders(insecure),/HSTS/);
  insecure.set('Strict-Transport-Security','max-age=31536000');
  assert.throws(()=>verifyHttpsHeaders(insecure),/HSTS/);
  insecure.set('Strict-Transport-Security','max-age=31536000; includeSubDomains');
  insecure.set('Access-Control-Allow-Origin','*');
  assert.throws(()=>verifyHttpsHeaders(insecure),/Cross-origin/);
  insecure.delete('Access-Control-Allow-Origin');
  insecure.set('Set-Cookie','synthetic=secret');
  assert.throws(()=>verifyHttpsHeaders(insecure),/must not set session cookies/);
});

function rawRequest(port,message){
  return new Promise((resolve,reject)=>{
    const socket=net.createConnection({host:'127.0.0.1',port},()=>socket.write(message));
    socket.setTimeout(3000,()=>socket.destroy(Error('Request timed out')));
    let response='';
    socket.on('data',chunk=>{
      response+=chunk.toString();
      if(response.includes('\r\n\r\n')){socket.destroy();resolve(response.split('\r\n')[0]);}
    });
    socket.on('error',reject);
    socket.on('end',()=>resolve(response.split('\r\n')[0]));
  });
}

test('local server rejects ambiguous HTTP framing, excess headers and absolute-form URLs',async()=>{
  const server=createAppServer();
  await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
  const port=server.address().port,host=`Host: 127.0.0.1:${port}\r\n`;
  try{
    assert.match(await rawRequest(port,`POST / HTTP/1.1\r\n${host}Content-Length: 4\r\nTransfer-Encoding: chunked\r\n\r\n0\r\n\r\n`),/400/);
    assert.match(await rawRequest(port,`GET / HTTP/1.1\r\n${host}X-Large: ${'x'.repeat(9000)}\r\n\r\n`),/431/);
    assert.match(await rawRequest(port,`GET http://127.0.0.1:${port}/ HTTP/1.1\r\n${host}\r\n`),/400/);
    assert.match(await rawRequest(port,`GET //index.html HTTP/1.1\r\n${host}\r\n`),/400/);
  }finally{await new Promise(resolve=>server.close(resolve));}
});

test('local server bounds bursts and recovers after the rate window',async()=>{
  const server=createAppServer({requestsPerSecond:2});
  await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
  const url=`http://127.0.0.1:${server.address().port}/`;
  try{
    for(let i=0;i<2;i++)assert.equal((await fetch(url)).status,200);
    const limited=await fetch(url);
    assert.equal(limited.status,429);
    assert.equal(limited.headers.get('retry-after'),'1');
    await new Promise(resolve=>setTimeout(resolve,1100));
    assert.equal((await fetch(url)).status,200);
  }finally{await new Promise(resolve=>server.close(resolve));}
});

test('security events record classifications without request paths, bodies or headers',async()=>{
  const events=[];
  const server=createAppServer({onSecurityEvent:event=>events.push(event)});
  await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
  const url=`http://127.0.0.1:${server.address().port}`;
  try{
    assert.equal((await fetch(url+'/synthetic-private-marker?token=synthetic-secret')).status,404);
    assert.equal((await fetch(url+'/',{method:'POST',body:'synthetic-private-body',headers:{'X-Private':'synthetic-header'}})).status,400);
    assert.deepEqual(events.map(event=>event.event),['unavailable_asset','unexpected_body']);
    for(const event of events){
      assert.deepEqual(Object.keys(event),['time','service','event','status','count']);
      assert.ok(event.time.endsWith('Z'));
    }
    assert.ok(!JSON.stringify(events).includes('synthetic'));
  }finally{await new Promise(resolve=>server.close(resolve));}
});

test('oversized or untrusted local preference records are rejected without overwriting storage',()=>{
  const data=new Map();
  const storage={getItem:key=>data.get(key)??null,setItem:(key,value)=>data.set(key,value)};
  const oversized=' '.repeat(2_000_001);
  storage.setItem(STORAGE_KEY,oversized);
  storage.setItem(TYPING_KEY,oversized);
  assert.ok(loadProfile(storage).error);
  assert.equal(saveProfile(storage,emptyProfile()).ok,false);
  assert.ok(loadPatterns(storage).error);
  assert.throws(()=>savePatterns(storage,{}));
  assert.equal(storage.getItem(STORAGE_KEY),oversized);
  assert.equal(storage.getItem(TYPING_KEY),oversized);
  assert.throws(()=>validateProfile(Object.create({version:1,keep:[],pairs:{}})));
  assert.throws(()=>validatePatterns({test:Object.create({to:'text',count:2})}));
  assert.equal(validateProfile({version:1,keep:[],pairs:{},updatedAt:'synthetic-private-content'}).updatedAt,null);
});

test('malformed preference mutations cannot introduce prototype keys or executable text',()=>{
  const cases=[null,true,42,[],{},'x','__proto__','constructor','prototype','<script>','x'.repeat(100),"ab\tcd"];
  let seed=2173;
  for(let i=0;i<1000;i++){
    seed=(Math.imul(seed,1664525)+1013904223)>>>0;
    const invalid=cases[seed%cases.length];
    const data={version:1,keep:[],pairs:{}};
    switch(i%4){
      case 0:data.keep=[invalid];break;
      case 1:data.pairs=JSON.parse('{"__proto__":"bad"}');break;
      case 2:data.pairs={valid:invalid};break;
      default:data.version=invalid;break;
    }
    let result;
    try {result=validateProfile(data);}catch{continue;}
    assert.ok(result.keep.every(word=>/^[a-z]+(?:['’][a-z]+)?$/.test(word)));
    assert.ok(Object.entries(result.pairs).every(([from,to])=>[from,to].every(word=>/^[a-z]+(?:['’][a-z]+)?$/.test(word))));
    assert.ok(!Object.hasOwn(result.pairs,'__proto__'));
  }
  assert.equal({}.polluted,undefined);
});

test('merged personal dictionaries cannot exceed their validated storage limit',()=>{
  const words=Array.from({length:10000},(_,i)=>'word'+String.fromCharCode(97+Math.floor(i/676),97+Math.floor(i/26)%26,97+i%26));
  assert.throws(()=>mergeProfile({version:1,keep:words,pairs:{}},{version:1,keep:['extra'],pairs:{}}),/too many/);
});
