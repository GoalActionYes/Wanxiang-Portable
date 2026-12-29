'use strict'
// Summarize only existing, stamp-matched page observations. Never opens artwork.
const fs=require('node:fs'),p=require('node:path'),os=require('node:os'),{DatabaseSync}=require('node:sqlite')
function summarize(c,v){
 const dbfile=p.join(c.data,'本地视觉-v1.sqlite')
 if(!fs.existsSync(dbfile))return {entries:[],state:'absent'}
 const path=p.join(c.data,'素材索引.json')
 const doc=JSON.parse(fs.readFileSync(fs.existsSync(path)?path:p.join(c.assets,'gallery.json'),'utf8'))
 if(!doc||!doc.gallery||v&&doc.v!==v)return {entries:[],state:'stale'}
 const db=new DatabaseSync(dbfile,{readOnly:true,timeout:650})
 try{
  db.exec('pragma query_only=on;pragma cache_size=-2700')
  const byBook=new Map()
  for(const row of db.prepare("select k,t,stamp from features where t<>''").iterate()){
   const split=row.k.indexOf('/')
   if(split<1)continue
   const id=row.k.slice(0,split)
   if(!byBook.has(id))byBook.set(id,new Map())
   byBook.get(id).set(row.k.slice(split+1),row)
  }
  const entries=[]
  for(const [id,names,ids] of doc.gallery){
   const group=byBook.get(id)
   if(!group)continue
   const counts=new Map()
   let n=0
   for(let i=0;i<names.length;i++){
    const r=group.get(names[i])
    if(!r||String(r.stamp)!==String(ids[i]||0))continue
    n++
    for(const word of new Set(r.t.split('|').filter(Boolean)))counts.set(word,(counts.get(word)||0)+1)
   }
   if(n)entries.push([id,{n,labels:[...counts].filter(x=>x[1]>=2&&x[1]*3>=n)}])
  }
  return {entries,state:'ok'}
 }finally{db.close()}
}
module.exports={summarize}
if(require.main===module&&process.send){
 try{os.setPriority(os.constants.priority.PRIORITY_BELOW_NORMAL)}catch{}
 process.once('message',({v})=>{
  let msg
  try{msg=summarize(require('./runtime.cjs'),v)}catch{msg={state:'error',entries:[]}}
  if(process.connected)process.send(msg,()=>process.disconnect())
 })
}
