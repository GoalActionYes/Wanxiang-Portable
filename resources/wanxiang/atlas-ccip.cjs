'use strict'
const wxRuntime=require('./runtime.cjs')
// Pixel-only core matching. Use the existing scheduler's handshake before every read/inference.
// Persist embeddings only for explicitly taught examples. Never store pixels.
const fs=require('node:fs'),p=require('node:path'),assert=require('node:assert/strict'),{DatabaseSync}=require('node:sqlite')
const learn=require('./atlas-learn.cjs')
const match=require('./atlas-ccip-match.cjs')
const {data,root,native}=require('./atlas-index.cjs')
const modelFile=p.join(data,'模型','ccip-caformer-24.onnx')
const refFile=p.join(data,wxRuntime.reference||'角色参考.sqlite')
const rule={feature:'blend',weight:.5,minGap:.04,limit:.911}
const autoLimit=.971
const rev='ccip35'
const available=()=>fs.statSync(modelFile,{throwIfNoEntry:false})?.size===150248245&&fs.existsSync(refFile)
const sleep=t=>new Promise(r=>setTimeout(r,t))
function makeMatcher(lib){
 const db=new DatabaseSync(refFile,{readOnly:true})
 try{
  const refs=db.prepare('select tid,name,ord,ccip,rel,stamp from reference order by tid,ord').all()
  const ok=lib.prepare("select 1 from pic p join tag t on p.labels=cast(t.id as text) where p.rel=? and cast(p.at as text)=? and p.parents='' and t.id=? and t.name=? and t.trail like '核心角色 / %'")
  if(!refs.every(x=>ok.get(x.rel,x.stamp,x.tid,x.name)))throw Error('stale references')
  const names=new Map(refs.map(x=>[x.tid,x.name])),rank=match.build(refs)
  const inspect=(v,index)=>{
   const scores=rank(v,index!=null),o=match.predict(scores,rule)
   const base=o.accepted?{tid:o.tid,name:names.get(o.tid),score:o.value,decision:+(o.value>=autoLimit)}:undefined
   return {...o,base,known:names,best:scores.find(x=>x.tid===o.tid).best}
  }
  const predict=v=>inspect(v).base
  predict.inspect=inspect
  predict.controls=refs.map((x,index)=>({tid:x.tid,index,v:new Float32Array(x.ccip.buffer.slice(x.ccip.byteOffset,x.ccip.byteOffset+3072))}))
  return predict
 }finally{db.close()}
}
async function encoder(options){
 // Keep idle analysis single-threaded. Only an explicit picture search on
 // larger machines may use one additional worker, with spinning disabled.
 const threads=options?.interactive===true&&require('node:os').availableParallelism()>=24?2:1
 const ort=require('./ai/node_modules/onnxruntime-node'),sharp=native()
 const opt={executionProviders:['cpu'],intraOpNumThreads:threads,interOpNumThreads:1,executionMode:'sequential',enableCpuMemArena:false,enableMemPattern:false,extra:{session:{intra_op:{allow_spinning:'0'},inter_op:{allow_spinning:'0'}}}}
const run=async(model,input)=>{const out=await model.run({[model.inputNames[0]]:input});return out[model.outputNames[0]]}
 const model=await ort.InferenceSession.create(modelFile,opt)
 const area=384*384,means=[.48145466,.4578275,.40821073],std=[.26862954,.26130258,.27577711],lut=Array.from({length:3},(_,c)=>Float32Array.from({length:256},(_,i)=>(i/255-means[c])/std[c]))
 const input=new Float32Array(3*area),tensor=new ort.Tensor('float32',input,[1,3,384,384])
 async function image(rel){
  const f=p.resolve(root,rel)
  assert(f.startsWith(root+p.sep)&&!rel.startsWith('.bf')&&!rel.startsWith('漫画'))
  const st=await fs.promises.lstat(f)
  assert(st.isFile()&&st.size<=55000000)
  return fs.promises.readFile(f)
 }
 async function pixels(bytes,model){
  const raw=await sharp(bytes,{limitInputPixels:120000000,failOn:'error'}).rotate().flatten({background:'#fff'}).toColourspace('srgb').resize(384,384,{fit:'fill',kernel:'linear'}).removeAlpha().raw().toBuffer()
  assert.equal(raw.length,area*3)
  for(let i=0,j=0;i<area;i++){input[i]=lut[0][raw[j++]];input[i+area]=lut[1][raw[j++]];input[i+2*area]=lut[2][raw[j++]]}
  const out=await run(model,tensor)
  assert(out.data.length===768&&Number.isFinite(Math.hypot(...out.data)))
  return out.data
 }
 
 
 return {image,encode:b=>pixels(b,model),close:()=>model.release()}
}
function queue(lib,db,limit){
 db.exec('create table if not exists ccip_scan(rel text primary key,stamp text,rev text,retry integer) without rowid')
 lib.prepare('attach database ? as roles_cc').run(p.join(data,'图库角色.sqlite'))
 try{
  return lib.prepare(`select p.rel,p.at from pic p
   left join roles_cc.role r on r.rel=p.rel and r.stamp=cast(p.at as text)
   left join roles_cc.ccip_scan c on c.rel=p.rel and c.stamp=cast(p.at as text) and c.rev=?
   where r.rel is null and (c.rel is null or (c.retry>0 and c.retry<?))
   and p.labels='' and p.parents='' and p.fmt in ('PNG','JPEG','JPG','WEBP')
   order by p.at desc,p.id desc limit ?`).all(rev,Date.now(),limit)
 }finally{lib.exec('detach database roles_cc')}
}
// Keep the validated automatic gate independent of personal examples.
function examples(lib,db){
 const valid=lib.prepare("select 1 from pic p join tag t on t.id=? where p.rel=? and cast(p.at as text)=? and p.labels='' and p.parents='' and t.name=?")
 const pending=[],bank=[]
 const rows=db.prepare(`select t.rel,t.stamp,t.tid,t.vec,t.original,t.added,r.name from teaching t join role r
  on t.rel=r.rel and t.stamp=r.stamp and t.tid=r.tid
  where r.reason='taught' and r.decision=2 and t.retry<? order by t.added desc,t.rel`)
 for(const x of rows.iterate(Date.now())){
  if(!valid.get(x.tid,x.rel,x.stamp,x.name))continue
  if(!x.vec){if(pending.length<16)pending.push(x)}
  else if(bank.length<512&&x.vec.length===3072){
   const v=new Float32Array(x.vec.buffer.slice(x.vec.byteOffset,x.vec.byteOffset+x.vec.length))
   const was=JSON.parse(x.original).tid
   bank.push({key:learn.key(x.rel,x.stamp,x.tid,x.added),against:was!==x.tid?was:null,tid:x.tid,name:x.name,v,n:Math.hypot(...v)})
  }
  if(bank.length>=512&&pending.length>=16)break
 }
 return {pending,bank}
}
async function batch(lib,db,allowed,limit=72){
 if(!available())return null
 if(!await allowed())return 23
 const initial=examples(lib,db),{pending}=initial
 const rows=queue(lib,db,limit)
 if(!rows.length&&!pending.length){
  if(!learn.plan(db,initial.bank).due)return null
  return await learn.select(db,initial.bank,makeMatcher(lib),allowed)?null:23
 }
 if(!await allowed())return 23
 const worker=await encoder()
 try{
  const save=db.prepare('update teaching set vec=?,retry=? where rel=? and stamp=? and tid=? and vec is null')
  for(const x of pending){
   if(!await allowed())return 23
   let bytes=null
   try{
    const pixels=await worker.image(x.rel)
    if(!await allowed())return 23
    const v=await worker.encode(pixels)
    bytes=Buffer.from(v.buffer,v.byteOffset,v.byteLength)
   }catch{if(!fs.existsSync(root))return 20}
   if(!await allowed())return 23
   save.run(bytes,bytes?0:Date.now()+86400000,x.rel,x.stamp,x.tid)
  }
  const predict=makeMatcher(lib)
  const bank=await learn.select(db,pending.length?examples(lib,db).bank:initial.bank,predict,allowed)
  if(!bank)return 23
  if(!rows.length)return 11
  const mark=db.prepare('insert or replace into ccip_scan values(?,?,?,?)')
  const put=db.prepare(`insert into role values(?,?,?,?,?,?,?)
    on conflict(rel) do update set stamp=excluded.stamp,tid=excluded.tid,name=excluded.name,
    reason=excluded.reason,score=excluded.score,decision=excluded.decision where role.stamp<>excluded.stamp`)
  const turn=db.prepare("insert or replace into status values('ccipYield','true')")
  let errors=0
  for(const r of rows){
   if(!await allowed())return 23
   let hit,retry=0
   try{
    const bytes=await worker.image(r.rel)
    if(!await allowed())return 23
    const v=await worker.encode(bytes)
    const raw=predict.inspect(v)
    hit=learn.classify(v,raw.base,bank,()=>raw);errors=0
   }catch(e){
    if(!fs.existsSync(root))return 20
    if(++errors>=4)return 24
    retry=Date.now()+86400000
   }
   if(!await allowed())return 23
   db.exec('begin immediate')
   try{
    if(hit)put.run(r.rel,String(r.at),hit.tid,hit.name,hit.personal?'memory':'ccip',hit.score,hit.decision)
    mark.run(r.rel,String(r.at),rev,retry)
    turn.run()
    db.exec('commit')
   }finally{if(db.isTransaction)db.exec('rollback')}
   await sleep(85)
  }
  return 11
 }finally{await worker.close()}
}
module.exports={available,batch,encoder}
