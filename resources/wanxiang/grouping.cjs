'use strict'
const wxRuntime=require('./runtime.cjs')
const base=wxRuntime.json('arrivals.json')
const own=(b)=>b.addedAt||base[b.id]||0
const cmp=new Intl.Collator('en',{numeric:true})
const recent=(a,b)=>(b.latest||own(b))-(a.latest||own(a))||cmp.compare(b.id,a.id)
const path=b=>b.folder.toLowerCase()
function date(b){
 const time=b.latest||own(b)
 if(!time)return '入库时间未知'
 const day=new Date(time),today=new Date(),yesterday=new Date()
 yesterday.setDate(today.getDate()-1)
 const text=day.toDateString()===today.toDateString()?'今天':day.toDateString()===yesterday.toDateString()?'昨天':(day.getFullYear()!==today.getFullYear()?day.getFullYear()+'年':'')+(day.getMonth()+1)+'月'+day.getDate()+'日'
 return text+(b.updatedVersion?' · 新版本':'入库')
}
function group(map,hidden,links,refs,items,splits=[]){
 const original=new Map()
 for(const b of map.values())if(b.alternate)original.set(b.id,b.alternate)
 require('./variants.cjs').connect(map)
 require('./auto-groups.cjs').attach(map,hidden,links,refs,items)
 const byId=new Set(splits.map(s=>s.id)),byPath=new Set(splits.map(s=>s.path))
 const roots=[]
 for(const b of map.values()){
  if(b.versions)roots.push(b)
  if(byId.has(b.id)||byPath.has(path(b)))b.independent=true
 }
 for(const b of roots){
  const members=b.versions.map(id=>map.get(id))
  const keep=members.filter(x=>!x.independent)
  if(keep.length===members.length)continue
  const {autoGrouped}=b
  for(const x of members){
   delete x.versionParent;delete x.versions;delete x.groupEdition
   delete x.versionWhy;delete x.versionSame;delete x.autoGrouped
   x.alternate=original.get(x.id)||''
  }
  if(keep.length<2)continue
  const [main,...rest]=keep
  main.versions=keep.map(x=>x.id)
  main.versionWhy='已按你的选择调整版本'
  main.autoGrouped=autoGrouped
  for(const alt of rest){
   alt.versionParent=main.id
   main.alternate=[main.alternate,alt.original,alt.title,alt.where,alt.alternate,alt.auto,alt.author,alt.series,alt.ocrAlternates].filter(Boolean).join(' ')
   if(!main.edition&&alt.edition)main.groupEdition=alt.edition
  }
 }
 for(const b of map.values()){
  if(b.demo||b.type==='video'||b.versionParent)continue
  b.latest=own(b)
  if(b.edition)b.latest=Math.max(b.latest,own(refs.get(b.edition.id)))
  if(!b.versions)continue
  const times=b.versions.map(id=>own(map.get(id)))
  b.latest=Math.max(b.latest,...times)
  b.updatedVersion=times.some(t=>t&&t<b.latest)&&b.versions.some(id=>!base[id])
 }
}
module.exports={group,own,recent,date,path}