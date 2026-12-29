'use strict'
// The gallery can be rebuilt while a session is paused. Persist ordered paths,
// never reuse a transient pic.id across worker restarts.
const fs=require('node:fs'),p=require('node:path'),{DatabaseSync}=require('node:sqlite'),{pathToFileURL}=require('node:url')
module.exports=function({file,data,allowed=()=>true}){
 const path=p.join(data,'图库快速整理.sqlite')
 let db,list=[],index=-1,session
 function open(){
  if(db)return db
  const d=new DatabaseSync(path)
  try{
   d.exec('pragma cache_size=-1800;pragma busy_timeout=1400;pragma temp_store=memory;create table if not exists queue(pos integer primary key,rel text not null);create table if not exists state(id integer primary key check(id=1),cursor integer,total integer,settings text,revision integer)')
   d.prepare('attach database ? as gallery').run(pathToFileURL(file).href+'?mode=ro')
   db=d
   return d
  }catch(e){d.close();throw e}
 }
 function state(d){return d.prepare('select cursor,total,settings,revision from state where id=1').get()}
 function summary(s){
  if(!s||s.cursor>=s.total)return null
  const opts=JSON.parse(s.settings)
  return {pos:s.cursor,total:s.total,src:opts.src||'',liked:!!opts.liked}
 }
 function status(){
  if(!fs.existsSync(path))return null
  let d
  try{d=new DatabaseSync(path,{readOnly:true});return summary(state(d))}
  catch{return {error:true}}
  finally{d?.close()}
 }
 function current(){
  const x=list[index]
  if(!x)return {finished:true}
  return {id:x.id,index,length:list.length,...summary(session)}
 }
 function begin(ids,settings){
  if(!Array.isArray(ids)||!ids.length||!ids.every(Number.isSafeInteger))throw Error('empty')
  const d=open()
  d.exec('begin immediate')
  try{
   const revision=(state(d)?.revision||0)+1
   d.exec('delete from queue')
   const result=d.prepare('insert into queue select j.key,g.rel from json_each(?) j join gallery.pic g on g.id=j.value').run(JSON.stringify(ids))
   if(result.changes!==ids.length)throw Error('index changed')
   d.prepare('insert or replace into state values(1,0,?,?,?)').run(ids.length,JSON.stringify(settings),revision)
   d.exec('commit')
  }finally{if(d.isTransaction)d.exec('rollback')}
  list=ids.map((id,pos)=>({id,pos}));index=0;session=state(d)
  return {...current(),settings}
 }
 function write(i){
  const pos=list[i]?.pos??session.total
  if(db.prepare('update state set cursor=?,revision=revision+1 where id=1 and revision=?').run(pos,session.revision).changes!==1)throw Error('changed')
  session.cursor=pos;session.revision++;index=i
  return current()
 }
 function resume(){
  const d=open()
  session=state(d)
  if(!summary(session))return {finished:true}
  const opts=JSON.parse(session.settings)
  list=d.prepare('select q.pos,g.id from queue q join gallery.pic g on g.rel=q.rel order by q.pos').all().filter(r=>allowed(r.id))
  const i=list.findIndex(r=>r.pos>=session.cursor)
  index=i<0?list.length:i
  return {...write(index),settings:opts}
 }
 function check(id){
  if(!id||list[index]?.id!==id||!db||state(db)?.revision!==session.revision)throw Error('stale')
 }
 function step(id,dir=1){
  check(id)
  if(dir!==1&&dir!==-1)throw Error('direction')
  return write(Math.max(0,index+dir))
 }
 return {status,begin,resume,step,check}
}
