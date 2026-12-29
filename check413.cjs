'use strict'
// Smoke test for local matching. Uses synthetic embeddings only.
const assert=require('node:assert/strict')
const {model,decode}=require('./resources/wanxiang/works44.cjs')
const F=require('./resources/wanxiang/fusion45.cjs')
const raw=(i,j)=>{
 const bytes=Buffer.alloc(512)
 bytes[i]=96;bytes[j+8]=28
 return bytes
}
const refs=['A','B','C'].flatMap((name,i)=>Array.from({length:8},(_,j)=>({name,v:decode(raw(i,j))})))
const guess=model(refs)
const simple=F.build(refs,{characters:[],extra:[]},[])
const personal=F.build(refs,{characters:[],extra:[]},[{id:'fixed',work:'C',v:raw(0,0).toString('base64')}])
for(let i=0;i<3;i++){
 const buf=raw(i,4),memo=new Map()
 const base=guess(buf,true)
 assert.deepEqual(guess(buf,true,memo),base)
 assert.deepEqual(guess(buf,true,memo),base)
 assert.equal(memo.size,refs.length)
 const result=simple(buf,null,'new',true,memo)
 assert.equal(result.name,base.name)
 assert.notEqual(result.name,result.second)
 if(result.alternative)assert(![result.name,result.second].includes(result.alternative))
 const fixed=personal(buf,null,'fixed',true,memo)
 assert.equal(fixed.name,'C')
 assert(fixed.exact)
}
console.log('Visual reuse, distinct candidates and correction priority OK')