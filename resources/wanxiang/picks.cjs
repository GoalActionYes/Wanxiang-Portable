'use strict'
function readingState(b,m={}){
 // An old "new" flag cannot hide a successful read, or a known Billfish record.
 if(m.mark==='done'||m.mark==='ongoing')return m.mark
 if(m.finished&&m.finished===Number(b.n||m.count))return 'done'
 if(b.status==='done'||(b.legacy==='done'&&b.status!=='ongoing')||(b.priorRead&&b.status==='unknown'))return 'done'
 if(m.time||m.page||b.status==='ongoing')return 'ongoing'
 if(b.status==='partial'||b.done||b.unfinished||b.legacy)return 'ongoing'
 return 'unknown'
}
const sizes={all:'不限篇幅',short:'短篇 · 1–44 页',mid:'中篇 · 45–149 页',long:'长篇 · 150 页以上'}
const lengthOf=n=>!n?'none':n<45?'short':n<150?'mid':'long'
function createPicks({peek,count,status}){
 let recent='',prevSize
 const last={resume:[],fresh:[],random:[]}
 function rows(pool,size,cols,change,reserved=[]){
  if(size!==prevSize){prevSize=size;last.resume=[];last.fresh=[];last.random=[]}
  const available=pool.filter(b=>size==='all'||lengthOf(count(b))===size)
  const waiting=[],fresh=[]
  for(const b of available){
   const state=status(b)
   if(state==='unknown'&&!peek(b).dismissed)fresh.push(b)
   if(state==='ongoing'||state==='partial')waiting.push(b)
  }
  waiting.sort((a,b)=>(peek(b).time||0)-(peek(a).time||0))
  const used=new Set(reserved),groups=new Set()
  function select(name,list,n,shuffle){
   const picked=[],old=new Set(last[name]),other=name==='fresh'?'random':'fresh'
   const skip=new Set(shuffle?last[other]:[])
   const take=b=>{
    if(picked.length>=n||used.has(b.id))return
    picked.push(b);used.add(b.id);groups.add(b.series||b.author||b.id)
   }
   if(shuffle&&change!==name){
    const index=new Map(list.map(b=>[b.id,b]))
    for(const k of old)if(index.has(k))take(index.get(k))
   }
   if(shuffle){
    const bag=list.slice()
    for(let j=bag.length-1;j>0;j--){const i=Math.floor(Math.random()*(j+1));[bag[i],bag[j]]=[bag[j],bag[i]]}
    for(let pass=0;pass<4&&picked.length<n;pass++){
     for(const b of bag){
      if(picked.length>=n)break
      if(skip.has(b.id)&&pass<3||old.has(b.id)&&pass<2)continue
      if(!pass&&groups.has(b.series||b.author||b.id))continue
      if(!pass&&name==='fresh'&&b.review)continue
      take(b)
     }
    }
   }else{
    let start=change===name?list.findIndex(b=>b.id===last[name].at(-1))+1:Math.max(0,list.findIndex(b=>b.id===last[name][0]))
    const newest=list[0]?.id
    if(recent!==newest&&change!==name)start=0
    recent=newest
    for(let j=0;j<list.length&&picked.length<n;j++)take(list[(start+j)%list.length])
   }
   last[name]=picked.map(b=>b.id)
   return picked
  }
  const resume=select('resume',waiting,Math.max(2,Math.floor(cols/2)),false)
  const one=select('fresh',fresh,cols,true)
  const two=select('random',fresh,cols,true)
  return {resume,one,two,waiting:waiting.length,total:fresh.length}
 }
 return {rows}
}
// Draw from visible works, never count a merged edition as a separate ticket.
function surprise(rows,{size='all',lookup,peek,count,status,skip,online=true}){
 const eligible=b=>{
  if(!b||b.demo||b.type==='video'||b.ok===false||b.io||!b.folder)return false
  if(!online&&/^[a-z]:/i.test(b.folder))return false
  const m=peek(b)||{}
  return status(b)==='unknown'&&!m.dismissed&&!m.time&&!m.page&&!m.file&&!m.finished&&!b.priorRead
 }
 const bag=rows.filter(b=>!b.versionParent&&eligible(b)&&(size==='all'||lengthOf(count(b))===size)&&
  (!b.versions||b.versions.every(id=>id===b.id||eligible(lookup(id)))))
 if(bag.length>1&&skip!=null){
  const i=bag.findIndex(b=>b.id===skip)
  if(i>=0)bag.splice(i,1)
 }
 return bag[Math.floor(Math.random()*bag.length)]
}
// Only an explicit reader shuffle may undo a first look. Preserve all non-reading fields.
function firstLook(book,record,state){
 const virgin=state==='unknown'&&!record.time&&!record.file&&!record.page&&!record.finished&&!book.priorRead
 const fields=['page','file','count','stamp','time','offset','mark']
 const before={...record}
 let furthest=0
 return {
  visit(b,i){if(b===book)furthest=Math.max(i,furthest)},
  discard(save){
   if(!virgin||!furthest||furthest>2||record.page>2||record.finished||['done','ongoing'].includes(record.mark))return false
   const latest={...record}
   for(const k of fields)if(Object.hasOwn(before,k))record[k]=before[k];else delete record[k]
   if(!save()){
    for(const k of fields)if(Object.hasOwn(latest,k))record[k]=latest[k];else delete record[k]
    return false
   }
   return true
  }
 }
}
module.exports={firstLook,surprise,readingState,sizes,lengthOf,createPicks}
