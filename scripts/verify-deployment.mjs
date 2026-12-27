import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {resolve} from 'node:path';
import {pathToFileURL} from 'node:url';
import {productionHeaders,verifyWebControls} from './web-security.mjs';

const digest=bytes=>createHash('sha256').update(bytes).digest('hex');
const maxBytes=8*1024*1024;
const forbiddenPaths=['/.git/config','/.env','/.openai/hosting.json','/windows/engine.cpp','/flowwrite-personal.tsv','/_headers'];

export function verifyHttpsHeaders(headers){
  for(const [name,value] of Object.entries(productionHeaders)){
    if(name==='Strict-Transport-Security'){
      const policy=headers.get(name)||'';
      const maxAge=/^\s*max-age=(\d+)(?:\s*;|\s*$)/i.exec(policy);
      assert.ok(maxAge && Number(maxAge[1])>=31536000 && /(?:^|;)\s*includeSubDomains\s*(?:;|$)/i.test(policy),
        'HSTS must cover at least one year and all subdomains');
    }else{
      assert.equal(headers.get(name),value,`Unexpected production header: ${name}`);
    }
  }
  assert.ok(!headers.has('access-control-allow-origin') && !headers.has('access-control-allow-credentials'),'Cross-origin resource sharing must be disabled');
  assert.ok(!headers.has('set-cookie'),'The public static application must not set session cookies');
}

async function request(origin,path,method='GET'){
  let url=new URL(path,origin);
  for(let redirects=0;redirects<=3;redirects++){
    const response=await fetch(url,{
      method,redirect:'manual',credentials:'omit',referrerPolicy:'no-referrer',
      signal:AbortSignal.timeout(15000)
    });
    if(response.status>=300&&response.status<400&&response.headers.has('location')){
      const next=new URL(response.headers.get('location'),url);
      await response.body?.cancel();
      assert.equal(next.origin,origin.origin,'Unexpected off-site redirect');
      assert.ok(!next.username&&!next.password&&!next.search&&!next.hash,'Unexpected redirect credentials or parameters');
      url=next;
      continue;
    }
    return response;
  }
  throw Error('Too many deployment redirects.');
}

async function responseBytes(response){
  const reader=response.body?.getReader();
  assert.ok(reader,'Expected a response body');
  const chunks=[];
  let total=0;
  try{
    for(;;){
      const {done,value}=await reader.read();
      if(done)break;
      total+=value.byteLength;
      if(total>maxBytes){await reader.cancel();throw Error('Deployment response exceeds the reviewed asset limit.');}
      chunks.push(value);
    }
  }finally{reader.releaseLock();}
  return Buffer.concat(chunks,total);
}

export async function verifyDeployment(site){
  const origin=new URL(site);
  assert.equal(origin.protocol,'https:','Use the approved HTTPS staging or production address');
  assert.ok(origin.pathname==='/'&&!origin.username&&!origin.password&&!origin.search&&!origin.hash,'Provide an HTTPS origin without a path, credentials or parameters');
  const assets=verifyWebControls();
  for(const [asset,expected] of assets){
    if(asset==='404.html')continue;
    const path=asset==='index.html'?'/':`/${asset}`;
    const response=await request(origin,path);
    assert.equal(response.status,200,`Unexpected status for ${asset}`);
    verifyHttpsHeaders(response.headers);
    assert.equal(digest(await responseBytes(response)),digest(expected),`Deployed content differs: ${asset}`);
  }
  for(const path of [...forbiddenPaths,'/flowwrite-security-missing-page']){
    const response=await request(origin,path);
    assert.ok(response.status===403||response.status===404,`An unexpected path is exposed: ${path}`);
    await response.body?.cancel();
  }
  const unsupported=await request(origin,'/','POST');
  assert.ok([403,404,405].includes(unsupported.status),'The static host accepted an unsupported method');
  await unsupported.body?.cancel();
  const head=await request(origin,'/','HEAD');
  assert.equal(head.status,200);
  verifyHttpsHeaders(head.headers);
  const plain=new URL(origin);
  plain.protocol='http:';
  const httpResponse=await fetch(plain,{redirect:'manual',credentials:'omit',signal:AbortSignal.timeout(15000)});
  assert.ok([301,302,307,308].includes(httpResponse.status),'Plain HTTP must redirect to HTTPS');
  const destination=new URL(httpResponse.headers.get('location')||'',plain);
  assert.equal(destination.origin,origin.origin,'HTTP must redirect to the approved HTTPS origin');
  await httpResponse.body?.cancel();
}

if(process.argv[1] && import.meta.url===pathToFileURL(resolve(process.argv[1])).href){
  if(process.argv.length!==3)throw Error('Provide the approved HTTPS deployment origin.');
  await verifyDeployment(process.argv[2]);
  console.log('HTTPS, exact static content, security response headers and blocked private paths verified.');
}
