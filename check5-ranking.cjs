'use strict'
// No filesystem-backed profiles or external models. Tests the enhanced ranking with generated features.
const assert=require('node:assert/strict')
const {build}=require('./resources/wanxiang/recognize46.cjs')
const {decode}=require('./resources/wanxiang/works44.cjs')
const {summary,refine}=require('./resources/wanxiang/balance5.cjs')
const titles=['Amber','Birch','Clover','Dawn']
const image=(i,j)=>{const v=Buffer.alloc(512);v[i]=97;v[16+j]=25;return v}
const role=(i,j)=>{
 const z=new Float32Array(768)
 z[i]=.9;z[j+30]=Math.sqrt(1-.9**2)
 return z
}
const samples=(i,n)=>Array.from({length:n},(_,j)=>({name:titles[i],v:decode(image(i,j)),k:titles[i]+j}))
const games=[...samples(0,22),...samples(1,7)],anime=[...samples(2,40),...samples(3,8)]
const context=titles.flatMap((work,i)=>Array.from({length:i===1?4:18},(_,j)=>({work,anime:i>=2,z:role(i,j)})))
const extra=()=>({extra:[],characters:[],unlabelled:[]})
const pack={refs:games,anime,games:extra(),animation:extra(),titles:new Set(titles.slice(2)),context}
const rank=build(pack),off=build({...pack,context:[]})
assert.equal(rank.hasRoles,true)
assert.equal(off.hasRoles,false)
const id='a'.repeat(64)
const learned=build(pack,[{id,work:titles[1],kind:'游戏',v:image(2,2).toString('base64')}])
const correction=learned(image(2,2),role(2,2),id)
assert.equal(correction.name,titles[1])
assert.equal(correction.kind,'游戏')
assert(correction.learned&&correction.exact&&!correction.balanced)
for(let i=0;i<4;i++){
 const v=image(i,50),z=role(i,50)
 const x=rank(v,z,'other')
 assert.equal(x.kind,i<2?'游戏':'动漫')
 assert.equal(x.name,titles[i])
 assert(x.balanced)
 assert.equal(new Set([x.name,x.second,x.third]).size,3)
 assert(Number.isFinite(x.sim)&&Number.isFinite(x.gap))
 assert.deepEqual(rank(v,undefined,'lite',true),off(v,undefined,'lite',true))
 assert.deepEqual(rank(v,null,'missing'),off(v,null,'missing'))
 const isolated=build(pack,[],i<2?'game':'anime')(v,z,'one')
 assert.equal(isolated.name,titles[i])
 assert.equal(isolated.kind,isolated.secondKind)
 const conflict=rank(v,role((i+1)%4,50),'conflict')
 assert(!conflict.high||conflict.agreement&&conflict.references>=2)
}
const dedup=summary(games,[context[0],context[0],{work:'NotSampled',z:role(1,0)}])
assert.equal(dedup.size,1)
const old={name:'manual',exact:true}
assert.equal(refine(dedup,old,null,null,role(2,1),1),old)
console.log('PASS balanced visual ranking, role conflict, exact corrections, light mode, category scoping, duplicate evidence')
