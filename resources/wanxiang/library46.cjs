'use strict'
const fs=require('fs'),p=require('path'),{DatabaseSync}=require('node:sqlite'),{createHash}=require('crypto')
const A=require('./inventory.cjs'),M=require('./match43.cjs'),W=require('./works44.cjs'),F=require('./fusion45.cjs')
const aliases=new Map([
 ['chainsaw man','电锯人'],['oshi no ko','我推的孩子'],['spy x family','间谍过家家'],
 ['cyberpunk - edgerunners','赛博朋克：边缘行者'],['更衣人偶坠入爱河（喜多川海梦）','更衣人偶坠入爱河'],['孤独摇滚！','孤独摇滚'],
 ['ssss.gridman（宝多六花）','SSSS.GRIDMAN'],['kimi no koto ga daidaidaidaidaisuki na 100-nin no kanojo','超超超超超喜欢你的100个女朋友']
])
function title(name){return aliases.get(name.trim().toLowerCase())||name.trim()}
function animeTitle(k){
 const a=k.split(p.sep)
 if(['01 图库','04 综合套装'].includes(a[0]))a.shift()
 if(a[0]!=='动漫'||a.length<3||!a[1]||a[1].length>80||/^(?:未分类|散图|其他|图片|杂图|\d+)$/.test(a[1]))return ''
 return title(a[1])
}
const hash=k=>createHash('sha256').update(k.toLowerCase()).digest('hex')
const file=c=>p.join(c.data,'作品参考46.sqlite')
function install(c,rows,target=file(c)){
 const db=new DatabaseSync(target)
 try{
  db.exec('begin immediate;create table if not exists sample(k text primary key,stamp text,work text,role text,anime integer,v blob,z blob);delete from sample')
  const put=db.prepare('insert into sample values(?,?,?,?,?,?,?)')
  for(const r of rows){
   const v=Buffer.from(r.v,'base64'),z=Buffer.from(r.z,'base64')
   if(!r.rel||!r.work||!r.stamp||v.length!==512||z.length!==3072)throw Error('参考数据不完整')
   put.run(hash(r.rel),String(r.stamp),r.work,r.role||'',+r.anime,v,z)
  }
  db.exec('commit')
 }finally{db.close()}
}
// Never use the query path to select a work. Keys only exclude the query and stale references.
function load(c,skip=new Set(),allow=()=>true,source=file(c),additional=p.join(c.data,'作品参考48.sqlite'),supplement=p.join(c.data,'作品参考49.sqlite'),automatic=p.join(c.data,'自动参考410.sqlite'),expanded=p.join(c.data,'作品参考411.sqlite'),diverse=p.join(c.data,'角色补充413.sqlite'),enriched=p.join(c.data,'作品增强5.sqlite')){
 const shield=A.rules(c),extra=[],anime=[],characters=[],context=[],seen=new Set(),samples=new Map()
 const banned=new Set([...skip].map(k=>k.toLowerCase()))
 const safe=k=>!banned.has(k.toLowerCase())&&!M.project.test(k)&&!shield.some(f=>A.contains(f,p.join(c.image,k)))
 let db,photos,features
 try{
  if(fs.existsSync(source)){
   db=new DatabaseSync(source,{readOnly:true})
   for(const x of db.prepare('select * from sample limit 2000').iterate())samples.set(x.k,x)
   db.close();db=null
  }
  for(const path of [additional,supplement]){
   if(!path||!fs.existsSync(path))continue
   db=new DatabaseSync(path,{readOnly:true})
   for(const x of db.prepare('select * from sample limit 2000').iterate())if(!samples.has(x.k))samples.set(x.k,{...x,roleOnly:true,supplement:path===supplement})
   db.close();db=null
  }
  for(const bank of [automatic,expanded,diverse,enriched]){
   if(!bank||!fs.existsSync(bank)||fs.existsSync(p.join(c.data,'暂停自动参考')))continue
   try{
    const feedback=require('./memory45.cjs').list(c)
    const corrected=new Set(feedback.map(x=>x.id)),pixels=new Set(feedback.map(x=>x.v))
    db=new DatabaseSync(bank,{readOnly:true})
    for(const x of db.prepare('select * from sample limit ?').iterate(bank===enriched?2400:384)){
     if(!samples.has(x.k)&&!corrected.has(x.id)&&x.v?.length===512&&!pixels.has(Buffer.from(x.v).toString("base64"))&&x.z?.length===3072)
      samples.set(x.k,{...x,roleOnly:true,supplement:true,automatic:true,context:bank===enriched})
    }
   }catch{}finally{db?.close();db=null}
  }
  if(!fs.existsSync(p.join(c.data,'图库索引.sqlite')))return {extra,anime,characters,context}
  photos=new DatabaseSync(p.join(c.data,'图库索引.sqlite'),{readOnly:true})
  features=new DatabaseSync(p.join(c.data,'图库视觉-v1.sqlite'),{readOnly:true})
  // Reuse a single read snapshot instead of reacquiring a file lock per picture.
  features.exec('begin')
  const lookup=features.prepare('select v from features where k=? and stamp=?')
  const aliases=require('./rebind5.cjs').aliases(c)
  const used=new Map()
  const stamps=new Set([...samples.values()].map(x=>+x.stamp))
  const times=JSON.stringify([...stamps])
  for(const r of photos.prepare("select rel,at from pic where instr(rel,'动漫\\')>0 or at in (select value from json_each(?))").iterate(times)){
   const current=stamps.has(+r.at)?hash(r.rel):null
   const x=current?samples.get(current)||samples.get(aliases.get(current)):null
   if(x&&String(r.at)===x.stamp&&safe(r.rel)){
    const v=W.decode(x.v),z=F.unpack(x.z)
    if(allow(v,null)&&allow(null,z)){
     if(!x.roleOnly){
      seen.add(Buffer.from(x.v).toString('base64'))
      const item={name:x.work,v,k:r.rel}
      if(x.anime)anime.push(item)
      else extra.push(item)
     }
     if(x.context)context.push({work:x.work,anime:!!x.anime,z,automatic:true})
     else characters.push({automatic:!!x.automatic,supplement:!!x.supplement,role:x.role,work:x.work,v:x.roleOnly?null:v,z,anime:!!x.anime})
    }
   }
   const name=animeTitle(r.rel)
   if(!name||(used.get(name)||0)>=180||!safe(r.rel))continue
   const bytes=lookup.get(r.rel,String(r.at))?.v
   if(bytes?.length!==512)continue
   const k=Buffer.from(bytes).toString('base64')
   if(seen.has(k))continue
   const v=W.decode(bytes)
   if(!allow(v,null))continue
   seen.add(k);used.set(name,(used.get(name)||0)+1)
   anime.push({name,k:r.rel,v})
  }
 }finally{db?.close();photos?.close();features?.close()}
 return {extra,anime,characters,context}
}
module.exports={load,install,file,title,animeTitle,hash}
