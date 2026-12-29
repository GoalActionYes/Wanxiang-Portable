'use strict'
// Per-library preview cache. Only the nine locally selected chart entries may
// be stored. A single atomic manifest means there is no recursive cleanup.
const fs=require('node:fs'),p=require('node:path')
const D=require('./daily-core51.cjs'),S=require('./daily-store51.cjs'),B=require('./daily-chart511.cjs'),P=require('./daily-posters513.cjs')
const name='日榜试读5.json',selection='日榜筛选5.json',limit=5*1024*1024,cap=3
const enabled=o=>P.enabled(o)&&o.previews===true
const live=(data,o,stamp)=>{const n=S.settings(data)
 return enabled(n)&&n.source.key===o.source.key&&n.mute.join()===o.mute.join()&&S.cache(data).board?.last===stamp
}
function clear(data){
 const prefs=S.settings(data)
 if(enabled(prefs))return
 for(const [file,size] of [[name,limit],[selection,16*1024*1024]]){
  const old=S.read(data,file,size)
  if(old?.owner==='wx514')S.atomic(data,file,{version:1,owner:'wx514',rows:[]})
 }
}
// The rank worker saves a reduced, local-only matching index. The idle process
// can use the exact same exclusions without opening the media drive or UI.
function pack(ix){
 const groups=[...new Set([...ix.map.values()].flatMap(m=>[...m]))],key=new Map(groups.map((g,i)=>[g,i]))
 return {
  known:[...ix.known],unnum:[...ix.unnum].map(([k,m])=>[k,[...m]]),
  groups:groups.map(g=>[g.name,[...g.authors],g.have,!!g.blocked]),
  terms:[...ix.map].map(([k,m])=>[k,[...m].map(v=>key.get(v))])
 }
}
function unpack(v){
 const groups=v.groups.map(([name,a,have,blocked])=>({name,authors:new Set(a),have,blocked,activity:0}))
 return {known:new Set(v.known),unnum:new Map(v.unnum.map(([k,m])=>[k,new Set(m)])),
  map:new Map(v.terms.map(([k,m])=>[k,new Set(m.map(i=>groups[i]))])),authors:new Map(),likes:new Map()}
}
function saveIndex(data,o,ix){
 const index=pack(ix),raw=JSON.stringify(index)
 if(Buffer.byteLength(raw)>15*1024*1024)throw Error('catalog')
 const signature=D.hex(raw)
 const old=S.read(data,selection,16*1024*1024)
 if(old&&old.owner!=='wx514')throw Error('occupied')
 if(old?.source===o.source.key&&old.signature===signature&&old.index&&D.hex(JSON.stringify(old.index))===signature)return
 const next=S.settings(data)
 if(enabled(next)&&next.source.key===o.source.key)S.atomic(data,selection,{version:1,owner:'wx514',source:o.source.key,signature,index})
}
function select(data,o,mem){
 const saved=S.read(data,selection,16*1024*1024)
 if(saved?.owner!=='wx514'||saved.source!==o.source.key||!saved.index||D.hex(JSON.stringify(saved.index))!==saved.signature)return
 return B.choose(unpack(saved.index),[],B.saved(mem,o),o).board.map(x=>x.id)
}
function route(id,n,path){
 if(!Number.isInteger(n)||n<1||n>cap||typeof path!=='string'||path.length>50||!D.link({origin:''},id))return ''
 const match=path.match(/^\/s\/[0-9a-f]{10}\/([1-9]\d{0,11})-([1-3])$/)
 return match&&match[1]===id.split('/')[0]&&Number(match[2])===n?path:''
}
function valid(pic,id,n){
 return !!pic&&!!route(id,n,pic.path)&&typeof pic.src==='string'&&pic.src.length<141000&&/^data:image\/webp;base64,[a-zA-Z0-9+/]+=*$/.test(pic.src)&&pic.hash===D.hex(pic.src+'|'+pic.path)
}
function read(data,o){
 const doc=S.read(data,name,limit)
 if(doc&&doc.owner!=='wx514')throw Error('occupied')
 if(doc?.owner==='wx514'&&doc.version===1&&doc.source===o.source?.key&&Array.isArray(doc.rows)&&doc.rows.length<=9&&doc.rows.every(r=>r&&D.link(o.source,r.id)&&Array.isArray(r.pages)&&r.pages.length<=cap))return doc
}
function chart(mem,o){
 const board=mem?.board
 if(!enabled(o)||!board||board.error||board.key!==o.source.key||!Array.isArray(board.rows)||D.day(board.last)!==D.day())return
 const rows=B.saved(mem,o)
 if(rows.length!==board.rows.length||!Number.isFinite(board.last))return
 return rows
}
function refresh(data,mem,o,ids){
 const good=chart(mem,o)
 if(!good||!Array.isArray(ids)||ids.length>9||new Set(ids).size!==ids.length||!ids.every(id=>good.some(b=>b.id===id&&b.zh&&!o.mute.includes(b.id))))return
 const stamp=mem.board.last,old=read(data,o)
 const rows=ids.map(id=>{
  const r=old?.rows.find(x=>x.id===id)
  if(r&&(!r.done||r.pages.length>0)&&r.pages.every((pic,i)=>valid(pic,id,i+1))){
   if(old.stamp===stamp)return r
   return {id,pages:r.pages,done:!!r.done}
  }
  return {id,pages:[]}
 })
 const next={owner:'wx514',version:1,source:o.source.key,stamp,rows}
 if(old?.stamp===stamp&&old?.cool)next.cool=old.cool
 if(old?.stamp===stamp&&old?.coverRetry)next.coverRetry=old.coverRetry
 if(!live(data,o,stamp))return
 if(JSON.stringify(next)!==JSON.stringify(old)){
  // A concurrent idle read may have just finished another book. Do not
  // replace newer pages with an earlier snapshot from a foreground rank.
  const fresh=read(data,o)
  if(fresh?.stamp===stamp){
   for(let i=0;i<next.rows.length;i++){
    const hit=fresh.rows.find(v=>v.id===next.rows[i].id)
    if(hit?.done&&hit.pages.length&&hit.pages.every((v,j)=>valid(v,hit.id,j+1)))next.rows[i]=hit
   }
  }
  if(!live(data,o,stamp))return
  S.atomic(data,name,next)
 }
 P.rotate(data,mem,o,ids)
 return next
}
function remember(data,mem,o,index,ids){
 if(!enabled(o))return
 saveIndex(data,o,index)
 return refresh(data,mem,o,ids)
}
function inspect(data,origin,id){
 const o=S.settings(data)
 if(!enabled(o)||o.source.key!==origin||o.mute.includes(id))return
 const mem=S.cache(data)
 if(!B.saved(mem,o).some(x=>x.id===id&&x.zh))return
 const doc=read(data,o),book=doc?.rows.find(x=>x.id===id)
 if(!book||!book.pages.length||!book.pages.every((pic,i)=>valid(pic,id,i+1)))return
 return {pages:book.pages,source:o.source,stamp:doc.stamp}
}
function lookup(data,origin,id){
 try{return inspect(data,origin,id)}catch{return}
}
function progress(data){
 try{
  const o=S.settings(data)
  if(!enabled(o))return
  const cache=read(data,o)
  if(!cache)return
  const rows=cache.rows,full=rows.filter(r=>r.done).length
  return {full,count:rows.length,pages:rows.reduce((n,r)=>n+r.pages.length,0),stamp:cache.stamp,cooling:cache.cool>Date.now()}
 }catch{}
}
function update(data,o,expected,id,change){
 if(!live(data,o,expected.stamp))throw Error('stopped')
 const latest=read(data,o)
 if(latest?.stamp!==expected.stamp||latest.rows.map(x=>x.id).join()!==expected.rows.map(x=>x.id).join())throw Error('stopped')
 const row=latest.rows.find(x=>x.id===id)
 if(!row)throw Error('stopped')
 change(row,latest)
 S.atomic(data,name,latest)
 return latest
}
module.exports={name,selection,cap,enabled,pack,unpack,select,remember,refresh,chart,live,lookup,progress,route,valid,update,clear,read}
