'use strict'
// Only existing, regular gallery files on the original volume are eligible.
const fs=require('fs'),p=require('path')
const same=(a,b)=>a.toLowerCase()===b.toLowerCase()
function pathFor(root,rel){
 if(typeof rel!=='string'||!rel||p.isAbsolute(rel)||p.normalize(rel)!==rel||!(/\.(png|jpe?g|webp|gif|bmp|avif|tiff?|heic|heif|jxl|original|psd|ico|jfif|apng|jpe|jif|pjpeg)$/i.test(rel)))throw Error('file')
 const parts=rel.split(/[\\/]/)
 if(parts[0]==='漫画'||parts.some(x=>!x||/[:\x00-\x1f]|[. ]$/.test(x)||['.bf','$recycle.bin','system volume information'].includes(x.toLowerCase())))throw Error('scope')
 const abs=p.resolve(root,rel)
 if(!abs.startsWith(root+p.sep))throw Error('root')
 return abs
}
async function inspect(root,rel){
 const abs=pathFor(root,rel)
 const st=await fs.promises.lstat(abs,{bigint:true})
 if(!st.isFile()||st.isSymbolicLink()||!same(await fs.promises.realpath(abs),abs))throw Error('changed')
 return {abs,stamp:[st.dev,st.ino,st.size,st.birthtimeNs,st.mtimeNs].join(':'),size:Number(st.size)}
}
// Called only by the confirmation handler. Never fall back to unlink.
async function recycle(root,row,shell){
 const cur=await inspect(root,row.rel)
 if(cur.stamp!==row.stamp||cur.abs!==row.abs)throw Error('changed')
 await shell.trashItem(cur.abs)
 try{await fs.promises.lstat(cur.abs)}catch(e){if(e.code==='ENOENT')return}
 throw Error('still there')
}
// Worker-only code. Match the exact selection a second time inside the transaction.
function prune(file,rows){
 const {DatabaseSync}=require('node:sqlite'),db=new DatabaseSync(file)
 try{
  db.exec('pragma busy_timeout=1800;begin immediate')
  const meta=JSON.parse(db.prepare('select body from meta').get().body)
  const del=db.prepare('delete from pic where id=? and rel=? and at=? and fid=?')
  const unlink=db.prepare('delete from link where pid=?')
  const removed=new Set()
  for(const r of rows)if(del.run(r.id,r.rel,r.at,r.fid).changes){unlink.run(r.id);removed.add(r.id)}
  if(!removed.size){db.exec('rollback');return}
  db.exec('update tag set n=(select count(*) from link where tid=tag.id);delete from tag where n=0')
  const stats=db.prepare("select count(*) count,coalesce(sum(fid>0),0) linked,coalesce(sum(labels!=''),0) tagged,coalesce(sum(parents!=''),0) folder,coalesce(sum(case when labels='' then 0 else length(labels)-length(replace(labels,',',''))+1 end),0) links,(select count(*) from tag) tags from pic").get()
  const old=Buffer.from(db.prepare('select bytes from initialGrid').get().bytes),buf=Buffer.alloc(stats.count*6)
  let off=0
  for(let i=0;i<old.length;i+=6)if(!removed.has(old.readUInt32LE(i))){old.copy(buf,off,i,i+6);off+=6}
  if(off!==buf.length)throw Error('grid')
  db.prepare('update initialGrid set bytes=?').run(buf)
  db.prepare('update meta set body=?').run(JSON.stringify({...meta,...stats,at:Date.now()}))
  db.exec('commit')
 }finally{if(db.isTransaction)db.exec('rollback');db.close()}
}
module.exports={pathFor,inspect,recycle,prune}
