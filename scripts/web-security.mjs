import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {lstatSync, readFileSync, readdirSync, realpathSync, writeFileSync} from 'node:fs';
import {join, relative, resolve, sep} from 'node:path';
import {fileURLToPath, pathToFileURL} from 'node:url';

export const webRoot=fileURLToPath(new URL('../dist/',import.meta.url));
export const publicAssets=Object.freeze([
  'index.html','credits.html','404.html','app.js','engine.js','spellings.js','editor.js',
  'profile.js','typing-patterns.js','phonetic.js','load-dictionary.js',
  'data-integrity.js','styles.css','icon.svg','wordmark.png','data/english.json',
  'data/SCOWL-README.txt','data/SYMSPELL-LICENSE.txt','data/CMUDICT-LICENSE.txt'
]);
const maxAssetBytes=8*1024*1024;
const policy=[
  "default-src 'none'", "script-src 'self'", "script-src-attr 'none'",
  "style-src 'self'", "style-src-attr 'none'", "img-src 'self'",
  "connect-src 'self'", "object-src 'none'", "base-uri 'none'",
  "form-action 'none'", "worker-src 'none'",
  "require-trusted-types-for 'script'", "trusted-types 'none'"
];
export const securityHeaders=Object.freeze({
  'Content-Security-Policy':[...policy,"frame-ancestors 'none'"].join('; '),
  'X-Content-Type-Options':'nosniff',
  'X-Frame-Options':'DENY',
  'Referrer-Policy':'no-referrer',
  'Permissions-Policy':'accelerometer=(), camera=(), display-capture=(), geolocation=(), gyroscope=(), microphone=(), payment=(), usb=()',
  'Cross-Origin-Opener-Policy':'same-origin',
  'Cross-Origin-Resource-Policy':'same-origin',
  'X-DNS-Prefetch-Control':'off',
  'Cache-Control':'no-cache'
});
export const productionHeaders=Object.freeze({
  ...securityHeaders,
  'Strict-Transport-Security':'max-age=31536000; includeSubDomains'
});
const hostingHeaders=()=> '/*\n'+Object.entries(productionHeaders).map(([name,value])=>`  ${name}: ${value}\n`).join('')+
  '  ! Access-Control-Allow-Origin\n  ! Access-Control-Allow-Credentials\n';

function listFiles(root,dir=root){
  return readdirSync(dir,{withFileTypes:true}).flatMap(entry=>{
    const path=join(dir,entry.name);
    if(entry.isDirectory())return listFiles(root,path);
    if(!entry.isFile() || entry.isSymbolicLink())throw Error('The deployment folder contains a redirected or non-regular file.');
    return [relative(root,path).split(sep).join('/')];
  });
}

export function readWebAssets(directory=webRoot){
  const resolved=resolve(directory);
  if(lstatSync(resolved).isSymbolicLink())throw Error('The deployment folder is redirected.');
  const root=realpathSync(resolved);
  assert.deepEqual(listFiles(root).sort(),[...publicAssets,'_headers'].sort(),'Unexpected or missing deployment assets');
  const assets=new Map();
  for(const name of publicAssets){
    const path=join(root,name);
    const info=lstatSync(path);
    if(!info.isFile() || info.isSymbolicLink() || realpathSync(path)!==path || info.size>maxAssetBytes){
      throw Error(`Invalid deployment asset: ${name}`);
    }
    const bytes=readFileSync(path);
    if(bytes.length>maxAssetBytes)throw Error(`Deployment asset exceeds size limit: ${name}`);
    assets.set(name,bytes);
  }
  return assets;
}

function integrity(path){
  return 'sha384-'+createHash('sha384').update(readFileSync(path)).digest('base64');
}

function expectedHtml(name){
  const path=join(webRoot,name);
  const original=readFileSync(path,'utf8');
  assert.equal((original.match(/<meta http-equiv="Content-Security-Policy"/gi)||[]).length,1,`Expected exactly one CSP meta element in ${name}`);
  assert.equal((original.match(/<script\b/gi)||[]).length,name==='index.html'?1:0,`Unexpected script element in ${name}`);
  assert.ok(!/<[a-z][^>]*\son[a-z]+\s*=/i.test(original),`Inline event handler in ${name}`);
  const pagePolicy=name==='index.html'?policy:policy.map(directive=>
    directive==="script-src 'self'"?"script-src 'none'":
      directive==="connect-src 'self'"?"connect-src 'none'":directive);
  let html=original.replace(/<meta http-equiv="Content-Security-Policy" content="[^"]*">/,
    `<meta http-equiv="Content-Security-Policy" content="${pagePolicy.join('; ')}">`);
  assert.ok(html.includes(`content="${pagePolicy.join('; ')}"`),'Expected the existing early CSP meta element');
  const style=integrity(join(webRoot,'styles.css'));
  html=html.replace(/<link rel="stylesheet" href="(?:\.\/|\/)styles\.css"(?: integrity="[^"]*")?>/,
    `<link rel="stylesheet" href="${name==='404.html'?'/':'./'}styles.css" integrity="${style}">`);
  assert.ok(html.includes(`integrity="${style}"`),`Missing stylesheet in ${name}`);
  if(name==='index.html'){
    const script=integrity(join(webRoot,'app.js'));
    html=html.replace(/<script type="module" src="\.\/app\.js(?:\?v=\d+)?"(?: integrity="[^"]*")?><\/script>/,
      match=>match.replace(/(?: integrity="[^"]*")?><\/script>/,` integrity="${script}"></script>`));
    assert.ok(html.includes(`integrity="${script}"`),'Missing Untied Type entry module');
  }
  return {path,original,html};
}

export function verifyWebControls(){
  assert.equal(readFileSync(join(webRoot,'_headers'),'utf8').replaceAll('\r\n','\n'),hostingHeaders(),'Deployment headers are stale');
  for(const name of ['index.html','credits.html','404.html']){
    const {original,html}=expectedHtml(name);
    assert.equal(original,html,`Security policy or asset integrity is stale in ${name}`);
  }
  return readWebAssets();
}

if(process.argv[1] && import.meta.url===pathToFileURL(resolve(process.argv[1])).href){
  if(process.argv[2]==='--write'){
    writeFileSync(join(webRoot,'_headers'),hostingHeaders());
    for(const name of ['index.html','credits.html','404.html']){
      const {path,html}=expectedHtml(name);
      writeFileSync(path,html);
    }
  } else if(process.argv[2]!=='--check')throw Error('Use --check or --write.');
  verifyWebControls();
  console.log('Static deployment allowlist, security headers and HTML asset integrity verified.');
}
