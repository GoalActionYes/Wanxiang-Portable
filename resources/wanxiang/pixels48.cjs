'use strict'
// Local, content-addressed pixel features. A new ranking is computed for
// every request, including cache hits, so corrections apply immediately.
const p=require('path'),fs=require('fs'),{DatabaseSync}=require('node:sqlite')
function cache(c){
 let db,fetch,put,lookup,saveWord
 try{
  const revision=f=>{const s=fs.statSync(f,{throwIfNoEntry:false});return s?[s.size,s.mtimeMs].join('-'):'off'}
  const rev='1/'+revision(p.join(__dirname,'ai','vision.onnx'))+'/'+revision(p.join(c.data,'模型','ccip-caformer-24.onnx'))
  db=new DatabaseSync(p.join(c.data,'看图缓存48.sqlite'))
  db.exec('pragma busy_timeout=300; pragma cache_size=-1024;create table if not exists image(seq integer primary key,id text unique,rev text,v blob,z blob)')
  db.exec('create table if not exists word412(seq integer primary key,id text unique,rev text,work text)')
  const wordRev='1/'+revision(p.join(__dirname,'ocr6.onnx'))+'/'+revision(p.join(__dirname,'ai','ocr','det.onnx'))
  const word=db.prepare('select work from word412 where id=? and rev=?')
  const add=db.prepare('insert or replace into word412(id,rev,work) values(?,?,?)')
  const clean=db.prepare('delete from word412 where seq<=(select seq from word412 order by seq desc limit 1 offset 384)')
  lookup=(id,key)=>word.get(id,wordRev+key)?.work
  saveWord=(id,key,work)=>{add.run(id,wordRev+key,work);clean.run()}
  const read=db.prepare('select v,z from image where id=? and rev=?')
  fetch=id=>read.get(id,rev)
  const save=db.prepare('insert or replace into image(id,rev,v,z) values(?,?,?,?)')
  const prune=db.prepare('delete from image where seq<=(select seq from image order by seq desc limit 1 offset 384)')
  put=(id,v,z)=>{save.run(id,rev,v,z);prune.run()}
 }catch{}
 return {
  word(id,key){try{return lookup?.(id,key)}catch{}},
  rememberWord(id,key,work){try{saveWord?.(id,key,work)}catch{}},
  get(id,full){
   try{
    const row=fetch?.(id)
    if(row?.v?.length===512){
     const b=row.z
     const z=full&&b?.length===3072?new Float32Array(b.buffer.slice(b.byteOffset,b.byteOffset+b.byteLength)):null
     if(z&&!Number.isFinite(Math.hypot(...z)))return {}
     return {v:Buffer.from(row.v),z}
    }
   }catch{}
   return {}
  },
  put(id,v,z){try{put?.(id,v,z?Buffer.from(z.buffer,z.byteOffset,z.byteLength):null)}catch{}},
  close(){try{db?.close()}catch{}}
 }
}
module.exports={cache}