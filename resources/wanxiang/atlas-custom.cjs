'use strict'
const tagKinds=require('./atlas-tagkind.cjs')
const {DatabaseSync}=require('node:sqlite'),p=require('path'),fs=require('fs')
module.exports=function(db,data,base){
 const file=p.join(data,'图库自定义标签.sqlite')
 let side,defs,edits,catalog,failed=false
 const norm=s=>s.normalize('NFKC').trim().toLowerCase()
 const split=s=>s?s.split(',').map(Number):[]
 function open(){
  if(side)return
  side=new DatabaseSync(file)
  side.exec(`pragma busy_timeout=1500;
   create table if not exists names(tid integer primary key,name text,trail text);
   create table if not exists edits(rel text,stamp text,tid integer,enabled integer,primary key(rel,stamp,tid)) without rowid`)
 }
 db.exec(`create temp table changes(pid integer,tid integer,enabled integer,primary key(pid,tid)) without rowid;
 create index temp.changedTag on changes(tid,pid);
 create temp table rewritten(pid integer primary key,words text);
 create temp view effective as
 select b.pid,b.tid from tagged b where not exists(select 1 from changes c where c.pid=b.pid and c.tid=b.tid)
 union all select pid,tid from changes where enabled=1`)
 const resolve=db.prepare('select id,rel,at,labels,parents from pic where rel=? and cast(at as text)=?')
 const put=db.prepare('insert into changes values(?,?,?)'),words=db.prepare('insert into rewritten values(?,?)')
 function project(r){
  const e=edits.get(r.id)
  if(!e)return r
  const labels=new Set(split(r.labels)),parents=new Set(split(r.parents))
  for(const [tid,on] of e){
   if(on){if(!parents.has(tid))labels.add(tid)}
   else{labels.delete(tid);parents.delete(tid)}
  }
  return {...r,labels:[...labels].join(','),parents:[...parents].join(',')}
 }
 function refresh(){
  defs=new Map(base.map(t=>[t.id,{...t}]))
  edits=new Map()
  db.exec('delete from changes;delete from rewritten')
  const affected=new Map()
  if(side){
   for(const t of side.prepare('select tid id,name,trail from names').iterate())
    if(!defs.has(t.id))defs.set(t.id,{...t,n:0})
   for(const x of side.prepare('select * from edits').iterate()){
    const r=resolve.get(x.rel,x.stamp)
    if(!r||!defs.has(x.tid))continue
    affected.set(r.id,r)
    if(!edits.has(r.id))edits.set(r.id,new Map())
    edits.get(r.id).set(x.tid,x.enabled)
    put.run(r.id,x.tid,x.enabled)
   }
  }
  for(const r of affected.values()){
   const row=project(r)
   words.run(r.id,[r.rel,...split(row.labels),...split(row.parents)].map((k,i)=>i?defs.get(k)?.trail.replaceAll(' / ',' '):k).join(' ').toLowerCase())
  }
  if(edits.size){
   for(const t of defs.values())t.n=0
   for(const x of db.prepare('select tid,count(*) n from effective group by tid').iterate())if(defs.has(x.tid))defs.get(x.tid).n=x.n
  }
  catalog=[...defs.values()]
 }
 try{if(fs.existsSync(file))open();refresh()}catch{failed=true;side=null;refresh()}
 function save(m){
  if(failed)return {error:'本机标签库不可用，请检查存储空间后重新打开图库'}
  const {op,rows,ids}=m
  const input=String(m.name||'').trim()
  const typed=input?tagKinds.typed(input,m.category||''):null
  if(input&&(!typed||input.length>60||/[\x00-\x1f]/.test(input)))return {error:'请检查标签分类和内容。阅读状态在书架单独管理。'}
  const name=typed?.name||''
  if(!['create','add','remove'].includes(op)||!Array.isArray(rows)||!Array.isArray(ids)||(!rows.length&&op!=='create')||(!name&&!ids.length)||name.length>60||/[\x00-\x1f]/.test(name)||name&&op==='remove')return {error:'请检查标签和选中的图片'}
  const target=new Set(ids)
  if(ids.some(id=>!defs.has(id)))return {error:'标签已变化，请重新选择'}
  const check=db.prepare('select rel,at from pic where id=?')
  for(const r of rows){
   const cur=check.get(r.id)
   if(!cur||cur.rel!==r.rel||cur.at!==r.at)return {error:'图片已变化，请重新选择'}
  }
  let created=0,count=0
  try{
   open()
   side.exec('begin immediate')
   if(name){
    if(catalog.some(t=>tagKinds.describe(t)?.id===typed.id||norm(t.name)===norm(name)&&!m.category))throw Error('duplicate')
    created=side.prepare('select min(0,coalesce(min(tid),0))-1 id from names').get().id
    side.prepare('insert into names values(?,?,?)').run(created,name,(typed.kind==='自定义'?'自建':typed.kind)+' / '+name)
    target.add(created)
   }
   const remember=side.prepare('insert or ignore into names values(?,?,?)')
   for(const id of ids){const t=defs.get(id);remember.run(id,t.name,t.trail)}
   const has=db.prepare('select 1 from effective where pid=? and tid=? limit 1')
   const write=side.prepare('insert or replace into edits values(?,?,?,?)')
   for(const r of rows){
    let changed=false
    for(const tid of target){
     if(!!has.get(r.id,tid)===(op==='add'))continue
     write.run(r.rel,String(r.at),tid,Number(op==='add'));changed=true
    }
    if(changed)count++
   }
   refresh()
   side.exec('commit')
   return {tags:catalog,created,count,op}
  }catch(e){
   try{side.exec('rollback')}catch{}
   try{refresh()}catch{failed=true}
   return {error:e.message==='duplicate'?'同名标签已存在，请直接选择它':'标签未保存，请检查本机存储空间'}
  }
 }
 return {save,refresh,project,get tags(){return catalog},get failed(){return failed},hide:(id,tid)=>edits.get(id)?.has(tid)}
}
