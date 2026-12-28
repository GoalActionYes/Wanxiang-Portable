'use strict'
// Only requested pages enter this cache. It can be rebuilt from the original files.
const {DatabaseSync}=require('node:sqlite'),p=require('node:path'),crypto=require('node:crypto')
let db,hit,save,count=0
const key=(file,st)=>crypto.createHash('sha256').update(JSON.stringify([file,st.mtimeMs,st.size])).digest('hex')
function init(){
 if(db)return
 db=new DatabaseSync(p.join(require('./wx-store.cjs').data,'漫画小图.sqlite'))
 db.exec('pragma busy_timeout=250;pragma cache_size=-2048;pragma journal_mode=wal;pragma synchronous=normal;pragma wal_autocheckpoint=128;create table if not exists thumb(k text primary key,b blob)')
 hit=db.prepare('select b from thumb where k=?')
 save=db.prepare('insert or ignore into thumb values(?,?)')
}
function read(file,st){
 try{init();const b=hit.get(key(file,st))?.b;if(b?.length)return Buffer.from(b)}catch{}
}
function put(file,st,b){
 if(b.length>500000)return
 try{
  init()
  if((count++%64)===0&&db.prepare('pragma page_count').get().page_count>32000&&db.prepare('pragma freelist_count').get().freelist_count<1400)
   db.exec('delete from thumb where rowid in (select rowid from thumb order by rowid limit 500)')
  save.run(key(file,st),b)
 }catch{}
}
module.exports={read,put}
