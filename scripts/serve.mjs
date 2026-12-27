import http from 'node:http';
import {extname,resolve} from 'node:path';
import {pathToFileURL} from 'node:url';
import {securityHeaders,verifyWebControls} from './web-security.mjs';

const mime={'.html':'text/html; charset=utf-8','.css':'text/css; charset=utf-8','.js':'text/javascript; charset=utf-8','.json':'application/json','.svg':'image/svg+xml','.png':'image/png','.txt':'text/plain; charset=utf-8'};
const loopback=new Set(['127.0.0.1','::1','::ffff:127.0.0.1']);

// Local development only. Production is served by an HTTPS static host.
// Load the exact, reviewed asset set once. Requests never open filesystem paths.
export function createAppServer({requestsPerSecond=120,onSecurityEvent=()=>{}}={}){
  if(!Number.isInteger(requestsPerSecond)||requestsPerSecond<1)throw Error('Invalid local request limit.');
  const assets=verifyWebControls();
  let windowStart=performance.now(),requestCount=0;
  const events=new Map();
  function report(event,status){
    const now=Date.now();
    const previous=events.get(event)||{count:0,last:0};
    previous.count++;
    // Only fixed classifications and cumulative counts are logged. Never
    // record the requested URL, IP, headers, body or any client content.
    if(now-previous.last>=1000){
      previous.last=now;
      try{onSecurityEvent({time:new Date(now).toISOString(),service:'flowwrite-local',event,status,count:previous.count});}
      catch{/* Logging failure must not change the response or crash the server. */}
    }
    events.set(event,previous);
  }
  const server=http.createServer({
    maxHeaderSize:8192, headersTimeout:5000, requestTimeout:10000,
    keepAliveTimeout:2000, connectionsCheckingInterval:1000
  },(req,res)=>{
    for(const [name,value] of Object.entries(securityHeaders))res.setHeader(name,value);
    const port=req.socket.localPort;
    if(!loopback.has(req.socket.remoteAddress)||![`localhost:${port}`,`127.0.0.1:${port}`].includes(req.headers.host)){
      report('blocked_host',403);
      res.setHeader('Connection','close');
      return res.writeHead(403).end();
    }
    if(req.headers['transfer-encoding'] || (req.headers['content-length'] && req.headers['content-length']!=='0')){
      report('unexpected_body',400);
      res.setHeader('Connection','close');
      return res.writeHead(400).end();
    }
    if(req.method!=='GET' && req.method!=='HEAD'){
      report('blocked_method',405);
      return res.writeHead(405,{'Allow':'GET, HEAD'}).end();
    }
    const now=performance.now();
    if(now-windowStart>=1000){windowStart=now;requestCount=0;}
    if(++requestCount>requestsPerSecond){
      report('rate_limit',429);
      return res.writeHead(429,{'Retry-After':'1'}).end();
    }
    // All asset paths are ASCII and exact. No URL decoding or normalization is
    // needed. Reject absolute-form requests and ambiguous paths.
    const path=req.url.split('?',1)[0];
    if(!path.startsWith('/')||path.startsWith('//')||path.includes('\\')){
      report('invalid_path',400);
      return res.writeHead(400).end();
    }
    const name=path==='/'?'index.html':path.slice(1);
    const found=assets.has(name);
    if(!found)report('unavailable_asset',404);
    const asset=found?name:'404.html';
    const body=assets.get(asset);
    res.writeHead(found?200:404,{'Content-Type':mime[extname(asset)],'Content-Length':body.length});
    res.end(req.method==='HEAD'?undefined:body);
  });
  server.maxHeadersCount=60;
  server.maxConnections=64;
  server.maxRequestsPerSocket=100;
  server.on('clientError',(error,socket)=>{
    // Do not log raw requests or other attacker-controlled information.
    const overflow=error.code==='HPE_HEADER_OVERFLOW';
    report(overflow?'header_limit':'invalid_http',overflow?431:400);
    if(socket.writable)socket.end(`HTTP/1.1 ${overflow?'431 Request Header Fields Too Large':'400 Bad Request'}\r\nConnection: close\r\nContent-Length: 0\r\n\r\n`);
  });
  return server;
}

if(process.argv[1] && import.meta.url===pathToFileURL(resolve(process.argv[1])).href){
  createAppServer({onSecurityEvent:event=>console.log(JSON.stringify(event))})
    .listen(4173,'127.0.0.1',()=>console.log('Untied Type Local: http://127.0.0.1:4173'));
}
