'use strict'
// A short-lived child owns the inference session and releases it on exit.
const fs=require('fs'),p=require('path'),os=require('os')
const c=JSON.parse(process.env.WANXIANG_PROFILE),A=require('./inventory.cjs'),M=require('./match43.cjs')
const recognition=require('./recognize46.cjs'),memory=require('./memory45.cjs'),ccip=require('./atlas-ccip.cjs')
try{os.setPriority(os.constants.priority.PRIORITY_BELOW_NORMAL)}catch{}
const send=x=>{if(process.connected)process.send(x)}
process.on('disconnect',()=>process.exit())
process.once('message',async payload=>{
 const entries=Array.isArray(payload)?payload:payload.entries
 try{
  if(!c.image||!fs.existsSync(p.join(c.data,'图库视觉-v1.sqlite')))throw Error('本机尚无图库视觉索引，请先完成图库分析')
  if(!Array.isArray(entries)||!entries.length||entries.length>20)throw Error('请先选择待识别的图片')
  const guards=A.rules(c)
  const skip=new Set(entries.map(x=>p.relative(c.image,x.src)))
  const {parts,reused}=require('./warm501.cjs').prepare(c,skip,payload.scope,()=>recognition.prepare(c,skip,undefined,undefined,undefined,payload.scope))
  parts.games.cache=p.join(c.data,'游戏匹配46.bin')
  parts.animation.cache=p.join(c.data,'动漫匹配46.bin')
  parts.cache=p.join(c.data,'分类匹配46.bin')
  const rank=recognition.build(parts,memory.list(c),payload.scope)
  let encoder,hits=0
  const cache=require('./pixels48.cjs').cache(c)
  const full=!!(!payload.lite&&rank.hasRoles&&ccip.available())
  const {encode}=require('./vision-core.cjs')
  const T=require('./letters412.cjs'),S=require('./scene412.cjs')
  const canRead=!payload.lite&&T.available()
  const catalog=new Map([...parts.refs.map(r=>[r.name,'游戏']),...[...parts.titles].map(t=>[t,'动漫'])])
  const key=require('crypto').createHash('sha256').update(JSON.stringify([...catalog].sort())).digest('hex')
  const extra=[...parts.games.unlabelled,...parts.games.characters,...parts.animation.characters,...parts.context]
   .filter(x=>x.automatic&&(payload.scope==='anime'?x.anime:payload.scope==='game'?!x.anime:true))
  send({coverage:true,reused,canRead,scene:!payload.lite,added:extra.length,expandedTitles:new Set(extra.map(x=>x.work)).size,anime:parts.titles.size,games:new Set(parts.refs.map(x=>x.name)).size,roles:full})
  let count=0
  for(const x of entries){
   let result
   try{
    if(!M.photo.test(x.src)||guards.some(f=>A.contains(f,x.src)))throw Error()
    const before=M.stamp(x.src)
    if(x.key&&before!==x.key||fs.statSync(x.src).size>48000000)throw Error()
    const bytes=await fs.promises.readFile(x.src)
    if(M.stamp(x.src)!==before)throw Error()
    const id=require('crypto').createHash('sha256').update(bytes).digest('hex')
    const prior=cache.get(id,full)
    const v=prior.v||await encode(bytes)
    let z=prior.z
    if(full&&!z){
     if(encoder===undefined)try{encoder=await ccip.encoder({interactive:true})}catch{encoder=null}
     if(encoder)try{z=await encoder.encode(bytes)}catch{}
    }
    if(!prior.v||z&&!prior.z)cache.put(id,v,z)
    else if(!full||z)hits++
    let choice=rank(v,z,id,!!payload.lite)
    if(canRead&&S.wantsText(choice)){
     try{
      let work=cache.word(id,key)
      if(work===undefined){
       work=(await T.read(bytes,catalog.keys())).work
       cache.rememberWord(id,key,work)
      }
      choice=S.applyText(choice,work,catalog)
     }catch{ /* OCR is optional. Keep the image prediction. */ }
    }
    result={...choice,id,v:v.toString('base64'),z:z?Buffer.from(z.buffer,z.byteOffset,z.byteLength).toString('base64'):''}
   }catch{}
   send({index:x.index,count:++count,result})
   await new Promise(ok=>setTimeout(ok,65))
  }
  cache.close();await encoder?.close();send({finished:true,hits})
 }catch(e){send({error:e.code?'本机视觉组件或索引不可用':e.message})}
})
