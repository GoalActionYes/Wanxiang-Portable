'use strict'
// A short-lived child owns the inference session and releases it on exit.
const fs=require('fs'),p=require('path'),os=require('os')
const c=JSON.parse(process.env.WANXIANG_PROFILE),A=require('./inventory.cjs'),M=require('./match43.cjs')
const {reference,model}=require('./works44.cjs')
try{os.setPriority(os.constants.priority.PRIORITY_BELOW_NORMAL)}catch{}
const send=x=>{if(process.connected)process.send(x)}
process.on('disconnect',()=>process.exit())
process.once('message',async entries=>{
 try{
  if(!c.image||!fs.existsSync(p.join(c.data,'图库视觉-v1.sqlite')))throw Error('本机尚无图库视觉索引，请先完成图库分析')
  if(!Array.isArray(entries)||!entries.length||entries.length>20)throw Error('请先选择待识别的图片')
  const guards=A.rules(c)
  const skip=new Set(entries.map(x=>p.relative(c.image,x.src)))
  const refs=reference(c,skip),rank=model(refs)
  const {encode}=require('./vision-core.cjs')
  let count=0
  for(const x of entries){
   let result
   try{
    if(!M.photo.test(x.src)||guards.some(f=>A.contains(f,x.src)))throw Error()
    const before=M.stamp(x.src)
    if(x.key&&before!==x.key||fs.statSync(x.src).size>48000000)throw Error()
    const bytes=await fs.promises.readFile(x.src)
    if(M.stamp(x.src)!==before)throw Error()
    result=rank(await encode(bytes))
   }catch{}
   send({index:x.index,count:++count,result})
   await new Promise(ok=>setTimeout(ok,65))
  }
  send({finished:true})
 }catch(e){send({error:e.code?'本机视觉组件或索引不可用':e.message})}
})