'use strict'
const fs=require('fs'),os=require('os'),p=require('path'),assert=require('node:assert/strict')
const R=require('./resources/wanxiang/warm501.cjs')
const data=fs.mkdtempSync(p.join(os.tmpdir(),'wx501-')),skip=new Set(['sample.jpg'])
const ctx={image:p.join(data,'images'),volumes:{image:'unit'},data}
const cfg=()=>R.revision(ctx,skip,'auto')
const v=new Float32Array(512),z=new Float32Array(768)
v[7]=.7;z[2]=.5
const ref={k:'personal-name.jpg',name:'game',v}
const parts={refs:Array(1500).fill(ref),games:{extra:[],characters:[{work:'game',v,z}]},animation:{extra:[],characters:[]},context:[],anime:[],titles:new Set(['anime'])}
try{
 const key=cfg()
 assert(key&&key.length===64)
 const b=R.encode(parts,key)
 const copy=R.decode(b,key)
 assert(!copy.refs[0].k)
 assert.equal(copy.refs[0].v,copy.games.characters[0].v)
 assert.deepEqual(copy.games.characters[0].z,z)
 assert.equal(copy.titles.has('anime'),true)
 b[b.length-1]^=1
 assert.equal(R.decode(b,key),undefined)
 const run=()=>R.prepare(ctx,skip,'auto',()=>parts)
 assert(!run().reused&&run().reused)
 assert.notEqual(R.revision(ctx,new Set(['other.jpg']),'auto'),key)
 assert.notEqual(R.revision(ctx,skip,'game'),key)
 for(const name of ['作品纠正.sqlite','图库视觉-v1.sqlite','图库角色.sqlite','作品增强5.sqlite','暂停自动参考']){
  fs.writeFileSync(p.join(data,name),'updated')
  assert(!run().reused&&run().reused,name)
 }
 fs.writeFileSync(p.join(data,'只读项目.json'),JSON.stringify([p.join(ctx.image,'project')]))
 assert(!run().reused&&run().reused)
 fs.writeFileSync(p.join(data,'图库视觉-v1.sqlite-wal'),'busy')
 assert.equal(cfg(),undefined)
 assert(!run().reused&&!run().reused)
 console.log('PASS cached references, fresh correction and scope, sample exclusion, read-only guard, damaged and busy inputs')
}finally{
 const check=fs.realpathSync.native(data)
 assert.equal(p.dirname(check).toLowerCase(),fs.realpathSync.native(os.tmpdir()).toLowerCase())
 assert(p.basename(check).startsWith('wx501-'))
 for(const f of fs.readdirSync(check))fs.unlinkSync(p.join(check,f))
 fs.rmdirSync(check)
}
