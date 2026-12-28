'use strict'
const wxRuntime=require('./runtime.cjs')
// Local rolling store for previews / original page bytes. No source-side files.
const p=require('node:path'),fs=require('node:fs'),{DatabaseSync}=require('node:sqlite'),{createHash}=require('node:crypto')
const MiB=1048576,limit=2048*MiB
const home=wxRuntime.data
function connect(root){
 const key=createHash('sha256').update(p.normalize(root).toLowerCase()).digest('hex')
 const db=new DatabaseSync(p.join(home,'离线书页.sqlite'))
 db.exec('PRAGMA busy_timeout=250;PRAGMA trusted_schema=OFF;PRAGMA cache_size=-3072;PRAGMA synchronous=NORMAL;PRAGMA journal_mode=DELETE')
 const size=db.prepare('pragma page_size').get().page_size
 db.exec('PRAGMA max_page_count='+Math.floor(limit/size))
 db.exec('CREATE TABLE IF NOT EXISTS book(id TEXT PRIMARY KEY,meta TEXT,pin INTEGER DEFAULT 0,at INTEGER);CREATE TABLE IF NOT EXISTS sheet(id TEXT,name TEXT,stamp TEXT,at INTEGER,body BLOB,PRIMARY KEY(id,name));CREATE INDEX IF NOT EXISTS recent ON sheet(at)')
 const one=(sql,...a)=>db.prepare(sql).get(...a),run=(sql,...a)=>db.prepare(sql).run(...a)
 let info=one('SELECT * FROM book WHERE id=?',key),meta=info?JSON.parse(info.meta):null
 let pinned=!!info?.pin,stored=new Map(),reason='',bytes=0,lastCheck=0
 const refresh=()=>{
  stored=new Map(db.prepare('select name,stamp from sheet where id=?').all(key).map(x=>[x.name,x.stamp]))
  bytes=one('select coalesce(sum(length(body)),0) n from sheet').n
 }
 refresh()
 function begin(doc,removed){
  if(meta&&meta.signature===doc.signature&&meta.source===doc.source)return
  const keep=!!(removed&&meta&&meta.names.includes(removed)&&meta.names.length===doc.names.length+1&&JSON.stringify(meta.names.filter(x=>x!==removed))===JSON.stringify(doc.names))
  db.exec('BEGIN IMMEDIATE')
  try{
   if(keep)run('delete from sheet where id=? and name=?',key,removed)
   else run('delete from sheet where id=?',key)
   run('insert or replace into book values(?,?,?,?)',key,JSON.stringify(doc),+(keep&&pinned),Date.now())
   db.exec('COMMIT')
  }catch(e){if(db.isTransaction)db.exec('ROLLBACK');throw e}
  meta=doc;pinned=keep&&pinned;refresh()
 }
 function pin(on){
  if(!meta)return
  run('update book set pin=?,at=? where id=?',+on,Date.now(),key)
  pinned=on;reason=''
 }
 function read(name,stamp){
  if(!stored.has(name)||stamp!=null&&stamp!==stored.get(name))return null
  const row=one('select body from sheet where id=? and name=?',key,name)
  if(!row){stored.delete(name);return null}
  return Buffer.from(row.body.buffer,row.body.byteOffset,row.body.byteLength)
 }
 function fail(msg){
  reason=msg
  if(pinned){try{pin(false)}catch{}reason=msg;pinned=false}
 }
 function save(name,stamp,buf){
  if(!meta||!buf?.length||stored.get(name)===stamp||reason)return
  if(buf.length>96*MiB){fail('单页过大，未缓存');return}
  try{
   if(Date.now()-lastCheck>4000){
    lastCheck=Date.now()
    const free=fs.statfsSync(home)
    if(free.bavail*free.bsize<768*MiB){fail('本机空间不足');return}
   }
   db.exec('BEGIN IMMEDIATE')
   while(bytes+buf.length>limit-48*MiB){
    const victims=db.prepare('SELECT s.rowid AS rowid,s.id,s.name,length(s.body) n FROM sheet s JOIN book b ON b.id=s.id WHERE b.pin=0 AND (s.id<>? OR s.at<?) ORDER BY s.at LIMIT 16').all(key,Date.now()-90000)
    if(!victims.length)throw Error('full')
    for(const x of victims){
     run('delete from sheet where rowid=?',x.rowid)
     if(x.id===key)stored.delete(x.name)
     bytes-=x.n
    }
   }
   const old=stored.has(name)?one('select length(body) n from sheet where id=? and name=?',key,name)?.n||0:0
   run('insert or replace into sheet values(?,?,?,?,?)',key,name,stamp,Date.now(),buf)
   db.exec('COMMIT')
   bytes+=buf.length-old;stored.set(name,stamp)
  }catch(e){
   if(db.isTransaction)db.exec('ROLLBACK')
   refresh();fail(e.message.includes('full')?'离线空间已满，可先解除其他书的固定':'缓存暂不可写')
  }
 }
 return {begin,read,save,pin,fail,has:n=>stored.has(n),matches:(n,stamp)=>stored.get(n)===stamp,get pinned(){return pinned},get meta(){return meta},get reason(){return reason},
  report(){return {stored:stored.size,total:meta?.names.length||0,pinned,reason}},close:()=>db.close()}
}
module.exports={connect}
