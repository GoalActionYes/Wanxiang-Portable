'use strict'
const wxRuntime=require('./runtime.cjs')
// Only this process opens originals. Its IPC endpoint is inherited from the local reader.
const fs=require('node:fs'), io=fs.promises, p=require('node:path'), {createHash,randomUUID}=require('node:crypto')
const cache=p.join(wxRuntime.data,'阅读缓存')
// One bounded local diagnostic file. No names, paths or image content.
const slowLog=p.join(wxRuntime.data,'续读慢请求.json')
function record(op,start,code){
 const elapsed=Math.round(performance.now()-start)
 if(elapsed<1000&&!code)return
 const row={at:Date.now(),op,elapsed,code:code||'ok',offline,provisional}
 try{
  let logs=[]
  try{logs=JSON.parse(fs.readFileSync(slowLog,'utf8'))}catch{}
  if(!Array.isArray(logs))logs=[]
  fs.writeFileSync(slowLog,JSON.stringify([...logs.slice(-19),row]))
 }catch{}
}
async function timed(op,fn){
 const start=performance.now()
 try{const value=await fn();record(op,start);return value}
 catch(e){record(op,start,/^E[A-Z0-9]+$/.test(e.code)?e.code:'failed');throw e}
}
const digest=s=>createHash('sha256').update(s).digest('hex')
const maxCache=192*1024*1024
const pageTrash=require('./page-trash.cjs'),shown=new Map()
let volume,root,signature,allowed,sharp
function codec(){
 if(!sharp){
  process.env.NODE_PATH=p.join(__dirname,'deps')
  require('node:module').Module._initPaths()
  sharp=require('../app.asar.unpacked/node_modules/sharp')
  sharp.cache(false);sharp.concurrency(3)
 }
 return sharp
}
let cacheBytes=0,entries=new Map()
function prune(){
 if(cacheBytes<=maxCache)return
 const sorted=Array.from(entries).sort((a,b)=>a[1].at-b[1].at)
 for(const [file,meta] of sorted){
  if(cacheBytes<maxCache*.88)break
  try{fs.unlinkSync(p.join(cache,file));entries.delete(file);cacheBytes-=meta.n}catch{}
 }
}
let indexed=false
function init(){
 if(indexed)return
 indexed=true
 try{
  fs.mkdirSync(cache,{recursive:true})
  for(const f of fs.readdirSync(cache)){
   if(!/^[a-f0-9]{64}\.(jpg|preview)$/.test(f))continue
   const st=fs.lstatSync(p.join(cache,f));if(!st.isFile())continue
   entries.set(f,{at:st.mtimeMs,n:st.size});cacheBytes+=st.size
  }
  prune()
 }catch{}
}
async function thumb(file,buf){
 if(!buf.length||buf.length>maxCache/6)return
 const tmp=p.join(cache,randomUUID()+'.tmp')
 try{
  await io.writeFile(tmp,buf,{flag:'wx'})
  await io.rename(tmp,p.join(cache,file))
  cacheBytes+=buf.length-(entries.get(file)?.n||0)
  entries.set(file,{at:Date.now(),n:buf.length});prune()
 }catch{try{await io.unlink(tmp)}catch{}}
}
async function list(){
 const names=volume?volume.names:(await timed('list',()=>io.readdir(root,{withFileTypes:true}))).filter(x=>x.isFile()&&/\.(webp|png|jpe?g|bmp|gif|avif)$/i.test(x.name)).map(x=>x.name).sort()
 if(!names.length)throw Error('empty')
 const fp=digest(JSON.stringify(names))
 if(signature&&signature!==fp)throw Error('changed')
 signature=fp;allowed=new Set(names)
 return {names,signature}
}

let provisional=false,reconnecting=null
const provisionalPages=new Map()
let disk=null,kind=null,offline=false,doc=null,active=0,busy=false,timer=0,targets=[],cursor=0,ended=false
function report(){
 return {offline,provisional,...(disk?.report()||{reason:'缓存不可用'})}
}
function notify(){if(process.connected)process.send({cache:report()},()=>{})}
const stamp=st=>st.size+'/'+st.mtimeMs
async function origin(){
 const st=await timed('folder',()=>io.stat(root))
 if(kind?!st.isFile():!st.isDirectory())throw Error('empty')
 return kind?stamp(st):''
}
async function openSource(){
 // Directory listing and drive metadata may block independently on a sleeping USB disk.
 const [source,folderList]=kind?[await origin(),null]:await Promise.all([origin(),list()])
 if(doc&&doc.source!==source)throw Error('changed')
 if(kind&&!volume)volume=await require('./volumes.cjs').open(root,kind)
 const listData=folderList||await list()
 if(!kind&&offline){
  // Validate everything actually shown from the local snapshot before enabling Delete.
  for(const [name,ticket] of provisionalPages){
   if(!allowed.has(name)||p.basename(name)!==name)throw Error('changed')
   const st=await timed('validate',()=>io.lstat(p.join(root,name)))
   if(!st.isFile()||!disk.matches(name,stamp(st)))throw Error('stale')
   shown.set(name,{ticket,identity:pageTrash.identity(st)})
  }
  provisionalPages.clear()
 }
 doc={...listData,source}
 if(disk)try{disk.begin(doc)}catch{try{disk.close()}catch{}disk=null}
 offline=false;provisional=false
 return doc
}
async function initBook(m){
 if(root||!p.isAbsolute(m.folder))throw Error('changed')
 root=m.folder;kind=m.type||null
 try{disk=require('./offline.cjs').connect(root)}catch{}

 try{
  if(!kind&&!m.localOnly&&m.resume&&m.signature&&disk?.meta?.signature===m.signature&&
    disk.meta.names.includes(m.resume)&&disk.has(m.resume)&&p.basename(m.resume)===m.resume){
   doc=disk.meta;signature=doc.signature;allowed=new Set(doc.names)
   provisional=offline=true
   return {...doc,...report()}
  }
  if(m.localOnly&&disk?.meta)throw Error('offline')
  await openSource()
 }catch(e){
  if(!disk?.meta||e.message==='changed'||e.message==='decode'||e.message==='empty'||!disk.report().stored)throw e
  doc=disk.meta;signature=doc.signature;allowed=new Set(doc.names);offline=true
 }
 return {...doc,...report()}
}
function lost(){
 if(!offline){
  offline=true;clearTimeout(timer)
  if(volume){const v=volume;volume=null;try{Promise.resolve(v.close()).catch(()=>{})}catch{}}
  notify()
 }
}
async function check(full){
 try{
  if(offline){
   reconnecting=openSource()
   try{await reconnecting}finally{reconnecting=null;provisional=false}
   notify();arm()
  }
  else if(volume)await volume.guard()
  else{await origin();if(full)await list()}
 }catch(e){
  if(e.message==='changed'||e.message==='stale'||e.message==='empty'||!disk?.report().stored)throw e
  lost()
 }
 return report()
}
async function fetchPage(name,size,raw,background=false,ticket){
 if(!allowed?.has(name))throw Error('changed')
 if(offline){
  const bytes=disk?.read(name)
  if(bytes){
   if(ticket&&!kind)provisionalPages.set(name,ticket)
   return {bytes,hit:true}
  }
  if(reconnecting)await reconnecting
  if(offline)throw Error('uncached')
 }
 try{
  const result=await original({name,size,raw,background,ticket})
  return result
 }catch(e){
  if(e.message==='changed'||e.message==='decode')throw e
  if(['ENOENT','EIO','ENODEV','ENXIO','EBUSY','EPERM','ENOTDIR'].includes(e.code)||e.message==='truncated'||kind){
   const cached=disk?.read(name)
   if(cached||disk?.report().stored)lost()
   if(cached)return {bytes:cached,hit:true}
  }
  throw e
 }
}
function arm(){
 clearTimeout(timer)
 if(!ended&&disk&&!offline&&!disk.reason&&doc&&(targets.length||disk.pinned&&cursor<doc.names.length))timer=setTimeout(fill,120)
}
async function fill(){
 if(active||busy){arm();return}
 if(!disk||offline||ended||disk.reason)return
 let n
 while(targets.length&&!n){const t=targets.shift();if(allowed.has(t)&&!disk.has(t))n=t}
 while(!n&&disk.pinned&&cursor<doc.names.length){const t=doc.names[cursor++];if(!disk.has(t))n=t}
 if(!n){notify();return}
 busy=true
 try{await fetchPage(n,1700,false,true)}
 catch(e){if(!offline&&disk.pinned)disk.fail('部分页面未缓存，可重新固定')}
 finally{busy=false;notify();arm()}
}

// Use native browser JPEG decoding for bounded single pages. Keep larger images on the resize path.
// Unknown, truncated and uncommon formats take the normal metadata path.
function directImage(b,slide=false){
 const small=(w,h)=>w>0&&h>0&&w*h<5000000
 if(b.length<32)return false
 if(b.readUInt32BE(0)===0x89504e47&&b.readUInt32BE(12)===0x49484452)
  return small(b.readUInt32BE(16),b.readUInt32BE(20))
 if(b.toString('latin1',0,4)==='RIFF'&&b.toString('latin1',8,12)==='WEBP'){
  const tag=b.toString('latin1',12,16)
  if(tag==='VP8X')return small(1+b.readUIntLE(24,3),1+b.readUIntLE(27,3))
  if(tag==='VP8 '&&b.readUIntBE(23,3)===0x9d012a)return small(b.readUInt16LE(26)&16383,b.readUInt16LE(28)&16383)
  if(tag==='VP8L'&&b[20]===47){const v=b.readUInt32LE(21);return small(1+(v&16383),1+((v>>>14)&16383))}
 }
 if(b.readUInt16BE(0)!==0xffd8)return false
 for(let i=2;i+9<b.length&&i<262144;){
  if(b[i]!==255)return false
  const marker=b[i+1],len=b.readUInt16BE(i+2)
  if(len<2||i+2+len>b.length||marker===218||marker===217)return false
  if(marker===192||marker===194){
   const pixels=b.readUInt16BE(i+7)*b.readUInt16BE(i+5)
   return len>=8&&pixels>0&&(pixels<5000000||(slide&&pixels<=12000000&&b.length<=16*1024*1024))
  }
  i+=2+len
 }
 return false
}
async function original({name,size,raw,background,ticket}){
 if(!allowed?.has(name))throw Error('changed')
 if(volume){
  const keep=kind!=='pdf'||!raw
  const hit=keep&&disk?.read(name,doc.source)
  if(hit)return {bytes:hit}
  const bytes=await volume.read(name,kind==='pdf'&&!raw?Math.max(Math.abs(size),1700):size,raw)
  if(keep)disk?.save(name,doc.source,bytes)
  return {bytes}
 }
 const file=p.join(root,name),st=await timed('page-info',()=>io.lstat(file))
 if(!st.isFile())throw Error('changed')
 if(!background&&ticket)shown.set(name,{ticket,identity:pageTrash.identity(st)})
 const version=stamp(st)
 const saved=disk?.read(name,version)
 if(background){
  if(!saved){
   if(st.size>96*1024*1024)throw Error('size')
   const payload=await timed('original',()=>io.readFile(file))
   if(payload.length!==st.size)throw Error('truncated')
   disk?.save(name,version,payload)
  }
  return {}
 }
 const key=digest(JSON.stringify([root,name,st.size,st.mtimeMs,size,'v2']))+'.preview'
 const keep=!raw&&/\.(jpe?g|webp|png|avif)$/i.test(name)
 if(keep&&(!indexed||entries.has(key))){
  try{
   const bytes=await io.readFile(p.join(cache,key))
   if(bytes.length>40&&((bytes[0]===255&&bytes[1]===216)||(bytes[0]===137&&bytes[1]===80))){if(entries.has(key))entries.get(key).at=Date.now();return {bytes,hit:true}}
  }catch{}
 }
 const bytes=saved||await timed('original',()=>io.readFile(file))
 if(bytes.length!==st.size||!bytes.length)throw Error('truncated')
 if(!saved)disk?.save(name,version,bytes)
 if(!keep||directImage(bytes,size>0))return {bytes}
 try{
  const img=codec()(bytes,{failOn:'error'})
  const {width,height,hasAlpha}=await img.metadata()
  if(width*height<5000000||(size<0?width<=-size*1.15:height<=size*1.15))return {bytes}
  const resized=img.rotate().resize({...(size<0?{width:-size}:{height:size}),withoutEnlargement:true,kernel:'linear',fastShrinkOnLoad:true})
  const small=hasAlpha?await resized.png({compressionLevel:1}).toBuffer():await resized.jpeg({quality:94,chromaSubsampling:'4:4:4'}).toBuffer()
  setImmediate(()=>{if(!ended){init();void thumb(key,small)}})
  return {bytes:small,reduced:true}
 }catch{return {bytes}}
}
function send(m){
 if(!process.connected)return
 const bytes=m.value?.bytes
 if(!bytes)return process.send(m,()=>{})
 const header=Buffer.alloc(8)
 header.writeUInt32LE(m.id,0);header.writeUInt32LE(bytes.length,4)
 process.stdout.write(header);process.stdout.write(bytes)
}
process.stdout.on('error',()=>process.exit())
process.on('disconnect',async()=>{ended=true;clearTimeout(timer);try{disk?.close()}catch{}try{await volume?.close()}catch{}process.exit()})
process.on('message',async m=>{
 const {id,op}=m
 try{
  let value
  if(op==='open'){
   if(m.start)record('worker-start',performance.now()-Math.max(0,Date.now()-m.start))
   value=await timed('open',()=>initBook(m))
  }
  else if(op==='timing'){
   if(['first-page','decode','frame'].includes(m.stage)&&Number.isFinite(m.elapsed))record(m.stage,performance.now()-m.elapsed)
   value=true
  }
  else if(op==='check')value=await timed('verify',()=>check(m.full))
  else if(op==='trashCheck'){
   const rec=shown.get(m.name)
   if(kind||offline||!rec||rec.ticket!==m.ticket||!allowed.has(m.name)||allowed.size<2||signature!==m.signature)throw Error('changed')
   await list()
   value={stamp:rec.identity}
  }else if(op==='trashed'){
   if(kind||offline||!allowed.has(m.name)||allowed.size<2||signature!==m.signature)throw Error('changed')
   const names=doc.names.filter(x=>x!==m.name)
   signature=digest(JSON.stringify(names))
   allowed=new Set(names);shown.delete(m.name);cursor=0
   targets=targets.filter(x=>x!==m.name)
   doc={names,signature,source:doc.source}
   if(disk)try{disk.begin(doc,m.name)}catch{try{disk.close()}catch{}disk=null}
   await list()
   value={signature,...report()};arm()
  }else if(op==='plan'){
   targets=m.names.slice(0,16)
   if(!offline)arm()
   value=report()
  }else if(op==='pin'){
   if(!disk)throw Error('cache')
   if(!disk.pinned&&offline)throw Error('offline')
   disk.pin(!disk.pinned);cursor=0;arm();value=report()
  }else if(op==='page'){
   active++
   try{value=await timed('page',()=>fetchPage(m.name,m.size,m.raw,false,m.ticket))}
   finally{active--;arm()}
  }
  else throw Error('unknown')
  send({id,value})
 }catch(e){send({id,err:e.code||(['empty','changed','stale','truncated','decode','offline','uncached','cache'].includes(e.message)?e.message:'io')})}
})
