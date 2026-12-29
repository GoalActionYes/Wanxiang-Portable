'use strict'
// This transient index lives only while the cross-library browser is open.
const fs=require('node:fs'),p=require('node:path'),os=require('node:os')
const {DatabaseSync}=require('node:sqlite')
const E=require('./entities5.cjs'),I=require('./inventory.cjs')
const nameFor=['图片','视频','漫画']
function openDB(data,file){
 const path=p.join(data,file)
 if(fs.existsSync(path))return new DatabaseSync(path,{readOnly:true,timeout:1000})
}
function catalog(c,books=[],films=[]){
 const rules=I.rules(c),data=c.data
 const protectedFile=f=>!!f&&rules.some(root=>I.contains(root,f))
 const skip=rel=>!c.image||/^(00 收件箱|99 待清理)[\\/]/.test(rel)||rules.length&&protectedFile(p.join(c.image,rel))
 const items=E.read(data),groups=new Map(),person=new Map(),all=[[],[],[]],tagIDs=new Map()
 const pics=openDB(data,'图库索引.sqlite'),tags=new Map(),edits=new Map(),roles=new Map(),other=new Map(),ids=new Set(),extras=[]
 // Compact strings are retained only by this child process. Reuse repeated folders and
 // tag combinations without asking SQLite to scan every file on each keystroke.
 const pages=[[],[],[]],pending=[[],[],[]],dirs=new Map(),inferred=new Map()
 function flush(k){
  const words=pending[k]
  if(!words.length)return
  const end=new Uint32Array(words.length)
  let offset=0
  for(let i=0;i<words.length;i++){end[i]=offset+=words[i].length+1}
  pages[k].push({text:words.join('\0'),end,start:all[k].length-words.length})
  words.length=0
 }
 function append(k,s){
  if(pending[k].push(s)===256)flush(k)
 }
 function matchPage(k,{text,end,start},term,out){
  let at=text.indexOf(term),j=0
  while(at!==-1){
   while(j<end.length&&at>=end[j])j++
   out.add(all[k][start+j])
   at=j===end.length-1?-1:text.indexOf(term,end[j])
  }
 }
 let thumb,getThumb,sharp
 let stamp=0
 try{stamp=JSON.parse(pics?.prepare('select body from meta').get().body).at}catch{}
 const row=pics?.prepare('select id,rel,labels,parents,fid,at,w,h from pic where id=?')
 const byRel=pics?.prepare('select id from pic where rel=?')
 const pair=(rel,at)=>rel+'\0'+at
 const addTag=t=>{
  const [i,title]=E.tag(t)
  tags.set(t.id,{label:t.name,def:[i,title]})
  if(i===1&&E.safe(title))person.set(E.fold(title),title)
 }
 const effective=r=>{
  const key=pair(r.rel,r.at)
  const a=new Set((r.labels+','+r.parents).split(',').filter(Boolean).map(Number))
  if(!a.size&&roles.has(key))a.add(roles.get(key))
  for(const [tid,on] of edits.get(key)||[])if(on)a.add(tid);else a.delete(tid)
  return [...a].filter(tid=>tags.has(tid))
 }
 const tagOf=id=>tags.get(id).def
 function fields(r,k,tids){
  if(k){
   append(k,E.fold([r.title,r.original,r.where].join(' ')))
   return E.apply(E.fields(r,[],person),items.size?items.get(E.identity(r)):null)
  }
  const pos=r.rel.lastIndexOf(p.sep)+1,folder=r.rel.slice(0,pos)
  let prefix=dirs.get(folder)
  if(prefix==null){prefix=E.fold(folder);dirs.set(folder,prefix)}
  append(0,prefix+E.fold(r.rel.slice(pos)))
  const key=folder+'\0'+tids.join(',')
  let base=inferred.get(key)
  if(!base){
   base=E.fields(r,tids.map(tagOf),person)
   if(inferred.size<3072)inferred.set(key,base)
  }
  return E.apply(base,items.size?items.get(E.identity(r)):null)
 }
 function add(r,k,id,tids){
  all[k].push(id)
  if(k)other.set(id,r)
  else ids.add(id)
  fields(r,k,tids).forEach((a,i)=>{
   for(const name of a){
    const key=i+'|'+E.fold(name)
    if(!groups.has(key))groups.set(key,{i,key,name,rows:[[],[],[]]})
    groups.get(key).rows[k].push(id)
   }
  })
 }
 function populate(){
  if(pics){
   for(const t of pics.prepare('select id,name,trail from tag').iterate())addTag(t)
   let custom,people
   try{
    custom=openDB(data,'图库自定义标签.sqlite')
    if(custom){
     for(const t of custom.prepare('select tid id,name,trail from names').iterate())if(!tags.has(t.id))addTag(t)
     for(const x of custom.prepare('select * from edits').iterate()){
      const key=pair(x.rel,x.stamp)
      if(!edits.has(key))edits.set(key,[])
      edits.get(key).push([x.tid,x.enabled])
     }
    }
    people=openDB(data,'图库角色.sqlite')
    if(people)for(const t of people.prepare('select rel,stamp,tid from role where decision>0').iterate())roles.set(pair(t.rel,t.stamp),t.tid)
   }finally{custom?.close();people?.close()}
   for(const r of pics.prepare('select id,rel,labels,parents,fid,at from pic').iterate()){
    if(skip(r.rel))continue
    const tids=effective(r)
    for(const tid of tids){
     if(!tagIDs.has(tid))tagIDs.set(tid,[])
     tagIDs.get(tid).push(r.id)
    }
    add(r,0,r.id,tids)
   }
   try{thumb=openDB(data,'图库小图.sqlite');getThumb=thumb?.prepare('select b from thumb where k=?')}catch{}
  }
  dirs.clear();inferred.clear()
  for(const r of films)if(!protectedFile(r.folder))add(r,1,'v'+r.id)
  for(const r of books)if(!r.demo&&!protectedFile(r.folder))add(r,2,'b'+r.id)
  for(let k=0;k<3;k++)flush(k)
  for(const g of groups.values()){
   g.n=g.rows.map(a=>a.length)
   g.total=g.n.reduce((x,y)=>x+y,0)
   extras.push(g)
  }
  extras.sort((a,b)=>b.total-a.total||a.name.localeCompare(b.name,'zh'))
 }
 const resolve=id=>typeof id==='number'?ids.has(id)?row.get(id):null:other.get(id)
 const detail=(id,full=false)=>{
  const r=resolve(id)
  if(!r)return
  const k=r.rel?0:r.type==='video'?1:2,key=E.identity(r)
  const original=E.fields(r,r.rel?effective(r).map(tagOf):[],person),edit=items.get(key)
  const o={id,k,title:r.rel?p.parse(r.rel).name:r.title,rel:r.rel,ref:k?r.id:undefined,fields:E.apply(original,edit),manual:!!edit}
  if(full)return {...o,original,key,edit}
  if(!k){
   try{
    const b=getThumb?.get((r.fid||r.rel)+'|'+r.at+'|'+r.w+'x'+r.h)?.b
    if(b&&b.length<350000)o.img='data:image/webp;base64,'+Buffer.from(b).toString('base64')
   }catch{}
  }
  return o
 }
 const summary=g=>({key:g.key,name:g.name,i:g.i,n:g.n,total:g.total})
 let cachedQ,cachedRows
 function related(g){
  if(!g)return []
  if(g.siblings)return g.siblings
  const sets=g.rows.map(a=>new Set(a))
  return g.siblings=extras.filter(x=>x.i!==g.i).map(x=>{
   const count=x.rows.reduce((n,a,k)=>n+a.reduce((m,id)=>m+Number(sets[k].has(id)),0),0)
   return {key:x.key,i:x.i,name:x.name,count}
  }).filter(x=>x.count).sort((a,b)=>b.count-a.count).slice(0,12)
 }
 function search({within='',q='',key='',dim=0,tab=-1,page=1,groupPage=1,limit=24,cross=false}={}){
  const needle=E.fold(q),alt=E.fold(E.canonical(q))
  const match=x=>x.includes(needle)||alt&&alt!==needle&&x.includes(alt)
  const filtered=extras.filter(g=>(dim<0||g.i===dim)&&(!cross||g.n.filter(Boolean).length>1)&&match(g.key.slice(2)))
  let rows=all,g=groups.get(key)
  if(key)rows=g?.rows||[[],[],[]]
  else if(needle&&cachedQ===needle)rows=cachedRows
  else if(needle){
   const found=[new Set(),new Set(),new Set()]
   for(const x of extras)if(match(x.key.slice(2)))x.rows.forEach((list,k)=>list.forEach(id=>found[k].add(id)))
   for(const [id,rows] of tagIDs)if(match(E.fold(tags.get(id).label)))for(const n of rows)found[0].add(n)
   for(let k=0;k<3;k++)for(const page of pages[k]){
    matchPage(k,page,needle,found[k])
    if(alt&&alt!==needle)matchPage(k,page,alt,found[k])
   }
   cachedRows=rows=found.map(x=>[...x]);cachedQ=needle
  }
  const second=groups.get(within)
  if(g&&second)rows=rows.map((a,k)=>{const set=new Set(second.rows[k]);return a.filter(n=>set.has(n))})
  const counts=rows.map(a=>a.length)
  const result=rows.map((a,k)=>{
   if(tab>=0&&tab!==k)return []
   const n=tab<0?4:limit,start=tab<0?0:Math.max(0,(page-1)*n)
   return a.slice(start,start+n).map(id=>detail(id)).filter(Boolean)
  })
  const start=(groupPage-1)*40
  return {scope:key||needle?{stamp,ids:rows[0]}:null,counts,related:related(g),within:second&&summary(second),group:g&&summary(g),groupCount:filtered.length,groups:filtered.slice(start,start+40).map(summary),result}
 }
 async function thumbFor(id){
  const r=resolve(id)
  if(!r?.rel||!I.contains(c.image,p.resolve(c.image,r.rel)))return
  try{
   if(!require('./runtime.cjs').online('image'))return
   const abs=p.resolve(c.image,r.rel)
   if(fs.realpathSync.native(abs).toLowerCase()!==abs.toLowerCase())return
   sharp??=require('./atlas-index.cjs').native()
   const b=await sharp(abs,{limitInputPixels:80000000,pages:1}).rotate().resize(320,230,{fit:'inside',withoutEnlargement:true}).webp({quality:72,effort:1}).toBuffer()
   return 'data:image/webp;base64,'+b.toString('base64')
  }catch{}
 }
 function edit(ref){
  const id=ref?.rel?byRel?.get(ref.rel)?.id:ref?.id
  return detail(id,true)
 }
 function save(id,key,names){
  const r=resolve(id)
  if(!r||E.identity(r)!==key)throw Error('请重新选择要关联的馆藏')
  E.save(data,key,names)
 }
 function close(){thumb?.close();pics?.close()}
 try{populate()}catch(e){close();throw e}
 return {search,edit,save,close,thumbFor}
}
module.exports={catalog,nameFor}
if(require.main===module){
 const c=JSON.parse(process.env.WANXIANG_PROFILE)
 try{os.setPriority(10)}catch{}
 let store,latest=0
 const send=m=>{if(process.connected)process.send(m)}
 process.on('message',async m=>{
  const {seq}=m
  latest=seq
  try{
   if(m.start){store?.close();store=catalog(c,m.books,m.films)}
   if(m.action==='edit')return send({seq,edit:store.edit(m.ref)||null})
   if(m.action==='save'){store.save(m.id,m.key,m.names);return send({seq,saved:true})}
   const a=store.search(m)
   send({seq,...a})
   for(const r of a.result[0]){
    if(latest!==seq||!process.connected)return
    if(!r.img){
     const img=await store.thumbFor(r.id)
     if(img)send({seq,id:r.id,img})
     await new Promise(ok=>setTimeout(ok,35))
    }
   }
  }catch(e){send({seq,error:/^[\u3400-\u9fff]/.test(e.message)?e.message:'暂时无法读取本地索引，请刷新图库后重试'})}
 })
 process.on('disconnect',()=>{store?.close();process.exit(0)})
}
