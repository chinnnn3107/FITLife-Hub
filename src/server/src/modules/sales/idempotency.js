'use strict';
const { createHash } = require('node:crypto');
const { fail } = require('../../shared/salesUtils');
function canonical(value) {
  if (Array.isArray(value)) return value.map(canonical);
  if (value && typeof value === 'object') return Object.fromEntries(Object.keys(value).sort().map(k => [k,canonical(value[k])]));
  return value;
}
class IdempotencyStore {
  constructor({ ttl=600000,max=10000,clock=Date.now }={}) { this.entries=new Map(); this.ttl=ttl; this.max=max; this.clock=clock; }
  run(accountId,key,body,work) {
    if (!key || !/^[A-Za-z0-9_-]{8,128}$/.test(key)) fail(422,'VALIDATION_ERROR','Cần Idempotency-Key hợp lệ.','A valid Idempotency-Key is required.');
    const now=this.clock();
    for (const [id,e] of this.entries) if (e.done && e.expires<=now) this.entries.delete(id);
    const id=accountId+':'+key;
    const hash=createHash('sha256').update(JSON.stringify(canonical(body))).digest('hex');
    const existing=this.entries.get(id);
    if (existing) {
      if (existing.hash!==hash) fail(409,'IDEMPOTENCY_CONFLICT','Mã giao dịch đã dùng cho nội dung khác.','This key was already used for another request.');
      return existing.promise;
    }
    if (this.entries.size>=this.max) fail(503,'SERVICE_UNAVAILABLE','Hệ thống đang bận.','Idempotency storage is full; retry later.');
    const entry={hash,done:false};
    entry.promise=Promise.resolve().then(work).then(value=>{entry.done=true;entry.expires=this.clock()+this.ttl;return value;},err=>{this.entries.delete(id);throw err;});
    this.entries.set(id,entry);
    return entry.promise;
  }
}
module.exports={IdempotencyStore};
