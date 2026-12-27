'use strict';
const {test}=require('node:test');
const assert=require('node:assert/strict');
require('../helpers'); // safe environment values
Object.assign(process.env,{NODE_ENV:'test',DB_SERVER:'unused',DB_USER:'unused',DB_PASSWORD:'unused',CORS_ORIGINS:'http://localhost:5500',LOG_LEVEL:'silent'});
const {corsMiddleware}=require('../../src/middleware/security');
function request(origin,{host='localhost:3000',protocol='http',method='GET'}={}) {
  return new Promise(resolve=>{
    const headers={host,...(origin===undefined?{}:{origin})};
    const req={method,headers,protocol,get(name){return headers[name.toLowerCase()];}};
    const responseHeaders={};
    const res={setHeader(name,value){responseHeaders[name.toLowerCase()]=value;},getHeader(name){return responseHeaders[name.toLowerCase()];},end(){resolve({status:this.statusCode,headers:responseHeaders});}};
    corsMiddleware(req,res,err=>resolve({status:err?.status||200,code:err?.code,headers:responseHeaders}));
  });
}
test('same-origin browser module requests are accepted without an explicit allowlist entry',async()=>{
  const r=await request('http://localhost:3000');assert.equal(r.status,200);assert.equal(r.headers['access-control-allow-origin'],'http://localhost:3000');
});
test('same-origin IPv4 and HTTPS hosts are accepted',async()=>{
  assert.equal((await request('http://127.0.0.1:3000',{host:'127.0.0.1:3000'})).status,200);
  assert.equal((await request('https://fitlife.example',{host:'fitlife.example',protocol:'https'})).status,200);
});
test('separate frontend origin must be explicitly allowlisted',async()=>{
  assert.equal((await request('http://localhost:5500')).status,200);
  assert.equal((await request('http://localhost:5501')).status,403);
});
test('lookalike hosts, another scheme and null origin are rejected',async()=>{
  for(const origin of ['http://localhost:3000.evil.test','https://localhost:3000','null'])assert.equal((await request(origin)).status,403);
});
test('CLI requests without Origin and same-origin preflight requests are supported',async()=>{
  assert.equal((await request()).status,200);
  const r=await request('http://localhost:3000',{method:'OPTIONS'});assert.equal(r.status,204);
});
