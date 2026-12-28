'use strict'
const fs=require('node:fs'),p=require('node:path'),crypto=require('node:crypto')
const {norm,chapter}=require('./curate.cjs')
const digest=x=>crypto.createHash('sha256').update(JSON.stringify(x)).digest('hex')
const key=b=>b.folder.toLowerCase()
const namesig=(b,names)=>digest([key(b),names||b.type])
function readState(data){
 try{
  const d=JSON.parse(fs.readFileSync(p.join(data,'自动归组.json'),'utf8'))
  if(d.version===1&&Array.isArray(d.links)&&d.meta&&d.id)return d
 }catch{}
 return {version:1,id:'',links:[],meta:{}}
}
function identity(b){
 const name=norm(b.auto||b.title),piece=chapter(b.auto||b.title)
 return {name,part:piece.num,end:piece.end,stem:norm(piece.stem),author:norm(b.author),valid:name.length>=3&&!/^(编号|散图|合集|第?\d+话?$)/.test(name)&&name!==norm(b.series),collection:/合集|總集|总集|collection|omnibus|anthology/i.test(b.title)}
}
function relation(x,y){
 const a=x.ident,b=y.ident
 const clash=(a.part!=null&&b.part!=null&&(a.part!==b.part||a.end!==b.end))||a.collection!==b.collection
 const same=a.valid&&b.valid&&a.name===b.name&&(!a.author||!b.author||a.author===b.author||a.name.length>=9)
 return {same,clash}
}
function compare(x,y){
 const a=x.seq,b=y.seq,small=a.length<=b.length?a:b,large=small===a?b:a
 const n=small.length,N=large.length
 if(!n)return
 if(n===N&&small.every((v,i)=>v&&v===large[i]))return {grade:4,shared:n,why:'逐页文件指纹一致'}
 const indices=new Map()
 for(let i=0;i<N;i++)if(large[i]&&!indices.has(large[i]))indices.set(large[i],i)
 const seen=new Set(),pile=[]
 for(const h of small){
  if(!h||!indices.has(h)||seen.has(h))continue
  seen.add(h)
  const j=indices.get(h);let lo=0,hi=pile.length
  while(lo<hi){const k=(lo+hi)>>1;if(pile[k]<j)lo=k+1;else hi=k}
  pile[lo]=j
 }
 const shared=seen.size,ordered=pile.length,{same,clash}=relation(x,y)
 if(!clash&&n>=5&&ordered>=Math.max(5,Math.ceil(n*.88))&&ordered/N>=(same ? .65 : .84))
  return {grade:3,shared,why:'同序匹配 '+ordered+' 页 · 页数或收录范围不同'}
 if(shared>=Math.max(4,Math.ceil(n*.55)))return {grade:1,shared,why:'部分内容重合，保留独立条目'}
}
function stamp(result,auto){
 if(!auto.id)return result
 const names=new Map(result.gallery.map(g=>[g[0],g[1]]))
 for(const b of result.books){
  const m=auto.meta[key(b)]
  if(!m||b.demo||b.type==='video'||m.sig!==namesig(b,names.get(b.id)))continue
  if(b.type&&m.n)b.n=m.n
  if(b.n!==m.n)continue
  b.autoVersion={width:m.w,height:m.h,quality:m.quality||0}
 }
 result.tags.autoGroups=auto.links;result.tags.autoCount=auto.count
 result.v=result.tags.v=result.v+'@'+auto.id
 return result
}
// Only attach new editions to a single verified family. Never bridge two established groups.
function attach(map,hidden,links=[],refs=map,items={}){
 const byPath=new Map([...refs.values()].map(b=>[key(b),b]))
 const parent=b=>map.get(b.versionParent)||b
 const get=k=>{const b=byPath.get(k);if(b?.autoVersion)return map.get(hidden.get(b.id)?.id||b.id)}
 const quality=b=>b.autoVersion?.quality||0
 const touched=new Set()
 for(const link of links){
  if(link.grade<2)continue
  const x=get(link.child),y=get(link.base)
  if(!x||!y||x===y||parent(x)===parent(y)||x.versionParent||x.versions)continue
  const root=parent(y)
  const prior=items[root.id]
  const prefer=!prior?.fav&&!prior?.mark&&!prior?.alias&&!root.versions&&link.grade!==4&&(
    x.n>root.n&&(!quality(root)||quality(x)>=quality(root)*.7)||
    x.n===root.n&&quality(x)>quality(root)*1.1)
  const main=prefer?x:root,alt=prefer?root:x
  main.versions=[...(main.versions||[main.id]),alt.id]
  alt.versionParent=main.id
  main.versionWhy=main.versionWhy||link.why
  main.autoGrouped=true
  main.alternate=[main.alternate,alt.original,alt.title,alt.where,alt.alternate,alt.auto,alt.author,alt.series].filter(Boolean).join(' ')
  if(alt.edition&&!main.edition)main.groupEdition=alt.edition
  touched.add(main.id)
 }
 const edges=[]
 for(const b of map.values())if(b.connections){
  for(const l of b.connections)if(b.id<l.id)edges.push([b,map.get(l.id),l])
  delete b.connections
 }
 for(const l of links)if(l.grade===1)edges.push([get(l.child),get(l.base),l])
 for(const [a,b,l] of edges){
  if(!a||!b)continue
  const x=parent(a),y=parent(b)
  if(x===y||x.connections?.some(c=>c.id===y.id))continue
  for(const [u,v] of [[x,y],[y,x]])(u.connections??=[]).push({id:v.id,why:l.why,shared:l.shared})
 }
 return touched.size
}
module.exports={readState,digest,key,namesig,identity,relation,compare,stamp,attach}
