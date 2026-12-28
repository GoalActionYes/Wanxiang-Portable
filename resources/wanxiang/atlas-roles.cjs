'use strict'
// Separate from the source index. A decision is tied to a specific path and
// image stamp. Existing manual labels, notes and ratings are never written.
const fs=require('node:fs'),p=require('node:path'),{DatabaseSync}=require('node:sqlite')
const eligible=t=>/^(核心角色|其他角色) \/ /.test(t.trail)
function classifier(tags){
 const usable=tags.filter(eligible).filter(t=>t.name.trim().length>=2||t.trail.startsWith('核心角色 / '))
 const byName=new Map(usable.map(t=>[t.name.normalize('NFKC').trim().toLowerCase(),t.id]))
 const pattern=new RegExp([...byName.keys()].sort((a,b)=>b.length-a.length).map(s=>s.replace(/[.*+?^${}()|[\]\\]/g,'\\$&')).join('|'),'gu')
 return rel=>{
  const parts=rel.normalize('NFKC').toLowerCase().replace(/\.[^.]+$/,'').split(/[\\/]/)
  const found=new Map()
  for(const [i,s] of parts.entries())for(const m of s.matchAll(pattern)){
   const name=m[0],id=byName.get(name)
   const strict=!/[\p{L}\p{N}]/u.test((s[m.index-1]||'')+(s[m.index+name.length]||''))
   if(name.length<2&&!strict)continue
   const file=i===parts.length-1,folder=i===parts.length-2,exact=s===name
   if(/^[a-z0-9]+$/.test(name)&&(!strict||name.length<4))continue
   const code=exact?(file?'exact':'folder'):strict?(file?'token':folder?'parent':'ancestor'):file?'loose':'weak'
   if(!found.has(id)||['token','exact','folder'].includes(code))found.set(id,code)
  }
  return found
 }
}
function open(data){
 const db=new DatabaseSync(p.join(data,'图库角色.sqlite'))
 db.exec(`pragma busy_timeout=2500;pragma cache_size=-2600;pragma temp_store=memory;
 create table if not exists role(rel text primary key,stamp text,tid integer,name text,reason text,score real,decision integer) without rowid;
 create table if not exists teaching(rel text primary key,stamp text,tid integer,original text,vec blob,retry integer,added integer) without rowid;
 create table if not exists scans(rel text primary key,stamp text,level integer) without rowid;
 create table if not exists status(key text primary key,value text) without rowid`)
 return db
}
const save=(db,k,v)=>db.prepare("insert or replace into status values(?,?)").run(k,JSON.stringify(v))
function status(db,k){return JSON.parse(db.prepare('select value from status where key=?').get(k)?.value||'null')}
function writer(db){
 const put=db.prepare(`insert into role values(?,?,?,?,?,?,?) on conflict(rel) do update set stamp=excluded.stamp,tid=excluded.tid,name=excluded.name,reason=excluded.reason,score=excluded.score,decision=excluded.decision where role.stamp<>excluded.stamp`)
 return (row,t,why,sim,decision)=>put.run(row.rel,String(row.at),t.id,t.name,why,sim,decision).changes
}
function transaction(db,fn){
 db.exec('begin immediate')
 try{fn();db.exec('commit')}finally{if(db.isTransaction)db.exec('rollback')}
}
async function names(lib,db,data,version,permit){
 if(status(db,'catalog')===version)return true
 const tags=lib.prepare('select * from tag').all().filter(eligible)
 const table=new Map(tags.map(t=>[t.id,t])),g=classifier(tags),put=writer(db),support=new Map()
 const candidates=[]
 let i=0
 for(const r of lib.prepare('select rel,at,labels,parents from pic').iterate()){
  if(++i%1000===0&&!await permit())return false
  const f=g(r.rel)
  if(f.size!==1||r.parents)continue
  const [[tid,rule]]=f,t=table.get(tid),named=rule==='token'||rule==='exact'
  if(r.labels){
   if(named){
    const s=support.get(tid)||[0,0];s[r.labels.split(',').includes(String(tid))?0:1]++;support.set(tid,s)
   }
   continue
  }
  if(['weak','ancestor'].includes(rule)||t.name.length<2&&!named)continue
  candidates.push({r,t,rule,named})
 }
 if(!await permit())return false
 const metadata=new DatabaseSync(p.join(data,'馆藏元数据.sqlite'),{readOnly:true})
 const duplicates=[]
 try{
  const byFile=new Map()
  for(const row of metadata.prepare('select id,md5,file_size from files where length(md5)=32 and file_size>0').iterate()){
   if(!/^[0-9a-f]{32}$/i.test(row.md5)||/^0+$/.test(row.md5))continue
   byFile.set(row.id,row.md5+':'+row.file_size)
  }
  const known=new Map(),blank=[]
  for(const r of lib.prepare('select rel,at,labels,parents,fid from pic where fid>0').iterate()){
   const k=byFile.get(r.fid)
   if(!k||r.parents)continue
   if(!r.labels)blank.push([k,r])
   else if(!known.has(k)||known.get(k)!==+r.labels)known.set(k,known.has(k)?0:+r.labels)
  }
  for(const [k,r] of blank)if(table.has(known.get(k)))duplicates.push([r,table.get(known.get(k))])
 }finally{metadata.close()}
 if(!await permit())return false
 transaction(db,()=>{
  for(const [r,t] of duplicates)put(r,t,'duplicate',1,1)
  for(const {r,t,rule,named} of candidates){
   const [yes,no]=support.get(t.id)||[0,0]
   const trusted=named&&t.name.length>=2&&!no&&(yes>=5||t.trail.startsWith('核心角色 / '))
   put(r,t,named?'filename':rule==='loose'?'partial':'folder',null,+trusted)
  }
  save(db,'catalog',version)
 })
 return true
}
function references(lib,limit){
 // Distribute reference samples through the index. Use only original single-label images.
 return lib.prepare(`with sample as (
 select p.id,p.at,p.rel,p.labels,t.id tid,t.name,t.trail,
 row_number() over(partition by t.id order by (p.id*7919)%104729,p.id) as rn
 from pic p join tag t on p.labels=cast(t.id as text) and t.id=cast(p.labels as integer)
 where p.labels<>'' and p.parents='' and (t.trail like '核心角色 / %' or t.trail like '其他角色 / %'))
 select p.* from sample s join pic p on p.id=s.id left join ai.features f on f.k=s.rel and f.stamp=cast(s.at as text)
 left join ai.bad b on b.k=s.rel and b.stamp=cast(s.at as text)
 where f.k is null and coalesce(b.until,0)<? and s.rn<=case when s.trail like '核心角色 / %' then 14 else 4 end
 order by s.trail like '核心角色 / %' desc,s.rn,s.tid limit ?`).all(Date.now(),limit)
}

// Same SIMD kernel as local image search. One visual vote per distinct role.
// Vectors from prior inferences are reused; predictions never become references.
function match(refs){
 const wasm=new WebAssembly.Instance(new WebAssembly.Module(fs.readFileSync(p.join(__dirname,'search.wasm')))).exports
 const mem=new Uint8Array(wasm.memory.buffer),scores=new Int32Array(mem.buffer,50000,128)
 const stride=708,blocks=[],norm=v=>Math.hypot(...new Int8Array(v.buffer,v.byteOffset,512))||1
 const keys=[...new Set(refs.map(x=>x.tid))],idx=new Map(keys.map((k,i)=>[k,i]))
 const best=new Float32Array(keys.length),second=new Float32Array(keys.length)
 for(let i=0;i<refs.length;i++){
  const r=refs[i]
  if(i%64===0)blocks.push(Buffer.alloc(64*stride))
  blocks.at(-1).set(r.v,(i%64)*stride)
  r.norm=norm(r.v);r.bucket=idx.get(r.tid)
 }
 return (v,skip=-1)=>{
  const n=norm(v)
  best.fill(0);second.fill(0);mem.set(v,0)
  let top=-1,high=0,other=0
  for(let b=0;b<blocks.length;b++){
   const count=Math.min(64,refs.length-b*64)
   mem.set(blocks[b],1024);wasm.score(count,0)
   for(let j=0;j<count;j++){
    const i=b*64+j
    if(i===skip)continue
    const r=refs[i],k=r.bucket,s=scores[j*2]/(r.norm*n)
    if(s>best[k]){second[k]=best[k];best[k]=s}
    else if(s>second[k])second[k]=s
   }
  }
  for(let k=0;k<best.length;k++){
   if(best[k]>high){other=high;high=best[k];top=k}
   else if(best[k]>other)other=best[k]
  }
  const margin=high-other
  return {tid:keys[top],high,margin,second:second[top]||0,
   strict:high>=.987&&margin>=.055,
   candidate:margin>=.04&&(high>=.84||high>=.775&&second[top]>=.74)}
 }
}
async function visual(lib,db,permit,limit=3600,ccip=false){
 const tags=lib.prepare('select * from tag').all().filter(eligible),lookup=new Map(tags.map(t=>[t.id,t]))
 const pool=lib.prepare(`select p.labels,f.v,p.id from pic p join ai.features f on f.k=p.rel and f.stamp=cast(p.at as text)
 where p.labels<>'' and p.parents='' and instr(p.labels,',')=0 order by (p.id*7919)%104729`)
 const counts=new Map(),refs=[]
 for(const x of pool.iterate()){
  const t=lookup.get(+x.labels),n=counts.get(+x.labels)||0
  if(!t||x.v.length!==512||n>=(t.trail.startsWith('核心角色 / ')?24:6))continue
  refs.push({tid:t.id,v:x.v});counts.set(t.id,n+1)
 }
 if(refs.length<64||counts.size<8)return false
 const level=[64,320,900,1700,2500,3500].filter(x=>x<=refs.length).length
 if(!await permit())return false
 const predict=match(refs)
 let metrics=status(db,'quality')
 if(!metrics||metrics.level!==level||metrics.refs!==refs.length){
  metrics={refs:refs.length,roles:counts.size,level,tests:0,hits:0,strict:0,correct:0}
  for(let i=0;i<refs.length;i++){
   if(i%64===0&&!await permit())return false
   const r=refs[i],out=predict(r.v,i)
   if(out.candidate){metrics.tests++;if(out.tid===r.tid)metrics.hits++}
   if(out.strict){metrics.strict++;if(out.tid===r.tid)metrics.correct++}
  }
  save(db,'quality',metrics)
 }
 const auto=counts.size>=100&&metrics.strict>=30&&metrics.correct/metrics.strict>=.99
 const checked=db.prepare('select level,stamp from scans where rel=?')
 const prior=db.prepare('select decision,stamp from role where rel=?')
 const mark=db.prepare('insert or replace into scans values(?,?,?)'),put=writer(db)
 const pending=[]
 function flush(){
  transaction(db,()=>{
   for(const [r,o] of pending){
    if(o.candidate&&lookup.has(o.tid)&&!(ccip&&lookup.get(o.tid).trail.startsWith('核心角色 / '))&&(o.high>=.9||metrics.tests>=80&&metrics.hits/metrics.tests>=.92))put(r,lookup.get(o.tid),'visual',o.high,+(auto&&o.strict))
    mark.run(r.rel,String(r.at),level)
   }
  })
  pending.length=0
 }
 let i=0,processed=0
 const rows=lib.prepare(`select p.rel,p.at,f.v from pic p join ai.features f on f.k=p.rel and f.stamp=cast(p.at as text) where p.labels='' and p.parents=''`)
 try{
  for(const r of rows.iterate()){
   if(++i%500===0&&!await permit())return false
   const prev=checked.get(r.rel)
   if(prev?.stamp===String(r.at)&&prev.level>=level)continue
   const old=prior.get(r.rel)
   if(old?.stamp===String(r.at)&&old.decision!==0)continue
   if(!pending.length&&!await permit())return false
   pending.push([r,predict(r.v)])
   if(pending.length>=64)flush()
   if(++processed>=limit)return true
  }
  return false
 }finally{if(pending.length)flush()}
}

// Load a small, indexed projection for gallery filtering. Do not rewrite pic or link.
function library(lib,data,tags){
 const file=p.join(data,'图库角色.sqlite'),valid=new Map(tags.filter(eligible).map(t=>[t.id,t.name]))
 lib.exec(`create temp table people(pid integer primary key,tid integer,name text,decision integer,reason text,score real,study text);
 create index temp.person on people(tid,pid);
 create temp view tagged as select pid,tid from main.link union all select pid,tid from people where decision>0`)
 const get=lib.prepare('select * from people where pid=?')
 let scanned=0,acceptance=null
 const original=new Map(tags.map(t=>[t.id,t.n]))
 function refresh(){
  if(fs.existsSync(file)){
   const d=new DatabaseSync(file,{readOnly:true})
   try{
    d.exec('pragma busy_timeout=1200')
    if(d.prepare("select 1 from sqlite_master where type='table' and name='ccip_scan'").get())scanned=d.prepare("select count(*) n from ccip_scan where retry=0").get().n
    const find=lib.prepare("select id from pic where rel=? and cast(at as text)=? and labels='' and parents=''")
    const last=require('./atlas-learn.cjs').state(d)
    const approved=new Set(last.active),tested=new Set(last.tested)
    acceptance={passed:last.passed,at:last.at,n:approved.size}
    const study=d.prepare("select 1 from sqlite_master where type='table' and name='teaching'").get()?d.prepare("select added,case when vec is not null then 'ready' when retry>0 then 'retry' else 'pending' end state from teaching where rel=? and stamp=? and tid=?"):null
    const add=lib.prepare('insert into people values(?,?,?,?,?,?,?)')
    transaction(lib,()=>{
     lib.exec('delete from people')
     for(const x of d.prepare('select * from role').iterate()){
      if(valid.get(x.tid)!==x.name)continue
      const row=find.get(x.rel,x.stamp)
      if(!row)continue
      const studyRow=x.reason==='taught'?study?.get(x.rel,x.stamp,x.tid):null
      let state=studyRow?.state||null
      if(state==='ready'){
       const id=require('./atlas-learn.cjs').key(x.rel,x.stamp,x.tid,studyRow.added)
       if(!approved.has(id))state=tested.has(id)?'held':'waiting'
      }
      add.run(row.id,x.tid,x.name,x.decision,x.reason,x.score,state)
     }
    })
   }finally{d.close()}
  }
  const add=new Map(lib.prepare('select tid,count(*) n from people where decision>0 group by tid').all().map(x=>[x.tid,x.n]))
  for(const t of tags)t.n=original.get(t.id)+(add.get(t.id)||0)
  return summary()
 }
 const summary=()=>({...lib.prepare(`select count(*) filter(where decision=0) pending,count(*) filter(where decision=1) auto,count(*) filter(where decision=2) confirmed,
 count(*) filter(where decision=1 and reason='ccip') ccAuto,count(*) filter(where decision=0 and reason='ccip') ccReview from people`).get(),scanned,acceptance})
 function decide(r,m){
  const row=get.get(r.id)
  if(!row||r.rel!==m.rel||r.at!==m.at||row.tid!==m.tid||![-1,0,2].includes(m.decision))throw Error('stale')
  const target=m.correct??row.tid
  if(!valid.has(target)||m.correct!=null&&m.decision!==2)throw Error('invalid role')
  const d=open(data),stamp=String(r.at)
  let next={...row,decision:m.decision}
  try{
   transaction(d,()=>{
    const prior=d.prepare('select original from teaching where rel=? and stamp=?').get(r.rel,stamp)
    if(m.decision===2){
     next={...next,tid:target,name:valid.get(target),reason:'taught',score:null}
     d.prepare('insert or replace into teaching values(?,?,?,?,null,0,?)').run(r.rel,stamp,target,prior?.original||JSON.stringify(row),Date.now())
    }else if(prior){
     next=JSON.parse(prior.original)
     d.prepare('delete from teaching where rel=?').run(r.rel)
    }
    if(!d.prepare('update role set tid=?,name=?,reason=?,score=?,decision=? where rel=? and stamp=? and tid=? and name=? and decision=?').run(next.tid,next.name,next.reason,next.score,next.decision,r.rel,stamp,row.tid,row.name,row.decision).changes)throw Error('changed')
   })
  }finally{d.close()}
  lib.prepare('update people set tid=?,name=?,reason=?,score=?,decision=?,study=? where pid=?').run(next.tid,next.name,next.reason,next.score,next.decision,next.reason==='taught'?'pending':null,r.id)
  if(row.decision>0)tags.find(t=>t.id===row.tid).n--
  if(next.decision>0)tags.find(t=>t.id===next.tid).n++
  return summary()
 }
 return {refresh,decide,get:id=>get.get(id),summary}
}

module.exports={open,status,names,references,visual,library,match}
