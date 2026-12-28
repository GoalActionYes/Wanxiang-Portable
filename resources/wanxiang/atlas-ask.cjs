'use strict'
const fs=require('fs'),os=require('os'),{open,reader,encode,home}=require('./atlas-features.cjs')
try{os.setPriority(os.constants.priority.PRIORITY_BELOW_NORMAL)}catch{}
let timer,active=false,pending
const send=x=>{if(process.connected)process.send(x,()=>{})}
async function ask(m){
 if(!fs.existsSync(home))return {missing:true}
 const {db,fast}=open(),lib=reader()
 try{
  if(!db.prepare('select 1 from features limit 1').get())return {missing:true}
  let q,text
  if(m.text){
   text=require('./atlas-language.cjs').translate(m.text)
   if(!text)return {unknown:true}
   const v=await require('./atlas-text.cjs')([text])
   q={g:Buffer.alloc(192),v:require('./vision-core.cjs').quantize(v)}
  }else if(m.id){
   const r=lib.prepare('select * from pic where id=?').get(m.id)
   if(!r)throw Error()
   q=db.prepare('select k,v,g from features where k=? and stamp=?').get(r.rel,String(r.at))||await encode(r)
  }else if(m.file){
   q=await require('./vision-core.cjs').encode({external:m.file,atlas:true})
  }else throw Error()
  const find=lib.prepare('select p.id from pic p join ai.features f on f.k=p.rel and f.stamp=cast(p.at as text) where p.rel=?')
  const results=fast.rank(q,text?'semantic':'mixed').map(([k,s])=>[find.get(k)?.id,s]).filter(r=>r[0])
  return {results,text,weak:!!text&&(!results.length||results[0][1]<.16)}
 }finally{lib.close();db.close()}
}
async function run(){
 if(active)return
 active=true
 while(pending){
  const m=pending;pending=null
  try{send({seq:m.seq,...await ask(m)})}catch(e){send({seq:m.seq,error:true})}
 }
 active=false
 timer=setTimeout(()=>process.exit(),15000)
}
if(require.main===module){
 process.on('message',m=>{clearTimeout(timer);pending=m;run()})
 process.on('disconnect',()=>process.exit())
}
module.exports=ask