'use strict'
// These pairs were compared page by page. Never collapse fuzzy matches.
const {readingState}=require('./picks.cjs')
function consolidate(pairs,books,items,splits=[]){
 const hidden=new Map()
 for(const pair of pairs){
  const [a,b]=pair.books,main=books.get(a.id),other=books.get(b.id)
  if(!main||!other||main.n!==a.names.length||other.n!==b.names.length||main.n!==other.n)continue
  if(main.folder!==a.folder||other.folder!==b.folder||main.copyValid===false||other.copyValid===false)continue
  if(hidden.has(a.id)||hidden.has(b.id)||main.edition||other.edition)continue
  const separate=splits.find(t=>t.copyOf===a.id&&t.id===b.id)
  if(separate){
   other.copyOf={id:a.id,folder:main.folder}
   continue
  }
  const x=items[a.id]||{},y=items[b.id]||{}
  const oldState=readingState(other),newState=readingState(main)
  if(oldState==='done'||newState==='done')main.status='done'
  else if(oldState==='ongoing'||newState==='ongoing')main.status='ongoing'
  main.edition={id:b.id,folder:other.folder,original:other.original,where:other.where,why:pair.why}
  main.alternate=[other.original,other.where,other.title,other.auto,other.series,other.author,other.ocrAlternates,y.alias].filter(Boolean).join(' ')
  if(Object.keys(y).length){
   const merged={...x}
   const valid=(m,side)=>Number.isInteger(m.page)&&m.page>0&&m.page<=side.names.length
   const ok=valid(y,b)&&(!y.file||b.names.includes(y.file))
   if(ok&&(!valid(x,a)||(y.time||0)>(x.time||0)||((y.time||0)===(x.time||0)&&y.page>x.page))){
    const page=y.file?b.names.indexOf(y.file)+1:y.page
    Object.assign(merged,{page,count:main.n,time:y.time,offset:y.offset||0,file:a.names[page-1]})
    delete merged.stamp
    if(y.mode)merged.mode=y.mode
   }
   if(!merged.alias&&y.alias)merged.alias=y.alias
   if(y.fav)merged.fav=true
   if(y.dismissed&&!merged.fav)merged.dismissed=true
   if(y.finished===main.n)merged.finished=main.n
   if(x.mark==='done'||y.mark==='done')merged.mark='done'
   else if(!x.mark&&y.mark==='ongoing'&&main.status!=='done')merged.mark='ongoing'
   items[a.id]=merged
  }
  hidden.set(b.id,{id:a.id,files:new Map(b.names.map((n,i)=>[n,{name:a.names[i],page:i+1}]))})
 }
 return hidden
}
function remap(hidden,id,name,page){
 const group=hidden.get(id)
 if(!group)return [id,name,page]
 const file=group.files.get(name)
 return file?[group.id,file.name,file.page]:[id,name,page]
}
// Exact copies share a display record. Only edits and new reading activity
// are written back to the primary; a merge or split never moves a bookmark.
function createView(state){
 const items=Object.create(state.items),baseline=new Map()
 const position=['page','time','file','count','stamp','offset']
 const prefs=['fav','alias','authorOverride','ignoredWriter','dismissed','mark','finished','ignoredTitle']
 function refresh(pairs,books){
  for(const id of Object.keys(items))delete items[id]
  baseline.clear()
  const hidden=consolidate(pairs,books,items,state.splits)
  for(const {id} of hidden.values()){
   if(!Object.hasOwn(items,id))continue
   const m=items[id],chosen=state.copyPrefs?.[id]
   if(chosen)for(const field of prefs)if(Object.hasOwn(chosen,field)){
    if(chosen[field]===null)delete m[field]
    else m[field]=chosen[field]
   }
   baseline.set(id,{...m})
  }
  return hidden
 }
 function info(id){return items[id]||(state.items[id]={})}
 function commit(){
  for(const [id,prev] of baseline){
   const m=items[id]
   const changed=new Set([...Object.keys(prev),...Object.keys(m)].filter(k=>prev[k]!==m[k]))
   if(!changed.size)continue
   const target=state.items[id]??={}
   if(changed.has('time')||changed.has('page'))for(const k of position)changed.add(k)
   for(const k of changed){
    if(m[k]===undefined)delete target[k]
    else target[k]=m[k]
    if(prefs.includes(k)){
     const overrides=(state.copyPrefs??={})[id]??={}
     overrides[k]=m[k]??null
    }
   }
   baseline.set(id,{...m})
  }
 }
 return {items,info,refresh,commit}
}
module.exports={consolidate,remap,createView}
