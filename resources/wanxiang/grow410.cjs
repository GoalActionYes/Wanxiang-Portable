'use strict'
const fs=require('fs'),p=require('path'),{DatabaseSync}=require('node:sqlite'),{createHash}=require('crypto')
const A=require('./inventory.cjs'),M=require('./match43.cjs'),L=require('./library46.cjs'),W=require('./works44.cjs'),F=require('./fusion45.cjs')
const path=c=>p.join(c.data,'自动参考410.sqlite')
const enabled=c=>!fs.existsSync(p.join(c.data,'暂停自动参考'))
function identify(rel){
 const a=rel.split(p.sep)
 if(['01 图库','04 综合套装'].includes(a[0]))a.shift()
 if(a.length<3||a.includes('..')||p.isAbsolute(rel)||!/\.(png|jpe?g|webp)$/i.test(rel))return
 if(a[0]==='动漫'){
  const work=L.animeTitle(rel)
  if(work)return {work,anime:1}
 }
 if(a[0]==='游戏'){
  const sub=M.classify(a[1],['sample.jpg'],'',true)[1]
  if(sub.startsWith('游戏'+p.sep))return {work:p.basename(sub),anime:0}
 }
}
async function plan(c,lib,db,feedback,limit,permit){
 const shield=A.rules(c),used=new Set(),groups=new Map(),active=new Set()
 const group=(work,anime)=>{
  const key=anime+'/'+work
  if(!groups.has(key))groups.set(key,{work,anime,count:0,auto:0,miss:0,refs:[],views:[],pool:[]})
  return groups.get(key)
 }
 for(const n of [46,48,49,411,413]){
  const f=p.join(c.data,n===413?'角色补充413.sqlite':'作品参考'+n+'.sqlite')
  if(!fs.existsSync(f))continue
  const old=new DatabaseSync(f,{readOnly:true})
  try{for(const x of old.prepare('select * from sample limit 2000').iterate()){
   used.add(x.k)
   const g=group(x.work,x.anime);g.count++;g.refs.push(F.unpack(x.z));g.views.push(W.decode(x.v))
  }}finally{old.close()}
 }
 for(const x of feedback)if(x.guess&&x.work!==x.guess)group(x.work,+(x.kind==='动漫')).miss++
 const prior=new Map(db.prepare('select k,stamp,z,v from sample').all().map(r=>[r.k,r]))
 const bad=new Set(db.prepare('select k from retry where until>?').all(Date.now()).map(r=>r.k))
 const q=lib.prepare("select p.rel,p.at from pic p join ai.features f on f.k=p.rel and f.stamp=cast(p.at as text) where (p.rel like '游戏\\%' or p.rel like '动漫\\%' or p.rel like '04 综合套装\\%' or p.rel like '01 图库\\%') and length(f.v)=512 order by p.at desc")
 let count=0
 for(const x of q.iterate()){
  if(++count%512===0&&!await permit())return null
  const t=identify(x.rel)
  if(!t||M.project.test(x.rel)||shield.some(r=>A.contains(r,p.join(c.image,x.rel))))continue
  const k=L.hash(x.rel)
  if(used.has(k))continue
  const g=group(t.work,t.anime),r=prior.get(k)
  if(r&&r.stamp===String(x.at)){
   active.add(k);g.auto++;g.refs.push(F.unpack(r.z));g.views.push(W.decode(r.v))
  }else if(!bad.has(k)&&g.pool.length<48)g.pool.push({...x,k})
 }
 const remove=db.prepare('delete from sample where k=?')
 for(const k of prior.keys())if(!active.has(k))remove.run(k)
 const ready=[...groups.values()].filter(g=>g.pool.length+g.auto>=4&&g.auto<12&&g.count+g.auto<16+Math.min(12,g.miss*3))
 ready.sort((a,b)=>(a.count+a.auto-3*Math.min(a.miss,4))-(b.count+b.auto-3*Math.min(b.miss,4)))
 return ready.slice(0,Math.max(0,Math.min(limit,384-active.size)))
}
async function run(c,lib,permit,cc,limit=4,destination=path(c)){
 if(!enabled(c)||!cc.available())return null
 const db=new DatabaseSync(destination)
 let model
 try{
  db.exec('pragma busy_timeout=500;create table if not exists sample(k text primary key,stamp text,work text,role text,anime integer,v blob,z blob,id text unique);create table if not exists retry(k text primary key,until integer);create table if not exists schedule(next integer)')
  if(db.prepare('select next from schedule').get()?.next>Date.now())return null
  if(!await permit())return 23
  db.exec('begin immediate')
  if(db.prepare('select next from schedule').get()?.next>Date.now()){db.exec('rollback');return null}
  db.exec('delete from schedule')
  db.prepare('insert into schedule values(?)').run(Date.now()+900000)
  db.prepare('delete from retry where until<=?').run(Date.now())
  db.exec('commit')
  const feedback=require('./memory45.cjs').list(c)
  const jobs=await plan(c,lib,db,feedback,limit,permit)
  if(!jobs||!await permit())return 23
  const find=lib.prepare('select v from ai.features where k=? and stamp=?')
  const retry=db.prepare('insert or replace into retry values(?,?)')
  const save=db.prepare("insert or ignore into sample values(?,?,?,'',?,?,?,?)")
  for(const g of jobs){
   if(!enabled(c)||!await permit())return 23
   const rows=g.pool.map(x=>({...x,v:find.get(x.rel,String(x.at))?.v})).filter(x=>x.v?.length===512)
   const [x]=require('./select411.cjs').select(rows,g.views,1)
   if(!x){
    for(const r of rows)retry.run(r.k,Date.now()+86400000)
    continue
   }
   const v=x.v
   if(!model)model=await cc.encoder()
   if(!await permit())return 23
   try{
    const file=p.resolve(c.image,x.rel),st=fs.lstatSync(file)
    if(!st.isFile()||st.size>24000000||!A.contains(fs.realpathSync(c.image),fs.realpathSync(file)))throw Error()
    const bytes=await model.image(x.rel)
    const id=createHash('sha256').update(bytes).digest('hex')
    if(feedback.some(y=>y.id===id))throw Error()
    if(!await permit())return 23
    const z=await model.encode(bytes),b=Buffer.from(z.buffer,z.byteOffset,z.byteLength),q=F.unpack(b)
    const end=fs.lstatSync(file)
    if(end.mtimeMs!==st.mtimeMs||end.size!==st.size||g.refs.some(a=>F.cos(q,a)>.985))throw Error()
    if(!enabled(c)||!await permit())return 23
    if(!save.run(x.k,String(x.at),g.work,g.anime,v,b,id).changes)throw Error()
   }catch{retry.run(x.k,Date.now()+86400000)}
  }
  return model?11:null
 }finally{db.close();await model?.close()}
}
module.exports={run,enabled,path}
