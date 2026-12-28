'use strict'
const wxRuntime=require('./runtime.cjs')
const spec=wxRuntime.json('variants.json'),{readingState}=require('./picks.cjs')
function connect(map){
 const active=id=>{
  const b=map.get(id),s=spec.members[id]
  return b&&s&&b.folder===s.folder&&b.n===s.n&&b.variantValid!==false
 }
 for(const group of spec.groups){
  if(!group.ids.every(active))continue
  const [id,...rest]=group.ids,main=map.get(id)
  main.versions=group.ids
  main.versionWhy=group.why
  main.versionSame=group.same
  for(const alt of rest){
   const b=map.get(alt)
   b.versionParent=id
   main.alternate=[main.alternate,b.alternate,b.original,b.where,b.title,b.author,b.series,b.ocrAlternates].filter(Boolean).join(' ')
   if(!main.edition&&b.edition)main.groupEdition=b.edition
  }
 }
 for(const {a,b,why,shared} of spec.related){
  if(!active(a)||!active(b))continue
  for(const [x,y] of [[a,b],[b,a]]){
   const item=map.get(map.get(x).versionParent||x)
   ;(item.connections??=[]).push({id:map.get(y).versionParent||y,why,shared})
  }
 }
}
function build(map,items){
 const get=id=>items[id]||{}
 function resume(b){
  if(!b.versions)return b
  let target=b
  for(const id of b.versions){
   const m=get(id)
   if(m.page>0&&m.page<=map.get(id).n&&(!get(target.id).page||(m.time||0)>(get(target.id).time||0)))target=map.get(id)
  }
  return target
 }
 function peek(b){
  const m=get(b.id)
  if(!b.versions)return m
  const last=resume(b)
  if(last.id===b.id)return m
  const x=get(last.id)
  return {...m,page:x.page,time:x.time,count:last.n,resuming:last.id}
 }
 function status(b){
  const m=get(b.id),base=readingState(b,m)
  if(!b.versions||m.mark||base==='done')return base
  const rest=b.versions.slice(1).map(id=>readingState(map.get(id),get(id)))
  if(rest.includes('done'))return 'done'
  if(rest.includes('ongoing'))return 'ongoing'
  return base
 }
 return {resume,peek,status}
}
function list(name,b,lookup,rows){
 if(name==='families')return {title:'同作版本',kind:name,sub:'每组显示一个主版本 · 点开后可选择其他版本',items:rows().filter(x=>x.versions).sort((a,b)=>Number(!!b.autoGrouped)-Number(!!a.autoGrouped)).map(x=>({b:x,why:(x.autoGrouped?'自动归组 · ':'')+x.versions.length+' 个版本 · '+x.versionWhy}))}
 if(name==='links'){
  const items=[]
  for(const x of rows())for(const link of x.connections||[])if(x.id<link.id)items.push({b:x,why:'与《'+lookup(link.id).title+'》关联 · '+link.why,link:link.id})
  return {title:'关联收录',sub:items.length+' 对 · 单篇和合集仍各自保留',items,kind:name}
 }
 if(!b)return
 const main=b.versionParent?lookup(b.versionParent):b
 if(name==='variants'){
  const items=(main.versions||[main.id]).map((id,i)=>{
   const v=lookup(id),s=spec.members[id]||v.autoVersion||{}
   return {b:v,version:true,canSplit:!!main.versions,why:[i?'其他版本':'主版本',s.warning].filter(Boolean).join(' · '),stats:[s.width,s.height,0]}
  })
  for(const link of main.connections||[])items.push({b:lookup(link.id),version:true,why:'关联 · '+link.why+' · '+link.shared+' 页相同'})
  return {title:'选择版本',kind:name,sub:main.versionWhy||'关联作品，分别保留进度',items}
 }
}
module.exports={connect,build,list}
