'use strict'
// The imported scores are immutable. Only explicit local changes go to the sidecar.
// A zero overrides an imported rating. A missing row inherits it.
const fs=require('fs'),p=require('path'),{DatabaseSync}=require('node:sqlite')
module.exports=function ratings(db,data){
 const file=p.join(data,'图库评分.sqlite')
 let ready=false,read,put,remove
 const key=r=>r.fid?'f'+r.fid:'p'+r.rel
 try{
  db.exec('create temp table rated(id integer primary key,score integer not null)')
  const src=new DatabaseSync(p.join(data,'馆藏元数据.sqlite'),{readOnly:true})
  db.exec('create temp table original(fid integer primary key,score integer not null);begin')
  try{
   const add=db.prepare('insert or replace into original values(?,?)')
   for(const x of src.prepare('select file_id,score from details where score between 1 and 5').iterate())add.run(x.file_id,x.score)
   db.exec('insert into rated select p.id,o.score from pic p join original o on o.fid=p.fid;drop table original;commit')
  }finally{src.close();if(db.isTransaction)db.exec('rollback')}
  if(fs.existsSync(file)){
   const edits=new DatabaseSync(file,{readOnly:true})
   try{
    db.exec('create temp table edits(k text primary key,score integer not null);begin')
    const add=db.prepare('insert into edits values(?,?)')
    for(const x of edits.prepare('select k,score from rating').iterate())add.run(x.k,x.score)
    db.exec("insert or replace into rated select p.id,e.score from pic p join edits e on e.k=case when p.fid>0 then 'f'||p.fid else 'p'||p.rel end;delete from rated where score=0;drop table edits;commit")
   }finally{edits.close();if(db.isTransaction)db.exec('rollback')}
  }
  read=db.prepare('select score from rated where id=?')
  put=db.prepare('insert or replace into rated values(?,?)')
  remove=db.prepare('delete from rated where id=?')
  ready=true
 }catch{if(db.isTransaction)db.exec('rollback')}
 return {
  ready,
  score:id=>ready?read.get(id)?.score||0:null,
  set(r,score){
   if(!ready||!Number.isInteger(score)||score<0||score>5)throw Error('invalid rating')
   const edits=new DatabaseSync(file)
   try{
    edits.exec('pragma busy_timeout=1200;create table if not exists rating(k text primary key, score integer not null check(score between 0 and 5))')
    edits.prepare('insert or replace into rating values(?,?)').run(key(r),score)
   }finally{edits.close()}
   if(score)put.run(r.id,score)
   else remove.run(r.id)
  }
 }
}
