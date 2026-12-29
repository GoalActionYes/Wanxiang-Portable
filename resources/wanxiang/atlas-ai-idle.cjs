'use strict'
const wxRuntime=require('./runtime.cjs')
const fs=require('fs'),os=require('os'),p=require('path'),{DatabaseSync}=require('node:sqlite')
const {data,file,root}=require('./atlas-index.cjs'),ai=require('./atlas-features.cjs')
const wait=ms=>new Promise(ok=>setTimeout(ok,ms))
const version=()=>fs.statSync(file,{throwIfNoEntry:false})?.mtimeMs
async function run(permit,limit=480,pace=32){
 try{os.setPriority(os.constants.priority.PRIORITY_LOW)}catch{}
 if(!await permit())return 23
 const start=version()
 if(!start||!wxRuntime.online('image'))return 20
 const free=fs.statfsSync(data)
 if(free.bavail*free.bsize<1073741824)return 26
 const store=ai.open(),lib=ai.reader(),batch=[]
 const roles=require('./atlas-roles.cjs')
 let people,backlog=false,refs=[]
 let completed=0,skipped=0,stats
 const begin=performance.now()
 let count=0,elapsed=0
 try{
  const prev=JSON.parse(fs.readFileSync(ai.status,'utf8'))
  if(prev.timing===1&&prev.sampleN>0&&prev.sampleMs>0){
   count=Math.min(2400,prev.sampleN)
   elapsed=prev.sampleMs*count/prev.sampleN
  }
 }catch{}
 function flush(){
  store.write(batch)
  for(const r of batch){completed++;stats.done++;if(r.empty)stats.unlabelledDone++}
  batch.length=0
  if(stats){
   const temp=ai.status+'.'+process.pid
   fs.writeFileSync(temp,JSON.stringify({...stats,at:Date.now(),skipped,version:start,timing:1,sampleN:count+completed,sampleMs:Math.round(elapsed+(completed?performance.now()-begin:0))}))
   fs.renameSync(temp,ai.status)
  }
 }
 try{
  if(!await permit())return 23
  const join=" from pic p left join ai.features f on f.k=p.rel and f.stamp=cast(p.at as text)"
  stats=lib.prepare("select count(*) total,count(f.k) done,sum(p.labels='') unlabelled,sum(p.labels='' and f.k is not null) unlabelledDone"+join).get()
  flush()
  try{
   people=roles.open(data)
   const allowed=async()=>start===version()&&await permit()
   if(!await roles.names(lib,people,data,start,allowed))return 23
   const cc=require('./atlas-ccip.cjs')
   // Run at most one short reference batch per interval, sharing idle permits.
   try{
    const result=await require('./grow410.cjs').run(wxRuntime,lib,allowed,cc)
    if(result!==null)return result
   }catch{ /* Keep ordinary gallery indexing available. */ }
   const yieldCC=roles.status(people,'ccipYield')
   if(yieldCC)people.exec("delete from status where key='ccipYield'")
   // Alternate processes so that only one model ever occupies this idle worker.
   if(!yieldCC&&cc.available()){
    try{
     const rc=await cc.batch(lib,people,allowed)
     if(rc!==null)return rc
    }catch(e){
     people.prepare("insert or replace into status values('ccipError',?)").run(JSON.stringify({at:Date.now(),code:e.code||'model'}))
    }
   }
   backlog=await roles.visual(lib,people,allowed,3600,cc.available())||yieldCC
   if(yieldCC)limit=Math.min(limit,192)
   if(stats.done<stats.total)refs=roles.references(lib,Math.min(192,limit))
  }catch(e){
   try{if(people)people.prepare("insert or replace into status values('error',?)").run(JSON.stringify({at:Date.now(),code:e.code||'analysis'}))}catch{}
  }
  if(stats.done===stats.total)return backlog?11:0
  if(!await permit())return 23
  const failed=store.db.prepare('insert or replace into bad values(?,?,?)')
  const rest=lib.prepare("select p.* from pic p join (select p.id, p.labels='' untag, row_number() over(partition by p.src, p.labels='' order by (p.at>?) desc,(p.id*7919)%104729,p.at desc) rn"+join+" left join ai.bad b on b.k=p.rel and b.stamp=cast(p.at as text) where f.k is null and coalesce(b.until,0)<? order by untag desc,rn,p.id limit ?) q on q.id=p.id order by q.untag desc,q.rn").all(Date.now()-86400000,Date.now(),limit)
  const first=new Set(refs.map(x=>x.id))
  const rows=refs.concat(rest.filter(x=>!first.has(x.id))).slice(0,limit)
  let errors=0
  for(const r of rows){
   if(!await permit())return 23
   if(start!==version())return 25
   if((completed+skipped)%32===0){
    if(!fs.existsSync(root))return 20
    const f=fs.statfsSync(data);if(f.bavail*f.bsize<800*1024*1024)return 26
   }
   try{
    const record=await ai.encode(r)
    record.empty=!r.labels;batch.push(record);errors=0
   }catch(e){
    if(['EIO','ENODEV','ENXIO','EBUSY','ENOENT','EACCES'].includes(e.code)&&!fs.existsSync(root))return 20
    if(!require('./vision-core.cjs').ready())return 22
    failed.run(r.rel,String(r.at),Date.now()+86400000);skipped++
    if(++errors>=8)return 24
   }
   if(batch.length>=8)flush()
   await wait(pace)
  }
  flush()
  return stats.done===stats.total?(backlog?11:0):rows.length<limit?24:11
 }finally{
  try{if(start===version())flush()}finally{people?.close();lib.close();store.db.close()}
 }
}
module.exports={run}
if(require.main===module){
 const rl=require('readline').createInterface({input:process.stdin,terminal:false}),it=rl[Symbol.asyncIterator]()
 let stopped=false
 rl.on('close',()=>stopped=true)
 process.stdout.on('error',()=>{stopped=true;rl.close()})
 async function permit(){
  if(stopped)return false
  process.stdout.write('NEXT 0\n')
  return (await it.next()).value==='GO'&&!stopped
 }
 const abort=new AbortController()
 rl.once('close',()=>abort.abort())
 const daily=async()=>{
  if(wxRuntime.externalIdle&&wxRuntime.comic&&fs.existsSync(p.join(data,'每日漫画5.json'))){
   // Reuse the existing background worker's stop/GO protocol. No new service.
   try{await require('./daily-run51.cjs').idle(wxRuntime,permit,abort.signal)}catch{}
  }
  return stopped?23:run(permit)
 }
 daily().then(c=>process.exit(c)).catch(e=>process.exit(['EIO','ENOENT','ENODEV'].includes(e.code)?20:22))
}
