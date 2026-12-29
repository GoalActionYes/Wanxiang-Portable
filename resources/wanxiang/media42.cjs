'use strict'
const fs=require('node:fs'),p=require('node:path'),c=require('./runtime.cjs'),{DatabaseSync}=require('node:sqlite')
const {native}=require('./atlas-index.cjs')
const file=p.join(c.data,'图库索引.sqlite'),thumb=p.join(c.data,'图库小图.sqlite')
const send=require('./reply5.cjs').reply
async function main(){
 if(process.argv[2]==='--films42'){
  const lib=require('./films.cjs')
  try{
   const films=[...(await lib.scan()).values()]
   lib.remember(films);send({films})
  }catch{send({films:lib.previous(),offline:true})}
  return
 }
 if(!c.image||!fs.existsSync(file))return send({pics:[]})
 const registry=require('./inventory.cjs'),rules=registry.rules(c)
 const skip=rel=>rules.some(root=>registry.contains(root,p.join(c.image,rel)))
 const db=new DatabaseSync(file,{readOnly:true})
 require('./shield5.cjs').mask(db,c)
 let cache,hit,sharp,attempts=0
 try{cache=new DatabaseSync(thumb,{readOnly:true});hit=cache.prepare('select b from thumb where k=?')}catch{}
 const q=(process.argv[2]||'').replace(/星铁|崩坏[：:]星穹铁道/g,'星穹铁道').replace(/阮[·・ ]梅/g,'阮梅').toLowerCase()
 const sql='select rel,at,fid,w,h,fmt from pic '+(q?'where instr(words,?) or instr(lower(rel),?) ':'')+'order by at desc,id desc limit 60'
 let rows=db.prepare(sql).all(...(q?[q,q]:[]))
 const pics=[]
 if(!q){
  const picks=[]
  try{
   const day=Math.floor((Date.now()+28800000)/86400000)
   const stars=require('./atlas-ratings.cjs')(db,c.data)
   if(stars.ready){
    const top=db.prepare('select rel,at,fid,w,h,fmt,score from rated join pic using(id) where score>=4 order by score desc,at desc limit 80').all()
    if(top.length)picks.push({...top[day%top.length],reason:'你的高分收藏'})
   }
   const favorites=p.join(c.data,'图库收藏.json')
   if(fs.existsSync(favorites)){
    const list=JSON.parse(fs.readFileSync(favorites,'utf8'))
    if(Array.isArray(list)&&list.length){
     const like=db.prepare('select rel,at,fid,w,h,fmt from pic where rel=?').get(list[day%list.length])
     if(like)picks.push({...like,reason:'来自收藏'})
    }
   }
  }catch{}
  const seen=new Set()
  rows=[...picks,...rows].filter(x=>!seen.has(x.rel)&&seen.add(x.rel))
 }
 for(const r of rows){
  if(skip(r.rel))continue
  const abs=p.resolve(c.image,r.rel)
  if(!abs.toLowerCase().startsWith(p.resolve(c.image).toLowerCase()+p.sep)||!/\.(jpe?g|png|webp|avif|bmp)$/i.test(abs))continue
  let b
  try{b=hit?.get((r.fid||r.rel)+'|'+r.at+'|'+r.w+'x'+r.h)?.b}catch{}
  if(!b&&!q&&pics.length>=3)continue
  if(!b){
   if(++attempts>4)continue
   try{
    if(!c.online('image')||(await fs.promises.realpath(abs)).toLowerCase()!==abs.toLowerCase())continue
    sharp??=native()
    sharp.concurrency(1)
    b=await sharp(abs,{limitInputPixels:90000000}).rotate().resize({width:760,height:560,fit:'inside',withoutEnlargement:true}).webp({quality:78}).toBuffer()
   }catch{continue}
  }
  pics.push({rel:r.rel,reason:r.reason,name:p.parse(r.rel).name,url:'data:image/webp;base64,'+Buffer.from(b).toString('base64')})
  if(pics.length===6)break
 }
 const albums={}
 if(!q&&hit)try{
  const state=JSON.parse(fs.readFileSync(p.join(c.data,'欣赏进度.json'),'utf8'))
  const find=db.prepare('select rel,at,fid,w,h from pic where rel=?')
  for(const a of Object.values(state.sets).sort((a,b)=>b.time-a.time).slice(0,4)){
   const r=find.get(a.rel)
   if(!r)continue
   const b=hit.get((r.fid||r.rel)+'|'+r.at+'|'+r.w+'x'+r.h)?.b
   if(b)albums[r.rel]='data:image/webp;base64,'+Buffer.from(b).toString('base64')
  }
 }catch{}
 const works=q?[]:require('./entities5.cjs').popular(db,10,skip)
 const total=db.prepare('select count(*) n from pic').get().n
 db.close();cache?.close();send({pics,albums,works,total})
}
main().catch(()=>send({error:true}))
