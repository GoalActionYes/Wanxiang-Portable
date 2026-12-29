'use strict'
const fs=require('node:fs'),p=require('node:path'),{DatabaseSync}=require('node:sqlite')
const {data,file,root,formats}=require('./atlas-index.cjs')
const home=p.join(data,'图库视觉-v1.sqlite'),status=p.join(data,'图库分析进度.json')
function open(){
 const db=new DatabaseSync(home)
 db.exec("pragma busy_timeout=2500;pragma journal_mode=wal;pragma synchronous=normal;pragma cache_size=-3500;pragma wal_autocheckpoint=256;create table if not exists features(k text primary key,t text not null,v blob not null,g blob not null,stamp text not null) without rowid;create table if not exists bad(k text primary key,stamp text,until integer) without rowid")
 const fast=require('./search.cjs')(db)
 const put=db.prepare('insert or replace into features values(?,?,?,?,?)'),remove=db.prepare('delete from bad where k=?')
 function write(rows){
  if(!rows.length)return
  db.exec('begin immediate')
  try{
   for(const r of rows){put.run(r.k,r.t,r.v,r.g,r.stamp);remove.run(r.k)}
   db.exec('commit')
  }catch(e){if(db.isTransaction)db.exec('rollback');throw e}
  if(fast.pending()>=64)fast.flush()
 }
 return {db,fast,write}
}
function reader(){
 const lib=new DatabaseSync(file,{readOnly:true})
 lib.exec('pragma busy_timeout=1500;pragma cache_size=-3500')
 require('./shield5.cjs').mask(lib,JSON.parse(process.env.WANXIANG_PROFILE))
 if(fs.existsSync(home))lib.prepare('attach database ? as ai').run(home)
 return lib
}
function input(r){
 const external=p.resolve(root,r.rel)
 if(!external.startsWith(root+p.sep)||r.rel.startsWith('.bf\\')||r.rel.startsWith('漫画\\')||!formats.test(r.rel))throw Error('invalid')
 return {external,k:r.rel,fid:r.fid,at:r.at,atlas:true,fmt:r.fmt,width:r.w,height:r.h}
}
async function encode(r){
 const a=await require('./vision-core.cjs').encode(input(r))
 a.stamp=String(r.at);return a
}
module.exports={open,reader,input,encode,home,status}
